"""Export Neo4j Ontology Graph Specification (OGS) : PGModel (cible Neo4j) → document YAML ou JSON (L78).

Propriétaire : agent neo4j. Spécification lue dans `journal/L78/spec-ogs.md` (version visée : 3.0.0). Format de sortie
COMPLÉMENTAIRE du DDL Cypher : il ne remplace ni `schema.cypher` ni `ingest.cypher`, et n'est pas produit par `generate()`
de `targets/neo4j.py` (les sorties existantes ne changent pas).

Principes de sûreté :
- le document est construit en structures Python (dict, list, str, int, bool) puis sérialisé par PyYAML `safe_dump` ou
  `json.dumps` : aucune concaténation de texte dans une sortie ;
- toute chaîne issue de l'ontologie passe par `_s` (caractères de contrôle et demi-paires de substitution retirés, longueur bornée) ;
- toutes les tailles sont bornées (`LIMITS`) ; au-delà, l'information est tronquée et un avertissement le dit ;
- les noms de contraintes et d'index sont ceux de `schema.cypher` (même algorithme `_Names`, même ordre d'allocation).
"""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from typing import Any, Optional

import yaml

from ontoforge.core.names import to_ascii
from ontoforge.core.pg_model import EdgeType, NodeType, PGModel, PGProperty
from ontoforge.localize.gen import T, using_lang
from ontoforge.mapping.profiles.neo4j import PG_TO_CYPHER_TYPE
from ontoforge.targets.neo4j import IRI_MARKER, _dep, _Model, _Names, _snake

__all__ = ["OGS_SPEC_VERSION", "OGS_SCHEMA_URI", "LIMITS", "OgsTooLarge", "build", "dump", "export", "validate_rules"]

OGS_SPEC_VERSION = "3.0.0"  # version de la spécification visée (À VÉRIFIER : une version majeure suivante est plausible)
OGS_SCHEMA_URI = f"https://neo4j.com/docs/ontology-graph-spec/{OGS_SPEC_VERSION}/schema.json"
TOOL_KEY = "ontoforge"  # clé de regroupement des données personnalisées (convention de la spec : nom de l'outil)

LIMITS = {
    "model_name": 256, "model_description": 65536, "description": 1024,  # limites de la spécification (points de code)
    "property_key": 256, "constraint_name": 800,
    "custom_text": 2048,  # nos propres plafonds pour les données personnalisées
    "model_version": 64,
    "findings": 1000, "validations_per_element": 200, "materializations": 500, "reference_values": 500, "warnings": 400,
    "document_bytes": 16 * 1024 * 1024,
}


class OgsTooLarge(ValueError):
    """Le document dépasse `LIMITS['document_bytes']`."""


# ---------------------------------------------------------------------------
# Chaînes et identifiants
# ---------------------------------------------------------------------------
_CTRL = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff\ufffe\uffff]")


def _s(text: Any, limit: int = 0) -> str:
    """Chaîne sûre : sans caractère de contrôle (hors tabulation et saut de ligne) ni demi-paire de substitution ; bornée."""
    s = _CTRL.sub("\ufffd", str(text if text is not None else ""))
    s = s.replace("\u2028", " ").replace("\u2029", " ")  # séparateurs de ligne Unicode : jamais dans un scalaire YAML en bloc
    if limit and len(s) > limit:
        s = s[: limit - 1] + "…"
    return s


def _slug(name: str, fallback: str) -> str:
    """Identifiant kebab-case ASCII (`[a-z0-9-]`, 1 à 64 caractères) : PascalCase et séparateurs → tirets."""
    s = to_ascii(unicodedata.normalize("NFKC", _s(name)))
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1-\2", s)
    s = re.sub(r"[^A-Za-z0-9]+", "-", s).strip("-").lower()[:64].strip("-")
    return s or fallback


def _cname(name: str) -> str:
    """Nom de contrainte ou d'index borné à 800 caractères (limite de la spécification) ; suffixe de hachage si coupé (unicité conservée)."""
    n = _s(name)
    if len(n) <= LIMITS["constraint_name"]:
        return n
    return n[: LIMITS["constraint_name"] - 9] + "_" + hashlib.sha1(n.encode("utf-8", "replace")).hexdigest()[:8]


class _Ids:
    def __init__(self) -> None:
        self.used: set[str] = set()

    def get(self, base: str) -> str:
        name, i = base, 2
        while name in self.used:
            suffix = f"-{i}"
            name, i = base[: 64 - len(suffix)] + suffix, i + 1
        self.used.add(name)
        return name


_HTTP = re.compile(r"^https?://[^\s]{1,2000}$")


def _json_safe(v: Any, depth: int = 0) -> Any:
    """Valeur compatible YAML / JSON, sans `null` (interdit dans les données personnalisées), sans type exotique."""
    if depth > 6:
        return _s(v, LIMITS["custom_text"])
    if isinstance(v, bool) or isinstance(v, int):
        return v
    if isinstance(v, float):
        return v if v == v and v not in (float("inf"), float("-inf")) else _s(v)
    if isinstance(v, str):
        return _s(v, LIMITS["custom_text"])
    if isinstance(v, dict):
        return {_s(k, 128): _json_safe(x, depth + 1) for k, x in v.items() if x is not None}
    if isinstance(v, (list, tuple, set, frozenset)):
        items = sorted(v, key=str) if isinstance(v, (set, frozenset)) else list(v)
        return [_json_safe(x, depth + 1) for x in items[:LIMITS["validations_per_element"]] if x is not None]
    return _s(v, LIMITS["custom_text"])


def _compact(d: dict) -> dict:
    return {k: v for k, v in d.items() if v not in (None, "", [], {})}


# ---------------------------------------------------------------------------
# Avertissements
# ---------------------------------------------------------------------------
class _Warn:
    """Collecte d'avertissements `{code, kind, subject?, message, findings?}` : `kind` ∈ loss | approx | info."""

    def __init__(self) -> None:
        self.items: list[dict[str, Any]] = []
        self.truncated = 0

    def add(self, code: str, kind: str, message: str, subject: Optional[str] = None, findings: Optional[list[str]] = None) -> None:
        if len(self.items) >= LIMITS["warnings"]:
            self.truncated += 1
            return
        self.items.append(_compact({"code": code, "kind": kind, "subject": _s(subject, 256) if subject else None,
                                    "message": _s(message, 600), "findings": [_s(f, 256) for f in (findings or [])[:20]]}))


# ---------------------------------------------------------------------------
# Types
# ---------------------------------------------------------------------------
def _ogs_type(p: PGProperty) -> str:
    t = PG_TO_CYPHER_TYPE.get(p.type, "STRING")
    return f"LIST<{t}>" if p.is_list else t


def _end(card: str) -> dict[str, int]:
    """Cardinalité OntoForge (`0..1`, `1`, `0..*`, `1..*`) → extrémité OGS (`count` ou `min_count` / `max_count`)."""
    return {"0..1": {"min_count": 0, "max_count": 1}, "1": {"count": 1}, "1..*": {"min_count": 1}}.get(card, {})


# ---------------------------------------------------------------------------
# Construction
# ---------------------------------------------------------------------------
class _Builder:
    def __init__(self, pg: PGModel) -> None:
        self.pg = pg
        self.m = _Model(pg)
        self.w = _Warn()
        self.names = _Names()  # même allocation que `_schema` : mêmes noms que schema.cypher
        self.node_ids: dict[str, str] = {}
        ids = _Ids()
        for nt in self.m.nodes:
            self.node_ids[nt.name] = ids.get(_slug(nt.labels[0] if nt.labels else nt.name, "node"))
        self.cnames_enterprise = False
        self.by_node: dict[str, list] = {}
        self.by_edge: dict[str, list] = {}
        for v in sorted(pg.validations, key=lambda x: x.id):  # triées une seule fois (déterminisme, coût linéaire)
            if v.edge_type:
                self.by_edge.setdefault(v.edge_type, []).append(v)
            elif v.node_type:
                self.by_node.setdefault(v.node_type, []).append(v)
        self.edge_count: dict[str, int] = {}
        for e in self.m.edges:
            self.edge_count[e.name] = self.edge_count.get(e.name, 0) + 1
        self.desc_cut = 0
        self.nodes: dict[str, dict] = {}
        self.rels: dict[str, dict] = {}

    # -- briques --------------------------------------------------------------------------------
    def desc(self, text: Optional[str]) -> Optional[str]:
        if not text:
            return None
        s = _s(text)
        if len(s) > LIMITS["description"]:
            self.desc_cut += 1
            s = s[: LIMITS["description"] - 1] + "…"
        return s

    def pkey(self, name: str) -> str:
        k = _s(name, LIMITS["property_key"]).strip()
        return k or "_"

    def prop(self, p: PGProperty, lab: str) -> tuple[dict, dict]:
        """Propriété OGS + données personnalisées de la propriété (rangées par l'appelant dans `custom` du porteur)."""
        out: dict[str, Any] = {"type": _ogs_type(p)}
        extra: dict[str, Any] = {}
        if p.type == "Decimal":
            self.w.add("OGS-DECIMAL", "approx", T(f"{lab}.{p.name} : décimal sans équivalent, écrit FLOAT (perte de précision possible).",
                                                  f"{lab}.{p.name}: no decimal type, written as FLOAT (possible loss of precision)."), f"{lab}.{p.name}")
        d = self.desc(p.description)
        if d:
            out["description"] = d
        if p.source and _HTTP.match(p.source):
            out["reference"] = _s(p.source, 2048)
        elif p.source and p.source != IRI_MARKER:
            extra["source"] = _s(p.source, 256)
        if p.enum and not p.is_list:
            out["one_of"] = [_s(v, 256) for v in p.enum[:LIMITS["reference_values"]]]
            if p.pattern:
                extra["pattern"] = _s(p.pattern, 512)
                self.w.add("OGS-PATTERN-ENUM", "loss", T(f"{lab}.{p.name} : `pattern` et `one_of` s'excluent dans OGS ; le motif passe en données personnalisées.",
                                                         f"{lab}.{p.name}: `pattern` and `one_of` are mutually exclusive in OGS; the pattern moves to custom data."), f"{lab}.{p.name}")
        elif p.enum:
            extra["enum"] = [_s(v, 256) for v in p.enum[:LIMITS["reference_values"]]]
            self.w.add("OGS-ENUM-LIST", "loss", T(f"{lab}.{p.name} : valeurs permises d'une propriété liste, gardées en données personnalisées.",
                                                  f"{lab}.{p.name}: allowed values of a list property, kept as custom data."), f"{lab}.{p.name}")
        elif p.pattern and p.type == "String" and not p.is_list:
            out["pattern"] = _s(p.pattern, 512)
        elif p.pattern:
            extra["pattern"] = _s(p.pattern, 512)
        if p.default is not None:
            extra["default"] = _json_safe(p.default)
        if p.lang:
            extra["lang"] = _s(p.lang, 32)
        if p.note:
            extra["note"] = _s(p.note, 512)
        if _dep(p.description):
            extra["deprecated"] = True
        return out, extra

    # -- nœuds ----------------------------------------------------------------------------------
    def build_nodes(self) -> None:
        m, caps = self.m, self.m.caps
        legacy = caps["legacy_assert"]
        no_type = legacy or not caps["type_constraint"]
        for nt in m.nodes:
            lab = nt.labels[0] if nt.labels else nt.name
            s = _snake(lab)
            node: dict[str, Any] = {}
            labels = _compact({"identifier": _s(lab), "implied": [_s(x) for x in nt.labels[1:] if x != lab]})
            node["labels"] = labels
            d = self.desc(nt.description)
            if d:
                node["description"] = d
            srcs = [x for x in nt.source if _HTTP.match(x)]
            if srcs:
                node["reference"] = _s(srcs[0], 2048)
            props: dict[str, dict] = {}
            pcustom: dict[str, dict] = {}
            constraints: dict[str, dict] = {}
            indexes: dict[str, dict] = {}
            cids = _Ids()
            inh = m.inherited(nt)
            own = {p.name for p in nt.properties}
            key = nt.key if nt.key else []
            if key and m.key_inherited(nt):
                key = []
            uniq_done: set[str] = set()

            def need(name: str) -> None:  # propriété héritée visée par une contrainte : recopiée (règle « propriétés du porteur »)
                if name not in props:
                    src = next((q for q in m.all_props(nt) if q.name == name), None)
                    if src is not None:
                        o, x = self.prop(src, lab)
                        props[self.pkey(name)] = o
                        if x:
                            pcustom[self.pkey(name)] = {**x, "inherited": True}

            for p in nt.properties:
                o, x = self.prop(p, lab)
                props[self.pkey(p.name)] = o
                if x:
                    pcustom[self.pkey(p.name)] = x
            if key:
                uname = self.names.get(f"{s}_key_unique")  # alloué pour garder les noms de schema.cypher (UNIQUE Community)
                del uname
                kname = self.names.get(f"{s}_node_key")
                for k in key:
                    need(k)
                constraints[cids.get(f"{s}-key")] = {"type": "KEY", "properties": [self.pkey(k) for k in key], "name": _cname(kname)}
                self.cnames_enterprise = True
                if len(key) == 1:
                    uniq_done.add(key[0])
            for p in nt.properties:
                parent = inh.get(p.name)
                pk = self.pkey(p.name)
                if p.unique and p.name not in uniq_done and not (parent and parent.unique):
                    constraints[cids.get(f"{_snake(p.name)}-unique")] = {
                        "type": "UNIQUE", "properties": [pk], "name": _cname(self.names.get(f"{s}_{_snake(p.name)}_unique"))}
                if p.required and p.name not in key and not (parent and parent.required):
                    constraints[cids.get(f"{_snake(p.name)}-exists")] = {
                        "type": "EXISTS", "properties": [pk], "name": _cname(self.names.get(f"{s}_{_snake(p.name)}_not_null"))}
                    self.cnames_enterprise = True
                if not parent and not no_type and not (p.is_list and not caps["type_list"]):
                    constraints[cids.get(f"{_snake(p.name)}-type")] = {
                        "type": "PROPERTY_TYPE", "properties": [pk], "name": _cname(self.names.get(f"{s}_{_snake(p.name)}_type"))}
                    self.cnames_enterprise = True
                if p.indexed and not p.unique and key != [p.name]:
                    text = p.type == "String" and not p.is_list and bool(p.lang)
                    suffix = "text" if text else "range"
                    indexes[f"{_snake(p.name)}-{suffix}"] = {
                        "type": "TEXT" if text else "RANGE", "labels": [_s(lab)], "properties": [pk],
                        "name": _cname(self.names.get(f"{s}_{_snake(p.name)}_{suffix}"))}
            node["properties"] = props
            if constraints:
                node["constraints"] = {k: _compact(v) for k, v in constraints.items()}
            custom: dict[str, Any] = {}
            if pcustom:
                custom["properties"] = pcustom
            if nt.abstract:
                custom["abstract"] = True
            if _dep(nt.description):
                custom["deprecated"] = True
            if nt.key:
                custom["key"] = [_s(k, 256) for k in nt.key] if not m.key_inherited(nt) else [_s(k, 256) for k in m.key(nt)]
                if m.key_inherited(nt):
                    custom["key_inherited_from_ancestor_label"] = _s(m.merge_label(nt), 256)
            if nt.discriminator:
                custom["discriminator"] = {"property": _s(nt.discriminator, 256), "values": [_s(v, 256) for v in nt.discriminator_values[:100]]}
            if nt.reference_of:
                custom["reference_of"] = _s(nt.reference_of, 512)
            if nt.reference_values:
                custom["reference_values"] = [_s(v, 256) for v in nt.reference_values[:LIMITS["reference_values"]]]
                if len(nt.reference_values) > LIMITS["reference_values"]:
                    self.w.add("OGS-TRUNC", "loss", T(f"{lab} : {len(nt.reference_values)} valeurs de référence, {LIMITS['reference_values']} écrites.",
                                                      f"{lab}: {len(nt.reference_values)} reference values, {LIMITS['reference_values']} written."), lab)
            if len(srcs) > 1 or (nt.source and len(srcs) != len(nt.source)):
                custom["source_iris"] = [_s(x, 2048) for x in nt.source[:50]]
            if nt.icon:
                custom["icon"] = _s(nt.icon, 64)
            node["_custom"] = custom
            node["_indexes"] = indexes
            self.nodes[self.node_ids[nt.name]] = node
        # plein texte : un index par nœud (règle OGS : les propriétés d'un index sont celles du nœud porteur)
        ft = [(nt, [p.name for p in nt.properties if p.type == "String" and not p.is_list
                    and (p.lang or p.name in {"name", "fullName", "label", "title", "description"})]) for nt in m.nodes]
        ft = [(nt, ps) for nt, ps in ft if ps]
        if ft:
            fname = self.names.get(_snake(m.pg.meta.name or "model") + "_fulltext")
            for nt, ps in ft:
                lab = nt.labels[0] if nt.labels else nt.name
                iname = fname if len(ft) == 1 else self.names.get(f"{fname}_{_snake(lab)}")
                self.nodes[self.node_ids[nt.name]]["_indexes"][f"{_snake(lab).replace('_', '-')}-fulltext"] = {
                    "type": "FULLTEXT", "labels": [_s(lab)], "properties": [self.pkey(x) for x in ps], "name": _cname(iname)}
            if len(ft) > 1:
                self.w.add("OGS-FULLTEXT-SPLIT", "approx", T(
                    f"Index plein texte : le DDL en crée un seul sur {len(ft)} labels ; OGS exige que les propriétés d'un index soient celles de son nœud : "
                    f"{len(ft)} index (un par label, suffixe du nom = label).",
                    f"Full-text index: the DDL creates a single one over {len(ft)} labels; OGS requires an index's properties to belong to its node: "
                    f"{len(ft)} indexes (one per label, name suffixed with the label)."))
        # héritage
        if any(nt.labels[1:] for nt in m.nodes):
            self.w.add("OGS-IMPLIED", "approx", T(
                "Héritage : les labels des ancêtres sont écrits en `implied`, les propriétés héritées ne sont PAS recopiées sur le sous-type "
                "(sauf celles visées par une contrainte de ce nœud). La spec ne dit pas si les outils appliquent `implied` (À VÉRIFIER).",
                "Inheritance: ancestor labels are written as `implied`; inherited properties are NOT copied onto the subtype "
                "(except those targeted by one of the node's constraints). The spec does not say whether tools enforce `implied` (TO VERIFY)."))
        # validations rattachées aux nœuds
        for tname, vs in self.by_node.items():
            if tname in self.node_ids:
                for v in vs:
                    self._attach_validation(self.nodes[self.node_ids[tname]]["_custom"], v)
        for nid, node in self.nodes.items():
            idx = node.pop("_indexes")
            custom = node.pop("_custom")
            ext = {}
            if idx:
                ext["indexes"] = {k: _compact(v) for k, v in idx.items()}
            if custom:
                ext["custom"] = {TOOL_KEY: custom}
            if ext:
                node["extensions"] = ext

    def _attach_validation(self, custom: dict, v: Any) -> None:
        lst = custom.setdefault("validations", [])
        if len(lst) >= LIMITS["validations_per_element"]:
            self.w.add("OGS-TRUNC", "loss", T(f"Plus de {LIMITS['validations_per_element']} validations sur un même élément : le surplus n'est pas écrit.",
                                              f"More than {LIMITS['validations_per_element']} validations on one element: the rest is not written."))
            return
        lst.append(_compact({"id": _s(v.id, 256), "kind": v.kind, "property": _s(v.property, 256) if v.property else None,
                             "severity": v.severity, "description": _s(v.description, 512), "source": _s(v.source, 256) if v.source else None,
                             "params": _json_safe(v.params)}))

    # -- relations ------------------------------------------------------------------------------
    def build_relationships(self) -> None:
        m, caps = self.m, self.m.caps
        legacy = caps["legacy_assert"]
        ids = _Ids()
        emitted: set[tuple[str, str, str]] = set()
        card_any = 0
        for e in m.edges:
            if e.from_ not in self.node_ids or e.to not in self.node_ids:
                self.w.add("OGS-EDGE-SKIPPED", "loss", T(f"Relation {e.name} : extrémité inconnue, non écrite.", f"Relationship {e.name}: unknown end, not written."), e.name)
                continue
            s, qt = "rel_" + _snake(e.name), _s(e.name)
            rid = ids.get(_slug(e.name, "rel") if self.edge_count[e.name] == 1
                          else f"{_slug(e.name, 'rel')}-{self.node_ids[e.from_]}-{self.node_ids[e.to]}"[:64].strip("-"))
            rel: dict[str, Any] = {"type": qt, "from": {"node": self.node_ids[e.from_]}, "to": {"node": self.node_ids[e.to]}}
            c = e.cardinality
            rel["from"].update(_end(c.out))
            rel["to"].update(_end(c.in_))
            if c.out != "0..*" or c.in_ != "0..*":
                card_any += 1
            d = self.desc(e.description)
            if d:
                rel["description"] = d
            if e.source and _HTTP.match(e.source):
                rel["reference"] = _s(e.source, 2048)
            props: dict[str, dict] = {}
            pcustom: dict[str, dict] = {}
            constraints: dict[str, dict] = {}
            indexes: dict[str, dict] = {}
            cids = _Ids()
            seen: set[str] = set()
            for p in e.properties:
                if p.name in seen:
                    continue
                seen.add(p.name)
                pk = self.pkey(p.name)
                o, x = self.prop(p, e.name)
                props[pk] = o
                if x:
                    pcustom[pk] = x

                def put(kind: str, suffix: str, ctype: str, ok: bool = True) -> None:
                    name = self.names.get(f"{s}_{_snake(p.name)}_{suffix}")  # alloué toujours (mêmes noms que le DDL)
                    sig = (e.name, p.name, ctype)
                    if not ok or sig in emitted:
                        return
                    emitted.add(sig)
                    constraints[cids.get(f"{_snake(p.name)}-{kind}")] = {"type": ctype, "properties": [pk], "name": _cname(name)}

                if not legacy:
                    if p.unique and caps["rel_unique"]:
                        put("unique", "unique", "UNIQUE")
                    if p.required:
                        put("exists", "not_null", "EXISTS")
                        self.cnames_enterprise = True
                    if caps["type_constraint"] and not (p.is_list and not caps["type_list"]):
                        put("type", "type", "PROPERTY_TYPE")
                        self.cnames_enterprise = True
                if p.indexed and not p.unique:
                    name = self.names.get(f"{s}_{_snake(p.name)}_range")
                    if (e.name, p.name, "RANGE") not in emitted:
                        emitted.add((e.name, p.name, "RANGE"))
                        indexes[f"{_snake(p.name)}-range"] = {"type": "RANGE", "properties": [pk], "name": _cname(name)}
            if props:
                rel["properties"] = props
            if constraints:
                rel["constraints"] = constraints
            custom: dict[str, Any] = {}
            if pcustom:
                custom["properties"] = pcustom
            if not e.directed or e.symmetric:
                custom["symmetric"] = True
                custom["directed"] = False
                self.w.add("OGS-UNDIRECTED", "loss", T(
                    f"{e.name} : relation symétrique ou non orientée ; OGS n'a que des relations orientées. Un seul sens est écrit (interroger sans direction).",
                    f"{e.name}: symmetric or undirected relationship; OGS only has directed relationships. One direction is written (query without direction)."), e.name)
            if e.derived:
                custom["derived"] = True
                self.w.add("OGS-DERIVED", "approx", T(f"{e.name} : relation matérialisée (recalculée par validation.cypher) ; le format ne porte pas le calcul.",
                                                      f"{e.name}: materialized relationship (recomputed by validation.cypher); the format does not carry the computation."), e.name)
            if e.reverse:
                custom["reverse"] = _s(e.reverse, 256)
            if e.note:
                custom["note"] = _s(e.note, 512)
            for v in self.by_edge.get(e.name, []):
                if v.node_type in (None, e.from_):
                    self._attach_validation(custom, v)
            ext: dict[str, Any] = {}
            if indexes:
                ext["indexes"] = indexes
            if custom:
                ext["custom"] = {TOOL_KEY: custom}
            if ext:
                rel["extensions"] = ext
            self.rels[rid] = rel
        if card_any:
            self.w.add("OGS-CARDINALITY", "approx", T(
                f"{card_any} relation(s) avec cardinalité : écrite dans `from` / `to` (décompte par nœud à cette extrémité), mais descriptive seulement : "
                "ni Neo4j ni le format ne l'imposent aux données ; les requêtes de `validation.cypher` restent le seul contrôle. "
                "Sémantique des extrémités : À VÉRIFIER.",
                f"{card_any} relationship(s) with cardinality: written in `from` / `to` (count per node at that end) but descriptive only: "
                "neither Neo4j nor the format enforces it on data; the `validation.cypher` queries remain the only check. End semantics: TO VERIFY."))

    # -- modèle ---------------------------------------------------------------------------------
    def build(self, model_version: str) -> dict:
        pg = self.pg
        self.build_nodes()
        self.build_relationships()
        name = _s(pg.meta.name, LIMITS["model_name"]) or None
        mid = _slug(pg.meta.name or "", "model")
        doc: dict[str, Any] = {"schema": OGS_SCHEMA_URI, "version": _s(model_version, LIMITS["model_version"]) or "1", "id": mid}
        if name:
            doc["name"] = name
        doc["description"] = _s(T("Schéma Neo4j généré par OntoForge à partir de l'ontologie", "Neo4j schema generated by OntoForge from the ontology")
                                + (f" <{pg.meta.iri}>" if pg.meta.iri else "") + ".", LIMITS["model_description"])
        doc["nodes"] = self.nodes
        doc["relationships"] = self.rels
        self._warnings_from_model()
        if self.desc_cut:
            self.w.add("OGS-TRUNC", "loss", T(f"{self.desc_cut} description(s) plus longues que 1 024 caractères : tronquées (limite de la spécification).",
                                              f"{self.desc_cut} description(s) longer than 1,024 characters: truncated (specification limit)."))
        custom: dict[str, Any] = {"generator": "OntoForge " + _s(pg.meta.ontoforge_version, 32), "spec_version": OGS_SPEC_VERSION, "target": "neo4j"}
        if pg.meta.iri:
            custom["ontology_iri"] = _s(pg.meta.iri, 2048)
        custom["summary"] = {k: v for k, v in pg.summary().items()}
        order = {"lost": 0, "review": 1}
        fs = sorted((f for f in pg.findings if f.severity in order), key=lambda f: (order[f.severity], f.id))
        custom["findings"] = [_compact({"id": _s(f.id, 300), "rule": _s(f.rule, 16), "severity": f.severity, "title": _s(f.title, 200),
                                        "chosen": _s(f.chosen, 64) if f.chosen else None,
                                        "recommended": _s(f.recommended, 64) if f.recommended else None}) for f in fs[:LIMITS["findings"]]]
        if len(fs) > LIMITS["findings"]:
            self.w.add("OGS-TRUNC", "loss", T(f"{len(fs)} constats à arbitrer ou perdus : {LIMITS['findings']} écrits (liste complète : rapport de transposition).",
                                              f"{len(fs)} findings to arbitrate or lost: {LIMITS['findings']} written (full list: transposition report)."))
        mats = sorted(pg.materializations, key=lambda x: x.id)
        if mats:
            custom["materializations"] = [_compact({"id": _s(x.id, 256), "kind": x.kind, "edge_type": _s(x.edge_type, 256) if x.edge_type else None,
                                                    "node_type": _s(x.node_type, 256) if x.node_type else None, "parent": _s(x.parent, 256) if x.parent else None,
                                                    "chain": [_s(c, 256) for c in x.chain[:50]], "description": _s(x.description, 512)})
                                          for x in mats[:LIMITS["materializations"]]]
        loose = [v for v in sorted(pg.validations, key=lambda x: x.id)
                 if not ((v.node_type in self.node_ids and not v.edge_type) or (v.edge_type and v.edge_type in self.edge_count))]
        if loose:
            holder: dict[str, Any] = {}
            for v in loose[:LIMITS["validations_per_element"]]:
                self._attach_validation(holder, v)
            custom["validations"] = holder.get("validations", [])
        issues = validate_rules(doc)
        for i in issues[:20]:
            self.w.add("OGS-SELFCHECK", "info", f"{i['code']} {i['path']} : {i['message']}")
        if self.w.truncated:
            self.w.items.append({"code": "OGS-TRUNC", "kind": "info", "message": T(f"{self.w.truncated} avertissement(s) supplémentaire(s) non écrit(s).",
                                                                                   f"{self.w.truncated} additional warning(s) not written.")})
        custom["warnings"] = self.w.items
        doc["extensions"] = {"custom": {TOOL_KEY: custom}}
        return doc

    def _warnings_from_model(self) -> None:
        pg, m, w = self.pg, self.m, self.w
        w.add("OGS-NOT-OWL", "info", T(
            "OGS est un schéma de property graph : ni OWL ni RDF. Ne sont pas portés : équivalence, disjonction, union, restrictions, caractéristiques de "
            "propriété, individus, inférence. Voir le rapport de transposition (auto / à arbitrer / perdu).",
            "OGS is a property-graph schema: neither OWL nor RDF. Not carried: equivalence, disjointness, union, restrictions, property characteristics, "
            "individuals, inference. See the transposition report (auto / to arbitrate / lost)."))
        if self.cnames_enterprise:
            w.add("OGS-ENTERPRISE", "info", T(
                "`KEY`, `EXISTS` et `PROPERTY_TYPE` sont des contraintes Enterprise sur Neo4j 5 ; en Community seules `UNIQUE` et les index sont créables "
                "(le DDL les range dans une section distincte). Le format ne dit rien de l'édition : À VÉRIFIER côté outil consommateur.",
                "`KEY`, `EXISTS` and `PROPERTY_TYPE` are Enterprise constraints on Neo4j 5; on Community only `UNIQUE` and indexes can be created "
                "(the DDL puts them in a separate section). The format says nothing about the edition: TO VERIFY on the consuming tool."))
        by_rule: dict[str, list[str]] = {}
        for f in pg.findings:
            if f.severity in ("review", "lost"):
                by_rule.setdefault(f.rule, []).append(f.id)
        label = {"O07": ("rdfs:subPropertyOf (objet)", "loss"), "D11": ("rdfs:subPropertyOf (données)", "loss"),
                 "O06": ("propriété transitive", "loss"), "O08": ("chaîne de propriétés", "loss"), "O11": ("allValuesFrom", "loss"),
                 "O13": ("réflexive / irréflexive / asymétrique", "loss"), "O16": ("cardinalité qualifiée", "loss"),
                 "O20": ("disjonction de propriétés", "loss"), "C05": ("équivalence de classes", "approx"), "C06": ("classe définie", "loss"),
                 "C07": ("disjonction de classes", "loss"), "C09": ("union / intersection anonymes", "loss"), "C11": ("complément de classe", "loss")}
        for rule, (what, kind) in sorted(label.items()):
            if rule in by_rule:
                w.add(f"OGS-LOST-{rule}", kind, T(f"{what} ({rule}) : sans champ dans OGS ; {len(by_rule[rule])} constat(s), traités par l'arbitrage et le rapport.",
                                                  f"{what} ({rule}): no field in OGS; {len(by_rule[rule])} finding(s), handled by arbitration and the report."),
                      findings=sorted(by_rule[rule]))
        w.add("OGS-NOT-SUPPORTED", "info", T(
            "Le format ne porte pas : `sh:not / and / or / xone`, cardinalités qualifiées, SHACL-SPARQL, règles SHACL-AF, sévérité, étiquettes de langue, "
            "relations non orientées. Les constats concernés restent dans le rapport.",
            "The format does not carry: `sh:not / and / or / xone`, qualified cardinalities, SHACL-SPARQL, SHACL-AF rules, severity, language tags, "
            "undirected relationships. The affected findings stay in the report."))
        n_val = len(pg.validations)
        if n_val:
            w.add("OGS-VALIDATIONS", "approx", T(
                f"{n_val} validation(s) non natives (cardinalité, énumération, disjonction, allValuesFrom…) : décrites en données personnalisées "
                "(`extensions.custom.ontoforge.validations`), non exécutables par un consommateur OGS ; requêtes Cypher dans validation.cypher.",
                f"{n_val} non-native validation(s) (cardinality, enumeration, disjointness, allValuesFrom…): described as custom data "
                "(`extensions.custom.ontoforge.validations`), not executable by an OGS consumer; Cypher queries are in validation.cypher."))
        if any(p.enum for nt in m.nodes for p in nt.properties):
            w.add("OGS-ONE-OF", "approx", T("`one_of` est descriptif : aucune contrainte native n'impose les valeurs (voir validation.cypher).",
                                            "`one_of` is descriptive: no native constraint enforces the values (see validation.cypher)."))
        w.add("OGS-SPEC-VERSION", "info", T(
            f"Version de la spécification visée : {OGS_SPEC_VERSION}. Schéma JSON officiel non vendorisé (texte non récupéré) : validation par le schéma "
            "d'OntoForge ; à confirmer avec un validateur officiel (À VÉRIFIER).",
            f"Targeted specification version: {OGS_SPEC_VERSION}. Official JSON Schema not vendored (text not retrievable): validated with OntoForge's own "
            "schema; to confirm with an official validator (TO VERIFY)."))


# ---------------------------------------------------------------------------
# Règles de la spécification (page « Rules »)
# ---------------------------------------------------------------------------
def _issue(code: str, path: str, message: str) -> dict[str, str]:
    return {"code": code, "path": path, "message": message}


def validate_rules(doc: dict) -> list[dict[str, str]]:
    """Contrôle des règles de la page « Rules » (intégrité des références, unicité, longueurs, décomptes) ; liste vide = conforme."""
    out: list[dict[str, str]] = []
    nodes, rels = doc.get("nodes") or {}, doc.get("relationships") or {}
    if len(str(doc.get("name", ""))) > 256:
        out.append(_issue("model_name_too_long", "/name", "nom du modèle > 256"))
    if len(str(doc.get("description", ""))) > 65536:
        out.append(_issue("model_description_too_long", "/description", "description du modèle > 65536"))
    names: dict[str, str] = {}

    def element(kind: str, eid: str, el: dict) -> None:
        base = f"/{kind}/{eid}"
        if len(el.get("description", "")) > 1024:
            out.append(_issue("description_too_long", base + "/description", "description > 1024"))
        props = el.get("properties") or {}
        for k, pr in props.items():
            if not k.strip():
                out.append(_issue("blank_property_key", f"{base}/properties", "clé de propriété vide"))
            if len(k) > 256:
                out.append(_issue("property_key_too_long", f"{base}/properties/{k[:20]}", "clé de propriété > 256"))
            if "pattern" in pr and "one_of" in pr:
                out.append(_issue("pattern_and_one_of", f"{base}/properties/{k}", "pattern et one_of exclusifs"))
            if len(pr.get("description", "")) > 1024:
                out.append(_issue("description_too_long", f"{base}/properties/{k}/description", "description > 1024"))
        for cid, c in (el.get("constraints") or {}).items():
            ps = c.get("properties") or []
            if len(set(ps)) != len(ps):
                out.append(_issue("duplicate_constraint_properties", f"{base}/constraints/{cid}", "propriétés en double"))
            for pn in ps:
                if pn not in props:
                    out.append(_issue("constraint_unknown_property", f"{base}/constraints/{cid}", f"propriété inconnue du porteur : {pn[:40]}"))
            if c.get("type") in ("EXISTS", "PROPERTY_TYPE") and len(ps) != 1:
                out.append(_issue("single_property_constraint", f"{base}/constraints/{cid}", "une seule propriété exigée"))
            if "name" in c:
                names_check(c["name"], f"{base}/constraints/{cid}/name")
        for iid, ix in ((el.get("extensions") or {}).get("indexes") or {}).items():
            ps = ix.get("properties") or []
            if len(set(ps)) != len(ps) or len(set(ix.get("labels") or [])) != len(ix.get("labels") or []):
                out.append(_issue("duplicate_index_entries", f"{base}/extensions/indexes/{iid}", "doublon dans labels ou properties"))
            for pn in ps:
                if pn not in props:
                    out.append(_issue("index_unknown_property", f"{base}/extensions/indexes/{iid}", f"propriété inconnue du porteur : {pn[:40]}"))
            opt = ix.get("options") or {}
            if opt and opt.get("type") != ix.get("type"):
                out.append(_issue("index_options_type", f"{base}/extensions/indexes/{iid}", "options.type différent de type"))
            if "name" in ix:
                names_check(ix["name"], f"{base}/extensions/indexes/{iid}/name")

    def names_check(n: str, path: str) -> None:
        if len(n) > 800:
            out.append(_issue("name_too_long", path, "nom > 800"))
        if n in names:
            out.append(_issue("duplicate_name", path, f"nom déjà utilisé ({names[n]})"))
        names[n] = path

    for nid, n in nodes.items():
        element("nodes", nid, n)
        lb = n.get("labels") or {}
        for key in ("implied", "optional"):
            if len(set(lb.get(key) or [])) != len(lb.get(key) or []):
                out.append(_issue("duplicate_labels", f"/nodes/{nid}/labels/{key}", "labels en double"))
    for rid, r in rels.items():
        element("relationships", rid, r)
        for end in ("from", "to"):
            e = r.get(end) or {}
            if e.get("node") is not None and e["node"] not in nodes:
                out.append(_issue("missing_relationship_node", f"/relationships/{rid}/{end}/node", "id de nœud inconnu"))
            c, lo, hi = e.get("count"), e.get("min_count"), e.get("max_count")
            if c is not None and (lo is not None or hi is not None):
                out.append(_issue("count_and_bounds", f"/relationships/{rid}/{end}", "count exclusif de min_count / max_count"))
            if any(x is not None and x < 0 for x in (c, lo, hi)):
                out.append(_issue("negative_count", f"/relationships/{rid}/{end}", "décompte négatif"))
            if lo is not None and hi is not None and lo > hi:
                out.append(_issue("min_above_max", f"/relationships/{rid}/{end}", "min_count > max_count"))
    return out


# ---------------------------------------------------------------------------
# API du module
# ---------------------------------------------------------------------------
def build(pg: PGModel, lang: Optional[str] = None, model_version: str = "1") -> tuple[dict, list[dict]]:
    """PGModel (cible Neo4j) → (document OGS, avertissements). Déterministe : aucune date, aucun aléa."""
    if pg.target != "neo4j":
        raise ValueError("L'export OGS ne concerne que la cible Neo4j")
    with using_lang(lang):
        b = _Builder(pg)
        doc = b.build(model_version)
        return doc, b.w.items


def dump(doc: dict, fmt: str = "yaml") -> str:
    """Sérialisation sûre. YAML : `safe_dump` (jamais `dump`), clés dans l'ordre de construction, Unicode conservé ; JSON : 2 espaces."""
    if fmt == "json":
        text = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    elif fmt == "yaml":
        text = yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, default_flow_style=False, width=110, indent=2)
    else:
        raise ValueError("Format inconnu : attendu yaml ou json")
    if len(text.encode("utf-8")) > LIMITS["document_bytes"]:
        raise OgsTooLarge("Document OGS trop volumineux")
    return text


def export(pg: PGModel, fmt: str = "yaml", lang: Optional[str] = None, model_version: str = "1") -> dict[str, Any]:
    """Document sérialisé + avertissements + statistiques (utilisé par l'API)."""
    doc, warnings = build(pg, lang, model_version)
    text = dump(doc, fmt)
    stem = _slug(pg.meta.name or "", "model")
    return {"format": fmt, "filename": f"{stem}.ogs.{'json' if fmt == 'json' else 'yaml'}", "spec_version": OGS_SPEC_VERSION,
            "content": text, "warnings": warnings,
            "stats": {"nodes": len(doc["nodes"]), "relationships": len(doc["relationships"]),
                      "constraints": sum(len(x.get("constraints") or {}) for x in [*doc["nodes"].values(), *doc["relationships"].values()]),
                      "indexes": sum(len((x.get("extensions") or {}).get("indexes") or {}) for x in [*doc["nodes"].values(), *doc["relationships"].values()]),
                      "bytes": len(text.encode("utf-8"))}}
