"""Extraction de la table de candidats du prototype « Devinette » (L77, D-L77-01 À CONFIRMER par Jerem).

``execute(sparql, limit) -> QueryResult`` est celle que la route a obtenue avec les MÊMES contrôles que ``/query/run`` (projet, rôle,
endpoint nommé, lecture seule, bornes de lignes et de délai, SSRF strict) : ce module n'ouvre aucune connexion et n'importe pas rdflib.
Les requêtes ne contiennent que des IRI validées par ``guided._Terms`` et des entiers : aucune valeur de l'utilisateur ni du triplestore
n'est jamais recopiée dans du SPARQL. Les lignes reçues sont des données NON FIABLES (IRI validées, libellés nettoyés, nombres bornés).

Cache : par (compte, projet, source, classe, langue), 8 tables, 5 minutes, signature de source comme L75 ; jamais partagé entre comptes.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Any, Callable, Optional

from ..core.iris import RDF, RDFS, local_name
from . import individuals as ind
from .akinator import MAX_CANDIDATES, MAX_VALUES_PER_CELL, AkinatorError, Table
from .endpoint import CappedError, QueryResult
from .guided import _Terms, default_prefixes, valid_iri
from .vocabulary import Vocabulary

log = logging.getLogger("ontoforge.akinator")
Execute = Callable[[str, int], QueryResult]
RDF_TYPE = RDF + "type"
PAGE_ROWS = 5000
START_PAGE = 300            # individus par page au départ (divisé par deux si la page dépasse le plafond de lignes)
MIN_PAGE = 25
MAX_ROWS = 200_000          # lignes (individu, propriété, valeur) au total
DEADLINE_S = 25.0
MAX_ATTRS, MAX_RELS, MAX_TARGETS = 12, 8, 3000
LABEL_CHUNK = 150
MIN_LABEL_CHUNK = 20
# L95 (D-L95-03) : arrêt propre quand la source plafonne même les plus petits paquets (message clair, jamais le code brut du fils)
TOO_HEAVY = "Chargement trop lourd pour la source (mémoire ou temps de calcul plafonnés) : choisissez une classe plus petite ou réessayez."


def features(v: Vocabulary, cls: str) -> tuple[list[str], dict[str, str], list[str], list[str]]:
    """(attributs, genres, relations sortantes, sous-classes) de la classe, d'après le vocabulaire (bornés)."""
    nav = v.navigation.get(cls) or {}
    kinds_nav = nav.get("attribute_kinds", {})
    attrs = list(dict.fromkeys(nav.get("attributes", [])))[:MAX_ATTRS]
    kinds = {a: kinds_nav.get(a) or (v.attributes.get(a) or {}).get("value_kind", "other") for a in attrs}
    rels = [e["property"] for e in nav.get("outgoing", []) if not e.get("inverse")]
    rels = list(dict.fromkeys(rels))[:MAX_RELS]
    subs = ind.scope_classes(v, cls)[1:]
    return attrs, kinds, rels, subs


def _t(v: Vocabulary) -> _Terms:
    return _Terms(default_prefixes(v, v.prefixes))


def page_query(v: Vocabulary, cls: str, props: list[str], offset: int, size: int) -> str:
    t = _t(v)
    size, offset = max(1, min(int(size), START_PAGE)), max(0, int(offset))
    vals = " ".join(t.iri(p) for p in props)
    body = (f"SELECT ?s ?p ?o WHERE {{ {{ SELECT DISTINCT ?s WHERE {{ {ind._typing(t, ind.scope_classes(v, cls))} }} ORDER BY ?s "
            f"LIMIT {size} OFFSET {offset} }} VALUES ?p {{ {vals} }} ?s ?p ?o . FILTER(isIRI(?o) || isLiteral(?o)) }}")
    return t.header() + body + "\n"


def labels_query(v: Vocabulary, iris: list[str], props: list[str]) -> str:
    t = _t(v)
    body = (f"SELECT ?s ?p ?l WHERE {{ VALUES ?s {{ {' '.join(t.iri(i) for i in iris)} }} VALUES ?p {{ {' '.join(t.iri(p) for p in props)} }} "
            f"?s ?p ?l . FILTER(isLiteral(?l)) }}")
    return t.header() + body + "\n"


def _good_iri(x: Any) -> bool:
    return isinstance(x, str) and len(x) <= ind.MAX_IRI and valid_iri(x) and not ind._BAD_IRI.search(x)


def build_table(v: Vocabulary, cls: str, execute: Execute, lang: str) -> Table:
    """Table des individus de `cls` (sous-classes comprises). Lève ``AkinatorError`` (classe trop grande, source trop lourde) ou
    ``EndpointError`` (propagée par l'exécuteur)."""
    try:
        cnt = execute(ind.count_query(v, cls), 1)
    except CappedError:
        raise AkinatorError(TOO_HEAVY, 503, "too_heavy") from None
    total = ind.count_from_rows(cnt.rows)
    if total is None:
        raise AkinatorError("Comptage des individus illisible.", 502, "source")
    if total > MAX_CANDIDATES:
        raise AkinatorError(f"Classe trop grande ({total} individus ; au plus {MAX_CANDIDATES}).", 413, "too_many")
    attrs, kinds, rels, subs = features(v, cls)
    label_props = ind.label_props(v, cls)
    props = list(dict.fromkeys([*label_props, *attrs, *rels, RDF_TYPE]))
    in_scope = set(subs)
    by: dict[str, dict[str, Any]] = {}
    label_rows: list[dict[str, Any]] = []
    t0, off, step, nrows = time.monotonic(), 0, START_PAGE, 0
    while off < total:
        if time.monotonic() - t0 > DEADLINE_S:
            raise AkinatorError("Chargement trop long : choisissez une classe plus petite.", 504, "too_heavy")
        try:
            res = execute(page_query(v, cls, props, off, step), PAGE_ROWS)
        except CappedError:   # L95 : paquet plus petit, puis arrêt propre
            if step <= MIN_PAGE:
                raise AkinatorError(TOO_HEAVY, 503, "too_heavy") from None
            step //= 2
            continue
        if res.truncated:
            if step <= MIN_PAGE:
                raise AkinatorError("Les individus ont trop de valeurs : choisissez une classe plus petite.", 413, "too_heavy")
            step //= 2
            continue
        nrows += len(res.rows)
        if nrows > MAX_ROWS:
            raise AkinatorError("Trop de valeurs à examiner : choisissez une classe plus petite.", 413, "too_heavy")
        for r in res.rows:
            s, p, o = r.get("s") or {}, (r.get("p") or {}).get("value"), r.get("o") or {}
            iri = s.get("value")
            if s.get("type") != "uri" or not _good_iri(iri) or not isinstance(p, str):
                continue
            c = by.setdefault(iri, {"iri": iri, "label": "", "attrs": {}, "rels": {}, "types": []})
            if p in label_props:
                if o.get("type") == "literal":
                    label_rows.append({"s": s, "p": r["p"], "l": o})
            elif p == RDF_TYPE:
                if o.get("type") == "uri" and o.get("value") in in_scope and o["value"] not in c["types"]:
                    c["types"].append(o["value"])
            elif p in rels and p not in kinds:
                tv = o.get("value")
                if o.get("type") == "uri" and _good_iri(tv) and len(c["rels"].setdefault(p, [])) < MAX_VALUES_PER_CELL and tv not in c["rels"][p]:
                    c["rels"][p].append(tv)
            elif p in kinds and o.get("type") == "literal":
                txt = ind.clean_label(o.get("value"))
                cell = c["attrs"].setdefault(p, [])
                if txt and len(cell) < MAX_VALUES_PER_CELL and txt not in cell:
                    cell.append(txt)
        off += step
    names = {it["iri"]: v.item_label(it) for it in ind.parse_rows(label_rows)}
    for iri, c in by.items():
        c["label"] = names.get(iri) or local_name(iri)
    cands = sorted(by.values(), key=lambda c: (c["label"].lower(), c["iri"]))[:MAX_CANDIDATES]
    # libellés : propriétés, classes, cibles des relations
    labels: dict[str, str] = {p: v.label(p) for p in [*attrs, *rels]}
    labels.update({c: v.label(c) for c in [cls, *subs]})
    targets = list(dict.fromkeys(x for c in cands for tg in c["rels"].values() for x in tg))[:MAX_TARGETS]
    if targets:
        tprops = list(label_props)
        for r in rels:
            for e in (v.navigation.get(cls) or {}).get("outgoing", []):
                if e["property"] == r:
                    for tc in e.get("targets", [])[:3]:
                        tprops += [x for x in ind.label_props(v, tc) if x not in tprops]
        tprops = tprops[:12]
        i, chunk = 0, LABEL_CHUNK
        while i < len(targets):
            if time.monotonic() - t0 > DEADLINE_S:
                break   # libellés des cibles : facultatifs (le nom local reste affiché), jamais une erreur
            try:
                res = execute(labels_query(v, targets[i:i + chunk], tprops), PAGE_ROWS)
            except CappedError:   # L95 : paquet plus petit ; au plus petit, les cibles restantes gardent leur nom local
                if chunk <= MIN_LABEL_CHUNK:
                    break
                chunk //= 2
                continue
            for it in ind.parse_rows(res.rows):
                labels[it["iri"]] = v.item_label(it)
            i += chunk
    return Table(cands, kinds, labels)


# ------------------------------------------------------------------------------------------ cache

class TableCache:
    """Tables gardées quelques minutes, par (compte, projet, source, classe, langue) : jamais servies à un autre compte."""

    def __init__(self, max_entries: int = 8, ttl_s: float = 300.0) -> None:
        self.max_entries, self.ttl_s = max_entries, ttl_s
        self._d: dict[tuple, tuple[float, Any, Table]] = {}
        self._lock = threading.Lock()

    def get(self, key: tuple, stamp: Any) -> Optional[Table]:
        with self._lock:
            e = self._d.get(key)
            if e is None:
                return None
            if e[1] != stamp or time.monotonic() - e[0] > self.ttl_s:
                self._d.pop(key, None)
                return None
            return e[2]

    def put(self, key: tuple, stamp: Any, t: Table) -> None:
        with self._lock:
            self._d.pop(key, None)
            self._d[key] = (time.monotonic(), stamp, t)
            while len(self._d) > self.max_entries:
                self._d.pop(next(iter(self._d)))

    def drop(self, pred: Callable[[tuple], bool]) -> int:
        with self._lock:
            ks = [k for k in self._d if pred(k)]
            for k in ks:
                self._d.pop(k, None)
            return len(ks)

    def drop_user(self, user: str) -> int:
        return self.drop(lambda k: k[0] == user)

    def drop_project(self, pid: str) -> int:
        return self.drop(lambda k: k[1] == pid)

    def __len__(self) -> int:
        return len(self._d)


CACHE = TableCache()
_LOCKS: dict[tuple, threading.Lock] = {}
_GUARD = threading.Lock()


def ensure(v: Vocabulary, cls: str, execute: Execute, user: str, pid: str, source: str, stamp: Any, lang: str, refresh: bool = False) -> tuple[Table, bool]:
    """Table de `cls` (et vrai si elle vient du cache). Un seul chargement à la fois par clé."""
    key = (user, pid, source, cls, lang)
    with _GUARD:
        if len(_LOCKS) > 256:
            _LOCKS.clear()
        lock = _LOCKS.setdefault(key, threading.Lock())
    with lock:
        if refresh:
            CACHE.drop(lambda k: k == key)
        t = CACHE.get(key, stamp)
        if t is not None:
            return t, True
        t = build_table(v, cls, execute, lang)
        CACHE.put(key, stamp, t)
        log.info("devinette : table classe=%s candidats=%d", cls.rsplit("/", 1)[-1][:40], t.n)
        return t, False
