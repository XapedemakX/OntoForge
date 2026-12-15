"""Requêtage interactif façon Sparnatural (L15, CONTRACTS §6) : suggestions, génération, exécution, requêtes sauvegardées."""
from __future__ import annotations

import copy
import re
from typing import Any, Callable, Literal, Optional, Union

from fastapi import APIRouter, Body, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, ValidationError, field_validator

from .. import localize
from ..core.onto_model import RDFS, local_name
from ..queries import builder, endpoint as ep_mod, instance_config, named_endpoints, options as opt_mod, predefined as predef, saved, search as search_mod
from ..localstore import runner as local_runner, store as local_store
from ..queries.builder import GuidedError, GuidedQuery
from ..settings import store as settings_store
from ..settings.models import EndpointConfig
from ..queries.vocabulary_export import project_vocabulary
from ._common import check_target, dump, load_project, load_shared

router = APIRouter(prefix="/api/projects/{pid}", tags=["query-builder"])
_NAMEISH = re.compile(r"(name|label|title|designation|libelle|nom)", re.I)


class BuildRequest(BaseModel):
    guided: GuidedQuery
    target: Optional[str] = None


class NLRequest(BaseModel):
    question: str
    provider_id: Optional[str] = None
    lang: Optional[str] = None
    target: Optional[str] = None


class InlineEndpoint(BaseModel):
    """Endpoint temporaire (L17) : fourni en ligne, jamais enregistré ni journalisé ; le secret reste en mémoire le temps de l'appel."""
    url: str
    auth: str = "none"
    username: Optional[str] = None
    secret: Optional[str] = None
    default_graph: Optional[str] = None
    timeout_s: float = 30.0


class LocalEndpoint(BaseModel):
    """Triplestore local du projet (L19) : `endpoint: {kind: "local"}`. Lecture seule, sans réseau, délai et lignes plafonnés."""
    kind: Literal["local"]
    timeout_s: Optional[float] = Field(None, ge=1, le=120)


class RunRequest(BaseModel):
    guided: Optional[GuidedQuery] = None
    sparql: Optional[str] = None
    endpoint_id: Optional[str] = None
    endpoint: Optional[Union[LocalEndpoint, InlineEndpoint]] = None
    config_endpoint: Optional[str] = Field(None, max_length=64)   # L74 : endpoint nommé de la configuration d'instance (liste blanche)
    limit: int = 100


class ValuesRequest(BaseModel):
    class_: Optional[str] = Field(None, alias="class")
    property: Optional[str] = None
    q: str = ""
    endpoint_id: Optional[str] = None
    endpoint: Optional[Union[LocalEndpoint, InlineEndpoint]] = None
    model_config = {"populate_by_name": True}


def _lang(lang: Optional[str]) -> str:
    return lang if lang in ("fr", "en") else settings_store.load().language.labels


def _endpoint(eid: Optional[str], inline: Optional[InlineEndpoint] = None):
    if inline is not None:
        try:
            return EndpointConfig(id="temporaire", name="Temporaire", url=inline.url, auth=inline.auth,  # type: ignore[arg-type]
                                  username=inline.username, secret=inline.secret or None,
                                  default_graph=inline.default_graph or None, timeout_s=inline.timeout_s)
        except ValidationError as exc:
            raise HTTPException(status_code=422, detail="Endpoint temporaire invalide — " + "; ".join(
                str(e["msg"]).removeprefix("Value error, ") for e in exc.errors()[:3])) from None
    s = settings_store.load()
    ep = s.endpoint(eid) if eid else s.active_endpoint()
    if ep is None:
        raise HTTPException(status_code=404 if eid else 409,
                            detail=f"Endpoint « {eid} » introuvable." if eid else
                            "Aucun endpoint SPARQL actif : configurez-en un dans les paramètres.")
    return ep


def _ep_error(exc: ep_mod.EndpointError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=str(exc),
                         headers={"Retry-After": str(exc.retry_after)} if exc.retry_after else None)


def _executor(p: Any, eid: Optional[str], inline: Optional[Union[LocalEndpoint, InlineEndpoint]],
              max_timeout_s: Optional[float] = None) -> tuple[str, Callable[[str, int], ep_mod.QueryResult]]:
    """(identifiant d'endpoint, fonction (sparql, limite) -> résultat) : triplestore local, endpoint temporaire ou enregistré.
    `max_timeout_s` (L65, résultats en direct) plafonne le délai d'attente quel que soit l'endpoint."""
    if isinstance(inline, LocalEndpoint):
        t = inline.timeout_s if max_timeout_s is None else min(inline.timeout_s or max_timeout_s, max_timeout_s)
        return "local", lambda q, n: local_runner.run_local(p, q, n, t)
    ep = _endpoint(eid, inline)
    if max_timeout_s is not None:
        ep = ep.model_copy(update={"timeout_s": min(ep.timeout_s, max_timeout_s)})
    return ep.id, lambda q, n: ep_mod.run_select(ep, q, n)


@router.get("/query/suggest")
def suggest(pid: str, class_: Optional[str] = Query(None, alias="class"), property: Optional[str] = None,
            from_: Optional[str] = Query(None, alias="from"), inverse: bool = False, lang: Optional[str] = None) -> Any:
    p = load_project(pid)
    sg = builder.Suggester(p.onto, p.shapes, _lang(lang))
    if class_:
        try:
            res = sg.for_class(class_)
        except KeyError:
            raise HTTPException(status_code=404, detail=f"Classe « {class_} » inconnue de l'ontologie.") from None
        cache: dict[str, int] = {}
        for e in [*res["outgoing"], *res["incoming"]]:  # L17 : nombre d'individus connus de chaque cible
            for tg in e["targets"]:
                tg["known"] = cache.setdefault(tg["iri"], opt_mod.known_count(p.onto, tg["iri"]))
        return res
    if property:
        if property not in p.onto.object_properties:
            raise HTTPException(status_code=404, detail=f"Propriété objet « {property} » inconnue de l'ontologie.")
        return sg.target_classes(property, from_, inverse=inverse)
    # sans paramètre : classes racines possibles
    return {"classes": [{"iri": c, "label": sg.label(c), "parents": p.onto.classes[c].sub_class_of, "known": opt_mod.known_count(p.onto, c)}
                        for c in sorted(p.onto.classes, key=lambda x: sg.label(x).lower())]}


@router.post("/query/build")
def build(pid: str, body: BuildRequest) -> Any:
    from .analysis import run_analysis
    p = load_project(pid)
    target = check_target(body.target or p.target)
    try:
        pg = run_analysis(p, target)
        out = dump(builder.build_all(body.guided, p.onto, pg, p.onto.meta.prefixes, vocab=_vocabulary(pid, None)))
        lg = localize.ui_lang()
        for k in ("notes", "warnings"):
            if k in out:
                out[k] = localize.tr_deep(out[k], lg)
        return out
    except GuidedError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None


@router.post("/query/run")
def run(pid: str, body: RunRequest) -> Any:
    p = load_project(pid)
    if (body.guided is None) == (body.sparql is None):
        raise HTTPException(status_code=422, detail="Fournir exactement l'un de « guided » ou « sparql ».")
    if body.config_endpoint is not None:   # L74 : proxy d'exécution QGI (qgi/contracts/host-proxy.md) : erreurs {detail, code, status}
        if body.endpoint is not None or body.endpoint_id is not None:
            return _proxy_error(422, "invalid-query", "« config_endpoint » exclut « endpoint » et « endpoint_id ».")
        try:
            ep_id, execute = _named_executor(p, body.config_endpoint)
        except HTTPException as exc:
            return _proxy_error(exc.status_code, ep_mod.qgi_code(exc.status_code), str(exc.detail))
        if not instance_config.free_sparql_allowed(instance_config.current(), ep_id, pid, _role(pid)):
            # revue S-03 : requête libre (SPARQL ou arbre) fermée par défaut sur un endpoint qui porte un identifiant serveur
            return _proxy_error(403, "not-configured", f"Requêtes libres non autorisées sur l'endpoint « {ep_id} » : "
                                "seules ses requêtes prédéfinies s'y exécutent (réglage de l'administrateur).")
        return _proxy_run(body, ep_id, execute, pid, p)
    else:
        ep_id, execute = _executor(p, body.endpoint_id, body.endpoint)
    edges: list[tuple[str, str, str]] = []
    try:
        if body.guided is not None:
            sparql = builder.to_sparql(body.guided, _vocabulary(pid, None), p.onto.meta.prefixes)
            edges = [((s.to_var, s.from_var) if s.inverse else (s.from_var, s.to_var)) + (s.property_iri,)
                     for s in body.guided.steps if not s.negated]
            limit = min(body.limit, body.guided.limit or body.limit)
        else:
            sparql, limit = body.sparql or "", body.limit
        res = execute(sparql, limit)
    except GuidedError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except ep_mod.EndpointError as exc:
        raise _ep_error(exc) from None
    out = res.model_dump(mode="json")
    out["graph"] = ep_mod.graph_preview(res, edges)
    out["endpoint_id"] = ep_id
    return out


@router.get("/query/values")
def values(pid: str, class_: Optional[str] = Query(None, alias="class"), property: Optional[str] = None,
           q: str = "", endpoint_id: Optional[str] = None) -> Any:
    """Autocomplétion : valeurs (ou libellés d'entités) de `property` sur les instances de `class`, 20 maximum."""
    return _values(pid, class_, property, q, _endpoint_lazy(pid, endpoint_id, None))


@router.post("/query/values")
def values_post(pid: str, body: ValuesRequest) -> Any:
    """Idem GET, avec un endpoint temporaire en ligne (le secret ne transite pas par l'URL)."""
    return _values(pid, body.class_, body.property, body.q, _endpoint_lazy(pid, body.endpoint_id, body.endpoint))


def _endpoint_lazy(pid: str, eid: Optional[str], inline: Optional[Union[LocalEndpoint, InlineEndpoint]]):
    return lambda: _executor(load_project(pid), eid, inline)[1]


def _values(pid: str, class_: Optional[str], property: Optional[str], q: str, get_exec) -> Any:
    p = load_project(pid)
    if not class_ and not property:
        raise HTTPException(status_code=422, detail="Indiquer « class » et/ou « property ».")
    o = p.onto
    t = builder._Terms(builder.default_prefixes(o, o.meta.prefixes))
    needle = t.string(q.strip().lower())
    typing = f"?s a {t.iri(class_)} ." if class_ else ""
    label_props = [RDFS + "label", builder.SKOS_PREF] + [
        i for i, d in o.datatype_properties.items() if _NAMEISH.search(local_name(i)) and (not d.range or d.range[0].endswith(("string", "langString")))]
    lp = " ".join(t.iri(i) for i in label_props)
    if property and property in o.datatype_properties:
        body = f"{typing} ?s {t.iri(property)} ?value ."
        flt = f"FILTER(CONTAINS(LCASE(STR(?value)), {needle}))" if q.strip() else ""
        sparql = f"SELECT DISTINCT ?value WHERE {{ {body} {flt} }} ORDER BY ?value"
    else:
        link = f"?s {t.iri(property)} ?value ." if property else "BIND(?s AS ?value)"
        flt = f"FILTER(CONTAINS(LCASE(STR(?label)), {needle}))" if q.strip() else ""
        sparql = (f"SELECT DISTINCT ?value ?label WHERE {{ {typing} {link} VALUES ?lp {{ {lp} }} "
                  f"?value ?lp ?label . {flt} }} ORDER BY ?label")
    try:
        res = get_exec()(t.header() + sparql, 20)
    except ep_mod.EndpointError as exc:
        raise _ep_error(exc) from None
    items = []
    for r in res.rows:
        v = r.get("value") or {}
        lab = r.get("label") or {}
        items.append({"value": v.get("value"), "label": lab.get("value") or v.get("value"), "is_iri": v.get("type") == "uri",
                      "datatype": v.get("datatype"), "lang": v.get("xml:lang") or lab.get("xml:lang")})
    return {"values": items, "truncated": res.truncated, "sparql": sparql}


@router.get("/query/options")
def options(pid: str, class_: Optional[str] = Query(None, alias="class"), property: Optional[str] = None,
            q: str = "", lang: Optional[str] = None, local: bool = False) -> Any:
    """Valeurs possibles connues de l'ontologie, SANS endpoint : individus (classes énumérées ou peuplées), sh:in, DataOneOf, enum PG.
    `local=true` (L19) complète avec les valeurs présentes dans le triplestore local du projet (source `local`) ; `local: {triples, added}` ou `{error}`."""
    from .analysis import run_analysis
    p = load_project(pid)
    if not class_ and not property:
        raise HTTPException(status_code=422, detail="Indiquer « class » et/ou « property ».")
    if class_ and class_ not in p.onto.classes:
        raise HTTPException(status_code=404, detail=f"Classe « {class_} » inconnue de l'ontologie.")
    pg = None
    if property in p.onto.datatype_properties:
        try:
            pg = run_analysis(p, check_target(p.target))
        except Exception:  # noqa: BLE001 - l'enum du modèle est un complément facultatif
            pg = None
    res = opt_mod.options(p.onto, p.shapes, pg, class_, property, q, _lang(lang))
    if local:
        res["local"] = _local_options(p, res, class_, property, q)
    return res


def _local_options(p: Any, res: dict[str, Any], class_: Optional[str], property: Optional[str], q: str) -> dict[str, Any]:
    """Ajoute à `res["values"]` les valeurs trouvées dans le triplestore local (sans doublon) ; ne lève jamais."""
    try:
        got = _values(p.id, class_, property, q, lambda: (lambda s, n: local_runner.run_local(p, s, n)))
    except HTTPException as exc:
        return {"error": str(exc.detail)}
    have = {v["value"] for v in res["values"]}
    added = 0
    for v in got["values"]:
        if v["value"] and v["value"] not in have and len(res["values"]) < opt_mod.MAX_VALUES:
            res["values"].append({"value": v["value"], "label": v["label"], "is_iri": v["is_iri"], "source": "local",
                                  **({"lang": v["lang"]} if v.get("lang") else {})})
            have.add(v["value"])
            added += 1
    res["known_count"] += added
    return {"triples": local_store.stats(p.id, p)["triples"], "added": added}


@router.post("/query/endpoint-test")
def endpoint_test(pid: str, body: InlineEndpoint) -> Any:
    """`ASK {}` sur un endpoint temporaire (sans l'enregistrer)."""
    load_project(pid)
    return ep_mod.ping(_endpoint(None, body))


# ---- requêtes sauvegardées ---------------------------------------------------------------------

def _model(body: dict[str, Any]) -> saved.SavedQuery:
    try:
        return saved.SavedQuery.model_validate({k: v for k, v in body.items() if k in ("name", "description", "guided", "sparql")})
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="Requête invalide — " + "; ".join(
            f"{'.'.join(str(x) for x in e['loc'])} : {e['msg']}" for e in exc.errors()[:4])) from None


@router.get("/queries/saved")
def saved_list(pid: str) -> Any:
    load_project(pid)
    return dump(saved.list_saved(pid))


@router.post("/queries/saved", status_code=201)
def saved_create(pid: str, body: dict[str, Any] = Body(...)) -> Any:
    load_project(pid)
    return dump(saved.create(pid, _model(body)))


@router.get("/queries/saved/{qid}")
def saved_get(pid: str, qid: str) -> Any:
    load_project(pid)
    try:
        return dump(saved.get(pid, qid))
    except saved.SavedQueryNotFound:
        raise HTTPException(status_code=404, detail="Requête sauvegardée introuvable.") from None


@router.put("/queries/saved/{qid}")
def saved_update(pid: str, qid: str, body: dict[str, Any] = Body(...)) -> Any:
    load_project(pid)
    try:
        return dump(saved.update(pid, qid, _model(body)))
    except saved.SavedQueryNotFound:
        raise HTTPException(status_code=404, detail="Requête sauvegardée introuvable.") from None


@router.delete("/queries/saved/{qid}")
def saved_delete(pid: str, qid: str) -> Any:
    load_project(pid)
    try:
        saved.delete(pid, qid)
    except saved.SavedQueryNotFound:
        raise HTTPException(status_code=404, detail="Requête sauvegardée introuvable.") from None
    return {"deleted": qid}


@router.get("/queries/competency/guided")
def competency_guided(pid: str, target: Optional[str] = None) -> Any:
    """Questions de compétence existantes, converties en requêtes guidées quand c'est possible."""
    from ..queries.competency import competency_questions
    from .analysis import run_analysis
    p = load_project(pid)
    pg = run_analysis(p, check_target(target or p.target))
    out = []
    lang = localize.ui_lang()
    for cq in competency_questions(pg, p.onto, lang):
        g, why = builder.guided_from_sparql(cq.sparql, p.onto)
        out.append({"id": cq.id, "question": cq.question, "pattern": cq.pattern, "sparql": cq.sparql,
                    "guided": dump(g) if g else None, "reason": localize.tr(why, lang)})
    return out


@router.post("/query/nl")
def natural_language(pid: str, body: NLRequest) -> Any:
    """Question en langage naturel -> requête guidée modifiable (LLM + validation stricte, repli déterministe)."""
    from ..assistant.providers import LLMError, get_provider
    from ..queries import nl
    from .analysis import run_analysis
    p = load_project(pid)
    if not body.question.strip():
        raise HTTPException(status_code=422, detail="La question est vide.")
    try:
        prov = get_provider(body.provider_id) if body.provider_id else get_provider()
    except LLMError as exc:
        if body.provider_id:
            raise HTTPException(status_code=404, detail=str(exc)) from None
        prov = None  # aucun fournisseur par défaut exploitable : repli déterministe
    msg_lang = body.lang if body.lang in ("fr", "en") else localize.ui_lang()  # langue de l'explication et des notes
    res = nl.interpret(body.question.strip(), p.onto, p.shapes, prov, _lang(body.lang), msg_lang)
    try:
        gq = GuidedQuery.model_validate(res["guided"])
        built = builder.build_all(gq, p.onto, run_analysis(p, check_target(body.target or p.target)), p.onto.meta.prefixes)
        res.update(sparql=built.sparql, cypher=built.cypher, curiosity=built.curiosity, notes=built.notes, lossy=built.lossy,
                   warnings=built.warnings)
    except GuidedError as exc:
        res.update(sparql=None, cypher=None, curiosity=None, notes=[f"Génération impossible : {exc}"], lossy=True, warnings=[])
    for k in ("explanation", "notes", "warnings"):
        if k in res:
            res[k] = localize.tr_deep(res[k], msg_lang)
    return dump(res)


# ---- recherche directe (L65) -------------------------------------------------------------------

class SearchRequest(BaseModel):
    """Phrase libre analysée sans assistant ; `live` exécute aussi la requête (lecture seule, 200 lignes, 3 s au plus)."""
    text: str = Field(..., max_length=search_mod.MAX_TEXT)
    lang: Optional[str] = None
    endpoint_id: Optional[str] = Field(None, max_length=200)
    endpoint: Optional[Union[LocalEndpoint, InlineEndpoint]] = None


def _vocabulary(pid: str, lang: Optional[str]) -> Any:
    """L71 : vocabulaire QGI du projet (``vocabulary_from_project``), seul intrant de la recherche ; instance partagée en lecture
    (``load_shared``) pour que le vocabulaire calculé soit réutilisé tant que ``project.json`` ne change pas."""
    return project_vocabulary(load_shared(pid), _lang(lang))


def _parse(pid: str, body: SearchRequest) -> search_mod.Analysis:
    v = _vocabulary(pid, body.lang)
    try:
        return search_mod.parse(body.text, v, _lang(body.lang), localize.ui_lang())
    except GuidedError as exc:  # IRI invalide dans l'ontologie elle-même : analyse rendue sans requête
        a = search_mod.Analysis()
        a.msg_lang = "en" if localize.ui_lang() == "en" else "fr"
        a.text = body.text
        a.tokens = search_mod.tokenize(body.text)
        a.note("analysis_error", message=str(exc))
        return a


@router.get("/query/search/vocab")
def search_vocab(pid: str, lang: Optional[str] = None, glossary: bool = False) -> Any:
    """Vocabulaire d'autocomplétion : classes, relations, attributs, valeurs connues (sans endpoint).
    `glossary=true` (saisie de l'assistant) ajoute les termes du glossaire de l'atelier et leurs synonymes."""
    p = load_project(pid)
    out = search_mod.vocab(_vocabulary(pid, lang), _lang(lang))
    if glossary and p.workshop is not None:
        terms = [{"kind": "term", "iri": None, "label": g.term, "terms": [g.term, *g.synonyms]}
                 for g in p.workshop.glossary if g.term.strip()][:search_mod.MAX_VOCAB]
        out["items"] = (out["items"] + terms)[:search_mod.MAX_VOCAB + len(terms)]
    return out


@router.post("/query/search/parse")
def search_parse(pid: str, body: SearchRequest) -> Any:
    """Analyse déterministe : jetons annotés, requête guidée, SPARQL. N'exécute rien."""
    load_project(pid)
    return _parse(pid, body).to_json()


@router.post("/query/search/live")
def search_live(pid: str, body: SearchRequest) -> Any:
    """Analyse puis exécution en lecture seule (SELECT généré par le serveur seulement, jamais le texte de l'utilisateur).
    Erreur d'exécution rendue dans `run_error` (l'analyse reste affichée)."""
    p = load_project(pid)
    a = _parse(pid, body)
    out = a.to_json()
    out["result"] = out["run_error"] = None
    if not a.sparql:
        return out
    try:
        form = ep_mod.query_form(a.sparql)
    except ep_mod.EndpointError as exc:
        if exc.status != 403:  # L68 (B5) : une erreur de syntaxe n'est pas un refus « lecture seule » ; message explicite, analyse gardée
            out["run_error"] = {"status": 422, "message": "Requête générée illisible par l'analyseur SPARQL : " + str(exc)[:200]}
            return out
        form = "UPDATE"
    if form != "SELECT":  # défense en profondeur : le constructeur n'émet que des SELECT
        raise HTTPException(status_code=403, detail="Seules les requêtes de lecture sont exécutées en direct.")
    try:
        ep_id, execute = _executor(p, body.endpoint_id, body.endpoint, search_mod.LIVE_TIMEOUT_S)
        res = execute(a.sparql, search_mod.LIVE_LIMIT)
    except HTTPException as exc:
        out["run_error"] = {"status": exc.status_code, "message": str(exc.detail)}
        return out
    except ep_mod.EndpointError as exc:
        out["run_error"] = {"status": exc.status, "message": str(exc)}
        return out
    r = res.model_dump(mode="json")
    r["total"] = len(res.rows)
    if res.truncated:  # L67 : total réel au-delà de la limite (requête de comptage construite par le serveur ; échec sans gravité)
        r["total"] = None
        try:
            cnt = execute(search_mod.count_query(a.sparql), 1)
            cell = (cnt.rows[0] if cnt.rows else {}).get("total") or {}
            r["total"] = int(cell.get("value")) if cell.get("value") else None
        except (ep_mod.EndpointError, HTTPException, ValueError):
            pass
    r["graph"] = ep_mod.graph_preview(res, [((s.to_var, s.from_var) if s.inverse else (s.from_var, s.to_var)) + (s.property_iri,)
                                            for s in a.guided.steps if not s.negated] if a.guided else [])
    r["endpoint_id"] = ep_id
    out["result"] = r
    return out


# ---- configuration d'instance : endpoints nommés et requêtes prédéfinies (L74) -----------------------------------------------

def _proxy_error(status: int, code: str, message: str, retry_after: Optional[int] = None, **extra: Any) -> JSONResponse:
    """Erreur du proxy d'exécution QGI : ``{detail, code, status, …}`` (code de events.schema.json, $defs/error ; host-proxy.md)."""
    return JSONResponse(status_code=status, content={"detail": message[:500], "code": code, "status": status, **extra},
                        headers={"Retry-After": str(retry_after)} if retry_after else None)


def _proxy_run(body: "RunRequest", ep_id: str, execute: Callable[[str, int], ep_mod.QueryResult], pid: str, p: Any) -> Any:
    edges: list[tuple[str, str, str]] = []
    try:
        if body.guided is not None:
            sparql = builder.to_sparql(body.guided, _vocabulary(pid, None), p.onto.meta.prefixes)
            edges = [((s.to_var, s.from_var) if s.inverse else (s.from_var, s.to_var)) + (s.property_iri,)
                     for s in body.guided.steps if not s.negated]
            limit = min(body.limit, body.guided.limit or body.limit)
        else:
            sparql, limit = body.sparql or "", body.limit
        res = execute(sparql, limit)
    except GuidedError as exc:
        return _proxy_error(422, "invalid-query", str(exc))
    except ep_mod.EndpointError as exc:
        return _proxy_error(exc.status, exc.code, str(exc), exc.retry_after)
    out = res.model_dump(mode="json")
    out["graph"] = ep_mod.graph_preview(res, edges)
    out["endpoint_id"] = ep_id
    return out


def _named_executor(p: Any, eid: str) -> tuple[str, Callable[[str, int], ep_mod.QueryResult]]:
    """Endpoint nommé de la configuration d'instance, choisi par id dans la liste blanche (404 sinon)."""
    ep = instance_config.current().endpoint(eid)
    if ep is None:
        raise HTTPException(status_code=404, detail=f"Endpoint nommé « {eid[:64]} » inconnu de la configuration de l'instance.")
    return ep.id, lambda q, n: named_endpoints.execute(p, ep, q, n)


class PredefinedRun(BaseModel):
    values: dict[str, Union[str, int, float, bool, None]] = Field(default_factory=dict)
    endpoint: Optional[str] = Field(None, max_length=64)
    limit: Optional[int] = Field(None, ge=1, le=ep_mod.HARD_LIMIT)
    lang: Optional[str] = Field(None, max_length=10)

    @field_validator("values")
    @classmethod
    def _bounded(cls, v: dict) -> dict:
        if len(v) > 10:
            raise ValueError("10 paramètres au plus")
        if any(len(k) > 31 for k in v):
            raise ValueError("nom de paramètre trop long")
        if any(isinstance(x, str) and len(x) > 2000 for x in v.values()):
            raise ValueError("valeur trop longue")
        return v


def _ui(lang: Optional[str]) -> str:
    return lang if lang in ("fr", "en") else localize.ui_lang()


def _role(pid: str) -> Optional[str]:
    from ..collab import access
    c = access.current()
    return access.role_for(pid, c.identity) if c is not None else "owner"


def _is_admin() -> bool:
    from ..collab import access
    c = access.current()
    return c is None or c.identity.is_admin


def _param_view(prm: dict[str, Any], lang: str, vocab: Any) -> dict[str, Any]:
    c = prm.get("constraints", {})
    out: dict[str, Any] = {"name": prm["name"], "type": prm["type"], "label": instance_config.pick(prm["labels"], lang),
                           "description": instance_config.pick(prm.get("descriptions"), lang) or None,
                           "required": prm.get("required", True), "default": prm.get("default"), "datatype": prm.get("datatype")}
    cons = {k: c[k] for k in ("min_length", "max_length", "min", "max", "integer") if k in c}
    if prm["type"] == "choice":
        cons["choices"] = [{"value": ch["value"], "label": instance_config.pick(ch.get("labels"), lang) or str(ch["value"])} for ch in c["choices"]]
    if prm["type"] == "vocabulary_value":
        spec = c.get("vocabulary", {})
        cons["vocabulary"] = {"kind": spec.get("kind")}
        cons["choices"] = _vocab_choices(spec, vocab, lang)
    out["constraints"] = cons
    return out


def _vocab_choices(spec: dict[str, Any], vocab: Any, lang: str) -> list[dict[str, Any]]:
    """Valeurs proposées pour un paramètre « valeur du vocabulaire » (100 au plus), d'après le vocabulaire du projet."""
    if vocab is None:
        return []
    kind, out = spec.get("kind"), []
    lab = lambda e, i: instance_config.pick(e.get("labels"), lang) or local_name(i)  # noqa: E731
    if kind == "class":
        out = [{"value": i, "label": lab(e, i)} for i, e in vocab.classes.items()]
    elif kind == "individual":
        for i, ind in vocab.individuals.items():
            if not spec.get("class") or any(spec["class"] in vocab.up(t) for t in ind.get("types", [])):
                out.append({"value": i, "label": lab(ind, i)})
    elif kind == "literal":
        seen = set()
        for x in vocab.literals:
            if (not spec.get("property") or x["property"] == spec["property"]) and x["value"] not in seen:
                seen.add(x["value"])
                out.append({"value": x["value"], "label": x["value"]})
    return sorted(out, key=lambda x: str(x["label"]).lower())[:100]


def _entry_view(e: dict[str, Any], cfg: Any, lang: str, vocab: Any) -> dict[str, Any]:
    return {"id": e["id"], "label": instance_config.pick(e["labels"], lang),
            "description": instance_config.pick(e.get("descriptions"), lang) or None, "group": e.get("group") or None,
            "tags": e.get("tags", []), "order": e.get("order", 0), "kind": "tree" if "tree" in e else "sparql",
            "auto_run": bool(e.get("auto_run")) and all(p.get("default") is not None or not p.get("required", True) for p in e.get("parameters", [])),
            "endpoint": e.get("endpoint"), "pinned_endpoint": bool(e.get("endpoint")),
            "parameters": [_param_view(prm, lang, vocab) for prm in e.get("parameters", [])]}


def _visible_entries(pid: str) -> tuple[Any, list[dict[str, Any]], Any]:
    p = load_shared(pid)
    cfg = instance_config.current()
    vocab = _vocabulary(pid, None) if cfg.queries else None
    role = _role(pid)
    return cfg, [e for e in cfg.queries if instance_config.visible(cfg, e, pid, p.name, role, vocab)], vocab


@router.get("/query/endpoints")
def named_endpoints_list(pid: str, lang: Optional[str] = None) -> Any:
    """Endpoints nommés de la configuration d'instance : id, libellé, type (jamais d'URL, d'hôte ni de nom de secret)."""
    load_project(pid)
    cfg = instance_config.current()
    lg = _ui(lang)
    return {"configured": cfg.present and bool(cfg.queries or cfg.endpoints), "endpoints": [e.public(lg) for e in cfg.endpoints],
            "default_endpoint": cfg.default_endpoint}


@router.get("/query/predefined")
def predefined_list(pid: str, lang: Optional[str] = None) -> Any:
    """Requêtes prédéfinies visibles pour ce projet et ce rôle, libellés dans la langue demandée (sans le SPARQL)."""
    load_project(pid)
    cfg, entries, vocab = _visible_entries(pid)
    lg = _ui(lang)
    out: dict[str, Any] = {"configured": cfg.present and bool(cfg.queries), "queries": [_entry_view(e, cfg, lg, vocab) for e in entries],
                           "endpoints": [e.public(lg) for e in cfg.endpoints], "default_endpoint": cfg.default_endpoint,
                           "limits": {"rows": instance_config.server_max_rows(), "timeout_s": instance_config.server_max_timeout()}}
    if _is_admin() and cfg.present:
        out["admin"] = {"warnings": len(cfg.notices)}
    return out


@router.post("/query/predefined/{qid}/run")
def predefined_run(pid: str, qid: str, body: PredefinedRun) -> Any:
    """Exécute une requête prédéfinie : paramètres liés par ``predefined.bind`` (jamais concaténés), endpoint de la liste blanche,
    lecture seule revalidée, bornes du serveur, ligne au journal d'activité du projet."""
    p = load_project(pid)
    cfg, entries, vocab = _visible_entries(pid)
    entry = next((e for e in entries if e["id"] == qid), None)
    if entry is None:
        return _proxy_error(404, "not-configured", "Requête prédéfinie introuvable.")
    pinned = entry.get("endpoint")
    if pinned and body.endpoint and body.endpoint != pinned:
        return _proxy_error(422, "not-configured", f"Cette requête s'exécute seulement sur l'endpoint « {pinned} ».")
    eid = body.endpoint or cfg.endpoint_for(entry)
    ep = cfg.endpoint(eid)
    if ep is None:
        return _proxy_error(404, "not-configured", f"Endpoint nommé « {str(eid)[:64]} » inconnu de la configuration de l'instance.")
    try:
        sparql = predef.bind(entry, body.values, vocab)
    except predef.PredefinedError as exc:
        m = re.match(r"^/parameters/(\d+)", exc.path)
        prms = entry.get("parameters", [])
        name = prms[int(m.group(1))]["name"] if m and int(m.group(1)) < len(prms) else None
        return _proxy_error(422, "invalid-document", (f"{name} : " if name else "") + exc.message, path=exc.path, parameter=name)
    tree_limit = (entry.get("tree") or {}).get("limit")
    requested = min(x for x in (body.limit, tree_limit) if x) if (body.limit or tree_limit) else None
    try:
        res = named_endpoints.execute(p, ep, sparql, requested)
    except ep_mod.EndpointError as exc:
        return _proxy_error(exc.status, exc.code, str(exc), exc.retry_after)
    _log_run(pid, qid, ep.id)
    out = res.model_dump(mode="json")
    steps = (entry.get("tree") or {}).get("steps", [])
    out["graph"] = ep_mod.graph_preview(res, [((s["to_var"], s["from_var"]) if s.get("inverse") else (s["from_var"], s["to_var"])) + (s["property_iri"],)
                                              for s in steps if not s.get("negated")])
    out["endpoint_id"] = ep.id
    out["predefined_id"] = qid
    return out


def _log_run(pid: str, qid: str, eid: str) -> None:
    from ..collab import access
    c = access.current()
    access.log(pid, c.identity.user if c is not None else access.LOCAL_USER, "predefined", query=qid, endpoint=eid)


@router.get("/query/qgi-config")
def qgi_config(pid: str) -> Any:
    """Fragment de configuration QGI (``config.schema.json``) pour un composant en mode « adaptateur d'exécution par proxy » :
    endpoints vus du navigateur (tous ``kind: host``, exécutés par ce serveur ; ni URL, ni en-tête, ni ``auth_ref``), endpoint par
    défaut et requêtes prédéfinies visibles pour ce projet et ce rôle, au format ``predefined-queries.schema.json`` (le cœur peut
    les valider et les lier pour un aperçu ; l'exécution passe toujours par ``POST /query/predefined/{qid}/run``, qui relie côté serveur)."""
    load_project(pid)
    cfg, entries, _ = _visible_entries(pid)
    out: dict[str, Any] = {"contract_version": "0.2.0", "read_only": True,
                           "endpoint_policy": {"allowed_hosts": [], "user_urls": False, "deny_private_networks": True}}
    if cfg.endpoints:
        out["endpoints"] = [{"id": e.id, "labels": dict(e.labels), "kind": "host", "provider": "ontoforge",
                             "max_rows": min(e.max_rows, instance_config.server_max_rows()),
                             "timeout_s": min(e.timeout_s, instance_config.server_max_timeout())} for e in cfg.endpoints]
        out["default_endpoint"] = cfg.default_endpoint
    if entries:
        out["predefined_queries"] = {"contract_version": "0.2.0", "queries": [copy.deepcopy(e) for e in entries]}
    return out
