"""Noms générés : translittération ASCII commune (L64, SRC-02, D-L64-01).

`to_ascii` est utilisée par les profils de nommage (Curiosity, Neo4j, replis de `profile_api`) et par `cs_ident`
(générateur C#) : « Équipement de levage » → « Equipement de levage » (au lieu de « quipement de levage » quand les
caractères non ASCII étaient simplement retirés).

`ASCII_NAMES` (variable de contexte, vraie par défaut) est positionnée par le moteur et par la génération à partir de
l'option de projet `mapping_options.ascii_names`. Fausse (projet antérieur à L64 qui n'a pas activé l'option) : `fold`
rend le texte inchangé et les profils retirent les caractères non ASCII comme avant, pour que les noms de types déjà
créés dans un espace de travail Curiosity ne changent pas.
"""
from __future__ import annotations

import contextlib
import unicodedata
from contextvars import ContextVar
from typing import Iterator

ASCII_NAMES: ContextVar[bool] = ContextVar("ascii_names", default=True)

# Lettres sans décomposition NFKD (ligatures, lettres barrées, runes latines).
_SPECIAL = {
    "œ": "oe", "Œ": "Oe", "æ": "ae", "Æ": "Ae", "ß": "ss", "ẞ": "Ss", "ø": "o", "Ø": "O",
    "đ": "d", "Đ": "D", "ð": "d", "Ð": "D", "þ": "th", "Þ": "Th", "ł": "l", "Ł": "L",
    "ı": "i", "ħ": "h", "Ħ": "H", "ŋ": "ng", "Ŋ": "Ng", "ĸ": "q", "ſ": "s", "ŀ": "l", "Ŀ": "L",
    "‐": "-", "‑": "-", "‒": "-", "–": "-", "—": "-", "’": "'", "‘": "'",
}


def to_ascii(text: str) -> str:
    """Translittération ASCII déterministe : ligatures et lettres spéciales, puis NFKD sans marques combinantes.

    Les caractères sans équivalent latin (écritures non latines, symboles) sont retirés. Une ligature majuscule suivie
    d'une majuscule reste en majuscules (« ŒUVRE » → « OEUVRE »)."""
    if not text:
        return ""
    if text.isascii():
        return text
    out = []
    for i, ch in enumerate(text):
        rep = _SPECIAL.get(ch)
        if rep is None:
            out.append(ch)
            continue
        nxt = text[i + 1] if i + 1 < len(text) else ""
        if len(rep) > 1 and rep[0].isupper() and nxt.isupper():
            rep = rep.upper()
        out.append(rep)
    s = unicodedata.normalize("NFKD", "".join(out))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return s.encode("ascii", "ignore").decode("ascii")


def fold(text: str) -> str:
    """`to_ascii` si l'option `ascii_names` est active (défaut), sinon le texte inchangé (comportement antérieur à L64)."""
    return to_ascii(text) if ASCII_NAMES.get() else (text or "")


@contextlib.contextmanager
def ascii_names(enabled: bool) -> Iterator[None]:
    token = ASCII_NAMES.set(bool(enabled))
    try:
        yield
    finally:
        ASCII_NAMES.reset(token)
