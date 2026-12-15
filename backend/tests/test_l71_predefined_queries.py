"""L71 — contrat des requêtes prédéfinies et des endpoints configurables de QGI (exigence de Jerem) : schémas, exemples,
refus des documents dangereux, contrôles de chargement à chemin précis, liaison typée des paramètres (jamais de concaténation)
et exécution des exemples sur automaint par la référence Python, comptes attendus.

L'écran et le chargement de fichiers dans OntoForge viendront à un lot suivant (lots/L71.md) : ici, le contrat et sa référence.
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

import pytest

from ontoforge.queries import predefined
from ontoforge.queries.predefined import PredefinedError
from ontoforge.queries.vocabulary import Vocabulary

ROOT = Path(__file__).resolve().parents[2]
CONTRACTS = ROOT / "qgi" / "contracts"
EX = CONTRACTS / "examples"
AM = "https://w3id.org/ontoforge/automaint#"
VERSION = "0.2.0"
NAMES = ["query-tree", "vocabulary", "config", "events", "analysis", "predefined-queries"]


def load(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def validator(name: str):
    js = pytest.importorskip("jsonschema")
    referencing = pytest.importorskip("referencing")
    schemas = [load(CONTRACTS / f"{n}.schema.json") for n in NAMES]
    reg = referencing.Registry().with_resources([(s["$id"], referencing.Resource.from_contents(s)) for s in schemas])
    return js.Draft202012Validator(load(CONTRACTS / f"{name}.schema.json"), registry=reg)


def errors(v, doc) -> list[str]:
    return ["/" + "/".join(str(x) for x in e.absolute_path) + " : " + e.message[:120] for e in v.iter_errors(doc)]


@pytest.fixture(scope="module")
def example() -> dict:
    return load(EX / "predefined-queries.example.json")


@pytest.fixture(scope="module")
def vocab() -> Vocabulary:
    return Vocabulary(load(ROOT / "qgi" / "fixtures" / "vocabulary.automaint.json"))


# ---- schémas et exemples -----------------------------------------------------------------------------------------------------

def test_example_is_valid_and_passes_load_checks(example, vocab):
    assert errors(validator("predefined-queries"), example) == []
    assert predefined.check(example, vocab, {"project-store"}) == []
    assert 3 <= len(example["queries"]) <= 4
    kinds = {("tree" if "tree" in q else "sparql") for q in example["queries"]}
    assert kinds == {"tree", "sparql"} and any(q.get("parameters") for q in example["queries"])


@pytest.mark.parametrize("ex", ["config.ontoforge.json", "config.endpoints.json"])
def test_config_examples_with_endpoints_and_predefined_queries(ex):
    doc = load(EX / ex)
    assert errors(validator("config"), doc) == []
    if "endpoints" in doc:
        assert doc["default_endpoint"] in {e["id"] for e in doc["endpoints"]}


def test_component_config_no_longer_carries_cypher_or_curiosity():
    s = load(CONTRACTS / "config.schema.json")
    assert "targets" not in s["properties"]
    assert set(s["properties"]["outputs"]["items"]["enum"]) == {"tree", "sparql"}
    assert "host_outputs" in s["properties"] and "translator" in s["properties"]["providers"]["properties"]
    assert errors(validator("config"), {"contract_version": VERSION, "targets": ["cypher"]})


def _q(**kw):
    base = {"id": "q1", "labels": {"fr": "Q"}, "sparql": "SELECT ?s WHERE { ?s ?p ?o }"}
    base.update(kw)
    return {"contract_version": VERSION, "queries": [base]}


BAD_PREDEFINED = [
    _q(tree={"root": {"var": "s"}}),                                                  # arbre ET sparql
    _q(read_only=False),                                                              # écriture interdite
    _q(id="Bad Id"),
    _q(labels={}),                                                                    # libellé requis
    _q(parameters=[{"name": "c", "type": "choice", "labels": {"fr": "C"}}]),          # choix sans liste
    _q(parameters=[{"name": "v", "type": "vocabulary_value", "labels": {"fr": "V"}}]),
    _q(parameters=[{"name": "?x", "type": "text", "labels": {"fr": "X"}}]),           # nom de variable invalide
    _q(parameters=[{"name": "n", "type": "number", "labels": {"fr": "N"}, "default": "12; DROP"}]),
    _q(parameters=[{"name": "d", "type": "date", "labels": {"fr": "D"}, "default": "demain"}]),
    _q(sparql="x" * 20001),
    _q(parameters=[{"name": f"p{i}", "type": "text", "labels": {"fr": "P"}} for i in range(11)]),
    _q(unknown=1),
    {"contract_version": VERSION, "queries": [_q()["queries"][0]] * 201},
    {"contract_version": VERSION, "queries": [{"id": "t", "labels": {"fr": "T"}, "tree": {"root": {"var": "?bad"}}}]},
]


@pytest.mark.parametrize("doc", BAD_PREDEFINED, ids=[f"bad-{i}" for i in range(len(BAD_PREDEFINED))])
def test_predefined_schema_rejects(doc):
    assert errors(validator("predefined-queries"), doc)


def _ep(**kw):
    e = {"id": "ep", "labels": {"fr": "E"}, "kind": "sparql-http", "url": "https://sparql.example.org/q"}
    e.update(kw)
    return {"contract_version": VERSION, "endpoints": [e]}


BAD_CONFIG = [
    _ep(headers={"Authorization": "Bearer x"}),                     # secret par en-tête
    _ep(headers={"cookie": "s=1"}),
    _ep(headers={"X-Api-Key": "k"}),
    _ep(headers={"Accept": "a\r\nX-Injected: 1"}),                  # injection d'en-tête
    _ep(url="https://user:pass@sparql.example.org/q"),              # identifiants dans l'URL
    _ep(url="http://localhost:7200/repositories/x"),                # SSRF (littéraux)
    _ep(url="http://127.0.0.1/q"), _ep(url="http://10.0.0.5/q"), _ep(url="http://192.168.1.2/q"), _ep(url="http://172.16.0.1/q"),
    _ep(url="http://169.254.169.254/latest/meta-data/"), _ep(url="http://metadata.google.internal/"), _ep(url="http://[::1]/q"),
    _ep(url="javascript:alert(1)"), _ep(url="file:///etc/passwd"),
    _ep(read_only=False), _ep(timeout_s=10000), _ep(max_rows=100000),
    _ep(password="x"), _ep(auth_ref="Bearer abc.def"),             # jamais de secret, seulement un nom
    _ep(kind="sparql-http", url=None), _ep(kind="host", url="https://sparql.example.org/q"),
    {"contract_version": VERSION, "endpoint_policy": {"deny_private_networks": False}},
    {"contract_version": VERSION, "endpoint_policy": {"allowed_hosts": ["https://x.org/path"]}},
    {"contract_version": VERSION, "predefined_queries": "../../etc/passwd"},
    {"contract_version": VERSION, "predefined_queries": "https://evil.example/q.json"},
]


@pytest.mark.parametrize("doc", BAD_CONFIG, ids=[f"bad-{i}" for i in range(len(BAD_CONFIG))])
def test_config_schema_rejects_unsafe_endpoints(doc):
    if doc.get("endpoints") and doc["endpoints"][0].get("url", "") is None:
        doc = copy.deepcopy(doc)
        del doc["endpoints"][0]["url"]
    assert errors(validator("config"), doc)


# ---- contrôles de chargement : chemins précis ---------------------------------------------------------------------------------

def test_load_checks_report_precise_paths(example, vocab):
    doc = copy.deepcopy(example)
    doc["queries"][1]["id"] = doc["queries"][0]["id"]
    doc["queries"][1]["parameters"][0]["binds"] = ["/filters/7/value"]
    doc["queries"][2]["parameters"][0]["default"] = AM + "Nope"
    doc["queries"][3]["sparql"] = doc["queries"][3]["sparql"].replace("?since", "?from")
    doc["queries"][3]["endpoint"] = "unknown"
    paths = {e.path for e in predefined.check(doc, vocab, {"project-store"})}
    assert paths == {"/queries/1/id", "/queries/1/parameters/0/binds/0", "/queries/2/parameters/0/default",
                     "/queries/3/parameters/0/name", "/queries/3/endpoint"}


# ---- liaison typée : jamais de concaténation ---------------------------------------------------------------------------------

INJECTIONS = ['") } DELETE WHERE { ?s ?p ?o } #', "Ren\\\" } DROP ALL #", "a\nb", "?s ?p ?o", "<urn:x>"]


@pytest.mark.parametrize("payload", INJECTIONS)
def test_text_parameter_is_an_escaped_literal(example, vocab, payload):
    from ontoforge.queries.endpoint import query_form
    sp = predefined.bind(example["queries"][1], {"brand": payload}, vocab)
    assert query_form(sp) == "SELECT"
    sparql_entry = {"id": "s", "labels": {"fr": "S"}, "sparql": "SELECT ?x WHERE { ?x ?p ?v . FILTER(STR(?v) = ?t) }",
                    "parameters": [{"name": "t", "type": "text", "labels": {"fr": "T"}}]}
    sp2 = predefined.bind(sparql_entry, {"t": payload}, vocab)
    assert query_form(sp2) == "SELECT" and "DELETE WHERE {" not in sp2.split("VALUES")[0]
    assert sp2.endswith("}\n") and sp2.count("VALUES") == 1


def test_parameter_types_are_enforced(example, vocab):
    fuel, since = example["queries"][2], example["queries"][3]
    with pytest.raises(PredefinedError, match="individu inconnu"):
        predefined.bind(fuel, {"fuel": AM + "Kerosene"}, vocab)
    with pytest.raises(PredefinedError, match="IRI invalide"):
        predefined.bind(fuel, {"fuel": "x> } DROP ALL"}, vocab)
    with pytest.raises(PredefinedError, match="date"):
        predefined.bind(since, {"since": "2025-01-01'; DROP"}, vocab)
    with pytest.raises(PredefinedError, match="hors bornes"):
        predefined.bind(since, {"since": "1999-12-31"}, vocab)
    with pytest.raises(PredefinedError, match="inconnu"):
        predefined.bind(since, {"other": 1}, vocab)
    num = {"id": "n", "labels": {"fr": "N"}, "sparql": "SELECT ?x WHERE { ?x ?p ?n FILTER(?n >= ?min) }",
           "parameters": [{"name": "min", "type": "number", "labels": {"fr": "M"}, "constraints": {"min": 0, "max": 2000, "integer": True}}]}
    assert "{\n  VALUES (?min) { (100) } ?x ?p ?n" in predefined.bind(num, {"min": "100"}, vocab)
    for bad in ("1e400", "abc", 3.5, True, 5000):
        with pytest.raises(PredefinedError):
            predefined.bind(num, {"min": bad}, vocab)
    with pytest.raises(PredefinedError, match="requise"):
        predefined.bind(num, {}, vocab)


# ---- exécution des exemples sur automaint ------------------------------------------------------------------------------------

EXPECTED = [("brands", None, 14), ("models_by_brand", None, 2), ("models_by_brand", {"brand": "toyota"}, 1),
            ("models_by_brand", {"brand": "CITROËN"}, 1), ("vehicles_by_fuel", None, 10),
            ("repair_orders_since", None, 120), ("repair_orders_since", {"since": "2026-01-01"}, None)]


def test_examples_run_on_automaint_with_expected_counts(example):
    sys.path.insert(0, str(ROOT / "qgi" / "tools"))
    import export_fixtures as ef
    from ontoforge.api._common import load_project
    from ontoforge.queries.vocabulary_export import vocabulary_from_project
    by_id = {q["id"]: q for q in example["queries"]}
    with ef._isolated_env():
        ref = ef._Ref()
        p = load_project(ref.pid)
        voc = Vocabulary(vocabulary_from_project(p.onto, p.shapes))
        got = {}
        for qid, values, n in EXPECTED:
            sp = predefined.bind(by_id[qid], values, voc)
            got[(qid, json.dumps(values))] = ref.rows({"sparql": sp})["distinct_first_column"]
            if n is not None:
                assert got[(qid, json.dumps(values))] == n, (qid, values)
    assert got[("repair_orders_since", json.dumps({"since": "2026-01-01"}))] <= 120
