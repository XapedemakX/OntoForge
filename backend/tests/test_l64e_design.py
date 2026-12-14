"""L64e : contrôles de conception BP17 à BP28 (jamais bloquants), catalogue, traduction, docs."""
import pathlib
import re

from ontoforge.conformance import design_checks as dc
from ontoforge.conformance.lint import lint
from ontoforge.core.onto_model import (Annotation, ClassExpr, DatatypeProperty, Individual, ObjectProperty, OntClass,
                                       OntologyMeta, OntoModel, Restriction)
from ontoforge.localize import tr

ROOT = pathlib.Path(__file__).resolve().parents[2]
NS = "https://example.org/d#"
SK = dc.SKOS


def _o() -> OntoModel:
    o = OntoModel(meta=OntologyMeta(iri="https://example.org/d"))
    for n in ("A", "B", "C"):
        o.classes[NS + n] = OntClass(iri=NS + n, labels={"fr": n, "en": n})
    return o


def _op(o, n, **kw):
    o.object_properties[NS + n] = ObjectProperty(iri=NS + n, labels={"fr": n, "en": n}, **kw)
    return o.object_properties[NS + n]


def _codes(o, code):
    return [i for i in dc.design_issues(o) if i.code == code]


def test_catalog_complete_and_never_error():
    assert sorted(dc.CATALOG) == [f"BP{n}" for n in range(17, 29)]
    for c in dc.CATALOG.values():
        assert c["title_fr"] and c["title_en"] and c["ref"] and c["level"] != "error"


def test_bp17_self_inverse():
    o = _o()
    _op(o, "p", inverse_of=NS + "p")
    _op(o, "q", inverse_of=NS + "r")
    _op(o, "r")
    (i,) = _codes(o, "BP17")
    assert i.subject == NS + "p" and i.level == "warning" and "symétrique" in i.message


def test_bp18_symmetric_and_transitive():
    o = _o()
    _op(o, "s", characteristics=["symmetric"])
    _op(o, "t", inverse_of=NS + "s")
    _op(o, "u", characteristics=["transitive"])
    _op(o, "v", inverse_of=NS + "u")
    got = {i.subject: i.level for i in _codes(o, "BP18")}
    assert got == {NS + "t": "warning", NS + "v": "info"}
    o2 = _o()
    _op(o2, "x")
    _op(o2, "y", inverse_of=NS + "x")
    assert not _codes(o2, "BP18")


def test_bp19_inverse_mismatch():
    o = _o()
    _op(o, "p", domain=[NS + "A"], range=[NS + "B"], inverse_of=NS + "q")
    _op(o, "q", domain=[NS + "C"], range=[NS + "A"])
    msgs = [i.message for i in _codes(o, "BP19")]
    assert len(msgs) == 1 and "intersection" in msgs[0]
    o.classes[NS + "B"].disjoint_with = [NS + "C"]
    assert "disjointes" in _codes(o, "BP19")[0].message
    # cohérent, ou sous-classe : rien
    o2 = _o()
    o2.classes[NS + "B"].sub_class_of = [NS + "C"]
    _op(o2, "p", domain=[NS + "A"], range=[NS + "B"], inverse_of=NS + "q")
    _op(o2, "q", domain=[NS + "C"], range=[NS + "A"])
    assert not _codes(o2, "BP19")


def test_bp20_equivalence_heuristic():
    o = _o()
    o.classes[NS + "A"].disjoint_with = [NS + "B"]
    _op(o, "p", domain=[NS + "A"], equivalent_to=[NS + "q"])
    _op(o, "q", domain=[NS + "B"])
    (i,) = _codes(o, "BP20")
    assert i.level == "info" and "heuristique" in i.message
    o2 = _o()
    _op(o2, "p", domain=[NS + "A"], equivalent_to=[NS + "q"])
    _op(o2, "q", domain=[NS + "B"])
    assert not _codes(o2, "BP20")  # domaines non disjoints : rien
    o3 = _o()
    _op(o3, "p", characteristics=["symmetric"], equivalent_to=[NS + "q"])
    _op(o3, "q", characteristics=["asymmetric"])
    assert len(_codes(o3, "BP20")) == 1


def test_bp21_multiple_domains_and_bp22_and_bp23():
    o = _o()
    _op(o, "p", domain=[NS + "A", NS + "B"], range=[NS + "C"])
    o.datatype_properties[NS + "d"] = DatatypeProperty(iri=NS + "d", domain=[NS + "A"], range=["http://www.w3.org/2001/XMLSchema#string"])
    assert len(_codes(o, "BP21")) == 1
    (i,) = _codes(o, "BP22")
    assert i.level == "info" and "1 propriété" in i.message
    _op(o, "u", domain_union=[NS + "A", NS + "B"])
    (j,) = _codes(o, "BP23")
    assert j.subject == NS + "u" and j.level == "info"
    assert not _codes(_o(), "BP21") and not _codes(_o(), "BP23")


def test_bp24_min0_and_bp25_only_range():
    o = _o()
    _op(o, "p", range=[NS + "B"])
    o.classes[NS + "B"].sub_class_of = [NS + "C"]
    o.classes[NS + "A"].restrictions = [
        Restriction(property=NS + "p", kind="min", n=0),
        Restriction(property=NS + "p", kind="min", n=1),
        Restriction(property=NS + "p", kind="only", filler=NS + "C"),   # C est ancêtre de la portée B : redondante
    ]
    assert len(_codes(o, "BP24")) == 1
    (i,) = _codes(o, "BP25")
    assert "seule la portée se répète" in i.message and i.level == "info"
    o.classes[NS + "A"].restrictions = [Restriction(property=NS + "p", kind="only", filler=NS + "A")]  # plus étroite : utile
    assert not _codes(o, "BP25")
    o.classes[NS + "A"].super_expressions = [ClassExpr(op="min", n=0, property=NS + "p")]
    assert len(_codes(o, "BP24")) == 1


def test_bp26_single_child_info_only():
    o = _o()
    o.classes[NS + "B"].sub_class_of = [NS + "A"]
    (i,) = _codes(o, "BP26")
    assert i.level == "info" and "pas une exigence" in i.message
    o.classes[NS + "C"].sub_class_of = [NS + "A"]
    assert not _codes(o, "BP26")


def _concept(o, n, *ann):
    o.individuals[NS + n] = Individual(iri=NS + n, types=[SK + "Concept"], annotations=list(ann))


def test_bp27_pref_label_per_language():
    o = _o()
    _concept(o, "x", Annotation(property=SK + "prefLabel", value="a", lang="en"), Annotation(property=SK + "prefLabel", value="b", lang="EN"),
             Annotation(property=SK + "prefLabel", value="c", lang="fr"))
    (i,) = _codes(o, "BP27")
    assert i.level == "warning" and "S14" in i.message
    _concept(o, "y", Annotation(property=SK + "prefLabel", value="a", lang="en"), Annotation(property=SK + "prefLabel", value="a", lang="fr"))
    assert len(_codes(o, "BP27")) == 1


def test_bp28_related_vs_broader_transitive():
    o = _o()
    _concept(o, "a", Annotation(property=SK + "broader", value=NS + "b", is_iri=True))
    _concept(o, "b", Annotation(property=SK + "broader", value=NS + "c", is_iri=True))
    _concept(o, "c", Annotation(property=SK + "related", value=NS + "a", is_iri=True))   # a est sous c par broader*, via b
    _concept(o, "d", Annotation(property=SK + "related", value=NS + "a", is_iri=True))   # d non lié : légitime
    (i,) = _codes(o, "BP28")
    assert i.level == "warning" and "S27" in i.message and {i.subject} <= {NS + "c", NS + "a"}
    # narrower dans l'autre sens
    o2 = _o()
    _concept(o2, "p", Annotation(property=SK + "narrower", value=NS + "q", is_iri=True), Annotation(property=SK + "related", value=NS + "q", is_iri=True))
    _concept(o2, "q")
    assert len(_codes(o2, "BP28")) == 1


def test_wired_in_lint_never_error_and_translated():
    o = _o()
    _op(o, "p", inverse_of=NS + "p", domain=[NS + "A", NS + "B"])
    issues = [i for i in lint(o, include_dl=False) if i.code in dc.CATALOG]
    assert {i.code for i in issues} >= {"BP17", "BP21"}
    assert all(i.level in ("warning", "info") for i in issues)
    assert not [i for i in lint(o, include_dl=False, practices=False) if i.code in dc.CATALOG]
    # chaque message se traduit sans reste de français
    o.classes[NS + "A"].restrictions = [Restriction(property=NS + "p", kind="min", n=0)]
    _op(o, "u", domain_union=[NS + "A", NS + "B"])
    _concept(o, "x", Annotation(property=SK + "prefLabel", value="a", lang="en"), Annotation(property=SK + "prefLabel", value="b", lang="en"))
    o.classes[NS + "B"].sub_class_of = [NS + "A"]
    for i in dc.design_issues(o):
        en = tr(i.message, "en")
        assert not re.search(r"[éèàêùç]| (est|une|le|la|les|des|ou|pour|sans|que|qui) ", en), en


def test_docs_list_every_code_fr_en():
    for f in ("docs/guide/utilisateur.md", "docs/guide/utilisateur.en.md"):
        txt = (ROOT / f).read_text(encoding="utf-8")
        for code in dc.CATALOG:
            assert code in txt, (f, code)
