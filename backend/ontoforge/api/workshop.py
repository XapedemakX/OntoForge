"""Atelier métier (L56, CONTRACTS.md §21) : séances, glossaire, questions de compétence, points ouverts, règles, promotion, couverture.

Droits : ceux du partage (L40, table ``collab/routes.py``) : lecture pour tout membre (vue projetée comprise), écriture pour
l'éditeur et le propriétaire. En plus, toute écriture exige d'être le scribe : en-tête ``X-Workshop-Seat`` obtenu par
``POST …/workshop/scribe`` ; sinon 409 avec un code stable (``scribe_required``, ``scribe_busy``, ``scribe_lost``).
Mises à jour partielles en ``PUT`` : seuls les champs présents changent (le client réseau du front ne connaît pas PATCH).
"""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, Header, Query, Request
from fastapi.responses import JSONResponse, StreamingResponse

from ..editing import history
from ..projects import store
from ..workshop import events as bus
from ..workshop import inbox
from ..workshop import service as ws_svc
from ._common import load_project

router = APIRouter(prefix="/api", tags=["workshop"])
W = "/projects/{pid}/workshop"


def _write(pid: str, seat: Optional[str]):
    """Projet chargé en écriture, scribe vérifié (le garde L40 a déjà contrôlé le rôle, If-Match et le verrou du projet)."""
    p = load_project(pid, "write")
    ws_svc.require_scribe(pid, seat)
    return p


def _pub(pid: str, type_: str, data: Optional[dict] = None, sid: Optional[str] = None) -> None:
    bus.publish(pid, type_, data, sid)


def _coverage_changed(pid: str, p) -> None:
    _pub(pid, "coverage.changed", {"summary": ws_svc.coverage(p)["summary"]})


# ---- lecture ------------------------------------------------------------------------------------------------------------

@router.get(W)
def get_workshop(pid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return ws_svc.workshop_view(pid, load_project(pid), x_workshop_seat)


@router.get(W + "/coverage")
def get_coverage(pid: str) -> dict:
    return ws_svc.coverage(load_project(pid))


@router.get(W + "/sessions/{sid}/projection")
def get_projection(pid: str, sid: str) -> dict:
    return ws_svc.projection(load_project(pid), sid)


@router.get(W + "/events")
def get_events(pid: str, request: Request, after: Optional[str] = Query(None, max_length=40), poll: bool = Query(False),
               last_event_id: Optional[str] = Header(None, max_length=40)):
    """Flux d'événements de l'atelier. ``Accept: text/event-stream`` (EventSource) : Server-Sent Events ; sinon (ou ``poll=1``) :
    sondage court en JSON ``{events, reset, last_id, server_time, poll_ms}``. Reprise : ``Last-Event-ID`` ou ``after``."""
    from ..collab import access
    c = access.current()
    if c is None:   # SEC-L56-03 : échec fermé si le garde n'a pas posé le contexte d'accès
        raise ws_svc.WorkshopError(403, "access_context_missing")
    load_project(pid)
    cursor = last_event_id or after
    if poll or "text/event-stream" not in (request.headers.get("accept") or ""):
        return bus.poll(pid, cursor)
    ident = c.identity
    try:
        bus.acquire(pid, ident.user)
    except bus.TooManyStreams:
        secs = bus.POLL_ADVICE_MS // 1000
        err = ws_svc.WorkshopError(429, "too_many_streams", seconds=secs)
        return JSONResponse(status_code=429, content={"detail": err.detail, **err.payload, "poll_ms": bus.POLL_ADVICE_MS},
                            headers={"Retry-After": str(secs)})
    def still_allowed() -> bool:
        try:
            return store.exists(pid) and access.role_for(pid, ident) is not None
        except Exception:  # noqa: BLE001
            return False

    # X-Accel-Buffering : aucun mandataire ne doit mettre le flux en mémoire tampon ; pas de compression sur ce flux (aucune ne s'applique à /api).
    return StreamingResponse(bus.stream(pid, cursor, still_allowed, ident.user), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no", "Connection": "keep-alive"})


# ---- scribe -------------------------------------------------------------------------------------------------------------

@router.post(W + "/scribe")
def take_pen(pid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    body = ws_svc.body_dict(body if body is not None else {}, {"force"})
    force = body.get("force", False)
    if not isinstance(force, bool):
        raise ws_svc.WorkshopError(422, "bad_type", field="force", expected="booléen" if ws_svc.lang() == "fr" else "boolean")
    load_project(pid, "write")
    out = ws_svc.claim(pid, x_workshop_seat, force)
    if not out.get("renewed"):
        _pub(pid, "scribe.changed", {"login": out["scribe"]["login"], "active": True})
    return out


@router.delete(W + "/scribe")
def release_pen(pid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    load_project(pid, "write")
    ws_svc.release(pid, x_workshop_seat)
    _pub(pid, "scribe.changed", {"login": None, "active": False})
    return {"scribe": None}


# ---- séances ------------------------------------------------------------------------------------------------------------

def _session_out(s) -> dict:
    return {**s.model_dump(mode="json"), "timer": ws_svc.timer_view(s)}


@router.post(W + "/sessions", status_code=201)
def create_session(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    s = ws_svc.create_session(ws_svc.state(p), body)
    store.save(p)
    _pub(pid, "session.created", {"id": s.id, "title": s.title}, s.id)
    return _session_out(s)


@router.put(W + "/sessions/{sid}")
def update_session(pid: str, sid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    before = ws_svc.find(ws_svc.state(p).sessions, sid, "session_not_found").model_copy(deep=True)
    s = ws_svc.update_session(ws_svc.state(p), sid, body)
    store.save(p)
    timer = ws_svc.timer_view(s)
    if s.phase != before.phase:
        _pub(pid, "phase.changed", {"phase": s.phase, "previous": before.phase, "timer": timer}, sid)
    elif (s.phase_started_at, s.timers) != (before.phase_started_at, before.timers):
        _pub(pid, "timer.changed", {"timer": timer}, sid)
    if s.focus != before.focus:
        _pub(pid, "focus.changed", {"focus": s.focus.model_dump() if s.focus else None}, sid)
    if any(getattr(s, f) != getattr(before, f) for f in ("title", "objective", "scope", "out_of_scope", "date", "participants", "show_reactions")):
        _pub(pid, "session.updated", {"id": sid, "title": s.title}, sid)
    return _session_out(s)


@router.delete(W + "/sessions/{sid}")
def delete_session(pid: str, sid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    ws_svc.delete_session(ws_svc.state(p), sid)
    store.save(p)
    _pub(pid, "session.deleted", {"id": sid}, sid)
    return {"deleted": sid}


# ---- glossaire, questions, points ouverts, règles (même forme) ------------------------------------------------------

def _out(p, segment: str, x) -> dict:
    if segment == "glossary":
        return ws_svc.term_view(p, x)
    d = x.model_dump(mode="json")
    if segment == "questions":
        cov = {c["id"]: c for c in ws_svc.coverage(p)["questions"]}[x.id]
        d.update(covered=cov["covered"], level=cov["level"], terms=cov["terms"], glossary_hints=cov["glossary_hints"])
    return d


EVENT = {"glossary": "term", "questions": "question", "open-points": "open_point", "rules": "rule"}


def _brief(segment: str, x) -> dict:
    """Données d'événement : vocabulaire métier seulement (jamais d'IRI)."""
    if segment == "glossary":
        return {"id": x.id, "term": x.term, "status": x.status}
    if segment == "questions":
        return {"id": x.id, "text": x.text, "priority": x.priority}
    if segment == "open-points":
        return {"id": x.id, "text": x.text, "owner": x.owner, "status": x.status}
    return {"id": x.id, "text": x.text}


def _after_write(pid: str, p, segment: str, verb: str, data: dict) -> None:
    _pub(pid, f"{EVENT[segment]}.{verb}", data)
    if segment in ("questions", "glossary"):
        _coverage_changed(pid, p)


def _create(segment: str):
    def handler(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
        p = _write(pid, x_workshop_seat)
        x = ws_svc.COLLECTIONS[segment][2](ws_svc.state(p), body)
        store.save(p)
        _after_write(pid, p, segment, "added", _brief(segment, x))
        return _out(p, segment, x)
    return handler


def _update(segment: str):
    def handler(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
        p = _write(pid, x_workshop_seat)
        x = ws_svc.COLLECTIONS[segment][3](ws_svc.state(p), item_id, body)
        store.save(p)
        _after_write(pid, p, segment, "updated", _brief(segment, x))
        return _out(p, segment, x)
    return handler


def _delete(segment: str):
    def handler(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
        p = _write(pid, x_workshop_seat)
        ws_svc.delete_item(ws_svc.state(p), segment, item_id)
        store.save(p)
        if segment in ("glossary", "questions"):   # SEC-L56-02 : les votes et réactions d'un élément supprimé partent avec lui
            inbox.purge_target(pid, item_id)
        _after_write(pid, p, segment, "deleted", {"id": item_id})
        return {"deleted": item_id}
    return handler


for _seg in ws_svc.COLLECTIONS:
    router.add_api_route(f"{W}/{_seg}", _create(_seg), methods=["POST"], status_code=201, name=f"workshop_create_{_seg}")
    router.add_api_route(f"{W}/{_seg}/{{item_id}}", _update(_seg), methods=["PUT"], name=f"workshop_update_{_seg}")
    router.add_api_route(f"{W}/{_seg}/{{item_id}}", _delete(_seg), methods=["DELETE"], name=f"workshop_delete_{_seg}")


# ---- promotion ----------------------------------------------------------------------------------------------------------

@router.post(W + "/glossary/{item_id}/promote")
def promote(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Une promotion = une action explicite : opérations validées (tout ou rien), journal annuler / rétablir, ``dcterms:source``."""
    with history.lock():
        p = _write(pid, x_workshop_seat)
        out = ws_svc.promote(pid, p, item_id, body)
        t = out["term"]
        _pub(pid, "term.promoted", {"id": t["id"], "term": t["term"], "kind": t["promoted"]["kind"]})
        _coverage_changed(pid, p)
        h = history.status(pid)
        return {**out, "can_undo": h["can_undo"], "can_redo": h["can_redo"]}


# ---- contributions des participants (file d'attente, jamais dans le modèle) -------------------------------------------

def _vote_event(pid: str, x: dict) -> dict:
    """Événement diffusé à tous : le total des +1 seulement ; les réactions se relisent par GET, selon le rôle (D-L57-04)."""
    t = inbox.votes_for(pid, names=False).get(x["target"]["id"]) or {}
    return {"target": x["target"], "tally": {"votes": t.get("votes", 0)}}


@router.get(W + "/inbox")
def get_inbox(pid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = load_project(pid)
    # SEC-L57-01 : prénoms des votants pour le scribe seulement (lecture du bail, sans renouvellement) ; D-L57-04 : réactions de même
    scribe = ws_svc.holds_pen(pid, x_workshop_seat)
    return inbox.view(pid, names=scribe, reactions=scribe or ws_svc.reactions_public(ws_svc.state(p) if p.workshop else ws_svc.WorkshopState()))


@router.post(W + "/inbox", status_code=201)
def contribute(pid: str, body: Any = Body(...)) -> dict:
    """Tout membre du projet (lecteur compris) : proposition de terme ou de question, vote +1, réaction. Aucun scribe requis."""
    p = load_project(pid)
    x = inbox.contribute(pid, ws_svc.state(p) if p.workshop else ws_svc.WorkshopState(), body)
    if x["kind"] in ("vote", "reaction"):
        _pub(pid, "votes.changed", _vote_event(pid, x), x.get("session_id"))
    else:
        _pub(pid, "contribution.added", {"id": x["id"], "kind": x["kind"], "text": x["text"], "name": x["name"]}, x.get("session_id"))
    return x


@router.delete(W + "/inbox/{item_id}")
def withdraw(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    load_project(pid)
    # SEC-L56-05 : lecture seule du bail (pas de renouvellement hors du verrou des écritures du projet)
    x = inbox.withdraw(pid, item_id, ws_svc.holds_pen(pid, x_workshop_seat))
    if x["kind"] in ("vote", "reaction"):
        _pub(pid, "votes.changed", _vote_event(pid, x), x.get("session_id"))
    else:
        _pub(pid, "contribution.withdrawn", {"id": item_id}, x.get("session_id"))
    return {"deleted": item_id}


def _decide(pid: str, item_id: str, accept: bool, body: Any, seat: Optional[str]) -> dict:
    p = _write(pid, seat)
    x, created = inbox.decide(pid, p, item_id, accept, body)
    _pub(pid, "contribution.decided", {"id": item_id, "status": x["status"], "result_id": x.get("result_id")}, x.get("session_id"))
    if created is not None:
        seg = "glossary" if x["kind"] == "term" else "questions"
        _after_write(pid, p, seg, "added", _brief(seg, created))
    return {"contribution": x, "created": _out(p, "glossary" if x["kind"] == "term" else "questions", created) if created else None}


@router.post(W + "/inbox/{item_id}/accept")
def accept(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _decide(pid, item_id, True, body, x_workshop_seat)


@router.post(W + "/inbox/{item_id}/reject")
def reject(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _decide(pid, item_id, False, body, x_workshop_seat)
