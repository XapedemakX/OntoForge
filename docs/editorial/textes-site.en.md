# OntoForge site copy (English, source text)

English is the source language of the site and of all communication (decision of 28/11). French (`textes-site.md`) is the translation, with the same identifiers and the "Proofs" table. Nothing is published.

Notes for the webmaster:
- Short on purpose: one sentence per capability, short titles. If a line must be cut, cut the second sentence, never the limits.
- `{REPO}` = https://github.com/XapedemakX/ontoforge. `{DOC}` = `{REPO}/blob/main/docs/guide` (default branch and visibility to confirm with Jerem). English guide files end in `.en.md`.
- Licence: none for now. Say "source code viewable on GitHub", never "open source".
- No client name, no testimonial, no figure beyond: 66 rules, 24 classes (automaint), port 8088, about ten minutes of demo.

## Home

- `home.hero.title`: Model your data, from ontology to property graph
- `home.hero.subtitle`: Design and check an OWL ontology, then turn it into a Curiosity or Neo4j model.
- `home.hero.cta1`: Try it locally → `{REPO}/blob/main/README.en.md`
- `home.hero.cta2`: Read the docs → `{DOC}/utilisateur.en.md`

Values (one sentence each):
- `home.values.1`: **Model.** Draw an OWL 2 ontology, or import RDF, SQL, CSV or JSON Schema.
- `home.values.2`: **Validate.** Check OWL 2 profiles, best practices and SHACL shapes.
- `home.values.3`: **Version.** Keep records, versions and the reason behind every decision.
- `home.values.4`: **Transpose, no silent loss.** Every loss is flagged. You arbitrate.
- `home.values.5`: **Query.** Ask in a guided sentence or in plain language.

How it works:
- `home.how.1`: Draw or import an OWL ontology.
- `home.how.2`: Review what the 66 rules found: automatic, to arbitrate, lost.
- `home.how.3`: Decide, then generate the code for Curiosity or Neo4j.
- `home.how.link`: The full walkthrough → `{DOC}/utilisateur.en.md`

Three states of a finding:
- `states.auto`: Automatic. Applied without asking you.
- `states.review`: To arbitrate. One option recommended, you decide.
- `states.lost`: Lost. No native equivalent, so you pick a compensation.

Limits:
- `home.honest.title`: Known limits
- `home.honest.text`: The generated C# has not been compiled and the Cypher has not been run on a real database. Uncertain calls are marked `À VÉRIFIER` ("to verify").
- `home.honest.link`: All known limits → `{DOC}/limites.en.md`

Closing call:
- `home.cta.title`: Try it on an example
- `home.cta.text`: A sample project and a "trap" ontology covering all 66 rules are included. The demo takes about ten minutes.
- `home.cta.button1`: Try it locally → `{REPO}/blob/main/README.en.md`
- `home.cta.source`: Source code viewable on GitHub → `{REPO}`

## Features

- `features.title`: What OntoForge does
- `features.design`: **Design.** Graphical editor, list view, quick entry, business map.
- `features.import`: **Import.** RDF files, SQL, CSV and JSON Schema, with a preview before anything is written.
- `features.check`: **Check.** OWL 2 profiles, best practices, optional HermiT reasoner, SHACL shapes.
- `features.version`: **Version.** Records, deprecation, version numbers, target versions, justification file.
- `features.transpose`: **Transpose.** 66 rules, three levels, one human decision per loss.
- `features.generate`: **Generate.** C# for Curiosity, Cypher for Neo4j, GraphQL schema, transposition report.
- `features.query`: **Query.** Guided or natural-language questions on a SPARQL endpoint or the local test triplestore.
- `features.krakie`: **Krakie.** An assistant that proposes changes as cards. Nothing applies without your click.
- `features.team`: **Share.** Accounts, reader and editor roles, French and English, light and dark.

## About

- `about.title`: About
- `about.p1`: OntoForge helps you design an ontology and turn it into a model a graph database can hold. Between the two, some things disappear or change meaning.
- `about.p2`: It transposes what is trivial and shows you what is not. The decision stays human and is kept in writing.
- `about.p3`: Built by a team of Claude agents coordinated by a project lead. Contracts, reviews and decisions are in the repository.
- `about.p4`: Priority target: Curiosity. Neo4j is supported too. Curiosity is a third-party product, and OntoForge is not an official extension of it.
- `about.link`: Source code viewable on GitHub → `{REPO}`

## Krakie bubble

Questions to pick from, answers written in advance, one link each. No free input.

- `krakie.greeting`: Hi, I'm Krakie. Pick a question.
1. `krakie.q1.q`: What is OntoForge for?
   `krakie.q1.a`: Designing an OWL 2 ontology and turning it into a Curiosity or Neo4j model. What gets lost is flagged, and you decide.
   `krakie.q1.link`: User guide → `{DOC}/utilisateur.en.md`
2. `krakie.q2.q`: Can I model an ontology in it?
   `krakie.q2.a`: Yes. Draw it, or import RDF, SQL, CSV or JSON Schema, then check conformance and SHACL shapes.
   `krakie.q2.link`: The editor → `{DOC}/utilisateur.en.md` (section "Ontology: the graphical editor")
3. `krakie.q3.q`: What gets lost from OWL to a property graph?
   `krakie.q3.a`: Class disjointness, for example, has no native equivalent. OntoForge flags it and proposes a validation, a query or a materialization.
   `krakie.q3.link`: The 66 rules → `{DOC}/regles.en.md`
4. `krakie.q4.q`: How do I try it?
   `krakie.q4.a`: Run `docker compose up --build`, then open http://localhost:8088. It listens on your machine only.
   `krakie.q4.link`: Try it locally → `{REPO}/blob/main/README.en.md`
5. `krakie.q5.q`: Is the generated code reliable?
   `krakie.q5.a`: Not verified end to end: the C# has not been compiled and the Cypher has not been run on a real database.
   `krakie.q5.link`: Known limits → `{DOC}/limites.en.md`
- `krakie.fallback`: I only answer these. The app understands more: see the guide. Your data stays in your Docker volume unless you configure a language-model provider.

## Krakie explains (social series)

- `explain.1.title`: What does OntoForge do?
- `explain.1.l1`: You design an OWL ontology.
- `explain.1.l2`: It becomes a Curiosity or Neo4j model.
- `explain.1.l3`: What gets lost is flagged. You decide.
- Suggested caption: Design the ontology. See what a graph database cannot keep. Decide. Try it locally (link depends on Jerem; no account exists yet).

## To confirm with Jerem
- Public or private repository, default branch (for the `{DOC}` links).
- Contact or issue-tracking address: none provided, the site shows none.
