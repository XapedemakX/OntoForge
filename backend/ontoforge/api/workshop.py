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
from ..workshop import board
from ..workshop import disagreements as dz
from ..workshop import events as bus
from ..workshop import handover
from ..workshop import krakie
from ..workshop import krakie_ai
from ..workshop import tips
from ..workshop import inbox
from ..workshop import rulecard
from ..workshop import service as ws_svc
from ..workshop import snapshots as snaps
from ..workshop import requests as rq
from ._common import load_project, load_shared   # L62 : load_shared = lecture seule, instance partagée

router = APIRouter(prefix="/api", tags=["workshop"])
W = "/projects/{pid}/workshop"


def _write(pid: str, seat: Optional[str]):
    """Projet chargé en écriture, scribe vérifié (le garde L40 a déjà contrôlé le rôle, If-Match et le verrou du projet)."""
    p = load_project(pid, "write")
    ws_svc.require_scribe(pid, seat)
    return p


def _scribe_light(pid: str, seat: Optional[str]):
    """L58 (§22.2) : routes classées « contribute » au garde (pas de verrou d'écriture ni d'If-Match : rien dans project.json).
    Exige quand même le rôle éditeur ou propriétaire, puis la main du scribe."""
    from ..collab import access
    c = access.current()
    if c is not None:
        access.require(pid, "write", c.identity, check_rev=False)
    p = load_shared(pid)
    ws_svc.require_scribe(pid, seat)
    return p


def _pub(pid: str, type_: str, data: Optional[dict] = None, sid: Optional[str] = None) -> None:
    bus.publish(pid, type_, data, sid)


def _coverage_changed(pid: str, p) -> None:
    _pub(pid, "coverage.changed", {"summary": ws_svc.coverage(p)["summary"]})


# ---- lecture ------------------------------------------------------------------------------------------------------------

@router.get(W)
def get_workshop(pid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return ws_svc.workshop_view(pid, load_shared(pid), x_workshop_seat)


@router.get(W + "/coverage")
def get_coverage(pid: str) -> dict:
    return ws_svc.coverage(load_shared(pid))


@router.get(W + "/sessions/{sid}/projection")
def get_projection(pid: str, sid: str) -> dict:
    return ws_svc.projection(load_shared(pid), sid)


@router.get(W + "/events")
def get_events(pid: str, request: Request, after: Optional[str] = Query(None, max_length=40), poll: bool = Query(False),
               last_event_id: Optional[str] = Header(None, max_length=40)):
    """Flux d'événements de l'atelier. ``Accept: text/event-stream`` (EventSource) : Server-Sent Events ; sinon (ou ``poll=1``) :
    sondage court en JSON ``{events, reset, last_id, server_time, poll_ms}``. Reprise : ``Last-Event-ID`` ou ``after``."""
    from ..collab import access
    c = access.current()
    if c is None:   # SEC-L56-03 : échec fermé si le garde n'a pas posé le contexte d'accès
        raise ws_svc.WorkshopError(403, "access_context_missing")
    load_shared(pid)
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
    if out.get("forced"):   # L63 (D-L63-02) : « main reprise par … » (comptes seulement ; l'écran projeté ne l'affiche pas)
        _pub(pid, "scribe.taken_over", {"login": out["scribe"]["login"], "previous": out["took_from"], "at": out["scribe"]["since"]})
    return out


@router.delete(W + "/scribe")
def release_pen(pid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    load_project(pid, "write")
    ws_svc.release(pid, x_workshop_seat)
    _pub(pid, "scribe.changed", {"login": None, "active": False})
    return {"scribe": None}


# ---- séances ------------------------------------------------------------------------------------------------------------

def _session_out(s) -> dict:
    return ws_svc.session_out(s)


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
    if any(getattr(s, f) != getattr(before, f) for f in ("title", "objective", "scope", "out_of_scope", "date", "participants", "show_reactions",
                                                         "dots_per_person", "krakie", "agenda", "lifecycle_enabled", "strict_scope")):
        _pub(pid, "session.updated", {"id": sid, "title": s.title, "lifecycle_enabled": s.lifecycle_enabled, "strict_scope": s.strict_scope,
                                      **({"agenda": True} if s.agenda != before.agenda else {})}, sid)
    if s.strict_scope != before.strict_scope:   # L63 (D-L63-01) : changement de portée tracé avec le compte
        from ..collab import access
        access.log(pid, ws_svc.user(), "workshop_scope", session_id=sid, strict_scope=s.strict_scope)
    return _session_out(s)


@router.post(W + "/sessions/{sid}/attach-orphans")
def attach_orphans(pid: str, sid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """L63 (D-L63-01) : rattache à la séance les éléments sans séance d'origine (tous, ou ``ids``), pour qu'une séance stricte
    les montre. Geste explicite du scribe ; nombres seulement dans l'événement."""
    from ..collab import access
    p = _write(pid, x_workshop_seat)
    out = ws_svc.attach_orphans(ws_svc.state(p), sid, body)
    if out["count"]:
        store.save(p)
        access.log(pid, ws_svc.user(), "workshop_attach", session_id=sid, count=out["count"])
        _pub(pid, "items.attached", {"session_id": sid, "count": out["count"],
                                     "kinds": {k: len(v) for k, v in out["attached"].items()}}, sid)
    return out


@router.delete(W + "/sessions/{sid}")
def delete_session(pid: str, sid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    ws_svc.delete_session(ws_svc.state(p), sid)
    store.save(p)
    board.purge_session(pid, sid)   # L58 : le tableau de la séance part avec elle (les termes nés du tableau restent)
    snaps.purge_session(pid, sid)   # L60 : ses instantanés aussi
    rq.purge_session(pid, sid)   # L61 : ses demandes aussi
    _pub(pid, "session.deleted", {"id": sid}, sid)
    return {"deleted": sid}


# ---- glossaire, questions, points ouverts, règles (même forme) ------------------------------------------------------

def _out(p, segment: str, x) -> dict:
    if segment == "glossary":
        return ws_svc.term_view(p, x)
    if segment == "rules":   # L58 : fiche de règle avec complétude et « Data Gap » calculés
        return ws_svc.rule_view(ws_svc.state(p), x)
    if segment == "data-sources":   # L58 : ligne de la matrice des sources, colonnes manquantes
        return ws_svc.data_source_view(ws_svc.state(p), x)
    d = x.model_dump(mode="json")
    if segment == "questions":
        cov = {c["id"]: c for c in ws_svc.coverage(p)["questions"]}[x.id]
        d.update(covered=cov["covered"], level=cov["level"], terms=cov["terms"], glossary_hints=cov["glossary_hints"])
    return d


EVENT = {"glossary": "term", "questions": "question", "open-points": "open_point", "rules": "rule", "data-sources": "data_source"}


def _brief(segment: str, x, p=None) -> dict:
    """Données d'événement : vocabulaire métier seulement (jamais d'IRI)."""
    if segment == "glossary":
        return {"id": x.id, "term": x.term, "status": x.status}
    if segment == "questions":
        return {"id": x.id, "text": x.text, "priority": x.priority}
    if segment == "open-points":
        return {"id": x.id, "text": x.text, "owner": x.owner, "status": x.status}
    if segment == "data-sources":   # L58 : ligne de la matrice ; ni responsable ni consignes de sécurité dans le flux
        return {"id": x.id, "concept": x.concept, "term_id": x.term_id, "system": x.system, "pivot_id": x.pivot_id,
                "classification": x.classification}
    if segment == "rules":   # L58 : fiche de règle (identifiant, complétude, sévérité, Data Gap) ; jamais de prénom ni de compte
        return {"id": x.id, "code": x.code, "text": x.text, "severity": x.severity, "completeness": rulecard.completeness(x)["status"],
                "data_gap": rulecard.data_gap(ws_svc.state(p), x) if p is not None else None}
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
        _after_write(pid, p, segment, "added", _brief(segment, x, p))
        return _out(p, segment, x)
    return handler


def _update(segment: str):
    def handler(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
        p = _write(pid, x_workshop_seat)
        x = ws_svc.COLLECTIONS[segment][3](ws_svc.state(p), item_id, body)
        store.save(p)
        _after_write(pid, p, segment, "updated", _brief(segment, x, p))
        return _out(p, segment, x)
    return handler


def _dz_ids(p) -> set[str]:
    return {d.id for d in (p.workshop.disagreements if p.workshop else [])}


def _dz_cascade(pid: str, gone: Any) -> None:
    for did in sorted(gone):
        _pub(pid, "disagreement.deleted", {"id": did, "cascade": True})


def _markers_changed(pid: str, p) -> list:
    """L60 (D-L60-05) : les marqueurs ≠ ont changé. SEC-L60-07 : événement allégé, sans libellé (l'écran relit la vue) ; au
    plus ``dz.EVENT_IDS`` identifiants ``kind:id``, ``count`` le total, ``truncated`` s'il en manque. L63 (D-L63-03) : renvoie
    les marqueurs des termes du projet (forme de ``GET …/workshop`` → ``disagreement_markers``) pour la réponse du scribe."""
    _pub(pid, "markers.changed", dz.markers_event(dz.markers(_ws(p), board.load(pid), None)))
    return dz.markers(_ws(p), None, None)


def _delete(segment: str):
    def handler(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
        p = _write(pid, x_workshop_seat)
        before = _dz_ids(p)
        ws_svc.delete_item(ws_svc.state(p), segment, item_id)
        store.save(p)
        _dz_cascade(pid, before - _dz_ids(p))   # L58 (B1) : désaccords ouverts emportés avec le terme
        if before - _dz_ids(p):
            _markers_changed(pid, p)
        if segment in ("glossary", "questions"):   # SEC-L56-02 : les votes et réactions d'un élément supprimé partent avec lui
            inbox.purge_target(pid, item_id)
        _after_write(pid, p, segment, "deleted", {"id": item_id})
        return {"deleted": item_id}
    return handler


for _seg in ws_svc.COLLECTIONS:
    router.add_api_route(f"{W}/{_seg}", _create(_seg), methods=["POST"], status_code=201, name=f"workshop_create_{_seg}")
    router.add_api_route(f"{W}/{_seg}/{{item_id}}", _update(_seg), methods=["PUT"], name=f"workshop_update_{_seg}")
    router.add_api_route(f"{W}/{_seg}/{{item_id}}", _delete(_seg), methods=["DELETE"], name=f"workshop_delete_{_seg}")


# ---- fiche de règle (L58, Rule Capture Sheet, CONTRACTS §22.1) ---------------------------------------------------------

@router.post(W + "/rules/validate")
def validate_rule(pid: str, body: Any = Body(...), rule_id: Optional[str] = Query(None, max_length=40)) -> dict:
    """Contrôle une fiche sans l'enregistrer (nouvelle fiche, ou modifications de ``rule_id``) : mêmes contrôles que l'écriture,
    puis complétude et Data Gap. Lecture seule : ouvert à tout membre, aucun scribe requis."""
    p = load_project(pid)
    return ws_svc.validate_rule(_ws(p), body, rule_id)


@router.post(W + "/rules/{item_id}/terms")
def link_rule_term(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Rattache un terme du glossaire à la fiche (``{term_id}``) ; sans effet s'il l'est déjà."""
    p = _write(pid, x_workshop_seat)
    x = ws_svc.link_rule_term(ws_svc.state(p), item_id, body)
    store.save(p)
    _after_write(pid, p, "rules", "updated", _brief("rules", x, p))
    return _out(p, "rules", x)


@router.delete(W + "/rules/{item_id}/terms/{term_id}")
def unlink_rule_term(pid: str, item_id: str, term_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    x = ws_svc.unlink_rule_term(ws_svc.state(p), item_id, term_id)
    store.save(p)
    _after_write(pid, p, "rules", "updated", _brief("rules", x, p))
    return _out(p, "rules", x)


# Export (lecture, tout membre) : RuleCard JSON et brouillon SHACL / SPARQL « à relire ». Aucune de ces routes n'écrit le projet :
# appliquer un brouillon reste une action de l'architecte, par le circuit habituel (éditeur de formes, editing.ops.apply_ops).

@router.get(W + "/rules/rulecards")
def get_rulecards(pid: str) -> dict:
    p = load_project(pid)
    return rulecard.cards(_ws(p), ws_svc.iso())


@router.get(W + "/rules/drafts")
def get_rule_drafts(pid: str) -> dict:
    """Brouillons de toutes les fiches dont la logique est complète ; les autres sont listées dans ``skipped``."""
    p = load_project(pid)
    ws = _ws(p)
    drafts, skipped = [], []
    for r in ws.rules:
        try:
            drafts.append(rulecard.draft(ws, p.onto, r))
        except ws_svc.WorkshopError as e:
            skipped.append({"id": r.id, "rule_id": r.code or r.id, "missing": e.payload.get("missing", [])})
    return {"status": "to_review", "applied": False, "drafts": drafts, "skipped": skipped}


@router.get(W + "/rules/{item_id}/rulecard")
def get_rulecard(pid: str, item_id: str) -> dict:
    p = load_project(pid)
    ws = _ws(p)
    return rulecard.card(ws, ws_svc.find(ws.rules, item_id, "rule_not_found"))


@router.get(W + "/rules/{item_id}/draft")
def get_rule_draft(pid: str, item_id: str) -> dict:
    p = load_project(pid)
    ws = _ws(p)
    return rulecard.draft(ws, p.onto, ws_svc.find(ws.rules, item_id, "rule_not_found"))


# ---- matrice des sources et désaccords (L58) -------------------------------------------------------------------------

@router.get(W + "/data-sources/matrix")
def get_source_matrix(pid: str) -> dict:
    """Livrable de la phase 3 : une ligne par concept avec ses sources, lignes sans terme, règles en « Data Gap »."""
    return ws_svc.source_matrix(load_project(pid))


@router.post(W + "/glossary/{item_id}/disagreement")
def resolve_disagreement(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Désaccord tranché par le scribe : deux choses (``keep_both``), un seul sens (``merge``) ou point ouvert (``open_point``)."""
    p = _write(pid, x_workshop_seat)
    out = ws_svc.resolve_disagreement(p, item_id, body)
    store.save(p)
    if out["disagreement"] is not None:
        d = out["disagreement"]
        _pub(pid, "disagreement.updated", dz.brief(d), d.session_id)
    _dz_cascade(pid, out["dropped_disagreements"])
    markers = None
    if out["disagreement"] is not None or out["dropped_disagreements"]:
        markers = _markers_changed(pid, p)
    if out["deleted"]:
        inbox.purge_target(pid, out["deleted"])
        _after_write(pid, p, "glossary", "deleted", {"id": out["deleted"]})
    for t in (out["term"], out["other"]):
        if t is not None:
            _after_write(pid, p, "glossary", "updated", _brief("glossary", t, p))
    if out["created"] is not None:
        _after_write(pid, p, "glossary", "added", _brief("glossary", out["created"], p))
    if out["open_point"] is not None:
        _after_write(pid, p, "open-points", "added", _brief("open-points", out["open_point"], p))
    return {"kind": out["kind"], "outcome": out["outcome"], "term": _out(p, "glossary", out["term"]),
            "other": _out(p, "glossary", out["other"]) if out["other"] else None,
            "created": _out(p, "glossary", out["created"]) if out["created"] else None, "deleted": out["deleted"],
            "open_point": _out(p, "open-points", out["open_point"]) if out["open_point"] else None,
            "disagreement": out["disagreement"].model_dump(mode="json") if out["disagreement"] is not None else None,
            "markers": markers if markers is not None else dz.markers(_ws(p), None, None)}   # L63 (D-L63-03)


# ---- désaccords signalés (L58, revue scout B1, CONTRACTS §22.1) -----------------------------------------------------------

@router.get(W + "/disagreements")
def list_disagreements(pid: str) -> dict:
    p = load_shared(pid)
    return {"disagreements": [d.model_dump(mode="json") for d in (p.workshop.disagreements if p.workshop else [])]}


@router.post(W + "/disagreements", status_code=201)
def create_disagreement(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Le scribe enregistre un désaccord entendu (même mot, deux définitions ; deux mots, une chose). Auteur posé par le serveur."""
    p = _write(pid, x_workshop_seat)
    d = dz.create(ws_svc.state(p), body)
    store.save(p)
    _pub(pid, "disagreement.added", dz.brief(d), d.session_id)
    return {**d.model_dump(mode="json"), "markers": _markers_changed(pid, p)}   # L63 (D-L63-03) : marqueurs ≠ à jour


@router.put(W + "/disagreements/{item_id}")
def update_disagreement(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    d = dz.update(ws_svc.state(p), item_id, body)
    store.save(p)
    _pub(pid, "disagreement.updated", dz.brief(d), d.session_id)
    return {**d.model_dump(mode="json"), "markers": _markers_changed(pid, p)}   # L63 (D-L63-03) : marqueurs ≠ à jour


@router.delete(W + "/disagreements/{item_id}")
def delete_disagreement(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    d = dz.delete(ws_svc.state(p), item_id)
    store.save(p)
    _pub(pid, "disagreement.deleted", {"id": item_id}, d.session_id)
    return {"deleted": item_id, "markers": _markers_changed(pid, p)}   # L63 (D-L63-03)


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
    p = load_shared(pid)
    # SEC-L57-01 : prénoms des votants pour le scribe seulement (lecture du bail, sans renouvellement) ; D-L57-04 : réactions de même
    scribe = ws_svc.holds_pen(pid, x_workshop_seat)
    return inbox.view(pid, names=scribe, reactions=scribe or ws_svc.reactions_public(ws_svc.state(p) if p.workshop else ws_svc.WorkshopState()))


@router.post(W + "/inbox", status_code=201)
def contribute(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Tout membre du projet (lecteur compris) : proposition de terme ou de question, vote +1, réaction. Aucun scribe requis."""
    p = load_shared(pid)
    x = inbox.contribute(pid, ws_svc.state(p) if p.workshop else ws_svc.WorkshopState(), body, ws_svc.holds_pen(pid, x_workshop_seat))
    if x["kind"] in ("vote", "reaction"):
        _pub(pid, "votes.changed", _vote_event(pid, x), x.get("session_id"))
    else:
        # SEC-L59-06 : jamais de prénom dans le flux ; le scribe le lit dans la file (GET …/inbox)
        _pub(pid, "contribution.added", {"id": x["id"], "kind": x["kind"], "text": x["text"]}, x.get("session_id"))
    return x


@router.delete(W + "/inbox/{item_id}")
def withdraw(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = load_shared(pid)
    # SEC-L56-05 : lecture seule du bail (pas de renouvellement hors du verrou des écritures du projet)
    x = inbox.withdraw(pid, item_id, ws_svc.holds_pen(pid, x_workshop_seat), _ws(p))
    if x["kind"] in ("vote", "reaction"):
        _pub(pid, "votes.changed", _vote_event(pid, x), x.get("session_id"))
    else:
        _pub(pid, "contribution.withdrawn", {"id": item_id}, x.get("session_id"))
    return {"deleted": item_id}


def _decide(pid: str, item_id: str, accept: bool, body: Any, seat: Optional[str]) -> dict:
    p = _write(pid, seat)
    x, created = inbox.decide(pid, p, item_id, accept, body)
    _pub(pid, "contribution.decided", {"id": item_id, "status": x["status"], "result_id": x.get("result_id")}, x.get("session_id"))
    seg = {"term": "glossary", "question": "questions", "rule": "rules"}[x["kind"]]
    if created is not None:
        _after_write(pid, p, seg, "added", _brief(seg, created, p))
    return {"contribution": x, "created": _out(p, seg, created) if created else None}


@router.post(W + "/inbox/{item_id}/accept")
def accept(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _decide(pid, item_id, True, body, x_workshop_seat)


@router.post(W + "/inbox/{item_id}/reject")
def reject(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _decide(pid, item_id, False, body, x_workshop_seat)


# ---- tableau blanc (L58, CONTRACTS §22 ; fichier annexe, jamais project.json) -------------------------------------------

def _ws(p):
    return ws_svc.state(p) if p.workshop else ws_svc.WorkshopState()


@router.get(W + "/board")
def get_board(pid: str, session_id: str = Query(..., max_length=40), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Tableau d'une séance ; le bac des post-it de Krakie en attente n'est montré qu'au scribe (D-L58-01)."""
    p = load_shared(pid)
    return board.view(pid, _ws(p), session_id, ws_svc.holds_pen(pid, x_workshop_seat))


@router.get(W + "/board/timeline")
def get_timeline(pid: str, session_id: str = Query(..., max_length=40)) -> dict:
    """Frise d'événements : post-it « événement » dans l'ordre, choses qui en ressortent, absentes du glossaire signalées."""
    p = load_shared(pid)
    return board.timeline(pid, _ws(p), session_id)


@router.post(W + "/board/notes", status_code=201)
def add_note(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Tout membre : un post-it humain va directement au mur (D-L58-01). L'auteur est posé par le serveur."""
    p = load_shared(pid)
    n = board.add_note(pid, _ws(p), body, scribe=ws_svc.holds_pen(pid, x_workshop_seat))
    _pub(pid, "note.added", board.brief(n), n.session_id)
    return n.model_dump(mode="json")


@router.put(W + "/board/notes/{item_id}")
def update_note(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = load_shared(pid)
    n = board.update_note(pid, _ws(p), item_id, body, ws_svc.holds_pen(pid, x_workshop_seat))
    if n.status == "wall":
        _pub(pid, "note.updated", board.brief(n), n.session_id)
    return n.model_dump(mode="json")


@router.delete(W + "/board/notes/{item_id}")
def delete_note(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = load_shared(pid)
    gone: list[str] = []
    n = board.delete_note(pid, item_id, ws_svc.holds_pen(pid, x_workshop_seat), gone, _ws(p))
    _pub(pid, "note.deleted", {"id": item_id}, n.session_id)
    _cascade_events(pid, gone, n.session_id)
    return {"deleted": item_id}


def _decide_note(pid: str, item_id: str, accept: bool, body: Any, seat: Optional[str]) -> dict:
    p = _write(pid, seat)
    n = board.decide_note(pid, item_id, accept, body, _ws(p))
    _pub(pid, "note.decided", {"id": n.id, "status": n.status}, n.session_id)
    if accept:
        _pub(pid, "note.added", board.brief(n), n.session_id)
    return n.model_dump(mode="json")


@router.post(W + "/board/notes/{item_id}/accept")
def accept_note(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _decide_note(pid, item_id, True, body, x_workshop_seat)


@router.post(W + "/board/notes/{item_id}/reject")
def reject_note(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _decide_note(pid, item_id, False, body, x_workshop_seat)


@router.post(W + "/board/groups", status_code=201)
def add_group(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    g = board.add_group(pid, ws_svc.state(p), body)
    _pub(pid, "group.added", {"id": g.id, "name": g.name, "x": g.x, "y": g.y}, g.session_id)
    return g.model_dump(mode="json")


@router.put(W + "/board/groups/{item_id}")
def update_group(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    g = board.update_group(pid, item_id, body, _ws(p))
    _pub(pid, "group.updated", {"id": g.id, "name": g.name, "x": g.x, "y": g.y}, g.session_id)
    return g.model_dump(mode="json")


@router.delete(W + "/board/groups/{item_id}")
def delete_group(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    gone: list[str] = []
    g = board.delete_group(pid, item_id, gone, _ws(p))
    _pub(pid, "group.deleted", {"id": item_id}, g.session_id)
    _cascade_events(pid, gone, g.session_id)
    return {"deleted": item_id}


def _cascade_events(pid: str, gone: list[str], sid: str) -> None:
    for lid in gone:
        _pub(pid, "link.deleted", {"id": lid, "cascade": True}, sid)


@router.post(W + "/board/links", status_code=201)
def add_link(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Tout membre (comme un post-it) : flèche nommée entre deux cartes du mur, post-it ou groupe. Auteur posé par le serveur."""
    p = load_shared(pid)
    ln = board.add_link(pid, _ws(p), body, ws_svc.holds_pen(pid, x_workshop_seat))
    _pub(pid, "link.added", board.link_brief(ln), ln.session_id)
    return ln.model_dump(mode="json")


@router.put(W + "/board/links/{item_id}")
def update_link(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Renommer (``label``) ou inverser (``reverse``) : l'auteur du lien ou le scribe."""
    p = load_shared(pid)
    ln = board.update_link(pid, item_id, body, ws_svc.holds_pen(pid, x_workshop_seat), _ws(p))
    _pub(pid, "link.updated", board.link_brief(ln), ln.session_id)
    return ln.model_dump(mode="json")


@router.delete(W + "/board/links/{item_id}")
def delete_link(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = load_shared(pid)
    ln = board.delete_link(pid, item_id, ws_svc.holds_pen(pid, x_workshop_seat), _ws(p))
    _pub(pid, "link.deleted", {"id": item_id}, ln.session_id)
    return {"deleted": item_id}


def _dots_event(pid: str, p, sid: str) -> None:
    s = next((x for x in _ws(p).sessions if x.id == sid), None)
    if s is not None:
        _pub(pid, "dots.changed", {"phase": s.phase, "tallies": board.dot_tallies(board.load(pid), sid, s.phase)}, sid)


@router.post(W + "/board/dots", status_code=201)
def add_dot(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Tout membre : une gommette dans la phase en cours, au plus ``dots_per_person`` par personne et par phase."""
    p = load_shared(pid)
    d = board.add_dot(pid, _ws(p), body, ws_svc.holds_pen(pid, x_workshop_seat))
    _dots_event(pid, p, d.session_id)
    return d.model_dump(mode="json")


@router.delete(W + "/board/dots/{item_id}")
def delete_dot(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = load_shared(pid)
    d = board.delete_dot(pid, item_id, ws_svc.holds_pen(pid, x_workshop_seat), _ws(p))
    _dots_event(pid, p, d.session_id)
    return {"deleted": item_id}


# ---- passage au modèle (L58, CONTRACTS §22) : toujours une action explicite du scribe ----------------------------------

@router.post(W + "/board/groups/{item_id}/to-term")
def group_to_term(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    out = handover.group_to_term(pid, p, item_id, body)
    t = out["term"]
    _after_write(pid, p, "glossary", "added", {"id": t["id"], "term": t["term"], "status": t["status"]})
    _pub(pid, "group.updated", {"id": item_id, "term_id": t["id"]}, out["group"]["session_id"])
    return out


def _promoted_events(pid: str, p, t: dict) -> None:
    _pub(pid, "term.promoted", {"id": t["id"], "term": t["term"], "kind": t["promoted"]["kind"]})
    _coverage_changed(pid, p)


@router.post(W + "/board/links/{item_id}/to-relation")
def link_to_relation(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Trait → relation candidate ; ``promote: true`` la promeut en propriété d'objet (apply_ops, annuler / rétablir)."""
    with history.lock():
        p = _write(pid, x_workshop_seat)
        out = handover.link_to_relation(pid, p, item_id, body)
        t = out["term"]
        _after_write(pid, p, "glossary", "added", {"id": t["id"], "term": t["term"], "status": t["status"]})
        _pub(pid, "link.updated", {"id": item_id, "term_id": t["id"]}, out["link"]["session_id"])
        if out["promotion"]:
            _promoted_events(pid, p, t)
            h = history.status(pid)
            out["promotion"] = {**out["promotion"], "can_undo": h["can_undo"], "can_redo": h["can_redo"]}
        return out


@router.post(W + "/glossary/{item_id}/promote-candidate")
def promote_candidate(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Relation candidate → propriété d'objet entre les classes de ses deux termes (apply_ops)."""
    extra = ws_svc.body_dict(body if body is not None else {}, {"name", "label", "lang"})
    with history.lock():
        p = _write(pid, x_workshop_seat)
        out = handover.promote_candidate(pid, p, item_id, extra)
        _promoted_events(pid, p, out["term"])
        h = history.status(pid)
        return {**out, "can_undo": h["can_undo"], "can_redo": h["can_redo"]}


@router.post(W + "/board/notes/{item_id}/to-item")
def note_to_item(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    out = handover.note_to_item(pid, p, item_id, body)
    seg = {"term": "glossary", "question": "questions", "open_point": "open-points", "rule": "rules"}[out["kind"]]
    x = out["item"]
    brief = {"id": x["id"], "term": x["term"], "status": x["status"]} if seg == "glossary" else {"id": x["id"], "text": x["text"]}
    if seg == "rules":
        brief.update(code=x["code"], severity=x["severity"], completeness=x["completeness"]["status"], data_gap=x["data_gap"])
    _after_write(pid, p, seg, "added", brief)
    _pub(pid, "note.updated", {"id": item_id, "result": out["note"]["result"]}, out["note"]["session_id"])
    return out


# ---- Krakie, collègue virtuel (L58, D-L57-02/03) ----------------------------------------------------------------------

@router.post(W + "/krakie/opinion")
def krakie_opinion(pid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """« Krakie, ton avis ? » : rôles déterministes, sans modèle de langue. Ses post-it vont au bac du scribe ; bulles
    diffusées à tous seulement en mode actif (D-L57-03), rien en mode silencieux."""
    p = _write(pid, x_workshop_seat)
    out = krakie.opinion(pid, p, body)
    sid = out["session_id"]
    for n in out["proposed"]:
        _pub(pid, "note.pending", {"id": n["id"]}, sid)   # identifiant seul : le bac est au scribe
    if out["bubbles"]:
        _pub(pid, "krakie.said", {"bubbles": out["bubbles"]}, sid)
    return out


AI_SETTINGS = ("ai_enabled", "ai_excluded_levels")


@router.put(W + "/settings")
def put_settings(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Réglage par projet. ``ai_enabled`` et ``ai_excluded_levels`` : PROPRIÉTAIRE du projet seulement (D-L60-04), sans la main
    du scribe ; ``classification_levels`` : éditeur ou propriétaire tenant la main."""
    from ..collab import access
    p = load_project(pid, "write")
    raw = ws_svc.body_dict(body, {"ai_enabled", "classification_levels", "ai_excluded_levels"})
    if any(k in raw for k in AI_SETTINGS) and not ws_svc.ai_rights(pid):
        raise ws_svc.WorkshopError(403, "ai_owner_only")
    if "classification_levels" in raw or not raw:
        ws_svc.require_scribe(pid, x_workshop_seat)
    ws = ws_svc.state(p)
    if "classification_levels" in raw and not ws_svc.ai_rights(pid) and isinstance(raw["classification_levels"], list):
        # SEC-L60-02 : retirer un niveau exclu de l'IA viderait ai_excluded_levels (réglage du propriétaire) : refusé
        kept = {x.get("id") for x in raw["classification_levels"] if isinstance(x, dict)}
        if any(lv not in kept for lv in ws.settings.ai_excluded_levels):
            raise ws_svc.WorkshopError(403, "ai_owner_only")
    before = ws.settings.model_copy(deep=True)
    out = krakie.update_settings(ws, raw)
    store.save(p)
    if out["ai_enabled"] != before.ai_enabled:   # SEC-L59-02 : activation tracée avec le compte
        access.log(pid, ws_svc.user(), "ai_enabled" if out["ai_enabled"] else "ai_disabled")
    if out["ai_excluded_levels"] != before.ai_excluded_levels:
        access.log(pid, ws_svc.user(), "ai_excluded_levels", levels=out["ai_excluded_levels"])
    _pub(pid, "settings.changed", out)
    return out


# ---- Krakie : astuces de l'animateur et rôles avec IA (L58, CONTRACTS §22.2) ---------------------------------------------

@router.post(W + "/krakie/tips", response_model=tips.TipsResponse)
def krakie_tips(pid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> tips.TipsResponse:
    """Au plus une astuce de l'animateur, si l'option animateur de la séance est active ; aucune écriture."""
    p = _scribe_light(pid, x_workshop_seat)
    out = tips.propose(pid, p, body)
    if out.tip is not None:
        _pub(pid, "krakie.tip", {"tip": out.tip.id, "trigger": out.tip.trigger, "phase": out.phase}, out.session_id)
    return out


@router.post(W + "/krakie/tips/{item_id}/dismiss", response_model=tips.DismissResponse)
def krakie_tip_dismiss(pid: str, item_id: str, body: Any = Body(default=None),
                       x_workshop_seat: Optional[str] = Header(None)) -> tips.DismissResponse:
    """L'astuce ne revient plus avant le changement de phase."""
    p = _scribe_light(pid, x_workshop_seat)
    out = tips.dismiss(pid, p, item_id, body)
    _pub(pid, "krakie.tip_dismissed", {"tip": out.tip, "phase": out.phase}, out.session_id)
    return out


@router.post(W + "/krakie/ai", response_model=krakie_ai.AiResponse)
def krakie_ai_role(pid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> krakie_ai.AiResponse:
    """Rôles de Krakie avec IA, seulement si le BA a activé l'IA pour le projet : propositions au bac du scribe, jamais au
    mur ni dans le modèle."""
    p = _scribe_light(pid, x_workshop_seat)
    out = krakie_ai.run(pid, p, body)
    for n in out.proposed:
        _pub(pid, "note.pending", {"id": n["id"]}, out.session_id)   # identifiant seul : le bac est au scribe
    if out.proposed:
        _pub(pid, "krakie.ai_proposed", {"role": out.role, "count": len(out.proposed)}, out.session_id)
    return out


# ---- L60 : cycle de vie d'un terme promu (option de séance, D-L60-01) ---------------------------------------------------

def _lifecycle_event(pid: str, p, x, sid: str) -> dict:
    lc = x.lifecycle
    _pub(pid, "term.lifecycle_changed", {"id": x.id, "term": x.term, "states": len(lc.states) if lc else 0,
                                         "transitions": len(lc.transitions) if lc else 0}, sid)
    return ws_svc.term_view(p, x, True)


@router.put(W + "/glossary/{item_id}/lifecycle")
def put_lifecycle(pid: str, item_id: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """États ordonnés et transitions nommées d'un terme promu ; 409 ``lifecycle_disabled`` si l'option de la séance est éteinte."""
    p = _write(pid, x_workshop_seat)
    x, s = ws_svc.set_lifecycle(p, item_id, body)
    store.save(p)
    return _lifecycle_event(pid, p, x, s.id)


@router.delete(W + "/glossary/{item_id}/lifecycle")
def delete_lifecycle(pid: str, item_id: str, session_id: str = Query(..., max_length=40),
                     x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    x, s = ws_svc.clear_lifecycle(p, item_id, session_id)
    store.save(p)
    return _lifecycle_event(pid, p, x, s.id)


# ---- L60 : pause, reprise, clôture, réouverture, instantanés (D-L58-05) ----------------------------------------------------

@router.post(W + "/sessions/{sid}/pause")
def pause_session(pid: str, sid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Minuteurs figés, écritures des participants suspendues ; le scribe garde la main."""
    p = _write(pid, x_workshop_seat)
    s = snaps.pause(ws_svc.state(p), sid, body)
    store.save(p)
    _pub(pid, "session.paused", {"id": sid, "status": s.status, "message": s.pause_message, "timer": ws_svc.timer_view(s)}, sid)
    return _session_out(s)


@router.post(W + "/sessions/{sid}/resume")
def resume_session(pid: str, sid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    s = snaps.resume(ws_svc.state(p), sid)
    store.save(p)
    _pub(pid, "session.resumed", {"id": sid, "status": s.status, "timer": ws_svc.timer_view(s)}, sid)
    return _session_out(s)


@router.post(W + "/sessions/{sid}/close")
def close_session(pid: str, sid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Séance en lecture seule, instantané de clôture immuable enregistré."""
    p = _write(pid, x_workshop_seat)
    s, x, dropped = snaps.close(pid, ws_svc.state(p), sid, body)
    store.save(p)
    for did in dropped:
        _pub(pid, "snapshot.deleted", {"id": did, "session_id": sid}, sid)
    _pub(pid, "snapshot.created", _snap_brief(x), sid)
    _pub(pid, "session.closed", {"id": sid, "status": s.status, "snapshot_id": x.id}, sid)
    return {"session": _session_out(s), "snapshot": snaps.meta(x), "dropped": dropped}


@router.post(W + "/sessions/{sid}/reopen")
def reopen_session(pid: str, sid: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _write(pid, x_workshop_seat)
    s = snaps.reopen(ws_svc.state(p), sid)
    store.save(p)
    _pub(pid, "session.reopened", {"id": sid, "status": s.status}, sid)
    return _session_out(s)


def _snap_brief(x) -> dict:
    return {"id": x.id, "session_id": x.session_id, "kind": x.kind, "label": x.label, "taken_at": x.taken_at,
            "counts": x.counts.model_dump()}


@router.get(W + "/sessions/{sid}/snapshots")
def list_snapshots(pid: str, sid: str) -> dict:
    return snaps.listing(pid, _ws(load_shared(pid)), sid)


@router.post(W + "/sessions/{sid}/snapshots", status_code=201)
def take_snapshot(pid: str, sid: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Instantané manuel (tout statut) : rien n'est écrit dans project.json (classé « contribute » au garde ; la route
    exige elle-même le rôle éditeur ou propriétaire et la main du scribe)."""
    p = _scribe_light(pid, x_workshop_seat)
    x = snaps.take(pid, _ws(p), sid, body)
    _pub(pid, "snapshot.created", _snap_brief(x), sid)
    return snaps.meta(x)


@router.get(W + "/sessions/{sid}/snapshots/{item_id}")
def get_snapshot(pid: str, sid: str, item_id: str) -> dict:
    return snaps.get(pid, _ws(load_shared(pid)), sid, item_id)


@router.delete(W + "/sessions/{sid}/snapshots/{item_id}")
def delete_snapshot(pid: str, sid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    p = _scribe_light(pid, x_workshop_seat)
    snaps.delete(pid, _ws(p), sid, item_id)
    _pub(pid, "snapshot.deleted", {"id": item_id, "session_id": sid}, sid)
    return {"deleted": item_id}


# ---- L61 : demandes des participants (pause, clarification, main levée ; CONTRACTS §22.4, D-L61-01 à 06) -----------------

def _request_events(pid: str, x, items: list, others: list) -> None:
    for y in others:   # la main levée qui perd la parole
        _pub(pid, "request.updated", rq.brief(pid, y, items, False), y.session_id)
    _pub(pid, "request.updated", rq.brief(pid, x, items, False), x.session_id)


def _request_out(pid: str, p, x, items: list, scribe: bool) -> dict:
    ranks = {y.id: i for i, y in enumerate(rq.queue_of(items, x.session_id), 1)}
    return rq.request_view(pid, _ws(p), x, ranks.get(x.id), scribe)


@router.get(W + "/requests")
def list_requests(pid: str, session_id: str = Query(..., max_length=40), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Scribe : toutes les demandes de la séance (prénom du participant résolu) ; autre membre : les siennes, plus la file publique."""
    p = load_shared(pid)
    return rq.listing(pid, _ws(p), session_id, ws_svc.holds_pen(pid, x_workshop_seat))


@router.post(W + "/requests", status_code=201)
def create_request(pid: str, body: Any = Body(...), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Tout membre, lecteur compris, y compris pendant la pause de séance ; séance close : 409 ``session_closed``."""
    p = load_shared(pid)
    x, items = rq.create(pid, _ws(p), body)
    _pub(pid, "request.created", rq.brief(pid, x, items, True), x.session_id)
    return _request_out(pid, p, x, items, ws_svc.holds_pen(pid, x_workshop_seat))


@router.delete(W + "/requests/{item_id}")
def cancel_request(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Annulation par l'auteur : statut ``dismissed``, ``cancelled: true`` (gardée pour le compte rendu)."""
    p = load_shared(pid)
    x, items, others = rq.act(pid, _ws(p), item_id, "cancel")
    _request_events(pid, x, items, others)
    return _request_out(pid, p, x, items, ws_svc.holds_pen(pid, x_workshop_seat))


def _scribe_request(pid: str, item_id: str, action: str, seat: Optional[str]) -> dict:
    p = _scribe_light(pid, seat)
    x, items, others = rq.act(pid, _ws(p), item_id, action)
    _request_events(pid, x, items, others)
    return _request_out(pid, p, x, items, True)


@router.post(W + "/requests/{item_id}/acknowledge")
def acknowledge_request(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _scribe_request(pid, item_id, "acknowledge", x_workshop_seat)


@router.post(W + "/requests/{item_id}/done")
def done_request(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _scribe_request(pid, item_id, "done", x_workshop_seat)


@router.post(W + "/requests/{item_id}/dismiss")
def dismiss_request(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    return _scribe_request(pid, item_id, "dismiss", x_workshop_seat)


@router.post(W + "/requests/{item_id}/give-floor")
def give_floor(pid: str, item_id: str, x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Donner la parole à une main levée ; celle qui l'avait passe « traitée »."""
    return _scribe_request(pid, item_id, "give_floor", x_workshop_seat)


@router.post(W + "/requests/{item_id}/pause-session")
def pause_from_request(pid: str, item_id: str, body: Any = Body(default=None), x_workshop_seat: Optional[str] = Header(None)) -> dict:
    """Le BA décide (D-L61-03) : met la séance en pause depuis une demande de pause (ou la reprend si la demande vient d'une
    séance en pause), en un geste ; la demande passe « traitée »."""
    p = _write(pid, x_workshop_seat)
    ws = ws_svc.state(p)
    x = rq.peek(pid, ws, item_id, "pause_session")
    sid = x.session_id
    if x.resume:
        ws_svc.body_dict(body if body is not None else {}, set())
        s = snaps.resume(ws, sid)
    else:
        s = snaps.pause(ws, sid, body)
    store.save(p)
    if x.resume:
        _pub(pid, "session.resumed", {"id": sid, "status": s.status, "timer": ws_svc.timer_view(s)}, sid)
    else:
        _pub(pid, "session.paused", {"id": sid, "status": s.status, "message": s.pause_message, "timer": ws_svc.timer_view(s)}, sid)
    x, items, others = rq.act(pid, ws, item_id, "pause_session")
    _request_events(pid, x, items, others)
    return {"request": _request_out(pid, p, x, items, True), "session": _session_out(s)}
