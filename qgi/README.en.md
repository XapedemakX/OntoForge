# QGI: contracts and shared test set {#qgi}

QGI (query graph interface, working name confirmed on 19 Dec, D-L70-01; availability to be checked before release) is OntoForge's "Queries" view, being extracted into a standalone component. L70 delivered the framing, L71 the vocabulary-driven reference and the contracts for predefined queries and endpoints, L72 the TypeScript core (`qgi/packages/core`, see `qgi/packages/core/README.en.md`), L74 predefined queries and named endpoints in OntoForge (reference host), L75 individuals loaded on demand (contracts 0.3.0). L83 and L84 the `<qgi-view>` web component (`qgi/packages/ui`, contract 0.4.0: the endpoint policy comes from the host). The server, the 100 % browser mode and the opening up are still to come (status: `docs/qgi/ARCHITECTURE.en.md`, "Progress status" section). The reference implementation remains OntoForge's Python code (`backend/ontoforge/queries/`).

Architecture: `docs/qgi/ARCHITECTURE.en.md`. Coupling inventory: `docs/qgi/COUPLAGE.en.md`. Plan: `lots/L70.md` (revised in L71); work package L71: `lots/L71.md`.

## Contents {#contenu}

| Path | Role |
|---|---|
| `qgi/contracts/query-tree.schema.json` | query tree (root, steps, filters, AND / OR / NOT, linked conditions, bounds) |
| `qgi/contracts/vocabulary.schema.json` | vocabulary supplied by the host (entities, labels, values, precomputed navigation, individuals of a class loaded on demand, L75) |
| `qgi/contracts/config.schema.json` | component configuration (modes, live, limits, outputs, host outputs, predefined queries, endpoints, languages, theme, providers) |
| `qgi/contracts/analysis.schema.json` | result of a free-sentence analysis (tokens, UTF-16 positions, coded notes, `individual_requests` and `individual_choices` since L75) |
| `qgi/contracts/predefined-queries.schema.json` | predefined queries (tree or SPARQL, typed parameters, binding by the core) |
| `qgi/contracts/constants.json` | shared constants (typos, French / English stop words, disjunction, negation words (L96), L69 bounds, analysis bounds) |
| `qgi/contracts/events.schema.json` | events emitted by the component (including `qgi-individuals-loaded` and `qgi-individual-ambiguous`, L75) |
| `qgi/contracts/adapters.md` | adapter interfaces (described in TypeScript) |
| `qgi/contracts/host-proxy.en.md` | L74: HTTP contract of the host execution proxy (routes, guarantees, error codes) |
| `qgi/contracts/examples/` | valid examples (configurations, endpoints, one event of each type, predefined queries on automaint, OntoForge instance configuration `ontoforge-instance.automaint.yaml`, L74) |
| `qgi/fixtures/` | shared test set (golden), generated |
| `qgi/tools/export_fixtures.py` | deterministic regeneration of the fixtures |
| `qgi/packages/` | monorepo: `core` (TypeScript core, L72, 310 tests), `ui` (`<qgi-view>` web component, L83 and L84, 108 tests, see `qgi/packages/ui/README.en.md`); `server` still empty |
| `qgi/tools/compare_ts_py.mjs`, `qgi/tools/py_ref.py`, `qgi/tools/check_ts_sparql.py`, `qgi/tools/secu_l75_ts.mjs` | L72: comparison of the TypeScript core with the Python reference, execution of the SPARQL produced by the core; L75: the core on hostile individuals (security review) |

Every document carries `contract_version` (`0.4.0` since L84, the value of `qgi/contracts/constants.json`; `0.3.0` in L75; `0.2.0` in L71; `0.1.0` in L70). The examples of `qgi/contracts/examples/` written as `0.2.0` remain valid (same major, L75 only adds optional fields). Versioning rule: `docs/qgi/ARCHITECTURE.en.md`, "Versions" section.

## Fixtures {#fixtures}

| File | Contents |
|---|---|
| `vocabulary.automaint.json` | vocabulary of the automaint example in the `vocabulary.schema.json` format |
| `free-sentences.automaint.json` | free sentences in French and English (T1 to T21 of the L68 SPARQL review, sentences from the L65 to L68 acceptance runs, L67 sentences) |
| `guided-trees.automaint.json` | L69 guided-sentence trees (AND / OR / NOT, linked conditions) |
| `predefined-queries.automaint.json` | L72: 29 reference bindings of the example predefined queries (SPARQL or error with path, counts) and 2 load checks |
| `individuals.automaint.json` | L75: 27 cases of individuals loaded on demand (resolution, fallback, ambiguity, threshold, hostile labels and IRIs): supplied individual sets, `picks`, `individual_requests`, `individual_choices`, tree, SPARQL with `VALUES`, counts |
| `manifest.json` | number of cases per file, generator, meaning of `partial` |

A case holds: the text and label language (free sentences), the analysis (`analysis.schema.json` shape: tokens with positions in code points `start` / `end` and in UTF-16 units `start_utf16` / `end_utf16`, role and use, unrecognised terms, notes `{code, params, text}`), the expected tree (`tree`; `tree_logic` when the bar rebuilds an OR), the expected SPARQL, the counts on automaint (`counts.rows`, `counts.distinct_first_column`, sorted values of the first column) and `host_outputs`: outputs of the OntoForge host, **not required from the core** (`translations` per target `neo4j`, `curiosity`: Cypher, Query API pseudo-code, notes; `status`: `complete` or `partial`, Curiosity translation partial or missing, TO BE VERIFIED; `null` when the sentence gives no tree). `free-sentences` also carries `default_free_query`, the default free SPARQL query (first class of the vocabulary, otherwise a neutral query). `expected_by_test` repeats the count asserted by the originating test.

Counts: generated `SELECT` run on the local triplestore (Oxigraph) loaded with `samples/automaint/automaint-demo-data.ttl`, no inference, limit 5000.

Regenerate, from the repository root:

```bash
python3 qgi/tools/export_fixtures.py          # writes qgi/fixtures/
python3 qgi/tools/export_fixtures.py --check  # exit code 1 when stale
```

`backend/tests/test_l70_qgi.py` fails when a fixture is stale, when two hash seeds give different outputs, or when a count differs from the originating test. An intended change of the reference behaviour therefore takes two steps: change the code and its tests, then regenerate and review the fixture diff in the same commit.

## Use by the TypeScript core {#consommation}

The TypeScript core (`qgi/packages/core`, L72) replays these files in `qgi/packages/core/test/conformance.test.ts` (`npm test` from `qgi/`):

1. Load `vocabulary.automaint.json` as the vocabulary (no server).
2. For each `free-sentences` case: `parse(text, {lang})` must give the same tokens (positions, roles), the same `unmatched`, a tree equal to `tree` (JSON equality after applying the schema defaults) and `toSparql(tree)` equal to `sparql` **character for character**. Notes are compared by code, not by text (localised text, likely to change).
3. For each `guided-trees` case: `validate(tree)` passes and `toSparql(tree)` equals `sparql`.
4. Counts: replayed only by a real executor; L72 runs the SPARQL produced by the core through the reference (`qgi/tools/check_ts_sparql.py`, test `qgi/packages/core/test/execution.test.ts`).
5. `host_outputs` (Cypher, Curiosity): never compared with the core; they are the reference of OntoForge's `translate` adapter (Jerem's decision of 2026-12-15).
6. Notes: compare `code` and `params`; `text` is the French text derived from the code.
7. Positions: compare `start_utf16` / `end_utf16` (JavaScript strings).

Individuals (L75): for each `individuals` case, `vocab.withIndividuals(case.individuals)` then `parse(text, {lang, picks})` must give back the case's analysis, `individual_requests`, `individual_choices`, tree, AND / OR tree and SPARQL (`VALUES`), replayed by the same `conformance.test.ts`.

Proof in Python: `backend/tests/test_l71_vocabulary_reference.py` replays the 78 sentences and 17 trees on `vocabulary.automaint.json` alone. The order of vocabulary lists matters when it breaks a tie (first domain of a property, first type of an individual): keep the file order.

Format differences with L70 (L71 regeneration): `contract_version` 0.2.0; tokens with `start_utf16` / `end_utf16` (equal to `start` / `end` on the 73 sentences, no character outside the basic multilingual plane forms a token there); notes as objects, same text; `translations` and `status` moved under `host_outputs` (3 sentences without a tree: `host_outputs` null instead of `status: partial`); `default_free_query` added; vocabulary enriched with `effective_domain`, `effective_range`, `attribute_kinds`, `datatypes`, no other change. Everything else is identical character for character.

Format differences with L71 (L75 regeneration): `contract_version` 0.3.0; `individuals.automaint.json` file added (22 cases); the existing fixtures carry the new version; only the filters of `free-sentences` gain the default value `"as_values": false`, with no change to the SPARQL.
