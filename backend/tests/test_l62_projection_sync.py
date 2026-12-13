"""L62 : la vue projetée est alignée sur la séance (retour de Jerem : « elle a gardé d'anciens éléments »).

Cause : `projection()` renvoyait glossaire, questions, règles, points ouverts, compteurs, propositions en attente et carte du
projet entier ; une séance neuve (ou rouverte) montrait donc le contenu des séances précédentes. Désormais seuls les éléments
nés dans la séance (origin.session_id) sont repris ; le mur, lui, était déjà filtré par séance. Exemples neutres (automaint).
"""
from __future__ import annotations

from tests.test_l58_board import *   # noqa: F401,F403  (fixtures local, ws ; note)


def _proj(ws, sid):
    return ws.get(f"/sessions/{sid}/projection").json()


def _fill(ws, sid, tag):
    ws.post("/glossary", {"term": f"Terme {tag}", "origin": {"session_id": sid}})
    ws.post("/questions", {"text": f"Question {tag} ?", "origin": {"session_id": sid}})
    ws.post("/open-points", {"text": f"Point {tag}", "origin": {"session_id": sid}})
    ws.post("/rules", {"text": f"Règle {tag}", "origin": {"session_id": sid}})
    ws.post("/inbox", {"kind": "term", "text": f"Proposé {tag}", "name": "Karim", "session_id": sid})


def _texts(p):
    return ({t["term"] for t in p["glossary"]} | {q["text"] for q in p["questions"]} | {o["text"] for o in p["open_points"]}
            | {r["text"] for r in p["rules"]} | {x["text"] for x in p["pending"]})


def test_new_session_does_not_inherit_previous_session(ws):
    s1 = ws.sid
    _fill(ws, s1, "A")
    note(ws, "Ancien post-it")
    assert any("A" in x for x in _texts(_proj(ws, s1)))
    ws.post(f"/sessions/{s1}/close", {})
    s2 = ws.post("/sessions", {"title": "Séance 2"}).json()["id"]
    p2 = _proj(ws, s2)
    assert _texts(p2) == set() and p2["board"]["notes"] == []
    assert p2["counts"] == {"terms": 0, "validated": 0, "questions": 0, "open_points": 0, "rules": 0}
    _fill(ws, s2, "B")
    p2 = _proj(ws, s2)
    assert _texts(p2) == {"Terme B", "Question B ?", "Point B", "Règle B", "Proposé B"}
    assert p2["counts"]["terms"] == 1 and p2["counts"]["open_points"] == 1
    # la séance 1 garde les siens, et seulement les siens
    assert _texts(_proj(ws, s1)) == {"Terme A", "Question A ?", "Point A", "Règle A", "Proposé A"}


def test_deleted_items_and_deleted_session_leave_the_screen(ws):
    s1 = ws.sid
    s2 = ws.post("/sessions", {"title": "Séance 2"}).json()["id"]
    t = ws.post("/glossary", {"term": "Éphémère", "origin": {"session_id": s2}}).json()
    n = note(ws, "Éphémère").json()
    assert ws.delete(f"/glossary/{t['id']}").status_code == 200 and ws.delete(f"/board/notes/{n['id']}").status_code == 200
    p = _proj(ws, s1)
    assert _texts(p) == set()
    p2 = _proj(ws, s2)
    assert p2["glossary"] == [] and p2["board"]["notes"] == []
    ws.post("/glossary", {"term": "Reste", "origin": {"session_id": s2}})
    assert ws.delete(f"/sessions/{s2}").status_code == 200
    assert _texts(_proj(ws, s1)) == set()   # le terme d'une séance supprimée n'apparaît dans aucune autre


def test_items_without_session_origin_are_project_level_and_stay(ws):
    """L63 (D-L63-01) : comportement L62 conservé quand la séance n'est pas stricte ; séance stricte (défaut) : masqués."""
    ws.post("/glossary", {"term": "Sans origine"})
    s2 = ws.post("/sessions", {"title": "Séance 2"}).json()["id"]
    assert _texts(_proj(ws, ws.sid)) == set() == _texts(_proj(ws, s2))   # strictes par défaut
    for sid in (ws.sid, s2):
        assert ws.put(f"/sessions/{sid}", {"strict_scope": False}).status_code == 200
    assert _texts(_proj(ws, ws.sid)) == {"Sans origine"} == _texts(_proj(ws, s2))
    ws.post("/glossary", {"term": "De la séance 2", "origin": {"session_id": s2}})
    assert _texts(_proj(ws, ws.sid)) == {"Sans origine"}


def test_projection_matches_ba_board_after_actions(ws):
    """Même séance : le mur projeté = le mur du BA (notes, groupes, liens) après ajout, déplacement, suppression, regroupement."""
    sid = ws.sid
    a = note(ws, "Véhicule").json()["id"]
    b = note(ws, "Ordre").json()["id"]
    c = note(ws, "Atelier").json()["id"]
    g = ws.post("/board/groups", {"session_id": sid, "name": "Parc", "note_ids": [a, b]}).json()
    g2 = ws.post("/board/groups", {"session_id": sid, "name": "Lieu", "note_ids": [c]}).json()
    ln = ws.post("/board/links", {"session_id": sid, "source": g["id"], "target": g2["id"], "label": "va dans"}).json()
    assert ws.put(f"/board/notes/{b}", {"x": 40, "y": 50}).status_code == 200
    assert ws.delete(f"/board/notes/{c}").status_code == 200
    ws.post(f"/sessions/{sid}/pause", {})
    ws.post(f"/sessions/{sid}/resume", {})
    ws.post(f"/sessions/{sid}/close", {})
    ws.post(f"/sessions/{sid}/reopen", {})

    def same():
        ba = ws.get(f"/board?session_id={sid}").json()
        pj = _proj(ws, sid)["board"]
        assert {n["id"]: (n["text"], n["x"], n["y"], n["group_id"]) for n in ba["notes"]} == {n["id"]: (n["text"], n["x"], n["y"], n["group_id"]) for n in pj["notes"]}
        assert {x["id"] for x in ba["groups"]} == {x["id"] for x in pj["groups"]}
        assert {x["id"] for x in ba["links"]} == {x["id"] for x in pj["links"]}
    same()
    ws.delete(f"/board/links/{ln['id']}")
    same()


def test_last_event_id_is_read_before_the_state(ws, monkeypatch):
    """Un événement publié pendant le calcul doit rester rejouable : l'identifiant est lu avant l'état."""
    from ontoforge.workshop import events as bus
    seen = []
    orig = bus.last_id
    monkeypatch.setattr(bus, "last_id", lambda pid: (seen.append("last_id"), orig(pid))[1])
    from ontoforge.workshop import service
    orig_cov = service.coverage
    monkeypatch.setattr(service, "coverage", lambda p: (seen.append("coverage"), orig_cov(p))[1])
    ws.post("/questions", {"text": "Q ?", "origin": {"session_id": ws.sid}})
    seen.clear()
    _proj(ws, ws.sid)
    assert seen.index("last_id") < seen.index("coverage")


def test_projection_reads_each_file_once(ws, monkeypatch):
    """Latence en production (stockage monté, lecture lente) : une projection lit chaque fichier une seule fois (avant : mur et
    propositions deux fois), et chaque événement fait relire la projection à tous les écrans."""
    from ontoforge.projects import store
    reads = []
    orig = store.read_file
    monkeypatch.setattr(store, "read_file", lambda pid, name, *a, **k: (reads.append(name), orig(pid, name, *a, **k))[1])
    _proj(ws, ws.sid)
    assert reads and len(reads) == len(set(reads)), reads
