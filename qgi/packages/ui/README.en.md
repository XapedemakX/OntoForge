# @qgi/ui: `<qgi-view>` web component {#qgi-ui}

OntoForge's Queries screen in a web component: search bar, guided search, free SPARQL, guessing game, results as a table, cards or a graph. **There are not two screens**: the component embeds the code of `frontend/src/screens/queries/` (decision D-L99-04). A fix made in OntoForge reaches the package at the next build.

All the logic (sentence, tree, SPARQL, completion, guessing game) comes from `@qgi/core`. This package adds the Shadow DOM, the setup phase, the adapters and a router that answers the screen in place of OntoForge's server.

## Role and scope {#role}

| Part | Where it comes from |
|---|---|
| Tabs, search bar, guided sentence, guessing game, results, editor | OntoForge, `frontend/src/screens/queries/`; entry `embed.tsx` |
| Colours, shapes, layout | OntoForge, `design/tokens.css` and the screen's sheets, rewritten at build time |
| Screen texts | OntoForge, `i18n/fr.json` and `en.json`, reduced to the keys in use |
| Answers to the screen's calls | here, `src/host/backend.ts` |
| Setup, errors, configuration, events | here |
| Cypher, Curiosity, GraphQL translations | the host's `translator` adapter; absent without it |

## Files {#fichiers}

| File | Role |
|---|---|
| `src/mount.ts` | `mountQgi`: an address is enough |
| `src/element.ts`, `src/index.ts` | `<qgi-view>` element, public exports |
| `src/ui/App.tsx`, `src/ui/Init.tsx` | setup, errors, then OntoForge's screen |
| `src/host/backend.ts` | the `/api/projects/<pid>/query/…` routes served in the page |
| `src/host/http.ts`, `api.ts`, `size.ts`, `krakie.ts`, `PlainEditor.tsx` | replacements for five OntoForge modules (network, API types, width, images, editor of the light bundle) |
| `src/host/host.css` | styles of the component's own |
| `scripts/studio.mjs` | esbuild plugin: plugs the replacements, rewrites the sheets, reduces icons and texts |
| `src/run.ts` | read-only execution, errors with a stable code |
| `src/individuals.ts`, `library.ts`, `values.ts`, `hostout.ts`, `results.ts` | host data re-read, bounded, cleaned |
| `src/config.ts`, `adapters.ts`, `events.ts`, `theme.ts`, `i18n.ts` | configuration, adapters, events, theme variables, setup texts |

## Flow {#flux}

```mermaid
sequenceDiagram
  participant E as OntoForge screen
  participant B as Backend (in the page)
  participant C as @qgi/core
  participant S as SPARQL source
  E->>B: POST query/search/live
  B->>C: parse(sentence, vocabulary)
  B->>S: read-only SPARQL (Runner)
  S-->>B: rows
  B-->>E: same shape as OntoForge's server
```

Each instance gets a new key (`pid`) for each vocabulary: nothing passes from one source to another.

## Integration {#integration}

Usual path: `mountQgi`, described in the README of the `qgi` package. A host with its own services registers adapters:

```js
import { registerAdapters } from 'qgi'
registerAdapters('app', {
  vocabulary: { load: async () => (await fetch('/api/vocabulary')).json() },
  executor: { kind: 'sparql', run: (query, { limit, timeoutMs, signal }) => proxy.run(query, { limit, timeoutMs, signal }) },
})
const view = document.createElement('qgi-view')
view.config = { contract_version: '0.4.0', providers: { vocabulary: 'app', executor: 'app' }, languages: { ui: 'en', labels: 'en' } }
document.querySelector('#queries').append(view)
```

| Input or output | Shape |
|---|---|
| `config` | `qgi/contracts/config.schema.json`; if invalid, no part is applied |
| `registerAdapters(name, …)` | `qgi/contracts/adapters.md` |
| `qgi-*` events | `qgi/contracts/events.schema.json` |
| `element.open({ text } \| { tree } \| { sparql } \| { mode })` | opens in the right tab; `text` is run |

`i18n` adapter: its keys also cover the screen's (`q.run`, `qs.ph`…).

## Libraries {#librairies}

React 18.3.1, CodeMirror 6, cytoscape 3.30.2: same versions as OntoForge's frontend, checked by a test. Font Awesome Free 7.3.1 (reduced font, SIL OFL 1.1) and `subset-font` 2.10.0 at build time only.

## State and data {#etat}

Vocabulary, loaded individuals and guessing tables stay in memory, per instance. The browser only keeps the folded state of panels. No question, result or address is written there.

## Theme {#theme}

`src/theme.ts::TOKENS` maps each public variable to a variable of `tokens.css`. Default values are read from OntoForge at build time. From the configuration, a value is accepted only if it follows the token's grammar (SEC-L83-02).

## Accessibility {#accessibilite}

That of OntoForge's screen: ARIA tabs and combobox, keyboard, 44 px touch targets, reduced motion. The phone layout follows the width of the component (700 px), not of the window.

## Security {#securite}

| Rule | Where |
|---|---|
| No injected HTML, in the component or in the embedded screen | `test/secu_l83_attaques.test.ts` follows the files actually shipped |
| No dynamic evaluation, no direct call to OntoForge's server in the bundle | `test/bundle.test.ts`, `scripts/studio.mjs` |
| Read-only before any call; `SERVICE`, `FROM` refused | `src/run.ts` |
| A source's error text is never shown nor emitted | `src/host/backend.ts` |
| Endpoint policy given by the host, never by the configuration (SEC-L83-01) | `adapters.ts`, `run.ts` |
| CSV export without spreadsheet formulas (CWE-1236) | OntoForge's `Results.tsx` |
| CSP: `script-src 'self'`, `style-src 'self'`, `img-src data:` | `test/studio_browser.test.mjs` |

The Shadow DOM isolates styles, not security: a script in the page can read the component and its events.

## Size {#taille}

| File | Minified | gzip |
|---|---|---|
| `qgi-view.js` | 1,489 KiB | 455 KiB |
| `qgi-view-lite.js` (plain text editor) | 1,078 KiB | 319 KiB |

cytoscape (graph preview) weighs 370 KiB minified, the mascot 140, React 134.

## Demo {#demo}

`npm run demo`: http://127.0.0.1:5183/demo/, simulated data. Parameters: `lang`, `scheme`, `scenario` (`default`, `ambiguous`, `hostile`), `bundle` (`full`, `lite`, `split`). The example portal, with a real engine, is in `qgi/packages/qgi/demo/`.

## Tests {#tests}

| Command | Content |
|---|---|
| `npm test` | types, build, then contracts, attacks, bundle and `host.test.ts`: 75 sentences and all fixture trees give the server's SPARQL |
| `QGI_DEMO_PORT=5984 node test/studio_browser.test.mjs` | Chromium: strict CSP, hostile content, phone, light bundle, isolation of two configurations |

## Decisions {#decisions}

D-L70-01 (web component), D-L72-01 (logic in the core), D-L84-01 (full bundle by default), D-L84-02 (host endpoint policy), D-L99-03 (size limits), D-L99-04 (one screen, OntoForge's).

## Pitfalls and limits {#pieges}

- Assigning `config` again remounts the component: do not do it in response to a `qgi-*` event.
- Free SPARQL is hidden under 700 px, as in OntoForge.
- `src/studio.d.ts` describes the properties of `embed.tsx` by hand; a test compares the names.
- A new call from the screen to its server must be added to `backend.ts`, otherwise it answers 404.

## How to add… {#comment-ajouter}

**…a feature to the screen.** Do it in OntoForge. If it calls a new route, add the route to `Backend.route` and a test in `host.test.ts`.

**…a theme variable.** Add it to `TOKENS` with the `tokens.css` variable it replaces.

**…a text.** In `frontend/src/i18n/` for the screen, in `src/i18n.ts` for the setup phase.
