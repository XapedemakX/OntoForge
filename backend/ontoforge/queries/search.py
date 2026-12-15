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
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Optional

from ..core.names import to_ascii
from ..core.onto_model import RDFS, OntoModel, local_name
from ..core.shapes_model import ShapesModel
from . import nl
from .builder import XSD, Cond, GuidedQuery, QFilter, Root, SelectItem, Step, Suggester, to_sparql
from .options import data_values

MAX_TEXT = 300          # caractères acceptés par la route
MAX_TOKENS = 40         # jetons analysés (au-delà : ignorés et signalés)
MAX_VOCAB = 4000        # entrées du vocabulaire d'autocomplétion
LIVE_LIMIT = 200        # lignes renvoyées en direct
LIVE_TIMEOUT_S = 3.0    # délai maximum d'une exécution en direct
MAX_NGRAM = 5

SKOS_ALT = nl.SKOS_ALT
_TOKEN = re.compile(r'"([^"]{0,200})"|«\s*([^»]{0,200}?)\s*»|(<=|>=|<|>|=)|(\d+(?:[.,]\d+)?)|([^\W\d_]+)|([,/;|])')
_OPS = {  # suites de mots (repliés en ASCII, minuscules) -> opérateur
    ("plus", "de"): "gt", ("plus", "que"): "gt", ("superieur", "a"): "gt", ("superieure", "a"): "gt", ("more", "than"): "gt",
    ("greater", "than"): "gt", ("over",): "gt", ("above",): "gt",
    ("au", "moins"): "ge", ("at", "least"): "ge", ("minimum",): "ge", ("min",): "ge",
    ("moins", "de"): "lt", ("moins", "que"): "lt", ("inferieur", "a"): "lt", ("inferieure", "a"): "lt", ("less", "than"): "lt",
    ("under",): "lt", ("below",): "lt",
    ("au", "plus"): "le", ("at", "most"): "le", ("maximum",): "le", ("max",): "le",
    ("egal", "a"): "eq", ("egale", "a"): "eq", ("equal", "to"): "eq", ("equals",): "eq",
    ("entre",): "between", ("between",): "between",
    # R9 : dates (« opened after 2025 », « avant 2020 », « depuis 2021 », « en 2021 ») ; aussi lus sur un nombre
    ("after",): "gt", ("apres",): "gt", ("since",): "ge", ("depuis",): "ge", ("before",): "lt", ("avant",): "lt",
    ("in",): "in", ("en",): "in", ("during",): "in", ("durant",): "in",
}
_SYM = {">": "gt", ">=": "ge", "<": "lt", "<=": "le", "=": "eq"}
_AND = {"et", "and"}
# mots vides : ceux de `nl.STOP` plus les tournures de conversation fr/en (« je cherche les… », « i'm looking for… ») ; aucun mot de domaine
STOP = nl.STOP | set("""i im m my we us you looking look search searching seek want wanna need needs would like please get got can could
there here thing things some show shows display tell let lets just also only
je j cherche recherche recherches veux voudrais voudrait aimerais besoin montre montrer montrez moi nous vous on peux pouvez
svp stp merci donnez trouvez affichez quoi ya""".split())
_NEG = {"sans", "without"}


def fold(s: str) -> str:
    """Clé de comparaison : translittération ASCII du lot A, minuscules."""
    return to_ascii(s).lower()


# participes courants fr/en ramenés à une forme commune (« built by », « fabriqué par », « produit par » ~ « made by ») : vocabulaire
# général de la langue, pas de domaine ; « by » / « par » sont des mots vides.
PARTICIPLES = {w: "made" for w in """made built produced manufactured created fabricated constructed
fabrique fabriquee fabriques fabriquees produit produite produits produites construit construite construits construites
cree creee crees creees concu concue concus concues realise realisee realises realisees""".split()}


def stem(word: str) -> str:
    """Racinisation minimale, sans lexique de domaine : participes courants unifiés, pluriel en -s / -x retiré au-delà de 3 lettres."""
    w = fold(word)
    if w in PARTICIPLES:
        return PARTICIPLES[w]
    if len(w) > 5 and w.endswith("ing"):      # concerning -> concern, owning -> own, applying -> apply
        w = w[:-3]
    elif len(w) > 4 and w.endswith("ies"):    # applies -> apply
        w = w[:-3] + "y"
    elif len(w) > 4 and w.endswith("ed") and not w.endswith("eed"):   # owned -> own, registered -> register
        w = w[:-2]
    w = w[:-1] if len(w) > 3 and w[-1] in "sx" else w
    return PARTICIPLES.get(w, w)


_ACC = {"a": "aàâäáã", "e": "eéèêë", "i": "iîïíì", "o": "oôöóòõ", "u": "uùûüú", "c": "cç", "n": "nñ", "y": "yÿý"}


_COMB = "[\u0300-\u036f]*"   # marques combinantes (valeur stockée en NFD) ; \p{M} n'est pas portable (refusé par rdflib)
_LIG = {"oe": "œ", "ae": "æ", "ss": "ß"}


def accent_regex(text: str) -> str:
    """Motif XPath insensible aux accents et à la casse (avec le drapeau « i ») : « renault » trouve « Renault », « citroen » trouve
    « Citroën » (même stocké en NFD), « oeuvre » trouve « Œuvre ». Lettres non latines gardées telles quelles. Tout autre caractère
    (ponctuation, symbole, métacaractère) devient « . » : aucun métacaractère de l'utilisateur ne passe. Vide si rien de cherchable."""
    units: list[str] = []
    for ch in unicodedata.normalize("NFC", text):
        a = to_ascii(ch).lower()
        if a:   # seuls lettres et chiffres ASCII passent ; « * », « ( », « | », « " »… deviennent « . »
            units.extend(c if c.isalnum() else (" " if c.isspace() else ".") for c in a)
        elif ch.isalpha():
            units.append("\x00" + ch)          # lettre non latine : gardée telle quelle
        elif ch.isspace():
            units.append(" ")
        else:
            units.append(".")
    out: list[str] = []
    k = 0
    while k < len(units):
        u = units[k]
        pair = "".join(units[k:k + 2])
        if pair in _LIG:
            out.append("(" + _LIG[pair] + "|" + _cls(units[k]) + _cls(units[k + 1]) + ")")
            k += 2
            continue
        if u.startswith("\x00"):
            out.append(u[1:])
        elif u == " ":
            if out and out[-1] != "\\s+":
                out.append("\\s+")
        elif u == ".":
            out.append(".")
        else:
            out.append(_cls(u))
        k += 1
    while out and out[-1] in ("\\s+", "."):
        out.pop()
    while out and out[0] in ("\\s+", "."):
        out.pop(0)
    return "".join(out) if any(x not in ("\\s+", ".") for x in out) else ""


def _cls(ch: str) -> str:
    if ch in _ACC:
        return "[" + _ACC[ch] + "]" + _COMB
    return ch + (_COMB if ch.isalpha() else "")


def _split_words(text: str) -> list[str]:
    return re.findall(r"[^\W\d_]+|\d+", re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", text))


def _key(term: str) -> tuple[str, ...]:
    return tuple(stem(w) for w in _split_words(term) if fold(w) not in STOP)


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
    alts: list = field(default_factory=list)  # autres entités de même libellé (relation : la première applicable est retenue)


def tokenize(text: str) -> list[_Tok]:
    out: list[_Tok] = []
    for m in _TOKEN.finditer(text):
        if m.group(1) is not None or m.group(2) is not None:
            out.append(_Tok(m.start(), m.end(), m.group(0), "quoted", key=(m.group(1) if m.group(1) is not None else m.group(2)).strip()))
        elif m.group(3):
            out.append(_Tok(m.start(), m.end(), m.group(3), "op", key=m.group(3)))
        elif m.group(4):
            out.append(_Tok(m.start(), m.end(), m.group(4), "number", key=m.group(4).replace(",", ".")))
        elif m.group(5):
            w = m.group(5)
            out.append(_Tok(m.start(), m.end(), w, "word", key=fold(w)))
        else:  # séparateur de valeurs (« Renault, Toyota », « Renault / Toyota »)
            out.append(_Tok(m.start(), m.end(), m.group(6), "sep", key=m.group(6)))
    return out


def _match(toks: list[_Tok], idx: dict[tuple[str, ...], list[_Entry]]) -> list[tuple[list[int], list[_Entry]]]:
    """Plus longues correspondances, de gauche à droite, sur les mots non vides consécutifs (mots vides tolérés entre)."""
    found: list[tuple[list[int], list[_Entry]]] = []
    i = 0
    n = len(toks)
    while i < n:
        t = toks[i]
        if t.kind != "word" or t.key in STOP:
            i += 1
            continue
        best: Optional[tuple[list[int], list[_Entry]]] = None
        content: list[int] = []
        j = i
        while j < n and len(content) < MAX_NGRAM and toks[j].kind == "word":
            if toks[j].key not in STOP:
                content.append(j)
                cand = idx.get(tuple(stem(toks[x].text) for x in content))
                if cand:
                    best = (list(range(i, j + 1)), cand)
            j += 1
        if best is None:
            e = _loose(stem(t.text), idx)
            if e is not None:
                best = ([i], [e])
        elif not any(es[0].kind == "class" for _, es in found) and all(e.kind != "class" for e in best[1]) \
                and len([x for x in best[0] if toks[x].key not in STOP]) == 1:
            # premier nom de la phrase : une classe plutôt qu'une relation ou un attribut de même mot (« which model » : la classe
            # « Vehicle model », pas la relation « has model ») ; l'autre sens reste en alternative
            c = _loose(stem(toks[best[0][-1]].text), idx, {"class"})
            if c is not None:
                best = (best[0], [c, *best[1]])
        if best:
            found.append(best)
            i = best[0][-1] + 1
        else:
            i += 1
    return found


def osa(a: str, b: str, cap: int = 3) -> int:
    """Distance d'édition avec transposition de deux lettres voisines (OSA) ; arrêt dès que `cap` est dépassé."""
    if abs(len(a) - len(b)) > cap:
        return cap + 1
    prev2: list[int] = []
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i] + [0] * len(b)
        for j in range(1, len(b) + 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] != b[j - 1]))
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                cur[j] = min(cur[j], prev2[j - 2] + 1)
        if min(cur) > cap:
            return cap + 1
        prev2, prev = prev, cur
    return prev[-1]


def tolerance(word: str) -> int:
    """Fautes admises : aucune sous 4 lettres, une jusqu'à 6, deux au-delà."""
    return 0 if len(word) < 4 else 1 if len(word) < 7 else 2


def _loose(w: str, idx: dict[tuple[str, ...], list[_Entry]], kinds: Optional[set[str]] = None) -> Optional[_Entry]:
    """Repli pour un mot seul : (1) mot d'un libellé composé (« pages » pour « nombre de pages ») ; (2) début d'un mot de libellé
    (4 lettres au moins) ; (3) petite faute (distance d'édition, `tolerance`). Plusieurs candidats : le plus proche, puis classe >
    attribut > relation > valeur, puis le libellé le plus court (déterministe)."""
    tol = tolerance(w)
    best: Optional[tuple[tuple, _Entry]] = None
    for k, es in idx.items():
        for kw in k:
            if kw == w:
                d = 0 if len(k) > 1 else -1
            elif len(w) >= 4 and kw.startswith(w):
                d = 1
            elif tol:
                e = osa(w, kw, tol)
                d = 1 + e if e <= tol else None
            else:
                d = None
            if d is None or d < 0:
                continue
            for e in es:
                if kinds and e.kind not in kinds:
                    continue
                rank = (d, _PRIO[e.kind], len(k), len(e.label), e.iri or e.value or "")
                if best is None or rank < best[0]:
                    best = (rank, e)
    return best[1] if best else None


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
    "fr": {"no_class": "Pas encore de classe reconnue : tapez un nom de classe (ex. « livres »).",
           "unlinked": "Pas de chemin trouvé vers « {c} » : terme ignoré.", "strict": "« {p} » : borne stricte traitée comme incluse (≥ ou ≤).",
           "truncated": "Phrase trop longue : seuls les {n} premiers mots sont analysés.", "no_var": "« {p} » ne s'applique à aucune classe citée.",
           "value_alone": "Nombre « {v} » sans attribut devant : ignoré.",
           "and_or": "« et » entre deux valeurs compris comme « l'une ou l'autre ».",
           "backslash": "Antislash devant « u » remplacé par une espace (séquence non portable).",
           "ignored_chars": "Caractères non pris en compte : {c}",
           "widened": "Non pris en compte : {w}. Le résultat peut être plus large que la question.",
           "no_value": "Valeur « {v} » sans lettre ni chiffre cherchable : non prise en compte."},
    "en": {"no_class": "No class recognised yet: type a class name (e.g. “books”).",
           "unlinked": "No path found to “{c}”: term ignored.", "strict": "“{p}”: strict bound treated as inclusive (≥ or ≤).",
           "truncated": "Sentence too long: only the first {n} words are analysed.", "no_var": "“{p}” does not apply to any class mentioned.",
           "value_alone": "Number “{v}” without an attribute before it: ignored.",
           "and_or": "“and” between two values read as “either one”.",
           "backslash": "Backslash before “u” replaced by a space (non-portable sequence).",
           "ignored_chars": "Characters not taken into account: {c}",
           "widened": "Not taken into account: {w}. The result may be wider than the question.",
           "no_value": "Value “{v}” has no searchable letter or digit: not taken into account."},
}


class Analysis:
    """Résultat de ``parse`` : jetons annotés, requête guidée, SPARQL, termes non reconnus, notes."""

    def __init__(self) -> None:
        self.tokens: list[_Tok] = []
        self.guided: Optional[GuidedQuery] = None
        self.sparql: Optional[str] = None
        self.unmatched: list[str] = []
        self.notes: list[str] = []
        self.text = ""
        self.widened = False   # R6 : une partie de la phrase n'est pas prise en compte : le résultat peut être plus large
        self.alts: list[tuple[QFilter, list[str], bool]] = []   # L69 : filtre « l'une des valeurs » -> (valeurs tapées, exact)

    def to_json(self) -> dict[str, Any]:
        return {
            "tokens": [{"start": t.start, "end": t.end, "text": t.text, "role": t.role, "use": t.use, "iri": t.iri, "label": t.label}
                       for t in self.tokens],
            "guided": self.guided.model_dump(mode="json") if self.guided else None,
            "sparql": self.sparql, "unmatched": self.unmatched, "notes": self.notes, "widened": self.widened or bool(self.unmatched),
            "guided_tree": (lambda g: g.model_dump(mode="json") if g else None)(logic_tree(self.guided, self.alts)),
        }


def parse(text: str, onto: OntoModel, shapes: Optional[ShapesModel], lang: str = "fr", msg_lang: str = "fr",
          limit: int = LIVE_LIMIT) -> Analysis:
    M = MSG["en" if msg_lang == "en" else "fr"]
    a = Analysis()
    sg = Suggester(onto, shapes, lang)
    text = unicodedata.normalize("NFC", text[:MAX_TEXT])
    if re.search(r"\\[uU]", text):  # R5 : rdflib relit \uXXXX même échappé ; l'antislash devant u/U devient une espace
        text = re.sub(r"\\(?=[uU])", " ", text)
        a.notes.append(M["backslash"])
    toks = tokenize(text)
    a.text = text
    covered = "".join(text[t.start:t.end] for t in toks)
    ignored = [ch for ch in text if not ch.isspace() and ch not in covered and ch not in "?!.,;:'’\"«»()-/|"]
    if ignored:
        a.notes.append(M["ignored_chars"].format(c="".join(dict.fromkeys(ignored))[:12]))
        a.widened = True
    if len(toks) > MAX_TOKENS:
        toks = toks[:MAX_TOKENS]
        a.notes.append(M["truncated"].format(n=MAX_TOKENS))
    a.tokens = toks
    idx = _index(onto, shapes, sg)
    for g, (pos, alts) in enumerate(_match(toks, idx)):
        e = alts[0]
        for p in pos:
            t = toks[p]
            t.role, t.iri, t.label, t.entry, t.group, t.alts = ("value" if e.kind == "literal" else e.kind), e.iri, e.label, e, g, alts
    for t in toks:
        if not t.role:
            t.role = {"number": "number", "op": "operator", "quoted": "text", "sep": "stop"}.get(t.kind, "stop" if t.key in STOP else "unknown")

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
            if e.kind == "relation":  # « made by X » sans classe : domaine de la relation (R7 : homonyme au libellé tapé d'abord)
                e = _surface_choice(toks, i, [x for x in toks[i].alts if x.kind == "relation"], onto) or e
                toks[i].entry, toks[i].iri, toks[i].label = e, e.iri, e.label
                dom = [d for d in onto.object_properties[e.iri].domain if d in onto.classes]  # type: ignore[union-attr,index]
                if dom:
                    root_c = dom[0]
                    break
    if root_c is None:
        a.notes.append(M["no_class"])
        _finish(a, toks, M)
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
        if path is None:  # relation portée par une super-classe (« owning electric vehicles » : owns -> Vehicle) : chemin puis typage
            for sup in sorted(sg.up(c) - {c}):
                path = nl._shortest(graph, sg, [cc for _, cc in placed if cc], sup)
                if path is not None:
                    path = (path[0], [*path[1][:-1], (path[1][-1][0], c, path[1][-1][2])])
                    break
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

    def placed_class(v: str) -> Optional[str]:
        return next((c for vv, c in placed if vv == v), None)

    def var_for_prop(p: str) -> Optional[str]:
        for v, c in reversed(placed):
            if c and sg.applies(p, c, "out") is not False:
                return v
        return None

    consumed: set[int] = set()
    prev_value_end = -1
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
                v = root.var
            else:
                v = attach(e.iri, neg)  # type: ignore[arg-type]
            nxt_i = last + 1
            if v and nxt_i < len(toks) and (toks[nxt_i].role == "unknown" or toks[nxt_i].kind == "quoted"):
                # valeurs collées au nom de classe : cherchées dans son nom (« brand Toyota » ; « modèles de Toyota » reste non compris)
                groups, conn_and, last_used = _value_groups(toks, g, skip_stop=False)
                if groups and not (last_used + 1 >= len(toks) or toks[last_used + 1].kind == "sep"):
                    groups = []   # « customers owning … », « véhicules mis en … » : un verbe, pas une valeur
                if groups:
                    _text_filter(a, M, filters, toks, groups, last_used, v, nl._name_prop(sg, e.iri), [_group_value(toks, gr)[1] for gr in groups])  # type: ignore[arg-type]
                    if conn_and and len(groups) > 1:
                        a.notes.append(M["and_or"])
                    while k + 1 < len(heads) and heads[k + 1] <= last_used:
                        k += 1
            if t.use == "root":
                k += 1
                continue
            mark(g, "step" if v else "unlinked")
            if not v:
                a.notes.append(M["unlinked"].format(c=e.label))
                a.unmatched.append(t.text)
        elif e.kind == "relation":
            rels = _surface_rank(toks, i, [x for x in t.alts if x.kind == "relation"], onto)
            # R7 : 1. libellé le plus proche du mot tapé ; 2. domaine déclaré qui contient une classe citée ; 3. domaine déclaré
            # qu'on peut rattacher par un chemin ; 4. domaine non déclaré
            def sure(alt: _Entry) -> bool:
                return any(c and (sg.applies(alt.iri, c, "out") is True or sg.applies(alt.iri, c, "in") is True) for _, c in placed)  # type: ignore[arg-type]
            pick = next((alt for alt in rels if sure(alt)), None)
            if pick is None:   # domaine rattachable : le chemin le plus court (« véhicules fabriqués par » : madeBy via le modèle)
                best_len = None
                for alt in rels:
                    dom = [d for d in onto.object_properties[alt.iri].domain if d in onto.classes]  # type: ignore[index]
                    if not dom:
                        continue
                    if var_for_class(dom[0]):
                        n_hops = 0
                    else:
                        pth = nl._shortest(graph, sg, [cc for _, cc in placed if cc], dom[0])
                        n_hops = len(pth[1]) if pth else None
                    if n_hops is not None and (best_len is None or n_hops < best_len):
                        pick, best_len = alt, n_hops
                if pick is not None:
                    attach([d for d in onto.object_properties[pick.iri].domain if d in onto.classes][0])  # type: ignore[index]
            if pick is None:
                pick = next((alt for alt in rels if any(c and sg.applies(alt.iri, c, "out") is None for _, c in placed)), None)  # type: ignore[arg-type]
            if pick is None:
                # R7 : aucune classe citée ne porte la relation : homonyme au libellé tapé, rattaché par son domaine
                pick = _surface_choice(toks, i, rels, onto) or e
                dom = [d for d in onto.object_properties[pick.iri].domain if d in onto.classes]  # type: ignore[index]
                if not (dom and attach(dom[0])):
                    cls = _loose(stem(t.text), idx, {"class"})   # « models » pris pour « has model » : la classe, si elle se rattache
                    if cls is not None and attach(cls.iri):  # type: ignore[arg-type]
                        t.role, t.iri, t.label, t.entry = "class", cls.iri, cls.label, cls
                        mark(g, "step")
                        k += 1
                        continue
            e = pick
            t.entry, t.iri, t.label = e, e.iri, e.label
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
                if target_c is None:  # portée déclarée et unique : classe de l'autre extrémité
                    tg = sg.target_classes(e.iri, placed_class(src), inverse=inv)  # type: ignore[arg-type]
                    direct = [x["iri"] for x in tg["targets"] if x.get("direct")] or [x["iri"] for x in tg["targets"]]
                    target_c = direct[0] if tg["restricted"] and direct else None
                nv = nl._var_for(target_c or e.iri, taken)  # type: ignore[arg-type]
                steps.append(Step(from_var=src, property_iri=e.iri, inverse=inv, to_var=nv, to_class_iri=target_c, negated=neg))  # type: ignore[arg-type]
                placed.append((nv, target_c))
                mark(g, "step")
                groups, conn_and, last_used = _value_groups(toks, g)
                if groups:
                    # valeurs après la relation (« made by Renault, Toyota or Fiat ») : l'une des valeurs (D-L68-01)
                    vals = [_group_value(toks, gr) for gr in groups]
                    if all(iri for iri, _ in vals):
                        filters.append(QFilter(var=nv, kind="in_values", values=[iri for iri, _ in vals], is_iri=True))
                        _mark_values(toks, groups, last_used)
                    else:
                        prop = nl._name_prop(sg, target_c) if target_c else RDFS + "label"
                        _text_filter(a, M, filters, toks, groups, last_used, nv, prop, [txt for _, txt in vals])
                    if conn_and and len(groups) > 1:
                        a.notes.append(M["and_or"])
                    while k + 1 < len(heads) and heads[k + 1] <= last_used:
                        k += 1
                elif ne is not None and ne.kind == "class":
                    mark(toks[nxt].group, "step")  # type: ignore[index]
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
            while j < len(toks) and toks[j].kind == "word" and toks[j].key in STOP and _num_op(toks, j)[0] is None:
                j += 1
            op, size = _num_op(toks, j)
            vk = sg.value_kind(next(iter(onto.datatype_properties[p].range), ""))  # type: ignore[index]
            nj = j + size
            f: Optional[QFilter] = None
            used = list(range(last + 1, nj))
            if not (nj < len(toks) and toks[nj].kind == "number") and op is None:
                # forme « plus de 300 pages » : nombre (et opérateur) avant l'attribut
                b = i - 1
                while b >= 0 and toks[b].kind == "word" and toks[b].key in STOP and toks[b].use is None:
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
                elif vk == "date" and re.fullmatch(r"\d{4}", n1):
                    # R9 : année seule sur une date ; bornes demi-ouvertes (la borne haute devient « < 1er janvier suivant »)
                    y = int(n1)
                    lo, hi = {"gt": (f"{y + 1}-01-01", None), "ge": (f"{y}-01-01", None), "lt": (None, f"{y - 1}-12-31"),
                              "le": (None, f"{y}-12-31")}.get(op or "", (f"{y}-01-01", f"{y}-12-31"))
                    f = QFilter(var="_", kind="date_range", property_iri=p, value=lo, value2=hi)
                else:
                    lo = hi = n1
                    if op == "in":
                        op = None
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
                # R4/R8 : textes entre guillemets (un ou plusieurs, « or » entre eux) : même repli que les mots nus ; « = » : valeur entière
                groups, conn_and, last_used = _value_groups(toks, g, start=nj)
                _text_filter(a, M, filters, toks, groups, last_used, v, p, [_group_value(toks, gr)[1] for gr in groups], exact=op == "eq")
                if conn_and and len(groups) > 1:
                    a.notes.append(M["and_or"])
                for x in used:
                    if toks[x].role in ("stop", "operator", "unknown"):
                        toks[x].role, toks[x].use = "operator", "filter"
                mark(g, "filter")
                while k + 1 < len(heads) and heads[k + 1] <= last_used:
                    k += 1
                k += 1
                continue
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
                    if toks[x].role == "unknown":  # mot d'un opérateur (« supérieure à »)
                        toks[x].role = "operator"
                    if toks[x].role in ("number", "operator", "text", "stop"):
                        toks[x].use = "filter"
                        consumed.add(x)
            elif vk == "text" and _value_groups(toks, g)[0]:
                groups, conn_and, last_used = _value_groups(toks, g)
                _text_filter(a, M, filters, toks, groups, last_used, v, p, [_group_value(toks, gr)[1] for gr in groups])
                mark(g, "filter")
                if conn_and and len(groups) > 1:
                    a.notes.append(M["and_or"])
                while k + 1 < len(heads) and heads[k + 1] <= last_used:
                    k += 1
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
                same = next((f for f in filters if f.var == v and f.kind == "in_values" and f.is_iri and f.property_iri is None), None)
                if same is not None:  # deux valeurs connues de la même classe (« diesel or electric ») : l'une ou l'autre
                    same.values.append(e.iri)
                    if i > 0 and any(toks[x].key in _CONN_AND for x in range(prev_value_end + 1, i)):
                        a.notes.append(M["and_or"])
                    for x in range(prev_value_end + 1, i):
                        if toks[x].key in _CONN_OR | _CONN_AND:
                            toks[x].role, toks[x].use = "operator", "filter"
                else:
                    filters.append(QFilter(var=v, kind="in_values", values=[e.iri], is_iri=True))
                prev_value_end = max(j for j, x in enumerate(toks) if x.group == g)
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
            pat = accent_regex(t.key)
            if pat:
                exact = i > 0 and toks[i - 1].kind == "op" and toks[i - 1].key == "="   # « brand = "Renault" » : valeur entière
                filters.append(QFilter(var=v, kind="regex", property_iri=prop, value=f"^{pat}$" if exact else pat))
                t.use = "filter"
                if exact:
                    toks[i - 1].use = "filter"
            else:
                a.notes.append(M["no_value"].format(v=t.key[:30]))
                a.widened = True
    for t in toks:
        if t.kind == "number" and t.use is None:
            a.notes.append(M["value_alone"].format(v=t.text))
    if select:
        select = [SelectItem(var=v) for v, _ in placed if v not in {s.to_var for s in steps if s.negated}] + select
    a.guided = GuidedQuery(root=root, steps=steps, filters=filters, select=select, limit=limit)
    a.sparql = to_sparql(a.guided, onto, onto.meta.prefixes)
    _finish(a, toks, M)
    return a


def count_query(sparql: str) -> str:
    """Nombre de lignes de la requête générée (sans sa limite) : ses PREFIX, puis `SELECT (COUNT(*) AS ?total)` autour de son corps."""
    head = [ln for ln in sparql.splitlines() if ln.startswith("PREFIX ")]
    body = [ln for ln in sparql.splitlines() if not ln.startswith("PREFIX ") and not re.match(r"\s*(LIMIT|OFFSET)\s+\d+\s*$", ln)]
    return "\n".join(head) + "\nSELECT (COUNT(*) AS ?total) WHERE {\n" + "\n".join(body) + "\n}\n"


def _first_word_after(toks: list[_Tok], g: int) -> int:
    last = max(j for j, x in enumerate(toks) if x.group == g)
    return toks[last].end


_CONN_OR = {"or", "ou", ",", "/", ";", "|"}
_CONN_AND = {"and", "et"}


def _value_groups(toks: list[_Tok], g: int, start: Optional[int] = None, skip_stop: bool = True) -> tuple[list[list[int]], bool, int]:
    """Valeurs qui suivent la correspondance `g`, séparées par « or », « ou », « and », « et », « , », « / » :
    ([indices de chaque valeur], « and/et » employé, dernier indice consommé). Une valeur = mots inconnus consécutifs, ou une valeur
    connue (individu) entière. Les mots vides sont sautés avant la première valeur seulement."""
    j = start if start is not None else max(i for i, x in enumerate(toks) if x.group == g) + 1
    while skip_stop and j < len(toks) and toks[j].kind == "word" and toks[j].role == "stop" and toks[j].key not in _CONN_OR | _CONN_AND:
        j += 1
    groups: list[list[int]] = []
    cur: list[int] = []
    used_and = False
    last = j - 1
    while j < len(toks):
        t = toks[j]
        if t.kind == "word" and t.role == "unknown":
            cur.append(j)
        elif t.kind == "quoted" and not cur:
            if t.key:
                groups.append([j])
                last = j
            j += 1
            if j < len(toks) and toks[j].key in _CONN_OR | _CONN_AND:
                used_and = used_and or toks[j].key in _CONN_AND
                j += 1
                continue
            break
        elif t.entry is not None and t.entry.kind in ("value", "literal") and not cur:
            span = [i for i, x in enumerate(toks) if x.group == t.group]
            groups.append(span)
            last = span[-1]
            j = span[-1] + 1
            if j < len(toks) and (toks[j].key in _CONN_OR | _CONN_AND):
                used_and = used_and or toks[j].key in _CONN_AND
                j += 1
                continue
            break
        elif t.key in _CONN_OR | _CONN_AND and cur:
            groups.append(cur)
            last = cur[-1]
            cur = []
            used_and = used_and or t.key in _CONN_AND
        else:
            break
        j += 1
    if cur:
        groups.append(cur)
        last = cur[-1]
    return groups, used_and, last


def _surface_rank(toks: list[_Tok], i: int, cands: list, onto: OntoModel) -> list:
    """Homonymes rangés par proximité du libellé au mot tapé (distance d'édition au mot de libellé le plus proche) ; les plus proches
    seulement (« fabriqués » : « fabriqué par » et « fabriquée par » à égalité ; « made » : « made by », pas « réalisé à »)."""
    if len(cands) < 2:
        return cands
    w = fold(toks[i].text)

    def dist(e: _Entry) -> int:
        ent = onto.object_properties.get(e.iri) or onto.datatype_properties.get(e.iri)
        words = [x for lab in [*(ent.labels.values() if ent else []), local_name(e.iri or "")] for x in re.split(r"[^a-z0-9]+", fold(re.sub(r"([a-z])([A-Z])", r"\1 \2", lab))) if x]
        return min((osa(w, x, 3) for x in words), default=4)
    d = {id(e): dist(e) for e in cands}
    best = min(d.values())
    return [e for e in cands if d[id(e)] == best]


def _surface_choice(toks: list[_Tok], i: int, cands: list, onto: OntoModel) -> Optional[_Entry]:
    """Parmi des homonymes (« made by » / « manufactured by » ramenés à « made »), celui dont un libellé contient le mot tapé."""
    w = fold(toks[i].text)
    for e in cands:
        ent = onto.object_properties.get(e.iri) or onto.datatype_properties.get(e.iri)
        labels = [*(ent.labels.values() if ent else []), local_name(e.iri)] if e.iri else []
        if any(w in re.split(r"[^a-z0-9]+", fold(x)) for x in labels):
            return e
    return None


def _text_filter(a: "Analysis", M: dict, filters: list, toks: list[_Tok], groups: list[list[int]], last: int, var: str, prop: str,
                 texts: list[str], exact: bool = False) -> None:
    """Un seul filtre REGEX « l'une des valeurs » (R1, R3, R4) ; une valeur sans rien de cherchable n'est pas inventée (R6)."""
    keep = [(gr, tx) for gr, tx in zip(groups, texts) if accent_regex(tx)]
    for gr, tx in zip(groups, texts):
        if not accent_regex(tx):
            a.notes.append(M["no_value"].format(v=tx[:30]))
            a.widened = True
            for x in gr:
                toks[x].role = "unknown"
    if not keep:
        return
    pat = any_of([tx for _, tx in keep])
    f = QFilter(var=var, kind="regex", property_iri=prop, value=f"^{pat}$" if exact else pat)
    filters.append(f)
    a.alts.append((f, [tx for _, tx in keep], exact))
    _mark_values(toks, [gr for gr, _ in keep], last)


def _group_value(toks: list[_Tok], gr: list[int]) -> tuple[Optional[str], str]:
    """(IRI si la valeur est un individu connu, texte cherché)."""
    e = toks[gr[0]].entry
    if e is not None and e.kind == "value" and e.iri:
        return e.iri, e.label
    if e is not None and e.kind == "literal":
        return None, e.value or toks[gr[0]].text
    if len(gr) == 1 and toks[gr[0]].kind == "quoted":
        return None, toks[gr[0]].key
    return None, " ".join(toks[i].text for i in gr)


def _mark_values(toks: list[_Tok], groups: list[list[int]], last: int) -> None:
    first = groups[0][0]
    for i in range(first, last + 1):
        t = toks[i]
        if any(i in gr for gr in groups):
            if t.role in ("unknown", "stop"):
                t.role = "text"
            t.use = "filter"
        elif t.key in _CONN_OR | _CONN_AND:
            t.role, t.use = "operator", "filter"


def any_of(texts: list[str]) -> str:
    """Motif « l'une des valeurs » : alternance entre parenthèses de motifs `accent_regex` (aucun métacaractère de l'utilisateur)."""
    pats = list(dict.fromkeys(p for p in (accent_regex(x) for x in texts) if p))
    return pats[0] if len(pats) == 1 else "(" + "|".join(pats) + ")"


def _unknown_run(toks: list[_Tok], g: int) -> list[int]:
    """Indices des mots inconnus consécutifs qui suivent la correspondance `g` (mots vides sautés avant, pas entre)."""
    j = max(i for i, x in enumerate(toks) if x.group == g) + 1
    while j < len(toks) and toks[j].kind == "word" and toks[j].role == "stop":
        j += 1
    out = []
    while j < len(toks) and toks[j].kind == "word" and toks[j].role == "unknown":
        out.append(j)
        j += 1
    return out


def _range(p: str, vk: str, lo: Optional[str], hi: Optional[str]) -> QFilter:
    if vk == "date":  # année seule : intervalle de l'année
        lo2 = f"{lo}-01-01" if lo and re.fullmatch(r"\d{4}", lo) else lo
        hi2 = f"{hi}-12-31" if hi and re.fullmatch(r"\d{4}", hi) else hi
        return QFilter(var="_", kind="date_range", property_iri=p, value=lo2, value2=hi2)
    return QFilter(var="_", kind="number_range", property_iri=p, value=lo, value2=hi)


def _finish(a: Analysis, toks: list[_Tok], M: Optional[dict] = None) -> None:
    for t in toks:
        if t.role == "unknown":
            a.unmatched.append(t.text)
        if t.kind == "number" and t.use is None:
            t.role = "unknown"
            a.widened = True
    a.unmatched = list(dict.fromkeys(a.unmatched))
    if M is not None and a.guided is not None and a.unmatched:   # R6 : jamais d'élargissement silencieux
        a.notes.append(M["widened"].format(w=", ".join(a.unmatched[:6])))
        a.widened = True


def logic_tree(g: Optional[GuidedQuery], alts: list[tuple[QFilter, list[str], bool]]) -> Optional[GuidedQuery]:
    """L69 : « Reprendre en phrase guidée » reconstruit l'arbre ET / OU : un filtre « l'une des valeurs » (REGEX en alternance ou
    liste d'individus) devient un groupe OU de critères simples, chacun avec le même repli de casse et d'accents (`fold`).
    Résultat identique (même ensemble de lignes) ; None s'il n'y a aucun OU (la requête guidée linéaire suffit)."""
    if g is None:
        return None
    logic: dict[str, Cond] = {}
    keep: list[QFilter] = []
    for f in g.filters:
        src = next(((tx, ex) for x, tx, ex in alts if x is f), None)
        alt: list[Cond] = []
        if src and len(src[0]) > 1:
            alt = [Cond(type="filter", filter=QFilter(var=f.var, kind="equals" if src[1] else "text_contains", property_iri=f.property_iri,
                                                      value=tx, fold=True)) for tx in src[0]]
        elif f.kind == "in_values" and f.is_iri and len(f.values) > 1 and not f.negate:
            alt = [Cond(type="filter", filter=f.model_copy(update={"values": [v]})) for v in f.values]
        if not alt:
            keep.append(f)
            continue
        grp = logic.setdefault(f.var, Cond(type="group"))
        grp.items.append(Cond(type="group", ops=["or"] * (len(alt) - 1), items=alt))
    if not logic:
        return None
    for f in list(keep):   # les autres critères de la même variable rejoignent son groupe (ET)
        if f.var in logic:
            logic[f.var].items.append(Cond(type="filter", filter=f))
            keep.remove(f)
    for grp in logic.values():
        grp.ops = ["and"] * (len(grp.items) - 1)
        if len(grp.items) == 1 and grp.items[0].type == "group":   # un seul OU : il devient le groupe de la variable
            inner = grp.items[0]
            grp.items, grp.ops = inner.items, inner.ops
    return g.model_copy(update={"filters": keep, "logic": logic})


__all__ = ["vocab", "parse", "tokenize", "fold", "MAX_TEXT", "LIVE_LIMIT", "LIVE_TIMEOUT_S"]
