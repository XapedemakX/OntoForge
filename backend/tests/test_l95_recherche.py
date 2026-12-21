"""L95 : corrections de la recherche (retours de Jerem sur l'écran Requêtes, projet automaint).

1. D-L95-01 « un seul groupe coché » : des valeurs CONNUES d'une même variable (« made by renault or toyota ») donnent UN critère
   « est l'un de » avec toutes les valeurs, jamais un OU de critères à une valeur ; le OU ne relie que des critères différents.
2. D-L95-02 : un libellé de plusieurs mots (« made by », « fabriqué par », « has model ») est surligné en entier : les mots vides qui
   continuent le libellé prennent le rôle de l'entité (affichage seulement, la requête ne change pas).
La partie « Guess it » (chargement allégé) est dans ``test_l95_akinator_load.py``.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest
from rdflib import Graph, Literal, Namespace, RDF

from ontoforge.queries import search
from ontoforge.queries.guided import to_sparql, validate_structure
from ontoforge.queries.vocabulary import Vocabulary

ROOT = Path(__file__).resolve().parents[2]
AM = "https://w3id.org/ontoforge/automaint#"
BR = AM + "Brand"
NS = Namespace(AM)
KNOWN = (("renault", "Renault"), ("toyota", "Toyota"), ("mann_filter", "Mann-Filter"))


@pytest.fixture(scope="module")
def doc():
    return json.loads((ROOT / "qgi" / "fixtures" / "vocabulary.automaint.json").read_text(encoding="utf-8"))


def voc(doc, pairs=KNOWN):
    items = [{"iri": AM + "brand_" + k, "labels": {"en": lab}} for k, lab in pairs]
    return Vocabulary(doc).with_individuals({BR: {"items": items, "total": len(items), "complete": True}})


def rows(sparql):
    g = Graph()
    for k, lab in (("renault", "Renault"), ("toyota", "Toyota"), ("zorglub", "Zorglub Motors"), ("bosch", "Bosch")):
        b = NS["brand_" + k]
        g.add((b, RDF.type, NS.Brand))
        g.add((b, NS.brandName, Literal(lab)))
        m = NS["model_" + k]
        g.add((m, RDF.type, NS.VehicleModel))
        g.add((m, NS.madeBy, b))
    return sorted(str(r[1]).split("#brand_")[-1] for r in g.query(sparql))


def tree_of(a):
    return a.to_json()["guided_tree"]


# ---- 1. un seul groupe coché ------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("text", ["Model made by renault or toyota", "Model made by renault, toyota", "Model made by renault and toyota",
                                  "modèles fabriqués par renault ou toyota"])
def test_known_values_are_one_checked_group(doc, text):
    a = search.parse(text, voc(doc), "en")
    grp = tree_of(a)["logic"]["brand"]
    assert grp["ops"] == [] and len(grp["items"]) == 1
    f = grp["items"][0]["filter"]
    assert f["kind"] == "in_values" and f["values"] == [AM + "brand_renault", AM + "brand_toyota"] and f["as_values"] is False


def test_one_group_gives_the_same_rows_as_the_linear_query(doc):
    a = search.parse("Model made by renault or toyota", voc(doc), "en")
    t = search.logic_tree(a.guided, a.alts)
    validate_structure(t)
    sp = to_sparql(t, Vocabulary(doc).with_lang("en"), Vocabulary(doc).prefixes)
    assert "||" not in sp and "IN (am:brand_renault, am:brand_toyota)" in sp
    assert rows(sp) == rows(a.sparql) == ["renault", "toyota"]


def test_known_and_free_text_stay_an_or_of_two_different_conditions(doc):
    a = search.parse("Model made by renault or toyota or zorglub", voc(doc), "en")
    grp = tree_of(a)["logic"]["brand"]
    assert grp["ops"] == ["or"] and [i["filter"]["kind"] for i in grp["items"]] == ["in_values", "text_contains"]
    assert len(grp["items"][0]["filter"]["values"]) == 2
    t = search.logic_tree(a.guided, a.alts)
    assert rows(to_sparql(t, Vocabulary(doc).with_lang("en"), Vocabulary(doc).prefixes)) == ["renault", "toyota", "zorglub"]


def test_free_text_values_still_or_of_contains(doc):
    a = search.parse("Model made by zorglub or foo", voc(doc), "en")
    grp = tree_of(a)["logic"]["brand"]
    assert grp["ops"] == ["or"] and [i["filter"]["value"] for i in grp["items"]] == ["zorglub", "foo"]


def test_single_known_value_has_no_tree_and_negated_list_is_left_alone(doc):
    assert tree_of(search.parse("Model made by renault", voc(doc), "en")) is None
    from ontoforge.queries.guided import GuidedQuery, QFilter, Root
    f = QFilter(var="b", kind="in_values", values=[AM + "brand_renault", AM + "brand_toyota"], is_iri=True, negate=True)
    g = GuidedQuery(root=Root(var="b", class_iri=BR), filters=[f])
    assert search.logic_tree(g, []) is None   # « Not » sur la liste : critère gardé tel quel


@pytest.mark.parametrize("text,var,n", [("brand renault or toyota", "brand", 2), ("engines diesel or electric", "fuelType", 2)])
def test_values_of_a_class_or_of_the_ontology_are_one_group_too(doc, text, var, n):
    # valeurs collées au nom de classe, et individus de l'ontologie (chemin « value » de l'analyse) : même règle
    grp = tree_of(search.parse(text, voc(doc), "en"))["logic"][var]
    assert grp["ops"] == [] and len(grp["items"]) == 1 and len(grp["items"][0]["filter"]["values"]) == n


# ---- 2. libellé de plusieurs mots surligné en entier ---------------------------------------------------------------------------

def roles(a):
    return [(t["text"], t["role"]) for t in a.to_json()["tokens"]]


@pytest.mark.parametrize("text,expected", [
    ("Model made by renault or toyota", [("made", "relation"), ("by", "relation")]),
    ("quels modèles sont fabriqués par renault", [("fabriqués", "relation"), ("par", "relation")]),
    ("Which models are built by Renault?", [("built", "relation"), ("by", "relation")]),
    ("vehicles that has model clio", [("has", "relation"), ("model", "relation")]),
    ("order assigned to technician", [("assigned", "relation"), ("to", "relation")]),
])
def test_stop_words_of_a_label_take_its_role(doc, text, expected):
    r = roles(search.parse(text, voc(doc), "en"))
    for pair in expected:
        assert pair in r, (text, r)


def test_other_stop_words_are_untouched(doc):
    r = roles(search.parse("quels modèles sont fabriqués par renault", voc(doc), "fr"))
    assert ("quels", "stop") in r and ("sont", "stop") in r


def test_extension_is_display_only(doc, monkeypatch):
    v = voc(doc)
    texts = ["Model made by renault or toyota", "vehicles that has model clio", "quels modèles sont fabriqués par renault"]
    before = [search.parse(t, v, "en").to_json() for t in texts]
    monkeypatch.setattr(search, "_extend_labels", lambda toks, vv: None)
    after = [search.parse(t, v, "en").to_json() for t in texts]
    for b, x in zip(before, after):
        assert b["sparql"] == x["sparql"] and b["guided"] == x["guided"] and b["notes"] == x["notes"] and b["unmatched"] == x["unmatched"]


def test_utf16_positions_of_the_extended_token(doc):
    a = search.parse("😀 Model made by renault", voc(doc), "en").to_json()
    by = next(t for t in a["tokens"] if t["text"] == "by")
    assert by["role"] == "relation" and by["start_utf16"] == by["start"] + 1


def test_multi_word_class_and_value_are_one_entity(doc):
    a = search.parse("vehicle model made by mann filter", voc(doc), "en").to_json()
    toks = {t["text"]: t for t in a["tokens"]}
    assert toks["vehicle"]["iri"] == toks["model"]["iri"] == AM + "VehicleModel"
    assert toks["mann"]["iri"] == toks["filter"]["iri"] == AM + "brand_mann_filter"
