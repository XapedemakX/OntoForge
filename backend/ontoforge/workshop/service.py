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
import functools
import hashlib
import json
import math
import os
import re
import secrets
import threading
import time
import unicodedata
from typing import Any, Optional

from fastapi import HTTPException

from ..core.onto_model import OntologyMeta, OntoModel, XSD
from ..core.project import Project
from . import messages
from . import rulecard
from .model import (AGENDA_CUSTOM_MAX, AGENDA_TEMPLATES, AgendaPhase, default_agenda,
                    ACTION_OPERATORS, FRAMEWORK_ROLES, DataSource, Granularity, BREAK_EVERY_MIN, BREAK_MIN, CONDITION_OPERATORS, LEGACY_PHASES, PHASE_MINUTES, PHASES, SEVERITIES,
                    canon_phase, BusinessRule, CompetencyQuestion, Focus, GlossaryTerm, OpenPoint, Origin, Participant,
                    PhaseTimer, Promotion, RuleAbout, RuleClause, RuleLogic, RuleScope, SCOPE_CONTEXTS, SCOPE_NATURES, Session, WorkshopState)

SEAT_FILE = "workshop-seat.json"
SEAT_HEADER = "X-Workshop-Seat"

LIMITS = {"sessions": 50, "glossary": 2000, "questions": 500, "open_points": 500, "rules": 500, "participants": 30, "synonyms": 20,
          # L58 : fiche de règle et matrice des sources
          "and_conditions": 5, "clause_values": 50, "related_terms": 20, "data_sources": 500, "classification_levels": 12}
# field -> (max length, multi-line allowed)
TEXT = {
    "title": (200, False), "objective": (2000, True), "scope": (4000, True), "out_of_scope": (4000, True),
    "first_name": (60, False), "role": (80, False), "author": (80, False),
    "term": (120, False), "definition": (2000, True), "synonym": (120, False), "example": (1000, True), "counter_example": (1000, True), "not_confused_with": (300, False),
    "text": (1000, True), "question": (500, True), "sample_answer": (1000, True), "use_case": (200, False),
    "owner": (80, False), "resolution": (1000, True), "rule": (1000, True), "name": (80, False), "value": (200, False),
    "note": (200, True), "group_name": (120, False), "link_label": (80, False),   # L58 : tableau blanc
    # L58 : fiche de règle (Rule Capture Sheet) et matrice des sources
    "code": (40, False), "domain": (120, False), "abstract": (1000, True), "because": (1000, True), "source_text": (300, False),
    "impact": (1000, True), "remarks": (2000, True), "entity": (120, False), "attribute": (120, False), "clause_value": (200, False),
    "level_id": (40, False), "level_label": (60, False), "concept": (120, False), "system": (120, False), "pivot_id": (120, False),
    "security_notes": (1000, True), "interface_contract": (300, False),
    # L60 : déroulé, cycle de vie, pause et instantanés
    "phase_label": (80, False), "instruction": (500, True), "state_label": (60, False), "transition_name": (60, False),
    "pause_message": (200, False), "snapshot_label": (120, False),
    "request_text": (120, False),   # L61 : demande d'un participant (une ligne)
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


DOTS_MAX = 20   # L58 : gommettes par personne et par phase, au plus
RESERVED_NAMES = {"krakie"}   # SEC-L57-03 : la collègue virtuelle de l'atelier (D-L57-02) ne s'usurpe pas par un prénom saisi


def first_name_ok(name: str) -> bool:
    """Un prénom seulement : pas d'adresse, pas de suite de chiffres, pas un nom réservé (« Krakie »)."""
    return not ("@" in name or re.search(r"\d{3,}", name) or name.strip().casefold() in RESERVED_NAMES)


def origin(ws: WorkshopState, raw: Any, default_session: Optional[str] = None) -> Origin:
    """Origin of an item; the session must exist; the phase defaults to the session's current phase."""
    raw = body_dict(raw if raw is not None else {}, {"session_id", "phase", "author"})
    sid = raw.get("session_id", default_session)
    phase = canon_phase(raw.get("phase"))
    allowed: tuple[str, ...] = PHASES
    if sid is not None:
        s = find(ws.sessions, sid, "session_not_found")
        if s.status == "closed":   # L60 : rien ne naît dans une séance close
            raise WorkshopError(409, "session_closed", title=s.title)
        phase = phase or s.phase
        allowed = tuple(a.id for a in s.agenda) or PHASES
    if phase is not None:
        choice(phase, "origin.phase", allowed)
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


def renew_seconds() -> int:
    """L62 : âge au-delà duquel une écriture du scribe réécrit son bail (``require_scribe``)."""
    return max(1, idle_seconds() // 30)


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
        # L62 : renouvellement groupé. Réécrire le bail à chaque écriture coûtait une écriture de fichier (fsync, renommage) par
        # clic ; il n'est réécrit que s'il a plus de ``renew_seconds()`` (1/30 du délai d'inactivité, 30 s par défaut). Le bail
        # reste actif tant que le scribe écrit : au pire il expire ``renew_seconds()`` plus tôt que le délai affiché.
        last = parse_iso(d.get("last_at"))
        if last is None or (now() - last).total_seconds() >= renew_seconds():
            d["last_at"] = iso()
            _write_seat(pid, d)
        return
    if d and _active(d):
        raise WorkshopError(409, "scribe_lost" if seat else "scribe_busy", login=d["login"], since=_hhmm(d.get("since")),
                            idle_min=max(1, idle_seconds() // 60), scribe=d["login"])
    raise WorkshopError(409, "scribe_required")


# L63 (D-L63-02) : reprise forcée de la main, débit limité (mémoire du processus, comme les autres limiteurs)
FORCE_WINDOW_S = 600
_force_lock = threading.Lock()
_force_by_project: dict[str, float] = {}
_force_by_user: dict[str, list[float]] = {}


def _env_int(name: str, default: int, low: int) -> int:
    try:
        return max(low, int(os.environ.get(name, str(default))))
    except ValueError:
        return default


def force_cooldown_s() -> int:
    return _env_int("ONTOFORGE_WORKSHOP_FORCE_COOLDOWN_S", 10, 0)


def force_per_window() -> int:
    return _env_int("ONTOFORGE_WORKSHOP_FORCE_PER_WINDOW", 5, 1)


def _force_rate(pid: str, me: str) -> None:
    """At most one forced take per project every ``force_cooldown_s()`` seconds and ``force_per_window()`` per account over
    ``FORCE_WINDOW_S``: 429 ``force_too_soon`` otherwise (nothing recorded)."""
    t = time.monotonic()
    with _force_lock:
        last = _force_by_project.get(pid)
        wait = (last + force_cooldown_s() - t) if last is not None else 0
        mine = [x for x in _force_by_user.get(me, []) if t - x < FORCE_WINDOW_S]
        if len(mine) >= force_per_window():
            wait = max(wait, mine[0] + FORCE_WINDOW_S - t)
        if wait > 0:
            secs = max(1, math.ceil(wait))
            err = WorkshopError(429, "force_too_soon", seconds=secs)
            err.headers = {"Retry-After": str(secs)}
            raise err
        _force_by_project[pid] = t
        _force_by_user[me] = mine + [t]
        if len(_force_by_project) > 5000:   # borne mémoire
            _force_by_project.clear()
        if len(_force_by_user) > 5000:
            _force_by_user.clear()


def reset_force_limits() -> None:
    with _force_lock:
        _force_by_project.clear()
        _force_by_user.clear()


def can_force(pid: str) -> bool:
    """L63 (D-L63-02): any member with the editor or owner role may take the pen by force (never a reader)."""
    from ..collab import access
    c = access.current()
    return c is None or access.role_for(pid, c.identity) in ("owner", "editor")


def claim(pid: str, seat: Optional[str], force: bool) -> dict:
    """Take (or renew) the pen. A busy pen is taken only with ``force`` by an editor or the owner (L63, D-L63-02; before:
    the owner only), with ``If-Match`` and a rate limit; the forced take is logged and announced (``took_from``)."""
    from ..collab import access
    d = _read_seat(pid)
    me = user()
    if _matches(d, seat) and d["login"] == me:
        d["last_at"] = iso()
        _write_seat(pid, d)
        return {"seat": seat, "scribe": scribe_view(pid, seat), "renewed": True, "forced": False}
    forced = False
    if d and _active(d):
        allowed = can_force(pid)
        if not (force and allowed):
            raise WorkshopError(409, "scribe_busy", login=d["login"], since=_hhmm(d.get("since")),
                                idle_min=max(1, idle_seconds() // 60), scribe=d["login"], can_force=allowed)
        c = access.current()
        # pas de reprise « à l'aveugle » : version précise du projet exigée (``*`` refusé) ; le garde l'a déjà comparée à la version
        # courante (409 ``conflict`` sinon) et sérialise les écritures du projet : jamais au milieu d'une écriture du scribe
        if c is not None and c.identity.auth and access.parse_etag(c.if_match) in (None, -1):
            raise WorkshopError(428, "precondition_required")
        _force_rate(pid, me)
        forced = True
    token = secrets.token_urlsafe(24)
    t = iso()
    _write_seat(pid, {"login": me, "seat": _hash(token), "since": t, "last_at": t, "previous": d["login"] if d else None})
    if forced:
        access.log(pid, me, "scribe_forced", previous=d["login"])
    return {"seat": token, "scribe": scribe_view(pid, token), "renewed": False,
            "took_from": d["login"] if d and d["login"] != me else None, "forced": forced}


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

SESSION_FIELDS = {"title", "objective", "scope", "out_of_scope", "date", "phase", "timer", "phase_minutes", "participants", "focus", "show_reactions",
                  "dots_per_person", "krakie", "agenda", "agenda_template", "lifecycle_enabled", "strict_scope"}


# ---- L60 : statut de séance, déroulé, libellés de phase ------------------------------------------------------------------

def check_writable(s: Session, scribe: bool) -> None:
    """L60 (D-L58-05): a closed session is read-only for everybody; a paused one for everybody but the scribe."""
    if s.status == "closed":
        raise WorkshopError(409, "session_closed", title=s.title)
    if s.status == "paused" and not scribe:
        raise WorkshopError(409, "session_paused", title=s.title, message=s.pause_message)


def phase_label(s: Optional[Session], ph: Optional[str], lg: Optional[str] = None) -> str:
    """Label of a phase in the interface language: the session's own label, the default label of a built-in phase, or
    « Phase retirée » for a custom phase no longer in the agenda."""
    i = 1 if (lg or lang()) == "en" else 0
    a = s.entry(ph) if (s is not None and ph) else None
    if a is not None and a.label:
        return a.label
    b = a.builtin if a is not None else (ph if ph in PHASES else None)
    if b:
        return messages.PHASE_LABELS[b][i]
    return messages.REMOVED_PHASE[i] if ph else ""


def planned(s: Session, ph: str) -> int:
    a = s.entry(ph)
    if a is not None:
        return a.planned_min
    tm = s.timers.get(ph)
    return tm.planned_min if tm else PHASE_MINUTES.get(ph, 30)


CUSTOM_ID_RE = re.compile(r"^x-[0-9a-f]{8}$")


def _agenda(s: Session, raw: Any) -> list[AgendaPhase]:
    """Full, ordered replacement of the agenda (D-L60-02). Built-in phases stay (disabled, never removed), 3 custom ones
    at most, one enabled phase at least, the current phase stays enabled."""
    if not isinstance(raw, list):
        raise WorkshopError(422, "bad_type", field="agenda", expected="liste" if lang() == "fr" else "list")
    if len(raw) > len(PHASES) + AGENDA_CUSTOM_MAX:
        raise WorkshopError(422, "agenda_too_many_custom", max=AGENDA_CUSTOM_MAX)
    known = {a.id: a for a in s.agenda}
    out: list[AgendaPhase] = []
    for i, x in enumerate(raw):
        x = body_dict(x, {"id", "builtin", "label", "enabled", "planned_min", "instruction"})
        f = f"agenda[{i}]"
        b = x.get("builtin")
        if b is not None:
            b = choice(canon_phase(b), f + ".builtin", PHASES)
            if x.get("id") not in (None, b):
                raise WorkshopError(422, "bad_value", field=f + ".id", value=str(x.get("id"))[:40], allowed=b)
            aid = b
        elif x.get("id") in PHASES:
            b = aid = x["id"]
        elif x.get("id") is None:
            aid = new_id("x")
        else:
            aid = x["id"]
            if not isinstance(aid, str) or not CUSTOM_ID_RE.match(aid) or aid not in known:
                raise WorkshopError(422, "bad_value", field=f + ".id", value=str(aid)[:40], allowed="id connu" if lang() == "fr" else "known id")
        if any(o.id == aid for o in out):
            raise WorkshopError(422, "agenda_duplicate", id=aid)
        en = x.get("enabled", known[aid].enabled if aid in known else True)
        if not isinstance(en, bool):
            raise WorkshopError(422, "bad_type", field=f + ".enabled", expected="booléen" if lang() == "fr" else "boolean")
        m = x.get("planned_min", known[aid].planned_min if aid in known else (PHASE_MINUTES[b] if b else 15))
        if isinstance(m, bool) or not isinstance(m, int) or not 1 <= m <= 480:
            raise WorkshopError(422, "bad_value", field=f + ".planned_min", value=str(m)[:10], allowed="1…480")
        label = clean(x.get("label", known[aid].label if aid in known else ""), f + ".label", "phase_label", required=b is None)
        instr = clean(x.get("instruction", known[aid].instruction if aid in known else ""), f + ".instruction", "instruction")
        out.append(AgendaPhase(id=aid, builtin=b, label=label, enabled=en, planned_min=m, instruction=instr if b is None else ""))
    missing = [ph for ph in PHASES if not any(a.builtin == ph for a in out)]
    if missing:
        raise WorkshopError(422, "agenda_builtin_missing", phase=missing[0])
    if sum(a.builtin is None for a in out) > AGENDA_CUSTOM_MAX:
        raise WorkshopError(422, "agenda_too_many_custom", max=AGENDA_CUSTOM_MAX)
    if not any(a.enabled for a in out):
        raise WorkshopError(422, "agenda_empty")
    cur = next((a for a in out if a.id == s.phase), None)
    if cur is None or not cur.enabled:
        raise WorkshopError(409, "agenda_current_phase", phase=phase_label(s, s.phase))
    return out


def _sync_timers(s: Session) -> None:
    for a in s.agenda:
        s.timers.setdefault(a.id, PhaseTimer(planned_min=a.planned_min)).planned_min = a.planned_min


def _set_phase(s: Session, ph: str, t: _dt.datetime) -> None:
    if ph != s.phase:
        running = s.phase_started_at is not None
        _stop_clock(s, t)
        s.phase = ph
        if running:
            s.phase_started_at = iso(t)


def _participants(raw: Any) -> list[Participant]:
    if not isinstance(raw, list):
        raise WorkshopError(422, "bad_type", field="participants", expected="liste" if lang() == "fr" else "list")
    if len(raw) > LIMITS["participants"]:
        raise WorkshopError(422, "too_many", field="participants", max=LIMITS["participants"])
    out = []
    for x in raw:
        x = body_dict(x, {"id", "first_name", "role", "framework_role"})
        name = clean(x.get("first_name"), "participants.first_name", "first_name", required=True)
        if not first_name_ok(name):
            raise WorkshopError(422, "bad_first_name")
        pid = x.get("id") if isinstance(x.get("id"), str) and re.fullmatch(r"p-[0-9a-f]{8}", x.get("id") or "") else new_id("p")
        out.append(Participant(id=pid, first_name=name, role=clean(x.get("role"), "participants.role", "role"),
                               framework_role=choice(x.get("framework_role"), "participants.framework_role", FRAMEWORK_ROLES, nullable=True)))
    return out


def _elapsed(s: Session, t: _dt.datetime) -> int:
    timer = s.timers.get(s.phase)
    base = timer.elapsed_s if timer else 0
    start = parse_iso(s.phase_started_at)
    return base + (max(0, int((t - start).total_seconds())) if start else 0)


def _stop_clock(s: Session, t: _dt.datetime) -> None:
    if s.phase_started_at:
        s.timers.setdefault(s.phase, PhaseTimer(planned_min=planned(s, s.phase))).elapsed_s = _elapsed(s, t)
        s.phase_started_at = None


def _focus(ws: WorkshopState, raw: Any) -> Optional[Focus]:
    if raw is None:
        return None
    raw = body_dict(raw, {"kind", "id", "other_id"})
    kind = choice(raw.get("kind"), "focus.kind", ("term", "question", "open_point", "rule", "disagreement"))
    items = {"term": ws.glossary, "question": ws.questions, "open_point": ws.open_points, "rule": ws.rules,
             "disagreement": ws.disagreements}[kind]
    if not any(x.id == raw.get("id") for x in items):
        raise WorkshopError(422, "focus_not_found", id=str(raw.get("id"))[:40])
    other = raw.get("other_id")
    if other is not None:   # L58 (M4) : « Demander au groupe » avec deux mots côte à côte
        if kind != "term" or other == raw["id"] or not any(x.id == other for x in ws.glossary):
            raise WorkshopError(422, "focus_not_found", id=str(other)[:40])
    return Focus(kind=kind, id=raw["id"], other_id=other)


def apply_session(ws: WorkshopState, s: Session, body: dict) -> None:
    t = now()
    for f in ("title", "objective", "scope", "out_of_scope"):
        if f in body:
            setattr(s, f, clean(body[f], f, required=(f == "title")))
    if "date" in body:
        s.date = check_date(body["date"])
    if "agenda_template" in body:   # L60 : modèle de départ (phases personnalisées retirées)
        tpl = choice(body["agenda_template"], "agenda_template", tuple(AGENDA_TEMPLATES))
        s.agenda = [AgendaPhase(**x) for x in default_agenda(None, tpl)]
        if not (s.entry(s.phase) and s.entry(s.phase).enabled):
            _set_phase(s, next(a.id for a in s.agenda if a.enabled), t)
        _sync_timers(s)
    if "agenda" in body:   # L60 : déroulé complet et ordonné
        s.agenda = _agenda(s, body["agenda"])
        _sync_timers(s)
    if "phase_minutes" in body:
        pm = body["phase_minutes"]
        if not isinstance(pm, dict):
            raise WorkshopError(422, "bad_type", field="phase_minutes", expected="objet" if lang() == "fr" else "object")
        for ph, m in pm.items():
            ph = choice(canon_phase(ph), "phase_minutes", tuple(a.id for a in s.agenda))
            if isinstance(m, bool) or not isinstance(m, int) or not 1 <= m <= 480:
                raise WorkshopError(422, "bad_value", field=f"phase_minutes.{ph}", value=str(m)[:10], allowed="1…480")
            s.entry(ph).planned_min = m
            s.timers.setdefault(ph, PhaseTimer(planned_min=m)).planned_min = m
    if "participants" in body:
        s.participants = _participants(body["participants"])
    if "phase" in body:   # L60 : navigation libre entre les phases actives de l'agenda
        ph = choice(canon_phase(body["phase"]), "phase", tuple(a.id for a in s.agenda))
        if not s.entry(ph).enabled:
            raise WorkshopError(409, "phase_disabled", phase=phase_label(s, ph))
        _set_phase(s, ph, t)
    if "lifecycle_enabled" in body:   # L60 (D-L60-01)
        if not isinstance(body["lifecycle_enabled"], bool):
            raise WorkshopError(422, "bad_type", field="lifecycle_enabled", expected="booléen" if lang() == "fr" else "boolean")
        s.lifecycle_enabled = body["lifecycle_enabled"]
    if "strict_scope" in body:   # L63 (D-L63-01) : projection stricte, réglable par le scribe
        if not isinstance(body["strict_scope"], bool):
            raise WorkshopError(422, "bad_type", field="strict_scope", expected="booléen" if lang() == "fr" else "boolean")
        s.strict_scope = body["strict_scope"]
    if "timer" in body:
        action = choice(body["timer"], "timer", ("start", "pause", "reset"))
        if action == "start" and s.status != "live":   # L60 : minuteurs figés pendant la pause
            raise WorkshopError(409, "session_paused" if s.status == "paused" else "session_closed", title=s.title, message=s.pause_message)
        if action == "start" and not s.phase_started_at:
            s.phase_started_at = iso(t)
        elif action == "pause":
            _stop_clock(s, t)
        elif action == "reset":
            s.phase_started_at = None
            s.timers.setdefault(s.phase, PhaseTimer(planned_min=planned(s, s.phase))).elapsed_s = 0
    if "focus" in body:
        s.focus = _focus(ws, body["focus"])
    if "show_reactions" in body:
        if not isinstance(body["show_reactions"], bool):
            raise WorkshopError(422, "bad_type", field="show_reactions", expected="booléen" if lang() == "fr" else "boolean")
        s.show_reactions = body["show_reactions"]
    if "dots_per_person" in body:   # D-L58-01 : 3 par défaut, réglable par le BA
        n = body["dots_per_person"]
        if isinstance(n, bool) or not isinstance(n, int) or not 0 <= n <= DOTS_MAX:
            raise WorkshopError(422, "bad_value", field="dots_per_person", value=str(n)[:10], allowed=f"0…{DOTS_MAX}")
        s.dots_per_person = n
    if "krakie" in body:   # D-L57-02/03 : volume silencieux / discret / actif, animateur en option (éteint par défaut)
        k = body_dict(body["krakie"], {"volume", "facilitator"})
        if "volume" in k:
            s.krakie.volume = choice(k["volume"], "krakie.volume", ("silent", "discreet", "active"))   # type: ignore[assignment]
        if "facilitator" in k:
            if not isinstance(k["facilitator"], bool):
                raise WorkshopError(422, "bad_type", field="krakie.facilitator", expected="booléen" if lang() == "fr" else "boolean")
            s.krakie.facilitator = k["facilitator"]
    s.updated_at = iso(t)


def create_session(ws: WorkshopState, body: Any) -> Session:
    body = body_dict(body, SESSION_FIELDS)
    _limit(ws.sessions, "sessions")
    t = iso()
    s = Session(id=new_id("s"), title="-", created_at=t, updated_at=t, created_by=user(),
                timers={ph: PhaseTimer(planned_min=m) for ph, m in PHASE_MINUTES.items()}, agenda=default_agenda())
    if "title" not in body:
        raise WorkshopError(422, "required", field="title")
    apply_session(ws, s, body)
    ws.sessions.append(s)
    return s


def update_session(ws: WorkshopState, sid: str, body: Any) -> Session:
    s = find(ws.sessions, sid, "session_not_found")
    body = body_dict(body, SESSION_FIELDS)
    check_writable(s, True)   # L60 : séance close en lecture seule
    apply_session(ws, s, body)
    return s


def delete_session(ws: WorkshopState, sid: str) -> None:
    """Deleting a session keeps the items it produced (their origin keeps the session id, shown as « séance supprimée »)."""
    s = find(ws.sessions, sid, "session_not_found")
    check_writable(s, True)
    ws.sessions = [x for x in ws.sessions if x.id != sid]


GROUP_MAX = 6   # framework : 5 ou 6 personnes au plus, animateur compris
IDEAL_GROUP = {"domain_expert": 2, "data_owner": 1, "neophyte": 1, "facilitator": 1}


def participants_check(s: Session) -> dict:
    """Framework (L58): soft alert above 6 people; roles present against the ideal set-up (2 domain experts, 1 data owner,
    1 neophyte, the facilitator). Never blocking."""
    roles = {r: sum(p.framework_role == r for p in s.participants) for r in FRAMEWORK_ROLES}
    return {"count": len(s.participants), "max": GROUP_MAX, "over": len(s.participants) > GROUP_MAX, "roles": roles,
            "ideal": dict(IDEAL_GROUP), "missing": [r for r, n in IDEAL_GROUP.items() if roles[r] < n],
            "unassigned": sum(p.framework_role is None for p in s.participants)}


def timer_view(s: Session) -> dict:
    """Timers of the agenda (L60): every phase of the agenda, enabled or not; « phase n of N » counts enabled phases only."""
    t = now()
    out = {}
    order = [a.id for a in s.agenda if a.enabled]
    for a in s.agenda:
        tm = s.timers.get(a.id)
        el = _elapsed(s, t) if a.id == s.phase else (tm.elapsed_s if tm else 0)
        out[a.id] = {"planned_min": a.planned_min, "elapsed_s": el, "remaining_s": a.planned_min * 60 - el, "enabled": a.enabled,
                     "label": phase_label(s, a.id), "builtin": a.builtin, "position": order.index(a.id) + 1 if a.enabled else None}
    if s.phase not in out:   # phase absente de l'agenda (projet ancien abîmé) : vue lisible quand même
        tm = s.timers.get(s.phase)
        el = _elapsed(s, t)
        pm = tm.planned_min if tm else PHASE_MINUTES.get(s.phase, 30)
        out[s.phase] = {"planned_min": pm, "elapsed_s": el, "remaining_s": pm * 60 - el, "enabled": False,
                        "label": phase_label(s, s.phase), "builtin": s.builtin_of(), "position": None}
    # Playbook: a 5-minute break suggested every 45 minutes of work (all phases of the session added up), when the planned
    # run is longer than that; never during a pause or after the close.
    worked = sum(v["elapsed_s"] for v in out.values())
    every = BREAK_EVERY_MIN * 60
    applicable = sum(a.planned_min for a in s.agenda if a.enabled) > BREAK_EVERY_MIN
    brk = {"every_min": BREAK_EVERY_MIN, "minutes": BREAK_MIN, "worked_s": worked, "next_at_s": (worked // every + 1) * every,
           "applicable": applicable,
           "due": applicable and s.status == "live" and worked >= every and worked % every < BREAK_MIN * 60}
    return {"phase": s.phase, "index": order.index(s.phase) + 1 if s.phase in order else None, "count": len(order), "order": order,
            "running": s.phase_started_at is not None, "started_at": s.phase_started_at, "server_time": iso(t), "phases": out,
            "break": brk, "status": s.status}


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


TERM_FIELDS = {"term", "definition", "synonyms", "example", "counter_example", "not_confused_with", "status", "origin", "granularity"}


def _bool_or_none(v: Any, field: str) -> Optional[bool]:
    if v is not None and not isinstance(v, bool):
        raise WorkshopError(422, "bad_type", field=field, expected="booléen" if lang() == "fr" else "boolean")
    return v


def _granularity(ws: WorkshopState, x: GlossaryTerm, raw: Any) -> Optional[Granularity]:
    """« Passeport ou tampon » (L58): partial update of the two answers, the decision and the passport of a stamp."""
    if raw is None:
        return None
    raw = body_dict(raw, {"lifecycle", "independent_links", "decision", "attribute_of"})
    g = (x.granularity or Granularity()).model_copy()
    for f in ("lifecycle", "independent_links"):
        if f in raw:
            setattr(g, f, _bool_or_none(raw[f], f"granularity.{f}"))
    if "decision" in raw:
        g.decision = choice(raw["decision"], "granularity.decision", ("concept", "attribute"), nullable=True)   # type: ignore[assignment]
    if "attribute_of" in raw:
        a = raw["attribute_of"]
        if a is not None:
            if a == x.id:
                raise WorkshopError(422, "bad_value", field="granularity.attribute_of", value=str(a)[:40], allowed="≠ " + x.id)
            find(ws.glossary, a, "term_not_found")
        g.attribute_of = a
    if g.decision != "attribute":
        g.attribute_of = None
    return g


def granularity_suggestion(x: GlossaryTerm) -> Optional[str]:
    """Answer of the golden questions: own life cycle -> passport (concept); no life cycle, or describes one thing only ->
    stamp (attribute). None while unanswered."""
    g = x.granularity
    if g is None:
        return None
    if g.lifecycle is not None:
        return "concept" if g.lifecycle else "attribute"
    if g.independent_links is not None:
        return "concept" if g.independent_links else "attribute"
    return None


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
    if "granularity" in body:   # L58 : test « passeport ou tampon »
        x.granularity = _granularity(ws, x, body["granularity"])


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


OP_FIELDS = {"text", "owner", "status", "resolution", "origin", "due"}


def _apply_open_point(ws: WorkshopState, x: OpenPoint, body: dict, creating: bool) -> None:
    if "text" in body or creating:
        x.text = clean(body.get("text"), "text", required=True)
    for f in ("owner", "resolution"):
        if f in body:
            setattr(x, f, clean(body[f], f))
    if "status" in body:
        x.status = choice(body["status"], "status", OP_STATUS)   # type: ignore[assignment]
    if "due" in body:   # L58 : échéance
        x.due = check_date(body["due"])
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


RULE_FIELDS = {"text", "category", "about", "origin",
               # L58 : fiche de règle (Rule Capture Sheet), CONTRACTS §22.1
               "code", "domain", "business_analyst", "domain_expert", "abstract", "logic", "because", "condition_source",
               "condition_source_id", "action_source", "action_source_id", "impact", "severity", "classification", "remarks",
               "related_terms",
               "scope"}   # L64 (SRC-06) : portée {nature, context}, choix humain
CLAUSE_FIELDS = {"entity", "attribute", "operator", "value", "values", "term_id"}
CODE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._\-]*$")


def _person(value: Any, field: str) -> str:
    """Business analyst, domain expert, data owner: a first name or a role, never a contact detail."""
    v = clean(value, field, "author")
    if v and not first_name_ok(v):
        raise WorkshopError(422, "bad_first_name")
    return v


def _clause(ws: WorkshopState, raw: Any, field: str, operators: tuple[str, ...]) -> Optional[RuleClause]:
    if raw is None:
        return None
    raw = body_dict(raw, CLAUSE_FIELDS)
    op = raw.get("operator") or ""
    if op:
        choice(op, f"{field}.operator", operators)
    values = raw.get("values", [])
    if not isinstance(values, list):
        raise WorkshopError(422, "bad_type", field=f"{field}.values", expected="liste" if lang() == "fr" else "list")
    if len(values) > LIMITS["clause_values"]:
        raise WorkshopError(422, "too_many", field=f"{field}.values", max=LIMITS["clause_values"])
    tid = raw.get("term_id")
    if tid is not None:
        find(ws.glossary, tid, "term_not_found")
    return RuleClause(entity=clean(raw.get("entity"), f"{field}.entity", "entity"),
                      attribute=clean(raw.get("attribute"), f"{field}.attribute", "attribute"), operator=op,
                      value=clean(raw.get("value"), f"{field}.value", "clause_value"),
                      values=list(dict.fromkeys(x for x in (clean(v, f"{field}.values", "clause_value") for v in values) if x)),
                      term_id=tid)


def _logic(ws: WorkshopState, current: RuleLogic, raw: Any) -> RuleLogic:
    """Partial update: ``condition``, ``and_conditions`` and ``action`` replace their slot when present."""
    if raw is None:
        return RuleLogic()
    raw = body_dict(raw, {"condition", "and_conditions", "action"})
    out = current.model_copy(deep=True)
    if "condition" in raw:
        out.condition = _clause(ws, raw["condition"], "logic.condition", CONDITION_OPERATORS)
    if "and_conditions" in raw:
        ac = raw["and_conditions"]
        if not isinstance(ac, list):
            raise WorkshopError(422, "bad_type", field="logic.and_conditions", expected="liste" if lang() == "fr" else "list")
        if len(ac) > LIMITS["and_conditions"]:
            raise WorkshopError(422, "too_many", field="logic.and_conditions", max=LIMITS["and_conditions"])
        out.and_conditions = [c for c in (_clause(ws, x, f"logic.and_conditions[{i}]", CONDITION_OPERATORS) for i, x in enumerate(ac)) if c]
    if "action" in raw:
        out.action = _clause(ws, raw["action"], "logic.action", ACTION_OPERATORS)
    return out


def level_ids(ws: WorkshopState) -> tuple[str, ...]:
    return tuple(x.id for x in ws.settings.classification_levels)


def _classification(ws: WorkshopState, value: Any, field: str) -> Optional[str]:
    return choice(value, field, level_ids(ws), nullable=True) if value not in ("",) else None


def _scope(current: RuleScope, raw: Any) -> RuleScope:
    """L64 (SRC-06): partial update of the two axes; ``null`` for an axis (or for ``scope``) clears the choice."""
    if raw is None:
        return RuleScope()
    raw = body_dict(raw, {"nature", "context"})
    out = current.model_copy()
    if "nature" in raw:
        out.nature = choice(raw["nature"], "scope.nature", SCOPE_NATURES, nullable=True)   # type: ignore[assignment]
    if "context" in raw:
        out.context = choice(raw["context"], "scope.context", SCOPE_CONTEXTS, nullable=True)   # type: ignore[assignment]
    return out


def next_rule_code(ws: WorkshopState) -> str:
    n = max((int(m.group(1)) for r in ws.rules if (m := re.fullmatch(r"BR-(\d{1,6})", r.code))), default=0)
    return f"BR-{n + 1:03d}"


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
    # L58 : fiche de règle
    if "code" in body:
        code = clean(body["code"], "code")
        if code and not CODE_RE.match(code):
            raise WorkshopError(422, "bad_rule_code", value=code[:40])
        if code and any(o.id != x.id and o.code.casefold() == code.casefold() for o in ws.rules):
            raise WorkshopError(409, "duplicate_rule_code", rule_code=code)
        x.code = code
    elif creating:
        x.code = next_rule_code(ws)
    for f, kind in (("domain", "domain"), ("abstract", "abstract"), ("because", "because"), ("condition_source", "source_text"),
                    ("action_source", "source_text"), ("impact", "impact"), ("remarks", "remarks")):
        if f in body:
            setattr(x, f, clean(body[f], f, kind))
    for f in ("business_analyst", "domain_expert"):
        if f in body:
            setattr(x, f, _person(body[f], f))
    for f in ("condition_source_id", "action_source_id"):
        if f in body:
            v = body[f]
            if v is not None:
                find(ws.data_sources, v, "data_source_not_found")
            setattr(x, f, v)
    if "logic" in body:
        x.logic = _logic(ws, x.logic, body["logic"])
    if "severity" in body:
        x.severity = choice(body["severity"], "severity", SEVERITIES, nullable=True)   # type: ignore[assignment]
    if "classification" in body:
        x.classification = _classification(ws, body["classification"], "classification")
    if "scope" in body:
        x.scope = _scope(x.scope, body["scope"])
    if "related_terms" in body:
        rt = body["related_terms"]
        if not isinstance(rt, list):
            raise WorkshopError(422, "bad_type", field="related_terms", expected="liste" if lang() == "fr" else "list")
        if len(rt) > LIMITS["related_terms"]:
            raise WorkshopError(422, "too_many", field="related_terms", max=LIMITS["related_terms"])
        for tid in rt:
            find(ws.glossary, tid, "term_not_found")
        x.related_terms = list(dict.fromkeys(rt))


def link_rule_term(ws: WorkshopState, rid: str, body: Any) -> BusinessRule:
    x = find(ws.rules, rid, "rule_not_found")
    tid = body_dict(body, {"term_id"}).get("term_id")
    find(ws.glossary, tid, "term_not_found")
    if tid not in x.related_terms:
        if len(x.related_terms) >= LIMITS["related_terms"]:
            raise WorkshopError(422, "too_many", field="related_terms", max=LIMITS["related_terms"])
        x.related_terms.append(tid)
        x.updated_at = iso()
    return x


def unlink_rule_term(ws: WorkshopState, rid: str, tid: str) -> BusinessRule:
    x = find(ws.rules, rid, "rule_not_found")
    if tid in x.related_terms:
        x.related_terms = [t for t in x.related_terms if t != tid]
        x.updated_at = iso()
    return x


LEVEL_RE = re.compile(r"^[a-z0-9][a-z0-9_\-]*$")


def update_classification_levels(ws: WorkshopState, raw: Any) -> None:
    """Per-project data classification levels (L58). A level still used by a rule sheet or the source matrix cannot be
    removed (409 ``classification_in_use``)."""
    from .model import ClassificationLevel
    if not isinstance(raw, list) or not raw:
        raise WorkshopError(422, "bad_type", field="classification_levels", expected="liste non vide" if lang() == "fr" else "non-empty list")
    if len(raw) > LIMITS["classification_levels"]:
        raise WorkshopError(422, "too_many", field="classification_levels", max=LIMITS["classification_levels"])
    out: list[ClassificationLevel] = []
    for x in raw:
        x = body_dict(x, {"id", "label"})
        lid = clean(x.get("id"), "classification_levels.id", "level_id", required=True)
        if not LEVEL_RE.match(lid):
            raise WorkshopError(422, "bad_level_id", value=lid[:40])
        if any(o.id == lid for o in out):
            raise WorkshopError(422, "duplicate_level", value=lid)
        out.append(ClassificationLevel(id=lid, label=clean(x.get("label"), "classification_levels.label", "level_label")))
    kept = {o.id for o in out}
    used = [r.classification for r in ws.rules] + [d.classification for d in ws.data_sources]
    gone = next((u for u in used if u and u not in kept), None)
    if gone:
        raise WorkshopError(409, "classification_in_use", value=gone)
    ws.settings.classification_levels = out
    ws.settings.ai_excluded_levels = [x for x in ws.settings.ai_excluded_levels if x in kept]   # SEC-L59-04


def classification_levels_view(ws: WorkshopState) -> list[dict]:
    """Levels with their label resolved (default label in the interface language for a default level left unnamed)."""
    en = lang() == "en"
    return [{"id": x.id, "label": x.label or messages.CLASSIFICATION_LABELS.get(x.id, (x.id, x.id))[1 if en else 0],
             "custom_label": bool(x.label)} for x in ws.settings.classification_levels]


def rule_sheet_meta(ws: WorkshopState) -> dict:
    """What the sheet editor needs: operators per slot, severities, required fields, classification levels, limits."""
    from .model import LIST_OPERATORS, NO_VALUE_OPERATORS
    return {"operators": {"condition": list(CONDITION_OPERATORS), "action": list(ACTION_OPERATORS)},
            "no_value_operators": sorted(NO_VALUE_OPERATORS), "list_operators": sorted(LIST_OPERATORS),
            "severities": list(SEVERITIES), "required": list(rulecard.REQUIRED),
            "scope": {"nature": list(SCOPE_NATURES), "context": list(SCOPE_CONTEXTS)},   # L64 (SRC-06)
            "classification_levels": classification_levels_view(ws),
            "limits": {k: LIMITS[k] for k in ("and_conditions", "clause_values", "related_terms")}}


def framework_meta(lifecycle: bool = False) -> dict:
    en = 1 if lang() == "en" else 0
    return {"participant_roles": [{"id": r, "label": messages.FRAMEWORK_ROLE_LABELS[r][en]} for r in FRAMEWORK_ROLES],
            "group_max": GROUP_MAX, "ideal_group": dict(IDEAL_GROUP),
            # L60 (D-L60-06) : questions « passeport ou tampon » absentes option cycle de vie éteinte
            "granularity_questions": [{"id": k, "text": v[en]} for k, v in messages.GRANULARITY_QUESTIONS.items()] if lifecycle else [],
            "disagreement_outcomes": list(DISAGREEMENT_OUTCOMES),
            **_tips_and_ai_meta(lifecycle)}


def _tips_and_ai_meta(lifecycle: bool = False) -> dict:
    """L58 (§22.2) : astuces de l'animateur et rôles de Krakie avec IA (catalogues, pour les écrans)."""
    from . import krakie_ai, tips
    return {"facilitator_tips": tips.catalogue(lifecycle), **krakie_ai.meta()}


def rule_view(ws: WorkshopState, x: BusinessRule) -> dict:
    """A rule as returned by the API: the stored sheet, plus ``completeness`` and ``data_gap`` (computed, never stored)."""
    return {**x.model_dump(mode="json"), "completeness": rulecard.completeness(x), "data_gap": rulecard.data_gap(ws, x),
            "scope_view": rulecard.scope_view(ws, x)}   # L64 (SRC-06) : suggestion et lieu d'exécution, calculés


def validate_rule(ws: WorkshopState, body: Any, rid: Optional[str] = None) -> dict:
    """Checks a sheet without saving it (new sheet, or changes to ``rid``): same input checks, then completeness."""
    body = body_dict(body, RULE_FIELDS)
    base = find(ws.rules, rid, "rule_not_found").model_copy(deep=True) if rid else None
    t = iso()
    x = base or BusinessRule(id="r-validate", text="", created_at=t, updated_at=t)
    if base is None and "text" not in body:
        body = {**body, "text": ""}
    if "text" in body:
        x.text = clean(body.get("text"), "text", "rule")
    _apply_rule(ws, x, {k: v for k, v in body.items() if k != "text"}, False)
    if base is None and "code" not in body:
        x.code = next_rule_code(ws)
    return {"completeness": rulecard.completeness(x), "data_gap": rulecard.data_gap(ws, x), "scope_view": rulecard.scope_view(ws, x)}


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


DS_FIELDS = {"concept", "term_id", "system", "pivot_id", "owner", "classification", "security_notes", "interface_contract", "origin"}
DS_REQUIRED = ("system", "pivot_id", "owner", "classification")


def _apply_data_source(ws: WorkshopState, x: DataSource, body: dict, creating: bool) -> None:
    if "term_id" in body:
        tid = body["term_id"]
        if tid is not None:
            t = find(ws.glossary, tid, "term_not_found")
            if creating and "concept" not in body:
                body = {**body, "concept": t.term}
        x.term_id = tid
    if "concept" in body or creating:
        x.concept = clean(body.get("concept"), "concept", required=True)
    for f in ("system", "pivot_id", "security_notes", "interface_contract"):
        if f in body:
            setattr(x, f, clean(body[f], f))
    if "owner" in body:
        x.owner = _person(body["owner"], "owner")
    if "classification" in body:
        x.classification = _classification(ws, body["classification"], "classification")
    if "origin" in body:
        x.origin = origin(ws, body["origin"])


def create_data_source(ws: WorkshopState, body: Any) -> DataSource:
    body = body_dict(body, DS_FIELDS)
    _limit(ws.data_sources, "data_sources")
    t = iso()
    x = DataSource(id=new_id("d"), concept="-", created_at=t, updated_at=t, created_by=user(), origin=Origin(at=t))
    _apply_data_source(ws, x, body, True)
    ws.data_sources.append(x)
    return x


def update_data_source(ws: WorkshopState, did: str, body: Any) -> DataSource:
    x = find(ws.data_sources, did, "data_source_not_found")
    _apply_data_source(ws, x, body_dict(body, DS_FIELDS), False)
    x.updated_at = iso()
    return x


def data_source_view(ws: WorkshopState, x: DataSource) -> dict:
    """A matrix line plus ``gaps``: the columns still empty among system, pivot identifier, owner, classification."""
    return {**x.model_dump(mode="json"), "gaps": [f for f in DS_REQUIRED if not getattr(x, f)]}


def source_matrix(p: Project) -> dict:
    """Phase 3 deliverable: one row per concept (terms decided or suggested as passports, terms promoted as classes, terms
    already in the matrix) with its source lines; matrix lines without a term; rules flagged « Data Gap »."""
    ws = p.workshop or WorkshopState()
    by_term: dict[str, list[dict]] = {}
    loose = []
    for d in ws.data_sources:
        (by_term.setdefault(d.term_id, []) if d.term_id else loose).append(data_source_view(ws, d))
    rows = []
    for t in ws.glossary:
        decision = t.granularity.decision if t.granularity else None
        concept = decision == "concept" or (decision is None and granularity_suggestion(t) == "concept")
        promoted = bool(t.promoted and t.promoted.iri in p.onto.classes)
        if concept or promoted or t.id in by_term:
            lines = by_term.get(t.id, [])
            rows.append({"term_id": t.id, "concept": t.term, "sources": lines, "covered": any(not x["gaps"] for x in lines),
                         "missing_pivot": not any(x["pivot_id"] for x in lines)})
    gaps = [{"id": r.id, "rule_id": r.code or r.id, "text": r.text} for r in ws.rules if rulecard.data_gap(ws, r)]
    return {"rows": rows, "unlinked": loose, "data_gaps": gaps, "classification_levels": classification_levels_view(ws),
            "counts": {"concepts": len(rows), "covered": sum(r["covered"] for r in rows), "data_gaps": len(gaps)}}


COLLECTIONS = {  # url segment -> (attribute, not-found code, create, update)
    "glossary": ("glossary", "term_not_found", create_term, update_term),
    "questions": ("questions", "question_not_found", create_question, update_question),
    "open-points": ("open_points", "open_point_not_found", create_open_point, update_open_point),
    "rules": ("rules", "rule_not_found", create_rule, update_rule),
    "data-sources": ("data_sources", "data_source_not_found", create_data_source, update_data_source),   # L58 : matrice des sources
}


def _drop_references(ws: WorkshopState, segment: str, item_id: str) -> None:
    """L58: a deleted term or matrix line leaves no dangling reference in the rule sheets (nor in the matrix)."""
    if segment == "glossary":
        for r in ws.rules:
            r.related_terms = [t for t in r.related_terms if t != item_id]
            for c in (r.logic.condition, r.logic.action, *r.logic.and_conditions):
                if c is not None and c.term_id == item_id:
                    c.term_id = None
            if r.about and r.about.kind == "term" and r.about.id == item_id:
                r.about = None
        for d in ws.data_sources:
            if d.term_id == item_id:
                d.term_id = None
        for o in ws.open_points:
            o.related_terms = [t for t in o.related_terms if t != item_id]
        for t in ws.glossary:
            if t.granularity and t.granularity.attribute_of == item_id:
                t.granularity.attribute_of = None
        from . import disagreements as dz
        dz.drop_term(ws, item_id)   # L58 (B1) : désaccords ouverts emportés, résolus gardés avec leurs libellés
    elif segment == "data-sources":
        for r in ws.rules:
            if r.condition_source_id == item_id:
                r.condition_source_id = None
            if r.action_source_id == item_id:
                r.action_source_id = None


def delete_item(ws: WorkshopState, segment: str, item_id: str) -> None:
    attr, code, _, _ = COLLECTIONS[segment]
    items = getattr(ws, attr)
    find(items, item_id, code)
    setattr(ws, attr, [x for x in items if x.id != item_id])
    _drop_references(ws, segment, item_id)
    for s in ws.sessions:   # the item under discussion disappears with it
        if s.focus and s.focus.id == item_id:
            s.focus = None


# ---- L60 : cycle de vie d'un terme promu (option de séance, D-L60-01) -------------------------------------------------------

LIFECYCLE_LIMITS = {"states": 12, "transitions": 30}


def lifecycle_public(x: GlossaryTerm) -> dict:
    """Labels only, for the projected screen."""
    lc = x.lifecycle
    names = {st.id: st.label for st in lc.states}
    return {"states": [st.label for st in lc.states],
            "transitions": [{"name": tr.name, "source": names.get(tr.source, ""), "target": names.get(tr.target, "")} for tr in lc.transitions]}


def _lifecycle_session(ws: WorkshopState, sid: Any) -> Session:
    if sid is None:
        raise WorkshopError(422, "required", field="session_id")
    s = find(ws.sessions, sid, "session_not_found")
    check_writable(s, True)
    if not s.lifecycle_enabled:
        raise WorkshopError(409, "lifecycle_disabled", title=s.title)
    return s


def set_lifecycle(p: Project, tid: str, body: Any) -> tuple[GlossaryTerm, Session]:
    """Full replacement of a promoted term's life cycle: ordered states, then named transitions between them. A transition
    end is a state id or a state label (case-insensitive), so states and transitions can be created in one call."""
    from .model import Lifecycle, LifecycleState, LifecycleTransition
    ws = state(p)
    body = body_dict(body, {"session_id", "states", "transitions"})
    s = _lifecycle_session(ws, body.get("session_id"))
    x = find(ws.glossary, tid, "term_not_found")
    if promotion_state(p.onto, x.promoted) != "active":
        raise WorkshopError(409, "term_not_promoted", term=x.term)
    raw_states, raw_tr = body.get("states"), body.get("transitions", [])
    for f, v in (("states", raw_states), ("transitions", raw_tr)):
        if not isinstance(v, list):
            raise WorkshopError(422, "bad_type", field=f, expected="liste" if lang() == "fr" else "list")
        if len(v) > LIFECYCLE_LIMITS[f]:
            raise WorkshopError(422, "too_many", field=f, max=LIFECYCLE_LIMITS[f])
    if not raw_states:
        raise WorkshopError(422, "required", field="states")
    known = {st.id for st in (x.lifecycle.states if x.lifecycle else [])}
    known_tr = {tr.id for tr in (x.lifecycle.transitions if x.lifecycle else [])}
    states: list[LifecycleState] = []
    for i, r in enumerate(raw_states):
        r = body_dict(r, {"id", "label"})
        label = clean(r.get("label"), f"states[{i}].label", "state_label", required=True)
        sid_ = r.get("id")
        if sid_ is None:
            sid_ = new_id("st")
        elif sid_ not in known or any(o.id == sid_ for o in states):
            raise WorkshopError(422, "bad_value", field=f"states[{i}].id", value=str(sid_)[:40], allowed="id connu" if lang() == "fr" else "known id")
        if any(_fold(o.label) == _fold(label) for o in states):
            raise WorkshopError(422, "duplicate_state", label=label)
        states.append(LifecycleState(id=sid_, label=label))

    def end(v: Any, field: str) -> str:
        for o in states:
            if v == o.id or (isinstance(v, str) and _fold(v) == _fold(o.label)):
                return o.id
        raise WorkshopError(422, "bad_value", field=field, value=str(v)[:40], allowed=", ".join(o.label for o in states)[:200])
    trs: list[LifecycleTransition] = []
    for i, r in enumerate(raw_tr):
        r = body_dict(r, {"id", "name", "source", "target"})
        tr_id = r.get("id")
        if tr_id is None:
            tr_id = new_id("tr")
        elif tr_id not in known_tr or any(o.id == tr_id for o in trs):
            raise WorkshopError(422, "bad_value", field=f"transitions[{i}].id", value=str(tr_id)[:40], allowed="id connu" if lang() == "fr" else "known id")
        trs.append(LifecycleTransition(id=tr_id, name=clean(r.get("name"), f"transitions[{i}].name", "transition_name", required=True),
                                       source=end(r.get("source"), f"transitions[{i}].source"),
                                       target=end(r.get("target"), f"transitions[{i}].target")))
    x.lifecycle = Lifecycle(states=states, transitions=trs, updated_at=iso(), updated_by=user())
    x.updated_at = iso()
    return x, s


def clear_lifecycle(p: Project, tid: str, sid: Any) -> tuple[GlossaryTerm, Session]:
    ws = state(p)
    s = _lifecycle_session(ws, sid)
    x = find(ws.glossary, tid, "term_not_found")
    x.lifecycle = None
    x.updated_at = iso()
    return x, s


def lifecycle_problems(ws: WorkshopState) -> Optional[str]:
    """``.krk`` import: the input bounds of the life cycles replayed (counts, lengths, sound transition ends)."""
    for t in ws.glossary:
        lc = t.lifecycle
        if lc is None:
            continue
        if len(lc.states) > LIFECYCLE_LIMITS["states"] or len(lc.transitions) > LIFECYCLE_LIMITS["transitions"]:
            return "lifecycle.count"
        ids = {st.id for st in lc.states}
        if len(ids) != len(lc.states) or any(not st.label or len(st.label) > TEXT["state_label"][0] for st in lc.states):
            return "lifecycle.states"
        if any(not tr.name or len(tr.name) > TEXT["transition_name"][0] or tr.source not in ids or tr.target not in ids
               for tr in lc.transitions):
            return "lifecycle.transitions"
    return None


TIMERS_MAX = 64   # SEC-L60-06 : minuteurs d'une séance importée (phases de l'agenda et phases personnalisées retirées)


def agenda_problems(ws: WorkshopState) -> Optional[str]:
    """``.krk`` import: the agenda rules replayed on every session."""
    for s in ws.sessions:
        ids = [a.id for a in s.agenda]
        if len(set(ids)) != len(ids) or sorted(a.builtin for a in s.agenda if a.builtin) != sorted(PHASES):
            return "agenda.phases"
        custom = [a for a in s.agenda if a.builtin is None]
        if len(custom) > AGENDA_CUSTOM_MAX or any(not CUSTOM_ID_RE.match(a.id) or not a.label for a in custom):
            return "agenda.custom"
        if any(a.builtin and a.id != a.builtin for a in s.agenda):
            return "agenda.ids"
        if any(not 1 <= a.planned_min <= 480 or len(a.label) > TEXT["phase_label"][0] or len(a.instruction) > TEXT["instruction"][0]
               for a in s.agenda):
            return "agenda.bounds"
        if not any(a.enabled for a in s.agenda) or len(s.pause_message) > TEXT["pause_message"][0]:
            return "agenda.enabled"
        # SEC-L60-06 : bornes de la séance rejouées (phase courante, minuteurs, participants)
        if len(s.phase) > 40 or s.entry(s.phase) is None:
            return "session.phase"
        agenda_ids = set(ids)
        # minuteurs : phases de l'agenda, plus celles d'une phase personnalisée retirée (gardées par _sync_timers), bornés
        if len(s.timers) > TIMERS_MAX or any(k not in agenda_ids and k not in PHASES and not CUSTOM_ID_RE.match(k) for k in s.timers):
            return "session.timers"
        try:
            _participants([x.model_dump() for x in s.participants])
        except WorkshopError:
            return "session.participants"
    levels = {x.id for x in ws.settings.classification_levels}
    if any(x not in levels for x in ws.settings.ai_excluded_levels):
        return "settings.ai_excluded_levels"
    return None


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
    ph = phase_label(s, x.origin.phase, "fr") if x.origin.phase else None
    head = f"Atelier « {s.title} »" + (f" du {s.date}" if s.date else "") if s else "Glossaire d'atelier"
    ref = f"[ontoforge:workshop/{x.origin.session_id or '-'}/term/{x.id}]"
    notes = sum(r.kind == "note" for r in x.sources)   # L58 : provenance tableau blanc
    board = f"d'après {notes} post-it du tableau" if notes else None
    return ", ".join(p for p in (head, f"phase « {ph} »" if ph else None, f"terme « {x.term} »", board) if p) + " " + ref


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
    return set(_sig_words_cached(text))


@functools.lru_cache(maxsize=16384)
def _sig_words_cached(text: str) -> frozenset[str]:
    """L62 : mémorisé (fonction pure du texte)."""
    from ..assistant import docdraft
    return frozenset(w for w in docdraft._words(text) if w not in docdraft.STOP_Q)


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


def lifecycle_exposed(ws: WorkshopState) -> bool:
    """L60 (D-L60-01): life cycles are shown project-wide only when at least one session has the option on."""
    return any(s.lifecycle_enabled for s in ws.sessions)


def term_view(p: Project, x: GlossaryTerm, lifecycle: Optional[bool] = None) -> dict:
    d = x.model_dump(mode="json")
    d["promotion_state"] = promotion_state(p.onto, x.promoted)
    d["granularity_suggestion"] = granularity_suggestion(x)   # L58 : passeport (concept) ou tampon (attribut)
    if lifecycle is None:
        lifecycle = lifecycle_exposed(p.workshop or WorkshopState())
    if not lifecycle:   # L60 : option éteinte, champ absent (données gardées)
        d.pop("lifecycle", None)
        if d.get("granularity"):   # D-L60-06 : réponses aux questions « passeport ou tampon » absentes, décision gardée
            d["granularity"].pop("lifecycle", None)
            d["granularity"].pop("independent_links", None)
        d["granularity_suggestion"] = None
    return d


def session_out(s: Session) -> dict:
    d = s.model_dump(mode="json")
    d.pop("paused_running", None)
    return {**d, "timer": timer_view(s), "participants_check": participants_check(s)}


def ai_rights(pid: str) -> bool:
    """L60 (D-L60-04): only the project owner turns the AI on or sets its excluded levels."""
    from ..collab import access
    c = access.current()
    return c is None or access.role_for(pid, c.identity) == "owner"


def agenda_templates_view() -> list[dict]:
    en = 1 if lang() == "en" else 0
    return [{"id": k, "label": messages.AGENDA_TEMPLATE_LABELS[k][en],
             "phases": [{"builtin": ph, "enabled": m is not None, "planned_min": m if m is not None else PHASE_MINUTES[ph]} for ph, m in v.items()]}
            for k, v in AGENDA_TEMPLATES.items()]


def workshop_view(pid: str, p: Project, seat: Optional[str] = None) -> dict:
    from . import disagreements as dz
    ws = p.workshop or WorkshopState()
    cov = {c["id"]: c for c in coverage(p)["questions"]} if ws.questions else {}
    lc = lifecycle_exposed(ws)
    return {
        "settings": ws.settings.model_dump(mode="json"),   # L58 : réglage IA par projet (éteint par défaut)
        "settings_rights": {"ai": ai_rights(pid)},   # L60 : l'IA se règle par le propriétaire seulement
        "sessions": [session_out(s) for s in ws.sessions],
        "glossary": [term_view(p, t, lc) for t in ws.glossary],
        "questions": [{**q.model_dump(mode="json"), "covered": cov[q.id]["covered"], "level": cov[q.id]["level"], "terms": cov[q.id]["terms"],
                       "glossary_hints": cov[q.id]["glossary_hints"]} for q in ws.questions],
        "open_points": [o.model_dump(mode="json") for o in ws.open_points],
        "rules": [rule_view(ws, r) for r in ws.rules],
        "data_sources": [data_source_view(ws, d) for d in ws.data_sources],   # L58 : matrice des sources
        "disagreements": [d.model_dump(mode="json") for d in ws.disagreements],   # L58 : désaccords signalés (revue scout B1)
        "scribe": scribe_view(pid, seat),
        "last_event_id": _events().last_id(pid),   # point de départ du flux d'événements (GET …/workshop/events)
        "votes": visible_votes(pid, ws, holds_pen(pid, seat)),   # SEC-L57-01 (prénoms), D-L57-04 (réactions) : selon le rôle
        "name": messages.WORKSHOP_NAME[1 if lang() == "en" else 0],   # D-L58-03 : « Data Therapy »
        "phases": [{"id": ph, "label": messages.PHASE_LABELS[ph][1 if lang() == "en" else 0], "planned_min": PHASE_MINUTES[ph]} for ph in PHASES],
        "agenda_templates": agenda_templates_view(),   # L60 : modèles de départ du déroulé
        "disagreement_markers": dz.markers(ws, None, None),   # L60 : marqueurs ≠ des termes en désaccord ouvert
        "orphans": orphans(ws),   # L63 (D-L63-01) : éléments sans séance d'origine (masqués par une séance stricte)
        "legacy_phases": dict(LEGACY_PHASES),   # L58 : anciennes phases L56/L57 encore acceptées en entrée
        "rule_sheet": rule_sheet_meta(ws),
        "framework": framework_meta(lc),   # L58 : rôles des participants, questions d'or, issues d'un désaccord   # L58 : de quoi construire l'éditeur de fiche de règle
        "limits": {**LIMITS, "text": {k: v[0] for k, v in TEXT.items()},
                   "agenda": {"custom": AGENDA_CUSTOM_MAX, "planned_min_max": 480, "label": TEXT["phase_label"][0],
                              "instruction": TEXT["instruction"][0]},
                   "lifecycle": dict(LIFECYCLE_LIMITS)},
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


def _board():
    from . import board
    return board


def _requests():
    from . import requests
    return requests


def _inbox():
    from . import inbox
    return inbox


def _projected_focus(ws: WorkshopState, f: Focus) -> Optional[dict]:
    """Projected focus. Two words (``other_id``) or a reported disagreement: ``terms [{id, term, definition}]`` side by side,
    plus ``other_definition`` for « same word, two definitions » (L58, M4)."""
    terms = {t.id: t for t in ws.glossary}
    side = lambda t: {"id": t.id, "term": t.term, "definition": t.definition}   # noqa: E731
    if f.kind == "disagreement":
        d = next((y for y in ws.disagreements if y.id == f.id), None)
        if d is None:
            return None
        pair = [terms[i] for i in (d.term_id, d.other_term_id) if i in terms]
        out = {"kind": "disagreement", "id": d.id, "disagreement_kind": d.kind, "terms": [side(t) for t in pair],
               "text": " / ".join([t.term for t in pair] or [d.term_text])}
        if d.kind == "same_word":
            out["other_definition"] = d.definition
        return out
    items = {"term": ws.glossary, "question": ws.questions, "open_point": ws.open_points, "rule": ws.rules}[f.kind]
    it = next((y for y in items if y.id == f.id), None)
    if it is None:
        return None
    out = {"kind": f.kind, "id": it.id, "text": getattr(it, "term", None) or it.text,
           **({"definition": it.definition} if f.kind == "term" else {})}
    if f.kind == "term" and f.other_id in terms:
        o = terms[f.other_id]
        out.update(other_id=o.id, terms=[side(it), side(o)], text=f"{it.term} / {o.term}")
    return out


# ---- L63 (D-L63-01) : portée d'une séance, éléments orphelins -------------------------------------------------------------

SCOPED = (("glossary", "glossary"), ("questions", "questions"), ("open_points", "open_points"), ("rules", "rules"))
ATTACH_MAX = 4000


def in_scope(s: Session, item_session: Optional[str]) -> bool:
    """Is an item (by its origin session) shown in the views of session ``s``? Its own items always; items without an origin
    session only when the session is not strict (L62 behaviour)."""
    return item_session == s.id or (not s.strict_scope and not item_session)


def _orphan_kind(ws: WorkshopState, item_session: Optional[str], known: Optional[set] = None) -> Optional[str]:
    if not item_session:
        return "no_session"
    if item_session not in (known if known is not None else {x.id for x in ws.sessions}):
        return "deleted_session"
    return None


def orphans(ws: WorkshopState) -> dict:
    """Counts of the terms, questions, open points and rules whose origin session is empty or deleted (hidden by a strict
    session). Numbers only."""
    known = {x.id for x in ws.sessions}
    out: dict[str, int] = {"count": 0, "no_session": 0, "deleted_session": 0}
    for key, attr in SCOPED:
        n = 0
        for x in getattr(ws, attr):
            k = _orphan_kind(ws, x.origin.session_id, known)
            if k:
                n += 1
                out[k] += 1
        out[key] = n
        out["count"] += n
    return out


def attach_orphans(ws: WorkshopState, sid: str, body: Any) -> dict:
    """Explicit gesture of the scribe: orphan items (all, or the ``ids`` given) now come from session ``sid``. The origin
    phase is kept when the session's agenda has it, otherwise emptied; author and date are kept."""
    s = find(ws.sessions, sid, "session_not_found")
    check_writable(s, True)
    body = body_dict(body if body is not None else {}, {"ids"})
    ids = body.get("ids")
    if ids is not None:
        if not isinstance(ids, list) or not all(isinstance(i, str) and len(i) <= 40 for i in ids):
            raise WorkshopError(422, "bad_type", field="ids", expected="liste de chaînes" if lang() == "fr" else "list of strings")
        if len(ids) > ATTACH_MAX:
            raise WorkshopError(422, "too_many", field="ids", max=ATTACH_MAX)
    wanted = set(ids) if ids is not None else None
    known = {x.id for x in ws.sessions}
    phases = {a.id for a in s.agenda}
    attached: dict[str, list[str]] = {}
    seen: set[str] = set()
    t = iso()
    for key, attr in SCOPED:
        attached[key] = []
        for x in getattr(ws, attr):
            seen.add(x.id)
            if wanted is not None and x.id not in wanted:
                continue
            if _orphan_kind(ws, x.origin.session_id, known) is None:
                continue
            x.origin.session_id = sid
            if x.origin.phase not in phases:
                x.origin.phase = None
            x.updated_at = t
            attached[key].append(x.id)
    done = {i for v in attached.values() for i in v}
    skipped = [i for i in (ids or []) if i not in done][:50]
    return {"session_id": sid, "count": len(done), "attached": attached, "skipped": skipped, "orphans": orphans(ws)}


def projection(p: Project, sid: str) -> dict:
    """Read-only view for the projected screen: business vocabulary only (no IRI, no OWL term, no promotion detail)."""
    ws = p.workshop or WorkshopState()
    s = find(ws.sessions, sid, "session_not_found")
    last_event = _events().last_id(p.id)   # L62 : lu AVANT l'état : un événement publié pendant le calcul sera rejoué, jamais perdu
    # L62 : l'écran montre la séance, pas tout le projet : seuls les éléments nés dans cette séance (origin.session_id) sont repris ;
    # d'une autre séance (ou supprimée) : absents. L63 (D-L63-01) : sans séance d'origine, repris seulement si la séance n'est pas
    # stricte (``in_scope``). Les totaux de votes restent ceux du projet, par identifiant.
    here = lambda x: in_scope(s, x.origin.session_id)   # noqa: E731
    terms = [t for t in ws.glossary if here(t)]
    questions = [q for q in ws.questions if here(q)]
    open_points = [o for o in ws.open_points if here(o) and o.status == "open"]
    rules = [r for r in ws.rules if here(r)]
    cov = {c["id"]: c for c in coverage(p)["questions"]} if questions else {}
    focus = None
    if s.focus:
        focus = _projected_focus(ws, s.focus)
    en = lang() == "en"
    tv = timer_view(s)
    box = _inbox()._load(p.id)   # L62 : une seule lecture du fichier des propositions et une seule du mur par projection
    board = _board().load(p.id)
    votes = _inbox().votes_for(p.id, names=False, items=box)   # D-L57-01 : totaux seulement sur l'écran projeté
    if focus is not None:
        tl = votes.get(focus["id"], {})
        focus["votes"] = tl.get("votes", 0)
        if s.show_reactions:   # D-L57-04 : réactions projetées seulement si le BA l'a choisi pour cette séance
            focus["reactions"] = tl.get("reactions", {})
    from . import disagreements as dz
    cur = s.entry(s.phase)
    return {
        "title": s.title, "objective": s.objective, "date": s.date,
        "status": s.status, "pause_message": s.pause_message,   # L60 : pause et clôture visibles sur l'écran projeté
        "phase": {"id": s.phase, "index": tv["index"], "count": tv["count"], "running": tv["running"],
                  **tv["phases"][s.phase], "label": phase_label(s, s.phase), "instruction": cur.instruction if cur else ""},
        "agenda": [{"id": a.id, "label": phase_label(s, a.id), "enabled": a.enabled, "planned_min": a.planned_min, "builtin": a.builtin}
                   for a in s.agenda],
        # L60 : marqueurs ≠ (jamais de prénom) ; L63 : séance stricte, ceux des termes de la séance seulement
        "disagreement_markers": [m for m in dz.markers(ws, board, sid)
                                 if m["kind"] != "term" or not s.strict_scope or m["id"] in {t.id for t in terms}],
        "strict_scope": s.strict_scope,   # L63 (D-L63-01)
        "participants": [{"first_name": x.first_name, "role": x.role, "framework_role": x.framework_role} for x in s.participants],
        "focus": focus,
        "glossary": [{"id": t.id, "term": t.term, "definition": t.definition, "synonyms": t.synonyms, "status": t.status,
                      "votes": votes.get(t.id, {}).get("votes", 0),
                      **({"lifecycle": lifecycle_public(t)} if s.lifecycle_enabled and t.lifecycle else {})} for t in terms],
        "questions": [{"id": q.id, "text": q.text, "priority": q.priority, "covered": cov.get(q.id, {}).get("covered", False),
                       "level": cov.get(q.id, {}).get("level", "none"),
                       "votes": votes.get(q.id, {}).get("votes", 0)} for q in questions],
        "open_points": [{"id": o.id, "text": o.text, "owner": o.owner} for o in open_points],
        "rules": [{"id": r.id, "text": r.text} for r in rules],
        "map": concept_map(p, s, only_session=True),
        "pending": _inbox().pending_brief(p.id, sid=sid, loaded=box, strict=s.strict_scope),
        "board": _board().projection(p.id, sid, s.phase, board),   # L58 : mur de la séance, sans prénom humain ni bac de Krakie
        "requests": _requests().projection(p.id, ws, sid),   # L61 : compteurs et file des mains levées, sans compte ni prénom
        "last_event_id": last_event, "server_time": iso(),
        "counts": {"terms": len(terms), "validated": sum(t.status == "validated" for t in terms), "questions": len(questions),
                   "open_points": len(open_points), "rules": len(rules)},
    }


def concept_map(p: Project, s: Optional[Session] = None, only_session: bool = False) -> dict:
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

    # L62 : `only_session` (écran projeté) : seuls les termes de la séance comptent (les classes des relations de ces termes sont ajoutées plus bas)
    scoped = [t for t in ws.glossary if not only_session or s is None or in_scope(s, t.origin.session_id)]   # L63 : selon strict_scope
    for t in scoped:
        if t.promoted and promotion_state(onto, t.promoted) == "active" and t.promoted.iri in onto.classes:
            by_iri.setdefault(t.promoted.iri, {"id": t.id, "label": t.term, "status": t.status, "focus": t.id == focus_id})
    rel_terms = [t for t in scoped if t.promoted and promotion_state(onto, t.promoted) == "active" and t.promoted.iri in onto.object_properties]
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


# ---- désaccords (L58) : même mot avec deux définitions, ou deux mots pour la même chose ; trois issues ----------------------

DISAGREEMENT_KINDS = ("same_word", "two_words")
DISAGREEMENT_OUTCOMES = ("keep_both", "merge", "open_point")
DISAGREEMENT_FIELDS = {"kind", "other_term_id", "definition", "term", "outcome", "owner", "due", "text", "session_id", "disagreement_id"}


def _append_note(current: str, name: str) -> str:
    parts = [x.strip() for x in current.split(",") if x.strip()]
    if _norm(name) not in {_norm(x) for x in parts}:
        parts.append(name)
    return clean(", ".join(parts), "not_confused_with")


def _redirect(ws: WorkshopState, old: str, new: str) -> list[str]:
    """Every reference to a merged term now points to the term kept. Returns the open disagreements dropped (one word twice)."""
    for r in ws.rules:
        r.related_terms = list(dict.fromkeys(new if t == old else t for t in r.related_terms))
        for c in (r.logic.condition, r.logic.action, *r.logic.and_conditions):
            if c is not None and c.term_id == old:
                c.term_id = new
        if r.about and r.about.kind == "term" and r.about.id == old:
            r.about.id = new
    for d in ws.data_sources:
        if d.term_id == old:
            d.term_id = new
    for o in ws.open_points:
        o.related_terms = list(dict.fromkeys(new if t == old else t for t in o.related_terms))
    for t in ws.glossary:
        if t.granularity and t.granularity.attribute_of == old:
            t.granularity.attribute_of = new if t.id != new else None
        if t.candidate:
            if t.candidate.domain_term == old:
                t.candidate.domain_term = new
            if t.candidate.range_term == old:
                t.candidate.range_term = new
    for s in ws.sessions:
        if s.focus and s.focus.kind == "term" and s.focus.id == old:
            s.focus.id = new
            if s.focus.other_id == new:
                s.focus.other_id = None
    from . import disagreements as dz
    return dz.redirect_term(ws, old, new)


def resolve_disagreement(p: Project, tid: str, body: Any) -> dict:
    """Three outcomes (maquette L58 « désaccords »): ``keep_both`` (two things: two terms, each « not to be confused with »
    the other), ``merge`` (one meaning: one term, the other word becomes a synonym, or the definition chosen replaces the
    other), ``open_point`` (not decided: an open point with an owner, a due date and the provenance of the terms)."""
    ws = state(p)
    body = body_dict(body, DISAGREEMENT_FIELDS)
    x = find(ws.glossary, tid, "term_not_found")
    kind = choice(body.get("kind"), "kind", DISAGREEMENT_KINDS)
    outcome = choice(body.get("outcome"), "outcome", DISAGREEMENT_OUTCOMES)
    other = None
    if kind == "two_words":
        oid = body.get("other_term_id")
        if oid == tid:
            raise WorkshopError(422, "bad_value", field="other_term_id", value=str(oid)[:40], allowed="≠ " + tid)
        other = find(ws.glossary, oid, "term_not_found")
    out: dict[str, Any] = {"kind": kind, "outcome": outcome, "term": x, "other": other, "created": None, "deleted": None, "open_point": None,
                           "disagreement": None, "dropped_disagreements": []}
    from . import disagreements as dz
    if body.get("disagreement_id") is not None:   # L58 (B1) : désaccord signalé, tranché ici
        d = find(ws.disagreements, body["disagreement_id"], "disagreement_not_found")
        dz.check_against(d, kind, x.id, other.id if other else None)
        dz.resolve(d, outcome)
        out["disagreement"] = d
    t = iso()
    if outcome == "open_point":
        en = lang() == "en"
        if kind == "two_words":
            auto = (f"Disagreement: are “{x.term}” and “{other.term}” the same thing?" if en
                    else f"Désaccord : « {x.term} » et « {other.term} » désignent-ils la même chose ?")
        else:
            auto = (f"Disagreement: “{x.term}” has two definitions." if en else f"Désaccord : « {x.term} » a deux définitions.")
            alt = clean(body.get("definition"), "definition")
            if alt:
                auto += (f" Other definition: {alt}" if en else f" Autre définition : {alt}")
        text = clean(body.get("text"), "text") or clean(auto[:1000], "text")
        op = create_open_point(ws, {"text": text, "owner": body.get("owner", ""), "due": body.get("due"),
                                    "origin": {"session_id": body.get("session_id")} if body.get("session_id") else {}})
        op.related_terms = [x.id] + ([other.id] if other else [])
        op.sources = [*x.sources, *(other.sources if other else [])][:20]   # le point ouvert garde la provenance des termes
        out["open_point"] = op
        if out["disagreement"] is not None:
            out["disagreement"].open_point_id = op.id
        return out
    if kind == "two_words" and outcome == "keep_both":
        x.not_confused_with = _append_note(x.not_confused_with, other.term)
        other.not_confused_with = _append_note(other.not_confused_with, x.term)
        x.updated_at = other.updated_at = t
    elif kind == "two_words":   # merge: one meaning, ``other`` disappears into ``x``
        if other.promoted and promotion_state(p.onto, other.promoted) == "active":
            raise WorkshopError(409, "merge_promoted", term=other.term)
        x.synonyms = _synonyms([*x.synonyms, other.term, *other.synonyms])
        x.synonyms = [v for v in x.synonyms if _norm(v) != _norm(x.term)]
        if "definition" in body:
            x.definition = clean(body["definition"], "definition")
        elif not x.definition:
            x.definition = other.definition
        for f in ("example", "counter_example"):
            if not getattr(x, f):
                setattr(x, f, getattr(other, f))
        x.sources = [*x.sources, *other.sources]
        out["dropped_disagreements"] = _redirect(ws, other.id, x.id)
        ws.glossary = [g for g in ws.glossary if g.id != other.id]
        x.updated_at = t
        out["deleted"], out["other"] = other.id, None
    elif outcome == "keep_both":   # same word, two things: a second term carries the other meaning
        name = clean(body.get("term"), "term", required=True)
        definition = clean(body.get("definition"), "definition", required=True)
        created = create_term(ws, {"term": name, "definition": definition, "not_confused_with": x.term,
                                   "origin": {"session_id": body.get("session_id")} if body.get("session_id") else {}})
        x.not_confused_with = _append_note(x.not_confused_with, name)
        x.updated_at = t
        out["created"] = created
    else:   # same word, merge: one meaning, the definition chosen by the group
        x.definition = clean(body.get("definition"), "definition", required=True)
        if x.status == "heard":
            x.status = "defined"
        x.updated_at = t
    return out
