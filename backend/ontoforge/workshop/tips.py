"""Facilitator tips of the Data Therapy framework, proposed by Krakie at the right time (L58, CONTRACTS.md §22.2).

The nine tooltips of the framework (passport or stamp, newcomer rule, naive question, reverse reading, magic question,
sentence test, 30-second rule for synonyms, 45-minute brain break, circles first), plus « a clarification is waiting »
(L61, a participant's request open for more than 3 minutes), worded generically (no domain or
customer vocabulary). Each tip has deterministic triggers computed from the session (phase, timer, glossary, board,
rules); no language model is involved.

Only when the BA turned on the facilitator option of the session (``Session.krakie.facilitator``) and Krakie is not
silent. A tip is advice for the scribe's desk: nothing here writes the workshop, the board or the model.

Pace (in memory, single process like presence and the scribe's pen): one new tip per ``MIN_INTERVAL_S`` per session, the
same tip not before ``COOLDOWN_S``, a dismissed tip muted until the phase changes.
"""
from __future__ import annotations

import threading
import time
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from ..core.project import Project
from . import board as bd
from . import messages, service
from .model import Session, WorkshopState
from .service import WorkshopError, body_dict, find

TIP_IDS: tuple[str, ...] = ("passport", "newcomer", "naive_question", "reverse_reading", "magic_question", "sentence_test",
                            "synonyms_30s", "brain_break", "circles_first", "clarification_waiting")
WORK_PHASES = ("discovery", "draft_modeling", "source_mapping", "rules_capture")
ALL_PHASES = ("framing",) + WORK_PHASES + ("wrap_up",)
# tip -> phases where it may be proposed, triggers (catalogue order; see ``_candidates`` for the priority)
CATALOGUE: dict[str, dict[str, tuple[str, ...]]] = {
    "passport": {"phases": ("discovery", "draft_modeling"), "triggers": ("term_granularity_open",)},
    "newcomer": {"phases": ("discovery", "draft_modeling", "rules_capture"), "triggers": ("term_without_definition", "rule_statement_long")},
    "naive_question": {"phases": WORK_PHASES + ("custom",), "triggers": ("participant_silent",)},
    "reverse_reading": {"phases": ("draft_modeling",), "triggers": ("link_to_check",)},
    "magic_question": {"phases": ("rules_capture",), "triggers": ("few_rules",)},
    "sentence_test": {"phases": ("draft_modeling",), "triggers": ("arrow_without_verb",)},
    "synonyms_30s": {"phases": ("discovery", "draft_modeling"), "triggers": ("two_words", "duplicate_terms")},
    "brain_break": {"phases": ALL_PHASES + ("custom",), "triggers": ("break_due", "phase_overrun")},
    "circles_first": {"phases": ("discovery", "draft_modeling"), "triggers": ("attributes_first",)},
    # L61 (D-L61-05) : une demande de clarification d'un participant attend depuis plus de 3 minutes
    "clarification_waiting": {"phases": ALL_PHASES + ("custom",), "triggers": ("clarification_open",)},
}
PRIORITY = ("clarification_waiting", "brain_break", "naive_question", "synonyms_30s", "sentence_test", "passport", "circles_first", "newcomer",
            "reverse_reading", "magic_question")

MIN_INTERVAL_S = 180      # one new tip per session every 3 minutes at most
COOLDOWN_S = 900          # the same tip not before 15 minutes
RATE_PER_MIN = 30         # calls per minute and per account (route)
LONG_RULE_WORDS = 30      # « newcomer » rule: a statement longer than this is hard to explain on day one
GOLDEN_RULES = 5          # playbook: capture 5 golden rules
FEW_RULES_AFTER_S = 300   # « magic question » once the phase has run for 5 minutes

TargetKind = Literal["term", "rule", "link", "participant", "session", "request"]


class Target(BaseModel):
    kind: TargetKind
    id: str


class Tip(BaseModel):
    id: str
    title: str
    ask: str
    trigger: str
    because: str
    phase: str
    targets: list[Target] = Field(default_factory=list)
    at: str


class TipsResponse(BaseModel):
    session_id: str
    phase: str
    enabled: bool
    reason: Optional[Literal["facilitator_off", "volume_silent", "interval", "none"]] = None
    tip: Optional[Tip] = None
    waiting: int = 0
    next_in_s: int = 0


class DismissResponse(BaseModel):
    session_id: str
    phase: str
    tip: str
    dismissed: bool = True


# ---- pace (in memory) ---------------------------------------------------------------------------------------------------

_lock = threading.Lock()
_pace: dict[tuple[str, str], dict[str, Any]] = {}   # (pid, sid) -> {"last": t, "shown": {tip: t}, "dismissed": {tip}, "phase": ph}
MAX_PACE = 2000


def _clock() -> float:
    return time.monotonic()


def _state(pid: str, sid: str, phase: str) -> dict[str, Any]:
    st = _pace.get((pid, sid))
    if st is None:
        if len(_pace) >= MAX_PACE:
            _pace.pop(next(iter(_pace)))
        st = _pace[(pid, sid)] = {"last": None, "shown": {}, "dismissed": set(), "phase": phase}
    if st["phase"] != phase:   # a dismissed tip comes back with the next phase
        st["dismissed"] = set()
        st["phase"] = phase
    return st


def reset() -> None:
    with _lock:
        _pace.clear()


def forget(pid: str) -> None:
    with _lock:
        for k in [k for k in _pace if k[0] == pid]:
            _pace.pop(k, None)


# ---- catalogue ----------------------------------------------------------------------------------------------------------

def _en() -> int:
    return 1 if service.lang() == "en" else 0


def _ask(tip: str) -> str:
    return messages.TIPS[tip][1][_en()]


def tip_ids(lifecycle: bool) -> tuple[str, ...]:
    """L60 (D-L60-06): with the life-cycle option off, the « passport or stamp » tip is not offered at all."""
    return TIP_IDS if lifecycle else tuple(t for t in TIP_IDS if t != "passport")


def catalogue(lifecycle: bool = False) -> list[dict]:
    """The tips, for ``GET …/workshop`` → ``framework.facilitator_tips`` (nine, eight without the passport tip when the
    life-cycle option is off). ``phases``: built-in phases, plus ``custom`` for the tips that may come out in a custom phase
    of the agenda (L60)."""
    en = _en()
    return [{"id": t, "title": messages.TIPS[t][0][en], "ask": _ask(t), "phases": list(CATALOGUE[t]["phases"]),
             "triggers": list(CATALOGUE[t]["triggers"])} for t in tip_ids(lifecycle)]


def _norm(s: str) -> str:
    from .krakie import _norm as n
    return n(s)


def _stem(s: str) -> str:
    from .krakie import _stem as st
    return st(s)


# ---- triggers -----------------------------------------------------------------------------------------------------------

def _because(code: str, **params: Any) -> str:
    tpl = messages.TIP_TRIGGERS[code][_en()]
    try:
        return tpl.format(**params)
    except (KeyError, IndexError):
        return tpl


def _candidates(pid: str, p: Project, s: Session) -> list[tuple[str, str, str, list[dict]]]:
    """(tip, trigger, because, targets) for every tip whose trigger fires now, in priority order (no side effect)."""
    ws = p.workshop or WorkshopState()
    b = bd.load(pid)
    notes = [n for n in b.notes if n.session_id == s.id and n.status == "wall"]
    links = [x for x in b.links if x.session_id == s.id]
    found: dict[str, tuple[str, str, list[dict]]] = {}

    kind = s.builtin_of() or "custom"   # L60 : phase de l'agenda -> phase intégrée, ou « custom »

    def hit(tip: str, trigger: str, targets: list[dict], **params: Any) -> None:
        if tip not in found and kind in CATALOGUE[tip]["phases"]:
            found[tip] = (trigger, _because(trigger, **params), targets[:10])

    from . import requests as rq   # L61 (D-L61-05)
    waiting = rq.waiting_clarification(pid, s.id)
    if waiting:
        hit("clarification_waiting", "clarification_open", [{"kind": "request", "id": waiting["request_id"]}], n=waiting["count"],
            min=rq.CLARIFICATION_WAIT_S // 60)

    tv = service.timer_view(s)
    cur = tv["phases"][s.phase]
    if tv["break"]["due"]:
        hit("brain_break", "break_due", [{"kind": "session", "id": s.id}], every=tv["break"]["every_min"])
    elif tv["running"] and cur["remaining_s"] < 0:
        hit("brain_break", "phase_overrun", [{"kind": "session", "id": s.id}], min=(-cur["remaining_s"]) // 60 + 1)

    said = {_norm(n.author.name) for n in notes if n.author.kind == "human" and n.phase == s.phase and n.author.name}
    silent = [x for x in s.participants if x.framework_role != "facilitator" and _norm(x.first_name) not in said]
    if said and silent:
        hit("naive_question", "participant_silent", [{"kind": "participant", "id": silent[0].id}], name=silent[0].first_name)

    names = {_stem(t.term): t for t in ws.glossary}
    for t in ws.glossary:
        for syn in t.synonyms:
            o = names.get(_stem(syn))
            if o is not None and o.id != t.id:
                hit("synonyms_30s", "two_words", [{"kind": "term", "id": t.id}, {"kind": "term", "id": o.id}], a=t.term, b=o.term)
    seen: dict[str, Any] = {}
    for t in ws.glossary:
        k = _stem(t.term)
        if k in seen:
            hit("synonyms_30s", "duplicate_terms", [{"kind": "term", "id": seen[k].id}, {"kind": "term", "id": t.id}], a=seen[k].term, b=t.term)
        seen.setdefault(k, t)

    unnamed = [x for x in links if not x.label.strip()]
    if unnamed:
        hit("sentence_test", "arrow_without_verb", [{"kind": "link", "id": x.id} for x in unnamed], n=len(unnamed))

    open_g = [t for t in ws.glossary if not (t.granularity and t.granularity.decision)]
    if open_g and s.lifecycle_enabled:   # L60 (D-L60-06) : pas de « passeport ou tampon » option éteinte
        hit("passport", "term_granularity_open", [{"kind": "term", "id": t.id} for t in open_g], term=open_g[0].term, n=len(open_g))

    decided = [t.granularity.decision for t in ws.glossary if t.granularity and t.granularity.decision]
    attrs, concepts = decided.count("attribute"), decided.count("concept")
    if attrs >= 2 and attrs > concepts:
        hit("circles_first", "attributes_first", [{"kind": "term", "id": t.id} for t in ws.glossary
                                                   if t.granularity and t.granularity.decision == "attribute"], attrs=attrs, concepts=concepts)

    if kind == "rules_capture":
        long_ = [r for r in ws.rules if len(r.text.split()) > LONG_RULE_WORDS]
        if long_:
            hit("newcomer", "rule_statement_long", [{"kind": "rule", "id": r.id} for r in long_], n=len(long_), words=LONG_RULE_WORDS)
    else:
        undefined = [t for t in ws.glossary if not t.definition.strip()]
        if undefined:
            hit("newcomer", "term_without_definition", [{"kind": "term", "id": t.id} for t in undefined], term=undefined[0].term, n=len(undefined))

    named = sorted((x for x in links if x.label.strip()), key=lambda x: x.created_at)
    if named:
        hit("reverse_reading", "link_to_check", [{"kind": "link", "id": named[-1].id}], label=named[-1].label)

    if kind == "rules_capture" and cur["elapsed_s"] >= FEW_RULES_AFTER_S:
        mine = [r for r in ws.rules if r.origin.session_id == s.id]
        if len(mine) < GOLDEN_RULES:
            hit("magic_question", "few_rules", [{"kind": "session", "id": s.id}], n=len(mine), goal=GOLDEN_RULES)

    return [(t, *found[t]) for t in PRIORITY if t in found]


# ---- routes -------------------------------------------------------------------------------------------------------------

def _rate(pid: str) -> None:
    from ..auth import limiter
    if not limiter.allow(f"workshop-tips:{pid}:{service.user()}", RATE_PER_MIN):
        raise WorkshopError(429, "tips_rate", max=RATE_PER_MIN)


def _tip(tip: str, trigger: str, because: str, targets: list[dict], phase: str) -> Tip:
    en = _en()
    return Tip(id=tip, title=messages.TIPS[tip][0][en], ask=_ask(tip), trigger=trigger, because=because,
               phase=phase, targets=[Target(**x) for x in targets], at=service.iso())


def propose(pid: str, p: Project, body: Any) -> TipsResponse:
    """At most one new tip for the session, if the facilitator option is on and the pace allows it."""
    body = body_dict(body if body is not None else {}, {"session_id"})
    _rate(pid)
    ws = p.workshop or WorkshopState()
    s = find(ws.sessions, body.get("session_id"), "session_not_found")
    out = TipsResponse(session_id=s.id, phase=s.phase, enabled=False)
    if not s.krakie.facilitator:
        out.reason = "facilitator_off"
        return out
    if s.krakie.volume == "silent":
        out.reason = "volume_silent"
        return out
    out.enabled = True
    cands = _candidates(pid, p, s)
    now = _clock()
    with _lock:
        st = _state(pid, s.id, s.phase)
        ready = [c for c in cands if c[0] not in st["dismissed"] and now - st["shown"].get(c[0], -COOLDOWN_S - 1) >= COOLDOWN_S]
        wait = 0 if st["last"] is None else max(0, int(MIN_INTERVAL_S - (now - st["last"]) + 0.999))
        if not ready:
            out.reason = "none"
            out.next_in_s = wait
            return out
        if wait > 0:
            out.reason, out.waiting, out.next_in_s = "interval", len(ready), wait
            return out
        tip, trigger, because, targets = ready[0]
        st["last"] = now
        st["shown"][tip] = now
    out.tip = _tip(tip, trigger, because, targets, s.phase)
    out.waiting = len(ready) - 1
    out.next_in_s = MIN_INTERVAL_S
    return out


def dismiss(pid: str, p: Project, tip_id: str, body: Any) -> DismissResponse:
    body = body_dict(body if body is not None else {}, {"session_id"})
    _rate(pid)
    ws = p.workshop or WorkshopState()
    s = find(ws.sessions, body.get("session_id"), "session_not_found")
    if tip_id not in TIP_IDS:
        raise WorkshopError(404, "tip_not_found", id=tip_id[:40])
    with _lock:
        _state(pid, s.id, s.phase)["dismissed"].add(tip_id)
    return DismissResponse(session_id=s.id, phase=s.phase, tip=tip_id)
