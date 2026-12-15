"""Requêtes prédéfinies QGI (L71) : référence Python du contrat ``qgi/contracts/predefined-queries.schema.json``.

Deux fonctions pures, sans dépendance au projet ni à rdflib :
- ``check(doc, vocab, endpoints)`` : contrôles que le schéma JSON ne peut pas exprimer (identifiants et noms uniques, variable
  présente dans le SPARQL, pointeur existant dans l'arbre, valeur par défaut conforme, endpoint connu) ; erreurs avec chemin
  JSON ``/queries/1/parameters/0/default`` ;
- ``bind(entry, values, vocab)`` : SPARQL exécutable d'une entrée, paramètres liés par le cœur, JAMAIS par concaténation du texte
  saisi : arbre -> la valeur typée remplace la valeur pointée puis ``guided.to_sparql`` échappe ; SPARQL libre -> la variable
  ``?nom`` est liée par une clause ``VALUES`` insérée en tête du groupe WHERE, dont chaque terme est sérialisé ici (littéral échappé, nombre normalisé,
  date validée et typée, IRI validée et connue du vocabulaire).

L'écran et le chargement de fichiers (JSON, YAML) dans OntoForge viendront à un lot suivant (voir lots/L71.md). Lecture seule :
l'exécuteur et le serveur revalident (``endpoint.query_form``) ; ce module ne l'assure pas seul.
"""
from __future__ import annotations

import copy
import datetime as _dt
import math
import re
from typing import Any, Optional

from ..core.iris import XSD
from .guided import GuidedError, GuidedQuery, VAR_RE, _num, _Terms, to_sparql, valid_iri
from .vocabulary import Vocabulary

MAX_FILE_BYTES = 256 * 1024
MAX_TEXT_VALUE = 200
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DATETIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$")


class PredefinedError(ValueError):
    """Erreur de chargement ou de liaison, avec le chemin JSON de l'élément fautif."""

    def __init__(self, path: str, message: str) -> None:
        super().__init__(f"{path} : {message}")
        self.path, self.message = path, message


# ------------------------------------------------------------------------------------------ pointeurs JSON

def _unescape(tok: str) -> str:
    return tok.replace("~1", "/").replace("~0", "~")


def _resolve(doc: Any, pointer: str) -> tuple[Any, Any]:
    """(conteneur, clé) visés par le pointeur RFC 6901 ; KeyError / IndexError si absent."""
    parts = [_unescape(t) for t in pointer.split("/")[1:]]
    cur = doc
    for t in parts[:-1]:
        cur = cur[int(t)] if isinstance(cur, list) else cur[t]
    last = parts[-1]
    if isinstance(cur, list):
        idx = int(last)
        cur[idx]  # noqa: B018  (IndexError si absent)
        return cur, idx
    if last not in cur:
        raise KeyError(last)
    return cur, last


# ------------------------------------------------------------------------------------------ valeurs typées

def coerce(param: dict[str, Any], value: Any, vocab: Optional[Vocabulary], path: str) -> Any:
    """Valeur Python typée et contrôlée d'un paramètre (texte, nombre, date, choix, valeur du vocabulaire)."""
    t, c = param["type"], param.get("constraints", {})
    if isinstance(value, str):
        try:
            value.encode("utf-8")      # S-10 : un demi-substitut (« \\ud800 ») ne s'encode pas : refus net, pas d'erreur 500 à l'envoi
        except UnicodeEncodeError:
            raise PredefinedError(path, "caractère invalide") from None
    if t == "text":
        if not isinstance(value, str):
            raise PredefinedError(path, "texte attendu")
        if len(value) > min(c.get("max_length", MAX_TEXT_VALUE), MAX_TEXT_VALUE) or len(value) < c.get("min_length", 0):
            raise PredefinedError(path, "longueur hors bornes")
        return value
    if t == "number":
        if isinstance(value, bool):
            raise PredefinedError(path, "nombre attendu")
        try:
            n = float(_num(value))
        except GuidedError:
            raise PredefinedError(path, "nombre attendu") from None
        if not math.isfinite(n):    # S-05 : 400 chiffres -> inf -> GuidedError non rattrapée (500)
            raise PredefinedError(path, "nombre hors bornes")
        if c.get("integer") and not n.is_integer():
            raise PredefinedError(path, "entier attendu")
        if ("min" in c and n < float(c["min"])) or ("max" in c and n > float(c["max"])):
            raise PredefinedError(path, "valeur hors bornes")
        return int(n) if n.is_integer() else n
    if t == "date":
        s = str(value)
        dt = param.get("datatype", XSD + "date")
        ok = _DATE.match(s) if dt == XSD + "date" else (_DATETIME.match(s) or _DATE.match(s))
        if not ok:
            raise PredefinedError(path, "date ISO attendue (AAAA-MM-JJ)")
        try:
            _dt.datetime.fromisoformat(s)
        except ValueError:
            raise PredefinedError(path, "date invalide") from None
        if dt == XSD + "dateTime" and "T" not in s:
            s += "T00:00:00"
        if ("min" in c and s < str(c["min"])) or ("max" in c and s > str(c["max"])):
            raise PredefinedError(path, "date hors bornes")
        return s
    if t == "choice":
        allowed = [ch["value"] for ch in c.get("choices", [])]
        if value not in allowed or isinstance(value, bool):
            raise PredefinedError(path, "valeur hors de la liste")
        return value
    if t == "vocabulary_value":
        spec = c.get("vocabulary", {})
        kind = spec.get("kind")
        if not isinstance(value, str):
            raise PredefinedError(path, "valeur du vocabulaire attendue")
        if kind == "literal":
            if vocab is not None and not any(x["value"] == value and (not spec.get("property") or x["property"] == spec["property"])
                                             for x in vocab.literals):
                raise PredefinedError(path, "valeur inconnue du vocabulaire")
            return value
        if not valid_iri(value):
            raise PredefinedError(path, "IRI invalide")
        if vocab is not None:
            if kind == "class" and value not in vocab.classes:
                raise PredefinedError(path, "classe inconnue du vocabulaire")
            if kind == "individual":
                ind = vocab.individuals.get(value)
                if ind is None or (spec.get("class") and not any(spec["class"] in vocab.up(x) for x in ind.get("types", []))):
                    raise PredefinedError(path, "individu inconnu du vocabulaire")
        return value
    raise PredefinedError(path, f"type inconnu « {t} »")


def _term(param: dict[str, Any], v: Any) -> str:
    """Terme SPARQL d'une valeur typée (sérialisé ici, jamais recopié tel quel)."""
    if v is None:
        return "UNDEF"
    t = param["type"]
    terms = _Terms({})
    if t == "number" or (t == "choice" and isinstance(v, (int, float))):
        return _num(v)
    if t == "date":
        return terms.literal(v, datatype=param.get("datatype", XSD + "date"))
    if t == "vocabulary_value" and param.get("constraints", {}).get("vocabulary", {}).get("kind") in ("class", "individual"):
        return terms.iri(v)
    return terms.string(str(v))


# ------------------------------------------------------------------------------------------ liaison

def bind(entry: dict[str, Any], values: Optional[dict[str, Any]], vocab: Optional[Vocabulary], path: str = "") -> str:
    """SPARQL de l'entrée `entry` avec les valeurs `values` (nom -> valeur ; absente = valeur par défaut)."""
    values = values or {}
    unknown = set(values) - {p["name"] for p in entry.get("parameters", [])}
    if unknown:
        raise PredefinedError(path + "/parameters", f"paramètre inconnu : {sorted(unknown)[0]}")
    bound: list[tuple[dict[str, Any], Any]] = []
    for i, p in enumerate(entry.get("parameters", [])):
        ppath = f"{path}/parameters/{i}"
        raw = values.get(p["name"], p.get("default"))
        if raw is None:
            if p.get("required", True):
                raise PredefinedError(ppath, f"valeur requise pour « {p['name']} »")
            bound.append((p, None))
            continue
        bound.append((p, coerce(p, raw, vocab, ppath)))
    if "tree" in entry:
        tree = copy.deepcopy(entry["tree"])
        for (p, v), i in zip(bound, range(len(bound))):
            if v is None:
                raise PredefinedError(f"{path}/parameters/{i}", "un paramètre d'arbre sans valeur n'est pas pris en charge")
            for ptr in p.get("binds", []):
                try:
                    cont, key = _resolve(tree, ptr)
                except (KeyError, IndexError, ValueError, TypeError):
                    raise PredefinedError(f"{path}/parameters/{i}/binds", f"pointeur absent de l'arbre : {ptr}") from None
                cont[key] = v
        try:
            q = GuidedQuery.model_validate(tree)
            return to_sparql(q, vocab, vocab.prefixes if vocab is not None else None)
        except (GuidedError, ValueError) as exc:
            raise PredefinedError(path + "/tree", str(exc)[:300]) from None
    sparql = entry["sparql"].rstrip()
    if not bound:
        return sparql + "\n"
    at = where_brace(sparql)
    if at is None:
        raise PredefinedError(path + "/sparql", "groupe WHERE introuvable")
    head = " ".join("?" + p["name"] for p, _ in bound)
    row = " ".join(_term(p, v) for p, v in bound)
    return f"{sparql[:at + 1]}\n  VALUES ({head}) {{ ({row}) }}{sparql[at + 1:]}\n"


def where_brace(sparql: str) -> Optional[int]:
    """Position de l'accolade ouvrante du groupe WHERE d'un SELECT ou d'un ASK : la première « { » hors chaîne, IRI et commentaire.
    La clause VALUES de liaison est insérée juste après (une VALUES finale ne lierait pas les variables des FILTER)."""
    i, n = 0, len(sparql)
    while i < n:
        ch = sparql[i]
        if ch == "#":
            j = sparql.find("\n", i)
            i = n if j < 0 else j + 1
            continue
        if ch == "<":
            j = sparql.find(">", i + 1)
            if j > 0 and not any(c in sparql[i + 1:j] for c in " \t\n{}"):   # IRI ; sinon opérateur « < »
                i = j + 1
                continue
        if ch in "\"'":
            long = sparql.startswith(ch * 3, i)
            q = ch * 3 if long else ch
            j = i + len(q)
            while j < n and not sparql.startswith(q, j):
                j += 2 if sparql[j] == "\\" else 1
            i = j + len(q)
            continue
        if ch == "{":
            return i
        i += 1
    return None


# ------------------------------------------------------------------------------------------ contrôles de chargement

def check(doc: dict[str, Any], vocab: Optional[Vocabulary] = None, endpoints: Optional[set[str]] = None) -> list[PredefinedError]:
    """Contrôles hors schéma, à faire APRÈS la validation par predefined-queries.schema.json. Liste vide = document accepté."""
    errs: list[PredefinedError] = []
    seen: set[str] = set()
    for qi, e in enumerate(doc.get("queries", [])):
        qp = f"/queries/{qi}"
        if e["id"] in seen:
            errs.append(PredefinedError(qp + "/id", f"identifiant en double « {e['id']} »"))
        seen.add(e["id"])
        if endpoints is not None and e.get("endpoint") and e["endpoint"] not in endpoints:
            errs.append(PredefinedError(qp + "/endpoint", f"endpoint inconnu « {e['endpoint']} »"))
        names: set[str] = set()
        for pi, p in enumerate(e.get("parameters", [])):
            pp = f"{qp}/parameters/{pi}"
            if p["name"] in names:
                errs.append(PredefinedError(pp + "/name", f"paramètre en double « {p['name']} »"))
            names.add(p["name"])
            if not VAR_RE.match(p["name"]):
                errs.append(PredefinedError(pp + "/name", "nom invalide"))
            if "sparql" in e:
                if p.get("binds"):
                    errs.append(PredefinedError(pp + "/binds", "binds réservé aux requêtes en arbre"))
                if not re.search(r"[?$]" + re.escape(p["name"]) + r"\b", e["sparql"]):
                    errs.append(PredefinedError(pp + "/name", f"variable ?{p['name']} absente du SPARQL"))
            elif not p.get("binds"):
                errs.append(PredefinedError(pp + "/binds", "binds requis pour une requête en arbre"))
            else:
                for bi, ptr in enumerate(p["binds"]):
                    try:
                        _resolve(e["tree"], ptr)
                    except (KeyError, IndexError, ValueError, TypeError):
                        errs.append(PredefinedError(f"{pp}/binds/{bi}", f"pointeur absent de l'arbre : {ptr}"))
            if p.get("default") is not None:
                try:
                    coerce(p, p["default"], vocab, pp + "/default")
                except PredefinedError as exc:
                    errs.append(exc)
        if "tree" in e and not errs:
            try:
                bind(e, None, vocab, qp) if all(p.get("default") is not None for p in e.get("parameters", [])) else None
            except PredefinedError as exc:
                errs.append(exc)
    return errs
