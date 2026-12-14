"""Contrôles de conception (L64e) : BP17 à BP28, jamais bloquants (D-L49-01 : avertissement ou information).

Pièges de modélisation du catalogue OOPS! faciles à coder, restrictions de conception, taxinomie et conditions d'intégrité
SKOS. Aucun de ces contrôles ne touche au profil OWL 2 DL ni à la génération : ils n'ajoutent que des constats.

Chaque contrôle est décrit dans ``CATALOG`` (identifiant, intitulés fr/en, explication, norme, sévérité, correction sûre ou non) ;
ce catalogue alimente le guide des règles et les tests. Écarts à la norme : S14 et S27 de la SKOS Reference, signalés comme tels.
Sources : docs/veille/sources-semantic-approach/rapport.md (SRC-04, SRC-05, « Relecture W3C/SHACL »).
"""
from __future__ import annotations

from typing import Any, Iterable, Optional

from ..core.onto_model import OWL, ClassExpr, Entity, ObjectProperty, OntoModel, local_name
from .report import Issue

SKOS = "http://www.w3.org/2004/02/skos/core#"
OOPS = "OOPS! (oops.linkeddata.es/catalogue.jsp)"
SS = "OWL 2 Structural Specification"
SKOS_REF = "SKOS Reference"
_SKOS_BROADER = {SKOS + "broader", SKOS + "broaderTransitive"}
_SKOS_NARROWER = {SKOS + "narrower", SKOS + "narrowerTransitive"}
_SKOS_RELATED = SKOS + "related"
_SKOS_PREF = SKOS + "prefLabel"
_LIST_MAX = 8

# Catalogue : code → fiche. ``fix`` = « safe » (correction mécanique sans changer le sens), « manual » (à décider) ou « none ».
CATALOG: dict[str, dict[str, Any]] = {
    "BP17": {"oops": "P25", "level": "warning", "fix": "safe", "ref": f"{OOPS} P25 ; {SS} §9.2.4, §9.2.11",
             "title_fr": "Propriété déclarée inverse d'elle-même", "title_en": "Property declared as its own inverse"},
    "BP18": {"oops": "P26", "level": "warning/info", "fix": "manual", "ref": f"{OOPS} P26 ; {SS} §9.2.4, §9.2.11, §11.1, §11.2",
             "title_fr": "Inverse d'une propriété symétrique ou transitive", "title_en": "Inverse of a symmetric or transitive property"},
    "BP19": {"oops": "P05", "level": "warning", "fix": "manual", "ref": f"{OOPS} P05 ; {SS} §9.2.4, §9.2.5, §9.2.6",
             "title_fr": "Inverses aux domaine et portée qui ne se recoupent pas", "title_en": "Inverse properties with non-matching domain and range"},
    "BP20": {"oops": "P27", "level": "info", "fix": "none", "ref": f"{OOPS} P27 ; {SS} §9.2.2",
             "title_fr": "Équivalence de propriétés douteuse (heuristique)", "title_en": "Doubtful property equivalence (heuristic)"},
    "BP21": {"oops": "P19", "level": "warning", "fix": "manual", "ref": f"{OOPS} P19 ; {SS} §9.2.5, §9.2.6",
             "title_fr": "Plusieurs domaines ou portées déclarés", "title_en": "Several domains or ranges declared"},
    "BP22": {"oops": "P13", "level": "info", "fix": "none", "ref": f"{OOPS} P13 ; {SS} §9.2.4",
             "title_fr": "Propriétés objet sans inverse déclarée", "title_en": "Object properties without a declared inverse"},
    "BP23": {"oops": "", "level": "info", "fix": "manual", "ref": f"{SS} §8.1.2, §9.2.5, §9.2.6 ; {OOPS} P19",
             "title_fr": "Union de classes en domaine ou en portée", "title_en": "Class union in a domain or a range"},
    "BP24": {"oops": "", "level": "warning", "fix": "safe", "ref": f"{SS} §8.3.1 (ObjectMinCardinality), §8.5.1 (DataMinCardinality)",
             "title_fr": "Restriction « min 0 » (tautologie)", "title_en": "“min 0” restriction (tautology)"},
    "BP25": {"oops": "", "level": "info", "fix": "safe", "ref": f"{SS} §8.2.2 (ObjectAllValuesFrom), §9.2.6 (ObjectPropertyRange)",
             "title_fr": "Restriction « only » qui répète la portée", "title_en": "“only” restriction repeating the range"},
    "BP26": {"oops": "", "level": "info", "fix": "none", "ref": "Conseil de méthode (ni SKOS Reference ni OWL 2 ne l'exigent)",
             "title_fr": "Taxinomie : un seul enfant", "title_en": "Taxonomy: a single child"},
    "BP27": {"oops": "", "level": "warning", "fix": "manual", "ref": f"{SKOS_REF} S14 (§5.4)",
             "title_fr": "SKOS : plusieurs prefLabel pour une langue", "title_en": "SKOS: several prefLabel for one language"},
    "BP28": {"oops": "", "level": "warning", "fix": "manual", "ref": f"{SKOS_REF} S27 (§8.4)",
             "title_fr": "SKOS : related entre concepts liés par broaderTransitive", "title_en": "SKOS: related between concepts linked by broaderTransitive"},
}

KIND_FR = {"class": "Classe", "objectProperty": "Propriété objet", "datatypeProperty": "Propriété de données"}


def _names(iris: Iterable[str]) -> str:
    items = list(dict.fromkeys(iris))
    shown = ", ".join(local_name(i) for i in items[:_LIST_MAX])
    return shown + (f" (et {len(items) - _LIST_MAX} autres)" if len(items) > _LIST_MAX else "")


class _Ctx:
    """Calculs partagés : ancêtres mémorisés, disjonction, implication entre listes de classes."""

    def __init__(self, onto: OntoModel):
        self.o = onto
        self._anc: dict[str, set[str]] = {}

    def anc(self, iri: str) -> set[str]:
        if iri not in self._anc:
            self._anc[iri] = set(self.o.ancestors(iri)) | {iri}
        return self._anc[iri]

    def entails(self, a: list[str], b: list[str]) -> bool:
        """Intersection de ``a`` ⊑ intersection de ``b`` (classes nommées)."""
        return all(any(y in self.anc(x) for x in a) for y in b)

    def disjoint(self, x: str, y: str) -> bool:
        for ax in self.anc(x):
            c = self.o.classes.get(ax)
            if not c:
                continue
            for ay in self.anc(y):
                d = self.o.classes.get(ay)
                if ay in c.disjoint_with or (d and ax in d.disjoint_with):
                    return True
                if any(ax in g and ay in g and ax != ay for g in c.disjoint_union_of):
                    return True
        return False

    def any_disjoint(self, a: list[str], b: list[str]) -> bool:
        return any(self.disjoint(x, y) for x in a for y in b)


def _inverse_pairs(onto: OntoModel) -> list[tuple[ObjectProperty, ObjectProperty]]:
    seen: set[frozenset[str]] = set()
    out: list[tuple[ObjectProperty, ObjectProperty]] = []
    for p in onto.object_properties.values():
        q = onto.object_properties.get(p.inverse_of) if p.inverse_of else None
        if q is None or q.iri == p.iri:
            continue
        k = frozenset((p.iri, q.iri))
        if k not in seen:
            seen.add(k)
            out.append((p, q))
    return out


def _walk(x: Optional[ClassExpr]) -> Iterable[ClassExpr]:
    if x is None:
        return
    yield x
    for a in x.args:
        yield from _walk(a)
    if x.filler is not None:
        yield from _walk(x.filler)


def _all_entities(onto: OntoModel) -> Iterable[Entity]:
    for coll in (onto.classes, onto.object_properties, onto.datatype_properties, onto.annotation_properties,
                 onto.individuals, onto.datatypes):
        yield from coll.values()
    yield onto.meta


def _skos_edges(onto: OntoModel) -> tuple[dict[str, set[str]], list[tuple[str, str]]]:
    """(``up``: concept → ses plus larges directs, ``related``: paires) lus dans les annotations skos:* à valeur IRI."""
    up: dict[str, set[str]] = {}
    related: list[tuple[str, str]] = []
    for e in _all_entities(onto):
        for a in e.annotations:
            if not a.is_iri:
                continue
            if a.property in _SKOS_BROADER:
                up.setdefault(e.iri, set()).add(a.value)
            elif a.property in _SKOS_NARROWER:
                up.setdefault(a.value, set()).add(e.iri)
            elif a.property == _SKOS_RELATED:
                related.append((e.iri, a.value))
    return up, related


def _closure(up: dict[str, set[str]], start: str) -> set[str]:
    seen: set[str] = set()
    stack = list(up.get(start, ()))
    while stack:
        n = stack.pop()
        if n not in seen:
            seen.add(n)
            stack.extend(up.get(n, ()))
    return seen


def design_issues(onto: OntoModel) -> list[Issue]:
    """Constats BP17 à BP28."""
    from .practices import is_external  # import tardif : practices appelle ce module

    out: list[Issue] = []
    ctx = _Ctx(onto)

    def add(code: str, level: str, subject: Optional[str], message: str) -> None:
        out.append(Issue(level=level, code=code, subject=subject, spec_ref=CATALOG[code]["ref"], message=message))  # type: ignore[arg-type]

    ops = [p for p in onto.object_properties.values() if not is_external(p.iri)]

    # BP17 (P25) : P inverseOf P
    for p in ops:
        if p.inverse_of == p.iri:
            extra = " (déjà symétrique : retirez l'axiome d'inverse)" if "symmetric" in p.characteristics else ""
            add("BP17", "warning", p.iri,
                f"Propriété objet {local_name(p.iri)} : déclarée inverse d'elle-même{extra}. "
                "Dire qu'une propriété est sa propre inverse revient à la déclarer symétrique (SS §9.2.11). "
                f"Correction proposée : déclarer {local_name(p.iri)} symétrique et retirer owl:inverseOf.")

    pairs = [(p, q) for p, q in _inverse_pairs(onto) if not is_external(p.iri) and not is_external(q.iri)]
    for p, q in pairs:
        # BP18 (P26) : inverse d'une propriété symétrique ou transitive
        sym = [x for x in (p, q) if "symmetric" in x.characteristics]
        if sym:
            s = sym[0]
            o = q if s is p else p
            add("BP18", "warning", o.iri,
                f"Propriété objet {local_name(o.iri)} : déclarée inverse de {local_name(s.iri)}, qui est symétrique donc sa propre inverse ; "
                f"les deux propriétés sont équivalentes. Correction proposée : n'utiliser que {local_name(s.iri)}, "
                f"ou déclarer l'équivalence si les deux noms sont voulus.")
        else:
            tr = [x for x in (p, q) if "transitive" in x.characteristics]
            if tr:
                t = tr[0]
                o = q if t is p else p
                add("BP18", "info", o.iri,
                    f"Propriété objet {local_name(o.iri)} : inverse de {local_name(t.iri)}, qui est transitive ; elle l'est donc aussi, "
                    "et une propriété transitive n'est pas simple (SS §11.2) : ni cardinalité, ni fonctionnelle, ni asymétrique, ni irréflexive. "
                    "Vérifiez qu'aucune de ces caractéristiques ne lui est donnée.")
        # BP19 (P05) : domaine de l'une et portée de l'autre
        for (a, b, mine, other) in ((p.domain, q.range, "le domaine", "la portée"), (p.range, q.domain, "la portée", "le domaine")):
            if a and b and not ctx.entails(a, b) and not ctx.entails(b, a):
                empty = ctx.any_disjoint(a, b)
                tail = (" ; ces classes sont disjointes : la propriété ne peut avoir aucune valeur sans incohérence."
                        if empty else " ; seule leur intersection s'applique, ce n'est pas une incohérence.")
                add("BP19", "warning", p.iri,
                    f"Propriétés inverses {local_name(p.iri)} et {local_name(q.iri)} : {mine} de {local_name(p.iri)} ({_names(a)}) "
                    f"ne coïncide pas avec {other} de {local_name(q.iri)} ({_names(b)})" + tail
                    + " Correction proposée : aligner les deux, ou déclarer une classe commune.")

    # BP20 (P27) : équivalence douteuse (heuristique)
    seen_eq: set[frozenset[str]] = set()
    for coll in (onto.object_properties, onto.datatype_properties):
        for p in coll.values():
            for qi in p.equivalent_to:
                q = coll.get(qi)
                k = frozenset((p.iri, qi))
                if q is None or k in seen_eq or is_external(p.iri):
                    continue
                seen_eq.add(k)
                why = []
                if ctx.any_disjoint(p.domain, q.domain) and p.domain and q.domain:
                    why.append("domaines disjoints")
                if getattr(p, "range", None) and getattr(q, "range", None) and coll is onto.object_properties \
                        and ctx.any_disjoint(p.range, q.range):
                    why.append("portées disjointes")
                if coll is onto.object_properties:
                    ch = (set(p.characteristics), set(q.characteristics))
                    if ("symmetric" in ch[0] and "asymmetric" in ch[1]) or ("asymmetric" in ch[0] and "symmetric" in ch[1]):
                        why.append("l'une symétrique, l'autre asymétrique")
                if why:
                    add("BP20", "info", p.iri,
                        f"Propriétés {local_name(p.iri)} et {local_name(qi)} : déclarées équivalentes mais " + ", ".join(why)
                        + " (heuristique, à confirmer). Deux propriétés équivalentes ont exactement les mêmes couples de valeurs ; "
                        "si l'une n'est qu'un cas de l'autre, utilisez une sous-propriété.")

    # BP21 (P19) : plusieurs domaines ou portées
    for kind, coll in (("objectProperty", onto.object_properties), ("datatypeProperty", onto.datatype_properties)):
        for p in coll.values():
            if is_external(p.iri):
                continue
            for what, vals in (("domaines déclarés", p.domain), ("portées déclarées", getattr(p, "range", []))):
                if len(set(vals)) > 1:
                    add("BP21", "warning", p.iri,
                        f"{KIND_FR[kind]} {local_name(p.iri)} : plusieurs {what} ({_names(vals)}). "
                        f"Ils se cumulent en une intersection (SS §9.2.5, §9.2.6) : une valeur doit appartenir à tous. "
                        "Correction proposée : si « l'un ou l'autre » est voulu, utiliser une super-classe commune ou une union ; sinon ignorer ce constat.")

    # BP22 (P13) : propriétés objet sans inverse (groupé)
    has_inv = {p.iri for p in onto.object_properties.values() if p.inverse_of} | \
              {p.inverse_of for p in onto.object_properties.values() if p.inverse_of}
    lone = [p.iri for p in ops if p.iri not in has_inv and "symmetric" not in p.characteristics and not p.deprecated]
    if lone:
        add("BP22", "info", onto.meta.iri or None,
            f"{len(lone)} propriété(s) objet sans inverse déclarée : {_names(lone)}. "
            "Ce n'est pas une erreur (OWL 2 sait exprimer l'inverse sans la nommer, SS §9.2.4) ; nommez-la si on doit la parcourir dans l'autre sens.")

    # BP23 : union en domaine ou en portée
    for kind, coll in (("objectProperty", onto.object_properties), ("datatypeProperty", onto.datatype_properties)):
        for p in coll.values():
            if is_external(p.iri):
                continue
            where = []
            if p.domain_union or (p.domain_expr is not None and p.domain_expr.op == "or"):
                where.append("domaine")
            if kind == "objectProperty" and (p.range_union or (p.range_expr is not None and getattr(p.range_expr, "op", "") == "or")):
                where.append("portée")  # type: ignore[attr-defined]
            if where:
                members = p.domain_union if "domaine" in where else getattr(p, "range_union", [])
                add("BP23", "info", p.iri,
                    f"{KIND_FR[kind]} {local_name(p.iri)} : union de classes en {' et en '.join(where)}"
                    + (f" ({_names(members)})" if members else "") + ". "
                    "Une union dit seulement « l'une de ces classes » : c'est souvent le signe d'une super-classe commune manquante. "
                    "Correction proposée : introduire la super-classe commune, ou scinder la propriété en une par classe.")

    # BP24 (min 0) et BP25 (only qui répète la portée)
    for c in onto.classes.values():
        if is_external(c.iri):
            continue
        zero = [r for r in c.restrictions if r.kind == "min" and (r.n or 0) == 0]
        zero += [x for e in list(c.super_expressions) + list(c.equivalent_to) for x in _walk(e) if x.op == "min" and (x.n or 0) == 0]
        for r in zero:
            add("BP24", "warning", c.iri,
                f"Classe {local_name(c.iri)} : restriction « min 0 » sur {local_name(r.property or '')}. "
                "Elle est toujours vraie (SS §8.3.1) : elle n'ajoute rien et ne rend pas la propriété « facultative », qui l'est déjà en monde ouvert. "
                "Correction proposée : supprimer la restriction.")
        for r in c.restrictions:
            if r.kind != "only" or r.inverse or not r.filler:
                continue
            op = onto.object_properties.get(r.property)
            dp = onto.datatype_properties.get(r.property)
            redundant = False
            if op and any(r.filler in ctx.anc(rg) for rg in op.range):
                redundant = True
            elif dp and r.filler in dp.range:
                redundant = True
            if redundant:
                add("BP25", "info", c.iri,
                    f"Classe {local_name(c.iri)} : la restriction « only {local_name(r.filler)} » sur {local_name(r.property)} répète la portée déclarée "
                    "de cette propriété (seule la portée se répète par only ; un domaine n'est jamais répété par une restriction de classe). "
                    "Correction proposée : supprimer la restriction.")

    # BP26 : taxinomie, un seul enfant (groupé ; conseil de méthode)
    single = []
    for c in onto.classes.values():
        if is_external(c.iri) or c.deprecated or c.iri == OWL + "Thing":
            continue
        kids = [k for k in onto.children(c.iri) if not onto.classes[k].deprecated]
        if len(kids) == 1:
            single.append(c.iri)
    up, related = _skos_edges(onto)
    down: dict[str, set[str]] = {}
    for child, parents in up.items():
        for par in parents:
            down.setdefault(par, set()).add(child)
    single += [k for k, v in down.items() if len(v) == 1 and k in onto.individuals]
    if single:
        add("BP26", "info", onto.meta.iri or None,
            f"{len(single)} classe(s) ou concept(s) à un seul enfant : {_names(single)}. "
            "Un seul enfant peut signaler une branche incomplète ou une subdivision inutile ; ce n'est pas une exigence de SKOS ni d'OWL, seulement un conseil de méthode.")

    # BP27 (S14) : un seul prefLabel par langue
    for e in _all_entities(onto):
        by_lang: dict[str, set[str]] = {}
        for a in e.annotations:
            if a.property == _SKOS_PREF:
                by_lang.setdefault((a.lang or "").lower(), set()).add(a.value)
        for lang, vals in sorted(by_lang.items()):
            if len(vals) > 1:
                add("BP27", "warning", e.iri or None,
                    f"{local_name(e.iri) or 'Ontologie'} : {len(vals)} skos:prefLabel pour {'la langue ' + lang if lang else 'les valeurs sans langue'} "
                    "(écart à la norme : condition d'intégrité S14, un seul par langue). "
                    "Correction proposée : garder le libellé préféré et passer les autres en skos:altLabel.")

    # BP28 (S27) : related entre concepts liés par broaderTransitive
    seen_rel: set[frozenset[str]] = set()
    for a, b in related:
        k = frozenset((a, b))
        if k in seen_rel:
            continue
        seen_rel.add(k)
        if b in _closure(up, a) or a in _closure(up, b):
            add("BP28", "warning", a,
                f"Concepts {local_name(a)} et {local_name(b)} : liés par skos:related alors que l'un est plus large que l'autre par skos:broaderTransitive "
                "(écart à la norme : condition d'intégrité S27, les deux relations sont disjointes). "
                "Correction proposée : retirer skos:related, ou corriger la hiérarchie si le lien associatif est le bon.")
    return out
