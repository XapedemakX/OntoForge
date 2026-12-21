# @qgi/ui: the `<qgi-view>` web component {#qgi-ui}

QGI's query component for any web page: natural language free bar (autocompletion, results in a table, live or on demand), guided search (AND / OR at every join, groups, NOT, conditions on a linked class, collapsible columns), a SPARQL editor (CodeMirror 6), individuals loaded on demand, predefined queries, named endpoints and, since L84, a query library, host outputs (Cypher, Curiosity), suggested values and a graph preview. Contract 0.4.0 (L84): the endpoint policy comes from the host. Package name `@qgi/ui` and element name kept (D-L83-01); the "QGI" name is confirmed (D-L70-01), subject to an availability check before any public release.

All the business logic comes from `@qgi/core` (`qgi/packages/core`): sentence analysis, tree, SPARQL, autocompletion, predefined queries, endpoint registry, executor. This package only adds the interface. OntoForge does not use this component yet: its Queries screen (`frontend/src/screens/queries/`) is unchanged (separate decision, D-L83-01).

## Role and scope {#role}

| Feature | Lot | Detail |
|---|---|---|
| Free bar | L83, L84 | ARIA combobox, reading of the sentence (role of each word, as hidden text and in a key), unrecognised words, "try:", notes, generated SPARQL and tree; L84: "Go to guided search" (tree rewritten by the core's `stepsToLogic`), last valid results kept while typing |
| Results | L83, L84 | text table (truncation, total, duration), tab-separated copy; below 640 px of container width, cards (one per row) with a "Table" toggle; L84: graph preview (bounded SVG, list of links as an alternative) |
| Guided search | L83 | root class, AND / OR criteria, groups (depth 3), NOT, linked conditions (1 to 3 relations), "is one of", columns, sorting, limit, subclasses; L84: suggested values (`values` adapter), focus kept after every action |
| Individuals (L75) | L83 | loaded per class, single re-run of the analysis, choice of an ambiguous individual (shortened IRI under namesakes) |
| Predefined queries, named endpoints | L83 | grouped list, form, run by `id`; source picker |
| Free SPARQL | L84 | CodeMirror 6 (highlighting, autocompletion drawn from the vocabulary by the core's `sparqlHints`); text area in the lite bundle; read-only enforced |
| Library | L84 | queries saved through the `store` adapter (`config.library`) |
| Host outputs | L84 | Cypher, Curiosity… rendered by the `translator` adapter (`config.host_outputs`), shown as text |
| Assistant, Guess it | no | out of scope |

## Files {#fichiers}

| File | Role |
|---|---|
| `qgi/packages/ui/src/element.ts` | `<qgi-view>` element: open Shadow DOM, constructed stylesheet, `config` attribute and property, theme, `open` API |
| `qgi/packages/ui/src/index.ts` | entry point: defines `qgi-view`, exports `registerAdapters` and the types |
| `qgi/packages/ui/src/config.ts` | reading and validation of the configuration (`validateConfig` from the core), defaults |
| `qgi/packages/ui/src/adapters.ts` | registry of the host's adapters, by name |
| `qgi/packages/ui/src/events.ts` | `qgi-*` events bounded by the contract, dispatched with `bubbles` + `composed` |
| `qgi/packages/ui/src/run.ts` | execution: read-only check before any call, endpoint registry or adapter, stable error codes |
| `qgi/packages/ui/src/individuals.ts` | on-demand loading of individuals, per-element cache |
| `qgi/packages/ui/src/guided.ts` | pure editing of the guided tree (add, remove, AND / OR, groups, paths, columns) |
| `qgi/packages/ui/src/results.ts` | cell text (shortened IRI, control, invisible and bidirectional marks neutralised), tab-separated copy |
| `qgi/packages/ui/src/reading.ts` | L95: sentence reading, a multi-word label highlighted as one block |
| `qgi/packages/ui/src/kept.ts`, `graph.ts`, `hostout.ts`, `library.ts`, `values.ts` | L84: kept results, graph preview, host outputs, library, suggested values (host data re-read) |
| `qgi/packages/ui/src/editor/` | L84: CodeMirror SPARQL editor (`sparql.ts`) or text area (`lite.ts`, lite bundle) |
| `qgi/packages/ui/src/theme.ts`, `qgi/packages/ui/src/styles.ts` | `--qgi-*` tokens and the component's stylesheet |
| `qgi/packages/ui/src/i18n.ts` | fr / en catalogues (`qgi.*`) |
| `qgi/packages/ui/src/ui/` | React views: `App.tsx` (tabs, component width `narrow`), `SearchMode.tsx`, `GuidedMode.tsx`, `FreeMode.tsx`, `SparqlEditor.tsx`, `Predefined.tsx`, `Library.tsx`, `HostOutputs.tsx`, `ProposedValues.tsx`, `Results.tsx`, `CodeOut.tsx`, `Combo.tsx`, `icons.tsx` |
| `qgi/packages/ui/demo/` | standalone demo page and its adapters |
| `qgi/packages/ui/scripts/` | build (esbuild), weight, demo server |
| `qgi/packages/ui/test/` | `node:test` tests |

## Flow {#flux}

```mermaid
sequenceDiagram
  participant H as Host page
  participant E as qgi-view
  participant C as @qgi/core
  participant A as Host adapters
  H->>E: registerAdapters('app', …) then config
  E->>C: validateConfig(config)
  E->>A: vocabulary.load()
  A-->>E: JSON vocabulary
  E-->>H: qgi-vocabulary-loaded, qgi-ready
  H->>E: typing in the bar
  E->>C: suggest, parse (individual_requests)
  E->>A: vocabulary.individuals(class)
  E->>C: parse (single re-run)
  E-->>H: qgi-query-change
  E->>C: queryForm (read only)
  E->>A: executor.run(SPARQL, limit, timeout)
  A-->>E: columns, rows
  E-->>H: qgi-run-start, qgi-results
```

## Integration {#integration}

Build from `qgi/`: `npm ci`, then `npm run build` (core, then component). The shipped file is `dist/qgi-view.js` (a single ES module, React, CodeMirror and the core bundled) with the licence notices in `dist/qgi-view.js.LEGAL.txt`. The build also produces `dist/qgi-view-lite.js` (without CodeMirror) and `dist/split/` (CodeMirror loaded on the first free SPARQL): the full file is the variant shipped by default (D-L84-01, confirmed by Jerem on 21 Dec). Each host serves the file itself (Jerem's decision, D-L83-01). Integrity: the split bundle's editor fragment is loaded with `import()`, and a dynamic import admits no integrity check, so a host that protects `dist/split/qgi-view.js` with SRI does not protect the fragment (same origin, covered by `script-src 'self'`); for a full guarantee, serve the full or lite bundle.

```html
<script type="module">
  import { registerAdapters } from './qgi-view.js'
  registerAdapters('app', {
    vocabulary: { load: async () => (await fetch('/api/qgi/vocabulary')).json() },
    executor: { kind: 'sparql', run: (query, { limit, timeoutMs, signal }) => myProxy.run(query, { limit, timeoutMs, signal }) },
    // 0.4.0: only when sparql-http endpoints are called directly by the browser
    // endpointPolicy: { allowed_hosts: ['sparql.example.org'] },
    // auth: (ref, ctx) => (ctx.origin === 'https://sparql.example.org' ? { Authorization: 'Bearer ' + shortLivedToken() } : null),
  })
  const view = document.createElement('qgi-view')
  view.config = { contract_version: '0.4.0', providers: { vocabulary: 'app', executor: 'app' }, languages: { ui: 'en', labels: 'en' } }
  document.querySelector('#queries').append(view)
  view.addEventListener('qgi-results', (e) => console.log(e.detail.row_count))
</script>
```

| Input or output | Shape |
|---|---|
| `config` (JSON attribute or property, the property wins) | `qgi/contracts/config.schema.json`; invalid = nothing applied, error shown with the paths |
| `registerAdapters(name, { vocabulary, executor, store, translator, i18n, auth, endpointPolicy })` | `qgi/contracts/adapters.md`; `config.providers` only holds names; registering again reloads the element; `auth` and `endpointPolicy` are read from the set named by `providers.executor` |
| Events | `qgi-ready`, `qgi-mode-change`, `qgi-query-change`, `qgi-run-start`, `qgi-results`, `qgi-error`, `qgi-vocabulary-loaded`, `qgi-individuals-loaded`, `qgi-individual-ambiguous`, `qgi-save` (L84, saved query) (`qgi/contracts/events.schema.json`); `qgi-open-request` is in the contract but is not emitted |
| `element.open({ text } \| { tree } \| { sparql })` | opens a sentence, a tree (guided search, if editable) or SPARQL; returns true if the view took it |
| `element.version` | package version |

Endpoints: without `config.endpoints`, the `executor` adapter runs everything. With `config.endpoints`, the component goes through the core's executor (`SparqlHttpExecutor`): a `kind: host` endpoint is handed to the executor registered under the name of its `provider`, a `sparql-http` endpoint is called directly (allow-list from the host's `endpointPolicy` adapter, the endpoint's CORS, short-lived token supplied by `auth`). Contract 0.4.0 (SEC-L83-01): a configuration that still carries `endpoint_policy` is refused (`/endpoint_policy host-policy-only`); without `endpointPolicy`, only `host` endpoints are accepted. The `AuthProvider` checks `ctx.origin` (scheme as well as host) against its own list before returning a header; SEC-L84-03: the core already refuses a `sparql-http` endpoint that carries `auth_ref` without being `https:` (like the backend's `auth_transport_ok`). Server-side checks (SSRF after DNS resolution, secrets, rate limit) remain the host's (`qgi/contracts/host-proxy.md`).

## Libraries {#librairies}

| Library | Version | Why |
|---|---|---|
| react, react-dom | 18.3.1 | same version as OntoForge's front end; bundled, nothing loaded by the host |
| @qgi/core | 0.1.0 (workspace) | all the business logic |
| @codemirror/state, view, commands, language, autocomplete, legacy-modes; @lezer/highlight | 6.7.6, 6.43.14, 6.11.1, 6.13.1, 6.20.4, 6.5.5; 1.2.5 | L84: SPARQL editor (SPARQL mode from `legacy-modes`, no dedicated Lezer grammar); absent from the lite bundle |
| esbuild | 0.21.5 (development) | single minified bundle; same version as the core and the front end |
| typescript | 5.6.3 (development) | types and declarations |
| @types/react, @types/react-dom, @types/node | 18.3.12, 18.3.1, 22.20.8 (development) | types |

No icon, component or i18n library: SVG icons drawn for the component, in-house catalogue.

## State and data {#etat}

| Data | Where | Lifetime |
|---|---|---|
| Resolved configuration, vocabulary, registries | element memory | until the configuration or the adapters change |
| Loaded individuals | the element's `IndividualLoader` | element session; "Refresh individuals" empties it and asks again with `refresh` |
| Sentence, guided draft, free SPARQL | React state | while the element is mounted |
| Columns collapsed or expanded | `localStorage`, key `qgi.cols.open.v1` | browser (guarded access: without storage nothing is kept) |
| Narrow width (`narrow`, container of 640 px at most) | `ResizeObserver` in `App.tsx` | follows the width; same threshold as the container queries |
| Cards or table, cards shown | React state of `Results.tsx` | until the next result ("Table" toggle kept) |

No secret, no result and no sentence is written to the browser's storage.

## Theme {#theme}

Public variables (closed list, `qgi/packages/ui/src/theme.ts::TOKENS`): `--qgi-bg`, `--qgi-surface`, `--qgi-surface-2`, `--qgi-ink`, `--qgi-muted`, `--qgi-border`, `--qgi-border-strong` (L84: edge of the fields, at least 3:1), `--qgi-accent`, `--qgi-accent-ink`, `--qgi-accent-soft`, `--qgi-focus`, `--qgi-danger`, `--qgi-warn`, `--qgi-ok`, `--qgi-role-class`, `--qgi-role-relation`, `--qgi-role-attribute`, `--qgi-role-value`, `--qgi-role-unknown`, `--qgi-radius`, `--qgi-font`, `--qgi-font-mono`, `--qgi-target`.

| Means | Effect |
|---|---|
| `config.theme.scheme` | `light`, `dark` or `auto` (follows `prefers-color-scheme`); set on the element as `data-scheme` |
| `config.theme.tokens` | set on the element when the value passes the token's grammar (L84, SEC-L83-02, allow-list): colour (`#rgb[a]`, `#rrggbb[aa]`, name, `rgb()` `hsl()` `hwb()` `lab()` `lch()` `oklab()` `oklch()` with numeric arguments), length (`px`, `rem`, `em`, `%`), font list; anything else (`calc()`, `var()`, gradient, image, `src()`…) is ignored |
| host page stylesheet | `qgi-view { --qgi-accent: #0b5; }` wins over the defaults (the page is trusted: no filter) |
| `--qgi-target` | minimum target size; never below 44 px |

## Accessibility {#accessibilite}

ARIA tabs (arrows, Home, End; short labels below 400 px, full name in `aria-label`), ARIA combobox (arrows, Enter, Tab, Escape; number of suggestions announced after a pause), one permanent status region per view (analysis running, individual to choose), additions, removals and AND / OR switches announced, table with a caption and keyboard scrolling, visible focus, targets of at least 44 px, reduced motion honoured, layout driven by container queries. The role of a recognised word is written as hidden text after it (screen reader), a collapsible key gives the colours, a tapped word shows its role (the `title` cannot be seen with a finger).

Phone (L84, mobile review `journal/L83/revue-mobile.md`): nothing overflows the component at 320 px (guided boxes in `minmax(0,1fr)`, smaller indent); results as cards; suggestions above the field when the virtual keyboard leaves too little room (`visualViewport`), field scrolled up on touch focus; live settings folded; keyboard help hidden on touch; SPARQL editor at 16 px (no iOS zoom), generated SPARQL in a focusable `<pre>`; sticky run bar in guided mode (`env(safe-area-inset-bottom)`); focus never lost after a guided action (first field of the new criterion, previous criterion after a removal, "Add a criterion" after picking the class); "Try again" after a vocabulary failure; clipboard failure shown.

## Security {#securite}

| Rule | Where |
|---|---|
| No injected HTML: texts, labels, values and IRIs rendered as text; no IRI rendered as a link | React rendering, `qgi/packages/ui/src/results.ts`, test `bundle.test.ts` |
| No dynamic evaluation in the bundle (`eval`, `new Function`) | `qgi/packages/ui/test/bundle.test.ts` |
| Strict CSP possible: `script-src 'self'`, `style-src 'self'` (constructed stylesheet, no inline style set as an attribute, including when typing over a selection in CodeMirror) | demo served with this policy, L83 and L84 acceptance runs without violation |
| Read-only check before any call, `SERVICE`, `FROM`, `FROM NAMED` and `\u` escapes outside strings refused (SEC-L83-03) | `qgi/packages/ui/src/run.ts::Runner` (the core's `queryForm`) |
| Endpoint policy supplied by the host, never by the configuration (SEC-L83-01, contract 0.4.0) | `adapters.ts` (`endpointPolicy`), `config.ts`, `run.ts` |
| Theme tokens allow-listed by grammar (SEC-L83-02) | `qgi/packages/ui/src/theme.ts::safeTokenValue` |
| Column headers cleaned and bounded to 200 characters, invisible and bidirectional marks replaced (SEC-L83-04, 05) | `run.ts::normalizeResult`, `results.ts::safeText` |
| Configuration without secrets, refused as a whole when invalid | `config.schema.json`, `qgi/packages/ui/src/config.ts::readConfig` |
| Events without result rows nor remote text | `qgi/packages/ui/src/events.ts` |
| Untrusted host data (individuals, results, library, outputs, values) bounded and cleaned | `individuals.ts`, `run.ts::normalizeResult`, `library.ts`, `hostout.ts`, `values.ts` |
| Tab-separated copy without spreadsheet formulas (CWE-1236) | `qgi/packages/ui/src/results.ts::toTsv` |
| Demo server: malformed `%` escape → 404 (SEC-L83-06) | `scripts/serve-demo.mjs` |

Good to know for the host:

- The Shadow DOM isolates styles, not security: the host page's script can read the component.
- `qgi-query-change` (like every `qgi-*` event, `composed`) exposes the typed text and the generated tree and SPARQL (bounded) to any script of the page. This is intended by the contract; a page that loads third-party scripts shows them these.
- Without constructed stylesheets (`adoptedStyleSheets`), the component falls back to a `<style>` element in its Shadow DOM: the CSP must then allow `style-src 'unsafe-inline'`. All current browsers have constructed stylesheets; TO BE CHECKED on the browsers the host targets.
- The `FROM` keyword is refused by the core even towards OntoForge's triplestore, which accepts it (without network access): intended gap.

## Size {#taille}

Measured on 2026-12-20 with `npm run size` (esbuild 0.21.5, minified, ESM, React 18 and the core included):

| File | Minified | gzip | brotli |
|---|---|---|---|
| L83: `dist/qgi-view.js` | 369.3 KiB | 116.8 KiB | 101.0 KiB |
| L84: `dist/qgi-view.js` (full, CodeMirror included) | 742.5 KiB | 237.5 KiB | 203.4 KiB |
| L84: `dist/qgi-view-lite.js` (without CodeMirror) | 415.8 KiB | 130.2 KiB | 112.7 KiB |
| L84: `dist/split/qgi-view.js` + editor loaded on the first free SPARQL | 415.0 + 325.1 KiB | 129.9 + 106.1 KiB | 112.1 + 91.8 KiB |
| 21 Dec (after L96): full; lite; split + editor | 751.8; 425.1; 424.3 + 325.1 KiB | 241.0; 133.6; 133.3 + 106.1 KiB | 206.4; 115.3; 115.0 + 91.8 KiB |

CodeMirror weighs about 325 KiB minified; the L84 additions other than the editor about 46 KiB. The variant shipped by default is the full file (D-L84-01, confirmed by Jerem on 21 Dec). L83 breakdown: React and React DOM 137.7 KiB minified, the core and its schemas 138.9 KiB.

## Demo {#demo}

`npm run build` then `npm run demo` (in `qgi/packages/ui`, port `QGI_DEMO_PORT`, 5183 by default): http://127.0.0.1:5183/demo/. automaint vocabulary, individuals from the L75 fixtures, sample predefined queries, two simulated `host` endpoints. The simulated executor replays the counts and the first column of the fixtures (`qgi/fixtures/`); a query outside these sets gives an empty table. Address parameters: `lang` (`fr`, `en`), `scheme` (`light`, `dark`, `auto`), `scenario` (`default`, `ambiguous`, `hostile`), `bundle` (`full` by default, `lite`, `split`: D-L84-01 variants).

## Tests {#tests}

| Command | Content |
|---|---|
| `npm test` (in `qgi/`) | core (310 tests) then component (108 tests), no `todo` |
| `npm test` (in `qgi/packages/ui`) | build, then contracts (configuration, events), i18n, theme, guided editing (round trip of the 17 L69 trees, character for character), L75 individuals, execution, bundle, L84 additions, attack tests from the L83 security review (`secu_l83_attaques.test.ts`, active since L84) and L84 (`secu_l84_attaques.test.ts`), highlighted reading (L95) |
| `QGI_DEMO_PORT=5984 node test/secu_l83_browser.test.mjs` (in `qgi/packages/ui`) | attacks in Chromium (XSS, CSP, tokens, events, storage, secret, large result, hostile adapter); `test/secu_l84_browser.test.mjs` for the L84 ones |
| `node tools/recette/l83_qgi_view.mjs` | L83 Playwright acceptance run (fr / en, light / dark / auto, desktop / tablet / phone, keyboard, style isolation, CSP, no external request, hostile content); screenshots in `journal/L83/screens/` |
| `node tools/recette/l84_qgi_view.mjs` | L84 acceptance run: mobile review checks (nothing overflows at 320 and 360 px, cards and scrolling table, focus never lost…), bundle variants, configuration carrying `endpoint_policy` refused; screenshots in `journal/L84/screens/` |

## Decisions {#decisions}

- D-L70-01: standard web component, Shadow DOM, React bundled first.
- D-L72-01: all the business logic in `@qgi/core`.
- D-L75-01: individuals guided by the range, ambiguities never guessed.
- D-L83-01 (Jerem's answers on 20/12): bundle served by each host; component left on its branch; no licence chosen yet; migration of OntoForge's Queries screen later (`journal/decisions.md`).
- D-L84-01 (confirmed 21 Dec): bundle variant shipped by default = full, `journal/L84/rapport.md`.
- D-L84-02 (confirmed in principle by Jerem on 20/12): the endpoint policy comes from the host through an adapter, contract 0.4.0.

## Pitfalls and limits {#pieges}

- `config` as a property wins over the attribute; setting `config = null` goes back to the attribute.
- Every assignment of `.config` remounts the component: a page that reassigns `.config` in reaction to a `qgi-*` event (for instance `qgi-ready`) loops forever. Only reassign on a real change.
- Contract 0.4.0: a 0.3.0 configuration that declares `endpoint_policy` is refused as a whole; move the list to `registerAdapters(name, { endpointPolicy })`.
- Live mode runs the bar's query with the live bounds (`limits.live_rows`, `limits.live_timeout_s`); "Run" uses `limits.rows` and `limits.timeout_s`.
- The page's icons and fonts do not cross the Shadow DOM; the component's font is inherited (`--qgi-font` to change it).
- `contain: layout style` on the element: it makes a containing block for `position: fixed` elements of its Shadow DOM (hence no bottom sheet on phones, C7 of the mobile review).
- Below 640 px, results are shown as cards, 50 at a time; "Table" renders the whole table (horizontal scrolling kept inside it).
- The add button stays double ("+ AND", "+ OR") in every guided box (C5 of the mobile review, not done); no CSV download (I7, to decide with an event or a host option).

## How to add… {#comment-ajouter}

**…a message key.** Add it to both catalogues of `qgi/packages/ui/src/i18n.ts` (same `{name}` parameters), use it through `t('qgi.…')`; `test/i18n.test.ts` checks parity and the presence of the keys in use.

**…a theme variable.** Add it to `TOKENS` (light and dark values, `kind`: `color`, `length` or `font`, which sets the grammar accepted from the configuration), use it in `qgi/packages/ui/src/styles.ts` only for a colour, a radius, a font or a size; document it above.

**…an adapter call.** Describe the method in `qgi/contracts/adapters.md`, make it optional, handle its absence and cancellation (`AbortSignal`), bound and clean the response like `normalizeResult`.

**…a screen or a mode.** A mode is first added to the contract (`modes` in `config.schema.json`, `mode` in `events.schema.json`), then as a view in `qgi/packages/ui/src/ui/` wired into `App.tsx`; the business logic stays in the core.

**…an acceptance check.** Add it to `tools/recette/l84_qgi_view.mjs` (function `ok`, assertion), with a screenshot if the screen changes; `l83_qgi_view.mjs` remains the base run.
