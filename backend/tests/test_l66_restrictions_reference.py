"""L66 : restrictions D13 et formes SHACL reportées sur la relation des nœuds de référence, `sh:in` seul en liste fermée,
corrections des revues neo4j, curiosity et w3c du lot L64 (D14, D06, N02, N03, échappements Cypher, README Curiosity)."""
import re

import pytest

from ontoforge.core.onto_model import (Annotation, DataRange, DatatypeProperty, Fact, Individual, LiteralValue, ObjectProperty,
                                       OntClass, OntologyMeta, OntoModel, Restriction)
from ontoforge.core.pg_model import NodeType, PGProperty
from ontoforge.core.shapes_model import NodeShape, Path, PropertyShape, ShapesModel, Targets
from ontoforge.mapping.engine import analyze
from ontoforge.mapping.rules.naming import is_opaque
from ontoforge.targets import curiosity as cur_gen
from ontoforge.targets import neo4j as neo_gen

NS = "https://example.org/l66#"
XSD = "http://www.w3.org/2001/XMLSchema#"
STATUS, TAGS, CODE = NS + "hasStatus", NS + "tag", NS + "code"
EDGE = {"curiosity": ("HasStatus", "Item"), "neo4j": ("HAS_STATUS", "Item")}
TAG_EDGE = {"curiosity": "HasTag", "neo4j": "HAS_TAG"}


def _onto(restrictions=(), functional=True, enum=True, code_shin=False) -> OntoModel:
    o = OntoModel(meta=OntologyMeta(iri=NS))
    o.classes[NS + "Item"] = OntClass(iri=NS + "Item", restrictions=list(restrictions))
    rng = DataRange(one_of=[LiteralValue(value=v) for v in ("open", "closed")]) if enum else None
    o.datatype_properties[STATUS] = DatatypeProperty(iri=STATUS, domain=[NS + "Item"], range=[] if enum else [XSD + "string"],
                                                     range_expr=rng, functional=functional)
    o.datatype_properties[TAGS] = DatatypeProperty(iri=TAGS, domain=[NS + "Item"], range=[XSD + "string"])
    o.datatype_properties[CODE] = DatatypeProperty(iri=CODE, domain=[NS + "Item"], range=[XSD + "string"], functional=True)
    return o


def _shapes(*props) -> ShapesModel:
    return ShapesModel(shapes={NS + "S": NodeShape(id=NS + "S", targets=Targets(target_class=[NS + "Item"]),
                                                   properties=list(props))})


def _ps(pid, prop, **kw) -> PropertyShape:
    return PropertyShape(id=NS + pid, path=Path(kind="predicate", iri=prop), **kw)


def _file(files, suffix):
    return next(t for n, t in files.items() if n == suffix or n.endswith("/" + suffix))


def _gen(pg, target):
    return (cur_gen if target == "curiosity" else neo_gen).generate(pg)


def _edge_vals(pg, edge):
    return [v for v in pg.validations if v.edge_type == edge]


# ------------------------------------------------------------------------------------- (1) D13 reportée sur la relation
@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
def test_d13_some_on_reference_edge(target):
    pg = analyze(_onto([Restriction(property=STATUS, kind="some", filler=XSD + "string")]), None, target,
                 {f"D08:{STATUS}": "reference_nodes", f"D13:{NS}Item:{STATUS}": "validation"})
    edge, carrier = EDGE[target]
    e = next(e for e in pg.edge_types if e.source == STATUS)
    assert e.cardinality.out == "1"  # fonctionnelle (0..1) + some (min 1)
    vs = _edge_vals(pg, edge)
    assert {(v.kind, v.node_type) for v in vs} == {("existence", carrier), ("functional", carrier)}
    files = _gen(pg, target)
    if target == "neo4j":
        val = _file(files, "validation.cypher")
        assert "WHERE NOT EXISTS { (n)-[:HAS_STATUS]->() }" in val
        assert re.search(r"COUNT \{ \(n\)-\[:HAS_STATUS\]->\(\) \} AS cnt\nWHERE cnt > 1", val)
    else:
        conn = _file(files, "Connector.cs")
        assert 'var c = Degree("HasStatus", "Item", key, "Out");' in conn
        assert "if (c < 1)" in conn and "if (c > 1)" in conn


@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
@pytest.mark.parametrize("kind,n,card,cond", [("min", 2, "1..*", "< 2"), ("max", 3, "0..*", "> 3"),
                                              ("exactly", 2, "1..*", "> 2")])
def test_d13_cardinalities_on_open_reference_edge(target, kind, n, card, cond):
    pg = analyze(_onto([Restriction(property=TAGS, kind=kind, n=n)]), None, target,
                 {f"D04:{TAGS}": "reference_nodes", f"D13:{NS}Item:{TAGS}": "validation"})
    edge = TAG_EDGE[target]
    assert next(e for e in pg.edge_types if e.name == edge).cardinality.out == card
    vs = _edge_vals(pg, edge)
    assert len(vs) == 1 and vs[0].kind == "cardinality" and vs[0].params["direction"] == "out"
    text = _file(_gen(pg, target), "validation.cypher" if target == "neo4j" else "Connector.cs")
    assert (f"cnt {cond}" if target == "neo4j" else f"c {cond}") in text


@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
def test_d13_without_reference_nodes_stays_on_property(target):
    pg = analyze(_onto([Restriction(property=TAGS, kind="min", n=2)]), None, target,
                 {f"D13:{NS}Item:{TAGS}": "validation"})
    assert not [v for v in pg.validations if v.edge_type]
    assert any(v.property and v.kind in ("existence", "cardinality") for v in pg.validations if v.id.startswith("D13:"))


@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
def test_d13_ignore_gives_no_check(target):
    pg = analyze(_onto([Restriction(property=TAGS, kind="min", n=2)]), None, target,
                 {f"D04:{TAGS}": "reference_nodes", f"D13:{NS}Item:{TAGS}": "ignore"})
    assert not _edge_vals(pg, TAG_EDGE[target])
    assert next(e for e in pg.edge_types if e.name == TAG_EDGE[target]).cardinality.out == "0..*"


@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
@pytest.mark.parametrize("restr", [Restriction(property=TAGS, kind="min", n=1, filler=XSD + "integer"),  # qualifiée
                                   Restriction(property=TAGS, kind="value", value=LiteralValue(value="x"))])
def test_d13_not_transferable_is_explicit_loss(target, restr):
    pg = analyze(_onto([restr]), None, target, {f"D04:{TAGS}": "reference_nodes", f"D13:{NS}Item:{TAGS}": "validation"})
    vs = _edge_vals(pg, TAG_EDGE[target])
    assert len(vs) == 1 and vs[0].kind == "other" and vs[0].params["lost"] and "à arbitrer" in vs[0].description
    f = next(f for f in pg.findings if f.id == f"D13:{NS}Item:{TAGS}")
    assert f.severity == "review"
    text = _file(_gen(pg, target), "validation.cypher" if target == "neo4j" else "Connector.cs")
    assert ("NotChecked(" if target == "curiosity" else "À COMPLÉTER") in text


def _sub_onto():
    o = _onto()
    o.classes[NS + "Special"] = OntClass(iri=NS + "Special", sub_class_of=[NS + "Item"],
                                         restrictions=[Restriction(property=TAGS, kind="min", n=1)])
    o.individuals[NS + "i1"] = Individual(iri=NS + "i1", types=[NS + "Item"])  # Item concret
    return o


def test_d13_flattened_subclass_is_explicit_loss_curiosity():
    """Curiosity : sous-classe aplatie (discriminant) ; le contrôle de degré ne filtre pas le discriminant → perte signalée."""
    pg = analyze(_sub_onto(), None, "curiosity", {f"D04:{TAGS}": "reference_nodes", f"D13:{NS}Special:{TAGS}": "validation"})
    assert pg.node_types["Item"].discriminator
    vs = _edge_vals(pg, "HasTag")
    assert len(vs) == 1 and vs[0].kind == "other" and "sous-classe aplatie" in vs[0].description
    assert next(e for e in pg.edge_types if e.name == "HasTag").cardinality.out == "0..*"
    assert 'NotChecked("D13:' in _file(cur_gen.generate(pg), "Connector.cs")


def test_d13_subtype_label_checked_neo4j():
    """Neo4j : le sous-type porte aussi le label parent ; contrôle sur :Special, relation du parent inchangée."""
    pg = analyze(_sub_onto(), None, "neo4j", {f"D04:{TAGS}": "reference_nodes", f"D13:{NS}Special:{TAGS}": "validation"})
    vs = _edge_vals(pg, "HAS_TAG")
    assert [(v.kind, v.node_type) for v in vs] == [("existence", "Special")]
    assert next(e for e in pg.edge_types if e.name == "HAS_TAG").cardinality.out == "0..*"
    val = _file(neo_gen.generate(pg), "validation.cypher")
    assert "MATCH (n:Special)\nWHERE NOT EXISTS { (n)-[:HAS_TAG]->() }" in val


# ------------------------------------------------------------------------------------ SHACL sur la relation de référence
@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
def test_shacl_counts_and_pattern_on_reference(target):
    sh = _shapes(_ps("tag", TAGS, min_count=1, max_count=4, pattern="^[a-z]+$", min_inclusive="3"))
    pg = analyze(_onto(), sh, target, {f"D04:{TAGS}": "reference_nodes"})
    edge = TAG_EDGE[target]
    assert next(e for e in pg.edge_types if e.name == edge).cardinality.out == "1..*"
    shv = [v for v in pg.validations if v.id.startswith("SH:")]
    assert any(v.edge_type == edge and v.kind == "cardinality" and v.params["min"] == 1 and v.params["max"] == 4 for v in shv)
    ref = "Tag" if target == "curiosity" else "Tag"
    assert any(v.kind == "pattern" and v.node_type == ref for v in shv)
    assert any(v.kind == "other" and v.params.get("lost") for v in shv)  # bornes : signalées, pas perdues en silence


# ------------------------------------------------------------------------------------------- (2) sh:in seul, liste fermée
def _shin_onto():
    return _onto(enum=False)


SHIN = [LiteralValue(value="b"), LiteralValue(value="a", lang="en"), LiteralValue(value="b"),
        LiteralValue(value="7", datatype=XSD + "integer"), NS + "SomeIri"]


@pytest.mark.parametrize("target", ["curiosity", "neo4j"])
def test_shin_alone_feeds_reference_values(target):
    sh = _shapes(_ps("st", STATUS, in_=SHIN), _ps("st2", STATUS, in_=[LiteralValue(value="c"), LiteralValue(value="a")]))
    pg = analyze(_shin_onto(), sh, target, {f"D08:{STATUS}": "reference_nodes"})
    f = next(f for f in pg.findings if f.id == f"D08:{STATUS}")
    assert f.recommended == "enum_property" and "sh:in seul" in f.detail
    assert "langue" in f.detail and "datatypes" in f.detail and "IRI exclues" in f.detail
    ref = next(nt for nt in pg.node_types.values() if nt.reference_of == STATUS)
    assert ref.reference_values == ["7", "a", "b", "c"]  # union, dédoublonnée, triée
    enum = [v for v in pg.validations if v.kind == "enum" and v.node_type == ref.name]
    assert len(enum) == 1 and enum[0].params["values"] == ["7", "a", "b", "c"]  # pas de doublon D08 / SHACL
    files = _gen(pg, target)
    if target == "neo4j":
        assert "UNWIND ['7', 'a', 'b', 'c'] AS v" in _file(files, "ingest.cypher")
    else:
        assert 'foreach (var v in new[] { "7", "a", "b", "c" })' in _file(files, "Connector.cs")


def test_shin_order_independent():
    a = _shapes(_ps("st", STATUS, in_=[LiteralValue(value=x) for x in "zyx"]))
    b = _shapes(_ps("st", STATUS, in_=[LiteralValue(value=x) for x in "xzy"]))
    d = {f"D08:{STATUS}": "reference_nodes"}
    va = analyze(_shin_onto(), a, "neo4j", d).node_types["Status"].reference_values
    vb = analyze(_shin_onto(), b, "neo4j", d).node_types["Status"].reference_values
    assert va == vb == ["x", "y", "z"]


def test_shin_without_arbitration_keeps_property_and_single_check():
    sh = _shapes(_ps("st", STATUS, in_=[LiteralValue(value="a"), LiteralValue(value="b")]))
    pg = analyze(_shin_onto(), sh, "curiosity")
    assert any(p.source == STATUS for p in pg.node_types["Item"].properties)
    assert not any(nt.reference_values for nt in pg.node_types.values())
    assert not [v for v in pg.validations if v.id.startswith("D08:")]  # le contrôle reste celui de la forme
    assert [v.kind for v in pg.validations if v.id.startswith(f"SH:{NS}Item:{STATUS}")] == ["enum"]


def test_shin_negatives():
    only_iris = _shapes(_ps("st", STATUS, in_=[NS + "A", NS + "B"]))
    assert not [f for f in analyze(_shin_onto(), only_iris, "neo4j").findings if f.id == f"D08:{STATUS}"]
    assert not [f for f in analyze(_shin_onto(), None, "neo4j").findings if f.id == f"D08:{STATUS}"]


def test_oneof_wins_over_shin_and_differing_shin_is_checked():
    sh = _shapes(_ps("st", STATUS, in_=[LiteralValue(value="open")]))
    pg = analyze(_onto(), sh, "neo4j", {f"D08:{STATUS}": "reference_nodes"})
    assert pg.node_types["Status"].reference_values == ["open", "closed"]  # ordre déclaré de owl:oneOf
    assert any(v.kind == "enum" and v.id.startswith("SH:") and v.params["values"] == ["open"] for v in pg.validations)


# --------------------------------------------------------------------------------------------------- revue neo4j (L64d)
def test_neo4j_multiline_value_is_escaped():
    o = _onto()
    o.datatype_properties[STATUS].range_expr = DataRange(one_of=[LiteralValue(value=v) for v in ("a\nb", "x;", "t\tu")])
    pg = analyze(o, None, "neo4j", {f"D08:{STATUS}": "reference_nodes"})
    files = neo_gen.generate(pg)
    assert "UNWIND ['a\\nb', 'x;', 't\\tu'] AS v" in _file(files, "ingest.cypher")
    for text in (_file(files, "validation.cypher"), _file(files, "ingest.cypher")):
        for line in text.splitlines():
            assert not line.startswith("b"), line  # la suite d'une valeur multiligne n'échappe jamais au commentaire
            if "x;" in line:
                assert line.lstrip().startswith("//") or "'x;'" in line, line
    assert neo_gen.literal("a\r\nb c") == "'a\\r\\nb\\u2028c'"


def test_neo4j_open_list_merges_and_closed_list_matches():
    pg = analyze(_onto(), None, "neo4j", {f"D08:{STATUS}": "reference_nodes", f"D04:{TAGS}": "reference_nodes"})
    ingest = _file(neo_gen.generate(pg), "ingest.cypher")
    assert re.search(r"MERGE \(b:Tag \{value: [^}]+\}\)", ingest) and "liste ouverte" in ingest
    assert re.search(r"MATCH \(b:Status \{value: [^}]+\}\)", ingest) and "liste fermée : une valeur absente" in ingest
    assert "toujours STRING" in ingest


def test_neo4j_constraint_names_never_collide():
    pg = analyze(_onto(), None, "neo4j", {f"D08:{STATUS}": "reference_nodes"})
    pg.node_types["Status_"] = NodeType(name="Status_", labels=["Status_"], key=["value"],
                                        properties=[PGProperty(name="value", type="String", required=True, unique=True)])
    schema = _file(neo_gen.generate(pg), "schema.cypher")
    names = re.findall(r"CREATE CONSTRAINT (\S+) IF NOT EXISTS", schema)
    assert "status_key_unique" in names and "status_key_unique_2" in names
    assert len(names) == len(set(names))


# ----------------------------------------------------------------------------------------------- revue curiosity (L64d)
@pytest.mark.parametrize("prop,cls", [("hasKey", "KeyNode"), ("hasProperty", "PropertyNode"), ("hasTimestamp", "TimestampNode")])
def test_curiosity_reserved_attribute_class_names(prop, cls):
    o = _onto()
    o.datatype_properties[NS + prop] = DatatypeProperty(iri=NS + prop, domain=[NS + "Item"], range=[XSD + "string"])
    pg = analyze(o, None, "curiosity", {f"D04:{NS}{prop}": "reference_nodes"})
    schema = _file(cur_gen.generate(pg), "Schema.cs")
    assert f"class {cls}" in schema and not re.search(rf"class {cls[:-4]}\b(?!Node)", schema)


def test_curiosity_readme_reference_nodes():
    pg = analyze(_onto(), None, "curiosity", {f"D08:{STATUS}": "reference_nodes", f"D04:{TAGS}": "reference_nodes"})
    readme = _file(cur_gen.generate(pg), "README-curiosity.md")
    assert "Related Facets" in readme and "pas en C#" in readme
    assert "`data/Tag.json`" in readme and "data/links/HasTag__<Porteur>__Tag.json" in readme
    assert "Warning" in readme


def test_n03_lists_kinds_and_migration_warning():
    o = OntoModel(meta=OntologyMeta(iri=NS))
    o.classes[NS + "Équipe"] = OntClass(iri=NS + "Équipe")
    o.object_properties[NS + "aÉté"] = ObjectProperty(iri=NS + "aÉté", domain=[NS + "Équipe"], range=[NS + "Équipe"])
    o.datatype_properties[NS + "intitulé"] = DatatypeProperty(iri=NS + "intitulé", domain=[NS + "Équipe"])
    for target in ("curiosity", "neo4j"):
        f = next(f for f in analyze(o, None, target, {}, {"ascii_names": False}).findings if f.rule == "N03")
        assert "types : " in f.detail and "propriétés : " in f.detail and "arêtes : " in f.detail, f.detail
        assert "choix OntoForge" in f.detail
    f = next(f for f in analyze(o, None, "curiosity", {}, {"ascii_names": False}).findings if f.rule == "N03")
    assert "À VÉRIFIER (doublons probables)" in f.detail


# ---------------------------------------------------------------------------------------------------- revue w3c (L64)
LEVEL = NS + "level"


def _carriers(values, datatype=None, rng=None):
    o = _onto()
    o.datatype_properties[LEVEL] = DatatypeProperty(iri=LEVEL, domain=[NS + "Item"], range=[rng] if rng else [])
    for i, v in enumerate(values):
        o.individuals[f"{NS}x{i}"] = Individual(iri=f"{NS}x{i}", types=[NS + "Item"],
                                                facts=[Fact(property=LEVEL, value=v, datatype=datatype)])
    return o


def _d14(o):
    return [f for f in analyze(o, None, "neo4j").findings if f.rule == "D14"]


def test_d14_positive_and_message():
    fs = _d14(_carriers(["low", "high"] * 3))
    assert len(fs) == 1 and "axiome" in fs[0].detail and "contrôle de validation" in fs[0].detail


@pytest.mark.parametrize("values,dt", [
    (["1", "2"] * 4, XSD + "integer"),                          # portée absente, valeurs typées
    (["2026-01-01", "2026-02-01"] * 4, XSD + "date"),
    (["true", "false"] * 4, XSD + "boolean"),
    (["Alice", "Bruno", "Alice", "Bruno", "Alice"], None),      # deux prénoms répétés : 5 < 3 × 2
    (["une valeur bien trop longue pour être une liste", "x"] * 4, None),
    (["a b c d", "e"] * 4, None),                               # plus de 3 mots
])
def test_d14_negatives(values, dt):
    assert _d14(_carriers(values, dt)) == []


def _lang_onto(values):
    o = OntoModel(meta=OntologyMeta(iri=NS))
    o.classes[NS + "Doc"] = OntClass(iri=NS + "Doc")
    o.datatype_properties[NS + "title"] = DatatypeProperty(iri=NS + "title", domain=[NS + "Doc"],
                                                           range=["http://www.w3.org/1999/02/22-rdf-syntax-ns#langString"])
    for i, (text, lang) in enumerate(values):
        o.individuals[f"{NS}d{i}"] = Individual(iri=f"{NS}d{i}", types=[NS + "Doc"],
                                                facts=[Fact(property=NS + "title", value=text, lang=lang)])
    return o


def _lang_shapes(*specs):
    props = [PropertyShape(id=f"{NS}t{i}", path=Path(kind="predicate", iri=NS + "title"), language_in=li, unique_lang=u)
             for i, (li, u) in enumerate(specs)]
    return ShapesModel(shapes={NS + "D": NodeShape(id=NS + "D", targets=Targets(target_class=[NS + "Doc"]), properties=props)})


def _d06(pg):
    return next(f for f in pg.findings if f.rule == "D06")


def test_d06_unique_lang_with_covered_tag_is_not_scalar():
    pg = analyze(_lang_onto([("Colour", "en-GB"), ("Color", "en")]), _lang_shapes((["en"], True)), "curiosity")
    d = _d06(pg).detail
    assert "compte par étiquette exacte" in d and "une valeur par langue" not in d


def test_d06_partial_unique_lang_and_union_note():
    pg = analyze(_lang_onto([("a", "en"), ("b", "fr")]), _lang_shapes((["en"], True), (["fr"], False)), "neo4j")
    d = _d06(pg).detail
    assert "une partie des formes" in d and "conjonction" in d


def test_n02_non_latin_local_name_is_not_opaque():
    assert not is_opaque("Вода") and not is_opaque("名前") and is_opaque("_0042_") and is_opaque("BFO_0000001")


def test_n02_several_preflabels_refer_to_bp27():
    o = OntoModel(meta=OntologyMeta(iri=NS))
    pref = "http://www.w3.org/2004/02/skos/core#prefLabel"
    o.classes[NS + "C_0000123"] = OntClass(iri=NS + "C_0000123", annotations=[
        Annotation(property=pref, value="Pump", lang="en"), Annotation(property=pref, value="Heat pump", lang="en")])
    f = next(f for f in analyze(o, None, "curiosity").findings if f.rule == "N02")
    assert "BP27" in f.detail and "« Heat pump »" in f.detail


def test_import_warns_on_bad_language_in_member():
    from ontoforge.shacl.import_shapes import parse_shapes
    ttl = """@prefix sh: <http://www.w3.org/ns/shacl#> . @prefix ex: <https://example.org/l66#> .
ex:S a sh:NodeShape ; sh:targetClass ex:Doc ; sh:property [ sh:path ex:title ; sh:languageIn ( "en" "fr"@fr ex:x ) ] ."""
    _, warnings = parse_shapes(ttl, "turtle")
    assert any("sh:languageIn contient des membres" in w for w in warnings), warnings
