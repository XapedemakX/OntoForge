"""L60-L61 revue de sécurité : pause et clôture, droits (scribe, propriétaire de l'IA), cloisonnement des demandes, instantanés,
.krk, entrées hostiles. Voir journal/L60/revue-secu.md.

Tests d'attaque reproductibles, sans réseau, comptes factices (fournisseur `mock`). Un constat NON corrigé est un test
`xfail(strict=True)` : il fait échouer la suite (XPASS) dès que le défaut est corrigé, donc à retirer à ce moment-là pour en
faire un test de non-régression. Les tests sans marqueur passent : ce sont les garde-fous vérifiés.
"""
from __future__ import annotations

import io
import json
import re
import zipfile

import pytest

from ontoforge.auth import limiter
from ontoforge.projects import krk, store
from ontoforge.workshop import events as bus
from ontoforge.workshop import snapshots as sn
from ontoforge.workshop.model import WorkshopState

from tests.test_l56_workshop import SEAT, Scribe
from tests.test_l59_secu_exports import _docx_parts
from tests.test_l59_secu_krk import cloudrun_limits, do_import, good_files, pack  # noqa: F401  (fixture autouse)
from tests.test_l59_secu_wall import auth_app, login  # noqa: F401  (fixture)
from tests.test_l61_requests import Workshop

NASTY = '<w:fldSimple w:instr="HYPERLINK x"/> =cmd|\' /C calc\'!A0 {{7*7}} ${x} %(x)s <b>x</b> /JS (alert) \\) /URI {title}'


@pytest.fixture
def room(auth_app):  # noqa: F811
    return Workshop(auth_app)


def code(r):
    return r.json().get("code")


def agenda(*custom):
    return [{"builtin": b} for b in ("framing", "discovery", "draft_modeling", "source_mapping", "rules_capture", "wrap_up")] + list(custom)


# ---- (1) pause et clôture : ce qu'un participant peut encore écrire ------------------------------------------------------------

def _wall_writes(room, who):
    """Statuts des écritures de mur d'un participant dans la séance (post-it, lien, gommette, proposition avec séance)."""
    a = room.u["alice"]
    n1 = room.note("alice", "Un").json()["id"]
    n2 = room.note("alice", "Deux").json()["id"]
    mine = room.note(who, "Le mien").json()["id"]
    u = room.u[who]
    return mine, n1, n2, u


@pytest.mark.parametrize("state", ["pause", "close"])
def test_participant_cannot_write_wall_during_pause_or_close(room, state):
    a = room.u["alice"]
    mine, n1, n2, bob = _wall_writes(room, "bob")
    lk = bob.post("/board/links", {"session_id": room.sid, "source": {"kind": "note", "id": mine}, "target": {"kind": "note", "id": n1}, "label": "à"}).json()["id"]
    dot = bob.post("/board/dots", {"session_id": room.sid, "target": {"kind": "note", "id": n1}}).json()["id"]
    assert a.post(f"/sessions/{room.sid}/{state}", {}).status_code == 200
    expect = {"session_paused" if state == "pause" else "session_closed"}
    got = {
        "note": code(room.note("bob", "x")), "note_put": bob.put(f"/board/notes/{mine}", {"text": "y"}).json().get("code"),
        "note_del": bob.delete(f"/board/notes/{mine}").json().get("code"),
        "link": code(bob.post("/board/links", {"session_id": room.sid, "source": {"kind": "note", "id": mine}, "target": {"kind": "note", "id": n2}, "label": "x"}, ok=False)),
        "link_put": bob.put(f"/board/links/{lk}", {"label": "z"}).json().get("code"), "link_del": bob.delete(f"/board/links/{lk}").json().get("code"),
        "dot": code(bob.post("/board/dots", {"session_id": room.sid, "target": {"kind": "note", "id": n2}}, ok=False)),
        "dot_del": bob.delete(f"/board/dots/{dot}").json().get("code"),
        "inbox": code(bob.post("/inbox", {"kind": "term", "session_id": room.sid, "text": "t"}, ok=False)),
    }
    assert set(got.values()) == expect, got
    if state == "close":   # clos : le scribe lui-même n'écrit plus (hors rouverture)
        assert code(room.note("alice", "x")) == "session_closed"
        assert a.put(f"/sessions/{room.sid}", {"title": "Autre"}).json()["code"] == "session_closed"
        assert code(a.post("/board/groups", {"session_id": room.sid, "name": "G"}, ok=False)) == "session_closed"
        assert code(room.ask("bob", "pause")) == "session_closed"
    else:   # en pause : le scribe garde la main, les demandes restent possibles (D-L61-04)
        assert room.note("alice", "ok").status_code == 201
        assert room.ask("bob", "pause").json()["resume"] is True


@pytest.mark.parametrize("state", ["pause", "close"])
def test_session_less_proposal_and_reaction_respect_pause_and_close(room, state):
    a = room.u["alice"]
    t = a.post("/glossary", {"term": "Moteur"}).json()["id"]
    a.post(f"/sessions/{room.sid}/{state}", {})
    bob = room.u["bob"]
    assert bob.post("/inbox", {"kind": "term", "text": "Hors séance"}, ok=False).status_code == 409
    assert bob.post("/inbox", {"kind": "reaction", "reaction": "agree", "target": {"kind": "term", "id": t}}, ok=False).status_code == 409
    assert bob.post("/inbox", {"kind": "vote", "target": {"kind": "term", "id": t}}, ok=False).status_code == 409


# ---- (2) droits : lecteur, éditeur sans la main, étranger, jeton de place d'autrui ------------------------------------------------

def test_scribe_routes_refuse_reader_editor_without_pen_stranger_and_borrowed_seat(room):
    a = room.u["alice"]
    rid = room.ask("bob", "pause").json()["id"]
    snap = a.post(f"/sessions/{room.sid}/snapshots", {}).json()["id"]
    routes = [("POST", f"/sessions/{room.sid}/pause", {}), ("POST", f"/sessions/{room.sid}/close", {}), ("POST", f"/sessions/{room.sid}/reopen", {}),
              ("POST", f"/sessions/{room.sid}/resume", {}), ("POST", f"/sessions/{room.sid}/snapshots", {}),
              ("DELETE", f"/sessions/{room.sid}/snapshots/{snap}", None), ("POST", f"/requests/{rid}/acknowledge", {}),
              ("POST", f"/requests/{rid}/done", {}), ("POST", f"/requests/{rid}/dismiss", {}), ("POST", f"/requests/{rid}/give-floor", {}),
              ("POST", f"/requests/{rid}/pause-session", {}), ("PUT", "/glossary/t-x/lifecycle", {"session_id": room.sid, "states": []})]
    for who, allowed in (("bob", {403}), ("erin", {403}), ("carol", {409}), ("dave", {404})):
        u = room.u[who]
        for method, path, body in routes:
            for hdr in (u._h(), {**u.h, SEAT: a.seat}):   # sans place, puis avec le jeton du scribe (lié au compte)
                r = u.c.request(method, u.url(path), json=body, headers=hdr)
                assert r.status_code in allowed, (who, method, path, r.status_code, r.text[:80])
    assert a.get(f"/requests?session_id={room.sid}").json()["requests"][0]["status"] == "open"   # rien n'a bougé
    assert a.get(f"/sessions/{room.sid}/snapshots").json()["snapshots"][0]["id"] == snap


def test_ai_settings_are_owner_only_and_traced(room):
    a, c = room.u["alice"], room.u["carol"]
    assert a.delete("/scribe").status_code == 200 and c.take().status_code == 200   # carol : éditrice qui tient la main
    for body in ({"ai_enabled": True}, {"ai_excluded_levels": []}, {"ai_enabled": True, "classification_levels": [{"id": "public"}]},
                 {"ai_enabled": False, "ai_excluded_levels": ["restricted"]}):
        r = c.put("/settings", body)
        assert (r.status_code, code(r)) == (403, "ai_owner_only"), body
    assert room.u["bob"].put("/settings", {"ai_enabled": True}).status_code == 403
    assert a.get("").json()["settings"]["ai_enabled"] is False and a.get("").json()["settings_rights"] == {"ai": True}
    assert c.get("").json()["settings_rights"] == {"ai": False}
    assert a.put("/settings", {"ai_enabled": True, "ai_excluded_levels": ["restricted"]}).status_code == 200   # propriétaire, sans la main
    acts = [(e["action"], e["user"]) for e in c.c.get(f"/api/projects/{room.pid}/activity", headers=c.h).json()]
    assert ("ai_enabled", "alice") in acts and ("ai_excluded_levels", "alice") in acts


def test_editor_cannot_empty_the_owners_ai_exclusions_through_classification_levels(room):
    a, c = room.u["alice"], room.u["carol"]
    levels = [x["id"] for x in a.get("").json()["rule_sheet"]["classification_levels"]]
    assert a.put("/settings", {"ai_enabled": True, "ai_excluded_levels": [levels[-1]]}).status_code == 200
    assert a.delete("/scribe").status_code == 200 and c.take().status_code == 200
    r = c.put("/settings", {"classification_levels": [{"id": x} for x in levels[:-1]]})
    assert (r.status_code, code(r)) == (403, "ai_owner_only")
    assert c.put("/settings", {"classification_levels": [{"id": x} for x in levels]}).status_code == 200   # sans retrait : permis
    assert a.get("").json()["settings"]["ai_excluded_levels"] == [levels[-1]]


def test_krk_never_carries_the_ai_switch_nor_a_foreign_closed_state(room):
    a = room.u["alice"]
    a.put("/settings", {"ai_enabled": True})
    files = good_files(room)
    pj = json.loads(files["project.json"])
    pj["workshop"]["settings"]["ai_enabled"] = True
    pj["workshop"]["sessions"][0]["status"] = "closed"
    files["project.json"] = json.dumps(pj).encode()
    r = do_import(room.u["bob"], pack(files))
    assert r.status_code == 201 and r.json()["project"]["owner"] == "bob"
    assert any(w["code"] == "krk_ai_reset" for w in r.json().get("warnings", []))
    bob = room.u["bob"]
    got = bob.c.get(f"/api/projects/{r.json()['project']['id']}/workshop", headers=bob.h).json()
    assert got["settings"]["ai_enabled"] is False


# ---- (3) IDOR : séances, projets, instantanés, demandes -----------------------------------------------------------------------

def test_no_idor_between_sessions_projects_snapshots_and_requests(room, auth_app):  # noqa: F811
    a = room.u["alice"]
    sid2 = a.post("/sessions", {"title": "Autre séance"}).json()["id"]
    n2 = a.post("/board/notes", {"session_id": sid2, "text": "AUTRE_SEANCE"}).json()["id"]
    g2 = a.post("/board/groups", {"session_id": sid2, "name": "G2"}).json()["id"]
    assert room.ask("bob", "raise_hand", target={"kind": "note", "id": n2}).status_code == 404
    assert room.ask("bob", "raise_hand", target={"kind": "group", "id": g2}).status_code == 404
    rid = room.ask("bob", "clarification", text="x").json()["id"]
    snap = a.post(f"/sessions/{room.sid}/snapshots", {}).json()["id"]
    assert a.get(f"/sessions/{sid2}/snapshots/{snap}").status_code == 404
    assert a.delete(f"/sessions/{sid2}/snapshots/{snap}").status_code == 404
    assert a.get(f"/sessions/{sid2}/snapshots").json()["snapshots"] == []
    ca, ha = login(auth_app, "alice")
    pid2 = ca.post("/api/projects", json={"name": "Autre"}, headers=ha).json()["id"]
    b = Scribe(ca, pid2, ha)
    assert b.take().status_code == 200
    s_b = b.post("/sessions", {"title": "B"}).json()["id"]
    assert b.post(f"/requests/{rid}/done", {}, ok=False).status_code == 404
    assert b.get(f"/sessions/{s_b}/snapshots/{snap}").status_code == 404
    assert b.post("/requests", {"session_id": room.sid, "kind": "pause"}, ok=False).status_code == 404
    cb, hb = login(auth_app, "bob")   # bob n'est pas membre du projet B
    assert cb.get(f"/api/projects/{pid2}/workshop/requests?session_id={s_b}", headers=hb).status_code == 404
    assert cb.post(f"/api/projects/{pid2}/workshop/requests", json={"session_id": s_b, "kind": "pause"}, headers=hb).status_code == 404
    assert room.u["erin"].delete(f"/requests/{rid}").status_code == 403   # seul l'auteur annule
    assert a.delete(f"/requests/{rid}").status_code == 403   # pas même le scribe : il écarte (dismiss)


# ---- (4) fuites : prénom, compte, jeton de place, texte d'une demande ------------------------------------------------------------

def test_projection_and_events_carry_no_account_first_name_participant_id_seat_or_request_text(room):
    a = room.u["alice"]
    note = room.note("alice", "Atelier").json()["id"]
    room.ask("bob", "clarification", text="SECRETTEXTE", participant_id=room.parts["Lina"])
    r = room.ask("erin", "raise_hand", text="TEXTEMAIN", target={"kind": "note", "id": note}).json()
    room.ask("carol", "pause", text="PAUSETXT")
    assert a.post(f"/requests/{r['id']}/give-floor", {}, ok=False).status_code == 200
    a.post(f"/sessions/{room.sid}/pause", {"message": "Pause café"})
    a.post(f"/sessions/{room.sid}/resume", {})
    proj = room.u["bob"].get(f"/sessions/{room.sid}/projection").json()
    blob_p = json.dumps(proj["requests"]) + json.dumps(proj["disagreement_markers"])
    evs = json.dumps(room.u["bob"].get("/events?poll=1&after=0").json())
    for name, blob in (("projection.requests", blob_p), ("événements", evs)):
        for bad in ("SECRETTEXTE", "TEXTEMAIN", "PAUSETXT", a.seat, room.parts["Lina"], room.parts["Marc"], "Lina", "Marc"):
            assert bad not in blob, (name, bad)
        for login_ in ("alice", "bob", "carol", "erin"):
            assert f'"{login_}"' not in blob, (name, login_)
    assert proj["requests"]["floor"]["target"]["label"] == "Atelier" and "text" not in proj["requests"]["floor"]


def test_snapshot_and_report_carry_no_request_author_and_the_wall_part_no_login(room):
    a = room.u["alice"]
    room.note("bob", "Post-it de Bob", name="Bob")
    room.ask("bob", "clarification", text="Q", participant_id=room.parts["Lina"])
    snap = a.post(f"/sessions/{room.sid}/snapshots", {}).json()["id"]
    got = room.u["erin"].get(f"/sessions/{room.sid}/snapshots/{snap}").json()
    assert all(x["author"] == {"login": None, "participant_id": None} and x["handled_by"] is None for x in got["content"]["requests"])
    assert all(n["author"]["login"] is None and n["author"]["name"] == "" for n in got["content"]["notes"])
    assert room.parts["Lina"] not in json.dumps(got["content"]["requests"])


def test_editor_export_does_not_reveal_who_asked_what(room):
    room.ask("bob", "clarification", text="QBOB", participant_id=room.parts["Lina"])
    room.ask("erin", "pause", text="QERIN")
    carol = room.u["carol"]
    z = zipfile.ZipFile(io.BytesIO(carol.c.get(f"/api/projects/{room.pid}/export.krk", headers=carol.h).content))
    authors = [x["author"] for x in json.loads(z.read("workshop/requests.json"))["requests"]]
    assert {x["login"] for x in authors} <= {None, "carol"} or all((x["login"] or "").startswith("participant-") for x in authors)
    assert all(x["participant_id"] is None for x in authors)
    a = room.u["alice"]   # qui tient la main reçoit tout, comme par GET …/requests
    z = zipfile.ZipFile(io.BytesIO(a.c.get(f"/api/projects/{room.pid}/export.krk", headers=a.h).content))
    assert {x["author"]["login"] for x in json.loads(z.read("workshop/requests.json"))["requests"]} == {"bob", "erin"}


def test_reader_export_pseudonymises_other_authors_and_drops_scribe_account(room):
    a = room.u["alice"]
    rid = room.ask("erin", "clarification", text="QERIN", participant_id=room.parts["Marc"]).json()["id"]
    room.ask("bob", "clarification", text="QBOB")
    a.post(f"/requests/{rid}/acknowledge", {})
    bob = room.u["bob"]
    z = zipfile.ZipFile(io.BytesIO(bob.c.get(f"/api/projects/{room.pid}/export.krk", headers=bob.h).content))
    rs = json.loads(z.read("workshop/requests.json"))["requests"]
    other = next(x for x in rs if x["text"] == "QERIN")
    assert other["author"] == {"login": "participant-1", "participant_id": None} and other["handled_by"] is None
    assert next(x for x in rs if x["text"] == "QBOB")["author"]["login"] == "bob"


def test_requester_cannot_pose_as_another_named_participant(room):
    a = room.u["alice"]
    room.ask("bob", "raise_hand", participant_id=room.parts["Lina"])
    room.ask("erin", "raise_hand", participant_id=room.parts["Lina"])   # même identité revendiquée par un second compte
    names = [x["name"] for x in a.get(f"/requests?session_id={room.sid}").json()["requests"]]
    assert names.count("Lina") <= 1
    assert room.ask("bob", "clarification", text="x", participant_id=room.parts["Lina"]).json()["author"]["participant_id"] == room.parts["Lina"]
    assert room.ask("erin", "clarification", text="y", participant_id=room.parts["Lina"]).json()["author"]["participant_id"] is None


# ---- (5) déni de service ----------------------------------------------------------------------------------------------------------

def test_snapshot_reads_load_the_file_once_and_are_rate_limited(room, monkeypatch):
    a = room.u["alice"]
    a.post(f"/sessions/{room.sid}/snapshots", {})
    calls = []
    real = sn.load
    monkeypatch.setattr(sn, "load", lambda pid: (calls.append(1), real(pid))[1])
    bob = room.u["bob"]
    assert bob.get(f"/sessions/{room.sid}/snapshots").status_code == 200
    assert len(calls) == 1
    codes = {bob.get(f"/sessions/{room.sid}/snapshots").status_code for _ in range(120)}
    assert 429 in codes


def test_limits_hold_requests_and_snapshots_rates_counts_and_sizes(room):
    a = room.u["alice"]
    limiter.reset()
    codes = [room.ask("bob", k, text="x").status_code for k in ("pause", "clarification", "raise_hand")]
    assert codes == [201, 201, 201] and code(room.ask("bob", "pause")) == "request_already_open"
    assert code(a.post(f"/sessions/{room.sid}/snapshots", {"label": "x" * 121}, ok=False)) == "too_long"
    for i in range(12):
        r = a.post(f"/sessions/{room.sid}/snapshots", {"label": f"s{i}"}, ok=False)
    assert code(r) in ("snapshot_rate", "snapshot_limit") and r.status_code in (409, 429)
    assert code(room.ask("erin", "clarification", text="x" * 121)) == "too_long"


def test_closing_a_full_store_drops_manual_snapshots_never_the_closing_one(room, monkeypatch):
    monkeypatch.setitem(sn.LIMITS, "per_minute", 1000)
    a = room.u["alice"]
    limiter.reset()
    for i in range(sn.LIMITS["per_session"]):
        assert a.post(f"/sessions/{room.sid}/snapshots", {"label": f"m{i}"}, ok=False).status_code == 201
    assert code(a.post(f"/sessions/{room.sid}/snapshots", {}, ok=False)) == "snapshot_limit"
    out = a.post(f"/sessions/{room.sid}/close", {}).json()
    assert len(out["dropped"]) == 1 and out["snapshot"]["kind"] == "closing"
    assert code(a.post(f"/sessions/{room.sid}/snapshots", {}, ok=False)) == "snapshot_limit"
    assert a.delete(f"/sessions/{room.sid}/snapshots/{out['snapshot']['id']}").json()["code"] == "snapshot_protected"


@pytest.mark.parametrize("mut", ["participants", "timers", "phase", "excluded"])
def test_krk_import_replays_session_bounds(room, mut):
    files = good_files(room)
    pj = json.loads(files["project.json"])
    s = pj["workshop"]["sessions"][0]
    if mut == "participants":
        s["participants"] = [{"id": f"p-{i}", "first_name": "A", "role": "x"} for i in range(2000)]
    elif mut == "timers":
        s["timers"] = {str(i): {"planned_min": 5, "elapsed_s": 0} for i in range(2000)}
    elif mut == "phase":
        s["phase"] = "x" * 50_000
    else:
        pj["workshop"]["settings"]["ai_excluded_levels"] = ["inconnu"]
    files["project.json"] = json.dumps(pj).encode()
    assert do_import(room.u["bob"], pack(files)).status_code == 422


def test_krk_snapshots_and_requests_hostile_archives_are_refused(room):
    a = room.u["alice"]
    room.ask("bob", "raise_hand", text="T")
    a.post(f"/sessions/{room.sid}/snapshots", {"label": "base"})
    base = good_files(room)
    assert "workshop/snapshots.json" in base and "workshop/requests.json" in base
    snaps = json.loads(base["workshop/snapshots.json"])
    reqs = json.loads(base["workshop/requests.json"])

    def attempt(name, fn, want=422):
        s, r = json.loads(json.dumps(snaps)), json.loads(json.dumps(reqs))
        fn(s, r)
        files = dict(base)
        files["workshop/snapshots.json"], files["workshop/requests.json"] = json.dumps(s).encode(), json.dumps(r).encode()
        got = do_import(room.u["bob"], pack(files))
        assert got.status_code == want, (name, got.status_code, got.text[:120])

    attempt("ok", lambda s, r: None, 201)
    attempt("auteur dans un instantané", lambda s, r: s["snapshots"][0]["content"].update(requests=[{**reqs["requests"][0], "author": {"login": "alice", "participant_id": None}}]))
    attempt("séance inconnue (instantané)", lambda s, r: s["snapshots"][0].update(session_id="s-inconnue"))
    attempt("taille déclarée fausse", lambda s, r: s["snapshots"][0].update(size=1))
    attempt("libellé trop long", lambda s, r: s["snapshots"][0].update(label="x" * 500))
    attempt("bidi dans l'instantané", lambda s, r: s["snapshots"][0].update(label="a‮b"))
    attempt("séance inconnue (demande)", lambda s, r: r["requests"][0].update(session_id="s-inconnue"))
    attempt("texte multiligne", lambda s, r: r["requests"][0].update(text="a\nb"))
    attempt("deux mains", lambda s, r: r["requests"].extend([{**r["requests"][0], "id": f"rq-{i}", "floor": True, "status": "acknowledged"} for i in range(2)]))
    attempt("doublon d'identifiant", lambda s, r: r["requests"].append(dict(r["requests"][0])))
    attempt("statut hors modèle", lambda s, r: r["requests"][0].update(status="approved"))
    attempt("cible sur une pause", lambda s, r: r["requests"][0].update(kind="pause", target={"kind": "term", "id": "t", "label": "x"}))
    attempt("plafond de séance", lambda s, r: r["requests"].extend([{**r["requests"][0], "id": f"rq-x{i}", "status": "done"} for i in range(301)]))


def test_krk_snapshot_file_bombs_are_refused(room):
    base = good_files(room)
    for payload in (b'{"snapshots":[' + b" " * (12 * 1024 * 1024) + b"]}", b"[" * 100_000):
        files = {**base, "workshop/snapshots.json": payload}
        assert do_import(room.u["bob"], pack(files)).status_code in (413, 422)


# ---- (6) entrées hostiles : libellés de phase, consignes, demandes, états, messages ----------------------------------------------

def test_hostile_texts_are_stored_inert_and_exports_stay_inert(room):
    a = room.u["alice"]
    r = a.put(f"/sessions/{room.sid}", {"agenda": agenda({"label": NASTY[:80], "instruction": NASTY[:300], "planned_min": 5}), "lifecycle_enabled": True})
    assert r.status_code == 200, r.text
    for label in ("a‮b", "a\x00b", "a​b"):
        assert code(a.put(f"/sessions/{room.sid}", {"agenda": agenda({"label": label, "planned_min": 5})})) in ("bad_chars", None)
    assert a.post(f"/sessions/{room.sid}/snapshots", {"label": NASTY[:120]}, ok=False).status_code == 201
    assert a.post(f"/sessions/{room.sid}/pause", {"message": NASTY[:200]}).status_code == 200
    assert "{title}" in room.note("bob", "x").json()["detail"] and room.note("bob", "x").status_code == 409   # accolades : pas de second formatage
    a.post(f"/sessions/{room.sid}/resume", {})
    note = room.note("alice", NASTY[:100]).json()["id"]
    assert room.ask("bob", "clarification", text=NASTY[:120]).status_code == 201
    assert room.ask("erin", "raise_hand", text=NASTY[:120], target={"kind": "note", "id": note}).status_code == 201
    for who in ("bob", "alice"):
        u = room.u[who]
        base = f"/api/projects/{room.pid}/workshop/exports/sessions/{room.sid}/report"
        rd, rp = u.c.get(f"{base}?format=docx", headers=u.h), u.c.get(f"{base}?format=pdf", headers=u.h)
        assert rd.status_code == 200 and rp.status_code == 200
        doc = _docx_parts(rd.content)["word/document.xml"].decode()
        assert "<w:fldSimple" not in doc and "w:instrText" not in doc and "<w:hyperlink" not in doc
        assert not [m for m in (b"/JS", b"/URI", b"/Launch", b"/EmbeddedFile", b"/OpenAction") if m in rp.content]


def test_no_5xx_on_hostile_shapes_of_the_new_routes(room):
    a = room.u["alice"]
    t = a.post("/glossary", {"term": "Moteur"}).json()["id"]
    weird = [None, [], {}, [1], {"a": 1}, "", "x" * 5000, 10**30, -1, 1.5, True, "‮", {"kind": ["x"], "id": {}}, "{title}"]
    bad = []

    def chk(method, path, body, who="alice"):
        u = room.u[who]
        r = u.c.request(method, u.url(path), json=body, headers=u._h())
        if r.status_code >= 500:
            bad.append((method, path, repr(body)[:50], r.status_code))
    for w in weird:
        for body in ({"session_id": room.sid, "kind": w}, {"session_id": w, "kind": "pause"}, {"session_id": room.sid, "kind": "raise_hand", "target": w},
                     {"session_id": room.sid, "kind": "raise_hand", "text": w}, {"session_id": room.sid, "kind": "raise_hand", "participant_id": w}, w):
            chk("POST", "/requests", body, "bob")
        for path in (f"/sessions/{room.sid}/snapshots", f"/sessions/{room.sid}/pause", f"/sessions/{room.sid}/close"):
            chk("POST", path, w)
            chk("POST", path, {"label": w, "message": w})
        chk("PUT", f"/sessions/{room.sid}", {"agenda": w})
        chk("PUT", f"/sessions/{room.sid}", {"agenda": [w]})
        chk("PUT", f"/sessions/{room.sid}", {"agenda": [{"builtin": "framing", "label": w, "instruction": w, "planned_min": w, "enabled": w, "id": w}]})
        chk("PUT", f"/sessions/{room.sid}", {"agenda_template": w, "phase": w, "lifecycle_enabled": w, "phase_minutes": w})
        chk("PUT", f"/glossary/{t}/lifecycle", {"session_id": w, "states": w, "transitions": w})
        chk("PUT", f"/glossary/{t}/lifecycle", {"session_id": room.sid, "states": [{"label": w}], "transitions": [w]})
        chk("PUT", "/settings", {"ai_enabled": w, "ai_excluded_levels": w, "classification_levels": w})
        chk("POST", "/inbox", {"kind": "term", "session_id": w, "text": "x"}, "bob")
    for pid in ("x" * 3000, "%00", "..", "{title}"):
        for act in ("acknowledge", "done", "dismiss", "give-floor", "pause-session"):
            chk("POST", f"/requests/{pid}/{act}", {})
        chk("GET", f"/sessions/{pid}/snapshots/{pid}", None)
    assert not bad, bad


def test_agenda_cannot_be_abused(room):
    a = room.u["alice"]
    over = agenda(*[{"label": f"P{i}", "planned_min": 5} for i in range(4)])
    assert code(a.put(f"/sessions/{room.sid}", {"agenda": over})) == "agenda_too_many_custom"
    assert code(a.put(f"/sessions/{room.sid}", {"agenda": agenda({"label": "P", "planned_min": 481})})) == "bad_value"
    assert code(a.put(f"/sessions/{room.sid}", {"agenda": agenda({"id": "x-deadbeef", "label": "P"})})) == "bad_value"   # identifiant inventé
    assert code(a.put(f"/sessions/{room.sid}", {"agenda": agenda()[:5]})) == "agenda_builtin_missing"
    assert code(a.put(f"/sessions/{room.sid}", {"agenda": [{**x, "enabled": False} for x in agenda()]})) in ("agenda_empty", "agenda_current_phase")


# ---- (7) IA : les nouveaux champs ne partent pas, le garde-fou de méthode tient --------------------------------------------------

def test_ai_payload_never_carries_agenda_labels_instructions_requests_or_lifecycle(room):
    from ontoforge.workshop import krakie_ai as kai
    a = room.u["alice"]
    a.put(f"/sessions/{room.sid}", {"agenda": agenda({"label": "LIBELLE_PERSO", "instruction": "CONSIGNE_PERSO", "planned_min": 5}), "lifecycle_enabled": True})
    room.ask("bob", "clarification", text="TEXTE_DEMANDE")
    a.post(f"/sessions/{room.sid}/pause", {"message": "MESSAGE_PAUSE"})
    p = store.get(room.pid)
    s = next(x for x in p.workshop.sessions if x.id == room.sid)
    for role in kai.ROLES:
        data, _ = kai.payload(room.pid, p.workshop, s, role)
        blob = json.dumps(data, ensure_ascii=False)
        for bad in ("LIBELLE_PERSO", "CONSIGNE_PERSO", "TEXTE_DEMANDE", "MESSAGE_PAUSE", "bob", "alice"):
            assert bad not in blob, (role, bad)


def test_method_gate_new_write_routes_require_if_match_and_new_routes_are_classified(room):
    a = room.u["alice"]
    h = {k: v for k, v in a._h().items() if k != "If-Match"}
    for path in ("pause", "resume", "close", "reopen"):
        assert a.c.post(a.url(f"/sessions/{room.sid}/{path}"), json={}, headers=h).status_code == 428
    assert a.c.put(a.url("/settings"), json={"ai_enabled": True}, headers=h).status_code == 428
    from ontoforge.collab.routes import ROUTES
    new = [k for k in ROUTES if "/requests" in k[1] or "/snapshots" in k[1] or k[1].endswith(("/pause", "/resume", "/close", "/reopen", "/lifecycle"))]
    assert len(new) >= 16


# ---- (8) robustesse ---------------------------------------------------------------------------------------------------------------

def test_reader_export_survives_a_corrupt_requests_file(room):
    room.ask("bob", "clarification", text="x")
    store.write_file(room.pid, "workshop-requests.json", "{not json")
    bob = room.u["bob"]
    try:
        r = bob.c.get(f"/api/projects/{room.pid}/export.krk", headers=bob.h)
    except Exception:
        pytest.fail("500 non géré")
    assert (r.status_code, r.json()["code"]) == (409, "krk_requests_unreadable")
    store.write_file(room.pid, "workshop-requests.json", "")   # vide : traité comme absent
    r = bob.c.get(f"/api/projects/{room.pid}/export.krk", headers=bob.h)
    assert r.status_code == 200 and "workshop/requests.json" not in zipfile.ZipFile(io.BytesIO(r.content)).namelist()


def test_markers_event_is_small():
    """SEC-L60-07 (corrigé) : l'événement ``markers.changed`` porte des identifiants bornés et un compteur, sans libellé."""
    from ontoforge.workshop import disagreements as dz
    from ontoforge.workshop.model import Disagreement, GlossaryTerm
    t = "2026-01-01T00:00:00+00:00"
    terms = [GlossaryTerm(id=f"t-{i}", term=("T" * 119) + str(i % 10), created_at=t, updated_at=t) for i in range(600)]
    ws = WorkshopState(glossary=terms, disagreements=[Disagreement(id=f"d-{i}", session_id="s", kind="two_words", term_id=f"t-{2 * i}", other_term_id=f"t-{2 * i + 1}",
                                                                   term_text="x", other_term_text="y", status="open", created_at=t, updated_at=t) for i in range(300)])
    ev = dz.markers_event(dz.markers(ws, None, None))
    assert len(json.dumps(ev)) < 4 * 1024 and ev["count"] >= 300 and ev["truncated"] is True
    assert "T" * 119 not in json.dumps(ev)   # aucun libellé


def test_closed_session_is_read_only_for_disagreements_too(room):
    """SEC-L60-09 (corrigé) : séance close = lecture seule pour tous, modification et suppression des désaccords comprises."""
    a = room.u["alice"]
    t1 = a.post("/glossary", {"term": "Moteur"}).json()["id"]
    t2 = a.post("/glossary", {"term": "Engin"}).json()["id"]
    d = a.post("/disagreements", {"session_id": room.sid, "kind": "two_words", "term_id": t1, "other_term_id": t2}).json()["id"]
    assert a.post(f"/sessions/{room.sid}/close", {}).status_code == 200
    assert code(a.put(f"/disagreements/{d}", {"reason": "x"})) == "session_closed"
    assert a.delete(f"/disagreements/{d}").json()["code"] == "session_closed"
    assert a.post(f"/sessions/{room.sid}/reopen", {}).status_code == 200
    assert a.put(f"/disagreements/{d}", {"reason": "x"}).status_code == 200
