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

from ..core.iris import RDFS, XSD, local_name
from ..core.names import to_ascii
from . import paths as nl   # L71 : _Graph, _shortest, _var_for, _name_prop (purs) ; plus d'import de l'assistant
from .constants import CONSTANTS, words
from .guided import MAX_LOGIC_NODES, MAX_LOGIC_VALUE, MAX_PATH_HOPS, Cond, GuidedQuery, PathHop, QFilter, Root, SelectItem, Step, _textish, to_sparql
from .vocabulary import Vocabulary, individual_key

_A = CONSTANTS["analysis"]
MAX_TEXT = _A["max_text"]          # caractères acceptés par la route
MAX_TOKENS = _A["max_tokens"]      # jetons analysés (au-delà : ignorés et signalés)
MAX_VOCAB = _A["max_vocabulary"]   # entrées du vocabulaire d'autocomplétion
LIVE_LIMIT = 200        # lignes renvoyées en direct
LIVE_TIMEOUT_S = 3.0    # délai maximum d'une exécution en direct
MAX_NGRAM = _A["max_ngram"]

SKOS_ALT = "http://www.w3.org/2004/02/skos/core#altLabel"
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
_AND = words("conjunction_read_as_or")
# mots vides fr/en (qgi/contracts/constants.json, L71) : ceux de l'assistant (`nl.STOP`) plus les tournures de conversation
# (« je cherche les… », « i'm looking for… ») ; aucun mot de domaine
STOP = words("stop_words")
_NEG = words("negation")   # L96 : « not », « pas », « non » comme « without » et « sans »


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
            if out and out[-1] != _SEP_SPACE:
                out.append(_SEP_SPACE)
        elif u == ".":
            out.append(_SEP_ANY)
        else:
            out.append(_cls(u))
        k += 1
    while out and out[-1] in (_SEP_SPACE, _SEP_ANY):
        out.pop()
    while out and out[0] in (_SEP_SPACE, _SEP_ANY):
        out.pop(0)
    if not out:
        return ""
    return _merge_separators(out, "".join(dict.fromkeys(u[1:] for u in units if u.startswith("\x00"))))


# L89 (SEC-L87-01) : marqueurs internes des séparateurs (jamais émis tels quels)
_SEP_SPACE, _SEP_ANY = "\x01", "\x02"
_NOT_WORD = "0-9A-Za-z\u00c0-\u024f\u0300-\u036f"


def _merge_separators(out: list[str], foreign: str) -> str:
    """L89 (SEC-L87-01, D-L89-01) : une suite de séparateurs devient UN SEUL élément. Que des espaces : `\\s+`. Que des « . » : « . »
    répétés (largeur fixe, sans ambiguïté). Mélange : une classe de « non-lettres » `{n,}` (n = nombre d'éléments tapés), jamais
    `\\s+.\\s+` dont les parties se recouvrent. La classe exclut les lettres et chiffres ASCII, les lettres accentuées et marques
    combinantes, et les lettres non latines tapées : elle ne recouvre donc jamais l'élément suivant (un `.{n,}` seul le ferait)."""
    parts: list[str] = []
    i = 0
    while i < len(out):
        if out[i] not in (_SEP_SPACE, _SEP_ANY):
            parts.append(out[i])
            i += 1
            continue
        j = i
        while j < len(out) and out[j] in (_SEP_SPACE, _SEP_ANY):
            j += 1
        run = out[i:j]
        if all(x == _SEP_SPACE for x in run):
            parts.append("\\s+")
        elif all(x == _SEP_ANY for x in run):
            parts.append("." * len(run))
        else:
            parts.append("[^" + _NOT_WORD + foreign + "]{" + str(len(run)) + ",}")
        i = j
    return "".join(parts)


def _cls(ch: str) -> str:
    if ch in _ACC:
        return "[" + _ACC[ch] + "]" + _COMB
    return ch + (_COMB if ch.isalpha() else "")


def _split_words(text: str) -> list[str]:
    return re.findall(r"[^\W\d_]+|\d+", re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", text))


def _key(term: str) -> tuple[str, ...]:
    return tuple(stem(w) for w in _split_words(term) if fold(w) not in STOP)


# ------------------------------------------------------------------------------------------ vocabulaire

def _ends_spec(v: Vocabulary, p: str, side: str) -> Optional[list[list[str]]]:
    """Effective domain / range as a list of unions, all of which must hold; None when undeclared or approximate."""
    eff = v.effective(p, side)
    if not eff["declared"] or eff["approximate"]:
        return None
    return [[x] for x in eff["all_of"]] + [list(u) for u in eff["any_of"]]


def vocab(v: Vocabulary, lang: str = "fr") -> dict[str, Any]:
    """Entrées d'autocomplétion : classes, relations, attributs, valeurs connues (individus, ``sh:in``, DataOneOf)."""
    v = v.with_lang(lang)
    items: list[dict[str, Any]] = []
    for kind, coll in (("class", v.classes), ("relation", v.relations), ("attribute", v.attributes)):
        for iri, e in coll.items():
            item: dict[str, Any] = {"kind": kind, "iri": iri, "label": v.label(iri), "terms": v.terms(e)}
            # L97: what the client needs to rank by the classes already typed
            if kind == "class":
                item["up"] = sorted(v.up(iri) - {iri})
            else:
                for key, side in (("dom", "domain"), ("rng", "range")):
                    spec = _ends_spec(v, iri, side) if kind == "relation" or side == "domain" else None
                    if spec is not None:
                        item[key] = spec
            items.append(item)
    for iri, ind in v.individuals.items():
        items.append({"kind": "value", "iri": iri, "label": v.label(iri), "terms": v.terms(ind), "of": ind.get("types", [])[:3]})
    for lit in v.literals:
        items.append({"kind": "value", "value": lit["value"], "label": lit["value"], "terms": [lit["value"]], "property": lit["property"]})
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


def _index(v: Vocabulary) -> dict[tuple[str, ...], list[_Entry]]:
    idx: dict[tuple[str, ...], list[_Entry]] = {}

    def add(term: str, e: _Entry) -> None:
        k = _key(term)
        if k and len(k) <= MAX_NGRAM:
            idx.setdefault(k, []).append(e)

    for kind, coll in (("class", v.classes), ("relation", v.relations), ("attribute", v.attributes)):
        for iri, e in coll.items():
            for t in v.terms(e):
                add(t, _Entry(kind, iri, v.label(iri)))
    for iri, ind in v.individuals.items():
        for t in v.terms(ind):
            add(t, _Entry("value", iri, v.label(iri), types=list(ind.get("types", []))))
    for lit in v.literals:
        add(lit["value"], _Entry("literal", None, lit["value"], prop=lit["property"], value=lit["value"]))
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
        if best is None and t.key not in _NEG and not _number_op(toks, i):   # SEC-L96-04 : « over 1000 » est un opérateur, pas « covers »
            # L96 : « not » n'est jamais rapproché d'un libellé par faute de frappe
            e = _loose(stem(t.text), idx)
            if e is not None:
                best = ([i], [e])
        elif best is not None and not any(es[0].kind == "class" for _, es in found) and all(e.kind != "class" for e in best[1]) \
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


_TYPO = CONSTANTS["typo"]


def osa(a: str, b: str, cap: int = _TYPO["edit_distance_cap"]) -> int:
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
    """Fautes admises : aucune sous 4 lettres, une jusqu'à 6, deux au-delà (`typo.max_typos_by_length` des constantes)."""
    return next(x["max_typos"] for x in reversed(_TYPO["max_typos_by_length"]) if len(word) >= x["min_length"])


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
            elif len(w) >= _TYPO["prefix_min_length"] and kw.startswith(w):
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


def _number_op(toks: list[_Tok], k: int) -> bool:
    """Un opérateur suivi d'un nombre commence au jeton `k` (« over 1000 », « plus de 300 »)."""
    op, size = _num_op(toks, k)
    return op is not None and k + size < len(toks) and toks[k + size].kind == "number"


def _is_integer_prop(v: Vocabulary, p: str) -> bool:
    r = v.attribute_ranges(p)
    return bool(r) and r[0] in {XSD + n for n in ("integer", "int", "long", "short", "byte", "nonNegativeInteger", "positiveInteger",
                                                  "negativeInteger", "nonPositiveInteger", "unsignedInt", "unsignedLong")}


# L71 : chaque note a un code stable (snake_case), des paramètres typés et un texte localisé dérivé du code ; contrat :
# qgi/contracts/analysis.schema.json ($defs/note). Le texte garde exactement la forme d'avant L71 (écrans actuels).
NOTE_CODES = {
    "no_class": {}, "class_unlinked": {"label": "string"}, "strict_bound_inclusive": {"label": "string"},
    "sentence_truncated": {"max_tokens": "integer"}, "property_unattached": {"label": "string"},
    "number_without_attribute": {"number": "string"}, "and_read_as_or": {}, "backslash_u_replaced": {},
    "ignored_characters": {"characters": "string"}, "result_widened": {"terms": "string[]"},
    "value_not_searchable": {"value": "string"}, "analysis_error": {"message": "string"},
    "individual_resolved": {"text": "string", "label": "string"}, "ambiguous_individual": {"text": "string", "count": "integer"},
}
MSG = {
    "fr": {"no_class": "Pas encore de classe reconnue : tapez un nom de classe (ex. « livres »).",
           "class_unlinked": "Pas de chemin trouvé vers « {label} » : terme ignoré.",
           "strict_bound_inclusive": "« {label} » : borne stricte traitée comme incluse (≥ ou ≤).",
           "sentence_truncated": "Phrase trop longue : seuls les {max_tokens} premiers mots sont analysés.",
           "property_unattached": "« {label} » ne s'applique à aucune classe citée.",
           "number_without_attribute": "Nombre « {number} » sans attribut devant : ignoré.",
           "and_read_as_or": "« et » entre deux valeurs compris comme « l'une ou l'autre ».",
           "backslash_u_replaced": "Antislash devant « u » remplacé par une espace (séquence non portable).",
           "ignored_characters": "Caractères non pris en compte : {characters}",
           "result_widened": "Non pris en compte : {terms}. Le résultat peut être plus large que la question.",
           "value_not_searchable": "Valeur « {value} » sans lettre ni chiffre cherchable : non prise en compte.",
           "analysis_error": "{message}",
           "individual_resolved": "« {text} » reconnu comme individu : {label}.",
           "ambiguous_individual": "« {text} » désigne {count} individus de la classe : choisissez-en un (repli sur la recherche par texte)."},
    "en": {"no_class": "No class recognised yet: type a class name (e.g. “books”).",
           "class_unlinked": "No path found to “{label}”: term ignored.",
           "strict_bound_inclusive": "“{label}”: strict bound treated as inclusive (≥ or ≤).",
           "sentence_truncated": "Sentence too long: only the first {max_tokens} words are analysed.",
           "property_unattached": "“{label}” does not apply to any class mentioned.",
           "number_without_attribute": "Number “{number}” without an attribute before it: ignored.",
           "and_read_as_or": "“and” between two values read as “either one”.",
           "backslash_u_replaced": "Backslash before “u” replaced by a space (non-portable sequence).",
           "ignored_characters": "Characters not taken into account: {characters}",
           "result_widened": "Not taken into account: {terms}. The result may be wider than the question.",
           "value_not_searchable": "Value “{value}” has no searchable letter or digit: not taken into account.",
           "analysis_error": "{message}",
           "individual_resolved": "“{text}” recognised as an individual: {label}.",
           "ambiguous_individual": "“{text}” matches {count} individuals of the class: pick one (falling back to text search)."},
}


def note_text(code: str, params: dict[str, Any], lang: str = "fr") -> str:
    """Texte localisé d'une note, dérivé de son code (les listes sont jointes par « , »)."""
    tpl = MSG["en" if lang == "en" else "fr"][code]
    return tpl.format(**{k: ", ".join(v) if isinstance(v, list) else v for k, v in params.items()})


def utf16_offsets(text: str) -> list[int]:
    """Position UTF-16 (comme les chaînes JavaScript) de chaque point de code de `text`, plus la fin : off[i] = unités UTF-16
    avant le i-ème point de code."""
    off = [0]
    for ch in text:
        off.append(off[-1] + (2 if ord(ch) > 0xFFFF else 1))
    return off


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
        self.mixed: dict[str, Cond] = {}   # L87 : variable -> groupe racine des valeurs mixtes (individus connus OU texte des inconnues)
        self.alts: list[tuple[QFilter, list[str], bool]] = []   # L69 : filtre « l'une des valeurs » -> (valeurs tapées, exact)
        self.msg_lang = "fr"
        self.wanted: list[dict[str, Any]] = []     # L75 : {class, terms} dont des individus chargés lèveraient un repli REGEX
        self.choices: list[dict[str, Any]] = []    # L75 : ambiguïtés {text, key, class, candidates[{iri, label}]} (jamais devinées)
        self.notes_detail: list[dict[str, Any]] = []   # L71 : {code, params, text} ; `notes` garde les textes (écrans actuels)

    def note(self, code: str, **params: Any) -> None:
        text = note_text(code, params, self.msg_lang)
        self.notes_detail.append({"code": code, "params": params, "text": text})
        self.notes.append(text)

    def to_json(self) -> dict[str, Any]:
        off = utf16_offsets(self.text)
        return {
            "tokens": [{"start": t.start, "end": t.end, "start_utf16": off[t.start], "end_utf16": off[t.end], "text": t.text,
                        "role": t.role, "use": t.use, "iri": t.iri, "label": t.label} for t in self.tokens],
            "guided": self.guided.model_dump(mode="json") if self.guided else None,
            "sparql": self.sparql, "unmatched": self.unmatched, "notes": self.notes, "notes_detail": self.notes_detail,
            "widened": self.widened or bool(self.unmatched),
            "guided_tree": (lambda g: g.model_dump(mode="json") if g else None)(logic_tree(self.guided, self.alts)),
            "individual_requests": self.wanted, "individual_choices": self.choices,
        }


def parse(text: str, vocab: Vocabulary, lang: str = "fr", msg_lang: str = "fr", limit: int = LIVE_LIMIT,
          picks: Optional[dict[str, str]] = None) -> Analysis:
    """Analyse déterministe de `text` sur le seul vocabulaire `vocab` (L71). `lang` : langue des libellés ; `msg_lang` : langue
    des textes de notes. Positions des jetons : points de code (`start`, `end`) et unités UTF-16 (`start_utf16`, `end_utf16`) du
    texte normalisé NFC et tronqué à MAX_TEXT. L75 : `picks` (clé de repli du mot -> IRI) tranche une ambiguïté d'individus ; les
    individus chargés à la demande sont ceux de `vocab.loaded` (voir ``individuals``)."""
    M = MSG["en" if msg_lang == "en" else "fr"]
    a = Analysis()
    a.msg_lang = "en" if msg_lang == "en" else "fr"
    sg = vocab.with_lang(lang)
    onto = sg
    text = unicodedata.normalize("NFC", text[:MAX_TEXT])
    if re.search(r"\\[uU]", text):  # R5 : rdflib relit \uXXXX même échappé ; l'antislash devant u/U devient une espace
        text = re.sub(r"\\(?=[uU])", " ", text)
        a.note("backslash_u_replaced")
    toks = tokenize(text)
    a.text = text
    covered = "".join(text[t.start:t.end] for t in toks)
    ignored = [ch for ch in text if not ch.isspace() and ch not in covered and ch not in "?!.,;:'’\"«»()-/|"]
    if ignored:
        a.note("ignored_characters", characters="".join(dict.fromkeys(ignored))[:12])
        a.widened = True
    if len(toks) > MAX_TOKENS:
        toks = toks[:MAX_TOKENS]
        a.note("sentence_truncated", max_tokens=MAX_TOKENS)
    a.tokens = toks
    idx = _index(sg)
    for g, (pos, alts) in enumerate(_full_labels(toks, _match(toks, idx), sg)):
        e = alts[0]
        for p in pos:
            t = toks[p]
            t.role, t.iri, t.label, t.entry, t.group, t.alts = ("value" if e.kind == "literal" else e.kind), e.iri, e.label, e, g, alts
    for t in toks:
        if not t.role:
            t.role = {"number": "number", "op": "operator", "quoted": "text", "sep": "stop"}.get(t.kind, "stop" if t.key in STOP or t.key in _NEG else "unknown")
    _values_by_range(a, toks, sg)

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
                dom = [d for d in onto.attributes[e.iri]["domain"] if d in onto.classes]  # type: ignore[union-attr,index]
                if dom:
                    root_c = dom[0]
                    break
            if e.kind == "value" and e.types:  # type: ignore[union-attr]
                root_c = e.types[0]  # type: ignore[union-attr]
                break
            if e.kind == "relation":  # « made by X » sans classe : domaine de la relation (R7 : homonyme au libellé tapé d'abord)
                e = _surface_choice(toks, i, [x for x in toks[i].alts if x.kind == "relation"], onto) or e
                toks[i].entry, toks[i].iri, toks[i].label = e, e.iri, e.label
                dom = [d for d in onto.relations[e.iri]["domain"] if d in onto.classes]  # type: ignore[union-attr,index]
                if dom:
                    root_c = dom[0]
                    break
    if root_c is None:
        a.note("no_class")
        _extend_labels(toks, sg)
        _finish(a, toks, M)
        return a
    root = Root(var=nl._var_for(root_c, taken), class_iri=root_c)
    placed.append((root.var, root_c))
    graph = nl._Graph(sg)

    def closed(v: Optional[str]) -> bool:
        """SEC-L96-01 : `v` est dans une négation qui a déjà sa valeur (« not made by renault … »). La suite de la phrase porte sur ce
        qui est cherché, jamais sur l'intérieur de cette négation : un critère de plus y élargirait le résultat sans le dire."""
        by_to = {s.to_var: s for s in steps}
        top: Optional[Step] = None
        while v in by_to:
            top = by_to[v] if by_to[v].negated else top
            v = by_to[v].from_var
        if top is None:
            return False
        inside = {top.to_var}
        for s in steps:   # les pas sont dans l'ordre : un pas part toujours d'une variable déjà placée
            if s.from_var in inside:
                inside.add(s.to_var)
        return any(f.var in inside for f in filters) or any(x in inside for x in a.mixed)

    def open_placed() -> list[tuple[str, Optional[str]]]:
        return [(v, c) for v, c in placed if not closed(v)]

    def var_for_class(c: str) -> Optional[str]:
        return next((v for v, cc in reversed(open_placed()) if cc and (cc == c or cc in sg.down(c) or c in sg.down(cc))), None)

    def attach(c: str, neg: bool = False) -> Optional[str]:
        """Variable de la classe `c`, ajoutée par le plus court chemin si besoin."""
        v = var_for_class(c)
        if v and not (neg and negated_var(v)):   # « sans marque sans … » : une négation de plus part du dehors, jamais d'une autre négation
            return v
        here = [(x, cc) for x, cc in open_placed() if not (neg and negated_var(x))]
        path = nl._shortest(graph, sg, [cc for _, cc in here if cc], c)
        if path is None:  # relation portée par une super-classe (« owning electric vehicles » : owns -> Vehicle) : chemin puis typage
            for sup in sorted(sg.up(c) - {c}):
                path = nl._shortest(graph, sg, [cc for _, cc in here if cc], sup)
                if path is not None:
                    path = (path[0], [*path[1][:-1], (path[1][-1][0], c, path[1][-1][2])])
                    break
        if path is None:
            return None
        start_c, hops = path
        cur = next(v for v, cc in here if cc == start_c)
        for k, (prop, to_c, inv) in enumerate(hops):
            nv = nl._var_for(to_c, taken)
            steps.append(Step(from_var=cur, property_iri=prop, inverse=inv, to_var=nv, to_class_iri=to_c, negated=neg and k == len(hops) - 1))
            placed.append((nv, to_c))
            cur = nv
        return cur

    def placed_class(v: str) -> Optional[str]:
        return next((c for vv, c in placed if vv == v), None)

    def var_for_prop(p: str) -> Optional[str]:
        for v, c in reversed(open_placed()):
            if c and sg.applies(p, c, "out") is not False:
                return v
        return None

    def negated_var(v: Optional[str]) -> bool:
        """`v` est à l'intérieur d'une négation (pas nié, ou pas qui en part) : une négation de plus l'inverserait."""
        by_to = {s.to_var: s for s in steps}
        while v in by_to:
            if by_to[v].negated:
                return True
            v = by_to[v].from_var
        return False

    def use_neg(*idx_: Optional[int]) -> None:
        for x in idx_:
            if x is not None:
                toks[x].role, toks[x].use = "operator", "filter"

    def negate_from(n0: int, *idx_: Optional[int]) -> None:
        """L96 : les critères ajoutés depuis `n0` sont niés (« mileage not over 1000 », « registration not "AB" »)."""
        if len(filters) > n0:
            for f_ in filters[n0:]:
                f_.negate = True
            use_neg(*idx_)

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
        ni = _neg_before(toks, i)
        n0 = len(filters)
        if e.kind == "class":
            if t.use == "root":
                v = root.var
            else:
                n_steps = len(steps)
                v = attach(e.iri, ni is not None)  # type: ignore[arg-type]
                if len(steps) > n_steps:   # sinon la classe est déjà citée : la négation n'a rien nié, elle reste « non prise en compte »
                    use_neg(ni)
            nxt_i = last + 1
            if v and nxt_i < len(toks) and (toks[nxt_i].role == "unknown" or toks[nxt_i].kind == "quoted"):
                # valeurs collées au nom de classe : cherchées dans son nom (« brand Toyota » ; « modèles de Toyota » reste non compris)
                groups, conn_and, last_used = _value_groups(toks, g, skip_stop=False)
                nx = last_used + 1 + int(last_used + 1 < len(toks) and toks[last_used + 1].key in _CONN_OR | _CONN_AND)
                if groups and not (last_used + 1 >= len(toks) or toks[last_used + 1].kind == "sep"
                                   or (nx < len(toks) and toks[nx].kind == "word" and toks[nx].key in _NEG)):   # « sans marque renault sans … »
                    groups = []   # « customers owning … », « véhicules mis en … » : un verbe, pas une valeur
                if groups:
                    texts = [_group_value(toks, gr)[1] for gr in groups]
                    if not _individual_filter(a, sg, filters, toks, groups, last_used, v, e.iri, texts, picks, nl._name_prop(sg, e.iri)):  # type: ignore[arg-type]
                        _text_filter(a, M, filters, toks, groups, last_used, v, nl._name_prop(sg, e.iri), texts, onto=sg)  # type: ignore[arg-type]
                    if ni is not None and toks[ni].use is None:   # classe déjà citée : c'est sa valeur qui est niée
                        negate_from(n0, ni)
                        if len(filters) == n0 and v in a.mixed:   # SEC-L96-02 : valeurs connues et inconnues, en groupe OU
                            a.mixed[v].items[-1].negate = True
                            use_neg(ni)
                    if conn_and and len(groups) > 1:
                        a.note("and_read_as_or")
                    while k + 1 < len(heads) and heads[k + 1] <= last_used:
                        k += 1
            if t.use == "root":
                k += 1
                continue
            mark(g, "step" if v else "unlinked")
            if not v:
                a.note("class_unlinked", label=e.label)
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
                    dom = [d for d in onto.relations[alt.iri]["domain"] if d in onto.classes]  # type: ignore[index]
                    if not dom:
                        continue
                    if var_for_class(dom[0]):
                        n_hops = 0
                    else:
                        pth = nl._shortest(graph, sg, [cc for _, cc in open_placed() if cc], dom[0])
                        n_hops = len(pth[1]) if pth else None
                    if n_hops is not None and (best_len is None or n_hops < best_len):
                        pick, best_len = alt, n_hops
                if pick is not None:
                    attach([d for d in onto.relations[pick.iri]["domain"] if d in onto.classes][0])  # type: ignore[index]
            if pick is None:
                pick = next((alt for alt in rels if any(c and sg.applies(alt.iri, c, "out") is None for _, c in placed)), None)  # type: ignore[arg-type]
            if pick is None:
                # R7 : aucune classe citée ne porte la relation : homonyme au libellé tapé, rattaché par son domaine
                pick = _surface_choice(toks, i, rels, onto) or e
                dom = [d for d in onto.relations[pick.iri]["domain"] if d in onto.classes]  # type: ignore[index]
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
            groups, conn_and, last_used = _value_groups(toks, g)
            # L96 : « not made by X », « sans … X » ; « made by not X » se lit pareil. Deux négations s'annulent.
            nj = _neg_between(toks, last + 1, groups[0][0]) if groups else None
            here = open_placed()
            carried = any(c and sg.applies(e.iri, c, "out") is not False for _, c in here)  # type: ignore[arg-type]
            if not carried and len(here) < len(placed):   # SEC-L96-01 : seule une négation fermée la porte : nouveau chemin depuis le dehors
                dom = [d for d in onto.relations[e.iri]["domain"] if d in onto.classes]  # type: ignore[index]
                carried = bool(dom and attach(dom[0]))
                here = open_placed()
            for v, c in reversed(here):
                if c and sg.applies(e.iri, c, "out") is not False:  # type: ignore[arg-type]
                    src = v
                    break
                # avec une négation, pas de lien à rebours (« made by renault not made by toyota ») si une classe citée porte la relation
                if c and sg.applies(e.iri, c, "in") is True and not (carried and (ni is not None or nj is not None or negated_var(v))):  # type: ignore[arg-type]
                    src, inv = v, True
                    break
            if src is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
                a.note("property_unattached", label=e.label)
            else:
                if target_c is None:  # portée déclarée et unique : classe de l'autre extrémité
                    tg = sg.target_classes(e.iri, placed_class(src), inverse=inv)  # type: ignore[arg-type]
                    direct = [x["iri"] for x in tg["targets"] if x.get("direct")] or [x["iri"] for x in tg["targets"]]
                    target_c = direct[0] if tg["restricted"] and direct else None
                nv = nl._var_for(target_c or e.iri, taken)  # type: ignore[arg-type]
                steps.append(Step(from_var=src, property_iri=e.iri, inverse=inv, to_var=nv, to_class_iri=target_c, negated=False))  # type: ignore[arg-type]
                placed.append((nv, target_c))
                mark(g, "step")
                if ni is not None or nj is not None:
                    steps[-1].negated = (ni is None) != (nj is None)
                    use_neg(ni, nj)
                if groups:
                    # valeurs après la relation (« made by Renault, Toyota or Fiat ») : l'une des valeurs (D-L68-01)
                    vals = [_group_value(toks, gr) for gr in groups]
                    if all(iri for iri, _ in vals):
                        filters.append(QFilter(var=nv, kind="in_values", values=[iri for iri, _ in vals], is_iri=True))
                        _mark_values(toks, groups, last_used)
                    elif _individual_filter(a, sg, filters, toks, groups, last_used, nv, target_c, [txt for _, txt in vals], picks,
                                            nl._name_prop(sg, target_c) if target_c else RDFS + "label"):
                        pass   # L75 : valeurs reconnues comme individus de la portée (VALUES) ; L87 : mixte = connues exactes OU inconnues en texte
                    else:
                        prop = nl._name_prop(sg, target_c) if target_c else RDFS + "label"
                        _text_filter(a, M, filters, toks, groups, last_used, nv, prop, [txt for _, txt in vals], onto=sg)
                    if steps[-1].negated and (any(len(txt) > MAX_LOGIC_VALUE for _, txt in vals) or not (len(filters) > n0 or nv in a.mixed)):
                        # SEC-L96-03 : valeur incherchable ou tronquée. La nier exclurait bien plus que demandé : lien retiré, tout est signalé
                        steps.pop()
                        placed.pop()
                        del filters[n0:]
                        a.mixed.pop(nv, None)
                        for x in (ni, nj, *(y for gr in groups for y in gr)):
                            if x is not None:
                                toks[x].role, toks[x].use = "unknown", None
                        mark(g, "unlinked")
                        a.widened = True
                    if conn_and and len(groups) > 1:
                        a.note("and_read_as_or")
                    while k + 1 < len(heads) and heads[k + 1] <= last_used:
                        k += 1
                elif ne is not None and ne.kind == "class":
                    mark(toks[nxt].group, "step")  # type: ignore[index]
                    k += 1
        elif e.kind == "attribute":
            p = e.iri
            v = var_for_prop(p)  # type: ignore[arg-type]
            if v is None:
                dom = [d for d in onto.attributes[p]["domain"] if d in onto.classes]  # type: ignore[index]
                v = attach(dom[0]) if dom else None
            if v is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
                a.note("property_unattached", label=e.label)
                k += 1
                continue
            j = last + 1
            nk = None   # négation entre l'attribut et sa valeur (« mileage not over 1000 »)
            while j < len(toks) and toks[j].kind == "word" and toks[j].key in STOP | _NEG and _num_op(toks, j)[0] is None:
                nk = j if toks[j].key in _NEG else nk
                j += 1
            op, size = _num_op(toks, j)
            vk = sg.attribute_kind(p)  # type: ignore[arg-type]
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
                    ni = _neg_before(toks, min([b, *used])) if ni is None else ni   # « not over 1000 mileage »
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
                            a.note("strict_bound_inclusive", label=e.label)
                    f = _range(p, vk, lo, hi)
            elif nj < len(toks) and toks[nj].kind == "quoted" and toks[nj].key:
                # R4/R8 : textes entre guillemets (un ou plusieurs, « or » entre eux) : même repli que les mots nus ; « = » : valeur entière
                groups, conn_and, last_used = _value_groups(toks, g, start=nj)
                _text_filter(a, M, filters, toks, groups, last_used, v, p, [_group_value(toks, gr)[1] for gr in groups], exact=op == "eq", onto=sg)
                if (ni is None) != (nk is None):
                    negate_from(n0, ni, nk)
                if conn_and and len(groups) > 1:
                    a.note("and_read_as_or")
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
                if (ni is None) != (nk is None):
                    negate_from(n0, ni, nk)
                mark(g, "filter")
                for x in used:
                    if toks[x].role == "unknown":  # mot d'un opérateur (« supérieure à »)
                        toks[x].role = "operator"
                    if toks[x].role in ("number", "operator", "text", "stop"):
                        toks[x].use = "filter"
                        consumed.add(x)
            elif vk == "text" and _value_groups(toks, g)[0]:
                groups, conn_and, last_used = _value_groups(toks, g)
                _text_filter(a, M, filters, toks, groups, last_used, v, p, [_group_value(toks, gr)[1] for gr in groups], onto=sg)
                if (ni is None) != (nk is None):
                    negate_from(n0, ni, nk)
                mark(g, "filter")
                if conn_and and len(groups) > 1:
                    a.note("and_read_as_or")
                while k + 1 < len(heads) and heads[k + 1] <= last_used:
                    k += 1
            else:
                select.append(SelectItem(var=v, property_iri=p))
                mark(g, "column")
        elif e.kind == "value" and e.iri:
            c = e.types[0] if e.types else None
            n_steps = len(steps)
            joined = prev_value_end >= 0 and any(toks[x].key in _CONN_OR | _CONN_AND for x in range(prev_value_end + 1, i))
            v = None
            if c and joined:   # « without diesel or electric » : la même négation, encore ouverte à ses autres valeurs
                v = next((f.var for f in reversed(filters) if f.kind == "in_values" and f.is_iri and f.property_iri is None
                          and any(vv == f.var and cc and (cc == c or cc in sg.down(c) or c in sg.down(cc)) for vv, cc in placed)), None)
            v = v or (attach(c, ni is not None) if c else None)
            if v is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
            else:
                inside = negated_var(v)   # la négation porte déjà sur le lien (« without diesel ») : la valeur reste positive
                want_neg = ni is not None and not inside
                if ni is not None and (want_neg or len(steps) > n_steps):
                    use_neg(ni)
                same = next((f for f in filters if f.var == v and f.kind == "in_values" and f.is_iri and f.property_iri is None
                             and (f.negate == want_neg or (f.negate and joined))), None)
                if same is not None:  # deux valeurs connues de la même classe (« diesel or electric ») : l'une ou l'autre
                    same.values.append(e.iri)
                    if i > 0 and any(toks[x].key in _CONN_AND for x in range(prev_value_end + 1, i)):
                        a.note("and_read_as_or")
                    for x in range(prev_value_end + 1, i):
                        if toks[x].key in _CONN_OR | _CONN_AND:
                            toks[x].role, toks[x].use = "operator", "filter"
                else:
                    filters.append(QFilter(var=v, kind="in_values", values=[e.iri], is_iri=True, negate=want_neg))
                prev_value_end = max(j for j, x in enumerate(toks) if x.group == g)
                mark(g, "filter")
        elif e.kind == "literal":
            pv = var_for_prop(e.prop)  # type: ignore[arg-type]
            if pv is None:
                mark(g, "unlinked")
                a.unmatched.append(t.text)
            else:
                filters.append(QFilter(var=pv, kind="equals", property_iri=e.prop, value=e.value))
                if ni is not None:
                    negate_from(n0, ni)
                mark(g, "filter")
        k += 1

    # textes entre guillemets restants : recherche dans le nom de la dernière classe citée
    for i, t in enumerate(toks):
        if t.kind == "quoted" and t.use is None and t.key:
            here = open_placed()
            v, c = here[-1] if here[-1][1] else here[0]
            prop = nl._name_prop(sg, c) if c else RDFS + "label"
            exact = i > 0 and toks[i - 1].kind == "op" and toks[i - 1].key == "="   # « brand = "Renault" » : valeur entière
            key = _clip_value(a, t.key, exact)   # L89 : bornée dès l'analyse (SEC-L87-04)
            pat = accent_regex(key) if key is not None else ""
            if key is None:
                pass   # « égal à » d'une valeur trop longue : refusée, note déjà posée
            elif pat:
                filters.append(_text_value_filter(sg, v, prop, key, pat, exact))
                t.use = "filter"
                ni = _neg_before(toks, i - 1 if exact else i)
                if ni is not None:
                    negate_from(len(filters) - 1, ni)
                if exact:
                    toks[i - 1].use = "filter"
            else:
                a.note("value_not_searchable", value=t.key[:30])
                a.widened = True
    for t in toks:
        if t.kind == "number" and t.use is None:
            a.note("number_without_attribute", number=t.text)
    steps, filters, inner = _nest_negations(steps, filters, a.mixed, a.alts)
    if select:
        inner |= {s.to_var for s in steps if s.negated}   # rien de nié ne peut être une colonne
        select = [SelectItem(var=v) for v, _ in placed if v not in inner] + [s for s in select if s.var not in inner]
    a.guided = GuidedQuery(root=root, steps=steps, filters=filters, select=select, limit=limit, logic=a.mixed)
    a.sparql = to_sparql(a.guided, sg, sg.prefixes)
    _extend_labels(toks, sg)
    _finish(a, toks, M)
    return a


def _neg_before(toks: list[_Tok], i: int) -> Optional[int]:
    """L96 : mot de négation libre qui précède le jeton `i`, mots vides tolérés entre les deux (« ne sont PAS fabriqués », « NOT the »,
    « n'ont PAS de moteur ») ; une conjonction, un séparateur ou un mot compris arrête la recherche."""
    j = i - 1
    while j >= 0 and toks[j].kind == "word" and toks[j].entry is None and toks[j].use is None:
        if toks[j].key in _NEG:
            return j
        if toks[j].key not in STOP or toks[j].key in _CONN_OR | _CONN_AND:
            return None
        j -= 1
    return None


def _neg_between(toks: list[_Tok], start: int, end: int) -> Optional[int]:
    return next((x for x in range(start, end) if toks[x].kind == "word" and toks[x].entry is None and toks[x].key in _NEG), None)


def _nest_negations(steps: list[Step], filters: list[QFilter], mixed: dict[str, Cond], alts: list) -> tuple[list[Step], list[QFilter], set[str]]:
    """L96 : un pas nié dont l'extrémité porte des critères ou d'autres pas (« not made by renault ») devient une condition liée niée
    de l'arbre logique (L69) : NOT EXISTS { le lien, ses critères }. Un filtre sur une variable niée n'a pas de sens hors de ce bloc.
    Un pas nié sans critère reste linéaire. Renvoie les pas et filtres restants et les variables passées dans une condition."""
    inner: set[str] = set()

    def children(v: str) -> list[Step]:
        return [s for s in steps if s.from_var == v]

    def cond(s: Step) -> Cond:
        inner.add(s.to_var)
        items: list[Cond] = []
        for f in filters:
            if f.var != s.to_var:
                continue
            tx = next(((t, ex) for x, t, ex in alts if x is f), None)
            if tx and len(tx[0]) > 1:   # valeurs en texte : un OU lisible, comme `logic_tree`
                items.append(Cond(type="group", negate=f.negate, ops=["or"] * (len(tx[0]) - 1), items=[
                    Cond(type="filter", filter=QFilter(var=f.var, kind="equals" if tx[1] else "text_contains", property_iri=f.property_iri,
                                                       value=t, fold=True)) for t in tx[0]]))
            else:
                items.append(Cond(type="filter", filter=f.model_copy(update={"as_values": False})))
        grp = mixed.pop(s.to_var, None)
        if grp is not None:
            items += grp.items
        items += [cond(c) for c in children(s.to_var)]
        path = [PathHop(property_iri=s.property_iri, inverse=s.inverse, to_class_iri=s.to_class_iri)]
        where: Optional[Cond] = None
        if len(items) == 1 and items[0].type == "related" and not items[0].negate and len(items[0].path) < MAX_PATH_HOPS:
            path, where = path + items[0].path, items[0].where
        elif len(items) == 1 and items[0].type == "group":
            where = items[0]
        elif items:
            where = Cond(type="group", ops=["and"] * (len(items) - 1), items=items)
        return Cond(type="related", negate=s.negated, path=path, where=where)

    busy = {f.var for f in filters} | set(mixed) | {s.from_var for s in steps}
    for s in [s for s in steps if s.negated and s.to_var in busy]:
        if s.to_var in inner:
            continue
        c = cond(s)
        grp = mixed.setdefault(s.from_var, Cond(type="group"))
        grp.items.append(c)
        grp.ops = ["and"] * (len(grp.items) - 1)
    return [s for s in steps if s.to_var not in inner], [f for f in filters if f.var not in inner], inner


def _full_labels(toks: list[_Tok], found: list[tuple[list[int], list[_Entry]]], v: Vocabulary) -> list[tuple[list[int], list[_Entry]]]:
    """L96 (D-L95-02, réponse de Jerem) : « part of » tapé en entier est la relation « part of » du graphe, pas la classe « Part » suivie
    d'un mot perdu. Seulement si une classe déjà citée porte la relation et si la classe qui suit, s'il y en a une, est dans sa portée."""
    out = list(found)
    for m, (pos, es) in enumerate(found):
        if es[0].kind != "class":
            continue
        before = [x[0].iri for _, x in out[:m] if x[0].kind == "class"]
        nxt = found[m + 1] if m + 1 < len(found) else None
        for e in es:
            if e.kind != "relation" or not any(v.applies(e.iri, c, "out") is True for c in before):  # type: ignore[arg-type]
                continue
            if not _typed_in_full(toks, pos, v.relations[e.iri], v):  # type: ignore[index]
                continue
            if nxt and nxt[1][0].kind == "class" and v.applies(e.iri, nxt[1][0].iri, "in") is False:  # type: ignore[arg-type]
                continue
            out[m] = (pos, [e, *[x for x in es if x is not e]])
            break
    return out


def _typed_in_full(toks: list[_Tok], pos: list[int], ent: dict[str, Any], v: Vocabulary) -> bool:
    """Un terme de `ent`, mots vides compris, est écrit en entier autour des jetons `pos` (et compte plus de mots qu'eux)."""
    run = [stem(toks[x].text) for x in pos]
    for term in v.terms(ent):
        sw = [stem(w) for w in _split_words(term)]
        for p in range(0, len(sw) - len(run) + 1):
            lo, hi = pos[0] - p, pos[0] - p + len(sw)
            if len(sw) > len(run) and lo >= 0 and hi <= len(toks) and all(
                    toks[x].kind == "word" and stem(toks[x].text) == w and (x in pos or toks[x].key in STOP) for x, w in zip(range(lo, hi), sw)):
                return True
    return False


def _values_by_range(a: "Analysis", toks: list[_Tok], v: Vocabulary) -> None:
    """L96 (D-L86-01 B) : après une relation, un mot qui est à la fois une classe et un individu est lu selon la portée de la relation :
    « made by engine » cherche la marque « Engine » puisque la relation attend une marque. La classe reste choisie si elle est dans la
    portée, ou si aucun individu de ce nom n'existe. Individus pas encore chargés : demandés (`a.wanted`), classe en attendant."""
    for i, t in enumerate(toks):
        if t.entry is None or t.entry.kind != "relation" or (i and toks[i - 1].group == t.group):
            continue
        rels = _surface_rank(toks, i, [x for x in t.alts if x.kind == "relation"], v)
        tg = v.target_classes((rels[0] if rels else t.entry).iri, None)
        direct = [x["iri"] for x in tg["targets"] if x.get("direct")] or [x["iri"] for x in tg["targets"]]
        if not tg["restricted"] or not direct:
            continue
        j = max(x for x, y in enumerate(toks) if y.group == t.group) + 1
        first = True
        while j < len(toks):
            x = toks[j]
            if x.key in _CONN_OR | _CONN_AND or (first and x.role == "stop"):
                j += 1
                continue
            first = False
            if x.role == "unknown" or (x.entry is not None and x.entry.kind == "value"):
                j += 1
                continue
            if x.entry is None or x.entry.kind != "class" or any(x.iri == d or x.iri in v.down(d) or d in v.down(x.iri) for d in direct):  # type: ignore[arg-type]
                break
            end = max(y for y, z in enumerate(toks) if z.group == x.group) + 1
            while end < len(toks) and toks[end].role == "unknown":
                end += 1
            known = next((z for z in x.alts if z.kind == "value" and z.iri and any(c in v.down(d) for c in z.types for d in direct)), None)
            if known is not None:
                g = x.group
                for y in toks:
                    if y.group == g:
                        y.role, y.iri, y.label, y.entry = "value", known.iri, known.label, known
                j = end
                continue
            if any(toks[y].key in STOP for y in range(j, end)):
                break
            text = " ".join(toks[y].text for y in range(j, end))
            if not v.individual_candidates(direct[0], text):
                entry, k = v.loaded.get(direct[0]), individual_key(text)
                if k and (entry is None or (not entry.get("complete") and k not in entry.get("looked_up", []))):
                    _want(a, direct[0], [text])
                break
            for y in range(j, end):
                toks[y].role, toks[y].iri, toks[y].label, toks[y].entry, toks[y].group, toks[y].alts = "unknown", None, None, None, -1, []
            j = end


def default_free_sparql(v: Optional[Vocabulary], limit: int = 10) -> str:
    """L71 (défaut L70) : requête SPARQL libre proposée par défaut, sans classe codée en dur : la première classe du vocabulaire
    (ordre du document), sinon une requête neutre. IRI compactée par les préfixes du vocabulaire, sinon écrite entière."""
    from .guided import _Terms, default_prefixes
    first = next(iter(v.classes), None) if v is not None else None
    if first is None:
        return f"SELECT ?s ?p ?o WHERE {{\n  ?s ?p ?o .\n}} LIMIT {limit}\n"
    t = _Terms(default_prefixes(v))
    cls = t.iri(first)
    return t.header() + f"SELECT ?s ?p ?o WHERE {{\n  ?s a {cls} .\n  ?s ?p ?o .\n}} LIMIT {limit}\n"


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


def _surface_rank(toks: list[_Tok], i: int, cands: list, onto: Vocabulary) -> list:
    """Homonymes rangés par proximité du libellé au mot tapé (distance d'édition au mot de libellé le plus proche) ; les plus proches
    seulement (« fabriqués » : « fabriqué par » et « fabriquée par » à égalité ; « made » : « made by », pas « réalisé à »)."""
    if len(cands) < 2:
        return cands
    w = fold(toks[i].text)

    def dist(e: _Entry) -> int:
        ent = onto.relations.get(e.iri) or onto.attributes.get(e.iri)
        words = [x for lab in [*(ent["labels"].values() if ent else []), local_name(e.iri or "")] for x in re.split(r"[^a-z0-9]+", fold(re.sub(r"([a-z])([A-Z])", r"\1 \2", lab))) if x]
        return min((osa(w, x, 3) for x in words), default=4)
    d = {id(e): dist(e) for e in cands}
    best = min(d.values())
    return [e for e in cands if d[id(e)] == best]


def _surface_choice(toks: list[_Tok], i: int, cands: list, onto: Vocabulary) -> Optional[_Entry]:
    """Parmi des homonymes (« made by » / « manufactured by » ramenés à « made »), celui dont un libellé contient le mot tapé."""
    w = fold(toks[i].text)
    for e in cands:
        ent = onto.relations.get(e.iri) or onto.attributes.get(e.iri)
        labels = [*(ent["labels"].values() if ent else []), local_name(e.iri)] if e.iri else []
        if any(w in re.split(r"[^a-z0-9]+", fold(x)) for x in labels):
            return e
    return None


def _text_value_filter(onto: Optional[Vocabulary], var: str, prop: str, text: str, pat: str, exact: bool) -> QFilter:
    """L86 : filtre d'UNE valeur de texte. « contient » (ou « égal à » si `exact`) avec repli de casse et d'accents (`fold`) et le texte
    tapé : l'éditeur guidé l'affiche tel quel, et ``guided._folded`` en tire le MÊME REGEX (même motif `accent_regex`, même drapeau)
    que l'ancien filtre `regex`. Si la propriété n'est pas textuelle (``guided._textish``), ``_folded`` ne s'appliquerait pas et la
    requête changerait : on garde alors le filtre `regex` d'avant, inchangé."""
    cand = QFilter(var=var, kind="equals" if exact else "text_contains", property_iri=prop, value=text, fold=True)
    if onto is not None and _textish(cand, [text], onto):
        return cand
    return QFilter(var=var, kind="regex", property_iri=prop, value=f"^{pat}$" if exact else pat)


def _clip_value(a: "Analysis", tx: str, exact: bool = False) -> Optional[str]:
    """L89 (SEC-L87-04, D-L89-04) : même borne que `validate_structure` (`MAX_LOGIC_VALUE`) dès l'analyse, pour que « Reprendre en phrase
    guidée » ne reconstruise jamais un critère que l'arbre refuse. « contient » : tronqué (le résultat ne peut qu'être plus large : note
    `result_widened` + `widened`) ; « égal à » : None (une valeur tronquée changerait le sens), jamais d'erreur."""
    if len(tx) <= MAX_LOGIC_VALUE:
        return tx
    terms = [tx[:30]]
    if not any(n["code"] == "result_widened" and n["params"].get("terms") == terms for n in a.notes_detail):
        a.note("result_widened", terms=terms)
    a.widened = True
    return None if exact else tx[:MAX_LOGIC_VALUE]


def _text_filter(a: "Analysis", M: dict, filters: list, toks: list[_Tok], groups: list[list[int]], last: int, var: str, prop: str,
                 texts: list[str], exact: bool = False, onto: Optional[Vocabulary] = None) -> None:
    """Un seul filtre REGEX « l'une des valeurs » (R1, R3, R4) ; une valeur sans rien de cherchable n'est pas inventée (R6).
    L89 (SEC-L87-04, D-L89-04) : une valeur de plus de `MAX_LOGIC_VALUE` caractères est tronquée dès l'analyse (refusée si « égal à »)."""
    clipped = [_clip_value(a, tx, exact) for tx in texts]
    for gr, c in zip(groups, clipped):
        if c is None:
            for x in gr:
                toks[x].role = "unknown"
    groups = [gr for gr, c in zip(groups, clipped) if c is not None]
    texts = [c for c in clipped if c is not None]
    keep = [(gr, tx) for gr, tx in zip(groups, texts) if accent_regex(tx)]
    for gr, tx in zip(groups, texts):
        if not accent_regex(tx):
            a.note("value_not_searchable", value=tx[:30])
            a.widened = True
            for x in gr:
                toks[x].role = "unknown"
    if not keep:
        return
    if len(keep) == 1:   # L86 : une seule valeur = « contient » / « égal à » lisible (le texte tapé), jamais le motif d'accents
        f = _text_value_filter(onto, var, prop, keep[0][1], accent_regex(keep[0][1]), exact)
    else:
        pat = any_of([tx for _, tx in keep])
        f = QFilter(var=var, kind="regex", property_iri=prop, value=f"^{pat}$" if exact else pat)
    filters.append(f)
    a.alts.append((f, [tx for _, tx in keep], exact))
    _mark_values(toks, [gr for gr, _ in keep], last)


def _individual_filter(a: "Analysis", v: Vocabulary, filters: list, toks: list[_Tok], groups: list[list[int]], last: int, var: str,
                       cls: Optional[str], texts: list[str], picks: Optional[dict[str, str]], prop: Optional[str] = None,
                       allow_mixed: bool = True) -> bool:
    """L75 : rapproche chaque valeur tapée des individus CHARGÉS de la classe attendue (`cls`, portée de la relation ou classe citée).
    Tout reconnu sans ambiguïté : un filtre « l'une des valeurs » sur des IRI rendu par VALUES (vrai). Sinon (classe sans individus
    chargés, ambiguïté, mot encore à chercher) : faux et le repli REGEX habituel s'applique ; `a.wanted` dit quoi charger,
    `a.choices` quelles ambiguïtés proposer. Jamais de devinette : deux individus de même libellé = choix, pas de repli sur le premier.
    L87 (D-L86-01 A, révise D-L75-01) : valeurs MIXTES (certaines connues, d'autres absentes d'un ensemble complet ou déjà cherchées) :
    les connues sont lues en individus exacts et seules les inconnues restent en texte (voir `_mixed_filter`)."""
    if not cls or not texts:
        return False
    keys = [individual_key(tx) for tx in texts]
    entry = v.loaded.get(cls)
    if entry is None:
        terms = [tx for tx, k in zip(texts, keys) if k][: CONSTANTS["individuals"]["max_terms_per_class"]]
        if terms:
            _want(a, cls, terms)
        return False
    picked: list[Optional[dict[str, str]]] = []
    blocked = False   # ambiguïté non tranchée ou mot pas encore cherché : le filtre n'est pas décidable, repli habituel
    for tx, k in zip(texts, keys):
        cands = v.individual_candidates(cls, tx) if k else []
        pk = (picks or {}).get(k)
        if len(cands) > 1 and pk is not None:
            chosen = [c for c in cands if c["iri"] == pk]
            cands = chosen or cands   # un choix qui n'est pas parmi les candidats ne tranche rien : l'ambiguïté reste posée
        if len(cands) == 1:
            picked.append(cands[0])
        else:
            picked.append(None)
            if len(cands) > 1:
                blocked = True
                a.choices.append({"text": tx[:300], "key": k, "class": cls, "candidates": cands[:20]})
                a.note("ambiguous_individual", text=tx[:300], count=len(cands))
            elif k and not entry.get("complete") and k not in entry.get("looked_up", []):
                blocked = True
                _want(a, cls, [tx])   # classe trop grande : ce mot n'a pas encore été cherché par préfixe
    if not all(picked):
        if blocked or not allow_mixed or not any(picked) or prop is None:
            return False
        return _mixed_filter(a, v, filters, toks, groups, last, var, prop, texts, picked)
    iris = list(dict.fromkeys(c["iri"] for c in picked if c))[: CONSTANTS["individuals"]["max_resolved_values"]]
    filters.append(QFilter(var=var, kind="in_values", values=iris, is_iri=True, as_values=True))
    _mark_values(toks, groups, last)
    _mark_resolved(a, toks, groups, picked, texts)
    return True


def _mark_resolved(a: "Analysis", toks: list[_Tok], groups: list[list[int]], picked: list[Optional[dict[str, str]]], texts: list[str]) -> None:
    for gr, c, tx in zip(groups, picked, texts):
        if c is None:
            continue
        for x in gr:
            toks[x].role, toks[x].iri, toks[x].label = "value", c["iri"], c["label"]   # type: ignore[index]
        a.note("individual_resolved", text=tx[:300], label=c["label"][:300])


def _mixed_filter(a: "Analysis", v: Vocabulary, filters: list, toks: list[_Tok], groups: list[list[int]], last: int, var: str, prop: str,
                  texts: list[str], picked: list[Optional[dict[str, str]]]) -> bool:
    """L87 : un groupe « OU » de la variable : (un critère « l'un de » sur les IRI des individus connus) OU (un critère « contient »
    par mot inconnu, casse et accents ignorés). Le contrat ne mélange pas les deux dans un même filtre : c'est un groupe de deux
    sortes de critères simples, sans changer le contrat. Le SPARQL reste : FILTER(?v IN (IRI validées) || EXISTS { … REGEX(accent_regex) }),
    borné par `validate_structure` (valeurs ≤ 200 caractères, ≤ 100 IRI, ≤ 40 nœuds). Hors bornes : repli habituel (False)."""
    unknown = [(gr, tx) for gr, c, tx in zip(groups, picked, texts) if c is None]
    max_nodes = MAX_LOGIC_NODES - 4
    if len(unknown) > max_nodes // 2 or any(len(tx) > MAX_LOGIC_VALUE for _, tx in unknown):
        return False
    searchable = [(gr, tx) for gr, tx in unknown if accent_regex(tx)]
    for gr, tx in unknown:
        if not accent_regex(tx):   # rien de cherchable : jamais inventé (R6)
            a.note("value_not_searchable", value=tx[:30])
            a.widened = True
            for x in gr:
                toks[x].role = "unknown"
    iris = list(dict.fromkeys(c["iri"] for c in picked if c))[: CONSTANTS["individuals"]["max_resolved_values"]]
    if not searchable:   # les inconnues ne disent rien : il ne reste que les connues, comme avant L87 pour un ensemble connu
        filters.append(QFilter(var=var, kind="in_values", values=iris, is_iri=True, as_values=True))
        _mark_values(toks, [gr for gr, c in zip(groups, picked) if c is not None], last)
        _mark_resolved(a, toks, groups, picked, texts)
        return True
    items = [Cond(type="filter", filter=QFilter(var=var, kind="in_values", values=iris, is_iri=True))]
    items += [Cond(type="filter", filter=_text_value_filter(v, var, prop, tx, accent_regex(tx), False)) for _, tx in searchable]
    grp = a.mixed.setdefault(var, Cond(type="group"))
    grp.items.append(Cond(type="group", ops=["or"] * (len(items) - 1), items=items))
    grp.ops = ["and"] * (len(grp.items) - 1)
    _mark_values(toks, [gr for gr, c in zip(groups, picked) if c is not None] + [gr for gr, _ in searchable], last)
    _mark_resolved(a, toks, groups, picked, texts)
    return True


def _want(a: "Analysis", cls: str, terms: list[str]) -> None:
    for w in a.wanted:
        if w["class"] == cls:
            w["terms"] = list(dict.fromkeys([*w["terms"], *terms]))[: CONSTANTS["individuals"]["max_terms_per_class"]]
            return
    if len(a.wanted) < CONSTANTS["individuals"]["max_classes_per_analysis"]:
        a.wanted.append({"class": cls, "terms": list(dict.fromkeys(terms))[: CONSTANTS["individuals"]["max_terms_per_class"]]})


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


def _extend_labels(toks: list[_Tok], v: Vocabulary) -> None:
    """L95 (D-L95-02) : affichage seulement, après l'analyse. Les mots vides font partie du libellé d'une entité (« made BY », « fabriqué
    PAR », « has model ») mais pas de sa clé d'index (``_key`` les retire) : la correspondance ne couvrait que « made ». Chaque suite de
    jetons d'une même entité (même rôle, même IRI) est prolongée, à gauche et à droite, par les mots vides voisins encore libres qui
    continuent un de ses termes (libellés, nom local découpé, libellés alternatifs, libellé affiché), mot à mot (``stem``). La requête,
    les notes et les autres jetons ne changent pas."""
    n = len(toks)
    i = 0
    while i < n:
        t = toks[i]
        if t.iri is None or t.role not in ("class", "relation", "attribute", "value"):
            i += 1
            continue
        e = i
        while e + 1 < n and toks[e + 1].iri == t.iri and toks[e + 1].role == t.role:
            e += 1
        run = [stem(toks[x].text) for x in range(i, e + 1)]
        ent = v.entity(t.iri)
        terms = list(dict.fromkeys([*(v.terms(ent) if ent else []), *([t.label] if t.label else [])]))
        best = (0, 0)
        for term in terms:
            sw = [stem(w) for w in _split_words(term)]
            for p in range(0, len(sw) - len(run) + 1):
                if sw[p:p + len(run)] != run:
                    continue
                r = 0
                while p + len(run) + r < len(sw) and e + 1 + r < n and _free_stop(toks[e + 1 + r]) and stem(toks[e + 1 + r].text) == sw[p + len(run) + r]:
                    r += 1
                left = 0
                while p - 1 - left >= 0 and i - 1 - left >= 0 and _free_stop(toks[i - 1 - left]) and stem(toks[i - 1 - left].text) == sw[p - 1 - left]:
                    left += 1
                if left + r > sum(best):
                    best = (left, r)
        for x in [*range(i - best[0], i), *range(e + 1, e + 1 + best[1])]:
            toks[x].role, toks[x].iri, toks[x].label, toks[x].use, toks[x].group = t.role, t.iri, t.label, t.use, t.group
        i = e + 1 + best[1]


def _free_stop(t: _Tok) -> bool:
    return t.kind == "word" and t.role == "stop" and t.use is None


def _finish(a: Analysis, toks: list[_Tok], M: Optional[dict] = None) -> None:
    for t in toks:
        if t.kind == "word" and t.key in _NEG and t.role == "stop" and t.use is None:   # L96 : une négation non appliquée est toujours dite
            t.role = "unknown"
        if t.role == "unknown":
            a.unmatched.append(t.text)
        if t.kind == "number" and t.use is None:
            t.role = "unknown"
            a.widened = True
    a.unmatched = list(dict.fromkeys(a.unmatched))
    if M is not None and a.guided is not None and a.unmatched:   # R6 : jamais d'élargissement silencieux
        a.note("result_widened", terms=a.unmatched[:6])
        a.widened = True


def logic_tree(g: Optional[GuidedQuery], alts: list[tuple[QFilter, list[str], bool]]) -> Optional[GuidedQuery]:
    """L69 : « Reprendre en phrase guidée » reconstruit l'arbre ET / OU : un filtre « l'une des valeurs » en texte (REGEX en
    alternance) devient un groupe OU de critères simples, chacun avec le même repli de casse et d'accents (`fold`). L95 (D-L95-01) :
    une liste d'individus connus reste UN critère « est l'un de » (toutes les valeurs cochées), placé dans le groupe de la variable.
    Résultat identique (même ensemble de lignes) ; None s'il n'y a ni OU ni liste d'individus (la requête guidée linéaire suffit)."""
    if g is None:
        return None
    logic: dict[str, Cond] = {var: grp.model_copy(deep=True) for var, grp in g.logic.items()}   # L87 : valeurs mixtes déjà en groupe OU
    keep: list[QFilter] = []
    for f in g.filters:
        src = next(((tx, ex) for x, tx, ex in alts if x is f), None)
        alt: list[Cond] = []
        if src and len(src[0]) > 1:
            alt = [Cond(type="filter", filter=QFilter(var=f.var, kind="equals" if src[1] else "text_contains", property_iri=f.property_iri,
                                                      value=tx, fold=True)) for tx in src[0]]
        elif f.kind == "in_values" and f.is_iri and len(f.values) > 1 and not f.negate:
            # L95 (D-L95-01) : des valeurs connues d'une même variable restent UN critère « est l'un de » (toutes cochées), jamais
            # un OU de critères à une valeur ; le OU ne relie que des critères différents (connues OU texte, textes entre eux)
            grp = logic.setdefault(f.var, Cond(type="group"))
            grp.items.append(Cond(type="filter", filter=f.model_copy(update={"as_values": False})))
            continue
        if not alt:
            keep.append(f)
            continue
        grp = logic.setdefault(f.var, Cond(type="group"))
        grp.items.append(Cond(type="group", ops=["or"] * (len(alt) - 1), items=alt, negate=f.negate))
    if not logic:
        return None
    for f in list(keep):   # les autres critères de la même variable rejoignent son groupe (ET)
        if f.var in logic:
            logic[f.var].items.append(Cond(type="filter", filter=f))
            keep.remove(f)
    for grp in logic.values():
        grp.ops = ["and"] * (len(grp.items) - 1)
        if len(grp.items) == 1 and grp.items[0].type == "group" and not grp.items[0].negate:   # un seul OU : il devient le groupe de la variable
            inner = grp.items[0]
            grp.items, grp.ops = inner.items, inner.ops
    return g.model_copy(update={"filters": keep, "logic": logic})


__all__ = ["vocab", "parse", "tokenize", "fold", "MAX_TEXT", "LIVE_LIMIT", "LIVE_TIMEOUT_S", "NOTE_CODES", "note_text"]
