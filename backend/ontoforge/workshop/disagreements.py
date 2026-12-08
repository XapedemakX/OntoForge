"""Disagreements reported in the Data Therapy workshop (L58, revue scout B1, CONTRACTS.md §22.1).

A disagreement heard in the room (the same word with two definitions, or two words for the same thing) is reported by the
scribe and kept in the project (``WorkshopState.disagreements``): visible to every member, in the ``.krk`` archive and in
the session report, until it is settled through ``service.resolve_disagreement`` (``disagreement_id``) or by hand.

Nothing here writes the model. The author is set by the server. A deleted term takes the open disagreements that cite it
with it; a settled disagreement stays, with its labels (``term_text``, ``other_term_text``).
"""
from __future__ import annotations

from typing import Any, Optional

from .model import Disagreement, WorkshopState
from .service import (DISAGREEMENT_KINDS, DISAGREEMENT_OUTCOMES, WorkshopError, body_dict, choice, clean, find, first_name_ok,
                      iso, new_id, user)

MAX = 300
REASON_MAX = 200
CREATE_FIELDS = {"session_id", "kind", "term_id", "other_term_id", "definition", "reason", "said_by"}
UPDATE_FIELDS = {"reason", "definition", "said_by", "status", "outcome"}


def _text(value: Any, field: str, limit: int) -> str:
    out = clean(value, field, "definition")   # control / bidi checks; the length is checked below
    if len(out) > limit:
        raise WorkshopError(422, "too_long", field=field, max=limit)
    return out


def _said_by(value: Any) -> str:
    out = clean(value, "said_by", "first_name")
    if out and not first_name_ok(out):
        raise WorkshopError(422, "bad_first_name")
    return out


def _pair(d: Disagreement) -> tuple[str, frozenset]:
    return d.kind, frozenset(x for x in (d.term_id, d.other_term_id) if x)


def brief(d: Disagreement) -> dict:
    """Event data: ids and status only (no reason, no first name, no definition)."""
    return {"id": d.id, "session_id": d.session_id, "kind": d.kind, "term_id": d.term_id, "other_term_id": d.other_term_id,
            "status": d.status, "outcome": d.outcome}


def create(ws: WorkshopState, body: Any) -> Disagreement:
    body = body_dict(body, CREATE_FIELDS)
    s = find(ws.sessions, body.get("session_id"), "session_not_found")
    from .service import check_writable
    check_writable(s, True)   # L60 : séance close en lecture seule
    kind = choice(body.get("kind"), "kind", DISAGREEMENT_KINDS)
    a = find(ws.glossary, body.get("term_id"), "term_not_found")
    oid = body.get("other_term_id")
    b = None
    if kind == "two_words":
        if oid is None or oid == a.id:
            raise WorkshopError(422, "bad_value", field="other_term_id", value=str(oid)[:40], allowed="≠ " + a.id)
        b = find(ws.glossary, oid, "term_not_found")
    elif oid is not None:
        raise WorkshopError(422, "bad_value", field="other_term_id", value=str(oid)[:40], allowed="null")
    definition = _text(body.get("definition"), "definition", 1000) if "definition" in body else ""
    if kind == "same_word" and not definition:
        raise WorkshopError(422, "required", field="definition")
    if kind == "two_words":
        definition = ""
    if len(ws.disagreements) >= MAX:
        raise WorkshopError(422, "limit_reached", max=MAX, what="désaccords")
    t = iso()
    d = Disagreement(id=new_id("d"), session_id=s.id, kind=kind, term_id=a.id, other_term_id=b.id if b else None,  # type: ignore[arg-type]
                     term_text=a.term, other_term_text=b.term if b else "", definition=definition,
                     reason=_text(body.get("reason"), "reason", REASON_MAX), said_by=_said_by(body.get("said_by")),
                     created_at=t, updated_at=t, created_by=user())
    dup = next((x for x in ws.disagreements if x.status == "open" and _pair(x) == _pair(d)), None)
    if dup is not None:
        raise WorkshopError(409, "duplicate_disagreement", id=dup.id)
    ws.disagreements.append(d)
    return d


def resolve(d: Disagreement, outcome: str, open_point_id: Optional[str] = None) -> None:
    d.status, d.outcome, d.open_point_id = "resolved", outcome, open_point_id   # type: ignore[assignment]
    d.resolved_at, d.resolved_by = iso(), user()
    d.updated_at = d.resolved_at


def _check_session(ws: WorkshopState, d: Disagreement) -> None:
    from .service import check_writable
    s = next((x for x in ws.sessions if x.id == d.session_id), None)
    if s is not None:
        check_writable(s, True)


def update(ws: WorkshopState, did: str, body: Any) -> Disagreement:
    body = body_dict(body, UPDATE_FIELDS)
    d = find(ws.disagreements, did, "disagreement_not_found")
    _check_session(ws, d)   # SEC-L60-09 : séance close en lecture seule, modification comprise
    if "reason" in body:
        d.reason = _text(body["reason"], "reason", REASON_MAX)
    if "said_by" in body:
        d.said_by = _said_by(body["said_by"])
    if "definition" in body:
        v = _text(body["definition"], "definition", 1000)
        if d.kind == "same_word" and not v:
            raise WorkshopError(422, "required", field="definition")
        if d.kind == "same_word":
            d.definition = v
    status = choice(body["status"], "status", ("open", "resolved")) if "status" in body else None
    if status == "resolved":
        resolve(d, choice(body.get("outcome"), "outcome", DISAGREEMENT_OUTCOMES), d.open_point_id)
    elif status == "open":
        if "outcome" in body and body["outcome"] is not None:
            raise WorkshopError(422, "bad_value", field="outcome", value=str(body["outcome"])[:40], allowed="null")
        if d.status != "open":
            other = next((x for x in ws.disagreements if x.id != d.id and x.status == "open" and _pair(x) == _pair(d)), None)
            if other is not None:
                raise WorkshopError(409, "duplicate_disagreement", id=other.id)
        d.status, d.outcome, d.open_point_id, d.resolved_at, d.resolved_by = "open", None, None, None, None
    elif "outcome" in body:
        raise WorkshopError(422, "required", field="status")
    d.updated_at = iso()
    return d


def delete(ws: WorkshopState, did: str) -> Disagreement:
    d = find(ws.disagreements, did, "disagreement_not_found")
    _check_session(ws, d)   # SEC-L60-09 : séance close en lecture seule, suppression comprise
    ws.disagreements = [x for x in ws.disagreements if x.id != did]
    for s in ws.sessions:
        if s.focus and s.focus.kind == "disagreement" and s.focus.id == did:
            s.focus = None
    return d


def check_against(d: Disagreement, kind: str, tid: str, other: Optional[str]) -> None:
    """``resolve_disagreement`` with ``disagreement_id``: the call must be about the reported pair."""
    if d.status != "open" or d.kind != kind or {d.term_id, d.other_term_id} - {None} != {tid, other} - {None}:
        raise WorkshopError(422, "disagreement_mismatch", id=d.id)


def drop_term(ws: WorkshopState, tid: str) -> list[str]:
    """A term disappears: open disagreements citing it go (ids returned), settled ones keep their labels."""
    gone = [d.id for d in ws.disagreements if d.status == "open" and tid in (d.term_id, d.other_term_id)]
    ws.disagreements = [d for d in ws.disagreements if d.id not in gone]
    for d in ws.disagreements:
        if d.term_id == tid:
            d.term_id = None
        if d.other_term_id == tid:
            d.other_term_id = None
    for s in ws.sessions:
        if s.focus and s.focus.kind == "disagreement" and s.focus.id in gone:
            s.focus = None
        if s.focus and s.focus.kind == "term" and s.focus.other_id == tid:
            s.focus.other_id = None
    return gone


def redirect_term(ws: WorkshopState, old: str, new: str) -> list[str]:
    """Merge: references to ``old`` now point to ``new``; an open disagreement left with one word twice goes (ids returned)."""
    for d in ws.disagreements:
        if d.term_id == old:
            d.term_id = new
        if d.other_term_id == old:
            d.other_term_id = new
    gone = [d.id for d in ws.disagreements if d.kind == "two_words" and d.term_id is not None and d.term_id == d.other_term_id
            and d.status == "open"]
    ws.disagreements = [d for d in ws.disagreements if d.id not in gone]
    for d in ws.disagreements:   # a settled pair keeps its labels; the merged word is not referenced twice
        if d.kind == "two_words" and d.term_id is not None and d.term_id == d.other_term_id:
            d.other_term_id = None
    for s in ws.sessions:
        if s.focus and s.focus.kind == "term" and s.focus.other_id == old:
            s.focus.other_id = new if s.focus.id != new else None
        if s.focus and s.focus.kind == "disagreement" and s.focus.id in gone:
            s.focus = None
    return gone


# ---- L60 (D-L60-05) : marqueur ≠ ---------------------------------------------------------------------------------------------

MAX_MARKERS = 300


EVENT_IDS = 50   # SEC-L60-07 : identifiants au plus dans l'événement ``markers.changed``


def markers_event(ms: list[dict]) -> dict:
    """Payload of ``markers.changed`` (SEC-L60-07): ids and a count, never a label; bounded whatever the project size."""
    ids = [f"{m['kind']}:{m['id']}" for m in ms]
    return {"count": len(ids), "ids": ids[:EVENT_IDS], "truncated": len(ids) > EVENT_IDS}


def markers(ws: WorkshopState, b: Any, sid: Optional[str]) -> list[dict]:
    """One marker per term and per wall card concerned by an OPEN disagreement: ``{kind: term|note|group, id, label,
    disagreement_ids, session_id}``. Ids and labels only: never a first name, a reason or an account. ``b`` (board) None:
    terms only. ``sid`` None with a board: cards of every session."""
    terms = {t.id: t for t in ws.glossary}
    by_term: dict[str, list[str]] = {}
    labels: dict[str, str] = {}
    for d in ws.disagreements:
        if d.status != "open":
            continue
        for tid, text in ((d.term_id, d.term_text), (d.other_term_id, d.other_term_text)):
            if tid:
                by_term.setdefault(tid, []).append(d.id)
                labels[tid] = terms[tid].term if tid in terms else text
    out: list[dict] = [{"kind": "term", "id": tid, "label": labels[tid], "disagreement_ids": ids, "session_id": None}
                       for tid, ids in by_term.items()]
    if b is not None and by_term:
        cards: dict[tuple[str, str], dict] = {}

        def add(kind: str, cid: str, label: str, session_id: str, dids: list[str]) -> None:
            m = cards.setdefault((kind, cid), {"kind": kind, "id": cid, "label": label, "disagreement_ids": [], "session_id": session_id})
            m["disagreement_ids"] = list(dict.fromkeys(m["disagreement_ids"] + dids))
        notes = {n.id: n for n in b.notes if n.status == "wall" and (sid is None or n.session_id == sid)}
        groups = {g.id: g for g in b.groups if sid is None or g.session_id == sid}
        for n in notes.values():
            if n.result and n.result.kind == "term" and n.result.id in by_term:
                add("note", n.id, n.text, n.session_id, by_term[n.result.id])
        for g in groups.values():
            if g.result and g.result.kind == "term" and g.result.id in by_term:
                add("group", g.id, g.name, g.session_id, by_term[g.result.id])
        for tid, dids in by_term.items():
            t = terms.get(tid)
            for src in (t.sources if t else []):
                if src.kind == "note" and src.id in notes:
                    add("note", src.id, notes[src.id].text, notes[src.id].session_id, dids)
                elif src.kind == "group" and src.id in groups:
                    add("group", src.id, groups[src.id].name, groups[src.id].session_id, dids)
        out += list(cards.values())
    return out[:MAX_MARKERS]
