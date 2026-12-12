"""Whiteboard of the Data Therapy workshop (L58, D-L58-01, CONTRACTS.md §22): sticky notes, named groups, links between
groups, dot votes.

Stored in the annex file ``workshop-board.json`` (like the contribution queue), never in ``project.json``: a participant with
read access writes a sticky note or a dot without touching the model. Nothing here writes OWL; turning a group, a link or a
note into a workshop item (and then into the model) is done in ``workshop.handover`` through the workshop service and
``editing.ops.apply_ops``.

- Human notes go straight to the wall; Krakie's notes wait in the scribe's bin (``status: pending``) until the scribe
  accepts them (D-L58-01). The author is always set by the server: a client can never sign as Krakie.
- Groups, moving another person's note and deciding Krakie's notes belong to the scribe (the route checks the pen).
- Links (L58, named arrows): between any two wall cards (note or group), directed, named; any member may draw one, like a
  note; the author or the scribe changes or removes it. Krakie never draws a link.
- Dots: per person, per session and per phase, at most ``Session.dots_per_person`` (3 by default).
"""
from __future__ import annotations

import json
import math
import threading
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, model_validator

from ..projects import store
from .model import WorkshopState
from .service import WorkshopError, body_dict, choice, clean, find, first_name_ok, iso, new_id, user

FILE = "workshop-board.json"
NATURES = ("thing", "event", "rule", "question", "irritant")
KRAKIE = "krakie"   # reserved login (SEC-L57-02): never an account, never a first name
LIMITS = {"notes": 3000, "notes_per_session": 800, "groups": 300, "links": 600, "links_per_session": 300, "dots": 6000,
          "notes_per_author": 100, "links_per_author": 50,   # SEC-L59-01 : par compte et par séance (le scribe n'y est pas soumis)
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
    ai_role: Optional[str] = None          # L58 (§22.2) : rôle de Krakie avec IA qui l'a proposé (« proposé par Krakie (IA) »)
    ai_target: Optional["AiTarget"] = None  # définition proposée : le terme visé (jamais écrit dans le terme sans geste du scribe)
    created_at: str
    updated_at: str


class AiTarget(BaseModel):
    kind: Literal["term"]
    id: str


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


EndKind = Literal["note", "group"]


class Link(BaseModel):
    """Directed, named arrow between two cards of the wall. Links saved before the note ends existed have no kinds:
    they load as group ↔ group (defaults)."""
    id: str
    session_id: str
    source: str                    # note or group id (see ``source_kind``)
    target: str
    source_kind: EndKind = "group"
    target_kind: EndKind = "group"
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


Note.model_rebuild()


class Board(BaseModel):
    notes: list[Note] = Field(default_factory=list)
    groups: list[Group] = Field(default_factory=list)
    links: list[Link] = Field(default_factory=list)
    dots: list[Dot] = Field(default_factory=list)

    @model_validator(mode="after")
    def _sound_links(self) -> "Board":
        """Every loaded board (file, ``.krk`` import) keeps only sound links: both ends exist, in the link's session, not
        the same card; a note end must be on the wall. Nothing else of the board is touched."""
        bad = link_problems(self)
        if bad:
            self.links = [x for x in self.links if x.id not in bad]
        return self


def input_problems(b: "Board") -> Optional[str]:
    """SEC-L59-10 : the input bounds of the wall replayed on a whole board (``.krk`` import): text lengths, coordinates,
    per-session caps. Returns the first problem (``field``), or None. Old link labels up to 120 characters stay valid."""
    from .service import TEXT

    def too_long(v: str, kind: str) -> bool:
        return len(v) > TEXT[kind][0]

    for n in b.notes:
        if not n.text or too_long(n.text, "note") or too_long(n.author.name, "first_name"):
            return "notes.text"
        for v in (n.x, n.y):
            if not math.isfinite(v) or abs(v) > COORD:
                return "notes.x/y"
    for g in b.groups:
        if too_long(g.name, "group_name"):
            return "groups.name"
        for v in (g.x, g.y):
            if not math.isfinite(v) or abs(v) > COORD:
                return "groups.x/y"
    for x in b.links:
        if len(x.label) > 120:
            return "links.label"
    per: dict[tuple[str, str], int] = {}
    for kind, items in (("notes", b.notes), ("links", b.links)):
        for it in items:
            per[(kind, it.session_id)] = per.get((kind, it.session_id), 0) + 1
    for (kind, _), n in per.items():
        if n > LIMITS[f"{kind}_per_session"]:
            return f"{kind}_per_session"
    return None


def link_problems(b: "Board") -> dict[str, str]:
    """Link id -> reason (``dangling``, ``other_session``, ``self``, ``note_not_on_wall``) for every unsound link."""
    notes = {n.id: n for n in b.notes}
    groups = {g.id: g for g in b.groups}
    out: dict[str, str] = {}
    for x in b.links:
        ends = []
        for kind, eid in ((x.source_kind, x.source), (x.target_kind, x.target)):
            ends.append(notes.get(eid) if kind == "note" else groups.get(eid))
        if any(e is None for e in ends):
            out[x.id] = "dangling"
        elif any(e.session_id != x.session_id for e in ends):
            out[x.id] = "other_session"
        elif (x.source_kind, x.source) == (x.target_kind, x.target):
            out[x.id] = "self"
        elif any(k == "note" and e.status != "wall" for k, e in zip((x.source_kind, x.target_kind), ends)):
            out[x.id] = "note_not_on_wall"
    return out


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


def _author_cap(n: int, key: str) -> None:
    """SEC-L59-01 : one participant cannot fill a session for everybody."""
    if n >= LIMITS[key]:
        raise WorkshopError(429, "board_author_limit", max=LIMITS[key])


def _phase(ws: WorkshopState, s, raw: Any) -> str:
    from .model import canon_phase, PHASES
    if raw is None:
        return s.phase
    return choice(canon_phase(raw), "phase", tuple(a.id for a in s.agenda) or PHASES)   # L60 : phases de l'agenda


def _writable(ws: Optional[WorkshopState], sid: str, scribe: bool) -> None:
    """L60 (D-L58-05): paused session, the scribe only; closed session, nobody (a deleted session: nothing to check)."""
    from .service import check_writable
    s = next((x for x in (ws.sessions if ws else []) if x.id == sid), None)
    if s is not None:
        check_writable(s, scribe)


# ---- notes --------------------------------------------------------------------------------------------------------------

NOTE_FIELDS = {"session_id", "phase", "nature", "text", "x", "y", "name", "group_id"}


def add_note(pid: str, ws: WorkshopState, body: Any, krakie: bool = False, scribe: bool = False,
             ai_role: Optional[str] = None, ai_target: Optional[dict] = None) -> Note:
    """A human note goes to the wall; a Krakie note (server side only) waits for the scribe. ``group_id`` needs the scribe.
    ``ai_role`` / ``ai_target``: server side only, for Krakie's AI proposals (never from a request body)."""
    body = body_dict(body, NOTE_FIELDS)
    if (ai_role or ai_target) and not krakie:
        raise ValueError("ai proposals are Krakie notes")
    if not krakie:
        _rate(pid, "create")
    s = _session(ws, body.get("session_id"))
    _writable(ws, s.id, scribe or krakie)
    name = clean(body.get("name"), "name", "first_name")
    if name and not first_name_ok(name):
        raise WorkshopError(422, "bad_first_name")
    t = iso()
    n = Note(id=new_id("n"), session_id=s.id, phase=_phase(ws, s, body.get("phase")),
             nature=choice(body.get("nature", "thing"), "nature", NATURES), text=clean(body.get("text"), "text", "note", required=True),
             x=_coord(body.get("x", 0), "x"), y=_coord(body.get("y", 0), "y"),
             status="pending" if krakie else "wall",
             author=Author(kind="krakie", login=None, name="Krakie") if krakie else Author(kind="human", login=user(), name=name),
             ai_role=ai_role, ai_target=AiTarget(**ai_target) if ai_target else None,
             created_at=t, updated_at=t)
    with _lock:
        b = load(pid)
        _cap(len(b.notes), "notes")
        _cap(sum(x.session_id == s.id for x in b.notes), "notes_per_session")
        if not krakie and not scribe:
            _author_cap(sum(x.session_id == s.id and x.author.kind == "human" and x.author.login == user() for x in b.notes), "notes_per_author")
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
        _writable(ws, n.session_id, scribe)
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


def delete_note(pid: str, nid: str, scribe: bool, removed_links: Optional[list] = None, ws: Optional[WorkshopState] = None) -> Note:
    with _lock:
        b = load(pid)
        n = _note(b, nid)
        _writable(ws, n.session_id, scribe)
        if not scribe and not (n.author.kind == "human" and n.author.login == user()):
            raise WorkshopError(403, "not_author")
        b.notes = [x for x in b.notes if x.id != nid]
        b.dots = [d for d in b.dots if not (d.target_kind == "note" and d.target_id == nid)]
        _cascade_links(b, "note", nid, removed_links)
        save(pid, b)
    return n


def _touches(x: "Link", kind: str, eid: str) -> bool:
    return (x.source_kind, x.source) == (kind, eid) or (x.target_kind, x.target) == (kind, eid)


def _cascade_links(b: "Board", kind: str, eid: str, removed: Optional[list]) -> None:
    gone = [x.id for x in b.links if _touches(x, kind, eid)]
    b.links = [x for x in b.links if x.id not in gone]
    if removed is not None:
        removed.extend(gone)


def decide_note(pid: str, nid: str, accept: bool, body: Any, ws: Optional[WorkshopState] = None) -> Note:
    """Scribe only: a Krakie note in the bin goes to the wall (``accept``, text and nature may be corrected) or is rejected."""
    body = body_dict(body if body is not None else {}, {"text", "nature", "x", "y"} if accept else set())
    with _lock:
        b = load(pid)
        n = _note(b, nid)
        _writable(ws, n.session_id, True)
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
    _writable(ws, s.id, True)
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


def update_group(pid: str, gid: str, body: Any, ws: Optional[WorkshopState] = None) -> Group:
    body = body_dict(body, {"name", "x", "y"})
    with _lock:
        b = load(pid)
        g = _group(b, gid)
        _writable(ws, g.session_id, True)
        if "name" in body:
            g.name = clean(body["name"], "name", "group_name", required=True)
        for f in ("x", "y"):
            if f in body:
                setattr(g, f, _coord(body[f], f))
        g.updated_at = iso()
        save(pid, b)
    return g


def delete_group(pid: str, gid: str, removed_links: Optional[list] = None, ws: Optional[WorkshopState] = None) -> Group:
    """The notes stay on the wall, ungrouped; the links touching the group and its dots go with it."""
    with _lock:
        b = load(pid)
        g = _group(b, gid)
        _writable(ws, g.session_id, True)
        for n in b.notes:
            if n.group_id == gid:
                n.group_id = None
        b.groups = [x for x in b.groups if x.id != gid]
        _cascade_links(b, "group", gid, removed_links)
        b.dots = [d for d in b.dots if not (d.target_kind == "group" and d.target_id == gid)]
        save(pid, b)
    return g


LINK_FIELDS = {"session_id", "source", "target", "label"}


def _end(b: Board, raw: Any, field: str, sid: str) -> tuple[str, str]:
    """A link end: ``{kind: note|group, id}``, or a bare string read as a group id (clients before note ends)."""
    if isinstance(raw, str):
        kind, eid = "group", raw
    else:
        raw = body_dict(raw, {"kind", "id"})
        kind = choice(raw.get("kind"), f"{field}.kind", ("note", "group"))
        eid = raw.get("id")
    if kind == "group":
        return "group", _group(b, eid, sid).id
    n = _note(b, eid)
    if n.session_id != sid:
        raise WorkshopError(422, "board_other_session", id=n.id)
    if n.status != "wall":
        raise WorkshopError(409, "note_not_on_wall", id=n.id)
    return "note", n.id


def _duplicate(b: Board, ln: "Link", skip: Optional[str] = None) -> bool:
    return any(x.id != skip and (x.source_kind, x.source, x.target_kind, x.target) == (ln.source_kind, ln.source, ln.target_kind, ln.target)
               and x.label.casefold() == ln.label.casefold() for x in b.links)


def add_link(pid: str, ws: WorkshopState, body: Any, scribe: bool = False) -> Link:
    """Any member draws a named arrow between two wall cards (note or group) of a session; the author is the account."""
    body = body_dict(body, LINK_FIELDS)
    _rate(pid, "create")
    s = _session(ws, body.get("session_id"))
    _writable(ws, s.id, scribe)
    label = clean(body.get("label"), "label", "link_label")
    t = iso()
    with _lock:
        b = load(pid)
        _cap(len(b.links), "links")
        _cap(sum(x.session_id == s.id for x in b.links), "links_per_session")
        if not scribe:
            _author_cap(sum(x.session_id == s.id and x.created_by == user() for x in b.links), "links_per_author")
        (ka, a), (kz, z) = _end(b, body.get("source"), "source", s.id), _end(b, body.get("target"), "target", s.id)
        if (ka, a) == (kz, z):
            raise WorkshopError(422, "link_same_group" if ka == "group" else "link_self")
        ln = Link(id=new_id("l"), session_id=s.id, source=a, target=z, source_kind=ka, target_kind=kz, label=label,  # type: ignore[arg-type]
                  created_at=t, updated_at=t, created_by=user())
        if _duplicate(b, ln):
            raise WorkshopError(409, "duplicate_link")
        b.links.append(ln)
        save(pid, b)
    return ln


def _own_link(ln: "Link", scribe: bool) -> None:
    if not scribe and ln.created_by != user():
        raise WorkshopError(403, "not_author")


def update_link(pid: str, lid: str, body: Any, scribe: bool = True, ws: Optional[WorkshopState] = None) -> Link:
    """Rename (``label``) or turn round (``reverse: true``): the author of the link or the scribe."""
    body = body_dict(body, {"label", "reverse"})
    if "reverse" in body and body["reverse"] is not True:
        raise WorkshopError(422, "bad_value", field="reverse", value=str(body["reverse"])[:20], allowed="true")
    _rate(pid, "update")
    with _lock:
        b = load(pid)
        ln = find(b.links, lid, "link_not_found")
        _writable(ws, ln.session_id, scribe)
        _own_link(ln, scribe)
        new = ln.model_copy()
        if "label" in body:
            new.label = clean(body["label"], "label", "link_label")
        if body.get("reverse"):
            new.source, new.target = ln.target, ln.source
            new.source_kind, new.target_kind = ln.target_kind, ln.source_kind
        if _duplicate(b, new, skip=ln.id):
            raise WorkshopError(409, "duplicate_link")
        ln.label, ln.source, ln.target, ln.source_kind, ln.target_kind = new.label, new.source, new.target, new.source_kind, new.target_kind
        ln.updated_at = iso()
        save(pid, b)
    return ln


def delete_link(pid: str, lid: str, scribe: bool = True, ws: Optional[WorkshopState] = None) -> Link:
    with _lock:
        b = load(pid)
        ln = find(b.links, lid, "link_not_found")
        _writable(ws, ln.session_id, scribe)
        _own_link(ln, scribe)
        b.links = [x for x in b.links if x.id != lid]
        save(pid, b)
    return ln


def link_brief(ln: Link) -> dict:
    """Event and projection data of a link (no account)."""
    return {"id": ln.id, "source": ln.source, "source_kind": ln.source_kind, "target": ln.target, "target_kind": ln.target_kind,
            "label": ln.label}


# ---- dots ---------------------------------------------------------------------------------------------------------------

def add_dot(pid: str, ws: WorkshopState, body: Any, scribe: bool = False) -> Dot:
    """One dot of the caller on a wall note or a group of the session, in the session's current phase (stacking allowed)."""
    body = body_dict(body, {"session_id", "target"})
    _rate(pid, "create")
    s = _session(ws, body.get("session_id"))
    _writable(ws, s.id, scribe)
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


def delete_dot(pid: str, did: str, scribe: bool, ws: Optional[WorkshopState] = None) -> Dot:
    with _lock:
        b = load(pid)
        d = find(b.dots, did, "dot_not_found")
        _writable(ws, d.session_id, scribe)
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

def ai_signature() -> str:
    from . import messages
    from .service import lang
    return messages.AI_SIGNATURE[1 if lang() == "en" else 0]


def note_out(n: Note, public: bool = False) -> dict:
    return _note_out(n, public)


def _note_out(n: Note, public: bool) -> dict:
    d = n.model_dump(mode="json")
    if n.ai_role:   # L58 (§22.2) : sortie de l'IA toujours signée
        d["signature"] = ai_signature()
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
        "status": s.status, "pause_message": s.pause_message, "timeline_enabled": s.lifecycle_enabled,   # L60
        "disagreement_markers": _markers(ws, b, sid),   # L60 : marqueurs ≠ (identifiants et libellés seulement)
    }


def _markers(ws: WorkshopState, b: "Board", sid: str) -> list[dict]:
    from . import disagreements as dz
    return dz.markers(ws, b, sid)


def projection(pid: str, sid: str, phase: str, loaded: Optional["Board"] = None) -> dict:
    """Projected screen: wall notes only, no human first name, dot totals of the current phase."""
    b = loaded if loaded is not None else load(pid)
    return {"notes": [_note_out(x, True) for x in b.notes if x.session_id == sid and x.status == "wall"],
            "groups": [{"id": g.id, "name": g.name, "x": g.x, "y": g.y, "phase": g.phase} for g in b.groups if g.session_id == sid],
            "links": [link_brief(ln) for ln in b.links if ln.session_id == sid],
            "dots": dot_tallies(b, sid, phase)}


def brief(n: Note) -> dict:
    """Event data for a wall note: business words only, no human first name, no login (the projected screen listens)."""
    return {"id": n.id, "nature": n.nature, "text": n.text, "group_id": n.group_id, "x": n.x, "y": n.y, "phase": n.phase,
            "krakie": n.author.kind == "krakie", "ai": bool(n.ai_role)}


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
    each with the « thing » notes that come out of it (same group, a group linked to the event's group, or a note linked to
    the event note). A thing that is
    neither a glossary term nor a synonym is flagged (``in_glossary: false``)."""
    from .krakie import _stem
    s = find(ws.sessions, sid, "session_not_found")
    if not s.lifecycle_enabled:   # L60 (D-L60-01) : frise liée à l'option cycle de vie ; post-it « événement » conservés
        return {"session_id": sid, "enabled": False, "events": [], "missing_from_glossary": []}
    b = load(pid)
    wall = [n for n in b.notes if n.session_id == sid and n.status == "wall"]
    known = {_stem(v) for t in ws.glossary for v in (t.term, *t.synonyms)}
    linked: dict[str, set[str]] = {}   # group ↔ group links
    direct: dict[str, set[str]] = {}   # note ↔ note links (L58 : liens entre post-it)
    for ln in b.links:
        if ln.session_id != sid or ln.source_kind != ln.target_kind:
            continue
        m = linked if ln.source_kind == "group" else direct
        m.setdefault(ln.source, set()).add(ln.target)
        m.setdefault(ln.target, set()).add(ln.source)
    events = sorted((n for n in wall if n.nature == "event"), key=lambda n: (n.x, n.created_at))
    out, missing = [], {}
    for i, e in enumerate(events, 1):
        groups = ({e.group_id} | linked.get(e.group_id, set())) if e.group_id else set()
        things = [n for n in wall if n.nature == "thing" and (n.group_id in groups or n.id in direct.get(e.id, set()))]
        items = [{"id": n.id, "text": n.text, "in_glossary": _stem(n.text) in known} for n in things]
        for it in items:
            if not it["in_glossary"]:
                missing.setdefault(_stem(it["text"]), it["text"])
        out.append({"order": i, "id": e.id, "text": e.text, "group_id": e.group_id, "things": items})
    return {"session_id": sid, "enabled": True, "events": out, "missing_from_glossary": list(missing.values())}
