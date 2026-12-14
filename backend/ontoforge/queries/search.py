"""Recherche en langage naturel, déterministe (L65) : vocabulaire d'autocomplétion et analyse d'une phrase libre.

Aucun assistant ici : la phrase est découpée en jetons, les jetons sont rapprochés des libellés de l'ontologie (toutes langues,
altLabel SKOS, nom local ; accents et ligatures repliés par ``core.names.to_ascii``), puis une requête guidée est construite et
traduite en SPARQL par ``builder.to_sparql`` (qui échappe littéraux et IRI). Ce que l'analyse ne comprend pas est signalé,
jamais deviné.

Grammaire reconnue (volontairement petite, D-L65-01) :
- classe : départ de la requête ; classes suivantes reliées par le plus court chemin de relations (``nl._shortest``) ;
- relation suivie d'une classe ou d'une valeur connue : étape vers cette classe (filtre sur la valeur) ;
- attribut suivi d'un nombre (opérateur facultatif : ``>``, ``<``, ``>=``, ``<=``, ``=``, « plus de », « au moins »,
  « entre N et M »…) : filtre numérique ; suivi d'un texte entre guillemets : filtre « contient » ; suivi d'une valeur
  ``sh:in`` connue : égalité ; seul : colonne ;
- valeur connue (individu) : filtre « est l'un de » sur la variable de sa classe ;
- texte entre guillemets seul : recherche dans le nom de la dernière classe citée.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Optional

from ..core.names import to_ascii
from ..core.onto_model import RDFS, OntoModel, local_name
from ..core.shapes_model import ShapesModel
from . import nl
from .builder import XSD, GuidedQuery, QFilter, Root, SelectItem, Step, Suggester, to_sparql
from .options import data_values

MAX_TEXT = 300          # caractères acceptés par la route
MAX_TOKENS = 40         # jetons analysés (au-delà : ignorés et signalés)
MAX_VOCAB = 4000        # entrées du vocabulaire d'autocomplétion
LIVE_LIMIT = 200        # lignes renvoyées en direct
LIVE_TIMEOUT_S = 3.0    # délai maximum d'une exécution en direct
MAX_NGRAM = 5

SKOS_ALT = nl.SKOS_ALT
_TOKEN = re.compile(r'"([^"]{0,200})"|«\s*([^»]{0,200}?)\s*»|(<=|>=|<|>|=)|(\d+(?:[.,]\d+)?)|([^\W\d_]+)')
_OPS = {  # suites de mots (repliés en ASCII, minuscules) -> opérateur
    ("plus", "de"): "gt", ("plus", "que"): "gt", ("superieur", "a"): "gt", ("superieure", "a"): "gt", ("more", "than"): "gt",
    ("greater", "than"): "gt", ("over",): "gt", ("above",): "gt",
    ("au", "moins"): "ge", ("at", "least"): "ge", ("minimum",): "ge", ("min",): "ge",
    ("moins", "de"): "lt", ("moins", "que"): "lt", ("inferieur", "a"): "lt", ("inferieure", "a"): "lt", ("less", "than"): "lt",
    ("under",): "lt", ("below",): "lt",
    ("au", "plus"): "le", ("at", "most"): "le", ("maximum",): "le", ("max",): "le",
    ("egal", "a"): "eq", ("egale", "a"): "eq", ("equal", "to"): "eq", ("equals",): "eq",
    ("entre",): "between", ("between",): "between",
}
_SYM = {">": "gt", ">=": "ge", "<": "lt", "<=": "le", "=": "eq"}
_AND = {"et", "and"}
_NEG = {"sans", "without"}


def fold(s: str) -> str:
    """Clé de comparaison : translittération ASCII du lot A, minuscules."""
    return to_ascii(s).lower()


def stem(word: str) -> str:
    """Racinisation minimale, sans lexique : pluriel en -s / -x retiré au-delà de 3 lettres."""
    w = fold(word)
    return w[:-1] if len(w) > 3 and w[-1] in "sx" else w


def _split_words(text: str) -> list[str]:
    return re.findall(r"[^\W\d_]+|\d+", re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", text))


def _key(term: str) -> tuple[str, ...]:
    return tuple(stem(w) for w in _split_words(term) if fold(w) not in nl.STOP)


# ------------------------------------------------------------------------------------------ vocabulaire

def _entity_terms(onto: OntoModel, iri: str, e: Any) -> list[str]:
    ts = [*e.labels.values(), local_name(iri)]
    ts += [str(a.value) for a in getattr(e, "annotations", []) if a.property == SKOS_ALT]
    return list(dict.fromkeys(t for t in ts if t and t.strip()))


def vocab(onto: OntoModel, shapes: Optional[ShapesModel], lang: str = "fr") -> dict[str, Any]:
    """Entrées d'autocomplétion : classes, relations, attributs, valeurs connues (individus, ``sh:in``, DataOneOf)."""
    sg = Suggester(onto, shapes, lang)
    items: list[dict[str, Any]] = []
    for kind, coll in (("class", onto.classes), ("relation", onto.object_properties), ("attribute", onto.datatype_properties)):
        for iri, e in coll.items():
            terms = _entity_terms(onto, iri, e)
            items.append({"kind": kind, "iri": iri, "label": sg.label(iri), "terms": terms})
    for iri, ind in onto.individuals.items():
        items.append({"kind": "value", "iri": iri, "label": sg.label(iri), "terms": _entity_terms(onto, iri, ind),
                      "of": [t for t in ind.types if t in onto.classes][:3]})
    for p in onto.datatype_properties:
        for v in data_values(onto, shapes, None, None, p)[:50]:
            items.append({"kind": "value", "value": v["value"], "label": v["value"], "terms": [v["value"]], "property": p})
    items.sort(key=lambda x: ({"class": 0, "attribute": 1, "relation": 2, "value": 3}[x["kind"]], fold(x["label"])))
    return {"items": items[:MAX_VOCAB], "truncated": len(items) > MAX_VOCAB}


@dataclass
class _Entry:
    kind: str            # class | relation | attribute | value | literal
    iri: Optional[str]   # entité (None pour une valeur littérale sh:in)
    label: str
    prop: Optional[str] = None    # literal : propriété de données
    value: Optional[str] = None   # literal : valeur
    types: list[str] = field(default_factory=list)  # value : classes de l'individu


_PRIO = {"class": 0, "attribute": 1, "relation": 2, "value": 3, "literal": 4}


def _index(onto: OntoModel, shapes: Optional[ShapesModel], sg: Suggester) -> dict[tuple[str, ...], list[_Entry]]:
    idx: dict[tuple[str, ...], list[_Entry]] = {}

    def add(term: str, e: _Entry) -> None:
        k = _key(term)
        if k and len(k) <= MAX_NGRAM:
            idx.setdefault(k, []).append(e)

    for kind, coll in (("class", onto.classes), ("relation", onto.object_properties), ("attribute", onto.datatype_properties)):
        for iri, e in coll.items():
            for t in _entity_terms(onto, iri, e):
                add(t, _Entry(kind, iri, sg.label(iri)))
    for iri, ind in onto.individuals.items():
        for t in _entity_terms(onto, iri, ind):
            add(t, _Entry("value", iri, sg.label(iri), types=[x for x in ind.types if x in onto.classes]))
    for p in onto.datatype_properties:
        for v in data_values(onto, shapes, None, None, p)[:50]:
            add(v["value"], _Entry("literal", None, v["value"], prop=p, value=v["value"]))
    for k in idx:
        idx[k].sort(key=lambda e: (_PRIO[e.kind], e.iri or e.value or ""))
    return idx


# ------------------------------------------------------------------------------------------ analyse

@dataclass
class _Tok:
    start: int
    end: int
    text: str
    kind: str                    # word | number | op | quoted
    key: str = ""
    role: str = ""               # class | relation | attribute | value | number | operator | text | stop | unknown
    iri: Optional[str] = None
    label: Optional[str] = None
    use: Optional[str] = None    # root | step | filter | column | unlinked
    entry: Optional[_Entry] = None
    group: int = -1              # jetons d'une même correspondance multi-mots


def tokenize(text: str) -> list[_Tok]:
    out: list[_Tok] = []
    for m in _TOKEN.finditer(text):
        if m.group(1) is not None or m.group(2) is not None:
            out.append(_Tok(m.start(), m.end(), m.group(0), "quoted", key=(m.group(1) if m.group(1) is not None else m.group(2)).strip()))
        elif m.group(3):
            out.append(_Tok(m.start(), m.end(), m.group(3), "op", key=m.group(3)))
        elif m.group(4):
            out.append(_Tok(m.start(), m.end(), m.group(4), "number", key=m.group(4).replace(",", ".")))
        else:
            w = m.group(5)
            out.append(_Tok(m.start(), m.end(), w, "word", key=fold(w)))
    return out


def _match(toks: list[_Tok], idx: dict[tuple[str, ...], list[_Entry]]) -> list[tuple[list[int], _Entry]]:
    """Plus longues correspondances, de gauche à droite, sur les mots non vides consécutifs (mots vides tolérés entre)."""
    found: list[tuple[list[int], _Entry]] = []
    i = 0
    n = len(toks)
    while i < n:
        t = toks[i]
        if t.kind != "word" or t.key in nl.STOP:
            i += 1
            continue
        best: Optional[tuple[list[int], _Entry]] = None
        content: list[int] = []
        j = i
        while j < n and len(content) < MAX_NGRAM and toks[j].kind == "word":
            if toks[j].key not in nl.STOP:
                content.append(j)
                cand = idx.get(tuple(stem(toks[x].text) for x in content))
                if cand:
                    best = (list(range(i, j + 1)), cand[0])
            j += 1
        if best is None:  # repli : un mot d'un libellé de plusieurs mots (« pages » pour « nombre de pages »), s'il ne désigne qu'une entité
            part = {(e.kind, e.iri, e.value): e for k, es in idx.items() if len(k) > 1 and stem(t.text) in k for e in es}
            if len(part) == 1:
                best = ([i], next(iter(part.values())))
        if best:
            found.append(best)
            i = best[0][-1] + 1
        else:
            i += 1
    return found


def _num_op(toks: list[_Tok], k: int) -> tuple[Optional[str], int]:
    """Opérateur commençant au jeton k : (op, nombre de jetons) ou (None, 0)."""
    if k < len(toks) and toks[k].kind == "op":
        return _SYM[toks[k].key], 1
    for size in (2, 1):
        words = tuple(t.key for t in toks[k:k + size] if t.kind == "word")
        if len(words) == size and words in _OPS:
            return _OPS[words], size
    return None, 0


def _is_integer_prop(onto: OntoModel, p: str) -> bool:
    r = onto.datatype_properties[p].range
    return bool(r) and r[0] in {XSD + n for n in ("integer", "int", "long", "short", "byte", "nonNegativeInteger", "positiveInteger",
                                                  "negativeInteger", "nonPositiveInteger", "unsignedInt", "unsignedLong")}


MSG = {
    "fr": {"no_class": "Aucune classe reconnue : commencez par un nom de classe (ex. « livres »).",
           "unlinked": "Pas de chemin trouvé vers « {c} » : terme ignoré.", "strict": "« {p} » : borne stricte traitée comme incluse (≥ ou ≤).",
           "truncated": "Phrase trop longue : seuls les {n} premiers mots sont analysés.", "no_var": "« {p} » ne s'applique à aucune classe citée.",
           "value_alone": "Nombre « {v} » sans attribut devant : ignoré."},
    "en": {"no_class": "No class recognised: start with a class name (e.g. “books”).",
           "unlinked": "No path found to “{c}”: term ignored.", "strict": "“{p}”: strict bound treated as inclusive (≥ or ≤).",
           "truncated": "Sentence too long: only the first {n} words are analysed.", "no_var": "“{p}” does not apply to any class mentioned.",
           "value_alone": "Number “{v}” without an attribute before it: ignored."},
}


class Analysis:
    """Résultat de ``parse`` : jetons annotés, requête guidée, SPARQL, termes non reconnus, notes."""

    def __init__(self) -> None:
        self.tokens: list[_Tok] = []
        self.guided: Optional[GuidedQuery] = None
        self.sparql: Optional[str] = None
        self.unmatched: list[str] = []
        self.notes: list[str] = []

    def to_json(self) -> dict[str, Any]:
        return {
            "tokens": [{"start": t.start, "end": t.end, "text": t.text, "role": t.role, "use": t.use, "iri": t.iri, "label": t.label}
                       for t in self.tokens],
            "guided": self.guided.model_dump(mode="json") if self.guided else None,
            "sparql": self.sparql, "unmatched": self.unmatched, "notes": self.notes,
        }


def parse(text: str, onto: OntoModel, shapes: Optional[ShapesModel], lang: str = "fr", msg_lang: str = "fr",
          limit: int = LIVE_LIMIT) -> Analysis:
    M = MSG["en" if msg_lang == "en" else "fr"]
    a = Analysis()
    sg = Suggester(onto, shapes, lang)
    toks = tokenize(text[:MAX_TEXT])
    if len(toks) > MAX_TOKENS:
        toks = toks[:MAX_TOKENS]
        a.notes.append(M["truncated"].format(n=MAX_TOKENS))
    a.tokens = toks
    for g, (pos, e) in enumerate(_match(toks, _index(onto, shapes, sg))):
        for p in pos:
            t = toks[p]
            t.role, t.iri, t.label, t.entry, t.group = ("value" if e.kind == "literal" else e.kind), e.iri, e.label, e, g
    for t in toks:
        if not t.role:
            t.role = {"number": "number", "op": "operator", "quoted": "text"}.get(t.kind, "stop" if t.key in nl.STOP else "unknown")

    # jetons de tête de chaque correspondance, dans l'ordre
    heads: list[int] = []
    seen_g: set[int] = set()
    for i, t in enumerate(toks):
        if t.entry is not None and t.group not in seen_g:
            seen_g.add(t.group)
            heads.append(i)

    def mark(g: int, use: str) -> None:
        for t in toks:
            if t.group == g:
                t.use = use

    # 1. classe de départ
    taken: set[str] = set()
    placed: list[tuple[str, Optional[str]]] = []   # (variable, classe)
    steps: list[Step] = []
    filters: list[QFilter] = []
    select: list[SelectItem] = []
    first_class = next((i for i in heads if toks[i].entry.kind == "class"), None)  # type: ignore[union-attr]
    root_c: Optional[str] = None
    if first_class is not None:
        root_c = toks[first_class].iri
        mark(toks[first_class].group, "root")
    else:  # sans classe : déduite d'un attribut (domaine) ou d'une valeur connue (type)
        for i in heads:
            e = toks[i].entry
            if e.kind == "attribute":  # type: ignore[union-attr]
                dom = [d for d in onto.datatype_properties[e.iri].domain if d in onto.classes]  # type: ignore[union-attr,index]
                if dom:
                    root_c = dom[0]
                    break
            if e.kind == "value" and e.types:  # type: ignore[union-attr]
                root_c = e.types[0]  # type: ignore[union-attr]
                break
    if root_c is None:
        a.notes.append(M["no_class"])
        _finish(a, toks)
        return a
    root = Root(var=nl._var_for(root_c, taken), class_iri=root_c)
    placed.append((root.var, root_c))
    graph = nl._Graph(sg)

    def var_for_class(c: str) -> Optional[str]:
        return next((v for v, cc in reversed(placed) if cc and (cc == c or cc in sg.down(c) or c in sg.down(cc))), None)

    def attach(c: str, neg: bool = False) -> Optional[str]:
        """Variable de la classe `c`, ajoutée par le plus court chemin si besoin."""
        v = var_for_class(c)
        if v:
            return v
        path = nl._shortest(graph, sg, [cc for _, cc in placed if cc], c)
        if path is None:
            return None
        start_c, hops = path
        cur = next(v for v, cc in placed if cc == start_c)
        for k, (prop, to_c, inv) in enumerate(hops):
            nv = nl._var_for(to_c, taken)
            steps.append(Step(from_var=cur, property_iri=prop, inverse=inv, to_var=nv, to_class_iri=to_c, negated=neg and k == len(hops) - 1))
            placed.append((nv, to_c))
            cur = nv
        return cur

    def var_for_prop(p: str) -> Optional[str]:
        for v, c in reversed(placed):
            if c and sg.applies(p, c, "out") is not False:
                return v
        return None

    consumed: set[int] = set()
    k = 0
    while k < len(heads):
        i = heads[k]
        t = toks[i]
        e = t.entry
        assert e is not None
        g = t.group
        last = max(j for j, x in enumerate(toks) if x.group == g)
        neg = i > 0 and toks[i - 1].key in _NEG
        if e.kind == "class":
            if t.use == "root":
                k += 1
                continue
            v = attach(e.iri, neg)  # type: ignore[arg-type]
            mark(g, "step" if v else "unlinked")
            if not v:
                a.notes.append(M["unlinked"].format(c=e.label))
                a.unmatched.append(t.text)
        elif e.kind == "relation":
            nxt = heads[k + 1] if k + 1 < len(heads) else None
            ne = toks[nxt].entry if nxt is not None else None
            target_c = ne.iri if ne and ne.kind == "class" else (ne.types[0] if ne and ne.kind == "value" and ne.types else None)
            src = None
            inv = False
            for v, c in reversed(placed):
                if c and sg.applies(e.iri, c, "out") is not False:  # type: ignore[arg-type]
                    src = v
                    break
                if c and sg.applies(e.iri, c, "in") is True:  # type: ignore[arg-type]
                    src, inv = v, True
                    break
            if src is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
                a.notes.append(M["no_var"].format(p=e.label))
            else:
                nv = nl._var_for(target_c or e.iri, taken)  # type: ignore[arg-type]
                steps.append(Step(from_var=src, property_iri=e.iri, inverse=inv, to_var=nv, to_class_iri=target_c, negated=neg))  # type: ignore[arg-type]
                placed.append((nv, target_c))
                mark(g, "step")
                if ne is not None and ne.kind == "class":
                    mark(toks[nxt].group, "step")  # type: ignore[index]
                    k += 1
                elif ne is not None and ne.kind == "value" and ne.iri:
                    filters.append(QFilter(var=nv, kind="in_values", values=[ne.iri], is_iri=True))
                    mark(toks[nxt].group, "filter")  # type: ignore[index]
                    k += 1
        elif e.kind == "attribute":
            p = e.iri
            v = var_for_prop(p)  # type: ignore[arg-type]
            if v is None:
                dom = [d for d in onto.datatype_properties[p].domain if d in onto.classes]  # type: ignore[index]
                v = attach(dom[0]) if dom else None
            if v is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
                a.notes.append(M["no_var"].format(p=e.label))
                k += 1
                continue
            j = last + 1
            while j < len(toks) and toks[j].kind == "word" and toks[j].key in nl.STOP and _num_op(toks, j)[0] is None:
                j += 1
            op, size = _num_op(toks, j)
            vk = sg.value_kind(next(iter(onto.datatype_properties[p].range), ""))  # type: ignore[index]
            nj = j + size
            f: Optional[QFilter] = None
            used = list(range(last + 1, nj))
            if not (nj < len(toks) and toks[nj].kind == "number") and op is None:
                # forme « plus de 300 pages » : nombre (et opérateur) avant l'attribut
                b = i - 1
                while b >= 0 and toks[b].kind == "word" and toks[b].key in nl.STOP and toks[b].use is None:
                    b -= 1
                if b >= 0 and toks[b].kind == "number" and toks[b].use is None:
                    for size_b in (2, 1):
                        ob, sb = _num_op(toks, b - size_b) if b - size_b >= 0 else (None, 0)
                        if ob and sb == size_b and ob != "between":
                            op = ob
                            used = list(range(b - size_b, b))
                            break
                    else:
                        used = []
                    used += list(range(b + 1, i))
                    nj = b
            if nj < len(toks) and toks[nj].kind == "number" and toks[nj].use is None:
                n1 = toks[nj].key
                used.append(nj)
                if op == "between" and nj + 2 < len(toks) and toks[nj + 1].key in _AND and toks[nj + 2].kind == "number":
                    used += [nj + 1, nj + 2]
                    lo, hi = sorted([n1, toks[nj + 2].key], key=float)
                    f = _range(p, vk, lo, hi)
                else:
                    lo = hi = n1
                    if op in ("gt", "ge"):
                        hi = None
                    elif op in ("lt", "le"):
                        lo = None
                    if op in ("gt", "lt"):
                        if vk == "number" and _is_integer_prop(onto, p) and "." not in n1:  # type: ignore[arg-type]
                            lo, hi = (str(int(n1) + 1), None) if op == "gt" else (None, str(int(n1) - 1))
                        else:
                            a.notes.append(M["strict"].format(p=e.label))
                    f = _range(p, vk, lo, hi)
            elif nj < len(toks) and toks[nj].kind == "quoted" and toks[nj].key:
                used.append(nj)
                f = QFilter(var=v, kind="equals" if op == "eq" else "text_contains", property_iri=p, value=toks[nj].key)
            elif nj < len(toks) and toks[nj].entry is not None and toks[nj].entry.kind == "literal" and toks[nj].entry.prop == p:  # type: ignore[union-attr]
                lit = toks[nj].entry
                f = QFilter(var=v, kind="equals", property_iri=p, value=lit.value)  # type: ignore[union-attr]
                mark(toks[nj].group, "filter")
                while k + 1 < len(heads) and toks[heads[k + 1]].group == toks[nj].group:
                    k += 1
            if f is not None:
                f.var = v
                filters.append(f)
                mark(g, "filter")
                for x in used:
                    if toks[x].role in ("number", "operator", "text", "stop"):
                        toks[x].use = "filter"
                        consumed.add(x)
            else:
                select.append(SelectItem(var=v, property_iri=p))
                mark(g, "column")
        elif e.kind == "value" and e.iri:
            c = e.types[0] if e.types else None
            v = attach(c) if c else None
            if v is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
            else:
                filters.append(QFilter(var=v, kind="in_values", values=[e.iri], is_iri=True))
                mark(g, "filter")
        elif e.kind == "literal":
            pv = var_for_prop(e.prop)  # type: ignore[arg-type]
            if pv is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
            else:
                filters.append(QFilter(var=pv, kind="equals", property_iri=e.prop, value=e.value))
                mark(g, "filter")
        k += 1

    # textes entre guillemets restants : recherche dans le nom de la dernière classe citée
    for i, t in enumerate(toks):
        if t.kind == "quoted" and t.use is None and t.key:
            v, c = placed[-1] if placed[-1][1] else placed[0]
            prop = nl._name_prop(sg, c) if c else RDFS + "label"
            filters.append(QFilter(var=v, kind="text_contains", property_iri=prop, value=t.key))
            t.use = "filter"
    for t in toks:
        if t.kind == "number" and t.use is None:
            a.notes.append(M["value_alone"].format(v=t.text))
    if select:
        select = [SelectItem(var=v) for v, _ in placed if v not in {s.to_var for s in steps if s.negated}] + select
    a.guided = GuidedQuery(root=root, steps=steps, filters=filters, select=select, limit=limit)
    a.sparql = to_sparql(a.guided, onto, onto.meta.prefixes)
    _finish(a, toks)
    return a


def _range(p: str, vk: str, lo: Optional[str], hi: Optional[str]) -> QFilter:
    if vk == "date":  # année seule : intervalle de l'année
        lo2 = f"{lo}-01-01" if lo and re.fullmatch(r"\d{4}", lo) else lo
        hi2 = f"{hi}-12-31" if hi and re.fullmatch(r"\d{4}", hi) else hi
        return QFilter(var="_", kind="date_range", property_iri=p, value=lo2, value2=hi2)
    return QFilter(var="_", kind="number_range", property_iri=p, value=lo, value2=hi)


def _finish(a: Analysis, toks: list[_Tok]) -> None:
    for t in toks:
        if t.role == "unknown":
            a.unmatched.append(t.text)
        if t.kind == "number" and t.use is None:
            t.role = "unknown"
    a.unmatched = list(dict.fromkeys(a.unmatched))


__all__ = ["vocab", "parse", "tokenize", "fold", "MAX_TEXT", "LIVE_LIMIT", "LIVE_TIMEOUT_S"]
