"""Exécution du code d'un fournisseur LLM par code (L90). DANS le processus du serveur, SANS bac à sable (D-L90-01).

Contrat du code (documenté dans ``docs/dev/22-fournisseur-llm-code.md``) :

    def create_provider(ctx):            # appelée une fois par version du code (cache par empreinte SHA-256)
        return MonFournisseur(ctx)       # objet avec complete(req) et/ou stream(req), context_limit, output_limit

- ``ctx`` (``Context``) : ``env`` (variables DÉCLARÉES présentes seulement), ``model``, ``extra``, ``log(msg)``,
  ``post_json(url, headers, payload)`` (appel HTTP par ``netguard`` avec masquage des secrets), ``provider_id``, ``project_id``.
- ``req`` (``Request``) : ``system``, ``messages`` (``[{role, content}]``), ``max_tokens``, ``json_schema``, ``tools`` (None si
  l'appelant n'en propose pas), ``cancel`` (``CancelToken``), ``usage`` (``Usage.record``), ``log``.
- ``complete(req)`` rend du texte, ou ``{"text": ..., "tool_calls": [...], "usage": {...}}`` ; ``stream(req)`` est un générateur
  de morceaux de texte. Un seul des deux suffit : l'adaptateur dérive l'autre.

Bornes : délai par appel (``timeout_s`` du fournisseur), appels simultanés (``ONTOFORGE_CUSTOM_LLM_CONCURRENCY``, 8, et par
fournisseur ``ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROVIDER``, 2 : L93, SEC-L90-11), taille de la réponse
(``ONTOFORGE_CUSTOM_LLM_RESPONSE_MAX``, 200 000 caractères). Un délai dépassé lève le jeton d'annulation et rend une erreur : le fil du
code n'est PAS tué (Python ne le permet pas) ; il occupe ses places jusqu'à sa fin. Trois délais dépassés de suite éteignent le
fournisseur (L93, SEC-L90-11).

L93 (SEC-L90-02) : TOUT accès à l'objet rendu par le code (attributs, méthodes, conversion du résultat en texte) et la mise en forme
de ses exceptions ont lieu dans le fil borné ; le fil de la requête ne reçoit que des valeurs Python simples (str, int, list, dict).
L94 (SEC-L93-01) : même règle pour les objets que le code REÇOIT (``req.usage``, ``req.cancel``, ``ctx``) : le cliché de l'usage est
pris dans le fil borné et rendu en tuple de types exacts ; l'annulation passe par un ``threading.Event`` interne que le fil de la requête
garde pour lui (le code reçoit un jeton à ``__slots__``) ; les valeurs masquées et le journal viennent du ``Handle``, jamais de ``ctx``.
"""
from __future__ import annotations

import ast
import base64
import builtins
import io
import json
import math
import linecache
import logging
import os
import queue
import threading
import time
import tokenize
import traceback
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Callable, Iterator, Optional

from ..assistant.providers.base import LLMError
from . import model as m
from . import textguard

log = logging.getLogger("ontoforge.llmcustom")
FACTORY = "create_provider"


def response_max() -> int:
    return m._env_int("ONTOFORGE_CUSTOM_LLM_RESPONSE_MAX", 200_000, 1_000, 2_000_000)


def concurrency() -> int:
    return m._env_int("ONTOFORGE_CUSTOM_LLM_CONCURRENCY", 8, 1, 64)


def concurrency_per_project() -> int:
    """L94 (SEC-L93-07) : appels simultanés de TOUS les fournisseurs d'un projet (4 par défaut) : les fournisseurs bloqués d'un projet
    ne prennent pas toutes les places de l'instance."""
    return m._env_int("ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROJECT", 4, 1, 64)


def calls_archives() -> int:
    """L94 (SEC-L93-07) : archives gardées du journal des exécutions (``calls.1.jsonl`` … ``calls.N.jsonl``), 1 par défaut, 0 à 20."""
    return m._env_int("ONTOFORGE_CUSTOM_LLM_CALLS_ARCHIVES", 1, 0, 20)


def calls_max_bytes() -> int:
    """Taille d'un journal des exécutions avant rotation (``ONTOFORGE_CUSTOM_LLM_CALLS_MAX_BYTES``, 2 Mo par défaut)."""
    return m._env_int("ONTOFORGE_CUSTOM_LLM_CALLS_MAX_BYTES", CALLS_MAX_BYTES, 1_000, 1_000_000_000) if os.environ.get(
        "ONTOFORGE_CUSTOM_LLM_CALLS_MAX_BYTES") else CALLS_MAX_BYTES


def concurrency_per_provider() -> int:
    """L93 (SEC-L90-11) : appels simultanés d'UN fournisseur (2 par défaut) : un code bloqué ne prend pas toutes les places."""
    return m._env_int("ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROVIDER", 2, 1, 64)


AUTO_DISABLE_AFTER = 3          # L93 (SEC-L90-11) : délais dépassés consécutifs avant extinction automatique
MAX_TOKENS_PER_RECORD = 10 ** 9  # L93 (SEC-L90-04) : bornes de l'usage déclaré par appel
MAX_COST_PER_RECORD = 10 ** 6
MAX_TOTAL = 10 ** 15

_slots_lock = threading.Lock()
_slots_used = 0
_slots_by: dict[str, int] = {}
_slots_by_project: dict[str, int] = {}   # L94 (SEC-L93-07)
_overdue: dict[str, int] = {}     # places d'un fournisseur tenues par des appels qui ont dépassé leur délai (code qui ignore l'annulation)


class CustomCodeError(LLMError):
    """Erreur d'un fournisseur par code. ``public`` : message sans détail pour un compte non administrateur ; ``str`` : détail masqué."""

    def __init__(self, message: str, *, kind: str = "call", line: Optional[int] = None, public: Optional[str] = None) -> None:
        super().__init__(message)
        self.kind, self.line = kind, line
        self.public = public or message


class Cancelled(Exception):
    """Levée par ``CancelToken.raise_if_cancelled`` : l'appel a été annulé (délai dépassé)."""


class CancelToken:
    """Jeton remis au code (``req.cancel``). L94 (SEC-L93-01) : ``__slots__`` (méthodes non remplaçables sur l'instance) ; le fil de la
    requête n'appelle JAMAIS le jeton : il lève l'événement interne qu'il a créé et gardé (``run_bounded(cancel=<Event>)``)."""
    __slots__ = ("_ev",)

    def __init__(self, ev: Optional[threading.Event] = None) -> None:
        self._ev = ev if ev is not None else threading.Event()

    @property
    def cancelled(self) -> bool:
        return self._ev.is_set()

    def cancel(self) -> None:
        self._ev.set()

    def raise_if_cancelled(self) -> None:
        if self._ev.is_set():
            raise Cancelled("appel annulé")

    def wait(self, seconds: float) -> bool:
        """Attend ``seconds`` ou l'annulation ; vrai si annulé (à utiliser à la place de ``time.sleep``)."""
        return self._ev.wait(seconds)


@dataclass(slots=True)
class Usage:
    """Usage déclaré par le code (rien n'est compté automatiquement, comme dans Curiosity). ``__slots__`` (L94) : ``record`` et
    ``snapshot`` ne sont pas remplaçables sur l'instance ; le cliché est de toute façon pris dans le fil borné (``snap_tuple``)."""
    input_tokens: int = 0
    output_tokens: int = 0
    cost: float = 0.0
    currency: str = ""
    calls: int = 0

    def record(self, input_tokens: Any = None, output_tokens: Any = None, cost: Any = None, currency: str = "") -> None:
        """Valeurs bornées (L93, SEC-L90-04) : nombres finis et positifs seulement, 10^9 jetons et 10^6 de coût au plus par appel."""
        self.input_tokens = _clamp_int(_clamp_int(self.input_tokens) + _num(input_tokens, MAX_TOKENS_PER_RECORD))
        self.output_tokens = _clamp_int(_clamp_int(self.output_tokens) + _num(output_tokens, MAX_TOKENS_PER_RECORD))
        self.cost = _clamp_float(_clamp_float(self.cost) + _num(cost, MAX_COST_PER_RECORD, integer=False))
        if currency and type(currency) is str:
            self.currency = "".join(ch for ch in currency[:8] if ch.isalnum() or ch in "$€£¥")
        self.calls = _clamp_int(_clamp_int(self.calls) + 1)

    def snapshot(self) -> dict[str, Any]:
        """Copie en types simples bornés."""
        cur = self.currency if type(self.currency) is str else ""
        return {"input_tokens": _clamp_int(self.input_tokens), "output_tokens": _clamp_int(self.output_tokens),
                "cost": _clamp_float(self.cost), "currency": str.__str__(cur)[:8], "calls": _clamp_int(self.calls)}


SNAP_KEYS = ("input_tokens", "output_tokens", "cost", "currency", "calls")
EMPTY_SNAP = (0, 0, 0.0, "", 0)


def snap_tuple(u: Any) -> tuple:
    """L94 (SEC-L93-01) : cliché de l'usage, appelé DANS le fil borné (``u.snapshot`` peut avoir été remplacé par le code) ; rend un
    tuple de types exacts. Ce que le code y met de bizarre donne des zéros."""
    try:
        d = u.snapshot() if isinstance(u, Usage) else {}
        if not isinstance(d, dict):
            return EMPTY_SNAP
        cur = d.get("currency")
        return (_clamp_int(d.get("input_tokens")), _clamp_int(d.get("output_tokens")), _clamp_float(d.get("cost")),
                _text(cur, 8) if isinstance(cur, str) else "", _clamp_int(d.get("calls")))
    except Cancelled:
        raise
    except Exception:  # noqa: BLE001
        return EMPTY_SNAP


def snap_dict(t: Any) -> dict[str, Any]:
    """Côté fil de la requête : tuple rendu par le fil borné -> dict, avec des contrôles de type EXACT seulement (aucun appel de méthode
    d'un objet étranger : ni ``__eq__`` ni ``__hash__`` ni ``__str__``)."""
    if type(t) is not tuple or len(t) != 5:
        t = EMPTY_SNAP
    a, b, c, cur, n = t
    return {"input_tokens": _clamp_int(a) if type(a) is int else 0, "output_tokens": _clamp_int(b) if type(b) is int else 0,
            "cost": _clamp_float(c) if type(c) in (int, float) else 0.0, "currency": cur[:8] if type(cur) is str else "",
            "calls": _clamp_int(n) if type(n) is int else 0}


def _text(x: Any, n: int) -> str:
    """L94 (SEC-L93-01) : copie EXACTE en ``str`` (une sous-classe de ``str`` rendue par ``__str__`` est recopiée par ``str.__str__``)."""
    return str.__str__(str(x))[:n]


def _type_name(x: Any) -> str:
    """Nom du type d'un objet du code, en ``str`` exact ; à appeler dans le fil borné (métaclasse : ``__name__`` peut être une propriété)."""
    try:
        return _text(type.__getattribute__(type(x), "__name__"), 60)
    except Exception:  # noqa: BLE001
        return "objet"


def _num(x: Any, cap: float, integer: bool = True) -> Any:
    if type(x) not in (int, float):
        try:
            x = float(x) if type(x) is str and len(x) < 40 else 0
        except ValueError:
            x = 0
    if type(x) is float and not math.isfinite(x):
        return 0
    if x <= 0:
        return 0
    x = min(x, cap)
    return int(x) if integer else float(x)


def _clamp_int(v: Any) -> int:
    return int(v) if type(v) in (int, float) and math.isfinite(v) and 0 <= v <= MAX_TOTAL else (MAX_TOTAL if type(v) in (int, float) and v > MAX_TOTAL else 0)


def _clamp_float(v: Any) -> float:
    return round(float(v), 6) if type(v) in (int, float) and math.isfinite(v) and 0 <= v <= MAX_TOTAL else (float(MAX_TOTAL) if type(v) in (int, float) and v > MAX_TOTAL else 0.0)


@dataclass
class Request:
    system: str
    messages: list[dict[str, str]]
    max_tokens: int
    json_schema: Optional[dict[str, Any]]
    tools: Optional[list[dict[str, Any]]]
    cancel: CancelToken
    usage: Usage
    log: Callable[[str], None]


@dataclass
class Context:
    """Argument de ``create_provider``. ``env`` ne contient que les variables DÉCLARÉES et présentes (hors ``repr``, L93 SEC-L90-06)."""
    env: dict[str, str] = field(repr=False)
    model: str
    extra: dict[str, Any]
    provider_id: str
    project_id: str
    log: Callable[[str], None] = field(repr=False, default=print)
    secrets: tuple[str, ...] = field(repr=False, default=())

    def post_json(self, url: str, headers: Optional[dict[str, str]] = None, payload: Any = None, timeout: Optional[float] = None) -> Any:
        """POST JSON par ``netguard`` (adresses internes refusées sauf autorisation de l'instance), erreurs en français masquées."""
        from ..assistant.providers.base import post_json
        try:
            return post_json("Fournisseur par code", url, dict(headers or {}), payload, timeout)
        except LLMError as exc:
            raise LLMError(mask(str(exc), self.secrets)) from None


# ---- masquage -------------------------------------------------------------------------------------------------------------------

def secrets_of(cfg: m.CustomCodeConfig) -> tuple[str, ...]:
    return tuple(v for v in (os.environ.get(n, "") for n in cfg.env) if v and len(v) >= 6)


def _forms(s: str) -> list[str]:
    """Valeur et ses transformations triviales (L93, SEC-L90-06) : inversée, base64 (standard et URL, sans « = »), hexadécimale."""
    b = s.encode("utf-8")
    out = [s, s[::-1], base64.b64encode(b).decode().rstrip("="), base64.urlsafe_b64encode(b).decode().rstrip("="), b.hex()]
    return [x for x in out if len(x) >= 6]


def mask(text: str, secrets: tuple[str, ...] = ()) -> str:
    t = str(text)
    for s in sorted({f for x in secrets for f in _forms(x)}, key=len, reverse=True):
        t = t.replace(s, "***")
    for pat in m.SECRET_PATTERNS[:3]:
        t = pat.sub("***", t)
    return t


# ---- diagnostics de compilation (aucune exécution) ------------------------------------------------------------------------------

def filename(pid: str, cid: str) -> str:
    return f"<llm-custom:{pid}/{cid}>"


LINE_MAX = 500   # L93 (SEC-L90-05) : au-delà, la fin d'une ligne peut se cacher hors de l'écran (retour à la ligne visuel seulement)
_BIDI = textguard.BIDI
_SPACE_OK = textguard.SPACE_OK
_char_issue = textguard.char_issue   # L94 (SEC-L93-02) : partagé avec la configuration (model.py), blancs Lo / So compris


def deceptive(code: str, limit: int = 20) -> list[dict[str, Any]]:
    """L93 (SEC-L90-05) : ce qui peut tromper la relecture humaine, en erreurs BLOQUANTES (approbation et exécution impossibles) :
    caractères bidirectionnels (Trojan Source), invisibles ou de contrôle, identifiants non ASCII (Python les normalise en NFKC :
    « ｅｘｅｃ » est ``exec``), lignes de plus de ``LINE_MAX`` caractères ; L94 (SEC-L93-02) : blancs Lo / So (U+2800, U+3164…), lettres
    non latines dans les textes, caractère non ASCII dans une adresse. Les textes et commentaires peuvent contenir des lettres
    accentuées ; un caractère invisible voulu s'écrit avec un échappement (``"\\u200b"``)."""
    out: list[dict[str, Any]] = []
    seen: set[tuple[int, str]] = set()
    for i, line in enumerate(code.split("\n"), 1):
        if len(line) > LINE_MAX:
            out.append({"severity": "error", "line": i, "col": LINE_MAX,
                        "message": f"Ligne de {len(line)} caractères ({LINE_MAX} au plus) : sa fin pourrait échapper à la relecture."})
        for j, ch in enumerate(line):
            kind = _char_issue(ch)
            if kind and (i, kind) not in seen:
                seen.add((i, kind))
                what = ("caractère Unicode bidirectionnel" if kind == "bidi" else "caractère Unicode invisible ou de contrôle")
                out.append({"severity": "error", "line": i, "col": j + 1,
                            "message": f"{what} U+{ord(ch):04X} : le code affiché ne serait pas le code exécuté. Retirez-le ou écrivez un échappement."})
        if len(out) >= limit:
            return out
    try:
        for tok in tokenize.generate_tokens(io.StringIO(code).readline):
            if tok.type == tokenize.NAME and not tok.string.isascii():
                out.append({"severity": "error", "line": tok.start[0], "col": tok.start[1] + 1,
                            "message": f"Identifiant Unicode non ASCII « {tok.string[:40]} » : Python le normalise (NFKC) et peut exécuter "
                                       f"« {unicodedata.normalize('NFKC', tok.string)[:40]} ». Identifiants ASCII seulement."})
                if len(out) >= limit:
                    break
    except (tokenize.TokenError, SyntaxError, ValueError, MemoryError, RecursionError, IndentationError):
        pass
    if len(out) < limit:   # L94 (SEC-L93-02) : homoglyphes dans les textes, adresses non ASCII
        out += textguard.code_string_issues(code, limit - len(out))
    return out


def diagnostics(code: str, fname: str = "<llm-custom>") -> list[dict[str, Any]]:
    """Erreurs et avertissements du code, SANS l'exécuter : syntaxe (``compile``), fabrique absente, clé littérale, code trompeur
    (L93, SEC-L90-05). Ne lève jamais : code pathologique (pile de l'analyseur, récursion) = diagnostic d'erreur (L93, SEC-L90-09)."""
    try:
        return _diagnostics(code, fname)
    except (MemoryError, RecursionError) as exc:
        return [{"severity": "error", "line": 1, "col": 0, "message": f"Code illisible (trop imbriqué : {type(exc).__name__})."}]


def _diagnostics(code: str, fname: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    try:
        tree = ast.parse(code, fname)
        compile(tree, fname, "exec")
    except SyntaxError as exc:
        return [{"severity": "error", "line": exc.lineno or 1, "col": exc.offset or 0, "message": f"Erreur de syntaxe : {exc.msg}"}] + deceptive(code)
    except (ValueError, RecursionError, MemoryError) as exc:
        return [{"severity": "error", "line": 1, "col": 0, "message": f"Code illisible : {type(exc).__name__}"}]
    names = set()
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names.add(node.name)
        elif isinstance(node, ast.Assign):
            names.update(t.id for t in node.targets if isinstance(t, ast.Name))
    if FACTORY not in names:
        out.append({"severity": "error", "line": 1, "col": 0,
                    "message": f"Fonction « {FACTORY}(ctx) » absente au premier niveau du code : elle doit rendre le fournisseur."})
    line = m.literal_secret(code)
    if line:
        out.append({"severity": "error", "line": line, "col": 0,
                    "message": "Clé littérale dans le code : déclarez une variable d'environnement et lisez ctx.env[...]."})
    return out + deceptive(code)


# ---- exécution bornée dans un fil -------------------------------------------------------------------------------------------------

def _acquire(key: str = "") -> None:
    global _slots_used
    with _slots_lock:
        if _slots_used >= concurrency():
            raise CustomCodeError("Fournisseur par code : trop d'appels en cours (un appel précédent n'est peut-être pas terminé ; "
                                  "un code qui ignore l'annulation garde sa place jusqu'au redémarrage du serveur).", kind="busy")
        if key and _slots_by.get(key, 0) >= concurrency_per_provider():
            stuck = _overdue.get(key, 0) >= concurrency_per_provider()
            raise CustomCodeError("Fournisseur par code : trop d'appels en cours pour CE fournisseur (un appel précédent n'est peut-être "
                                  "pas terminé ; redémarrer le serveur libère les places d'un code bloqué).", kind="stuck" if stuck else "busy")
        proj = key.partition("/")[0]
        if key and _slots_by_project.get(proj, 0) >= concurrency_per_project():
            raise CustomCodeError("Fournisseur par code : trop d'appels en cours pour les fournisseurs de CE projet (un appel précédent "
                                  "n'est peut-être pas terminé ; redémarrer le serveur libère les places d'un code bloqué).", kind="busy")
        _slots_used += 1
        if key:
            _slots_by[key] = _slots_by.get(key, 0) + 1
            _slots_by_project[proj] = _slots_by_project.get(proj, 0) + 1


def _release(key: str = "") -> None:
    global _slots_used
    with _slots_lock:
        _slots_used = max(0, _slots_used - 1)
        if key:
            n = _slots_by.get(key, 0) - 1
            if n > 0:
                _slots_by[key] = n
            else:
                _slots_by.pop(key, None)
            proj = key.partition("/")[0]
            n = _slots_by_project.get(proj, 0) - 1
            if n > 0:
                _slots_by_project[proj] = n
            else:
                _slots_by_project.pop(proj, None)


def _line_of(exc: BaseException, fname: str) -> Optional[int]:
    line = None
    for fr in traceback.extract_tb(exc.__traceback__):
        if fr.filename == fname:
            line = fr.lineno
    return line


def _rebuild(exc: CustomCodeError, secrets: tuple[str, ...], stage: str) -> CustomCodeError:
    """L94 (SEC-L93-01) : un ``CustomCodeError`` qui sort du code (le code peut en lever un, ou une sous-classe à propriétés hostiles)
    est RECONSTRUIT dans le fil borné, champs recopiés en types exacts et masqués ; le fil de la requête ne reçoit que notre objet."""
    try:
        msg = mask(_text(exc.args[0] if exc.args else "", 600), secrets)[:600]
        pub = mask(_text(exc.public, 400), secrets)[:400]
        kind = _text(exc.kind, 40)
        line = exc.line if type(exc.line) is int else None
        return CustomCodeError(_text(msg, 600), kind=kind, line=line, public=_text(pub, 400))
    except BaseException:  # noqa: BLE001
        return CustomCodeError(f"Fournisseur par code : erreur {stage}.", kind=stage)


def _wrap(exc: BaseException, fname: str, secrets: tuple[str, ...], name: str, stage: str) -> CustomCodeError:
    """Erreur du code mise en forme, valeurs déclarées masquées. Appelée DANS le fil borné (L93, SEC-L90-02) : ``str(exc)`` ou le nom
    du type peuvent exécuter du code de l'administrateur ; s'ils échouent, message générique."""
    if isinstance(exc, CustomCodeError):
        return _rebuild(exc, secrets, stage)
    tname = _type_name(exc)
    try:
        line = _line_of(exc, fname)
    except Exception:  # noqa: BLE001
        line = None
    where = f" (ligne {line})" if type(line) is int else ""
    try:
        text = _text(mask(_text(exc, 2000), secrets), 300)
    except BaseException:  # noqa: BLE001 — __str__ du code qui échoue : rien de son contenu
        text = "(message illisible)"
    msg = text if isinstance(exc, LLMError) else f"{tname} : {text}"   # erreur déjà en français (ctx.post_json) : gardée, masquée
    return CustomCodeError(f"Fournisseur par code « {name} » : erreur {stage}{where} — {msg}", kind=stage, line=line,
                           public=f"Fournisseur par code « {name} » : erreur {stage} ({tname}). "
                                  "Un administrateur peut le tester dans Paramètres > LLM.")


def run_bounded(fn: Callable[[], Any], timeout: float, cancel: threading.Event, *, fname: str, secrets: tuple[str, ...], name: str,
                stage: str, key: str = "") -> Any:
    """Exécute ``fn`` dans un fil démon ; au-delà de ``timeout`` : annulation demandée et erreur (le fil n'est pas tué).
    ``fn`` doit rendre une valeur simple (aucun objet du code) : le fil de la requête ne touche jamais l'objet du fournisseur.
    Toute exception est mise en forme et masquée dans le fil (L93, SEC-L90-02). ``key`` : place par fournisseur (SEC-L90-11).
    ``cancel`` (L94, SEC-L93-01) : l'événement INTERNE derrière le jeton du code, jamais le jeton lui-même."""
    if type(cancel) is not threading.Event:
        raise TypeError("run_bounded : événement d'annulation interne attendu")
    _acquire(key)
    box: dict[str, Any] = {}
    done = threading.Event()

    def target() -> None:
        try:
            box["v"] = fn()
        except Cancelled:
            box["e"] = CustomCodeError(f"Fournisseur par code « {name} » : appel annulé.", kind="cancelled")
        except BaseException as exc:  # noqa: BLE001 — tout échec du code de l'administrateur est rapporté, jamais propagé brut
            try:
                box["e"] = _wrap(exc, fname, secrets, name, stage)
            except BaseException:  # noqa: BLE001
                box["e"] = CustomCodeError(f"Fournisseur par code « {name} » : erreur {stage}.", kind=stage)
        finally:
            with _slots_lock:
                if box.get("overdue") and key:
                    n = _overdue.get(key, 0) - 1
                    if n > 0:
                        _overdue[key] = n
                    else:
                        _overdue.pop(key, None)
                done.set()
            _release(key)

    th = threading.Thread(target=target, name=f"llm-custom-{name[:20]}", daemon=True)
    th.start()
    if not done.wait(timeout):
        cancel.set()
        with _slots_lock:
            if not done.is_set() and key:
                box["overdue"] = True
                _overdue[key] = _overdue.get(key, 0) + 1
        raise CustomCodeError(f"Fournisseur par code « {name} » : délai dépassé ({timeout:.0f} s) ; annulation demandée au code.",
                              kind="timeout")
    if "e" in box:
        raise box["e"]
    return box.get("v")


# ---- chargement (exec du code, puis fabrique) ------------------------------------------------------------------------------------

_cache: dict[tuple, Any] = {}
_cache_lock = threading.Lock()
CACHE_MAX = 32


def clear_cache() -> None:
    with _cache_lock:
        _cache.clear()


def _key(cfg: m.CustomCodeConfig, pid: str) -> tuple:
    return (pid, cfg.id, cfg.sha, cfg.model, json.dumps(cfg.extra, sort_keys=True), tuple(cfg.env),
            tuple(os.environ.get(n, "") for n in cfg.env))


def _context(cfg: m.CustomCodeConfig, pid: str) -> Context:
    sec = secrets_of(cfg)

    def say(msg: Any) -> None:
        log.info("fournisseur par code %s/%s : %s", pid, cfg.id, mask(str(msg), sec)[:500])
    env = {n: os.environ[n] for n in cfg.env if os.environ.get(n)}
    return Context(env=env, model=cfg.model, extra=dict(cfg.extra), provider_id=cfg.full_id(pid), project_id=pid, log=say, secrets=sec)


@dataclass(frozen=True)
class Handle:
    """Ce que le fil de la requête garde de l'objet du code (L93, SEC-L90-02) : les deux méthodes (appelées seulement dans le fil
    borné) et les limites déjà converties en entiers. Les attributs de l'objet sont lus UNE fois, au chargement, dans le fil borné."""
    complete: Optional[Callable[..., Any]]
    stream: Optional[Callable[..., Any]]
    context_limit: Optional[int]
    output_limit: Optional[int]
    secrets: tuple[str, ...] = ()                      # L94 (SEC-L93-01) : valeurs à masquer, gardées HORS de ``ctx`` (modifiable par le code)
    log: Callable[[str], None] = print                 # journal du fournisseur (``say``), idem


def _limit(v: Any) -> Optional[int]:
    if type(v) in (int, float) and math.isfinite(v) and v > 0:
        return int(min(v, 10 ** 9))
    return None


def slot_key(pid: str, cid: str) -> str:
    return f"{pid}/{cid}"


def instantiate(cfg: m.CustomCodeConfig, pid: str, *, use_cache: bool = True) -> tuple[Handle, Context]:
    """Exécute le code (dans le processus) et appelle ``create_provider(ctx)``, dans le fil borné. Le résultat est gardé par empreinte."""
    k = _key(cfg, pid)
    if use_cache:
        with _cache_lock:
            hit = _cache.get(k)
        if hit is not None:
            return hit
    from . import packages
    packages.activate()
    fname = filename(pid, cfg.id)
    diags = [d for d in diagnostics(cfg.code, fname) if d["severity"] == "error"]
    if diags:
        d = diags[0]
        raise CustomCodeError(f"Fournisseur par code « {cfg.name} » : {d['message']} (ligne {d['line']}).", kind="syntax", line=d["line"],
                              public=f"Fournisseur par code « {cfg.name} » : code invalide.")
    ctx = _context(cfg, pid)
    lines = cfg.code.splitlines(True)
    linecache.cache[fname] = (len(cfg.code), None, lines, fname)   # lignes dans les traces d'erreur

    def build() -> Handle:
        ns: dict[str, Any] = {"__name__": f"ontoforge_llm_custom_{cfg.id.replace('-', '_')}", "__builtins__": builtins, "__file__": fname}
        exec(compile(cfg.code, fname, "exec"), ns)  # noqa: S102 — exécution voulue (D-L90-01), après approbation (D-L90-06)
        factory = ns.get(FACTORY)
        if not callable(factory):
            raise CustomCodeError(f"Fournisseur par code « {cfg.name} » : « {FACTORY} » n'est pas une fonction.", kind="load")
        obj = factory(ctx)
        comp, strm = getattr(obj, "complete", None), getattr(obj, "stream", None)
        comp, strm = (comp if callable(comp) else None), (strm if callable(strm) else None)
        if comp is None and strm is None:
            raise CustomCodeError(f"Fournisseur par code « {cfg.name} » : l'objet rendu par {FACTORY} n'a ni complete(req) ni stream(req).",
                                  kind="load")
        return Handle(complete=comp, stream=strm, context_limit=_limit(getattr(obj, "context_limit", None)),
                      output_limit=_limit(getattr(obj, "output_limit", None)))

    secrets, say = ctx.secrets, ctx.log   # lus AVANT de remettre ctx au code
    h = run_bounded(build, cfg.timeout_s, threading.Event(), fname=fname, secrets=secrets, name=cfg.name, stage="au chargement",
                    key=slot_key(pid, cfg.id))
    if type(h) is not Handle:
        raise CustomCodeError(f"Fournisseur par code « {cfg.name} » : chargement incomplet.", kind="load")
    h = Handle(complete=h.complete, stream=h.stream, context_limit=h.context_limit if type(h.context_limit) is int else None,
               output_limit=h.output_limit if type(h.output_limit) is int else None, secrets=secrets, log=say)
    if use_cache:
        with _cache_lock:
            if len(_cache) >= CACHE_MAX:
                _cache.pop(next(iter(_cache)))
            _cache[k] = (h, ctx)
    return h, ctx


# ---- adaptateur vers l'interface Provider de l'assistant -------------------------------------------------------------------------

def _plain(x: Any, depth: int = 0) -> Any:
    """Copie en types JSON simples (appelée dans le fil borné) : rien de l'objet du code ne sort du fil. L94 (SEC-L93-01) : textes et
    clés recopiés par ``str.__str__`` (une sous-classe de ``str`` ne traverse pas)."""
    if x is None or type(x) in (bool, int):
        return x
    if type(x) is str:
        return x[:2000]
    if type(x) is float:
        return x if math.isfinite(x) else None
    if depth > 6:
        return None
    if isinstance(x, dict):
        return {_text(k, 200): _plain(v, depth + 1) for k, v in list(x.items())[:200]}
    if isinstance(x, (list, tuple)):
        return [_plain(v, depth + 1) for v in list(x)[:200]]
    return _text(x, 2000)


def _text_of(res: Any, usage: Usage) -> tuple[str, list[Any]]:
    """Résultat de ``complete`` -> (texte, appels d'outils) en types simples. Appelée DANS le fil borné (L93, SEC-L90-02).
    ``usage`` : l'objet créé par l'adaptateur (pas ``req.usage``, que le code peut réaffecter)."""
    if isinstance(res, str):
        return str.__str__(res), []
    if isinstance(res, dict):
        u = res.get("usage")
        if isinstance(u, dict):
            usage.record(u.get("input_tokens"), u.get("output_tokens"), u.get("cost"), _text(u.get("currency") or "", 40))
        calls = res.get("tool_calls") or []
        text = res.get("text") or ""
        return (str.__str__(text) if isinstance(text, str) else _text(text, 10 ** 7)), (_plain(list(calls))[:50] if isinstance(calls, list) else [])
    t = getattr(res, "text", None)
    if isinstance(t, str):
        return str.__str__(t), _plain(list(getattr(res, "tool_calls", None) or []))[:50]
    raise TypeError(f"complete(req) doit rendre du texte ou {{'text': ...}}, pas {_type_name(res)}")


class CodeProvider:
    """Fournisseur de l'assistant (``Provider``) adossé au code d'un administrateur. ``detail`` : messages d'erreur détaillés (admin).
    ``actor`` / ``track`` (L93) : compte qui déclenche l'exécution (journal des exécutions, SEC-L90-08) et suivi des délais dépassés
    (extinction automatique, SEC-L90-11) ; ``track`` est faux pour « Tester » (brouillon de l'éditeur)."""
    name = "custom_code"

    def __init__(self, cfg: m.CustomCodeConfig, pid: str, detail: bool = False, use_cache: bool = True, *, actor: str = "",
                 track: bool = False) -> None:
        self.cfg, self.pid, self.detail, self.use_cache = cfg, pid, detail, use_cache
        self.actor, self.track = actor, track
        self.timeout_s: Optional[float] = None
        self.last_usage: Optional[dict[str, Any]] = None   # L94 : cliché en types simples (``snap_dict``), plus l'objet ``Usage``
        self.last_tool_calls: list[Any] = []
        self.display_name = cfg.name

    @property
    def model(self) -> str:
        return self.cfg.model or "custom"

    @property
    def configured(self) -> bool:
        return self.cfg.configured

    def _timeout(self) -> float:
        return float(self.timeout_s or self.cfg.timeout_s)

    def _key(self) -> str:
        return slot_key(self.pid, self.cfg.id)

    def _err(self, exc: CustomCodeError) -> LLMError:
        return exc if self.detail else LLMError(exc.public)

    def _unexpected(self, exc: BaseException) -> CustomCodeError:
        """Jamais de message brut (L94, SEC-L93-01) ; nom du type seulement s'il n'a pas de métaclasse (lecture sans code étranger)."""
        tname = type(exc).__name__ if type(type(exc)) is type else "Exception"
        return CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : échec inattendu ({tname}).", kind="call")

    def _load(self) -> tuple[Handle, Context]:
        return instantiate(self.cfg, self.pid, use_cache=self.use_cache)

    def limits(self) -> dict[str, Optional[int]]:
        try:
            h, _ = self._load()
        except CustomCodeError as exc:
            raise self._err(exc) from None
        return {"context_limit": h.context_limit, "output_limit": h.output_limit}

    def _request(self, h: Handle, system: str, messages: list[dict[str, str]], max_tokens: int, json_schema: Any,
                 tools: Any) -> tuple[Request, Usage, threading.Event]:
        """Requête remise au code, plus ce que l'adaptateur garde pour lui (L94, SEC-L93-01) : l'``Usage`` (lu dans le fil borné) et
        l'événement d'annulation interne (seul objet que le fil de la requête lève)."""
        max_tokens = int(max_tokens)
        if h.output_limit:
            max_tokens = min(max_tokens, h.output_limit)
        ev, usage = threading.Event(), Usage()
        req = Request(system=system, messages=[dict(x) for x in messages], max_tokens=max_tokens, json_schema=json_schema,
                      tools=tools, cancel=CancelToken(ev), usage=usage, log=h.log)
        return req, usage, ev

    def _finish(self, snap: Any) -> None:
        d = snap_dict(snap)
        self.last_usage = d
        record_usage(self.pid, self.cfg.id, d)

    def _outcome(self, kind: str, t0: float) -> None:
        """Journal des exécutions et extinction automatique ; ne lève jamais (L94, SEC-L93-01)."""
        if not self.track:
            return
        try:
            note_outcome(self, kind if type(kind) is str else "call", t0)
        except Exception as exc:  # noqa: BLE001
            log.warning("suivi du fournisseur par code %s/%s non écrit (%s)", self.pid, self.cfg.id,
                        type(exc).__name__ if type(type(exc)) is type else "Exception")

    def complete(self, system: str, messages: list[dict[str, str]], max_tokens: int = 4096,
                 json_schema: Optional[dict[str, Any]] = None, tools: Optional[list[dict[str, Any]]] = None) -> str:
        from ..assistant.providers.base import schema_hint
        t0 = time.monotonic()
        try:
            try:
                h, _ctx = self._load()
                req, usage, ev = self._request(h, schema_hint(system, json_schema), messages, max_tokens, json_schema, tools)
                fname = filename(self.pid, self.cfg.id)
                cap = response_max()
                if h.complete is not None:
                    fn = h.complete

                    def call() -> tuple[str, list[Any], tuple]:
                        text_, calls_ = _text_of(fn(req), usage)
                        return text_, calls_, snap_tuple(usage)   # L94 (SEC-L93-01) : cliché pris DANS le fil borné
                    out = run_bounded(call, self._timeout(), ev, fname=fname, secrets=h.secrets, name=self.cfg.name,
                                      stage="pendant l'appel", key=self._key())
                    if not (type(out) is tuple and len(out) == 3 and type(out[0]) is str and type(out[1]) is list):
                        raise CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : réponse illisible.", kind="call")
                    text, calls, snap = out
                else:
                    box: dict[str, Any] = {}
                    text, calls = "".join(self._stream(h, req, usage, ev, box)), []
                    snap = box.get("usage")
                if len(text) > cap:
                    raise CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : réponse trop longue ({len(text)} caractères, {cap} au plus).",
                                          kind="bounds")
                self.last_tool_calls = calls[:50]
                self._finish(snap)
            except CustomCodeError:
                raise
            except Exception as exc:  # noqa: BLE001 — L93/L94 : jamais d'exception brute (500, journal du serveur)
                raise self._unexpected(exc) from None
        except CustomCodeError as exc:
            self._outcome(exc.kind, t0)
            raise self._err(exc) from None
        self._outcome("ok", t0)
        return text

    def stream(self, system: str, messages: list[dict[str, str]], max_tokens: int = 4096,
               json_schema: Optional[dict[str, Any]] = None, tools: Optional[list[dict[str, Any]]] = None) -> Iterator[str]:
        """Chemin streaming : morceaux de texte au fil de l'eau. Sans ``stream`` dans le code : un seul morceau (``complete``)."""
        from ..assistant.providers.base import schema_hint
        t0 = time.monotonic()
        try:
            h, _ctx = self._load()
        except CustomCodeError as exc:
            self._outcome(exc.kind, t0)
            raise self._err(exc) from None
        if h.stream is None:
            yield self.complete(system, messages, max_tokens, json_schema, tools)
            return
        try:
            try:
                req, usage, ev = self._request(h, schema_hint(system, json_schema), messages, max_tokens, json_schema, tools)
                box: dict[str, Any] = {}
                yield from self._stream(h, req, usage, ev, box)
                self._finish(box.get("usage"))
            except CustomCodeError:
                raise
            except Exception as exc:  # noqa: BLE001 — L94 (SEC-L93-01) : jamais d'exception brute
                raise self._unexpected(exc) from None
        except CustomCodeError as exc:
            self._outcome(exc.kind, t0)
            raise self._err(exc) from None
        self._outcome("ok", t0)

    def _stream(self, h: Handle, req: Request, usage: Usage, ev: threading.Event, box: dict[str, Any]) -> Iterator[str]:
        """Morceaux du générateur du code, lus dans le fil borné et passés par une file. ``box["usage"]`` : cliché (tuple) pris dans le
        fil borné à la fin du générateur. ``ev`` : événement d'annulation interne (le fil de la requête ne touche pas ``req.cancel``)."""
        q: "queue.Queue[tuple[str, Any]]" = queue.Queue(maxsize=256)
        fname = filename(self.pid, self.cfg.id)
        cap, total = response_max(), 0
        deadline = time.monotonic() + self._timeout()
        gen_fn = h.stream

        def pump() -> tuple:
            for chunk in gen_fn(req):
                if ev.is_set():
                    break
                if not isinstance(chunk, str):
                    q.put(("bad", _type_name(chunk)))   # L94 (SEC-L93-01) : nom converti en str exact ICI, dans le fil borné
                    return EMPTY_SNAP
                chunk = str.__str__(chunk)   # texte simple : rien de l'objet du code ne sort du fil
                while not ev.is_set():
                    try:
                        q.put(("c", chunk), timeout=0.2)
                        break
                    except queue.Full:
                        continue
            return snap_tuple(usage)

        def run() -> None:
            try:
                snap = run_bounded(pump, max(1.0, deadline - time.monotonic()) + 1.0, ev, fname=fname, secrets=h.secrets,
                                   name=self.cfg.name, stage="pendant le flux", key=self._key())
                q.put(("end", snap))
            except CustomCodeError as exc:
                q.put(("err", exc))
            except BaseException:  # noqa: BLE001
                q.put(("err", CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : erreur pendant le flux.", kind="pendant le flux")))

        threading.Thread(target=run, daemon=True).start()
        try:
            while True:
                left = deadline - time.monotonic()
                if left <= 0:
                    ev.set()
                    raise CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : délai dépassé ({self._timeout():.0f} s) pendant le flux.",
                                          kind="timeout")
                try:
                    kind, v = q.get(timeout=min(left, 1.0))
                except queue.Empty:
                    continue
                if kind == "end":
                    box["usage"] = v
                    return
                if kind == "err":
                    raise v if type(v) is CustomCodeError else CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : erreur pendant le flux.",
                                                                               kind="pendant le flux")
                if kind == "bad":
                    ev.set()
                    raise CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : stream(req) doit produire du texte, pas "
                                          f"{v if type(v) is str else 'objet'}.", kind="call")
                if type(v) is not str:
                    continue
                total += len(v)
                if total > cap:
                    ev.set()
                    raise CustomCodeError(f"Fournisseur par code « {self.cfg.name} » : réponse trop longue ({cap} caractères au plus).", kind="bounds")
                yield v
        finally:
            ev.set()   # fin normale, erreur ou appelant qui cesse de lire : le code est prié de s'arrêter


# ---- journal des exécutions et extinction automatique (L93 : SEC-L90-08, SEC-L90-11) ---------------------------------------------

_timeouts: dict[tuple[str, str, str], int] = {}
_timeouts_lock = threading.Lock()
CALLS_MAX_BYTES = 2_000_000


def calls_path():
    from ..settings import crypto
    return crypto.data_dir() / "llm-custom" / "calls.jsonl"


def log_call(prov: "CodeProvider", outcome: str, ms: int) -> None:
    """Une ligne par exécution par un utilisateur : qui, quand, projet, fournisseur, empreinte, issue, durée. Jamais de contenu."""
    row = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "actor": prov.actor or "?", "project": prov.pid,
           "provider": prov.cfg.id, "sha256": prov.cfg.sha, "outcome": outcome, "ms": ms}
    log.info("fournisseur par code exécuté : %s", json.dumps(row, ensure_ascii=False))
    with _usage_lock:
        try:
            p = calls_path()
            p.parent.mkdir(parents=True, exist_ok=True)
            if p.exists() and p.stat().st_size > calls_max_bytes():
                keep = calls_archives()   # L94 (SEC-L93-07) : calls.1 (le plus récent) … calls.N ; 0 = aucune archive
                if keep == 0:
                    p.unlink()
                else:
                    for i in range(keep - 1, 0, -1):
                        older = p.with_name(f"calls.{i}.jsonl")
                        if older.exists():
                            os.replace(older, p.with_name(f"calls.{i + 1}.jsonl"))
                    os.replace(p, p.with_name("calls.1.jsonl"))
            fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
            with os.fdopen(fd, "a", encoding="utf-8") as f:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
        except OSError as exc:
            log.warning("journal des exécutions du fournisseur par code non écrit (%s)", type(exc).__name__)


def note_outcome(prov: "CodeProvider", kind: str, t0: float) -> None:
    log_call(prov, kind, int((time.monotonic() - t0) * 1000))
    k = (prov.pid, prov.cfg.id, prov.cfg.sha)
    with _timeouts_lock:
        if kind == "busy":            # trop d'appels sains en même temps : ni succès ni blocage du code
            return
        if kind not in ("timeout", "stuck"):
            _timeouts.pop(k, None)
            return
        n = _timeouts[k] = _timeouts.get(k, 0) + 1
    if n >= AUTO_DISABLE_AFTER:
        auto_disable(prov.pid, prov.cfg.id, prov.cfg.sha, n)


def auto_disable(pid: str, cid: str, sha: str, n: int) -> bool:
    """Éteint le fournisseur (``enabled`` faux, approbation gardée) après ``n`` délais dépassés de suite ; journal d'administration."""
    try:
        with m.mutate(pid) as provs:
            cur = next((p for p in provs if p.id == cid), None)
            if cur is None or cur.sha != sha or not cur.enabled:
                return False
            cur.enabled = False
    except Exception as exc:  # noqa: BLE001
        log.warning("extinction automatique du fournisseur par code %s/%s impossible (%s)", pid, cid, type(exc).__name__)
        return False
    with _timeouts_lock:
        _timeouts.pop((pid, cid, sha), None)
    clear_cache()
    log.warning("fournisseur par code %s/%s éteint automatiquement après %d délais dépassés de suite", pid, cid, n)
    try:
        from ..collab import access
        if access.admin_audit is not None:
            access.admin_audit("system", "llm_custom_auto_disable", f"{pid}/{cid}", sha256=sha, timeouts=n)
        access.log(pid, "system", "llm_custom", op="auto_disable", provider=cid, sha256=sha, timeouts=n)
    except Exception:  # noqa: BLE001
        pass
    return True


# ---- usage déclaré par le code -----------------------------------------------------------------------------------------------------

_usage_lock = threading.Lock()


def usage_path():
    from ..settings import crypto
    return crypto.data_dir() / "llm-custom" / "usage.json"


def read_usage() -> dict[str, Any]:
    try:
        return json.loads(usage_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def record_usage(pid: str, cid: str, u: Any) -> None:
    """Cumul par fournisseur (``<projet>/<id>``) dans ``$ONTOFORGE_DATA/llm-custom/usage.json`` (fichier de l'instance, non exporté)."""
    from .. import fsutil
    with _usage_lock:
        try:
            d = read_usage()
            row = d.setdefault(f"{pid}/{cid}", {"calls": 0, "recorded": 0, "input_tokens": 0, "output_tokens": 0, "cost": 0.0, "currency": ""})
            v = snap_dict(snap_tuple(u)) if isinstance(u, Usage) else snap_dict(tuple(u.get(k) for k in SNAP_KEYS) if type(u) is dict else None)   # L93/L94 : bornées, types exacts
            row["calls"] = _clamp_int(_clamp_int(row.get("calls")) + 1)
            row["recorded"] = _clamp_int(_clamp_int(row.get("recorded")) + (1 if v["calls"] else 0))
            row["input_tokens"] = _clamp_int(_clamp_int(row.get("input_tokens")) + v["input_tokens"])
            row["output_tokens"] = _clamp_int(_clamp_int(row.get("output_tokens")) + v["output_tokens"])
            row["cost"] = _clamp_float(_clamp_float(row.get("cost")) + v["cost"])
            row["currency"] = v["currency"] or row.get("currency", "")
            row["last_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            p = usage_path()
            p.parent.mkdir(parents=True, exist_ok=True)
            fsutil.atomic_write(p, json.dumps(d, ensure_ascii=False, indent=1, allow_nan=False), mode=0o600, prefix=".usage-")
        except (OSError, ValueError, TypeError) as exc:
            log.warning("usage du fournisseur par code non écrit (%s)", type(exc).__name__)


def forget_usage(pid: str, cid: Optional[str] = None) -> None:
    from .. import fsutil
    with _usage_lock:
        d = read_usage()
        keys = [k for k in d if k == f"{pid}/{cid}" or (cid is None and k.startswith(pid + "/"))]
        if not keys:
            return
        for k in keys:
            d.pop(k, None)
        try:
            fsutil.atomic_write(usage_path(), json.dumps(d, ensure_ascii=False, indent=1), mode=0o600, prefix=".usage-")
        except OSError:
            pass
