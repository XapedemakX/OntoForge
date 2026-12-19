"""Chargement des individus d'une classe par une fonction d'exécution fournie par l'hôte (L75).

``execute(sparql, limit) -> QueryResult`` est celle que la route a obtenue avec les MÊMES contrôles que ``/query/run`` (projet, rôle,
endpoint nommé, lecture seule revalidée, bornes de lignes et de délai, SSRF strict) : ce module n'ouvre aucune connexion, ne lit aucun
secret et ne lève que des ``EndpointError`` de l'exécuteur. Aucun import de rdflib.

Stratégie (D-L75-01) : comptage ; classe de taille au plus ``max_complete()`` : toutes les pages, gardées pour la session ; sinon, pas
de chargement complet : recherche par préfixe à la demande, ``LIMIT`` bas, par mot jamais cherché.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Any, Callable, Optional

from . import individuals as ind
from .endpoint import EndpointError, QueryResult
from .vocabulary import Vocabulary, individual_key

log = logging.getLogger("ontoforge.individuals")
Execute = Callable[[str, int], QueryResult]
PAGE_ROWS = 5000          # lignes (individu, libellé) par page : plafond de l'exécuteur
DEADLINE_S = 25.0         # durée totale d'un chargement complet

_LOCKS: dict[tuple, threading.Lock] = {}
_LOCKS_GUARD = threading.Lock()
CACHE = ind.IndividualCache()


def _lock(key: tuple) -> threading.Lock:
    with _LOCKS_GUARD:
        if len(_LOCKS) > 512:
            _LOCKS.clear()
        return _LOCKS.setdefault(key, threading.Lock())


def cache_key(user: str, pid: str, source: str, cls: str) -> tuple:
    return (user, pid, source, cls)


def cached_sets(user: str, pid: str, source: str, stamp: Any) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    """Ensembles déjà chargés pour (compte, projet, source) et leurs index : à passer à ``Vocabulary.with_individuals``."""
    sets: dict[str, dict[str, Any]] = {}
    ix: dict[str, Any] = {}
    with CACHE._lock:
        for k, e in list(CACHE._d.items()):
            if k[:3] == (user, pid, source) and e["stamp"] == stamp:
                sets[k[3]] = e["set"]
                if "ix" in e["keys"]:
                    ix[k[3]] = e["keys"]["ix"]
    return sets, ix


def remember_index(user: str, pid: str, source: str, vocab: Vocabulary) -> None:
    """Garde dans le cache les index construits pendant l'analyse (évite de les reconstruire à chaque frappe)."""
    with CACHE._lock:
        for cls, built in vocab._ikeys.items():
            e = CACHE._d.get((user, pid, source, cls))
            if e is not None and e["set"] is built["src"]:
                e["keys"]["ix"] = built


def _run(execute: Execute, sparql: str, limit: int) -> QueryResult:
    return execute(sparql, limit)


def _load_all(v: Vocabulary, cls: str, execute: Execute, total: int) -> dict[str, Any]:
    """Pages d'individus triés par IRI. Une page tronquée par le plafond de lignes de l'exécuteur est refaite avec moitié moins
    d'individus (jusqu'à 25) ; au-delà, ou après ``DEADLINE_S``, l'ensemble est rendu incomplet (jamais présenté comme exhaustif)."""
    items: list[dict[str, Any]] = []
    t0 = time.monotonic()
    step, off, complete = ind.CFG["page_individuals"], 0, True
    while off < total:
        if time.monotonic() - t0 > DEADLINE_S:
            complete = False
            break
        res = _run(execute, ind.page_query(v, cls, off, step), PAGE_ROWS)
        if res.truncated:
            if step <= 25:
                complete = False
                break
            step //= 2
            continue
        items.extend(ind.parse_rows(res.rows))
        off += step
    seen: set[str] = set()
    uniq = [i for i in items if not (i["iri"] in seen or seen.add(i["iri"]))]
    return ind.new_set(uniq, total, complete)


def _prefix(v: Vocabulary, cls: str, term: str, execute: Execute) -> list[dict[str, Any]]:
    q = ind.prefix_query(v, cls, term)
    if q is None:
        return []
    res = _run(execute, q, PAGE_ROWS)
    return ind.parse_rows(res.rows, limit=ind.CFG["prefix_limit"])


def ensure(v: Vocabulary, cls: str, terms: list[str], execute: Execute, user: str, pid: str, source: str, stamp: Any,
           refresh: bool = False) -> tuple[dict[str, Any], bool]:
    """Ensemble d'individus de `cls` (forme `individual_set`) et vrai s'il vient du cache. `terms` : mots à rapprocher (utiles si la
    classe dépasse le seuil). `refresh` : jette l'ensemble gardé et recharge. Propage ``EndpointError``."""
    key = cache_key(user, pid, source, cls)
    with _lock(key):
        if refresh:
            CACHE.drop(lambda k: k == key)
        e = CACHE.get(key, stamp)
        hit = e is not None
        if e is None:
            cnt = _run(execute, ind.count_query(v, cls), 1)
            total = ind.count_from_rows(cnt.rows)
            if total is None:
                raise EndpointError("Comptage des individus illisible.", 502)
            if total == 0:
                s = ind.new_set([], 0, True)
            elif total <= ind.max_complete():
                s = _load_all(v, cls, execute, total)
            else:
                s = ind.new_set([], total, False)
            e = CACHE.put(key, s, stamp)
            log.info("individus chargés classe=%s total=%d gardés=%d complet=%s", cls.rsplit("/", 1)[-1][:40], total, len(s["items"]), s["complete"])
        s = e["set"]
        if not s["complete"]:
            todo = [k for k in ind.fold_terms(terms) if k not in s.get("looked_up", [])]
            if todo:
                for k in todo:
                    s = ind.merge_set(s, _prefix(v, cls, k, execute), [k])
                e = CACHE.put(key, s, stamp)
                log.info("individus par préfixe classe=%s mots=%d gardés=%d", cls.rsplit("/", 1)[-1][:40], len(todo), len(s["items"]))
                hit = False
        return e["set"], hit


def suggest(v: Vocabulary, s: dict[str, Any], q: str, limit: int) -> list[dict[str, Any]]:
    """Individus de l'ensemble dont un libellé commence par `q` (comparaison par clé : accents, casse, séparateurs), triés par libellé ;
    `q` vide : les premiers par libellé."""
    k = individual_key(q)
    out = []
    for it in s["items"]:
        terms = [*(it.get("labels") or {}).values(), *[x for xs in (it.get("alt_labels") or {}).values() for x in xs]]
        if not k or any(individual_key(t).startswith(k) for t in terms):
            out.append({"iri": it["iri"], "label": v.item_label(it)})
    out.sort(key=lambda x: (individual_key(x["label"]), x["iri"]))
    return out[:limit]
