"""SEC-L59-08 : rendu Word/PDF des exports de l'atelier sous sémaphore (503 + Retry-After) et mis en cache par révision."""
from __future__ import annotations

from ontoforge.api import workshop_exports as we

from tests.test_l58_board import local, ws  # noqa: F401  (fixtures)
from tests.test_l59_exports import _get


def test_busy_renders_answer_503_with_retry_after(ws, monkeypatch):  # noqa: F811
    we.cache_clear()
    sid = ws.sid
    import threading
    monkeypatch.setattr(we, "_renders", threading.BoundedSemaphore(1))
    assert we._renders.acquire(blocking=False)   # un rendu déjà en cours
    try:
        r = _get(ws, f"/sessions/{sid}/report", format="docx")
        assert r.status_code == 503 and r.headers["retry-after"] == str(we.RETRY_AFTER_S)
    finally:
        we._renders.release()
    assert _get(ws, f"/sessions/{sid}/report", format="docx").status_code == 200


def test_cache_by_revision(ws, monkeypatch):  # noqa: F811
    we.cache_clear()
    calls = {"n": 0}
    real = we.exports_docx.render

    def counted(*a, **k):
        calls["n"] += 1
        return real(*a, **k)
    monkeypatch.setattr(we.exports_docx, "render", counted)
    a = _get(ws, f"/sessions/{ws.sid}/report", format="docx")
    b = _get(ws, f"/sessions/{ws.sid}/report", format="docx")
    assert a.status_code == b.status_code == 200 and a.content == b.content and calls["n"] == 1
    assert _get(ws, f"/sessions/{ws.sid}/report", format="docx", lang="en").status_code == 200 and calls["n"] == 2   # autre langue
    import time
    time.sleep(0.01)
    ws.post("/glossary", {"term": "Véhicule"})   # nouvelle révision du projet
    assert _get(ws, f"/sessions/{ws.sid}/report", format="docx").status_code == 200 and calls["n"] == 3
    assert _get(ws, "/sessions/nope/report").status_code == 404
    assert _get(ws, "/rules/nope").status_code == 404
