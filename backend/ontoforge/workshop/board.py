"""Whiteboard of the Data Therapy workshop (L58, D-L58-01, CONTRACTS.md §22): sticky notes, named groups, links between
groups, dot votes.

Stored in the annex file ``workshop-board.json`` (like the contribution queue), never in ``project.json``: a participant with
read access writes a sticky note or a dot without touching the model. Nothing here writes OWL; turning a group, a link or a
note into a workshop item (and then into the model) is done in ``workshop.handover`` through the workshop service and
``editing.ops.apply_ops``.

- Human notes go straight to the wall; Krakie's notes wait in the scribe's bin (``status: pending``) until the scribe
  accepts them (D-L58-01). The author is always set by the server: a client can never sign as Krakie.
- Groups, links, moving another person's note and deciding Krakie's notes belong to the scribe (the route checks the pen).
- Dots: per person, per session and per phase, at most ``Session.dots_per_person`` (3 by default).
"""
from __future__ import annotations

import json
import math
import threading
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from ..projects import store
from .model import WorkshopState
from .service import WorkshopError, body_dict, choice, clean, find, first_name_ok, iso, new_id, user

FILE = "workshop-board.json"
NATURES = ("thing", "event", "rule", "question", "irritant")
KRAKIE = "krakie"   # reserved login (SEC-L57-02): never an account, never a first name
LIMITS = {"notes": 3000, "notes_per_session": 800, "groups": 300, "links": 600, "dots": 6000,
          "create_per_minute": 30, "update_per_minute": 240}
COORD = 100_000.0
_lock = threading.RLock()

Nature = Literal["thing", "event", "rule", "question", "irritant"]


class Author(BaseModel):
    kind: Literal["human", "krakie"] = "human"
    login: Optional[str] = None   # account (humans); None for Krakie
    name: str = ""                # first name given by the participant (indication only)


class Result(BaseModel):
    """What a note, a group or a link became in the workshop (provenance, CONTRACTS §22)."""
    kind: Literal["term", "question", "open_point", "rule"]
    id: str
    at: str
    by: Optional[str] = None


class Note(BaseModel):
    id: str
    session_id: str
    phase: str
    nature: Nature = "thing"
    text: str
    x: float = 0.0
    y: float = 0.0
    group_id: Optional[str] = None
    status: Literal["wall", "pending", "rejected"] = "wall"
    author: Author = Field(default_factory=Author)
    result: Optional[Result] = None
    decided_by: Optional[str] = None
    decided_at: Optional[str] = None
    created_at: str
    updated_at: str


class Group(BaseModel):
    id: str
    session_id: str
    phase: str
    name: str
    x: float = 0.0
    y: float = 0.0
    result: Optional[Result] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class Link(BaseModel):
    id: str
    session_id: str
    source: str   # group id
    target: str   # group id
    label: str = ""
    result: Optional[Result] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class Dot(BaseModel):
    id: str
    session_id: str
    phase: str
    author: str
    target_kind: Literal["note", "group"]
    target_id: str
    created_at: str


class Board(BaseModel):
    notes: list[Note] = Field(default_factory=list)
    groups: list[Group] = Field(default_factory=list)
    links: list[Link] = Field(default_factory=list)
    dots: list[Dot] = Field(default_factory=list)


# ---- storage ------------------------------------------------------------------------------------------------------------

def load(pid: str) -> Board:
    raw = store.read_file(pid, FILE)
    if not raw:
        return Board()
    try:
        return Board.model_validate(json.loads(raw))
    except (ValueError, TypeError):
        return Board()


def save(pid: str, b: Board) -> None:
    store.write_file(pid, FILE, b.model_dump_json())


def lock() -> threading.RLock:
    return _lock


# ---- checks -------------------------------------------------------------------------------------------------------------

def _rate(pid: str, kind: str) -> None:
    from ..auth import limiter
    key = "create_per_minute" if kind == "create" else "update_per_minute"
    if not limiter.allow(f"workshop-board-{kind}:{pid}:{user()}", LIMITS[key]):
        raise WorkshopError(429, "board_rate", max=LIMITS[key])


def _coord(v: Any, field: str) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or abs(v) > COORD:
        raise WorkshopError(422, "bad_value", field=field, value=str(v)[:20], allowed=f"-{int(COORD)}…{int(COORD)}")
    return float(v)


def _session(ws: WorkshopState, sid: Any):
    if sid is None:
        raise WorkshopError(422, "required", field="session_id")
    return find(ws.sessions, sid, "session_not_found")


def _cap(n: int, key: str) -> None:
    if n >= LIMITS[key]:
        raise WorkshopError(422, "board_limit", max=LIMITS[key], what=key)


def _phase(ws: WorkshopState, s, raw: Any) -> str:
    from .model import canon_phase, PHASES
    if raw is None:
        return s.phase
    return choice(canon_phase(raw), "phase", PHASES)


# ---- notes --------------------------------------------------------------------------------------------------------------

NOTE_FIELDS = {"session_id", "phase", "nature", "text", "x", "y", "name", "group_id"}


def add_note(pid: str, ws: WorkshopState, body: Any, krakie: bool = False, scribe: bool = False) -> Note:
    """A human note goes to the wall; a Krakie note (server side only) waits for the scribe. ``group_id`` needs the scribe."""
    body = body_dict(body, NOTE_FIELDS)
    if not krakie:
        _rate(pid, "create")
    s = _session(ws, body.get("session_id"))
    name = clean(body.get("name"), "name", "first_name")
    if name and not first_name_ok(name):
        raise WorkshopError(422, "bad_first_name")
    t = iso()
    n = Note(id=new_id("n"), session_id=s.id, phase=_phase(ws, s, body.get("phase")),
             nature=choice(body.get("nature", "thing"), "nature", NATURES), text=clean(body.get("text"), "text", "note", required=True),
             x=_coord(body.get("x", 0), "x"), y=_coord(body.get("y", 0), "y"),
             status="pending" if krakie else "wall",
             author=Author(kind="krakie", login=None, name="Krakie") if krakie else Author(kind="human", login=user(), name=name),
             created_at=t, updated_at=t)
    with _lock:
        b = load(pid)
        _cap(len(b.notes), "notes")
        _cap(sum(x.session_id == s.id for x in b.notes), "notes_per_session")
        if body.get("group_id") is not None:
            if not scribe:
                raise WorkshopError(409, "scribe_required")
            n.group_id = _group(b, body["group_id"], s.id).id
        b.notes.append(n)
        save(pid, b)
    return n


def _note(b: Board, nid: Any) -> Note:
    return find(b.notes, nid, "note_not_found")


def _group(b: Board, gid: Any, sid: Optional[str] = None) -> Group:
    g = find(b.groups, gid, "group_not_found")
    if sid is not None and g.session_id != sid:
        raise WorkshopError(422, "board_other_session", id=str(gid)[:40])
    return g


def update_note(pid: str, ws: WorkshopState, nid: str, body: Any, scribe: bool) -> Note:
    """The author moves or rewrites their own wall note; the scribe may change any note, and alone groups or ungroups it."""
    body = body_dict(body, {"phase", "nature", "text", "x", "y", "group_id"})
    _rate(pid, "update")
    with _lock:
        b = load(pid)
        n = _note(b, nid)
        own = n.author.kind == "human" and n.author.login == user() and n.status == "wall"
        if not scribe and (not own or "group_id" in body or "phase" in body):
            raise WorkshopError(403, "not_author") if not own else WorkshopError(409, "scribe_required")
        if "text" in body:
            n.text = clean(body["text"], "text", "note", required=True)
        if "nature" in body:
            n.nature = choice(body["nature"], "nature", NATURES)   # type: ignore[assignment]
        for f in ("x", "y"):
            if f in body:
                setattr(n, f, _coord(body[f], f))
        if "phase" in body:
            n.phase = _phase(ws, _session(ws, n.session_id), body["phase"])
        if "group_id" in body:
            n.group_id = None if body["group_id"] is None else _group(b, body["group_id"], n.session_id).id
        n.updated_at = iso()
        save(pid, b)
    return n


def delete_note(pid: str, nid: str, scribe: bool) -> Note:
    with _lock:
        b = load(pid)
        n = _note(b, nid)
        if not scribe and not (n.author.kind == "human" and n.author.login == user()):
            raise WorkshopError(403, "not_author")
        b.notes = [x for x in b.notes if x.id != nid]
        b.dots = [d for d in b.dots if not (d.target_kind == "note" and d.target_id == nid)]
        save(pid, b)
    return n


def decide_note(pid: str, nid: str, accept: bool, body: Any) -> Note:
    """Scribe only: a Krakie note in the bin goes to the wall (``accept``, text and nature may be corrected) or is rejected."""
    body = body_dict(body if body is not None else {}, {"text", "nature", "x", "y"} if accept else set())
    with _lock:
        b = load(pid)
        n = _note(b, nid)
        if n.status != "pending":
            raise WorkshopError(409, "note_decided", id=nid)
        if accept:
            if "text" in body:
                n.text = clean(body["text"], "text", "note", required=True)
            if "nature" in body:
                n.nature = choice(body["nature"], "nature", NATURES)   # type: ignore[assignment]
            for f in ("x", "y"):
                if f in body:
                    setattr(n, f, _coord(body[f], f))
        n.status = "wall" if accept else "rejected"
        n.decided_by, n.decided_at = user(), iso()
        n.updated_at = n.decided_at
        save(pid, b)
    return n


# ---- groups and links ---------------------------------------------------------------------------------------------------

def add_group(pid: str, ws: WorkshopState, body: Any) -> Group:
    body = body_dict(body, {"session_id", "phase", "name", "x", "y", "note_ids"})
    s = _session(ws, body.get("session_id"))
    t = iso()
    g = Group(id=new_id("g"), session_id=s.id, phase=_phase(ws, s, body.get("phase")),
              name=clean(body.get("name"), "name", "group_name", required=True),
              x=_coord(body.get("x", 0), "x"), y=_coord(body.get("y", 0), "y"), created_at=t, updated_at=t, created_by=user())
    ids = body.get("note_ids", [])
    if not isinstance(ids, list) or len(ids) > 200:
        raise WorkshopError(422, "bad_type", field="note_ids", expected="liste")
    with _lock:
        b = load(pid)
        _cap(len(b.groups), "groups")
        for nid in ids:
            n = _note(b, nid)
            if n.session_id != s.id:
                raise WorkshopError(422, "board_other_session", id=str(nid)[:40])
            if n.status != "wall":
                raise WorkshopError(409, "note_not_on_wall", id=n.id)
            n.group_id, n.updated_at = g.id, t
        b.groups.append(g)
        save(pid, b)
    return g


def update_group(pid: str, gid: str, body: Any) -> Group:
    body = body_dict(body, {"name", "x", "y"})
    with _lock:
        b = load(pid)
        g = _group(b, gid)
        if "name" in body:
            g.name = clean(body["name"], "name", "group_name", required=True)
        for f in ("x", "y"):
            if f in body:
                setattr(g, f, _coord(body[f], f))
        g.updated_at = iso()
        save(pid, b)
    return g


def delete_group(pid: str, gid: str) -> Group:
    """The notes stay on the wall, ungrouped; the links touching the group and its dots go with it."""
    with _lock:
        b = load(pid)
        g = _group(b, gid)
        for n in b.notes:
            if n.group_id == gid:
                n.group_id = None
        b.groups = [x for x in b.groups if x.id != gid]
        b.links = [x for x in b.links if gid not in (x.source, x.target)]
        b.dots = [d for d in b.dots if not (d.target_kind == "group" and d.target_id == gid)]
        save(pid, b)
    return g


def add_link(pid: str, ws: WorkshopState, body: Any) -> Link:
    body = body_dict(body, {"session_id", "source", "target", "label"})
    s = _session(ws, body.get("session_id"))
    label = clean(body.get("label"), "label", "link_label")
    t = iso()
    with _lock:
        b = load(pid)
        _cap(len(b.links), "links")
        a, z = _group(b, body.get("source"), s.id), _group(b, body.get("target"), s.id)
        if a.id == z.id:
            raise WorkshopError(422, "link_same_group")
        if any(x.source == a.id and x.target == z.id and x.label.casefold() == label.casefold() for x in b.links):
            raise WorkshopError(409, "duplicate_link")
        ln = Link(id=new_id("l"), session_id=s.id, source=a.id, target=z.id, label=label, created_at=t, updated_at=t, created_by=user())
        b.links.append(ln)
        save(pid, b)
    return ln


def update_link(pid: str, lid: str, body: Any) -> Link:
    body = body_dict(body, {"label"})
    with _lock:
        b = load(pid)
        ln = find(b.links, lid, "link_not_found")
        if "label" in body:
            ln.label = clean(body["label"], "label", "link_label")
        ln.updated_at = iso()
        save(pid, b)
    return ln


def delete_link(pid: str, lid: str) -> Link:
    with _lock:
        b = load(pid)
        ln = find(b.links, lid, "link_not_found")
        b.links = [x for x in b.links if x.id != lid]
        save(pid, b)
    return ln


# ---- dots ---------------------------------------------------------------------------------------------------------------

def add_dot(pid: str, ws: WorkshopState, body: Any) -> Dot:
    """One dot of the caller on a wall note or a group of the session, in the session's current phase (stacking allowed)."""
    body = body_dict(body, {"session_id", "target"})
    _rate(pid, "create")
    s = _session(ws, body.get("session_id"))
    tg = body_dict(body.get("target"), {"kind", "id"}) if body.get("target") is not None else None
    if tg is None:
        raise WorkshopError(422, "required", field="target")
    kind = choice(tg.get("kind"), "target.kind", ("note", "group"))
    me = user()
    with _lock:
        b = load(pid)
        _cap(len(b.dots), "dots")
        if kind == "note":
            n = _note(b, tg.get("id"))
            if n.session_id != s.id or n.status != "wall":
                raise WorkshopError(409, "note_not_on_wall", id=n.id)
        else:
            _group(b, tg.get("id"), s.id)
        used = sum(d.author == me and d.session_id == s.id and d.phase == s.phase for d in b.dots)
        if used >= s.dots_per_person:
            raise WorkshopError(409, "dots_exhausted", max=s.dots_per_person)
        d = Dot(id=new_id("d"), session_id=s.id, phase=s.phase, author=me, target_kind=kind, target_id=tg["id"], created_at=iso())
        b.dots.append(d)
        save(pid, b)
    return d


def delete_dot(pid: str, did: str, scribe: bool) -> Dot:
    with _lock:
        b = load(pid)
        d = find(b.dots, did, "dot_not_found")
        if d.author != user() and not scribe:
            raise WorkshopError(403, "not_author")
        b.dots = [x for x in b.dots if x.id != did]
        save(pid, b)
    return d


def dot_tallies(b: Board, sid: str, phase: Optional[str] = None) -> dict[str, int]:
    out: dict[str, int] = {}
    for d in b.dots:
        if d.session_id == sid and (phase is None or d.phase == phase):
            out[d.target_id] = out.get(d.target_id, 0) + 1
    return out


# ---- views --------------------------------------------------------------------------------------------------------------

def _note_out(n: Note, public: bool) -> dict:
    d = n.model_dump(mode="json")
    if public:   # D-L58-01 : sur l'écran projeté, les post-it de Krakie restent signés, les prénoms humains n'y figurent pas
        d["author"] = {"kind": n.author.kind, "name": "Krakie" if n.author.kind == "krakie" else ""}
        for k in ("decided_by", "decided_at"):
            d.pop(k, None)
    return d


def view(pid: str, ws: WorkshopState, sid: str, scribe: bool) -> dict:
    """Board of a session. Krakie's bin (``pending``) is shown to the scribe only."""
    s = find(ws.sessions, sid, "session_not_found")
    b = load(pid)
    me = user()
    notes = [x for x in b.notes if x.session_id == sid and (x.status == "wall" or (scribe and x.status == "pending"))]
    mine = [{"id": d.id, "target": {"kind": d.target_kind, "id": d.target_id}, "phase": d.phase}
            for d in b.dots if d.author == me and d.session_id == sid]
    used = sum(1 for d in mine if d["phase"] == s.phase)
    return {
        "session_id": sid, "phase": s.phase,
        "notes": [_note_out(x, False) for x in notes if x.status == "wall"],
        "pending": [_note_out(x, False) for x in notes if x.status == "pending"],
        "groups": [g.model_dump(mode="json") for g in b.groups if g.session_id == sid],
        "links": [ln.model_dump(mode="json") for ln in b.links if ln.session_id == sid],
        "dots": {"tallies": dot_tallies(b, sid, s.phase), "tallies_all": dot_tallies(b, sid), "mine": mine,
                 "per_person": s.dots_per_person, "used": used, "remaining": max(0, s.dots_per_person - used)},
        "natures": list(NATURES), "limits": LIMITS,
    }


def projection(pid: str, sid: str, phase: str) -> dict:
    """Projected screen: wall notes only, no human first name, dot totals of the current phase."""
    b = load(pid)
    return {"notes": [_note_out(x, True) for x in b.notes if x.session_id == sid and x.status == "wall"],
            "groups": [{"id": g.id, "name": g.name, "x": g.x, "y": g.y, "phase": g.phase} for g in b.groups if g.session_id == sid],
            "links": [{"id": ln.id, "source": ln.source, "target": ln.target, "label": ln.label} for ln in b.links if ln.session_id == sid],
            "dots": dot_tallies(b, sid, phase)}


def brief(n: Note) -> dict:
    """Event data for a wall note: business words only, no human first name, no login (the projected screen listens)."""
    return {"id": n.id, "nature": n.nature, "text": n.text, "group_id": n.group_id, "x": n.x, "y": n.y, "phase": n.phase,
            "krakie": n.author.kind == "krakie"}


def purge_session(pid: str, sid: str) -> None:
    with _lock:
        b = load(pid)
        b.notes = [x for x in b.notes if x.session_id != sid]
        b.groups = [x for x in b.groups if x.session_id != sid]
        b.links = [x for x in b.links if x.session_id != sid]
        b.dots = [x for x in b.dots if x.session_id != sid]
        save(pid, b)


# ---- event timeline (L58 2a §3) ---------------------------------------------------------------------------------------

def timeline(pid: str, ws: WorkshopState, sid: str) -> dict:
    """Event-storming timeline: the « event » notes on the wall, in time order (left to right on the wall, then creation),
    each with the « thing » notes that come out of it (same group, or a group linked to the event's group). A thing that is
    neither a glossary term nor a synonym is flagged (``in_glossary: false``)."""
    from .krakie import _stem
    find(ws.sessions, sid, "session_not_found")
    b = load(pid)
    wall = [n for n in b.notes if n.session_id == sid and n.status == "wall"]
    known = {_stem(v) for t in ws.glossary for v in (t.term, *t.synonyms)}
    linked: dict[str, set[str]] = {}
    for ln in b.links:
        if ln.session_id == sid:
            linked.setdefault(ln.source, set()).add(ln.target)
            linked.setdefault(ln.target, set()).add(ln.source)
    events = sorted((n for n in wall if n.nature == "event"), key=lambda n: (n.x, n.created_at))
    out, missing = [], {}
    for i, e in enumerate(events, 1):
        groups = ({e.group_id} | linked.get(e.group_id, set())) if e.group_id else set()
        things = [n for n in wall if n.nature == "thing" and n.group_id in groups]
        items = [{"id": n.id, "text": n.text, "in_glossary": _stem(n.text) in known} for n in things]
        for it in items:
            if not it["in_glossary"]:
                missing.setdefault(_stem(it["text"]), it["text"])
        out.append({"order": i, "id": e.id, "text": e.text, "group_id": e.group_id, "things": items})
    return {"session_id": sid, "events": out, "missing_from_glossary": list(missing.values())}
