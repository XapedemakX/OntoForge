# @qgi/core: TypeScript core of QGI {#qgi-core}

Headless core of the QGI query component (package name `@qgi/core`, D-L72-01; availability to be checked before release). It reads a JSON vocabulary, analyses a free sentence, produces a query tree and SPARQL 1.1, offers autocompletion suggestions, manages predefined queries (registry, parameter form, typed binding) and configurable endpoints (registry, allow-list), and provides a default SPARQL 1.1 Protocol executor. ESM and TypeScript types, no runtime dependency, no DOM: it runs in a browser, under Node (20 or later) and in Electron. Only the executor makes network calls, to the configured endpoints and through an injectable `fetch` function.

It is the port of OntoForge's Python reference (`backend/ontoforge/queries/`), validated character for character by the shared test set `qgi/fixtures/` (78 sentences, 17 trees, default free query, 29 bindings and 2 load checks of predefined queries, 27 cases of individuals loaded on demand since L75, contracts 0.3.0). The reference is authoritative: a difference is a defect of the core.

## Installation and build {#installation}

From `qgi/` (npm workspace):

```bash
npm ci            # development dependencies: typescript 5.6.3, esbuild 0.21.5, @types/node 22.20.8
npm run build     # check of generated files, then tsc -> packages/core/dist (ESM JS + .d.ts)
npm test          # build, then node --test: 310 tests (conformance, schemas, security, autocompletion, endpoints, execution, file reading, comparison with Python)
npm run size      # bundled and minified size (esbuild), then gzip
```

Contract constants and schemas are copied from `qgi/contracts/` into `src/generated/` by `npm run gen` (in `packages/core`); `npm run build` fails if the copy is stale. Tests that compare with Python (`test/property.test.ts`, `test/execution.test.ts`, part of `test/schema.test.ts`) are skipped if `python3` and OntoForge's backend are not installed; `QGI_PYTHON` selects another interpreter, `QGI_SKIP_PYTHON=1` skips them. The interpreter needs the backend dependencies (including `httpx`): otherwise `test/execution.test.ts` fails instead of being skipped.

## Example: sentence to SPARQL {#exemple}

```ts
import { Vocabulary, parse, toSparql } from '@qgi/core'

const vocab = new Vocabulary(vocabularyDocument, 'en')          // document conforming to vocabulary.schema.json
const a = parse('Model made by Renault or Toyota', vocab, { lang: 'en' })

a.tokens      // tokens: role (class, relation, text…), use (root, step, filter…), positions start/end and start_utf16/end_utf16
a.notes       // [{ code, params, text }]: compare code and params, never the text
a.tree        // complete query tree (query-tree.schema.json, $defs/guided)
a.tree_logic  // same query as an OR group (guided sentence) when "one of the values" was recognised, else null
a.sparql      // SELECT DISTINCT ?vehicleModel ?brand WHERE { … FILTER((REGEX(STR(?brand_brandName), "(r…|t…)", "i"))) } LIMIT 200

toSparql(a.tree_logic, vocab)   // the AND / OR tree gives the same set of rows
```

On the automaint vocabulary (`qgi/fixtures/vocabulary.automaint.json`), the sentence above gives exactly the SPARQL of fixture case `l68-expected-03`.

## Sentence reading rules {#lecture}

Carried over from the reference `search.py`; the words are in `qgi/contracts/constants.json`.

| Rule | Effect |
|---|---|
| Negation (L96, D-L96-01) | "without", "not", "sans", "pas", "non" in front of a relation followed by values: the link and its criteria are negated together (`NOT EXISTS`), items with no link at all are included. A negation that is not applied is still reported (word with the `unknown` role) |
| Class or individual (L96, D-L86-01 B) | after a relation, a word that is both is read as an individual if the relation range expects it (loaded individuals); otherwise the class |
| Full relation label (L96, D-L96-03) | "part of" typed in full is the relation if a class already mentioned carries it and the following class is in its range |
| Multi-word labels (L95) | the stop words of a label ("made by") take its role and IRI in `tokens`; the query does not change |
| Values of one variable (L95, D-L95-01) | known values give a single "is one of" criterion in the AND / OR tree |

Known limits: `journal/L96/defauts.md`.

## API {#api}

| Function or class | Role | Python reference |
|---|---|---|
| `new Vocabulary(doc, lang?, limits?)`, `Vocabulary.fromJSON(text)` | read-only indexed view, list order kept; `withLang`, `label`, `up`, `down`, `applies` (true, false or null = undetermined), `targetClasses`, `forClass`; L75: `withIndividuals(sets)` adds the individuals of a class loaded on demand (new view, the original is not modified) | `vocabulary.py::Vocabulary` |
| `parse(text, vocab, { lang, msgLang, limit, picks })` | free sentence analysis (shape of `analysis.schema.json`); L75: `individual_requests` (classes whose individuals must be loaded), `individual_choices` (ambiguities) and `picks` (user choices: word key to IRI);  an invalid IRI in the vocabulary gives an `analysis_error` note, like the route | `search.py::parse`, `api/queries.py::_parse` |
| `tokenize(text)` | raw tokens (code points) | `search.py::tokenize` |
| `readTree`, `validateTree`, `validateStructure`, `lowerLogic` | reading with defaults, validation and bounds, lowering of AND groups | `guided.py` |
| `toSparql(tree, vocab?, prefixes?)` | SPARQL 1.1 rendering, character for character | `guided.py::to_sparql` |
| `logicTree(tree, alts)` | AND / OR reconstruction | `search.py::logic_tree` |
| `defaultFreeSparql(vocab)` | default free query | `search.py::default_free_sparql` |
| `vocabItems`, `suggest`, `tryInstead`, `currentWord`, `applySuggestion` | pure autocompletion | `search.py::vocab`, `frontend/src/lib/vocabComplete.ts` |
| `checkPredefined`, `bindPredefined`, `whereBrace`, `resolvePointer` | predefined queries: checks beyond the schema, typed binding | `predefined.py` |
| `fold`, `stem`, `osa`, `tolerance`, `accentRegex`, `anyOf` | folding, stemming, edit distance (explicit cap), accent-insensitive patterns | `search.py` |
| `PredefinedRegistry.from(doc, { vocab, endpoints })`: `list`, `facets`, `autoRun`, `form`, `bind`, `run` | predefined query registry: filtered list (group, tag, language), multilingual labels, parameter form described as data, binding and execution by `id` | `predefined.py` |
| `EndpointRegistry.from(config, { allowUserUrls, policy })`: `get`, `list`, `allows`, `adHoc` | named endpoint registry (`endpoints`, `default_endpoint`): allow-list, default, URL outside the configuration only with the administration option; 0.4.0 (SEC-L83-01): `policy` = the host's policy, `config.endpoint_policy` is then refused (without `policy`, a trusted host object, read as before) | `config.schema.json` |
| `new SparqlHttpExecutor(endpoints, { fetch, auth, hosts })`: `run`, `forEndpoint` | SPARQL 1.1 Protocol executor (`Executor` adapter) | `endpoint.py::query_form`, `force_limit` |
| `queryForm`, `forceLimit` | read-only access (query form), LIMIT cap | `endpoint.py` |
| `@qgi/core/schema`: `validate`, `validateVocabulary`, `validateQueryTree`, `validateConfig`, `validateAnalysis`, `validateEvent`, `loadPredefined`, `loadPredefinedRegistry`, `loadEndpointRegistry` | validation by the contract schemas; strict loading (size, schema, checks) | `jsonschema`, `predefined.py::check` |
| `@qgi/core/node`: `readDocumentFile(path, { parseYaml })` | bounded reading of a JSON or YAML file (YAML parser supplied by the host), Node only | not applicable |

Errors: `QgiError` (stable `code`: those of `events.schema.json` for execution, `invalid-query`, `read-only`, `timeout`, `rate-limited`, `unreachable`, `not-configured`, `too-large`, `internal`, plus `invalid-vocabulary`, `invalid-document`, `unknown-class`; HTTP `status`; `toEvent()` gives the event shape), `GuidedError` (invalid tree, reference messages), `PredefinedError` (`path`: JSON pointer of the faulty element, `detail`: message).

## Minimal integration {#integration}

Node (ESM):

```js
import { readFileSync } from 'node:fs'
import { Vocabulary, parse } from '@qgi/core'
const vocab = Vocabulary.fromJSON(readFileSync('vocabulary.json', 'utf8'), 'fr')
console.log(parse('véhicules fabriqués par Toyota', vocab).sparql)
```

Browser (ES module, no build tool; the vocabulary comes from the host, `VocabularyProvider` adapter):

```html
<script type="module">
  import { Vocabulary, parse, suggest, vocabItems } from './qgi-core/index.js'
  const vocab = new Vocabulary(await (await fetch('/api/qgi/vocabulary')).json(), 'fr')
  const items = vocabItems(vocab).items
  input.addEventListener('input', () => {
    list.replaceChildren(...suggest(items, input.value.split(/\s+/).pop()).map((s) => new Option(s.item.label)))
    out.textContent = parse(input.value, vocab).sparql ?? ''
  })
</script>
```

Execution: through the core's executor (`SparqlHttpExecutor`, section [Predefined queries and endpoints](#execution)) or the host's (`Executor` adapter, `qgi/contracts/adapters.md`); in both cases the server that receives the query revalidates read-only access and bounds. Labels, values and results are displayed as text, never as HTML.

## Predefined queries and endpoints {#execution}

Jerem's requirement (L72): predefined queries and configurable endpoints are part of the core.

```ts
import { EndpointRegistry, PredefinedRegistry, SparqlHttpExecutor } from '@qgi/core'
import { loadEndpointRegistry, loadPredefinedRegistry } from '@qgi/core/schema'

const { registry: endpoints, issues } = loadEndpointRegistry(config)             // config.schema.json then allow-list
const { registry: queries } = loadPredefinedRegistry(predefinedDoc, { vocab, endpoints })
const executor = new SparqlHttpExecutor(endpoints, {
  auth: async (authRef) => ({ Authorization: `Bearer ${await host.shortLivedToken(authRef)}` }),  // host provider
  hosts: { 'app-proxy': hostExecutor },                                          // "kind: host" endpoints
})
queries.list({ lang: 'en', group: 'catalogue' })   // [{ id, label, description, tags, ready, … }]
queries.form('models_by_brand', 'en')              // fields: type, input, label, bounds, proposed values
await queries.run('models_by_brand', { brand: 'Toyota' }, executor)   // columns, rows, truncation, duration
```

| Guarantee | Where |
|---|---|
| Read-only: SELECT, ASK, CONSTRUCT, DESCRIBE; an update keyword is refused wherever it is (after a comment, a PREFIX or a ";"); L84 (SEC-L83-03): `SERVICE`, `SERVICE SILENT`, `FROM`, `FROM NAMED` refused (`read-only`, `SERVICE` message identical to the backend's), `\u` / `\U` escapes outside strings or yielding a delimiter inside a string refused (`invalid-query`); no network call in that case | `queryForm` |
| Endpoint taken from the configuration; host in `allowed_hosts` (port included); literal internal addresses or addresses written in digits refused; typed URL only with the `allowUserUrls` administration option and `endpoint_policy.user_urls` | `EndpointRegistry` |
| Maximum delay (the endpoint's, 300 s at most) through AbortController; cancellation by the caller | `SparqlHttpExecutor.run` |
| LIMIT capped at `max_rows + 1` (5,000 at most), truncation reported even if the endpoint ignores the LIMIT | `forceLimit`, `run` |
| Response read in chunks, stopped beyond 16 MiB (configurable); values and columns bounded; SPARQL JSON checked | `run` |
| Redirects: `redirect: 'manual'`; followed (3 at most) only if the target passes the allow-list; authentication dropped if the origin changes | `run` |
| Configuration headers not secret; secret obtained from the `auth` provider from the `auth_ref` name, used for the request then forgotten; never in the configuration, the state, a result or a message | `run` |
| Errors with stable codes, without remote text | `QgiError.toEvent` |

What the core can NOT guarantee alone in a browser, and what falls to the host or a proxy:

| Limit | Why | Who |
|---|---|---|
| CORS | the browser blocks an endpoint that does not allow the page's origin | the endpoint (CORS headers) or the host proxy (`kind: host` endpoint) |
| SSRF after DNS resolution | the browser does not expose the resolved address: an allowed name may point to an internal address | server-side proxy (check after resolution, redirects included) |
| Secret | a token handed to the page's code can be read by any script of the page | short-lived, minimal-scope token, or a proxy that adds the secret on the server side |
| Redirects in a browser | `redirect: 'manual'` gives an opaque response: the target cannot be checked, the request is refused | host proxy if the endpoint redirects |
| Rate limiting | the core does not know other users | host service |

Lead (not delivered in L72): a reference proxy for Node (`qgi/packages/server`) that reuses `EndpointRegistry` and `SparqlHttpExecutor`, adds DNS resolution and refusal of internal addresses (with address pinning against rebinding) and resolves `auth_ref` on the server side. Doing it correctly requires an HTTP agent with controlled resolution: more than this work package can afford.

## Security {#securite}

- No dynamic evaluation (`eval`, `new Function`): compatible with a strict content security policy; network only in the executor (`fetch`), file system only in `@qgi/core/node`; checked by `test/security.test.ts` on the shipped code.
- No regular expression built from an input: tokenisation is a hand-written automaton (linear time); only the schema validator compiles the patterns of the embedded schemas.
- SPARQL literals escaped (ECHAR, `\uXXXX` for control characters), IRIs validated (IRIREF, strict end of string), language tags validated, numbers normalised, accent-folding patterns built character by character.
- Bounds: text 300 code points, 40 tokens, vocabulary 4,000 entries per list and 8 MiB of JSON, tree depth 3 and 40 nodes (stack guard at 200 levels before validation), values of 200 characters, `limit` 10,000, predefined queries 256 KiB. Bounded analysis time: pathological sentences tested on automaint and on a 4,000-class vocabulary.

## Size {#taille}

Measured on 2026-12-21 with `npm run size` (esbuild 0.21.5, minified, ESM):

| Entry point | Minified | gzip |
|---|---|---|
| `@qgi/core` | 103.3 KiB | 37.4 KiB |
| `@qgi/core/schema` (embedded schemas included) | 95.0 KiB | 29.4 KiB |

## Known differences with the reference {#ecarts}

| Difference | Effect | Follow-up |
|---|---|---|
| Unicode version: Node 22 follows Unicode 17, Python 3.13 Unicode 15.1 | a character assigned after 15.1 (about 9,000 code points) is a letter here, an unknown character on the Python side | expected; no difference on characters assigned on both sides (`qgi/tools/compare_ts_py.mjs --unicode`) |
| Strict end of string for IRIs, variables, language tags, prefixes | Python accepts a trailing "\n" (`$`); rejected here, as by the JSON schemas | intentional (`journal/L72/defauts.md`) |
| JSON numbers | `1.0` is a float in Python, an integer here (JSON.parse does not distinguish): `1.0` versus `1` in the SPARQL | no effect on SPARQL numeric comparisons; no case in the fixtures |
| Messages of tree type errors | the reference returns pydantic's text; here a short message with the path | same error path; not compared |
| Stricter tree reading | a boolean or integer written as text (`"true"`, `"100"`) is rejected here, converted by pydantic | documents conforming to the schema are identical |
