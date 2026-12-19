"""Vocabulaire QGI (L71) : lecture seule d'un document conforme à ``qgi/contracts/vocabulary.schema.json``.

C'est la seule source de connaissance du schéma pour la référence QGI : l'analyse de la phrase libre (``search.parse``,
``search.vocab``) et la génération SPARQL (``guided.to_sparql``) ne lisent plus l'ontologie d'OntoForge, seulement cet objet.
L'hôte calcule le document (OntoForge : ``vocabulary_export.vocabulary_from_project``) ; ici, aucun raisonnement OWL : les
domaines et portées *effectifs* (super-propriétés et inverses compris) et la navigation par classe (formes SHACL comprises)
arrivent tout faits.

Les méthodes reprennent, à l'identique, celles de ``builder.Suggester`` dont la recherche a besoin (``label``, ``up``, ``down``,
``applies``, ``target_classes``, ``for_class``) : mêmes règles, mêmes résultats sur un vocabulaire exporté du même projet
(test d'équivalence : ``tests/test_l71_vocabulary_reference.py``). L'ordre des listes compte quand il départage
(premier domaine, premier type d'un individu, ordre d'insertion de l'autocomplétion) : voir ``qgi/README.md``.
Module pur : ni pydantic, ni rdflib, ni modèle de projet.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Optional

from ..core.iris import OWL, RDF, RDFS, local_name
from ..core.names import to_ascii

SKOS = "http://www.w3.org/2004/02/skos/core#"
_UNDECLARED: dict[str, Any] = {"declared": False, "approximate": False, "all_of": [], "any_of": []}


def individual_key(text: str) -> str:
    """L75 : clé de rapprochement d'un mot tapé et du libellé d'un individu : NFC, ASCII (ligatures et accents repliés), minuscules,
    suites de lettres et de chiffres séparées par une espace (« Mann-Filter », « mann filter » et « MANN  FILTER » ont la même clé).
    Vide si rien de latin ni de chiffre : un tel mot n'est jamais rapproché d'un individu (repli sur l'expression régulière)."""
    return " ".join(re.findall(r"[a-z0-9]+", to_ascii(unicodedata.normalize("NFC", text)).lower()))


class Vocabulary:
    """Vue indexée d'un document de vocabulaire, pour une langue de libellés (`lang`)."""

    def __init__(self, doc: dict[str, Any], lang: str = "fr", _shared: Optional[dict[str, Any]] = None,
                 _ikeys: Optional[dict[str, dict[str, Any]]] = None) -> None:
        self.doc = doc
        self.lang = lang
        self.loaded: dict[str, dict[str, Any]] = doc.get("individuals") or {}   # L75 : individus chargés à la demande, par classe
        self._ikeys: dict[str, dict[str, Any]] = _ikeys if _ikeys is not None else {}
        s = _shared if _shared is not None else self._build(doc)
        self._s = s
        self.prefixes: dict[str, str] = s["prefixes"]
        self.classes: dict[str, dict[str, Any]] = s["classes"]
        self.relations: dict[str, dict[str, Any]] = s["relations"]
        self.attributes: dict[str, dict[str, Any]] = s["attributes"]
        self.individuals: dict[str, dict[str, Any]] = s["individuals"]
        self.literals: list[dict[str, Any]] = s["literals"]
        self.navigation: dict[str, dict[str, Any]] = s["navigation"]
        self.datatypes: set[str] = s["datatypes"]
        self._children: dict[str, list[str]] = s["children"]
        self._desc: dict[str, set[str]] = s["desc"]

    # ------------------------------------------------------------------ construction

    @staticmethod
    def _build(doc: dict[str, Any]) -> dict[str, Any]:
        classes = {c["iri"]: c for c in doc.get("classes", [])}
        children: dict[str, list[str]] = {}
        for iri, c in classes.items():
            for p in c.get("parents", []):
                children.setdefault(p, []).append(iri)
        return {
            "prefixes": dict(doc.get("prefixes", {})),
            "classes": classes,
            "relations": {r["iri"]: r for r in doc.get("relations", [])},
            "attributes": {a["iri"]: a for a in doc.get("attributes", [])},
            "individuals": {v["iri"]: v for v in doc.get("values", []) if v.get("kind") == "individual"},
            "literals": [v for v in doc.get("values", []) if v.get("kind") == "literal"],
            "navigation": dict(doc.get("navigation", {})),
            "datatypes": set(doc.get("datatypes", [])),
            "children": children,
            "desc": {},
        }

    def with_lang(self, lang: str) -> "Vocabulary":
        """Même vocabulaire (index partagés), autre langue de libellés."""
        return self if lang == self.lang else Vocabulary(self.doc, lang, self._s, self._ikeys)

    # ------------------------------------------------------------------ individus chargés à la demande (L75)

    def with_individuals(self, loaded: dict[str, dict[str, Any]], ikeys: Optional[dict[str, dict[str, Any]]] = None) -> "Vocabulary":
        """Même vocabulaire (index partagés) enrichi des individus `loaded` (clé = IRI de classe, forme `individual_set` du contrat).
        Ne modifie pas le vocabulaire reçu (il peut être partagé entre requêtes) ; `ikeys` : index déjà construits (cache serveur)."""
        merged = {**(self.doc.get("individuals") or {}), **loaded}
        return Vocabulary({**self.doc, "individuals": merged}, self.lang, self._s, {**self._ikeys, **(ikeys or {})})

    def individual_index(self, cls: str) -> dict[str, Any]:
        """{`keys`: clé de libellé -> IRI (ordre d'apparition, sans doublon), `items`: IRI -> item} de l'ensemble chargé pour `cls`."""
        hit = self._ikeys.get(cls)
        entry = self.loaded.get(cls)
        if entry is None:
            return {"keys": {}, "items": {}}
        if hit is not None and hit["src"] is entry:
            return hit
        keys: dict[str, list[str]] = {}
        items: dict[str, dict[str, Any]] = {}
        for it in entry.get("items", []):
            items[it["iri"]] = it
            for t in self.terms(it, with_local=False):
                k = individual_key(t)
                if k and it["iri"] not in keys.setdefault(k, []):
                    keys[k].append(it["iri"])
        out = {"src": entry, "keys": keys, "items": items}
        self._ikeys[cls] = out
        return out

    def individual_candidates(self, cls: str, text: str) -> list[dict[str, str]]:
        """Individus chargés de `cls` dont un libellé (toutes langues, altLabel compris) a la même clé que `text` : [{iri, label}]."""
        k = individual_key(text)
        ix = self.individual_index(cls)
        return [{"iri": i, "label": self.item_label(ix["items"][i])} for i in ix["keys"].get(k, [])] if k else []

    def item_label(self, e: dict[str, Any]) -> str:
        labels = e.get("labels") or {}
        return (labels.get(self.lang) or labels.get("en") or labels.get("") or next(iter(labels.values()), "")) or local_name(e["iri"])

    @classmethod
    def prefixes_only(cls, prefixes: dict[str, str]) -> "Vocabulary":
        return cls({"prefixes": dict(prefixes)})

    def __bool__(self) -> bool:   # jamais « faux » : `if vocab` équivaut à `if vocab is not None`
        return True

    # ------------------------------------------------------------------ libellés

    def entity(self, iri: str) -> Optional[dict[str, Any]]:
        """Entité nommée (classe, relation, attribut, individu), dans l'ordre de recherche de ``OntoModel.label``."""
        for coll in (self.classes, self.relations, self.attributes, self.individuals):
            e = coll.get(iri)
            if e is not None:
                return e
        return None

    def label(self, iri: str) -> str:
        """Libellé dans `lang`, sinon en, sinon sans langue, sinon le premier ; sinon le nom local (comme ``OntoModel.label``)."""
        for coll in (self.classes, self.relations, self.attributes, self.individuals):
            e = coll.get(iri)
            labels = e.get("labels") if e else None
            if labels:
                return labels.get(self.lang) or labels.get("en") or labels.get("") or next(iter(labels.values()))
        return local_name(iri)

    @staticmethod
    def terms(e: dict[str, Any], with_local: bool = True) -> list[str]:
        """Termes de recherche d'une entité : libellés (toutes langues), nom local, libellés alternatifs ; sans doublon ni vide."""
        ts = [*e.get("labels", {}).values(), *([local_name(e["iri"])] if with_local else [])]
        ts += [x for xs in e.get("alt_labels", {}).values() for x in xs]
        return list(dict.fromkeys(t for t in ts if t and t.strip()))

    # ------------------------------------------------------------------ hiérarchie

    def ancestors(self, c: str) -> list[str]:
        """Comme ``OntoModel.ancestors`` : fermeture de `parents`, owl:Thing exclu, parcours limité aux classes déclarées."""
        seen: list[str] = []
        stack = list(self.classes[c].get("parents", [])) if c in self.classes else []
        while stack:
            p = stack.pop()
            if p in seen or p == OWL + "Thing":
                continue
            seen.append(p)
            if p in self.classes:
                stack.extend(self.classes[p].get("parents", []))
        return seen

    def up(self, c: str) -> set[str]:
        return {c, *self.ancestors(c)} if c in self.classes else {c}

    def down(self, c: str) -> set[str]:
        if c not in self._desc:
            out: list[str] = []
            stack = list(self._children.get(c, []))
            while stack:
                x = stack.pop()
                if x not in out:
                    out.append(x)
                    stack.extend(self._children.get(x, []))
            self._desc[c] = {c, *out}
        return self._desc[c]

    # ------------------------------------------------------------------ domaines et portées effectifs

    def effective(self, p: str, side: str) -> dict[str, Any]:
        """{declared, approximate, all_of, any_of} du domaine (`domain`) ou de la portée (`range`) effectifs de `p`."""
        e = self.relations.get(p) or self.attributes.get(p)
        if e is None:
            return _UNDECLARED
        eff = e.get(f"effective_{side}")
        if eff is None:   # vocabulaire sans champ effectif (hôte minimal) : déclaration directe seulement
            own = list(e.get(side, []))
            return {"declared": bool(own), "approximate": False, "all_of": own, "any_of": []}
        return eff

    def applies(self, p: str, c: str, direction: str = "out") -> Optional[bool]:
        """True / False si le domaine (out) ou la portée (in) effectifs sont déclarés ; None sinon (comme ``Suggester.applies``).
        Pour un attribut, seul le sens « out » est défini (le vocabulaire ne porte pas de portée effective d'attribut)."""
        eff = self.effective(p, "domain" if direction == "out" else "range")
        if not eff["declared"]:
            return None
        if eff["approximate"]:
            return True
        up = self.up(c)
        return all(x in up for x in eff["all_of"]) and all(any(x in up for x in u) for u in eff["any_of"])

    def _ends(self, p: str, side: str) -> tuple[list[str], bool]:
        eff = self.effective(p, side)
        if not eff["declared"] or eff["approximate"]:
            return [], False
        sets = [self.down(x) for x in eff["all_of"]] + [set().union(*[self.down(u) for u in us]) for us in eff["any_of"]]
        return sorted(set.intersection(*sets)) if sets else [], True

    def is_direct(self, p: str, c: str, inverse: bool) -> bool:
        eff = self.effective(p, "domain" if inverse else "range")
        return c in eff["all_of"] or any(c in u for u in eff["any_of"])

    def _edge(self, c: Optional[str], p: str, inverse: bool) -> Optional[dict[str, Any]]:
        nav = self.navigation.get(c) if c else None
        if nav is None:
            return None
        return next((e for e in nav.get("incoming" if inverse else "outgoing", []) if e["property"] == p and e["inverse"] == inverse), None)

    def target_classes(self, p: str, from_class: Optional[str], inverse: bool = False) -> dict[str, Any]:
        """Classes de l'autre extrémité : navigation de `from_class` (formes SHACL comprises) si elle porte `p`, sinon calcul
        sur les domaines / portées effectifs ; toutes les classes si rien ne restreint."""
        edge = self._edge(from_class, p, inverse)
        if edge is not None:
            cands, restricted = list(edge["targets"]), bool(edge.get("targets_restricted"))
        else:
            cands, restricted = self._ends(p, "domain" if inverse else "range")
            if not restricted:
                cands = sorted(self.classes)
        return {"property": p, "inverse": inverse, "restricted": restricted,
                "targets": [{"iri": x, "label": self.label(x), "direct": self.is_direct(p, x, inverse)} for x in cands]}

    # ------------------------------------------------------------------ navigation d'une classe

    def for_class(self, c: str) -> dict[str, Any]:
        """Sous-ensemble de ``Suggester.for_class`` lu dans `navigation` : relations sortantes et entrantes (cibles, directes ou
        non), attributs filtrables avec leur type de valeur pour cette classe, plus le libellé (rdfs:label) synthétique."""
        if c not in self.classes:
            raise KeyError(c)
        nav = self.navigation.get(c)
        if nav is None:
            raise KeyError(c)

        def edges(es: list[dict[str, Any]]) -> list[dict[str, Any]]:
            return [{"iri": e["property"], "label": self.label(e["property"]), "inverse": e["inverse"],
                     "targets": [{"iri": t, "direct": self.is_direct(e["property"], t, e["inverse"])} for t in e["targets"]],
                     "targets_restricted": bool(e.get("targets_restricted"))} for e in es]
        kinds = nav.get("attribute_kinds", {})
        datas = [{"iri": a, "label": self.label(a), "value_kind": kinds.get(a) or (self.attributes.get(a) or {}).get("value_kind", "other")}
                 for a in nav.get("attributes", [])]
        datas.append({"iri": RDFS + "label", "label": {"fr": "libellé", "en": "label"}.get(self.lang, "label"), "value_kind": "text",
                      "synthetic": True})
        key = lambda e: (e["label"].lower(), e["iri"])  # noqa: E731
        return {"class": c, "outgoing": sorted(edges(nav.get("outgoing", [])), key=key),
                "incoming": sorted(edges(nav.get("incoming", [])), key=key), "data_properties": sorted(datas, key=key)}

    # ------------------------------------------------------------------ attributs

    def attribute_ranges(self, p: str) -> list[str]:
        """Datatypes déclarés de l'attribut, dans l'ordre (`ranges`, sinon `datatype`)."""
        a = self.attributes.get(p) or {}
        if a.get("ranges"):
            return list(a["ranges"])
        return [a["datatype"]] if a.get("datatype") else []

    def attribute_kind(self, p: str) -> str:
        return (self.attributes.get(p) or {}).get("value_kind", "other")


RDF_TYPE = RDF + "type"
