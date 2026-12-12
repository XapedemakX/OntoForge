"""Session status and snapshots of the Data Therapy workshop (L60, D-L58-05, CONTRACTS.md §22.3).

- Status: ``live`` → ``paused`` (timers frozen, participants' writes suspended, the scribe keeps the pen) → ``live``;
  ``live``/``paused`` → ``closed`` (read-only for everybody, closing snapshot recorded) → ``live`` (reopened by the scribe).
  The write checks themselves are ``service.check_writable`` (board, contributions, session settings, items born in it).
- Snapshot: an immutable record of a session (wall, groups, links, dot totals, glossary and rules of the moment,
  disagreements, timers, participants' requests without author (L61)), taken by hand or at the close. Stored in the
  annex file ``workshop-snapshots.json`` (never in
  ``project.json``), exported in the ``.krk`` archive. No account and no human first name in the wall part; dots are
  totals only.
"""
from __future__ import annotations

import json
import os
import threading
from collections import OrderedDict
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from ..projects import store
from . import board as bd
from . import requests as rq
from .model import BusinessRule, Disagreement, GlossaryTerm, Session, WorkshopState
from .service import WorkshopError, body_dict, clean, find, iso, new_id, now, user

FILE = "workshop-snapshots.json"
LIMITS = {"per_session": 20, "total": 100, "per_minute": 10, "reads_per_minute": 60}
_lock = threading.RLock()
INDEX_ENTRIES = 64   # SEC-L60-05 : index des métadonnées en mémoire, par projet (sans les contenus)
_index_cache: "OrderedDict[str, tuple[tuple, list[dict], int]]" = OrderedDict()


def max_bytes() -> int:
    """One snapshot (its content, serialised): ``ONTOFORGE_WORKSHOP_SNAPSHOT_KB`` (1 024 by default)."""
    try:
        kb = int(os.environ.get("ONTOFORGE_WORKSHOP_SNAPSHOT_KB", "1024"))
    except ValueError:
        kb = 1024
    return max(16, min(kb, 8192)) * 1024


def max_total_bytes() -> int:
    """All the snapshots of a project: ``ONTOFORGE_WORKSHOP_SNAPSHOTS_TOTAL_MB`` (8 by default; the ``.krk`` import caps the
    file at the same order of size, SEC-L59-09)."""
    try:
        mb = int(os.environ.get("ONTOFORGE_WORKSHOP_SNAPSHOTS_TOTAL_MB", "8"))
    except ValueError:
        mb = 8
    return max(1, min(mb, 64)) * 1024 * 1024


class Counts(BaseModel):
    notes: int = 0
    groups: int = 0
    links: int = 0
    dots: int = 0
    terms: int = 0
    rules: int = 0
    disagreements: int = 0
    requests: int = 0   # L61 : demandes des participants


class Content(BaseModel):
    session: Session
    notes: list[bd.Note] = Field(default_factory=list)
    groups: list[bd.Group] = Field(default_factory=list)
    links: list[bd.Link] = Field(default_factory=list)
    dots: dict[str, dict[str, int]] = Field(default_factory=dict)   # phase -> target id -> total
    glossary: list[GlossaryTerm] = Field(default_factory=list)
    rules: list[BusinessRule] = Field(default_factory=list)
    disagreements: list[Disagreement] = Field(default_factory=list)
    timer: dict[str, Any] = Field(default_factory=dict)
    requests: list[rq.ParticipantRequest] = Field(default_factory=list)   # L61 : sans compte ni identifiant de participant


class Snapshot(BaseModel):
    id: str
    session_id: str
    kind: Literal["manual", "closing"]
    label: str = ""
    taken_at: str
    taken_by: Optional[str] = None
    session_status: Literal["live", "paused", "closed"] = "live"
    size: int = 0
    counts: Counts = Field(default_factory=Counts)
    content: Content


class Store(BaseModel):
    snapshots: list[Snapshot] = Field(default_factory=list)


def meta(x: Snapshot) -> dict:
    return x.model_dump(mode="json", exclude={"content"})


# ---- storage ------------------------------------------------------------------------------------------------------------

def load(pid: str) -> Store:
    raw = store.read_file(pid, FILE)
    if not raw:
        return Store()
    try:
        return Store.model_validate(json.loads(raw))
    except (ValueError, TypeError):
        return Store()


def save(pid: str, st: Store) -> None:
    store.write_file(pid, FILE, st.model_dump_json())


def purge_session(pid: str, sid: str) -> None:
    with _lock:
        st = load(pid)
        if any(x.session_id == sid for x in st.snapshots):
            st.snapshots = [x for x in st.snapshots if x.session_id != sid]
            save(pid, st)


def problems(st: Store, ws: Optional[WorkshopState]) -> Optional[str]:
    """``.krk`` import: bounds replayed (counts per session and in total, size of each snapshot, known session, wall bounds,
    each snapshot's content about its own session)."""
    if len(st.snapshots) > LIMITS["total"]:
        return "snapshots.total"
    if sum(x.size for x in st.snapshots) > max_total_bytes():
        return "snapshots.total_size"
    sessions = {s.id for s in (ws.sessions if ws else [])}
    per: dict[str, int] = {}
    for x in st.snapshots:
        per[x.session_id] = per.get(x.session_id, 0) + 1
        if per[x.session_id] > LIMITS["per_session"]:
            return "snapshots.per_session"
        if x.session_id not in sessions or x.content.session.id != x.session_id:
            return "snapshots.session"
        size = len(x.content.model_dump_json())
        if size > max_bytes() or x.size != size:
            return "snapshots.size"
        if len(x.label) > 120:
            return "snapshots.label"
        if any(n.session_id != x.session_id for n in x.content.notes) or any(g.session_id != x.session_id for g in x.content.groups):
            return "snapshots.board"
        bad = bd.input_problems(bd.Board(notes=x.content.notes, groups=x.content.groups, links=x.content.links))
        if bad:
            return f"snapshots.{bad}"
        if any(r.session_id != x.session_id or r.author.login or r.author.participant_id or r.handled_by or len(r.text) > rq.LIMITS["text"]
               for r in x.content.requests) or len(x.content.requests) > rq.LIMITS["kept_per_session"]:
            return "snapshots.requests"
    return None


# ---- snapshot ----------------------------------------------------------------------------------------------------------

def _public_note(n: bd.Note) -> bd.Note:
    c = n.model_copy(deep=True)
    c.author = bd.Author(kind=n.author.kind, login=None, name="Krakie" if n.author.kind == "krakie" else "")
    c.decided_by = None
    return c


def build(pid: str, ws: WorkshopState, s: Session, kind: str, label: str) -> Snapshot:
    from .service import timer_view
    b = bd.load(pid)
    notes = [_public_note(n) for n in b.notes if n.session_id == s.id and n.status == "wall"]
    groups = [g.model_copy(update={"created_by": None}) for g in b.groups if g.session_id == s.id]
    links = [x.model_copy(update={"created_by": None}) for x in b.links if x.session_id == s.id]
    dots: dict[str, dict[str, int]] = {}
    for d in b.dots:
        if d.session_id == s.id:
            ph = dots.setdefault(d.phase, {})
            ph[d.target_id] = ph.get(d.target_id, 0) + 1
    glossary = [t.model_copy(update={"created_by": None}) for t in ws.glossary]
    rules = [r.model_copy(update={"created_by": None}) for r in ws.rules]
    dis = [d.model_copy(update={"said_by": "", "created_by": None, "resolved_by": None}) for d in ws.disagreements
           if d.session_id == s.id or d.status == "open"]
    sess = s.model_copy(deep=True)
    reqs = [rq.public_copy(r) for r in rq.load(pid).requests if r.session_id == s.id]
    content = Content(session=sess, notes=notes, groups=groups, links=links, dots=dots, glossary=glossary, rules=rules,
                      disagreements=dis, timer=timer_view(s), requests=reqs)
    size = len(content.model_dump_json())
    if size > max_bytes():
        raise WorkshopError(413, "snapshot_too_big", size=size // 1024, max=max_bytes() // 1024)
    counts = Counts(notes=len(notes), groups=len(groups), links=len(links), dots=sum(sum(v.values()) for v in dots.values()),
                    terms=len(glossary), rules=len(rules), disagreements=len(dis), requests=len(reqs))
    return Snapshot(id=new_id("snap"), session_id=s.id, kind=kind, label=label, taken_at=iso(), taken_by=user(),  # type: ignore[arg-type]
                    session_status=s.status, size=size, counts=counts, content=content)


def _rate(pid: str) -> None:
    from ..auth import limiter
    if not limiter.allow(f"workshop-snapshot:{pid}:{user()}", LIMITS["per_minute"]):
        raise WorkshopError(429, "snapshot_rate", max=LIMITS["per_minute"])


def _store_new(pid: str, x: Snapshot, closing: bool) -> list[str]:
    """Adds a snapshot within the limits. A manual one over a limit is refused; the closing one makes room by dropping the
    oldest manual snapshots (of the session first, then of the project). Returns the ids dropped."""
    dropped: list[str] = []
    with _lock:
        st = load(pid)
        mine = [y for y in st.snapshots if y.session_id == x.session_id]
        if not closing and (len(mine) >= LIMITS["per_session"] or len(st.snapshots) >= LIMITS["total"]):
            raise WorkshopError(409, "snapshot_limit", max=LIMITS["per_session"] if len(mine) >= LIMITS["per_session"] else LIMITS["total"])
        if not closing and sum(y.size for y in st.snapshots) + x.size > max_total_bytes():
            raise WorkshopError(413, "snapshot_too_big", size=(sum(y.size for y in st.snapshots) + x.size) // 1024,
                                max=max_total_bytes() // 1024)
        while closing and (sum(y.session_id == x.session_id for y in st.snapshots) >= LIMITS["per_session"]
                           or len(st.snapshots) >= LIMITS["total"] or sum(y.size for y in st.snapshots) + x.size > max_total_bytes()):
            pool = [y for y in st.snapshots if y.kind == "manual" and y.session_id == x.session_id] or \
                   [y for y in st.snapshots if y.kind == "manual"]
            if not pool:
                raise WorkshopError(409, "snapshot_limit", max=LIMITS["total"])
            old = min(pool, key=lambda y: y.taken_at)
            st.snapshots = [y for y in st.snapshots if y.id != old.id]
            dropped.append(old.id)
        st.snapshots.append(x)
        save(pid, st)
    return dropped


def take(pid: str, ws: WorkshopState, sid: str, body: Any) -> Snapshot:
    body = body_dict(body if body is not None else {}, {"label"})
    s = find(ws.sessions, sid, "session_not_found")
    _rate(pid)
    x = build(pid, ws, s, "manual", clean(body.get("label"), "label", "snapshot_label"))
    _store_new(pid, x, False)
    return x


def _signature(pid: str) -> Optional[tuple]:
    from .. import fsutil
    try:
        return fsutil.signature(store.project_dir(pid) / FILE)   # L62 : écritures différées comprises
    except OSError:
        return None


def _index(pid: str) -> tuple[list[dict], int]:
    """SEC-L60-05: metadata of every snapshot (no content) and the bytes used, cached per (mtime, size) of the file: the
    file is read and validated once per revision, whatever the number of readers."""
    sig = _signature(pid)
    with _lock:
        hit = _index_cache.get(pid)
        if hit is not None and hit[0] == sig:
            _index_cache.move_to_end(pid)
            return hit[1], hit[2]
        st = load(pid)
        metas, used = [meta(x) for x in st.snapshots], sum(x.size for x in st.snapshots)
        _index_cache[pid] = (sig, metas, used)
        _index_cache.move_to_end(pid)
        while len(_index_cache) > INDEX_ENTRIES:
            _index_cache.popitem(last=False)
        return metas, used


def _read_rate(pid: str) -> None:
    from ..auth import limiter
    if not limiter.allow(f"workshop-snapshot-read:{pid}:{user()}", LIMITS["reads_per_minute"]):
        raise WorkshopError(429, "snapshot_read_rate", max=LIMITS["reads_per_minute"])


def listing(pid: str, ws: WorkshopState, sid: str) -> dict:
    find(ws.sessions, sid, "session_not_found")
    _read_rate(pid)
    metas, used = _index(pid)
    return {"snapshots": [x for x in metas if x["session_id"] == sid],
            "limits": {**LIMITS, "max_kb": max_bytes() // 1024, "total_kb": max_total_bytes() // 1024, "used_kb": used // 1024}}


def get(pid: str, ws: WorkshopState, sid: str, snap_id: str) -> dict:
    """Detail on demand (SEC-L60-05): the index says whether the snapshot exists; only the snapshot asked for is validated."""
    find(ws.sessions, sid, "session_not_found")
    _read_rate(pid)
    metas, _ = _index(pid)
    if not any(m["id"] == snap_id and m["session_id"] == sid for m in metas):
        raise WorkshopError(404, "snapshot_not_found", id=str(snap_id)[:40])
    raw = store.read_file(pid, FILE)
    try:
        items = json.loads(raw or "{}").get("snapshots", [])
        one = next(y for y in items if isinstance(y, dict) and y.get("id") == snap_id and y.get("session_id") == sid)
        return Snapshot.model_validate(one).model_dump(mode="json")
    except (ValueError, TypeError, AttributeError, StopIteration):
        raise WorkshopError(404, "snapshot_not_found", id=str(snap_id)[:40])


def delete(pid: str, ws: WorkshopState, sid: str, snap_id: str) -> Snapshot:
    find(ws.sessions, sid, "session_not_found")
    with _lock:
        st = load(pid)
        x = next((y for y in st.snapshots if y.id == snap_id and y.session_id == sid), None)
        if x is None:
            raise WorkshopError(404, "snapshot_not_found", id=str(snap_id)[:40])
        if x.kind == "closing":
            raise WorkshopError(409, "snapshot_protected")
        st.snapshots = [y for y in st.snapshots if y.id != snap_id]
        save(pid, st)
    return x


# ---- status ------------------------------------------------------------------------------------------------------------

TRANSITIONS = {"pause": ("live",), "resume": ("paused",), "close": ("live", "paused"), "reopen": ("closed",)}


def _check(s: Session, action: str) -> None:
    if s.status not in TRANSITIONS[action]:
        raise WorkshopError(409, "session_bad_transition", current=s.status, action=action)


def _stamp(s: Session, status: str) -> None:
    s.status = status   # type: ignore[assignment]
    s.status_changed_at, s.status_changed_by = iso(), user()
    s.updated_at = s.status_changed_at


def pause(ws: WorkshopState, sid: str, body: Any) -> Session:
    from .service import _stop_clock
    body = body_dict(body if body is not None else {}, {"message"})
    s = find(ws.sessions, sid, "session_not_found")
    _check(s, "pause")
    s.paused_running = s.phase_started_at is not None
    _stop_clock(s, now())
    s.pause_message = clean(body.get("message"), "message", "pause_message")
    _stamp(s, "paused")
    return s


def resume(ws: WorkshopState, sid: str) -> Session:
    s = find(ws.sessions, sid, "session_not_found")
    _check(s, "resume")
    if s.paused_running and not s.phase_started_at:
        s.phase_started_at = iso()
    s.paused_running = False
    s.pause_message = ""
    _stamp(s, "live")
    return s


def close(pid: str, ws: WorkshopState, sid: str, body: Any) -> tuple[Session, Snapshot, list[str]]:
    """Closes the session and records the closing snapshot (taken with the status « closed »). Nothing is written if the
    snapshot cannot be stored (too big, limits)."""
    from .service import _stop_clock
    body = body_dict(body if body is not None else {}, {"label"})
    s = find(ws.sessions, sid, "session_not_found")
    _check(s, "close")
    label = clean(body.get("label"), "label", "snapshot_label")
    before = s.model_copy(deep=True)
    _stop_clock(s, now())
    s.paused_running = False
    s.pause_message = ""
    _stamp(s, "closed")
    s.closed_at, s.closed_by = s.status_changed_at, s.status_changed_by
    try:
        x = build(pid, ws, s, "closing", label)
        dropped = _store_new(pid, x, True)
    except BaseException:
        for f in Session.model_fields:
            setattr(s, f, getattr(before, f))
        raise
    return s, x, dropped


def reopen(ws: WorkshopState, sid: str) -> Session:
    s = find(ws.sessions, sid, "session_not_found")
    _check(s, "reopen")
    _stamp(s, "live")
    s.reopened_at = s.status_changed_at
    return s
