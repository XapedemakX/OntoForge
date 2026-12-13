"""L63 (D-L63-01) : projection stricte par séance, active par défaut, réglable par le scribe ; éléments orphelins comptés et
rattachables ; tracé au journal d'activité ; dans le .krk et le compte rendu. Exemples neutres (automaint)."""
from __future__ import annotations

import io
import json
import zipfile

from tests.test_l58_board import local, note, ws   # noqa: F401  (fixtures)
from tests.test_l60_workshop import _import, _rezip, events, session
from tests.test_l62_projection_sync import _proj, _texts


def _orphans(ws, n_terms=2):
    ids = [ws.post("/glossary", {"term": f"Ancien {i}"}).json()["id"] for i in range(n_terms)]
    q = ws.post("/questions", {"text": "Ancienne question ?"}).json()["id"]
    ws.post("/inbox", {"kind": "term", "text": "Proposé sans séance", "name": "Karim"})
    return ids, q


def test_strict_scope_is_on_by_default_and_exposed(ws):
    assert session(ws)["strict_scope"] is True
    assert _proj(ws, ws.sid)["strict_scope"] is True
    assert ws.get().json()["orphans"] == {"count": 0, "no_session": 0, "deleted_session": 0, "glossary": 0, "questions": 0,
                                          "open_points": 0, "rules": 0}
    s2 = ws.post("/sessions", {"title": "Élargie", "strict_scope": False}).json()
    assert s2["strict_scope"] is False


def test_legacy_session_without_the_field_loads_strict():
    from ontoforge.workshop.model import Session
    s = Session.model_validate({"id": "s-1", "title": "Ancienne", "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:00:00Z"})
    assert s.strict_scope is True


def test_strict_session_hides_orphans_and_counts_them(ws):
    ids, q = _orphans(ws)
    ws.post("/glossary", {"term": "De la séance", "origin": {"session_id": ws.sid}})
    p = _proj(ws, ws.sid)
    assert _texts(p) == {"De la séance"} and p["counts"]["terms"] == 1
    o = ws.get().json()["orphans"]
    assert o["count"] == 3 and o["glossary"] == 2 and o["questions"] == 1 and o["no_session"] == 3
    # la vue du scribe reste celle du projet entier
    assert {t["term"] for t in ws.get().json()["glossary"]} == {"Ancien 0", "Ancien 1", "De la séance"}
    # séance non stricte : comportement L62
    last = ws.get().json()["last_event_id"]
    assert ws.put(f"/sessions/{ws.sid}", {"strict_scope": False}).status_code == 200
    assert ("session.updated", {"id": ws.sid, "title": "Maintenance du parc", "lifecycle_enabled": False, "strict_scope": False}) in events(ws, last)
    assert _texts(_proj(ws, ws.sid)) == {"De la séance", "Ancien 0", "Ancien 1", "Ancienne question ?", "Proposé sans séance"}


def test_strict_scope_input_checks_and_rights(ws):
    r = ws.put(f"/sessions/{ws.sid}", {"strict_scope": "non"})
    assert r.status_code == 422 and r.json()["code"] == "bad_type" and r.json()["field"] == "strict_scope"
    for bad in (0, 1, None):
        assert ws.put(f"/sessions/{ws.sid}", {"strict_scope": bad}).json()["code"] == "bad_type"
    ws.post(f"/sessions/{ws.sid}/close", {})
    assert ws.put(f"/sessions/{ws.sid}", {"strict_scope": False}).json()["code"] == "session_closed"
    seat, ws.seat = ws.seat, None
    ws.post(f"/sessions/{ws.sid}/reopen", {}, ok=False)
    ws.seat = seat


def test_scope_change_is_logged(ws):
    ws.put(f"/sessions/{ws.sid}", {"strict_scope": False})
    act = ws.c.get(f"/api/projects/{ws.pid}/activity").json()
    entries = act if isinstance(act, list) else next(v for v in act.values() if isinstance(v, list))
    e = [x for x in entries if x["action"] == "workshop_scope"]
    assert e and e[-1]["detail"] == {"session_id": ws.sid, "strict_scope": False}


def test_attach_orphans_all_then_visible(ws):
    ids, q = _orphans(ws)
    s2 = ws.post("/sessions", {"title": "Séance 2"}).json()["id"]
    gone = ws.post("/glossary", {"term": "D'une séance supprimée", "origin": {"session_id": s2}}).json()["id"]
    assert ws.delete(f"/sessions/{s2}").status_code == 200
    o = ws.get().json()["orphans"]
    assert o["count"] == 4 and o["deleted_session"] == 1 and o["no_session"] == 3
    last = ws.get().json()["last_event_id"]
    r = ws.post(f"/sessions/{ws.sid}/attach-orphans", {})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["count"] == 4 and set(out["attached"]["glossary"]) == {*ids, gone} and out["attached"]["questions"] == [q]
    assert out["orphans"]["count"] == 0 and out["skipped"] == []
    assert _texts(_proj(ws, ws.sid)) >= {"Ancien 0", "Ancien 1", "Ancienne question ?", "D'une séance supprimée"}
    ev = [d for t, d in events(ws, last) if t == "items.attached"]
    assert ev == [{"session_id": ws.sid, "count": 4, "kinds": {"glossary": 3, "questions": 1, "open_points": 0, "rules": 0}}]
    t = next(x for x in ws.get().json()["glossary"] if x["id"] == ids[0])
    assert t["origin"]["session_id"] == ws.sid
    act = ws.c.get(f"/api/projects/{ws.pid}/activity").json()
    entries = act if isinstance(act, list) else next(v for v in act.values() if isinstance(v, list))
    assert any(x["action"] == "workshop_attach" and x["detail"]["count"] == 4 for x in entries)


def test_attach_selected_ids_and_skips(ws):
    ids, q = _orphans(ws)
    own = ws.post("/glossary", {"term": "Déjà rattaché", "origin": {"session_id": ws.sid}}).json()["id"]
    out = ws.post(f"/sessions/{ws.sid}/attach-orphans", {"ids": [ids[0], own, "t-inconnu"]}).json()
    assert out["count"] == 1 and out["attached"]["glossary"] == [ids[0]] and out["skipped"] == [own, "t-inconnu"]
    assert out["orphans"]["count"] == 2
    assert _texts(_proj(ws, ws.sid)) == {"Ancien 0", "Déjà rattaché"}
    # rien à rattacher : 200, aucun événement, rien d'écrit
    out = ws.post(f"/sessions/{ws.sid}/attach-orphans", {"ids": [own]}).json()
    assert out["count"] == 0


def test_attach_input_checks_and_rights(ws):
    _orphans(ws, 1)
    assert ws.post(f"/sessions/{ws.sid}/attach-orphans", {"ids": "t-1"}, ok=False).json()["code"] == "bad_type"
    assert ws.post(f"/sessions/{ws.sid}/attach-orphans", {"ids": [1]}, ok=False).json()["code"] == "bad_type"
    assert ws.post(f"/sessions/{ws.sid}/attach-orphans", {"ids": ["x" * 41]}, ok=False).json()["code"] == "bad_type"
    r = ws.post(f"/sessions/{ws.sid}/attach-orphans", {"ids": ["t"] * 4001}, ok=False)
    assert r.status_code == 422 and r.json()["code"] == "too_many"
    assert ws.post(f"/sessions/{ws.sid}/attach-orphans", {"other": 1}, ok=False).json()["code"] == "unknown_field"
    assert ws.post("/sessions/s-inconnue/attach-orphans", {}, ok=False).status_code == 404
    seat, ws.seat = ws.seat, None
    assert ws.post(f"/sessions/{ws.sid}/attach-orphans", {}, ok=False).json()["code"] in ("scribe_busy", "scribe_required")
    ws.seat = seat
    ws.post(f"/sessions/{ws.sid}/close", {})
    assert ws.post(f"/sessions/{ws.sid}/attach-orphans", {}, ok=False).json()["code"] == "session_closed"
    assert ws.get().json()["orphans"]["count"] == 2   # rien n'a bougé (un terme, une question)


def test_attach_keeps_phase_only_if_in_agenda(ws):
    s2 = ws.post("/sessions", {"title": "Express", "agenda_template": "express"}).json()["id"]
    t = ws.post("/glossary", {"term": "Phase gardée", "origin": {"phase": "discovery"}}).json()
    u = ws.post("/glossary", {"term": "Phase vidée", "origin": {"phase": "rules_capture"}}).json()
    ws.post(f"/sessions/{s2}/attach-orphans", {})
    g = {x["id"]: x for x in ws.get().json()["glossary"]}
    assert g[t["id"]]["origin"]["phase"] == "discovery" and g[t["id"]]["origin"]["session_id"] == s2
    # « rules_capture » est désactivée mais reste dans le déroulé (phases intégrées jamais retirées)
    assert g[u["id"]]["origin"]["phase"] == "rules_capture"


def test_strict_markers_and_map_follow_the_session(ws):
    a = ws.post("/glossary", {"term": "Véhicule", "origin": {"session_id": ws.sid}}).json()
    b = ws.post("/glossary", {"term": "Engin"}).json()   # orphelin
    ws.post("/disagreements", {"session_id": ws.sid, "kind": "two_words", "term_id": a["id"], "other_term_id": b["id"]})
    ids = {m["id"] for m in _proj(ws, ws.sid)["disagreement_markers"] if m["kind"] == "term"}
    assert ids == {a["id"]}
    ws.put(f"/sessions/{ws.sid}", {"strict_scope": False})
    ids = {m["id"] for m in _proj(ws, ws.sid)["disagreement_markers"] if m["kind"] == "term"}
    assert ids == {a["id"], b["id"]}


def test_report_follows_scope(ws):
    from tests.test_l59_exports import docx_text
    _orphans(ws, 1)
    ws.post("/glossary", {"term": "De la séance", "origin": {"session_id": ws.sid}})

    def report():
        d = ws.c.get(f"/api/projects/{ws.pid}/workshop/exports/sessions/{ws.sid}/report", params={"format": "docx"})
        assert d.status_code == 200, d.text
        return docx_text(d.content)
    txt = report()
    assert "De la séance" in txt and "Ancien 0" not in txt and "Portée de la projection" in txt and "stricte" in txt
    ws.put(f"/sessions/{ws.sid}", {"strict_scope": False})
    txt = report()
    assert "De la séance" in txt and "Ancien 0" in txt and "élargie" in txt


def test_krk_keeps_the_value_and_refuses_a_bad_one(ws):
    ws.put(f"/sessions/{ws.sid}", {"strict_scope": False})
    raw = ws.c.get(f"/api/projects/{ws.pid}/export.krk").content
    r = _import(ws.c, raw)
    assert r.status_code == 201, r.text
    new = r.json()["project"]["id"]
    assert ws.c.get(f"/api/projects/{new}/workshop").json()["sessions"][0]["strict_scope"] is False
    p = json.loads(zipfile.ZipFile(io.BytesIO(raw)).read("project.json"))
    for bad in ("true", 1, None, [True]):
        p["workshop"]["sessions"][0]["strict_scope"] = bad
        assert _import(ws.c, _rezip(raw, "project.json", json.dumps(p).encode())).json()["code"] == "krk_invalid", bad
    del p["workshop"]["sessions"][0]["strict_scope"]   # archive d'avant L63 : stricte
    r = _import(ws.c, _rezip(raw, "project.json", json.dumps(p).encode()))
    assert r.status_code == 201
    assert ws.c.get(f"/api/projects/{r.json()['project']['id']}/workshop").json()["sessions"][0]["strict_scope"] is True
