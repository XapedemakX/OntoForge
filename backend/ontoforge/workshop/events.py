"""Live workshop events (L56, « interactif et vivant »): in-memory bus per project, Server-Sent Events and short polling.

- Each successful workshop write publishes a typed event (``term.added``, ``phase.changed``, ``coverage.changed``…).
  Event data is small and business-only (ids, texts, counts): never an IRI, never a seat token, nothing outside the project.
- Event ids are ``<epoch>-<seq>``: ``epoch`` changes at each server start, so a client that resumes with an id from another
  process (restart, other instance) receives ``reset`` and reloads the whole workshop.
- The buffer keeps the last ``BUFFER`` events per project; a client too far behind also receives ``reset``.
- Limits: simultaneous streams per project and in total, stream duration (below the Cloud Run request timeout: the
  browser's EventSource reconnects by itself with ``Last-Event-ID``), heartbeat with the server time, access re-checked
  at each heartbeat. Single process only (Cloud Run ``--max-instances 1``, like presence and locks).
"""
from __future__ import annotations

import asyncio
import json
import os
import secrets
import threading
import time
from collections import OrderedDict, deque
from typing import Any, AsyncIterator, Callable, Optional

EPOCH = secrets.token_hex(4)
BUFFER = 500
MAX_PROJECTS = 1000

_lock = threading.Lock()
_buf: "OrderedDict[str, deque]" = OrderedDict()
_seq: dict[str, int] = {}
_conns: dict[str, int] = {}
_by_user: dict[str, int] = {}   # SEC-L56-01 : flux ouverts par compte

# Types published by the API (contract CONTRACTS.md §21); ``tick``, ``reset`` and ``bye`` belong to the stream itself.
TYPES = (
    "session.created", "session.updated", "session.deleted", "phase.changed", "timer.changed", "focus.changed",
    "term.added", "term.updated", "term.deleted", "term.promoted",
    "question.added", "question.updated", "question.deleted", "coverage.changed",
    "open_point.added", "open_point.updated", "open_point.deleted", "rule.added", "rule.updated", "rule.deleted",
    "scribe.changed", "scribe.taken_over", "items.attached", "contribution.added", "contribution.decided", "contribution.withdrawn", "votes.changed",
    # L58 : tableau blanc (CONTRACTS §22)
    "note.added", "note.updated", "note.deleted", "note.pending", "note.decided",
    "group.added", "group.updated", "group.deleted", "link.added", "link.updated", "link.deleted", "dots.changed",
    "krakie.said", "settings.changed",
    # L58 : matrice des sources (CONTRACTS §22.1)
    "data_source.added", "data_source.updated", "data_source.deleted",
    # L58 : astuces de l'animateur et rôles de Krakie avec IA (CONTRACTS §22.2)
    "krakie.tip", "krakie.tip_dismissed", "krakie.ai_proposed",
    # L58 : désaccords signalés (revue scout B1)
    "disagreement.added", "disagreement.updated", "disagreement.deleted",
    # L60 : cycle de vie, statut de séance, instantanés, marqueurs ≠ (CONTRACTS §22.3)
    "term.lifecycle_changed", "session.paused", "session.resumed", "session.closed", "session.reopened",
    "snapshot.created", "snapshot.deleted", "markers.changed",
    # L61 : demandes des participants (CONTRACTS §22.4) ; ni compte, ni prénom, ni texte
    "request.created", "request.updated",
)


def _env_int(name: str, default: int, lo: int, hi: int) -> int:
    try:
        return max(lo, min(hi, int(os.environ.get(name, str(default)))))
    except ValueError:
        return default


def max_per_project() -> int:
    return _env_int("ONTOFORGE_WORKSHOP_STREAMS_PER_PROJECT", 30, 1, 500)


def max_total() -> int:
    return _env_int("ONTOFORGE_WORKSHOP_STREAMS_TOTAL", 60, 1, 2000)


def max_per_account() -> int:
    return _env_int("ONTOFORGE_WORKSHOP_STREAMS_PER_ACCOUNT", 4, 1, 50)


def max_seconds() -> float:
    return float(_env_int("ONTOFORGE_WORKSHOP_STREAM_SECONDS", 240, 1, 3500))


def heartbeat_seconds() -> float:
    return float(_env_int("ONTOFORGE_WORKSHOP_HEARTBEAT_SECONDS", 15, 1, 120))


POLL_INTERVAL = 0.25   # stream wake-up: an event reaches the browsers in a quarter of a second at most
POLL_ADVICE_MS = 2000  # advised interval for the short-polling fallback


def now_iso() -> str:
    import datetime as _dt
    return _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="milliseconds")


def publish(pid: str, type_: str, data: Optional[dict] = None, session_id: Optional[str] = None) -> dict:
    if type_ not in TYPES:
        raise ValueError(type_)
    with _lock:
        n = _seq.get(pid, 0) + 1
        _seq[pid] = n
        q = _buf.get(pid)
        if q is None:
            q = _buf[pid] = deque(maxlen=BUFFER)
            while len(_buf) > MAX_PROJECTS:
                old, _ = _buf.popitem(last=False)
                _seq.pop(old, None)
        _buf.move_to_end(pid)
        ev = {"id": f"{EPOCH}-{n}", "seq": n, "type": type_, "at": now_iso(), "session_id": session_id, "data": data or {}}
        q.append(ev)
        return ev


def last_id(pid: str) -> str:
    with _lock:
        return f"{EPOCH}-{_seq.get(pid, 0)}"


def since(pid: str, after: Optional[str]) -> tuple[list[dict], bool, str]:
    """Events after ``after`` (an event id), whether the client must reload everything, and the id to resume from."""
    with _lock:
        cur = _seq.get(pid, 0)
        q = list(_buf.get(pid, ()))
    head = f"{EPOCH}-{cur}"
    if after in (None, ""):
        return [], False, head
    epoch, _, s = str(after).partition("-")
    try:
        n = int(s)
    except ValueError:
        return [], True, head
    if epoch != EPOCH or n > cur:
        return [], True, head
    if q and n < q[0]["seq"] - 1:
        return [], True, head   # too far behind: part of the history is gone
    return [e for e in q if e["seq"] > n], False, head


def forget(pid: str) -> None:
    """Project deleted: its buffered events go with it (SEC-L56-04)."""
    with _lock:
        _buf.pop(pid, None)
        _seq.pop(pid, None)


class TooManyStreams(Exception):
    pass


def acquire(pid: str, user: str = "") -> None:
    """One stream slot: per account (all projects), per project and in total."""
    with _lock:
        if (_conns.get(pid, 0) >= max_per_project() or sum(_conns.values()) >= max_total()
                or _by_user.get(user, 0) >= max_per_account()):
            raise TooManyStreams(pid)
        _conns[pid] = _conns.get(pid, 0) + 1
        _by_user[user] = _by_user.get(user, 0) + 1


def _dec(d: dict, k: str) -> None:
    n = d.get(k, 0) - 1
    if n > 0:
        d[k] = n
    else:
        d.pop(k, None)


def release(pid: str, user: str = "") -> None:
    with _lock:
        _dec(_conns, pid)
        _dec(_by_user, user)


def streams(pid: Optional[str] = None) -> int:
    with _lock:
        return _conns.get(pid, 0) if pid else sum(_conns.values())


def _sse(ev: dict, with_id: bool = True) -> str:
    head = f"id: {ev['id']}\n" if with_id else ""
    return f"{head}event: {ev['type']}\ndata: {json.dumps(ev, ensure_ascii=False, separators=(',', ':'))}\n\n"


async def stream(pid: str, after: Optional[str], still_allowed: Callable[[], bool], user: str = "") -> AsyncIterator[str]:
    """SSE body. The slot must already be acquired; it is released here, whatever ends the stream."""
    try:
        start = last_hb = time.monotonic()
        yield f"retry: {POLL_ADVICE_MS}\n\n"
        cursor = after
        evs, reset, head = since(pid, cursor)
        if reset:
            yield _sse({"id": head, "type": "reset", "at": now_iso(), "data": {"reason": "resume_unavailable"}})
            evs = []
        for e in evs:
            yield _sse(e)
        cursor = evs[-1]["id"] if evs else head
        yield _sse({"id": cursor, "type": "tick", "at": now_iso(), "data": {"server_time": now_iso()}}, with_id=False)
        while True:
            await asyncio.sleep(POLL_INTERVAL)
            t = time.monotonic()
            if t - start >= max_seconds():
                yield _sse({"id": cursor, "type": "bye", "at": now_iso(), "data": {"reason": "max_duration"}}, with_id=False)
                return
            evs, reset, head = since(pid, cursor)
            if reset:
                yield _sse({"id": head, "type": "reset", "at": now_iso(), "data": {"reason": "buffer"}})
                cursor = head
                continue
            for e in evs:
                yield _sse(e)
                cursor = e["id"]
            if t - last_hb >= heartbeat_seconds():
                last_hb = t
                if not still_allowed():
                    yield _sse({"id": cursor, "type": "bye", "at": now_iso(), "data": {"reason": "access_lost"}}, with_id=False)
                    return
                yield _sse({"id": cursor, "type": "tick", "at": now_iso(), "data": {"server_time": now_iso()}}, with_id=False)
    finally:
        release(pid, user)


def poll(pid: str, after: Optional[str]) -> dict[str, Any]:
    evs, reset, head = since(pid, after)
    return {"events": evs, "reset": reset, "last_id": evs[-1]["id"] if evs else head, "server_time": now_iso(),
            "poll_ms": POLL_ADVICE_MS}
