# QGI changelog {#qgi-changelog}

Versions of the `@qgi/core` package (name TO BE CONFIRMED, D-L72-01) and of the contracts (`contract_version`). Version rule: [ARCHITECTURE.en.md](ARCHITECTURE.en.md#versions). OntoForge changelog: `docs/guide/CHANGELOG.en.md`.

## Contracts 0.3.0 and @qgi/core (L75, Dec. 2026) {#core-l75}

- Vocabulary: `individuals` (individuals of a class loaded on demand: `items`, `total`, `complete`, `looked_up`); analysis: `individual_requests`, `individual_choices`, notes `individual_resolved` and `ambiguous_individual`; tree: `as_values` (`VALUES` rendering); events `qgi-individuals-loaded` and `qgi-individual-ambiguous`; constants `individuals` (20,000 threshold, prefix `LIMIT` 20); adapter `VocabularyProvider.individuals`.
- Core: `Vocabulary.withIndividuals`, `individualKey`, `parse(…, { picks })`; fixtures `individuals.automaint.json` (22 cases) replayed character for character, TS / Python property test extended.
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
