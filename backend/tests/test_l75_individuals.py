"""L75 : individus chargés à la demande, guidés par la portée de la relation (D-L75-01).

Résolution (« renault » -> am:brand_renault, VALUES au lieu de REGEX), repli par texte, ambiguïté, seuil, droits, injections par les
libellés et les IRI d'individus, libellés hostiles, tailles bornées, cache (par compte, projet, source ; borné ; durée de vie)."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ontoforge.queries import endpoint as ep_mod, individuals as ind, individuals_load as il, instance_config as ic, search
from ontoforge.queries.guided import GuidedError
from ontoforge.queries.vocabulary import Vocabulary, individual_key

ROOT = Path(__file__).resolve().parents[2]
EX = ROOT / "qgi" / "contracts" / "examples"
FIX = ROOT / "qgi" / "fixtures"
AM = "https://w3id.org/ontoforge/automaint#"
BR = AM + "Brand"


@pytest.fixture(scope="module")
def voc_doc():
    return json.loads((FIX / "vocabulary.automaint.json").read_text(encoding="utf-8"))


@pytest.fixture()
def vocab(voc_doc):
    return Vocabulary(voc_doc)


def item(iri, label, alt=None, lang="en"):
    it = {"iri": iri, "labels": {lang: label}}
    if alt:
        it["alt_labels"] = {lang: alt}
    return it


def brands(*pairs, complete=True, total=None, looked_up=None):
    items = [item(AM + f"brand_{k}", lab) for k, lab in pairs]
    s = {"items": items, "total": total if total is not None else len(items), "complete": complete}
    if looked_up:
        s["looked_up"] = looked_up
    return s


# ---- 1. clé de rapprochement ----------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("a,b", [("Renault", "renault"), ("CITROËN", "citroen"), ("Mann-Filter", "mann  filter"), ("Œuvre", "oeuvre"),
                                 ("  Toyota ", "toyota")])
def test_individual_key_folds_case_accents_and_separators(a, b):
    assert individual_key(a) == individual_key(b) != ""


@pytest.mark.parametrize("x", ["", "日本", "---", "😀"])
def test_individual_key_empty_for_nothing_latin(x):
    assert individual_key(x) == ""


# ---- 2. lignes du triplestore : données non fiables ----------------------------------------------------------------------------

def row(s, lab, p=ind.RDFS + "label", lang=None, stype="uri"):
    lit = {"type": "literal", "value": lab}
    if lang:
        lit["xml:lang"] = lang
    return {"s": {"type": stype, "value": s}, "p": {"type": "uri", "value": p}, "l": lit}


def test_parse_rows_drops_hostile_iris_and_blank_nodes():
    bad = ["http://x/a> } DROP ALL #", "http://x/a b", 'http://x/"q"', "http://x/\n", "http://x/" + "a" * 600, "http://x/{", ""]
    rows = [row(i, "Renault") for i in bad] + [row("_:b0", "Renault", stype="bnode"), row(AM + "brand_ok", "Ok")]
    out = ind.parse_rows(rows)
    assert [i["iri"] for i in out] == [AM + "brand_ok"]


def test_parse_rows_cleans_and_bounds_labels():
    rows = [row(AM + "a", "Re\x00na\nult  \x1b[31m" + "z" * 1000, lang="x" * 20)] + [row(AM + "a", f"v{i}", lang="en") for i in range(30)]
    out = ind.parse_rows(rows)
    assert len(out) == 1
    lab = out[0]["labels"][""]
    assert "\x00" not in lab and "\n" not in lab and " " not in lab and len(lab) <= ind.CFG["max_label_chars"]
    n = len(out[0]["labels"]) + sum(len(v) for v in out[0].get("alt_labels", {}).values())
    assert n <= ind.CFG["max_labels_per_individual"]


def test_parse_rows_alt_label_kept_apart_and_empty_ignored():
    rows = [row(AM + "a", "Citroën", lang="fr"), row(AM + "a", "DS", p=ind.SKOS_ALT, lang="fr"), row(AM + "a", "   "), row(AM + "b", "B", p=ind.SKOS_ALT)]
    out = {i["iri"]: i for i in ind.parse_rows(rows)}
    assert out[AM + "a"]["labels"] == {"fr": "Citroën"} and out[AM + "a"]["alt_labels"] == {"fr": ["DS"]}
    assert out[AM + "b"]["labels"] == {"": "B"} and "alt_labels" not in out[AM + "b"]


def test_parse_rows_caps_the_number_of_individuals():
    rows = [row(AM + f"i{k}", f"L{k}") for k in range(50)]
    assert len(ind.parse_rows(rows, limit=10)) == 10


def test_parse_rows_survives_garbage_shapes():
    assert ind.parse_rows([{}, {"s": None}, {"s": {"type": "uri", "value": 5}}, {"s": {"type": "uri", "value": AM + "a"}, "l": {"value": 3}}]) == []


# ---- 3. requêtes de chargement : valides, bornées, sans texte brut -------------------------------------------------------------

def _valid_sparql(q):
    from rdflib.plugins.sparql import prepareQuery
    prepareQuery(q)


def test_generated_queries_are_valid_and_bounded(vocab):
    for q in (ind.count_query(vocab, BR), ind.page_query(vocab, BR, 0, 1000), ind.page_query(vocab, BR, 2000, 10**9),
              ind.prefix_query(vocab, BR, "renault")):
        _valid_sparql(q)
        assert "SELECT" in q
    assert "LIMIT 1000" in ind.page_query(vocab, BR, 0, 10**9)             # taille de page bornée par les constantes
    assert f"LIMIT {ind.CFG['prefix_limit']}" in ind.prefix_query(vocab, BR, "renault", 10**6)
    assert "OFFSET 0" in ind.page_query(vocab, BR, -5, 10)


@pytest.mark.parametrize("term", ['"} ; DROP ALL #', "a\\\"b", "x' OR 1=1", ".*", "(a|b)", "r\u0300enault", "}{", "\x00\x1f"])
def test_prefix_query_never_carries_raw_user_text(vocab, term):
    import re
    q = ind.prefix_query(vocab, BR, term)
    if q is None:
        assert ind.prefix_pattern(term) == ""
        return
    _valid_sparql(q)
    lit = re.search(r'REGEX\(STR\(\?m\), "((?:[^"\\]|\\.)*)", "i"\)', q)
    assert lit and q.count("REGEX(") == 1
    # le motif ne contient que des classes de lettres repliées, des séparateurs et des quantificateurs écrits par le serveur
    assert re.fullmatch(r"[\^A-Za-z0-9\[\]+*|()\-\u0300-\u036f\u00c0-\u024f\u0153\u00e6\u00df ]*", lit.group(1)), lit.group(1)
    assert not any(ch in lit.group(1) for ch in "\"{};#'<>")


def test_prefix_pattern_has_no_user_metacharacters():
    pat = ind.prefix_pattern('re.*(n|a)ult" } ;')
    assert pat.startswith("^") and ".*" not in pat.replace("[̀-ͯ]*", "") and "(n|a)" not in pat and '"' not in pat and "}" not in pat


@pytest.mark.parametrize("cls", ["http://x/C> } DROP ALL #", "javascript:alert(1)\n", "http://x/a b", "http://x/\"q\""])
def test_hostile_class_iri_is_refused_by_term_validation(voc_doc, cls):
    v = Vocabulary({**voc_doc, "classes": [*voc_doc["classes"], {"iri": cls, "labels": {"en": "C"}}]})
    for f in (lambda: ind.count_query(v, cls), lambda: ind.page_query(v, cls, 0, 10), lambda: ind.prefix_query(v, cls, "renault")):
        with pytest.raises(GuidedError):
            f()


def test_scope_includes_subclasses_and_is_bounded(vocab):
    s = ind.scope_classes(vocab, AM + "Vehicle")
    assert s[0] == AM + "Vehicle" and len(s) == len(set(s)) <= ind.CFG["max_scope_classes"]
    assert ind.scope_classes(vocab, "http://x/unknown") == ["http://x/unknown"]


def test_threshold_is_bounded_and_tolerates_garbage(monkeypatch):
    for raw, want in (("20000", 20000), ("5", 100), ("999999999", 200000), ("abc", 20000), ("-3", 100), ("", 20000)):
        monkeypatch.setenv("ONTOFORGE_INDIVIDUALS_MAX_COMPLETE", raw)
        assert ind.max_complete() == want
    monkeypatch.delenv("ONTOFORGE_INDIVIDUALS_MAX_COMPLETE")
    assert ind.max_complete() == 20000


# ---- 4. résolution dans l'analyse ----------------------------------------------------------------------------------------------

def test_resolves_known_words_to_values_without_regex(vocab):
    v = vocab.with_individuals({BR: brands(("renault", "Renault"), ("toyota", "Toyota"))})
    a = search.parse("vehicle model made by renault or toyota", v, "en")
    assert "VALUES ?brand { am:brand_renault am:brand_toyota }" in a.sparql and "REGEX" not in a.sparql
    assert [n["code"] for n in a.notes_detail] == ["individual_resolved"] * 2
    assert {t.iri for t in a.tokens if t.role == "value"} == {AM + "brand_renault", AM + "brand_toyota"}
    assert a.wanted == [] and a.choices == []


def test_fallback_to_regex_when_nothing_is_loaded_and_asks_for_the_class(vocab):
    a = search.parse("vehicle model made by renault or toyota", vocab, "en")
    assert "REGEX" in a.sparql and "VALUES" not in a.sparql
    assert a.wanted == [{"class": BR, "terms": ["renault", "toyota"]}]


def test_unknown_word_in_a_complete_set_falls_back_without_asking(vocab):
    a = search.parse("vehicle model made by zorglub", vocab.with_individuals({BR: brands(("renault", "Renault"))}), "en")
    assert "REGEX" in a.sparql and a.wanted == []


def test_mixed_known_and_unknown_reads_known_as_individuals_and_unknown_as_text(vocab):
    """L87 (D-L86-01 A, révise D-L75-01) : « renault » connue = individu exact ; « zorglub » inconnue = texte (contient)."""
    a = search.parse("vehicle model made by renault or zorglub", vocab.with_individuals({BR: brands(("renault", "Renault"))}), "en")
    assert "am:brand_renault" in a.sparql and "REGEX" in a.sparql and "VALUES" not in a.sparql
    assert a.sparql.count("REGEX") == 1 and "renault" not in a.sparql.split("REGEX")[1].lower().replace("am:brand_renault", "")
    assert [n["code"] for n in a.notes_detail if n["code"] == "individual_resolved"] == ["individual_resolved"]


def test_ambiguity_is_never_guessed_and_a_pick_settles_it(vocab):
    v = vocab.with_individuals({BR: brands(("renault", "Renault"), ("renault_2", "RENAULT"))})
    a = search.parse("vehicle model made by renault", v, "en")
    assert "VALUES" not in a.sparql and "REGEX" in a.sparql
    assert [n["code"] for n in a.notes_detail] == ["ambiguous_individual"]
    ch = a.choices[0]
    assert ch["key"] == "renault" and {c["iri"] for c in ch["candidates"]} == {AM + "brand_renault", AM + "brand_renault_2"}
    b = search.parse("vehicle model made by renault", v, "en", picks={"renault": AM + "brand_renault_2"})
    assert "VALUES ?brand { am:brand_renault_2 }" in b.sparql and b.choices == []
    c = search.parse("vehicle model made by renault", v, "en", picks={"renault": "http://elsewhere/x"})   # choix hors candidats : rien n'est tranché
    assert c.choices and "VALUES" not in c.sparql


def test_over_threshold_set_asks_only_for_terms_not_yet_looked_up(vocab):
    over = {"items": [item(AM + "brand_renault", "Renault")], "total": 25000, "complete": False, "looked_up": ["renault"]}
    a = search.parse("vehicle model made by renault or zorglub", vocab.with_individuals({BR: over}), "en")
    assert a.wanted == [{"class": BR, "terms": ["zorglub"]}] and "REGEX" in a.sparql
    b = search.parse("vehicle model made by renault", vocab.with_individuals({BR: over}), "en")
    assert "VALUES" in b.sparql and b.wanted == []


def test_hostile_labels_never_reach_the_sparql(vocab):
    evil = 'x"} ; DROP ALL #'
    v = vocab.with_individuals({BR: brands(("a", evil), ("b", "R.nault .*"), ("c", "Mann-Filter"))})
    for text in ("vehicle model made by mann filter", 'vehicle model made by "x\\"} ; DROP ALL #"', "vehicle model made by r.nault"):
        a = search.parse(text, v, "en")
        assert "DROP" not in (a.sparql or "") and "x\"}" not in (a.sparql or "")
    ok = search.parse("vehicle model made by mann filter", v, "en")
    assert "VALUES ?brand { am:brand_c }" in ok.sparql
    note = [n for n in ok.notes_detail if n["code"] == "individual_resolved"][0]
    assert note["params"]["label"] == "Mann-Filter"


def test_hostile_iri_in_a_loaded_set_yields_an_error_not_a_query(vocab):
    v = vocab.with_individuals({BR: {"items": [item("http://x/a> } DROP ALL #", "Renault")], "total": 1, "complete": True}})
    with pytest.raises(GuidedError):
        search.parse("vehicle model made by renault", v, "en")


def test_loaded_sets_do_not_mutate_the_shared_vocabulary(vocab):
    vocab.with_individuals({BR: brands(("renault", "Renault"))})
    assert vocab.loaded == {} and "individuals" not in vocab.doc
    assert search.parse("vehicle model made by renault", vocab, "en").wanted


def test_resolved_filter_survives_the_logic_tree(vocab):
    v = vocab.with_individuals({BR: brands(("renault", "Renault"), ("toyota", "Toyota"))})
    a = search.parse("vehicle model made by renault or toyota", v, "en")
    js = a.to_json()
    assert js["guided_tree"] is not None and "VALUES" not in json.dumps(js["guided_tree"]).replace("as_values", "")


def test_analysis_and_sets_conform_to_the_contract(voc_doc, vocab):
    jsonschema = pytest.importorskip("jsonschema")
    import referencing
    c = ROOT / "qgi" / "contracts"
    schemas = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(c.glob("*.schema.json"))]
    reg = referencing.Registry().with_resources([(s["$id"], referencing.Resource.from_contents(s)) for s in schemas])
    V = lambda k: jsonschema.Draft202012Validator(json.loads((c / f"{k}.schema.json").read_text(encoding="utf-8")), registry=reg)  # noqa: E731
    doc = {**voc_doc, "individuals": {BR: brands(("renault", "Renault"), complete=False, total=25000, looked_up=["renault"])}}
    assert not list(V("vocabulary").iter_errors(doc))
    bad = {**voc_doc, "individuals": {BR: {"items": [{"iri": "x", "labels": {}, "extra": 1}], "total": 1, "complete": True}}}
    assert list(V("vocabulary").iter_errors(bad))
    v = vocab.with_individuals({BR: brands(("renault", "Renault"), ("renault_2", "Renault"))})
    js = search.parse("vehicle model made by renault", v, "en").to_json()
    assert not list(V("analysis").iter_errors({"contract_version": "0.3.0", **{k: js[k] for k in ("tokens", "unmatched", "widened")},
                                                 "notes": js["notes_detail"], "tree": js["guided"], "tree_logic": js["guided_tree"],
                                                 "sparql": js["sparql"], "individual_requests": js["individual_requests"],
                                                 "individual_choices": js["individual_choices"]}))


# ---- 5. chargeur : comptage, pages, seuil, préfixe, erreurs ------------------------------------------------------------------

class FakeStore:
    """Exécuteur factice : répond au comptage, aux pages et aux recherches par préfixe ; garde les requêtes reçues."""

    def __init__(self, n, row_cap=5000, labels=None):
        self.n, self.row_cap, self.calls = n, row_cap, []
        self.labels = labels or (lambda i: f"Brand {i}")

    def __call__(self, sparql, limit):
        import re
        self.calls.append(sparql)
        if "COUNT(DISTINCT" in sparql:
            return ep_mod.QueryResult(columns=["n"], rows=[{"n": {"type": "literal", "value": str(self.n)}}])
        if "REGEX(" in sparql:
            m = re.search(r'REGEX\(STR\(\?m\), "\^([a-z]+)', sparql)
            word = m.group(1) if m else ""
            hit = [i for i in range(self.n) if self.labels(i).lower().startswith(word[:3])][: ind.CFG["prefix_limit"]]
            return ep_mod.QueryResult(columns=["s", "p", "l"], rows=[row(AM + f"b{i}", self.labels(i)) for i in hit])
        m = re.search(r"LIMIT (\d+) OFFSET (\d+)", sparql)
        size, off = int(m.group(1)), int(m.group(2))
        rows = [row(AM + f"b{i}", self.labels(i)) for i in range(off, min(off + size, self.n))]
        return ep_mod.QueryResult(columns=["s", "p", "l"], rows=rows[: self.row_cap], truncated=len(rows) > self.row_cap)


@pytest.fixture()
def clean_cache():
    il.CACHE.clear()
    yield
    il.CACHE.clear()


def test_loader_counts_then_pages_and_keeps_the_set(vocab, clean_cache):
    fs = FakeStore(2500)
    s, hit = il.ensure(vocab, BR, [], fs, "u", "p", "local", 1)
    assert s["complete"] and s["total"] == 2500 and len(s["items"]) == 2500 and hit is False
    assert len(fs.calls) == 1 + 3                                   # un comptage, trois pages de 1 000
    s2, hit2 = il.ensure(vocab, BR, [], fs, "u", "p", "local", 1)
    assert hit2 and s2 is s and len(fs.calls) == 4                  # gardé pour la session : aucun nouvel appel
    il.ensure(vocab, BR, [], fs, "u", "p", "local", 1, refresh=True)
    assert len(fs.calls) == 8                                       # « Rafraîchir » recharge


def test_loader_halves_pages_when_the_row_cap_truncates(vocab, clean_cache):
    fs = FakeStore(900, row_cap=300)
    s, _ = il.ensure(vocab, BR, [], fs, "u", "p", "local", 1)
    assert s["complete"] and len(s["items"]) == 900


def test_loader_marks_the_set_incomplete_when_even_tiny_pages_truncate(vocab, clean_cache):
    fs = FakeStore(900, row_cap=10)
    s, _ = il.ensure(vocab, BR, [], fs, "u", "p", "local", 1)
    assert not s["complete"] and s["total"] == 900


def test_over_threshold_loads_nothing_and_looks_up_by_prefix(vocab, clean_cache, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_INDIVIDUALS_MAX_COMPLETE", "100")
    fs = FakeStore(5000, labels=lambda i: ["Renault", "Toyota", "Dacia"][i % 3] + f" {i}" if i % 50 else "Renault")
    s, _ = il.ensure(vocab, BR, ["renault"], fs, "u", "p", "local", 1)
    assert not s["complete"] and s["total"] == 5000 and s["looked_up"] == ["renault"]
    assert 0 < len(s["items"]) <= ind.CFG["prefix_limit"]
    assert not any("OFFSET" in c for c in fs.calls)                  # aucune page : pas de chargement complet
    assert all(f"LIMIT {ind.CFG['prefix_limit']}" in c for c in fs.calls if "REGEX(" in c)
    n = len(fs.calls)
    il.ensure(vocab, BR, ["renault"], fs, "u", "p", "local", 1)      # même mot : pas de nouvelle recherche
    assert len(fs.calls) == n
    il.ensure(vocab, BR, ["toyota", "renault"], fs, "u", "p", "local", 1)
    assert len(fs.calls) == n + 1


def test_empty_class_is_cached_only_briefly(vocab, clean_cache):
    fs = FakeStore(0)
    il.ensure(vocab, BR, [], fs, "u", "p", "local", 1)
    e = il.CACHE._d[("u", "p", "local", BR)]
    il.CACHE._now = lambda: e["at"] + il.CACHE.empty_ttl_s + 1       # type: ignore[method-assign]
    try:
        assert il.CACHE.get(("u", "p", "local", BR), 1) is None
    finally:
        del il.CACHE._now


def test_loader_propagates_endpoint_errors_and_caches_nothing(vocab, clean_cache):
    def boom(q, n):
        raise ep_mod.EndpointError("refusé", 403)
    with pytest.raises(ep_mod.EndpointError):
        il.ensure(vocab, BR, [], boom, "u", "p", "local", 1)
    assert len(il.CACHE) == 0


def test_unreadable_count_is_an_error(vocab, clean_cache):
    with pytest.raises(ep_mod.EndpointError):
        il.ensure(vocab, BR, [], lambda q, n: ep_mod.QueryResult(columns=["n"], rows=[{"n": {"value": "abc"}}]), "u", "p", "local", 1)


# ---- 6. cache : isolation, bornes, durée de vie ---------------------------------------------------------------------------------

def test_cache_keys_isolate_accounts_projects_and_sources(vocab, clean_cache):
    fs = FakeStore(5)
    for k in (("alice", "p1", "local"), ("bob", "p1", "local"), ("alice", "p2", "local"), ("alice", "p1", "ep:x")):
        il.ensure(vocab, BR, [], fs, *k, 1)
    assert len(il.CACHE) == 4
    sets, _ = il.cached_sets("alice", "p1", "local", 1)
    assert list(sets) == [BR]
    assert il.cached_sets("mallory", "p1", "local", 1)[0] == {}      # un autre compte ne reçoit rien
    assert il.cached_sets("alice", "p1", "local", 2)[0] == {}        # triplestore changé (signature) : rien de périmé
    assert il.CACHE.drop_project("p1") == 3 and il.CACHE.drop_user("alice") == 1 and len(il.CACHE) == 0


def test_cache_is_bounded_in_entries_and_items(clean_cache):
    c = ind.IndividualCache(max_entries=3, max_items=100)
    for i in range(10):
        c.put(("u", "p", "s", f"c{i}"), ind.new_set([{"iri": AM + f"x{i}_{k}", "labels": {"": "x"}} for k in range(10)], 10, True), None)
    assert len(c) <= 3 and c.stats()["items"] <= 100
    c.put(("u", "p", "s", "big"), ind.new_set([{"iri": AM + f"b{k}", "labels": {"": "x"}} for k in range(500)], 500, True), None)
    assert len(c) >= 1                                              # une seule grosse entrée reste (jamais vide par excès de zèle)


def test_cache_entries_expire():
    c = ind.IndividualCache(ttl_s=10)
    c.put(("u", "p", "s", "c"), ind.new_set([item(AM + "a", "A")], 1, True), None)
    t0 = c._d[("u", "p", "s", "c")]["at"]
    c._now = lambda: t0 + 11                                        # type: ignore[method-assign]
    assert c.get(("u", "p", "s", "c"), None) is None


def test_modules_are_pure():
    code = "import sys, ontoforge.queries.individuals, ontoforge.queries.individuals_load\nprint('\\n'.join(sorted(sys.modules)))"
    r = subprocess.run([sys.executable, "-c", code], cwd=ROOT / "backend", capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr[-1500:]
    bad = [m for m in r.stdout.split() if m.split(".")[0] in ("rdflib", "pyoxigraph", "fastapi") or m.startswith(("ontoforge.core.onto_model", "ontoforge.api"))]
    assert not bad, bad


# ---- 7. routes : de bout en bout sur automaint, droits, source, débit ---------------------------------------------------------

@pytest.fixture(scope="module")
def env(tmp_path_factory):
    import os
    d = tmp_path_factory.mktemp("l75")
    shutil.copy(EX / "ontoforge-instance.automaint.yaml", d / "query-config.yaml")
    old = os.environ.get(ic.ENV_PATH)
    os.environ[ic.ENV_PATH] = str(d / "query-config.yaml")
    ic.reload()
    from ontoforge.main import app
    c = TestClient(app)
    pid = c.post("/api/projects", json={"name": "AM-L75", "sample": "automaint"}).json()["id"]
    assert c.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"}).status_code == 200
    yield c, pid
    if old is None:
        os.environ.pop(ic.ENV_PATH, None)
    else:
        os.environ[ic.ENV_PATH] = old
    ic.reset()


LOCAL = {"kind": "local"}


def live(c, pid, text, **kw):
    r = c.post(f"/api/projects/{pid}/query/search/live", json={"text": text, "endpoint": LOCAL, "lang": "en", **kw})
    assert r.status_code == 200, r.text
    return r.json()


def test_route_demo_sentence_gives_three_rows_with_values(env):
    c, pid = env
    il.CACHE.clear()
    js = live(c, pid, "vehicle model made by renault or toyota")
    assert len(js["result"]["rows"]) == 3
    assert "VALUES ?brand { am:brand_renault am:brand_toyota }" in js["sparql"] and "REGEX" not in js["sparql"]
    assert [n["code"] for n in js["notes_detail"]] == ["individual_resolved"] * 2
    assert js["individual_requests"] == [] and js["individual_choices"] == []
    assert {t["iri"] for t in js["tokens"] if t["role"] == "value"} == {AM + "brand_renault", AM + "brand_toyota"}


def test_route_loads_once_per_session_then_uses_the_cache(env, monkeypatch):
    c, pid = env
    il.CACHE.clear()
    calls = []
    real = il.ensure
    monkeypatch.setattr(il, "ensure", lambda *a, **k: (calls.append(a[1]), real(*a, **k))[1])
    live(c, pid, "vehicle model made by renault")
    live(c, pid, "vehicle model made by toyota")
    live(c, pid, "vehicle model made by citroen")
    assert calls == [BR]                                            # une seule demande de chargement, les suivantes servies par le cache


def test_route_parse_without_a_source_keeps_the_text_search(env):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": "vehicle model made by renault", "lang": "en"}).json()
    assert "REGEX" in r["sparql"] and r["individual_requests"][0]["class"] == BR


def test_route_parse_with_a_source_resolves_too(env):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": "vehicle model made by renault", "lang": "en", "endpoint": LOCAL}).json()
    assert "VALUES" in r["sparql"] and r["result"] is None if "result" in r else True


def test_route_unknown_word_still_uses_the_regex(env):
    c, pid = env
    js = live(c, pid, "vehicle model made by zorglub")
    assert "REGEX" in js["sparql"] and js["result"]["rows"] == []


def test_route_ambiguity_then_pick(env, monkeypatch):
    c, pid = env
    il.CACHE.clear()
    real = il.ensure

    def two(v, cls, terms, execute, user, p, source, stamp, refresh=False):
        s, hit = real(v, cls, terms, execute, user, p, source, stamp, refresh)
        s["items"].append(item(AM + "brand_renault_bis", "Renault"))
        return s, hit
    monkeypatch.setattr(il, "ensure", two)
    js = live(c, pid, "vehicle model made by renault")
    assert js["individual_choices"] and "VALUES" not in js["sparql"] and len(js["result"]["rows"]) == 2
    key = js["individual_choices"][0]["key"]
    il.CACHE.clear()
    js = live(c, pid, "vehicle model made by renault", picks={key: AM + "brand_renault"})
    assert "VALUES ?brand { am:brand_renault }" in js["sparql"] and len(js["result"]["rows"]) == 2


def test_route_picks_are_bounded(env):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": "x", "picks": {f"k{i}": "a" for i in range(11)}})
    assert r.status_code == 422
    r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": "x", "picks": {"k": "a" * 600}})
    assert r.status_code == 422


def test_route_over_threshold_uses_prefix_lookups_only(env, monkeypatch):
    c, pid = env
    il.CACHE.clear()
    monkeypatch.setattr(ind, "max_complete", lambda: 5)             # 14 marques > 5 : classe « trop grande »
    js = live(c, pid, "vehicle model made by renault or toyota")
    assert len(js["result"]["rows"]) == 3 and "VALUES" in js["sparql"]
    e = il.CACHE._d[next(k for k in il.CACHE._d if k[3] == BR)]["set"]
    assert not e["complete"] and e["total"] == 14 and len(e["items"]) <= 2 * ind.CFG["prefix_limit"]


def test_individuals_route_lists_filters_and_refreshes(env):
    c, pid = env
    il.CACHE.clear()
    b = f"/api/projects/{pid}/query/individuals"
    r = c.post(b, json={"class": BR, "endpoint": LOCAL, "q": "re"})
    assert r.status_code == 200
    js = r.json()
    assert js["complete"] and js["total"] == 14 and [i["label"] for i in js["items"]] == ["Renault"] and js["cached"] is False
    assert c.post(b, json={"class": BR, "endpoint": LOCAL}).json()["cached"] is True
    assert c.post(b, json={"class": BR, "endpoint": LOCAL, "refresh": True}).json()["cached"] is False
    g = c.get(b, params={"class": BR, "local": "true", "limit": 3}).json()
    assert len(g["items"]) == 3 and g["truncated"] is True
    assert set(js) == {"class", "items", "total", "loaded", "complete", "truncated", "cached", "threshold"}
    assert "://" not in json.dumps({k: v for k, v in js.items() if k != "items"}).replace(AM, "")


def test_individuals_route_checks_project_class_source_and_bounds(env):
    c, pid = env
    b = f"/api/projects/{pid}/query/individuals"
    assert c.post("/api/projects/nope/query/individuals", json={"class": BR, "endpoint": LOCAL}).status_code == 404
    assert c.post(b, json={"class": "http://elsewhere/Thing", "endpoint": LOCAL}).status_code == 404
    assert c.post(b, json={"class": BR}).status_code == 409                       # aucune source désignée
    assert c.post(b, json={"class": BR, "endpoint": LOCAL, "limit": 51}).status_code == 422
    assert c.post(b, json={"class": "x" * 600, "endpoint": LOCAL}).status_code == 422
    assert c.post(b, json={"class": BR, "q": "x" * 201, "endpoint": LOCAL}).status_code == 422
    assert c.post(b, json={"class": BR, "endpoint": LOCAL, "config_endpoint": "project-store"}).status_code == 422


def test_individuals_route_named_endpoints_follow_the_free_query_rule(env):
    c, pid = env
    b = f"/api/projects/{pid}/query/individuals"
    r = c.post(b, json={"class": BR, "config_endpoint": "project-store"})
    assert r.status_code == 200 and r.json()["total"] == 14
    assert c.post(b, json={"class": BR, "config_endpoint": "inconnu"}).status_code == 404


def test_individuals_not_loaded_when_free_queries_are_closed_on_the_endpoint(env, monkeypatch):
    c, pid = env
    monkeypatch.setattr(ic, "free_sparql_allowed", lambda *a, **k: False)
    r = c.post(f"/api/projects/{pid}/query/individuals", json={"class": BR, "config_endpoint": "project-store"})
    assert r.status_code == 403 and "Individus non chargés" in r.json()["detail"]


def test_route_does_not_load_when_the_source_is_unusable(env):
    c, pid = env
    js = c.post(f"/api/projects/{pid}/query/search/live", json={"text": "vehicle model made by renault", "lang": "en",
                                                                 "endpoint": {"url": "http://127.0.0.1:1/sparql"}}).json()
    assert "REGEX" in js["sparql"] and js["run_error"] is not None


def test_route_is_rate_limited_as_a_heavy_route():
    from ontoforge import ratelimit
    assert ratelimit.category("/api/projects/abc/query/individuals") == "heavy"


def test_route_is_declared_in_the_access_table():
    from ontoforge.collab import routes
    keys = {(m, p) for (m, p) in routes.TABLE} if hasattr(routes, "TABLE") else set()
    src = (ROOT / "backend/ontoforge/collab/routes.py").read_text(encoding="utf-8")
    assert '("POST", P + "/query/individuals"): (R, "")' in src and '("GET", P + "/query/individuals"): (R, "")' in src, keys


def test_logs_carry_no_labels(env, caplog):
    c, pid = env
    il.CACHE.clear()
    with caplog.at_level("INFO", logger="ontoforge.individuals"):
        live(c, pid, "vehicle model made by renault")
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "individus chargés" in text and "Renault" not in text and "brand_renault" not in text


def test_local_data_load_invalidates_the_kept_set(env):
    c, pid = env
    il.CACHE.clear()
    live(c, pid, "vehicle model made by renault")
    sets, _ = il.cached_sets("local", pid, "local", __import__("ontoforge.api.queries", fromlist=["x"])._local_stamp(pid))
    assert BR in sets
    import os
    mp = __import__("ontoforge.localstore.store", fromlist=["x"]).root(pid) / "meta.json"
    os.utime(mp, ns=(mp.stat().st_atime_ns, mp.stat().st_mtime_ns + 10**9))
    sets, _ = il.cached_sets("local", pid, "local", __import__("ontoforge.api.queries", fromlist=["x"])._local_stamp(pid))
    assert sets == {}


def test_deleting_a_project_destroys_its_kept_sets(env):
    c, _ = env
    pid = c.post("/api/projects", json={"name": "AM-L75-del", "sample": "automaint"}).json()["id"]
    c.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"})
    live(c, pid, "vehicle model made by renault")
    assert any(k[1] == pid for k in il.CACHE._d)
    assert c.delete(f"/api/projects/{pid}").status_code in (200, 204)
    assert not any(k[1] == pid for k in il.CACHE._d)
