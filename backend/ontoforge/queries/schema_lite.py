"""Validation JSON Schema 2020-12 restreinte aux mots-clés des contrats QGI (L74), sans dépendance d'exécution.

``jsonschema`` n'est qu'une dépendance de développement (L71, SEC-14 : hors images Docker) ; le serveur valide pourtant le fichier de
configuration d'instance (``instance_config.py``) contre ``predefined-queries.schema.json`` et ``config.schema.json``. Ce module
couvre exactement les mots-clés employés par ``query-tree``, ``predefined-queries`` et ``config`` : type, enum, const, pattern,
required, properties, additionalProperties, items, min/maxItems, uniqueItems, min/maxLength, minimum, maximum, multipleOf, $ref
(local et ``urn:qgi:contracts:…#/…``), allOf, anyOf, oneOf, not, if/then/else, propertyNames, min/maxProperties,
unevaluatedProperties (``false``). Un mot-clé inconnu fait échouer le chargement des schémas (``SchemaLiteError``) : aucun contrôle
n'est sauté en silence. Parité avec ``jsonschema`` vérifiée par ``tests/test_l74_instance_config.py`` (mêmes verdicts).

Les erreurs sont des couples (pointeur JSON RFC 6901, message français) ; ``validate`` s'arrête après ``max_errors``.
"""
from __future__ import annotations

import json
import math
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Iterable, Optional

SCHEMA_DIR = Path(__file__).with_name("qgi_contracts")
NAMES = ("query-tree", "predefined-queries", "config")
_ANNOT = {"$schema", "$id", "title", "description", "default", "examples", "$comment", "deprecated", "readOnly", "writeOnly", "$defs"}
_KNOWN = _ANNOT | {"type", "enum", "const", "pattern", "required", "properties", "additionalProperties", "items", "minItems", "maxItems",
                   "uniqueItems", "minLength", "maxLength", "minimum", "maximum", "multipleOf", "$ref", "allOf", "anyOf", "oneOf", "not",
                   "if", "then", "else", "propertyNames", "minProperties", "maxProperties", "unevaluatedProperties"}


class SchemaLiteError(RuntimeError):
    """Schéma hors du sous-ensemble pris en charge (erreur de développement, jamais due au fichier de l'utilisateur)."""


def _esc(k: Any) -> str:
    return str(k).replace("~", "~0").replace("/", "~1")


@lru_cache(maxsize=1)
def registry() -> dict[str, dict[str, Any]]:
    """Schémas du paquet, indexés par ``$id`` ; contrôle que seuls des mots-clés pris en charge sont employés."""
    out: dict[str, dict[str, Any]] = {}
    for n in NAMES:
        s = json.loads((SCHEMA_DIR / f"{n}.schema.json").read_text(encoding="utf-8"))
        _audit(s, n)
        out[s["$id"]] = s
    return out


def _audit(s: Any, where: str) -> None:
    if isinstance(s, dict):
        for k, v in s.items():
            if k.startswith("x-"):
                continue
            if k not in _KNOWN and not where.endswith(("/properties", "/$defs")):
                raise SchemaLiteError(f"{where} : mot-clé non pris en charge « {k} »")
            if k in ("properties", "$defs"):
                for kk, vv in v.items():
                    _audit(vv, f"{where}/{k}/{kk}")
            elif k not in ("enum", "const", "default", "examples", "required"):
                _audit(v, f"{where}/{k}")
    elif isinstance(s, list):
        for i, v in enumerate(s):
            _audit(v, f"{where}/{i}")


def _deref(ref: str, base: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    """(schéma visé, document de base) pour ``#/…`` ou ``urn:…#/…``."""
    doc_id, _, frag = ref.partition("#")
    doc = registry()[doc_id] if doc_id else base
    cur: Any = doc
    for part in [p for p in frag.split("/") if p]:
        cur = cur[part.replace("~1", "/").replace("~0", "~")]
    return cur, doc


def _type_ok(t: str, v: Any) -> bool:
    if t == "object":
        return isinstance(v, dict)
    if t == "array":
        return isinstance(v, list)
    if t == "string":
        return isinstance(v, str)
    if t == "boolean":
        return isinstance(v, bool)
    if t == "null":
        return v is None
    if t == "integer":
        return (isinstance(v, int) and not isinstance(v, bool)) or (isinstance(v, float) and math.isfinite(v) and v.is_integer())
    if t == "number":   # revue S-12 : NaN et infinis refusés (JSON n'en a pas ; YAML « .nan » en produit)
        return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    raise SchemaLiteError(f"type inconnu « {t} »")


def _eq(a: Any, b: Any) -> bool:
    """Égalité JSON (1 == 1.0, mais True != 1)."""
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_eq(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_eq(a[k], b[k]) for k in a)
    return type(a) is type(b) and a == b


def ecma_anchors(p: str) -> str:
    """Revue S-13 : en ECMA 262 (contrat commun avec le cœur TypeScript), « $ » ne s'arrête pas avant un « \\n » final, en Python si.
    Chaque « $ » d'ancrage (hors classe de caractères, non échappé) devient « \\Z » : mêmes verdicts que le cœur."""
    out, i, cls = [], 0, False
    while i < len(p):
        c = p[i]
        if c == "\\":
            out.append(p[i:i + 2])
            i += 2
            continue
        if cls:
            cls = c != "]"
        elif c == "[":
            cls = True
        elif c == "$":
            out.append("\\Z")
            i += 1
            continue
        out.append(c)
        i += 1
    return "".join(out)


@lru_cache(maxsize=512)
def _rx(p: str) -> re.Pattern:
    return re.compile(ecma_anchors(p))


def _brief(v: Any) -> str:
    s = json.dumps(v, ensure_ascii=False)
    return s if len(s) <= 40 else s[:37] + "…"


class _V:
    def __init__(self, max_errors: int) -> None:
        self.max = max_errors

    def run(self, s: Any, v: Any, path: str, base: dict[str, Any]) -> tuple[list[tuple[str, str]], set[str]]:
        """(erreurs, propriétés évaluées de `v` si objet) ; schéma booléen accepté."""
        if s is True or s == {}:
            return [], set(v) if isinstance(v, dict) and s is True else set()
        if s is False:
            return [(path or "/", "valeur interdite à cet endroit")], set()
        errs: list[tuple[str, str]] = []
        seen: set[str] = set()

        def add(p: str, m: str) -> None:
            errs.append((p or "/", m))

        if "$ref" in s:
            sub, doc = _deref(s["$ref"], base)
            e, ev = self.run(sub, v, path, doc)
            errs += e
            seen |= ev
        if "type" in s:
            ts = s["type"] if isinstance(s["type"], list) else [s["type"]]
            if not any(_type_ok(t, v) for t in ts):
                add(path, f"type attendu : {' ou '.join(ts)}")
                return errs, seen
        if "const" in s and not _eq(v, s["const"]):
            add(path, f"valeur attendue : {_brief(s['const'])}")
        if "enum" in s and not any(_eq(v, x) for x in s["enum"]):
            add(path, "valeur hors de la liste : " + ", ".join(_brief(x) for x in s["enum"][:8]))
        if isinstance(v, str):
            if "minLength" in s and len(v) < s["minLength"]:
                add(path, f"au moins {s['minLength']} caractère(s)")
            if "maxLength" in s and len(v) > s["maxLength"]:
                add(path, f"au plus {s['maxLength']} caractères")
            if "pattern" in s and not _rx(s["pattern"]).search(v):
                add(path, "forme invalide")
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            if "minimum" in s and v < s["minimum"]:
                add(path, f"minimum {s['minimum']}")
            if "maximum" in s and v > s["maximum"]:
                add(path, f"maximum {s['maximum']}")
            if "multipleOf" in s:
                q = v / s["multipleOf"]
                if not (math.isfinite(q) and abs(q - round(q)) < 1e-9):
                    add(path, f"multiple de {s['multipleOf']} attendu")
        if isinstance(v, list):
            if "minItems" in s and len(v) < s["minItems"]:
                add(path, f"au moins {s['minItems']} élément(s)")
            if "maxItems" in s and len(v) > s["maxItems"]:
                add(path, f"au plus {s['maxItems']} éléments")
                return errs, seen   # borne dépassée : ne pas parcourir un tableau démesuré
            if s.get("uniqueItems"):
                for i in range(len(v)):
                    if any(_eq(v[i], v[j]) for j in range(i)):
                        add(f"{path}/{i}", "élément en double")
                        break
            if "items" in s:
                for i, x in enumerate(v):
                    e, _ = self.run(s["items"], x, f"{path}/{i}", base)
                    errs += e
                    if len(errs) >= self.max:
                        return errs, seen
        if isinstance(v, dict):
            for k in s.get("required", []):
                if k not in v:
                    add(f"{path}/{_esc(k)}", "champ obligatoire manquant")
            if "minProperties" in s and len(v) < s["minProperties"]:
                add(path, f"au moins {s['minProperties']} entrée(s)")
            if "maxProperties" in s and len(v) > s["maxProperties"]:
                add(path, f"au plus {s['maxProperties']} entrées")
                return errs, seen
            props = s.get("properties", {})
            for k, x in v.items():
                if "propertyNames" in s:
                    e, _ = self.run(s["propertyNames"], k, f"{path}/{_esc(k)}", base)
                    errs += [(p, "nom de champ invalide : " + m) for p, m in e]
                if k in props:
                    seen.add(k)
                    e, _ = self.run(props[k], x, f"{path}/{_esc(k)}", base)
                    errs += e
                elif "additionalProperties" in s:
                    seen.add(k)
                    if s["additionalProperties"] is False:
                        add(f"{path}/{_esc(k)}", "champ inconnu")
                    else:
                        e, _ = self.run(s["additionalProperties"], x, f"{path}/{_esc(k)}", base)
                        errs += e
                if len(errs) >= self.max:
                    return errs, seen
        for sub in s.get("allOf", []):
            e, ev = self.run(sub, v, path, base)
            errs += e
            seen |= ev
        if "anyOf" in s:
            res = [self.run(sub, v, path, base) for sub in s["anyOf"]]
            ok = [ev for e, ev in res if not e]
            if ok:
                for ev in ok:
                    seen |= ev
            else:
                best = min(res, key=lambda r: len(r[0]))[0]
                add(path, "aucune des formes permises ne convient" + (f" ({best[0][0]} : {best[0][1]})" if best else ""))
        if "oneOf" in s:
            res = [self.run(sub, v, path, base) for sub in s["oneOf"]]
            ok = [ev for e, ev in res if not e]
            if len(ok) == 1:
                seen |= ok[0]
            else:
                add(path, "exactement une des formes permises est attendue" + (f" ({len(ok)} conviennent)" if ok else ""))
        if "not" in s:
            e, _ = self.run(s["not"], v, path, base)
            if not e:
                add(path, "valeur refusée")
        if "if" in s:
            e, ev = self.run(s["if"], v, path, base)
            branch = s.get("then") if not e else s.get("else")
            if not e:
                seen |= ev
            if branch is not None:
                e2, ev2 = self.run(branch, v, path, base)
                errs += e2
                seen |= ev2
        if s.get("unevaluatedProperties") is False and isinstance(v, dict):
            for k in v:
                if k not in seen:
                    add(f"{path}/{_esc(k)}", "champ inconnu")
            seen |= set(v)
        return errs, seen


def validate(instance: Any, ref: str, max_errors: int = 20) -> list[tuple[str, str]]:
    """Erreurs de `instance` contre le schéma désigné par `ref` (``urn:qgi:contracts:config#/$defs/endpoint``…)."""
    sub, doc = _deref(ref, {})
    errs, _ = _V(max_errors).run(sub, instance, "", doc)
    out, seen = [], set()
    for e in errs:
        if e not in seen:
            seen.add(e)
            out.append(e)
    return out[:max_errors]


def first(errors: Iterable[tuple[str, str]]) -> Optional[tuple[str, str]]:
    for e in errors:
        return e
    return None
