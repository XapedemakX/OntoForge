"""Prototype « Devinette » (Akinator), L77 : logique de choix de la question suivante (D-L77-01, À CONFIRMER par Jerem).

Module PUR : il travaille sur une table de candidats (individus d'une classe) × attributs, extraite ailleurs par du SPARQL borné
(``akinator_load``). Aucun import de rdflib, aucun réseau, aucune interpolation dans du SPARQL : les réponses de l'utilisateur sont
comparées en Python ; la seule génération de requête est ``to_guided`` (dictionnaire de la phrase guidée, rendu ensuite par
``builder.to_sparql`` qui valide les IRI et échappe les valeurs).

Principe. Chaque question est fermée (oui / non) et se représente par un masque de bits sur les candidats (un entier Python) :
- ``rel``  : « est-il <relation> <cible> ? » (valeur d'une relation sortante vers un autre individu) ;
- ``eq``   : « sa valeur <attribut> est-elle <v> ? » (texte, booléen, autre) ;
- ``num``  : « sa valeur <attribut> est-elle supérieure ou égale à <seuil> ? » (nombres) ;
- ``date`` : « … postérieure ou égale au <jour> ? » (dates) ;
- ``type`` : « est-ce de type <sous-classe> ? » ;
- ``has``  : « a-t-il une valeur pour <propriété> ? » (valeurs manquantes).
Une valeur manquante répond « non » à ``rel`` / ``eq`` / ``num`` / ``date`` (monde fermé sur les données chargées). Un candidat qui a
plusieurs valeurs répond « oui » si l'une d'elles convient (même sens que ``EXISTS`` du SPARQL équivalent).

Choix : gain d'information. Pour n candidats restants et une question qui en retient k, le gain est l'entropie binaire
H(k/n) (maximale à 1 bit quand le partage est moitié-moitié). Égalités départagées par le genre de question (sous-classe, relation,
nombre ou date, valeur de texte, présence), puis par ordre alphabétique : le choix est déterministe. Au-delà de ``LAST_RESORT``
candidats, une question qui n'en isole qu'un seul (ou n'en écarte qu'un seul) n'est jamais posée (identifiants, noms uniques) ;
on s'arrête plutôt (état ``stuck``).
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any, Iterable, Optional

from ..core.iris import local_name
from .guided import valid_iri

MAX_CANDIDATES = 5000        # D-L77-01 : au-delà, message clair (affiner la classe) plutôt qu'un calcul lourd
FEW = 3                      # « il en reste peu » : on les affiche avec leurs propriétés
LAST_RESORT = 12             # en dessous, une question qui isole un seul candidat est permise
STUCK_LIST = 20              # candidats listés quand aucune question ne départage
MAX_ANSWERS = 60
MAX_VALUE_CHARS = 300
MAX_DISTINCT = 400           # valeurs distinctes évaluées par propriété (les mieux partagées d'abord)
MAX_VALUES_PER_CELL = 8
KINDS = ("rel", "eq", "num", "date", "type", "has")
_RANK = {"type": 0, "rel": 1, "num": 2, "date": 2, "eq": 3, "has": 4}
_DATE = re.compile(r"^(\d{4})(?:-(\d{2})-(\d{2}))?")


class AkinatorError(ValueError):
    """Erreur de l'utilisateur ou de la source (``status`` HTTP, ``code`` stable pour le front)."""

    def __init__(self, message: str, status: int = 422, code: str = "invalid") -> None:
        super().__init__(message)
        self.status, self.code = status, code


@dataclass(frozen=True)
class Q:
    k: str
    p: Optional[str] = None
    v: Optional[str] = None

    @property
    def key(self) -> tuple:
        return (self.k, self.p or "", self.v or "")


@dataclass(frozen=True)
class Answer:
    q: Q
    a: str   # yes | no | unknown


# ------------------------------------------------------------------------------------------ valeurs

def _fmt_num(x: float) -> str:
    return str(int(x)) if x == int(x) and abs(x) < 1e15 else repr(x)


def parse_number(s: Any) -> Optional[float]:
    try:
        x = float(str(s).strip().replace(",", "."))
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def parse_date(s: Any) -> Optional[str]:
    """Jour ISO « AAAA-MM-JJ » (une année seule devient le 1er janvier ; l'heure est ignorée) ; None si illisible."""
    m = _DATE.match(str(s).strip())
    if not m:
        return None
    y, mo, d = m.group(1), m.group(2) or "01", m.group(3) or "01"
    if not (1 <= int(mo) <= 12 and 1 <= int(d) <= 31):
        return None
    return f"{y}-{mo}-{d}"


def _bool(s: str) -> str:
    return "true" if str(s).strip().lower() in ("true", "1") else "false"


def normalize_q(q: Q, classes: Optional[set[str]] = None, props: Optional[set[str]] = None) -> Q:
    """Question validée et mise en forme canonique ; lève ``AkinatorError`` (422). ``classes`` et ``props`` : IRI connues de l'ontologie
    (None : seule la forme est vérifiée). Les valeurs ne sont JAMAIS recopiées dans du SPARQL ici."""
    if q.k not in KINDS:
        raise AkinatorError("Genre de question inconnu.")
    v = q.v
    if v is not None and (not isinstance(v, str) or len(v) > MAX_VALUE_CHARS):
        raise AkinatorError("Valeur de question trop longue.")
    if q.k == "type":
        if not v or q.p or not valid_iri(v) or (classes is not None and v not in classes):
            raise AkinatorError("Question de type : classe inconnue.")
        return Q("type", None, v)
    if not q.p or not valid_iri(q.p) or (props is not None and q.p not in props):
        raise AkinatorError("Propriété inconnue de la classe.")
    if q.k == "has":
        return Q("has", q.p, None)
    if v is None or v == "":
        raise AkinatorError("Valeur de question manquante.")
    if q.k == "rel":
        if not valid_iri(v):
            raise AkinatorError("Cible de relation invalide.")
        return Q("rel", q.p, v)
    if q.k == "num":
        x = parse_number(v)
        if x is None:
            raise AkinatorError("Seuil numérique illisible.")
        return Q("num", q.p, _fmt_num(x))
    if q.k == "date":
        d = parse_date(v)
        if d is None:
            raise AkinatorError("Date illisible.")
        return Q("date", q.p, d)
    return Q("eq", q.p, v)


# ------------------------------------------------------------------------------------------ table

def _mask(idx: Iterable[int], n: int) -> int:
    ba = bytearray((n + 7) // 8)
    for i in idx:
        ba[i >> 3] |= 1 << (i & 7)
    return int.from_bytes(ba, "little")


def _entropy(k: int, n: int) -> float:
    if k <= 0 or k >= n:
        return 0.0
    p = k / n
    return -(p * math.log2(p) + (1 - p) * math.log2(1 - p))


class Table:
    """Candidats × attributs.

    ``cands`` : liste de ``{"iri", "label", "attrs": {prop: [texte brut]}, "rels": {prop: [iri]}, "types": [iri]}`` ;
    ``kinds`` : ``{prop: text|number|date|boolean|other}`` pour les attributs ; ``labels`` : ``{iri: libellé}`` (propriétés, cibles,
    classes). Les masques de questions sont construits une fois (``questions``) puis réutilisés à chaque pas."""

    def __init__(self, cands: list[dict[str, Any]], kinds: dict[str, str], labels: dict[str, str]) -> None:
        self.cands, self.kinds, self.labels = cands, kinds, labels
        self.n = len(cands)
        self.all = (1 << self.n) - 1
        self._qs: Optional[list[tuple[Q, int]]] = None
        self._by: dict[tuple, int] = {}

    # --- valeurs d'un candidat
    def _vals(self, c: dict[str, Any], p: str) -> list[Any]:
        kind = self.kinds.get(p, "other")
        raw = (c.get("attrs") or {}).get(p, [])
        if kind == "number":
            return [x for x in (parse_number(r) for r in raw) if x is not None]
        if kind == "date":
            return [x for x in (parse_date(r) for r in raw) if x is not None]
        if kind == "boolean":
            return [_bool(r) for r in raw]
        return [str(r) for r in raw]

    def props(self) -> set[str]:
        out: set[str] = set(self.kinds)
        for c in self.cands:
            out.update((c.get("rels") or {}).keys())
        return out

    # --- masques
    def questions(self) -> list[tuple[Q, int]]:
        if self._qs is not None:
            return self._qs
        n = self.n
        qs: list[tuple[Q, int]] = []
        rel: dict[tuple[str, str], list[int]] = {}
        eq: dict[tuple[str, str], list[int]] = {}
        typ: dict[str, list[int]] = {}
        has: dict[str, list[int]] = {}
        nums: dict[str, list[tuple[Any, int]]] = {}
        for i, c in enumerate(self.cands):
            for p, tg in (c.get("rels") or {}).items():
                if tg:
                    has.setdefault(p, []).append(i)
                for t in dict.fromkeys(tg):
                    rel.setdefault((p, t), []).append(i)
            for p in (c.get("attrs") or {}):
                vs = self._vals(c, p)
                if not vs:
                    continue
                has.setdefault(p, []).append(i)
                kind = self.kinds.get(p, "other")
                for v in dict.fromkeys(vs):
                    if kind in ("number", "date"):
                        nums.setdefault(p, []).append((v, i))
                    else:
                        eq.setdefault((p, v), []).append(i)
            for t in dict.fromkeys(c.get("types") or []):
                typ.setdefault(t, []).append(i)

        def thin(items: dict[Any, list[int]]) -> list[Any]:
            if len(items) <= MAX_DISTINCT:
                return list(items)
            return sorted(items, key=lambda x: (-min(len(items[x]), n - len(items[x])), str(x)))[:MAX_DISTINCT]

        for key in thin(rel):
            qs.append((Q("rel", key[0], key[1]), _mask(rel[key], n)))
        for key in thin(eq):
            qs.append((Q("eq", key[0], key[1]), _mask(eq[key], n)))
        for t in thin(typ):
            qs.append((Q("type", None, t), _mask(typ[t], n)))
        for p, ix in has.items():
            qs.append((Q("has", p), _mask(ix, n)))
        for p, pairs in nums.items():   # seuils : « au moins v » pour chaque valeur distincte sauf la plus petite (= « a une valeur »)
            pairs.sort(key=lambda x: x[0], reverse=True)
            ba = bytearray((n + 7) // 8)
            cuts: list[tuple[Any, int]] = []
            j = 0
            while j < len(pairs):
                v = pairs[j][0]
                while j < len(pairs) and pairs[j][0] == v:
                    i = pairs[j][1]
                    ba[i >> 3] |= 1 << (i & 7)
                    j += 1
                cuts.append((v, int.from_bytes(ba, "little")))
            cuts = cuts[:-1]
            if len(cuts) > MAX_DISTINCT:
                step = len(cuts) / MAX_DISTINCT
                cuts = [cuts[int(x * step)] for x in range(MAX_DISTINCT)]
            kind = "num" if self.kinds.get(p) == "number" else "date"
            for v, m in cuts:
                qs.append((Q(kind, p, _fmt_num(v) if kind == "num" else v), m))
        self._qs = qs
        self._by = {q.key: m for q, m in qs}
        return qs

    def mask(self, q: Q) -> int:
        """Masque des candidats qui répondent « oui » à `q` (question connue de la table, ou calculée par balayage)."""
        self.questions()
        m = self._by.get(q.key)
        if m is not None:
            return m
        # question hors table (seuil retouché, valeur écartée par la borne MAX_DISTINCT) : balayage, JAMAIS mémorisé (la table est
        # partagée entre les requêtes d'un compte : des réponses arbitraires ne doivent pas la faire grossir)
        return _mask([i for i, c in enumerate(self.cands) if self._yes(c, q)], self.n)

    def _yes(self, c: dict[str, Any], q: Q) -> bool:
        if q.k == "type":
            return q.v in (c.get("types") or [])
        if q.k == "rel":
            return q.v in ((c.get("rels") or {}).get(q.p, []))
        if q.k == "has":
            return bool((c.get("rels") or {}).get(q.p) or self._vals(c, q.p or ""))
        vs = self._vals(c, q.p or "")
        if q.k == "num":
            t = parse_number(q.v)
            return t is not None and any(x >= t for x in vs)
        if q.k == "date":
            return q.v is not None and any(x >= q.v for x in vs)
        return q.v in vs

    # --- état d'une suite de réponses
    def remaining(self, answers: list[Answer]) -> tuple[int, list[int], Optional[int]]:
        """(masque restant, restants après chaque réponse, indice de la première réponse qui vide l'ensemble ou None)."""
        r, counts, first_empty = self.all, [], None
        for i, a in enumerate(answers):
            if a.a in ("yes", "no") and r:
                m = self.mask(a.q)
                r &= m if a.a == "yes" else ~m
            c = r.bit_count()
            counts.append(c)
            if c == 0 and first_empty is None:
                first_empty = i
        return r, counts, first_empty

    def pick(self, r: int, asked: set[tuple]) -> Optional[tuple[Q, int]]:
        """Meilleure question (gain d'information maximal) pour l'ensemble `r`, hors questions déjà posées ; None s'il n'y en a pas."""
        n = r.bit_count()
        if n < 2:
            return None
        lo = 1 if n <= LAST_RESORT else 2
        best: Optional[tuple[tuple, Q, int]] = None
        for q, m in self.questions():
            if q.key in asked:
                continue
            k = (m & r).bit_count()
            if k < lo or n - k < lo:
                continue
            score = (-round(_entropy(k, n), 9), _RANK[q.k], q.p or "", q.v or "")
            if best is None or score < best[0]:
                best = (score, q, k)
        return (best[1], best[2]) if best else None

    def members(self, r: int, limit: int) -> list[int]:
        out = []
        i = 0
        while r and len(out) < limit:
            low = r & -r
            i = low.bit_length() - 1
            out.append(i)
            r ^= low
        return out

    # --- libellés et descriptions
    def label(self, iri: Optional[str]) -> str:
        return self.labels.get(iri or "") or local_name(iri or "")

    def describe(self, i: int) -> dict[str, Any]:
        c = self.cands[i]
        props: list[dict[str, Any]] = []
        for p, vs in list((c.get("attrs") or {}).items())[:12]:
            if vs:
                props.append({"label": self.label(p), "values": [str(x)[:120] for x in vs[:5]]})
        for p, tg in list((c.get("rels") or {}).items())[:12]:
            if tg:
                props.append({"label": self.label(p), "values": [self.label(t) for t in tg[:5]]})
        types = [self.label(t) for t in (c.get("types") or [])[:5]]
        return {"iri": c["iri"], "label": c.get("label") or local_name(c["iri"]), "props": props, "types": types}


# ------------------------------------------------------------------------------------------ textes

_T = {
    "fr": {
        "type": "Est-ce un élément de type « {c} » ?",
        "rel": "Est-il {p} « {t} » ?",
        "rel2": "Via « {p} », est-il lié à « {t} » ?",
        "eq": "Sa valeur « {p} » est-elle « {v} » ?",
        "num": "Sa valeur « {p} » est-elle supérieure ou égale à {v} ?",
        "date": "Sa valeur « {p} » est-elle postérieure ou égale au {v} ?",
        "has": "A-t-il une valeur pour « {p} » ?",
        "true": "vrai", "false": "faux",
    },
    "en": {
        "type": "Is it of type “{c}”?",
        "rel": "Is it {p} “{t}”?",
        "rel2": "Through “{p}”, is it linked to “{t}”?",
        "eq": "Is its “{p}” equal to “{v}”?",
        "num": "Is its “{p}” greater than or equal to {v}?",
        "date": "Is its “{p}” on or after {v}?",
        "has": "Does it have a value for “{p}”?",
        "true": "true", "false": "false",
    },
}
_PASSIVE = re.compile(r"(\b(par|de|du|des|à|au|aux|by|of|to|in|for|with|from|on)\s*$)", re.I)
# « est une instance de » : le verbe est déjà dans la question. « appartient à » n'est pas un participe : forme « Via … ».
_COPULA = re.compile(r"^(?:est|is)\s+", re.I)
_PARTICIPLE = re.compile(r"^\S*(?:ée?s?|ed|made|part|built|held|sold|kept|driven|known|given|taken|written|sent)(?=\s)", re.I)


def _predicate(label: str) -> str | None:
    """Libellé de relation utilisable après « Est-il » / « Is it », ou None."""
    if not _PASSIVE.search(label):
        return None
    bare = _COPULA.sub("", label, count=1)
    return bare if bare != label or _PARTICIPLE.search(label) else None


def question_text(q: Q, t: Table, lang: str = "fr") -> str:
    m = _T["en" if lang == "en" else "fr"]
    p, plabel = q.p, t.label(q.p) if q.p else ""
    if q.k == "type":
        return m["type"].format(c=t.label(q.v))
    if q.k == "rel":
        pred = _predicate(plabel)
        return (m["rel2"] if pred is None else m["rel"]).format(p=pred or plabel, t=t.label(q.v))
    if q.k == "eq":
        v = m.get(q.v or "", q.v) if t.kinds.get(p or "") == "boolean" else q.v
        return m["eq"].format(p=plabel, v=v)
    if q.k in ("num", "date"):
        return m[q.k].format(p=plabel, v=q.v)
    return m["has"].format(p=plabel)


def question_view(q: Q, t: Table, lang: str = "fr") -> dict[str, Any]:
    return {"k": q.k, "p": q.p, "v": q.v, "text": question_text(q, t, lang), "prop_label": t.label(q.p) if q.p else None,
            "value_label": t.label(q.v) if q.k in ("rel", "type") else q.v}


# ------------------------------------------------------------------------------------------ pas

def step(t: Table, answers: list[Answer], lang: str = "fr") -> dict[str, Any]:
    """Un pas : réponses -> état (``question`` | ``found`` | ``few`` | ``stuck`` | ``none``), question suivante, restants, fil des réponses.

    - ``found`` : un seul candidat ; ``few`` : 2 à ``FEW`` ; ``stuck`` : plus de ``FEW`` candidats mais aucune question ne les
      départage (ils sont listés, au plus ``STUCK_LIST``) ; ``none`` : plus aucun candidat (``conflict`` : indice de la réponse qui
      vide l'ensemble, pour proposer d'y revenir)."""
    if len(answers) > MAX_ANSWERS:
        raise AkinatorError("Trop de réponses.")
    r, counts, empty = t.remaining(answers)
    n = r.bit_count()
    thread = [{"q": question_view(a.q, t, lang), "a": a.a, "remaining": counts[i]} for i, a in enumerate(answers)]
    out: dict[str, Any] = {"total": t.n, "remaining": n, "answers": thread, "question": None, "candidates": [], "conflict": empty,
                           "est_questions": max(0, math.ceil(math.log2(n))) if n > 1 else 0}
    if n == 0:
        out["state"] = "none"
        return out
    if n <= FEW:
        out["state"] = "found" if n == 1 else "few"
        out["candidates"] = [t.describe(i) for i in t.members(r, FEW)]
        return out
    asked = {a.q.key for a in answers}
    best = t.pick(r, asked)
    if best is None:
        out["state"] = "stuck"
        out["candidates"] = [t.describe(i) for i in t.members(r, STUCK_LIST)]
        return out
    q, k = best
    out["state"] = "question"
    out["question"] = {**question_view(q, t, lang), "yes": k}   # `yes` : nombre de candidats qui répondraient oui (aide au diagnostic)
    return out


# ------------------------------------------------------------------------------------------ phrase guidée équivalente

def to_guided(cls: str, answers: list[Answer], t: Table, has_subclasses: bool, root_var: str = "x") -> tuple[dict[str, Any], list[int]]:
    """Requête guidée (dictionnaire ``GuidedQuery``) équivalente aux réponses « oui » / « non » exprimables, et indices des réponses
    qui ne le sont pas (« a-t-il une valeur » sur un attribut, « n'est pas de ce sous-type », deuxième sous-type « oui »). « Je ne sais
    pas » n'ajoute rien. Les valeurs ne sont ni validées ni échappées ici : ``builder.to_sparql`` s'en charge."""
    items: list[dict[str, Any]] = []
    skipped: list[int] = []
    root_cls = cls
    for i, a in enumerate(answers):
        if a.a not in ("yes", "no"):
            continue
        neg, q = a.a == "no", a.q
        if q.k == "type":
            if neg or root_cls != cls:
                skipped.append(i)
            else:
                root_cls = q.v or cls
            continue
        if q.k == "rel":
            items.append({"type": "related", "negate": neg, "path": [{"property_iri": q.p, "inverse": False}],
                          "where": {"type": "group", "items": [{"type": "filter", "filter": {"var": root_var, "kind": "in_values", "values": [q.v], "is_iri": True}}]}})
        elif q.k == "has":
            if q.p in t.kinds:
                skipped.append(i)
            else:
                items.append({"type": "related", "negate": neg, "path": [{"property_iri": q.p, "inverse": False}]})
        elif q.k == "eq":
            items.append({"type": "filter", "negate": neg, "filter": {"var": root_var, "kind": "equals", "property_iri": q.p, "value": q.v}})
        elif q.k == "num":
            items.append({"type": "filter", "negate": neg, "filter": {"var": root_var, "kind": "number_range", "property_iri": q.p, "value": q.v}})
        elif q.k == "date":
            items.append({"type": "filter", "negate": neg, "filter": {"var": root_var, "kind": "date_range", "property_iri": q.p, "value": q.v}})
    g: dict[str, Any] = {"root": {"var": root_var, "class_iri": root_cls}, "steps": [], "filters": [], "select": [{"var": root_var, "label": True}],
                         "order_by": [], "limit": 100, "distinct": True, "subclasses": bool(has_subclasses)}
    if items:
        g["logic"] = {root_var: {"type": "group", "ops": ["and"] * (len(items) - 1), "items": items}}
    return g, skipped
