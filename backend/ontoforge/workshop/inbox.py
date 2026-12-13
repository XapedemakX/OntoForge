"""Participant contributions (L56, « interactif et vivant »): proposals of terms and questions, +1 votes, reactions.

Stored in the annex file ``workshop-inbox.json``, never in ``project.json``: a contribution never writes the model.
Proposals wait for the scribe, who accepts (the term or question is then created through the usual workshop service)
or rejects them. Votes and reactions are counted as they come; they are shown next to the term or question.

Who may contribute: every member of the project, readers included (level ``contribute`` of ``collab/routes.py``).
Access without an account (invitation link) is designed in CONTRACTS.md §21 but not enabled: it waits for the security
review (D-L56-01).
"""
from __future__ import annotations

import json
import re
import threading
from typing import Any, Optional

from ..projects import store
from . import service
from .model import WorkshopState
from .service import WorkshopError, body_dict, choice, clean, find, iso, new_id, user

FILE = "workshop-inbox.json"
KINDS = ("term", "question", "rule", "vote", "reaction")
PROPOSALS = ("term", "question", "rule")   # L58 : un participant peut proposer une règle (elle devient une fiche incomplète)
REACTIONS = ("agree", "disagree", "unclear", "important")
TARGETS = ("term", "question")
LIMITS = {"per_minute": 30, "pending": 300, "pending_per_author": 50, "total": 3000}
_lock = threading.RLock()


def _load(pid: str) -> list[dict]:
    raw = store.read_file(pid, FILE)
    if not raw:
        return []
    try:
        d = json.loads(raw)
    except ValueError:
        return []
    return [x for x in d.get("items", []) if isinstance(x, dict) and isinstance(x.get("id"), str)] if isinstance(d, dict) else []


def _prune(items: list[dict], drop: int) -> list[dict]:
    """Drop up to ``drop`` of the oldest decided proposals (pending items, votes and reactions stay)."""
    keep = []
    for x in items:
        if drop and x["kind"] in PROPOSALS and x["status"] != "pending":
            drop -= 1
            continue
        keep.append(x)
    return keep


def purge_target(pid: str, target_id: str) -> int:
    """Votes and reactions of a deleted term or question are removed (SEC-L56-02)."""
    with _lock:
        items = _load(pid)
        keep = [x for x in items if not (x["kind"] in ("vote", "reaction") and x.get("target", {}).get("id") == target_id)]
        if len(keep) != len(items):
            _save(pid, keep)
        return len(items) - len(keep)


def _save(pid: str, items: list[dict]) -> None:
    if len(items) > LIMITS["total"]:
        items = _prune(items, len(items) - LIMITS["total"])
    store.write_file(pid, FILE, json.dumps({"items": items}, ensure_ascii=False))


def _target_exists(ws: WorkshopState, t: dict) -> bool:
    items = ws.glossary if t["kind"] == "term" else ws.questions
    return any(x.id == t["id"] for x in items)


def tallies(items: list[dict], names: bool = True) -> dict[str, dict]:
    """Totals per term or question. ``names`` (L57, D-L57-01): first names of the voters, shown on the scribe's desk only;
    the projected screen gets the totals alone (``names=False``)."""
    out: dict[str, dict] = {}
    for x in items:
        if x["kind"] not in ("vote", "reaction"):
            continue
        t = out.setdefault(x["target"]["id"], {"votes": 0, "reactions": {r: 0 for r in REACTIONS},
                                              **({"names": {"votes": [], **{r: [] for r in REACTIONS}}} if names else {})})
        key = "votes" if x["kind"] == "vote" else x["reaction"]
        if x["kind"] == "vote":
            t["votes"] += 1
        else:
            t["reactions"][x["reaction"]] += 1
        if names:   # SEC-L57-03 : le compte qui a voté figure toujours, le prénom saisi n'est qu'une indication
            nm, au = (x.get("name") or "").strip(), x.get("author") or "?"
            t["names"][key].append(f"{nm} ({au})" if nm and nm.casefold() != au.casefold() else au if not nm else nm)
    return out


def view(pid: str, recent: int = 100, names: bool = False, reactions: bool = True) -> dict:
    items = _load(pid)
    props = [x for x in items if x["kind"] in PROPOSALS]
    pending = [x for x in props if x["status"] == "pending"]
    decided = [x for x in props if x["status"] != "pending"][-recent:]
    me = user()
    mine = [x["id"] for x in items if x.get("author") == me and (x["kind"] in ("vote", "reaction") or x["status"] == "pending")]
    # L57 : les votes et réactions du compte, avec leur cible, pour que l'écran puisse les retirer (bouton +1 à bascule)
    mine_votes = [{"id": x["id"], "kind": x["kind"], "target": x["target"], **({"reaction": x["reaction"]} if x["kind"] == "reaction" else {})}
                  for x in items if x.get("author") == me and x["kind"] in ("vote", "reaction")]
    # L57 : les propositions du compte, traitées comprises, pour le suivi « Mes propositions » du participant
    my_props = [x for x in props if x.get("author") == me][-recent:]
    tl = tallies(items, names)
    if not reactions:   # D-L57-04 : totaux de réactions réservés au scribe tant que l'option de la séance est éteinte
        tl = {k: {kk: vv for kk, vv in t.items() if kk != "reactions"} for k, t in tl.items()}
    return {"pending": pending, "decided": decided, "tallies": tl, "mine": mine, "mine_votes": mine_votes,
            "my_proposals": my_props, "limits": LIMITS}


def _check_session_state(ws: WorkshopState, sid: Optional[str], target: Optional[dict], scribe: bool) -> None:
    """L60, SEC-L60-01: pause and closing apply whether or not ``session_id`` is given.

    With a session: that session. Without one: the session the target (term or question) comes from, if it still exists;
    otherwise the project as a whole: refused while a session is paused (scribe excepted), and refused when the project
    has sessions and all of them are closed."""
    if sid is not None:
        service.check_writable(find(ws.sessions, sid, "session_not_found"), scribe)
        return
    if target is not None:
        items = ws.glossary if target.get("kind") == "term" else ws.questions
        t = next((x for x in items if x.id == target.get("id")), None)
        osid = t.origin.session_id if t is not None else None
        s = next((x for x in ws.sessions if x.id == osid), None) if osid else None
        if s is not None:
            service.check_writable(s, scribe)
            return
    for s in ws.sessions:
        if s.status == "paused":
            service.check_writable(s, scribe)
    if ws.sessions and all(s.status == "closed" for s in ws.sessions):
        service.check_writable(ws.sessions[-1], scribe)


def contribute(pid: str, ws: WorkshopState, body: Any, scribe: bool = False) -> dict:
    from ..auth import limiter
    body = body_dict(body, {"kind", "session_id", "text", "detail", "target", "reaction", "name"})
    me = user()
    if not limiter.allow(f"workshop-inbox:{pid}:{me}", LIMITS["per_minute"]):
        raise WorkshopError(429, "contribution_rate", max=LIMITS["per_minute"])
    kind = choice(body.get("kind"), "kind", KINDS)
    sid = body.get("session_id")
    raw_t = body.get("target")
    _check_session_state(ws, sid, raw_t if isinstance(raw_t, dict) else None, scribe)   # L60, SEC-L60-01 : pause et clôture, séance ou non
    name = clean(body.get("name"), "name", "first_name")
    if name and not service.first_name_ok(name):   # SEC-L56-06, SEC-L57-03 : mêmes contrôles que les participants d'une séance
        raise WorkshopError(422, "bad_first_name")
    item: dict[str, Any] = {"id": new_id("c"), "kind": kind, "session_id": sid, "author": me, "name": name, "created_at": iso()}
    with _lock:
        items = _load(pid)
        if len(items) >= LIMITS["total"]:   # SEC-L56-02 : plafond pour tout type d'entrée (les propositions traitées partent d'abord)
            items = _prune(items, len(items) - LIMITS["total"] + 1)
            if len(items) >= LIMITS["total"]:
                raise WorkshopError(429, "contribution_queue_full", max=LIMITS["pending_per_author"])
        if kind in PROPOSALS:
            item["text"] = clean(body.get("text"), "text", {"term": "term", "question": "question", "rule": "rule"}[kind], required=True)
            item["detail"] = clean(body.get("detail"), "detail", {"term": "definition", "question": "sample_answer", "rule": "abstract"}[kind])
            item["status"] = "pending"
            pending = [x for x in items if x["kind"] in PROPOSALS and x["status"] == "pending"]
            if len(pending) >= LIMITS["pending"] or sum(x["author"] == me for x in pending) >= LIMITS["pending_per_author"]:
                raise WorkshopError(429, "contribution_queue_full", max=LIMITS["pending_per_author"])
        else:
            t = body_dict(body.get("target"), {"kind", "id"}) if body.get("target") is not None else None
            if t is None:
                raise WorkshopError(422, "required", field="target")
            t = {"kind": choice(t.get("kind"), "target.kind", TARGETS), "id": t.get("id")}
            if not isinstance(t["id"], str) or not _target_exists(ws, t):
                raise WorkshopError(404, "target_not_found", id=str(t["id"])[:40])
            item["target"], item["status"] = t, "counted"
            if kind == "reaction":
                item["reaction"] = choice(body.get("reaction"), "reaction", REACTIONS)
            if any(x["kind"] == kind and x.get("author") == me and x.get("target") == t and x.get("reaction") == item.get("reaction")
                   for x in items):
                raise WorkshopError(409, "already_voted")
        items.append(item)
        _save(pid, items)
    return item


def _get(items: list[dict], cid: str) -> dict:
    for x in items:
        if x["id"] == cid:
            return x
    raise WorkshopError(404, "contribution_not_found", id=str(cid)[:40])


def withdraw(pid: str, cid: str, can_moderate: bool, ws: Optional[WorkshopState] = None) -> dict:
    """The author withdraws a pending proposal, a vote or a reaction; the scribe may remove any item."""
    with _lock:
        items = _load(pid)
        x = _get(items, cid)
        if ws is not None:   # L60, SEC-L60-01 : même règle qu'à la contribution, séance ou non
            sid = x.get("session_id")
            known = sid is not None and any(y.id == sid for y in ws.sessions)
            _check_session_state(ws, sid if known else None, x.get("target"), can_moderate)
        if not can_moderate and (x.get("author") != user() or x["status"] not in ("pending", "counted")):
            raise WorkshopError(403, "not_author")
        items = [y for y in items if y["id"] != cid]
        _save(pid, items)
    return x


def decide(pid: str, p, cid: str, accept: bool, body: Any) -> tuple[dict, Optional[Any]]:
    """Scribe only (the caller checked the pen). Accepting creates the term or question through the workshop service."""
    ws = service.state(p)
    allowed = {"reason"} | ({"term", "definition", "text", "sample_answer", "priority", "status", "synonyms", "abstract"} if accept else set())
    body = body_dict(body if body is not None else {}, allowed)
    with _lock:
        items = _load(pid)
        x = _get(items, cid)
        if x["kind"] not in PROPOSALS or x["status"] != "pending":
            raise WorkshopError(409, "contribution_decided", id=cid)
        created = None
        if accept:
            org = {"session_id": x.get("session_id"), "author": x.get("name") or x.get("author") or ""}
            if org["session_id"] is not None and not any(s.id == org["session_id"] for s in ws.sessions):
                org["session_id"] = None
            if x["kind"] == "term":
                fields = {"term": body.get("term", x["text"]), "definition": body.get("definition", x.get("detail", "")), "origin": org}
                for k in ("status", "synonyms"):
                    if k in body:
                        fields[k] = body[k]
                created = service.create_term(ws, fields)
            elif x["kind"] == "rule":   # L58 : la proposition devient une fiche de règle incomplète (énoncé et résumé)
                created = service.create_rule(ws, {"text": body.get("text", x["text"]), "abstract": body.get("abstract", x.get("detail", "")),
                                                   "origin": org})
            else:
                fields = {"text": body.get("text", x["text"]), "sample_answer": body.get("sample_answer", x.get("detail", "")), "origin": org}
                if "priority" in body:
                    fields["priority"] = body["priority"]
                created = service.create_question(ws, fields)
        x.update(status="accepted" if accept else "rejected", decided_at=iso(), decided_by=user(),
                 reason=clean(body.get("reason"), "reason", "resolution"), result_id=created.id if created else None)
        store.save(p) if accept else None
        _save(pid, items)
    return x, created


def votes_for(pid: str, names: bool = True, items: Optional[list[dict]] = None) -> dict[str, dict]:
    return tallies(_load(pid) if items is None else items, names)


def pending_brief(pid: str, limit: int = 12, sid: Optional[str] = None, loaded: Optional[list[dict]] = None,
                  strict: bool = False) -> list[dict]:
    """Pending proposals for the projected screen (D-L57-01): text only, marked « pending » by the screen; no author.
    L63 (D-L63-01): ``strict``: proposals made without a session are left out."""
    ok = (sid,) if strict else (None, sid)
    items = [x for x in (_load(pid) if loaded is None else loaded) if x["kind"] in PROPOSALS and x["status"] == "pending" and (sid is None or x.get("session_id") in ok)]
    return [{"id": x["id"], "kind": x["kind"], "text": x["text"]} for x in items[-limit:]]


def input_problems(items: list[dict]) -> Optional[str]:
    """SEC-L59-10 : input bounds of the queue replayed on imported items (``.krk``): text lengths per kind, first name."""
    from .service import TEXT
    text_kind = {"term": "term", "question": "question", "rule": "rule"}
    detail_kind = {"term": "definition", "question": "sample_answer", "rule": "abstract"}
    for x in items:
        k = x.get("kind")
        if len(str(x.get("name") or "")) > TEXT["first_name"][0]:
            return "name"
        if k in text_kind:
            if len(str(x.get("text") or "")) > TEXT[text_kind[k]][0]:
                return "text"
            if len(str(x.get("detail") or "")) > TEXT[detail_kind[k]][0]:
                return "detail"
    return None
