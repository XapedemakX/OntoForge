"""L64 lot D : nœuds de référence des propriétés de données (SRC-03, D08 / D04 `reference_nodes`) et listes de
référence cachées (SRC-16, D14 en information)."""
import pytest

from ontoforge.core.onto_model import (DataRange, DatatypeProperty, Fact, Individual, LiteralValue, OntClass, OntologyMeta,
                                       OntoModel)
from ontoforge.core.shapes_model import NodeShape, Path, PropertyShape, ShapesModel, Targets
from ontoforge.mapping.engine import analyze
from ontoforge.mapping.rules import REGISTRY, catalog
from ontoforge.targets import curiosity as cur_gen
from ontoforge.targets import neo4j as neo_gen

NS = "https://example.org/l64d#"
XSD = "http://www.w3.org/2001/XMLSchema#"
STATUS = NS + "hasStatus"
TAGS = NS + "tag"
LEVEL = NS + "level"


def _onto(functional=True, with_enum=True) -> OntoModel:
    o = OntoModel(meta=OntologyMeta(iri=NS))
    for c in ("Item", "Batch"):
        o.classes[NS + c] = OntClass(iri=NS + c)
    rng = DataRange(one_of=[LiteralValue(value=v) for v in ("open", "closed", "it's")]) if with_enum else None
    o.datatype_properties[STATUS] = DatatypeProperty(iri=STATUS, domain=[NS + "Item"], range=[] if with_enum else [XSD + "string"],
                                                     range_expr=rng, functional=functional)
    o.datatype_properties[TAGS] = DatatypeProperty(iri=TAGS, domain=[NS + "Item"], range=[XSD + "string"])
    return o


def _carrier(pg, name="Item"):
    return pg.node_types[name]


# ---------------------------------------------------------------------------------------------------- SRC-03 (D08 / D04)
@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
def test_default_stays_enum_property(target):
    """Jamais par défaut : sans arbitrage, la propriété énumérée reste une propriété (D08 recommande enum_property)."""
    pg = analyze(_onto(), None, target)
    f = next(f for f in pg.findings if f.id == f"D08:{STATUS}")
    assert f.recommended == "enum_property" and "reference_nodes" in {o.id for o in f.options} and f.severity == "review"
    assert any(p.source == STATUS for p in _carrier(pg).properties)
    assert not any(nt.reference_values for nt in pg.node_types.values())
    assert not any(e.source == STATUS for e in pg.edge_types)


def test_d08_reference_nodes_curiosity():
    pg = analyze(_onto(), None, "curiosity", {f"D08:{STATUS}": "reference_nodes"})
    assert not any(p.source == STATUS for p in _carrier(pg).properties)
    ref = pg.node_types["Status"]
    assert ref.key == ["Value"] and ref.reference_values == ["open", "closed", "it's"]
    assert [p.name for p in ref.properties] == ["Value"] and ref.properties[0].enum == ["open", "closed", "it's"]
    assert not any(p.name == "Uri" for p in ref.properties)  # valeur littérale : pas d'IRI
    edges = [e for e in pg.edge_types if e.source == STATUS]
    assert [(e.name, e.from_, e.to, e.reverse, e.cardinality.out) for e in edges] == \
        [("HasStatus", "Item", "Status", "StatusOf", "0..1")]  # paire aller / retour Curiosity, fonctionnelle
    v = [v for v in pg.validations if v.source == STATUS and v.kind == "enum"]
    assert len(v) == 1 and v[0].node_type == "Status" and v[0].property == "Value"
    files = cur_gen.generate(pg)
    conn = next(t for n, t in files.items() if n.endswith("Connector.cs"))
    assert 'foreach (var v in new[] { "open", "closed", "it\'s" })' in conn
    assert "new Status { Value = v }" in conn
    assert "LinkAll(graph, dataDir, Edges.HasStatus, Edges.StatusOf" in conn


def test_d08_reference_nodes_neo4j():
    pg = analyze(_onto(), None, "neo4j", {f"D08:{STATUS}": "reference_nodes"})
    ref = pg.node_types["Status"]
    assert ref.key == ["value"] and ref.labels == ["Status"]
    e = next(e for e in pg.edge_types if e.source == STATUS)
    assert (e.name, e.from_, e.to, e.reverse) == ("HAS_STATUS", "Item", "Status", None)
    files = neo_gen.generate(pg)
    ingest = next(t for n, t in files.items() if n.endswith("ingest.cypher"))
    assert "UNWIND ['open', 'closed', 'it\\'s'] AS v\nMERGE (n:Status {value: v});" in ingest
    assert "MERGE (a)-[r:HAS_STATUS]->(b)" in ingest
    schema = next(t for n, t in files.items() if n.endswith("schema.cypher"))
    assert "Status" in schema


def test_d04_reference_nodes_open_values():
    """D04 sans énumération : type de référence sans liste fermée (valeurs rencontrées à l'ingestion), relation multiple."""
    pg = analyze(_onto(), None, "curiosity", {f"D04:{TAGS}": "reference_nodes"})
    ref = pg.node_types["Tag"]
    assert ref.reference_values == [] and ref.key == ["Value"] and ref.properties[0].enum == []
    e = next(e for e in pg.edge_types if e.source == TAGS)
    assert (e.name, e.to, e.cardinality.out) == ("HasTag", "Tag", "0..*")
    assert not any(p.source == TAGS for p in _carrier(pg).properties)
    conn = next(t for n, t in cur_gen.generate(pg).items() if n.endswith("Connector.cs"))
    assert "new Tag { Value = v }" not in conn  # rien à précharger


def test_name_collision_with_class_and_ascii():
    o = _onto()
    o.classes[NS + "Status"] = OntClass(iri=NS + "Status")
    o.datatype_properties[NS + "hasÉtat"] = DatatypeProperty(iri=NS + "hasÉtat", domain=[NS + "Batch"],
                                                              range_expr=DataRange(one_of=[LiteralValue(value="a")]))
    pg = analyze(o, None, "curiosity", {f"D08:{STATUS}": "reference_nodes", f"D08:{NS}hasÉtat": "reference_nodes"})
    assert "Status" in pg.node_types and pg.node_types["Status"].reference_values == []  # la classe garde son nom
    assert pg.node_types["StatusValue"].reference_values == ["open", "closed", "it's"]
    assert pg.node_types["Etat"].reference_values == ["a"]  # translittération ASCII (lot A)
    assert any(e.name == "HasEtat" and e.reverse == "EtatOf" for e in pg.edge_types)


def test_reference_nodes_deterministic():
    d = {f"D08:{STATUS}": "reference_nodes", f"D04:{TAGS}": "reference_nodes"}
    a = analyze(_onto(), None, "curiosity", d).model_dump_json(exclude={"meta"})
    b = analyze(_onto(), None, "curiosity", d).model_dump_json(exclude={"meta"})
    assert a == b


# ---------------------------------------------------------------------------------------------------- SRC-16 (D14)
def _with_individuals(values, prop=LEVEL, rng=XSD + "string", lang=None) -> OntoModel:
    o = _onto()
    o.datatype_properties[prop] = DatatypeProperty(iri=prop, domain=[NS + "Batch"], range=[rng] if rng else [])
    for i, val in enumerate(values):
        o.individuals[f"{NS}b{i}"] = Individual(iri=f"{NS}b{i}", types=[NS + "Batch"],
                                                facts=[Fact(property=prop, value=val, lang=lang)])
    return o


def _d14(pg):
    return [f for f in pg.findings if f.rule == "D14"]


@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
def test_d14_hidden_list_is_info_only(target):
    # L66 (revue w3c 1.2) : au moins 3 individus par valeur distincte, donc 9 pour 3 valeurs
    pg = analyze(_with_individuals(["low", "high", "low", "mid", "high", "low", "mid", "high", "mid"]), None, target)
    fs = _d14(pg)
    assert len(fs) == 1 and fs[0].severity == "info" and fs[0].subject == LEVEL
    assert "'high', 'low', 'mid'" in fs[0].detail and "9 individus" in fs[0].detail
    assert [o.id for o in fs[0].options] == ["report"]
    assert any(p.source == LEVEL for p in pg.node_types["Batch"].properties)  # jamais automatique
    assert not any(e.source == LEVEL for e in pg.edge_types)
    assert pg.summary()["pending"] == analyze(_with_individuals(list("abcdefghi")), None, target).summary()["pending"]


@pytest.mark.parametrize("values,kw", [
    (["a", "b", "a"], {}),                                  # trop peu d'individus
    (["a", "b", "c", "d", "e", "f"], {}),                   # aucune répétition
    (["x"] * 6, {}),                                        # une seule valeur : constante, pas une liste
    ([str(i % 11) for i in range(30)], {}),                 # trop de valeurs distinctes
    (["true", "false", "true", "false", "true"], {"rng": XSD + "boolean"}),
    (["a", "b", "a", "b", "a"], {"lang": "en", "rng": None}),
    (["12", "24", "12", "24", "12"], {"rng": XSD + "integer"}),  # mesure numérique : pas une liste (faux positif)
])
def test_d14_negatives(values, kw):
    assert _d14(analyze(_with_individuals(values, **kw), None, "curiosity")) == []


def test_d14_untyped_range_counts():
    assert len(_d14(analyze(_with_individuals(["a", "b", "a", "b", "a", "b"], rng=None), None, "neo4j"))) == 1


def test_d14_skips_declared_lists():
    o = _onto()
    for i in range(6):
        o.individuals[f"{NS}i{i}"] = Individual(iri=f"{NS}i{i}", types=[NS + "Item"],
                                                facts=[Fact(property=STATUS, value=["open", "closed"][i % 2])])
    assert _d14(analyze(o, None, "curiosity")) == []  # owl:oneOf déjà déclaré
    o = _with_individuals(["a", "b", "a", "b", "a"])
    sh = ShapesModel(shapes={NS + "S": NodeShape(id=NS + "S", targets=Targets(target_class=[NS + "Batch"]), properties=[
        PropertyShape(id=NS + "S-level", path=Path(kind="predicate", iri=LEVEL), in_=["a", "b"])])})
    assert _d14(analyze(o, sh, "curiosity")) == []


def test_d14_catalog_tooling_rule():
    assert "D14" in catalog.TOOLING_RULES and "D14" in REGISTRY and catalog.RULES["D14"]["severity"] == "info"
    assert len(catalog.TRANSPOSITION_RULES) == 66
