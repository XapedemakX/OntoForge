# 09. Queries: SPARQL translation, guided querying, endpoints {#requetes}

The `backend/ontoforge/queries/` package does three things: translate a SPARQL query written against the ontology into a query on the generated property graph (Cypher, Curiosity, GraphQL); build Sparnatural-style guided queries, including from a natural-language question; run a read-only query against a SPARQL endpoint or the local triplestore (chapter [10](10-triplestore-local.en.md)).

Sources read: `backend/ontoforge/queries/translate.py`, `backend/ontoforge/queries/builder.py`, `backend/ontoforge/queries/nl.py`, `backend/ontoforge/queries/endpoint.py`, `backend/ontoforge/queries/options.py`, `backend/ontoforge/queries/saved.py`, `backend/ontoforge/queries/competency.py`, `backend/ontoforge/queries/search.py` (L69: `logic_tree`), `frontend/src/screens/queries/logic.ts`, `backend/ontoforge/api/queries.py`, `backend/ontoforge/api/analysis.py`, `docs/CONTRACTS.md` §6. Translations run on `samples/automaint/automaint.ttl`.

## Files {#fichiers}

| File | Responsibility |
|---|---|
| `backend/ontoforge/queries/translate.py` | `translate(sparql, pg, onto) -> TranslationResult`: SPARQL → Cypher, Curiosity pseudo-code, GraphQL, loss notes |
| `backend/ontoforge/queries/builder.py` | `GuidedQuery` (root, steps, filters, selection, ordering), `validate_guided`, `to_sparql`, `Suggester` (suggestions driven by the ontology and shapes), `build_all`, `guided_from_sparql` |
| `backend/ontoforge/queries/guided.py` | L71: query tree (`GuidedQuery`, `Cond`…), `validate_structure`, `lower_logic`, `to_sparql` on a `Vocabulary`; pure (no ontology, no rdflib), re-exported by `builder.py` |
| `backend/ontoforge/queries/vocabulary.py` | L71: `Vocabulary`, reading of the QGI vocabulary (`qgi/contracts/vocabulary.schema.json`): labels, hierarchy, effective domains and ranges, navigation; same answers as `Suggester` |
| `backend/ontoforge/queries/vocabulary_export.py` | L71: `vocabulary_from_project` (ontology + shapes → vocabulary), `project_vocabulary` (cache per shared project instance) |
| `backend/ontoforge/queries/paths.py` | L71: `_Graph`, `_shortest`, `_var_for`, `_name_prop`, pure, shared by the search and the assistant |
| `backend/ontoforge/queries/predefined.py` | L71: QGI predefined queries: `check` (load-time checks with JSON path), `bind` (typed parameter binding); no route yet |
| `backend/ontoforge/queries/constants.py` | L71: shared constants (`qgi_constants.json`, copy of `qgi/contracts/constants.json`) |
| `backend/ontoforge/queries/nl.py` | natural-language question → `GuidedQuery`: deterministic pre-analysis, optional LLM, strict validation (`sanitize`), deterministic fallback; entry point `interpret` |
| `backend/ontoforge/queries/sparql_lock.py` | single lock for rdflib's SPARQL parser (`parse_query`, `parse_update`, `prepare_query`, `translate_parsed`); every parser call in the server process goes through it (L53, DF-B17) |
| `backend/ontoforge/queries/endpoint.py` | execution on a SPARQL endpoint: `query_form` (updates rejected), `force_limit`, `run_select`, `ping`, `graph_preview` |
| `backend/ontoforge/queries/options.py` | possible values known without an endpoint (individuals, `owl:oneOf`, `sh:in`, DataOneOf, PGModel enum) |
| `backend/ontoforge/queries/saved.py` | saved queries (project's `queries.json`, atomic write under lock) |
| `backend/ontoforge/queries/competency.py` | 5 to 10 competency questions generated from the PGModel, translated with `translate` |
| `backend/ontoforge/api/queries.py` | routes `/api/projects/{pid}/query/*` and `/queries/saved*` |

## SPARQL → property graph translation {#traduction}

```mermaid
flowchart LR
  S[SPARQL] --> P[rdflib prepareQuery → algebra]
  P --> IX[_Index: IRI → PGModel types, properties, edges via the source fields]
  IX --> T[_Translator.run: BGP, FILTER, OPTIONAL, UNION, aggregates, paths]
  T --> CY[Cypher]
  T --> CU[Curiosity C# pseudo-code, À VÉRIFIER]
  T --> GQ[GraphQL if simple read]
  T --> N["notes [perte] / [info] / [curiosity] / [graphql]"]
```

- Parsing: `rdflib.plugins.sparql.prepareQuery` (called through `queries/sparql_lock.py::prepare_query`, see the pitfalls) gives the SPARQL algebra; an unreadable query (or an update) gives `supported: false` and an `[erreur]` note, never an exception.
- IRI → PG mapping (`_Index`): through the PGModel `source` fields (`NodeType.source`, `PGProperty.source`, `EdgeType.source`), completed by the ontology (inverses, sub-properties, subclasses, transitivity). With Neo4j multi-labels, a parent class also matches the subtypes carrying its label.
- Translated subset (module docstring): BGP, FILTER (comparisons, regex, `CONTAINS`, `STRSTARTS`, `IN`, `BOUND`, `EXISTS`…), OPTIONAL, MINUS, UNION (Cypher), BIND, ORDER BY / LIMIT / OFFSET / DISTINCT, aggregates and GROUP BY / HAVING, paths `/ | ^ + * ?`, ASK.
- Caution rule: a class or property missing from the PG must never produce a wider pattern (superset). The translator then emits a pattern that returns nothing (`false`) and a `[perte]` note. A missing class whose subclasses are transposed is replaced by those subclasses (`[info]` note, equivalent to RDFS inference).
- Output: `TranslationResult` (`cypher`, `curiosity`, `graphql`, `notes`, `lossy`, `supported`, `variables`). Notes are prefixed `[perte]`, `[info]`, `[curiosity]`, `[graphql]`, `[erreur]`; `lossy` is true as soon as a `[perte]` note exists.

Run example (neo4j target): `SELECT ?v ?vin WHERE { ?v a am:Vehicle ; am:vin ?vin . FILTER(STRSTARTS(?vin, "VF")) } ORDER BY ?vin LIMIT 10` gives:

```cypher
MATCH (v:Vehicle)
WHERE v.vin STARTS WITH 'VF'
RETURN v.uri AS v, v.vin AS vin
ORDER BY vin
LIMIT 10
```

On the neo4j target, `am:Vehicle` is carried by three node types (`Vehicle`, `ElectricVehicle`, `CombustionVehicle`) that all have the `Vehicle` label (multi-labels): `backend/ontoforge/queries/translate.py::_Translator.node_pat` takes the union of the possible types, each one being "label" or "label and discriminator value", and simplifies it; here it reduces to the single label `:Vehicle`. Several labels give a `WHERE (v:A OR v:B)` condition. Before L52, this case gave `MATCH (v)` (every node, DF-B06). If a possible type had no label (the generator produces none today), the pattern would stay unfiltered with a `[perte]` note.

### EXISTS, NOT EXISTS and MINUS sub-patterns {#sous-motifs}

`backend/ontoforge/queries/translate.py::_Translator.sub_condition` translates the sub-pattern of `FILTER EXISTS`, `FILTER NOT EXISTS` (called by `exists_pattern`) and `MINUS` (called by `render_block`; `MINUS` is read as `NOT EXISTS`). While the sub-pattern is translated, `_sub_ctx` holds the nodes already bound outside:

- A type test `?v a C` on an outer node is not added to the type of `?v`: it becomes a condition, built by `type_predicate` with the same "label" or "label and discriminator" union as `node_pat`. On neo4j, where loading sets both the general label and the specific label (`targets/neo4j.py`), this gives `v:ElectricVehicle` or `NOT v:ElectricVehicle`. On curiosity (flattened type), it gives `(v:Vehicle AND coalesce(v.VehicleKind = 'ElectricVehicle', false))`: thanks to the `coalesce`, `NOT …` keeps the nodes that have no discriminator. A class missing from the PG gives `false`, with the `[perte]` note from `resolve_class`. A type test incompatible with the node's PG types (`_check_sub_types`, for example ElectricVehicle under CombustionVehicle: no common node type on neo4j, different discriminators on curiosity) keeps its predicate, but gets the same `[perte]` note as at top level (intersection that cannot be represented): `lossy = true`.
- If the sub-pattern adds nodes or relationships, the output is `[NOT] EXISTS { MATCH … WHERE … }` and the type predicates go into the `WHERE`.
- If the sub-pattern adds no node but carries conditions, it is anchored on an outer node: `NOT EXISTS { MATCH (v) WHERE v.vin IS NOT NULL AND … }`. Inside a sub-pattern, a property bound to a new variable is required (`IS NOT NULL`, or `size(…) > 0` for a list), because `NOT EXISTS { ?v am:vin ?x }` means "without a vin".
- If nothing translates, a `[perte]` note is added and the condition is `false`.
- Sub-pattern on an `OPTIONAL` variable that may be unbound (condition placed after the `OPTIONAL MATCH`, `_opt_keys`): `MINUS` keeps the row when the variable is unbound (disjoint domains, SPARQL 1.1 §18.5), hence `(v IS NULL OR NOT …)`. `EXISTS` / `NOT EXISTS` then evaluate the sub-pattern over the whole graph (§18.6): for a lone type test, `CASE WHEN v IS NULL THEN [NOT] EXISTS { MATCH (_any1) WHERE … } ELSE … END`. In other cases (relationship, property, `MINUS` that also touches another variable), a `[perte]` note is added.
- The sub-pattern does not leak (DF-B18): after rendering, `sub_condition` removes the nodes, properties, `BIND`s and blocks it created. An `OPTIONAL` inside the sub-pattern is ignored, which is exact for `EXISTS` / `NOT EXISTS` and for a `MINUS` whose `OPTIONAL` binds no variable of the main pattern; otherwise a `[perte]` note is added. A `BIND` on a main-pattern variable gives `[perte]`. A sub-pattern-only variable is out of scope (SPARQL 1.1 §18.2.1): no column with `SELECT *`; when named in the `SELECT`, it is `null`, with an `[info]` note.
- Under `NOT EXISTS` or `MINUS`, a sub-pattern made unsatisfiable by an element missing from the PG (class, property, new node with a missing type) gives `false` for the whole condition, with a `[perte]` note: a loss must never widen the result.
- A `MINUS` whose sub-pattern shares no variable with the main pattern removes nothing (SPARQL 1.1, §8.3.3): the condition is dropped, with an `[info]` note (`_Translator.pattern`, DF-B14).
- Curiosity pseudo-code: a lone type test becomes `.Where(n => …)` on the discriminator (`cs_type_check`). When the node type is enough to decide, the filter disappears (always true) or becomes `.Where(n => false)`. If the node has several possible types, or if the type test targets another node type that carries its label (multi-label subtype), a `[curiosity]` note is added and the output is marked partial. A filter on a node outside the traversal (`OPTIONAL` node) is not written: `[curiosity]` note and partial output. More generally, any `FILTER` not translated to the Query API marks the output partial. Any `EXISTS`, `NOT EXISTS` or `MINUS` not translated to C# (for example with a relationship) also marks the output partial ("Traduction partielle").
- Generic guard (`translate`, `_EMPTY_MATCH`): a Cypher containing a `MATCH` with no pattern, outside strings and backquoted identifiers (`_CY_STRINGS`), is never returned. The result is `cypher = null`, `supported = false` and a `[perte]` note.

Before L53 (DF-B12), these sub-patterns gave `WHERE [NOT] EXISTS { MATCH  }` (invalid Cypher) with no note. The type test also changed the type of the outer variable: the sub-pattern's class was lost, the C# filtered the wrong way round (`NOT EXISTS { ?v a am:ElectricVehicle }` gave an "= ElectricVehicle" filter) and false losses were reported.

The route `POST /api/projects/{pid}/queries/translate` (in `backend/ontoforge/api/analysis.py::translate`) recomputes the target's PGModel then calls `translate`.

## Guided querying {#guide}

`backend/ontoforge/queries/guided.py::GuidedQuery` (re-exported by `builder.py`) describes a "sentence": `root {var, class_iri}`, `steps` (property, direction, target class, optional, negated), `filters` (text, equality, regex, language, numeric and date ranges, value list), `select`, `order`, `limit`. `to_sparql` produces SPARQL 1.1 with the ontology's prefixes; `build_all` adds Cypher, Curiosity and GraphQL **by reusing `translate`** (no second translator).

`Suggester` offers, for a class, the valid outgoing and incoming properties (domain and range, subclasses, sub-properties, unions), filterable data properties and target classes, refined by `sh:class` when a shape says so. The `GET /query/suggest` route adds, for each target class, the number of known individuals (`options.known_count`).

### Natural language {#nl}

`backend/ontoforge/queries/nl.py::interpret`: (1) deterministic pre-analysis of the question's words against labels, `skos:altLabel` and local names (simple stemming, small fr → en lexicon); (2) if a real LLM provider is configured (not `mock`), a compact schema summary (`schema_digest`) and the hints are sent, and a `GuidedQuery` JSON is expected back; (3) strict validation of the JSON against the ontology (`sanitize`: steps fixed or removed, discarded terms in `unmatched`); (4) otherwise a fully deterministic fallback (`deterministic`: best classes, shortest paths between named classes). The question is untrusted text: it is fenced by `backend/ontoforge/assistant/untrusted.py::fence` before going to the LLM (chapter [11](11-assistant-krakie.en.md)). Without a usable provider, the route uses the fallback without error.

### Direct search {#recherche-directe}

`backend/ontoforge/queries/search.py` (L65, D-L65-01, CONTRACTS §26), without the assistant. `tokenize` splits the sentence (words, numbers, operators, quoted text) keeping positions; `_index` maps every label (all languages, `skos:altLabel`, split local name) to its folded key (`core.names.to_ascii`, lower case, -s/-x plural removed, `nl.STOP` stop words dropped); `_match` takes the longest run of words (5 at most), otherwise a word of a multi-word label when it names a single entity. `parse` builds the `GuidedQuery`: first class = root (otherwise an attribute's domain or a value's type), further classes through `nl._shortest`, attributes with operator and number before or after, known values as `in_values`; then `builder.to_sparql`, the only place where user text enters the query (escaped). Routes `GET /query/search/vocab`, `POST /query/search/parse` and `/query/search/live` in `api/queries.py`; `_executor(..., max_timeout_s)` caps the timeout (local and remote). Front: `frontend/src/lib/vocabComplete.ts`, `VocabCombo.tsx`, `vocabApi.ts`, `screens/queries/SearchBar.tsx`; the assistant input (`assistant-global/AssistantDock.tsx`) reuses the same combobox with `glossary=true`.

```mermaid
sequenceDiagram
  participant U as Input
  participant F as SearchBar
  participant B as /query/search/*
  U->>F: typing
  F->>F: local suggestions (cached vocabulary)
  F->>F: pause (delay 100 to 1,500 ms)
  F->>B: parse (or live when the box is ticked), previous request aborted
  B->>B: tokenize, _match, GuidedQuery, to_sparql
  B-->>F: tokens, SPARQL, result (200 rows, 3 s)
```

L67 (D-L67-01): tolerance (`STOP`, `PARTICIPLES`, `_loose` with `osa` and `tolerance`, first noun taken as a class, relation homonyms in `_Tok.alts`, unknown value after a relation as a `regex` through `accent_regex`), total through `count_query`, "Search" tab and local triplestore by default on the front, `CodeEditor` completion (`completions`, `lib/sparqlComplete.ts`). Token CSS classes are prefixed (`qs-r-<role>`, `qs-u-<use>`): a bare name such as `step` or `class` clashed with global styles.

L71 (D-L71-01): `parse(text, vocabulary, …)` and `vocab(vocabulary, …)` only read `queries.vocabulary.Vocabulary`; routes get it through `vocabulary_export.project_vocabulary(load_shared(pid))` (computed once per `project.json` version). Each note is `{code, params, text}` (`search.NOTE_CODES`): the API keeps `notes` (texts, current screen) and adds `notes_detail`; each token also carries `start_utf16` / `end_utf16`. Stop words, allowed typos and bounds come from `qgi/contracts/constants.json`. Equivalence proven by `backend/tests/test_l71_vocabulary_reference.py` (73 sentences and 17 trees replayed on the vocabulary file alone; `Vocabulary` answers equal to `Suggester`'s on automaint and trap).

L95 (D-L95-02): `search._extend_labels`, called just before `_finish`, extends each run of tokens of the same entity (same role, same IRI) with the neighbouring free stop words that continue one of its terms (labels, split local name, alternative labels), word by word through `stem`: "made BY", "fabriqués PAR", "HAS model". Before, `_key` removed these words from the index key and only "made" was coloured. Display only: query, notes and unmatched words unchanged (`test_extension_is_display_only`). Front: `screens/queries/readingSpans.ts` (and `qgi/packages/ui/src/reading.ts`) merges neighbouring tokens with the same role, IRI and use, separated by spaces, into one mark; UTF-16 positions when the API gives them. TypeScript port: `extendLabels` (`parse.ts`).

L86 to L89, text values: a single value becomes a "contains" (or "equals") criterion with `fold`, which keeps the typed text and yields the same `REGEX` as before; if the property is not textual, the `regex` filter is kept (`search._text_value_filter`). Mixed values (L87, D-L87-01): after a relation, known individuals are read as exact IRIs and only unknown words stay as text, joined in an OR group (`_mixed_filter`); above 18 unknown words, or for a word longer than 200 characters, everything stays as text. A value that is too long is truncated to 200 characters with the `result_widened` note (rejected for "equals", `_clip_value`). The "name" attribute of a class (L88, L89, `paths._name_prop`) is, among text attributes with a name-like local name, the one closest to the class (`brandName` before the inherited `displayName`); on a tie, the smallest IRI, whatever the language.

L96: the negation (`constants.json`, `negation`: "sans", "pas", "non", "without", "not") is looked for before the entity (`_neg_before`, stop words tolerated) and between a relation and its values (`_neg_between`). A negated step that carries criteria or other steps moves to `logic` as a negated related condition (`_nest_negations`), since a filter is meaningless on a negated variable; a bare negated step stays a `Step(negated=True)`. A negation word left free becomes "not recognised" in `_finish`. `_values_by_range` reads a class / individual word by the range of the relation (individuals to load are asked through `wanted`); `_full_labels` prefers the relation whose label is written in full. Limit: a negation before an attribute with no value ("vehicles without mileage") is not applied, it is reported.

A negation that has received its value is closed (`closed`, SEC-L96-01): `var_for_class`, `var_for_prop`, `attach` and the choice of a relation's source ignore it, so the rest of the sentence applies to what is searched. With a negation, a relation is never taken backwards if a cited class carries it. A negated link whose value cannot be searched or is truncated is removed and reported. `_number_op` keeps "over 1000" away from typo matching.

L97: a relation followed by a value (`forward`) is no longer taken backwards when a cited class carries it, unless the value is itself a source of the relation (`subject`). "made by renault made by toyota" therefore gives the intersection.

L97 (D-L97-01): `search.vocab` gives each class its ancestors (`up`) and each relation or attribute its effective domain and range (`dom`, `rng`: list of unions, all required; absent when undeclared or approximate). `vocabContext` (`frontend/src/lib/vocabComplete.ts`, `qgi/packages/core/src/complete.ts`, same code) reads the words before the caret and `contextFit` ranks: 0 fits, 1 possible or undetermined, 2 does not apply. Typo matches stay behind; below three letters, so does the start of an inner word. Nothing is removed, only the order changes (and so what fits in the 8 places). Limit: a domain given only by a SHACL shape counts as undetermined.

L68: `_value_groups`, `_group_value`, `any_of`, `sep` tokens; `tests/test_l68_search_or.py::test_every_generated_sparql_parses` runs every acceptance sentence through rdflib and Oxigraph: add any new phrasing there.

Pitfalls: token `start`/`end` positions refer to the analysed text, not the current input (the front keeps that text with the analysis); the "word of a multi-word label" fallback scans the whole index (fine up to a few thousand labels, À CONFIRMER beyond); `nl.FR_EN` is not used here (lexicon specific to the bundled sample).

### Combined criteria: AND, OR, NOT, linked condition (L69) {#logique}

`GuidedQuery.logic` (`backend/ontoforge/queries/builder.py`, class `Cond`) maps a variable of the sentence to a tree of criteria. It is ANDed with the linear `filters`, which keep their pre-L69 form.

| Node `Cond.type` | Fields | Meaning | SPARQL output (`_Logic.expr`) |
|---|---|---|---|
| `group` | `items`, `ops` ("and" / "or" between item i and i+1, "and" by default), `negate` | combination; AND binds tighter than OR | each run of "and" in brackets, then `\|\|`; NOT → `!( … )` |
| `filter` | `filter` (a `QFilter`, `var` ignored), `negate` | "has at least one value that…" | `EXISTS { ?s :p ?x . FILTER(…) }`; NOT → `NOT EXISTS`; without a property ("is one of"): `?s IN (…)` |
| `related` | `path` (1 to 3 `PathHop`: property, direction, class), `where` (group on the end of the path), `negate` | "whose model is made by…" | `EXISTS { typed path . FILTER(where) }`; NOT → `NOT EXISTS` |

```mermaid
flowchart LR
  E[Builder.tsx: CondBox, GroupView, RelView] --> L[logic.ts: boxToG]
  L -->|all AND| F[linear filters]
  L -->|otherwise| G["logic {var: Cond}"]
  G --> V[validate_guided: _check_logic, bounds]
  V --> W[lower_logic: all-AND group → filters]
  W --> S[to_sparql: bracketed FILTER per variable]
  S --> T[translate: Cypher WHERE AND/OR/NOT + EXISTS]
```

- **Exactness.** Each criterion is an `EXISTS`, defined even for a multi-valued or missing property; the subject variable is always bound. No expression can raise a SPARQL error, so logic stays two-valued and `!(…)` is the exact negation (checked by `tests/test_l69_guided_logic.py`, cases "not A" and "not (A or B)"). `UNION` is never needed.
- **Backward compatibility.** `lower_logic` turns an all-AND group of simple criteria back into `filters`: the SPARQL is then identical to the pre-L69 output (`test_flat_and_tree_lowers_to_linear_filters`). The front does the same (`model.ts::toGuided`, `isFlat`): a saved linear query has no `logic` key. `SavedQuery` and the `queries.json` annex of a `.krk` read both forms (optional field).
- **Case and accent folding.** `QFilter.fold` (new, false by default): "contains" and "equals" on text go through `search.accent_regex` (same pattern as the L68 free search), `REGEX(STR(?x), "…", "i")`, anchored `^…$` for "equals". The front sets `fold: true` on every new text criterion; an old query keeps `CONTAINS(LCASE(…))`. A text with nothing searchable (symbols only) gives 422 "Rien de cherchable".
- **Bounds** (`builder.py`, D-L69-01): `MAX_LOGIC_DEPTH` = 3 group levels (a node's criteria = 1, sub-group or linked condition = +1), `MAX_LOGIC_NODES` = 40 nodes, `MAX_PATH_HOPS` = 3, `MAX_LOGIC_VALUE` = 200 characters, `MAX_LOGIC_VALUES` = 100 values; beyond → `GuidedError` → 422. IRIs go through `_Terms.iri` (strict IRIREF and PN_LOCAL), texts through `_Terms.string`. Read-only mode and rate limit unchanged.
- **Internal variables**: `_Logic.fresh` (`?brand_1`, `?modelYear_3`…), never clashing with the user's.
- **Targets.** Cypher: `translate` renders the `EXISTS` as `EXISTS { MATCH … WHERE … }` and keeps bracketed `AND` / `OR` / `NOT`; the test compares the number of `||`, negations and sub-patterns between SPARQL and Cypher. Curiosity: a `FILTER` with `EXISTS` is not translated into the Query API (`[curiosity]` note, partial output, `À VÉRIFIER`): filter in C# after the traversal. GraphQL: no query (not a simple read).
- **From the free bar**: `search.logic_tree` (routes `parse` and `live`, field `guided_tree`) turns each text "one of the values" filter (alternating REGEX) into an OR group of simple folded criteria. L95 (D-L95-01, Jerem's decision "one checked group"): an `in_values` of several known individuals stays ONE "is one of" criterion with all its values (`as_values` false in the tree), placed in the variable's group; before L95 it became an OR of one-value criteria, shown as two "Brand is one of" boxes with one ticked value each. OR therefore only joins different criteria (known values OR the text of an unknown value, texts together). Same set of rows (`test_free_sentence_rebuilds_an_or_tree`, `backend/tests/test_l95_recherche.py`). TypeScript port: `logicTree` in `qgi/packages/core/src/parse.ts`. The bar keeps its "one of the values" rule; "Open as guided sentence" (`SearchBar.tsx`) takes `guided_tree` when present.
- **Front**: `frontend/src/screens/queries/logic.ts` (pure functions tested by `frontend/tests/l69_guided_logic.test.mjs`: `addTo`, `toggleOp`, `removeAt`, `moveAt`, `groupWithNext`, `ungroupAt`, `mapBox`, `mapCond`, `boxToG`, `condFromG`, `stateText`); `Builder.tsx` (`CondBox`, `CondItem`, `GroupView`, `RelView`, `CondAdd`, `Sentence`). Announcements go through an `aria-live` region (`data-testid="q-live"`); every action (toggle, add, remove, move, NOT) is a button, no drag and drop.

## Running on an endpoint {#endpoints}

`backend/ontoforge/api/queries.py::_executor` picks the executor: local triplestore (`endpoint: {kind: "local"}`), temporary endpoint entered inline (`InlineEndpoint`, never saved nor logged) or an endpoint saved in the settings (`endpoint_id`, else the active endpoint; none → 409).

Safeguards in `backend/ontoforge/queries/endpoint.py`:

| Safeguard | Implementation |
|---|---|
| Read-only | `query_form` parses the query with rdflib's SPARQL parser; if it only parses as an update → 403, unreadable → 422. No network call in these cases |
| `LIMIT` | `force_limit` caps the top-level `LIMIT` to `limit + 1` (or adds it); `_scan` and `_top_level` skip comments, strings, IRIs and subqueries. `HARD_LIMIT` = 5000. The extra row is used to detect truncation |
| Timeout | the endpoint's `timeout_s` (1 to 300 s, 30 by default); exceeded → 504 |
| Outgoing calls | `make_client` = `netguard.client`: private addresses rejected and address checked after resolution when protection is on (chapter [16](16-securite.en.md)) |
| Secrets | `basic` or `bearer` authentication built by `_auth`; the secret is encrypted in the settings and appears in no message |
| Error messages | with protection on, neither the start of a host's response nor a saved endpoint's address in the error (D-L41-01) |

`graph_preview` builds a `{nodes, edges}` preview (300 nodes at most) from the result columns and the guided query's steps.

### Predefined queries and named endpoints (L74) {#predefinies}

Instance configuration file read by `backend/ontoforge/queries/instance_config.py::load` (never raises: an invalid entry is ignored, `Notice(path, message, line, file)`), kept in memory (`current`, `reload`). Execution by `backend/ontoforge/queries/named_endpoints.py::execute`: `localstore.runner.guard` (update and `SERVICE`: 403), SELECT and ASK only, `bounds`, then project triplestore (`host`) or HTTP call (`sparql-http`) through `netguard.guarded_client(…, strict=True)`: SSRF check without internal exemption, even in local use, redirects refused, `Accept-Encoding: identity`, response read in chunks and bounded, total timeout bounded. Routes: `GET /query/predefined`, `POST /query/predefined/{qid}/run` (`predefined.bind`, 422 errors `{detail, path, parameter}`), `GET /query/endpoints`, `config_endpoint` of `POST /query/run`, `GET|POST /api/admin/query-config[/reload]`. The embedded JSON Schema validator `schema_lite.py` replaces `jsonschema` (development dependency only); parity tested. Screen: `frontend/src/screens/queries/Predefined.tsx`, pure logic `predefined.ts`. Details and rule table: `docs/qgi/ARCHITECTURE.en.md`, section "Instance configuration".

### Individuals loaded on demand (L75) {#individus}

Free search replaces the value regex with known individual IRIs (`VALUES ?var { … }` ) when the relation fixes the expected class ("model made by renault or toyota": `madeBy` has range `Brand`). Code: `queries/individuals.py` (pure: count, page and prefix queries, label cleaning, `IndividualCache`), `queries/individuals_load.py` (loading through the caller's executor, session cache), `queries/vocabulary.py` (`with_individuals`, `individual_key`), `queries/search.py` (`_individual_filter`). Route `GET|POST /query/individuals`, `picks` and `refresh_individuals` on the search routes. Threshold `ONTOFORGE_INDIVIDUALS_MAX_COMPLETE` (20,000); above it, prefix search. A word with no individual is searched as text; in a sentence mixing known and unknown words, known ones stay exact IRIs ([direct search](#recherche-directe), L87). Same label twice: never an automatic pick (`ambiguous_individual`). Details: `docs/qgi/ARCHITECTURE.en.md`, section "Individuals loaded on demand".

### Object card (L100) {#objet}

`queries/objects.py` reads a resource with four or five SELECTs: types and literals; links counted by direction and relation; recount of incoming links whose inverse relation is already an outgoing link; first six objects per relation; labels and types of those objects. A failure on links keeps the attributes on screen (`links_error`). Route: `POST /query/object` (`api/queries.py::object_card`), same checks as `/query/run`.

On screen, `ObjectPanel.tsx` provides three things: `ObjectScope` (the source of the objects shown below it), `ObjLink` (a text that opens the card) and `ObjectPanel`. The logic without interface is in `objects.ts`. To make a new object clickable: `<ObjLink iri={…} label={…}>`. Outside the Queries screen, `ObjLink` renders its text only.

In QGI, `Backend.object` answers the route with `qgi/packages/core/src/objects.ts`; `objects.test.ts` compares queries and results with Python.

### Guess it (L77) {#devinette}

Tab on by default since L85 (Jerem's decision on 20 Dec, D-L77-01); `ONTOFORGE_AKINATOR=0` turns it off (`GET /api/features/akinator` then returns `enabled: false`, the step route 404). Shared reader: `flag_enabled(name)` in `backend/ontoforge/api/system.py` (absent or empty = on; `0`, `false`, `no`, `off`, case-insensitive, turn it off; any other value turns it on). Client side, `fetchAkinatorFlag()` (`screens/queries/akinator/api.ts`) starts with Krakie's flag in `KrakiePresenceProvider`: the tab is known before the Queries screen shows. Code: `queries/akinator.py` (pure: candidates × attributes table, one bit mask per question, binary-entropy choice, `to_guided`), `queries/akinator_load.py` (bounded paged SPARQL extraction, `TableCache` per account, project, source, class and language: 8 tables, 5 min), `api/akinator.py` (route `POST /query/akinator/step`, same checks as `/query/individuals`, `heavy` rate family), `frontend/src/screens/queries/akinator/`. Bounds: 5,000 candidates, 60 answers, 12 attributes, 8 relations, 200,000 rows, 25 s. L95 (D-L95-03): a cap reached by the local triplestore child arrives as `endpoint.CappedError`; `build_table` then halves the page (300 individuals at first, 25 at the smallest) or the batch of target labels (150, then 20), and stops at the smallest batch with `AkinatorError(TOO_HEAVY, 503, "too_heavy")` (clear message, never the child's raw code); target labels stay optional (local name shown). The cause of Jerem's "code -6" error was not volume: see [chapter 10](10-triplestore-local.en.md#plafonds). Answer values are never interpolated: they are compared in Python; the equivalent SPARQL is rendered by `builder.to_sparql`. Contract sheet: `lots/L77.md`.

## Libraries {#librairies}

| Library | Version | Why |
|---|---|---|
| rdflib | 7.1.1 | SPARQL 1.1 parser and algebra (`prepareQuery`, `parseQuery`, `parseUpdate`) |
| httpx | 0.28.1 | HTTP client to endpoints (wrapped by `netguard`) |
| pydantic | 2.10.3 | `GuidedQuery`, `TranslationResult`, `QueryResult` |
| pyoxigraph | 0.5.13 | local triplestore; L69: checks that every combined SPARQL parses and runs (tests) |

## Decisions {#decisions}

- D-018: Curiosity translation is the second feature cut when time runs short; it stays `À VÉRIFIER` pseudo-code.
- D-L15-01: Sparnatural-style guided querying (CONTRACTS §6).
- D-L95-01: known values of one variable form a single "is one of" criterion; D-L95-02: multi-word label highlighted whole; D-L95-03: lighter Guess it, caps unchanged (see `journal/decisions.md`).
- D-L87-01: mixed values, known ones as exact individuals, unknown ones as text; D-L89-04 and 05: text value capped at 200 characters, "name" attribute tie broken by IRI.
- D-L96-01 to 03: negation in the free bar, class / individual word read by the range of the relation, relation label written in full.
- D-L69-01: combined criteria in the guided sentence (AND by default, depth 3, NOT = "no value / no linked entity matches", form of the readable sentence) (À CONFIRMER).
- D-L68-01: "either value" (or/ou/,/"/", and/et read as or) (À CONFIRMER).
- D-L67-01: tolerant search, single entry point, local source by default, progressive results (À CONFIRMER).
- D-L65-01: deterministic direct search, live results off by default (À CONFIRMER).
- D-L41-01: outgoing address protection as soon as authentication is on; error messages without host details.

## Pitfalls and limits {#pieges}

- No reasoning on the endpoint side: `?x a C` does not return instances of subclasses; guided querying offers `subclasses: true`. Sub-properties are not expanded in the executed query.
- Variable predicate (`?s ?p ?o`): no property graph equivalent (relationship types are schema); triple ignored with a `[perte]` note.
- Edge properties (de-reified R01): a property carried by a relationship is not rewritten automatically; `[perte]` note.
- Curiosity: the output is Query API pseudo-code; the reference documentation is in `CURIOSITY_DOC`. Nothing is run against Curiosity.
- `MINUS` is translated as `NOT EXISTS` when both patterns share a variable. If a shared variable is bound on one side only by an `OPTIONAL`, the equivalence is not checked.
- A `FILTER` that mentions a variable bound only by an `OPTIONAL` is placed after the `OPTIONAL MATCH`, in `WITH * WHERE …` (`render_one`, DF-B15); before L53, it went into the first `WHERE`, where the variable does not exist yet (invalid Cypher).
- Curiosity: an `EXISTS` or `MINUS` sub-pattern that contains a relationship is not translated in the C# pseudo-code (`[curiosity]` note, output marked partial); only a lone type test on a node is ([sub-patterns](#sous-motifs)).
- On neo4j, a relationship to a subtype (`?o am:concerns ?v . ?v a am:ElectricVehicle`) gives a false `[perte]` "Relation incompatible" note (DF-B16, open): relationship resolution ignores the labels carried by subtypes.
- The column order of a `SELECT *` is not deterministic from one run to the next (iteration order of a set of variables); it existed before L53 and no test depends on it. To be fixed if a client reads columns by position.
- rdflib's SPARQL parser (pyparsing) is not reentrant (DF-B17, fixed in L53): two simultaneous parses failed at random (422 "invalid SPARQL: Param.postParse2() missing…" on a valid query). Every call to `parseQuery`, `parseUpdate`, `prepareQuery` or `translateQuery` therefore goes through `queries/sparql_lock.py` (reentrant lock, held for the duration of one parse, never during execution or a network call). A new direct parser call breaks `test_b17_no_sparql_parser_call_outside_the_lock`, which reads every file of `backend/ontoforge` (`__init__.py` and `conformance/_owlrl_core.py` included; only the four child-process scripts are excluded, by name) and also refuses `prepareUpdate`, `translateUpdate`, renamed imports, `from rdflib.plugins.sparql` outside the three files that import only the algebra, and `.query(` / `Graph.update(` outside Oxigraph. Not covered by the guard: third-party libraries that call the parser themselves. pySHACL runs in the server for the meta-validation in `editing/files.py`; zero parser calls measured for those inputs (user shapes are data, the meta-shape has no SPARQL constraint, `advanced=False`), checked by `test_b17_pyshacl_in_the_server_does_not_reach_the_sparql_parser`, which counts parses at the grammar entry points (`Query.parseString`, `UpdateUnit.parseString`, shared by every copy of `parseQuery`) and whose positive witness `test_b17_counter_sees_graph_query_calls` proves the counter sees a `Graph.query`. If that changes (advanced mode, a SPARQL constraint in the meta-shape), wrap the call in `sparql_lock.LOCK`. Measured cost: 4.8 ms per parse of a simple query (5.2 ms before, a meaningless difference); 5 simultaneous threads: median 24 ms, each waits for the others, as under the interpreter's global lock (the total time for 500 parses is the same).
- L69: two criteria on the same attribute in an all-AND group become linear filters again and share the same value (pre-L69 form); as soon as an OR or a NOT is involved, each criterion is an independent `EXISTS` ("one value matches A and one value matches B"). The difference only shows on a multi-valued property. Criteria of an optional node are rendered inside its `OPTIONAL`, like filters.

## How to add… {#comment-ajouter}

**…a SPARQL construct to the translator.** Find the algebra node in `_Translator.run` (or the matching block method), produce the Cypher clause, and call `self.lost(...)` for anything not equivalent: an unhandled construct must give a note, never a wider result. Add a case in `backend/tests/test_translate.py`.

**…a guided filter kind.** Extend `QFilter.kind` in `builder.py`, render it in `to_sparql`, validate it in `validate_guided`, and accept it in `nl.sanitize` (`_bad_filter`) if the LLM may propose it. The front has its own filter list (chapter [15](15-front.en.md)).

**…an endpoint kind.** Add a body model in `api/queries.py`, a branch in `_executor` returning `(id, function(sparql, limit) -> QueryResult)`, and keep the same safeguards (read-only, `LIMIT`, timeout, `netguard`).

**…a node to the logic tree (L69).** Extend `Cond.type` in `builder.py`, bound it in `_check_logic`, render it in `_Logic.expr` with no expression that can raise an error (otherwise `!(…)` is no longer an exact negation), add it to `logic.ts` (`condToG`, `condFromG`, `condText`) and to `Builder.tsx`; add a hand-counted case to `tests/test_l69_guided_logic.py::CASES`.
