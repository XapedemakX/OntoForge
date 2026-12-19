"""L71 — référence QGI pilotée par le vocabulaire JSON : la recherche libre et la génération SPARQL ne lisent plus que
`Vocabulary` (qgi/contracts/vocabulary.schema.json) ; notes à codes stables ; positions UTF-16 ; constantes partagées ;
petits défauts L70 (offset négatif, requête libre par défaut, jsonschema déclaré).

Équivalence avant / après : les fixtures qgi/fixtures (générées avant L71 par la référence lisant l'ontologie, puis régénérées)
sont rejouées sur le SEUL fichier vocabulary.automaint.json, sans projet ni serveur.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ontoforge.queries import builder, guided, search
from ontoforge.queries.vocabulary import Vocabulary
from ontoforge.queries.vocabulary_export import vocabulary_from_project

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "qgi" / "fixtures"
CONTRACTS = ROOT / "qgi" / "contracts"
AM = "https://w3id.org/ontoforge/automaint#"


def fx(name: str) -> dict:
    return json.loads((FIX / name).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def vocab() -> Vocabulary:
    return Vocabulary(fx("vocabulary.automaint.json"))


# ---- 1. dépendances : le module d'analyse ne voit ni rdflib ni le modèle de projet ------------------------------------------

PURE = ["ontoforge.queries.search", "ontoforge.queries.guided", "ontoforge.queries.vocabulary", "ontoforge.queries.paths", "ontoforge.queries.individuals",
        "ontoforge.queries.predefined"]
FORBIDDEN = ["rdflib", "pyoxigraph", "pyshacl", "owlrl", "fastapi", "ontoforge.core.onto_model", "ontoforge.core.shapes_model",
             "ontoforge.core.pg_model", "ontoforge.queries.builder", "ontoforge.queries.nl", "ontoforge.queries.options",
             "ontoforge.projects", "ontoforge.api"]


def test_analysis_modules_import_neither_rdflib_nor_project_model():
    code = ("import sys\n" + "".join(f"import {m}\n" for m in PURE)
            + "print('\\n'.join(sorted(m for m in sys.modules)))")
    r = subprocess.run([sys.executable, "-c", code], cwd=ROOT / "backend", capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stderr[-2000:]
    loaded = set(r.stdout.split())
    bad = [m for m in loaded if any(m == f or m.startswith(f + ".") for f in FORBIDDEN)]
    assert not bad, f"dépendances interdites chargées : {bad}"


@pytest.mark.parametrize("mod", PURE)
def test_analysis_sources_do_not_import_forbidden_modules(mod):
    src = (ROOT / "backend" / (mod.replace(".", "/") + ".py")).read_text(encoding="utf-8")
    imports = re.findall(r"^\s*(?:from|import)\s+([.\w]+)", src, re.M)
    rel = {"..core.onto_model", "..core.shapes_model", "..core.pg_model", ".builder", ".nl", ".options", "rdflib", "pyoxigraph"}
    assert not [i for i in imports if i in rel or i.startswith("rdflib")], imports


# ---- 2. équivalence phrase par phrase et arbre par arbre, sur le seul vocabulaire JSON ---------------------------------------

def _analysis(js: dict) -> dict:
    return {"tokens": js["tokens"], "unmatched": js["unmatched"], "notes": js["notes_detail"], "widened": js["widened"]}


def test_free_sentences_replay_on_vocabulary_json_alone(vocab):
    cases = fx("free-sentences.automaint.json")["cases"]
    assert len(cases) == 73
    bad = []
    for c in cases:
        js = search.parse(c["text"], vocab, c["lang"], "fr").to_json()
        for k, got, exp in (("analysis", _analysis(js), c["analysis"]), ("tree", js["guided"], c["tree"]),
                            ("tree_logic", js["guided_tree"], c["tree_logic"]), ("sparql", js["sparql"], c["sparql"])):
            if got != exp:
                bad.append(f"{c['id']} {k}")
    assert not bad, bad


def test_guided_trees_replay_on_vocabulary_json_alone(vocab):
    cases = fx("guided-trees.automaint.json")["cases"]
    assert len(cases) == 17
    for c in cases:
        q = guided.GuidedQuery.model_validate(c["tree"])
        assert guided.to_sparql(q, vocab, vocab.prefixes) == c["sparql"], c["id"]


@pytest.fixture(scope="module")
def projects(tmp_path_factory):
    d = tmp_path_factory.mktemp("l71")
    old = {k: os.environ.get(k) for k in ("ONTOFORGE_DATA", "ONTOFORGE_LOCAL_STORE_DIR", "ONTOFORGE_RATE_LIMIT")}
    os.environ.update(ONTOFORGE_DATA=str(d), ONTOFORGE_LOCAL_STORE_DIR=str(d / "ls"), ONTOFORGE_RATE_LIMIT="0")
    from ontoforge.main import app
    from ontoforge.projects import store
    c = TestClient(app)
    out = {}
    for name in ("automaint", "trap"):
        pid = c.post("/api/projects", json={"name": name, "sample": name}).json()["id"]
        out[name] = (c, pid, store.get(pid))
    yield out
    for k, v in old.items():
        if v is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = v


def test_natural_and_canonical_vocabularies_agree_on_fixtures(projects, vocab):
    """L'adaptateur garde l'ordre de déclaration au service des routes ; la fixture est triée : mêmes résultats sur les 73 phrases."""
    p = projects["automaint"][2]
    nat = Vocabulary(vocabulary_from_project(p.onto, p.shapes, name="automaint"))
    for c in fx("free-sentences.automaint.json")["cases"]:
        a = search.parse(c["text"], nat, c["lang"], "fr").to_json()
        assert a["sparql"] == c["sparql"] and a["guided"] == c["tree"] and _analysis(a) == c["analysis"], c["id"]


def test_compat_to_sparql_from_ontology_equals_vocabulary(projects, vocab):
    p = projects["automaint"][2]
    for c in fx("guided-trees.automaint.json")["cases"]:
        q = builder.GuidedQuery.model_validate(c["tree"])
        assert builder.to_sparql(q, p.onto, p.onto.meta.prefixes) == c["sparql"], c["id"]


@pytest.mark.parametrize("name", ["automaint", "trap"])
def test_vocabulary_answers_like_the_suggester(projects, name):
    """Les méthodes de Vocabulary dont la recherche a besoin rendent exactement celles de builder.Suggester."""
    p = projects[name][2]
    for lang in ("fr", "en"):
        sg = builder.Suggester(p.onto, p.shapes, lang)
        v = Vocabulary(vocabulary_from_project(p.onto, p.shapes), lang)
        classes = list(p.onto.classes)
        props = [*p.onto.object_properties, *p.onto.datatype_properties, "urn:unknown"]
        for c in [*classes, "urn:not-a-class"]:
            assert v.up(c) == sg.up(c) and v.down(c) == sg.down(c), c
            assert v.label(c) == sg.label(c)
            for prop in props:
                # « in » (portée) n'a de sens que pour une relation : la recherche ne l'emploie jamais sur un attribut
                for d in (("out", "in") if prop in p.onto.object_properties else ("out",)):
                    assert v.applies(prop, c, d) == sg.applies(prop, c, d), (prop, c, d)
        for prop in p.onto.object_properties:
            assert v.label(prop) == sg.label(prop)
            for c in [*classes, None]:
                for inv in (False, True):
                    a, b = v.target_classes(prop, c, inv), sg.target_classes(prop, c, inv)
                    assert a["restricted"] == b["restricted"], (prop, c, inv)
                    assert [(t["iri"], t["direct"]) for t in a["targets"]] == [(t["iri"], t["direct"]) for t in b["targets"]], (prop, c, inv)
        for c in classes:
            a, b = v.for_class(c), sg.for_class(c)
            for k in ("outgoing", "incoming"):
                assert [(e["iri"], e["inverse"], e["targets_restricted"], [(t["iri"], t["direct"]) for t in e["targets"]]) for e in a[k]] == \
                       [(e["iri"], e["inverse"], e["targets_restricted"], [(t["iri"], t["direct"]) for t in e["targets"]]) for e in b[k]], (c, k)
            assert [(d["iri"], d["value_kind"], bool(d.get("synthetic"))) for d in a["data_properties"]] == \
                   [(d["iri"], d["value_kind"], bool(d.get("synthetic"))) for d in b["data_properties"]], c


def test_routes_go_through_the_vocabulary(projects, monkeypatch):
    from ontoforge.queries import vocabulary_export as ve
    calls = []
    real = ve.vocabulary_from_project
    monkeypatch.setattr(ve, "vocabulary_from_project", lambda *a, **k: calls.append(1) or real(*a, **k))
    c, pid, _ = projects["automaint"]
    ve._cache.clear()
    r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": "vehicles", "lang": "en"})
    assert r.status_code == 200 and r.json()["sparql"] and calls
    n = len(calls)
    assert c.get(f"/api/projects/{pid}/query/search/vocab").status_code == 200
    assert len(calls) == n, "vocabulaire recalculé alors que le projet n'a pas changé"


# ---- 3. notes à codes stables et positions UTF-16 ---------------------------------------------------------------------------

def test_every_note_code_has_fr_and_en_text_and_typed_params():
    for code, params in search.NOTE_CODES.items():
        assert re.fullmatch(r"[a-z][a-z0-9_]*", code)
        for lang in ("fr", "en"):
            sample = {k: (["a", "b"] if t == "string[]" else 3 if t == "integer" else "x") for k, t in params.items()}
            assert search.note_text(code, sample, lang)
    assert set(search.MSG["fr"]) == set(search.MSG["en"]) == set(search.NOTE_CODES)


def test_note_objects_keep_the_text_of_the_current_screens(vocab):
    text = "vehicles power between 80 and 120 300"
    js = search.parse(text, vocab, "en", "fr").to_json()
    assert js["notes"] == [n["text"] for n in js["notes_detail"]] == ["Nombre « 300 » sans attribut devant : ignoré."]
    assert js["notes_detail"][0]["code"] == "number_without_attribute" and js["notes_detail"][0]["params"] == {"number": "300"}
    en = search.parse(text, vocab, "en", "en").to_json()
    assert [n["code"] for n in en["notes_detail"]] == [n["code"] for n in js["notes_detail"]] and en["notes"] != js["notes"]


def test_token_positions_in_utf16(vocab):
    js = search.parse("😀 vehicles", vocab, "en", "fr").to_json()
    t = next(x for x in js["tokens"] if x["text"] == "vehicles")
    assert (t["start"], t["end"], t["start_utf16"], t["end_utf16"]) == (2, 10, 3, 11)
    text = "😀 vehicles"
    assert text.encode("utf-16-le")[t["start_utf16"] * 2:t["end_utf16"] * 2].decode("utf-16-le") == "vehicles"


def test_analysis_outputs_conform_to_the_contract(vocab):
    js = pytest.importorskip("jsonschema")
    v = js.Draft202012Validator(json.loads((CONTRACTS / "analysis.schema.json").read_text(encoding="utf-8")))
    for c in fx("free-sentences.automaint.json")["cases"]:
        doc = {"contract_version": "0.2.0", **c["analysis"], "tree": c["tree"], "tree_logic": c["tree_logic"], "sparql": c["sparql"]}
        assert not [e.message for e in v.iter_errors(doc)], c["id"]


# ---- 4. constantes partagées et écarts avec l'écran -------------------------------------------------------------------------

def test_packaged_constants_are_the_contract_file():
    from ontoforge.queries.constants import CONSTANTS_PATH
    assert CONSTANTS_PATH.read_bytes() == (CONTRACTS / "constants.json").read_bytes()


def test_python_reads_the_shared_constants():
    c = json.loads((CONTRACTS / "constants.json").read_text(encoding="utf-8"))
    assert search.STOP == {w for ws in c["stop_words"].values() for w in ws}
    from ontoforge.queries import nl
    assert nl.STOP <= search.STOP, "les mots vides de l'assistant restent des mots vides de la recherche"
    assert [search.tolerance("x" * n) for n in range(1, 10)] == [0, 0, 0, 1, 1, 1, 2, 2, 2]
    assert search.osa("abcdefgh", "hgfedcba") == c["typo"]["edit_distance_cap"] + 1
    b = c["logic_bounds"]
    assert (builder.MAX_LOGIC_DEPTH, builder.MAX_LOGIC_NODES, builder.MAX_PATH_HOPS, builder.MAX_LOGIC_VALUE, builder.MAX_LOGIC_VALUES,
            builder.MAX_LIMIT) == (b["max_logic_depth"], b["max_logic_nodes"], b["max_path_hops"], b["max_logic_value_chars"],
                                   b["max_logic_values"], b["max_limit"])
    assert (search.MAX_TEXT, search.MAX_TOKENS, search.MAX_NGRAM, search.MAX_VOCAB) == tuple(
        c["analysis"][k] for k in ("max_text", "max_tokens", "max_ngram", "max_vocabulary"))
    assert search._CONN_OR == set(c["disjunction"]["symbols"]) | {w for ws in c["disjunction"]["words"].values() for w in ws}
    assert search._CONN_AND == search._AND == {w for ws in c["conjunction_read_as_or"].values() for w in ws}


UI_ONLY_STOP = {"mes", "mon"}   # journal/L71/ecarts-ui-serveur.md
UI_OSA_CAP = 2


def _ts(path: str) -> str:
    return (ROOT / path).read_text(encoding="utf-8")


def test_screen_constants_and_known_gaps():
    """L'écran (frontend/src/lib/vocabComplete.ts) n'est PAS modifié en L71 : écarts connus listés et figés ici et dans
    journal/L71/ecarts-ui-serveur.md ; tout nouvel écart casse le test."""
    ts = _ts("frontend/src/lib/vocabComplete.ts")
    c = json.loads((CONTRACTS / "constants.json").read_text(encoding="utf-8"))
    m = re.search(r"export const STOP = new Set\(\((.*?)\)\.split", ts, re.S)
    ui = set(" ".join(re.findall(r'"([^"]*)"', m.group(1))).split())
    srv = {w for ws in c["stop_words"].values() for w in ws}
    assert ui - srv == UI_ONLY_STOP
    gap = srv - ui
    doc = _ts("journal/L71/ecarts-ui-serveur.md")
    assert f"{len(gap)} mots" in doc and all(w in doc for w in sorted(UI_ONLY_STOP))
    tol = re.search(r"tolerance = \(w: string\) => \(w\.length < (\d+) \? 0 : w\.length < (\d+) \? 1 : 2\)", ts)
    assert tol and [int(tol.group(1)), int(tol.group(2))] == [x["min_length"] for x in c["typo"]["max_typos_by_length"][1:]]
    cap = int(re.search(r"export function osa\(a: string, b: string, cap = (\d+)\)", ts).group(1))
    assert cap == UI_OSA_CAP != c["typo"]["edit_distance_cap"]
    logic = _ts("frontend/src/screens/queries/logic.ts")
    for name, key in (("MAX_DEPTH", "max_logic_depth"), ("MAX_CONDS", "max_logic_nodes"), ("MAX_HOPS", "max_path_hops")):
        assert int(re.search(rf"export const {name} = (\d+)", logic).group(1)) == c["logic_bounds"][key], name


# ---- 5. petits défauts L70 ---------------------------------------------------------------------------------------------------

def test_negative_offset_is_refused(projects):
    with pytest.raises(ValueError):
        guided.GuidedQuery.model_validate({"root": {"var": "x"}, "offset": -1})
    c, pid, _ = projects["automaint"]
    r = c.post(f"/api/projects/{pid}/query/build", json={"guided": {"root": {"var": "x"}, "offset": -1}, "target": "neo4j"})
    assert r.status_code == 422
    r = c.post(f"/api/projects/{pid}/query/build", json={"guided": {"root": {"var": "x"}, "offset": 0}, "target": "neo4j"})
    assert r.status_code == 200 and "OFFSET" not in r.json()["sparql"]


def test_default_free_query_has_no_hard_coded_class(vocab):
    s = search.default_free_sparql(vocab)
    assert s == fx("free-sentences.automaint.json")["default_free_query"]
    first = next(iter(vocab.classes))
    assert first.rsplit("#", 1)[1] in s and "Vehicle " not in s
    neutral = search.default_free_sparql(Vocabulary({"prefixes": {}}))
    assert neutral == "SELECT ?s ?p ?o WHERE {\n  ?s ?p ?o .\n} LIMIT 10\n"
    import inspect
    assert "Vehicle" not in inspect.getsource(search.default_free_sparql)
    for mod in ("guided", "vocabulary", "predefined"):
        assert "Vehicle" not in (ROOT / "backend/ontoforge/queries" / f"{mod}.py").read_text(encoding="utf-8")


def test_jsonschema_is_a_declared_dev_dependency():
    import tomllib
    pp = tomllib.loads((ROOT / "backend" / "pyproject.toml").read_text(encoding="utf-8"))
    assert any(d.startswith("jsonschema==") for d in pp["project"]["optional-dependencies"]["dev"])
    assert "qgi_constants.json" in pp["tool"]["setuptools"]["package-data"]["ontoforge.queries"]
