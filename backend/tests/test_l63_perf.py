"""L63 (D-L63-03) : écritures lourdes du glossaire. Contrôles déterministes (comptes d'appels, pas de chronomètre) : les
fichiers dérivés et l'historique partent avec les autres écritures de la requête (aucune écriture synchrone en série), une
écriture ne fait plus relever les ``stat`` des autres fichiers, les réponses des désaccords portent les marqueurs ≠."""
from __future__ import annotations

import os

from ontoforge import fsutil

from tests.test_l58_board import local, ws   # noqa: F401  (fixtures)


def test_promote_writes_nothing_synchronously(ws, monkeypatch):
    t = ws.post("/glossary", {"term": "Véhicule", "origin": {"session_id": ws.sid}}).json()
    sync, deferred = [], []
    orig_a, orig_d = fsutil.atomic_write, fsutil.deferred_write
    monkeypatch.setattr(fsutil, "atomic_write", lambda p, *a, **k: (sync.append(os.path.basename(str(p))), orig_a(p, *a, **k))[1])
    monkeypatch.setattr(fsutil, "deferred_write", lambda p, *a, **k: (deferred.append(os.path.basename(str(p))), orig_d(p, *a, **k))[1])
    assert ws.post(f"/glossary/{t['id']}/promote", {"kind": "class"}).status_code == 200
    assert sync == [], sync
    assert {"project.json", "onto.ttl", "ops-history.json"} <= set(deferred)
    from ontoforge.projects import store   # tout est sur le disque après la réponse
    assert "Véhicule" in (store.project_dir(ws.pid) / "onto.ttl").read_text(encoding="utf-8")


def test_stat_memo_survives_writes_to_other_files(tmp_path):
    a, b = tmp_path / "a.json", tmp_path / "b.json"
    a.write_text("1")
    b.write_text("2")
    tok = fsutil.request_scope()
    try:
        calls = []
        orig = os.stat
        os.stat = lambda p, *x, **k: (calls.append(os.path.basename(str(p))), orig(p, *x, **k))[1]
        try:
            fsutil.exists(a)
            fsutil.deferred_write(b, "3")
            fsutil.exists(a)   # b écrit : le stat de a reste valable
            assert calls.count("a.json") == 1, calls
        finally:
            os.stat = orig
        fsutil.flush_parallel()
    finally:
        fsutil.end_scope(tok)
    assert b.read_text() == "3"


def test_disagreement_responses_carry_markers(ws):
    a = ws.post("/glossary", {"term": "Véhicule", "origin": {"session_id": ws.sid}}).json()
    b = ws.post("/glossary", {"term": "Engin", "origin": {"session_id": ws.sid}}).json()
    d = ws.post("/disagreements", {"session_id": ws.sid, "kind": "two_words", "term_id": a["id"], "other_term_id": b["id"]}).json()
    assert {m["id"] for m in d["markers"]} == {a["id"], b["id"]} and d["id"].startswith("d")
    u = ws.put(f"/disagreements/{d['id']}", {"reason": "à voir"}).json()
    assert u["reason"] == "à voir" and len(u["markers"]) == 2
    r = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "two_words", "other_term_id": b["id"], "outcome": "keep_both",
                                                       "disagreement_id": d["id"]}).json()
    assert r["markers"] == [] and r["disagreement"]["status"] == "resolved"
    assert ws.get().json()["disagreement_markers"] == r["markers"]
    d2 = ws.post("/disagreements", {"session_id": ws.sid, "kind": "same_word", "term_id": a["id"], "definition": "autre"}).json()
    assert ws.delete(f"/disagreements/{d2['id']}").json() == {"deleted": d2["id"], "markers": []}
