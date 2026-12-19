"""Individus chargés à la demande, guidés par la portée (L75, D-L75-01 À CONFIRMER par Jerem).

Idée : « vehicle model made by renault or toyota ». Le modèle dit que `madeBy` a pour portée `Brand`. Plutôt que de chercher « renault »
par expression régulière dans le nom des marques, on charge UNE fois les individus de `Brand` (comptage, puis pages), on les garde pour
la session et « renault » devient l'IRI `am:brand_renault` : le SPARQL utilise `VALUES ?brand { … }`.

Ce module ne contient que des fonctions pures et le cache : aucun import de rdflib, aucune requête réseau (l'exécution passe par la
route du serveur, avec les mêmes contrôles que `/query/run` : projet, rôle, endpoint nommé, lecture seule, bornes, débit).

- **Requêtes** de chargement (``count_query``, ``page_query``, ``prefix_query``) : IRI validées et compactées par ``guided._Terms``,
  libellé cherché passé par ``accent_regex`` (lettres et chiffres seulement, aucun métacaractère), jamais de texte brut concaténé.
- **Lignes** de réponse (``parse_rows``) : données NON FIABLES. IRI validée (``valid_iri``, 500 caractères), libellés nettoyés
  (caractères de contrôle remplacés, 200 caractères, 8 par individu), nœuds anonymes et littéraux sans texte ignorés.
- **Cache** (``IndividualCache``) : borné (entrées, individus au total), durée de vie, clé = (compte, projet, source, classe) pour
  qu'un lecteur ne reçoive jamais ce qu'un autre a chargé avec d'autres droits.
- **Seuil** : au-delà de ``max_complete()`` individus dans une classe, pas de chargement complet ; recherche par préfixe à la demande,
  ``LIMIT`` bas (``prefix_limit``).
"""
from __future__ import annotations

import os
import re
import threading
import time
from typing import Any, Optional

from ..core.iris import RDFS, local_name
from .constants import CONSTANTS
from .guided import GuidedError, _Terms, default_prefixes, valid_iri
from .vocabulary import Vocabulary, individual_key

CFG = CONSTANTS["individuals"]
SKOS_PREF = "http://www.w3.org/2004/02/skos/core#prefLabel"
SKOS_ALT = "http://www.w3.org/2004/02/skos/core#altLabel"
MAX_IRI = 500
_NAMEISH = re.compile(r"(display|name|label|title|designation|nom|libelle)", re.I)
_CTRL = re.compile(r"[\x00-\x1f\x7f-\x9f  ]+")
# S-L75-02/03 : demi-substituts isolés (UnicodeEncodeError en aval : réponse 500 et ensemble empoisonné dans le cache), contrôles C1,
# séparateurs de ligne, marques bidirectionnelles et caractères invisibles : refusés dans une IRI, retirés d'un libellé.
_BAD_IRI = re.compile("[\x7f-\x9f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ud800-\udfff]")
_FORMAT = re.compile("[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ud800-\udfff]")
_LANG = re.compile(r"^([A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*)?$")


def max_complete() -> int:
    """Seuil de chargement complet d'une classe : ``ONTOFORGE_INDIVIDUALS_MAX_COMPLETE`` borné par les constantes (valeur illisible : défaut)."""
    lo, hi, dflt = CFG["max_complete_min"], CFG["max_complete_ceiling"], CFG["max_complete_default"]
    try:
        n = int(os.environ.get("ONTOFORGE_INDIVIDUALS_MAX_COMPLETE", dflt))
    except ValueError:
        n = dflt
    return max(lo, min(hi, n))


# ------------------------------------------------------------------------------------------ requêtes

def scope_classes(v: Vocabulary, cls: str) -> list[str]:
    """La classe puis ses sous-classes (triées), au plus ``max_scope_classes`` : les individus d'une sous-classe sont des individus de
    la classe. Classe inconnue du vocabulaire : elle seule."""
    rest = sorted(v.down(cls) - {cls}) if cls in v.classes else []
    return [cls, *rest][: CFG["max_scope_classes"]]


def label_props(v: Vocabulary, cls: str) -> list[str]:
    """Propriétés qui portent le libellé d'un individu de `cls` : rdfs:label, skos:prefLabel, skos:altLabel, puis les attributs textuels
    « nom » de la classe (``brandName``), comme la recherche libre (``paths._name_prop``)."""
    out = [RDFS + "label", SKOS_PREF, SKOS_ALT]
    nav = v.navigation.get(cls) or {}
    kinds = nav.get("attribute_kinds", {})
    for a in nav.get("attributes", []):
        kind = kinds.get(a) or (v.attributes.get(a) or {}).get("value_kind", "other")
        if kind == "text" and _NAMEISH.search(local_name(a)) and a not in out:
            out.append(a)
    return out[:8]


def _values(t: _Terms, var: str, iris: list[str]) -> str:
    return f"VALUES ?{var} {{ {' '.join(t.iri(i) for i in iris)} }}"


def _terms(v: Vocabulary) -> _Terms:
    return _Terms(default_prefixes(v, v.prefixes))


def _typing(t: _Terms, classes: list[str]) -> str:
    return f"{_values(t, 'c', classes)} ?s a ?c . FILTER(isIRI(?s))"


def count_query(v: Vocabulary, cls: str) -> str:
    """Nombre d'individus de la classe (sous-classes comprises) dans la source interrogée."""
    t = _terms(v)
    body = f"SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE {{ {_typing(t, scope_classes(v, cls))} }}"
    return t.header() + body + "\n"


def page_query(v: Vocabulary, cls: str, offset: int, size: int) -> str:
    """Une page de `size` individus (triés par IRI) avec leurs libellés : lignes (s, p, l), une par libellé."""
    t = _terms(v)
    size, offset = max(1, min(int(size), CFG["page_individuals"])), max(0, int(offset))
    body = (f"SELECT ?s ?p ?l WHERE {{ {{ SELECT DISTINCT ?s WHERE {{ {_typing(t, scope_classes(v, cls))} }} ORDER BY ?s "
            f"LIMIT {size} OFFSET {offset} }} {_values(t, 'p', label_props(v, cls))} ?s ?p ?l . FILTER(isLiteral(?l)) }}")
    return t.header() + body + "\n"


def prefix_pattern(term: str) -> str:
    """Motif XPath « commence par » pour un mot tapé : mots de la clé de rapprochement séparés par des signes quelconques, chaque
    lettre repliée (accents, casse) par ``search.accent_regex`` ; vide si rien de cherchable."""
    from .search import accent_regex   # import tardif : search importe ce module
    ws = individual_key(term).split()
    pats = [accent_regex(w) for w in ws]
    return "^" + "[^A-Za-z0-9]+".join(pats) if ws and all(pats) else ""


def prefix_query(v: Vocabulary, cls: str, term: str, limit: Optional[int] = None) -> Optional[str]:
    """Individus dont un libellé COMMENCE par `term` (les libellés les plus courts d'abord : l'exact avant « Renault Trucks »), au plus
    `limit` (``prefix_limit``). None si le mot n'a rien de cherchable."""
    pat = prefix_pattern(term)
    if not pat:
        return None
    t = _terms(v)
    n = max(1, min(int(limit or CFG["prefix_limit"]), CFG["prefix_limit"]))
    props = label_props(v, cls)
    body = (f"SELECT ?s ?p ?l WHERE {{ {{ SELECT ?s (MIN(STRLEN(STR(?m))) AS ?len) WHERE {{ {_typing(t, scope_classes(v, cls))} "
            f"{_values(t, 'q', props)} ?s ?q ?m . FILTER(isLiteral(?m)) FILTER(REGEX(STR(?m), {t.string(pat)}, \"i\")) }} "
            f"GROUP BY ?s ORDER BY ?len ?s LIMIT {n} }} {_values(t, 'p', props)} ?s ?p ?l . FILTER(isLiteral(?l)) }}")
    return t.header() + body + "\n"


# ------------------------------------------------------------------------------------------ lignes -> individus

def clean_label(s: Any) -> str:
    """Libellé nettoyé : texte, caractères de contrôle remplacés par une espace, bords rognés, ``max_label_chars`` caractères."""
    if not isinstance(s, str):
        return ""
    return _CTRL.sub(" ", _FORMAT.sub("", s)).strip()[: CFG["max_label_chars"]]


def parse_rows(rows: list[dict[str, Any]], limit: Optional[int] = None) -> list[dict[str, Any]]:
    """Lignes JSON SPARQL (s, p, l) -> individus {iri, labels, alt_labels?} (forme `individual_item` du contrat), dans l'ordre de première
    apparition. Les lignes sont des données non fiables : tout ce qui n'est pas une IRI valide ou un littéral non vide est ignoré."""
    by: dict[str, dict[str, Any]] = {}
    cap = limit if limit is not None else CFG["max_complete_ceiling"]
    for r in rows:
        s, p, lit = r.get("s") or {}, r.get("p") or {}, r.get("l") or {}
        iri = s.get("value")
        if s.get("type") != "uri" or not isinstance(iri, str) or len(iri) > MAX_IRI or not valid_iri(iri) or _BAD_IRI.search(iri):
            continue
        text = clean_label(lit.get("value"))
        if not text:
            continue
        lang = lit.get("xml:lang") or ""
        lang = lang if isinstance(lang, str) and _LANG.match(lang) else ""
        it = by.get(iri)
        if it is None:
            if len(by) >= cap:
                continue
            it = by[iri] = {"iri": iri, "labels": {}, "alt_labels": {}, "_n": 0}
        if it["_n"] >= CFG["max_labels_per_individual"]:
            continue
        it["_n"] += 1
        pred = p.get("value")
        if pred != SKOS_ALT and lang not in it["labels"]:
            it["labels"][lang] = text
        elif text not in it["alt_labels"].setdefault(lang, []) and text != it["labels"].get(lang):
            it["alt_labels"][lang].append(text)
    out = []
    for it in by.values():
        it.pop("_n")
        if not it["labels"] and it["alt_labels"]:   # seulement des libellés alternatifs : le premier sert de libellé
            lg, vals = next(iter(it["alt_labels"].items()))
            it["labels"][lg] = vals.pop(0)
        it["alt_labels"] = {k: v for k, v in it["alt_labels"].items() if v}
        if not it["alt_labels"]:
            del it["alt_labels"]
        out.append(it)
    return out


def count_from_rows(rows: list[dict[str, Any]]) -> Optional[int]:
    try:
        n = int(((rows[0] if rows else {}).get("n") or {}).get("value"))
    except (TypeError, ValueError):
        return None
    return n if n >= 0 else None


def fold_terms(texts: list[str]) -> list[str]:
    """Clés distinctes (``individual_key``) des mots tapés, vides écartées, au plus ``max_terms_per_class``."""
    return list(dict.fromkeys(k for k in (individual_key(x) for x in texts) if k))[: CFG["max_terms_per_class"]]


def new_set(items: list[dict[str, Any]], total: Optional[int], complete: bool, looked_up: Optional[list[str]] = None) -> dict[str, Any]:
    out: dict[str, Any] = {"items": items, "total": total if total is not None else len(items), "complete": complete}
    if looked_up:
        out["looked_up"] = looked_up[:200]
    return out


def merge_set(old: dict[str, Any], items: list[dict[str, Any]], looked_up: list[str]) -> dict[str, Any]:
    """Ajoute à un ensemble incomplet les individus d'une recherche par préfixe (sans doublon d'IRI) et le terme cherché."""
    have = {i["iri"] for i in old["items"]}
    merged = [*old["items"], *[i for i in items if i["iri"] not in have]]
    cap = min(CFG["max_complete_ceiling"], max(max_complete(), 1000))
    lu = list(dict.fromkeys([*old.get("looked_up", []), *looked_up]))
    return new_set(merged[:cap], old.get("total"), False, lu)


# ------------------------------------------------------------------------------------------ cache

class IndividualCache:
    """Cache en mémoire, borné, des ensembles d'individus par (compte, projet, source, classe).

    Détruit à la fin de session (``drop_user``), au changement de projet (``drop_project``) ou à la demande (« Rafraîchir »).
    Bornes : ``max_entries`` ensembles, ``max_items`` individus au total (les plus anciens partent d'abord), durée de vie ``ttl_s``
    (ensemble vide : ``empty_ttl_s``, court, pour qu'un chargement de données soit vu vite)."""

    def __init__(self, max_entries: int = 64, max_items: int = 300_000, ttl_s: float = 900.0, empty_ttl_s: float = 30.0,
                 max_chars: int = 40_000_000) -> None:
        self.max_entries, self.max_items, self.ttl_s, self.empty_ttl_s = max_entries, max_items, ttl_s, empty_ttl_s
        self.max_chars = max_chars   # S-L75-01 : borne en caractères (IRI + libellés) : 300 000 individus « pleins » pèseraient ~1 Go
        self._d: dict[tuple, dict[str, Any]] = {}
        self._lock = threading.Lock()

    def _now(self) -> float:
        return time.monotonic()

    def get(self, key: tuple, stamp: Any = None) -> Optional[dict[str, Any]]:
        with self._lock:
            e = self._d.get(key)
            if e is None:
                return None
            ttl = self.empty_ttl_s if not e["set"]["items"] and e["set"]["complete"] else self.ttl_s
            if e["stamp"] != stamp or self._now() - e["at"] > ttl:
                self._d.pop(key, None)
                return None
            e["at"] = self._now() if e["set"]["items"] else e["at"]   # usage = prolongation (sauf négatif)
            self._d[key] = self._d.pop(key)   # le plus récent en dernier
            return e

    @staticmethod
    def _weight(it: dict[str, Any]) -> int:
        return len(it["iri"]) + sum(len(x) for x in (it.get("labels") or {}).values()) \
            + sum(len(x) for xs in (it.get("alt_labels") or {}).values() for x in xs) + 64

    def _chars(self) -> int:
        return sum(e["w"] for e in self._d.values())

    def put(self, key: tuple, value: dict[str, Any], stamp: Any = None) -> dict[str, Any]:
        w, keep = 0, 0
        for it in value["items"]:
            w += self._weight(it)
            if w > self.max_chars // 2:   # un seul ensemble ne prend jamais plus de la moitié de la borne : le reste n'est pas gardé
                break
            keep += 1
        if keep < len(value["items"]):
            value = {**value, "items": value["items"][:keep], "complete": False}
            w = sum(self._weight(it) for it in value["items"])
        e = {"set": value, "stamp": stamp, "at": self._now(), "keys": {}, "w": w}
        with self._lock:
            self._d.pop(key, None)
            self._d[key] = e
            while len(self._d) > self.max_entries or self._total() > self.max_items or self._chars() > self.max_chars:
                if len(self._d) <= 1:
                    break
                self._d.pop(next(iter(self._d)))
        return e

    def _total(self) -> int:
        return sum(len(e["set"]["items"]) for e in self._d.values())

    def drop(self, pred: Any) -> int:
        with self._lock:
            ks = [k for k in self._d if pred(k)]
            for k in ks:
                self._d.pop(k, None)
            return len(ks)

    def drop_project(self, pid: str) -> int:
        return self.drop(lambda k: k[1] == pid)

    def drop_user(self, user: str) -> int:
        return self.drop(lambda k: k[0] == user)

    def clear(self) -> None:
        with self._lock:
            self._d.clear()

    def __len__(self) -> int:
        return len(self._d)

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {"entries": len(self._d), "items": self._total(), "chars": self._chars()}


__all__ = ["CFG", "IndividualCache", "GuidedError", "clean_label", "count_from_rows", "count_query", "fold_terms", "label_props", "max_complete",
           "merge_set", "new_set", "page_query", "parse_rows", "prefix_pattern", "prefix_query", "scope_classes"]
