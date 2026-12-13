"""L63 (D-L63-02) : « Prendre la main » ouvert à tout éditeur (avant : propriétaire seul), jamais à un lecteur ni à un jeton de
place prêté ; If-Match précis exigé ; débit limité ; événement « main reprise par … » sans prénom ; journal d'activité.
Revue du test de sécurité de la reprise forcée (SEC-L58/L59 : un lecteur reste refusé). Exemples neutres."""
from __future__ import annotations

import json

import pytest

from ontoforge.auth import limiter
from ontoforge.workshop import events as bus
from ontoforge.workshop import service

from tests.test_l56_workshop import Scribe, _login, auth_app   # noqa: F401  (fixture)


@pytest.fixture
def room(auth_app):   # noqa: F811
    limiter.reset()
    service.reset_force_limits()
    (ca, ha), (cb, hb), (cc, hc), (ce, he) = (_login(auth_app, u) for u in ("alice", "bob", "carol", "dave"))
    pid = ca.post("/api/projects", json={"name": "Parc"}, headers=ha).json()["id"]
    for who, role in (("bob", "reader"), ("carol", "editor"), ("dave", "editor")):
        assert ca.post(f"/api/projects/{pid}/access/members", json={"login": who, "role": role}, headers=ha).status_code == 200
    r = {"pid": pid, "alice": Scribe(ca, pid, ha), "bob": Scribe(cb, pid, hb), "carol": Scribe(cc, pid, hc), "dave": Scribe(ce, pid, he)}
    yield r
    service.reset_force_limits()


def _rev(s):
    """Version précise du projet, comme le front la garde (ETag de la dernière lecture)."""
    s.h["If-Match"] = s.c.get(f"/api/projects/{s.pid}", headers=s.h).headers["etag"]


def _activity(s):
    act = s.c.get(f"/api/projects/{s.pid}/activity", headers=s.h).json()
    return act if isinstance(act, list) else next(v for v in act.values() if isinstance(v, list))


def test_editor_can_force_and_old_scribe_loses_the_pen(room):
    alice, carol = room["alice"], room["carol"]
    assert alice.take().status_code == 200
    alice.post("/sessions", {"title": "Atelier"})
    r = carol.take()
    assert r.status_code == 409 and r.json()["code"] == "scribe_busy" and r.json()["can_force"] is True
    last = carol.get().json()["last_event_id"]
    _rev(carol)
    r = carol.take(force=True)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["forced"] is True and out["took_from"] == "alice" and out["renewed"] is False
    assert alice.post("/glossary", {"term": "Véhicule"}, ok=False).json()["code"] == "scribe_lost"
    _rev(carol)
    carol.post("/glossary", {"term": "Véhicule"})
    evs = [(e["type"], e["data"]) for e in bus.poll(room["pid"], last)["events"]]
    taken = [d for t, d in evs if t == "scribe.taken_over"]
    assert taken and taken[0]["login"] == "carol" and taken[0]["previous"] == "alice" and set(taken[0]) == {"login", "previous", "at"}
    assert any(t == "scribe.changed" for t, _ in evs)
    e = [x for x in _activity(alice) if x["action"] == "scribe_forced"]
    assert e and e[-1]["user"] == "carol" and e[-1]["detail"] == {"previous": "alice"}


def test_reader_and_lent_seat_stay_refused(room):
    """SEC (reprise forcée) : un lecteur ne prend jamais la main, même avec force et If-Match ; un jeton de place prêté non plus."""
    carol, bob = room["carol"], room["bob"]
    assert carol.take().status_code == 200
    _rev(bob)
    for force in (False, True):
        r = bob.take(force=force)
        assert r.status_code == 403 and r.json()["code"] == "read_only"
    bob.seat = carol.seat   # jeton de place prêté par l'éditrice
    r = bob.take(force=True)
    assert r.status_code == 403
    assert bob.post("/glossary", {"term": "X"}, ok=False).status_code == 403
    assert carol.get().json()["scribe"]["login"] == "carol"
    assert not [x for x in _activity(carol) if x["action"] == "scribe_forced"]


def test_reader_sees_can_force_false_never(room):
    """Le 409 ``scribe_busy`` ne va qu'aux rôles éditeur et propriétaire (le lecteur reçoit 403 avant) : ``can_force`` vrai."""
    room["alice"].take()
    r = room["dave"].take()
    assert r.status_code == 409 and r.json()["can_force"] is True


def test_force_needs_a_precise_if_match(room):
    alice, carol = room["alice"], room["carol"]
    alice.take()
    for value in (None, "*"):
        h = dict(carol.h)
        h.pop("If-Match", None)
        if value:
            h["If-Match"] = value
        r = carol.c.post(carol.url("/scribe"), json={"force": True}, headers=h)
        assert r.status_code == 428 and r.json()["code"] in ("precondition_required",), r.text
    # version dépassée : 409 conflict du garde, rien n'est pris
    _rev(carol)
    stale = carol.h["If-Match"]
    _rev(alice)
    alice.post("/glossary", {"term": "Nouvelle écriture"})
    carol.h["If-Match"] = stale
    r = carol.take(force=True)
    assert r.status_code == 409 and r.json()["code"] == "conflict"
    assert carol.get().json()["scribe"]["login"] == "alice"


def test_force_is_rate_limited(room, monkeypatch):
    alice, carol, dave = room["alice"], room["carol"], room["dave"]
    alice.take()
    _rev(carol)
    assert carol.take(force=True).status_code == 200
    _rev(dave)
    r = dave.take(force=True)   # même projet, moins de 10 s après
    assert r.status_code == 429 and r.json()["code"] == "force_too_soon" and int(r.headers["retry-after"]) >= 1
    assert dave.get().json()["scribe"]["login"] == "carol"
    # par compte : 5 reprises sur 10 min
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_FORCE_COOLDOWN_S", "0")
    service.reset_force_limits()
    # carol tient la main : sa première prise n'est qu'un renouvellement ; puis reprises alternées
    expected = []
    for i in range(11):
        who = (carol, dave)[i % 2]
        _rev(who)
        r = who.take(force=True)
        assert r.status_code == 200, (i, r.text)
        expected.append(r.json()["forced"])
    assert expected == [False] + [True] * 10   # 5 reprises forcées chacun
    _rev(dave)
    r = dave.take(force=True)
    assert r.status_code == 429 and r.json()["code"] == "force_too_soon"


def test_force_type_and_free_pen(room):
    carol = room["carol"]
    assert carol.c.post(carol.url("/scribe"), json={"force": "oui"}, headers=carol.h).json()["code"] == "bad_type"
    r = carol.take(force=True)   # main libre : prise normale, pas une reprise forcée, sans limite
    assert r.status_code == 200 and r.json()["forced"] is False
    assert not [x for x in _activity(carol) if x["action"] == "scribe_forced"]


def test_projection_never_carries_the_takeover(room):
    alice, carol = room["alice"], room["carol"]
    alice.take()
    sid = alice.post("/sessions", {"title": "Atelier", "participants": [{"first_name": "Lina"}]}).json()["id"]
    _rev(carol)
    carol.take(force=True)
    proj = carol.get(f"/sessions/{sid}/projection").json()
    dumped = json.dumps(proj, ensure_ascii=False)
    assert "carol" not in dumped and "alice" not in dumped and "scribe" not in proj
