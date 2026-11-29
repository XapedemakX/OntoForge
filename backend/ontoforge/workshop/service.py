"""Workshop service (L56, CONTRACTS.md §21): input checks, CRUD, single scribe, promotion, coverage, projected view.

- Input: every text is checked here (type, length, control and bidi override characters) before it reaches the project.
- Single scribe: a lease kept in the annex file ``workshop-seat.json`` (never in ``project.json``, so a ``PUT`` of the
  project cannot touch it). Claiming the pen returns a random seat token; every workshop write must carry it in the
  ``X-Workshop-Seat`` header. Another seat gets a clean 409.
- Promotion: a glossary term becomes a class, attribute, relation or enumeration value through ``editing.ops.apply_ops``
  only (all-or-nothing OWL 2 checks, undo history); ``dcterms:source`` names the session and the term.
- Coverage: ``assistant.docdraft.coverage`` (L25) applied to the persistent competency questions.
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import json
import os
import re
import secrets
import unicodedata
from typing import Any, Optional

from fastapi import HTTPException

from ..core.onto_model import OntologyMeta, OntoModel, XSD
from ..core.project import Project
from . import messages
from .model import (PHASE_MINUTES, PHASES, BusinessRule, CompetencyQuestion, Focus, GlossaryTerm, OpenPoint, Origin, Participant,
                    PhaseTimer, Promotion, RuleAbout, Session, WorkshopState)

SEAT_FILE = "workshop-seat.json"
SEAT_HEADER = "X-Workshop-Seat"

LIMITS = {"sessions": 50, "glossary": 2000, "questions": 500, "open_points": 500, "rules": 500, "participants": 30, "synonyms": 20}
# field -> (max length, multi-line allowed)
TEXT = {
    "title": (200, False), "objective": (2000, True), "scope": (4000, True), "out_of_scope": (4000, True),
    "first_name": (60, False), "role": (80, False), "author": (80, False),
    "term": (120, False), "definition": (2000, True), "synonym": (120, False), "example": (1000, True), "counter_example": (1000, True), "not_confused_with": (300, False),
    "text": (1000, True), "question": (500, True), "sample_answer": (1000, True), "use_case": (200, False),
    "owner": (80, False), "resolution": (1000, True), "rule": (1000, True), "name": (80, False), "value": (200, False),
}
# Cc (controls, except tab and new lines), zero-width and bidirectional controls (Trojan Source), noncharacters.
_BIDI = set("‪‫‬‭‮⁦⁧⁨⁩‎‏؜")
NAME_RE = re.compile(r"^[A-Za-z_][\w.\-]*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

TERM_STATUS = ("heard", "defined", "validated")
PRIORITIES = ("must", "should", "later")
OP_STATUS = ("open", "resolved", "dropped")
RULE_CATEGORIES = ("mandatory", "unique", "closed_list", "format", "range", "other")
KINDS = ("class", "attribute", "relation", "enum_value", "link")
# Glossary status -> W3C vocabulary status on the promoted element (exploration §3, phase 2); « stable » stays the architect's call.
STATUS_TO_VS = {"heard": "unstable", "defined": "unstable", "validated": "testing"}


class WorkshopError(HTTPException):
    """HTTP error with a stable ``code`` and a message in the interface language."""

    def __init__(self, status: int, code: str, **params: Any) -> None:
        from .. import localize
        super().__init__(status_code=status, detail=messages.text(code, localize.ui_lang(), **params))
        self.payload = {"code": code, **{k: v for k, v in params.items() if isinstance(v, (str, int, float, bool, type(None), list))}}


def lang() -> str:
    from .. import localize
    return localize.ui_lang()


def now() -> _dt.datetime:
    return _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0)


def iso(t: Optional[_dt.datetime] = None) -> str:
    return (t or now()).isoformat()


def parse_iso(s: Optional[str]) -> Optional[_dt.datetime]:
    if not s:
        return None
    try:
        return _dt.datetime.fromisoformat(s)
    except ValueError:
        return None


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(4)}"


def user() -> str:
    from ..collab import access
    c = access.current()
    return c.identity.user if c else access.LOCAL_USER


def state(p: Project) -> WorkshopState:
    """The project's workshop, created on first write (an old project has none)."""
    if p.workshop is None:
        p.workshop = WorkshopState()
    return p.workshop


# ---- input checks -------------------------------------------------------------------------------------------------------

def clean(value: Any, field: str, kind: Optional[str] = None, required: bool = False) -> str:
    """Checked text: str, NFC, stripped, no control / bidi characters, bounded length. Empty string allowed unless ``required``."""
    max_len, multi = TEXT[kind or field]
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise WorkshopError(422, "bad_type", field=field, expected="texte" if lang() == "fr" else "text")
    v = unicodedata.normalize("NFC", value).replace("\r\n", "\n").strip()
    for ch in v:
        if ch in _BIDI or (unicodedata.category(ch) in ("Cc", "Cs", "Co") and not (multi and ch in "\n\t")) or (ch == "\t" and not multi) \
                or (0xFDD0 <= ord(ch) <= 0xFDEF) or (ord(ch) & 0xFFFE) == 0xFFFE:
            raise WorkshopError(422, "bad_chars", field=field)
    if len(v) > max_len:
        raise WorkshopError(422, "too_long", field=field, max=max_len)
    if required and not v:
        raise WorkshopError(422, "required", field=field)
    return v


def choice(value: Any, field: str, allowed: tuple[str, ...], nullable: bool = False) -> Optional[str]:
    if value is None and nullable:
        return None
    if not isinstance(value, str) or value not in allowed:
        raise WorkshopError(422, "bad_value", field=field, value=str(value)[:40], allowed=", ".join(allowed))
    return value


def body_dict(body: Any, allowed: set[str]) -> dict:
    if not isinstance(body, dict):
        raise WorkshopError(422, "bad_body")
    for k in body:
        if k not in allowed:
            raise WorkshopError(422, "unknown_field", field=str(k)[:40])
    return body


def check_date(v: Any) -> Optional[str]:
    if v in (None, ""):
        return None
    if not isinstance(v, str) or not DATE_RE.match(v):
        raise WorkshopError(422, "bad_date", value=str(v)[:20])
    try:
        _dt.date.fromisoformat(v)
    except ValueError:
        raise WorkshopError(422, "bad_date", value=v) from None
    return v


RESERVED_NAMES = {"krakie"}   # SEC-L57-03 : la collègue virtuelle de l'atelier (D-L57-02) ne s'usurpe pas par un prénom saisi


def first_name_ok(name: str) -> bool:
    """Un prénom seulement : pas d'adresse, pas de suite de chiffres, pas un nom réservé (« Krakie »)."""
    return not ("@" in name or re.search(r"\d{3,}", name) or name.strip().casefold() in RESERVED_NAMES)


def origin(ws: WorkshopState, raw: Any, default_session: Optional[str] = None) -> Origin:
    """Origin of an item; the session must exist; the phase defaults to the session's current phase."""
    raw = body_dict(raw if raw is not None else {}, {"session_id", "phase", "author"})
    sid = raw.get("session_id", default_session)
    phase = raw.get("phase")
    if sid is not None:
        s = find(ws.sessions, sid, "session_not_found")
        phase = phase or s.phase
    if phase is not None:
        choice(phase, "origin.phase", PHASES)
    return Origin(session_id=sid, phase=phase, author=clean(raw.get("author"), "origin.author", "author"), at=iso())


def find(items: list, item_id: Any, code: str):
    for x in items:
        if x.id == item_id:
            return x
    raise WorkshopError(404, code, id=str(item_id)[:40])


def _limit(items: list, key: str) -> None:
    if len(items) >= LIMITS[key]:
        w = messages.WHAT[key][1 if lang() == "en" else 0]
        raise WorkshopError(422, "limit_reached", max=LIMITS[key], what=w)


# ---- single scribe ------------------------------------------------------------------------------------------------------

def idle_seconds() -> int:
    try:
        return max(30, int(os.environ.get("ONTOFORGE_WORKSHOP_SCRIBE_IDLE_S", "900")))
    except ValueError:
        return 900


def _hash(seat: str) -> str:
    return hashlib.sha256(seat.encode("utf-8")).hexdigest()


def _read_seat(pid: str) -> Optional[dict]:
    from ..projects import store
    raw = store.read_file(pid, SEAT_FILE)
    if not raw:
        return None
    try:
        d = json.loads(raw)
    except ValueError:
        return None
    return d if isinstance(d, dict) and isinstance(d.get("login"), str) and isinstance(d.get("seat"), str) else None


def _write_seat(pid: str, d: Optional[dict]) -> None:
    from ..projects import store
    store.write_file(pid, SEAT_FILE, json.dumps(d or {}, ensure_ascii=False))


def _active(d: Optional[dict]) -> bool:
    if not d:
        return False
    last = parse_iso(d.get("last_at"))
    return last is not None and (now() - last).total_seconds() < idle_seconds()


def _matches(d: Optional[dict], seat: Optional[str]) -> bool:
    return bool(d and seat and isinstance(seat, str) and len(seat) <= 128 and secrets.compare_digest(d["seat"], _hash(seat)))


def scribe_view(pid: str, seat: Optional[str] = None) -> Optional[dict]:
    """Public view of the lease (never the token)."""
    d = _read_seat(pid)
    if not d:
        return None
    return {"login": d["login"], "since": d.get("since"), "last_at": d.get("last_at"), "active": _active(d),
            "you": _matches(d, seat) and d["login"] == user(), "idle_seconds": idle_seconds()}


def _hhmm(s: Optional[str]) -> str:
    t = parse_iso(s)
    return t.strftime("%H:%M UTC") if t else "?"


def holds_pen(pid: str, seat: Optional[str]) -> bool:
    """Read-only check (no renewal): does the caller hold the pen with this seat?"""
    d = _read_seat(pid)
    return _matches(d, seat) and d["login"] == user()


def require_scribe(pid: str, seat: Optional[str]) -> None:
    """Every workshop write: the caller must hold the pen (same account and same seat). Renews the lease."""
    d = _read_seat(pid)
    if _matches(d, seat) and d["login"] == user():   # own seat, even after idling, as long as nobody took it
        d["last_at"] = iso()
        _write_seat(pid, d)
        return
    if d and _active(d):
        raise WorkshopError(409, "scribe_lost" if seat else "scribe_busy", login=d["login"], since=_hhmm(d.get("since")),
                            idle_min=max(1, idle_seconds() // 60), scribe=d["login"])
    raise WorkshopError(409, "scribe_required")


def claim(pid: str, seat: Optional[str], force: bool) -> dict:
    """Take (or renew) the pen. A busy pen is taken only with ``force`` and if it is idle or the caller owns the project."""
    from ..collab import access
    d = _read_seat(pid)
    me = user()
    if _matches(d, seat) and d["login"] == me:
        d["last_at"] = iso()
        _write_seat(pid, d)
        return {"seat": seat, "scribe": scribe_view(pid, seat), "renewed": True}
    if d and _active(d):
        c = access.current()
        is_owner = c is not None and access.role_for(pid, c.identity) == "owner"
        if not (force and is_owner):
            raise WorkshopError(409, "scribe_busy", login=d["login"], since=_hhmm(d.get("since")),
                                idle_min=max(1, idle_seconds() // 60), scribe=d["login"])
    token = secrets.token_urlsafe(24)
    t = iso()
    _write_seat(pid, {"login": me, "seat": _hash(token), "since": t, "last_at": t, "previous": d["login"] if d else None})
    return {"seat": token, "scribe": scribe_view(pid, token), "renewed": False, "took_from": d["login"] if d and d["login"] != me else None}


def release(pid: str, seat: Optional[str]) -> None:
    from ..collab import access
    d = _read_seat(pid)
    if not d:
        return
    c = access.current()
    if not ((_matches(d, seat) and d["login"] == user()) or (c is not None and access.role_for(pid, c.identity) == "owner")):
        raise WorkshopError(403, "not_scribe")
    _write_seat(pid, None)


# ---- sessions -----------------------------------------------------------------------------------------------------------

SESSION_FIELDS = {"title", "objective", "scope", "out_of_scope", "date", "phase", "timer", "phase_minutes", "participants", "focus", "show_reactions"}


def _participants(raw: Any) -> list[Participant]:
    if not isinstance(raw, list):
        raise WorkshopError(422, "bad_type", field="participants", expected="liste" if lang() == "fr" else "list")
    if len(raw) > LIMITS["participants"]:
        raise WorkshopError(422, "too_many", field="participants", max=LIMITS["participants"])
    out = []
    for x in raw:
        x = body_dict(x, {"id", "first_name", "role"})
        name = clean(x.get("first_name"), "participants.first_name", "first_name", required=True)
        if not first_name_ok(name):
            raise WorkshopError(422, "bad_first_name")
        pid = x.get("id") if isinstance(x.get("id"), str) and re.fullmatch(r"p-[0-9a-f]{8}", x.get("id") or "") else new_id("p")
        out.append(Participant(id=pid, first_name=name, role=clean(x.get("role"), "participants.role", "role")))
    return out


def _elapsed(s: Session, t: _dt.datetime) -> int:
    timer = s.timers.get(s.phase)
    base = timer.elapsed_s if timer else 0
    start = parse_iso(s.phase_started_at)
    return base + (max(0, int((t - start).total_seconds())) if start else 0)


def _stop_clock(s: Session, t: _dt.datetime) -> None:
    if s.phase_started_at:
        s.timers.setdefault(s.phase, PhaseTimer(planned_min=PHASE_MINUTES[s.phase])).elapsed_s = _elapsed(s, t)
        s.phase_started_at = None


def _focus(ws: WorkshopState, raw: Any) -> Optional[Focus]:
    if raw is None:
        return None
    raw = body_dict(raw, {"kind", "id"})
    kind = choice(raw.get("kind"), "focus.kind", ("term", "question", "open_point", "rule"))
    items = {"term": ws.glossary, "question": ws.questions, "open_point": ws.open_points, "rule": ws.rules}[kind]
    if not any(x.id == raw.get("id") for x in items):
        raise WorkshopError(422, "focus_not_found", id=str(raw.get("id"))[:40])
    return Focus(kind=kind, id=raw["id"])


def apply_session(ws: WorkshopState, s: Session, body: dict) -> None:
    t = now()
    for f in ("title", "objective", "scope", "out_of_scope"):
        if f in body:
            setattr(s, f, clean(body[f], f, required=(f == "title")))
    if "date" in body:
        s.date = check_date(body["date"])
    if "phase_minutes" in body:
        pm = body["phase_minutes"]
        if not isinstance(pm, dict):
            raise WorkshopError(422, "bad_type", field="phase_minutes", expected="objet" if lang() == "fr" else "object")
        for ph, m in pm.items():
            choice(ph, "phase_minutes", PHASES)
            if isinstance(m, bool) or not isinstance(m, int) or not 1 <= m <= 480:
                raise WorkshopError(422, "bad_value", field=f"phase_minutes.{ph}", value=str(m)[:10], allowed="1…480")
            s.timers.setdefault(ph, PhaseTimer(planned_min=PHASE_MINUTES[ph])).planned_min = m
    if "participants" in body:
        s.participants = _participants(body["participants"])
    if "phase" in body:
        ph = choice(body["phase"], "phase", PHASES)
        if ph != s.phase:
            running = s.phase_started_at is not None
            _stop_clock(s, t)
            s.phase = ph   # type: ignore[assignment]
            if running:
                s.phase_started_at = iso(t)
    if "timer" in body:
        action = choice(body["timer"], "timer", ("start", "pause", "reset"))
        if action == "start" and not s.phase_started_at:
            s.phase_started_at = iso(t)
        elif action == "pause":
            _stop_clock(s, t)
        elif action == "reset":
            s.phase_started_at = None
            s.timers.setdefault(s.phase, PhaseTimer(planned_min=PHASE_MINUTES[s.phase])).elapsed_s = 0
    if "focus" in body:
        s.focus = _focus(ws, body["focus"])
    if "show_reactions" in body:
        if not isinstance(body["show_reactions"], bool):
            raise WorkshopError(422, "bad_type", field="show_reactions", expected="booléen" if lang() == "fr" else "boolean")
        s.show_reactions = body["show_reactions"]
    s.updated_at = iso(t)


def create_session(ws: WorkshopState, body: Any) -> Session:
    body = body_dict(body, SESSION_FIELDS)
    _limit(ws.sessions, "sessions")
    t = iso()
    s = Session(id=new_id("s"), title="-", created_at=t, updated_at=t, created_by=user(),
                timers={ph: PhaseTimer(planned_min=m) for ph, m in PHASE_MINUTES.items()})
    if "title" not in body:
        raise WorkshopError(422, "required", field="title")
    apply_session(ws, s, body)
    ws.sessions.append(s)
    return s


def update_session(ws: WorkshopState, sid: str, body: Any) -> Session:
    s = find(ws.sessions, sid, "session_not_found")
    apply_session(ws, s, body_dict(body, SESSION_FIELDS))
    return s


def delete_session(ws: WorkshopState, sid: str) -> None:
    """Deleting a session keeps the items it produced (their origin keeps the session id, shown as « séance supprimée »)."""
    find(ws.sessions, sid, "session_not_found")
    ws.sessions = [x for x in ws.sessions if x.id != sid]


def timer_view(s: Session) -> dict:
    t = now()
    out = {}
    for ph in PHASES:
        tm = s.timers.get(ph) or PhaseTimer(planned_min=PHASE_MINUTES[ph])
        el = _elapsed(s, t) if ph == s.phase else tm.elapsed_s
        out[ph] = {"planned_min": tm.planned_min, "elapsed_s": el, "remaining_s": tm.planned_min * 60 - el}
    return {"phase": s.phase, "index": PHASES.index(s.phase) + 1, "count": len(PHASES), "running": s.phase_started_at is not None,
            "started_at": s.phase_started_at, "server_time": iso(t), "phases": out}


# ---- glossary, questions, open points, rules ---------------------------------------------------------------------------

def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _synonyms(raw: Any) -> list[str]:
    if not isinstance(raw, list):
        raise WorkshopError(422, "bad_type", field="synonyms", expected="liste" if lang() == "fr" else "list")
    if len(raw) > LIMITS["synonyms"]:
        raise WorkshopError(422, "too_many", field="synonyms", max=LIMITS["synonyms"])
    return list(dict.fromkeys(x for x in (clean(v, "synonyms", "synonym") for v in raw) if x))


TERM_FIELDS = {"term", "definition", "synonyms", "example", "counter_example", "not_confused_with", "status", "origin"}


def _apply_term(ws: WorkshopState, x: GlossaryTerm, body: dict, creating: bool) -> None:
    if "term" in body or creating:
        term = clean(body.get("term"), "term", required=True)
        if any(o.id != x.id and _norm(o.term) == _norm(term) for o in ws.glossary):
            raise WorkshopError(409, "duplicate_term", term=term)
        x.term = term
    for f in ("definition", "example", "counter_example", "not_confused_with"):
        if f in body:
            setattr(x, f, clean(body[f], f))
    if "synonyms" in body:
        x.synonyms = _synonyms(body["synonyms"])
    if "status" in body:
        x.status = choice(body["status"], "status", TERM_STATUS)   # type: ignore[assignment]
    elif creating and x.definition:
        x.status = "defined"
    if "origin" in body:
        x.origin = origin(ws, body["origin"])


def create_term(ws: WorkshopState, body: Any) -> GlossaryTerm:
    body = body_dict(body, TERM_FIELDS)
    _limit(ws.glossary, "glossary")
    t = iso()
    x = GlossaryTerm(id=new_id("t"), term="-", created_at=t, updated_at=t, created_by=user(), origin=Origin(at=t))
    _apply_term(ws, x, body, True)
    ws.glossary.append(x)
    return x


def update_term(ws: WorkshopState, tid: str, body: Any) -> GlossaryTerm:
    x = find(ws.glossary, tid, "term_not_found")
    _apply_term(ws, x, body_dict(body, TERM_FIELDS), False)
    x.updated_at = iso()
    return x


Q_FIELDS = {"text", "sample_answer", "priority", "use_case", "origin"}


def _apply_question(ws: WorkshopState, x: CompetencyQuestion, body: dict, creating: bool) -> None:
    if "text" in body or creating:
        x.text = clean(body.get("text"), "text", "question", required=True)
    for f in ("sample_answer", "use_case"):
        if f in body:
            setattr(x, f, clean(body[f], f))
    if "priority" in body:
        x.priority = choice(body["priority"], "priority", PRIORITIES)   # type: ignore[assignment]
    if "origin" in body:
        x.origin = origin(ws, body["origin"])


def create_question(ws: WorkshopState, body: Any) -> CompetencyQuestion:
    body = body_dict(body, Q_FIELDS)
    _limit(ws.questions, "questions")
    t = iso()
    x = CompetencyQuestion(id=new_id("q"), text="-", created_at=t, updated_at=t, created_by=user(), origin=Origin(at=t))
    _apply_question(ws, x, body, True)
    ws.questions.append(x)
    return x


def update_question(ws: WorkshopState, qid: str, body: Any) -> CompetencyQuestion:
    x = find(ws.questions, qid, "question_not_found")
    _apply_question(ws, x, body_dict(body, Q_FIELDS), False)
    x.updated_at = iso()
    return x


OP_FIELDS = {"text", "owner", "status", "resolution", "origin"}


def _apply_open_point(ws: WorkshopState, x: OpenPoint, body: dict, creating: bool) -> None:
    if "text" in body or creating:
        x.text = clean(body.get("text"), "text", required=True)
    for f in ("owner", "resolution"):
        if f in body:
            setattr(x, f, clean(body[f], f))
    if "status" in body:
        x.status = choice(body["status"], "status", OP_STATUS)   # type: ignore[assignment]
    if "origin" in body:
        x.origin = origin(ws, body["origin"])


def create_open_point(ws: WorkshopState, body: Any) -> OpenPoint:
    body = body_dict(body, OP_FIELDS)
    _limit(ws.open_points, "open_points")
    t = iso()
    x = OpenPoint(id=new_id("o"), text="-", created_at=t, updated_at=t, created_by=user(), origin=Origin(at=t))
    _apply_open_point(ws, x, body, True)
    ws.open_points.append(x)
    return x


def update_open_point(ws: WorkshopState, oid: str, body: Any) -> OpenPoint:
    x = find(ws.open_points, oid, "open_point_not_found")
    _apply_open_point(ws, x, body_dict(body, OP_FIELDS), False)
    x.updated_at = iso()
    return x


RULE_FIELDS = {"text", "category", "about", "origin"}


def _apply_rule(ws: WorkshopState, x: BusinessRule, body: dict, creating: bool) -> None:
    if "text" in body or creating:
        x.text = clean(body.get("text"), "text", "rule", required=True)
    if "category" in body:
        x.category = choice(body["category"], "category", RULE_CATEGORIES, nullable=True)   # type: ignore[assignment]
    if "about" in body:   # L57 : la règle porte sur un terme ou une question (trio règle, exemple, question)
        raw = body["about"]
        if raw is None:
            x.about = None
        else:
            a = body_dict(raw, {"kind", "id"})
            kind = choice(a.get("kind"), "about.kind", ("term", "question"))
            find(ws.glossary if kind == "term" else ws.questions, a.get("id"), "term_not_found" if kind == "term" else "question_not_found")
            x.about = RuleAbout(kind=kind, id=a["id"])
    if "origin" in body:
        x.origin = origin(ws, body["origin"])


def create_rule(ws: WorkshopState, body: Any) -> BusinessRule:
    body = body_dict(body, RULE_FIELDS)
    _limit(ws.rules, "rules")
    t = iso()
    x = BusinessRule(id=new_id("r"), text="-", created_at=t, updated_at=t, created_by=user(), origin=Origin(at=t))
    _apply_rule(ws, x, body, True)
    ws.rules.append(x)
    return x


def update_rule(ws: WorkshopState, rid: str, body: Any) -> BusinessRule:
    x = find(ws.rules, rid, "rule_not_found")
    _apply_rule(ws, x, body_dict(body, RULE_FIELDS), False)
    x.updated_at = iso()
    return x


COLLECTIONS = {  # url segment -> (attribute, not-found code, create, update)
    "glossary": ("glossary", "term_not_found", create_term, update_term),
    "questions": ("questions", "question_not_found", create_question, update_question),
    "open-points": ("open_points", "open_point_not_found", create_open_point, update_open_point),
    "rules": ("rules", "rule_not_found", create_rule, update_rule),
}


def delete_item(ws: WorkshopState, segment: str, item_id: str) -> None:
    attr, code, _, _ = COLLECTIONS[segment]
    items = getattr(ws, attr)
    find(items, item_id, code)
    setattr(ws, attr, [x for x in items if x.id != item_id])
    for s in ws.sessions:   # the item under discussion disappears with it
        if s.focus and s.focus.id == item_id:
            s.focus = None


# ---- promotion ----------------------------------------------------------------------------------------------------------

def promotion_state(onto: OntoModel, pr: Optional[Promotion]) -> Optional[str]:
    """``active`` while the promoted element exists; ``undone`` after an undo (or a deletion) in the editor."""
    if pr is None:
        return None
    if pr.kind == "enum_value":
        dp = onto.datatype_properties.get(pr.iri)
        ok = bool(dp and dp.range_expr and any(v.value == pr.value for v in dp.range_expr.one_of))
    else:
        from ..editing.ops import kind_of
        ok = kind_of(onto, pr.iri) is not None
    return "active" if ok else "undone"


def source_text(ws: WorkshopState, x: GlossaryTerm) -> str:
    """Literal written in ``dcterms:source`` (French, the workshop language; the bracket keeps machine-readable ids)."""
    s = next((y for y in ws.sessions if y.id == x.origin.session_id), None)
    ph = messages.PHASE_LABELS[x.origin.phase][0] if x.origin.phase else None
    head = f"Atelier « {s.title} »" + (f" du {s.date}" if s.date else "") if s else "Glossaire d'atelier"
    ref = f"[ontoforge:workshop/{x.origin.session_id or '-'}/term/{x.id}]"
    return ", ".join(p for p in (head, f"phase « {ph} »" if ph else None, f"terme « {x.term} »") if p) + " " + ref


WORKSHOP_LANG = "fr"   # language of what is said in the workshop (glossary in French only, exploration §8 Q5)
SKOS_ALT = "http://www.w3.org/2004/02/skos/core#altLabel"
SKOS_SCOPE = "http://www.w3.org/2004/02/skos/core#scopeNote"


def _fold(s: str) -> str:
    return unicodedata.normalize("NFC", s).strip().casefold()


def _alt_labels(onto: OntoModel, target: str, ent_before, x: GlossaryTerm, new_label: Optional[str]) -> Optional[list[str]]:
    """skos:altLabel @fr after promotion: existing ones + synonyms (+ the term itself for a link), without duplicates and without
    a value equal to an rdfs:label / skos:prefLabel of the same language (SKOS S13, S14 in spirit). None = nothing to write."""
    labels: set[str] = set()
    current: list[str] = []
    if ent_before is not None:
        labels |= {_fold(v) for k, v in ent_before.labels.items() if k == WORKSHOP_LANG}
        labels |= {_fold(a.value) for a in ent_before.annotations if a.property.endswith("#prefLabel") and (a.lang or "") == WORKSHOP_LANG}
        current = [a.value for a in ent_before.annotations if a.property == SKOS_ALT and (a.lang or "") == WORKSHOP_LANG]
    if new_label:
        labels.add(_fold(new_label))
    wanted = [*current, *x.synonyms, x.term]   # the term itself stays findable when the French label differs from it
    out, seen = [], set()
    for v in wanted:
        f = _fold(v)
        if f and f not in labels and f not in seen:
            seen.add(f)
            out.append(v)
    return out if out != current else None


PROMOTE_FIELDS = {"kind", "name", "label", "parent", "domain", "range", "property", "value", "iri", "lang"}


def _iri_field(body: dict, field: str, kind: str, required: bool) -> Optional[str]:
    v = body.get(field)
    if v in (None, "", []):
        if required:
            k = messages.KIND_LABELS[kind][1 if lang() == "en" else 0]
            raise WorkshopError(422, "promotion_needs", kind=k, field=field)
        return None
    if not isinstance(v, str) or len(v) > 2000:
        raise WorkshopError(422, "bad_type", field=field, expected="IRI")
    return v


def _local_name(body: dict, x: GlossaryTerm, kind: str) -> str:
    from ..assistant.naming import camel, pascal
    if body.get("name") not in (None, ""):
        name = clean(body["name"], "name")
    else:
        name = pascal(x.term) if kind == "class" else camel(x.term)
    if not name or not NAME_RE.match(name):
        raise WorkshopError(422, "promotion_bad_name", term=x.term)
    return name


def promote(pid: str, p: Project, tid: str, body: Any) -> dict:
    """Term -> ontology element through validated operations only. Caller holds ``history.lock()`` and saves nothing itself."""
    from ..conformance import practices
    from ..editing import history
    from ..editing import ops as ops_mod
    from .. import localize
    from ..projects import store
    ws = state(p)
    x = find(ws.glossary, tid, "term_not_found")
    body = body_dict(body, PROMOTE_FIELDS)
    kind = choice(body.get("kind"), "kind", KINDS)
    if x.promoted and promotion_state(p.onto, x.promoted) == "active":
        raise WorkshopError(409, "already_promoted", term=x.term, iri=x.promoted.iri)
    # Language tags (RDF 1.1 Concepts §3.3): the term, its definition and its synonyms were said in the workshop language;
    # ``lang`` only tags a ``label`` given explicitly (for instance the English label typed by the architect).
    lab_lang = body.get("lang", WORKSHOP_LANG)
    if lab_lang not in ("fr", "en"):
        raise WorkshopError(422, "bad_value", field="lang", value=str(lab_lang)[:10], allowed="fr, en")
    given = clean(body.get("label"), "label", "term")
    if lab_lang != WORKSHOP_LANG and not given and kind != "enum_value" and kind != "link":
        k = messages.KIND_LABELS[kind][1 if lang() == "en" else 0]
        raise WorkshopError(422, "promotion_needs", kind=k, field="label")
    label = given if (given and lab_lang == WORKSHOP_LANG) else x.term
    ops: list[dict] = []
    value: Optional[str] = None
    if kind == "class":
        name = _local_name(body, x, kind)
        op = {"op": "add_class", "name": name, "label": label, "lang": WORKSHOP_LANG}
        parent = _iri_field(body, "parent", kind, False)
        if parent:
            op["parent"] = parent
        ops.append(op)
    elif kind == "attribute":
        name = _local_name(body, x, kind)
        ops.append({"op": "add_datatype_property", "name": name, "label": label, "lang": WORKSHOP_LANG,
                    "domain": [_iri_field(body, "domain", kind, True)], "range": [_iri_field(body, "range", kind, False) or XSD + "string"]})
    elif kind == "relation":
        name = _local_name(body, x, kind)
        ops.append({"op": "add_object_property", "name": name, "label": label, "lang": WORKSHOP_LANG,
                    "domain": [_iri_field(body, "domain", kind, True)], "range": [_iri_field(body, "range", kind, True)]})
    elif kind == "enum_value":
        target = _iri_field(body, "property", kind, True)
        value = clean(body.get("value"), "value") or x.term
        ops.append({"op": "add_enum_value", "iri": target, "value": value})
    else:   # link: the term names an element that already exists
        target = _iri_field(body, "iri", kind, True)
        if ops_mod.kind_of(p.onto, target) is None:
            raise WorkshopError(422, "unknown_entity", iri=target)
    # IRI of the element that will carry the annotations
    if kind in ("class", "attribute", "relation"):
        base = p.onto.meta.iri
        target = base + name if base.endswith(("#", "/")) else base + "#" + name
    ent_before = ops_mod.entity(p.onto, target) if kind in ("enum_value", "link") else None
    existing = [{"value": a.value, **({"lang": a.lang} if a.lang else {})} for a in (ent_before.annotations if ent_before else [])
                if a.property == practices.DCT + "source"]
    src = source_text(ws, x) + (f" ; valeur « {value} »" if kind == "enum_value" else "")
    ops.append({"op": "set_annotations", "iri": target, "property": practices.DCT + "source", "values": existing + [{"value": src}]})
    if given and lab_lang != WORKSHOP_LANG and kind in ("class", "attribute", "relation"):
        ops.append({"op": "set_label", "iri": target, "lang": lab_lang, "text": given})
    if x.definition and kind != "enum_value":
        has_def = ent_before is not None and any(a.property == practices.SKOS_DEFINITION and (a.lang or "") == WORKSHOP_LANG
                                                 for a in ent_before.annotations)
        if not has_def:
            ops.append({"op": "set_annotations", "iri": target, "property": practices.SKOS_DEFINITION, "lang": WORKSHOP_LANG,
                        "values": [{"value": x.definition, "lang": WORKSHOP_LANG}]})
    if x.definition and kind == "enum_value":   # the definition of a list value is kept as a scope note of the property holding the list
        notes = [{"value": a.value, **({"lang": a.lang} if a.lang else {})} for a in (ent_before.annotations if ent_before else [])
                 if a.property == SKOS_SCOPE]
        ops.append({"op": "set_annotations", "iri": target, "property": SKOS_SCOPE,
                    "values": notes + [{"value": f"{value} : {x.definition}", "lang": WORKSHOP_LANG}]})
    if kind != "enum_value":
        alt = _alt_labels(p.onto, target, ent_before, x, label if kind != "link" else None)
        if alt is not None:
            ops.append({"op": "set_annotations", "iri": target, "property": SKOS_ALT, "lang": WORKSHOP_LANG,
                        "values": [{"value": v, "lang": WORKSHOP_LANG} for v in alt]})
    if kind in ("class", "attribute", "relation"):
        ops.append({"op": "set_annotations", "iri": target, "property": practices.VS_STATUS, "values": [STATUS_TO_VS[x.status]]})
    notes: list[str] = []
    if kind == "link" and given:   # an existing element keeps its labels: say so rather than ignore the label silently
        notes.append(messages.text("link_label_ignored", lang(), label=given))
    res = ops_mod.apply_ops(p, ops)
    if res.errors:
        errs = localize.tr_deep([e["message"] for e in res.errors], lang())
        raise WorkshopError(422, "promotion_refused", errors=" ; ".join(errs)[:1500], ops_errors=errs)
    x.promoted = Promotion(kind=kind, iri=target, value=value, at=iso(), by=user())
    x.updated_at = iso()
    store.save(p)
    if res.changed_keys:
        history.record(pid, f"Atelier : « {x.term} » promu ({messages.KIND_LABELS[kind][0]})"[:120], res.before)
    return {"term": term_view(p, x), "iri": target, "warnings": notes + localize.tr_deep(res.warnings, lang()), "ops": ops}


# ---- coverage and views -------------------------------------------------------------------------------------------------

def _sig_words(text: str) -> set[str]:
    from ..assistant import docdraft
    return {w for w in docdraft._words(text) if w not in docdraft.STOP_Q}


# Words that name a kind of value rather than a business concept: a match on them alone is only a partial coverage.
_GENERIC_RAW = {"nom", "name", "type", "date", "code", "numero", "number", "reference", "statut", "status", "valeur", "value",
           "description", "libelle", "label", "identifiant", "identifier", "id"}


def _generic() -> set[str]:
    """Generic words after the same normalisation as the question words (``nkey``: « dates » → « date », « numéros » → « numero »)."""
    from ..assistant import docheur
    return {docheur.nkey(w) for w in _GENERIC_RAW} | _GENERIC_RAW


GENERIC = _generic()


def _vocabulary(onto: OntoModel) -> tuple[set[str], set[str]]:
    """Significant words of the model: (classes and relations, attributes and closed-list values), labels and skos:altLabel included."""
    from ..core.onto_model import local_name

    def words(iri: str, e) -> set[str]:
        texts = [local_name(iri), *e.labels.values(), *(a.value for a in e.annotations if a.property == SKOS_ALT)]
        return set().union(*(_sig_words(t) for t in texts)) if texts else set()
    struct: set[str] = set()
    attr: set[str] = set()
    for coll in (onto.classes, onto.object_properties):
        for iri, e in coll.items():
            struct |= words(iri, e)
    for iri, e in onto.datatype_properties.items():
        attr |= words(iri, e)
        if e.range_expr:
            for v in e.range_expr.one_of:
                attr |= _sig_words(v.value)
    return struct, attr


def _existing_by_label(onto: OntoModel) -> dict[str, str]:
    """Folded label, synonym or local name -> IRI of an existing class or property (first one wins)."""
    from ..core.onto_model import local_name
    out: dict[str, str] = {}
    for coll in (onto.classes, onto.object_properties, onto.datatype_properties):
        for iri, e in coll.items():
            for v in (*e.labels.values(), *(a.value for a in e.annotations if a.property == SKOS_ALT), local_name(iri)):
                out.setdefault(_fold(v), iri)
    return out


def coverage(p: Project) -> dict:
    """Which competency questions the current model covers.

    ``covered`` is the L25 rule unchanged (a significant word matches a name or label of the model). ``level`` refines it for
    the workshop: ``full`` = a class or relation word (not a generic word) matches and no glossary term cited by the question
    is still to promote; ``partial`` = only attribute, list-value or generic words match, or a cited term is still to promote;
    ``none`` = nothing matches. Synonyms (skos:altLabel) and closed-list values count for ``level`` only."""
    from ..assistant import docdraft
    ws = p.workshop or WorkshopState()
    empty = OntoModel(meta=OntologyMeta(iri=p.onto.meta.iri))
    base = docdraft.coverage([q.text for q in ws.questions], p.onto, empty) if ws.questions else []
    struct, attr = _vocabulary(p.onto) if ws.questions else (set(), set())
    pending = [t for t in ws.glossary if promotion_state(p.onto, t.promoted) != "active"]
    existing = _existing_by_label(p.onto) if ws.questions else {}
    link_of = {t.id: next((existing[_fold(v)] for v in (t.term, *t.synonyms) if _fold(v) in existing), None) for t in pending}
    pending_words = {t.id: _sig_words(" ".join([t.term, *t.synonyms])) for t in pending}
    all_q_words: set[str] = set()
    out = []
    for q, c in zip(ws.questions, base):
        words = _sig_words(q.text)
        all_q_words |= words
        hints = [{"id": t.id, "term": t.term, **({"suggest": {"kind": "link", "iri": link_of[t.id]}} if link_of[t.id] else {})}
                 for t in pending if pending_words[t.id] & words][:6]
        strong = (words & struct) - GENERIC
        # a cited term that already names an element of the model only needs « relier » (link): it does not lower the level
        if strong and not [h for h in hints if "suggest" not in h]:
            level = "full"
        elif strong or (words & (struct | attr)) or c["covered"]:
            level = "partial"
        else:
            level = "none"
        out.append({"id": q.id, "text": q.text, "priority": q.priority, "covered": c["covered"], "level": level,
                    "terms": c["terms"], "glossary_hints": hints})
    must = [c for c in out if c["priority"] == "must"]
    promoted = [t for t in ws.glossary if promotion_state(p.onto, t.promoted) == "active" and t.promoted.kind != "enum_value"]
    unused = [{"id": t.id, "term": t.term} for t in promoted if not (_sig_words(" ".join([t.term, *t.synonyms])) & all_q_words)]
    return {"questions": out,
            "summary": {"total": len(out), "covered": sum(c["covered"] for c in out), "full": sum(c["level"] == "full" for c in out),
                        "must_total": len(must), "must_covered": sum(c["covered"] for c in must),
                        "must_full": sum(c["level"] == "full" for c in must),
                        "must_ratio": round(100 * sum(c["covered"] for c in must) / len(must)) if must else None},
            "unused_terms": unused}


def term_view(p: Project, x: GlossaryTerm) -> dict:
    d = x.model_dump(mode="json")
    d["promotion_state"] = promotion_state(p.onto, x.promoted)
    return d


def workshop_view(pid: str, p: Project, seat: Optional[str] = None) -> dict:
    ws = p.workshop or WorkshopState()
    cov = {c["id"]: c for c in coverage(p)["questions"]} if ws.questions else {}
    return {
        "sessions": [{**s.model_dump(mode="json"), "timer": timer_view(s)} for s in ws.sessions],
        "glossary": [term_view(p, t) for t in ws.glossary],
        "questions": [{**q.model_dump(mode="json"), "covered": cov[q.id]["covered"], "level": cov[q.id]["level"], "terms": cov[q.id]["terms"],
                       "glossary_hints": cov[q.id]["glossary_hints"]} for q in ws.questions],
        "open_points": [o.model_dump(mode="json") for o in ws.open_points],
        "rules": [r.model_dump(mode="json") for r in ws.rules],
        "scribe": scribe_view(pid, seat),
        "last_event_id": _events().last_id(pid),   # point de départ du flux d'événements (GET …/workshop/events)
        "votes": visible_votes(pid, ws, holds_pen(pid, seat)),   # SEC-L57-01 (prénoms), D-L57-04 (réactions) : selon le rôle
        "phases": [{"id": ph, "label": messages.PHASE_LABELS[ph][1 if lang() == "en" else 0], "planned_min": PHASE_MINUTES[ph]} for ph in PHASES],
        "limits": {**LIMITS, "text": {k: v[0] for k, v in TEXT.items()}},
    }


def reactions_public(ws: WorkshopState) -> bool:
    """D-L57-04 : les totaux de réactions sont publics si la séance en cours (la plus récente) a l'option activée."""
    cur = max(ws.sessions, key=lambda x: x.created_at, default=None)
    return bool(cur and cur.show_reactions)


def visible_votes(pid: str, ws: WorkshopState, scribe: bool) -> dict:
    """Totaux selon le rôle : le scribe a tout (prénoms compris) ; les autres ont les +1, et les réactions seulement si l'option
    de la séance en cours est activée (D-L57-04)."""
    v = _inbox().votes_for(pid, names=scribe)
    if scribe or reactions_public(ws):
        return v
    return {k: {kk: vv for kk, vv in t.items() if kk != "reactions"} for k, t in v.items()}


def _events():
    from . import events
    return events


def _inbox():
    from . import inbox
    return inbox


def projection(p: Project, sid: str) -> dict:
    """Read-only view for the projected screen: business vocabulary only (no IRI, no OWL term, no promotion detail)."""
    ws = p.workshop or WorkshopState()
    s = find(ws.sessions, sid, "session_not_found")
    cov = {c["id"]: c for c in coverage(p)["questions"]} if ws.questions else {}
    focus = None
    if s.focus:
        items = {"term": ws.glossary, "question": ws.questions, "open_point": ws.open_points, "rule": ws.rules}[s.focus.kind]
        it = next((y for y in items if y.id == s.focus.id), None)
        if it is not None:
            focus = {"kind": s.focus.kind, "id": it.id, "text": getattr(it, "term", None) or it.text,
                     **({"definition": it.definition} if s.focus.kind == "term" else {})}
    en = lang() == "en"
    tv = timer_view(s)
    votes = _inbox().votes_for(p.id, names=False)   # D-L57-01 : totaux seulement sur l'écran projeté
    if focus is not None:
        tl = votes.get(focus["id"], {})
        focus["votes"] = tl.get("votes", 0)
        if s.show_reactions:   # D-L57-04 : réactions projetées seulement si le BA l'a choisi pour cette séance
            focus["reactions"] = tl.get("reactions", {})
    return {
        "title": s.title, "objective": s.objective, "date": s.date,
        "phase": {"id": s.phase, "label": messages.PHASE_LABELS[s.phase][1 if en else 0], "index": tv["index"], "count": tv["count"],
                  "running": tv["running"], **tv["phases"][s.phase]},
        "participants": [{"first_name": x.first_name, "role": x.role} for x in s.participants],
        "focus": focus,
        "glossary": [{"id": t.id, "term": t.term, "definition": t.definition, "synonyms": t.synonyms, "status": t.status,
                      "votes": votes.get(t.id, {}).get("votes", 0)} for t in ws.glossary],
        "questions": [{"id": q.id, "text": q.text, "priority": q.priority, "covered": cov.get(q.id, {}).get("covered", False),
                       "level": cov.get(q.id, {}).get("level", "none"),
                       "votes": votes.get(q.id, {}).get("votes", 0)} for q in ws.questions],
        "open_points": [{"id": o.id, "text": o.text, "owner": o.owner} for o in ws.open_points if o.status == "open"],
        "rules": [{"id": r.id, "text": r.text} for r in ws.rules],
        "map": concept_map(p, s),
        "pending": _inbox().pending_brief(p.id),
        "last_event_id": _events().last_id(p.id), "server_time": iso(),
        "counts": {"terms": len(ws.glossary), "validated": sum(t.status == "validated" for t in ws.glossary), "questions": len(ws.questions),
                   "open_points": sum(o.status == "open" for o in ws.open_points), "rules": len(ws.rules)},
    }


def concept_map(p: Project, s: Optional[Session] = None) -> dict:
    """Map of the things and their links born from the workshop (L57, projected screen): business words only, no IRI.

    Nodes: glossary terms promoted as a class (or linked to a class), plus the classes at both ends of a relation promoted in
    the workshop. Edges: relations promoted in the workshop, and any object property of the model whose domain and range are
    both on the map. Node ids are opaque (term id, or ``n<k>`` for a class that is not a workshop term)."""
    from ..core.onto_model import local_name
    ws = p.workshop or WorkshopState()
    onto = p.onto
    by_iri: dict[str, dict] = {}
    focus_id = s.focus.id if s and s.focus and s.focus.kind == "term" else None

    def label(iri: str, e) -> str:
        lab = (e.labels.get(WORKSHOP_LANG) or e.labels.get("en") or next(iter(e.labels.values()), None)) if e else None
        if lab:
            return lab
        ln = local_name(iri)
        # SEC-L57-04 : jamais de quasi-IRI sur l'écran projeté (nom local vide ou qui garde « : » ou « / »)
        return ln if ln and re.fullmatch(r"[\w .\-]+", ln) else ("unlabelled element" if lang() == "en" else "élément sans libellé")

    for t in ws.glossary:
        if t.promoted and promotion_state(onto, t.promoted) == "active" and t.promoted.iri in onto.classes:
            by_iri.setdefault(t.promoted.iri, {"id": t.id, "label": t.term, "status": t.status, "focus": t.id == focus_id})
    rel_terms = [t for t in ws.glossary if t.promoted and promotion_state(onto, t.promoted) == "active" and t.promoted.iri in onto.object_properties]
    for t in rel_terms:
        op = onto.object_properties[t.promoted.iri]
        for c in (*op.domain, *op.range):
            if c in onto.classes and c not in by_iri:
                by_iri[c] = {"id": f"n{len(by_iri) + 1}", "label": label(c, onto.classes[c]), "status": "model", "focus": False}
    term_of_prop = {t.promoted.iri: t for t in rel_terms}
    edges = []
    for iri, op in onto.object_properties.items():
        t = term_of_prop.get(iri)
        if t is None and not by_iri:
            continue
        for d in op.domain:
            for r in op.range:
                if d in by_iri and r in by_iri:
                    edges.append({"id": f"e{len(edges) + 1}", "from": by_iri[d]["id"], "to": by_iri[r]["id"],
                                  "label": t.term if t else label(iri, op), "status": t.status if t else "model"})
    return {"nodes": list(by_iri.values())[:60], "edges": edges[:120]}
