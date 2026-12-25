"""QGI (L72) : la référence Python pilotée par des lignes JSON, pour comparer le cœur TypeScript au Python d'OntoForge.

N'implémente rien : appelle backend/ontoforge/queries (search.parse, guided.to_sparql, predefined.check / bind) et jsonschema,
comme le font la route /query/search/parse et les tests L71. Une requête JSON par ligne sur l'entrée standard, une réponse JSON par
ligne en sortie. Utilisé par qgi/tools/compare_ts_py.mjs et par les tests du paquet (qgi/packages/core/test/), qui sautent ces
comparaisons si Python ou le backend ne sont pas installés.

Requêtes : {"op": "parse", "text", "lang", "individuals"?, "picks"?} | {"op": "sparql", "tree"} | {"op": "bind", "entry", "values"} |
{"op": "check", "doc", "endpoints"} | {"op": "guard", "sparql"} (L84) | {"op": "schema", "kind", "doc"} | {"op": "unicode"} | {"op": "unassigned", "text"} | {"op": "ping"} |
{"op": "guess_table" | "guess_step" | "guess_load", …} (Devinette, queries/akinator.py et akinator_load.py) | {"op": "object", …} (L100, queries/objects.py).
"""
from __future__ import annotations

import json
import sys
import unicodedata
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from ontoforge.queries import predefined, search  # noqa: E402
from ontoforge.queries.guided import GuidedError, GuidedQuery, to_sparql  # noqa: E402
from ontoforge.queries.vocabulary import Vocabulary  # noqa: E402

VOCAB = Vocabulary(json.loads((ROOT / "qgi" / "fixtures" / "vocabulary.automaint.json").read_text(encoding="utf-8")))
_VALIDATORS: dict[str, Any] = {}


def _parse(text: str, lang: str, individuals: dict[str, Any] | None = None, picks: dict[str, str] | None = None) -> dict[str, Any]:
    """Comme la route /query/search/parse (api/queries.py::_parse) : GuidedError -> analyse sans requête, note analysis_error."""
    voc = VOCAB.with_individuals(individuals) if individuals else VOCAB   # L75 : individus chargés à la demande
    try:
        a = search.parse(text, voc, lang, "fr", picks=picks or None)
    except GuidedError as exc:
        a = search.Analysis()
        a.msg_lang = "fr"
        a.text = text[:search.MAX_TEXT]
        a.tokens = search.tokenize(text[:search.MAX_TEXT])
        a.note("analysis_error", message=str(exc))
    js = a.to_json()
    return {"tokens": js["tokens"], "unmatched": js["unmatched"], "notes": js["notes_detail"], "widened": js["widened"],
            "tree": js["guided"], "tree_logic": js["guided_tree"], "sparql": js["sparql"],
            "individual_requests": js["individual_requests"], "individual_choices": js["individual_choices"]}


def _validator(kind: str) -> Any:
    if kind not in _VALIDATORS:
        import jsonschema
        import referencing
        c = ROOT / "qgi" / "contracts"
        schemas = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(c.glob("*.schema.json"))]
        reg = referencing.Registry().with_resources([(s["$id"], referencing.Resource.from_contents(s)) for s in schemas])
        _VALIDATORS[kind] = jsonschema.Draft202012Validator(json.loads((c / f"{kind}.schema.json").read_text(encoding="utf-8")), registry=reg)
    return _VALIDATORS[kind]


def _unicode() -> dict[str, Any]:
    """Prédicats de caractères de Python, en plages [début, fin] de points de code (hors substitution)."""
    import re
    w = re.compile(r"\w")
    preds = {"alpha": str.isalpha, "decimal": str.isdecimal, "space": str.isspace, "upper": str.isupper,
             "word": lambda c: bool(w.match(c)), "alnum": str.isalnum}
    out: dict[str, Any] = {"unidata": unicodedata.unidata_version}
    for name, f in preds.items():
        ranges: list[list[int]] = []
        for cp in range(0x110000):
            if 0xD800 <= cp <= 0xDFFF or not f(chr(cp)):
                continue
            if ranges and ranges[-1][1] == cp - 1:
                ranges[-1][1] = cp
            else:
                ranges.append([cp, cp])
        out[name] = ranges
    # translittération et minuscules caractère par caractère (plan multilingue de base et lettres latines étendues)
    from ontoforge.core.names import to_ascii
    out["fold"] = {chr(cp): to_ascii(chr(cp)).lower() for cp in range(0x80, 0x3000) if not 0xD800 <= cp <= 0xDFFF and to_ascii(chr(cp))}
    out["lower"] = {chr(cp): chr(cp).lower() for cp in range(0x80, 0x20000)
                    if not 0xD800 <= cp <= 0xDFFF and chr(cp).lower() != chr(cp)}
    return out


_TABLE: list[Any] = [None]


def _guess_table(req: dict[str, Any]) -> Any:
    from ontoforge.queries import akinator as ak
    _TABLE[0] = ak.Table(req["cands"], req["kinds"], req["labels"])
    return {"ok": True}


def _guess_step(req: dict[str, Any]) -> Any:
    """Un pas de la Devinette (queries/akinator.py) sur la dernière table reçue, et la phrase guidée équivalente."""
    from ontoforge.queries import akinator as ak
    t = _TABLE[0]
    try:
        answers = [ak.Answer(ak.Q(a["q"]["k"], a["q"]["p"], a["q"]["v"]), a["a"]) for a in req["answers"]]
        out = ak.step(t, answers, req["lang"])
        g, skipped = ak.to_guided(req["cls"], answers, t, req["has_subclasses"])
        return {"step": out, "guided": g, "skipped": skipped}
    except ak.AkinatorError as exc:
        return {"error": str(exc), "code": exc.code}


def _guess_load(req: dict[str, Any]) -> Any:
    """Chargement de la table (queries/akinator_load.py) face à des réponses scénarisées, dans l'ordre des appels."""
    from ontoforge.queries import akinator as ak, akinator_load as akl
    from ontoforge.queries.endpoint import CappedError, QueryResult
    queries: list[str] = []
    script = req["responses"]

    def execute(sparql: str, limit: int) -> QueryResult:
        r = script[len(queries)]
        queries.append(sparql)
        if r.get("capped"):
            raise CappedError("plafond")
        return QueryResult(columns=[], rows=r["rows"], truncated=r.get("truncated", False), elapsed_ms=1)
    voc = Vocabulary(VOCAB.doc, req["lang"])
    try:
        t = akl.build_table(voc, req["cls"], execute, req["lang"])
    except ak.AkinatorError as exc:
        return {"queries": queries, "error": str(exc), "code": exc.code}
    return {"queries": queries, "cands": t.cands, "kinds": t.kinds, "labels": t.labels}


def _object(req: dict[str, Any]) -> Any:
    """Fiche d'un objet (queries/objects.py) face à des réponses scénarisées, dans l'ordre des appels ; `null` = échec de la source."""
    from ontoforge.queries import objects as ob
    from ontoforge.queries.endpoint import EndpointError, QueryResult
    queries: list[Any] = []

    def execute(sparql: str, limit: int) -> QueryResult:
        r = req["responses"][len(queries)]
        queries.append([sparql, limit])
        if r is None:
            raise EndpointError("échec")
        return QueryResult(columns=[], rows=r["rows"], truncated=r.get("truncated", False), elapsed_ms=1)
    voc = Vocabulary(VOCAB.doc, req["lang"])
    p = req.get("page")
    out = ob.page(voc, req["iri"], p["property"], p["direction"], p["offset"], execute) if p else ob.card(voc, req["iri"], execute, EndpointError)
    return {"queries": queries, "out": out}


def handle(req: dict[str, Any]) -> Any:
    op = req["op"]
    if op == "ping":
        return {"ok": True}
    if op == "guess_table":
        return _guess_table(req)
    if op == "guess_step":
        return _guess_step(req)
    if op == "guess_load":
        return _guess_load(req)
    if op == "object":
        return _object(req)
    if op == "parse":
        return _parse(req["text"], req.get("lang", "fr"), req.get("individuals"), req.get("picks"))
    if op == "sparql":
        try:
            q = GuidedQuery.model_validate(req["tree"])
            return {"sparql": to_sparql(q, VOCAB, VOCAB.prefixes)}
        except (GuidedError, ValueError) as exc:
            return {"error": str(exc), "guided": isinstance(exc, GuidedError)}
    if op == "bind":
        try:
            return {"sparql": predefined.bind(req["entry"], req.get("values"), VOCAB)}
        except predefined.PredefinedError as exc:
            return {"error": exc.message, "path": exc.path}
        except Exception as exc:  # noqa: BLE001 — défaut de la référence (journal/L72/defauts.md) : signalé tel quel
            return {"crash": type(exc).__name__}
    if op == "check":
        eps = set(req["endpoints"]) if req.get("endpoints") is not None else None
        try:
            return {"errors": [{"path": e.path, "message": e.message} for e in predefined.check(req["doc"], VOCAB, eps)]}
        except Exception as exc:  # noqa: BLE001
            return {"crash": type(exc).__name__}
    if op == "guard":   # L84 (SEC-L83-03) : contrôle de forme du triplestore local d'OntoForge (localstore/runner.py::guard)
        from ontoforge.localstore import runner as local_runner
        from ontoforge.queries.endpoint import EndpointError
        try:
            return {"form": local_runner.guard(req["sparql"])}
        except EndpointError as exc:
            return {"status": exc.status, "error": str(exc)}
    if op == "schema":
        v = _validator(req["kind"])
        return {"valid": not any(True for _ in v.iter_errors(req["doc"]))}
    if op == "unicode":
        return _unicode()
    if op == "unicode_version":
        return {"version": unicodedata.unidata_version}
    if op == "unassigned":   # points de code non attribués dans la version Unicode de Python (écart de version, attendu)
        return {"cps": [ord(c) for c in req["text"] if unicodedata.category(c) == "Cn"]}
    raise ValueError(f"op inconnue : {op}")


def main() -> int:
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            out = handle(json.loads(line))
        except Exception as exc:  # noqa: BLE001 — l'appelant compare ; il ne doit pas rester bloqué
            out = {"fatal": f"{type(exc).__name__}: {str(exc)[:200]}"}
        sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
        sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())
