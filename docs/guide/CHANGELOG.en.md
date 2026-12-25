# Changelog {#journal-des-versions}

Format: by version, what changes for the user, then the detail per work package. Sources: reports `journal/L*/rapport*.md`, reviews, `journal/decisions.md`. Work packages are described in `lots/`.

## L101: security fixes (Dec 2026) {#l101-securite}

- Stronger read-only check on queries: a federated query (`SERVICE`) is refused however it is written.
- PDF reading: pypdf library updated (7.2.0, CVE-2026-150312).

## L100: details of an object in queries (Dec 2026) {#l100-objet}

- **Clicking an object opens its details**: attributes, links and the objects that point to it, to the right of the results; full screen on a phone. From the table, the cards, the graph, the sentence, guided search and the guessing game. See [Details of an object](utilisateur.en.md#requetes-objet).
- Move from one object to another with a back button; "Search from this object" fills in guided search.
- **Fixed**: Enter typed right after the sentence did not run the query (the pending analysis cancelled it); the suggestion list stayed open over the results.

## L98: website redesign (Dec 2026) {#l98-site}

- The website no longer links to the repository nor invites visitors to install locally: the repository will not stay public.
- The documentation useful to a visitor is hosted on the site (12 pages per language, taken from this guide), with new screenshots.
- Details: `journal/L98/rapport.md`.

## L97: class-aware autocompletion, clean-up (Dec 2026) {#l97-autocompletion}

- **Autocompletion takes the classes already written into account**: after "Part", "part" offers the relation "part of" first; after "Model", "ma" offers "made by" first. Right after a relation, what it expects comes first ("made by bra": Brand). What does not apply to the sentence is still offered, at the bottom of the list. Same rule in the query bar, the assistant input and `<qgi-view>`.
- **The same relation written twice** ("made by renault and made by renault or toyota") keeps what both have in common, instead of returning nothing.
- **Guide**: the screenshots of the Queries screen show the current screen.
- Clean-up with no visible effect: unused code and styles, imports, lighter Docker and Cloud Run images, old journal screenshots.

## L96: negation and ambiguous words in search (Dec 2026) {#l96-negation}

- **Negation works in the bar**: "Model without made by renault" no longer fails; "not made by renault" and "pas fabriqués par renault" no longer return the Renault models but all the others, including those with no brand recorded. Words understood: sans, pas, non, without, not; also with several values ("not made by renault or toyota") and on a number ("not more than 1000").
- **A negation that is not applied is always reported** under the bar ("Not taken into account: not"), "pas" and "sans" included.
- **Word that is both a class and a value**: "made by engine" looks for the brand "Engine", since the relation expects a brand. "has engine" stays the class.
- **"part of" written in full** is the relation of the graph, highlighted as one block, when it can apply to the classes of the sentence.
- **Sentences with several relations**: "not made by renault made by toyota" and "not made by renault not made by toyota" give the right result. "mileage over 1000" is read as a number, no longer as a relation. A value that cannot be searched is never negated: it is reported.
- **Documentation checked** against the code (guide, API, architecture, dev, QGI, rules, skills); what was not checked is listed in `journal/L96/revue-doc.md`.
- Decisions D-L96-01 to 04. Detail: `journal/L96/rapport.md`.

## L95: search and Guess it fixes (Dec 2026) {#l95-corrections-recherche}

Three reports from Jerem on the Queries screen (automaint project).
- **One checked group**: "Model made by renault or toyota" now gives, in guided search, ONE "Brand is one of" criterion with Renault AND Toyota ticked, no longer two criteria joined by OR. OR only joins different conditions (known value OR the text of an unknown value).
- **Multi-word labels highlighted whole**: "made by", "fabriqué par", "has model", "assigned to" are coloured as one piece in the sentence reading, typed or picked from autocompletion. The query does not change.
- **Guess it**: the error "The query was stopped on the local triplestore (memory or CPU time capped, code -6)" came from address reservation by the database threads when it opens, at random, not from the data. The triplestore child reserves fewer addresses and such a failure is replayed once; Guess it loads in smaller batches if the source hits a cap and stops with a clear message ("pick a smaller class or try again"). Memory and CPU caps unchanged.
- Decisions D-L95-01 to 03. Detail: `journal/L95/rapport.md`.

## L94: fixes from the second security review of the code provider (Dec 2026) {#l94-correctifs-secu-llm-code}

- **SEC-L93-03**: without authentication, the PC-mode exception no longer opens on the `ONTOFORGE_LOCAL_PC_PORT` variable alone: the guard must actually be mounted by the launcher and the instance must listen on 127.0.0.1 only (never in a container).
- **SEC-L93-02**: an address written with a letter from another script (Cyrillic "а" instead of "a") or a non-ASCII character can no longer be approved, in the code as in the settings; invisible blanks (U+2800, U+3164…) are flagged; the approval confirmation lists the code's addresses, host written as ASCII. An international domain is written in punycode (`xn--…`).
- **SEC-L93-01**: the code can no longer delay or crash the server through the objects it receives (usage, cancellation); its errors stay masked.
- **Low findings**: approval without the configuration fingerprint refused (422); identifiers with a trailing newline refused; stronger approval signature (earlier approvals must be made again); wider secret setting names (`key`, `auth`, `pass`, `cookie`, `jwt`…); at most 4 concurrent calls per project; configurable execution log archives.
- Decisions D-L94-01 to 07. Detail: `journal/L94/rapport.md`.

## L93: fixes from the security review of the code provider (Dec 2026) {#l93-correctifs-secu-llm-code}

- **SEC-L90-01**: on an instance **without authentication**, code providers are refused even with `ONTOFORGE_CUSTOM_LLM=1`, except in PC mode (address and origin guard) or with the override `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1`; the screen explains it and a warning is written at startup.
- **SEC-L90-05**: code that holds invisible, bidirectional or control characters, a non-ASCII identifier or a line over 500 characters can be neither approved nor run; the editor makes these characters visible; approval takes two steps (full fingerprints, number of lines, variables, settings, scope, "I have reviewed" box).
- **SEC-L90-10**: the approval also covers the configuration (variables read, settings, model, timeout, scope) and is signed by the instance: changing one of them, or ticking the "scope" box, requires a new approval; renaming does not.
- **SEC-L90-02, 09, 04**: errors from the code stay bounded by the timeout and masked; deeply nested code gives a clear diagnostic (no more error 500); declared usage is bounded.
- **SEC-L90-06, 07**: pip, Python and network proxy variables cannot be declared; a secret is refused in the settings; wider masking.
- **SEC-L90-03, 08, 11**: an approval withdrawal is never undone by a simultaneous action; admin log written after the save and execution log (who, when, which provider, no content); at most 2 simultaneous calls per provider, automatic switch-off after 3 timeouts in a row.
- Decisions D-L93-01 to 07. Details: `journal/L93/rapport.md`.

## L90: code-based custom LLM provider (Dec 2026) {#l90-llm-code}

- **Jerem's request (20/12)**: write the code of an LLM provider in Python (AWS Bedrock, Lambda function…) and add the packages it needs. Inspiration: Curiosity's code provider.
- **New** (Settings > LLM > "Code providers (project)", administrators): Python editor, templates (minimal, OpenAI-compatible, Bedrock, Lambda), "Test the provider" with compilation diagnostics, SHA-256 fingerprint approval, activation, "Provider scope: let the other project members use it" checkbox. Instance packages: install from a list or import `.whl` wheels only (fingerprint shown; index hashes checked by pip and shown).
- **Tied to the project**: the provider follows the project (sharing, `.krk` export by the owner or an administrator) and serves **only in that project**, even for an account with access to other projects. Imported, shared or changed code stays **inactive** until an administrator of the instance has read and approved it (SHA-256 fingerprint).
- **Identifier derived from the name**: accents are stripped ("Écho" gives `echo`) for new providers and endpoints; existing identifiers do not change.
- **Off by default**: `ONTOFORGE_CUSTOM_LLM=1` turns it on. The code runs inside the server, with no sandbox: an independent security review was made, fixes in L93. Decisions D-L90-01 to 08. Details: `journal/L90/rapport.md`.

## L92: fixes from the second L91 security review (Dec 2026) {#l92-correctifs-secu-pc}

- **SEC-L91-08**: in PC mode, any API request (`/api/…`, reads included) sent from another website (`Sec-Fetch-Site` `cross-site` or `same-site`) is refused (403); an `/api/` websocket from another origin is closed. The OntoForge page still opens from a link; curl and scripts (without these headers) are unchanged.
- **SEC-L91-09**: the PC launcher also ignores inherited `ONTOFORGE_CORS_ORIGINS`, `ONTOFORGE_ALLOW_PUBLIC_NOAUTH` and `ONTOFORGE_PROXY_HOPS`.
- **SEC-L91-10**: the guard port accepts ASCII digits only; the project identifier of the landing URL is checked as a whole.
- SEC-L91-04 and 06, and the publishing hardenings R1 and R2, stay open until the first publication (D-L92-02, D-L92-03).
- Detail: `journal/L92/rapport.md`.

## L89: fixes from the L86/L87 security review (Dec 2026) {#l89-correctifs-secu}

- **SEC-L87-01**: the search's accent-folding pattern merges any run of spaces and typed signs into a single element; ordinary searches return the same results.
- **SEC-L87-02**: a backslash followed by "u" in a value is searched as typed, never re-read as an encoded character.
- **SEC-L87-04**: an unknown word longer than 200 characters is bounded at analysis (same bound as "Resume as guided sentence"): truncated with the note "Not taken into account… the result may be wider", refused for "equals". No more error when resuming as a guided sentence.
- **SEC-L87-03** stays open, by Jerem's decision.
- **Name property on a specificity tie**: decided by IRI order, the same in every language.
- Detail: `journal/L89/rapport.md`.

## L88: three search fixes (Dec 2026) {#l88-corrections-requete}

- **"mann" found nothing in French**: a class's name property was picked by the alphabetical order of labels, hence by language ("nom affiché" before "nom de la marque"). A brand was searched in `displayName` (inherited from Party) instead of `brandName` (the brand's own). The pick is now the name-like attribute **most specific to the class**, in every language; with no more specific attribute (garage, customer) nothing changes.
- **Guided checklist**: a ticked value missing from the proposed list was shown by the end of its IRI (`brand_renault`); it now shows the individual's label ("Renault").
- **"equals" (test `test_equals_is_anchored_and_folded`)**: not a regression. Since L86 the filter is `equals` + case and accents ignored (readable in the guided editor) instead of `regex`; the SPARQL is still the anchored `REGEX(STR(?v), "^…$", "i")`. The test expected the old kind: it now checks the kind, the anchoring in the SPARQL and the rows (case, accents; prefix and suffix refused).
- Detail: `journal/L88/rapport.md`.

## L91: OntoForge on your PC (Dec 2026) {#l91-pc}

- **Security (L91 review, SEC-L91-01 to 03 fixed)**: in PC mode the API refuses any `Host` other than `127.0.0.1`, `localhost`, `[::1]` with the instance port (protection against DNS rebinding), any write from another origin (different `Origin`, cross-site `Sec-Fetch-Site`), and closes `/docs`; the browser is opened on an address rebuilt from the checked port (no longer read from `instance.json`); the stop signal no longer follows a symbolic link; Java is looked up by absolute path or in a PATH without relative entries. SEC-L91-04 to 06 (build chain) stay open until the first publication.
- **Distribution**: no zip; the `OntoForge.exe` folder goes into `dist/windows/` through Git LFS, only when the manual workflow is run with `commit_to_repo` (decision D-L91-06). The publication script never pushes an LFS pointer.

- **New**: a local version with no account and no Internet, with an example ready to query. Windows: `OntoForge.exe` (double-click, bundles everything: no Python, no Docker). Linux and macOS: `deploy/pc/ontoforge-pc.sh`. Built on demand, nothing is published. How-to: the "OntoForge on your PC" guide.
- Listens on **127.0.0.1 only**, free port from 8088, no telemetry; data in a single folder (`~/OntoForge`, backup by copy); clean stop (window, `q`, Ctrl+C or `--stop`), without killing any other process.
- Opens the project **AutoMaint (exemple sur ce PC)** on the Queries screen, with the demo data loaded in the local triplestore. Same features as the online version (Guess game and single Krakie included).
- Code: the isolated child processes (SHACL, queries, inference) now run on Windows and inside the executable (`childproc.py`); Linux is unchanged. On Windows the memory and CPU caps are not applied (the delay is). A minimal Java (Temurin 21, jlink) is **bundled** for the HermiT reasoner, found before any system Java.
- **Not tested here**: a real Windows machine (the `.exe` is built on Windows: `deploy/pc/build_exe.py` or the "Build OntoForge.exe" workflow). Unsigned executable: SmartScreen warning expected. Tested on Linux: same PyInstaller packaging, recipe `tools/recette/l91_pc.py`.
## L87: mixed values (Dec 2026) {#l87-valeurs-mixtes}

- **Jerem's decision (20/12, D-L86-01 A)**: when a sentence mixes values **known** to the graph (loaded individuals, e.g. "renault") and **unknown** words, the known ones are read as exact individuals and only the unknown ones remain a text search ("contains", case and accents ignored). Before, everything went through text.
- **What changes**: "... made by renault or zorglub" = "Brand is one of Renault" OR "name contains 'zorglub'". **"renault" no longer finds "Renault Trucks" in this mixed case** (accepted consequence); "renault" alone already found only Renault.
- **Unchanged**: unresolved homonyms (no automatic choice, text for everything), a word that is both a value and a class (the class wins), a source that is too slow (text for everything), the loading threshold.
- The guided search writes: "Brand is one of Renault or display name contains 'zorglub'". Details: `journal/L87/rapport.md`.
## L86: no more accent pattern in the guided search (Dec 2026) {#l86-regex-guidee}

- **Jerem's finding (20/12)**: after "Continue as guided sentence" / "Go to guided search", a word typed in the free search showed up as a "matches the expression" criterion with an unreadable accent pattern (`z[̀-ͯ]*[oôöóòõ]…`). Checked on the current version (with the L75 individuals): values known in the graph did go through `VALUES` (no REGEX), but three cases still showed the pattern.
- **Fixed**: a single text value (word unknown to the graph, text attribute value, quoted text, unresolved homonyms) becomes a "contains" criterion (or "equals" with `=`) with the typed text and the "case and accents ignored" mark. The SPARQL does not change by a single byte. A non-textual property keeps the old filter.
- **Fixed**: the guided sentence writes the label of the recognised individual ("Brand is one of Citroën"), not the tail of its IRI (`brand_citroen`).
- **Fixed**: "Go to guided search" no longer opens the analysis of an older, shorter sentence (recent typing, a choice that has just changed): it re-runs the analysis of the current sentence and waits for it.
- **Still a REGEX, on purpose**: a word that is not a known individual (the case- and accent-insensitive REGEX is then the only possible search), and a list mixing known and unknown values (D-L75-01: the whole filter stays text rather than lose a word). Observed, not fixed: a word that is both a value and a class name ("… made by engine") is read as a class; in quotes it is read as a value.
- QGI core: same change in `parse.ts` (fixtures regenerated, 0 TypeScript / Python gaps). Decision D-L86-01 (TO CONFIRM). Details: `journal/L86/rapport.md`.
## L85: Guess it and single Krakie on by default (Dec 2026) {#l85-drapeaux-actifs}

- **Guess it** (L77) and **one Krakie at a time** (L81) are approved by Jerem and on for everyone since 20 Dec: no flag needed to see them.
- The administrator can still turn them off: `ONTOFORGE_AKINATOR=0` or `ONTOFORGE_KRAKIE_UNIQUE=0` (`false`, `no`, `off` too); variable absent or empty = on. Turned off, behaviour is as before (no Guess it tab, Krakie in all her places).
- At start-up the app waits for both settings before showing (800 ms at most): no Krakie that appears then folds, no tab that pops in afterwards.
- Decisions D-L77-01 and D-L81-01 completed ("on by default, Jerem's decision on 20 Dec").

## L84: QGI contract 0.4.0 (Dec 2026) {#l84-qgi-0-4-0}

- Nothing changes in OntoForge's screens. The route `GET /api/projects/{pid}/query/qgi-config` returns `contract_version: "0.4.0"` and no longer contains `endpoint_policy`: the endpoint allow-list stays in the instance configuration (server side) and, on the browser side, comes from the host (L83 security review, SEC-L83-01). Details: `docs/qgi/CHANGELOG.en.md`.

## L81: one Krakie at a time, prototype (Dec 2026) {#l81-krakie-unique}

- **Single Krakie** (experimental, off by default, enabled with `ONTOFORGE_KRAKIE_UNIQUE=1`): Krakie shows up in a single place on screen at a time, by priority (tour and games, conversation, status, suggestion, empty state, access button, illustrations).
- **Jerem's choices (20/12)**: Krakie stays on workshop sticky notes and messages (exception, not counted); the logo no longer shows Krakie (word mark, "OF" monogram when collapsed, same place); the last tour step is titled "Krakie waits for you here".
- The other places keep their text, buttons and space, with a plain icon of the same meaning; the access button becomes a round button (same action, same label, 56 px). No layout shift, reduced motion honoured, no extra screen reader announcement.
- Flag off: behaviour unchanged. Decision D-L81-01, confirmed by Jerem on 20/12 (the tour title is an assumption).

## L77: Guess it, prototype (Dec 2026) {#l77-devinette}

- **"Guess it" tab** (experimental, absent by default, enabled with `ONTOFORGE_AKINATOR=1`): think of an item of a class without naming it; the tool asks yes / no / I don't know questions and narrows the candidates after each answer. Questions are picked by information gain, with no language model.
- **Krakie** is your counterpart: large in the middle, she asks the question in a speech bubble and changes pose with the state (welcome, thinking, magnifier, trophy, worried); short, warm fr / en texts.
- Back, editable answer list, candidate count, equivalent SPARQL, continue in guided search when the answers can be expressed there.
- **Security**: same checks as running a query (project, role, source, read-only, bounds, rate limit); answers compared in Python, never copied into SPARQL; table kept 5 minutes per account. No change to the other tabs or to the QGI contract.
- Decision D-L77-01 (to be confirmed by Jerem).
## L78: Neo4j Ontology Graph Specification export (Dec. 2026)  {#l78-export-ogs}

- **OGS export** (highlighted in the README, guide, glossary and architecture): complementary output of the Neo4j target (YAML or JSON, specification 3.0.0), with the DDL's names, a warnings block (losses and approximations) and non-native information as custom data. "OGS export" panel on the Exports screen, read-only route `GET /generate/neo4j/ogs`. Existing outputs are unchanged.
- **Consistency review**: `journal/L78/coherence-ogs.md` compares Neo4j's RDFS / SHACL table with our catalogue (proposals only, no rule changed).
- Limits: official JSON Schema not vendored (validation with our own schema), OGS import out of scope. Decision D-L78-01 (to be confirmed by Jerem).

## L76: queries and menu comfort (Dec. 2026)  {#l76-ux-requetes-menu}

- **Guided sentence**: under the criteria of a block, "AND" and "OR" buttons appear on hover over the block and on keyboard focus (always visible on touch and small screens); they add an independent criterion joined by AND or OR. Same tree, same limits (3 levels, 40 criteria, 3 relations): only the access is more direct, the existing AND / OR join can still be switched.
- **Columns, sorting and limit**: 4 px separator in Krakie's colour, collapsible area (only the title, column count and indicator are shown when collapsed). The state is remembered in the browser; expanded as long as no column is chosen.
- **Left menu**: category title in the teal of the word "Forge" in the logo; step bubbles 1 to 4 larger (22 px), light violet with a bold dark digit.
- Decision D-L76-01 (to be confirmed by Jerem).

## L75: individuals loaded on demand (Dec. 2026) {#l75-individus}

- **Free search**: in "models made by renault or toyota", brands are recognised as known individuals (loaded once for the class the relation expects, kept for the session); the displayed SPARQL uses `VALUES` instead of a regular expression. Unknown word: the text search remains the fallback.
- **Queries screen**: words recognised as individuals are marked, individuals of the expected class are suggested after "made by", a "Refresh individuals" button reloads from the source, and two individuals with the same label give a choice to make (never a guess).
- **Security**: loading goes through the same checks as query execution (project, role, named endpoint, read-only, bounds, rate limit); labels and IRIs coming from the source are treated as untrusted; beyond 20,000 individuals per class, prefix search on demand.
- QGI contract 0.3.0 (vocabulary, analysis, tree, events). Decision D-L75-01 (to be confirmed).

## L72: TypeScript core of the QGI component (Dec. 2026) {#l72-qgi-coeur-ts}

No visible change in OntoForge: the screens do not use the new package yet.

- **TypeScript core** (`qgi/packages/core`): free sentence analysis, query tree, SPARQL, autocompletion and predefined queries, usable in a browser, under Node or in Electron; results identical to OntoForge's, character for character, on the whole shared test set.
- Decision D-L72-01 (to be confirmed): package name, alignment of the screen's autocompletion on the server.
## L74: predefined queries and named endpoints (Dec. 2026) {#l74-requetes-predefinies}

- **Predefined queries**: an instance configuration file (YAML or JSON) can offer ready-to-use queries, sorted by groups, with typed parameters (text, number, date, list, project value). They appear at the top of the Queries screen; without a file, nothing changes.
- **Named endpoints**: the same file declares the sources that can be queried, picked by name (no address or secret in the page). Secrets stay on the server (Secret Manager on Cloud Run).
- **Security**: read-only revalidated, rows, timeout and response size capped by the server, internal addresses refused after DNS resolution, redirects refused.
- **Administration › Queries**: file status, ignored entries with their line, reload without restart.
- Decision D-L74-01 (to be confirmed).

## L71: vocabulary-driven reference of the QGI component (Dec. 2026) {#l71-qgi-reference}

No visible change in OntoForge: free search and SPARQL generation give exactly the same results.

- **Search and SPARQL without reading the ontology directly**: sentence analysis and SPARQL generation now only read a JSON vocabulary exported from the project, first step of the port to the QGI component.
- **Component scope** (Jerem's decision): QGI produces the query tree and SPARQL; Cypher and Curiosity translations remain an OntoForge feature.
- **Contracts added**: predefined queries in a configuration file (typed parameters, bound without text concatenation) and configurable endpoints (allow-list, no secret in the page); their screen will come in a later work package.
- Fixes: a query with a negative offset is rejected instead of producing invalid SPARQL.
- Decision D-L71-01 (to be confirmed).

## L70: framing of the QGI query component (Dec. 2026) {#l70-qgi-cadrage}

No visible change in OntoForge: preparation work package.

- **Standalone component project**: the "Queries" view (free bar, guided sentence, free SPARQL, translations, library) may be reused in other applications under the working name QGI, with OntoForge as its first client. Architecture and inventory of what must be decoupled: `docs/qgi/`.
- **Contracts** (query tree, vocabulary, configuration, events, adapters) and **shared test set** taken from the current behaviour on the automaint example: `qgi/`.
- Decision D-L70-01 (to be confirmed): name, licence, scope of the first version.

## L69: combined criteria in the guided sentence (Dec. 2026) {#l69-phrase-guidee-logique}

Guide: "Queries: interactive querying", step 3.

- **AND / OR at each join** between two criteria of the same class (toggle button, AND by default); AND binds tighter than OR, with explicit brackets in the readable sentence and in the generated query.
- **Groups** in brackets, nested up to 3 levels; add, remove, move and toggle from the keyboard, announced to screen readers.
- **Linked condition**: "whose model is made by…", with a visible path that can be extended (3 relations at most) and its own AND / OR criteria.
- **Not** on a criterion, a group or a linked condition: exact translation (`NOT EXISTS`, `!( … )`).
- **Case- and accent-insensitive matching** for new text criteria, as in the search bar.
- **From the bar**: "Continue as guided sentence" rebuilds the OR ("made by Renault or Toyota").
- **Saved queries**: combined criteria are stored in them; older queries reopen unchanged; `.krk` files stay valid.
- Decision D-L69-01 (to be confirmed). Contract: `docs/CONTRACTS.md` §27.

## L68: "either value" in search (Dec. 2026) {#l68-recherche-ou}

- **Several values** after a relation or a text attribute: "or", "ou", comma, "/"; "and" / "et" read as "either one", with a note. "Model made by Renault or Toyota" returns the models of both brands; Toyota, absent from the demo data, is coloured as a value instead of being flagged as unrecognised.
- **A single filter condition**: alternation within one regular expression (ignoring case and accents), or an `IN` list for known individuals.
- **Check**: a test ensures every sentence from the acceptance scripts yields SPARQL accepted by rdflib and by the local triplestore.
- Decision D-L68-01 (to be confirmed). Contract: `docs/CONTRACTS.md` §26.

## L67: direct search fixes (Dec. 2026) {#l67-recherche-correctifs}

Feedback from a trial on the automaint sample. Guide: "Queries: interactive querying", step 2.

- **A single entry point**: the screen opens on the "Search" tab; guided sentence and free SPARQL are separate tabs. The guided sentence's class picker looked like the bar (same style): fixed, and a sentence typed there sends you to search.
- **Live results that really show**: with no endpoint chosen, the source is the local triplestore; when it is empty, a message and a "Load demo data" button. Real total beyond 200 rows.
- **Tolerance**: conversational stop words ("i'm looking for", "je cherche les"), plurals, small typos, suggestions from the first letter; "which model is made by renault?" and "quels modèles sont fabriqués par renault ?" understood (relation, value matched ignoring case and accents).
- **Progressive results**: the best partial query runs; an end of sentence not understood keeps the last results, with a note. "Try:" when nothing matches.
- **Free SPARQL**: completion of prefixed names, `PREFIX` lines and keywords.
- Decision D-L67-01 (to be confirmed). Contract: `docs/CONTRACTS.md` §26.

## L66: restrictions and lists of reference nodes, fixes from the L64 reviews (Dec. 2026) {#l66-restrictions-reference}

Guide: "Rules", D06, D08, D13, D14, N02, N03.

- **No more silent loss on reference nodes**: the `some`, `min`, `max`, `exactly` restrictions (D13) and the `sh:minCount` / `sh:maxCount` of a property moved to reference nodes carry over to the `Has<Base>` / `HAS_<BASE>` relationship (cardinality, check after `Link` in the Curiosity connector, counting query in `validation.cypher`). What does not carry over (imposed value, qualification by another datatype, bounds, flattened subclass) is reported as "not carried over, to arbitrate".
- **Functional property as reference nodes**: "at most one relationship" is now checked on both targets.
- **`sh:in` alone** feeds the closed list of reference nodes (union of the shapes, sorted, deduplicated; language and datatype ignored and reported).
- **Neo4j**: values with line breaks escaped (a file no longer breaks); open list created at ingestion (`MERGE`); headers on the text key and on values outside the list.
- **Curiosity**: generated README with the related facet to enable (Manage → Search → Facets → Related Facets) and the data contract of open lists; classes `Key`, `Property`, `Timestamp` suffixed `Node`.
- **D14** stricter (typed non-text values, length, 3 individuals per value); **D06**: `sh:uniqueLang` no longer makes scalar a property one of whose tags is filed under a wider range; **N02**: a non-Latin name is no longer "opaque"; **N03** lists types, properties and edges with the migration warning.
- OWL 2 references fixed (BP24 §8.5.1, BP18 §11.1, profiles §8.1.2 and §7.2). Decision D-L66-01 (to confirm). Contract: `docs/CONTRACTS.md` §25.

## L65: direct search in the Queries screen (Dec. 2026) {#l65-recherche-directe}

Guide: "Queries: interactive querying", step 2.

- **Natural-language search bar**, without the assistant: ontology suggestions while typing (classes, attributes, relations, known values, every language, accents ignored), keyboard-driven; recognised words coloured, unknown words flagged; numbers and simple operators turned into filters ("books with more than 300 pages", "pages between 100 and 200"); SPARQL query shown alongside, to continue as a guided sentence or in the editor.
- **Live results** (box next to the bar, unticked by default) with a slider for the delay after typing (100 to 1,500 ms, 300 by default). Server side: read-only, 200 rows, 3 s at most, rate-limited.
- **The assistant only on request**: "Ask the assistant" button.
- **Vocabulary suggestions in Krakie's input** (classes, attributes, relations, glossary terms), off by default; nothing is sent before Send.
- Decision D-L65-01 (to be confirmed). Contract: `docs/CONTRACTS.md` §26.

## L64d: reference lists (Dec. 2026) {#l64d-listes-reference}

Ideas SRC-03 and SRC-16 ("sources" watch, Curiosity/Neo4j review). Guide: "The 66 transposition rules, explained" (D04, D08, D14).

- **Reference nodes for data properties.** On a D08 finding (`owl:oneOf` enumeration) or a D04 finding (non-functional property), the "Reference nodes" option now works: the property becomes a relationship to a reference type whose key is the value (`hasStatus` gives the type `Status` and the relationship `HasStatus` / `StatusOf` for Curiosity, `:Status` and `HAS_STATUS` for Neo4j). A closed list is loaded by the Curiosity connector and by `ingest.cypher`. It is never the default: the enumerated property stays recommended.
- **Hidden reference lists (D14, information).** A text property carried by at least 5 individuals with few repeated values (10 at most) is flagged as a possible reference list. Nothing is applied: decide in a workshop (declare the list, or choose reference nodes).
- Decision D-L64-04 (to be confirmed). Contract: `docs/CONTRACTS.md` §25.

## L64e: design checks (Dec. 2026) {#l64e-controles-conception}

Twelve checks join the best practices (BP17 to BP28), shown on the Conformance screen like the others and never blocking (warning or information): property declared as its own inverse (P25, suggested fix: declare it symmetric), inverse of a symmetric or transitive property (P26), inverses whose domain and range do not match (P05, an intersection rather than an inconsistency), doubtful property equivalence (P27, heuristic), several domains or ranges (P19), properties without an inverse (P13, grouped information), union in a domain or range, `min 0` restriction (tautology), `only` restriction repeating the range, single-child taxonomy (method tip), several `skos:prefLabel` per language (S14) and `skos:related` between concepts linked by `broaderTransitive` (S27), the last two being deviations from the SKOS Reference. Guide: “Design checks”. Severities to confirm: D-L64-03. Contract: `docs/CONTRACTS.md` §19.
## L64: readable type names, SHACL-driven languages (Dec 2026) {#l64-noms-langues}

Ideas SRC-02 and SRC-01 (sources watch, reviewed by the W3C/SHACL and Curiosity/Neo4j experts). Guide: "The 66 transposition rules, explained" (D06, N02, N03).

- **Accents transliterated in generated names.** "Équipement de levage" gives `EquipementDeLevage` (no longer `QuipementDeLevage`), "Pompe à chaleur" `PompeAChaleur`; œ → oe, æ → ae, ß → ss, ø → o. Same rule for Curiosity (C# classes and properties, edge constants), Neo4j (labels, relationships, properties) and C# code identifiers.
- **Name taken from the label (N02).** A class or property whose IRI is a coded identifier (`XYZ_0000123`, `Q42`, UUID…) takes the name of its `skos:prefLabel` or `rdfs:label` in the reference language for names (`en` by default, set per project). A finding to decide; the IRI stays the key. Two identical labels: the second gets the identifier as a suffix, in a stable way.
- **Existing projects: nothing changes without your consent.** Curiosity type names persist in a workspace: a project created before L64 keeps its names. Info finding N03 lists those that would change, and its "Turn on ASCII names" button turns the option on. New projects have it from the start.
- **Languages of multilingual values (D06) read from the shapes.** `sh:languageIn ("fr")` on `title` gives a single `TitleFr` property; `("en" "en-GB")` a single `TitleEn` (`en-GB` values go there); `sh:uniqueLang` makes per-language properties scalar. Without a declaration, unchanged behaviour (observed languages, otherwise fr and en) with a note that explains it. A property without languages never gets a per-language column.
- Catalogue (`docs/ARCHITECTURE.md` §4) resynchronized: D08, D11, D12, O21, N02, N03. Decision D-L64-01 (to confirm).
## L64c: scope of a rule (Dec. 2026) {#l64c-portee-regle}

Idea SRC-06 of the source review (report `docs/veille/sources-semantic-approach/rapport.md`, wording corrected by the Curiosity/Neo4j review). Guide: “Scope of a rule”.

- **Rule sheet**: “Rule scope” section with two choices, nature (structural or business) and data needed (the batch in memory is enough, or the graph already loaded is needed, other sources included). Suggested value from the clauses and the sources, with its reasons and the advised execution; final choice by a person; instant save like the other fields.
- **Outputs**: RuleCard JSON export, Word and PDF sheet and report (“Scope” column), snapshots, `.krk` archive (values checked on import).
- **Out of scope**: the generated connector does not change (first version). The scope does not count in completeness (D-L64-02, to be confirmed by Jerem).

## L63e: strict projection, "Take the pen", instant writes (Dec 2026) {#l63e-ecrans}

Jerem's decisions of 13/12, screen side. The matching server work is lot L63 (contract `journal/L63/contrat.md`).

- **Strict projection per session** (on by default). Session drawer, Options tab: a switch "Only show what was created in this session", the warning "N items with no originating session are hidden" and the action "Attach to this session" (with confirmation). The projected screen shows its state discreetly. Read-only for anyone who does not hold the pen.
- **"Take the pen"**: reserved for the editor at the facilitator desk; the drawer no longer offers it on participant-view stations (DF-L60-13). When someone else holds the pen, a confirmation says who loses it and what changes; a refusal is explained; "pen taken" is announced (message and screen reader) on the station that takes it, on the one that loses it and on the others.
- **Instant writes** (under 100 ms with 1.5 s of server latency, clean rollback with a translated message on refusal): group to term, link to candidate relation, adding a term, disagreements (report, decide, remove), rule sheets (creation, fields, classification, term links, deletion), source matrix, participants and their roles.
- **Closing summary**: open points are counted for the session, no longer for the whole project (DF-L60-12); the end-of-session summary follows strict projection.
- Recipes `l62_reactivite` (before/after table), `l57_atelier`, `mobile_l58`; measurements in `journal/L63/reactivite.md`.

## L62e: Krakie on the participant's wall, “Ask…” in its place (Dec 2026) {#l62e-krakie-participant}

Two pieces of feedback from Jerem on 08/12. Guide: “Data Therapy: disagreements, participants, links, Krakie”, “Participant requests”, “The business workshop on phone and tablet”.

- **“Ask…” no longer covers the application menu.** On a computer or tablet, the button sits bottom right of the workshop area, with its panel just above; it no longer overlaps the left menu, collapsed or open. On a phone nothing changes (bottom left, above the tab bar), except that it hides while the keyboard is open.
- **Krakie visible to participants.** The L58 specification makes Krakie a visible participant of the wall, but only the scribe's desk showed it. The server already gave participants everything: the session volume, its status (paused, closed) and the active-mode bubbles (`krakie.said` live event); the participant screen did nothing with them. The participant's wall now shows Krakie at the top: avatar, “Krakie takes part in the session”, state (silent, discreet, active, paused, session closed) and, in active mode only, its remarks as bubbles, with no first name, cleared after a minute or on pause. No scribe controls (volume, “your opinion?”, tray) on the participant side; “no AI” badge, AI off by default. No server change.
- **Acceptance scripts**: `l57_atelier` (button and panel rectangles checked against the sidebar, collapsed and open), `l58_atelier` (Krakie on the participant's wall by volume, paused, closed), `mobile_l58` (phone and tablet, light and dark, keyboard open); screenshots `journal/L62/screens/e-*`.
## L62: workshop responsiveness (Dec 2026) {#l62-reactivite}

Jerem's feedback: 1 to 2 s between a click and its effect in the workshop. Moving a sticky note, switches, phase, timer, adding a note, dots, links and lists now show at once (under 100 ms measured with 1.5 s of server latency); a server refusal restores everything with a translated message and without losing what was typed. Recipe `l62_reactivite`.
## L62: projected view in step (Dec 2026) {#l62-projection}

Fix: the projected view no longer shows items from earlier sessions (questions, terms, rules, open points, suggestions, map) and reloads in full when the tab or network comes back, with an "updated N s ago" indicator; duplicate server reads removed (less latency). Contract: `docs/CONTRACTS.md` §22 (L62).

## L61: participant requests (Dec 2026) {#l61-demandes}

Jerem's request: a small panel to ask for a break, a clarification or the floor without interrupting aloud. Decisions D-L61-01 to D-L61-07; contracts: `docs/CONTRACTS.md` §22.4, `journal/L61/contrat.md`. Guide: “Participant requests: break, clarification, raised hand”, “The business workshop on phone and tablet”.

- **Participant** (phone first): “Ask…” button bottom left; three choices (“A break”, “A clarification”, “Raise my hand”), a topic (current topic, term, wall group or sticky note, rule, “Other topic”), a one-line note of 120 characters. Progress is shown (Sent, Acknowledged, Handled, “You have the floor”, Set aside) and the request can be cancelled. During a session pause, “To resume” replaces “A break”; closed session: “Requests closed”.
- **Scribe**: “Requests” badge in the session bar, panel filterable by type (break, current floor, clarifications, then raised hands in order of arrival); “Acknowledge”, “Handled”, “Set aside”, “Give the floor”, and “Pause the session” (or “Resume the session”) in one gesture from a break request. A break request stops nothing by itself.
- **Projected view**: plain strip below the wall (“2 raised hands · 1 break request”, topic of the current floor), with no first name, no account and no free text (D-L61-07). After a clarification has waited 3 minutes, the strip says so and Krakie offers the scribe a tenth tip.
- **Server**: annex file `workshop-requests.json` (a reader can ask without touching the model), queue of raised hands by arrival rank, 8 translated error codes, `request.created` and `request.updated` events without text or first name; requests are carried into snapshots, the `.krk` archive (other people's authors pseudonymised for a reader) and the report (section 11). Fixed on the way: the Word and PDF export cache did not see a new snapshot.
- **Provisional bounds** (D-L61-02, `À CONFIRMER` by Jerem after a real session): one active request per type and per account, ten active per session, six created per minute, 300 kept per session.
- **Acceptance scripts**: `l57_atelier`, `l58_atelier`, `mobile_l58` extended (phone 390 × 844, tablet 820 × 1180, light and dark, closed session); screenshots in `journal/L61/screens/`.

**Security (L60-L61 review, SEC-L60-01 to 09 fixed, 10 accepted)**: pause and close enforced even without a session given, owner's AI exclusions protected, snapshot reads cached and rate-limited, .krk of an editor without the pen pseudonymised, participant identity bound to the account, session bounds replayed on import, lighter disagreement-marker event, disagreements of a closed session read-only; attack tests `test_l60_secu_attack.py`.

## L60: flexible sessions, optional lifecycle, owner-only AI (Dec 2026) {#l60-seance-souple}

Jerem's decisions of 7 December (D-L60-01 to D-L60-08, D-L58-05 delivered). Contracts: `docs/CONTRACTS.md` §22.3, `journal/L60/contrat.md`. Guide: “Session: agenda, pause, closing, snapshots, lifecycle”, “The business workshop on phone and tablet”.

- **Flexible agenda**: “Session” button (Agenda, Options, Snapshots tabs). Three templates (“Full workshop”, “Concept mapping”, “Express”), phases on or off, reordered (handle by finger, mouse or arrow keys), durations, labels, up to three custom phases with instructions; “Phase n of N”, timers, projected view and participant view follow; free navigation. A session saved before L60 loads with its six phases and its timers. On a phone: read the agenda and change phase only.
- **Pause, closing, snapshots**: “Pause the session” (optional message) is separate from “Pause timer”; while paused, participants cannot write (409 `session_paused`) and the scribe keeps the pen. Closing makes the session read-only for everyone (409 `session_closed`) with a closing snapshot; the scribe can reopen. Manual snapshots (20 per session, 100 per project), viewable without first names, carried into the `.krk` archive (`workshop-snapshots.json`) and the report (section 10).
- **Optional lifecycle**, off by default, per session: ordered states and named transitions on a promoted term, event timeline, “ghost entity” sign (term promoted to a class with no lifecycle). Off: nothing is shown, including the “passport or stamp” questions and the “passport” tip (D-L60-06); nothing is lost, everything returns when turned on again.
- **Owner-only AI**: `ai_enabled` and `ai_excluded_levels` can only be set by the project owner (403 `ai_owner_only`); another editor sees the switch greyed out, “Ask the project owner”; the activity-log trace stays (replaces D-L59-01).
- **≠ marker** on the projected view and the participant view for each open disagreement (identifiers and labels, never a first name); `markers.changed` event.
- 18 translated error codes; tests `test_l60_workshop.py`; acceptance scripts `l57_atelier`, `l58_atelier`, `mobile_l58` extended; screenshots in `journal/L60/screens/`.

## L58 and L59: Data Therapy workshop, Word and PDF exports, .krk archive (Dec 2026) {#l58-l59-data-therapy}

The Data Therapy workshop (D-L58-03 to D-L58-10), from the API to the documents. Contracts: CONTRACTS §22, §22.1, §22.2, §23, §23.1; mock-ups `docs/explorations/atelier-metier/maquettes-l58/`; reviews `journal/L58/revue-*.md`. Guide: "Data Therapy: disagreements, participants, links, Krakie", "The business workshop on phone and tablet", "Exporting a rule sheet or the report", "Exporting or importing a complete project (.krk)". API: "Data Therapy workshop", "Project archive", "Workshop exports".

**Run and wall (server and screens)**
- Six-phase run: framing, the four framework phases (discovery and glossary, draft modelling, sources, business rules), wrap-up. L56 and L57 sessions are migrated; the old "priorities" phase is attached to phase 1 (decision of 06/12).
- Sticky-note whiteboard: five natures (thing, event, rule, question, irritant), groups, dots (3 per person per phase by default), event timeline. Participants' sticky notes go straight to the wall, Krakie's to the scribe's "pending" tray. A group, note or link can become terms, questions, open points, rules or candidate relations, with provenance.
- Named links between cards: dragged from the handle of a note or group, named in the middle of the line (Enter, Esc), renamed, reversed or deleted; any participant can draw them. By keyboard and finger: "Link to…".
- Rule sheet (Rule Capture Sheet): statement, IF / AND IF / THEN logic (`becomes` inference or `must_*` check), sources, rationale, impact, severity, classification (four default levels, configurable), computed completeness and Data Gap; JSON export (RuleCard) and SHACL / SPARQL draft to review, never applied.
- Source matrix (system, pivot identifier, owner, classification) and the "passport or stamp" test per term.
- Disagreements: Krakie spots some without AI; the BA reports those heard in the room (stored on the server: they survive the tab and a change of scribe). Three outcomes (two things, one meaning, open point with owner and due date), "Ask the group" on the projected screen.
- Participants: workshop role (domain expert, data owner, neophyte, semantic bridge, facilitator), comparison with the advised set-up, advice above six people, never blocking.
- "Examples" and "Priorities" panels of the BA desk removed (D-L58-09).
- Phone: sticky notes by thumb, dots, glossary, list-mode wall; tablet: BA desk in one column, 44 px targets.

**Facilitator and AI Krakie (off by default)**
- Facilitator tips: nine framework tips offered to the scribe with their reason, at most one every 3 minutes, the same one not before 15 minutes; thresholds validated on 06/12 (statement over 30 words, fewer than 5 rules after 5 minutes of phase 4, participant with no sticky notes).
- AI Krakie: definitions, "what if", missing sticky notes, summary draft (at most 5 sticky notes), signed "Krakie (AI)" in the tray; the screen says what was sent. Data limited to business texts; nothing from an excluded classification level (confidential and restricted by default); 100 calls per day per project. Enabling stays with the BA and each change is traced in the activity log (SEC-L59-02, kept pending Jerem's confirmation). Only the demonstration provider was exercised (TO VERIFY with real providers).

**Word and PDF exports (L59)**
- Rule sheet in Word and PDF, one or all: identity, summary, statement, logic, sources, rationale and criticality, remarks; severity and classification as checkboxes; DRAFT mark when incomplete.
- Data Therapy report: framing, glossary, sketched model, source matrix and Data Gaps, rules, open points, disagreements and outcomes, decisions derived from project data, coverage of competency questions. "Export" button active in the wrap-up.
- OntoForge template per project: logo (PNG, JPEG, SVG; 512 KB; checked and re-encoded as PNG, an SVG is rasterised), colours, footer, language fr or en. Google Docs: the .docx is imported by hand (no Google API).
- Rendering under a semaphore (503 + `Retry-After` while renders are running) and a per-revision cache.
- Limits: the PDF has no ideographs (Vera font); an SVG logo is not vector in the document.

**.krk project archive (L59)**
- Projects screen: "Export (.krk)" and "Import a project (.krk)" (with or without the workshop); import always creates a new project owned by the importer; re-import without local datasets if the instance cannot take them.
- Content: the whole project (ontology, shapes, decisions, business maps, versions, generations, undo / redo journal, editor text, sample data, local triplestore datasets, the complete workshop with board, proposals, votes, export template). Excluded: sharing, activity log, scribe's pen, accounts, settings and secrets, tip pacing. The workshop AI restarts off (warning).
- Archive checked first: size, file count, compression ratio, names, links, SHA-256 hashes, format version, models, input bounds; caps `ONTOFORGE_KRK_*`. Format: decision D-L59K-01 (approved by Jerem on 06/12).

**Security (L58-L59 review, findings SEC-L59-01 to 10, all fixed)**: per-account wall quota (100 sticky notes, 50 links), stream without first names, bounded SVG logo, exports under a semaphore, `.krk` with input bounds replayed, AI cap and classification filter; attack tests `test_l59_secu_*.py`.

**Dependencies**: python-docx 1.2.0, reportlab 5.0.1, pillow 13.0.0, svglib 2.5.0, pypdfium2 5.14.0, defusedxml 0.7.1 (and their dependencies in `constraints.txt`); no LibreOffice in the image. No other.

**Tests**: `backend/tests/test_l58_*.py`, `test_l59_*.py`; `frontend/tests/workshop_logic.test.mjs`, `krk_ui.test.mjs`; recipes `tools/recette/l58_atelier.mjs` and `mobile_l58.mjs`.

**Not yet (planned L60)**: "≠" marker everywhere, ghost entity detected correctly, official reference on a term, "always / sometimes" on a link, guided mode, persisted tips.

## L57: business workshop, screens (29 Nov 2026) {#l57-atelier-metier-ecrans-29-nov-2026}

Second lot of the business workshop: the screens, built on the L56 API and on the mock-ups Jerem approved (`docs/explorations/atelier-metier/maquettes/`). Jerem's choices: D-L57-01 to D-L57-04. Guide: "Running a business workshop". No dependency added.

- New Business workshop screen (Design step). Facilitator desk: strip of eight phases, timer kept by the server, taking the pen (one scribe), glossary heard, defined, validated, term card, promotion with business labels followed by the technical term ("Tracked thing (class)"), question coverage (covered, partly, not yet) with the term to promote or link, open points, rules, participants' proposals to accept or reject, with their author's first name and, on a term's card, the voters' first names.
- Projected view, to open on the second screen: business words only, a map of things and links that builds up, the term or question on screen, questions and coverage, anonymous votes (totals), pending suggestions marked "pending", a ticker of recent events, full screen. Animations are short and turned off when the system asks for reduced motion.
- Participant view on a laptop, with a reader account: the live session, reactions and +1 votes (can be withdrawn), suggesting a term or a question, following one's suggestions and the reason for a refusal.
- Wrap-up: end-of-session summary and a preview of the report in the OntoForge format; Word, PDF and Google Docs export comes in L59 (button disabled).
- Live: updates in under a second locally (event stream), a check every 2 seconds if the stream is cut.
- Fixes after review:
  - per-phase guidance (goal, question to ask the group, expected outcome) on the facilitator desk and, short, on the projected screen;
  - per-phase panels: framing editable during the session, example and counter-example per term, rule linked to a term or a question, sorted priorities with the list of must-haves;
  - "Must have" written in full;
  - automatic retry when the server does not answer, stale data flagged;
  - "Release the pen" separate from the "You hold the pen" state;
  - voters' first names for the scribe only;
  - "Krakie" reserved as a first name and as a login.
- Reactions (D-L57-04): their totals are visible to the BA; "Reactions for all" also shows them to participants and on the projected screen, for the session (off by default).
- Krakie on the facilitator desk, when turned on: probable duplicates, circular definitions, terms without a definition, with no language model; she suggests, the BA decides.
- During the workshop the bar no longer shows the Curiosity or Neo4j choice (neutral workshop) nor the guided tour offer.
- API, added fields: voters' first names for the scribe, pending suggestions and map on the projection, the account's votes and suggestions in the queue (CONTRACTS §21).
- Tests: `backend/tests/test_l57_workshop_screens.py`, `frontend/tests/workshop_logic.test.mjs`; two-browser recipe `tools/recette/l57_atelier.mjs` (a term suggested by a participant reaches the BA and the projected screen in under 2 s, is accepted then promoted, and the coverage changes).

## L54: showcase site, editorial line, calendar and voice (29 Nov 2026) {#l54-site-vitrine-ligne-editoriale-29-nov-2026}

Nothing changes in the application or its guide: the work package adds a static site, communication texts and three agents. Nothing is put online or published. Jerem's decisions: `journal/decisions.md` (D-L54-01 to D-L54-03). Contract: `lots/L54.md`. Exchanges between agents: `journal/L54/echanges-site.md`.

- Showcase site in `site/`: 16 generated HTML pages (home, features, how it works, documentation, about, known limits, one blog article), in English at the root and in French under `site/fr/`. It opens without a server, in light or dark, with no tracker and no cookie. The Krakie bubble offers five questions with pre-written answers, with no free input and no model.
- Regeneration: `node site/_src/build.mjs`. The texts are in `site/_src/content.mjs` (same keys in English and French); the repository address is written in one place, `site/_src/config.mjs`. Without a public address (`SITE_URL`), the site is in draft mode: relative links, `noindex`, no sitemap.
- Acceptance run: `node journal/L54/site/capture.mjs it4` opens every page over `file://`, at 1440 and 400 px, light and dark, and fails on a JavaScript error, a request to anything other than a local file, or a horizontal overflow. The captures are in `journal/L54/site/`.
- Texts: `docs/editorial/` holds the voice (`voix.md`), the manifesto, the site texts with their evidence table, the web conventions, a first in-depth article with its outlines, the editorial line and a 39-line calendar over 9 weeks (7 Dec 2026 to 8 Feb 2027, `calendrier.md` and `calendrier.csv`). Status of every line: to be written.
- Jerem's choices: a reduced home page in the manner of curiosity.ai, copying nothing; English first for communication (the application and its guide stay bilingual); LinkedIn and Instagram as main channels; no licence for now, so "source code viewable on GitHub" and never "open source".
- Agents and skills: `web` (webmaster), `cm` (community manager) and `edito` (editorialist), sheets in `.claude/agents/`; skills `skills/site-vitrine-sobre` and `skills/ligne-editoriale-calendrier`. Protocol: `docs/TEAM.md`.
- No dependency added to the application.

## L56: business workshop, model and API (28 Nov 2026) {#l56-atelier-metier-28-nov-2026}

First work package of the guided business workshop (exploration `docs/explorations/atelier-metier.md`, choices D-L55-01, decision D-L56-01, contract `docs/CONTRACTS.md` §21). Server side only: screens come in L57. No dependency added, no version bump.

- A project can hold a workshop: sessions (title, goal, scope, date, phase among eight, timer per phase, participants by first name and role), glossary (term, definition, synonyms, example, status heard, defined, validated, origin), competency questions (sample answer, priority must, should, later), open points (owner, status) and free-text rules. A project created before L56 reloads unchanged.
- One scribe at a time: they take the pen; any other entry gets a clear refusal (409) saying who holds the pen. A pen idle for 15 minutes can be taken; the owner can take it at any time. Everyone reads.
- Promotion of a term to a class, attribute, relation or enumeration value, or a link to an existing element, always on explicit action: through the editor's validated operations (OWL 2 checks, undo / redo), with `dcterms:source` (session, phase, term), the definition and a review status. New `add_enum_value` operation.
- Coverage of the questions by the current model (L25 bootstrap rule), glossary terms to promote to cover a question, promoted terms that serve no question.
- Projected view without IRIs or OWL vocabulary.
- Live workshop (request of 28 Nov): live event stream (Server-Sent Events) with resume after a cut and short-refresh fallback; timer kept by the server and broadcast; participant contribution queue (proposed terms or questions, +1 votes, reactions) that never writes the model: the scribe accepts or rejects. Participants have a reader account; access through an invitation link without an account waits for the security review.
- Checked input: lengths, control and bidirectional override characters refused, unknown fields refused, contribution rate limited; error messages in French and English.
- it1 reviews: promoted terms, definitions and synonyms keep their language (French); synonyms become `skos:altLabel`; closing the list of an existing property warns, and a contradicting individual makes the addition fail; "mois", "dans", "plus"… no longer cover a question; each question shows full, partial or no coverage; cap of 4 live streams per account, queue cap applied to votes and reactions.
- it2 reviews: the term stays as a `skos:altLabel` when a different French label is given; a label given for a link is reported as ignored; when a term already carries the label of a model element, coverage offers to link it instead of promoting it, without lowering the coverage level.
- Cloud Run: each live stream takes one concurrent request; set `--concurrency` to at least 120 (À VÉRIFIER on the demo, scripts and `env.yaml` unchanged).
- Developers: `docs/dev` manual chapter 19 (fr, en), tests `backend/tests/test_l56_workshop.py` (including the end-to-end run on automaint: 20 terms, 8 questions, 10 promotions, coverage, 3 open points, OWL 2 DL ontology and `dcterms:source` on 100% of promoted elements).

## L53: fixing defects DF-B12 to DF-B18, Cloud Run caps and CI (24 Nov 2026) {#l53-corrections-24-nov-2026}

Defects DF-B12, DF-B13, DF-B14, DF-B15, DF-B17 and DF-B18 from `journal/L51/defauts.md`, plus the CI anomaly noted in L52; DF-B16 remains open. Problem / fix / result detail in `journal/L53/corrections-b12.md` (queries) and `journal/L53/corrections-b13.md` (caps, CI), summary for Jerem in `journal/L53/corrections.md`. No dependency added, no version bump.

- Queries: `FILTER EXISTS`, `FILTER NOT EXISTS` and `MINUS` whose sub-pattern is only a type test now give valid Cypher that keeps the class. On Neo4j: `WHERE NOT v:ElectricVehicle`. On Curiosity: a discriminator test, in the Cypher and in the C# pseudo-code. Before: `EXISTS { MATCH  }`, rejected by Neo4j, with no loss note.
- The C# pseudo-code no longer filters the wrong way round: "vehicles that are not electric" used to return the electric vehicles.
- Guided "has no …" queries (negated filter on a property) give valid Cypher: `NOT EXISTS { MATCH (v) WHERE v.vin IS NOT NULL AND … }`.
- Losses: a type combination the PG cannot hold (for example "electric vehicle that is also a combustion vehicle") is still reported as a loss, as at top level. A class or property missing from the PG under "has no …" now returns nothing: it no longer widens the result.
- C# pseudo-code: an untranslated `EXISTS` / `NOT EXISTS` sub-pattern now marks the output "Traduction partielle".
- A `MINUS` sharing no variable with the rest of the query no longer removes anything, as SPARQL specifies (DF-B14; before: no result).
- A `FILTER` on a variable of an `OPTIONAL` is placed after the `OPTIONAL MATCH` (`WITH * WHERE …`): the Cypher used to be invalid (DF-B15).
- Safeguard: Cypher containing an empty `MATCH` is never shown; the query is marked as not translated, with a note. Text inside strings is ignored.
- `OPTIONAL` variables: `MINUS` and `[NOT] EXISTS` on a variable that may stay unbound follow SPARQL (row kept by `MINUS`, sub-pattern evaluated over the whole graph by `EXISTS`), or are reported as a loss when no exact form exists. In C#, a filter on an optional node marks the output partial.
- An `OPTIONAL` or a `BIND` written inside a sub-pattern stays inside it (DF-B18; before: an extra `OPTIONAL MATCH` in the main query, or invalid Cypher).
- DF-B16 (false loss on a relationship to a subtype, on Neo4j) is recorded for a later batch.
- No other translation changes: the fixtures, the competency questions (automaint, trap) and the test queries were compared before and after (one exception: the C# of a guided "without …" query is now marked partial).
- Local triplestore: the number of simultaneous child processes is bounded (variable `ONTOFORGE_LOCAL_STORE_SLOTS`, 2 by default), queries and inference together, all projects together. When the places are taken, the API answers 503 with `Retry-After: 5`, as for SHACL; a refused load with inference is not saved. Before, four loads with inference on four projects started four children at once; now it is one or two, depending on the setting.
- Cloud Run: the caps in `deploy/cloudrun/env.yaml` are measured, and their worst-case sum fits in the 2 GiB: 1933 MB (server 175, SHACL 1 × 320 MB (before: 2048), OWL RL 1 × 256, HermiT 1 place (before: 2) with a 192 MB heap (before: 768), local triplestore children 1 × 640, one file load in the server 124, in-memory disk 64, one request body 12 with `ONTOFORGE_MAX_BODY_MB` at 12 instead of 32). Loading a file now has its own places (one on Cloud Run, 503 with `Retry-After` when taken). It is capped at 50,000 triples and 5 MB per project on Cloud Run (before: 1,000,000 triples and 25 MB, about 1 GB for the server). A test reads the file back and rejects any sum above 2048 MB.
- Demo update: `deploy-demo.ps1` and the Cloud Build trigger now apply `env.yaml`, 2 Gi, one instance and the secrets (before: the image only, so the new caps would not have been applied). The README gives the check command. The L53 deployment must apply `env.yaml`.
- Local triplestore on Cloud Run, decision by Jerem: total disk space cap (64 MB, 413 refusal beyond, compaction margin) AND purge of inactive databases (30 min). The purge deletes the loaded data files (the ontology and individuals come back by themselves); the triplestore panel shows a clear message until a file is reloaded. The instance disk is in memory: these databases count in the 2 GiB.
- Interface: after a failed action in the triplestore panel (503 "busy", 413), the inference checkbox and the semantics selector take the real server state back.
- CI: the `audit-dependances` (dev extra) and `recettes` jobs install the backend with `-c backend/constraints.txt`, like the `backend` job; before, they resolved unconstrained versions.
- Simultaneous queries: SPARQL parsing goes through a single lock (`queries/sparql_lock.py`, DF-B17). Before, two simultaneous queries could randomly return "invalid SPARQL" (422) on a valid query, and the local triplestore's `SERVICE` / `FROM` check could be silently skipped. Measured cost: about 5 ms per parse, no noticeable difference. The guard test covers the whole server, not only direct calls; the pySHACL case is documented.
- Developers: `docs/dev` manual (chapters 05, 06, 09, 10, 16, 17) and `deploy/cloudrun/README.md` updated with the measurements and the calculation; tests in `backend/tests/test_l53_b12.py`, `test_l53_b13.py` and `test_l53_b17.py`.
- User guide: the local triplestore section gives the online demo limits (5 MB, 50,000 triples, 64 MB in total, purge after 30 minutes of inactivity, 503 when busy).

## L52, front part: one network client, complete English, guard tests (24 Nov 2026) {#l52-front-client-reseau-garde-fous-24-nov-2026}

Defects DF-F01, DF-F02 and DF-F04 to DF-F08 of `journal/L51/defauts.md`; problem / fix / result detail in `journal/L52/corrections-front.md`. DF-F03 and DF-F09 are in the backend part below. `journal/L52/corrections.md` summarizes all twenty defects. Nothing changes on screen, except where the text below says so.

- English interface: when the server is unreachable, the assistant, graph editor, queries and Krakie panel screens showed "Serveur injoignable" in French. They now show the translated message, like the rest of the application (DF-F01). That message no longer mentions port 8000: "Server unreachable. Try again in a moment."
- The eight clients that talk to the server now share the same code to send the request and read the error (`frontend/src/lib/http.ts`). A validation error returned as a list is read everywhere, not only on a few screens (DF-F02). The server returns a string today: nothing changes on screen, it is a safeguard for later.
- Removed two internal events nobody listened to and an unused accessor (DF-F04, DF-F05); removed a guide page named in the order list but absent (DF-F06).
- CI: Playwright is pinned to version 1.63.0, the one used locally (DF-F07). CI also runs `npm test` (DF-F08).
- New tests: key and placeholder parity between `fr.json` and `en.json`, reading of `detail`, guards on the API clients.
- Developers: `docs/dev` manual (chapters 01, 02, 15, 17, 18) updated; `npm test` goes from 4 to 19 tests.

## L52: fixing the defects found in L51, backend part (24 Nov 2026) {#l52-corrections-backend-24-nov-2026}

Defects DF-B01 to DF-B11, DF-F03 and DF-F09 of `journal/L51/defauts.md`; problem / fix / result detail in `journal/L52/corrections-backend.md`. No dependency added, no version upgrade. The backend and front parts are one batch; the summary of the twenty defects is in `journal/L52/corrections.md`.

- Queries: on Neo4j, a class carried by several node types that share a label keeps that label. `?v a am:Vehicle` gives `MATCH (v:Vehicle)` on automaint, instead of `MATCH (v)` (every node).
- Ontology export as N3 and TriG: works (before: error 500 on a direct call).
- Conformance: OWL RL reasoning runs in a separate process, stopped at the timeout (30 s) and capped in memory; before, an abandoned computation kept running in the background.
- Local triplestore: inference follows the same limits as queries (memory, CPU, no key passed on); an RDF/XML file that declares XML entities is refused (422), as in ontology import.
- English messages: the "request too large", "CSRF token", "origin refused" and "unclassified route" refusals now follow the account or interface language.
- HermiT: a non-numeric value of `ONTOFORGE_HERMIT_TIMEOUT`, `ONTOFORGE_HERMIT_MAX_TIMEOUT`, `ONTOFORGE_HERMIT_MAX_MB` or `ONTOFORGE_HERMIT_SLOTS` takes the default value, with a warning in the log (before: error 500 or a module that could not load).
- Local triplestore (after the security review): an RDF/XML file whose header is malformed or whose encoding is unknown is refused (422); a literal or IRI larger than 16 MiB gives a readable 413 instead of an error 500.
- New optional variables: `ONTOFORGE_OWLRL_MEMORY_MB` (2048) and `ONTOFORGE_OWLRL_SLOTS` (2). On Cloud Run (`deploy/cloudrun/env.yaml`): one OWL RL place, OWL RL and local triplestore children capped at 1024 MB.
- Developers: README (installation with `constraints.txt`), docstrings and the `docs/dev` manual (chapters 01 to 05, 09, 10, 16 to 18) updated; regression tests in `backend/tests/test_l52_corrections.py`.
- Still open, with a fix planned in a later batch: DF-B12 (a `FILTER EXISTS`, `FILTER NOT EXISTS` or `MINUS` sub-pattern reduced to a type test gives invalid Cypher or loses a restriction, with no loss note) and DF-B13 (memory caps bound each child process, not their sum; the local triplestore has no slot count).

## L50: phone finishing touches and automatic deployment prepared (17 Nov 2026) {#l50-finitions-telephone-deploiement-automatique-17-nov-2026}

Follow-up to the L45 closing notes.

- Q-L49-1 settled by Jerem: adding a class, relationship, attribute or datatype now proposes a **minor** version (SemVer); removal stays major (D-L49-03).
- Krakie: the demo provider is shown as "Mock (demo)" once, without the repeated "· mock".
- Settings on a phone: the language model provider and SPARQL endpoint lists become cards, with a label before each value (Name, Type, Model...). Empty cells are hidden. Before, the values were stacked with no titles.
- 16 px fields in Shapes and in the guide search: no more automatic zoom on input on iPhone.
- Guide: the captions of the phone screenshots no longer cite numbered markers that are not on the images.
- Automatic deployment (prepared, nothing is run): `deploy/cloudrun/cloudbuild-trigger.yaml` and section 8 of the Cloud Run README give the PowerShell commands to connect GitHub, create the trigger on `main` and a least-privilege service account. You run them.

## L47: justification file and arbitration by root (16 Nov 2026) {#l47-justification-arbitrage-16-nov-2026}

Notebook ideas P-01, P-02, P-05, Jerem's "launch everything" (D-L46-01, D-L47-01 to D-L47-03).

- Fewer decisions to make: findings with no real choice become automatic, with their reason. This covers facets `D09` (both targets), cardinality `O09`, data restriction `D13` and existence `O10` (Neo4j; on Curiosity only "at most n" and functional pass: the connector fails on violation, so `exactly n`, `at least n` and `some` are tightenings, hence real choices). On automaint, the findings to arbitrate drop from 48 to 19 (Neo4j) and from 42 to 41 (Curiosity). Counting one decision per group (root or rule), 8 remain for Neo4j and 9 for Curiosity. A person still arbitrates every lost finding.
- Arbitrate by branch: inheritance findings are grouped by hierarchy root. "Apply the recommendation to the whole branch" decides them at once; "Impose" applies an option to one rule of the branch.
- Why: each decision accepts a one-line reason, cleared when the option changes. The account and date are saved (no reason on a phone). Older projects load unchanged (decisions without a reason).
- Justification file: button in Exports, self-contained HTML (no script, everything escaped) or Markdown. It holds the retained, lost and compensated model, the decisions (who, when, why) and the recommendations not followed. A reader can download it.
- Interface: `PUT /decisions/{target}` accepts `{decisions, reason, via}` besides the old format; new routes `POST /decisions/{target}/branch` and `GET /justification/{target}`. See CONTRACTS §20.

## L49: ontology best practices — entity card, deprecation, versions, header (17 Nov 2026) {#l49-bonnes-pratiques-17-nov-2026}

- Complete entity card: each class and property has a completeness score (fr and en labels, definition, author, source, review status, justification of characteristics), shown in the graph inspector, the list view and the Conformance screen. Nine new best-practice findings, BP08 to BP16, none of them blocking.
- Deprecate instead of delete: the "Deprecate" button (optional replacement) strikes the entity through in the graph and lists. It is no longer generated by default and the transposition report lists it. Finding A03 is now to be arbitrated ("Keep with flag" generates it flagged).
- Ontology versions: the Conformance screen compares the ontology with the last recorded version, proposes a SemVer number (major, minor, patch) and writes the release note. Recording sets `owl:versionInfo`, `owl:versionIRI` and `owl:priorVersion`.
- Editable header: title, purpose, version, dates, authors, contributors, reused vocabularies, keywords, sources and license, included in the Turtle export.
- Details: D-L49-01, D-L49-02, `docs/CONTRACTS.md` §19, `journal/L49/rapport.md`. No dependency added.

## L48: deterministic import of SQL, CSV and JSON Schema schemas (17 Nov 2026) {#l48-import-schema-17-nov-2026}

- Import without AI: PostgreSQL, MySQL or SQL Server DDL, CSV files or a JSON Schema become an OWL 2 DL ontology and its SHACL shapes, from the Projects screen (drop zone) or a project's dashboard.
- Mandatory preview: classes, properties, decisions to make (associations, subclasses, CSV references), notices and ignored items are shown before applying; each class can be excluded. The import can be reverted and is refused if the preview is stale.
- Reserved to accounts that can write; size, depth and time limits; no external reference is fetched.

## L46: server components update (17 Nov 2026) {#l46-composants-serveur-17-nov-2026}

- Web server components (FastAPI, Starlette, file upload parsing) updated to fixed versions, and dependencies now checked automatically on every continuous integration run. No change in behaviour for users.

## L45: phone, Krakie model choice, collapsible panels (16 Nov 2026) {#l45-telephone-modele-panneaux-16-nov-2026}

Jerem's feedback of 16/11 on the mobile version.

- **Language model choice in Krakie.** A selector above the input area lists the providers configured in Settings (Claude, Gemini, Mock...), using the same mechanism as the computer panel. With a single provider, its name is shown without a list. No key or address is exposed; a project reader gets the same choice as on a computer.
- **Collapsible panels.** Under 700 px, the blocks of the home, versions and saved queries screens are collapsed by default (except the main panel), with the title and a short description ("Scopes — define the perimeters of your ontology"); once open, only the title remains. State remembered per screen, keyboard and screen reader supported.
- **Shortcuts removed.** The home "Shortcuts" card and the "Ctrl+K" hint on the Krakie button disappear under 700 px; the tab bar is enough. Nothing changes on computers and tablets.
- Krakie's suggestions now have 44 px targets.

## L44: the application on a phone (16 Nov 2026) {#l44-application-telephone-16-nov-2026}

Mock-up and answers from Jerem on 16/11 (D-L44-01).

- **Five tabs at the bottom.** Home, Ontology, Queries, Arbitrate (with the number of points to decide) and More (the business map first). No more side drawer: a short header (back, project, share). The phone layout applies at 700 px wide or less; an iPad in portrait keeps the wide layout with larger targets.
- **Bottom sheets.** Tapping a class or a property opens a sheet you drag to expand or close (keyboard and screen reader included).
- **Graph and map under your fingers.** Pinch, drag, tap for the sheet, long press for actions, "Fit all", search that centres the node; nodes no longer move by accident.
- **Fixing from the phone.** Add a subclass or a property, rename or describe, from the sheet. Heavy editing stays on a computer (tagged "On a computer", with "Send me the link"). A project reader changes nothing; optimistic locking and the activity log are unchanged.
- **Arbitrate, query, ask Krakie.** One card per point to arbitrate (one tap to validate the recommendation), query results as cards, a fixed Krakie button and a full-screen panel. The guided tour is not offered on a phone.
- **Comfort.** 44 px targets, 16 px fields, light and dark, French and English, no horizontal scrolling, reduced animations on request.
- Details: D-L44-01, `lots/L44.md`, `journal/L44/rapport.md`. No version bump (D-L21-02).

## L43b: ownership transfer fix (15 Nov 2026) {#l43b-transfert-15-nov-2026}

- The transfer confirmation shows the chosen account name instead of "{login}".

## L43: password change for every account (15 Nov 2026) {#l43-mot-de-passe-tous-comptes-15-nov-2026}

Jerem's request of 15/11 (D-L43-01, replaces point 2 of D-L42-02).

- **Change your own password, for everyone.** Account menu › "Change my password": current password, new one (at least 10 characters), confirmation, show/hide, success message. The account's other sessions are closed, the current one stays open. Krakie help and guide ("Change my password").
- **Configuration accounts.** The new password is saved (argon2, `accounts.json`, 600) and masks the `ONTOFORGE_AUTH_USERS` one, which no longer works. An administrator can reset that password (provisional) or "revert to the configuration password". The Administration panel shows "Password redefined in the interface". The mask keeps priority if you later edit the hash in `.env`: a warning says so.
- **L42 review fixes.** L42-01: hashing no longer blocks the directory, 5 changes per minute per account. L42-03: the administration log is archived (`admin-audit.1.jsonl`…, adjustable) and an action whose trace fails is refused. L42-05: the password typed at creation is masked (with a show button).
- Detail: `docs/CONTRACTS.md` §17, D-L43-01. No version bump (D-L21-02).

## L42: accounts, per-account language, administrator on every project (15 Nov 2026) {#l42-comptes-langue-administration-15-nov-2026}

Jerem's answers to question Q-L40-1 (D-L42-01).

- **Per-account language.** Each account picks its language (French or English) in the account menu; it is stored on the server and applies to the interface, to Krakie's answers and to texts generated at display time, for that account only. The global setting becomes the default language for new accounts. Without authentication: unchanged.
- **No generation by the reader.** Generating (Exports screen, dashboard, zip archive) writes the project's history: it is now a write, reserved for editors and the owner (lock, `If-Match` version on a shared project, CSRF token, a line in the activity log). A reader sees a greyed-out "read-only" button, views the history and exports the ontology and the shapes.
- **Account administration.** New "Administration › Accounts" panel for administrators only: list (role, source, active, last sign-in), creation (provisional password generated and shown once, or typed), reset, disable, delete with project transfer, promote, administration log. The provisional password is changed at first sign-in; any account created in the interface can change its own. Accounts from `ONTOFORGE_AUTH_USERS` stay managed by the configuration. An active administrator always remains; a disabled or deleted account loses its sessions at once.
- **The administrator sees every project.** Owner column, "My projects / Shared with me / All" filter, the owner's rights on each project; their actions on someone else's project are traced "as administrator". Other accounts: unchanged.
- Details: `docs/CONTRACTS.md` §17, D-L42-01. No version bump (D-L21-02).

## L41: fixes from the security review (15 Nov 2026) {#l41-corrections-relecture-securite-15-nov-2026}

- **Outbound calls checked as soon as there are accounts.** With `ONTOFORGE_AUTH=password`, the server refuses to call an internal address (private network, loopback, cloud metadata), as in public mode. Without authentication (local use), nothing changes. For an internal endpoint or provider (Fuseki, Ollama), name it in `ONTOFORGE_EGRESS_ALLOW_INTERNAL`. Default choice D-L41-01, which you can change.
- **Addresses hidden from non-administrator accounts.** The Settings assistant and query error messages no longer give the host or port of a registered endpoint or provider, and no longer show the start of a refused host's response.
- **A read no longer writes to the project.** Generation history is in a side file; the initial business map is no longer saved by a plain read. An editor no longer loses changes while a generation runs.
- **Neutral sharing.** "Unknown account" and "already the owner" give the same answer.
- **Unreadable sharing file.** The project is locked read-only (administrator only), with a message and a log line, instead of being silently reassigned.
- **SHACL validation.** At most 2 validations at once (`ONTOFORGE_SHACL_SLOTS`), otherwise `503` with `Retry-After`; the child process sets its own ceilings and receives no key.
- **Other.** Wider "heavy" ceiling (conformance, graph, operations, exports, files); master key file tightened to 600; credentials also dropped when the port or scheme changes on a redirect; nginx keeps the port in the `Host` header (browser writes on port 8088 work with authentication).

## L39-secu: security fixes (15 Nov 2026) {#l39-secu-15-nov-2026}

- **Local instance closed by default.** `docker compose` now publishes the interface on `127.0.0.1` only (address set with `ONTOFORGE_BIND`, port with `ONTOFORGE_PORT`). CORS is closed (explicit list in `ONTOFORGE_CORS_ORIGINS`), and nginx sends a CSP and the usual security headers. An instance opened to the network without authentication is flagged in the logs at startup. The guide explains how to open it on purpose.
- **Hardened imports.** An RDF/XML file that declares a `DOCTYPE` or entities is refused. A JSON-LD file whose context is a remote address is refused. Very long RDF lists are capped (beyond 1,500 unrecognised triples, blank nodes are not renumbered; beyond 10,000, the file is refused). SHACL validation runs in a separate process, with bounded time and memory and a clear message.
- **Keys bound to their address.** Changing the address of an LLM provider or a SPARQL endpoint erases the stored key or token (to be entered again). Connection tests never send a stored secret to another address.
- **Rate limited.** The API limits requests per address and per session, more strictly for the assistant and costly routes. The answer is `429` with `Retry-After`.
- **Unprivileged containers, separate master key, reproducible builds.** Backend and front end run without root. The master key lives in a separate volume (`ontoforge-keys`). `npm ci` is strict and Python dependencies are installed at the exact versions of `backend/constraints.txt` (no version changed).
- **Assistant and explanations.** Imported content (documents, labels, attachments) is marked as untrusted data in the prompts. The assistant's explanation now shows only `http(s)` and `mailto` links, and no images. Cloud Run draft: outbound host list required, trust in `Forwarded` headers limited, container without root. Dead reasoner code removed.

## L40: named projects and collaborative sharing (15 Nov 2026) {#l40-partage-collaboratif-15-nov-2026}

- With authentication on, every project has an owner. You only see your projects and those shared with you; an inaccessible project answers "not found".
- "Share" button in the header: enter another account's identifier and a role (editor or reader). The owner changes a role, removes an access or transfers ownership; an editor can neither share nor delete. A reader views and exports, nothing more ("read-only").
- Working together without real time: presence dots, a "bob changed the project" banner, a clearly explained conflict (never a silent overwrite) with "Reload and reapply", an activity log on the dashboard.
- Global settings (LLM providers, keys, endpoints) are reserved for administrators (first account, or `ONTOFORGE_AUTH_ADMINS`).
- Without authentication nothing changes. On first start with authentication, existing projects go to the first administrator.
- Details: `docs/CONTRACTS.md` §16, D-L40-01.

## L38: Krakie in Settings (15 Nov 2026) {#l38-krakie-parametres-15-nov-2026}

- Krakie is now on the Settings screen, with no project open: the same aquarium and panel, a context of its own (the tab on display) and suggestions per tab. She explains, diagnoses and recommends; she changes no setting, you do the saving.
- With no LLM (the first-launch case: demo provider), she still answers, tab by tab: steps to connect Anthropic, an OpenAI-compatible server or Ollama, add a SPARQL endpoint, choose versions, set languages and defaults, with a diagnosis of the current state. With a real provider the model answers; if it fails, the built-in answer takes over.
- Three action cards: "Go to this section" (opens the tab, scrolls, highlights the block), "Test connection" (the existing provider or endpoint test) and "Open help" (the guide section for the tab).
- Privacy: Krakie never receives an API key, a password or a token (only "a key is stored: yes or no"), cannot send one back, and masks any you paste in the conversation. Addresses are reduced to host and port (no credentials, path or parameters); the base IRI keeps its path, with opaque segments masked.
- The "?" button is also on the Settings screen and opens the guide at the section of the tab on display; the guide opens with no project (`#/aide/…`). The guide now describes each tab in its own section.

## L37c: Krakie rests on the Files status bar (15 Nov 2026) {#l37c-fichiers-15-nov-2026}

- On the Files screen, the reef now sits above the status bar instead of covering it, and the problems list keeps a right margin so it never runs under Krakie.
- Any bar pinned to the bottom of a screen can say so (`data-ag-floor`), and the reef rests on it.

## L37b: Krakie's reef grows from the screen edge (15 Nov 2026) {#l37b-recif-krakie-15-nov-2026}

- The water halo from L37 is gone: no coloured blob over the cards any more. The reef grows from the bottom edge of the window, bottom right, in the app's own colours (theme teal, softened coral and starfish), in light and dark. Krakie swims just above it, with a few rare micro-bubbles. Only Krakie and the reef react to clicks; the rest of the area lets the mouse through. The keyboard focus is a discreet ring around Krakie, and the proposals badge stays. The editor minimap was raised accordingly.

## L37: Krakie in a small aquarium (15 Nov 2026) {#l37-krakie-aquarium-15-nov-2026}

- Krakie's floating button is no longer a disc: it is a small frameless aquarium (light water with soft edges, a pixel-art reef, a few micro-bubbles) in which Krakie swims slowly, pausing now and then. On hover she stops and turns towards the cursor; she still thinks, looks happy or worried as before. Click, Ctrl+K and label unchanged; smaller version on mobile; `prefers-reduced-motion` freezes Krakie and the bubbles. The editor minimap was moved up to make room.

## L36c: business map fixes (15 Nov 2026) {#l36c-corrections-carte-metier-15-nov-2026}

- An empty zone is no longer lost: the server keeps it, with its place on the map, and it survives a page reload.
- More accurate wording: “relationship declared in both directions” (inverse or symmetric, the symmetric one being drawn apart) and “a single direction kept for this scenario”; an `owl:disjointUnionOf` no longer makes a class “abstract”; the hierarchy link carries a translated “is a”; a banner flags properties that are not drawn (missing domain or range) and relationships declared on a union of classes.
- Counts: an individual of a subclass counts for the parent class, with no double counting.
- Generic default roles (main, component, hub, lookup, context, reference, document, settings) with new tints; previously saved roles are read as their equivalent. The inspector says whether a role is inferred or chosen.
- Mobile: the map opens at a readable zoom (at least 45%), “Fit all” gives the overview.
- API: `/business-map` routes added to the documentation (API, architecture, limits, glossary).

## L36b: business map (15 Nov 2026) {#l36b-carte-metier-15-nov-2026}

- New “Business map” screen (Design step, shortcut from the Target model): the schema of the ontology or of the target model in tinted business zones, types coloured by role with their count, curved arrows, frames, legend and scenario notes. Zoom, hover, pinning by drag, editable zones and scenarios, zone suggestions (five strategies) and frame suggestions, rearranging, undo, SVG and PNG ×2 or ×4 export. 21-step guided tour; Krakie knows the screen.

## L35: sidebar collapsible to icons (11 Nov 2026) {#l35-bandeau-lateral-repliable-en-icones-11-nov-2026}

- The left menu collapses into a strip of about 56 px (icons only, logo reduced to Krakie's head, steps as badges 1 to 4, tooltips on hover and keyboard focus, number of findings to decide as a badge on the icon). Button at the bottom of the sidebar or Ctrl+B; the choice is remembered in the browser.
- Automatic collapse on full-canvas screens (graphical editor, list view, files, documentation), unless the sidebar was kept open. Settings, Display tab: Automatic, Open or Collapsed. The editor canvas is refitted when the transition ends; `prefers-reduced-motion` removes the animation. Mobile unchanged.

## L30: Krakie comes alive in the hidden game (8 Nov 2026) {#l30-krakie-vivante-dans-le-jeu-cache-8-nov-2026}

- Fix: Krakie no longer gets distorted when she moves (no more sprite shear: the body stays intact and only the tentacles trail by one pixel).
- In "Krakie's Triple Catch", Krakie swims (6 frames, waving tentacles, a slight bounce) and leans in the direction she moves.
- Short expressions: a wink for each item caught, a big smile and sparkles for a complete triple, surprise for a bonus, a grimace with a slight shake for a lost finding or a broken IRI, and constant worry on a single life. A glass halo during the SHACL shield, a purple effect during inference. At the end of a game: a trophy for a record or 400 points, worry otherwise.
- A word is no longer both a target and a distractor of another category, and the background graph stays under the score banner. With `prefers-reduced-motion`: fixed expressions, no shake, bounce or lean.
- Fix: in the hidden game, Krakie no longer shows up as a flat teal square when a pose image fails to load (stale cached manifest, missing file): all poses are preloaded before play, otherwise a pixel-art silhouette replaces them; the play area stays centered from 390 to 2560 px; "doneBy" now reads "DONE BY".

## L29: Krakie the blacksmith (8 Nov 2026) {#l29-krakie-forgeronne-8-nov-2026}

- Krakie forges (two hammers on an anvil) during exports, analysis, shape generation and the draft from a document, in place of Krakie at the wheel. She then raises a graph-shaped trophy for about 2 s at the end of a successful run. Still frames with `prefers-reduced-motion`.
- New poses `forge` (8 frames) and `trophee` (4 frames). The "racer" pose stays in the sources of `design/krakie/` but is no longer displayed.

## L31: standard and target versions (8 Nov 2026) {#l31-versions-des-normes-et-des-cibles-8-nov-2026}

- Bundled `standards.json` reference (W3C, Neo4j, Cypher, Curiosity.Library, internal libraries); `GET /api/standards`.
- Versions per project with a global default in Settings; local check `versions/check`; Versions screen.
- Neo4j: `CYPHER 25` / `CYPHER 5` prefix query by query, constraints depending on the version. Curiosity: Curiosity.Library version in the headers and the README. The transposition report lists the versions. SHACL 1.2 features are disabled.
- Krakie: `quelles versions ?`, `mets à jour les versions`, and a gap bubble once per session.
- SHACL: the only published version is 1.0 (Recommendation of 20 July 2017). "SHACL 1.1" does not officially exist and is read only as a synonym of 1.0. Neo4j 4.4: only `schema.cypher` has a variant (ASSERT syntax, `À VÉRIFIER`).
- Krakie fix: a bare "help" now gets an English answer.

## 0.1.0: Iteration 1 (delivery planned for Tuesday 3 November 2026, ~7 pm, Paris, D-022) {#iteration-1-livraison-prevue-le-mardi-3-novembre-2026-19-h-paris-d-022}

> Status at the first L12 pass: the acceptance test at Jerem's (`docker compose up --build`, work package L7) has not happened yet and no work package has a `cloture.md` file. This version reflects the state of the repository on the evening of 3 November 2026.

### What's new {#nouveautes}

- Design: projects (empty, from the `automaint` and `trap` examples, or by file drop); a Protégé-style ontology editor; Quick input (DSL, one line = one axiom); import of Turtle, RDF/XML, JSON-LD, N-Triples, N3, TriG; export to Turtle, RDF/XML, JSON-LD, N-Triples, N3.
- Check: OWL 2 DL / EL / QL / RL conformance with specification references (W01 to W07) and best practices (BP01 to BP07).
- SHACL: import, generation from the ontology, validation of a data file (no inference by default).
- Transpose: an engine of 66 rules (+ S01, S02, G02) with *auto / to decide / lost* findings, options per target, a recommendation per target, decisions remembered and replayed, decisions grouped by rule, "Accept all recommendations".
- Generate: Curiosity (`Schema.cs`, `Edges.cs`, `RegisterSchema.cs`, `Connector.cs`), Neo4j (`schema.cypher`, `ingest.cypher`, `validation.cypher`, `model.mmd`), `schema.graphql`, transposition report, zip.
- Queries: SPARQL → Cypher / Curiosity / GraphQL translation with loss notes; competency questions.
- AI assistant: ontology draft from text, CSV or SQL, accepted element by element; proposed shapes; explanation of a finding; providers `anthropic`, `openai_compat`, `ollama`, `mock`.
- Docker: `docker compose up --build` (FastAPI backend + nginx frontend), projects persisted in the `ontoforge-data` volume.

### By work package {#par-lot}

| Package | Content | Reviews (verdicts) |
|---|---|---|
| L0 | Scoping: catalogue extended to 66 rules (36 + 30 added), severities of K02 and C05 corrected to `review`, oracle `samples/trap/expected-findings.yaml`, normative option vocabulary (D-031) | w3c: KO then fixes |
| L1 | Foundation: `core/*` (pydantic contracts), REST API (27 iteration 1 routes), project storage, RDF imports/exports, DSL, Dockerfile / compose | w3c it1: OK |
| L2 | Conformance (DL/EL/QL/RL profiles, W01 to W07, BP01 to BP07, optional reasoner), SHACL (import/export/generation/validation/translation to PG constraints); `validate` without inference by default (D-034, D-L2-01) | w3c it1: KO → it2: OK |
| L3 | Mapping engine: 66 rules implemented from iteration 1 (no `X00`), oracle 6/6 `must_not`, 66 expected findings, transposition report, grouping by rule, grouped decisions | w3c it1: KO → it2: OK |
| L4 | Curiosity, Neo4j and GraphQL generators; SPARQL translator; competency questions; xsd type maps per target | curiosity/neo4j cross it1: KO → it2: OK; w3c it1: KO, it2: KO |
| L5 | React interface: 7 screens + assistant panel, light/dark theme, screenshots in `journal/L5/screens/` | - |
| L6 | AI assistant: service, CSV/SQL parsers, JSON → `OntoModel` conversion, 4 providers | - |
| L7 | Acceptance plan (`journal/L7/plan-recette.md`) | acceptance at Jerem's to come |
| L13 (leftovers, iteration 2 brought forward) | `Decimal` (Curiosity without loss), reverse names (`mapping/reverse_names.py`), I01/C08 (reference nodes), readable diagram, script `tools/dotnet/check-curiosity.ps1` | w3c it1: KO (reverse name collisions) |

### L16 and L17 (4 November 2026) {#l16-et-l17-4-novembre-2026}

- L16: global Krakie (floating button, Ctrl+K, screen context, Apply / Undo cards, intents without an LLM).
- L17: rebuilt List view, rebuilt Shapes screen (inline editing, generation diff, validation), Queries: temporary endpoint, possible values without an endpoint, new logo. API: `dry_run` on `/shacl/generate`, `GET /query/options`, `POST /query/endpoint-test`. See `journal/L16/cloture.md` and `journal/L17/cloture.md`.

### Notable fixes from the reviews {#corrections-notables-issues-des-revues}

- Catalogue: `owl:hasKey` is never `auto` (K02, SS §9.5); a named `owl:equivalentClass` = `review` (C05); two `rdfs:domain` / `rdfs:range` = intersection (D12/O21), never union; a relation with 3 or more roles = R02, never R01.
- Engine: `some` / `min n` cardinalities are never read as "exactly 1"; flattened inheritance without a false obligation; non-simple properties without cardinality; property chains kept in order; complex domain/range → explicit G01.
- Generators: hexBinary / base64Binary and `rdf:langString` classified outside the OWL 2 map (loss); fallback key = IRI property, never an empty match pattern; Neo4j: Enterprise constraints separated.
- Translator: a class or property missing from the model = empty pattern + loss (never an untyped pattern); multiple types on the same discriminator = loss.
- Conformance: W07 ignores reused vocabularies (dcterms, skos...); `DisjointUnion` classified outside EL/QL/RL (confirmed).

### Structuring decisions {#decisions-structurantes}

D-002 (FastAPI + React), D-003 (Docker only), D-004 (SHACL from v0.1), D-005 (Curiosity first), D-006 (assistant subject to human review), D-028 (normative `core/*` contracts), D-031 (66 rules), D-034 (validation without inference), D-035 (finding identifier format), D-038 (no golden files), D-L13-01 (`Decimal`). Full list: `journal/decisions.md`.

### Known limits at delivery {#limites-connues-a-la-livraison}

Curiosity C# not compiled, Cypher not executed, external APIs `À VÉRIFIER`, no authentication. Details in [`limites.en.md`](limites.en.md).

## 0.2.0: Iteration 2 (delivery planned for Friday 6 November 2026) {#iteration-2-livraison-prevue-le-vendredi-6-novembre-2026}

> Status as of 4 November 2026: work packages L8, L9, L10, L11, L13, L14 (demo data, generation history) and L15 are delivered on the code side. The acceptance test (L14) and Jerem's validation are still to do. Backend tests: 528 green according to the L15 review (not rerun by the documentation writer). `npm run build` green according to the reports.

### What's new {#nouveautes-2}

- Path and dashboard: the interface follows Design → Check → Transpose → Generate; a dashboard per project (Krakie's next action, steps, findings per target, generations, perimeters); the "Abysse" design system (light / dark), IBM Plex; fr / en interface.
- Interactive graphical editor: canvas + collapsible inspector + tree + quick input; gestures (double-click = class, drag = subclass / property / disjointness, F2, Delete); undo / redo (200 levels); OWL 2 validation of each gesture (all or nothing); icons per class; semantic zoom.
- Perimeters: subsets of the ontology to transpose (several per project), `?perimeter=` on analysis and generation, findings P00 to P03.
- Settings: multiple LLM providers (type, URL, model, key encrypted on the server, connection test, default), languages, defaults (base IRI, prefixes, target, naming), multiple SPARQL endpoints (one active).
- Full-screen assistant: a conversation per project, provider choice, file upload (CSV, SQL, text, Markdown, 2 MB) with preview, quick actions, a proposal accepted or rejected element by element, also shown in the editor.
- Interactive querying: a guided sentence driven by the ontology and the shapes, value autocompletion from the endpoint, filters, columns, read-only execution, results as a table and a graph, SPARQL / Cypher / Curiosity / GraphQL side by side, saved queries, natural-language question (`POST /query/nl`, deterministic fallback).
- Krakie, an animated pixel-art mascot (8 poses).
- Generation history on the server (`GET /generations`); demo data `samples/automaint/automaint-demo-data.ttl` and `tools/demo/generate_demo_data.py`.
- Documentation: this guide updated (user, architecture, API, limits, glossary).

### By work package {#par-lot-2}

| Package | Content | Reviews |
|---|---|---|
| L8 | `settings/` (Fernet + HKDF, `ONTOFORGE_SECRET_KEY`, rotation), `api/settings.py`, multiple providers, `/assistant/chat` and `/upload`, Settings screen (CONTRACTS §4, D-L8-01) | - |
| L9 | `editing/` (operations, history, perimeters, graph, icons), `api/editing.py`, graphical editor (CONTRACTS §5, D-L9-01, D-L9-02) | - |
| L10 | Full-screen assistant, `lib/proposal.ts` store | - |
| L11 | Shell, kit, i18n, "Abysse" tokens, Krakie, dashboard | - |
| L13 | Iteration 1 leftovers: Decimal, reverse names (+ collision fix after the W3C review), I01 / C08, model diagram, `tools/dotnet/check-curiosity.ps1` | w3c it1 KO → fixed (475 tests green) |
| L14 | Generation history (§7), demo data (524 tests green) | - |
| L15 | Guided querying, multiple endpoints, `/query/nl` (CONTRACTS §6); engine fix (D-L15-01) | curiosity: approved with reservations (1 blocker fixed) |

### Notable fixes {#corrections-notables}

- Reverse: a derived return name can no longer reuse an existing OWL property (fallback `<Edge>Of<Source>`).
- Inheritance under an abstract class (D-L15-01): properties copied into each concrete leaf. Before, `DisplayName` disappeared from the C# schema of Technician / Garage / Customer / Brand. Rerun the analysis of existing projects.
- Decimal: Curiosity without loss; Neo4j `Float` with a flagged loss.
- I01 / C08: no more I01 finding for the members of `owl:oneOf`.
- Queries: discriminator filter kept by the translator; read-only safeguards.

### Structuring decisions {#decisions-structurantes-2}

D-L2-01, D-L4-02, D-L8-01 (encrypted settings), D-L9-01 (editor: all-or-nothing `/ops`), D-L9-02 (`NodeType.icon`, `info` severity: accepted, not yet implemented), D-L13-01 (`Decimal`), D-L15-01 (copy into the leaves). Plan: `docs/PLAN-IT2.md` (decisions of 3 and 4 November: Krakie, one active endpoint, Sparnatural-style querying with our own builder, natural language).

### Known limits {#limites-connues}

Curiosity C# and Query API not verified, Cypher not executed, external APIs `À VÉRIFIER`, no authentication, no SSRF filtering, real LLM providers not tried, no automated front-end test. Details: [`limites.en.md`](limites.en.md).

## 0.3.0 (in progress) {#en-cours}

Work packages L19 to L26, one per line. Details are in `journal/L<n>/rapport.md`.

- L19: embedded local triplestore per project (pyoxigraph 0.5.13), queries, RDFS / OWL RL inference, SHACL validation. Default graph = deduplicated union (D-L19-01). w3c and query reviews OK at iteration 2, documentation verified.
- L20: easter egg with Krakie, a small hidden game in the application (a hint is in Settings); scout review it1 OK.
- L21: standards and library watch (`docs/veille/`), Dependabot in flag-only mode (D-L21-01 to D-L21-03: no scheduled watch, no version bumps, manual Neo4j and Curiosity validation). w3c, neo4j and curiosity reviews OK.
- L22: built-in file editor ("Files" screen, CodeMirror 6, validation, diff preview, `/files` API); w3c and scout reviews OK at iteration 2.
- L23: humanizing the documentation and skills, step 1 (`humanizer` skill).
- L24: publishing, continuous integration (pytest, front-end build, manual acceptance runs) and supervised Dependabot.
- L25: start an ontology from a document (.txt, .md, .pdf) with a source excerpt, a "To confirm" badge and W3C checks; w3c and scout reviews it1.
- L32: reasoning with HermiT. A "Reason with HermiT" button in Conformance (consistency, unsatisfiable classes that you can click and that turn red in the editor, inferences you can add to the model through `/ops`, reclassified individuals; during the computation, Krakie the blacksmith and "HermiT is reasoning… (up to 30 s)", then a trophy if consistent or a worried Krakie otherwise), `POST /api/projects/{id}/reason`, Krakie intent `raisonne / vérifie la cohérence / run the reasoner`, Cloud Run image with Java by default (`WITH_REASONER=1`). Reviews: see `journal/L32/rapport.md`.
- L26: reading the ontology graph. A floating legend that shows only the encodings present, a "VOWL notation" mode (VOWL 2: classes as circles, external, equivalent and anonymous classes, datatypes, property characteristics), a "Show" menu with a density slider and a counter, SVG and PNG export of the graph as displayed, a "legend" step in the guided tour (19 steps). `GET /graph` stays backward compatible and gains (`external`, `equivalent`, `include=external,anonymous,thing`). w3c, scout, doc and humanizer reviews: see `journal/L26/rapport.md`.
- L28: built-in documentation (Documentation entry in the side menu, contents, search, links between files, offline), a "?" button per screen, Krakie `help` action, a tour step (20 steps). See "Built-in documentation and help" in `utilisateur.en.md`.
- L33: documentation in English. The user guide, limits, contributing, API and changelog pages exist as `.en.md` and are shown when the interface is in English. The "French only" banner now appears only on untranslated files (architecture, rules, glossary). Each heading of these files carries an explicit `{#id}`, identical in French and English, so the "?" button and Krakie open the right section in both languages. The `test_help_map.py` test checks the anchors in both versions.
- L34: screenshots in the documentation. About sixty images per language (fr and en, same automaint data) illustrate the guide, the limits and the contributing pages; clicking an image opens a viewer (Esc to close). They are generated by `node tools/docs/captures.mjs` and loaded on demand, outside the application code.
- L34d: bilingual exports and subclass cycle. The generated files (comments and headers of `Connector.cs`, `Schema.cs`, `Edges.cs`, `RegisterSchema.cs`, `schema.cypher`, `ingest.cypher`, `validation.cypher`, `schema.graphql`, the READMEs and the transposition report) follow the interface language, or the export's `?lang=fr|en` parameter; code and ontology labels are never translated. The import demo document and the questions of the no-LLM fallback also follow the interface language (new `automaint-requirements.pdf`, generated by `make_cahier_des_charges.py --lang en`). Fix: quick entry and `/ops` refuse a subclass that would close a cycle (message in fr and en, with the path and the offending line), and `/analyze` no longer answers 500 on a cycle that is already there: it reports it as a BP03 information finding.
