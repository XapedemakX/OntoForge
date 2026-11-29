# Calendrier éditorial OntoForge

Neuf semaines à partir du lundi 7 décembre 2026 (jusqu'au 8 février 2027). Tout est un brouillon : rien n'est publié, chaque ligne est à rédiger par `edito`, relue par l'humaniseur et validée par Jerem avant toute publication.

Canaux : LinkedIn et Instagram (principaux), GitHub et blog (appui). Mastodon/Bluesky sont retirés du calendrier pour le garder tenable, ils restent optionnels dans `ligne-editoriale.md`. Les publications Instagram déclinent les sujets LinkedIn, avec le format et le visuel à produire ; le lien est en bio.

Langue : l'anglais est la langue de base ; les accroches, sujets, formats, visuels et appels à l'action sont écrits en anglais et courts. La colonne « Version FR » indique si une version française suit (règle dans `ligne-editoriale.md`). La colonne Vérification reste en français : c'est une note interne. Les consignes de simplicité (visuels et légendes épurés, façon curiosity.ai : beaucoup d'air, peu de couleurs, une idée par visuel, sans copier) valent pour chaque ligne.

Source de vérité : `calendrier.csv` (même contenu). Piliers : P1 Concevoir, P2 Vérifier et valider, P3 Transposer et arbitrer, P4 Curiosity et Neo4j, P5 Preuves et limites, P6 Coulisses. Les liens vers le dépôt s'écrivent `{REPO}` (l'adresse va changer) ; aucune licence n'est décidée, ne jamais écrire « open source ». Détails et règles : `ligne-editoriale.md`.

Semaines allégées : S3 (21 déc.) et S4 (28 déc.) pour les fêtes, avec peu de publications et pas d'article.

La colonne Vérification indique où retrouver la source de chaque affirmation avant publication. Aucun chiffre n'est écrit dans les accroches : ils sont revérifiés à la rédaction.


## S1 : 07/12/2026 au 13/12/2026

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-08 | mar | S1 | LinkedIn | Text post + image | P3 | Why OWL does not convert to a property graph on its own | OWL infers, a property graph constrains. That shift is the first thing to settle. | Screenshot of the Analysis & arbitration screen (three columns: auto, to arbitrate, lost), automaint example | Read the guide | en | no | docs/guide/limites.md, section « Que fait l'outil du monde ouvert ? » | à rédiger |
| 2026-12-09 | mer | S1 | Blog | Feature article | P3 | What you lose going from an ontology to a property graph | Three buckets: what passes, what needs a decision, what is lost. How to tell them apart. | Three-column diagram (local SVG) | Try it locally | en | yes | docs/RULES.md, docs/guide/regles.md ; nombre de règles à relire le jour de la rédaction | à rédiger |
| 2026-12-10 | jeu | S1 | Instagram | Carousel 1080x1350 (6 pages) | P3 | Auto, to arbitrate, lost: the three fates of an element | One ontology element, three fates in the graph. | 6 pages: one example per state, cropped product screenshot, small Krakie | Link in bio: the guide | en | no | Déclinaison de la publication LinkedIn du 8 déc. ; docs/guide/regles.md | à rédiger |
| 2026-12-11 | ven | S1 | GitHub | README and welcome discussion | P5 | Known limits, up front in the README | What the tool does not check yet, in plain words. | None, text only | Read the limits | en | no | docs/guide/limites.md | à rédiger |
| 2026-12-11 | ven | S1 | Instagram | Image 1080x1350 (series "Krakie explains", no. 1) | P5 | Krakie explains: OntoForge is a work in progress | What the tool does, and what it has not proved yet. | Pixel-art Krakie, two short sentences, plain site background | Link in bio: the limits | en | no | README.md ; docs/guide/limites.md | à rédiger |

## S2 : 14/12/2026 au 20/12/2026

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-15 | mar | S2 | LinkedIn | PDF carousel (6 pages) | P1 | Design an ontology in 7 steps | From scope to competency questions: a first model in 30 to 60 minutes. | Carousel: one step per page, simple diagram | Read the guide | en | yes | skills/ontology-rapid-design/SKILL.md | à rédiger |
| 2026-12-16 | mer | S2 | Blog | Tutorial | P1 | Get started in 10 minutes with the automaint example | Create a project, open the editor, run the analysis, download the exports. | Annotated screenshots (400 and 1440 px) | Try it locally | en | yes | README.md, parcours de démo | à rédiger |
| 2026-12-16 | mer | S2 | Instagram | Story 1080x1920 (3 screens) | P1 | The seven design steps, in stories | Where do you start? With questions, not classes. | 3 screens: competency question, candidate class, relationship; poll "which step blocks you?" | Link in bio: the guide | en | no | skills/ontology-rapid-design/SKILL.md | à rédiger |
| 2026-12-17 | jeu | S2 | Instagram | Carousel 1080x1350 (6 pages) | P1 | Design an ontology in 7 steps | A short method, from scope to first model. | 6 pages, one step per page, simple diagram, Krakie at the bottom | Link in bio: the guide | en | no | Déclinaison de la publication LinkedIn du 15 déc. ; skills/ontology-rapid-design/SKILL.md | à rédiger |
| 2026-12-18 | ven | S2 | GitHub | Discussion | P5 | Help us check the generated code on your version | The C# is not compiled, the Cypher not run on a real database. Help us verify. | Generated file excerpt with the TO VERIFY mark | Open an issue | en | no | docs/guide/limites.md | à rédiger |
| 2026-12-18 | ven | S2 | Instagram | Image 1080x1350 (series "Krakie explains", no. 2) | P1 | Krakie explains: a competency question | A question your model must be able to answer. | Krakie plus one example question (automaint), large text | Link in bio: the guide | en | no | skills/ontology-rapid-design/SKILL.md | à rédiger |

## S3 : 21/12/2026 au 27/12/2026

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | mar | S3 | LinkedIn | Text post + image | P3 | An item to arbitrate: a concrete example | An exact cardinality, two ways to convert it, one decision left to a human. | Screenshot of one finding with its options | Read the article | en | no | docs/RULES.md ; exemple trap | à rédiger |
| 2026-12-23 | mer | S3 | Instagram | Reel 1080x1920 (30 to 40 s) | P1 | Demo: create the automaint project in 30 seconds | From "New project" to the dashboard. | Vertical screen recording, burned-in captions, no sound needed | Link in bio: try it locally | en | no | README.md, parcours de démo, étape 1 ; à enregistrer avec l'exemple automaint uniquement | à rédiger |
| 2026-12-25 | ven | S3 | Instagram | Image 1080x1350 (series "Krakie explains", no. 3) | P6 | Krakie wishes you happy holidays | A pause, and back in January. | Pixel-art Krakie in a plain setting, no product claim | Link in bio | en | no | frontend/public/krakie/ | à rédiger |

## S4 : 28/12/2026 au 03/01/2027

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-29 | mar | S4 | LinkedIn | Text post | P2 | OWL 2 conformance: pick your profile (DL, EL, QL, RL) | Which profile for which use? A model can be DL and not EL. Better to know early. | Screenshot of the Conformance screen (profiles and findings) | Read the guide | en | yes | docs/guide/utilisateur.md, section Conformité OWL ; docs/guide/limites.md (profils EL, QL, RL à relire) | à rédiger |
| 2026-12-31 | jeu | S4 | Instagram | Story 1080x1920 (3 screens) | P2 | Which OWL 2 profile fits your model? | DL, EL, QL, RL: which one is yours? | 3 screens with a poll, Krakie, cropped profile table | Link in bio: the guide | en | no | Déclinaison de la publication LinkedIn du 29 déc. ; docs/guide/utilisateur.md, section Conformité OWL | à rédiger |

## S5 : 04/01/2027 au 10/01/2027

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2027-01-05 | mar | S5 | LinkedIn | Text post + image | P2 | Measure ontology quality: complete records and best practices | A definition, an author, a source, a status: a completeness score per class and property. | Screenshot of the record completeness card (Conformance screen) | Read the guide | en | yes | docs/guide/utilisateur.md, section Bonnes pratiques : fiche, dépréciation, versions (BP08 à BP16) | à rédiger |
| 2027-01-06 | mer | S5 | Blog | Feature article | P4 | Curiosity or Neo4j: what changes in the generated schema | Node types, edge pairs, enumerations, keys: what each target requires. | Curiosity vs Neo4j comparison table | Try it locally | en | yes | skills/curiosity-schema-design, skills/neo4j-schema-design ; vérifier chaque affirmation | à rédiger |
| 2027-01-06 | mer | S5 | Instagram | Carousel 1080x1350 (6 pages) | P2 | Measure ontology quality: complete records and best practices | The completeness score in six pages: what a record is missing. | 6 pages: one record field per page (definition, author, source, status), cropped screenshot, small Krakie | Link in bio: the guide | en | no | Déclinaison de la publication LinkedIn du 5 janv. ; docs/guide/utilisateur.md, section Bonnes pratiques | à rédiger |
| 2027-01-08 | ven | S5 | GitHub | Good-first-issue tickets | P6 | Three starter issues to contribute | Short, well-described tasks to get into the repository. | None | See the issues | en | no | docs/guide/contribuer.md ; tickets à créer par Jerem | à rédiger |
| 2027-01-08 | ven | S5 | Instagram | Image 1080x1350 (series "Krakie explains", no. 4) | P4 | Krakie explains: Curiosity or Neo4j? | One model, two targets, two sets of recommendations. | Krakie between two plain text labels for the targets (no third-party logo) | Link in bio: the guide | en | no | docs/guide/utilisateur.md | à rédiger |

## S6 : 11/01/2027 au 17/01/2027

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2027-01-12 | mar | S6 | LinkedIn | PDF carousel (7 pages) | P2 | SHACL: what generated shapes do not reproduce | An OWL axiom is not a SHACL constraint. How to read them together. | Screenshot of the SHACL screen (shape grid) and OWL vs SHACL diagram | Read the guide | en | yes | docs/guide/limites.md, section « Les shapes générées équivalent-elles à l'ontologie ? » ; docs/guide/utilisateur.md, section SHACL | à rédiger |
| 2027-01-13 | mer | S6 | Instagram | Reel 1080x1920 (30 to 45 s) | P3 | Demo: read an item to arbitrate | Open a finding, read the options, decide. | Vertical screen recording, zoom on the three columns, captions | Link in bio: try it locally | en | no | README.md, parcours de démo, étape 4 ; exemple trap | à rédiger |
| 2027-01-15 | ven | S6 | GitHub | Discussion | P1 | Which sample ontology is missing? | Suggest a generic domain for a third example. | None | Join the discussion | en | no | samples/ (automaint, trap) | à rédiger |
| 2027-01-15 | ven | S6 | Instagram | Carousel 1080x1350 (7 pages) | P2 | SHACL: what shapes do not reproduce | OWL infers, SHACL constrains. Seven pages to stop mixing them up. | 7 pages: automaint example, an OWL rule and its shape, validation screenshot (4 expected violations on the sample) | Link in bio: the guide | en | no | Déclinaison de la publication LinkedIn du 12 janv. ; docs/guide/limites.md ; samples/automaint | à rédiger |

## S7 : 18/01/2027 au 24/01/2027

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2027-01-19 | mar | S7 | LinkedIn | Text post + image | P6 | An agent team and cross reviews: how OntoForge is built | Every batch is reviewed by a different role before it closes. | Batch cycle diagram (SVG) | Read the contributing guide | en | no | docs/TEAM.md, docs/guide/contribuer.md ; ne rien révéler d'exploitable | à rédiger |
| 2027-01-20 | mer | S7 | Blog | Feature article | P6 | Building a tool with an agent team: what works, what is left | A plain account, no varnish. | Review matrix diagram | Read the contributing guide | en | yes | docs/TEAM.md ; aucun chiffre sans source | à rédiger |
| 2027-01-20 | mer | S7 | Instagram | Reel 1080x1920 (30 to 40 s) | P1 | Demo: the business map, to show a model to non-specialists | The schema in tinted zones, readable at a glance. | Vertical screen recording of the Business map (automaint example), burned-in captions | Link in bio: try it locally | en | no | docs/guide/utilisateur.md, section Carte métier | à rédiger |
| 2027-01-22 | ven | S7 | GitHub | Release notes | P6 | Next release notes | To write from the real changes in the repository. | None | Read the changelog | en | no | docs/guide/CHANGELOG.md | à rédiger |
| 2027-01-22 | ven | S7 | Instagram | Image 1080x1350 (series "Krakie explains", no. 5) | P5 | Krakie explains: "TO VERIFY" | When an API is not confirmed, the generated code says so. | Krakie plus a code excerpt with the mark, enlarged text | Link in bio: the limits | en | no | docs/guide/limites.md | à rédiger |

## S8 : 25/01/2027 au 31/01/2027

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2027-01-26 | mar | S8 | LinkedIn | Text post + image | P1 | From CSV or SQL to a draft ontology | The assistant proposes, you accept item by item. | Screenshot of the assistant with a draft | Try it locally | en | yes | README.md, parcours de démo, étape 8 ; vérifier le mode mock | à rédiger |
| 2027-01-27 | mer | S8 | Instagram | Reel 1080x1920 (30 to 45 s) | P1 | Demo: from CSV to a draft ontology | The assistant proposes, you accept item by item. | Vertical screen recording, captions, mock mode shown on screen | Link in bio: try it locally | en | no | README.md, parcours de démo, étape 8 ; vérifier le mode mock | à rédiger |
| 2027-01-29 | ven | S8 | GitHub | Discussion | P4 | Curiosity.Library feedback: which calls to confirm? | The list of calls marked TO VERIFY, open to feedback. | Excerpt of the list | Reply | en | no | docs/guide/limites.md | à rédiger |
| 2027-01-29 | ven | S8 | Instagram | Story 1080x1920 (3 screens) | P2 | owl:imports: the tool flags them, it does not resolve them | Imported terms are kept by IRI and flagged. What to do with them is up to you. | 3 screens with a poll "do you use imports?", Krakie | Link in bio: the limits | en | no | docs/guide/limites.md, question « owl:imports est-il résolu ? » (non, hors ligne ; signalé par M02 et BP05) | à rédiger |

## S9 : 01/02/2027 au 07/02/2027

| Date | Jour | Sem. | Canal | Format | Pilier | Sujet | Accroche | Visuel | Appel à l'action | Langue | Version FR | Vérification | Statut |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2027-02-02 | mar | S9 | LinkedIn | Text post | P5 | Eight weeks in: what we learned | A factual look at reactions, questions and fixes. | None, or a screenshot of the tracking table | See the repository ({REPO}) | en | yes | indicateurs du mois, relevés à la main | à rédiger |
| 2027-02-03 | mer | S9 | Blog | Method note | P2 | Record, deprecation, version: keeping an ontology alive | Deprecate instead of delete, get a version number: how an ontology evolves without breaking data. | Screenshots of the Record and Versions cards, entity life-cycle diagram | Read the guide | en | yes | docs/guide/utilisateur.md, section Bonnes pratiques : fiche, dépréciation, versions | à rédiger |
| 2027-02-03 | mer | S9 | Instagram | Carousel 1080x1350 (6 pages) | P4 | The generated Curiosity files, one by one | Schema.cs, Edges.cs, RegisterSchema.cs, Connector.cs: what each is for. | 6 pages, one per file, cropped excerpts, note that the code is not compiled | Link in bio: the guide | en | no | README.md ; code non compilé, à rappeler | à rédiger |
| 2027-02-04 | jeu | S9 | GitHub | Documentation page | P2 | Ontology versions: the proposed SemVer number and what it means | Major, minor, patch: what changes when you remove or add a class. | Screenshot of the Versions card | Read the guide | en | no | docs/guide/utilisateur.md, section Versions de l'ontologie | à rédiger |
| 2027-02-05 | ven | S9 | Instagram | Image 1080x1350 (series "Krakie explains", no. 6) | P5 | Krakie explains: recap and next steps | What we learned, what comes next. | Krakie, 3 bullets, no figures | Link in bio | en | no | docs/BACKLOG.md ; ne citer que ce qui est décidé | à rédiger |
