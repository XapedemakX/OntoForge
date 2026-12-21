"""Arbre de requête guidée et génération SPARQL — référence QGI pure, pilotée par le vocabulaire (L71).

Extrait de ``builder.py`` (L15 à L69) sans changement de comportement : modèles pydantic de l'arbre (``GuidedQuery``, ``Cond``…),
validation structurelle (``validate_structure``), abaissement des groupes « ET » (``lower_logic``) et rendu SPARQL 1.1
(``to_sparql``). Ne dépend que de ``core.iris`` et d'un objet ``queries.vocabulary.Vocabulary`` (contrat
``qgi/contracts/vocabulary.schema.json``) : ni modèle de projet OntoForge, ni rdflib. ``builder.py`` réexporte tout ce module
(compatibilité des imports) et garde ce qui lit l'ontologie (``Suggester``, avertissements sémantiques, traductions).
Bornes L69 : ``qgi/contracts/constants.json`` (copie ``qgi_constants.json`` du paquet).
"""
from __future__ import annotations

import math
import datetime as _dt
import re
from typing import TYPE_CHECKING, Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from ..core.iris import OWL, RDF, RDFS, XSD, local_name
from .constants import CONSTANTS

if TYPE_CHECKING:
    from .vocabulary import Vocabulary

_BOUNDS = CONSTANTS["logic_bounds"]
SKOS_PREF = "http://www.w3.org/2004/02/skos/core#prefLabel"
RDF_TYPE = RDF + "type"
VAR_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,30}$")
FilterKind = Literal["text_contains", "equals", "regex", "lang", "number_range", "date_range", "in_values"]
MAX_LIMIT = _BOUNDS["max_limit"]
DEFAULT_PREFIXES = {"rdf": RDF, "rdfs": RDFS, "xsd": XSD, "owl": OWL}


# --------------------------------------------------------------------------------------------- modèle

class Root(BaseModel):
    var: str
    class_iri: Optional[str] = None  # None = n'importe quel sujet


class Step(BaseModel):
    from_var: str
    property_iri: str
    inverse: bool = False  # True : ?to property ?from
    to_var: str
    to_class_iri: Optional[str] = None
    optional: bool = False
    negated: bool = False  # « n'a pas de … » (FILTER NOT EXISTS)


class QFilter(BaseModel):
    var: str
    kind: FilterKind
    property_iri: Optional[str] = None  # propriété de données de `var` visée ; None = `var` est la valeur
    value: Any = None  # texte, motif, minimum, valeur d'égalité
    value2: Any = None  # maximum (number_range / date_range)
    values: list[Any] = Field(default_factory=list)  # in_values
    lang: Optional[str] = None  # kind=lang, ou étiquette de langue d'un littéral `equals`
    datatype: Optional[str] = None
    is_iri: bool = False  # les valeurs sont des IRIs
    case_insensitive: bool = True
    negate: bool = False
    as_values: bool = False  # L75 : in_values sur des IRI sans propriété (individus résolus) rendu par `VALUES ?var { … }` au lieu de FILTER … IN
    fold: bool = False  # L69 : « contient » / « égal à » sur du texte, casse ET accents ignorés (même repli que la recherche libre L68)


LogicOp = Literal["and", "or"]
MAX_LOGIC_DEPTH = _BOUNDS["max_logic_depth"]      # D-L69-01 (À CONFIRMER) : profondeur d'imbrication (groupe racine = 1, sous-groupe ou classe liée = +1)
MAX_LOGIC_NODES = _BOUNDS["max_logic_nodes"]     # critères + groupes + conditions liées, toutes variables confondues
MAX_PATH_HOPS = _BOUNDS["max_path_hops"]        # longueur du chemin d'une condition sur une classe liée
_HEX = frozenset("0123456789abcdefABCDEF")
MAX_LOGIC_VALUE = _BOUNDS["max_logic_value_chars"]    # caractères par valeur d'un critère combiné
MAX_LOGIC_VALUES = _BOUNDS["max_logic_values"]   # valeurs d'une liste « est l'un de » dans un critère combiné


class PathHop(BaseModel):
    """Un pas du chemin d'une condition sur une classe liée : `?from property ?to` (ou l'inverse)."""
    property_iri: str
    inverse: bool = False
    to_class_iri: Optional[str] = None


class Cond(BaseModel):
    """Nœud de l'arbre logique (L69) d'une variable.
    - `group` : `items` reliés deux à deux par `ops[i]` (« and » par défaut) ; ET prioritaire sur OU (A et B ou C = (A et B) ou C).
    - `filter` : un critère (`filter`) sur la variable sujet ; `filter.var` est ignoré (remplacé par le sujet).
    - `related` : il existe, par `path`, une entité liée qui vérifie `where` (groupe sur la fin du chemin ; None = le lien existe).
    `negate` : NON du nœud (groupe : !(…), critère et classe liée : NOT EXISTS)."""
    type: Literal["group", "filter", "related"] = "group"
    ops: list[LogicOp] = Field(default_factory=list)
    items: list["Cond"] = Field(default_factory=list)
    negate: bool = False
    filter: Optional[QFilter] = None
    path: list[PathHop] = Field(default_factory=list)
    where: Optional["Cond"] = None


class SelectItem(BaseModel):
    var: str
    property_iri: Optional[str] = None
    label: bool = False  # ajoute le libellé (rdfs:label) de `var`


class OrderItem(BaseModel):
    var: str
    property_iri: Optional[str] = None
    desc: bool = False


class GuidedQuery(BaseModel):
    root: Root
    steps: list[Step] = Field(default_factory=list)
    filters: list[QFilter] = Field(default_factory=list)
    select: list[SelectItem] = Field(default_factory=list)  # vide = toutes les variables non niées
    order_by: list[OrderItem] = Field(default_factory=list)
    limit: Optional[int] = 100
    offset: Optional[int] = None
    distinct: bool = True
    subclasses: bool = False  # `a/rdfs:subClassOf*` au lieu de `a` (inférence de sous-classes côté requête)
    label_lang: Optional[str] = None  # langue des libellés demandés (None = toutes)
    logic: dict[str, Cond] = Field(default_factory=dict)  # L69 : variable -> groupe ET/OU (s'ajoute en ET aux `filters`)

    @field_validator("limit")
    @classmethod
    def _limit(cls, v: Optional[int]) -> Optional[int]:
        if v is not None and not 1 <= v <= MAX_LIMIT:
            raise ValueError(f"limit doit être compris entre 1 et {MAX_LIMIT}")
        return v

    @field_validator("offset")
    @classmethod
    def _offset(cls, v: Optional[int]) -> Optional[int]:
        if v is not None and v < 0:   # L71 (défaut L70) : « OFFSET -1 » est un SPARQL invalide ; refus 422 à la validation
            raise ValueError("offset doit être positif ou nul")
        return v


class GuidedError(ValueError):
    """Requête guidée structurellement invalide (variable inconnue, doublon…)."""


def all_vars(q: GuidedQuery) -> list[str]:
    return [q.root.var] + [s.to_var for s in q.steps]


def validate_structure(q: GuidedQuery) -> None:
    """Lève GuidedError si la structure est invalide (variables, négations, arbre logique et ses bornes). Pur : aucun vocabulaire."""
    seen: list[str] = []
    for v in all_vars(q):
        if not VAR_RE.match(v):
            raise GuidedError(f"Nom de variable invalide « {v} » (lettres, chiffres, _ ; 31 caractères maximum).")
        if v in seen:
            raise GuidedError(f"Variable « {v} » déclarée deux fois.")
        seen.append(v)
    known = {q.root.var}
    negated: set[str] = set()
    for i, s in enumerate(q.steps, 1):
        if s.from_var not in known:
            raise GuidedError(f"Étape {i} : la variable de départ « {s.from_var} » n'est pas encore définie.")
        if s.from_var in negated:
            raise GuidedError(f"Étape {i} : « {s.from_var} » est une variable niée, elle ne peut pas servir de départ.")
        known.add(s.to_var)
        if s.negated:
            negated.add(s.to_var)
    for f in q.filters:
        if f.var not in known:
            raise GuidedError(f"Filtre sur une variable inconnue « {f.var} ».")
        if f.var in negated:
            raise GuidedError(f"Filtre sur la variable niée « {f.var} ».")
    _check_logic(q, known, negated)
    for it in [*q.select, *q.order_by]:
        if it.var not in known:
            raise GuidedError(f"Variable inconnue « {it.var} » dans la sélection ou le tri.")
        if it.var in negated:
            raise GuidedError(f"La variable niée « {it.var} » ne peut pas être sélectionnée.")


def _check_logic(q: GuidedQuery, known: set[str], negated: set[str]) -> None:
    """Bornes et structure de l'arbre logique (L69) : profondeur, nombre de nœuds, chemin, longueur des valeurs."""
    count = 0

    def walk(c: Cond, depth: int) -> None:
        nonlocal count
        count += 1
        if count > MAX_LOGIC_NODES:
            raise GuidedError(f"Trop de critères combinés (au plus {MAX_LOGIC_NODES}).")
        if c.type == "group" and depth > MAX_LOGIC_DEPTH:
            raise GuidedError(f"Imbrication trop profonde (au plus {MAX_LOGIC_DEPTH} niveaux).")
        if c.type == "group":
            if len(c.ops) > max(len(c.items) - 1, 0):
                raise GuidedError("Groupe : plus d'opérateurs que de jointures.")
            for it in c.items:
                walk(it, depth + 1 if it.type == "group" else depth)
        elif c.type == "filter":
            f = c.filter
            if f is None:
                raise GuidedError("Critère vide.")
            vals = [f.value, f.value2, *f.values]
            if len(f.values) > MAX_LOGIC_VALUES:
                raise GuidedError(f"Trop de valeurs dans un critère (au plus {MAX_LOGIC_VALUES}).")
            if any(isinstance(v, str) and len(v) > MAX_LOGIC_VALUE for v in vals):
                raise GuidedError(f"Valeur trop longue (au plus {MAX_LOGIC_VALUE} caractères).")
        else:
            if not 1 <= len(c.path) <= MAX_PATH_HOPS:
                raise GuidedError(f"Condition sur une classe liée : chemin de 1 à {MAX_PATH_HOPS} relations.")
            if c.where is not None:
                if c.where.type != "group":
                    raise GuidedError("Condition sur une classe liée : un groupe est attendu.")
                walk(c.where, depth + 1)

    for var, g in q.logic.items():
        if var not in known:
            raise GuidedError(f"Conditions sur une variable inconnue « {var} ».")
        if var in negated:
            raise GuidedError(f"Conditions sur la variable niée « {var} ».")
        if g.type != "group":
            raise GuidedError("Les conditions d'une variable forment un groupe.")
        walk(g, 1)


def lower_logic(q: GuidedQuery) -> GuidedQuery:
    """Un groupe purement « ET » de critères non niés en tant que groupe redevient des `filters` linéaires : même SPARQL
    qu'avant L69 (rétrocompatibilité, meilleures traductions). Les groupes vides disparaissent."""
    if not q.logic:
        return q
    filters = list(q.filters)
    logic: dict[str, Cond] = {}
    for var, g in q.logic.items():
        if not g.items:
            continue
        flat = not g.negate and all(o == "and" for o in g.ops) and all(i.type == "filter" and i.filter for i in g.items)
        if flat:
            for i in g.items:
                f = i.filter.model_copy(update={"var": var})  # type: ignore[union-attr]
                filters.append(f.model_copy(update={"negate": f.negate != i.negate}))
        else:
            logic[var] = g
    return q.model_copy(update={"filters": filters, "logic": logic})


# ------------------------------------------------------------------------------------ rendu SPARQL

IRIREF = re.compile(r"^[^\x00-\x20<>\"{}|^`\\]*\Z")   # \Z et non $ : « $ » accepte un retour ligne final (S-13)
LANGTAG = re.compile(r"^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*$")
PREFIX_NAME = re.compile(r"^([A-Za-z][\w\-]*)?$")
OWL2_DATATYPES = {XSD + n for n in (
    "string", "normalizedString", "token", "language", "Name", "NCName", "NMTOKEN", "boolean", "decimal", "integer", "nonNegativeInteger",
    "nonPositiveInteger", "positiveInteger", "negativeInteger", "long", "int", "short", "byte", "unsignedLong", "unsignedInt",
    "unsignedShort", "unsignedByte", "double", "float", "date", "dateTime", "dateTimeStamp", "time", "gYear", "gYearMonth", "gMonth",
    "gMonthDay", "gDay", "duration", "dayTimeDuration", "yearMonthDuration", "anyURI", "hexBinary", "base64Binary")} | {
    RDF + "langString", RDF + "PlainLiteral", RDF + "XMLLiteral", RDFS + "Literal", OWL + "real", OWL + "rational"}


def valid_iri(i: str) -> bool:
    return isinstance(i, str) and bool(i) and bool(IRIREF.match(i))


class _Terms:
    """Compactage des IRIs en noms préfixés + échappement strict des littéraux (IRIREF, langtag validés)."""

    def __init__(self, prefixes: dict[str, str]):
        self.prefixes = {k: v for k, v in prefixes.items() if v and PREFIX_NAME.match(k) and valid_iri(v)}
        self.used: set[str] = set()

    def iri(self, i: str) -> str:
        if not valid_iri(i):
            raise GuidedError(f"IRI invalide ou dangereuse : {str(i)[:60]!r}.")
        best: Optional[tuple[str, str]] = None
        for p, ns in self.prefixes.items():
            if i.startswith(ns) and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_\-]*", i[len(ns):] or "") \
                    and (best is None or len(ns) > len(self.prefixes[best[0]])):
                best = (p, i[len(ns):])
        if best is None:
            return f"<{i}>"
        self.used.add(best[0])
        return f"{best[0]}:{best[1]}"

    @staticmethod
    def string(s: str) -> str:
        """Littéral chaîne SPARQL. L89 (SEC-L87-02, D-L89-02) : rdflib relit `\\uXXXX` / `\\UXXXXXXXX` même derrière un antislash doublé
        (et avale jusqu'à 8 chiffres hexadécimaux) : la valeur cherchée n'était pas celle saisie. Un « u » / « U » qui suit un antislash est donc écrit
        `\\u0075` / `\\u0055`, de même que les chiffres hexadécimaux qui le suivent et ceux qui suivent un échappement de contrôle ; un
        moteur conforme (§19.2 : échappements lus avant l'analyse) lit la même chaîne. Jena : À VÉRIFIER."""
        out: list[str] = []
        pending = False   # le dernier élément émis est un `\\uXXXX` : un chiffre hexadécimal suivant serait avalé
        i, n = 0, len(s)
        while i < n:
            c = s[i]
            i += 1
            if pending and c in _HEX:
                out.append(f"\\u{ord(c):04x}")
                continue
            pending = False
            if c == "\\":
                out.append("\\\\")
                if i < n and s[i] in "uU":
                    out.append(f"\\u{ord(s[i]):04x}")
                    i += 1
                    pending = True
            elif c == '"':
                out.append('\\"')
            elif c == "\n":
                out.append("\\n")
            elif c == "\r":
                out.append("\\r")
            elif c == "\t":
                out.append("\\t")
            elif ord(c) < 0x20:
                out.append(f"\\u{ord(c):04x}")
                pending = True
            else:
                out.append(c)
        return '"' + "".join(out) + '"'

    def literal(self, v: Any, lang: Optional[str] = None, datatype: Optional[str] = None) -> str:
        if isinstance(v, bool):
            return "true" if v else "false"
        if isinstance(v, (int, float)) and not datatype:
            if isinstance(v, float) and not math.isfinite(v):
                raise GuidedError("Valeur numérique non finie.")
            return repr(v)
        s = str(v)
        if datatype:
            return f"{self.string(s)}^^{self.iri(datatype)}"
        if lang:
            if not LANGTAG.match(lang):
                raise GuidedError(f"Étiquette de langue invalide « {lang[:20]} ».")
            return f"{self.string(s)}@{lang}"
        return self.string(s)

    def header(self) -> str:
        return "".join(f"PREFIX {p}: <{self.prefixes[p]}>\n" for p in sorted(self.used))


def _num(v: Any) -> str:
    if isinstance(v, bool):
        raise GuidedError("Une valeur numérique est attendue.")
    if isinstance(v, (int, float)):
        if isinstance(v, float) and not math.isfinite(v):
            raise GuidedError("Valeur numérique non finie.")
        return repr(v)
    s = str(v).strip().replace(",", ".")
    try:
        return str(int(s))
    except ValueError:
        try:
            f = float(s)
            if not math.isfinite(f):
                raise ValueError
            return repr(f)
        except ValueError:
            raise GuidedError(f"Valeur numérique invalide « {v} ».") from None


def _safe(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9_]", "_", name)[:24] or "p"


class _Names:
    """Attribue des noms de variables SPARQL sans collision avec ceux de l'utilisateur."""

    def __init__(self, taken: list[str]):
        self.taken = set(taken)
        self.props: dict[tuple[str, str], str] = {}

    def prop(self, var: str, prop: str, suffix: Optional[str] = None) -> str:
        key = (var, prop)
        if key not in self.props:
            base = f"{var}_{_safe(suffix or local_name(prop))}"
            cand, i = base, 2
            while cand in self.taken:
                cand, i = f"{base}{i}", i + 1
            self.taken.add(cand)
            self.props[key] = cand
        return self.props[key]


def default_prefixes(vocab: "Optional[Vocabulary]", extra: Optional[dict[str, str]] = None) -> dict[str, str]:
    """rdf, rdfs, xsd, owl ; puis les préfixes du vocabulaire (et skos) ; puis `extra`."""
    px = dict(DEFAULT_PREFIXES)
    if vocab is not None:
        px.update(vocab.prefixes)
        px.setdefault("skos", "http://www.w3.org/2004/02/skos/core#")
    px.update(extra or {})
    return px


class _Group:
    """Groupe SPARQL ({ … }) : triplets obligatoires, filtres, puis sous-groupes OPTIONAL imbriqués."""

    def __init__(self) -> None:
        self.req: list[str] = []
        self.flt: list[str] = []
        self.kids: list[str] = []
        self.opt: list["_Group"] = []

    def render(self, ind: str = "  ") -> list[str]:
        out = [ind + x for x in [*self.req, *self.flt]]
        for k in self.kids:
            out.append(ind + k)
        for g in self.opt:
            out.append(ind + "OPTIONAL {")
            out += g.render(ind + "  ")
            out.append(ind + "}")
        return out


def to_sparql(q: GuidedQuery, vocab: "Optional[Vocabulary]" = None, prefixes: Optional[dict[str, str]] = None) -> str:
    """SPARQL 1.1 (SELECT) de la requête guidée. Tout ce qui dépend d'une variable optionnelle est émis DANS son OPTIONAL.
    Tous les termes préfixés (rdf, rdfs…) sont déclarés. Lève GuidedError si la structure ou une IRI est invalide.
    `vocab` (L71) : préfixes, type de valeur des attributs et datatypes déclarés ; None = sans vocabulaire (règles par défaut)."""
    onto = vocab
    validate_structure(q)
    q = lower_logic(q)
    t = _Terms(default_prefixes(onto, prefixes))
    names = _Names(all_vars(q))
    negated = {s.to_var for s in q.steps if s.negated}
    root = _Group()
    home: dict[str, _Group] = {q.root.var: root}
    rdf_type, sub_of, rdfs_label = t.iri(RDF_TYPE), t.iri(RDFS + "subClassOf"), t.iri(RDFS + "label")

    def typing(var: str, cls: Optional[str]) -> list[str]:
        if not cls:
            return []
        return [f"?{var} {rdf_type}/{sub_of}* {t.iri(cls)} ." if q.subclasses else f"?{var} a {t.iri(cls)} ."]

    root.req += typing(q.root.var, q.root.class_iri)
    for s in q.steps:
        a, b = ("?" + s.to_var, "?" + s.from_var) if s.inverse else ("?" + s.from_var, "?" + s.to_var)
        tr = [f"{a} {t.iri(s.property_iri)} {b} ."] + typing(s.to_var, s.to_class_iri)
        g = home[s.from_var]
        if s.negated:
            g.flt.append("FILTER NOT EXISTS { " + " ".join(tr) + " }")
            home[s.to_var] = g
        elif s.optional:
            sub = _Group()
            sub.req += tr
            g.opt.append(sub)
            home[s.to_var] = sub
        else:
            g.req += tr
            home[s.to_var] = g
    # filtres : triplet de donnée dans le groupe de la variable ; négation = NOT EXISTS (pas de triplet obligatoire)
    pos_props = {(f.var, f.property_iri) for f in q.filters if f.property_iri and not f.negate}
    for i, f in enumerate(q.filters):
        g = home[f.var]
        if f.property_iri and f.negate:
            x = "?" + names.prop(f.var, f.property_iri + f"#neg{i}", local_name(f.property_iri) + "_n")
            inner = _filter(f.model_copy(update={"negate": False}), x, t, onto)
            g.flt.append(f"FILTER NOT EXISTS {{ ?{f.var} {t.iri(f.property_iri)} {x} . {inner} }}")
        elif f.property_iri:
            v = names.prop(f.var, f.property_iri)
            line = f"?{f.var} {t.iri(f.property_iri)} ?{v} ."
            if line not in g.req:
                g.req.append(line)
            g.flt.append(_filter(f, "?" + v, t, onto))
        elif f.kind == "in_values" and f.as_values and f.is_iri and not f.negate and f.values:
            g.req.append(f"VALUES ?{f.var} {{ {' '.join(t.iri(str(x)) for x in f.values)} }}")   # L75 : IRI validées par `_Terms.iri`
        else:
            g.flt.append(_filter(f, "?" + f.var, t, onto))
    # L69 : arbre ET / OU / NON d'une variable -> une expression FILTER parenthésée dans le groupe de la variable
    lg = _Logic(t, names, onto, q.subclasses)
    for var, cond in q.logic.items():
        expr = lg.expr(cond, var)
        if expr is not None:
            home[var].flt.append(f"FILTER({expr})")
    # sélection
    cols: list[str] = []
    label_var: dict[str, str] = {}
    items = q.select or [SelectItem(var=v) for v in all_vars(q) if v not in negated]
    for it in items:
        g = home[it.var]
        if it.property_iri:
            v = names.prop(it.var, it.property_iri)
            if (it.var, it.property_iri) not in pos_props:
                line = f"?{it.var} {t.iri(it.property_iri)} ?{v}"
                if not any(line in o.req for o in g.opt):
                    sub = _Group()
                    sub.req.append(line + " .")
                    g.opt.append(sub)
            cols.append(v)
        else:
            cols.append(it.var)
        if it.label:
            lv = label_var.get(it.var)
            if lv is None:
                lv = label_var[it.var] = names.prop(it.var, "label", "label")
                sub = _Group()
                sub.req.append(f"?{it.var} {rdfs_label} ?{lv} .")
                if q.label_lang:
                    sub.flt.append(f"FILTER(LANG(?{lv}) = \"\" || LANGMATCHES(LANG(?{lv}), {t.string(q.label_lang)}))")
                g.opt.append(sub)
            cols.append(lv)
    cols = list(dict.fromkeys(cols))
    order = []
    for o in q.order_by:
        v = names.prop(o.var, o.property_iri) if o.property_iri else o.var
        if o.property_iri and (o.var, o.property_iri) not in pos_props and v not in cols:
            sub = _Group()
            sub.req.append(f"?{o.var} {t.iri(o.property_iri)} ?{v} .")
            home[o.var].opt.append(sub)
        order.append(f"DESC(?{v})" if o.desc else f"?{v}")
    lines = [f"SELECT {'DISTINCT ' if q.distinct else ''}{' '.join('?' + c for c in cols)}", "WHERE {"]
    lines += root.render()
    lines.append("}")
    if order:
        lines.append("ORDER BY " + " ".join(order))
    if q.limit:
        lines.append(f"LIMIT {q.limit}")
    if q.offset:
        lines.append(f"OFFSET {q.offset}")
    return t.header() + ("\n" if t.used else "") + "\n".join(lines) + "\n"


class _Logic:
    """Rendu SPARQL de l'arbre logique (L69). Chaque critère sur une propriété de données devient `EXISTS { ?s :p ?x FILTER(…) }`
    (« a au moins une valeur qui… », exact même pour une propriété multivaluée) ; NON = `NOT EXISTS` ; un critère sur l'entité
    elle-même (« est l'un de ») est une expression directe. Aucune expression ne lève d'erreur (EXISTS est toujours défini, la
    variable sujet est liée) : la logique reste à deux valeurs et `!(…)` est la négation exacte. ET prioritaire sur OU : chaque
    suite de « et » est parenthésée, puis les suites sont reliées par `||`."""

    def __init__(self, t: _Terms, names: "_Names", onto: "Optional[Vocabulary]", subclasses: bool):
        self.t, self.names, self.onto, self.sub = t, names, onto, subclasses
        self.n = 0

    def fresh(self, base: str) -> str:
        """Variable interne unique (`?brand_1`, `?brandName_2`…), jamais en collision avec celles de l'utilisateur."""
        while True:
            self.n += 1
            b = _safe(base)[:16]
            cand = f"{b[:1].lower()}{b[1:]}_{self.n}"
            if cand not in self.names.taken:
                self.names.taken.add(cand)
                return cand

    def typing(self, var: str, cls: Optional[str]) -> str:
        if not cls:
            return ""
        t = self.t
        return (f" ?{var} {t.iri(RDF_TYPE)}/{t.iri(RDFS + 'subClassOf')}* {t.iri(cls)} ." if self.sub
                else f" ?{var} a {t.iri(cls)} .")

    def expr(self, c: Cond, subj: str) -> Optional[str]:
        if c.type == "group":
            parts = [(self.expr(i, subj), c.ops[k - 1] if 0 < k <= len(c.ops) else "and") for k, i in enumerate(c.items)]
            runs: list[list[str]] = []
            for e, op in parts:
                if e is None:
                    continue
                if not runs or op == "or":
                    runs.append([e])
                else:
                    runs[-1].append(e)
            if not runs:
                return None
            ands = [r[0] if len(r) == 1 else "(" + " && ".join(r) + ")" for r in runs]
            body = ands[0] if len(ands) == 1 else "(" + " || ".join(ands) + ")"
            if c.negate:
                return f"!{body}" if body.startswith("(") else f"!({body})"
            return body
        if c.type == "filter":
            f = c.filter
            assert f is not None
            neg = f.negate != c.negate
            f = f.model_copy(update={"var": subj, "negate": False})
            if f.property_iri:
                x = self.fresh(local_name(f.property_iri))
                inner = _filter_expr(f, "?" + x, self.t, self.onto)
                return (f"{'NOT ' if neg else ''}EXISTS {{ ?{subj} {self.t.iri(f.property_iri)} ?{x} . FILTER({inner}) }}")
            inner = _filter_expr(f, "?" + subj, self.t, self.onto)
            return f"!{inner}" if neg else inner
        # related : chemin puis sous-conditions sur la fin du chemin
        prev, pat = subj, ""
        for h in c.path:
            nxt = self.fresh(local_name(h.to_class_iri or h.property_iri))
            a, b = (nxt, prev) if h.inverse else (prev, nxt)
            pat += f" ?{a} {self.t.iri(h.property_iri)} ?{b} ." + self.typing(nxt, h.to_class_iri)
            prev = nxt
        sub = self.expr(c.where, prev) if c.where is not None else None
        flt = f" FILTER({sub})" if sub else ""
        return f"{'NOT ' if c.negate else ''}EXISTS {{{pat}{flt} }}"


def _filter(f: QFilter, v: str, t: _Terms, onto: "Optional[Vocabulary]") -> str:
    return f"FILTER({_filter_expr(f, v, t, onto)})"


def _folded(f: QFilter, v: str, t: _Terms, onto: "Optional[Vocabulary]") -> Optional[str]:
    """L69 : repli de casse et d'accents de la recherche libre (L68, `search.accent_regex`) pour « contient » / « égal à »."""
    if not f.fold or f.kind not in ("text_contains", "equals") or not isinstance(f.value, str) or not f.value:
        return None
    if f.is_iri or f.datatype or f.lang or (onto is not None and not _textish(f, [f.value], onto)):
        return None
    from .search import accent_regex  # import tardif : search importe ce module
    pat = accent_regex(str(f.value))
    if not pat:
        raise GuidedError(f"Rien de cherchable dans « {str(f.value)[:30]} ».")
    if f.kind == "equals":
        pat = f"^{pat}$"
    return f"REGEX(STR({v}), {t.string(pat)}, \"i\")"


def _filter_expr(f: QFilter, v: str, t: _Terms, onto: "Optional[Vocabulary]") -> str:
    def wrap(expr: str) -> str:
        return f"{'!' if f.negate else ''}({expr})"

    folded = _folded(f, v, t, onto)
    if folded is not None:
        return wrap(folded)
    if f.kind == "text_contains":
        if f.value in (None, ""):
            raise GuidedError("Filtre « contient » : valeur manquante.")
        s = str(f.value)
        return wrap(f"CONTAINS(LCASE(STR({v})), {t.string(s.lower())})" if f.case_insensitive
                    else f"CONTAINS(STR({v}), {t.string(s)})")
    if f.kind == "regex":
        if not f.value:
            raise GuidedError("Filtre « regex » : motif manquant.")
        return wrap(f"REGEX(STR({v}), {t.string(str(f.value))}{', \"i\"' if f.case_insensitive else ''})")
    if f.kind == "lang":
        if not f.lang and not f.value:
            raise GuidedError("Filtre « langue » : code de langue manquant.")
        rng = str(f.lang or f.value)
        if rng != "*" and not LANGTAG.match(rng):
            raise GuidedError(f"Étiquette de langue invalide « {rng[:20]} ».")
        return wrap(f"LANGMATCHES(LANG({v}), {t.string(rng)})")
    if f.kind == "equals":
        if f.value is None:
            raise GuidedError("Filtre « égal à » : valeur manquante.")
        if _textish(f, [f.value], onto):  # "Clio" = "Clio"@fr est faux (RDFterm-equal) : comparer les chaînes
            return wrap(f"STR({v}) = {t.string(str(f.value))}")
        return wrap(f"{v} = {_value(f, f.value, t, onto)}")
    if f.kind == "in_values":
        if not f.values:
            raise GuidedError("Filtre « parmi » : liste de valeurs vide.")
        if _textish(f, f.values, onto):
            return wrap(f"STR({v}) IN ({', '.join(t.string(str(x)) for x in f.values)})")
        return wrap(f"{v} IN ({', '.join(_value(f, x, t, onto) for x in f.values)})")
    if f.kind == "number_range":
        parts = []
        if f.value not in (None, ""):
            parts.append(f"{v} >= {_num(f.value)}")
        if f.value2 not in (None, ""):
            parts.append(f"{v} <= {_num(f.value2)}")
        if not parts:
            raise GuidedError("Filtre « intervalle numérique » : borne manquante.")
        return wrap(" && ".join(parts))
    if f.kind == "date_range":
        parts = []
        dt = f.datatype or _date_datatype(f, onto)
        if dt not in OWL2_DATATYPES and not (onto is not None and dt in onto.datatypes):
            raise GuidedError(f"Datatype inconnu « {dt[:60]} ».")
        for val, op, end in ((f.value, ">=", False), (f.value2, "<=", True)):
            if val in (None, ""):
                continue
            sval = str(val).strip()
            if end and dt == XSD + "dateTime" and re.fullmatch(r"\d{4}-\d{2}-\d{2}", sval):
                # L68 (R9) : jour entier en borne haute -> « < lendemain 00:00:00 » (ne perd pas 23:59:59,5)
                try:
                    nxt = (_dt.date.fromisoformat(sval) + _dt.timedelta(days=1)).isoformat()
                except ValueError:
                    raise GuidedError(f"Date invalide « {sval[:20]} ».") from None
                parts.append(f"{v} < {t.literal(nxt + 'T00:00:00', datatype=dt)}")
                continue
            parts.append(f"{v} {op} {t.literal(_date_value(sval, dt, end), datatype=dt)}")
        if not parts:
            raise GuidedError("Filtre « intervalle de dates » : borne manquante.")
        return wrap(" && ".join(parts))
    raise GuidedError(f"Type de filtre inconnu « {f.kind} ».")


def _textish(f: QFilter, vals: list[Any], onto: "Optional[Vocabulary]") -> bool:
    """Valeurs de type texte sans langue ni datatype explicites, sur une propriété textuelle ou une valeur brute."""
    if f.is_iri or f.datatype or f.lang or not all(isinstance(x, str) for x in vals):
        return False
    if onto is not None and f.property_iri in onto.attributes:
        r = onto.attribute_ranges(f.property_iri)
        return not r or r[0] in _TEXT
    return f.property_iri is None or f.property_iri == RDFS + "label"


def _date_datatype(f: QFilter, onto: "Optional[Vocabulary]") -> str:
    """xsd:dateTime par défaut (seul type comparable en SPARQL 1.1 §17.3) ; dateTimeStamp -> dateTime ; date / gYear* / time conservés."""
    if onto is not None and f.property_iri in onto.attributes:
        for r in onto.attribute_ranges(f.property_iri):
            if r == XSD + "dateTimeStamp":
                return XSD + "dateTime"
            if r in (XSD + "date", XSD + "dateTime", XSD + "gYear", XSD + "gYearMonth", XSD + "time"):
                return r
    return XSD + "dateTime"


def _date_value(s: str, dt: str, end: bool) -> str:
    """Adapte la valeur ISO au type visé (gYear : YYYY, gYearMonth : YYYY-MM, date : AAAA-MM-JJ, dateTime : complétée)."""
    s = s.strip()
    if dt == XSD + "gYear":
        return s[:4]
    if dt == XSD + "gYearMonth":
        return s[:7]
    if dt == XSD + "date":
        return s[:10]
    if dt == XSD + "time":
        return s.split("T", 1)[1] if "T" in s else ("23:59:59" if end else "00:00:00")
    if dt == XSD + "dateTime" and "T" not in s:
        s += "T23:59:59" if end else "T00:00:00"
    return s


def _value(f: QFilter, x: Any, t: _Terms, onto: "Optional[Vocabulary]") -> str:
    if f.is_iri:
        return t.iri(str(x))
    dt = f.datatype
    if dt is None and onto is not None and f.property_iri in onto.attributes:
        r = onto.attribute_ranges(f.property_iri)
        if r and r[0] in _NUMERIC | {XSD + "boolean"}:
            return _num(x) if r[0] in _NUMERIC else ("true" if str(x).lower() in ("true", "1") else "false")
    if isinstance(x, (int, float, bool)) and not dt:
        return t.literal(x)
    return t.literal(x, lang=f.lang, datatype=dt)


# --------------------------------------------------------------------------- aide à la construction

_NUMERIC = {XSD + n for n in ("integer", "int", "long", "short", "byte", "decimal", "float", "double", "nonNegativeInteger",
                              "positiveInteger", "negativeInteger", "nonPositiveInteger", "unsignedInt", "unsignedLong")}
_TEXT = {XSD + n for n in ("string", "normalizedString", "token", "anyURI", "language")} | {RDF + "langString", RDFS + "Literal"}
_DATE = {XSD + n for n in ("date", "dateTime", "dateTimeStamp", "gYear", "gYearMonth", "time")}
KINDS = {
    "text": ["text_contains", "equals", "regex", "lang", "in_values"],
    "number": ["equals", "number_range", "in_values"],
    "date": ["date_range", "equals"],
    "boolean": ["equals"],
    "other": ["equals", "in_values"],
}
