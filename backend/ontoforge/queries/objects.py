"""Fiche d'un objet (L100) : tout ce que la source interrogée dit d'une ressource, en quatre ou cinq requêtes de lecture.

1. ``facts_query``  : types et littéraux de l'objet ;
2. ``counts_query`` : liens sortants et entrants, comptés par relation (les nœuds anonymes à part) ;
3. ``items_query``  : les premiers objets liés de chaque relation ;
4. ``names_query``  : libellés et types de ces objets liés.

``page_query`` lit la suite d'une seule relation. Fonctions pures (aucun réseau) : la route passe un exécuteur soumis aux contrôles de
``/query/run``. L'IRI de l'objet est validée puis écrite par ``_Terms`` ; les lignes reçues sont des données NON FIABLES : IRI revalidées,
textes nettoyés et bornés, jamais interprétés. Un libellé absent donne le nom local.
"""
from __future__ import annotations

from typing import Any, Callable, Optional

from ..core.iris import OWL, RDF, RDFS, local_name
from .guided import default_prefixes, valid_iri, _Terms
from .individuals import MAX_IRI, SKOS_ALT, SKOS_PREF, _BAD_IRI, _CTRL, _FORMAT, _LANG, _NAMEISH, clean_label
from .vocabulary import Vocabulary

FACTS_LIMIT = 400        # types et littéraux lus
GROUPS_LIMIT = 40        # relations affichées, deux sens confondus
ITEMS_PER_GROUP = 6      # objets liés montrés d'emblée par relation
PAGE = 30                # objets liés ajoutés par « voir plus »
MAX_OFFSET = 10_000
MAX_VALUE = 2000         # caractères d'une valeur littérale
TYPE = RDF + "type"
_META = (OWL, RDFS, RDF)
# Prédicats usuels, absents des ontologies métier : libellé fr / en
STANDARD: dict[str, tuple[str, str]] = {
    RDFS + "label": ("Libellé", "Label"), RDFS + "comment": ("Description", "Description"),
    RDFS + "seeAlso": ("Voir aussi", "See also"), RDFS + "isDefinedBy": ("Défini par", "Defined by"),
    SKOS_PREF: ("Libellé préféré", "Preferred label"), SKOS_ALT: ("Autre libellé", "Alternative label"),
    OWL + "sameAs": ("Identique à", "Same as"),
}
Execute = Callable[[str, int], Any]   # (sparql, limite) -> QueryResult


def safe_iri(i: Any) -> bool:
    return isinstance(i, str) and 0 < len(i) <= MAX_IRI and ":" in i and valid_iri(i) and not _BAD_IRI.search(i)


# ------------------------------------------------------------------------------------------ requêtes

def _terms(v: Vocabulary) -> _Terms:
    return _Terms(default_prefixes(v, v.prefixes))


def facts_query(v: Vocabulary, iri: str) -> str:
    t = _terms(v)
    body = f"SELECT DISTINCT ?p ?v WHERE {{ {t.iri(iri)} ?p ?v . FILTER(isLiteral(?v) || ?p = {t.iri(TYPE)}) }} ORDER BY ?p ?v"
    return t.header() + body + "\n"


def counts_query(v: Vocabulary, iri: str) -> str:
    t = _terms(v)
    o = t.iri(iri)
    body = (f"SELECT ?d ?p ?b (COUNT(DISTINCT ?x) AS ?n) WHERE {{ {{ {o} ?p ?x . FILTER(!isLiteral(?x)) BIND(\"out\" AS ?d) }} UNION "
            f"{{ ?x ?p {o} . BIND(\"in\" AS ?d) }} FILTER(?p != {t.iri(TYPE)}) BIND(isBlank(?x) AS ?b) }} "
            f"GROUP BY ?d ?p ?b ORDER BY ?d ?p ?b")
    return t.header() + body + "\n"


def inverse_of(v: Vocabulary, prop: str) -> Optional[str]:
    """Relation inverse déclarée par l'ontologie, dans un sens ou dans l'autre."""
    q = (v.relations.get(prop) or {}).get("inverse_of") or next((i for i, e in v.relations.items() if e.get("inverse_of") == prop), None)
    return q if q and q != prop and safe_iri(q) else None


def _link(v: Vocabulary, t: _Terms, iri: str, prop: str, direction: str) -> str:
    """Motif d'un lien. Un lien entrant que la base enregistre aussi dans l'autre sens (relation inverse) est déjà montré parmi les liens
    sortants : il est écarté ici, pour ne pas apparaître deux fois."""
    if direction != "in":
        return f"{t.iri(iri)} {t.iri(prop)} ?x ."
    q = inverse_of(v, prop)
    return f"?x {t.iri(prop)} {t.iri(iri)} ." + (f" FILTER NOT EXISTS {{ {t.iri(iri)} {t.iri(q)} ?x }}" if q else "")


def recount_query(v: Vocabulary, iri: str, props: list[str]) -> str:
    """Liens entrants restants des relations `props` dont l'inverse est aussi un lien sortant ; ?k = rang."""
    t = _terms(v)
    parts = [f"{{ {{ SELECT (COUNT(DISTINCT ?x) AS ?n) WHERE {{ {_link(v, t, iri, p, 'in')} FILTER(isIRI(?x)) }} }} BIND({k} AS ?k) }}"
             for k, p in enumerate(props)]
    return t.header() + "SELECT ?k ?n WHERE { " + " UNION ".join(parts) + " } ORDER BY ?k\n"


def items_query(v: Vocabulary, iri: str, groups: list[tuple[str, str]], size: int = ITEMS_PER_GROUP) -> str:
    """Les `size` premiers objets (par IRI) de chaque groupe (sens, relation) ; ?k = rang du groupe."""
    t = _terms(v)
    parts = [f"{{ {{ SELECT DISTINCT ?x WHERE {{ {_link(v, t, iri, p, d)} FILTER(isIRI(?x)) }} ORDER BY ?x LIMIT {int(size)} }} BIND({k} AS ?k) }}"
             for k, (d, p) in enumerate(groups)]
    return t.header() + "SELECT ?k ?x WHERE { " + " UNION ".join(parts) + " } ORDER BY ?k ?x\n"


def page_query(v: Vocabulary, iri: str, prop: str, direction: str, offset: int, size: int = PAGE) -> str:
    """Une page d'objets liés par une relation ; un de plus que `size` pour savoir s'il en reste."""
    t = _terms(v)
    off = max(0, min(int(offset), MAX_OFFSET))
    body = (f"SELECT DISTINCT ?x WHERE {{ {_link(v, t, iri, prop, direction)} FILTER(isIRI(?x)) }} "
            f"ORDER BY ?x LIMIT {int(size) + 1} OFFSET {off}")
    return t.header() + body + "\n"


def name_props(v: Vocabulary) -> list[str]:
    """Prédicats qui portent un nom : rdfs:label, skos:prefLabel, puis les attributs textuels « nom » du vocabulaire (12 au plus)."""
    names = [a for a, e in v.attributes.items() if e.get("value_kind") == "text" and _NAMEISH.search(local_name(a))]
    return list(dict.fromkeys([RDFS + "label", SKOS_PREF, *names]))[:12]


def names_query(v: Vocabulary, iris: list[str]) -> str:
    t = _terms(v)
    props = " ".join(t.iri(p) for p in [*name_props(v), TYPE])
    body = (f"SELECT ?s ?p ?v WHERE {{ VALUES ?s {{ {' '.join(t.iri(i) for i in iris)} }} VALUES ?p {{ {props} }} ?s ?p ?v }} ORDER BY ?s ?p ?v")
    return t.header() + body + "\n"


# ------------------------------------------------------------------------------------------ lecture des lignes

def _uri(cell: Any) -> Optional[str]:
    c = cell or {}
    return c.get("value") if c.get("type") == "uri" and safe_iri(c.get("value")) else None


def _text(s: Any) -> str:
    """Texte d'une valeur : mêmes nettoyages qu'un libellé, retours à la ligne gardés, longueur bornée."""
    if not isinstance(s, str):
        return ""
    return "\n".join(_CTRL.sub(" ", _FORMAT.sub("", x)).rstrip() for x in s[: MAX_VALUE * 2].splitlines()).strip()[:MAX_VALUE]


def _lang(cell: dict[str, Any]) -> str:
    lg = cell.get("xml:lang") or ""
    return lg if isinstance(lg, str) and _LANG.match(lg) else ""


def _pick(by_lang: dict[str, str], lang: str) -> str:
    return by_lang.get(lang) or by_lang.get("en") or by_lang.get("") or next(iter(by_lang.values()), "")


def shown_types(v: Vocabulary, types: list[str]) -> list[dict[str, Any]]:
    """Types utiles : les plus précis d'abord connus de l'ontologie ; owl:, rdf: et rdfs: seulement s'il n'y a rien d'autre."""
    ts = list(dict.fromkeys(types))
    business = [x for x in ts if not x.startswith(_META)] or ts
    known = [x for x in business if x in v.classes]
    known = [x for x in known if not any(x != y and x in v.ancestors(y) for y in known)]
    rest = [x for x in business if x not in v.classes]
    return [{"iri": x, "label": v.label(x), "known": x in v.classes} for x in [*sorted(known, key=v.label), *sorted(rest)]]


def _best_name(v: Vocabulary, names: dict[str, dict[str, str]], iri: str) -> str:
    for p in name_props(v):
        if names.get(p):
            return _pick(names[p], v.lang)
    return v.label(iri)


def _prop_view(v: Vocabulary, p: str) -> dict[str, Any]:
    if p in STANDARD and v.entity(p) is None:
        return {"iri": p, "label": STANDARD[p][1 if v.lang == "en" else 0], "known": True}
    return {"iri": p, "label": v.label(p), "known": p in v.relations or p in v.attributes}


def _order(e: dict[str, Any]) -> tuple:
    return (not e["known"], e["iri"] not in STANDARD, e["label"].lower(), e["iri"])


def read_facts(v: Vocabulary, iri: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    """{label, types, attributes} : attributs connus de l'ontologie d'abord, valeurs groupées par attribut."""
    types: list[str] = []
    attrs: dict[str, dict[str, Any]] = {}
    names: dict[str, dict[str, str]] = {}
    for r in rows:
        p, c = _uri(r.get("p")), r.get("v") or {}
        if p is None:
            continue
        if p == TYPE:
            if _uri(c):
                types.append(c["value"])
            continue
        text = _text(c.get("value"))
        if c.get("type") == "uri" or not text:
            continue
        lg, dt = _lang(c), c.get("datatype")
        g = attrs.setdefault(p, {**_prop_view(v, p), "values": []})
        g["values"].append({"value": text, "lang": lg or None, "datatype": dt if safe_iri(dt) else None})
        names.setdefault(p, {}).setdefault(lg, clean_label(text))
    return {"label": _best_name(v, names, iri), "types": shown_types(v, types), "attributes": sorted(attrs.values(), key=_order)}


def read_counts(v: Vocabulary, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Groupes {direction, iri, label, known, count, anonymous, items: []}, connus de l'ontologie d'abord."""
    by: dict[tuple[str, str], dict[str, Any]] = {}
    for r in rows:
        p, d = _uri(r.get("p")), (r.get("d") or {}).get("value")
        try:
            n = int((r.get("n") or {}).get("value"))
        except (TypeError, ValueError):
            continue
        if p is None or d not in ("out", "in") or n < 1:
            continue
        g = by.setdefault((d, p), {"direction": d, **_prop_view(v, p), "count": 0, "anonymous": 0, "items": []})
        g["anonymous" if (r.get("b") or {}).get("value") in ("true", "1") else "count"] += n
    return sorted(by.values(), key=lambda g: (g["direction"] == "in", *_order(g)))


def read_names(v: Vocabulary, iris: list[str], rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """IRI -> {iri, label, type?} ; type = libellé de la classe la plus précise."""
    names: dict[str, dict[str, dict[str, str]]] = {}
    types: dict[str, list[str]] = {}
    for r in rows:
        s, p, c = _uri(r.get("s")), _uri(r.get("p")), r.get("v") or {}
        if s is None or p is None:
            continue
        if p == TYPE:
            if _uri(c):
                types.setdefault(s, []).append(c["value"])
        elif c.get("type") != "uri" and clean_label(c.get("value")):
            names.setdefault(s, {}).setdefault(p, {}).setdefault(_lang(c), clean_label(c["value"]))
    out = {}
    for i in iris:
        ts = shown_types(v, types.get(i, []))
        out[i] = {"iri": i, "label": _best_name(v, names.get(i, {}), i), "type": {"iri": ts[0]["iri"], "label": ts[0]["label"]} if ts else None}
    return out


# ------------------------------------------------------------------------------------------ enchaînement

def _named(v: Vocabulary, iris: list[str], execute: Execute) -> dict[str, dict[str, Any]]:
    uniq = list(dict.fromkeys(iris))
    return read_names(v, uniq, execute(names_query(v, uniq), min(5000, 20 * len(uniq))).rows) if uniq else {}


def _without_mirrors(v: Vocabulary, iri: str, groups: list[dict[str, Any]], execute: Execute) -> list[dict[str, Any]]:
    """Recompte les liens entrants déjà montrés par leur relation inverse ; un groupe vidé disparaît."""
    outs = {g["iri"] for g in groups if g["direction"] == "out" and g["count"]}
    mirrors = [g for g in groups if g["direction"] == "in" and g["count"] and inverse_of(v, g["iri"]) in outs][:GROUPS_LIMIT]
    if not mirrors:
        return groups
    for r in execute(recount_query(v, iri, [g["iri"] for g in mirrors]), GROUPS_LIMIT).rows:
        k, n = (str((r.get(x) or {}).get("value")) for x in ("k", "n"))
        if k.isdigit() and n.isdigit() and int(k) < len(mirrors):
            mirrors[int(k)]["count"] = min(int(n), mirrors[int(k)]["count"])
    return [g for g in groups if g["count"] or g["anonymous"]]


def card(v: Vocabulary, iri: str, execute: Execute, on_error: type[Exception]) -> dict[str, Any]:
    """Fiche complète. Une source qui échoue sur le comptage des liens (objet très relié, délai) rend quand même les attributs :
    `links_error` porte alors le message."""
    f = execute(facts_query(v, iri), FACTS_LIMIT)
    out: dict[str, Any] = {"iri": iri, **read_facts(v, iri, f.rows), "facts_truncated": bool(f.truncated), "links": [], "links_truncated": False,
                           "links_error": None}
    try:
        c = execute(counts_query(v, iri), 500)
        groups = read_counts(v, c.rows)
        groups = _without_mirrors(v, iri, groups, execute)
        out["links_truncated"] = bool(c.truncated) or len(groups) > GROUPS_LIMIT
        groups = groups[:GROUPS_LIMIT]
        ask = [g for g in groups if g["count"]]
        if ask:
            rows = execute(items_query(v, iri, [(g["direction"], g["iri"]) for g in ask]), GROUPS_LIMIT * ITEMS_PER_GROUP).rows
            found: list[tuple[int, str]] = []
            for r in rows:
                x, k = _uri(r.get("x")), str((r.get("k") or {}).get("value"))
                if x and k.isdigit() and int(k) < len(ask):
                    found.append((int(k), x))
            nm = _named(v, [x for _, x in found], execute)
            for k, x in found:
                ask[k]["items"].append(nm[x])
        out["links"] = groups
    except on_error as exc:
        out["links"], out["links_error"] = [], str(exc)
    out["found"] = bool(out["attributes"] or out["types"] or out["links"])
    return out


def page(v: Vocabulary, iri: str, prop: str, direction: str, offset: int, execute: Execute) -> dict[str, Any]:
    rows = execute(page_query(v, iri, prop, direction, offset), PAGE + 1).rows
    iris = [x for x in (_uri(r.get("x")) for r in rows[:PAGE]) if x]
    nm = _named(v, iris, execute)
    return {"iri": iri, "property": prop, "direction": direction, "offset": offset, "next": offset + PAGE if len(rows) > PAGE else None, "items": [nm[i] for i in iris]}
