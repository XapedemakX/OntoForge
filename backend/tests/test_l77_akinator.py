"""L77 : prototype « Devinette » (Akinator) : choix de la question, convergence, « je ne sais pas », retour, aucun candidat, valeurs
manquantes, nombres et dates, injections, bornes, droits, débit, cache par compte (D-L77-01)."""
from __future__ import annotations

import itertools
import math
import os

import pytest
from fastapi.testclient import TestClient

from ontoforge import ratelimit
from ontoforge.api import akinator as api_ak
from ontoforge.queries import akinator as ak, akinator_load as akl, builder
from ontoforge.queries.akinator import Answer, Q, Table
from ontoforge.queries.endpoint import QueryResult
from ontoforge.queries.vocabulary import Vocabulary

NS = "https://example.org/t#"
BRAND, COLOR, POWER, DAY, KIND = NS + "madeBy", NS + "color", NS + "power", NS + "since", NS + "Sub"


def cand(i, **kw):
    return {"iri": f"{NS}c{i}", "label": f"C{i}", "attrs": kw.get("attrs", {}), "rels": kw.get("rels", {}), "types": kw.get("types", [])}


def table(cands, kinds=None, labels=None):
    return Table(cands, kinds or {}, labels or {BRAND: "made by", COLOR: "color", POWER: "power", DAY: "since"})


def solve(t, target, answer=None, cap=40):
    """Joue une partie avec un oracle qui connaît `target` ; renvoie (réponses, dernier pas)."""
    answers = []
    for _ in range(cap):
        out = ak.step(t, answers)
        if out["state"] != "question":
            return answers, out
        q = Q(out["question"]["k"], out["question"]["p"], out["question"]["v"])
        yes = bool(t.mask(q) >> target & 1)
        answers.append(Answer(q, answer(q, yes) if answer else ("yes" if yes else "no")))
    raise AssertionError("pas de convergence")


# ---- choix de la question ------------------------------------------------------------------------------------------------------

def test_picks_the_most_balanced_question():
    cs = [cand(i, rels={BRAND: [NS + ("A" if i < 4 else "B")]}, attrs={COLOR: ["red" if i else "blue"]}) for i in range(8)]
    out = ak.step(table(cs), [])
    assert out["state"] == "question" and out["question"]["k"] == "rel" and out["question"]["yes"] == 4


def test_deterministic_and_never_repeats():
    cs = [cand(i, attrs={COLOR: [f"c{i % 4}"], POWER: [str(i)]}) for i in range(32)]
    t = table(cs, {COLOR: "text", POWER: "number"})
    a1, _ = solve(t, 5)
    a2, _ = solve(t, 5)
    assert [x.q for x in a1] == [x.q for x in a2]
    assert len({x.q.key for x in a1}) == len(a1)


@pytest.mark.parametrize("bits", [4, 6, 8])
def test_converges_in_log2_plus_margin_on_balanced_set(bits):
    n = 2 ** bits
    cs = [cand(i, attrs={f"{NS}b{b}": ["1" if i >> b & 1 else "0"] for b in range(bits)}) for i in range(n)]
    t = table(cs, {f"{NS}b{b}": "text" for b in range(bits)})
    for target in (0, n - 1, n // 3):
        answers, last = solve(t, target)
        assert last["remaining"] <= ak.FEW and last["state"] in ("found", "few")
        assert len(answers) <= math.log2(n) + 2


def test_numbers_use_a_threshold_cut():
    cs = [cand(i, attrs={POWER: [str(50 + 10 * i)]}) for i in range(10)]
    out = ak.step(table(cs, {POWER: "number"}), [])
    q = out["question"]
    assert q["k"] == "num" and q["yes"] == 5 and float(q["v"]) == 100.0 and "supérieure ou égale à 100" in q["text"]


def test_dates_use_a_threshold_cut_and_year_only_values():
    cs = [cand(i, attrs={DAY: [f"{2000 + i}", f"{2000 + i}-06-01T10:00:00"][:1 + (i % 2)]}) for i in range(10)]
    out = ak.step(table(cs, {DAY: "date"}), [])
    assert out["question"]["k"] == "date" and out["question"]["v"].count("-") == 2


def test_subclass_question_and_missing_values():
    cs = [cand(i, types=[KIND] if i < 5 else []) for i in range(10)]
    t = table(cs, labels={KIND: "Electric"})
    q = ak.step(t, [])["question"]
    assert q["k"] == "type" and "Electric" in q["text"]
    cs = [cand(i, attrs={COLOR: ["red"]} if i < 6 else {}) for i in range(10)]
    t = table(cs, {COLOR: "text"})
    r, _, _ = t.remaining([Answer(Q("eq", COLOR, "red"), "no")])
    assert r.bit_count() == 4   # valeur manquante : « non » à une égalité
    assert ak.step(t, [])["question"]["k"] in ("eq", "has")


def test_multi_valued_attribute_means_any_value():
    cs = [cand(0, attrs={COLOR: ["red", "blue"]}), cand(1, attrs={COLOR: ["blue"]}), cand(2), cand(3)]
    t = table(cs, {COLOR: "text"})
    assert t.mask(Q("eq", COLOR, "red")) == 0b1 and t.mask(Q("eq", COLOR, "blue")) == 0b11


def test_singleton_questions_are_not_asked_on_large_sets():
    cs = [cand(i, attrs={COLOR: [f"id{i}"]}) for i in range(40)]
    out = ak.step(table(cs, {COLOR: "text"}), [])
    assert out["state"] == "stuck" and len(out["candidates"]) == ak.STUCK_LIST   # aucun partage utile : on le dit
    small = ak.step(table(cs[:8], {COLOR: "text"}), [])
    assert small["state"] == "question"   # à 8 candidats, « est-ce X ? » est permis


# ---- je ne sais pas, retour, aucun candidat -------------------------------------------------------------------------------------

def test_unknown_skips_without_filtering_and_is_not_asked_again():
    cs = [cand(i, attrs={COLOR: [f"c{i % 4}"], POWER: [str(i)]}) for i in range(32)]
    t = table(cs, {COLOR: "text", POWER: "number"})
    first = ak.step(t, [])["question"]
    ans = [Answer(Q(first["k"], first["p"], first["v"]), "unknown")]
    out = ak.step(t, ans)
    assert out["remaining"] == 32 and out["question"] is not None
    assert (out["question"]["k"], out["question"]["p"], out["question"]["v"]) != (first["k"], first["p"], first["v"])


def test_going_back_restores_the_previous_state():
    cs = [cand(i, attrs={COLOR: [f"c{i % 4}"], POWER: [str(i)]}) for i in range(32)]
    t = table(cs, {COLOR: "text", POWER: "number"})
    answers, _ = solve(t, 7)
    before = ak.step(t, answers[:2])
    again = ak.step(t, answers[:3])
    assert ak.step(t, answers[:2]) == before and again["remaining"] <= before["remaining"]


def test_no_candidate_left_reports_the_conflicting_answer():
    cs = [cand(i, attrs={COLOR: ["red" if i < 4 else "blue"], POWER: [str(i)]}) for i in range(8)]
    t = table(cs, {COLOR: "text", POWER: "number"})
    out = ak.step(t, [Answer(Q("eq", COLOR, "red"), "yes"), Answer(Q("eq", COLOR, "blue"), "yes")])
    assert out["state"] == "none" and out["remaining"] == 0 and out["conflict"] == 1 and out["question"] is None
    assert ak.step(t, [Answer(Q("eq", COLOR, "red"), "yes")])["state"] == "question"


def test_empty_table_and_single_candidate():
    assert ak.step(table([]), [])["state"] == "none"
    out = ak.step(table([cand(0, attrs={COLOR: ["x"]})], {COLOR: "text"}), [])
    assert out["state"] == "found" and out["candidates"][0]["props"][0]["values"] == ["x"]


def test_too_many_answers():
    with pytest.raises(ak.AkinatorError):
        ak.step(table([cand(0)]), [Answer(Q("has", COLOR), "yes")] * (ak.MAX_ANSWERS + 1))


# ---- injections et validation --------------------------------------------------------------------------------------------------

EVIL = '"} ; DROP ALL ; # <x> {{ ?s ?p ?o } \\ \n'


def test_normalize_rejects_bad_iris_and_kinds():
    for q in (Q("rel", NS + "p>", NS + "x"), Q("rel", NS + "p", "<http://x>"), Q("rel", "javascript:alert(1) x", NS + "x"), Q("num", NS + "p", "abc"),
              Q("num", NS + "p", "nan"), Q("date", NS + "p", "hier"), Q("type", None, "not an iri"), Q("zzz", NS + "p", "1"), Q("eq", NS + "p", "x" * 301),
              Q("eq", NS + "p", None), Q("has", None, None)):
        with pytest.raises(ak.AkinatorError):
            ak.normalize_q(q)
    with pytest.raises(ak.AkinatorError):
        ak.normalize_q(Q("has", NS + "unknown"), props={COLOR})
    assert ak.normalize_q(Q("num", COLOR, "100.0")) == Q("num", COLOR, "100")


def test_hostile_values_never_reach_sparql_unescaped():
    t = table([cand(0, attrs={COLOR: [EVIL]}), cand(1)], {COLOR: "text"})
    g, _ = ak.to_guided(NS + "K", [Answer(Q("eq", COLOR, EVIL), "yes")], t, False)
    voc = Vocabulary({"prefixes": {"t": NS}, "classes": [{"iri": NS + "K", "labels": {}, "parents": []}]})
    s = builder.to_sparql(builder.GuidedQuery(**g), voc, {"t": NS})
    assert '\\"} ; DROP ALL' in s and "\n; DROP" not in s   # guillemet et saut de ligne échappés dans le littéral
    bad, _ = ak.to_guided(NS + "K", [Answer(Q("rel", COLOR, NS + "x> } DROP"), "yes")], t, False)
    with pytest.raises(builder.GuidedError):
        builder.to_sparql(builder.GuidedQuery(**bad), voc, {"t": NS})


def test_hostile_labels_are_only_data():
    t = table([cand(i, attrs={COLOR: [EVIL if i % 2 else "ok"]}) for i in range(6)], {COLOR: "text"}, {COLOR: EVIL})
    out = ak.step(t, [])
    assert out["state"] == "question" and EVIL in out["question"]["text"]   # affiché tel quel (le front l'échappe), jamais exécuté


def test_to_guided_marks_inexpressible_answers():
    t = table([cand(0), cand(1)], {COLOR: "text"})
    answers = [Answer(Q("has", COLOR), "yes"), Answer(Q("type", None, KIND), "no"), Answer(Q("eq", COLOR, "x"), "unknown"),
               Answer(Q("rel", BRAND, NS + "A"), "no"), Answer(Q("num", POWER, "5"), "yes")]
    g, skipped = ak.to_guided(NS + "K", answers, t, True)
    items = g["logic"]["x"]["items"]
    assert skipped == [0, 1] and len(items) == 2 and items[0]["negate"] is True and g["subclasses"] is True


# ---- chargement, bornes, cache, droits, débit -----------------------------------------------------------------------------------

@pytest.fixture(scope="module")
def vocab():
    import json
    from pathlib import Path
    return Vocabulary(json.loads((Path(__file__).resolve().parents[2] / "qgi/fixtures/vocabulary.automaint.json").read_text(encoding="utf-8")))


AM = "https://w3id.org/ontoforge/automaint#"


def test_too_many_candidates_is_a_clear_413(vocab):
    def ex(sparql, limit):
        return QueryResult(columns=["n"], rows=[{"n": {"type": "literal", "value": str(ak.MAX_CANDIDATES + 1)}}], truncated=False, elapsed_ms=1)
    with pytest.raises(ak.AkinatorError) as e:
        akl.build_table(vocab, AM + "VehicleModel", ex, "fr")
    assert e.value.status == 413 and e.value.code == "too_many"


def test_hostile_rows_are_ignored(vocab):
    calls = []

    def ex(sparql, limit):
        calls.append(sparql)
        if "COUNT" in sparql:
            return QueryResult(columns=["n"], rows=[{"n": {"type": "literal", "value": "2"}}], truncated=False, elapsed_ms=1)
        U = lambda v: {"type": "uri", "value": v}  # noqa: E731
        L = lambda v: {"type": "literal", "value": v}  # noqa: E731
        rows = [{"s": U(AM + "ok"), "p": U(AM + "modelYear"), "o": L("A\x00B" + "x" * 500)},
                {"s": U("http://x/a b"), "p": U(AM + "modelName"), "o": L("bad iri subject")},
                {"s": U(AM + "ok"), "p": U(AM + "madeBy"), "o": U("http://x/<evil>")},
                {"s": U(AM + "ok"), "p": U(AM + "madeBy"), "o": U(AM + "brand_x")},
                {"s": {"type": "bnode", "value": "b1"}, "p": U(AM + "modelName"), "o": L("anon")},
                {"s": U(AM + "ok"), "p": U("http://other/p"), "o": L("not asked")}]
        return QueryResult(columns=["s", "p", "o"], rows=rows, truncated=False, elapsed_ms=1)
    t = akl.build_table(vocab, AM + "VehicleModel", ex, "fr")
    assert t.n == 1 and t.cands[0]["rels"] == {AM + "madeBy": [AM + "brand_x"]}
    assert len(t.cands[0]["attrs"][AM + "modelYear"][0]) <= 200 and "\x00" not in t.cands[0]["attrs"][AM + "modelYear"][0]
    assert all(AM in c or "SELECT" in c or "PREFIX" in c for c in calls)
    assert not any("evil" in c or "bad iri" in c for c in calls)   # rien de reçu n'est recopié dans une requête


def test_cache_is_per_account(vocab):
    n = {"c": 0}

    def ex(sparql, limit):
        n["c"] += 1
        return QueryResult(columns=["n"], rows=[{"n": {"type": "literal", "value": "0"}}], truncated=False, elapsed_ms=1)
    akl.CACHE.drop(lambda k: True)
    _, c1 = akl.ensure(vocab, AM + "Brand", ex, "alice", "p1", "local", 1, "fr")
    _, c2 = akl.ensure(vocab, AM + "Brand", ex, "alice", "p1", "local", 1, "fr")
    _, c3 = akl.ensure(vocab, AM + "Brand", ex, "bob", "p1", "local", 1, "fr")
    _, c4 = akl.ensure(vocab, AM + "Brand", ex, "alice", "p1", "local", 2, "fr")   # signature changée : rechargé
    assert (c1, c2, c3, c4) == (False, True, False, False)
    assert akl.CACHE.drop_user("alice") == 1 and akl.CACHE.drop_project("p1") == 1


def test_rate_limit_is_heavy_and_route_is_classified():
    assert ratelimit.category("/api/projects/abc/query/akinator/step") == "heavy"
    from ontoforge.collab.routes import ROUTES
    assert ROUTES[("POST", "/api/projects/{pid}/query/akinator/step")][0] == "read"


@pytest.fixture(scope="module")
def env():
    old = os.environ.get("ONTOFORGE_AKINATOR")
    os.environ["ONTOFORGE_AKINATOR"] = "1"
    from ontoforge.main import app
    c = TestClient(app)
    pid = c.post("/api/projects", json={"name": "AM-L77", "sample": "automaint"}).json()["id"]
    assert c.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"}).status_code == 200
    yield c, pid
    if old is None:
        os.environ.pop("ONTOFORGE_AKINATOR", None)
    else:
        os.environ["ONTOFORGE_AKINATOR"] = old


LOCAL = {"kind": "local"}


def post(c, pid, cls, answers=(), **kw):
    return c.post(f"/api/projects/{pid}/query/akinator/step", json={"class": AM + cls, "answers": list(answers), "endpoint": LOCAL, "lang": "fr", **kw})


def play(c, pid, cls, target):
    """Partie complète sur le triplestore local de démonstration avec un oracle qui connaît `target`."""
    answers = []
    for _ in range(30):
        r = post(c, pid, cls, answers)
        assert r.status_code == 200, r.text
        d = r.json()
        if d["state"] != "question":
            return answers, d
        q = d["question"]
        t = next(iter(akl.CACHE._d.values()))[2]
        i = next(j for j, x in enumerate(t.cands) if x["iri"] == AM + target)
        yes = bool(t.mask(Q(q["k"], q["p"], q["v"])) >> i & 1)
        answers.append({"q": {"k": q["k"], "p": q["p"], "v": q["v"]}, "a": "yes" if yes else "no"})
    raise AssertionError


def test_feature_flag_on_by_default_and_can_be_cut(env):
    c, pid = env
    os.environ.pop("ONTOFORGE_AKINATOR", None)   # absente : active par défaut (L85, décision de Jerem le 20/12)
    try:
        assert c.get("/api/features/akinator").json() == {"enabled": True}
        assert post(c, pid, "VehicleModel").status_code == 200
        for v in ("0", "false", "no", "off"):
            os.environ["ONTOFORGE_AKINATOR"] = v
            assert c.get("/api/features/akinator").json() == {"enabled": False}, v
            r = post(c, pid, "VehicleModel")
            assert r.status_code == 404 and "désactivée" in r.json()["detail"], v
    finally:
        os.environ["ONTOFORGE_AKINATOR"] = "1"


@pytest.mark.parametrize("target", ["model_clio", "model_yaris_h"])
def test_finds_a_demo_vehicle_model(env, target):
    c, pid = env
    answers, d = play(c, pid, "VehicleModel", target)
    assert d["state"] in ("found", "few") and AM + target in [x["iri"] for x in d["candidates"]]
    assert len(answers) <= 4
    last = post(c, pid, "VehicleModel", answers).json()
    assert last["sparql"] and "SELECT" in last["sparql"] and last["guided"]["root"]["class_iri"] == AM + "VehicleModel"
    assert last["answers"][0]["remaining"] < last["total"]


def test_average_questions_on_demo(env):
    c, pid = env
    for cls in ("VehicleModel", "Vehicle"):
        post(c, pid, cls)
        t = next(iter(akl.CACHE._d.values()))[2]
        total = []
        for x in t.cands:
            answers, d = play(c, pid, cls, x["iri"].rsplit("#", 1)[1])
            assert d["state"] in ("found", "few", "stuck")
            total.append(len(answers))
        assert sum(total) / len(total) <= math.log2(t.n) + 2.5, (cls, total)


def test_api_rejects_bad_input(env):
    c, pid = env
    assert post(c, pid, "Nope").status_code == 404
    assert post(c, pid, "VehicleModel", [{"q": {"k": "rel", "p": "http://x/p>", "v": AM + "b"}, "a": "yes"}]).status_code == 422
    assert post(c, pid, "VehicleModel", [{"q": {"k": "rel", "p": AM + "unknownprop", "v": AM + "b"}, "a": "yes"}]).status_code == 422
    assert post(c, pid, "VehicleModel", [{"q": {"k": "has", "p": AM + "modelName"}, "a": "maybe"}]).status_code == 422
    assert post(c, pid, "VehicleModel", [{"q": {"k": "has", "p": AM + "modelName"}, "a": "yes"}] * 61).status_code == 422
    r = c.post(f"/api/projects/{pid}/query/akinator/step", json={"class": AM + "VehicleModel", "endpoint": {"kind": "local"}, "config_endpoint": "x"})
    assert r.status_code == 422   # « config_endpoint » exclut « endpoint »
    assert post(c, pid, "VehicleModel", endpoint=None, config_endpoint="inconnu").status_code == 404
    assert c.post("/api/projects/inconnu/query/akinator/step", json={"class": AM + "VehicleModel", "endpoint": LOCAL}).status_code == 404
    assert c.post(f"/api/projects/{pid}/query/akinator/step", json={"class": AM + "VehicleModel"}).status_code == 409   # aucune source


def test_english_labels_and_no_candidate_conflict(env):
    c, pid = env
    d = post(c, pid, "VehicleModel", lang="en").json()
    assert "Is its" in d["question"]["text"] or "Through" in d["question"]["text"] or "Is it" in d["question"]["text"]
    a = [{"q": {"k": "num", "p": AM + "modelYear", "v": "2023"}, "a": "yes"}, {"q": {"k": "num", "p": AM + "modelYear", "v": "2024"}, "a": "no"},
         {"q": {"k": "num", "p": AM + "modelYear", "v": "2022"}, "a": "no"}]
    d = post(c, pid, "VehicleModel", a).json()
    assert d["state"] == "none" and d["conflict"] == 2


def test_off_table_questions_do_not_grow_the_shared_table():
    t = table([cand(i, attrs={POWER: [str(i)]}) for i in range(10)], {POWER: "number"})
    t.questions()
    n = len(t._by)
    for x in range(50):
        t.mask(Q("num", POWER, str(x + 0.5)))
    assert len(t._by) == n


def test_relation_questions_read_naturally():
    from ontoforge.queries.akinator import _predicate
    assert _predicate("est une instance de") == "une instance de"
    assert _predicate("is part of") == "part of"
    assert _predicate("fabriqué par") == "fabriqué par" and _predicate("made by") == "made by"
    assert _predicate("appartient à") is None and _predicate("belongs to") is None and _predicate("a pour modèle") is None
