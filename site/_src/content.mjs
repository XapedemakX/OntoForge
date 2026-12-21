// Site copy. English is the base language (site root), French lives under /fr/. Same keys in both.
// Mirror for editors: docs/editorial/textes-site.en.md and textes-site.md. HTML is allowed only where noted.
// Links are relative to the language root ("docs/rules.html"). No link to a code repository, no local install: see site/README.md.
export const LANGS = ['en', 'fr']          // first = site root

// The three examples of the home page. Same OWL as the sheets C01, C03 and O06 of docs/guide/regles.md.
export const LEDGER = [
  { id: 'C01', cls: 'auto', href: 'docs/rules.html#c01-classe-type-de-noeud', owl: 'ex:Vehicle a owl:Class .' },
  { id: 'C03', cls: 'review', href: 'docs/rules.html#c03-heritage-multiple', owl: 'ex:Hybrid a owl:Class ;\n  rdfs:subClassOf\n    ex:Petrol, ex:Electric .' },
  { id: 'O06', cls: 'lost', href: 'docs/rules.html#o06-propriete-transitive', owl: 'ex:isComponentOf a\n  owl:TransitiveProperty .' },
]
// Files written for each target (docs/guide/utilisateur.md, "Exports")
export const FILES = { curiosity: ['Schema.cs', 'Edges.cs', 'RegisterSchema.cs', 'Connector.cs'], neo4j: ['schema.cypher', 'ingest.cypher', 'validation.cypher', 'model.mmd'] }

export const content = {
  en: {
    locale: 'en_US', other: 'fr',
    ui: {
      skip: 'Skip to content', nav: 'Main navigation', menu: 'Menu', theme: 'Toggle light or dark theme',
      home: 'OntoForge, home', langLabel: 'Version française', langShort: 'FR', footerNav: 'Footer',
      footer: 'OntoForge. No tracker, no cookie.',
      pages: { features: 'Features', how: 'How it works', docs: 'Docs', blog: 'Blog', about: 'About', limits: 'Known limits' },
      other: 'Français', ogAlt: 'OntoForge: editor screenshot and Krakie, the mascot.',
      docNav: 'Documentation pages', onPage: 'On this page', prev: 'Previous', next: 'Next',
    },
    meta: {
      // cm template (codes-web.md §6): "Subject | OntoForge", 50-60 characters; descriptions 120-155 characters.
      home: { title: 'Model your data, from ontology to property graph | OntoForge', desc: 'Design and check an OWL ontology, then turn it into a Curiosity or Neo4j model. Every loss is flagged, you decide, and the reason is kept.' },
      features: { title: 'Features: design, check, transpose, generate | OntoForge', desc: 'Design, import, check, transpose, generate and query: what OntoForge does for OWL 2 / SHACL ontologies and Curiosity or Neo4j models.' },
      how: { title: 'How it works: OWL ontology to property graph | OntoForge', desc: 'Draw or import an OWL ontology, review what the 66 transposition rules found, then decide and generate the code for Curiosity or Neo4j.' },
      docs: { title: 'Docs: user guide, 66 transposition rules, glossary | OntoForge', desc: 'Read the OntoForge documentation: a user guide screen by screen, the 66 transposition rules with OWL examples, a glossary and the known limits.' },
      about: { title: 'About: ontology design for graph databases | OntoForge', desc: 'OntoForge helps you design an ontology and turn it into a model a graph database can hold. The decision stays human and is kept in writing.' },
      blog: { title: 'Blog: ontologies, SHACL and property graphs | OntoForge', desc: 'In-depth articles on OWL ontologies, SHACL, property graphs and the Neo4j OGS export: what is lost on the way and how to decide what to do about it.' },
      limits: { title: 'Known limits: what is not verified yet | OntoForge', desc: 'What OntoForge has not verified yet, what a property graph cannot hold, and what the tool does not do. Generated code, checks, queries, assistant.' },
    },
    home: {
      title: 'Model your data, from ontology to property graph.',
      lead: 'Design and check an OWL ontology, then turn it into a Curiosity or Neo4j model. OntoForge shows you what gets lost on the way, and you decide what to do about it.',
      cta1: ['See how it works', 'how-it-works.html'], cta2: ['Read the docs', 'docs.html'],
      specs: 'OWL 2, SHACL, 66 transposition rules, Curiosity and Neo4j',
      heroShot: ['ontologie', 'The graphical editor on the AutoMaint sample: the class tree on the left, the class graph in the centre.'],
      ledger: {
        title: 'No silent loss.', text: 'A property graph does not hold everything OWL can say. Each finding gets one of three levels.',
        owl: 'In OWL', rule: 'Rule',
        rows: [
          ['Automatic', 'A class becomes a node type', 'Applied without asking you.', 'a node type (C# class)', 'a label'],
          ['To decide', 'A class with two parents', 'One option is recommended. You choose.', 'one main parent, the others become booleans', 'one label per parent'],
          ['Lost', 'A transitive relationship', 'No native equivalent. You pick a compensation.', 'a derived edge, recomputed after ingestion', 'a variable-length query'],
        ],
        more: ['See the 66 rules', 'docs/rules.html'],
      },
      decide: { title: 'You decide, and the reason is kept.', text: 'Findings are grouped by rule, with a recommended option for each target. Accept it or choose another one, and write why. Who decided, when and why goes into a justification file you can download.',
        link: ['Review and decide', 'docs/decisions.html'], shot: ['analyse', 'Analysis and decisions screen: 118 findings transposed automatically, 40 to decide, 1 lost. The lost finding is open, with its two options and the recommendation for Curiosity.'] },
      stages: { title: 'One workbench, four stages.', items: [
        ['Design', 'Draw classes and relationships, or import RDF, SQL, CSV or JSON Schema. The business map makes the model readable for everyone.', 'docs/ontology-editor.html', 'carte-metier', 'Business map of the AutoMaint sample: types grouped in tinted zones and linked by named relationships.'],
        ['Check', 'OWL 2 profiles, best practices, SHACL shapes, and an optional reasoner.', 'docs/checks.html', 'conformite', 'OWL 2 conformance screen: profiles, record completeness and ontology header.'],
        ['Transpose', 'The 66 rules compare the ontology with the target. You settle what needs a decision, then read the resulting model.', 'docs/decisions.html', 'modele', 'Target model for Curiosity: the 18 node types with their labels, key and properties, and the classes they come from.'],
        ['Generate', 'Download the code for the target, the GraphQL schema and the transposition report.', 'docs/exports.html', 'exports', 'Exports screen: the list of generated files and the C# code of Schema.cs.'],
      ] },
      workshop: { title: 'Data Therapy', text: 'A guided business workshop. Experts put their words and questions on a shared wall, the group agrees on definitions, and you promote what is ready into the ontology.', link: ['Run a workshop', 'docs/data-therapy.html'],
        shot: ['workshop-projected', 'Projected view of a workshop: sticky notes grouped into work order, vehicle and workshop slot, linked by named relationships, and an open question on the right.'] },
      files: { title: 'What you leave with', curiosity: 'For Curiosity', neo4j: 'For Neo4j', both: 'For both', bothFiles: ['schema.graphql', 'rapport-transposition.md'],
        notes: ['Node types, edges, registration and connector, in C#.', 'Constraints, ingestion and validation in Cypher, a diagram, and an export in the Neo4j OGS format.', 'A GraphQL schema and the report of what was transposed, compensated or lost.'],
        caveat: 'The generated C# has not been compiled yet, and the Cypher has not been run on a real database.', caveatLink: ['Known limits', 'limits.html'] },
      cta: { title: 'Look at it screen by screen.', text: 'The user guide covers each screen, from the first class to the generated files.', b1: ['Read the docs', 'docs.html'], b2: ['See the features', 'features.html'] },
    },
    features: {
      title: 'What OntoForge does', intro: 'Four stages, from the first class to the generated files, with a workshop before and queries after.',
      blocks: [
        { title: 'Design', link: ['The ontology editor', 'docs/ontology-editor.html'], shot: ['ontologie', 'Graphical editor on the AutoMaint sample: class tree and class graph.'],
          items: [['Graphical editor', 'Classes, relationships and restrictions on a canvas, each change checked against OWL 2.'], ['List view and quick entry', 'The same ontology as records, or one line per axiom.'], ['Business map', 'Types grouped in zones, for readers who do not know OWL.'], ['Import', 'RDF files, SQL, CSV and JSON Schema, with a preview before anything is written.']] },
        { title: 'Check', link: ['Checks', 'docs/checks.html'], shot: ['conformite', 'OWL 2 conformance screen: profiles, record completeness and ontology header.'],
          items: [['OWL 2 profiles', 'DL, EL, QL and RL, with the reference to the specification.'], ['Best practices', 'Labels, definitions, authors, sources, status, and pitfalls to review.'], ['SHACL shapes', 'Written by hand, or generated from the ontology.'], ['Reasoner', 'HermiT as an option: consistency and inferred classes.']] },
        { title: 'Transpose', link: ['Decisions', 'docs/decisions.html'], shot: ['analyse', 'Analysis and decisions screen: findings grouped by rule, the lost one open with its two options.'],
          items: [['66 rules, three levels', 'Automatic, to decide, lost.'], ['A recommendation per target', 'Curiosity and Neo4j do not call for the same choices.'], ['A decision with its reason', 'One finding at a time, one rule at a time, or one branch at a time.'], ['Justification file', 'The chosen model, the losses, the compensations and who decided what.']] },
        { title: 'Generate', link: ['Exports', 'docs/exports.html'], shot: ['exports', 'Exports screen: list of generated files and the C# code of Schema.cs.'],
          items: [['Curiosity', 'Node types, edges, registration and connector in C#.'], ['Neo4j', 'Constraints, ingestion and validation in Cypher, and an OGS export.'], ['GraphQL', 'A schema for each target.'], ['Versions', 'Target versions, deprecated entities and the history of generations.']] },
        { title: 'Query', link: ['Queries', 'docs/queries.html'], shot: ['requete', 'Query screen: the typed question "models made by Renault or Toyota", the words recognised in colour, and the results.'],
          items: [['Search in plain words', 'Recognised words are coloured by role. No language model is needed.'], ['Guided search and SPARQL', 'Build the sentence step by step, or write the query yourself.'], ['A small built-in data store', 'Load sample data and test your questions before choosing a database.'], ['Translation', 'The guided query is also written in Cypher, Curiosity C# and GraphQL, with the points to check.']] },
        { title: 'Data Therapy', link: ['Run a workshop', 'docs/data-therapy.html'], shot: ['workshop-ba', 'Facilitator view of a workshop: the six phases and the timer, the wall of sticky notes and the people in the room.'],
          items: [['A guided business workshop', 'Six phases with a timer: framing, glossary, draft model, sources, rules, wrap-up.'], ['Three views', 'The facilitator, each participant, and the projected wall.'], ['You promote', 'Nothing enters the ontology before the facilitator clicks Promote.'], ['Report', 'Word or PDF, with the glossary, the rules and the open points.']] },
      ],
      more: { title: 'And around it', items: [
        ['Krakie', 'An assistant that proposes changes as cards. Nothing applies without your click.', 'docs/krakie.html'],
        ['Sharing', 'Each project has an owner, editors and readers.', 'docs/getting-started.html#partager-un-projet'],
        ['Phone and tablet', 'Decide on findings, join a workshop or search from a phone.', 'docs/mobile.html'],
        ['Two languages', 'English and French, light and dark.', ''],
      ] },
    },
    how: {
      title: 'Three steps, one decision point.', intro: 'The example below is AutoMaint, a sample ontology about car maintenance.',
      steps: [
        { title: 'Draw or import', text: 'Start from a blank canvas, from an RDF file, or from an SQL, CSV or JSON Schema structure. OntoForge checks the ontology against OWL 2 as you go.', shot: 'ontologie', alt: 'Graphical editor with the class tree and graph of the AutoMaint sample.', link: ['The ontology editor', 'docs/ontology-editor.html'] },
        { title: 'Review the findings', text: 'Choose a target. The 66 rules sort every construct: automatic, to decide, or lost. Each finding comes with its options and one recommendation.', shot: 'analyse', alt: 'Analysis and decisions screen: findings grouped by rule, the lost one open with its options.', link: ['The 66 rules', 'docs/rules.html'] },
        { title: 'Decide and generate', text: 'Settle what needs a decision and write why. Read the target model, then download the code and the report for Curiosity or Neo4j.', shot: 'modele', alt: 'Target model for Curiosity: the node types with their labels, key and properties, and the classes they come from.', link: ['Exports', 'docs/exports.html'] },
      ],
      end: { title: 'Changing your mind is fine.', text: 'Until you decide, the recommendation applies and the report says so. Change a decision or the ontology, run the analysis again, and the model and the files follow.', b: ['Read the docs', 'docs.html'] },
    },
    docs: {
      title: 'Docs', suffix: 'OntoForge docs', intro: 'One page per topic, in English and in French.',
      groups: [['User guide', ['getting-started', 'data-therapy', 'ontology-editor', 'business-map', 'checks', 'decisions', 'exports', 'queries', 'krakie', 'mobile']], ['Reference', ['rules', 'glossary']]],
      limits: 'What is not verified, and what the tool does not do.',
      pages: {
        'getting-started': ['Getting started', 'The four stages, projects, import, sharing.'],
        'data-therapy': ['Data Therapy', 'Run a guided business workshop.'],
        'ontology-editor': ['Ontology editor', 'Graph, list view, quick entry, files.'],
        'business-map': ['Business map', 'A map of the types, for everyone.'],
        checks: ['Checks', 'OWL 2, best practices, reasoner, SHACL.'],
        decisions: ['Decisions', 'Findings, options, reasons, target model.'],
        exports: ['Exports', 'Files for Curiosity and Neo4j, OGS, versions.'],
        queries: ['Queries', 'Plain words, guided search, SPARQL.'],
        krakie: ['Krakie', 'The assistant: what she proposes, what she never does.'],
        mobile: ['Phone and tablet', 'What you can do on a small screen.'],
        rules: ['The 66 transposition rules', 'Each rule with its OWL example, for Curiosity and Neo4j.'],
        glossary: ['Glossary', 'OWL, SHACL and property graph terms.'],
      },
      descs: {
        'getting-started': 'OntoForge user guide: the four stages at a glance, creating and importing a project, SQL, CSV or JSON Schema import, sharing and the dashboard.',
        'data-therapy': 'OntoForge user guide: run a Data Therapy session, a guided business workshop with six phases, a shared wall, participants and a report.',
        'ontology-editor': 'OntoForge user guide: draw an OWL 2 ontology in the graphical editor, read the legend and the VOWL notation, use the list view and the file editor.',
        'business-map': 'OntoForge user guide: the business map groups the types of an ontology in zones, with named relationships and volumes, for a non-technical audience.',
        checks: 'OntoForge user guide: OWL 2 profiles, best practices, record completeness, design checks, the HermiT reasoner and SHACL shapes.',
        decisions: 'OntoForge user guide: read the findings of the 66 rules, choose an option, write the reason, export the justification file and read the target model.',
        exports: 'OntoForge user guide: the files generated for Curiosity and Neo4j, the OGS export, and how standard and target versions are tracked.',
        queries: 'OntoForge user guide: search the data in plain words, build a guided query, write SPARQL, and let Guess it find the individual you have in mind.',
        krakie: 'OntoForge user guide: Krakie, the assistant. She drafts an ontology from a document and proposes changes as cards you accept or reject.',
        mobile: 'OntoForge user guide: decide on findings, follow a workshop, edit a record or search the data on a phone or a tablet.',
        rules: 'The 66 rules OntoForge uses to turn an OWL 2 / SHACL ontology into a property graph: OWL example, Curiosity and Neo4j option, what is lost.',
        glossary: 'Glossary of the terms used in OntoForge: OWL, RDF, SHACL, property graph, Curiosity, Neo4j, decisions and the Data Therapy workshop.',
      },
    },
    about: {
      title: 'About',
      ps: ['OntoForge helps you design an ontology and turn it into a model a graph database can hold. Between the two, some things disappear or change meaning.', 'It transposes what is trivial and shows you what is not. The decision stays human and is kept in writing.', 'It is built by a team of Claude agents coordinated by a project lead.', 'The priority target is Curiosity. Neo4j is supported too. Both are third-party products, and OntoForge is not an official extension of either.'],
      links: [['How it works', 'how-it-works.html'], ['Known limits', 'limits.html']],
    },
    // Checked against docs/guide/limites.en.md, which stays internal (it cites reviews and server settings). HTML allowed.
    limits: {
      title: 'Known limits', intro: 'What is not verified yet, what a property graph cannot hold, and what the tool does not do.',
      groups: [
        ['Generated code', [
          'The Curiosity C# has not been compiled. Its syntax is checked, and calls that are not confirmed carry the mark <code>À VÉRIFIER</code> ("to verify").',
          'The Neo4j Cypher has not been run on a real database. Constraints reserved for the Enterprise edition are kept in a separate section.',
          'The OGS export has not been validated against the official 3.0.0 schema. It is an export only: there is no OGS import.',
          'The GraphQL schema is to be checked with your version of the Neo4j library. For Curiosity, it is a read contract.']],
        ['Transposition', [
          'A lost finding stays lost. A validation, a query or a materialization limits the damage, and the report says which one applies.',
          'Defined classes, general axioms and property chains are inference rules. A property graph has no equivalent for them.',
          'Turning an axiom into a constraint makes it stricter: OWL infers, a property graph checks. The report says so.',
          'Neo4j has no exact decimal type. The value becomes a float, or text if you need it exact.']],
        ['Checks', [
          'Imported ontologies (<code>owl:imports</code>) are not downloaded. Their terms are kept by address and flagged.',
          'The EL, QL and RL profile checks rely on lists that still need a second reading against the specification.',
          'The HermiT reasoner says whether the ontology is consistent. It does not explain why it is not, and only gives guarantees for OWL 2 DL.',
          'Shapes generated from the ontology are not equivalent to it. The screen lists what they do not reproduce.']],
        ['Queries', [
          'Search in plain words does not count, add up or sort. Some negations are listed as not recognised instead of being applied.',
          'The Cypher and Curiosity translations of a query are to be checked before use.',
          'Guess it works on classes of up to 5,000 individuals.']],
        ['Assistant and workshop', [
          'The assistant has only been tested with simulated answers, not with a real language model.',
          'There is no real-time co-editing. If two people save at the same time, the second one reloads the project first.',
          'Importing the workshop report into Google Docs has not been tried.']],
      ],
      link: ['Back to the docs', 'docs.html'],
    },
    blog: {
      title: 'Blog', intro: 'Articles on ontologies and property graphs.', introDraft: 'These articles are drafts under review.',
      draft: 'Draft', by: 'OntoForge team', read: 'min read', back: 'All articles', further: 'Further reading', docLink: ['The 66 rules', 'docs/rules.html'],
    },
    krakie: {
      open: 'Questions', close: 'Close', title: 'Krakie', hello: 'Hi, I\'m Krakie. Pick a question.', note: 'Answers written in advance. Nothing is sent.',
      qa: [
        ['What is OntoForge for?', 'Designing an OWL 2 ontology and turning it into a Curiosity or Neo4j model. What gets lost is flagged, and you decide.', 'How it works', 'how-it-works.html'],
        ['Can I start from existing data?', 'Yes. Import RDF, SQL, CSV or JSON Schema, look at the preview, then edit the ontology on the canvas.', 'Getting started', 'docs/getting-started.html'],
        ['What gets lost from OWL to a property graph?', 'A transitive relationship, for example, has no native equivalent. OntoForge flags it and proposes a derived edge or a query.', 'The 66 rules', 'docs/rules.html'],
        ['What do I get at the end?', 'C# files for Curiosity or Cypher files for Neo4j, a GraphQL schema, and a report of what was transposed, compensated or lost.', 'Exports', 'docs/exports.html'],
        ['Is the generated code reliable?', 'Not verified end to end: the C# has not been compiled and the Cypher has not been run on a real database.', 'Known limits', 'limits.html'],
      ],
    },
  },

  fr: {
    locale: 'fr_FR', other: 'en',
    ui: {
      skip: 'Aller au contenu', nav: 'Navigation principale', menu: 'Menu', theme: 'Basculer le thème clair ou sombre',
      home: 'OntoForge, accueil', langLabel: 'English version', langShort: 'EN', footerNav: 'Pied de page',
      footer: 'OntoForge. Sans traceur ni cookie.',
      pages: { features: 'Fonctionnalités', how: 'Comment ça marche', docs: 'Documentation', blog: 'Blog', about: 'À propos', limits: 'Limites connues' },
      other: 'English', ogAlt: 'OntoForge : capture de l\'éditeur et Krakie, la mascotte.',
      docNav: 'Pages de la documentation', onPage: 'Sur cette page', prev: 'Précédent', next: 'Suivant',
    },
    meta: {
      // Home title is Jerem's promise (67 characters, above the cm 60 target: kept on purpose).
      home: { title: 'Modélisez vos données, de l\'ontologie au property graph | OntoForge', desc: 'Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j. Chaque perte est signalée, vous décidez, la raison est gardée.' },
      features: { title: 'Fonctionnalités : concevoir, vérifier, transposer | OntoForge', desc: 'Concevoir, importer, vérifier, transposer, générer, interroger : ce que fait OntoForge pour les ontologies OWL 2 / SHACL et les modèles Curiosity ou Neo4j.' },
      how: { title: 'Comment ça marche : de l\'ontologie OWL au graphe | OntoForge', desc: 'Dessinez ou importez une ontologie OWL, relisez ce que les 66 règles de transposition ont trouvé, puis décidez et générez le code pour Curiosity ou Neo4j.' },
      docs: { title: 'Documentation : guide, 66 règles, glossaire | OntoForge', desc: 'Lire la documentation d\'OntoForge : le guide utilisateur écran par écran, les 66 règles de transposition avec exemples OWL, un glossaire et les limites.' },
      about: { title: 'À propos : des ontologies aux bases graphe | OntoForge', desc: 'OntoForge aide à concevoir une ontologie et à en faire un modèle qu\'une base graphe peut accueillir. La décision reste humaine et se garde par écrit.' },
      blog: { title: 'Blog : ontologies, SHACL et property graphs | OntoForge', desc: 'Articles de fond sur les ontologies OWL, SHACL, les property graphs et l\'export OGS de Neo4j : ce qui se perd en route et comment décider quoi en faire.' },
      limits: { title: 'Limites connues : ce qui n\'est pas vérifié | OntoForge', desc: 'Ce qu\'OntoForge n\'a pas encore vérifié, ce qu\'un property graph ne sait pas porter et ce que l\'outil ne fait pas : code généré, contrôles, requêtes, assistant.' },
    },
    home: {
      title: 'Modélisez vos données, de l\'ontologie au property graph.',
      lead: 'Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j. OntoForge vous montre ce qui se perd en route, et vous décidez quoi en faire.',
      cta1: ['Voir comment ça marche', 'how-it-works.html'], cta2: ['Lire la documentation', 'docs.html'],
      specs: 'OWL 2, SHACL, 66 règles de transposition, Curiosity et Neo4j',
      heroShot: ['ontologie', 'L\'éditeur graphique sur l\'exemple AutoMaint : l\'arbre des classes à gauche, le graphe des classes au centre.'],
      ledger: {
        title: 'Aucune perte silencieuse.', text: 'Un property graph ne porte pas tout ce qu\'OWL sait dire. Chaque constat reçoit un de ces trois niveaux.',
        owl: 'En OWL', rule: 'Règle',
        rows: [
          ['Automatique', 'Une classe devient un type de nœud', 'Appliqué sans vous demander.', 'un type de nœud (classe C#)', 'un label'],
          ['À arbitrer', 'Une classe a deux parents', 'Une option est recommandée. Vous choisissez.', 'un parent principal, les autres deviennent des booléens', 'un label par parent'],
          ['Perdu', 'Une relation est transitive', 'Pas d\'équivalent natif. Vous choisissez une compensation.', 'une arête dérivée, recalculée après ingestion', 'une requête à longueur variable'],
        ],
        more: ['Voir les 66 règles', 'docs/rules.html'],
      },
      decide: { title: 'Vous décidez, et la raison est gardée.', text: 'Les constats sont groupés par règle, avec une option recommandée pour chaque cible. Acceptez-la ou choisissez-en une autre, et écrivez pourquoi. Qui a décidé, quand et pourquoi : tout va dans un dossier de justification à télécharger.',
        link: ['Relire et arbitrer', 'docs/decisions.html'], shot: ['analyse', 'Écran Analyse et arbitrage : 118 constats transposés automatiquement, 40 à arbitrer, 1 perdu. Le constat perdu est ouvert, avec ses deux options et la recommandation pour Curiosity.'] },
      stages: { title: 'Un seul atelier, quatre étapes.', items: [
        ['Concevoir', 'Dessinez classes et relations, ou importez du RDF, du SQL, du CSV ou du JSON Schema. La carte métier rend le modèle lisible par tous.', 'docs/ontology-editor.html', 'carte-metier', 'Carte métier de l\'exemple AutoMaint : types groupés en zones teintées, reliés par des relations nommées.'],
        ['Vérifier', 'Profils OWL 2, bonnes pratiques, formes SHACL, et un raisonneur en option.', 'docs/checks.html', 'conformite', 'Écran Conformité OWL 2 : profils, complétude des fiches et en-tête de l\'ontologie.'],
        ['Transposer', 'Les 66 règles comparent l\'ontologie à la cible. Vous tranchez ce qui demande une décision, puis vous lisez le modèle obtenu.', 'docs/decisions.html', 'modele', 'Modèle cible pour Curiosity : les 18 types de nœuds avec leurs labels, leur clé, leurs propriétés et les classes dont ils viennent.'],
        ['Générer', 'Téléchargez le code pour la cible, le schéma GraphQL et le rapport de transposition.', 'docs/exports.html', 'exports', 'Écran Exports : la liste des fichiers générés et le code C# de Schema.cs.'],
      ] },
      workshop: { title: 'Data Therapy', text: 'Un atelier métier guidé. Les experts posent leurs mots et leurs questions sur un mur commun, le groupe s\'accorde sur les définitions, et vous promouvez dans l\'ontologie ce qui est prêt.', link: ['Conduire un atelier', 'docs/data-therapy.html'],
        shot: ['workshop-projected', 'Vue projetée d\'un atelier : post-it groupés en ordre de travail, véhicule et créneau d\'atelier, reliés par des relations nommées, et une question ouverte à droite.'] },
      files: { title: 'Ce que vous emportez', curiosity: 'Pour Curiosity', neo4j: 'Pour Neo4j', both: 'Pour les deux', bothFiles: ['schema.graphql', 'rapport-transposition.md'],
        notes: ['Types de nœuds, arêtes, enregistrement et connecteur, en C#.', 'Contraintes, ingestion et validation en Cypher, un diagramme, et un export au format OGS de Neo4j.', 'Un schéma GraphQL et le rapport de ce qui est transposé, compensé ou perdu.'],
        caveat: 'Le C# généré n\'a pas encore été compilé, et le Cypher n\'a pas été exécuté sur une base réelle.', caveatLink: ['Limites connues', 'limits.html'] },
      cta: { title: 'Regardez-le écran par écran.', text: 'Le guide utilisateur décrit chaque écran, de la première classe aux fichiers générés.', b1: ['Lire la documentation', 'docs.html'], b2: ['Voir les fonctionnalités', 'features.html'] },
    },
    features: {
      title: 'Ce que fait OntoForge', intro: 'Quatre étapes, de la première classe aux fichiers générés, avec un atelier avant et des requêtes après.',
      blocks: [
        { title: 'Concevoir', link: ['L\'éditeur d\'ontologie', 'docs/ontology-editor.html'], shot: ['ontologie', 'Éditeur graphique sur l\'exemple AutoMaint : arbre et graphe des classes.'],
          items: [['Éditeur graphique', 'Classes, relations et restrictions sur un canevas, chaque geste vérifié selon OWL 2.'], ['Vue liste et saisie rapide', 'La même ontologie en fiches, ou une ligne par axiome.'], ['Carte métier', 'Les types groupés en zones, pour qui ne connaît pas OWL.'], ['Import', 'Fichiers RDF, SQL, CSV et JSON Schema, avec un aperçu avant toute écriture.']] },
        { title: 'Vérifier', link: ['Les contrôles', 'docs/checks.html'], shot: ['conformite', 'Écran Conformité OWL 2 : profils, complétude des fiches et en-tête de l\'ontologie.'],
          items: [['Profils OWL 2', 'DL, EL, QL et RL, avec la référence de la spécification.'], ['Bonnes pratiques', 'Libellés, définitions, auteurs, sources, statut, et pièges à relire.'], ['Formes SHACL', 'Écrites à la main, ou générées depuis l\'ontologie.'], ['Raisonneur', 'HermiT en option : cohérence et classes inférées.']] },
        { title: 'Transposer', link: ['L\'arbitrage', 'docs/decisions.html'], shot: ['analyse', 'Écran Analyse et arbitrage : constats groupés par règle, le constat perdu ouvert avec ses deux options.'],
          items: [['66 règles, trois niveaux', 'Automatique, à arbitrer, perdu.'], ['Une recommandation par cible', 'Curiosity et Neo4j n\'appellent pas les mêmes choix.'], ['Une décision avec sa raison', 'Un constat, une règle ou une branche à la fois.'], ['Dossier de justification', 'Le modèle retenu, les pertes, les compensations, et qui a décidé quoi.']] },
        { title: 'Générer', link: ['Les exports', 'docs/exports.html'], shot: ['exports', 'Écran Exports : liste des fichiers générés et code C# de Schema.cs.'],
          items: [['Curiosity', 'Types de nœuds, arêtes, enregistrement et connecteur en C#.'], ['Neo4j', 'Contraintes, ingestion et validation en Cypher, et un export OGS.'], ['GraphQL', 'Un schéma pour chaque cible.'], ['Versions', 'Versions des cibles, entités dépréciées et historique des générations.']] },
        { title: 'Interroger', link: ['Les requêtes', 'docs/queries.html'], shot: ['requete', 'Écran Requêtes : la question tapée « modèles fabriqués par Renault ou Toyota », les mots reconnus en couleur, et les résultats.'],
          items: [['Recherche en mots simples', 'Les mots reconnus sont colorés selon leur rôle. Aucun modèle de langage n\'est nécessaire.'], ['Recherche guidée et SPARQL', 'Construisez la phrase pas à pas, ou écrivez la requête vous-même.'], ['Un petit magasin de données intégré', 'Chargez des données d\'exemple et testez vos questions avant de choisir une base.'], ['Traduction', 'La requête guidée est aussi écrite en Cypher, en C# Curiosity et en GraphQL, avec les points à vérifier.']] },
        { title: 'Data Therapy', link: ['Conduire un atelier', 'docs/data-therapy.html'], shot: ['workshop-ba', 'Vue de l\'animateur d\'un atelier : les six phases et le minuteur, le mur de post-it et les personnes dans la salle.'],
          items: [['Un atelier métier guidé', 'Six phases minutées : cadrage, glossaire, brouillon du modèle, sources, règles, restitution.'], ['Trois vues', 'L\'animateur, chaque participant et le mur projeté.'], ['Vous promouvez', 'Rien n\'entre dans l\'ontologie avant que l\'animateur clique sur Promouvoir.'], ['Compte rendu', 'En Word ou PDF, avec le glossaire, les règles et les points ouverts.']] },
      ],
      more: { title: 'Et autour', items: [
        ['Krakie', 'Une assistante qui propose des modifications en cartes. Rien ne s\'applique sans votre clic.', 'docs/krakie.html'],
        ['Partage', 'Chaque projet a un propriétaire, des éditeurs et des lecteurs.', 'docs/getting-started.html#partager-un-projet'],
        ['Téléphone et tablette', 'Arbitrez, suivez un atelier ou cherchez depuis un téléphone.', 'docs/mobile.html'],
        ['Deux langues', 'Français et anglais, thème clair et sombre.', ''],
      ] },
    },
    how: {
      title: 'Trois étapes, un point de décision.', intro: 'L\'exemple ci-dessous est AutoMaint, une ontologie d\'exemple sur l\'entretien automobile.',
      steps: [
        { title: 'Dessiner ou importer', text: 'Partez d\'un canevas vide, d\'un fichier RDF, ou d\'une structure SQL, CSV ou JSON Schema. OntoForge vérifie l\'ontologie selon OWL 2 au fil de vos gestes.', shot: 'ontologie', alt: 'Éditeur graphique avec l\'arbre et le graphe des classes de l\'exemple AutoMaint.', link: ['L\'éditeur d\'ontologie', 'docs/ontology-editor.html'] },
        { title: 'Relire les constats', text: 'Choisissez une cible. Les 66 règles classent chaque élément : automatique, à arbitrer ou perdu. Chaque constat vient avec ses options et une recommandation.', shot: 'analyse', alt: 'Écran Analyse et arbitrage : constats groupés par règle, le constat perdu ouvert avec ses options.', link: ['Les 66 règles', 'docs/rules.html'] },
        { title: 'Décider et générer', text: 'Tranchez ce qui demande une décision et écrivez pourquoi. Lisez le modèle cible, puis téléchargez le code et le rapport pour Curiosity ou Neo4j.', shot: 'modele', alt: 'Modèle cible pour Curiosity : les types de nœuds avec leurs labels, leur clé, leurs propriétés et les classes dont ils viennent.', link: ['Les exports', 'docs/exports.html'] },
      ],
      end: { title: 'Vous pouvez changer d\'avis.', text: 'Tant que vous n\'avez pas décidé, la recommandation s\'applique et le rapport le dit. Changez une décision ou l\'ontologie, relancez l\'analyse : le modèle et les fichiers suivent.', b: ['Lire la documentation', 'docs.html'] },
    },
    docs: {
      title: 'Documentation', suffix: 'Documentation OntoForge', intro: 'Une page par sujet, en français et en anglais.',
      groups: [['Guide utilisateur', ['getting-started', 'data-therapy', 'ontology-editor', 'business-map', 'checks', 'decisions', 'exports', 'queries', 'krakie', 'mobile']], ['Référence', ['rules', 'glossary']]],
      limits: 'Ce qui n\'est pas vérifié, et ce que l\'outil ne fait pas.',
      pages: {
        'getting-started': ['Premiers pas', 'Les quatre étapes, les projets, l\'import, le partage.'],
        'data-therapy': ['Data Therapy', 'Conduire un atelier métier guidé.'],
        'ontology-editor': ['Éditeur d\'ontologie', 'Graphe, vue liste, saisie rapide, fichiers.'],
        'business-map': ['Carte métier', 'Une carte des types, lisible par tous.'],
        checks: ['Contrôles', 'OWL 2, bonnes pratiques, raisonneur, SHACL.'],
        decisions: ['Arbitrage', 'Constats, options, raisons, modèle cible.'],
        exports: ['Exports', 'Fichiers pour Curiosity et Neo4j, OGS, versions.'],
        queries: ['Requêtes', 'Mots simples, recherche guidée, SPARQL.'],
        krakie: ['Krakie', 'L\'assistante : ce qu\'elle propose, ce qu\'elle ne fait jamais.'],
        mobile: ['Téléphone et tablette', 'Ce que l\'on peut faire sur un petit écran.'],
        rules: ['Les 66 règles de transposition', 'Chaque règle avec son exemple OWL, pour Curiosity et Neo4j.'],
        glossary: ['Glossaire', 'Termes OWL, SHACL et property graph.'],
      },
      descs: {
        'getting-started': 'Guide utilisateur d\'OntoForge : les quatre étapes en un coup d\'œil, créer et importer un projet, SQL, CSV ou JSON Schema, partage et tableau de bord.',
        'data-therapy': 'Guide utilisateur d\'OntoForge : conduire une séance Data Therapy, un atelier métier guidé en six phases, avec un mur commun et un compte rendu.',
        'ontology-editor': 'Guide utilisateur d\'OntoForge : dessiner une ontologie OWL 2, lire la légende et la notation VOWL, utiliser la vue liste et l\'éditeur de fichiers.',
        'business-map': 'Guide utilisateur d\'OntoForge : la carte métier groupe les types d\'une ontologie en zones, avec relations nommées et volumes, pour un public non technique.',
        checks: 'Guide utilisateur d\'OntoForge : profils OWL 2, bonnes pratiques, complétude des fiches, contrôles de conception, raisonneur HermiT et formes SHACL.',
        decisions: 'Guide utilisateur d\'OntoForge : lire les constats des 66 règles, choisir une option, écrire la raison, exporter le dossier de justification.',
        exports: 'Guide utilisateur d\'OntoForge : les fichiers générés pour Curiosity et Neo4j, l\'export OGS, et le suivi des versions des normes et des cibles.',
        queries: 'Guide utilisateur d\'OntoForge : chercher en mots simples, construire une requête guidée, écrire du SPARQL, et jouer à la Devinette sur vos données.',
        krakie: 'Guide utilisateur d\'OntoForge : Krakie, l\'assistante. Elle esquisse une ontologie depuis un document et propose des cartes que vous acceptez ou non.',
        mobile: 'Guide utilisateur d\'OntoForge : arbitrer, suivre un atelier, modifier une fiche ou chercher dans les données sur un téléphone ou une tablette.',
        rules: 'Les 66 règles d\'OntoForge pour passer d\'une ontologie OWL 2 / SHACL à un property graph : exemple OWL, option Curiosity et Neo4j, ce qui se perd.',
        glossary: 'Glossaire des termes utilisés dans OntoForge : OWL, RDF, SHACL, property graph, Curiosity, Neo4j, arbitrage et atelier Data Therapy.',
      },
    },
    about: {
      title: 'À propos',
      ps: ['OntoForge aide à concevoir une ontologie et à en faire un modèle qu\'une base graphe peut accueillir. Entre les deux, des choses disparaissent ou changent de sens.', 'Il transpose ce qui est trivial et vous montre ce qui ne l\'est pas. La décision reste humaine et se garde par écrit.', 'Il est construit par une équipe d\'agents Claude coordonnée par un chef de projet.', 'La cible prioritaire est Curiosity. Neo4j est pris en charge aussi. Ce sont des produits tiers, et OntoForge n\'est une extension officielle ni de l\'un ni de l\'autre.'],
      links: [['Comment ça marche', 'how-it-works.html'], ['Limites connues', 'limits.html']],
    },
    limits: {
      title: 'Limites connues', intro: 'Ce qui n\'est pas encore vérifié, ce qu\'un property graph ne sait pas porter et ce que l\'outil ne fait pas.',
      groups: [
        ['Code généré', [
          'Le C# pour Curiosity n\'a pas été compilé. Sa syntaxe est contrôlée, et les appels non confirmés portent la marque <code>À VÉRIFIER</code>.',
          'Le Cypher pour Neo4j n\'a pas été exécuté sur une base réelle. Les contraintes réservées à l\'édition Enterprise sont rangées dans une section à part.',
          'L\'export OGS n\'a pas été validé avec le schéma officiel 3.0.0. C\'est un export seul : il n\'y a pas d\'import OGS.',
          'Le schéma GraphQL est à vérifier avec votre version de la bibliothèque Neo4j. Pour Curiosity, c\'est un contrat de lecture.']],
        ['Transposition', [
          'Un constat perdu reste perdu. Une validation, une requête ou une matérialisation limite les dégâts, et le rapport dit laquelle s\'applique.',
          'Les classes définies, les axiomes généraux et les chaînes de propriétés sont des règles d\'inférence. Un property graph n\'en a pas l\'équivalent.',
          'Transposer un axiome en contrainte le durcit : OWL infère, un property graph contrôle. Le rapport le dit.',
          'Neo4j n\'a pas de type décimal exact. La valeur devient un flottant, ou du texte si vous la voulez exacte.']],
        ['Contrôles', [
          'Les ontologies importées (<code>owl:imports</code>) ne sont pas téléchargées. Leurs termes sont gardés par adresse et signalés.',
          'Les contrôles des profils EL, QL et RL reposent sur des listes qui restent à relire avec la spécification.',
          'Le raisonneur HermiT dit si l\'ontologie est cohérente. Il n\'explique pas pourquoi elle ne l\'est pas, et ne garantit ses résultats que pour OWL 2 DL.',
          'Les formes générées depuis l\'ontologie ne lui sont pas équivalentes. L\'écran liste ce qu\'elles ne reproduisent pas.']],
        ['Requêtes', [
          'La recherche en mots simples ne compte pas, n\'additionne pas et ne trie pas. Certaines négations sont listées comme non reconnues au lieu d\'être appliquées.',
          'Les traductions d\'une requête en Cypher et en C# Curiosity sont à vérifier avant usage.',
          'La Devinette fonctionne sur des classes de 5 000 individus au plus.']],
        ['Assistante et atelier', [
          'L\'assistante n\'a été testée qu\'avec des réponses simulées, pas avec un vrai modèle de langage.',
          'Il n\'y a pas de coédition en temps réel. Si deux personnes enregistrent en même temps, la seconde recharge d\'abord le projet.',
          'L\'import du compte rendu dans Google Docs n\'a pas été essayé.']],
      ],
      link: ['Retour à la documentation', 'docs.html'],
    },
    blog: {
      title: 'Blog', intro: 'Articles sur les ontologies et les property graphs.', introDraft: 'Ces articles sont des brouillons en relecture.',
      draft: 'Brouillon', by: 'Équipe OntoForge', read: 'min de lecture', back: 'Tous les articles', further: 'Pour aller plus loin', docLink: ['Les 66 règles', 'docs/rules.html'],
    },
    krakie: {
      open: 'Questions', close: 'Fermer', title: 'Krakie', hello: 'Bonjour, je suis Krakie. Choisissez une question.', note: 'Réponses écrites à l\'avance. Rien n\'est envoyé.',
      qa: [
        ['À quoi sert OntoForge ?', 'À concevoir une ontologie OWL 2 et à en faire un modèle Curiosity ou Neo4j. Ce qui se perd est signalé, et vous décidez.', 'Comment ça marche', 'how-it-works.html'],
        ['Puis-je partir de données existantes ?', 'Oui. Importez du RDF, du SQL, du CSV ou du JSON Schema, regardez l\'aperçu, puis modifiez l\'ontologie sur le canevas.', 'Premiers pas', 'docs/getting-started.html'],
        ['Que perd-on entre OWL et un property graph ?', 'Une relation transitive, par exemple, n\'a pas d\'équivalent natif. OntoForge la signale et propose une arête dérivée ou une requête.', 'Les 66 règles', 'docs/rules.html'],
        ['Qu\'est-ce que j\'obtiens à la fin ?', 'Des fichiers C# pour Curiosity ou Cypher pour Neo4j, un schéma GraphQL, et un rapport de ce qui est transposé, compensé ou perdu.', 'Les exports', 'docs/exports.html'],
        ['Le code généré est-il fiable ?', 'Pas vérifié de bout en bout : le C# n\'a pas été compilé et le Cypher n\'a pas été exécuté sur une base réelle.', 'Limites connues', 'limits.html'],
      ],
    },
  },
}

// Blog articles (source: docs/editorial/articles/, edito)
export const articles = [
  { slug: 'what-you-lose-owl-to-property-graph', lang: 'en', pair: 'ce-quon-perd-owl-property-graph', title: 'What you lose from OWL to a property graph | OntoForge', pillar: 'Transpose and decide', source: 'articles/01-what-you-lose-owl-to-property-graph.en.md' },
  { slug: 'ce-quon-perd-owl-property-graph', lang: 'fr', pair: 'what-you-lose-owl-to-property-graph', title: 'Ce qu\'on perd entre OWL et property graph | OntoForge', pillar: 'Transposer et arbitrer', source: 'articles/01-ce-quon-perd-owl-property-graph.md' },
  { slug: 'ogs-export-neo4j', lang: 'en', pair: 'export-ogs-neo4j', title: 'The OGS export: what it is and what it leaves out | OntoForge', pillar: 'Curiosity and Neo4j', source: 'articles/02-ogs-export-neo4j.en.md',
    shot: ['ogs', 'Exports screen with Neo4j as the target: the OGS export panel in YAML, its counts and its warnings grouped as lost, approximated and good to know.'], docLink: ['OGS export in the guide', 'docs/exports.html#export-ogs'] },
  { slug: 'export-ogs-neo4j', lang: 'fr', pair: 'ogs-export-neo4j', title: 'L\'export OGS : ce que c\'est et ce qu\'il laisse de côté | OntoForge', pillar: 'Curiosity et Neo4j', source: 'articles/02-export-ogs-neo4j.md',
    shot: ['ogs', 'Écran Exports avec Neo4j comme cible : le panneau d\'export OGS en YAML, ses compteurs et ses avertissements classés en perdu, approximé et à savoir.'], docLink: ['L\'export OGS dans le guide', 'docs/exports.html#export-ogs'] },
]
