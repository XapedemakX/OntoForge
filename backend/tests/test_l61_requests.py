"""L61 : demandes des participants (pause, clarification, main levée). Contrat : journal/L61/contrat.md, CONTRACTS.md §22.4.

Droits (tout membre demande, l'auteur seul annule, le scribe traite), limites (une active par type et par compte, dix par
séance, débit), pause et clôture de séance, file des mains levées et parole, pause de séance en un geste depuis une demande,
vue projetée et événements sans compte ni prénom, astuce « une clarification attend », instantanés, compte rendu, .krk.
"""
from __future__ import annotations

import io
import json
import zipfile

import pytest

from ontoforge.projects import krk, store
from ontoforge.workshop import requests as rq
from ontoforge.workshop import tips
from ontoforge.workshop.model import WorkshopState

from tests.test_l59_secu_wall import Room, auth_app  # noqa: F401  (fixture)


class Workshop(Room):
    """La salle de L59 (alice propriétaire et scribe, carol éditrice, bob et erin lecteurs, dave étranger), avec deux
    participants nommés dans la séance."""

    def __init__(self, app):
        super().__init__(app)
        out = self.alice.put(f"/sessions/{self.sid}", {"participants": [{"first_name": "Lina", "role": "experte"},
                                                                         {"first_name": "Marc", "role": "référent"}]}).json()
        self.parts = {x["first_name"]: x["id"] for x in out["participants"]}

    def ask(self, who, kind="raise_hand", **kw):
        return self.u[who].post("/requests", {"session_id": self.sid, "kind": kind, **kw}, ok=False)

    def act(self, who, rid, action):
        return self.u[who].post(f"/requests/{rid}/{action}", {}, ok=False)

    def events(self, last):
        return [(e["type"], e["data"]) for e in self.alice.get(f"/events?poll=1&after={last}").json()["events"]]

    def last(self):
        return self.alice.get().json()["last_event_id"]


@pytest.fixture
def room(auth_app):  # noqa: F811
    return Workshop(auth_app)


def code(r):
    return r.json().get("code")


# ---- création, annulation, droits ------------------------------------------------------------------------------------------

def test_any_member_asks_author_set_by_server(room):
    note = room.note("alice", "Atelier").json()["id"]
    r = room.ask("bob", "raise_hand", target={"kind": "note", "id": note}, text="Sur ce point", participant_id=room.parts["Lina"])
    assert r.status_code == 201, r.text
    x = r.json()
    assert x["author"] == {"login": "bob", "participant_id": room.parts["Lina"]} and x["status"] == "open" and x["rank"] == 1
    assert x["target"] == {"kind": "note", "id": note, "label": "Atelier"} and x["name"] == ""   # prénom : scribe seulement
    for forged in ({"author": {"login": "alice"}}, {"status": "done"}, {"floor": True}, {"resume": True}, {"created_at": "x"}):
        assert code(room.ask("erin", "clarification", text="x", **forged)) == "unknown_field"
    assert code(room.ask("erin", participant_id="p-inconnu")) == "bad_value"
    assert room.u["dave"].post("/requests", {"session_id": room.sid, "kind": "pause"}, ok=False).status_code == 404   # étranger


def test_inputs_are_bounded(room):
    other = room.alice.post("/sessions", {"title": "Autre"}).json()["id"]
    foreign = room.u["alice"].post("/board/notes", {"session_id": other, "text": "Ailleurs"}).json()["id"]
    assert code(room.ask("bob", target={"kind": "note", "id": foreign})) == "request_target_not_found"
    assert code(room.ask("bob", target={"kind": "term", "id": "t-absent"})) == "request_target_not_found"
    assert code(room.ask("bob", target={"kind": "link", "id": "x"})) == "bad_value"
    assert code(room.ask("bob", "pause", target={"kind": "note", "id": foreign})) == "bad_value"
    assert code(room.ask("bob", "clarification")) == "request_subject_required"
    assert code(room.ask("bob", text="x" * 121)) == "too_long"
    for bad in ("deux\nlignes", "a‮b", "a\x00b"):
        assert code(room.ask("bob", text=bad)) == "bad_chars"
    assert code(room.ask("bob", "urgent")) == "bad_value"
    # texte gardé tel quel (échappé à l'affichage et dans les exports)
    r = room.ask("bob", "clarification", text="<b>gras</b> & co")
    assert r.status_code == 201 and r.json()["text"] == "<b>gras</b> & co"


def test_cancel_by_author_only(room):
    rid = room.ask("bob", "clarification", text="Le sens de ce mot ?").json()["id"]
    assert code(room.u["erin"].delete(f"/requests/{rid}")) == "request_not_author"
    assert code(room.u["alice"].delete(f"/requests/{rid}")) == "request_not_author"   # le scribe écarte, il n'annule pas
    r = room.u["bob"].delete(f"/requests/{rid}")
    assert r.status_code == 200 and r.json()["status"] == "dismissed" and r.json()["cancelled"] is True
    assert code(room.u["bob"].delete(f"/requests/{rid}")) == "request_bad_transition"
    assert room.ask("bob", "clarification", text="Autre chose").status_code == 201   # plus d'active : une nouvelle est possible


def test_scribe_actions_need_role_then_pen(room):
    rid = room.ask("bob", "clarification", text="?").json()["id"]
    assert room.act("bob", rid, "acknowledge").status_code == 403   # lecteur
    assert code(room.act("carol", rid, "acknowledge")) == "scribe_busy"   # éditrice sans la main (alice la tient)
    r = room.act("alice", rid, "acknowledge")
    assert r.status_code == 200 and r.json()["status"] == "acknowledged" and r.json()["handled_by"] == "alice"
    assert code(room.act("alice", rid, "acknowledge")) == "request_bad_transition"
    assert code(room.act("alice", rid, "give-floor")) == "request_bad_transition"   # pas une main levée
    assert room.act("alice", rid, "done").json()["status"] == "done"
    assert code(room.act("alice", rid, "dismiss")) == "request_bad_transition"
    rid2 = room.ask("bob", "raise_hand").json()["id"]
    assert room.act("alice", rid2, "dismiss").json()["status"] == "dismissed"
    assert room.act("alice", "rq-absent", "done").status_code == 404


# ---- limites ---------------------------------------------------------------------------------------------------------------

def test_one_active_per_kind_and_ten_per_session(room):
    assert room.ask("bob", "raise_hand").status_code == 201
    r = room.ask("bob", "raise_hand")
    assert r.status_code == 409 and code(r) == "request_already_open"
    assert room.ask("bob", "clarification", text="?").status_code == 201 and room.ask("bob", "pause").status_code == 201
    for who in ("alice", "carol"):
        for k in ("pause", "raise_hand"):
            assert room.ask(who, k).status_code == 201
        assert room.ask(who, "clarification", text="?").status_code == 201
    assert room.ask("erin", "pause").status_code == 201   # dixième
    r = room.ask("erin", "raise_hand")
    assert r.status_code == 409 and code(r) == "request_limit" and r.json()["max"] == 10


def test_creation_rate(room, monkeypatch):
    monkeypatch.setitem(rq.LIMITS, "per_minute", 2)
    rid = room.ask("bob").json()["id"]
    room.u["bob"].delete(f"/requests/{rid}")
    assert room.ask("bob").status_code == 201
    r = room.ask("bob", "pause")
    assert r.status_code == 429 and code(r) == "request_rate"


# ---- file des mains levées, parole, vue projetée -----------------------------------------------------------------------------

def test_raised_hands_queue_and_floor(room):
    last = room.last()
    term = room.alice.post("/glossary", {"term": "Ordre de travail"}).json()["id"]
    ids = [room.ask(w, target={"kind": "term", "id": term} if w == "erin" else None).json()["id"] for w in ("bob", "erin", "carol")]
    lst = room.alice.get(f"/requests?session_id={room.sid}").json()
    assert [q["id"] for q in lst["queue"]] == ids and [q["rank"] for q in lst["queue"]] == [1, 2, 3]
    assert lst["counts"] == {"pause": 0, "resume": 0, "clarification": 0, "raise_hand": 3, "open": 3}
    r = room.act("alice", ids[1], "give-floor").json()
    assert r["floor"] is True and r["status"] == "acknowledged"
    r = room.act("alice", ids[2], "give-floor").json()
    assert r["floor"] is True
    lst = room.alice.get(f"/requests?session_id={room.sid}").json()
    byid = {x["id"]: x for x in lst["requests"]}
    assert byid[ids[1]]["status"] == "done" and byid[ids[1]]["floor"] is False   # la parole précédente est traitée
    assert [q["id"] for q in lst["queue"]] == [ids[0], ids[2]]
    proj = room.alice.get(f"/sessions/{room.sid}/projection").json()["requests"]
    assert proj["floor"]["id"] == ids[2] and proj["counts"]["raise_hand"] == 2 and proj["queue"][0]["rank"] == 1
    types = [t for t, _ in room.events(last)]
    assert types.count("request.created") == 3 and types.count("request.updated") == 3


def test_no_first_name_or_account_on_projection_events_or_for_others(room):
    last = room.last()
    note = room.note("alice", "Atelier").json()["id"]
    rid = room.ask("bob", "raise_hand", target={"kind": "note", "id": note}, participant_id=room.parts["Lina"], text="Sur ce point").json()["id"]
    room.ask("erin", "clarification", text="Définition ?", participant_id=room.parts["Marc"])
    room.act("alice", rid, "give-floor")
    proj = room.u["bob"].get(f"/sessions/{room.sid}/projection").json()["requests"]
    blob = json.dumps(proj, ensure_ascii=False)
    for leak in ("Lina", "Marc", "bob", "erin", "alice", "login", "participant_id", room.parts["Lina"]):
        assert leak not in blob, leak
    assert proj["queue"][0]["target"] == {"kind": "note", "label": "Atelier"}
    # D-L61-07: the free text of a request never reaches the projected screen.
    assert all("text" not in q for q in proj["queue"]) and "Sur ce point" not in blob and "Définition" not in blob
    evs = json.dumps([d for t, d in room.events(last) if t.startswith("request.")], ensure_ascii=False)
    for leak in ("Lina", "Marc", "bob", "erin", "login", "participant_id", "Sur ce point", "Définition"):
        assert leak not in evs, leak
    # un autre membre ne voit que ses demandes ; le scribe voit le prénom résolu
    mine = room.u["erin"].get(f"/requests?session_id={room.sid}").json()
    assert [x["author"]["login"] for x in mine["requests"]] == ["erin"] and mine["requests"][0]["name"] == ""
    assert mine["mine"]["clarification"] and mine["mine"]["raise_hand"] is None
    assert "Lina" not in json.dumps(mine, ensure_ascii=False)
    full = room.alice.get(f"/requests?session_id={room.sid}").json()
    assert {x["name"] for x in full["requests"]} == {"Lina", "Marc"} and full["scribe"] is True


# ---- pause et clôture de séance ----------------------------------------------------------------------------------------------

def test_pause_request_stops_nothing_until_the_scribe_decides(room):
    rid = room.ask("bob", "pause", text="Cinq minutes ?").json()["id"]
    s = next(x for x in room.alice.get().json()["sessions"] if x["id"] == room.sid)
    assert s["status"] == "live"   # une demande n'arrête rien toute seule
    other = room.ask("erin").json()["id"]
    assert code(room.act("alice", other, "pause-session")) == "request_bad_transition"
    assert room.u["bob"].post(f"/requests/{rid}/pause-session", {}, ok=False).status_code == 403
    last = room.last()
    r = room.alice.post(f"/requests/{rid}/pause-session", {"message": "Retour à 10 h 30"}).json()
    assert r["session"]["status"] == "paused" and r["session"]["pause_message"] == "Retour à 10 h 30" and r["request"]["status"] == "done"
    assert ("session.paused" in [t for t, _ in room.events(last)])
    # en pause : les participants demandent encore (reprise, clarification), mais n'écrivent pas au mur
    assert code(room.note("bob", "x")) == "session_paused"
    r = room.ask("bob", "pause")
    assert r.status_code == 201 and r.json()["resume"] is True
    assert room.ask("erin", "clarification", text="Le mot du tableau ?").status_code == 201
    counts = room.alice.get(f"/requests?session_id={room.sid}").json()["counts"]
    assert counts["resume"] == 1 and counts["pause"] == 0
    assert room.act("alice", other, "acknowledge").status_code == 200   # le scribe traite pendant la pause
    out = room.alice.post(f"/requests/{r.json()['id']}/pause-session", {}).json()
    assert out["session"]["status"] == "live" and out["request"]["status"] == "done"
    # séance déjà en cours : une demande de pause appliquée deux fois n'existe pas ; une pause sur séance en pause est refusée
    p2 = room.ask("carol", "pause").json()["id"]
    room.alice.post(f"/sessions/{room.sid}/pause", {})
    assert code(room.alice.post(f"/requests/{p2}/pause-session", {}, ok=False)) == "session_bad_transition"


def test_closed_session_refuses_everything(room):
    rid = room.ask("bob", "clarification", text="?").json()["id"]
    room.alice.post(f"/sessions/{room.sid}/close", {})
    r = room.ask("erin", "raise_hand")
    assert r.status_code == 409 and code(r) == "session_closed"
    assert code(room.act("alice", rid, "acknowledge")) == "session_closed"
    assert code(room.u["bob"].delete(f"/requests/{rid}")) == "session_closed"
    assert room.u["bob"].get(f"/requests?session_id={room.sid}").status_code == 200   # la lecture reste


# ---- astuce de l'animateur --------------------------------------------------------------------------------------------------

def _age(pid, rid, seconds):
    from ontoforge.workshop.service import iso, now
    import datetime as dt
    st = rq.load(pid)
    for x in st.requests:
        if x.id == rid:
            x.created_at = iso(now() - dt.timedelta(seconds=seconds))
    rq.save(pid, st)


def test_clarification_waiting_tip(room):
    tips.reset()
    room.alice.put(f"/sessions/{room.sid}", {"krakie": {"volume": "discreet", "facilitator": True}})
    rid = room.ask("bob", "clarification", text="Le sens de ce mot ?").json()["id"]
    assert room.alice.get(f"/sessions/{room.sid}/projection").json()["requests"]["tip"] is None
    _age(room.pid, rid, 200)
    tip = room.alice.get(f"/sessions/{room.sid}/projection").json()["requests"]["tip"]
    assert tip["id"] == "clarification_waiting" and tip["waiting_s"] >= 180
    out = room.alice.post("/krakie/tips", {"session_id": room.sid}).json()
    assert out["tip"]["id"] == "clarification_waiting" and out["tip"]["targets"] == [{"kind": "request", "id": rid}]
    assert "Lina" not in json.dumps(out) and "bob" not in json.dumps(out)
    room.act("alice", rid, "done")
    assert room.alice.get(f"/sessions/{room.sid}/projection").json()["requests"]["tip"] is None


# ---- instantanés, compte rendu, suppression de séance --------------------------------------------------------------------------

def test_snapshot_and_report_carry_requests_without_names(room):
    from tests.test_l59_exports import docx_text
    term = room.alice.post("/glossary", {"term": "Ordre de travail"}).json()["id"]
    room.ask("bob", "clarification", target={"kind": "term", "id": term}, text="Qui le crée ?", participant_id=room.parts["Lina"])
    rid = room.ask("erin", "pause").json()["id"]
    room.u["erin"].delete(f"/requests/{rid}")
    snap = room.alice.post(f"/sessions/{room.sid}/snapshots", {"label": "Point"}).json()
    assert snap["counts"]["requests"] == 2
    full = room.alice.get(f"/sessions/{room.sid}/snapshots/{snap['id']}").json()
    assert all(x["author"] == {"login": None, "participant_id": None} and x["handled_by"] is None for x in full["content"]["requests"])
    d = room.alice.c.get(f"/api/projects/{room.pid}/workshop/exports/sessions/{room.sid}/report", params={"format": "docx"})
    assert d.status_code == 200, d.text
    txt = docx_text(d.content)
    for expect in ("11. Demandes des participants", "clarification", "terme : Ordre de travail", "Qui le crée ?", "annulée par son auteur"):
        assert expect in txt, expect
    from ontoforge.workshop import exports_content as ec
    doc = ec.session_report(store.get(room.pid), room.sid, "fr")
    i = next(k for k, b in enumerate(doc.blocks) if getattr(b, "text", "").startswith("11. "))
    section = json.dumps([getattr(b, "rows", None) or getattr(b, "text", "") for b in doc.blocks[i:]], ensure_ascii=False)
    assert "Qui le crée ?" in section
    for leak in ("Lina", "bob", "erin", room.parts["Lina"]):
        assert leak not in section, leak


def test_deleting_a_session_removes_its_requests(room):
    sid2 = room.alice.post("/sessions", {"title": "Courte"}).json()["id"]
    room.u["bob"].post("/requests", {"session_id": sid2, "kind": "raise_hand"})
    assert any(x.session_id == sid2 for x in rq.load(room.pid).requests)
    room.alice.delete(f"/sessions/{sid2}")
    assert not any(x.session_id == sid2 for x in rq.load(room.pid).requests)


# ---- .krk ------------------------------------------------------------------------------------------------------------------

def test_krk_reader_export_pseudonymises_others(room):
    room.ask("alice", "raise_hand")
    room.ask("bob", "clarification", text="?", participant_id=room.parts["Lina"])
    z = zipfile.ZipFile(io.BytesIO(room.u["bob"].c.get(f"/api/projects/{room.pid}/export.krk", headers=room.u["bob"].h).content))
    st = json.loads(z.read(krk.REQUESTS))["requests"]
    logins = {x["author"]["login"] for x in st}
    assert "bob" in logins and "alice" not in logins and any(v.startswith("participant-") for v in logins)
    assert all(x["handled_by"] is None for x in st if x["author"]["login"] != "bob")
    zf = zipfile.ZipFile(io.BytesIO(room.alice.c.get(f"/api/projects/{room.pid}/export.krk", headers=room.alice.h).content))
    assert {x["author"]["login"] for x in json.loads(zf.read(krk.REQUESTS))["requests"]} == {"alice", "bob"}


def _store(sid, n, **kw):
    t = "2026-12-07T10:00:00+00:00"
    kw = {"kind": "raise_hand", **kw}
    return rq.RequestStore(requests=[rq.ParticipantRequest(id=f"rq-{i:08x}", session_id=sid, created_at=t, updated_at=t,
                                                          author=rq.RequestAuthor(login=f"u{i}"), **kw) for i in range(n)])


def test_krk_bounds_replayed():
    from ontoforge.workshop.model import Session
    t = "2026-12-07T10:00:00+00:00"
    ws = WorkshopState(sessions=[Session(id="s1", title="S", created_at=t, updated_at=t)])
    assert rq.problems(_store("s1", 10), ws) is None
    assert rq.problems(_store("s1", 11), ws) == "requests.active_per_session"
    assert rq.problems(_store("s9", 1), ws) == "requests.session"
    assert rq.problems(_store("s1", 1, text="x" * 121), ws) == "requests.text"
    assert rq.problems(_store("s1", 2, floor=True, status="acknowledged"), ws) == "requests.floor"
    assert rq.problems(_store("s1", 1, kind="pause", target={"kind": "term", "id": "t1"}), ws) == "requests.target"
    two = _store("s1", 2)
    two.requests[1].author.login = "u0"
    assert rq.problems(two, ws) == "requests.active_per_author_kind"
    assert rq.problems(_store("s1", 301, status="done"), ws) == "requests.kept_per_session"


def test_krk_import_refuses_out_of_bounds(room):
    data = room.alice.c.get(f"/api/projects/{room.pid}/export.krk", headers=room.alice.h).content
    zin = zipfile.ZipFile(io.BytesIO(data))
    files = {n: zin.read(n) for n in zin.namelist() if n != "manifest.json"}
    files[krk.REQUESTS] = _store(room.sid, 11).model_dump_json().encode()
    from tests.test_l59_krk import _manifest, _zip
    bad = _zip(files, _manifest(files))
    r = room.alice.c.post("/api/projects/import-krk", files={"file": ("p.krk", bad, "application/zip")}, headers=room.alice.h)
    assert r.status_code == 422 and r.json()["code"] == "krk_invalid", r.text
    assert store.exists(room.pid)
