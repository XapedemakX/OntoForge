"""L78 : export Neo4j Ontology Graph Specification (OGS 3.0.0)."""
import copy
import json
import pathlib
import re

import pytest
import yaml
from fastapi.testclient import TestClient

from ontoforge.core.pg_model import (Cardinality, EdgeType, Finding, Materialization, NodeType, PGMeta, PGModel, PGProperty, Validation)
from ontoforge.io.rdf_import import parse_ontology
from ontoforge.mapping.engine import analyze
from ontoforge.targets import neo4j as neo, ogs

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCHEMA = json.loads((pathlib.Path(ogs.__file__).parent / "ogs_schema.json").read_text(encoding="utf-8"))
jsonschema = pytest.importorskip("jsonschema")  # dépendance de développement (comme les tests QGI)


def _pg(sample):
    p = next((ROOT / "samples" / sample).glob(f"{sample}.ttl"), None) or next((ROOT / "samples" / sample).glob("*.ttl"))
    m, _ = parse_ontology(p.read_text(encoding="utf-8"), filename=p.name)
    return analyze(m, None, "neo4j")


@pytest.fixture(scope="module", params=["automaint", "trap"])
def pg(request):
    return _pg(request.param)


def _validate(doc):
    jsonschema.Draft202012Validator(SCHEMA).validate(doc)
    assert ogs.validate_rules(doc) == []


def test_schema_and_rules_on_samples(pg):
    doc, warnings = ogs.build(pg)
    _validate(doc)
    assert doc["schema"] == ogs.OGS_SCHEMA_URI and doc["nodes"] and "relationships" in doc
    assert {w["code"] for w in warnings} >= {"OGS-NOT-OWL", "OGS-SPEC-VERSION"}
    assert doc["extensions"]["custom"]["ontoforge"]["warnings"] == warnings


def test_deterministic_and_formats(pg):
    a, b = ogs.export(pg), ogs.export(pg)
    assert a == b
    j = ogs.export(pg, "json")
    assert yaml.safe_load(a["content"]) == json.loads(j["content"])
    assert a["filename"].endswith(".ogs.yaml") and j["filename"].endswith(".ogs.json")


def test_names_match_ddl(pg):
    """Chaque nom de contrainte ou d'index OGS existe dans schema.cypher (actif ou en section Enterprise)."""
    ddl = neo.generate(pg)["schema.cypher"].replace("// CREATE", "CREATE")
    ddl_names = set(re.findall(r"CREATE (?:TEXT |FULLTEXT )?(?:CONSTRAINT|INDEX) (\w+)", ddl))
    doc, _ = ogs.build(pg)
    names = []
    for x in [*doc["nodes"].values(), *doc["relationships"].values()]:
        names += [c["name"] for c in (x.get("constraints") or {}).values()]
        names += [i["name"] for i in ((x.get("extensions") or {}).get("indexes") or {}).values()]
    assert names and len(names) == len(set(names))
    fulltext = [n for n in ddl_names if n.endswith("_fulltext")]  # le DDL en crée un seul ; OGS le scinde par label (OGS-FULLTEXT-SPLIT)
    stray = [n for n in names if n not in ddl_names and not any(n.startswith(f + "_") for f in fulltext)]
    assert not stray, stray


def test_labels_and_keys_follow_ddl(pg):
    doc, _ = ogs.build(pg)
    labels = {n["labels"]["identifier"] for n in doc["nodes"].values()}
    assert labels == {(nt.labels[0] if nt.labels else nt.name) for nt in pg.node_types.values()}
    assert {r["type"] for r in doc["relationships"].values()} == {e.name for e in pg.edge_types}


def test_existing_outputs_unchanged(pg):
    assert set(neo.generate(pg)) == {"schema.cypher", "ingest.cypher", "validation.cypher", "model.mmd", "README-neo4j.md"}


def test_loss_warnings_reference_findings():
    pg = _pg("trap")
    _, w = ogs.build(pg)
    lost_rules = {f.rule for f in pg.findings if f.severity in ("review", "lost")}
    for code, rule in (("OGS-LOST-C07", "C07"), ("OGS-LOST-O06", "O06"), ("OGS-LOST-O07", "O07")):
        if rule in lost_rules:
            item = next(x for x in w if x["code"] == code)
            assert item["findings"] and all(f.startswith(rule) for f in item["findings"])


def _hostile_pg():
    nasty = ["yes", "null", "1e3", "0x1F", "- x", "a: b", "# c", "&a", "*b", "!tag", "{", "|", ">", "%x", "@", "`", "<<", "=", "é\u2028x\u0085y", "a\nb: c\n- d",
             "\x00\x07ctl", "\ud800", "emoji \U0001F600", "x" * 5000, "../../etc/passwd", "'; DROP", "--- !!python/object/apply:os.system ['id']", "  "]
    pg = PGModel(target="neo4j", meta=PGMeta(name=nasty[20], iri="https://example.org/" + nasty[3]))
    for i, n in enumerate(nasty):
        props = [PGProperty(name=n, type="String", required=True, unique=(i % 2 == 0), indexed=True, description=n, pattern=n, source=n),
                 PGProperty(name="p" + str(i), type="Decimal", is_list=True, enum=[n, n + "x"], default=n)]
        pg.node_types[f"T{i}"] = NodeType(name=f"T{i}", labels=[n or "x", "Base"], properties=props, description=n, key=[n] if i % 3 == 0 else [], source=[n])
    pg.node_types["Base"] = NodeType(name="Base", labels=["Base"], properties=[PGProperty(name="uri")], key=["uri"])
    for i, n in enumerate(nasty):
        pg.edge_types.append(EdgeType(name=n, **{"from": f"T{i}"}, to="Base", description=n, symmetric=(i % 2 == 0), cardinality=Cardinality(out="1", in_="0..1"),
                                      properties=[PGProperty(name=n, unique=True, required=True, indexed=True)]))
    pg.validations.append(Validation(id=nasty[8], kind="enum", node_type="T1", description=nasty[22], params={"values": [nasty[1], None], "x": None}))
    pg.findings.append(Finding(id="C07:" + nasty[5], rule="C07", severity="lost", title=nasty[4], detail=nasty[4], subject=nasty[5]))
    return pg


def test_hostile_names_roundtrip_and_schema_valid():
    pg = _hostile_pg()
    for fmt in ("yaml", "json"):
        r = ogs.export(pg, fmt)
        loaded = yaml.safe_load(r["content"]) if fmt == "yaml" else json.loads(r["content"])
        doc, _ = ogs.build(pg)
        assert loaded == json.loads(json.dumps(doc))  # aucun scalaire réinterprété (yes, null, <<, !tag, ...)
        assert "\x00" not in r["content"]
        jsonschema.Draft202012Validator(SCHEMA).validate(loaded)
        assert ogs.validate_rules(loaded) == []
    assert not any(isinstance(v, str) and v.startswith("!!") for v in json.loads(ogs.export(pg, "json")["content"])["nodes"])


def test_no_none_in_custom_and_bounded_sizes():
    pg = _hostile_pg()
    doc, _ = ogs.build(pg)

    def walk(x, path=""):
        if isinstance(x, dict):
            for k, v in x.items():
                assert v is not None, path + "/" + k
                walk(v, path + "/" + k)
        elif isinstance(x, list):
            for v in x:
                assert v is not None, path
                walk(v, path)
        elif isinstance(x, str):
            assert len(x) <= 65536
    walk(doc["extensions"])
    for n in doc["nodes"].values():
        assert len(n.get("description", "")) <= 1024
        for k, p in n["properties"].items():
            assert 0 < len(k) <= 256 and len(p.get("description", "")) <= 1024


def test_size_limit(monkeypatch):
    monkeypatch.setitem(ogs.LIMITS, "document_bytes", 100)
    with pytest.raises(ogs.OgsTooLarge):
        ogs.export(_pg("automaint"))


def test_only_neo4j_target():
    pg = _pg("automaint").model_copy(update={"target": "curiosity"})
    with pytest.raises(ValueError):
        ogs.build(pg)


def test_relationship_cardinality_mapping():
    pg = PGModel(target="neo4j", meta=PGMeta(name="m"))
    pg.node_types["A"] = NodeType(name="A", labels=["A"], properties=[PGProperty(name="uri")], key=["uri"])
    pg.node_types["B"] = NodeType(name="B", labels=["B"], properties=[PGProperty(name="uri")], key=["uri"])
    pg.edge_types.append(EdgeType(name="REL", **{"from": "A"}, to="B", cardinality=Cardinality(out="0..1", in_="1..*")))
    doc, w = ogs.build(pg)
    r = doc["relationships"]["rel"]
    assert r["from"] == {"node": "a", "min_count": 0, "max_count": 1} and r["to"] == {"node": "b", "min_count": 1}
    assert any(x["code"] == "OGS-CARDINALITY" for x in w)


def test_decimal_and_symmetric_warnings():
    pg = PGModel(target="neo4j", meta=PGMeta(name="m"))
    pg.node_types["A"] = NodeType(name="A", labels=["A"], properties=[PGProperty(name="uri"), PGProperty(name="amount", type="Decimal")], key=["uri"])
    pg.edge_types.append(EdgeType(name="KNOWS", **{"from": "A"}, to="A", symmetric=True))
    _, w = ogs.build(pg)
    codes = {x["code"] for x in w}
    assert {"OGS-DECIMAL", "OGS-UNDIRECTED"} <= codes


def test_rules_detect_violations(pg):
    doc, _ = ogs.build(pg)
    bad = copy.deepcopy(doc)
    rel = next(iter(bad["relationships"].values()))
    rel["from"]["node"] = "inconnu"
    rel["to"].update({"count": 1, "min_count": 1})
    assert {i["code"] for i in ogs.validate_rules(bad)} >= {"missing_relationship_node", "count_and_bounds"}
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.Draft202012Validator(SCHEMA).validate({**doc, "surprise": 1})


# --- API -------------------------------------------------------------------------------------
@pytest.fixture
def client():
    from ontoforge.main import app
    return TestClient(app)


def test_api_ogs(client):
    pid = client.post("/api/projects", json={"name": "ogs", "sample": "automaint"}).json()["id"]
    before = client.get(f"/api/projects/{pid}/generate/neo4j").json()
    r = client.get(f"/api/projects/{pid}/generate/neo4j/ogs")
    assert r.status_code == 200
    body = r.json()
    assert body["format"] == "yaml" and body["spec_version"] == "3.0.0" and body["stats"]["nodes"] > 5
    jsonschema.Draft202012Validator(SCHEMA).validate(yaml.safe_load(body["content"]))
    j = client.get(f"/api/projects/{pid}/generate/neo4j/ogs?format=json&lang=en").json()
    assert json.loads(j["content"])["schema"] == ogs.OGS_SCHEMA_URI
    assert any("OGS is a property-graph schema" in w["message"] for w in j["warnings"])
    assert client.get(f"/api/projects/{pid}/generate/neo4j").json() == before  # sortie DDL inchangée
    assert "ogs" not in " ".join(client.get(f"/api/projects/{pid}/generations").json()[0]["files"])
    assert client.get(f"/api/projects/{pid}/generate/neo4j/ogs?format=xml").status_code == 422
    assert client.get(f"/api/projects/{pid}/generate/curiosity/ogs").status_code == 422
    assert client.get(f"/api/projects/{pid}/generate/neo4j/ogs?model_version=" + "x" * 65).status_code == 422


@pytest.mark.parametrize("sample", ["automaint", "trap"])
def test_example_files_are_up_to_date(sample):
    """docs/exemples/ogs/<exemple>.ogs.yaml = sortie actuelle (régénérer : voir docs/guide/utilisateur.md, section Exports)."""
    got = ogs.export(_pg(sample), "yaml", "fr")["content"]
    assert (ROOT / "docs" / "exemples" / "ogs" / f"{sample}.ogs.yaml").read_text(encoding="utf-8") == got
