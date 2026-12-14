"""L64 lot B (SRC-01) : D06 piloté par sh:languageIn (plages BCP47, langMatches) et sh:uniqueLang (forme de propriété)."""
import pytest

from ontoforge.core.onto_model import DatatypeProperty, Fact, Individual, OntClass, OntologyMeta, OntoModel
from ontoforge.core.shapes_model import NodeShape, Path, PropertyShape, ShapesModel, Targets
from ontoforge.mapping.engine import analyze
from ontoforge.mapping.rules.data import lang_matches, normalize_ranges

NS = "https://example.org/l64#"
RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
XSD = "http://www.w3.org/2001/XMLSchema#"


def _onto(rng=RDF + "langString", values=()) -> OntoModel:
    o = OntoModel(meta=OntologyMeta(iri=NS))
    o.classes[NS + "Doc"] = OntClass(iri=NS + "Doc")
    o.datatype_properties[NS + "title"] = DatatypeProperty(iri=NS + "title", domain=[NS + "Doc"], range=[rng])
    for i, (text, lang) in enumerate(values):
        o.individuals[f"{NS}d{i}"] = Individual(iri=f"{NS}d{i}", types=[NS + "Doc"], facts=[
            Fact(property=NS + "title", value=text, lang=lang)])
    return o


def _shapes(language_in=(), unique=False, extra=None) -> ShapesModel:
    props = [PropertyShape(id=NS + "DocShape-title", path=Path(kind="predicate", iri=NS + "title"),
                           language_in=list(language_in), unique_lang=unique)]
    if extra:
        props.append(PropertyShape(id=NS + "DocShape-title2", path=Path(kind="predicate", iri=NS + "title"), language_in=extra))
    return ShapesModel(shapes={NS + "DocShape": NodeShape(id=NS + "DocShape", targets=Targets(target_class=[NS + "Doc"]),
                                                          properties=props)})


def _title_props(pg):
    return sorted((p.name, p.lang, p.is_list) for p in pg.node_types["Doc"].properties if p.source == NS + "title")


def _d06(pg):
    return [f for f in pg.findings if f.rule == "D06"]


def test_lang_matches_basic_filtering():
    assert lang_matches("en-GB", "en") and lang_matches("EN", "en") and lang_matches("fr", "*")
    assert not lang_matches("eng", "en") and not lang_matches("", "*") and not lang_matches("en", "en-GB")


def test_normalize_ranges():
    assert normalize_ranges(["en", "en-GB", "EN", " fr "]) == ["en", "fr"]
    assert normalize_ranges(["de", "*"]) == ["*"]
    assert normalize_ranges(["en-GB", "en-US"]) == ["en-gb", "en-us"]


@pytest.mark.parametrize("target,expected", [("curiosity", [("TitleFr", "fr", False)]), ("neo4j", [("title_fr", "fr", False)])])
def test_language_in_fr_gives_single_property(target, expected):
    pg = analyze(_onto(), _shapes(["fr"]), target)
    assert _title_props(pg) == expected
    assert "Note" not in _d06(pg)[0].detail


def test_language_in_en_covers_en_gb_and_unique_lang_is_scalar():
    pg = analyze(_onto(values=[("Colour", "en-GB"), ("Titre", "fr")]), _shapes(["en", "en-GB"], unique=True), "curiosity",
                 {f"D04:{NS}title": "list_property"})
    assert [(n, lang) for n, lang, _ in _title_props(pg)] == [("TitleEn", "en")]
    assert all(not is_list for _, _, is_list in _title_props(pg))
    detail = _d06(pg)[0].detail
    assert "en-GB rangé(s) sous la plage" in detail and "valeurs hors sh:languageIn ignorées : fr" in detail
    assert "sh:uniqueLang" in detail


def test_unique_lang_alone_triggers_d06_with_observed_languages():
    pg = analyze(_onto(rng=XSD + "string", values=[("a", "de"), ("b", "it")]), _shapes(unique=True), "neo4j")
    assert [n for n, _, _ in _title_props(pg)] == ["title_de", "title_it"]


def test_star_range_falls_back_to_observed_languages():
    pg = analyze(_onto(values=[("x", "es")]), _shapes(["*"]), "curiosity")
    assert [n for n, _, _ in _title_props(pg)] == ["TitleEs"]
    assert "« * »" in _d06(pg)[0].detail


def test_differing_lists_are_united_with_a_note():
    pg = analyze(_onto(), _shapes(["fr"], extra=["en"]), "curiosity")
    assert [n for n, _, _ in _title_props(pg)] == ["TitleEn", "TitleFr"]
    assert "union retenue" in _d06(pg)[0].detail


def test_without_declaration_keeps_default_with_explanatory_note():
    pg = analyze(_onto(), None, "curiosity")
    assert [n for n, _, _ in _title_props(pg)] == ["TitleEn", "TitleFr"]
    assert "aucune langue déclarée (sh:languageIn) ni observée" in _d06(pg)[0].detail


def test_ontology_without_any_language_invents_no_column():
    for shapes in (None, ShapesModel()):
        for target in ("curiosity", "neo4j"):
            pg = analyze(_onto(rng=XSD + "string", values=[("plain", None)]), shapes, target)
            assert [lang for _, lang, _ in _title_props(pg)] == [None]
            assert not _d06(pg)


def test_unique_lang_on_node_shape_is_not_modelled():
    from ontoforge.shacl.import_shapes import parse_shapes
    ttl = f"""@prefix sh: <http://www.w3.org/ns/shacl#> . @prefix ex: <{NS}> .
ex:S a sh:NodeShape ; sh:targetClass ex:Doc ; sh:uniqueLang true ."""
    model, warnings = parse_shapes(ttl, "turtle")
    assert any("uniqueLang" in w for w in warnings + model.warnings), warnings


def test_d06_english_notes():
    from ontoforge import localize
    for pg in (analyze(_onto(), None, "curiosity"), analyze(_onto(values=[("x", "de")]), _shapes(["en"], unique=True), "neo4j")):
        en = localize.tr(_d06(pg)[0].detail, "en")
        assert "aucune" not in en and "hors" not in en and "valeur par langue" not in en, en
