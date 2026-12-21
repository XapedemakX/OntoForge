"""« Devinette » (L77, D-L77-01) : route de calcul de la question suivante.

Active par défaut depuis L85 (décision de Jerem le 20/12) ; ``ONTOFORGE_AKINATOR=0`` (ou ``false``, ``no``, ``off``) la coupe :
la route répond alors 404 et l'indicateur ``enabled: false``.
Mêmes contrôles que ``/query/run`` et ``/query/individuals`` : projet lisible, classe connue, source choisie (triplestore local,
endpoint enregistré, temporaire ou nommé), requêtes libres refusées sur un endpoint à identifiant serveur (S-03), lecture seule revalidée
par l'exécuteur, bornes de lignes et de délai, SSRF strict, débit « heavy ». Aucune valeur de réponse n'entre dans du SPARQL :
les réponses sont comparées en Python ; seul le SPARQL « équivalent » est rendu par ``builder.to_sparql`` (IRI validées, valeurs échappées).
"""
from __future__ import annotations

from typing import Any, Literal, Optional, Union

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..queries import akinator as ak, akinator_load as akl, builder, endpoint as ep_mod, individuals as ind_mod, instance_config
from ..queries.builder import GuidedError, GuidedQuery
from ._common import load_shared
from .system import flag_enabled
from . import queries as q

router = APIRouter(prefix="/api", tags=["akinator"])


def enabled() -> bool:
    return flag_enabled("ONTOFORGE_AKINATOR")


class QIn(BaseModel):
    k: Literal["rel", "eq", "num", "date", "type", "has"]
    p: Optional[str] = Field(None, max_length=ind_mod.MAX_IRI)
    v: Optional[str] = Field(None, max_length=ak.MAX_VALUE_CHARS)


class AnswerIn(BaseModel):
    q: QIn
    a: Literal["yes", "no", "unknown"]


class StepRequest(BaseModel):
    class_: str = Field(..., alias="class", max_length=ind_mod.MAX_IRI)
    answers: list[AnswerIn] = Field(default_factory=list, max_length=ak.MAX_ANSWERS)
    lang: Optional[str] = Field(None, max_length=10)
    refresh: bool = False
    endpoint_id: Optional[str] = Field(None, max_length=200)
    endpoint: Optional[Union[q.LocalEndpoint, q.InlineEndpoint]] = None
    config_endpoint: Optional[str] = Field(None, max_length=64)
    model_config = {"populate_by_name": True}


@router.get("/features/akinator")
def feature() -> dict[str, Any]:
    return {"enabled": enabled()}


@router.post("/projects/{pid}/query/akinator/step")
def akinator_step(pid: str, body: StepRequest) -> Any:
    if not enabled():
        raise HTTPException(status_code=404, detail="Devinette désactivée sur cette instance.")
    p = load_shared(pid)
    lang = q._lang(body.lang)
    v = q._vocabulary(pid, lang)
    if body.class_ not in v.classes:
        raise HTTPException(status_code=404, detail="Classe inconnue de l'ontologie.")
    if body.config_endpoint is not None:
        if body.endpoint is not None or body.endpoint_id is not None:
            raise HTTPException(status_code=422, detail="« config_endpoint » exclut « endpoint » et « endpoint_id ».")
        ep_id, execute = q._named_executor(p, body.config_endpoint)
        if not instance_config.free_sparql_allowed(instance_config.current(), ep_id, pid, q._role(pid)):
            raise HTTPException(status_code=403, detail=f"Devinette non disponible : requêtes libres non autorisées sur l'endpoint « {ep_id} ».")
        cur = instance_config.current()
        src: Optional[tuple[str, Any, Any]] = (f"cfg:{ep_id}", (cur.loaded_at, id(cur)), execute)
    else:
        src = q._individual_source(p, pid, body.endpoint_id, body.endpoint)
    if src is None:
        raise HTTPException(status_code=409, detail="Aucune source de données choisie.")
    nav = v.navigation.get(body.class_) or {}
    classes = set(v.classes)
    props = set(nav.get("attributes", [])) | {e["property"] for e in nav.get("outgoing", []) if not e.get("inverse")}
    try:
        answers = [ak.Answer(ak.normalize_q(ak.Q(a.q.k, a.q.p, a.q.v), classes, props), a.a) for a in body.answers]
        table, cached = akl.ensure(v, body.class_, src[2], q._user(), pid, src[0], src[1], lang, body.refresh)
        out = ak.step(table, answers, lang)
    except ak.AkinatorError as exc:
        raise HTTPException(status_code=exc.status, detail=_msg(str(exc), lang), headers={"X-Akinator-Code": exc.code}) from None
    except ep_mod.EndpointError as exc:
        raise q._ep_error(exc) from None
    out.update({"class": body.class_, "class_label": v.label(body.class_), "cached": cached})
    g, skipped = ak.to_guided(body.class_, answers, table, bool(ind_mod.scope_classes(v, body.class_)[1:]))
    out["guided"], out["inexpressible"], out["sparql"] = g, skipped, None
    try:
        out["sparql"] = builder.to_sparql(GuidedQuery(**g), v, p.onto.meta.prefixes)
    except (GuidedError, ValueError):
        out["guided"] = None
    return out


_EN = {
    "Comptage des individus illisible.": "Could not read the individual count.",
    "Chargement trop long : choisissez une classe plus petite.": "Loading took too long: pick a smaller class.",
    "Les individus ont trop de valeurs : choisissez une classe plus petite.": "Individuals have too many values: pick a smaller class.",
    "Trop de valeurs à examiner : choisissez une classe plus petite.": "Too many values to examine: pick a smaller class.",
    "Trop de réponses.": "Too many answers.",
    akl.TOO_HEAVY: "Loading is too heavy for the source (memory or CPU time capped): pick a smaller class or try again.",
}


def _msg(m: str, lang: str) -> str:
    if lang != "en":
        return m
    if m.startswith("Classe trop grande ("):
        return m.replace("Classe trop grande (", "Class too large (").replace(" individus ; au plus ", " individuals; at most ")
    return _EN.get(m, m)
