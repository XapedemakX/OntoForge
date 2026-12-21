"""L89 : correctifs de la revue de sécurité L86/L87 (SEC-L87-01, 02, 04) et départage de la propriété de nom (D-L89-05).

Non-régression des tests de la revue : ici seuls les ids SEC-L87-0x sont cités.
SEC-L87-03 n'est pas corrigé (ouvert par décision de Jerem) : ses tests restent en xfail dans le dossier de la revue.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Any

import pytest
from rdflib import Literal
from rdflib.plugins.sparql import prepareQuery
from rdflib.plugins.sparql.algebra import traverse

from ontoforge.queries import paths, search
from ontoforge.queries.guided import MAX_LOGIC_VALUE, GuidedError, _Terms, to_sparql, validate_structure
from ontoforge.queries.vocabulary import Vocabulary

ROOT = Path(__file__).resolve().parents[2]
AM = "https://w3id.org/ontoforge/automaint#"
BR = AM + "Brand"
DOC = json.loads((ROOT / "qgi" / "fixtures" / "vocabulary.automaint.json").read_text(encoding="utf-8"))


def _brands(*pairs: tuple[str, str]) -> dict[str, Any]:
    return {"items": [{"iri": AM + "brand_" + k, "labels": {"en": lab}} for k, lab in pairs], "total": len(pairs), "complete": True}


V_KNOWN = Vocabulary(DOC).with_individuals({BR: _brands(("renault", "Renault"), ("toyota", "Toyota"), ("citroen", "Citroën"))})
V_NONE = Vocabulary(DOC)


# ================================================================================ SEC-L87-01 : motif sans suites ambiguës

def _worst(pattern: str, text: str) -> float:
    t = time.perf_counter()
    re.search(pattern, text, re.I)
    return time.perf_counter() - t


def test_sec_l87_01_no_ambiguous_runs():
    p = search.accent_regex("a" + " ." * 8 + " z")
    assert not re.search(r"\\s\+\.\\s\+", p), p
    assert _worst(p, "a" + " " * 36 + "!") < 0.25
    for k, n in ((6, 100), (10, 40)):
        assert _worst(search.accent_regex("a" + " ." * k + " z"), "a" + " " * n + "!") < 0.25


def test_sec_l87_01_separators_do_not_overlap_the_next_element():
    """La classe de séparateurs exclut lettres et chiffres : elle ne recouvre jamais l'élément suivant."""
    p = search.accent_regex("a" + " . b" * 6 + " . c")
    assert _worst(p, "a" + "b" * 120) < 0.25
    assert _worst(p, "a" + "é" * 120) < 0.25
    p2 = search.accent_regex("я" + " . б" * 6 + " . в")
    assert _worst(p2, "я" + "б" * 120) < 0.25


@pytest.mark.parametrize("typed,stored,ok", [
    ("renault trucks", "Renault Trucks", True), ("renault trucks", "Renault   Trucks", True), ("renault - trucks", "Renault - Trucks", True),
    ("renault - trucks", "Renault – Trucks", True), ("renault - trucks", "Renault Trucks", False), ("citroen", "Citroe\u0308n", True),
    ("a . b", "A , B", True), ("a . b", "A x B", False), ("я - б", "Я - Б", True), ("a..b", "AxxB", True),
])
def test_sec_l87_01_matches_like_before_on_realistic_labels(typed, stored, ok):
    assert bool(re.search(search.accent_regex(typed), stored, re.I)) is ok


# ================================================================================ SEC-L87-02 : \uXXXX dans les littéraux

RAWS = ["\\u0041", "a\\u0022b", "\\U00000041", "x\\\\u0041", "\\u00zz", "C:\\users\\U", "\x01" + "0041", "\x01\x011234abcd", "\\", "a\\", "\\u",
        "\\\\\\u0041", "é\\ufoo", "\\u0075", "\\u005c"]


@pytest.mark.parametrize("raw", RAWS)
def test_sec_l87_02_string_literal_roundtrip(raw):
    q = f"SELECT ?s WHERE {{ ?s ?p ?o . FILTER(STR(?o) = {_Terms.string(raw)}) }}"
    vals: list[str] = []
    traverse(prepareQuery(q).algebra, visitPost=lambda n: vals.append(str(n)) if isinstance(n, Literal) else None)
    assert raw in vals


@pytest.mark.parametrize("raw", RAWS)
def test_sec_l87_02_string_literal_roundtrip_oxigraph(raw):
    ox = pytest.importorskip("pyoxigraph")
    st = ox.Store()
    st.add(ox.Quad(ox.NamedNode("http://x/s"), ox.NamedNode("http://x/p"), ox.Literal(raw), ox.DefaultGraph()))
    assert len(list(st.query(f"SELECT ?s WHERE {{ ?s ?p ?o . FILTER(STR(?o) = {_Terms.string(raw)}) }}"))) == 1


def test_sec_l87_02_no_bare_backslash_u_left():
    for raw in RAWS:
        assert not re.search(r"\\u[0-9a-fA-F]{4}[0-9a-fA-F]", _Terms.string(raw)), raw   # jamais d'échappement suivi d'un chiffre hexadécimal


# ================================================================================ SEC-L87-04 : bornes identiques analyse / arbre

def test_sec_l87_04_long_unknown_word_is_clipped_at_analysis():
    for tail in (201, 250, 300, 600):
        a = search.parse("vehicle model made by renault or toyota or " + "w" * tail, V_KNOWN, "en")
        assert a.sparql and a.guided is not None
        validate_structure(a.guided)
        assert "result_widened" in [n["code"] for n in a.notes_detail]
        assert a.to_json()["widened"] is True
        tree = search.logic_tree(a.guided, a.alts)
        if tree is not None:
            to_sparql(tree, V_KNOWN, V_KNOWN.prefixes)   # plus de « Valeur trop longue » à la reprise en phrase guidée


def test_sec_l87_04_limit_is_exactly_the_tree_bound():
    ok = search.parse("vehicle model made by renault or toyota or " + "w" * MAX_LOGIC_VALUE, V_KNOWN, "en")
    assert "result_widened" not in [n["code"] for n in ok.notes_detail]
    over = search.parse("vehicle model made by renault or toyota or " + "w" * (MAX_LOGIC_VALUE + 1), V_KNOWN, "en")
    assert "result_widened" in [n["code"] for n in over.notes_detail]


def test_sec_l87_04_long_values_without_individuals_and_exact():
    a = search.parse("vehicle model made by " + "w" * 250 + " or " + "z" * 250, V_NONE, "en")
    assert a.sparql and a.sparql.count("REGEX") == 1
    validate_structure(a.guided)
    tree = search.logic_tree(a.guided, a.alts)
    assert tree is not None
    to_sparql(tree, V_NONE, V_NONE.prefixes)
    b = search.parse('brand = "' + "x" * 250 + '"', V_NONE, "en")        # « égal à » : jamais tronqué (le sens changerait), refusé net
    assert b.sparql is not None and b.sparql.count("x[") == 0
    assert "result_widened" in [n["code"] for n in b.notes_detail]
    c = search.parse('brand "' + "x" * 250 + '"', V_NONE, "en")
    assert c.sparql and c.sparql.count("x[") == MAX_LOGIC_VALUE   # motif : une classe de marques après chaque lettre


def test_sec_l87_04_routes_never_500(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    import ontoforge.main
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    c = TestClient(ontoforge.main.app)
    pid = c.post("/api/projects", json={"name": "AM", "sample": "automaint"}).json()["id"]
    for text in ("vehicle model made by renault or " + "w" * 250, 'brand = "' + "x" * 250 + '"', "brand " + "é" * 280):
        r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": text, "lang": "en"})
        assert r.status_code == 200, r.text


# ================================================================================ D-L89-05 : égalité de spécificité = ordre de l'IRI

class _Voc:
    """Vocabulaire minimal : deux attributs « nom » au même domaine (même distance), libellés dans un ordre qui dépend de la langue."""

    def __init__(self, order: list[str]):
        self.classes = {"c:K": {"parents": []}}
        self.attributes = {i: {"domain": ["c:K"]} for i in order}
        self._order = order

    def for_class(self, c: str) -> dict[str, Any]:
        return {"data_properties": [{"iri": i, "value_kind": "text", "synthetic": False} for i in self._order]}


@pytest.mark.parametrize("order", [["x:displayName", "x:brandName"], ["x:brandName", "x:displayName"]])
def test_name_prop_tie_is_decided_by_iri_not_by_label_order(order):
    assert paths._name_prop(_Voc(order), "c:K") == "x:brandName"      # « brandName » < « displayName » dans les deux ordres de libellés


def test_name_prop_distance_still_wins_over_iri():
    v = _Voc(["x:aName", "x:zName"])
    v.classes = {"c:K": {"parents": ["c:P"]}, "c:P": {"parents": []}}
    v.attributes = {"x:aName": {"domain": ["c:P"]}, "x:zName": {"domain": ["c:K"]}}
    assert paths._name_prop(v, "c:K") == "x:zName"
