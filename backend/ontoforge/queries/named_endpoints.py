"""Exécution sur un endpoint nommé de la configuration d'instance (L74) : liste blanche, lecture seule revalidée, bornes du serveur.

Garde-fous, dans l'ordre :
1. l'endpoint vient de la configuration chargée par le serveur (``instance_config``), choisi par son ``id`` ; aucune URL, aucun en-tête,
   aucun secret ne vient du navigateur ;
2. ``localstore.runner.guard`` : requête analysée, mises à jour refusées (403), ``SERVICE`` refusé (403), syntaxe invalide (422) ; seules
   SELECT et ASK sont exécutées (CONSTRUCT et DESCRIBE, lecture aussi, ne sont pas affichables : 422) ;
3. lignes : ``min(demande, max_rows de l'endpoint, ONTOFORGE_QUERY_MAX_ROWS)``, ``LIMIT`` forcé (``endpoint.force_limit``) ; délai :
   ``min(timeout_s de l'endpoint, ONTOFORGE_QUERY_MAX_TIMEOUT_S)`` ;
4. ``sparql-http`` : contrôle SSRF STRICT à chaque appel, même en usage local mono-utilisateur (``netguard`` sans exemption
   ``ONTOFORGE_EGRESS_ALLOW_INTERNAL``) : http/https, nom résolu une fois, toutes les adresses contrôlées (privées, bouclage, lien-local,
   métadonnées, IPv6 et IPv4 encapsulées), connexion épinglée sur l'adresse contrôlée (rebinding), liste blanche ``allowed_hosts``
   revérifiée ; redirections REFUSÉES ; réponse lue par morceaux et coupée au-delà de ``ONTOFORGE_QUERY_MAX_RESPONSE_MB`` ; délai total
   borné (pas seulement par opération) ; message d'erreur sans hôte, sans adresse, sans extrait de réponse ;
5. ``host`` / ``ontoforge`` : triplestore local du projet (``localstore.runner.run_local``, sans réseau).
"""
from __future__ import annotations

import json
import threading
import time
from typing import Any, Optional

import httpx

from .. import netguard
from ..localstore import runner as local_runner
from . import instance_config as ic
from .endpoint import ACCEPT, EndpointError, HARD_LIMIT, QueryResult, force_limit

_CHUNK = 64 * 1024


def bounds(ep: ic.NamedEndpoint, requested: Optional[int]) -> tuple[int, float]:
    """(lignes, délai) effectifs, toujours plafonnés par le serveur."""
    cap = min(ep.max_rows, ic.server_max_rows(), HARD_LIMIT)
    rows = max(1, min(int(requested) if requested else cap, cap))
    return rows, min(ep.timeout_s, ic.server_max_timeout())


def check_read_only(sparql: str) -> str:
    """Forme de la requête (SELECT | ASK) ou EndpointError : 403 mise à jour ou SERVICE, 422 syntaxe ou forme non affichable."""
    form = local_runner.guard(sparql)
    if form not in ("SELECT", "ASK"):
        raise EndpointError(f"Requête {form} non prise en charge ici : seules SELECT et ASK sont exécutées sur un endpoint nommé.", 422)
    return form


_SLOTS: dict[tuple[str, str], threading.BoundedSemaphore] = {}
_SLOTS_LOCK = threading.Lock()


def _slot(ep: ic.NamedEndpoint) -> threading.BoundedSemaphore:
    n = ic.endpoint_concurrency()
    key = (ep.id, f"{ep.url}|{n}")
    with _SLOTS_LOCK:
        sem = _SLOTS.get(key)
        if sem is None:
            sem = _SLOTS[key] = threading.BoundedSemaphore(n)
        return sem


def execute(p: Any, ep: ic.NamedEndpoint, sparql: str, limit: Optional[int] = None) -> QueryResult:
    rows, timeout = bounds(ep, limit)
    check_read_only(sparql)
    if ep.kind == "host":
        return local_runner.run_local(p, sparql, rows, timeout)   # places propres au triplestore local (503 si pleines)
    sem = _slot(ep)
    if not sem.acquire(blocking=False):   # revue S-07 : plafond d'appels simultanés par endpoint, refus immédiat
        raise EndpointError(f"Endpoint « {ep.id} » occupé : trop d'appels simultanés, réessayez dans quelques secondes.", 503,
                            retry_after=max(1, int(timeout // 2) or 1))
    try:
        return _http(ep, sparql, rows, timeout)
    finally:
        sem.release()


def _refused(ep: ic.NamedEndpoint) -> EndpointError:
    return EndpointError(f"Endpoint « {ep.id} » : appel sortant refusé par la protection des adresses. "
                         "Demandez à un administrateur de vérifier la configuration.", 403, code="unreachable")


def _http(ep: ic.NamedEndpoint, sparql: str, limit: int, timeout: float) -> QueryResult:
    cfg = ic.current()
    form = check_read_only(sparql)
    q, user_limit = (sparql, None)
    if form == "SELECT":
        q, user_limit = force_limit(sparql, limit + 1)
    try:
        netguard.check_url(ep.url or "", strict=True)
    except netguard.NetGuardError:
        raise _refused(ep) from None
    if not ic._host_allowed(ep.url or "", list(cfg.policy.get("allowed_hosts", []))):   # noqa: SLF001 — même règle qu'au chargement
        raise _refused(ep)
    headers = {k: v for k, v in ep.headers.items()}
    headers["Accept"] = ACCEPT
    headers["Accept-Encoding"] = "identity"   # réponse lue brute et bornée : pas de décompression (bombe de compression)
    auth: Any = None
    if ep.auth_ref:
        if not ic.auth_transport_ok(ep.url or ""):
            raise EndpointError(f"Endpoint « {ep.id} » : identifiant serveur refusé hors https.", 403, code="not-configured")
        cred = ic.resolve_auth(ep.auth_ref)
        if cred is None:
            raise EndpointError(f"Endpoint « {ep.id} » : identifiant serveur indisponible.", 502)
        if cred[0] == "bearer":
            headers["Authorization"] = "Bearer " + cred[1]
        else:
            auth = cred[1]
    deadline = time.monotonic() + timeout
    t0 = time.perf_counter()
    body = b""
    try:
        with netguard.guarded_client(timeout, strict=True) as c:
            if ep.method == "GET":
                req = c.build_request("GET", ep.url or "", params={"query": q}, headers=headers)
            else:
                req = c.build_request("POST", ep.url or "", data={"query": q}, headers=headers)
            r = c.send(req, stream=True, auth=auth, follow_redirects=False)
            try:
                if 300 <= r.status_code < 400:
                    raise EndpointError(f"Endpoint « {ep.id} » : redirection refusée (HTTP {r.status_code}).", 502)
                if r.status_code in (401, 403):
                    raise EndpointError(f"Endpoint « {ep.id} » : authentification refusée (HTTP {r.status_code}).", 502)
                if r.status_code >= 400:
                    raise EndpointError(f"Endpoint « {ep.id} » : réponse HTTP {r.status_code}.", 502)
                enc = (r.headers.get("content-encoding") or "").lower()
                if enc and enc != "identity":
                    raise EndpointError(f"Endpoint « {ep.id} » : réponse compressée refusée.", 502)
                cap = ic.server_max_response_bytes()
                chunks: list[bytes] = []
                size = 0
                for chunk in r.iter_raw():   # S-01 : sans taille de morceau, httpx rend chaque lecture réseau ; sinon il regroupe 64 Kio et l'échéance n'est jamais vue
                    size += len(chunk)
                    if size > cap:
                        raise EndpointError(f"Endpoint « {ep.id} » : réponse trop volumineuse (plus de {cap // (1024 * 1024)} Mo).", 502, code="too-large")
                    if time.monotonic() > deadline:
                        raise EndpointError(f"Délai dépassé ({timeout:.0f} s) en attendant l'endpoint « {ep.id} ».", 504)
                    chunks.append(chunk)
                body = b"".join(chunks)
            finally:
                r.close()
    except netguard.NetGuardUnresolved:
        raise EndpointError(f"Endpoint « {ep.id} » injoignable (nom introuvable).", 502) from None
    except netguard.NetGuardError:
        raise _refused(ep) from None
    except httpx.TimeoutException:
        raise EndpointError(f"Délai dépassé ({timeout:.0f} s) en attendant l'endpoint « {ep.id} ».", 504) from None
    except httpx.HTTPError as exc:
        raise EndpointError(f"Connexion impossible à l'endpoint « {ep.id} » ({type(exc).__name__}).", 502) from None
    ms = int((time.perf_counter() - t0) * 1000)
    try:
        js = json.loads(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError, RecursionError):   # S-06 : JSON imbriqué à l'excès
        raise EndpointError(f"Endpoint « {ep.id} » : réponse illisible (JSON SPARQL attendu).", 502) from None
    if not isinstance(js, dict):
        raise EndpointError(f"Endpoint « {ep.id} » : réponse illisible (JSON SPARQL attendu).", 502)
    if "boolean" in js:
        return QueryResult(boolean=bool(js["boolean"]), elapsed_ms=ms, sparql=q)
    try:
        cols = [str(c) for c in js.get("head", {}).get("vars", [])]
        bindings = js.get("results", {}).get("bindings", [])
        out_rows = [{c: (b.get(c) if c in b else None) for c in cols} for b in bindings[:limit + 1]]
        res = QueryResult(columns=cols, rows=out_rows[:limit], elapsed_ms=ms, sparql=q,
                          truncated=len(out_rows) > limit or (user_limit is not None and user_limit > limit and len(out_rows) >= limit))
    except (AttributeError, TypeError, ValueError):
        raise EndpointError(f"Endpoint « {ep.id} » : réponse illisible (JSON SPARQL attendu).", 502) from None
    return res
