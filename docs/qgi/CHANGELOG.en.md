# QGI changelog {#qgi-changelog}

Versions of the `@qgi/core` and `@qgi/ui` packages (names TO BE CONFIRMED, D-L72-01, D-L83-01) and of the contracts (`contract_version`). Version rule: [ARCHITECTURE.en.md](ARCHITECTURE.en.md#versions). OntoForge changelog: `docs/guide/CHANGELOG.en.md`.

## Packages 0.2.1 (L101, Dec 2026) {#l101}

Security (SEC-L101-01): `queryForm` splits the query the way the most permissive parsers do, which need no separator around a keyword. An escape outside strings, an unclosed string and an ambiguous IRI are refused (`invalid-query`). Contracts unchanged.

## @qgi/ui and qgi (L99, Dec 2026) {#l99}

The component is now OntoForge's Queries screen itself (D-L99-04): `frontend/src/screens/queries/embed.tsx` is embedded, and `src/host/backend.ts` answers its calls in the page. The separate interface of L83 and L84 is gone, with its acceptance runs. New installable `qgi` package: `mountQgi`, setup from a SPARQL address, guessing game, relay, `qgi init` command. Removed theme variables: `--qgi-focus` and `--qgi-role-*`.

## @qgi/core and @qgi/ui (L97, Dec 2026) {#core-l97}

`complete.ts`: `vocabItems` adds `up` (ancestors of a class), `dom` and `rng` (effective domain and range); `vocabContext(items, before)` reads the classes already written, `contextFit` rates each entry and `suggest` accepts `context`. Without `context`, the order is unchanged. `<qgi-view>`: gzip threshold of the lite and split bundles raised from 135 to 138 KiB (D-L97-02). `parse.ts`: a relation followed by a value starts from the class that carries it, never backwards from a value already written.

## @qgi/core and @qgi/ui (L96, Dec 2026) {#core-l96}

Parity with the Python reference (D-L96-01 to 03). Constants: `negation` gains "pas", "non" and "not". `parse.ts`: `negBefore` / `negBetween` find the negation, `nestNegations` puts a negated step and its criteria in a negated related condition (`related`, `negate`), `valuesByRange` reads a class / individual word by the range of the relation, `fullLabels` prefers the relation whose label is written in full. Contracts unchanged. `compare_ts_py.mjs`: new `negations` family, 0 unexpected difference. D-L84-01 confirmed: `@qgi/ui` ships the full file `dist/qgi-view.js` by default (already the case, no build change).

## @qgi/core and @qgi/ui (L95, Dec 2026) {#core-l95}

Parity with the Python reference (D-L95-01, D-L95-02): `logicTree` (`parse.ts`) keeps an `in_values` of several known individuals as ONE criterion of the variable's group (`as_values` false), instead of an OR of one-value criteria; `extendLabels` (`parse.ts`, after the analysis) gives the stop words that continue a label ("made BY") the entity's role. `@qgi/ui`: `reading.ts::readingSpans`, the sentence reading (`SearchMode.tsx`) highlights a multi-word label as one piece. Fixtures regenerated (`free-sentences`, `individuals`), `compare_ts_py.mjs`: 0 unexpected difference. Contracts unchanged (tokens and tree keep the same shape).

## @qgi/core (L89, Dec 2026) {#core-l89}

Parity with the Python reference after fixes SEC-L87-01, SEC-L87-02 and SEC-L87-04: `accentRegex` (`text.ts`) merges each run of separators into one element; `Terms.string` (`tree.ts`) writes "u" / "U" after a backslash (and the hex digits that follow) as `\u00XX`; `textFilter` and the quoted value (`parse.ts`) bound values to `MAX_LOGIC_VALUE` (`result_widened` note, "equals" refused); `nameProp` breaks distance ties by IRI order. Fixtures regenerated, `compare_ts_py.mjs`: 0 unexpected difference. Contracts unchanged (no new note code).

## @qgi/core (L88, Dec 2026) {#core-l88}

`nameProp` (`parse.ts`) and `paths._name_prop` (Python) now rank name-like attributes by the distance between the class and the attribute's declared domain (the class's own first, then inherited), no longer by label order, hence language. On a tie, the previous order. `free-sentences.automaint.json` fixtures regenerated (`brandName` instead of `displayName` for brands in French); `compare_ts_py.mjs`: 0 unexpected difference. Contracts unchanged.

## Contracts 0.4.0, @qgi/ui (L84, Dec. 2026) {#ui-l84}

Component additions and fixes from the two L83 reviews (security, findings SEC-L83-01 to 06; mobile: `journal/L83/revue-mobile.md`). The component is still on its branch, unpublished; OntoForge unchanged except the `GET …/query/qgi-config` route.

- Contracts 0.4.0 (SEC-L83-01): the endpoint policy comes from the host (`endpointPolicy` adapter, read from the executor's set); `endpoint_policy` leaves the component configuration for `$defs/endpoint_policy`; a configuration that carries it is refused (`/endpoint_policy`); the `AuthProvider` must check `ctx.origin`. `EndpointRegistry.from(…, { policy })` in the core. `GET …/query/qgi-config` no longer returns `endpoint_policy`. Fixtures regenerated (0.4.0, content unchanged).
- Core: `queryForm` refuses `SERVICE`, `SERVICE SILENT`, `FROM`, `FROM NAMED` and `\u` / `\U` escapes outside strings (SEC-L83-03); `stepsToLogic`, `sparqlHints`; `guard` check in `qgi/tools/compare_ts_py.mjs` (intended gap: `FROM`, accepted by OntoForge's local triplestore).
- Component: CodeMirror 6 SPARQL editor, results kept while typing, "Go to guided search", library (`store`), host outputs (`translator`), suggested values, graph preview; full, lite and split builds (choice TO BE CONFIRMED, D-L84-01).
- Security: theme tokens allow-listed by grammar (SEC-L83-02), column headers cleaned and bounded (SEC-L83-04), invisible and bidirectional marks filtered (SEC-L83-05), demo server robust to malformed escapes (SEC-L83-06); the review's attack tests are active.
- Phone: nothing overflows at 320 px, results as cards, suggestions above the keyboard, focus kept in guided search, namesakes told apart, field edges at 3:1 (`--qgi-border-strong`), editor at 16 px, folded settings, sticky run bar, word roles as text, short tabs, "Try again".
- Second security review (SEC-L84-01 to 03): `queryForm` no longer lets a bare word followed by a dot hide `SERVICE` or `FROM` (queries added to the tests and the `guard` check); `safeText` now also bounds the graph IRIs and labels, suggested values, library names and host-output notes, and its filter covers the remaining invisible marks (ZWNJ and ZWJ kept); the core refuses `auth_ref` outside `https:`; documentation: integrity of the split bundle's editor fragment, scheme of `ctx.origin`; the demo's `?bundle=` uses `Object.hasOwn`.
- Tests: core 290, component 106; acceptance run `tools/recette/l84_qgi_view.mjs` (37 checks).

## @qgi/ui 0.1.0: `<qgi-view>` web component (L83, Dec. 2026) {#ui-0-1-0}

First version of the component, unpublished (private package in `qgi/packages/ui`, name TO BE CONFIRMED, D-L83-01). Contracts unchanged (0.3.0); core unchanged.

- `<qgi-view>` element: open Shadow DOM, React 18 bundled (`dist/qgi-view.js`), constructed stylesheet, configuration through a JSON attribute or a property validated by `config.schema.json`, adapters registered by name (`registerAdapters`), `qgi-*` events (`bubbles`, `composed`), `open({ text | tree | sparql })` method.
- Free bar (keyboard autocompletion, reading of the sentence, "try:", notes), results in a table, live or on demand, individuals on demand (L75) with the choice of an ambiguous individual.
- Guided search: AND / OR at every join, groups, NOT, conditions on a linked class, "is one of", collapsible columns remembered, sorting, limit; the 17 L69 trees, reopened, give the same SPARQL character for character.
- Reduced free SPARQL (text area, read only), predefined queries (grouped list, form), named endpoints.
- `--qgi-*` theme (closed list, filtered values) light / dark / auto, own SVG icons, fr / en i18n, 44 px targets, reduced motion.
- Standalone demo page (simulated executor built from the fixtures), 47 tests, Playwright acceptance run `tools/recette/l83_qgi_view.mjs`.
- OntoForge is not migrated: its Queries screen is unchanged.

## L87: mixed values (Dec 2026) {#l87}

- Contracts still at 0.3.0, **no schema change**: the core (`parse.ts`) files mixed values (known + unknown) in `tree.logic[var]`: an OR group of simple criteria (`in_values` on the known IRIs, `text_contains` + `fold` per unknown word). The contract does not allow this mix inside a single filter; a group of two kinds of criteria represents it without changing it. `logicTree` reuses the existing group. `individuals` fixtures regenerated (1 case changes, 5 added), `compare_ts_py.mjs`: 0 gaps.
## L86: display of a single text value (Dec 2026) {#l86}

- Contracts still at 0.3.0: the core (`parse.ts`) files a SINGLE text value as a `text_contains` / `equals` criterion with `fold` and the typed text (instead of a `regex` carrying the accent pattern); the produced SPARQL is byte-for-byte identical. `free-sentences` and `individuals` fixtures regenerated (33 filters change shape), `compare_ts_py.mjs`: 0 gaps.

## Documentation and screen, no contract change (L76 to L82, Dec. 2026) {#l76-l82}

- Contracts still at 0.3.0, `@qgi/core` still at 0.1.0: no change of behaviour, contract or fixture.
- L76: top-level AND / OR and collapsible columns in OntoForge's Queries screen (`frontend/src/screens/queries/Builder.tsx`); L77: Guess-it tab (OntoForge backend and screen, not extracted into QGI, a lead); L78 unrelated to QGI.
- L82: documentation brought up to date (contract version 0.3.0, fixture `individuals.automaint.json`, progress status in `docs/qgi/ARCHITECTURE.en.md`, status of the `ui` and `server` packages, extraction order, core sizes and test count: 277). Work package L83 (`<qgi-view>`) is in progress.

## OntoForge host: predefined queries and named endpoints (L74, Dec. 2026) {#hote-l74}

- Instance configuration file, whitelisted named endpoints, strict SSRF, `/query/predefined*` routes and `GET /query/qgi-config`, HTTP contract of the execution proxy `qgi/contracts/host-proxy.en.md`, example `qgi/contracts/examples/ontoforge-instance.automaint.yaml`.
- Contracts unchanged (0.2.0 at the time): the proxy's HTTP contract is a document, not a versioned schema.

## Contracts 0.3.0 and @qgi/core (L75, Dec. 2026) {#core-l75}

- Vocabulary: `individuals` (individuals of a class loaded on demand: `items`, `total`, `complete`, `looked_up`); analysis: `individual_requests`, `individual_choices`, notes `individual_resolved` and `ambiguous_individual`; tree: `as_values` (`VALUES` rendering); events `qgi-individuals-loaded` and `qgi-individual-ambiguous`; constants `individuals` (20,000 threshold, prefix `LIMIT` 20); adapter `VocabularyProvider.individuals`.
- Core: `Vocabulary.withIndividuals`, `parse(…, { picks })` (`individualKey` exists in `vocabulary.ts` but is not re-exported by the `@qgi/core` entry point); fixtures `individuals.automaint.json` (22 cases) replayed character for character, TS / Python property test extended.
- Compatible change (optional fields, minor): a 0.2.0 document is still accepted.

## @qgi/core 0.1.0 (L72, Dec. 2026) {#core-0-1-0}

First version of the TypeScript core, not published (private package in `qgi/packages/core`).

- Vocabulary (`Vocabulary`): reading of a document conforming to `vocabulary.schema.json`, list order kept, three-state effective domains and ranges (true, false, undetermined), size bounds.
- Free sentence analysis (`parse`): tokens with code point and UTF-16 positions, coded notes, tree, AND / OR tree, SPARQL; same results as the Python reference on the 73 fixture sentences and on thousands of perturbed sentences.
- Query tree and SPARQL (`toSparql`, `validateTree`): AND / OR / NOT, linked conditions, bounds, escaping, validated IRIs; 17 fixture trees identical character for character.
- Pure autocompletion (`vocabItems`, `suggest`, `tryInstead`, `currentWord`, `applySuggestion`), aligned on the server constants.
- Predefined queries (`checkPredefined`, `bindPredefined`): checks with error paths, typed binding (JSON pointers in a tree, `VALUES` clause at the head of the WHERE group).
- Entry point `@qgi/core/schema`: validation by the contract schemas, without dynamic evaluation; strict loading of predefined queries.
- Predefined queries and endpoints in the core (Jerem's requirement): query registry (filtered list, parameter form as data, execution by `id`), endpoint registry (allow-list, administration option), SPARQL 1.1 Protocol executor with injectable `fetch` (read-only, delay, LIMIT, bounded size, revalidated redirects, authentication supplied by the host, stable error codes); JSON or YAML file reading under Node (`@qgi/core/node`).
- Size: 31.4 KiB gzip (core), 27.3 KiB gzip (schemas).

## Contracts 0.2.0 (L71, Dec. 2026) {#contrats-0-2-0}

- Extended vocabulary (effective domains and ranges, kinds per class, datatypes), coded notes, UTF-16 positions, predefined queries, configurable endpoints, translations moved to the host outputs.
- L72 adds the fixture file `qgi/fixtures/predefined-queries.automaint.json`, without changing the contract.

## Contracts 0.1.0 (L70, Dec. 2026) {#contrats-0-1-0}

- First contracts (query tree, vocabulary, configuration, events, adapters) and shared test set on the automaint example.
