"""L96 : réponses de Jerem du 21/12 sur la recherche.

1. Négation : « without / sans », « not / pas / non » devant une relation suivie de valeurs donnent l'inverse des lignes positives ;
   une négation qui n'est pas appliquée est toujours signalée.
2. D-L86-01 B : un mot à la fois classe et individu est lu selon la portée de la relation (« made by engine »).
3. D-L95-02 : « part of » tapé en entier est la relation du graphe, surlignée d'un bloc.
"""
from __future__ import annotations

import json

import pytest
from rdflib import Graph, Literal, Namespace, RDF

from ontoforge.queries import search
from ontoforge.queries.constants import CONSTANTS
from ontoforge.queries.guided import to_sparql, validate_structure
from ontoforge.queries.vocabulary import Vocabulary

from test_l95_recherche import AM, BR, KNOWN, ROOT, voc

NS = Namespace(AM)
ENGINE = (*KNOWN, ("engine", "Engine"))


@pytest.fixture(scope="module")
def doc():
    return json.loads((ROOT / "qgi" / "fixtures" / "vocabulary.automaint.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def graph():
    """Quatre modèles d'une marque chacun, un modèle sans marque ; un véhicule par modèle."""
    g = Graph()
    for k, lab in (("renault", "Renault"), ("toyota", "Toyota"), ("zorglub", "Zorglub Motors"), ("bosch", "Bosch"), ("none", None)):
        m, v = NS["model_" + k], NS["vehicle_" + k]
        g.add((m, RDF.type, NS.VehicleModel))
        g.add((v, RDF.type, NS.Vehicle))
        g.add((v, NS.ofModel, m))
        if lab:
            b = NS["brand_" + k]
            g.add((b, RDF.type, NS.Brand))
            g.add((b, NS.brandName, Literal(lab)))
            g.add((m, NS.madeBy, b))
    return g


def rows(g, sparql):
    return {str(r[0]).rsplit("_", 1)[-1] for r in g.query(sparql)}


ALL = {"renault", "toyota", "zorglub", "bosch", "none"}


@pytest.mark.parametrize("text,lang,out", [
    ("Model without made by renault", "en", {"renault"}),
    ("Model not made by renault", "en", {"renault"}),
    ("Model which is not made by renault", "en", {"renault"}),
    ("Model made by not renault", "en", {"renault"}),
    ("Model without brand renault", "en", {"renault"}),
    ("modèles pas fabriqués par renault", "fr", {"renault"}),
    ("modèles qui ne sont pas fabriqués par renault", "fr", {"renault"}),
    ("modèles non fabriqués par renault", "fr", {"renault"}),
    ("modèles sans marque renault", "fr", {"renault"}),
    ("Model not made by renault or toyota", "en", {"renault", "toyota"}),
    ("Model not made by zorglub", "en", {"zorglub"}),
    ("Model not made by zorglub or bosc", "en", {"zorglub", "bosch"}),
    ("Model not made by renault or zorglub", "en", {"renault", "zorglub"}),
    ('Model not made by "renault"', "en", {"renault"}),
    ("Vehicle without vehicle model made by renault", "en", {"renault"}),
    ("Model without brand", "en", ALL - {"none"}),
    ("Model not made by", "en", ALL - {"none"}),
])
def test_negated_sentence_gives_the_complement(doc, graph, text, lang, out):
    a = search.parse(text, voc(doc), lang)
    assert a.unmatched == [] and rows(graph, a.sparql) == ALL - out
    tree = search.logic_tree(a.guided, a.alts)
    if tree is not None:   # « Reprendre en phrase guidée » : mêmes lignes
        validate_structure(tree)
        assert rows(graph, to_sparql(tree, Vocabulary(doc).with_lang(lang), Vocabulary(doc).prefixes)) == ALL - out


@pytest.mark.parametrize("text,lang,want", [
    ("Model not made by renault not made by toyota", "en", ALL - {"renault", "toyota"}),
    ("Model not made by renault and not made by toyota", "en", ALL - {"renault", "toyota"}),
    ("modèles sans marque renault sans marque toyota", "fr", ALL - {"renault", "toyota"}),
    ("modèles sans marque renault et sans marque toyota", "fr", ALL - {"renault", "toyota"}),
    ("Model not made by renault made by toyota", "en", {"toyota"}),
    ("Model made by toyota not made by renault", "en", {"toyota"}),
    ("Model made by toyota made by not renault", "en", {"toyota"}),
    ("Model not made by renault brand toyota", "en", {"toyota"}),
    ("Model not made by renault not brand toyota", "en", ALL - {"renault", "toyota"}),
    ("Model without brand renault or zorglub", "en", ALL - {"renault", "zorglub"}),
    ("Vehicle without vehicle model made by renault made by toyota", "en", {"toyota"}),
])
def test_a_closed_negation_never_takes_the_rest_of_the_sentence(doc, graph, text, lang, want):
    """SEC-L96-01 : la suite de la phrase porte sur ce qui est cherché, jamais sur l'intérieur d'une négation déjà remplie."""
    a = search.parse(text, voc(doc), lang)
    assert rows(graph, a.sparql) == want and not a.widened
    tree = search.logic_tree(a.guided, a.alts)
    if tree is not None:
        validate_structure(tree)
        assert rows(graph, to_sparql(tree, Vocabulary(doc).with_lang(lang), Vocabulary(doc).prefixes)) == want


def test_negated_known_and_unknown_values_of_the_cited_class(doc):   # SEC-L96-02
    g = Graph()
    for k, lab in (("renault", "Renault"), ("toyota", "Toyota"), ("zorglub", "Zorglub Motors")):
        g.add((NS["brand_" + k], RDF.type, NS.Brand))
        g.add((NS["brand_" + k], NS.brandName, Literal(lab)))
    a = search.parse("not Brand renault or zorglub", voc(doc), "en")
    assert a.unmatched == [] and rows(g, a.sparql) == {"toyota"}


@pytest.mark.parametrize("text", ['Model not made by "***"', 'Model not made by "' + "z" * 250 + '"'])
def test_negated_value_that_cannot_be_searched_is_not_applied(doc, graph, text):   # SEC-L96-03
    a = search.parse(text, voc(doc), "en")
    assert rows(graph, a.sparql) == ALL and a.widened and "not" in a.unmatched


def test_operator_word_before_a_number_is_not_a_relation(doc):   # SEC-L96-04
    a = search.parse("vehicle mileage over 1000", voc(doc), "en")
    assert "covers" not in a.sparql and all(t.role != "relation" for t in a.tokens)


def test_double_negation_cancels(doc, graph):
    a = search.parse("Model not made by not renault", voc(doc), "en")
    assert rows(graph, a.sparql) == {"renault"}


def test_positive_sentence_is_unchanged(doc, graph):
    a = search.parse("Model made by renault", voc(doc), "en")
    assert rows(graph, a.sparql) == {"renault"} and "VALUES ?brand { am:brand_renault }" in a.sparql and not a.guided.logic


@pytest.mark.parametrize("text", ["Model made by renault not toyota", "Repair order not completed", "Vehicle not"])
def test_negation_that_is_not_applied_is_reported(doc, text):
    a = search.parse(text, voc(doc), "en")
    js = a.to_json()
    assert "not" in js["unmatched"] and any(n["code"] == "result_widened" for n in js["notes_detail"]) and js["widened"]


def test_negated_number_on_an_attribute(doc):
    attr = next(iri for iri, e in Vocabulary(doc).attributes.items() if iri.endswith("#mileageValue") or e.get("value_kind") == "number")
    label = Vocabulary(doc).with_lang("en").label(attr)
    pos = search.parse(f"{label} more than 1000", voc(doc), "en").guided.filters[0]
    for text in (f"{label} not more than 1000", f"{label} pas plus de 1000"):
        f = search.parse(text, voc(doc), "en").guided.filters[0]
        assert f.negate and f.model_copy(update={"negate": False}) == pos


def test_word_read_by_the_range_of_the_relation(doc):
    v = voc(doc, ENGINE)
    for text in ("Model made by engine", "made by engine", "Model made by renault or engine"):
        a = search.parse(text, v, "en")
        assert "am:brand_engine" in a.sparql and "am:Engine" not in a.sparql, text
    assert "am:Engine" in search.parse("Vehicle has engine", v, "en").sparql   # la relation attend un moteur : la classe
    assert "brand_brand" not in search.parse("Model made by brand", voc(doc, (("brand", "Brand"),)), "en").sparql


def test_individuals_are_asked_before_giving_up(doc):
    a = search.parse("Model made by engine", Vocabulary(doc), "en")
    assert a.wanted == [{"class": BR, "terms": ["engine"]}] and "am:Engine" in a.sparql   # classe en attendant le chargement
    assert search.parse("Model made by engine", voc(doc), "en").wanted == []   # ensemble complet, aucune marque de ce nom


@pytest.mark.parametrize("text,words", [("Part part of", ["part", "of"]), ("Part part of zorglub", ["part", "of"]), ("Vehicle has engine", ["has", "engine"])])
def test_full_label_of_a_graph_relation_is_one_block(doc, text, words):
    toks = search.parse(text, voc(doc), "en").tokens[1:3]
    assert [t.text for t in toks] == words and {t.role for t in toks} == {"relation"} and len({t.iri for t in toks}) == 1


def test_class_is_kept_when_the_relation_cannot_apply(doc):
    toks = search.parse("Part part of vehicle", voc(doc), "en").tokens   # partOf relie deux pièces
    assert [t.role for t in toks] == ["class", "class", "stop", "class"]


def test_negation_words(doc):
    assert CONSTANTS["negation"] == {"fr": ["sans", "pas", "non"], "en": ["without", "not"]}
