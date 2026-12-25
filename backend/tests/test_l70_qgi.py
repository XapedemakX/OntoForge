"""L70 — cadrage QGI (composant de requêtage extrait d'OntoForge) : contrats JSON Schema, jeu de tests communs (golden),
squelette du monorepo, documents docs/qgi fr / en.

Ce que ce filet garantit avant toute extraction :
- les contrats sont des JSON Schema 2020-12 valides et portent `contract_version` ;
- ils décrivent exactement les modèles de référence (champs de `builder.GuidedQuery` et de ses nœuds, bornes L69, valeurs par
  défaut d'OntoForge côté serveur et côté écran) : une divergence casse le test ;
- les fixtures `qgi/fixtures/` sont conformes aux contrats, à jour par rapport à l'implémentation Python (sinon :
  `python3 qgi/tools/export_fixtures.py`) et identiques d'un PYTHONHASHSEED à l'autre ;
- docs/qgi : parité fr / en, chemins cités existants, rien de sensible ; aucun code fonctionnel ni fichier de licence dans qgi/.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import get_args

import pytest

import test_dev_docs as tdd
from ontoforge.queries import builder, search
from ontoforge.queries.endpoint import HARD_LIMIT

ROOT = Path(__file__).resolve().parents[2]
QGI = ROOT / "qgi"
CONTRACTS = QGI / "contracts"
FIXTURES = QGI / "fixtures"
DOCS = ROOT / "docs" / "qgi"
SCHEMAS = ["query-tree", "vocabulary", "config", "events", "analysis", "predefined-queries"]
VERSION = "0.4.0"   # L71, L75 (individus chargés à la demande), L84 (politique d'endpoints fournie par l'hôte, SEC-L83-01)
AM = "https://w3id.org/ontoforge/automaint#"

sys.path.insert(0, str(QGI / "tools"))
import export_fixtures  # noqa: E402


def schema(name: str) -> dict:
    return json.loads((CONTRACTS / f"{name}.schema.json").read_text(encoding="utf-8"))


def fixture(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def validator(name: str, ref: str | None = None):
    js = pytest.importorskip("jsonschema", reason="jsonschema absent (dépendance de développement depuis L71)")
    import referencing
    s = schema(name)
    if ref:   # valider contre une définition interne ($defs/…) en gardant les références relatives
        s = {"$schema": s["$schema"], "$id": s["$id"], "$defs": s["$defs"], "$ref": ref}
    reg = referencing.Registry().with_resources([(schema(n)["$id"], referencing.Resource.from_contents(schema(n))) for n in SCHEMAS])
    return js.Draft202012Validator(s, registry=reg)   # L71 : références entre contrats (config -> predefined-queries -> query-tree)


def errors(v, doc) -> list[str]:
    return [f"{list(e.absolute_path)} : {e.message[:160]}" for e in v.iter_errors(doc)]


# ---- contrats --------------------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("name", SCHEMAS)
def test_contracts_are_2020_12_and_versioned(name):
    s = schema(name)
    assert s["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    assert "contract_version" in s["properties"] and "contract_version" in s.get("required", [])
    js = pytest.importorskip("jsonschema")
    js.Draft202012Validator.check_schema(s)


def test_adapters_contract_covers_every_provider():
    md = (CONTRACTS / "adapters.md").read_text(encoding="utf-8")
    assert f"CONTRACT_VERSION = '{VERSION}'" in md
    for iface in ("VocabularyProvider", "Executor", "Translator", "QueryStore", "Assistant", "I18n"):
        assert f"export interface {iface}" in md, iface
    providers = schema("config")["properties"]["providers"]["properties"]
    assert set(providers) == {"vocabulary", "executor", "translator", "store", "assistant", "i18n"}


# ---- dérive entre le contrat et l'implémentation de référence ---------------------------------------------------------------

DEFS = {"root": builder.Root, "step": builder.Step, "filter": builder.QFilter, "path_hop": builder.PathHop, "cond": builder.Cond,
        "select_item": builder.SelectItem, "order_item": builder.OrderItem, "guided": builder.GuidedQuery}


@pytest.mark.parametrize("defn,model", DEFS.items(), ids=list(DEFS))
def test_query_tree_mirrors_pydantic_models(defn, model):
    d = schema("query-tree")["$defs"][defn]
    assert set(d["properties"]) == set(model.model_fields), f"{defn} : champs du contrat ≠ {model.__name__}"
    required = {k for k, f in model.model_fields.items() if f.is_required()}
    assert set(d.get("required", [])) == required


def test_query_tree_enums_and_bounds_match_reference():
    s = schema("query-tree")
    assert s["$defs"]["filter_kind"]["enum"] == list(get_args(builder.FilterKind))
    assert s["$defs"]["cond"]["properties"]["ops"]["items"]["enum"] == list(get_args(builder.LogicOp))
    b = s["x-qgi-bounds"]
    assert (b["max_logic_depth"], b["max_logic_nodes"], b["max_path_hops"], b["max_logic_value_chars"], b["max_logic_values"], b["max_limit"]) == (
        builder.MAX_LOGIC_DEPTH, builder.MAX_LOGIC_NODES, builder.MAX_PATH_HOPS, builder.MAX_LOGIC_VALUE, builder.MAX_LOGIC_VALUES, builder.MAX_LIMIT)
    assert s["$defs"]["var"]["pattern"] == builder.VAR_RE.pattern
    assert s["$defs"]["cond"]["properties"]["path"]["maxItems"] == builder.MAX_PATH_HOPS
    assert s["$defs"]["guided"]["properties"]["limit"]["anyOf"][0]["maximum"] == builder.MAX_LIMIT


def _ts_const(path: str, name: str) -> int:
    text = (ROOT / path).read_text(encoding="utf-8")
    m = re.search(rf"\b{name}\s*=\s*(\d+)", text)
    assert m, f"{name} introuvable dans {path}"
    return int(m.group(1))


def test_config_defaults_match_ontoforge():
    p = schema("config")["properties"]
    lim, live = p["limits"]["properties"], p["live"]["properties"]
    assert lim["live_rows"]["default"] == search.LIVE_LIMIT
    assert lim["live_timeout_s"]["default"] == search.LIVE_TIMEOUT_S
    assert lim["max_text"]["default"] == search.MAX_TEXT
    assert lim["max_tokens"]["default"] == search.MAX_TOKENS
    assert lim["max_vocabulary"]["default"] == search.MAX_VOCAB
    assert lim["rows"]["maximum"] == HARD_LIMIT and lim["rows"]["default"] == builder.GuidedQuery.model_fields["limit"].default
    ts = "frontend/src/lib/vocabComplete.ts"
    assert (live["delay_ms"]["minimum"], live["delay_ms"]["maximum"], live["delay_ms"]["multipleOf"], live["delay_ms"]["default"]) == (
        _ts_const(ts, "DELAY_MIN"), _ts_const(ts, "DELAY_MAX"), _ts_const(ts, "DELAY_STEP"), _ts_const(ts, "DELAY_DEFAULT"))
    assert p["read_only"]["const"] is True


def test_backend_accepts_a_versioned_tree_unchanged():
    """Le champ `contract_version` est ignoré par GuidedQuery (extra ignoré) : même SPARQL avec ou sans."""
    for c in fixture("guided-trees.automaint.json")["cases"][:5]:
        a = builder.to_sparql(builder.GuidedQuery.model_validate(c["tree"]))
        b = builder.to_sparql(builder.GuidedQuery.model_validate({**c["tree"], "contract_version": VERSION}))
        assert a == b


# ---- conformité des fixtures et des exemples --------------------------------------------------------------------------------

def test_vocabulary_fixture_conforms():
    v = fixture("vocabulary.automaint.json")
    assert errors(validator("vocabulary"), v) == []
    iris = [e["iri"] for k in ("classes", "relations", "attributes") for e in v[k]]
    assert iris and all(i.startswith(AM) for i in iris), "exemple automaint seulement"


@pytest.mark.parametrize("name", ["free-sentences.automaint.json", "guided-trees.automaint.json"])
def test_trees_in_fixtures_conform(name):
    v = validator("query-tree")
    d = fixture(name)
    assert d["contract_version"] == VERSION and d["cases"]
    bad = []
    for c in d["cases"]:
        for k in ("tree", "tree_logic"):
            if c.get(k):
                bad += [f"{c['id']}.{k} {e}" for e in errors(v, {**c[k], "contract_version": VERSION})]
        ho = c.get("host_outputs")   # L71 : traductions de l'hôte, non exigées du cœur
        assert ho is None or ho["status"] in ("complete", "partial")
    assert not bad, "\n".join(bad)


def test_expected_counts_are_carried_by_fixtures():
    for name in ("free-sentences.automaint.json", "guided-trees.automaint.json"):
        for c in fixture(name)["cases"]:
            if c["expected_by_test"] is not None:
                assert c["counts"]["distinct_first_column"] == c["expected_by_test"], c["id"]
    t = {c["review_case"] for c in fixture("free-sentences.automaint.json")["cases"] if c["review_case"]}
    assert {f"T{i}" for i in range(1, 22)} <= t, f"cas de revue absents : {sorted({f'T{i}' for i in range(1, 22)} - t)}"


@pytest.mark.parametrize("ex", sorted(p.name for p in (CONTRACTS / "examples").glob("config.*.json")))
def test_config_examples_conform(ex):
    assert errors(validator("config"), json.loads((CONTRACTS / "examples" / ex).read_text(encoding="utf-8"))) == []


def test_event_examples_conform_and_cover_every_type():
    v = validator("events")
    evs = json.loads((CONTRACTS / "examples" / "events.examples.json").read_text(encoding="utf-8"))
    for e in evs:
        assert errors(v, e) == [], e["type"]
    assert {e["type"] for e in evs} == set(schema("events")["properties"]["type"]["enum"])


BAD = [
    ("config", {"contract_version": VERSION, "read_only": False}),                                         # écriture interdite en v1
    ("config", {"contract_version": VERSION, "providers": {"executor": "x", "secret": "s"}}),               # aucun secret
    ("config", {"contract_version": VERSION, "theme": {"tokens": {"--qgi-a": "red;}</style>"}}}),          # injection CSS
    ("config", {"contract_version": VERSION, "theme": {"tokens": {"--ink": "red"}}}),                      # variables publiques seulement
    ("config", {"contract_version": VERSION, "live": {"delay_ms": 20}}),
    ("events", {"contract_version": VERSION, "type": "qgi-error", "detail": {"code": "timeout", "message": "x", "token": "s"}}),
    ("events", {"contract_version": VERSION, "type": "qgi-results", "detail": {"run_id": "r", "columns": [], "row_count": 1,
                                                                              "truncated": False, "rows": [{}]}}),  # pas de lignes
    ("query-tree", {"root": {"var": "m"}}),                                                                # contract_version requis
    ("query-tree", {"contract_version": VERSION, "root": {"var": "?m"}}),
    ("query-tree", {"contract_version": VERSION, "root": {"var": "m"}, "unknown": 1}),
    ("query-tree", {"contract_version": VERSION, "root": {"var": "m"}, "logic": {"m": {"type": "group", "items": [
        {"type": "related", "path": [{"property_iri": AM + "p"}] * 4}]}}}),                              # chemin > 3
    ("query-tree", {"contract_version": VERSION, "root": {"var": "m"}, "logic": {"m": {"type": "group", "items": [
        {"type": "filter", "filter": {"var": "_", "kind": "equals", "value": "x" * 201}}]}}}),            # valeur > 200
    ("query-tree", {"contract_version": VERSION, "root": {"var": "m"}, "logic": {"m": {"type": "filter",
        "filter": {"var": "_", "kind": "equals", "value": "x"}}}}),                                        # racine = groupe
    ("query-tree", {"contract_version": VERSION, "root": {"var": "m", "class_iri": "a b"}}),               # IRI invalide
]


@pytest.mark.parametrize("name,doc", BAD, ids=[f"{n}-{i}" for i, (n, _) in enumerate(BAD)])
def test_contracts_reject_unsafe_or_invalid_documents(name, doc):
    assert errors(validator(name), doc), f"{name} aurait dû refuser {doc}"


# ---- fixtures à jour et déterministes ----------------------------------------------------------------------------------------

def test_fixtures_are_up_to_date_with_reference_implementation():
    files = export_fixtures.build_all()
    stale = [n for n, obj in files.items() if not (FIXTURES / n).exists()
             or (FIXTURES / n).read_text(encoding="utf-8") != export_fixtures.dumps(obj)]
    assert not stale, f"fixtures périmées : {stale} — relancer python3 qgi/tools/export_fixtures.py puis relire le diff"
    assert sorted(p.name for p in FIXTURES.glob("*.json")) == sorted(files), "fichier de fixture orphelin"


def test_fixtures_are_deterministic_across_hash_seeds():
    env = {**os.environ, "PYTHONHASHSEED": "7"}
    r = subprocess.run([sys.executable, str(QGI / "tools" / "export_fixtures.py"), "--check"], cwd=ROOT, env=env,
                       capture_output=True, text=True, timeout=600)
    assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-2000:]


# ---- squelette du monorepo -------------------------------------------------------------------------------------------------

def test_monorepo_skeleton_has_no_functional_code_and_no_license():
    pkg = json.loads((QGI / "package.json").read_text(encoding="utf-8"))
    assert pkg["private"] is True and sorted(pkg["workspaces"]) == ["packages/core", "packages/qgi", "packages/server", "packages/ui"]
    for p in ("core", "ui", "server"):
        d = QGI / "packages" / p
        assert (d / "README.md").exists() and (d / "package.json").exists()
        if p in ("core", "ui"):  # le coeur est livré par L72 (D-L72-01), le composant <qgi-view> par L83
            continue
        code = [f for f in d.rglob("*") if f.suffix in (".ts", ".tsx", ".js", ".mjs", ".py") and not {"node_modules", "dist", "build-test"} & set(f.parts)]
        assert not code, f"code fonctionnel interdit en L70 : {code}"
    assert not [f for f in QGI.rglob("*") if f.name.upper().startswith(("LICENSE", "LICENCE", "COPYING")) and not {"node_modules", "dist", "build-test"} & set(f.parts)], "licence non choisie (D-L70-01)"


# ---- docs/qgi : parité fr / en, chemins, rien de sensible ---------------------------------------------------------------------

DOC_FILES = sorted(DOCS.glob("*.md")) + [QGI / "README.md", QGI / "README.en.md"]


def _pairs():
    docs = [p for p in sorted(DOCS.glob("*.md")) if not p.name.endswith(".en.md")] + [QGI / "README.md"]
    return [(p, p.with_name(p.name[:-3] + ".en.md")) for p in docs]


def test_qgi_docs_exist():
    names = {p.name for p in DOCS.glob("*.md")}
    assert {"ARCHITECTURE.md", "ARCHITECTURE.en.md", "COUPLAGE.md", "COUPLAGE.en.md"} <= names


@pytest.mark.parametrize("fr,en", _pairs(), ids=[p.name for p, _ in _pairs()])
def test_qgi_docs_bilingual_parity(fr, en):
    assert en.exists(), en.name
    hf, he = tdd.headings(fr.read_text(encoding="utf-8")), tdd.headings(en.read_text(encoding="utf-8"))
    assert [(lvl, a) for lvl, _, a in hf] == [(lvl, a) for lvl, _, a in he]
    assert not [t for lvl, t, a in hf if lvl <= 2 and a is None], "titres de niveau 1-2 sans ancre"
    fm, em = fr.read_text(encoding="utf-8"), en.read_text(encoding="utf-8")
    assert fm.count("```mermaid") == em.count("```mermaid") and fm.count("\n|") == em.count("\n|"), "schémas ou tableaux différents"


@pytest.mark.parametrize("path", DOC_FILES, ids=lambda p: p.name)
def test_qgi_docs_cited_paths_exist(path):
    bad = []
    for n, raw in tdd.spans(path):
        cit = tdd.as_citation(raw)
        if cit is None and raw.startswith("qgi/") and not any(c in raw for c in " <>*…{}|$\\"):
            cit = (raw.partition("::")[0], raw.partition("::")[2] or None)
        if cit is None:
            continue
        rel, sym = cit
        target = ROOT / rel.rstrip("/")
        if not target.exists():
            bad.append(f"{path.name}:{n} chemin inexistant : {rel}")
        elif sym and target.is_file() and not tdd.has_symbol(target, sym):
            bad.append(f"{path.name}:{n} symbole introuvable : {rel}::{sym}")
    assert not bad, "\n".join(bad)


@pytest.mark.parametrize("path", DOC_FILES + sorted(CONTRACTS.rglob("*.*")), ids=lambda p: p.name)
def test_nothing_sensitive(path):
    text = path.read_text(encoding="utf-8")
    assert not re.search(r"journal/securite/[\w.-]+", text)
    assert not tdd.SECRET.search(text)


@pytest.mark.parametrize("path", DOC_FILES, ids=lambda p: p.name)
def test_qgi_docs_internal_links(path):
    bad = []
    for n, line in tdd.prose(path.read_text(encoding="utf-8")):
        for m in tdd.LINK.finditer(line):
            href = m.group(1)
            if re.match(r"^[a-z][a-z0-9+.-]*:", href, re.I):
                continue
            file_part, _, frag = href.partition("#")
            target = (path.parent / file_part).resolve() if file_part else path
            if not target.exists():
                bad.append(f"{path.name}:{n} lien cassé : {href}")
            elif frag and target.suffix == ".md" and frag not in tdd.anchors_of(target):
                bad.append(f"{path.name}:{n} fragment inconnu : {href}")
            elif path.name.endswith(".en.md") and target.suffix == ".md" and not target.name.endswith(".en.md") and target.parent.name in ("qgi", "dev"):
                bad.append(f"{path.name}:{n} lien vers la page française : {href}")
    assert not bad, "\n".join(bad)
