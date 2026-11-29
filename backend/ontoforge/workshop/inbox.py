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
KINDS = ("term", "question", "vote", "reaction")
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
        if drop and x["kind"] in ("term", "question") and x["status"] != "pending":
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


def tallies(items: list[dict]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for x in items:
        if x["kind"] not in ("vote", "reaction"):
            continue
        t = out.setdefault(x["target"]["id"], {"votes": 0, "reactions": {r: 0 for r in REACTIONS}})
        if x["kind"] == "vote":
            t["votes"] += 1
        else:
            t["reactions"][x["reaction"]] += 1
    return out


def view(pid: str, recent: int = 100) -> dict:
    items = _load(pid)
    props = [x for x in items if x["kind"] in ("term", "question")]
    pending = [x for x in props if x["status"] == "pending"]
    decided = [x for x in props if x["status"] != "pending"][-recent:]
    me = user()
    mine = [x["id"] for x in items if x.get("author") == me and (x["kind"] in ("vote", "reaction") or x["status"] == "pending")]
    return {"pending": pending, "decided": decided, "tallies": tallies(items), "mine": mine, "limits": LIMITS}


def contribute(pid: str, ws: WorkshopState, body: Any) -> dict:
    from ..auth import limiter
    body = body_dict(body, {"kind", "session_id", "text", "detail", "target", "reaction", "name"})
    me = user()
    if not limiter.allow(f"workshop-inbox:{pid}:{me}", LIMITS["per_minute"]):
        raise WorkshopError(429, "contribution_rate", max=LIMITS["per_minute"])
    kind = choice(body.get("kind"), "kind", KINDS)
    sid = body.get("session_id")
    if sid is not None:
        find(ws.sessions, sid, "session_not_found")
    name = clean(body.get("name"), "name", "first_name")
    if "@" in name or re.search(r"\d{3,}", name):   # SEC-L56-06 : mêmes contrôles que les participants d'une séance
        raise WorkshopError(422, "bad_first_name")
    item: dict[str, Any] = {"id": new_id("c"), "kind": kind, "session_id": sid, "author": me, "name": name, "created_at": iso()}
    with _lock:
        items = _load(pid)
        if len(items) >= LIMITS["total"]:   # SEC-L56-02 : plafond pour tout type d'entrée (les propositions traitées partent d'abord)
            items = _prune(items, len(items) - LIMITS["total"] + 1)
            if len(items) >= LIMITS["total"]:
                raise WorkshopError(429, "contribution_queue_full", max=LIMITS["pending_per_author"])
        if kind in ("term", "question"):
            item["text"] = clean(body.get("text"), "text", "term" if kind == "term" else "question", required=True)
            item["detail"] = clean(body.get("detail"), "detail", "definition" if kind == "term" else "sample_answer")
            item["status"] = "pending"
            pending = [x for x in items if x["kind"] in ("term", "question") and x["status"] == "pending"]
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


def withdraw(pid: str, cid: str, can_moderate: bool) -> dict:
    """The author withdraws a pending proposal, a vote or a reaction; the scribe may remove any item."""
    with _lock:
        items = _load(pid)
        x = _get(items, cid)
        if not can_moderate and (x.get("author") != user() or x["status"] not in ("pending", "counted")):
            raise WorkshopError(403, "not_author")
        items = [y for y in items if y["id"] != cid]
        _save(pid, items)
    return x


def decide(pid: str, p, cid: str, accept: bool, body: Any) -> tuple[dict, Optional[Any]]:
    """Scribe only (the caller checked the pen). Accepting creates the term or question through the workshop service."""
    ws = service.state(p)
    allowed = {"reason"} | ({"term", "definition", "text", "sample_answer", "priority", "status", "synonyms"} if accept else set())
    body = body_dict(body if body is not None else {}, allowed)
    with _lock:
        items = _load(pid)
        x = _get(items, cid)
        if x["kind"] not in ("term", "question") or x["status"] != "pending":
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


def votes_for(pid: str) -> dict[str, dict]:
    return tallies(_load(pid))
