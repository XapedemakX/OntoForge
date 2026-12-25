# QGI: coupling inventory with OntoForge {#couplage}

This document lists, file by file, what the current query code borrows from OntoForge, and what must be done with it to extract the QGI component ([ARCHITECTURE.en.md](ARCHITECTURE.en.md)). Initial survey on `main` after L69, by reading imports and calls (`grep` on imports, reading the cited files); completed on 2026-12-20 (L82) for the files added by L74 to L77 (predefined queries, named endpoints, individuals, collapsible columns, Guess-it). No file has been moved out of OntoForge yet: progress is in [ARCHITECTURE.en.md](ARCHITECTURE.en.md#avancement).

Action legend: **cut** (the dependency disappears from the component), **adapter** (abstracted behind an interface of `qgi/contracts/adapters.md`, OntoForge supplies the implementation), **host** (the function stays in OntoForge, outside the component). Effort: S (under a day), M (a few days), L (a week or more); estimates TO BE CONFIRMED.

> **L99**: the coupling is cut at build time. Four OntoForge modules (`lib/http.ts`, `api.ts`, `shell/sidePref.ts`, `krakie/assets.ts`) are replaced by those of `qgi/packages/ui/src/host/`; the rest of the screen is embedded as is. The inventory below predates this.

## Overview {#vue}

```mermaid
flowchart LR
  subgraph Q[Query code]
    QB[queries/search, builder, nl, options]
    QT[queries/translate, competency]
    QE[queries/endpoint, saved, sparql_lock]
    QA[api/queries.py]
    QF[screens/queries/*, lib/vocab*, lib/sparqlComplete]
  end
  subgraph O[OntoForge]
    OM[core: OntoModel, ShapesModel, PGModel, names]
    AN[analysis engine: run_analysis]
    PR[projects, fsutil, krk]
    ST[settings, endpoints, netguard]
    LS[local triplestore]
    AS[assistant, Krakie]
    SE[auth, collab, ratelimit, localize]
    UI[kit, ui, i18n, shell, design]
  end
  QB --> OM
  QT --> OM
  QT --> AN
  QE --> PR
  QE --> ST
  QA --> PR
  QA --> LS
  QA --> AS
  QA --> SE
  QF --> UI
  QF --> AS
  LS -.depends on.-> QE
  AS -.depends on.-> QB
  PR -.depends on.-> QE
```

Dotted arrows are **reverse dependencies**: OntoForge code outside the query code imports the `queries` package. They set the extraction order (the component must expose these functions before OntoForge can consume them from a package).

## Server: queries package {#serveur-queries}

| File | Borrowed from OntoForge | Action | Effort |
|---|---|---|---|
| `backend/ontoforge/queries/search.py` | L71: none any more; reads `queries.vocabulary.Vocabulary`, `queries.guided`, `queries.paths`, `queries.constants`, `core.iris`, `core.names.to_ascii` | done in L71 (dependency test `backend/tests/test_l71_vocabulary_reference.py`); `to_ascii` to be ported as is | done |
| `backend/ontoforge/queries/builder.py` | `core.onto_model` (classes, properties, domains, ranges, `ancestors`), `core.shapes_model` (`sh:class`), `core.pg_model.PGModel` (only in `build_all`) | L71: the tree and SPARQL rendering live in `backend/ontoforge/queries/guided.py` (pure); `Suggester` stays on the host side and feeds `backend/ontoforge/queries/vocabulary_export.py::vocabulary_from_project` | done |
| `backend/ontoforge/queries/nl.py` | `assistant.untrusted.fence`, `assistant.service._ask_json`, `assistant.providers.LLMError` (late import), `core.onto_model`, `core.shapes_model` | host: remains OntoForge's implementation of the `Assistant` adapter; `_shortest`, `_Graph`, `_name_prop` moved in L71 to `backend/ontoforge/queries/paths.py` (pure) | M |
| `backend/ontoforge/queries/options.py` | `core.onto_model`, `core.shapes_model`, `core.pg_model` (enumerations) | host: feeds the vocabulary `values` | S |
| `backend/ontoforge/queries/translate.py` | `core.onto_model`, `core.pg_model` (node types, edge types, `source` fields), `targets.graphql` (`camel`, `pascal`, `relation_fields`…), rdflib (algebra, paths) | host, outside the component (Jerem's decision of 2026-12-15): `translate` adapter on OntoForge's server side, from the tree or the SPARQL; never ported | none |
| `backend/ontoforge/queries/competency.py` | `core.pg_model`, `translate` | host | S |
| `backend/ontoforge/queries/endpoint.py` | `netguard` (outgoing address filter), `settings.models.EndpointConfig` (saved endpoint, encrypted secret) | host: server implementation of the `Executor`; safeguards (`query_form`, `force_limit`, `HARD_LIMIT`) stay server side whatever the host | S |
| `backend/ontoforge/queries/saved.py` | `projects.store` (project folder), `fsutil` (atomic write), `builder.GuidedQuery` | `QueryStore` adapter; the project's `queries.json` file remains OntoForge's storage | S |
| `backend/ontoforge/queries/instance_config.py`, `backend/ontoforge/queries/named_endpoints.py` | L74: `netguard` (SSRF), `localstore.runner` (the project's triplestore, for the `host` endpoint), PyYAML; `ONTOFORGE_*` environment variables | host: instance configuration and execution of named endpoints specific to OntoForge; the HTTP contract is `qgi/contracts/host-proxy.en.md` | S |
| `backend/ontoforge/queries/individuals.py`, `backend/ontoforge/queries/individuals_load.py` | L75: `queries.vocabulary`, `queries.endpoint` (`QueryResult`, `EndpointError`); loading goes through the same executors as `/query/run` | Python reference of the resolution; loading: `VocabularyProvider.individuals` adapter on the host side | S |
| `backend/ontoforge/queries/akinator.py`, `backend/ontoforge/queries/akinator_load.py` | L77: `akinator.py` is pure (no OntoForge import); `akinator_load.py`: `core.iris`, `queries.individuals`, `endpoint`, `guided`, `vocabulary` | host for now, outside QGI; choice logic portable to TypeScript if Jerem decides so | none |
| `backend/ontoforge/queries/sparql_lock.py` | no import, but a lock shared by the whole process (L53, DF-B17) and checked over all of `backend/ontoforge` by test B17 | host: stays in OntoForge; a separate `qgi-server` would have its own lock | S |

## Server: routes and reverse dependencies {#serveur-routes}

| File | Borrowing or dependency | Action | Effort |
|---|---|---|---|
| `backend/ontoforge/api/queries.py` | `load_project`, `check_target`, `dump` (`api/_common.py`); `api.analysis.run_analysis` (PGModel per target); `settings.store` (default label language, endpoints); `localize` (`tr_deep`, `ui_lang`); `localstore.runner` and `localstore.store`; workshop glossary (`p.workshop.glossary`, option `glossary=true`); `assistant.providers.get_provider` | host: these routes become OntoForge's implementation of the adapters; the workshop glossary stays OntoForge-specific | M |
| `backend/ontoforge/api/analysis.py` | routes `/queries/translate` and `/queries/competency` (outside `api/queries.py`) | host, grouped behind `Translator` | S |
| `backend/ontoforge/collab/routes.py` | read or write permission per route (`/queries/saved` writes "queries") | host: permissions are not the component's business | S |
| `backend/ontoforge/ratelimit.py` | categories `search` (`/query/search/*`), `heavy` (`/query/run`, `/queries/translate`, `/query/values`, `/query/options`, `/query/predefined/{id}/run`, `/query/individuals`, `/query/akinator/step`), `assistant` (`/query/nl`) | host; a new "SPARQL from the core" execution route must go into `search` or `heavy` | S |
| `backend/ontoforge/localstore/runner.py` | **reverse**: imports `queries.endpoint` (`QueryResult`, `EndpointError`, `HARD_LIMIT`) and `queries.sparql_lock` | keep in mind: the `QueryResult` type becomes the contract's `RunResult`; OntoForge keeps importing from its Python package | S |
| `backend/ontoforge/assistant/agent.py` | **reverse**: `_guided` calls `nl.interpret` and `builder.build_all` | host: Krakie stays a client of the service, not of the component | S |
| `backend/ontoforge/projects/krk.py` | **reverse**: `queries.json` annex and validation through `SavedQuery` | host; a change in tree shape must remain readable by existing `.krk` files (L69 backward compatibility) | S |
| `backend/ontoforge/api/settings.py` | **reverse**: test of a saved endpoint through `queries.endpoint` | host | S |

## Screen: Queries view {#ecran}

| File | Borrowed from OntoForge | Action | Effort |
|---|---|---|---|
| `frontend/src/screens/queries/index.tsx` | `ScreenProps` (`p.id`, `p.onto.meta`, `p.updated_at`, `target`); `settings/activeEndpoint`; `useAssistantContext`; `shell/sidePref::useMobile`; `Fold` (screen preferences); `localStorage` key `ontoforge.pending-query.<pid>` and `ontoforge:open-query` event sent by `frontend/src/assistant-global/run.ts`; default free SPARQL query written for the example (`:Vehicle`); `data-tour` attributes of the guided tour | cut (`ScreenProps`, `Fold`, `data-tour`, hard-coded example); adapter (active endpoint → `Executor`); host (assistant, guided tour, opening a query: will go through a public `open(tree | sparql)` method of the element) | M |
| `frontend/src/screens/queries/SearchBar.tsx` | `kit` (`Button`, `Icon`, `Krakie`), `i18n`, `ui::CodeEditor`, `lib/vocabApi`, `lib/VocabCombo`, `lib/vocabComplete`; loading the demo data (`qapi.storeLoad`, `sample: 'demo'`) | cut `Krakie` (OntoForge's mascot); host: "load demo" becomes the `qgi-open-request` event (`what: demo-data`) | M |
| `frontend/src/screens/queries/Builder.tsx` | `kit`, `i18n`, `lib/vocabComplete` (`fold`, `rank`), `qapi.suggest`, `qapi.options`, `qapi.values`; L76: top-level AND / OR, collapsible "Columns, sort and limit" area (`colsPref.ts`, `localStorage`) | `VocabularyProvider` adapter (`navigation`, `values`); `colsPref.ts`: display preference, to be taken over by the component (injectable storage) | M |
| `frontend/src/screens/queries/Predefined.tsx`, `predefined.ts` | L74: `kit` (`Button`, `Icon`), `i18n`, `qapi` (`/query/predefined*` routes), `Results` | the component will read the list and the form from the core's `PredefinedRegistry`; execution goes through the host proxy | M |
| `frontend/src/screens/queries/akinator/` | L77: `kit` including `Krakie`, `krakie/Krakie`, `shell/sidePref::useMobile`, `lib/http`, `api::ApiError`, `i18n` (`ak.*` keys) | host: OntoForge tab, flag `ONTOFORGE_AKINATOR` (on by default since L85), outside QGI until the decision is made | none |
| `frontend/src/screens/queries/logic.ts`, `model.ts` | none (pure functions, types from `qapi.ts`) | move to the core as is; `model.ts` duplicates `lower_logic` (`isFlat`): keep a single version | S |
| `frontend/src/screens/queries/qapi.ts` | `lib/http::request` (which goes through `AuthGate`'s global `fetch`: CSRF token, `If-Match`), `api::ApiError`; routes `/api/projects/{pid}/…`, `/settings/endpoints`; `/store/*` of the local triplestore | adapter: becomes OntoForge's HTTP implementation of the adapters; the component no longer knows any route | M |
| `frontend/src/screens/queries/Results.tsx` | `cytoscape`, `kit`, `i18n` (`tr`), `useMobile`, `ui::download` | cut `useMobile` (media query inside the component); cytoscape not carried over: `<qgi-view>` draws its own bounded SVG (L84) | S |
| `frontend/src/screens/queries/CodePanel.tsx`, `FreeSparql.tsx` | `ui::CodeEditor`, `copy`, `useToast`, `ErrorView`, `Tabs`; `api.translate` (general client) | `Translator` adapter; a CodeMirror editor of the component's own | M |
| `frontend/src/screens/queries/Library.tsx` | `ui::useLoad`, `useToast`, `qapi.saved`, `qapi.competency` | `QueryStore` adapter; competency questions: `library.competency` option | S |
| `frontend/src/screens/queries/LocalStorePanel.tsx`, `localStore.ts` | management of the project's local triplestore (`/store/stats`, `/store/load`, `/store/validate`, inference) | host: outside the component | S |
| `frontend/src/screens/queries/TempEndpoint.tsx`, `tempEndpoint.ts` | temporary endpoint with a **secret typed into the page** (kept in memory, sent to the server on each call) | host: contrary to the "no secret in the component" rule; stays an OntoForge feature, outside `<qgi-view>` | S |
| `frontend/src/screens/queries/queries.css` | about thirty OntoForge design tokens (`--accent`, `--s3`, `--panel`, `--lost`, `--review`…, `frontend/src/design/tokens.css`) | theme adapter: `--qgi-*` variables with defaults; OntoForge maps them to its tokens | M |
| `frontend/src/screens/queries/ClassChip.tsx`, `classIcon.ts` | `kit::Icon` (Font Awesome, global font) | cut: embedded SVG icons (a font set on the document does not cross the Shadow DOM) | S |

## Screen: shared libraries {#ecran-lib}

| File | Borrowing or dependency | Action | Effort |
|---|---|---|---|
| `frontend/src/lib/vocabComplete.ts` | no import; **also used by** `assistant-global/AssistantDock.tsx` (`loadAssistVocab`, `saveAssistVocab`); reimplements the server's `fold`, `osa`, `STOP`, `tolerance` with differences (`osa` cap 2 vs 3, different stop-word lists) | moves to the core; OntoForge imports it from the package (single source); differences resolved through the fixtures | M |
| `frontend/src/lib/VocabCombo.tsx`, `vocabCombo.css` | `i18n::useT`; **also used by** the global assistant (`AssistantDock.tsx`, input with glossary) | moves to `qgi-ui`; OntoForge's assistant imports it from the package | M |
| `frontend/src/lib/vocabApi.ts` | `lib/http::request`, `api::ApiError`; route `/query/search/vocab`; **also used by** `AssistantDock.tsx` | `VocabularyProvider` adapter (OntoForge implementation) | S |
| `frontend/src/lib/sparqlComplete.ts` | none; **its `SparqlOption` type is imported by** `frontend/src/CodeEditor.tsx` and `frontend/src/ui.tsx` | moves to the core; the type becomes a package export | S |
| `frontend/src/CodeEditor.tsx` | OntoForge's general editor (Turtle, JSON, YAML, Cypher, SPARQL), theme bound to OntoForge variables | cut: the component ships a reduced editor (SPARQL, read-only Cypher); OntoForge keeps its own | M |
| `frontend/src/i18n/fr.json`, `en.json` | 255 `q.*` keys and 43 `qs.*` keys; global `useT` and `tr` functions; parity checked by the screen tests | `I18n` adapter; keys renamed `qgi.*`; fr and en catalogues shipped with the component | M |

## Existing tests {#tests}

| File | Link | Action |
|---|---|---|
| `backend/tests/test_l65_search.py` to `backend/tests/test_l69_guided_logic.py`, `backend/tests/test_query_builder.py`, `backend/tests/test_translate.py` | Python reference | stay; sources of the fixtures (`qgi/tools/export_fixtures.py`) |
| `frontend/tests/l65_search.test.mjs`, `l67_search_fixes.test.mjs`, `l68_search_or.test.mjs`, `l69_guided_logic.test.mjs` | import modules from `screens/queries` and `lib/` | follow the modules into the package; then replay the fixtures |
| `tools/recette/l65_recherche.mjs` to `tools/recette/l69_phrase_guidee_logique.mjs` | Playwright acceptance runs on the OntoForge screen | stay: they will prove that the screen mounted with `<qgi-view>` does not regress |

## Licences of embedded dependencies {#licences}

Taken from the `license` fields of `frontend/node_modules/*/package.json` and from the metadata of the installed Python packages (versions from `frontend/package.json` and `backend/constraints.txt`). Compatibility seen for a component published under MIT, Apache-2.0 or AGPL-3.0; legal advice TO BE CONFIRMED before publication.

| Dependency | Version | Licence | Layer | MIT | Apache-2.0 | AGPL-3.0 | Note |
|---|---|---|---|---|---|---|---|
| react, react-dom, scheduler | 18.3.1, 18.3.1, 0.23.2 | MIT | ui | yes | yes | yes | copyright notice to be carried in the package |
| @codemirror/view, state, commands, language, autocomplete, lint, legacy-modes | 6.x | MIT | ui | yes | yes | yes | |
| @lezer/highlight, @lezer/common, @lezer/lr, style-mod, w3c-keyname, crelt | 1.x to 4.x | MIT | ui | yes | yes | yes | CodeMirror transitives |
| cytoscape | 3.30.2 | MIT | ui | yes | yes | yes | |
| @fortawesome/fontawesome-free | 7.3.1 | CC-BY-4.0 (icons), OFL-1.1 (fonts), MIT (code) | ui today | yes with attribution | yes with attribution | yes with attribution | not to be embedded: the component's own SVG icons |
| @fontsource/ibm-plex-sans, ibm-plex-mono | 5.3.0 | OFL-1.1 | host | n/a | n/a | n/a | host fonts, not embedded (the component inherits the page font) |
| i18n library | none | n/a | ui | n/a | n/a | n/a | in-house i18n (`frontend/src/i18n/index.tsx`) |
| oxigraph (WASM, browser mode) | TO BE VERIFIED | MIT OR Apache-2.0 (TO BE VERIFIED) | demo | yes | yes | yes | package and version to be confirmed |
| rdflib | 7.1.1 | BSD-3-Clause | server | yes | yes | yes | |
| pyparsing | 3.3.3 | MIT | server | yes | yes | yes | rdflib transitive |
| pyoxigraph | 0.5.13 | MIT OR Apache-2.0 | server | yes | yes | yes | |
| fastapi | 0.133.0 | MIT | server | yes | yes | yes | |
| starlette | 1.3.1 | BSD-3-Clause | server | yes | yes | yes | |
| pydantic | 2.10.3 | MIT | server | yes | yes | yes | |
| httpx | 0.28.1 | BSD-3-Clause | server | yes | yes | yes | |
| uvicorn | 0.32.1 | BSD-3-Clause | server | yes | yes | yes | |
| jsonschema | 4.26.0 (`dev` extra, L71) | MIT | tests | yes | yes | yes | declared development dependency |

All embedded dependencies are permissive: none imposes its licence on the component. The choice between MIT, Apache-2.0 (explicit patent clause) and AGPL-3.0 (obligation to publish modifications of an online service) remains open (D-L70-01). OntoForge-specific elements not to embed: the Krakie mascot (`kit::Krakie`), the design tokens, the guide texts.

## Pre-publication checklist {#avant-ouverture}

- [ ] No customer name and no sensitive data in the code, contracts, fixtures and screenshots: automaint example only (`backend/tests/test_l70_qgi.py::test_vocabulary_fixture_conforms` checks the fixtures' namespace).
- [ ] No image, icon or piece of code taken from another product; SVG icons drawn for the component or under a compatible licence with attribution.
- [ ] No secret: scan for secret patterns over the whole published history, not just the latest state.
- [ ] Clean git history: repository created from an export of the subfolder, without OntoForge's history (journals, reviews, screenshots).
- [ ] Dedicated repository and accounts (organisation, package managers); npm and PyPI names reserved after a collision check (D-L70-01).
- [ ] Licence chosen by Jerem, licence file and headers added only at that time; dependency notices (`THIRD_PARTY_NOTICES`) generated.
- [ ] Contribution (`CONTRIBUTING.md`) and security (`SECURITY.md`: reporting channel, timelines) policies to be written.
- [ ] Trademark: check the chosen name (close to QGIS, the free mapping software) against trademark registers and public repositories before any communication.
- [ ] Public documentation reviewed by the documentation agent and the humaniser; no reference to an internal journal.

The current OntoForge repository does not change licence.

## Proposed extraction order {#ordre}

| Step | Content | Why at this rank | Effort |
|---|---|---|---|
| 1 | Python reference fed by the JSON vocabulary: `search.parse` and `guided.to_sparql` read `vocabulary.schema.json` instead of `OntoModel`; fixtures identical except added fields | **done in L71**; L70 risk 2 lifted on the 73 sentences and 17 trees | M |
| 2 | Stable note codes, token positions in UTF-16 units, shared constants, contracts for predefined queries and endpoints | **done in L71**; contract 0.2.0, then 0.3.0 in L75 and 0.4.0 in L84 (endpoint policy provided by the host) | S |
| 3 | `qgi-core`: pure front-end modules (`logic.ts`, `model.ts`, `vocabComplete.ts`, `sparqlComplete.ts`) moved into the package and imported by OntoForge; a single `osa` / `STOP` read from `qgi/contracts/constants.json` | a single source from the first move; reverse dependencies of the assistant resolved | M; **not done**: the core exists (step 4) but the screen keeps its copies (`frontend/src/lib/vocabComplete.ts`), not done by L83 (component shipped without migrating OntoForge, D-L83-01) |
| 4 | `qgi-core`: port of `tokenize`, `parse`, `logic_tree`, `validate_structure`, `to_sparql`, parameter binding; replays the fixtures character for character | core usable outside OntoForge; **done in L72** (`@qgi/core` 0.1.0; 310 tests on 21/12 after L96) | L |
| 5 | OntoForge adapters (HTTP to the existing routes); execution route for "SPARQL from the core" revalidated server side; named endpoints behind the proxy (allow-list, SSRF) | moves analysis to the core without losing any safeguard; **partial**: execution proxy and named endpoints done in L74 (`qgi/contracts/host-proxy.en.md`), the screen's analysis still goes through the server | M |
| 6 | Predefined queries in OntoForge: validated JSON / YAML loading with error paths, list and parameter form | Jerem's requirement; depends on steps 4 and 5; **done in L74** (instance configuration file, parameter list and form in the screen) | M |
| 7 | `qgi-ui`: `<qgi-view>` (Shadow DOM, `--qgi-*` theme, SVG icons, `qgi.*` i18n), mounted by OntoForge's Queries screen; L65 to L69 acceptance runs green | the current screen becomes the first client; **component shipped in L83 and completed in L84** (`qgi/packages/ui`, contract 0.4.0), mounting in OntoForge not done (D-L83-01) | L |
| 8 | Browser-only mode (WASM triplestore) and demo page, then preparation for opening (checklist above) | after the contracts stabilise; to come | M |
