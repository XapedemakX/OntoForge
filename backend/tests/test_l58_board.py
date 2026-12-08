"""L58 : tableau blanc Data Therapy (CONTRACTS.md §22, D-L58-01).

Post-it (nature, texte de 200 caractères au plus, auteur posé par le serveur, position, groupe, phase), groupes nommés,
traits entre groupes, gommettes par personne et par phase (3 par défaut, réglables), bac « en attente » des post-it de
Krakie, droits (lecteur : post-it et gommettes ; groupes, traits et décisions : scribe), vue projetée sans prénom humain.
Exemples neutres (automaint).
"""
from __future__ import annotations

import string

import pytest
from fastapi.testclient import TestClient

from ontoforge.auth import limiter, passwords
from ontoforge.workshop import board

from tests.test_l56_workshop import PW, Scribe, _new


@pytest.fixture
def local(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    for k in ("ONTOFORGE_AUTH", "ONTOFORGE_PUBLIC"):
        monkeypatch.delenv(k, raising=False)
    limiter.reset()
    from ontoforge.main import create_app
    return TestClient(create_app())


@pytest.fixture
def ws(local):
    s = Scribe(local, _new(local))
    assert s.take().status_code == 200
    s.sid = s.post("/sessions", {"title": "Maintenance du parc"}).json()["id"]
    return s


def note(s, text="Véhicule", nature="thing", **kw):
    return s.post("/board/notes", {"session_id": s.sid, "text": text, "nature": nature, **kw}, ok=False)


def test_note_fields_and_wall(ws):
    r = note(ws, "Ordre de réparation", "thing", x=10, y=-20.5, name="Lina")
    assert r.status_code == 201, r.text
    n = r.json()
    assert n["status"] == "wall" and n["phase"] == "framing" and n["author"] == {"kind": "human", "login": "local", "name": "Lina"}
    assert (n["x"], n["y"], n["group_id"]) == (10.0, -20.5, None)
    b = ws.get(f"/board?session_id={ws.sid}").json()
    assert [x["id"] for x in b["notes"]] == [n["id"]] and b["pending"] == []
    for nat in board.NATURES:
        assert note(ws, f"post-it {nat}", nat).status_code == 201


def test_note_input_checks(ws):
    assert note(ws, "x" * 201).json()["code"] == "too_long"
    assert note(ws, "x" * 200).status_code == 201
    assert note(ws, "").json()["code"] == "required"
    assert note(ws, "ok", "opinion").json()["code"] == "bad_value"
    assert note(ws, "a‮b").json()["code"] == "bad_chars"
    assert note(ws, "ok", x=float("1e9")).json()["code"] == "bad_value"
    assert note(ws, "ok", name="Krakie").json()["code"] == "bad_first_name"
    r = ws.post("/board/notes", {"session_id": ws.sid, "text": "ok", "author": {"kind": "krakie"}}, ok=False)
    assert r.json()["code"] == "unknown_field"   # personne ne signe à la place de Krakie
    r = ws.post("/board/notes", {"session_id": ws.sid, "text": "ok", "status": "pending"}, ok=False)
    assert r.json()["code"] == "unknown_field"
    assert ws.post("/board/notes", {"session_id": "s-00000000", "text": "ok"}, ok=False).status_code == 404


def test_groups_links_and_cascade(ws):
    a, b, c = (note(ws, t).json()["id"] for t in ("Véhicule", "Camion", "Atelier"))
    g1 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Véhicule", "note_ids": [a, b]}).json()
    g2 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Atelier", "note_ids": [c]}).json()
    v = ws.get(f"/board?session_id={ws.sid}").json()
    assert {x["id"]: x["group_id"] for x in v["notes"]} == {a: g1["id"], b: g1["id"], c: g2["id"]}
    ln = ws.post("/board/links", {"session_id": ws.sid, "source": g1["id"], "target": g2["id"], "label": "est réparé dans"}).json()
    assert ws.post("/board/links", {"session_id": ws.sid, "source": g1["id"], "target": g2["id"], "label": "EST RÉPARÉ DANS"},
                   ok=False).json()["code"] == "duplicate_link"
    assert ws.post("/board/links", {"session_id": ws.sid, "source": g1["id"], "target": g1["id"]}, ok=False).json()["code"] == "link_same_group"
    assert ws.put(f"/board/groups/{g1['id']}", {"name": "Véhicule du parc"}).json()["name"] == "Véhicule du parc"
    assert ws.put(f"/board/notes/{b}", {"group_id": None}).json()["group_id"] is None
    assert ws.delete(f"/board/groups/{g2['id']}").status_code == 200
    v = ws.get(f"/board?session_id={ws.sid}").json()
    assert v["links"] == [] and next(x for x in v["notes"] if x["id"] == c)["group_id"] is None   # post-it gardé, dégroupé
    assert ws.put(f"/board/links/{ln['id']}", {"label": "x"}).status_code == 404


def test_dots_per_person_and_phase(ws):
    n = note(ws).json()["id"]
    for _ in range(3):   # empilement permis
        assert ws.post("/board/dots", {"session_id": ws.sid, "target": {"kind": "note", "id": n}}, ok=False).status_code == 201
    r = ws.post("/board/dots", {"session_id": ws.sid, "target": {"kind": "note", "id": n}}, ok=False)
    assert r.status_code == 409 and r.json()["code"] == "dots_exhausted"
    v = ws.get(f"/board?session_id={ws.sid}").json()["dots"]
    assert v["tallies"] == {n: 3} and v["used"] == 3 and v["remaining"] == 0 and v["per_person"] == 3
    # nouvelle phase : nouvelles gommettes
    assert ws.put(f"/sessions/{ws.sid}", {"phase": "wrap_up"}).status_code == 200
    assert ws.post("/board/dots", {"session_id": ws.sid, "target": {"kind": "note", "id": n}}, ok=False).status_code == 201
    # réglable par le BA
    assert ws.put(f"/sessions/{ws.sid}", {"dots_per_person": 1}).json()["dots_per_person"] == 1
    assert ws.post("/board/dots", {"session_id": ws.sid, "target": {"kind": "note", "id": n}}, ok=False).json()["code"] == "dots_exhausted"
    assert ws.put(f"/sessions/{ws.sid}", {"dots_per_person": 21}).json()["code"] == "bad_value"
    mine = ws.get(f"/board?session_id={ws.sid}").json()["dots"]["mine"]
    assert ws.delete(f"/board/dots/{mine[0]['id']}").status_code == 200
    # supprimer le post-it emporte ses gommettes
    assert ws.delete(f"/board/notes/{n}").status_code == 200
    assert ws.get(f"/board?session_id={ws.sid}").json()["dots"]["tallies_all"] == {}


def test_krakie_notes_wait_in_the_bin(ws):
    from ontoforge.projects import store
    p = store.get(ws.pid)
    k = board.add_note(ws.pid, p.workshop, {"session_id": ws.sid, "text": "Camion et Poids lourd : même chose ?", "nature": "question"},
                       krakie=True)
    assert k.status == "pending" and k.author.kind == "krakie" and k.author.login is None
    v = ws.get(f"/board?session_id={ws.sid}").json()
    assert v["notes"] == [] and [x["id"] for x in v["pending"]] == [k.id]
    # sans la main : pas de bac, et la projection ne le montre pas
    no_seat = ws.c.get(ws.url(f"/board?session_id={ws.sid}")).json()
    assert no_seat["pending"] == [] and no_seat["notes"] == []
    assert ws.get(f"/sessions/{ws.sid}/projection").json()["board"]["notes"] == []
    # gommette impossible sur un post-it en attente
    assert ws.post("/board/dots", {"session_id": ws.sid, "target": {"kind": "note", "id": k.id}}, ok=False).json()["code"] == "note_not_on_wall"
    r = ws.post(f"/board/notes/{k.id}/accept", {"text": "Camion et poids lourd : même chose ?"})
    assert r.json()["status"] == "wall" and r.json()["decided_by"] == "local"
    assert ws.post(f"/board/notes/{k.id}/accept", {}, ok=False).json()["code"] == "note_decided"
    proj = ws.get(f"/sessions/{ws.sid}/projection").json()["board"]["notes"]
    assert proj[0]["author"] == {"kind": "krakie", "name": "Krakie"}


def test_projection_hides_human_first_names(ws):
    note(ws, "Véhicule", name="Lina")
    proj = ws.get(f"/sessions/{ws.sid}/projection").json()["board"]
    assert proj["notes"][0]["author"] == {"kind": "human", "name": ""} and "Lina" not in str(proj)
    evs = ws.c.get(ws.url("/events?poll=1&after=" + "0-0")).json()
    assert "Lina" not in str(evs)


def test_events_for_board(ws):
    last = ws.get().json()["last_event_id"]
    n = note(ws).json()["id"]
    g = ws.post("/board/groups", {"session_id": ws.sid, "name": "Véhicule", "note_ids": [n]}).json()
    ws.post("/board/dots", {"session_id": ws.sid, "target": {"kind": "group", "id": g["id"]}})
    types = [e["type"] for e in ws.get(f"/events?poll=1&after={last}").json()["events"]]
    assert types == ["note.added", "group.added", "dots.changed"]


def test_session_delete_purges_board(ws):
    note(ws)
    assert ws.delete(f"/sessions/{ws.sid}").status_code == 200
    assert board.load(ws.pid).notes == []


# ---- droits du partage ----------------------------------------------------------------------------------------------------

@pytest.fixture(scope="module")
def auth_app(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    mp.setenv("ONTOFORGE_DATA", str(tmp_path_factory.mktemp("l58")))
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE", "ONTOFORGE_AUTH_ADMINS"):
        mp.delenv(k, raising=False)
    h = passwords.hash_password(PW)
    mp.setenv("ONTOFORGE_AUTH", "password")
    mp.setenv("ONTOFORGE_SECRET_KEY", "".join(string.ascii_letters[:24]) * 2)
    mp.setenv("ONTOFORGE_AUTH_USERS", ";".join(f"{u}:{h}" for u in ("alice", "bob", "carol", "dave")))
    limiter.reset()
    from ontoforge.main import create_app
    yield create_app()
    mp.undo()


def _login(app, name):
    c = TestClient(app, base_url="https://testserver")
    r = c.post("/api/auth/login", json={"username": name, "password": PW})
    assert r.status_code == 200, r.text
    return c, {"X-CSRF-Token": r.json()["csrf"], "If-Match": "*"}


def test_rights_on_the_board(auth_app):
    limiter.reset()
    (ca, ha), (cb, hb), (cd, hd) = (_login(auth_app, u) for u in ("alice", "bob", "dave"))
    pid = ca.post("/api/projects", json={"name": "Garage"}, headers=ha).json()["id"]
    assert ca.post(f"/api/projects/{pid}/access/members", json={"login": "bob", "role": "reader"}, headers=ha).status_code == 200
    alice, bob, dave = Scribe(ca, pid, ha), Scribe(cb, pid, hb), Scribe(cd, pid, hd)
    alice.take()
    sid = alice.post("/sessions", {"title": "Atelier"}).json()["id"]
    r = bob.post("/board/notes", {"session_id": sid, "text": "Pièce", "name": "Bob"}, ok=False)
    assert r.status_code == 201 and r.json()["author"]["login"] == "bob"           # lecteur : post-it au mur
    nid = r.json()["id"]
    assert bob.put(f"/board/notes/{nid}", {"x": 5}).status_code == 200            # il déplace le sien
    assert bob.put(f"/board/notes/{nid}", {"group_id": None}).json()["code"] == "scribe_required"
    a_note = alice.post("/board/notes", {"session_id": sid, "text": "Garage"}).json()["id"]
    assert bob.put(f"/board/notes/{a_note}", {"x": 1}).status_code == 403          # pas celui des autres
    assert bob.delete(f"/board/notes/{a_note}").status_code == 403
    assert bob.post("/board/groups", {"session_id": sid, "name": "G"}, ok=False).status_code == 403
    assert bob.post("/board/dots", {"session_id": sid, "target": {"kind": "note", "id": a_note}}, ok=False).status_code == 201
    assert dave.post("/board/notes", {"session_id": sid, "text": "x"}, ok=False).status_code == 404   # étranger
    assert alice.delete(f"/board/notes/{nid}").status_code == 200                  # le scribe modère


def test_event_timeline(ws):
    """Frise : événements dans l'ordre du mur (gauche à droite), choses du groupe ou d'un groupe relié, absentes du glossaire signalées."""
    ws.post("/glossary", {"term": "Véhicule"})
    e2 = note(ws, "Réparation terminée", "event", x=300).json()["id"]
    e1 = note(ws, "Panne déclarée", "event", x=100).json()["id"]
    v = note(ws, "Véhicules", "thing").json()["id"]
    o = note(ws, "Ordre de réparation", "thing").json()["id"]
    g1 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Déclaration", "note_ids": [e1, v]}).json()
    g2 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Ordre", "note_ids": [o]}).json()
    ws.post("/board/links", {"session_id": ws.sid, "source": g1["id"], "target": g2["id"], "label": "ouvre"})
    # L60 (D-L60-01) : frise liée à l'option cycle de vie de la séance, éteinte par défaut
    off = ws.get(f"/board/timeline?session_id={ws.sid}").json()
    assert off == {"session_id": ws.sid, "enabled": False, "events": [], "missing_from_glossary": []}
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True})
    t = ws.get(f"/board/timeline?session_id={ws.sid}").json()
    assert t["enabled"] is True
    assert [e["id"] for e in t["events"]] == [e1, e2] and t["events"][0]["order"] == 1
    things = {x["text"]: x["in_glossary"] for x in t["events"][0]["things"]}
    assert things == {"Véhicules": True, "Ordre de réparation": False}
    assert t["events"][1]["things"] == [] and t["missing_from_glossary"] == ["Ordre de réparation"]
