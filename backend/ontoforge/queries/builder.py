"""Constructeur de requêtes guidées façon Sparnatural — propriétaire : query (L15). L71 : l'arbre et le rendu SPARQL sont dans
``guided.py`` (pur, piloté par le vocabulaire) et réexportés ici ; ce module garde ce qui lit l'ontologie.

- `GuidedQuery` : modèle pydantic d'une « phrase » (racine, étapes, filtres, sélection, tri).
- `validate_guided` / `to_sparql` : génération SPARQL 1.1 (IRIs compactées avec les préfixes de l'ontologie).
- `Suggester` : assistance à la construction pilotée par l'ontologie (+ shapes) : propriétés sortantes et entrantes
  valides (domaine / portée, sous-classes, sous-propriétés, unions), propriétés de données filtrables, classes cibles.
- `build_all` : SPARQL + Cypher / Curiosity / GraphQL en réutilisant `translate.translate` (pas de duplication).
- `guided_from_sparql` : retrouve une requête guidée depuis un SPARQL simple (questions de compétence).
- L69 : `Cond` / `GuidedQuery.logic` : critères combinés par ET / OU, groupes imbriqués, NON, condition sur une classe liée
  (chemin + sous-conditions). Rendu SPARQL : une expression FILTER parenthésée par variable (EXISTS / NOT EXISTS par critère).
"""
from __future__ import annotations

import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from ..core.onto_model import OWL, RDF, RDFS, XSD, OntoModel, local_name
from ..core.pg_model import PGModel
from ..core.shapes_model import ShapesModel
from . import guided as _guided
from .guided import (  # noqa: F401  réexport (L71) : l'arbre et le rendu SPARQL vivent dans guided.py
    Cond,
    DEFAULT_PREFIXES,
    FilterKind,
    GuidedError,
    GuidedQuery,
    IRIREF,
    KINDS,
    LANGTAG,
    LogicOp,
    MAX_LIMIT,
    MAX_LOGIC_DEPTH,
    MAX_LOGIC_NODES,
    MAX_LOGIC_VALUE,
    MAX_LOGIC_VALUES,
    MAX_PATH_HOPS,
    OWL2_DATATYPES,
    OrderItem,
    PREFIX_NAME,
    PathHop,
    QFilter,
    RDF_TYPE,
    Root,
    SKOS_PREF,
    SelectItem,
    Step,
    VAR_RE,
    _DATE,
    _Group,
    _Logic,
    _NUMERIC,
    _Names,
    _TEXT,
    _Terms,
    _check_logic,
    _date_datatype,
    _date_value,
    _filter,
    _filter_expr,
    _folded,
    _num,
    _safe,
    _textish,
    _value,
    all_vars,
    lower_logic,
    valid_iri,
    validate_structure,
)


def default_prefixes(onto: Optional[OntoModel], extra: Optional[dict[str, str]] = None) -> dict[str, str]:
    """Compatibilité (avant L71) : préfixes par défaut à partir de l'ontologie."""
    from .vocabulary import Vocabulary
    return _guided.default_prefixes(Vocabulary.prefixes_only(onto.meta.prefixes) if onto is not None else None, extra)


def to_sparql(q: GuidedQuery, onto: "Any" = None, prefixes: Optional[dict[str, str]] = None) -> str:
    """SPARQL de la requête guidée. `onto` : ``Vocabulary`` (L71, chemin des routes) ou, par compatibilité, ``OntoModel``
    (converti par l'adaptateur ``vocabulary_from_project`` sans navigation)."""
    if isinstance(onto, OntoModel):
        from .vocabulary import Vocabulary
        from .vocabulary_export import vocabulary_from_project
        onto = Vocabulary(vocabulary_from_project(onto, None, navigation=False))
    return _guided.to_sparql(q, onto, prefixes)


def validate_guided(q: GuidedQuery, onto: Optional[OntoModel] = None) -> list[str]:
    """Lève GuidedError si la structure est invalide ; renvoie des avertissements sémantiques (ontologie)."""
    validate_structure(q)
    warns: list[str] = []
    if onto is not None:
        sg = Suggester(onto)
        cls = {q.root.var: q.root.class_iri}
        for i, s in enumerate(q.steps, 1):
            cls[s.to_var] = s.to_class_iri
            if s.property_iri not in onto.object_properties:
                warns.append(f"Étape {i} : propriété objet inconnue de l'ontologie « {local_name(s.property_iri)} ».")
                continue
            src = cls.get(s.from_var)
            if src and src in onto.classes:
                ok = sg.applies(s.property_iri, src, "in" if s.inverse else "out")
                if ok is False:
                    warns.append(f"Étape {i} : « {local_name(s.property_iri)} » n'est pas définie pour « {local_name(src)} »"
                                 f"{' (sens inverse)' if s.inverse else ''} selon l'ontologie.")
            if s.to_class_iri and s.to_class_iri in onto.classes:
                ends = sg.target_classes(s.property_iri, src, inverse=s.inverse) if src else None
                if ends is not None and ends["restricted"] and s.to_class_iri not in {t["iri"] for t in ends["targets"]}:
                    warns.append(f"Étape {i} : « {local_name(s.to_class_iri)} » n'est pas une cible valide de "
                                 f"« {local_name(s.property_iri)} » (résultat probablement vide).")
        for f in q.filters:
            if f.property_iri and f.property_iri not in onto.datatype_properties and f.property_iri != RDFS + "label":
                warns.append(f"Filtre : propriété de données inconnue « {local_name(f.property_iri)} ».")
    return warns


class Suggester:
    """Lecture de l'ontologie (et des shapes) pour proposer les prochaines étapes d'une phrase."""

    def __init__(self, onto: OntoModel, shapes: Optional[ShapesModel] = None, lang: str = "fr"):
        self.o, self.shapes, self.lang = onto, shapes, lang
        self._desc: dict[str, set[str]] = {}

    # --- hiérarchies
    def up(self, c: str) -> set[str]:
        return {c, *self.o.ancestors(c)} if c in self.o.classes else {c}

    def down(self, c: str) -> set[str]:
        if c not in self._desc:
            self._desc[c] = {c, *self.o.descendants(c)}
        return self._desc[c]

    def super_props(self, p: str, coll: Optional[dict] = None) -> list[str]:
        coll = coll if coll is not None else (self.o.object_properties if p in self.o.object_properties else self.o.datatype_properties)
        out, stack = [], list(getattr(coll.get(p), "sub_property_of", []))
        while stack:
            s = stack.pop()
            if s not in out and s != p:
                out.append(s)
                stack.extend(getattr(coll.get(s), "sub_property_of", []))
        return out

    # --- domaine / portée effectifs : (conjonction de classes, union de classes, approximatif?, déclaré?)
    def eff(self, p: str, side: Literal["domain", "range"]) -> tuple[list[str], list[list[str]], bool, bool]:
        """Domaine / portée effectifs = INTERSECTION des déclarations de p et de toutes ses super-propriétés
        (dom(p) ⊑ dom(q) pour q ⊒ p), l'inverse déclaré fournissant le côté opposé. -> (conjonction, unions, approximatif, déclaré)."""
        coll = self.o.object_properties if p in self.o.object_properties else self.o.datatype_properties
        opp = {"domain": "range", "range": "domain"}[side]
        conj: list[str] = []
        unions: list[list[str]] = []
        approx = declared = False
        for q in [p, *self.super_props(p, coll)]:
            e = coll.get(q)
            if e is None:
                continue
            own = False
            if getattr(e, side) or getattr(e, f"{side}_union", []) or getattr(e, f"{side}_expr", None) is not None:
                own = True
                conj += [c for c in getattr(e, side) if c not in conj]
                if getattr(e, f"{side}_union", []):
                    unions.append(list(getattr(e, f"{side}_union")))
                approx = approx or getattr(e, f"{side}_expr", None) is not None
            inv = self._inverse_of_declared(q) if q in self.o.object_properties else None
            if not own and inv and inv in self.o.object_properties:
                ie = self.o.object_properties[inv]
                if getattr(ie, opp) or getattr(ie, f"{opp}_union", []):
                    own = True
                    conj += [c for c in getattr(ie, opp) if c not in conj]
                    if getattr(ie, f"{opp}_union", []):
                        unions.append(list(getattr(ie, f"{opp}_union")))
            declared = declared or own
        return conj, unions, approx, declared

    def _inverse_of_declared(self, p: str) -> Optional[str]:
        e = self.o.object_properties.get(p)
        if e and e.inverse_of:
            return e.inverse_of
        return next((q.iri for q in self.o.object_properties.values() if q.inverse_of == p), None)

    def applies(self, p: str, c: str, direction: str = "out") -> Optional[bool]:
        """True/False si le domaine (out) ou la portée (in) est déterminé ; None si indéterminé (non déclaré)."""
        conj, uni, approx, declared = self.eff(p, "domain" if direction == "out" else "range")
        if not declared:
            return None
        up = self.up(c)
        if approx:
            return True
        return all(x in up for x in conj) and all(any(x in up for x in u) for u in uni)

    def _ends(self, p: str, side: str) -> tuple[list[str], bool]:
        """Classes (avec descendants) admissibles de l'autre extrémité ; restricted=False si non déclarées."""
        conj, unions, approx, declared = self.eff(p, side)  # type: ignore[arg-type]
        if not declared or approx:
            return [], False
        sets = [self.down(x) for x in conj] + [set().union(*[self.down(u) for u in us]) for us in unions]
        return sorted(set.intersection(*sets)) if sets else [], True

    def label(self, iri: str) -> str:
        return self.o.label(iri, self.lang)

    def _shape_props(self, c: str, p: str) -> list:
        if not self.shapes:
            return []
        up = self.up(c)
        out = []
        for ns in self.shapes.shapes.values():
            if up & set(ns.targets.target_class) or (ns.id in up):
                for ps in ns.properties:
                    if ps.path.kind == "predicate" and ps.path.iri == p and not ps.deactivated:
                        out.append(ps)
        return out

    def target_classes(self, p: str, from_class: Optional[str], inverse: bool = False) -> dict[str, Any]:
        cands, restricted = self._ends(p, "domain" if inverse else "range")
        note = None
        if from_class and not inverse:
            for ps in self._shape_props(from_class, p):
                if ps.class_:
                    allowed = set().union(*[self.down(x) for x in ps.class_])
                    cands = sorted(set(cands) & allowed) if restricted else sorted(allowed)
                    restricted, note = True, "restreint par une shape (sh:class)"
        if not restricted:
            cands = sorted(self.o.classes)
        return {"property": p, "label": self.label(p), "inverse": inverse, "restricted": restricted, "note": note,
                "targets": [{"iri": c, "label": self.label(c), "direct": self._is_direct(p, c, inverse)} for c in cands]}

    def _is_direct(self, p: str, c: str, inverse: bool) -> bool:
        conj, uni, _, _ = self.eff(p, "domain" if inverse else "range")
        return c in conj or any(c in u for u in uni)

    # --- suggestions pour une classe
    def for_class(self, c: str) -> dict[str, Any]:
        if c not in self.o.classes:
            raise KeyError(c)
        objs: list[dict[str, Any]] = []
        for p, e in self.o.object_properties.items():
            for direction in ("out", "in"):
                ok = self.applies(p, c, direction)
                if ok is False:
                    continue
                inv = direction == "in"
                tg = self.target_classes(p, c, inverse=inv)
                entry = {"iri": p, "label": self.label(p), "direction": direction, "inverse": inv,
                         "comment": (e.comments.get(self.lang) or e.comments.get("en") or next(iter(e.comments.values()), "")),
                         "inverse_of": self._inverse_of_declared(p), "untyped": ok is None,
                         "inherited_from": self._inherited(p, c, direction),
                         "targets": tg["targets"], "targets_restricted": tg["restricted"], "note": tg["note"],
                         "required": False, "max_count": None}
                if not inv:
                    for ps in self._shape_props(c, p):
                        entry["required"] = entry["required"] or bool(ps.min_count and ps.min_count >= 1)
                        if ps.max_count is not None:
                            entry["max_count"] = ps.max_count
                if ok is None and direction == "in":
                    continue  # propriété sans portée déclarée : proposée seulement dans le sens sortant
                objs.append(entry)
        datas: list[dict[str, Any]] = []
        for p, d in self.o.datatype_properties.items():
            ok = self.applies(p, c, "out")
            if ok is False:
                continue
            rng = (self.eff(p, "range")[0] or d.range or [XSD + "string"])[0]
            kind = self.value_kind(rng, d)
            entry = {"iri": p, "label": self.label(p), "datatype": rng, "datatype_label": local_name(rng), "value_kind": kind,
                     "filter_kinds": KINDS[kind], "untyped": ok is None, "functional": d.functional,
                     "required": False, "max_count": 1 if d.functional else None,
                     "inherited_from": self._inherited(p, c, "out")}
            for ps in self._shape_props(c, p):
                entry["required"] = entry["required"] or bool(ps.min_count and ps.min_count >= 1)
                if ps.max_count is not None:
                    entry["max_count"] = ps.max_count
                if ps.datatype:
                    entry["datatype"], entry["datatype_label"] = ps.datatype, local_name(ps.datatype)
                    entry["value_kind"] = self.value_kind(ps.datatype, d)
                    entry["filter_kinds"] = KINDS[entry["value_kind"]]
            datas.append(entry)
        datas.append({"iri": RDFS + "label", "label": {"fr": "libellé", "en": "label"}.get(self.lang, "label"),
                      "datatype": RDF + "langString", "datatype_label": "langString", "value_kind": "text",
                      "filter_kinds": KINDS["text"], "untyped": False, "functional": False, "required": False,
                      "max_count": None, "inherited_from": None, "synthetic": True})
        key = lambda e: (e["label"].lower(), e["iri"])  # noqa: E731
        return {"class": c, "label": self.label(c), "lang": self.lang,
                "ancestors": [{"iri": a, "label": self.label(a)} for a in self.o.ancestors(c)],
                "subclasses": [{"iri": s, "label": self.label(s)} for s in sorted(self.down(c) - {c})],
                "outgoing": sorted([e for e in objs if e["direction"] == "out"], key=key),
                "incoming": sorted([e for e in objs if e["direction"] == "in"], key=key),
                "data_properties": sorted(datas, key=key)}

    def value_kind(self, dt: str, d: Any = None) -> str:
        seen = set()
        while dt not in seen:
            seen.add(dt)
            if dt in _TEXT:
                return "text"
            if dt in _NUMERIC:
                return "number"
            if dt in _DATE:
                return "date"
            if dt == XSD + "boolean":
                return "boolean"
            dd = self.o.datatypes.get(dt)
            base = dd.definition.base if dd and dd.definition else None
            if not base:
                break
            dt = base
        return "other"

    def _inherited(self, p: str, c: str, direction: str) -> Optional[str]:
        """Classe ancêtre qui porte le domaine / la portée (None si la classe elle-même ou indéterminé)."""
        conj, uni, _, _ = self.eff(p, "domain" if direction == "out" else "range")
        for x in [*conj, *[y for u in uni for y in u]]:
            if x != c and x in self.up(c):
                return x
        return None


# ---------------------------------------------------------------------------------------- génération

class BuildResult(BaseModel):
    sparql: str
    cypher: Optional[str] = None
    curiosity: Optional[str] = None
    graphql: Optional[str] = None
    notes: list[str] = Field(default_factory=list)
    lossy: bool = False
    supported: bool = True
    warnings: list[str] = Field(default_factory=list)


def build_all(q: GuidedQuery, onto: OntoModel, pg: Optional[PGModel], prefixes: Optional[dict[str, str]] = None,
              vocab: Any = None) -> BuildResult:
    """SPARQL (par le vocabulaire QGI `vocab`, sinon converti depuis `onto`) puis traductions de l'hôte (Cypher, Curiosity,
    GraphQL). L71 : les traductions sont une sortie de l'hôte OntoForge, hors du cœur QGI (adaptateur `translate`)."""
    warns = validate_guided(q, onto)
    sparql = to_sparql(q, vocab if vocab is not None else onto, prefixes)
    res = BuildResult(sparql=sparql, warnings=warns)
    if pg is None:
        return res
    from .translate import translate  # réutilisation de la traduction existante
    tr = translate(sparql, pg, onto)
    res.cypher, res.curiosity, res.graphql = tr.cypher, tr.curiosity, tr.graphql
    res.notes, res.lossy, res.supported = list(tr.notes), tr.lossy, tr.supported
    if q.subclasses:
        res.notes.append("[info] « Inclure les sous-classes » : chemin rdf:type/rdfs:subClassOf* côté SPARQL ; "
                         "côté property graph, les sous-types sont portés par les labels ou le discriminant.")
    return res


# ------------------------------------------------------------------- SPARQL → requête guidée (simple)

def guided_from_sparql(sparql: str, onto: OntoModel) -> tuple[Optional[GuidedQuery], str]:
    """Convertit un SELECT simple (BGP, OPTIONAL, chemins en séquence, ORDER BY, LIMIT) en requête guidée.
    Renvoie (None, raison) si la requête dépasse ce que le constructeur sait exprimer."""
    from rdflib import Literal, URIRef, Variable
    from rdflib.paths import SequencePath
    from . import sparql_lock  # analyseur rdflib non réentrant (L53, DF-B17)
    try:
        alg = sparql_lock.prepare_query(sparql).algebra
    except Exception as e:  # noqa: BLE001
        return None, f"SPARQL illisible : {type(e).__name__}"
    limit = offset = None
    distinct = False
    order: list[tuple[str, bool]] = []
    node = alg
    triples: list[tuple[Any, Any, Any, bool]] = []
    proj: list[str] = []
    n = 0

    def bgp(nd, opt):
        for s, p, o in nd.triples:
            triples.append((s, p, o, opt))

    try:
        while True:
            n += 1
            if n > 12:
                return None, "structure trop complexe"
            name = node.name
            if name == "SelectQuery":
                node = node.p
            elif name == "Slice":
                limit, offset = node.length, node.start or None
                node = node.p
            elif name == "Distinct":
                distinct = True
                node = node.p
            elif name == "Project":
                proj = [str(v) for v in node.PV]
                node = node.p
            elif name == "OrderBy":
                for c in node.expr:
                    if not isinstance(c.expr, Variable):
                        return None, "tri sur une expression"
                    order.append((str(c.expr), c.order == "DESC"))
                node = node.p
            elif name == "BGP":
                bgp(node, False)
                break
            elif name == "LeftJoin":
                if node.expr is not None and getattr(node.expr, "name", "") != "TrueFilter":
                    return None, "OPTIONAL avec filtre"
                left, right = node.p1, node.p2
                if left.name != "BGP" or right.name != "BGP":
                    return None, "OPTIONAL imbriqué"
                bgp(left, False)
                bgp(right, True)
                break
            else:
                return None, f"opérateur « {name} » non exprimable (agrégat, filtre, union…)"
    except AttributeError:
        return None, "structure non reconnue"
    cls: dict[str, str] = {}
    objs: list[tuple[str, str, str, bool]] = []
    datas: list[tuple[str, str, str]] = []
    for s, p, o, opt in triples:
        if isinstance(p, SequencePath):
            if not (isinstance(s, Variable) and isinstance(o, Variable)) or not all(isinstance(x, URIRef) for x in p.args):
                return None, "chemin non exprimable"
            prev = str(s)
            for i, x in enumerate(p.args):
                nxt = str(o) if i == len(p.args) - 1 else f"{prev}_{i + 1}"
                objs.append((prev, str(x), nxt, opt))
                prev = nxt
            continue
        if not isinstance(p, URIRef) or not isinstance(s, Variable):
            return None, "triplet non exprimable"
        pi = str(p)
        if pi == RDF_TYPE:
            if not isinstance(o, URIRef):
                return None, "type non constant"
            cls[str(s)] = str(o)
        elif pi in onto.object_properties and isinstance(o, Variable):
            objs.append((str(s), pi, str(o), opt))
        elif pi in onto.datatype_properties and isinstance(o, Variable):
            datas.append((str(s), pi, str(o)))
        else:
            return None, f"prédicat « {local_name(pi)} » absent de l'ontologie ou non exprimable"
    if not objs and not cls:
        return None, "aucune classe ni relation"
    root = next((v for v in cls), None) or objs[0][0]
    steps: list[Step] = []
    placed = {root}
    pending = list(objs)
    while pending:
        for t in list(pending):
            s, p, o, opt = t
            if s in placed and o not in placed:
                steps.append(Step(from_var=s, property_iri=p, to_var=o, to_class_iri=cls.get(o), optional=opt))
                placed.add(o)
            elif o in placed and s not in placed:
                steps.append(Step(from_var=o, property_iri=p, inverse=True, to_var=s, to_class_iri=cls.get(s), optional=opt))
                placed.add(s)
            elif s in placed and o in placed:
                return None, "cycle dans le motif"
            else:
                continue
            pending.remove(t)
            break
        else:
            return None, "motif non connexe"
    dvar = {v: (s, p) for s, p, v in datas}
    select: list[SelectItem] = []
    for v in proj:
        if v in dvar:
            select.append(SelectItem(var=dvar[v][0], property_iri=dvar[v][1]))
        elif v in placed:
            select.append(SelectItem(var=v))
        else:
            return None, f"variable « {v} » non reconnue"
    ob = []
    for v, d in order:
        if v in dvar:
            ob.append(OrderItem(var=dvar[v][0], property_iri=dvar[v][1], desc=d))
        elif v in placed:
            ob.append(OrderItem(var=v, desc=d))
        else:
            return None, "tri sur une variable inconnue"
    try:
        lim = int(limit) if limit is not None else None
        off = int(offset) if offset else None
    except (TypeError, ValueError):
        return None, "LIMIT illisible"
    for s, vv in {(a, b) for a, b in [dvar[v] for v in dvar]}:
        pass
    return GuidedQuery(root=Root(var=root, class_iri=cls.get(root)), steps=steps, select=select, order_by=ob,
                       limit=lim, offset=off, distinct=distinct), \
        "propriétés de données lues en OPTIONAL" if datas else ""
