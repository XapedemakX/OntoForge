"""Famille D — propriétés de données : D01–D13 (détection, plan, construction des propriétés), D14 (liste de référence
cachée, outillage L64) et nœuds de référence des propriétés de données (D08 / D04, option `reference_nodes`, L64)."""
from __future__ import annotations

from typing import Optional

from ...core.onto_model import OWL, RDF, RDFS, XSD
from ...core.pg_model import Cardinality, EdgeType, NodeType, PGProperty, Validation
from ...core.lang import label_lang
from ._base import TOP_DATA, Ctx, expr_text, add_materialization, add_validation, finding, props_of, upper_first
from .classes import node_targets, scope, scope_text

LOSSY = {XSD + "decimal", XSD + "hexBinary", XSD + "base64Binary", XSD + "dateTimeStamp", OWL + "real",
         OWL + "rational", XSD + "gYear", XSD + "gYearMonth", XSD + "gMonth", XSD + "gDay", XSD + "gMonthDay",
         XSD + "date", XSD + "time", XSD + "duration", XSD + "dayTimeDuration", XSD + "yearMonthDuration"}
BINARY = {XSD + "hexBinary", XSD + "base64Binary"}
LANG = {RDF + "PlainLiteral", RDF + "langString"}
FACET_NAMES = {XSD + "minInclusive": "min", XSD + "maxInclusive": "max", XSD + "minExclusive": "minExclusive",
               XSD + "maxExclusive": "maxExclusive", XSD + "pattern": "pattern", XSD + "length": "length",
               XSD + "minLength": "minLength", XSD + "maxLength": "maxLength"}
INT_BOUNDS = {XSD + "nonNegativeInteger": {"min": 0}, XSD + "positiveInteger": {"min": 1},
              XSD + "nonPositiveInteger": {"max": 0}, XSD + "negativeInteger": {"max": -1}}


def _dps(ctx: Ctx):
    return sorted(ctx.onto.datatype_properties.items())


def _langs(ctx: Ctx, p: str) -> list[str]:
    return sorted({f.lang for _, f in ctx.facts_using(p) if f.lang})


# ---- L64 (SRC-01) : langues déclarées par SHACL ---------------------------------------------------------------------
DEFAULT_LANGS = ["fr", "en"]


def lang_matches(tag: str, rng: str) -> bool:
    """`langMatches` de SPARQL (filtrage de base, RFC 4647 §3.3.1) : `*` couvre toute étiquette non vide, `en` couvre `en`
    et `en-GB` ; casse ignorée."""
    t, r = (tag or "").lower(), (rng or "").lower()
    if r == "*":
        return bool(t)
    return bool(t) and (t == r or t.startswith(r + "-"))


def normalize_ranges(values: list[str]) -> list[str]:
    """Plages de langue BCP47 de base (`sh:languageIn`) : minuscules, doublons retirés, plage couverte par une autre
    retirée (`en-gb` si `en` est présent) ; `*` les couvre toutes."""
    rs = sorted({v.strip().lower() for v in values if v and v.strip()})
    if "*" in rs:
        return ["*"]
    return [r for r in rs if not any(o != r and lang_matches(r, o) for o in rs)]


def _lang_shapes(ctx: Ctx, p: str) -> list:
    """Formes de propriété actives dont le chemin est le prédicat `p` (formes imbriquées et autonomes)."""
    if ctx.shapes is None:
        return []
    seen: dict[str, object] = {}
    pss = [ps for ns in ctx.shapes.shapes.values() if not ns.deactivated for ps in ns.properties]
    pss += list(ctx.shapes.property_shapes.values())
    for ps in pss:
        if not ps.deactivated and ps.path.kind == "predicate" and ps.path.iri == p:
            seen.setdefault(ps.id, ps)
    return [seen[k] for k in sorted(seen)]


def lang_plan(ctx: Ctx, p: str) -> dict:
    """Langues des propriétés par langue de D06 : `sh:languageIn` des shapes du prédicat s'il y en a (plages normalisées,
    union de plusieurs formes), sinon langues observées, sinon `fr` et `en`. `unique` : `sh:uniqueLang true` sur une forme
    de propriété du prédicat (au plus une valeur par langue → propriété par langue scalaire). `notes` : explication du
    choix, reprise dans le constat."""
    def build():
        shapes = _lang_shapes(ctx, p)
        lists = [ps.language_in for ps in shapes if ps.language_in]
        ranges = normalize_ranges([x for li in lists for x in li])
        # L66 (revue w3c 2.4) : sh:uniqueLang retenu pour toutes les classes seulement si toutes les formes le portent
        unique = bool(shapes) and all(ps.unique_lang for ps in shapes)
        partial_unique = not unique and any(ps.unique_lang for ps in shapes)
        observed = _langs(ctx, p)
        notes: list[str] = []
        covered: list[str] = []
        if ranges and ranges != ["*"]:
            langs, source = ranges, "shacl"
            if len({tuple(normalize_ranges(li)) for li in lists}) > 1:
                notes.append("listes sh:languageIn différentes selon les shapes : union retenue (les formes "
                             "s'appliquent en conjonction : l'intersection serait la stricte validité)")
            outside = [t for t in observed if not any(lang_matches(t, r) for r in ranges)]
            if outside:
                notes.append(f"valeurs hors sh:languageIn ignorées : {', '.join(outside)}")
            covered = sorted({t for t in observed if t.lower() not in ranges and any(lang_matches(t, r) for r in ranges)})
            if covered:
                notes.append(f"{', '.join(covered)} rangé(s) sous la plage qui les couvre (langMatches)")
        elif observed:
            langs, source = observed, "observed"
            notes.append("sh:languageIn (« * ») permet toute langue : langues observées retenues" if ranges
                         else "aucune langue déclarée (sh:languageIn) : langues observées dans les données retenues")
        else:
            langs, source = list(DEFAULT_LANGS), "default"
            notes.append(("sh:languageIn (« * ») permet toute langue et aucune n'est observée" if ranges else
                          "aucune langue déclarée (sh:languageIn) ni observée")
                         + " : fr et en proposées par défaut, à ajuster (déclarer sh:languageIn dans les shapes)")
        if unique and covered:
            # L66 (revue w3c 2.2, SHACL §4.4.5) : uniqueLang compte par étiquette exacte ; `en` et `en-GB` rangés sous la
            # même propriété peuvent coexister : une propriété scalaire en écraserait une (perte silencieuse)
            unique = False
            notes.append("sh:uniqueLang compte par étiquette exacte : une étiquette et la plage qui la couvre peuvent "
                         "coexister, propriétés par langue non déclarées scalaires")
        elif partial_unique:
            notes.append("sh:uniqueLang porté par une partie des formes seulement : non retenu pour toutes les classes")
        if unique:
            notes.append("sh:uniqueLang : une valeur par langue, propriétés par langue scalaires")
        return {"langs": langs, "source": source, "unique": unique, "declared": bool(ranges) or unique, "notes": notes}
    return ctx._c(f"langplan:{p}", build)


def _max1(ctx: Ctx, p: str) -> bool:
    for c in ctx.onto.classes:
        for r, _ in ctx.all_restrictions(c):
            if r.property == p and r.kind in ("max", "exactly") and (r.n or 0) <= 1:
                return True
    for c in ctx.shape_classes(p):
        sp = ctx.shape_prop(c, p)
        if sp and sp.get("max_count") == 1:
            return True
    return False


def detect_d01(ctx):
    return [finding(ctx, "D01", p, f"{ctx.short(p)} : domaine {ctx.short(_dom(ctx, p)[0])}.", related=_dom(ctx, p))
            for p, v in _dps(ctx) if len(_dom(ctx, p)) == 1 and not ctx.union_of(p, "domain")[0]
            and ctx.endpoints(p, "domain")["reducible"]]


def detect_d02(ctx):
    return [finding(ctx, "D02", p, f"{ctx.short(p)} n'a pas de domaine"
                    + (" ; utilisée seulement via ses sous-propriétés "
                       f"({', '.join(ctx.short(s) for s in _subprops(ctx, p))})." if _subprops(ctx, p) and not _users(ctx, p)
                       else "."), related=_subprops(ctx, p))
            for p, v in _dps(ctx) if not _dom(ctx, p) and not ctx.endpoints(p, "domain")["expr"]
            and not ctx.union_of(p, "domain")[0]]


def detect_d03(ctx):
    out = []
    for p, _ in _dps(ctx):
        members, node = ctx.union_of(p, "domain")
        if members:
            ctx.consume(node)
            out.append(finding(ctx, "D03", p, f"{ctx.short(p)} : domaine = {' ⊔ '.join(ctx.short(m) for m in members)}.",
                               related=members))
    return out


def detect_d04(ctx):
    out = []
    for p, v in _dps(ctx):
        if v.functional or _max1(ctx, p) or set(v.range) & LANG:
            continue
        per_subject: dict[str, int] = {}
        for i, f in ctx.facts_using(p):
            per_subject[i] = per_subject.get(i, 0) + 1
        multi = any(n > 1 for n in per_subject.values())
        out.append(finding(ctx, "D04", p, f"{ctx.short(p)} n'est pas fonctionnelle"
                           + (" ; plusieurs valeurs observées sur un même individu." if multi else
                              " ; aucune valeur multiple observée (OWA : non prouvé)."),
                           reco={"curiosity": "list_property", "neo4j": "list_property"} if multi else None))
    return out


def detect_d05(ctx):
    out = []
    for p, v in _dps(ctx):
        for dt in v.range:
            if dt in LOSSY:
                typ, lossy, note = ctx.profile.datatype(dt)
                if not lossy and typ == "Decimal":
                    continue  # type décimal natif sans perte (Curiosity, D-L13-01)
                reco = {"curiosity": "string_lexical", "neo4j": "string_lexical"} if dt in BINARY else None
                out.append(finding(ctx, "D05", p, f"{ctx.short(p)} : {ctx.short(dt)} → {typ}. {note}".strip(),
                                   related=[dt], reco=reco,
                                   suffix=None if len([d for d in v.range if d in LOSSY]) == 1 else ctx.local(dt)))
    return out


def detect_d06(ctx):
    out = []
    for p, v in _dps(ctx):
        lp = lang_plan(ctx, p)
        if set(v.range) & LANG or _langs(ctx, p) or lp["declared"]:
            out.append(finding(ctx, "D06", p, f"{ctx.short(p)} : valeurs à langue ({', '.join(lp['langs'])})"
                               + (" ; rdf:langString n'est pas dans la carte OWL 2 (W01)." if RDF + "langString" in v.range else ".")
                               + "".join(f" Note : {n}." for n in lp["notes"]),
                               related=[d for d in v.range if d in LANG]))
    return out


def detect_d07(ctx):
    return [finding(ctx, "D07", p, f"{ctx.short(p)} est fonctionnelle.") for p, v in _dps(ctx) if v.functional]


def detect_d08(ctx):
    out = []
    for p, _ in _dps(ctx):
        dr, node = ctx.range_expr(p)
        if dr and dr.one_of:
            ctx.consume(node)
            out.append(finding(ctx, "D08", p, f"{ctx.short(p)} ∈ {{{', '.join(repr(x.value) for x in dr.one_of)}}}."))
            continue
        vals, notes = shin_values(ctx, p)
        if vals:  # L66 : sh:in seul (sans owl:oneOf) ouvre aussi l'option des nœuds de référence à liste fermée
            out.append(finding(ctx, "D08", p, f"{ctx.short(p)} ∈ {{{', '.join(repr(x) for x in vals)}}} (sh:in seul, "
                               "contrôle de validation, sans owl:oneOf)." + "".join(f" Note : {n}." for n in notes)))
    return out


# ---- L66 : liste fermée d'une propriété de données (owl:oneOf, sinon sh:in) ----------------------------------------------
def shin_values(ctx: Ctx, p: str) -> tuple[list[str], list[str]]:
    """Valeurs `sh:in` des formes actives dont le chemin est le prédicat `p` (union de toutes les formes), formes
    lexicales dédoublonnées et triées (ordre des points de code, déterministe), et notes. Étiquette de langue et datatype
    sont ignorés (la clé du nœud de référence est la forme lexicale) et signalés ; une IRI est exclue et signalée (une
    propriété de données attend des littéraux)."""
    vals: set[str] = set()
    langs: set[str] = set()
    dts: set[str] = set()
    iris: set[str] = set()
    for ps in _lang_shapes(ctx, p):
        for x in ps.in_:
            if isinstance(x, str):
                iris.add(x)
                continue
            if x.lang:
                langs.add(x.lang)
            if x.datatype and x.datatype != XSD + "string":
                dts.add(x.datatype)
            vals.add(str(x.value))
    notes = []
    if langs:
        notes.append(f"étiquettes de langue sh:in ignorées ({', '.join(sorted(langs))}) : la clé garde la forme lexicale")
    if dts:
        notes.append(f"datatypes sh:in ignorés ({', '.join(ctx.short(d) for d in sorted(dts))}) : la clé garde la "
                     "forme lexicale (texte)")
    if iris:
        notes.append(f"IRI exclues de la liste sh:in ({', '.join(ctx.short(i) for i in sorted(iris))}) : une propriété "
                     "de données attend des littéraux")
    return sorted(vals), notes


def reference_list(ctx: Ctx, p: str) -> tuple[list[str], Optional[str]]:
    """Liste fermée d'une propriété de données : `owl:oneOf` de la portée (ordre déclaré, doublons retirés), sinon `sh:in`
    seul (trié, dédoublonné) ; source `oneOf`, `sh:in` ou None."""
    dr, _ = ctx.range_expr(p)
    if dr and dr.one_of:
        return list(dict.fromkeys(str(x.value) for x in dr.one_of)), "oneOf"
    vals, _ = shin_values(ctx, p)
    return (vals, "sh:in") if vals else ([], None)


def detect_d09(ctx):
    out = []
    for d in sorted(ctx.onto.datatypes):
        dr, node = ctx.datatype_def(d)
        if dr is None:
            continue
        ctx.consume(node)
        facets = ", ".join(f"{FACET_NAMES.get(k, ctx.short(k))}={v}" for k, v in sorted(dr.facets.items()))
        users = sorted(p for p, v in _dps(ctx) if d in v.range)
        out.append(finding(ctx, "D09", d, f"Datatype {ctx.short(d)} = {ctx.short(dr.base or '?')} [{facets}] ; "
                           f"utilisé par {', '.join(ctx.short(u) for u in users) or 'aucune propriété'}.",
                           related=users))
    return out


def detect_d10(ctx):
    return [finding(ctx, "D10", p, f"{ctx.short(p)} : portée {'rdfs:Literal' if v.range else 'absente'} (non typée).")
            for p, v in _dps(ctx) if (v.range == [RDFS + "Literal"] or not v.range) and not ctx.range_expr(p)[0]
            and not v.range_expr]


def detect_d11(ctx):
    out = []
    for p, v in _dps(ctx):
        parents = [s for s in v.sub_property_of if s != TOP_DATA]
        if parents:
            out.append(finding(ctx, "D11", p, f"{ctx.short(p)} ⊑ {', '.join(ctx.short(s) for s in parents)}.",
                               related=parents))
    return out


def detect_d12(ctx):
    out = []
    for p, v in _dps(ctx):
        if len(v.range) >= 2:
            out.append(finding(ctx, "D12", p, f"{ctx.short(p)} a {len(v.range)} portées "
                               f"({', '.join(ctx.short(r) for r in v.range)}) : intersection (rdfs3), pas union.",
                               related=v.range))
        ep = ctx.endpoints(p, "domain")
        if len(ep["classes"]) >= 2:
            if ep["reducible"]:
                ctx.consume(ep["node"])
            how = (f"domaine {expr_text(ep['expr'], ctx.short)}" if ep["expr"] is not None
                   else f"{len(ep['classes'])} domaines ({', '.join(ctx.short(r) for r in ep['classes'])})")
            out.append(finding(ctx, "D12", p, f"{ctx.short(p)} : {how} : intersection (rdfs2), pas union ; "
                               "propriété rattachée à chaque conjoint nommé.",
                               related=ep["classes"], suffix="domain",
                               reco={"curiosity": "intersection_domain", "neo4j": "intersection_domain"}))
    return out


def detect_d13(ctx):
    out = {}
    for c in sorted(ctx.onto.classes):
        for r, node in ctx.all_restrictions(c):
            if ctx.is_data_prop(r.property):
                ctx.consume(node)
                fid = f"D13:{c}:{r.property}"
                txt = f"{r.kind}{' ' + str(r.n) if r.n is not None else ''}{' ' + ctx.short(r.filler) if r.filler else ''}"
                if fid in out:
                    out[fid].detail += f" ; {txt}"
                    continue
                out[fid] = finding(ctx, "D13", c, f"{ctx.short(c)} : {ctx.short(r.property)} {txt}.",
                                   suffix=r.property, related=[r.property])
    for fid, f in out.items():  # max 1 seul = propriété scalaire, déjà le choix par défaut → auto
        c, prop = f.subject, f.related[0]
        if all(r.kind == "max" and (r.n or 0) <= 1 for r, _ in ctx.all_restrictions(c) if r.property == prop):
            f.severity = "auto"
    return list(out.values())


# ---- L64 (SRC-16, D-L64-04) : listes de référence cachées --------------------------------------------------------------
D14_MIN_CARRIERS = 5   # individus portant la propriété, au moins
D14_MAX_DISTINCT = 10  # valeurs distinctes, au plus
D14_MIN_REPEAT = 2     # répétition moyenne d'une valeur, au moins (valeurs portées / valeurs distinctes)
# Portées textuelles seulement : une mesure numérique ou une date à peu de valeurs (cylindrée, année, durée) n'est pas une
# liste de référence ; c'est le principal faux positif constaté sur l'exemple automaint avec ses données de démonstration.
D14_TEXT = {XSD + "string", XSD + "normalizedString", XSD + "token", RDFS + "Literal"}
# L66 (revue w3c 1.1, RDF 1.1 Concepts §3.3) : datatype d'une valeur admis (None = littéral simple, soit xsd:string)
D14_VALUE_TYPES = {None, XSD + "string", XSD + "normalizedString", XSD + "token"}
D14_MAX_CHARS = 40     # L66 (revue w3c 1.2) : une valeur de liste est courte (40 caractères, 3 mots au plus)
D14_MAX_WORDS = 3
D14_COVERAGE = 3       # L66 (revue w3c 1.2) : au moins 3 individus porteurs par valeur distincte


def hidden_list(ctx: Ctx, p: str) -> Optional[dict]:
    """Signal de liste de référence cachée pour la propriété de données `p`, ou None.

    Heuristique sur les individus de l'ontologie (assertions de propriétés de données) : au moins `D14_MIN_CARRIERS`
    individus portent `p`, au plus `D14_MAX_DISTINCT` valeurs distinctes (au moins deux), chacune répétée en moyenne au
    moins `D14_MIN_REPEAT` fois, et au moins `D14_COVERAGE` individus par valeur distincte (L66). Exclus : liste déjà déclarée (`owl:oneOf` en portée, `sh:in` sur une forme du prédicat),
    portée non textuelle (nombres, dates, booléens : seules `xsd:string`, `xsd:normalizedString`, `xsd:token`,
    `rdfs:Literal` ou une portée absente comptent), valeur typée autrement que `xsd:string`, `xsd:normalizedString` ou
    `xsd:token` (L66), valeur de plus de 40 caractères ou 3 mots (L66), valeurs à langue, propriété dépréciée. Le monde est ouvert : c'est une proposition, jamais une déduction."""
    v = ctx.onto.datatype_properties[p]
    if v.deprecated or not set(v.range) <= D14_TEXT:
        return None
    dr, _ = ctx.range_expr(p)
    if dr and dr.one_of:
        return None
    if any(ps.in_ for ps in _lang_shapes(ctx, p)):
        return None
    carriers: set[str] = set()
    counts: dict[str, int] = {}
    for i, f in ctx.facts_using(p):
        if f.lang or f.is_iri or f.datatype not in D14_VALUE_TYPES:  # L66 : nombres, dates, booléens typés exclus
            return None
        val = str(f.value)
        if len(val) > D14_MAX_CHARS or len(val.split()) > D14_MAX_WORDS:
            return None
        carriers.add(i)
        counts[val] = counts.get(val, 0) + 1
    total, distinct = sum(counts.values()), len(counts)
    if len(carriers) < D14_MIN_CARRIERS or not 2 <= distinct <= D14_MAX_DISTINCT or total < D14_MIN_REPEAT * distinct \
            or len(carriers) < D14_COVERAGE * distinct:
        return None
    return {"values": sorted(counts), "carriers": len(carriers), "total": total}


def detect_d14(ctx):
    out = []
    for p, _ in _dps(ctx):
        h = hidden_list(ctx, p)
        if h is None:
            continue
        out.append(finding(ctx, "D14", p, f"{ctx.short(p)} : {len(h['values'])} valeurs distinctes "
                           f"({', '.join(repr(x) for x in h['values'])}) sur {h['carriers']} individus : liste de "
                           "référence possible. Proposition, pas une déduction (monde ouvert) : déclarer la liste "
                           "(owl:oneOf, axiome de portée, si elle fait partie du sens ; sh:in, contrôle de validation, "
                           "si elle ne sert qu'à valider les données ; D08) ou choisir des nœuds de référence (D04) ; "
                           "question d'atelier « classe ou valeur de liste ? »."))
    return out


DETECT = {"D01": detect_d01, "D02": detect_d02, "D03": detect_d03, "D04": detect_d04, "D05": detect_d05,
          "D06": detect_d06, "D07": detect_d07, "D08": detect_d08, "D09": detect_d09, "D10": detect_d10,
          "D11": detect_d11, "D12": detect_d12, "D13": detect_d13, "D14": detect_d14}


# ================================================================================================ helpers
def _dom(ctx: Ctx, p: str) -> list[str]:
    return ctx.endpoints(p, "domain")["classes"]


def _subprops(ctx: Ctx, p: str) -> list[str]:
    return sorted(q for q, v in ctx.onto.datatype_properties.items() if p in v.sub_property_of)


def _most_specific(ctx: Ctx, types: list[str]) -> list[str]:
    ts = [t for t in types if ctx.is_class(t)]
    return sorted(t for t in ts if not any(o != t and ctx.subsumes(t, o) for o in ts))


def _users(ctx: Ctx, p: str) -> list[str]:
    users = set(ctx.restricting_classes(p)) | set(ctx.shape_classes(p))
    for i, _ in ctx.facts_using(p):
        users |= set(_most_specific(ctx, ctx.onto.individuals[i].types))
    return sorted(users)


# ================================================================================================ construction (phase 40)
def _range_type(ctx: Ctx, p: str) -> tuple[str, Optional[str], dict]:
    """(type PG, datatype de base, facettes) pour la portée de p."""
    v = ctx.onto.datatype_properties[p]
    dr, _ = ctx.range_expr(p)
    if dr and dr.one_of:
        dts = {x.datatype for x in dr.one_of if x.datatype}
        base = dts.pop() if len(dts) == 1 else XSD + "string"
        return ctx.profile.datatype(base)[0], base, {}
    types = []
    for r in v.range or [RDFS + "Literal"]:
        if r in ctx.onto.datatypes:
            dd, _ = ctx.datatype_def(r)
            base = (dd.base if dd else None) or XSD + "string"
            types.append((ctx.profile.datatype(base)[0], base, dict(dd.facets) if dd else {}))
        else:
            types.append((ctx.profile.datatype(r)[0], r, dict(INT_BOUNDS.get(r, {}))))
    if len(types) == 1:
        return types[0]
    non_str = [t for t in types if t[0] != "String"] or types
    merged: dict = {}
    for t in types:
        merged.update({FACET_NAMES.get(k, k): v for k, v in t[2].items()})
    return non_str[0][0], non_str[0][1], merged


def build_props(ctx: Ctx) -> None:
    plan = ctx.plan
    pg = ctx.pg
    for p, v in _dps(ctx):
        if v.deprecated and plan.get("deprecated", {}).get(p, "exclude") == "exclude":
            continue
        # ---- classes porteuses
        union, _ = ctx.union_of(p, "domain")
        if union:
            classes = union
        elif _dom(ctx, p):
            classes = _dom(ctx, p)
        else:
            opt = ctx.option_of("D02", p, default="attach_to_users")
            classes = _users(ctx, p) if opt == "attach_to_users" else []
        nts = sorted({nt for c in classes for nt in node_targets(ctx, c)})
        dereified = [c for c in classes if plan["mode"].get(c) == "dereified"]
        for c in dereified:
            plan.setdefault("edge_props", {}).setdefault(c, []).append(p)
        if not nts:
            continue
        # ---- type
        typ, base, facets = _range_type(ctx, p)
        dr, _ = ctx.range_expr(p)
        ref = reference_choice(ctx, p)
        if ref:  # L64 (SRC-03) : la propriété devient une relation vers des nœuds de référence (build_reference_nodes)
            values, source = reference_list(ctx, p)
            plan.setdefault("data_ref", {})[p] = {
                "rule": ref, "carriers": nts, "base": base, "values": values, "source": source,
                "functional": bool(v.functional), "single": bool(v.functional or _max1(ctx, p))}
            continue
        if ctx.option_of("D05", p) == "string_lexical":
            typ = "String"
        is_list = ctx.option_of("D04", p) == "list_property"
        enum = []
        if dr and dr.one_of and ctx.option_of("D08", p, default="enum_property") == "enum_property":
            enum = [x.value for x in dr.one_of]
        pattern = None
        fac = {FACET_NAMES.get(k, k): val for k, val in facets.items()}
        dtype_rule = next((r for r in v.range if r in ctx.onto.datatypes), None)
        if dtype_rule and ctx.option_of("D09", dtype_rule, default="validation") == "validation":
            pattern = fac.get("pattern")
        langs = None
        if ctx.findings.get(f"D06:{p}") and ctx.option_of("D06", p) == "per_language_property":
            langs = lang_plan(ctx, p)["langs"]
        desc = ctx.onto.label(p, label_lang())
        for nt_name in nts:
            nt = pg.node_types[nt_name]
            for lang in (langs or [None]):
                name = ctx.profile.prop(ctx.local(p), lang)
                if any(x.name == name and x.source == p for x in nt.properties):
                    continue
                one = lang is not None and lang_plan(ctx, p)["unique"]  # L64 : sh:uniqueLang, une valeur par langue
                nt.properties.append(PGProperty(name=name, type=typ, is_list=is_list and not one, source=p, description=desc,
                                                enum=enum, pattern=pattern, lang=lang,
                                                note=("datatype " + ctx.short(base)) if base else None))
            plan.setdefault("prop_facets", {})[p] = fac


# ---- L64 (SRC-03, D-L64-04) : nœuds de référence des propriétés de données --------------------------------------------
def reference_choice(ctx: Ctx, p: str) -> Optional[str]:
    """Règle dont l'arbitrage demande des nœuds de référence pour `p` (D08 puis D04), sinon None. Jamais par défaut :
    aucune des deux règles ne recommande `reference_nodes` (choix humain)."""
    for rule in ("D08", "D04"):
        if f"{rule}:{p}" in ctx.findings and ctx.option_of(rule, p) == "reference_nodes":
            return rule
    return None


def _ref_base(local: str) -> str:
    """Nom de base du type de référence : préfixe `has` retiré (`hasStatus` → `Status`, `has_level` → `level`)."""
    for pre in ("has_", "has-"):
        if local.lower().startswith(pre) and len(local) > len(pre):
            return local[len(pre):]
    if local.startswith("has") and len(local) > 3 and local[3].isupper():
        return local[3:]
    return local


def build_reference_nodes(ctx: Ctx) -> None:
    """Construit, pour chaque propriété de données arbitrée en `reference_nodes`, un type de nœud de référence (clé =
    valeur lexicale) et une relation depuis chaque type porteur. Appelé après `keys.build_uri` : le type n'a pas de
    propriété `uri` (une valeur littérale n'a pas d'IRI) ; sa clé est la valeur.

    Noms (profil de la cible, translittérés en ASCII par le lot A) : type `<Base>` (suffixe `Value`, puis numéro, si le
    nom est pris), relation `Has<Base>` / `HAS_<BASE>`, retour Curiosity dérivé (`<Base>Of`). Liste fermée (`owl:oneOf`) :
    valeurs dans `NodeType.reference_values` (chargées par le connecteur / `ingest.cypher`) et dans `enum` de la clé."""
    refs = ctx.plan.get("data_ref", {})
    pg, prof = ctx.pg, ctx.profile
    for p in sorted(refs):
        r = refs[p]
        base = _ref_base(ctx.local(p))
        name = prof.node(base)
        if name in pg.node_types:
            name = prof.node(base + "_value")
            k = 2
            while name in pg.node_types:
                name, k = f"{prof.node(base + '_value')}{k}", k + 1
        value = prof.prop("value")
        label = ctx.onto.label(p, label_lang())
        dt = ctx.short(r["base"]) if r["base"] else "rdfs:Literal"
        src = " (sh:in)" if r.get("source") == "sh:in" else ""
        nt = NodeType(name=name, labels=[name], key=[value], reference_values=list(r["values"]), reference_of=p,
                      description=(f"Nœuds de référence de {ctx.short(p)} ({r['rule']}, reference_nodes) : "
                                   + (f"liste fermée {', '.join(r['values'])}{src}." if r["values"] else
                                      "valeurs ouvertes, un nœud par valeur rencontrée à l'ingestion.")))
        nt.properties.append(PGProperty(name=value, type="String", required=True, unique=True, indexed=True, source=p,
                                        description=label, enum=list(r["values"]),
                                        note=f"Valeur lexicale de {ctx.short(p)} (datatype {dt}), clé du nœud de référence."))
        pg.node_types[name] = nt
        edge_local = "has_" + base
        edge, rev = prof.edge(edge_local), prof.reverse(edge_local)
        rf = ctx.findings.get(f"{r['rule']}:{p}")
        for c in r["carriers"]:
            pg.edge_types.append(EdgeType(name=edge, from_=c, to=name, reverse=rev, source=p, description=label,
                                          cardinality=Cardinality(out="0..1" if r["single"] else "0..*"),
                                          note=f"Propriété de données {ctx.short(p)} transposée en relation vers des "
                                               f"nœuds de référence ({r['rule']})."))
            if r.get("functional") and rf is not None:
                # L66 (revue neo4j 2) : propriété fonctionnelle → au plus une relation par porteur, contrôlée
                # (validation.cypher ; Connector.cs après Link). Les max 1 de restriction (D13) et de forme (sh:maxCount)
                # sont reportés par leurs propres règles, avec leur portée.
                add_validation(ctx, rf, "functional", f"{c} : au plus une relation {edge} sortante (propriété "
                               f"fonctionnelle {ctx.short(p)}, nœuds de référence).", node_type=c, edge_type=edge,
                               params={"max": 1, "direction": "out"})
        r["node_type"], r["edge"] = name, edge


def apply_d09_build(ctx: Ctx, f, opt):
    if opt != "validation":
        return
    dr, _ = ctx.datatype_def(f.subject)
    if not dr:
        return
    fac = {FACET_NAMES.get(k, k): v for k, v in dr.facets.items()}
    for p in f.related:
        for nt, prop in props_of(ctx, p):
            kind = "pattern" if "pattern" in fac else "range"
            add_validation(ctx, f, kind, f"{nt.name}.{prop.name} respecte {ctx.short(f.subject)} "
                           f"({', '.join(f'{k}={v}' for k, v in sorted(fac.items()))}).",
                           node_type=nt.name, prop=prop.name, params=fac)


def apply_d08_build(ctx: Ctx, f, opt):
    dr, _ = ctx.range_expr(f.subject)
    values = [x.value for x in dr.one_of] if dr and dr.one_of else []
    ref = ctx.plan.get("data_ref", {}).get(f.subject)
    if ref and ref.get("node_type"):  # L64 : liste fermée portée par les nœuds de référence (L66 : ou sh:in seul)
        nt, value, vals = ref["node_type"], ctx.profile.prop("value"), list(ref["values"])
        add_validation(ctx, f, "enum", f"{nt}.{value} ∈ {{{', '.join(vals)}}} (nœuds de référence).",
                       node_type=nt, prop=value, params={"values": vals})
        return
    if not values:  # L66 : sh:in seul, propriété gardée : la forme SHACL porte déjà le contrôle (build_shacl)
        return
    for nt, prop in props_of(ctx, f.subject):
        add_validation(ctx, f, "enum", f"{nt.name}.{prop.name} ∈ {{{', '.join(values)}}}.", node_type=nt.name,
                       prop=prop.name, params={"values": values})


def apply_d12_build(ctx: Ctx, f, opt):
    fac = ctx.plan.get("prop_facets", {}).get(f.subject, {})
    for nt, prop in props_of(ctx, f.subject):
        if f.id.endswith(":domain"):
            if opt == "intersection_domain":
                add_validation(ctx, f, "other", f"Le nœud portant {prop.name} appartient à tous les domaines "
                               f"({', '.join(ctx.short(r) for r in f.related)}).", node_type=nt.name, prop=prop.name,
                               params={"all_of": f.related})
        else:
            add_validation(ctx, f, "range", f"{nt.name}.{prop.name} appartient à l'intersection "
                           f"{' ⊓ '.join(ctx.short(r) for r in f.related)}" + (f" ({fac})" if fac else "") + ".",
                           node_type=nt.name, prop=prop.name, params=dict(fac, datatypes=f.related))


def apply_d13_build(ctx: Ctx, f, opt):
    if opt != "validation":
        return
    prop_iri = f.related[0]
    nts = set(node_targets(ctx, f.subject))
    rs = [r for r, _ in ctx.all_restrictions(f.subject) if r.property == prop_iri]
    ref = ctx.plan.get("data_ref", {}).get(prop_iri)
    if ref and ref.get("edge"):  # L66 : propriété passée en nœuds de référence, restriction reportée sur la relation
        _d13_reference(ctx, f, ref, rs, nts)
        return
    for nt, prop in props_of(ctx, prop_iri):
        if nt.name not in nts:
            continue
        sc = scope(ctx, f.subject, nt.name)
        for r in rs:
            if sc is None:  # restriction d'une sous-classe aplatie : jamais obligatoire pour toute la racine
                if r.kind in ("exactly", "min", "some") and (r.n or 1) >= 1:
                    prop.required = True
                if r.kind in ("exactly", "max") and (r.n or 0) <= 1:
                    prop.is_list = False
            kind = "existence" if r.kind in ("some", "min") else "cardinality"
            add_validation(ctx, f, kind, f"{nt.name}.{prop.name}{scope_text(sc)} : {r.kind} "
                           f"{r.n if r.n is not None else ''} {ctx.short(r.filler) if r.filler else ''}".rstrip() + ".",
                           node_type=nt.name, prop=prop.name,
                           params={"kind": r.kind, "n": r.n, "datatype": r.filler,
                                   **({"discriminator": sc["discriminator"], "values": sc["values"]} if sc else {})})


# ---- L66 : restrictions D13 et formes SHACL d'une propriété passée en nœuds de référence -----------------------------------
_CARD_OUT = {(True, True): "1", (True, False): "1..*", (False, True): "0..1", (False, False): "0..*"}


def restriction_bounds(kind: str, n: Optional[int]) -> tuple[Optional[int], Optional[int]]:
    """Bornes (min, max) du nombre de relations pour une restriction de cardinalité ; (None, None) hors some/min/max/exactly."""
    if kind == "some":
        return 1, None
    if kind == "min":
        return (n or 0), None
    if kind == "max":
        return None, (n or 0)
    if kind == "exactly":
        return (n or 0), (n or 0)
    return None, None


def tighten_edge(e: EdgeType, lo: Optional[int], hi: Optional[int]) -> None:
    """Resserre la cardinalité sortante d'une relation de référence (restriction valable pour tout le type porteur)."""
    has_lo = (lo or 0) >= 1 or e.cardinality.out in ("1", "1..*")
    has_hi = (hi is not None and hi <= 1) or e.cardinality.out in ("1", "0..1")
    e.cardinality.out = _CARD_OUT[(has_lo, has_hi)]


def reference_edge_check(ctx: Ctx, f, e: EdgeType, lo: Optional[int], hi: Optional[int], what: str,
                         sc: Optional[dict], params: dict, holder: Optional[str] = None) -> None:
    """Validation de cardinalité (ou d'existence) sur la relation `e` d'un porteur, ou perte signalée.

    Portée par discriminant (sous-classe aplatie) : les contrôles générés comptent les relations de tout le type porteur
    (aucun filtre par discriminant dans validation.cypher ni Connector.cs) ; un contrôle serait faux pour les autres
    sous-types, donc il est signalé comme non reporté (kind `other` : `NotChecked` Curiosity, patron à compléter Neo4j).
    `holder` : type porteur du contrôle quand il diffère de `e.from_` (sous-type Neo4j qui porte aussi le label du parent,
    multi-labels) ; la cardinalité de la relation n'est alors pas resserrée (elle vaut pour tout le parent)."""
    holder = holder or e.from_
    if sc is not None:
        add_validation(ctx, f, "other", f"{e.from_}{scope_text(sc)} : {what} sur {e.name} non reportée (restriction "
                       "d'une sous-classe aplatie : le contrôle de degré ne filtre pas le discriminant) ; à arbitrer.",
                       node_type=e.from_, edge_type=e.name,
                       params={**params, "lost": True, "discriminator": sc["discriminator"], "values": sc["values"]})
        return
    if holder == e.from_:
        tighten_edge(e, lo, hi)
    kind = "existence" if lo == 1 and hi is None else "cardinality"
    bounds = ", ".join(x for x in (f"min {lo}" if lo is not None else "", f"max {hi}" if hi is not None else "") if x)
    add_validation(ctx, f, kind, f"{holder} : {what} → relations {e.name} ({bounds}) (nœuds de référence).",
                   node_type=holder, edge_type=e.name,
                   params={**params, "min": lo, "max": hi, "direction": "out"})


def reference_loss(ctx: Ctx, f, e: Optional[EdgeType], node_type: Optional[str], what: str, why: str, params: dict) -> None:
    """Contrainte d'une propriété passée en nœuds de référence qui ne se reporte pas sur la relation : signalée, jamais
    en silence (validation `other` explicite, `NotChecked` Curiosity, patron à compléter Neo4j), constat gardé à arbitrer."""
    add_validation(ctx, f, "other", f"{node_type or (e.from_ if e else '')} : {what} non reportée sur "
                   f"{e.name if e else 'la relation de référence'} ({why}) ; à arbitrer.",
                   node_type=node_type or (e.from_ if e else None), edge_type=e.name if e else None,
                   params={**params, "lost": True})
    if getattr(f, "severity", None) == "auto":
        f.severity = "review"


def _reference_holders(ctx: Ctx, p: str, edge: str, nts: set[str]) -> list[tuple[str, EdgeType]]:
    """(type porteur du contrôle, relation de référence) : relation partant du type, sinon relation partant d'un label
    que le type porte aussi (sous-type Neo4j multi-labels)."""
    edges = [e for e in ctx.pg.edge_types if e.source == p and e.name == edge]
    out = []
    for nt in sorted(nts):
        own = [e for e in edges if e.from_ == nt]
        labels = ctx.pg.node_types[nt].labels if nt in ctx.pg.node_types else []
        out += [(nt, e) for e in (own or [e for e in edges if e.from_ in labels])]
    return out


def _d13_reference(ctx: Ctx, f, ref: dict, rs: list, nts: set[str]) -> None:
    holders = _reference_holders(ctx, f.related[0], ref["edge"], nts)
    base = ref.get("base")
    for r in rs:
        what = f"{r.kind}{' ' + str(r.n) if r.n is not None else ''}{' ' + ctx.short(r.filler) if isinstance(r.filler, str) else ''}"
        params = {"kind": r.kind, "n": r.n, "datatype": r.filler if isinstance(r.filler, str) else None}
        if not holders:
            reference_loss(ctx, f, None, sorted(nts)[0] if nts else None, what,
                           "aucune relation de référence sur ce type", params)
            continue
        for holder, e in holders:
            sc = scope(ctx, f.subject, holder)
            lo, hi = restriction_bounds(r.kind, r.n)
            qualified = r.filler is not None and not (isinstance(r.filler, str) and r.filler in (base, RDFS + "Literal"))
            if r.kind == "only" and not qualified:
                continue  # portée déjà celle de la propriété : rien à contrôler de plus
            if r.kind not in ("some", "min", "max", "exactly"):
                reference_loss(ctx, f, e, holder, what, "seules les cardinalités se reportent sur la relation", params)
            elif qualified:
                reference_loss(ctx, f, e, holder, what, "restriction qualifiée par un autre datatype : le degré de la "
                               "relation compte toutes les valeurs", params)
            else:
                reference_edge_check(ctx, f, e, lo, hi, what, sc, params, holder)


def shacl_reference(ctx: Ctx, vid, c: str, p: str, nts: set[str], sp: dict, msg: Optional[str], shape_src: str) -> bool:
    """Forme SHACL d'une propriété de données passée en nœuds de référence : `sh:minCount` / `sh:maxCount` sur la relation
    du porteur, `sh:pattern` sur la valeur du nœud de référence, `sh:in` déjà porté par la liste fermée (sinon contrôle
    sur la valeur) ; le reste (bornes, sh:lessThan…) signalé comme non reporté. Renvoie False si `p` n'est pas concernée."""
    ref = ctx.plan.get("data_ref", {}).get(p)
    if not ref or not ref.get("edge"):
        return False
    def val(kind, desc, **kw):  # identifiants SH:<classe>:<propriété>#vN, comme build_shacl
        ctx.pg.validations.append(Validation(id=vid(), kind=kind, description=desc, source=shape_src, **kw))

    nt_ref, value = ref["node_type"], ctx.profile.prop("value")
    for holder, e in _reference_holders(ctx, p, ref["edge"], nts):
        sc = scope(ctx, c, holder)
        scp = {"discriminator": sc["discriminator"], "values": sc["values"]} if sc else {}
        lo = sp.get("min_count") if (sp.get("min_count") or 0) >= 1 else None
        hi = sp.get("max_count")
        if lo is None and hi is None:
            continue
        what = " ".join(x for x in (f"sh:minCount {lo}" if lo is not None else "",
                                    f"sh:maxCount {hi}" if hi is not None else "") if x)
        if sc is not None:
            val("other", msg or f"{holder}{scope_text(sc)} : {what} sur {e.name} non reportée (forme d'une sous-classe "
                "aplatie : le contrôle de degré ne filtre pas le discriminant) ; à arbitrer.",
                node_type=holder, edge_type=e.name, params={**scp, "min": lo, "max": hi, "lost": True})
            continue
        if holder == e.from_:
            tighten_edge(e, lo, hi)
        kind = "existence" if lo == 1 and hi is None else "cardinality"
        val(kind, msg or f"{holder} : {what} → relations {e.name} (nœuds de référence).", node_type=holder,
            edge_type=e.name, params={"min": lo, "max": hi, "direction": "out"})
    if sp.get("pattern"):
        val("pattern", msg or f"{nt_ref}.{value} ~ {sp['pattern'][0]} (nœuds de référence).", node_type=nt_ref,
            property=value, params={"pattern": sp["pattern"][0]})
    if sp.get("in"):
        vals = sorted({str(v["value"]) for v in sp["in"] if isinstance(v, dict)})  # IRI exclues (shin_values)
        if set(vals) != set(ref["values"]):  # sinon déjà porté par la liste fermée (D08)
            val("enum", f"{nt_ref}.{value} ∈ {vals} (sh:in, nœuds de référence).", node_type=nt_ref, property=value,
                params={"values": vals})
    rng = {k: sp.get(k) for k in ("min_inclusive", "max_inclusive", "min_exclusive", "max_exclusive")
           if sp.get(k) is not None}
    lost = (["bornes " + str(rng)] if rng else []) + [f"sh:lessThan {ctx.short(o)}" for o in
                                                      sp.get("less_than", []) + sp.get("less_than_or_equals", [])]
    for what in lost:
        val("other", f"{nt_ref}.{value} : {what} non reportée (clé texte des nœuds de référence) ; à arbitrer.",
            node_type=nt_ref, property=value, params={"lost": True})
    return True


def apply_d11_build(ctx: Ctx, f, opt):
    if opt != "materialize_closure":
        return
    for parent in f.related:
        for nt, prop in props_of(ctx, f.subject):
            pname = ctx.profile.prop(ctx.local(parent))
            if not any(x.name == pname for x in nt.properties):
                nt.properties.append(PGProperty(name=pname, type=prop.type, is_list=prop.is_list, source=parent,
                                                note=f"Recopie de {prop.name} (super-propriété, D11)."))
        add_materialization(ctx, f, "superProperty", f"Recopier {ctx.short(f.subject)} dans {ctx.short(parent)} à "
                            "l'ingestion.", parent=parent)


APPLY_BUILD = {"D09": apply_d09_build, "D08": apply_d08_build, "D12": apply_d12_build, "D13": apply_d13_build,
               "D11": apply_d11_build}
