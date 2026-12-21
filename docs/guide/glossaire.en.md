# Glossary {#glossaire}

Vocabulary of OntoForge, of the OWL/SHACL world and of the property graph world. References marked "SS" point to the *OWL 2 Structural Specification*.

## Ontology and W3C {#ontologie-et-w3c}

| Term | Definition |
|---|---|
| **OWL 2** | W3C ontology language (description logic). OntoForge reads and writes OWL 2 / RDFS. |
| **RDF / Turtle** | Data model made of triples (subject, predicate, object) and its readable syntax. Main exchange format of OntoForge; RDF/XML, JSON-LD, N-Triples, N3 and TriG are read too. |
| **IRI** | Global identifier of a resource (class, property, individual). Always absolute in OntoForge models; shortened to a **CURIE** (`am:Vehicle`) for display. |
| **Class** | Set of individuals (`owl:Class`). Becomes a node type (Curiosity) or a label (Neo4j). |
| **Object property** | Relation between two individuals (`owl:ObjectProperty`). Becomes an edge / relationship. |
| **Datatype property** | Relation between an individual and a literal (`owl:DatatypeProperty`). Becomes a node property. |
| **Individual** | Named instance (`owl:NamedIndividual`) or anonymous one (blank node). |
| **Blank node (bnode)** | Individual without an IRI. No key can be derived: rule K04. |
| **Restriction** | Anonymous class defined by a property and a quantifier: `some` (∃), `only` (∀), `min`/`max`/`exactly` (cardinalities), `value`, `self`. |
| **Domain / range** | `rdfs:domain` / `rdfs:range` **infer** the type of the subject / object (rdfs2/rdfs3); they do not constrain it. Several domains mean an **intersection**. |
| **Union (`owl:unionOf`)** | "A or B". Only an explicit union allows a property to be duplicated (D03/O03). |
| **Functional property** | At most one value per subject (`owl:FunctionalProperty`). |
| **Simple property** | A property that is neither transitive, nor defined by a chain, nor a super-property / inverse of such a property (SS §11.2). Only simple properties accept cardinalities in OWL 2 DL. |
| **`owl:hasKey`** | Key of a class. It enforces **neither existence nor uniqueness**: it infers `sameAs` between named individuals with the same values (SS §9.5). |
| **Punning** | Using the same IRI as a class and as an individual (SS §5.9). Legal in OWL 2 DL (rule C12). |
| **GCI** | *General Class Inclusion*: a `subClassOf` axiom whose subject is anonymous (rule C13). |
| **OWA (open world)** | What is not asserted is not false, only unknown. Assumption of OWL. |
| **CWA (closed world)** | What is not in the database is false. Assumption of property graphs. |
| **UNA** | *Unique Name Assumption*: two different names denote two different things. Absent from OWL, assumed by a property graph. |
| **OWL 2 profiles (DL, EL, QL, RL)** | Subsets of OWL 2 with different computational properties. OntoForge reports conformance to each one, with the reasons for any gap. |
| **Reasoner (HermiT)** | Program that computes the inferences of an ontology. Optional in OntoForge (subprocess, never blocking). |
| **Rules W01–W07 / BP01–BP28** | OWL 2 DL conformance codes (W) and best-practice codes (BP) of the Conformance screen. Not the same as the transposition rules. |

## SHACL {#shacl}

| Term | Definition |
|---|---|
| **SHACL** | W3C language for *constraints* on RDF graphs. Closer to a data schema than OWL is. |
| **NodeShape / PropertyShape** | Shape that applies to target nodes / to the values of a property path. |
| **Constraint** | `sh:minCount`, `sh:maxCount`, `sh:datatype`, `sh:class`, `sh:in`, `sh:pattern`, `sh:closed`... |
| **Validation report** | `conforms` + list of results (`focus`, `path`, `severity`, `constraint`, `message`, `value`, `shape`). |
| **Inference (validation)** | Off by default in OntoForge (D-034): under RDFS, `sh:closed` would see the super-properties. |

## Property graph and targets {#property-graph-et-cibles}

| Term | Definition |
|---|---|
| **Property graph (LPG)** | Graph of directed nodes and relationships that carry properties. The schema is an ingestion contract (closed world). |
| **Curiosity** | Knowledge graph platform (primary target). Schema as C# classes with `[Node]`, `[Key]`, `[Property]`, edges as **forward/backward pairs**, a single type per node. |
| **OGS (Neo4j Ontology Graph Specification)** | Neo4j's open YAML / JSON format describing a graph's nodes, relationships, properties, constraints and indexes (version 3.0.0, Apache 2.0 licence). OntoForge **exports** it for the Neo4j target; no import. See [OGS export](utilisateur.en.md#export-ogs). |
| **Neo4j** | Graph database (secondary target). Multiple labels, relationship properties, Cypher constraints. |
| **Node type** | `NodeType` of the `PGModel`: name, labels, key, properties. |
| **Edge type / relationship** | `EdgeType`: `from`, `to`, `reverse`, cardinality. No properties in Curiosity. |
| **Key** | Property (or properties) that identify a node: `[Key]` (Curiosity), `UNIQUE` / `NODE KEY` (Neo4j). |
| **`uri` / `Uri`** | Property that holds the original IRI of a node (marked `urn:ontoforge:iri`), default key. |
| **Discriminator** | `<root>Kind` property that holds the subtype when the hierarchy is flattened (Curiosity). |
| **Multi-label** | Several labels per node (natural inheritance in Neo4j). |
| **Edge pair** | Curiosity: each relationship is declared together with its backward edge (`Link(a, b, forward, backward)`). |
| **Reification** | Representing a relationship with an intermediate node (R01 binary, R02 n-ary). **De-reifying** replaces that node with a relationship that carries properties (Neo4j only). |
| **Materialization** | Computing and storing a fact that the reasoner would infer (transitive closure, chain, classification, `sameAs`). |
| **Validation (application level)** | Check run at ingestion time (connector) or detection query, where the database cannot enforce a constraint. |
| **NODE KEY** | Neo4j Enterprise constraint: existence + uniqueness of a set of properties. |
| **Enterprise / Community** | Neo4j editions. Some constraints (`NODE KEY`, `IS NOT NULL`, types) are Enterprise-only. |
| **GraphQL (schema)** | `schema.graphql` generated for both targets. For Neo4j it uses directives of the Neo4j GraphQL Library (`À VÉRIFIER`). |

## OntoForge decisions {#arbitrage-ontoforge}

| Term | Definition |
|---|---|
| **Finding (`Finding`)** | Result of a rule on an element of the ontology: identifier, severity, options, recommendation. |
| **`auto` severity** | Trivial transposition, applied directly. |
| **`review` severity** | Possible loss: a human decides. |
| **`lost` severity** | No native equivalent: the loss is certain until a compensation is chosen. |
| **Option** | One way to transpose a finding (`multi_label`, `validation`...). The identifiers form the normative vocabulary of `samples/trap/expected-findings.yaml`. |
| **Recommendation** | Option applied until a human decides; specific to the target. |
| **Decision** | `{finding: option}` stored in the project per target and replayed at each analysis. Grouped form: `"<rule>:*"`. |
| **Compensation** | What the engine generates to limit the loss: validation, materialization, query, documentation. |
| **Trap ontology (`trap`)** | `samples/trap/trap.ttl`: exercises the 66 rules and the semantic traps (`must_not`). |
| **Oracle** | `samples/trap/expected-findings.yaml`: minimal expected findings, replayed by the tests. |
| **`À VÉRIFIER`** | Marks an external API (Curiosity.Library, Neo4j, pySHACL...) whose behavior has not been confirmed by running it. |
| **`X00`** | Former generic finding for unimplemented rules. No longer emitted (all 66 rules are implemented). |

## Iteration 2 {#iteration-2}

| Term | Definition |
|---|---|
| **Perimeter** | Named subset of the ontology (classes, properties, with or without descendants) to transpose. A project can have several; one is selected with `?perimeter=<id>`. It is never applied implicitly: `active_perimeter` is a UI state. Information findings P00–P03. |
| **Operation (`op`)** | Atomic editing gesture (`add_class`, `rename_entity`...) sent to `POST /ops`. A batch is applied entirely or not at all. |
| **Simple property** | Property that is not transitive, not the target of a chain and has no non-simple super-property. Only these are allowed for cardinalities, functional, asymmetric... (OWL 2 Structural Spec §11.2). |
| **Guided query (`GuidedQuery`)** | Query built like a sentence ("I'm looking for a Vehicle that has as repair order..."): root, steps, filters, columns. Translated to SPARQL, Cypher, Curiosity and GraphQL. |
| **Natural-language question** | Free text converted into an editable guided query (`/query/nl` route, with no field of its own on the Queries screen, where free search replaces it): deterministic match against labels + optional LLM. Any unknown element is dropped (`unmatched`). |
| **Active SPARQL endpoint** | The endpoint, among those declared in Settings, on which queries run. Only one at a time. |
| **Free search** | "Search" tab of the Queries screen: a freely typed sentence, read without a language model, words coloured by role, SPARQL shown; anything not understood is reported. |
| **Guided search** | Tab where the query is built as a sentence (AND / OR / Not criteria); a free search can be continued there. |
| **Recognised individual** | A word of the free search matched to an item of the graph (a brand, say) and searched as such, not as text. |
| **Negation (free search)** | "without", "not", "sans", "pas", "non": excludes any link to the value named; when not applied, it is reported. |
| **Guess it** | Tab where Krakie asks yes / no / I don't know questions to find the item you have in mind. |
| **Code provider** | LLM provider written in Python by an administrator, tied to a project, run inside the server once its fingerprint is approved; off by default (`ONTOFORGE_CUSTOM_LLM`). |
| **PC version** | OntoForge on one computer, with no account or Internet, listening on `127.0.0.1` only ([guide](pc.md)). |
| **Proposal** | Set of classes, properties or changes suggested by the assistant, highlighted (additions in green, changes in orange) and accepted or rejected item by item. Nothing is applied before acceptance. |
| **Discriminator** | Property (`VehicleKind`, `PartyKind`) that keeps the original type when subclasses are folded under a concrete root. |
| **Copy into leaves** | Under a merged abstract class (C04 `merge_into_leaves`), the properties and relationships of the ancestor are duplicated in each concrete subtype (D-L15-01). |
| **LLM provider** | Configuration `{type, URL, model, key}` (`anthropic`, `openai_compat`, `ollama`, `mock`). The key is encrypted on the server. See also "Code provider". |
| **Master key** | `ONTOFORGE_SECRET_KEY`: derives the encryption key (Fernet) for secrets. Without it, the `.secret` file is used. |
| **Krakie** | OntoForge mascot: a small lagoon-colored pixel-art octopus with 9 poses (welcome, thinking, reading, magnifier, graph, happy, worried, forge, trophy). It forges (two hammers on an anvil) during a generation or a transposition, then holds up a graph-shaped trophy when done. |
| **Dashboard** | Home screen of a project: state of the four steps and next action. |
| **Business map** | Screen that draws the schema in tinted zones, to read and present it (ontology or target model). |
| **Zone** | Tinted block of the business map that groups types; suggested by a strategy (perimeters, hierarchy, namespaces, communities, Krakie) and editable. |
| **Frame** | Dotted blue outline on the business map that groups types sharing the same relationship to the same target: a single arrow leaves the frame. |
| **Role** | Label of a type on the business map (main, component, hub, lookup, context, reference, document, settings), inferred from the structure and then correctable. |
| **Scenario** | Highlighting of some relationships of the business map (style, notes) without touching the model. |
| **Quick input** | Editor panel: one DSL line = one axiom. |
| **Owner / editor / reader** | An account's roles on a project (L40): the owner shares, transfers and deletes; the editor changes; the reader views and exports ("read-only"). |
| **Administrator** | Account (L42) that manages accounts (create, reset, disable, delete, promote), changes global settings and sees every project with the owner's rights. Its actions on someone else's project are traced "as administrator". |
| **Configuration-managed account** | Account declared in `ONTOFORGE_AUTH_USERS` or its file: the interface does not change its role or state; its password can be redefined in the interface (mask), then brought back to the configuration one. |
| **Provisional password** | Password given when an account is created or reset; when generated it is shown only once, and the account must change it at first sign-in. |
| **Per-account language** | Interface language (fr or en) chosen by each account and stored on the server; it also applies to Krakie and to texts generated at display time. The global setting is the default language for new accounts. |
| **Project version (`rev`, ETag)** | Number that grows with every save; every write sends it (`If-Match`) so that a conflict (409) is never silently overwritten. |
| **Presence** | Initials of the accounts currently on the project, signalled about every 20 seconds, forgotten after 60 seconds. |

## Data Therapy workshop {#atelier-data-therapy}

| Term | Definition |
|---|---|
| **Data Therapy** | Name of the guided business workshop (Jerem's framework): framing, four phases (discovery and glossary, draft modelling, sources, business rules), wrap-up. |
| **BA, scribe** | The business analyst facilitates; the scribe is the editor holding the pen (one at a time). |
| **Wall, sticky note, group, link** | The session whiteboard: a sticky note has a nature (thing, event, rule, question, irritant); a group gathers sticky notes; a named link joins any two cards. |
| **Dot** | Limited vote (3 per person per phase by default) placed on a sticky note or a group. |
| **"Pending" tray** | Where Krakie's sticky notes wait for the scribe's agreement. |
| **Passport or stamp** | Granularity test for a term: concept (has a life cycle) or attribute. Its questions only appear when the session's lifecycle option is on. |
| **Agenda** | Ordered list of a session's phases (L60): phases on or off, durations, labels, up to three custom phases with instructions; three starting templates. |
| **Lifecycle (option)** | Session option, off by default: a promoted term carries ordered states and named transitions; opens the event timeline and the "ghost entity" sign. |
| **Ghost entity** | A term promoted to a class that has no lifecycle, when the option is on. |
| **Session pause / timer pause** | The first stops participants from writing and freezes the timers; the second stops only the phase clock. |
| **Closing, reopening** | A closed session is read-only for everyone and keeps a closing snapshot; the scribe can reopen it. |
| **Snapshot** | Immutable photo of a session (wall, glossary, rules, disagreements), with no account and no first name; manual or closing. |
| **≠ marker** | Sign on a term or wall card with an open disagreement, on the projected view and the participant view; disappears on resolution. |
| **Participant request** | Break, clarification or raised hand sent by a participant; the scribe acknowledges, handles, sets aside or gives the floor. |
| **Raised hand** | Request to speak on a topic; raised hands form a queue in order of arrival. |
| **Rule sheet (Rule Capture Sheet)** | Structured business rule: statement, IF / AND IF / THEN logic, sources, rationale, impact, severity, classification. |
| **Data Gap** | A rule whose condition source is missing, or whose linked matrix row has neither system nor pivot identifier. |
| **Source matrix** | For each concept: source system, pivot identifier, owner, classification. |
| **Disagreement** | Same word with two definitions, or two words for one thing; three outcomes: two things, one meaning, open point. |
| **Facilitator tip** | Facilitation advice Krakie offers the scribe, with its reason (option off by default). |
| **Krakie (AI)** | On-request roles (definitions, "what if", sticky notes, summary draft), off by default; proposals signed "Krakie (AI)" in the tray. |
| **`.krk`** | Archive of a whole project (checked zip) to move it from one instance to another. |

## The agent team {#equipe-d-agents}

| Term | Definition |
|---|---|
| **Batch (`Lx`)** | Unit of work set out in a contract, `lots/Lx.md`. |
| **Owner / reviewer** | The agent that produces a batch / the agents that cross-review it. |
| **Review (`verdict: OK\|KO`)** | File `journal/Lx/review-<reviewer>-it<N>.md`. |
| **Agent room** | Live tracking Artifact (collection `events`). |
| **Skill** | Reusable method maintained by an agent in `skills/<name>/SKILL.md`. |
