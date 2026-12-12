"""L62 : latence serveur de l'atelier (journal/L62/perf-serveur.md).

Comportement : cache de lecture par signature, écritures regroupées vidées sur le disque AVANT la réponse, signature stable,
langues en cache, bail du scribe renouvelé par paliers, fichiers dérivés réécrits seulement s'ils changent, en-tête
``X-Workshop-Event-Id``. Performance : nombre d'ouvertures, fsync et renommages par requête (déterministe), puis une borne de
temps large avec une latence disque simulée (banc ``tests/perf_workshop.py``).
"""
from __future__ import annotations

import json
import os
import time

import pytest

from ontoforge import fsutil

SEAT = "X-Workshop-Seat"


# ---- fsutil ---------------------------------------------------------------------------------------------------------------

def test_read_cache_sees_external_changes_and_own_writes(tmp_path):
    f = tmp_path / "a.json"
    assert fsutil.read_text(f) is None
    fsutil.atomic_write(f, "un")
    assert fsutil.read_text(f) == "un"
    f.write_text("deux, plus long", encoding="utf-8")          # changement hors du serveur : autre signature, relu
    assert fsutil.read_text(f) == "deux, plus long"
    fsutil.atomic_write(f, "trois\r\nquatre")                   # écriture traversante, fins de ligne comme read_text
    assert fsutil.read_text(f) == f.read_text(encoding="utf-8") == "trois\nquatre"
    f.unlink()
    assert fsutil.read_text(f) is None


def test_deferred_write_is_synchronous_outside_a_request(tmp_path):
    f = tmp_path / "b.json"
    fsutil.deferred_write(f, "x")
    assert f.read_text(encoding="utf-8") == "x" and fsutil.pending() == 0


def test_deferred_write_in_a_request_is_read_back_then_flushed(tmp_path):
    f, g = tmp_path / "c.json", tmp_path / "d.json"
    fsutil.atomic_write(f, "v0")
    s0 = fsutil.signature(f)
    tok = fsutil.request_scope()
    try:
        fsutil.deferred_write(f, "v1")
        fsutil.deferred_write(f, "v2")                          # deux écritures du même fichier : une seule sur le disque
        fsutil.deferred_write(g, "g1")
        assert f.read_text(encoding="utf-8") == "v0" and not g.exists()
        assert fsutil.read_text(f) == "v2" and fsutil.exists(g) and fsutil.read_bytes(g) == b"g1"
        s1 = fsutil.signature(f)
        assert s1 != s0
        fsutil.flush_parallel()
    finally:
        fsutil.end_scope(tok)
    assert f.read_text(encoding="utf-8") == "v2" and g.read_text(encoding="utf-8") == "g1" and fsutil.pending() == 0
    assert fsutil.signature(f) == s1                            # stable quand l'écriture atteint le disque
    assert [x.name for x in tmp_path.iterdir() if x.name.endswith(".tmp")] == []


def test_forget_drops_pending_writes_of_a_removed_folder(tmp_path):
    d = tmp_path / "p"
    d.mkdir()
    tok = fsutil.request_scope()
    try:
        fsutil.deferred_write(d / "x.json", "x")
        fsutil.forget(d)
        fsutil.flush_parallel()
    finally:
        fsutil.end_scope(tok)
    assert not (d / "x.json").exists() and fsutil.pending() == 0


def test_flush_error_is_raised_not_swallowed(tmp_path, monkeypatch):
    f = tmp_path / "e.json"
    fsutil.atomic_write(f, "ok")
    tok = fsutil.request_scope()
    try:
        fsutil.deferred_write(f, "ko")

        def refuse(*a, **k):
            raise PermissionError("refusé")
        monkeypatch.setattr(fsutil.tempfile, "mkstemp", refuse)
        with pytest.raises(OSError):
            fsutil.flush_parallel()                             # la requête échoue : pas de succès sans données sur le disque
        monkeypatch.undo()
        fsutil.flush_parallel()
    finally:
        fsutil.end_scope(tok)
    assert f.read_text(encoding="utf-8") == "ko"


# ---- application ----------------------------------------------------------------------------------------------------------

@pytest.fixture
def ws(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from ontoforge.auth import limiter
    from tests.test_l56_workshop import Scribe, _new
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    for k in ("ONTOFORGE_AUTH", "ONTOFORGE_PUBLIC", "ONTOFORGE_WRITE_BEHIND", "ONTOFORGE_FS_WRITE_MODE"):
        monkeypatch.delenv(k, raising=False)
    limiter.reset()
    from ontoforge.main import create_app
    c = TestClient(create_app())
    s = Scribe(c, _new(c, "automaint"))
    assert s.take().status_code == 200
    s.sid = s.post("/sessions", {"title": "Séance"}).json()["id"]
    return s


def _disk(pid: str, name: str) -> str:
    from ontoforge.projects import store
    with open(store.project_dir(pid) / name, encoding="utf-8") as fh:   # lecture directe, sans le cache
        return fh.read()


def test_every_write_is_on_disk_before_the_response(ws):
    n = ws.post("/board/notes", {"session_id": ws.sid, "text": "Véhicule"}).json()
    r = ws.put(f"/board/notes/{n['id']}", {"x": 321, "y": 7})
    assert r.status_code == 200 and r.headers.get("x-workshop-event-id", "").count("-") == 1
    assert {x["id"]: x["x"] for x in json.loads(_disk(ws.pid, "workshop-board.json"))["notes"]}[n["id"]] == 321
    assert ws.put(f"/sessions/{ws.sid}", {"show_reactions": True}).status_code == 200
    on_disk = json.loads(_disk(ws.pid, "project.json"))
    assert next(x for x in on_disk["workshop"]["sessions"] if x["id"] == ws.sid)["show_reactions"] is True
    rev = json.loads(_disk(ws.pid, "collab.json"))["rev"]
    assert ws.get().headers["etag"] == f'"{rev}"'               # la version servie est celle du disque
    assert any(json.loads(x)["action"] == "workshop" for x in _disk(ws.pid, "activity.jsonl").splitlines())
    from ontoforge import fsutil as f
    assert f.pending() == 0


def test_event_id_header_follows_the_published_events(ws):
    from ontoforge.workshop import events
    r = ws.post("/board/notes", {"session_id": ws.sid, "text": "Atelier"})
    assert r.headers["x-workshop-event-id"] == events.last_id(ws.pid)
    assert ws.get(f"/board?session_id={ws.sid}").headers["x-workshop-event-id"] == events.last_id(ws.pid)


def test_seat_lease_is_renewed_by_steps_not_at_every_write(ws):
    from ontoforge.projects import store
    from ontoforge.workshop import service
    before = json.loads(store.read_file(ws.pid, service.SEAT_FILE))["last_at"]
    for i in range(3):
        assert ws.put(f"/sessions/{ws.sid}", {"show_reactions": bool(i % 2)}).status_code == 200
    assert json.loads(store.read_file(ws.pid, service.SEAT_FILE))["last_at"] == before   # moins de renew_seconds() : pas réécrit
    assert ws.get().json()["scribe"]["you"] is True and service.renew_seconds() == 30


def test_side_files_are_rewritten_only_when_they_change(ws):
    from ontoforge.projects import store
    d = store.project_dir(ws.pid)
    m0 = (d / "onto.ttl").stat().st_mtime_ns
    assert ws.put(f"/sessions/{ws.sid}", {"show_reactions": True}).status_code == 200
    assert (d / "onto.ttl").stat().st_mtime_ns == m0             # l'atelier ne touche pas l'ontologie
    p = store.get(ws.pid)
    p.onto.meta.version_iri = "https://example.org/v/9.9.9"
    store.save(p)
    assert "9.9.9" in (d / "onto.ttl").read_text(encoding="utf-8")


def test_ui_language_is_cached_and_follows_settings_saves(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    from ontoforge import localize
    from ontoforge.settings import store as st
    s = st.load(persist=True)
    assert localize.ui_lang() == s.language.ui == "fr"
    s.language.ui = "en"
    st.save(s)
    assert localize.ui_lang() == "en"                           # cache vidé par save, sans attendre
    s.language.ui = "fr"
    st.save(s)
    assert localize.ui_lang() == "fr"


# ---- performance : nombre d'E/S par requête (déterministe), puis temps borné large -----------------------------------------

@pytest.fixture(scope="module")
def bench(tmp_path_factory):
    from tests.perf_workshop import Bench, FuseLatency
    from ontoforge.auth import limiter
    keep = {k: os.environ.get(k) for k in ("ONTOFORGE_DATA", "ONTOFORGE_AUTH", "ONTOFORGE_SECRET_KEY", "ONTOFORGE_AUTH_USERS",
                                           "ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE", "ONTOFORGE_AUTH_ADMINS")}
    allow = limiter.allow
    d = str(tmp_path_factory.mktemp("l62"))
    b = Bench(d, {"notes": 120, "terms": 60, "rules": 30, "questions": 20, "sources": 20, "groups": 12, "links": 12, "dots": 30})
    fuse = FuseLatency(d, 0.0, 0.0).start()
    yield b, fuse
    fuse.stop()
    limiter.allow = allow
    for k, v in keep.items():
        if v is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = v


def _io(b, fuse, name: str) -> dict:
    sc = dict(b.scenarios())
    sc[name]()                     # régime établi (cache rempli)
    fuse.reset()
    fuse.trace = []
    sc[name]()
    out = dict(fuse.counts)
    out["files"] = sorted({n for k, n in fuse.trace if k == "open"})
    fuse.trace = None
    return out


@pytest.mark.parametrize("name", ["GET workshop", "GET board", "GET inbox", "GET requests", "GET projection"])
def test_reads_open_no_file_in_steady_state(bench, name):
    """Avant L62 : GET …/workshop ouvrait 53 fichiers (dont settings.json 45 fois), GET …/board 6."""
    b, fuse = bench
    io = _io(b, fuse, name)
    assert io.get("open", 0) == 0 and io.get("fsync", 0) == 0 and io.get("rename", 0) == 0, io


@pytest.mark.parametrize("name, writes", [("PUT board/notes (déplacer)", 1), ("PUT sessions (interrupteur)", 3),
                                          ("PUT glossary/{id}", 3), ("PUT settings (IA)", 3)])
def test_writes_touch_only_their_files(bench, name, writes):
    """Une écriture par fichier changé (annexe ; ou project.json, collab.json, activity.jsonl), rien d'autre : ni settings.json,
    ni bail du scribe à chaque clic, ni decisions.json / onto.ttl / shapes.ttl inchangés. Avant L62 : 7 écritures par clic."""
    b, fuse = bench
    io = _io(b, fuse, name)
    assert io.get("fsync", 0) <= writes and io.get("rename", 0) <= writes, io
    assert not [f for f in io["files"] if f in ("settings.json", "onto.ttl", "shapes.ttl", "decisions.json")], io


def test_latency_with_simulated_fuse_disk(bench):
    """Borne large (machine de CI lente) : 30 ms par ouverture, fsync, renommage. Avant L62, sur le même banc à 50 ms :
    GET …/workshop 2,9 s, déplacer un post-it 0,5 s, interrupteur de séance 2,4 s (journal/L62/perf-serveur.md)."""
    b, fuse = bench
    fuse.lat = 0.030
    try:
        sc = dict(b.scenarios())
        for name, bound in (("GET workshop", 0.8), ("GET board", 0.6), ("PUT board/notes (déplacer)", 0.8),
                            ("PUT sessions (interrupteur)", 1.0)):
            sc[name]()
            t = time.perf_counter()
            sc[name]()
            assert time.perf_counter() - t < bound, name
    finally:
        fuse.lat = 0.0
