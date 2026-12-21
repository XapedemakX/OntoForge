"""Contrôles de caractères trompeurs (L93 SEC-L90-05, L94 SEC-L93-02), partagés par les diagnostics du code (``runtime.deceptive``) et
la configuration (``model.CustomCodeConfig`` : ``name``, ``model``, ``extra``). Aucune dépendance au reste du paquet.

- ``char_issue`` : caractère bidirectionnel, invisible ou de contrôle (catégories Cc, Cf, Co, Cs, Cn, Zl, Zp, espaces Zs autres que
  l'espace et les insécables), plus des « blancs » de catégorie Lo / So qui s'affichent vides (U+2800, U+3164, U+FFA0, U+115F, U+1160,
  U+17B4, U+17B5).
- ``string_issue`` : dans un texte exécuté ou lu par le code, lettre non latine (cyrillique, grec… : homoglyphes de lettres latines) ;
  et, dans une adresse (texte contenant ``://`` ou ressemblant à un nom d'hôte), tout caractère non ASCII.
- ``addresses`` : adresses trouvées dans les textes du code, avec l'hôte en forme ASCII (punycode), pour l'écran d'approbation.
"""
from __future__ import annotations

import ast
import re
import unicodedata
from typing import Any, Optional
from urllib.parse import urlsplit

BIDI = frozenset("\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\u200e\u200f\u061c")
SPACE_OK = frozenset(" \u00a0\u202f")     # espace, espaces insécables (typographie française dans les textes)
# L94 (SEC-L93-02) : caractères de catégorie Lo / So / Mn qui s'affichent comme un blanc (motif braille vide, remplissages hangul,
# voyelles inhérentes khmères) : traités comme invisibles.
BLANK_LIKE = frozenset("\u2800\u3164\uffa0\u115f\u1160\u17b4\u17b5")
LATIN_EXTRA_OK = frozenset("ªº")           # indicateurs ordinaux (« nº ») : lettres Lo sans le mot LATIN dans leur nom
_URL = re.compile(r"[A-Za-z][A-Za-z0-9+.-]{0,30}://[^\s\"'<>`]{1,500}")
_HOSTLIKE = re.compile(r"[^\s/]{1,253}\.[^\s/]{1,63}(?:[:/][^\s]*)?")


def char_issue(ch: str) -> Optional[str]:
    """``"bidi"``, ``"invisible"`` ou None."""
    if " " <= ch <= "~" or ch in "\t\n\r":
        return None
    if ch in BIDI:
        return "bidi"
    if ch in BLANK_LIKE:
        return "invisible"
    cat = unicodedata.category(ch)
    if cat in ("Cc", "Cf", "Co", "Cs", "Cn", "Zl", "Zp") or (cat == "Zs" and ch not in SPACE_OK):
        return "invisible"
    return None


def non_latin_letter(ch: str) -> bool:
    """Vrai pour une lettre non ASCII qui n'est pas latine (« а » cyrillique, « ο » grec…). Les lettres accentuées passent."""
    if ch.isascii() or ch in LATIN_EXTRA_OK or not unicodedata.category(ch).startswith("L"):
        return False
    return "LATIN" not in unicodedata.name(ch, "")


def is_address(text: str) -> bool:
    """Texte qui contient une adresse (``://``) ou qui ressemble à un nom d'hôte (sans espace, avec un point)."""
    t = text.strip()
    if not t:
        return False
    return "://" in t or bool(_HOSTLIKE.fullmatch(t))


def string_issue(text: str, *, letters: bool = True) -> Optional[str]:
    """Message (sans le texte lui-même) si ``text`` peut tromper la relecture, sinon None. ``letters`` : contrôle des lettres non latines."""
    for ch in text:
        kind = char_issue(ch)
        if kind:
            what = "caractère Unicode bidirectionnel" if kind == "bidi" else "caractère Unicode invisible ou de contrôle"
            return f"{what} U+{ord(ch):04X}"
    if letters:
        for ch in text:
            if non_latin_letter(ch):
                return (f"lettre non latine U+{ord(ch):04X} ({unicodedata.name(ch, '?').title()[:60]}) : elle peut imiter une lettre latine ; "
                        "écrivez un échappement (\\u....) si elle est voulue")
    if not text.isascii() and is_address(text):
        bad = next(ch for ch in text if not ch.isascii())
        return (f"caractère non ASCII U+{ord(bad):04X} dans une adresse : un nom de domaine voisin peut s'y cacher ; "
                "écrivez l'adresse en ASCII (punycode « xn-- » si le domaine est international)")
    return None


def ascii_host(host: str) -> str:
    """Forme ASCII d'un nom d'hôte (IDNA / punycode) ; ``"?"`` si elle ne peut être calculée."""
    try:
        return host.encode("idna").decode("ascii")
    except (UnicodeError, ValueError):
        try:
            return ".".join(lbl if lbl.isascii() else "xn--" + lbl.encode("punycode").decode("ascii") for lbl in host.split("."))
        except (UnicodeError, ValueError):
            return "?"


def _constants(tree: ast.AST) -> list[tuple[int, str]]:
    out = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and type(node.value) is str:
            out.append((getattr(node, "lineno", 1) or 1, node.value))
    return out


def addresses(code: str, extra: Optional[dict[str, Any]] = None, limit: int = 30) -> list[dict[str, Any]]:
    """Adresses des textes du code (échappements résolus) et des réglages ``extra`` : ``{url, host, ascii_host, non_ascii, line|setting}``.
    Ne lève jamais (code illisible : liste vide pour le code)."""
    found: list[dict[str, Any]] = []
    seen: set[str] = set()

    def add(text: str, where: dict[str, Any]) -> None:
        for mt in _URL.finditer(text):
            url = mt.group(0)[:300]
            if url in seen or len(found) >= limit:
                continue
            seen.add(url)
            try:
                host = urlsplit(url).hostname or ""
            except ValueError:
                host = ""
            found.append({"url": url, "host": host, "ascii_host": ascii_host(host) if host else "", "non_ascii": not url.isascii(), **where})
    try:
        for line, text in _constants(ast.parse(code)):
            add(text, {"line": line})
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        pass
    for k, v in (extra or {}).items():
        if isinstance(v, str):
            add(v, {"setting": str(k)[:64]})
    return found


def code_string_issues(code: str, limit: int = 20) -> list[dict[str, Any]]:
    """Diagnostics BLOQUANTS des textes du code (L94, SEC-L93-02) : lettres non latines dans le SOURCE des chaînes (un échappement
    ``\\u0430`` reste visible et passe), puis, sur les textes DÉCODÉS (échappements résolus), adresses avec un caractère non ASCII."""
    import io
    import tokenize
    out: list[dict[str, Any]] = []
    kinds = {tokenize.STRING} | ({tokenize.FSTRING_MIDDLE} if hasattr(tokenize, "FSTRING_MIDDLE") else set())
    try:
        for tok in tokenize.generate_tokens(io.StringIO(code).readline):
            if tok.type in kinds and not tok.string.isascii():
                ch = next((c for c in tok.string if non_latin_letter(c)), None)
                if ch:
                    out.append({"severity": "error", "line": tok.start[0], "col": tok.start[1] + 1,
                                "message": f"Texte avec une lettre non latine U+{ord(ch):04X} ({unicodedata.name(ch, '?').title()[:60]}) : elle peut "
                                           "imiter une lettre latine (adresse ou nom voisins). Écrivez un échappement (\\u....) si elle est voulue."})
                    if len(out) >= limit:
                        return out
    except (tokenize.TokenError, SyntaxError, ValueError, MemoryError, RecursionError, IndentationError):
        pass
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return out
    for line, text in _constants(tree):
        if not text.isascii() and is_address(text[:2000]) and ("://" in text or len(text) <= 300):
            bad = next(ch for ch in text if not ch.isascii())
            out.append({"severity": "error", "line": line, "col": 0,
                        "message": f"Adresse avec un caractère non ASCII U+{ord(bad):04X} : un nom de domaine voisin peut s'y cacher. Écrivez "
                                   "l'adresse en ASCII (punycode « xn-- » pour un domaine international)."})
            if len(out) >= limit:
                break
    return out
