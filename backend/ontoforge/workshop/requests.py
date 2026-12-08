"""Participants' requests of the Data Therapy workshop (L61, D-L61-01 to D-L61-06, CONTRACTS.md §22.4).

A participant asks for a break (``pause``; asked while the session is paused, it means « resume », ``resume: true``), a
clarification, or raises a hand on a subject (a glossary term, a wall note, a group, a rule, or a free subject). The scribe
acknowledges, marks done, dismisses, gives the floor; a break request never stops anything by itself: the scribe decides,
and may pause (or resume) the session from the request in one gesture (``api/workshop.py``).

Stored in the annex file ``workshop-requests.json`` (like the whiteboard), never in ``project.json``: any member, readers
included, may ask without touching the model. The author is always set by the server (the account); ``participant_id`` is an
optional pointer to ``Session.participants``. No account, participant id or first name ever leaves through the projected
view or the events.
"""
from __future__ import annotations

import json
import threading
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from ..projects import store
from .model import Session, WorkshopState
from .service import WorkshopError, body_dict, choice, clean, find, iso, new_id, now, parse_iso, user

FILE = "workshop-requests.json"
KINDS: tuple[str, ...] = ("pause", "clarification", "raise_hand")
STATUSES: tuple[str, ...] = ("open", "acknowledged", "done", "dismissed")
ACTIVE: tuple[str, ...] = ("open", "acknowledged")
TARGET_KINDS: tuple[str, ...] = ("term", "note", "group", "rule")
LIMITS = {"active_per_session": 10, "active_per_author_kind": 1, "per_minute": 6, "actions_per_minute": 60, "text": 120,
          "kept_per_session": 300, "label": 80, "list": 100}
CLARIFICATION_WAIT_S = 180   # D-L61-05 : astuce de l'animateur au-delà de 3 minutes
_lock = threading.RLock()

Kind = Literal["pause", "clarification", "raise_hand"]
Status = Literal["open", "acknowledged", "done", "dismissed"]


class RequestTarget(BaseModel):
    kind: Literal["term", "note", "group", "rule"]
    id: str
    label: str = ""          # label at request time (kept readable after the object goes)


class RequestAuthor(BaseModel):
    login: Optional[str] = None            # account (set by the server); None in snapshots
    participant_id: Optional[str] = None   # optional: id in ``Session.participants``


class ParticipantRequest(BaseModel):
    id: str
    session_id: str
    kind: Kind
    resume: bool = False                 # a break request made while the session is paused: « resume, please »
    target: Optional[RequestTarget] = None
    text: str = ""
    phase: str = ""
    seq: int = 0                         # rang d'arrivée dans le projet (posé par le serveur) : départage deux demandes de la même seconde
    status: Status = "open"
    cancelled: bool = False
    floor: bool = False
    author: RequestAuthor = Field(default_factory=RequestAuthor)
    created_at: str
    updated_at: str
    acknowledged_at: Optional[str] = None
    floor_at: Optional[str] = None
    closed_at: Optional[str] = None
    handled_by: Optional[str] = None


class RequestStore(BaseModel):
    requests: list[ParticipantRequest] = Field(default_factory=list)


# ---- storage ------------------------------------------------------------------------------------------------------------

def load(pid: str) -> RequestStore:
    raw = store.read_file(pid, FILE)
    if not raw:
        return RequestStore()
    try:
        return RequestStore.model_validate(json.loads(raw))
    except (ValueError, TypeError):
        return RequestStore()


def save(pid: str, st: RequestStore) -> None:
    store.write_file(pid, FILE, st.model_dump_json())


def purge_session(pid: str, sid: str) -> None:
    with _lock:
        st = load(pid)
        if any(x.session_id == sid for x in st.requests):
            st.requests = [x for x in st.requests if x.session_id != sid]
            save(pid, st)


def problems(st: RequestStore, ws: Optional[WorkshopState]) -> Optional[str]:
    """``.krk`` import: the input bounds replayed (known session, short one-line texts, target labels, active caps per session
    and per account and kind, at most one floor per session, kept per session, coherent statuses)."""
    sessions = {s.id for s in (ws.sessions if ws else [])}
    per: dict[str, int] = {}
    active: dict[str, int] = {}
    mine: dict[tuple[str, str, str], int] = {}
    floors: dict[str, int] = {}
    ids: set[str] = set()
    for x in st.requests:
        if x.id in ids or len(x.id) > 40:
            return "requests.id"
        ids.add(x.id)
        if x.session_id not in sessions:
            return "requests.session"
        if len(x.text) > LIMITS["text"] or "\n" in x.text:
            return "requests.text"
        if x.target is not None and (len(x.target.label) > LIMITS["label"] or len(x.target.id) > 40):
            return "requests.target"
        if x.kind == "pause" and x.target is not None:
            return "requests.target"
        if x.resume and x.kind != "pause":
            return "requests.resume"
        if x.floor and (x.kind != "raise_hand" or x.status != "acknowledged"):
            return "requests.floor"
        if x.cancelled and x.status != "dismissed":
            return "requests.cancelled"
        per[x.session_id] = per.get(x.session_id, 0) + 1
        if per[x.session_id] > LIMITS["kept_per_session"]:
            return "requests.kept_per_session"
        if x.floor:
            floors[x.session_id] = floors.get(x.session_id, 0) + 1
            if floors[x.session_id] > 1:
                return "requests.floor"
        if x.status in ACTIVE:
            active[x.session_id] = active.get(x.session_id, 0) + 1
            if active[x.session_id] > LIMITS["active_per_session"]:
                return "requests.active_per_session"
            k = (x.session_id, x.author.login or "", x.kind)
            mine[k] = mine.get(k, 0) + 1
            if x.author.login and mine[k] > LIMITS["active_per_author_kind"]:
                return "requests.active_per_author_kind"
    return None


# ---- checks -------------------------------------------------------------------------------------------------------------

def _rate(pid: str, key: str, n: int, code: str = "request_rate") -> None:
    from ..auth import limiter
    if not limiter.allow(f"workshop-requests-{key}:{pid}:{user()}", n):
        raise WorkshopError(429, code, max=n)


def _session(ws: WorkshopState, sid: Any) -> Session:
    if sid is None:
        raise WorkshopError(422, "required", field="session_id")
    if not isinstance(sid, str):
        raise WorkshopError(422, "bad_type", field="session_id", expected="texte")
    s = find(ws.sessions, sid, "session_not_found")
    if s.status == "closed":   # D-L61-04 : séance close, lecture seule ; en pause, les demandes restent possibles
        raise WorkshopError(409, "session_closed", title=s.title)
    return s


def _short(v: str, n: int) -> str:
    v = " ".join(v.split())
    return v if len(v) <= n else v[: n - 1].rstrip() + "…"


def _resolve(pid: str, ws: WorkshopState, sid: str, kind: str, oid: str) -> Optional[str]:
    """Label of a target if it still exists in the session's scope (wall note or group of the session), else None."""
    if kind == "term":
        t = next((x for x in ws.glossary if x.id == oid), None)
        return t.term if t else None
    if kind == "rule":
        r = next((x for x in ws.rules if x.id == oid), None)
        return (f"{r.code} · {r.text}" if r.code else r.text) if r else None
    from . import board as bd
    b = bd.load(pid)
    if kind == "note":
        n = next((x for x in b.notes if x.id == oid), None)
        return n.text if n and n.session_id == sid and n.status == "wall" else None
    g = next((x for x in b.groups if x.id == oid), None)
    return g.name if g and g.session_id == sid else None


def _target(pid: str, ws: WorkshopState, s: Session, raw: Any) -> Optional[RequestTarget]:
    if raw is None:
        return None
    raw = body_dict(raw, {"kind", "id"})
    kind = choice(raw.get("kind"), "target.kind", TARGET_KINDS)
    oid = raw.get("id")
    if not isinstance(oid, str) or not oid or len(oid) > 40:
        raise WorkshopError(422, "bad_value", field="target.id", value=str(oid)[:40], allowed="id")
    label = _resolve(pid, ws, s.id, kind, oid)   # type: ignore[arg-type]
    if label is None:
        raise WorkshopError(404, "request_target_not_found", kind=kind, id=oid[:40])
    return RequestTarget(kind=kind, id=oid, label=_short(label, LIMITS["label"]))   # type: ignore[arg-type]


# ---- views --------------------------------------------------------------------------------------------------------------

def _order(x: ParticipantRequest) -> tuple[int, str, str]:
    """First come, first served: the arrival rank (``seq``), then the time (seconds) and the id."""
    return (x.seq, x.created_at, x.id)


def queue_of(items: list[ParticipantRequest], sid: str) -> list[ParticipantRequest]:
    """Raised hands still active, first come first served."""
    return sorted((x for x in items if x.session_id == sid and x.kind == "raise_hand" and x.status in ACTIVE), key=_order)


def counts(items: list[ParticipantRequest], sid: str) -> dict[str, int]:
    act = [x for x in items if x.session_id == sid and x.status in ACTIVE]
    return {"pause": sum(x.kind == "pause" and not x.resume for x in act), "resume": sum(x.kind == "pause" and x.resume for x in act),
            "clarification": sum(x.kind == "clarification" for x in act), "raise_hand": sum(x.kind == "raise_hand" for x in act),
            "open": len(act)}


def _ranks(items: list[ParticipantRequest], sid: str) -> dict[str, int]:
    return {x.id: i for i, x in enumerate(queue_of(items, sid), 1)}


def fresh_target(pid: str, ws: WorkshopState, x: ParticipantRequest) -> Optional[dict]:
    if x.target is None:
        return None
    label = _resolve(pid, ws, x.session_id, x.target.kind, x.target.id)
    return {"kind": x.target.kind, "id": x.target.id, "label": _short(label, LIMITS["label"]) if label else x.target.label}


def queue_item(pid: str, ws: WorkshopState, x: ParticipantRequest, rank: Optional[int]) -> dict:
    """Public form (projected screen, every member): no account, no participant id, no first name."""
    t = fresh_target(pid, ws, x)
    return {"rank": rank, "id": x.id, "status": x.status, "floor": x.floor,
            "target": {"kind": t["kind"], "label": t["label"]} if t else None, "text": x.text, "created_at": x.created_at}


def request_view(pid: str, ws: WorkshopState, x: ParticipantRequest, rank: Optional[int], scribe: bool) -> dict:
    """Full form, for the scribe or the author. ``name``: the participant's first name, for the scribe only."""
    d = x.model_dump(mode="json")
    d["target"] = fresh_target(pid, ws, x)
    d["rank"] = rank
    name = ""
    if scribe and x.author.participant_id:
        s = next((y for y in ws.sessions if y.id == x.session_id), None)
        p = next((y for y in (s.participants if s else []) if y.id == x.author.participant_id), None)
        name = p.first_name if p else ""
    d["name"] = name
    return d


def _tip(items: list[ParticipantRequest], sid: str) -> Optional[dict]:
    """D-L61-05 : the oldest clarification still active for more than 3 minutes (pure computation)."""
    t = now()
    waiting = []
    for x in items:
        if x.session_id == sid and x.kind == "clarification" and x.status in ACTIVE:
            c = parse_iso(x.created_at)
            if c is not None and (t - c).total_seconds() > CLARIFICATION_WAIT_S:
                waiting.append((int((t - c).total_seconds()), x))
    if not waiting:
        return None
    s, x = max(waiting, key=lambda w: w[0])
    return {"id": "clarification_waiting", "request_id": x.id, "waiting_s": s, "count": len(waiting)}


def waiting_clarification(pid: str, sid: str) -> Optional[dict]:
    return _tip(load(pid).requests, sid)


def projection(pid: str, ws: WorkshopState, sid: str) -> dict:
    items = load(pid).requests
    q = queue_of(items, sid)
    # D-L61-07: the projected screen never carries the free text of a request.
    queue = [{k: v for k, v in queue_item(pid, ws, x, i).items() if k != "text"} for i, x in enumerate(q, 1)]
    tip = _tip(items, sid)
    return {"counts": counts(items, sid), "queue": queue, "floor": next((y for y in queue if y["floor"]), None),
            "tip": {"id": tip["id"], "waiting_s": tip["waiting_s"]} if tip else None}


def listing(pid: str, ws: WorkshopState, sid: str, scribe: bool) -> dict:
    find(ws.sessions, sid, "session_not_found")
    items = load(pid).requests
    me = user()
    ranks = _ranks(items, sid)
    mine_all = [x for x in items if x.session_id == sid and x.author.login == me]
    if scribe:
        sel = [x for x in items if x.session_id == sid]
        act = sorted((x for x in sel if x.status in ACTIVE), key=_order)
        done = sorted((x for x in sel if x.status not in ACTIVE), key=lambda x: (x.closed_at or x.updated_at, x.id), reverse=True)
        shown = (act + done)[: LIMITS["list"]]
    else:
        shown = sorted(mine_all, key=_order, reverse=True)[: LIMITS["list"]]
    return {
        "session_id": sid, "scribe": scribe,
        "requests": [request_view(pid, ws, x, ranks.get(x.id), scribe) for x in shown],
        "queue": [queue_item(pid, ws, x, i) for i, x in enumerate(queue_of(items, sid), 1)],
        "counts": counts(items, sid),
        "mine": {k: next((x.id for x in mine_all if x.kind == k and x.status in ACTIVE), None) for k in KINDS},
        "limits": {k: LIMITS[k] for k in ("active_per_session", "active_per_author_kind", "per_minute", "text", "kept_per_session")},
        "kinds": list(KINDS), "target_kinds": list(TARGET_KINDS),
    }


def brief(pid: str, x: ParticipantRequest, items: list[ParticipantRequest], created: bool) -> dict:
    """Event data: no account, no participant id, no first name, no free text."""
    rank = _ranks(items, x.session_id).get(x.id)
    d: dict[str, Any] = {"id": x.id, "kind": x.kind, "status": x.status, "rank": rank, "counts": counts(items, x.session_id)}
    if created:
        d.update(resume=x.resume, target={"kind": x.target.kind, "label": x.target.label} if x.target else None)
    else:
        d.update(floor=x.floor, cancelled=x.cancelled)
    return d


# ---- writes -------------------------------------------------------------------------------------------------------------

CREATE_FIELDS = {"session_id", "kind", "target", "text", "participant_id"}


def _prune(st: RequestStore, sid: str) -> None:
    """At most ``kept_per_session`` requests per session: the oldest finished ones go first."""
    mine = [x for x in st.requests if x.session_id == sid]
    extra = len(mine) - LIMITS["kept_per_session"]
    if extra <= 0:
        return
    old = sorted((x for x in mine if x.status not in ACTIVE), key=lambda x: (x.closed_at or x.updated_at, x.id))[:extra]
    gone = {x.id for x in old}
    st.requests = [x for x in st.requests if x.id not in gone]


def _may_claim(st: RequestStore, sid: str, part: str, me: Optional[str]) -> bool:
    """SEC-L60-04: the account (set by the server, verified by the sign-in) keeps a participant id only if the id is free in
    the session or already tied to this account (first use binds it). Otherwise it is ignored (the scribe can still match
    the request by hand). Without sign-in (local single-user mode) every request has the same account: no change."""
    return all(x.author.login == me for x in st.requests if x.session_id == sid and x.author.participant_id == part)


def create(pid: str, ws: WorkshopState, body: Any) -> tuple[ParticipantRequest, list[ParticipantRequest]]:
    body = body_dict(body, CREATE_FIELDS)
    s = _session(ws, body.get("session_id"))
    kind = choice(body.get("kind"), "kind", KINDS)
    text = clean(body.get("text"), "text", "request_text")
    if "\n" in text:
        raise WorkshopError(422, "bad_chars", field="text")
    if kind == "pause" and body.get("target") is not None:
        raise WorkshopError(422, "bad_value", field="target", value="…", allowed="null")
    target = _target(pid, ws, s, body.get("target"))
    if kind == "clarification" and target is None and not text:
        raise WorkshopError(422, "request_subject_required")
    part = body.get("participant_id")
    if part is not None and (not isinstance(part, str) or not any(x.id == part for x in s.participants)):
        raise WorkshopError(422, "bad_value", field="participant_id", value=str(part)[:40], allowed="Session.participants[].id")
    _rate(pid, "create", LIMITS["per_minute"])
    me = user()
    t = iso()
    x = ParticipantRequest(id=new_id("rq"), session_id=s.id, kind=kind, resume=kind == "pause" and s.status == "paused",  # type: ignore[arg-type]
                           target=target, text=text, phase=s.phase, author=RequestAuthor(login=me, participant_id=part),
                           created_at=t, updated_at=t)
    with _lock:
        st = load(pid)
        if part is not None and not _may_claim(st, s.id, part, me):   # SEC-L60-04 : identité déjà prise par un autre compte
            x.author.participant_id = None
        act = [y for y in st.requests if y.session_id == s.id and y.status in ACTIVE]
        if any(y.author.login == me and y.kind == kind for y in act):
            raise WorkshopError(409, "request_already_open", kind=kind)
        if len(act) >= LIMITS["active_per_session"]:
            raise WorkshopError(409, "request_limit", max=LIMITS["active_per_session"])
        x.seq = max((y.seq for y in st.requests), default=0) + 1
        st.requests.append(x)
        _prune(st, s.id)
        save(pid, st)
    return x, st.requests


TRANSITIONS: dict[str, tuple[str, ...]] = {"acknowledge": ("open",), "done": ACTIVE, "dismiss": ACTIVE, "give_floor": ACTIVE,
                                           "pause_session": ACTIVE, "cancel": ACTIVE}


def _get(st: RequestStore, rid: str) -> ParticipantRequest:
    return find(st.requests, rid, "request_not_found")


def _check(x: ParticipantRequest, action: str) -> None:
    if x.status not in TRANSITIONS[action]:
        raise WorkshopError(409, "request_bad_transition", current=x.status, action=action)
    if action == "give_floor" and x.kind != "raise_hand":
        raise WorkshopError(409, "request_bad_transition", current=x.kind, action=action)
    if action == "pause_session" and x.kind != "pause":
        raise WorkshopError(409, "request_bad_transition", current=x.kind, action=action)


def peek(pid: str, ws: WorkshopState, rid: str, action: str) -> ParticipantRequest:
    """Checks an action without writing (``pause_session`` checks the request before touching the session)."""
    x = _get(load(pid), rid)
    _session(ws, x.session_id)
    _check(x, action)
    return x


def act(pid: str, ws: WorkshopState, rid: str, action: str) -> tuple[ParticipantRequest, list[ParticipantRequest], list[ParticipantRequest]]:
    """Scribe's actions (``acknowledge``, ``done``, ``dismiss``, ``give_floor``, ``pause_session``) and the author's
    ``cancel``. Returns (request, every request, other requests changed: the hand that loses the floor)."""
    if action == "cancel":
        _rate(pid, "cancel", LIMITS["per_minute"] * 2)
    elif action != "pause_session":   # pause de séance : déjà vérifiée par ``peek`` et la séance est enregistrée
        _rate(pid, "action", LIMITS["actions_per_minute"])
    others: list[ParticipantRequest] = []
    with _lock:
        st = load(pid)
        x = _get(st, rid)
        _session(ws, x.session_id)
        if action == "cancel" and x.author.login != user():
            raise WorkshopError(403, "request_not_author")
        _check(x, action)
        t = iso()
        if action == "acknowledge":
            x.status, x.acknowledged_at = "acknowledged", t
        elif action in ("done", "pause_session"):
            x.status, x.floor, x.closed_at = "done", False, t
        elif action == "dismiss":
            x.status, x.floor, x.closed_at = "dismissed", False, t
        elif action == "cancel":
            x.status, x.floor, x.cancelled, x.closed_at = "dismissed", False, True, t
        elif action == "give_floor":
            for y in st.requests:
                if y.session_id == x.session_id and y.floor and y.id != x.id:
                    y.floor, y.status, y.closed_at, y.updated_at, y.handled_by = False, "done", t, t, user()
                    others.append(y)
            x.status, x.floor, x.floor_at = "acknowledged", True, t
            x.acknowledged_at = x.acknowledged_at or t
        x.updated_at = t
        if action != "cancel":
            x.handled_by = user()
        save(pid, st)
    return x, st.requests, others


def public_copy(x: ParticipantRequest) -> ParticipantRequest:
    """Snapshot form: no account, no participant id, no scribe account."""
    return x.model_copy(update={"author": RequestAuthor(), "handled_by": None})


def reader_bytes(raw: bytes, me: Optional[str]) -> bytes:
    """``.krk`` export for a reader: their own requests in full; the others' authors replaced by a stable pseudonym, no
    participant id, no scribe account."""
    st = RequestStore.model_validate_json(raw)
    alias: dict[str, str] = {}
    for x in st.requests:
        if x.author.login != me:
            x.author = RequestAuthor(login=alias.setdefault(x.author.login or "", f"participant-{len(alias) + 1}"))
            x.handled_by = None
    return st.model_dump_json().encode("utf-8")
