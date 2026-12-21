"""L86 : « recherche libre -> Aller à la recherche guidée » ne montre plus de motif d'accents (REGEX) quand une valeur de texte est tapée.

Règles vérifiées (D-L86-01 À CONFIRMER : affichage seulement, le SPARQL ne change pas d'un octet) :
- une SEULE valeur de texte (mot nu, texte entre guillemets, « = "x" ») donne un filtre « contient » / « égal à » avec le texte tapé et le
  repli de casse et d'accents (`fold`) ; ``guided.to_sparql`` en tire exactement le REGEX de l'ancien filtre `regex` ;
- plusieurs valeurs : un REGEX en alternance dans la requête linéaire (inchangé), un arbre OU de critères lisibles dans `guided_tree` ;
- valeur reconnue comme individu : `VALUES` (L75), jamais de REGEX ; valeur inconnue : repli par texte, mais affiché lisiblement ;
- propriété non textuelle : le filtre `regex` d'avant est gardé (sinon la requête changerait).
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from ontoforge.queries import search
from ontoforge.queries.guided import to_sparql
from ontoforge.queries.vocabulary import Vocabulary

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "qgi" / "fixtures"
AM = "https://w3id.org/ontoforge/automaint#"
BR = AM + "Brand"
ACCENTS = "[\u0300-\u036f]*"


@pytest.fixture(scope="module")
def doc():
    return json.loads((FIX / "vocabulary.automaint.json").read_text(encoding="utf-8"))


@pytest.fixture()
def vocab(doc):
    return Vocabulary(doc)


def brands(*pairs, complete=True):
    items = [{"iri": AM + "brand_" + k, "labels": {"en": lab}} for k, lab in pairs]
    return {"items": items, "total": len(items), "complete": complete}


def tree(a):
    return search.logic_tree(a.guided, a.alts)


def filters(g):
    """Tous les filtres d'une requête guidée, linéaires puis dans l'arbre ET / OU."""
    out = list(g.filters)

    def walk(c):
        if c.type == "filter" and c.filter is not None:
            out.append(c.filter)
        for i in c.items:
            walk(i)
        if c.where is not None:
            walk(c.where)
    for c in g.logic.values():
        walk(c)
    return out


def test_single_unknown_value_is_a_readable_contains_with_the_same_sparql(vocab):
    a = search.parse("vehicle model made by zorglub", vocab, "en")
    (f,) = filters(a.guided)
    assert (f.kind, f.value, f.fold) == ("text_contains", "zorglub", True)
    pat = search.accent_regex("zorglub")
    assert f'REGEX(STR(?brand_brandName), "{pat}", "i")' in a.sparql or f'"{pat}", "i"' in a.sparql
    assert to_sparql(a.guided, vocab.with_lang("en"), vocab.prefixes) == a.sparql


def test_accents_are_not_shown_but_still_matched(vocab):
    a = search.parse("vehicle model made by citroen", vocab, "en")   # rien de chargé : repli par texte
    (f,) = filters(a.guided)
    assert f.value == "citroen" and ACCENTS not in str(f.value) and f.kind == "text_contains"
    assert "Citro" in a.sparql or "[cç]" in a.sparql   # le motif d'accents reste dans le SPARQL, pas dans le guidé


def test_quoted_text_and_equal_sign(vocab):
    a = search.parse('vehicle model made by "Renault Trucks"', vocab, "en")
    (f,) = filters(a.guided)
    assert (f.kind, f.value, f.fold) == ("text_contains", "Renault Trucks", True)
    b = search.parse('vehicle model with model name = "Clio"', vocab, "en")
    (g,) = filters(b.guided)
    assert (g.kind, g.value, g.fold) == ("equals", "Clio", True)
    assert to_sparql(b.guided, vocab.with_lang("en"), vocab.prefixes) == b.sparql
    assert f'"^{search.accent_regex("Clio")}$"' in b.sparql


def test_text_attribute_value_that_is_not_an_individual(vocab):
    a = search.parse("vehicle model with model name Yaris", vocab, "en")
    (f,) = filters(a.guided)
    assert f.kind == "text_contains" and f.value == "Yaris" and f.property_iri == AM + "modelName"
    assert to_sparql(a.guided, vocab.with_lang("en"), vocab.prefixes) == a.sparql


def test_known_individual_stays_values_and_never_regex(vocab):
    v = vocab.with_individuals({BR: brands(("renault", "Renault"), ("toyota", "Toyota"), ("citroen", "Citroën"))})
    for text in ("vehicle model made by renault", "vehicle model made by renault or toyota", "vehicle model made by Citroën"):
        a = search.parse(text, v, "en")
        assert not [f for f in filters(tree(a) or a.guided) if f.kind == "regex"]
        assert "VALUES ?brand" in a.sparql and "REGEX" not in a.sparql


def test_mixed_known_and_unknown_is_one_or_group_readable_in_the_tree(vocab):
    """L87 (D-L86-01 A, révise D-L75-01) : connues en individus exacts (`in_values`), inconnues en « contient » dans un groupe OU."""
    v = vocab.with_individuals({BR: brands(("renault", "Renault"))})
    a = search.parse("vehicle model made by renault or zorglub", v, "en")
    assert "am:brand_renault" in a.sparql and a.sparql.count("REGEX") == 1
    assert [(f.kind, f.value, f.values) for f in filters(tree(a))] == [("in_values", None, [AM + "brand_renault"]), ("text_contains", "zorglub", [])]
    assert not [f for f in filters(tree(a)) if f.kind == "regex"]


def test_two_individuals_with_the_same_label_fall_back_but_display_the_text(vocab):
    v = vocab.with_individuals({BR: brands(("renault", "Renault"), ("renault_2", "RENAULT"))})
    a = search.parse("vehicle model made by renault", v, "en")
    assert a.choices and "REGEX" in a.sparql
    (f,) = filters(a.guided)
    assert (f.kind, f.value) == ("text_contains", "renault")


def test_non_textual_property_keeps_the_legacy_regex_filter(vocab):
    """Si ``_textish`` est faux, ``guided._folded`` ne s'appliquerait pas : le filtre doit rester `regex` (même SPARQL qu'avant)."""
    cand = search._text_value_filter(vocab.with_lang("en"), "x", AM + "modelYear", "2020", search.accent_regex("2020"), False)
    assert cand.kind == "regex" and cand.value == search.accent_regex("2020")
    ok = search._text_value_filter(vocab.with_lang("en"), "x", AM + "modelName", "Clio", search.accent_regex("Clio"), False)
    assert ok.kind == "text_contains" and ok.fold and ok.value == "Clio"


def test_no_accent_pattern_in_any_guided_form_for_the_whole_fixture_corpus(doc):
    """Balayage : phrases des fixtures, sans individus chargés puis avec ceux de la démo ; aucune ne montre un motif d'accents,
    et la requête linéaire redonne le SPARQL de la barre (même requête avant et après)."""
    cases = json.loads((FIX / "free-sentences.automaint.json").read_text(encoding="utf-8"))["cases"]
    ind = json.loads((FIX / "individuals.automaint.json").read_text(encoding="utf-8"))["cases"]
    texts = [c.get("text") or c.get("input", {}).get("text") for c in cases + ind]
    texts = [t for t in texts if isinstance(t, str)]
    assert len(texts) > 60
    seen = 0
    for text in texts:
        for v in (Vocabulary(doc), Vocabulary(doc).with_individuals({BR: brands(("renault", "Renault"), ("toyota", "Toyota"), ("citroen", "Citroën"))})):
            a = search.parse(text, v, "en")
            g = tree(a) or a.guided   # ce que l'écran ouvre : `guided_tree ?? guided`
            for f in filters(g) if g is not None else []:
                if f.kind == "regex" and f.value and ACCENTS in str(f.value):
                    seen += 1
                    pytest.fail(f"motif d'accents encore visible pour {text!r} : {str(f.value)[:60]}")
            if a.guided is not None and a.sparql:
                assert to_sparql(a.guided, v.with_lang("en"), v.prefixes) == a.sparql
    assert seen == 0
