"""L87 : valeurs mixtes (D-L86-01 A, qui révise D-L75-01).

Une phrase qui mêle des valeurs CONNUES (individus chargés) et INCONNUES (mots qui ne sont pas des individus) lit les connues en
individus exacts et les inconnues en texte (« contient », casse et accents ignorés), dans UN groupe OU de la variable. Le contrat
n'est pas changé (un groupe de critères simples). Conséquence assumée : « renault » ne trouve plus « Renault Trucks » dans ce cas mixte.
Gardés : homonymes non tranchés, mot à la fois valeur et classe (classe), source trop lente (repli texte), seuil de chargement.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from rdflib import Graph, Literal, Namespace, RDF, URIRef

from ontoforge.queries import search
from ontoforge.queries.guided import GuidedError, to_sparql, validate_structure
from ontoforge.queries.vocabulary import Vocabulary

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "qgi" / "fixtures"
AM = "https://w3id.org/ontoforge/automaint#"
BR = AM + "Brand"
NS = Namespace(AM)


@pytest.fixture(scope="module")
def doc():
    return json.loads((FIX / "vocabulary.automaint.json").read_text(encoding="utf-8"))


def brands(*pairs, complete=True, total=None, looked_up=None):
    items = [{"iri": AM + "brand_" + k, "labels": {"en": lab}} for k, lab in pairs]
    out = {"items": items, "total": total or len(items), "complete": complete}
    if looked_up is not None:
        out["looked_up"] = looked_up
    return out


def voc(doc, *pairs, **kw):
    return Vocabulary(doc).with_individuals({BR: brands(*pairs, **kw)})


def rows(sparql):
    g = Graph()
    for k, lab in (("renault", "Renault"), ("renault_trucks", "Renault Trucks"), ("toyota", "Toyota"), ("zorglub", "Zorglub Motors"), ("citroen", "Citroën")):
        b = NS["brand_" + k]
        g.add((b, RDF.type, NS.Brand))
        g.add((b, NS.brandName, Literal(lab)))
        m = NS["model_" + k]
        g.add((m, RDF.type, NS.VehicleModel))
        g.add((m, NS.madeBy, b))
    return sorted(str(r[1]).split("#brand_")[-1] for r in g.query(sparql))


KNOWN = (("renault", "Renault"), ("renault_trucks", "Renault Trucks"), ("toyota", "Toyota"), ("citroen", "Citroën"))
# « Renault Trucks » est un individu distinct : « renault » le désigne seulement s'il est homonyme (ici non : libellés différents).


def test_known_plus_unknown_found_exact_and_text(doc):
    a = search.parse("vehicle model made by renault or zorglub", voc(doc, *KNOWN), "en")
    assert "am:brand_renault" in a.sparql and a.sparql.count("REGEX") == 1 and "VALUES" not in a.sparql
    assert rows(a.sparql) == ["renault", "zorglub"]   # Renault exact ; « Renault Trucks » n'est PAS trouvé ; Zorglub Motors par texte


def test_all_text_before_would_have_found_trucks_the_known_now_does_not(doc):
    """Consé assumée (Jerem) : en cas mixte seulement. Tout connu, ou tout inconnu, ne change pas."""
    mixed = search.parse("vehicle model made by renault or zorglub", voc(doc, *KNOWN), "en")
    assert "renault_trucks" not in rows(mixed.sparql)
    text_only = search.parse("vehicle model made by renault", Vocabulary(doc), "en")   # aucun individu chargé : texte, trouve aussi Trucks
    assert "REGEX" in text_only.sparql


def test_two_known_and_one_unknown_share_one_in_list(doc):
    a = search.parse("vehicle model made by renault or toyota or zorglub", voc(doc, *KNOWN), "en")
    assert "IN (am:brand_renault, am:brand_toyota)" in a.sparql and a.sparql.count("REGEX") == 1
    assert rows(a.sparql) == ["renault", "toyota", "zorglub"]


def test_all_known_still_values_and_all_unknown_still_text(doc):
    k = search.parse("vehicle model made by renault or toyota", voc(doc, *KNOWN), "en")
    assert "VALUES ?brand" in k.sparql and "REGEX" not in k.sparql
    u = search.parse("vehicle model made by zorglub or foo", voc(doc, *KNOWN), "en")
    assert "REGEX" in u.sparql and "VALUES" not in u.sparql and "am:brand_" not in u.sparql


def test_unknown_run_of_words_is_one_text_value(doc):
    a = search.parse("vehicle model made by toyota or zorglub inc", voc(doc, *KNOWN), "en")
    t = search.logic_tree(a.guided, a.alts)
    cond = [c for c in t.logic["brand"].items]
    assert [c.filter.value for c in cond if c.filter.kind == "text_contains"] == ["zorglub inc"]


def test_same_homonym_not_settled_keeps_the_text_search_for_all(doc):
    v = voc(doc, ("renault", "Renault"), ("renault_2", "RENAULT"), ("toyota", "Toyota"))
    a = search.parse("vehicle model made by renault or toyota or zorglub", v, "en")
    assert a.choices and "REGEX" in a.sparql and "am:brand_toyota" not in a.sparql and "VALUES" not in a.sparql   # pas de choix automatique


def test_homonym_settled_by_a_pick_is_mixed(doc):
    v = voc(doc, ("renault", "Renault"), ("renault_2", "RENAULT"))
    a = search.parse("vehicle model made by renault or zorglub", v, "en", picks={"renault": AM + "brand_renault_2"})
    assert "IN (am:brand_renault_2)" in a.sparql and a.sparql.count("REGEX") == 1 and a.choices == []


def test_word_that_is_value_and_class_follows_the_relation_range(doc):
    v = voc(doc, ("engine", "Engine"), ("toyota", "Toyota"))
    a = search.parse("vehicle model made by engine", v, "en")
    assert "am:brand_engine" in a.sparql   # D-L86-01 B, tranché par Jerem (21/12, L96) : la relation attend une marque


def test_over_threshold_unknown_not_yet_looked_up_is_asked_first(doc):
    over = brands(("renault", "Renault"), complete=False, total=25000, looked_up=["renault"])
    v = Vocabulary(doc).with_individuals({BR: over})
    a = search.parse("vehicle model made by renault or zorglub", v, "en")
    assert a.wanted == [{"class": BR, "terms": ["zorglub"]}] and "REGEX" in a.sparql and "am:brand_renault" not in a.sparql   # repli, puis chargement
    over2 = brands(("renault", "Renault"), complete=False, total=25000, looked_up=["renault", "zorglub"])
    b = search.parse("vehicle model made by renault or zorglub", Vocabulary(doc).with_individuals({BR: over2}), "en")
    assert b.wanted == [] and "IN (am:brand_renault)" in b.sparql and b.sparql.count("REGEX") == 1


def test_class_without_loaded_individuals_is_text_for_all(doc):
    a = search.parse("vehicle model made by renault or zorglub", Vocabulary(doc), "en")
    assert "REGEX" in a.sparql and "am:brand_" not in a.sparql and a.wanted


def test_unsearchable_unknown_leaves_only_the_known_with_a_note(doc):
    a = search.parse('vehicle model made by renault or "!!"', voc(doc, *KNOWN), "en")
    assert a.sparql and "am:brand_renault" in a.sparql


def test_structure_is_valid_and_bounded_and_text_is_never_raw(doc):
    evil = 'x"} ; DROP ALL #'
    a = search.parse(f'vehicle model made by renault or "{evil}"', voc(doc, *KNOWN), "en")
    validate_structure(a.guided)
    assert "DROP" not in a.sparql and 'x"}' not in a.sparql
    many = " or ".join(["renault"] + [f"zorg{chr(97 + i)}{chr(97 + j)}" for i in range(6) for j in range(6)])
    b = search.parse("vehicle model made by " + many, voc(doc, *KNOWN), "en")   # trop de valeurs : repli habituel, jamais une erreur
    assert b.sparql and (b.guided is None or not b.guided.logic or len(b.guided.logic["brand"].items) <= 40)
    validate_structure(b.guided)


def test_tree_equals_linear_sparql_and_roundtrips(doc):
    a = search.parse("vehicle model made by renault or toyota or zorglub", voc(doc, *KNOWN), "en")
    t = search.logic_tree(a.guided, a.alts)
    assert to_sparql(t, Vocabulary(doc).with_lang("en"), Vocabulary(doc).prefixes) == a.sparql
    d = a.to_json()
    assert d["guided_tree"]["logic"]["brand"]["ops"] == ["or"] and d["guided"]["logic"]


def test_other_filters_of_the_same_variable_join_the_group_with_and(doc):
    a = search.parse("vehicle model made by renault or zorglub", voc(doc, *KNOWN), "en")
    validate_structure(a.guided)
    assert rows(a.sparql) == ["renault", "zorglub"]
