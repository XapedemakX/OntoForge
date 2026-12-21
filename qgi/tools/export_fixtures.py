"""QGI (L70) : export déterministe du jeu de tests communs (golden) depuis l'implémentation Python de référence d'OntoForge.

Ce script N'IMPLÉMENTE RIEN : il appelle les routes et fonctions existantes (`backend/ontoforge/queries/*`, `api/queries.py`)
sur l'exemple automaint (ontologie + données de démo chargées dans le triplestore local) et écrit ce qu'elles renvoient dans
`qgi/fixtures/`. Les cas viennent des tests existants (une seule source) :
- `backend/tests/test_l68_search_or.py::EXPECTED` et `OTHERS` (T1 à T21 de la revue SPARQL L68, phrases des recettes L65 à L68) ;
- `backend/tests/test_l69_guided_logic.py::CASES` (arbres ET / OU / NON et conditions liées, comptes calculés à la main) ;
- phrases L67 listées ci-dessous (`L67_SENTENCES`, reprises de `backend/tests/test_l67_search_tolerance.py`) ;
- L72 : requêtes prédéfinies de `qgi/contracts/examples/predefined-queries.example.json` liées par
  `backend/ontoforge/queries/predefined.py` (valeurs de `backend/tests/test_l71_predefined_queries.py` : EXPECTED, INJECTIONS,
  types refusés, chemins d'erreur), pour que le cœur TypeScript compare son SPARQL au caractère près sans Python.

L71 : le vocabulaire vient de l'adaptateur `vocabulary_from_project` ; les notes ont un code stable (`analysis.notes[].code`) ; les
jetons portent aussi leurs positions UTF-16 ; les traductions Cypher / Curiosity sont rangées dans `host_outputs` (sortie de l'hôte,
non exigée du cœur).

Usage (depuis la racine du dépôt) :
    python3 qgi/tools/export_fixtures.py            # régénère les fichiers
    python3 qgi/tools/export_fixtures.py --check    # code 1 si un fichier est périmé (aucune écriture)

Déterminisme : aucun horodatage, aucun identifiant de projet, aucune empreinte de commit ; clés JSON triées ; le contrôle
`test_l70_qgi.py::test_fixtures_are_deterministic_across_hash_seeds` régénère sous deux PYTHONHASHSEED différents.
"""
from __future__ import annotations

import contextlib
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "qgi" / "fixtures"
CONTRACT_VERSION = "0.4.0"   # L71 : notes à codes, positions UTF-16, vocabulaire étendu, traductions -> host_outputs ; L75 : individus chargés à la demande ; L84 : politique d'endpoints fournie par l'hôte
AM = "https://w3id.org/ontoforge/automaint#"

for p in (ROOT / "backend", ROOT / "backend" / "tests"):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))

# Origine T1 à T21 (revue journal/L68/revue-sparql.md) des entrées de EXPECTED, dans l'ordre de la liste (commentaires du test).
_T_EXPECTED = (["T1", "T2"] + ["T3"] * 5 + ["T4"] * 2 + ["T5"] + ["T6"] * 2 + ["T8"] * 2 + ["T9"] * 2 + ["T10"] * 2 + ["T11", "T12", "T13"]
               + ["T14"] * 2 + ["T15"] * 2 + ["T16"] * 3 + ["T17", "T20"])
_T_OTHERS = {"Model made by Renaut or Toyta": "T7", 'vehicles "é"': "T17", "model made by } SELECT * WHERE {?s ?p ?o": "T18",
             'model made by a"b': "T18", "model made by R.nault": "T18", "model made by .*": "T18", "model made by 日本": "T19",
             "model made by 😀": "T19", "": "T21", "vehicles registered before 2020": "T15"}

# L67 (backend/tests/test_l67_search_tolerance.py) : questions « fabriqué par » et saisie progressive ; (phrase, langue des libellés)
L67_SENTENCES = [
    ("which model is made by renault ?", "en"), ("Which models are built by Renault?", "fr"),
    ("quels modèles sont fabriqués par renault ?", "fr"), ("quels modeles sont produits par RENAULT", "en"),
    ("quels modèles", "fr"), ("quels modèles sont fabriqués", "fr"), ("quels modèles sont fabriqués par", "fr"),
    ("quels modèles sont fabriqués par ren", "fr"), ("quels modèles sont fabriqués par renault", "fr"),
    ("je cherche les vehicules avec un moteur", "fr"), ("i'm looking for vehicules with fuel engine", "en"),
]

TARGETS = ("neo4j", "curiosity")


@contextlib.contextmanager
def _isolated_env() -> Iterator[None]:
    """Dossier de données jetable, triplestore local jetable, limiteur de débit coupé ; l'environnement est restauré après."""
    keys = ("ONTOFORGE_DATA", "ONTOFORGE_LOCAL_STORE_DIR", "ONTOFORGE_RATE_LIMIT")
    old = {k: os.environ.get(k) for k in keys}
    with tempfile.TemporaryDirectory(prefix="qgi-export-") as d:
        os.environ.update(ONTOFORGE_DATA=d, ONTOFORGE_LOCAL_STORE_DIR=str(Path(d) / "ls"), ONTOFORGE_RATE_LIMIT="0")
        try:
            yield
        finally:
            for k, v in old.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v


class _Ref:
    """Client de l'implémentation de référence (routes FastAPI appelées en mémoire, sans réseau)."""

    def __init__(self) -> None:
        from fastapi.testclient import TestClient
        from ontoforge.main import app
        self.c = TestClient(app)
        r = self.c.post("/api/projects", json={"name": "AM", "sample": "automaint"})
        assert r.status_code in (200, 201), r.text
        self.pid = r.json()["id"]
        r = self.c.post(f"/api/projects/{self.pid}/store/load", data={"sample": "demo", "inference": "none"})
        assert r.status_code == 200, r.text

    def _post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        r = self.c.post(f"/api/projects/{self.pid}{path}", json=body)
        assert r.status_code == 200, (path, body, r.status_code, r.text)
        return r.json()

    def parse(self, text: str, lang: str) -> dict[str, Any]:
        return self._post("/query/search/parse", {"text": text, "lang": lang})

    def build(self, guided: dict[str, Any], target: str) -> dict[str, Any]:
        return self._post("/query/build", {"guided": guided, "target": target})

    def rows(self, body: dict[str, Any]) -> dict[str, Any]:
        js = self._post("/query/run", {**body, "endpoint": {"kind": "local"}, "limit": 5000})
        root = js["columns"][0] if js["columns"] else None
        vals = sorted({(r.get(root) or {}).get("value") or "" for r in js["rows"]}) if root else []
        return {"rows": len(js["rows"]), "distinct_first_column": len(vals), "first_column_values": vals, "truncated": js["truncated"],
                "columns": js["columns"]}


def _translations(ref: _Ref, guided: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for tg in TARGETS:
        b = ref.build(guided, tg)
        out[tg] = {"cypher": b.get("cypher"), "graphql": b.get("graphql"), "supported": b["supported"], "lossy": b["lossy"],
                   "notes": b["notes"], "warnings": b.get("warnings", [])}
        if tg == "curiosity":   # pseudo-code Query API (À VÉRIFIER) : « partial » dès qu'une partie n'est pas traduite
            cur = b.get("curiosity")
            out[tg]["query_api"] = cur
            out[tg]["query_api_status"] = ("none" if not cur else "partial" if "Traduction partielle" in cur
                                           or any(n.startswith("[curiosity]") for n in b["notes"]) else "ok")
    return out


def _partial(tr: dict[str, Any]) -> bool:
    return tr["curiosity"]["query_api_status"] != "ok" or not tr["neo4j"]["cypher"]


def _free_case(ref: _Ref, cid: str, origin: str, label: str | None, text: str, lang: str, expected: int | None) -> dict[str, Any]:
    a = ref.parse(text, lang)
    case: dict[str, Any] = {
        "id": cid, "origin": origin, "review_case": label, "text": text, "lang": lang, "expected_by_test": expected,
        "analysis": {"tokens": a["tokens"], "unmatched": a["unmatched"], "notes": a["notes_detail"], "widened": a["widened"]},
        "tree": a["guided"], "tree_logic": a["guided_tree"], "sparql": a["sparql"],
        "counts": None, "tree_logic_counts": None, "host_outputs": None,
    }
    if a["sparql"]:
        case["counts"] = ref.rows({"sparql": a["sparql"]})
        if expected is not None and case["counts"]["distinct_first_column"] != expected:
            raise AssertionError(f"{cid} « {text} » : {case['counts']['distinct_first_column']} lignes, le test en attend {expected}")
    if a["guided_tree"]:
        case["tree_logic_counts"] = ref.rows({"guided": a["guided_tree"]})
    if a["guided"]:
        tr = _translations(ref, a["guided"])
        case["host_outputs"] = {"translations": tr, "status": "partial" if _partial(tr) else "complete"}
    return case


def free_sentences(ref: _Ref) -> dict[str, Any]:
    import test_l68_search_or as l68
    assert len(l68.EXPECTED) == len(_T_EXPECTED), "EXPECTED a changé : mettre à jour _T_EXPECTED (origine T1 à T21)"
    cases: list[dict[str, Any]] = []
    for i, ((text, n), t) in enumerate(zip(l68.EXPECTED, _T_EXPECTED), 1):
        cases.append(_free_case(ref, f"l68-expected-{i:02d}", "backend/tests/test_l68_search_or.py::EXPECTED", t, text, "en", n))
    for i, text in enumerate(l68.OTHERS, 1):
        cases.append(_free_case(ref, f"l68-others-{i:02d}", "backend/tests/test_l68_search_or.py::OTHERS", _T_OTHERS.get(text), text, "en", None))
    for i, (text, lang) in enumerate(L67_SENTENCES, 1):
        cases.append(_free_case(ref, f"l67-{i:02d}", "backend/tests/test_l67_search_tolerance.py", None, text, lang, None))
    from ontoforge.queries import search
    from ontoforge.queries.vocabulary import Vocabulary
    return {"contract_version": CONTRACT_VERSION, "kind": "free-sentences", "dataset": "automaint + automaint-demo-data",
            "default_free_query": search.default_free_sparql(Vocabulary(vocabulary(ref))),
            "row_semantics": "lignes du SELECT exécuté sur le triplestore local (Oxigraph), limite 5000 ; distinct_first_column = "
                             "valeurs distinctes de la première colonne (variable racine)", "cases": cases}


def guided_trees(ref: _Ref) -> dict[str, Any]:
    import test_l69_guided_logic as l69
    cases = []
    for cid, g, n in l69.CASES:
        b = ref.build(g, "neo4j")
        counts = ref.rows({"guided": g})
        if counts["distinct_first_column"] != n:
            raise AssertionError(f"L69 {cid} : {counts['distinct_first_column']} lignes, le test en attend {n}")
        tr = _translations(ref, g)
        cases.append({"id": f"l69-{cid}", "origin": "backend/tests/test_l69_guided_logic.py::CASES", "tree": g, "sparql": b["sparql"],
                      "expected_by_test": n, "counts": counts,
                      "host_outputs": {"translations": tr, "status": "partial" if _partial(tr) else "complete"}})
    return {"contract_version": CONTRACT_VERSION, "kind": "guided-trees", "dataset": "automaint + automaint-demo-data",
            "row_semantics": "voir free-sentences", "cases": cases}


def predefined_queries(ref: _Ref, voc_doc: dict[str, Any]) -> dict[str, Any]:
    """L72 : liaisons de référence des requêtes prédéfinies d'exemple (SPARQL, ou erreur {path, message}) et contrôles de
    chargement. Les valeurs viennent du test L71 (une seule source) ; comptes sur automaint pour les liaisons réussies."""
    import copy
    import test_l71_predefined_queries as l71
    from ontoforge.queries import predefined
    from ontoforge.queries.vocabulary import Vocabulary
    voc = Vocabulary(voc_doc)
    example = json.loads((ROOT / "qgi" / "contracts" / "examples" / "predefined-queries.example.json").read_text(encoding="utf-8"))
    by_id = {q["id"]: q for q in example["queries"]}
    extra = {   # entrées en SPARQL libre des tests L71 (liaison par VALUES) ; isIRI : pas de nœud anonyme (libellés non déterministes)
        "text_param": {"id": "text_param", "labels": {"fr": "T"}, "sparql": "SELECT ?x WHERE { ?x ?p ?v . FILTER(STR(?v) = ?t) }",
                       "parameters": [{"name": "t", "type": "text", "labels": {"fr": "T"}}]},
        "number_param": {"id": "number_param", "labels": {"fr": "N"}, "sparql": "SELECT ?x WHERE { ?x ?p ?n FILTER(isIRI(?x) && ?n >= ?min) }",
                         "parameters": [{"name": "min", "type": "number", "labels": {"fr": "M"},
                                         "constraints": {"min": 0, "max": 2000, "integer": True}}]},
    }
    entries = {**by_id, **extra}
    plan: list[tuple[str, Any, Any]] = [(qid, values, n) for qid, values, n in l71.EXPECTED]
    plan += [("models_by_brand", {"brand": x}, None) for x in l71.INJECTIONS] + [("text_param", {"t": x}, None) for x in l71.INJECTIONS]
    plan += [("vehicles_by_fuel", {"fuel": AM + "Kerosene"}, None), ("vehicles_by_fuel", {"fuel": "x> } DROP ALL"}, None),
             ("repair_orders_since", {"since": "2025-01-01'; DROP"}, None), ("repair_orders_since", {"since": "1999-12-31"}, None),
             ("repair_orders_since", {"other": 1}, None), ("number_param", {"min": "100"}, None), ("number_param", {}, None)]
    plan += [("number_param", {"min": x}, None) for x in ("1e400", "abc", 3.5, True, 5000)]
    cases = []
    for i, (qid, values, n) in enumerate(plan, 1):
        case: dict[str, Any] = {"id": f"pq-{i:02d}", "query": qid, "values": values, "expected_by_test": n}
        try:
            sp = predefined.bind(entries[qid], values, voc)
            case.update(sparql=sp, error=None, counts=ref.rows({"sparql": sp}))
            if n is not None and case["counts"]["distinct_first_column"] != n:
                raise AssertionError(f"{qid} {values} : {case['counts']['distinct_first_column']} lignes, le test en attend {n}")
        except predefined.PredefinedError as exc:
            case.update(sparql=None, error={"path": exc.path, "message": exc.message}, counts=None)
        cases.append(case)
    bad = copy.deepcopy(example)   # test_load_checks_report_precise_paths
    bad["queries"][1]["id"] = bad["queries"][0]["id"]
    bad["queries"][1]["parameters"][0]["binds"] = ["/filters/7/value"]
    bad["queries"][2]["parameters"][0]["default"] = AM + "Nope"
    bad["queries"][3]["sparql"] = bad["queries"][3]["sparql"].replace("?since", "?from")
    bad["queries"][3]["endpoint"] = "unknown"
    checks = [{"id": f"check-{k}", "document": ref_doc, "endpoints": ["project-store"],
               "errors": [{"path": e.path, "message": e.message} for e in predefined.check(d, voc, {"project-store"})]}
              for k, d, ref_doc in (("example", example, "qgi/contracts/examples/predefined-queries.example.json"), ("bad", bad, bad))]
    return {"contract_version": CONTRACT_VERSION, "kind": "predefined-queries", "dataset": "automaint + automaint-demo-data",
            "source": "qgi/contracts/examples/predefined-queries.example.json", "extra_entries": extra,
            "row_semantics": "voir free-sentences", "checks": checks, "cases": cases}


def _ind(iri: str, label: str, alt: list[str] | None = None, lang: str = "en") -> dict[str, Any]:
    it: dict[str, Any] = {"iri": iri, "labels": {lang: label}}
    if alt:
        it["alt_labels"] = {lang: alt}
    return it


def individuals_cases(ref: _Ref, voc_doc: dict[str, Any]) -> dict[str, Any]:
    """L75 : phrases avec individus chargés à la demande (D-L75-01). L'ensemble `Brand` réel vient du triplestore local par la route
    ``/query/individuals`` (même chemin que l'écran) ; les autres ensembles sont synthétiques (ambiguïté, seuil dépassé, libellés
    hostiles, IRI hostile). Le cœur TypeScript rejoue chaque cas avec `withIndividuals` et `picks` et doit redonner le même résultat."""
    from ontoforge.queries import individuals_load as il, search
    from ontoforge.queries.guided import GuidedError
    from ontoforge.queries.vocabulary import Vocabulary
    BR = AM + "Brand"
    r = ref.c.post(f"/api/projects/{ref.pid}/query/individuals", json={"class": BR, "endpoint": {"kind": "local"}, "refresh": True})
    assert r.status_code == 200 and r.json()["complete"], r.text
    real = next(e["set"] for k, e in il.CACHE._d.items() if k[1] == ref.pid and k[3] == BR)
    items = real["items"]
    renault = AM + "brand_renault"
    dup = {"items": [*items, _ind(AM + "brand_renault_2", "Renault")], "total": len(items) + 1, "complete": True}
    sets: dict[str, dict[str, Any]] = {
        "real": real,
        "ambiguous": dup,
        "empty": {"items": [], "total": 0, "complete": True},
        "over_threshold": {"items": [], "total": 25000, "complete": False},
        "prefix_found": {"items": [i for i in items if i["iri"] in (renault, AM + "brand_toyota")], "total": 25000, "complete": False,
                         "looked_up": ["renault", "toyota"]},
        "prefix_none": {"items": [], "total": 25000, "complete": False, "looked_up": ["zorglub"]},
        "hostile_labels": {"items": [_ind(AM + "brand_toyota", 'Toyota"} ; DROP ALL #'), _ind(AM + "brand_renault", "R.nault .* \\u0041\n"),
                                     _ind(AM + "brand_dacia", "Mann-Filter", ["MANN Filter", "Œuvre"]), _ind(AM + "brand_x", "日本")],
                           "total": 4, "complete": True},
        "hostile_iri": {"items": [_ind("http://x/a> } DROP ALL #", "Renault")], "total": 1, "complete": True},
    }
    plan: list[tuple[str, str, str, str | None, dict[str, str] | None]] = [
        ("resolved-two", "vehicle model made by renault or toyota", "en", "real", None),
        ("resolved-one-fr", "quels modèles sont fabriqués par renault", "fr", "real", None),
        ("resolved-accent", "models made by Citroen", "en", "real", None),
        ("resolved-class-adjacent", "brand Toyota", "en", "real", None),
        ("resolved-and-read-as-or", "vehicle model made by renault and toyota", "en", "real", None),
        ("not-loaded", "vehicle model made by renault or toyota", "en", None, None),
        ("unknown-word-complete-set", "vehicle model made by zorglub", "en", "real", None),
        ("mixed-known-unknown", "vehicle model made by renault or zorglub", "en", "real", None),
        ("mixed-two-known-one-unknown", "vehicle model made by renault or toyota or zorglub", "en", "real", None),   # L87
        ("mixed-unknown-first", "vehicle model made by zorglub or toyota", "en", "real", None),
        ("mixed-quoted-unknown", 'vehicle model made by renault or "zorglub inc"', "en", "real", None),
        ("mixed-with-ambiguity", "vehicle model made by renault or zorglub", "en", "ambiguous", None),
        ("mixed-ambiguity-picked", "vehicle model made by renault or zorglub", "en", "ambiguous", {"renault": AM + "brand_renault_2"}),
        ("empty-class", "vehicle model made by renault", "en", "empty", None),
        ("ambiguous", "vehicle model made by renault", "en", "ambiguous", None),
        ("ambiguous-picked", "vehicle model made by renault", "en", "ambiguous", {"renault": AM + "brand_renault_2"}),
        ("ambiguous-bad-pick", "vehicle model made by renault", "en", "ambiguous", {"renault": "http://x/y"}),
        ("over-threshold-asks-prefix", "vehicle model made by renault or toyota", "en", "over_threshold", None),
        ("over-threshold-found", "vehicle model made by renault or toyota", "en", "prefix_found", None),
        ("over-threshold-none", "vehicle model made by zorglub", "en", "prefix_none", None),
        ("over-threshold-partial", "vehicle model made by renault or zorglub", "en", "prefix_found", None),
        ("hostile-label-quote", 'vehicle model made by Toyota"} ; DROP ALL #', "en", "hostile_labels", None),
        ("hostile-label-regex-chars", "vehicle model made by r.nault", "en", "hostile_labels", None),
        ("separators-in-label", "vehicle model made by mann filter", "en", "hostile_labels", None),
        ("ligature-alt-label", "vehicle model made by oeuvre", "en", "hostile_labels", None),
        ("non-latin", "vehicle model made by 日本", "en", "hostile_labels", None),
        ("hostile-iri", "vehicle model made by renault", "en", "hostile_iri", None),
    ]
    cases = []
    for cid, text, lang, key, picks in plan:
        voc = Vocabulary(voc_doc)
        if key is not None:
            voc = voc.with_individuals({BR: sets[key]})
        try:
            a = search.parse(text, voc, lang, "fr", picks=picks)
        except GuidedError as exc:
            a = search.Analysis()
            a.msg_lang = "fr"
            a.text = text
            a.tokens = search.tokenize(text)
            a.note("analysis_error", message=str(exc))
        js = a.to_json()
        case: dict[str, Any] = {
            "id": f"l75-{cid}", "text": text, "lang": lang, "set": key, "individuals": {BR: sets[key]} if key else {}, "picks": picks,
            "analysis": {"tokens": js["tokens"], "unmatched": js["unmatched"], "notes": js["notes_detail"], "widened": js["widened"]},
            "tree": js["guided"], "tree_logic": js["guided_tree"], "sparql": js["sparql"],
            "individual_requests": js["individual_requests"], "individual_choices": js["individual_choices"], "counts": None}
        if js["sparql"]:
            case["counts"] = ref.rows({"sparql": js["sparql"]})
        cases.append(case)
    expect = {"l75-resolved-two": 3, "l75-resolved-one-fr": 2, "l75-resolved-accent": 1, "l75-resolved-class-adjacent": 1}
    for c in cases:
        if c["id"] in expect and c["counts"]["distinct_first_column"] != expect[c["id"]]:
            raise AssertionError(f"{c['id']} : {c['counts']['distinct_first_column']} lignes, attendu {expect[c['id']]}")
        if c["id"] in expect and "REGEX" in (c["sparql"] or "") or (c["id"] in expect and "VALUES" not in c["sparql"]):
            raise AssertionError(f"{c['id']} : VALUES attendu, REGEX interdit")
    return {"contract_version": CONTRACT_VERSION, "kind": "individuals", "dataset": "automaint + automaint-demo-data",
            "row_semantics": "voir free-sentences", "cases": cases}


def vocabulary(ref: _Ref) -> dict[str, Any]:
    """Vocabulaire automaint au format qgi/contracts/vocabulary.schema.json, calculé par l'adaptateur d'OntoForge
    (`backend/ontoforge/queries/vocabulary_export.py::vocabulary_from_project`, forme canonique triée) : le cœur n'a pas à
    raisonner sur OWL."""
    from ontoforge.api._common import load_project
    from ontoforge.queries.vocabulary_export import vocabulary_from_project
    p = load_project(ref.pid)
    return vocabulary_from_project(p.onto, p.shapes, name="automaint", canonical=True, counts=True)


def build_all() -> dict[str, Any]:
    """Nom de fichier -> contenu JSON ; pur (environnement isolé puis restauré)."""
    with _isolated_env():
        ref = _Ref()
        voc = vocabulary(ref)
        files = {"vocabulary.automaint.json": voc, "free-sentences.automaint.json": free_sentences(ref),
                 "guided-trees.automaint.json": guided_trees(ref), "predefined-queries.automaint.json": predefined_queries(ref, voc),
                 "individuals.automaint.json": individuals_cases(ref, voc)}
    files["manifest.json"] = {
        "contract_version": CONTRACT_VERSION, "generator": "qgi/tools/export_fixtures.py",
        "reference": "backend/ontoforge/queries (OntoForge, Python)",
        "files": {k: {"cases": len(v.get("cases", []))} if "cases" in v else {"classes": len(v["classes"])} for k, v in sorted(files.items())},
        "partial_means": "host_outputs.status : pseudo-code Curiosity (Query API, À VÉRIFIER) partiel ou absent, ou Cypher neo4j absent, pour ce cas",
        "host_outputs": "sorties de l'hôte OntoForge (traductions Cypher / Curiosity / GraphQL) : référence de l'adaptateur `translate`, non exigées du cœur QGI",
    }
    return files


def dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, indent=1, sort_keys=True) + "\n"


def main(argv: list[str]) -> int:
    files = build_all()
    check = "--check" in argv
    stale = []
    FIXTURES.mkdir(parents=True, exist_ok=True)
    for name, obj in files.items():
        path = FIXTURES / name
        text = dumps(obj)
        if path.exists() and path.read_text(encoding="utf-8") == text:
            continue
        stale.append(name)
        if not check:
            path.write_text(text, encoding="utf-8")
    if check and stale:
        print("Fixtures périmées : " + ", ".join(stale) + " — relancer python3 qgi/tools/export_fixtures.py")
        return 1
    print(("Périmées puis régénérées : " + ", ".join(stale)) if stale else "Fixtures à jour.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
