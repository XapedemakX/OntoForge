// Site copy. English is the base language (site root), French lives under /fr/. Same keys in both.
// Source: docs/editorial/textes-site.en.md (edito, lot/L54-voix eba14df), French = textes-site.md (translation).
// Keys without an edito text (specs, capsTitle, docs page, how titles) are web's. HTML is allowed in values.
import { README, REPO, doc, ghSlug } from './config.mjs'

export const LANGS = ['en', 'fr']          // first = site root
export const content = {
  en: {
    locale: 'en_US', other: 'fr',
    ui: {
      skip: 'Skip to content', nav: 'Main navigation', menu: 'Menu', theme: 'Toggle light or dark theme',
      home: 'OntoForge, home', langLabel: 'Version française', langShort: 'FR', footerNav: 'Footer',
      footer: 'OntoForge · no tracker, no cookie.',
      pages: { features: 'Features', how: 'How it works', docs: 'Docs', blog: 'Blog', about: 'About', limits: 'Known limits' },
      github: 'Source code viewable on GitHub', other: 'Français',
    },
    meta: {
      // cm template (codes-web.md §6): "Subject | OntoForge", 50-60 characters; descriptions 120-155 characters.
      home: { title: 'Model your data, from ontology to property graph | OntoForge', desc: 'Design and check an OWL ontology, then turn it into a Curiosity or Neo4j model. Every loss is flagged and you arbitrate. Runs on your machine.' },
      features: { title: 'Features: design, check, version, transpose | OntoForge', desc: 'Design, import, check, version, transpose, generate and query: what OntoForge does for OWL 2 / SHACL ontologies and Curiosity or Neo4j models.' },
      how: { title: 'How it works: OWL ontology to property graph | OntoForge', desc: 'Draw or import an OWL ontology, review what the 66 transposition rules found, then decide and generate the code for Curiosity or Neo4j.' },
      docs: { title: 'Docs: user guide, transposition rules, limits | OntoForge', desc: 'The OntoForge guide ships with the code, in English and French: user guide, 66 transposition rules, known limits, glossary, architecture and API.' },
      about: { title: 'About: ontology design for graph databases | OntoForge', desc: 'OntoForge helps you design an ontology and turn it into a model a graph database can hold. The decision stays human and is kept in writing.' },
      blog: { title: 'Blog: ontologies, SHACL and property graphs | OntoForge', desc: 'In-depth articles on OWL ontologies, SHACL, property graphs and the Neo4j OGS export: what is lost and how to arbitrate it. Drafts, not published yet.' },
      limits: { title: 'Known limits: what is not verified yet | OntoForge', desc: 'What OntoForge has not verified yet: the generated C# is not compiled and the Cypher has not been run on a real database. Read the full list.' },
    },
    home: {
      title: 'Model your data, from ontology to property graph.',
      lead: 'Design and check an OWL ontology, then turn it into a Curiosity or Neo4j model.',
      cta1: ['Try it locally', README.en], cta2: ['Read the docs', doc('en', 'utilisateur')],
      specs: 'OWL 2 · SHACL · 66 transposition rules · Curiosity and Neo4j',
      heroShot: ['ontologie', 'OntoForge on the AutoMaint sample: the graphical editor with the class tree and graph (computer), or the arbitration of a lost finding (phone).'],
      capsTitle: 'One workbench, from first class to generated code.',
      caps: [
        { title: 'Model', text: 'Draw an OWL 2 ontology, or import RDF, SQL, CSV or JSON Schema.', shot: ['carte-metier', 'Business map of the AutoMaint sample: types grouped in tinted zones and linked by named relations.'] },
        { title: 'Validate', text: 'Check OWL 2 profiles, best practices and SHACL shapes.', shot: ['conformite', 'OWL 2 conformance screen: profiles, record completeness and ontology header.'] },
        { title: 'Version', text: 'Keep records, versions and the reason behind every decision.', shot: ['exports', 'Exports screen: justification file to download and generated files with a code preview.'] },
        { title: 'Data Therapy', text: 'A guided business workshop: experts name their terms and questions, and you promote them into the ontology.', shot: ['workshop-projected', 'Projected view of a Data Therapy workshop on the AutoMaint sample: phase 4 of 8, a map of the things promoted so far, the term under discussion with its definition, a must-have question the model can answer, and participants\' suggestions marked pending.'] },
      ],
      transpose: {
        title: 'Transpose, no silent loss.',
        text: 'Every loss is flagged. You arbitrate.',
        shot: ['analyse', 'Analysis and decisions screen: counters of automatic, to-arbitrate and lost findings, then findings grouped by rule with the recommended option.'],
        states: [['auto', 'Automatic.', 'Applied without asking you.'], ['review', 'To arbitrate.', 'One option recommended, you decide.'], ['lost', 'Lost.', 'No native equivalent, so you pick a compensation.']],
      },
      cta: { title: 'Try it on an example.', text: 'A sample project and a "trap" ontology covering all 66 rules are included. The demo takes about ten minutes.', b1: ['Try it locally', README.en], limits: 'Known limits', source: 'Source code viewable on GitHub' },
    },
    features: {
      title: 'What OntoForge does', intro: '',
      shot: ['analyse', 'Analysis and decisions screen of OntoForge.'],
      groups: [
        ['Design', 'Graphical editor, list view, quick entry, business map.'],
        ['Import', 'RDF files, SQL, CSV and JSON Schema, with a preview before anything is written.'],
        ['Check', 'OWL 2 profiles, best practices, optional HermiT reasoner, SHACL shapes.'],
        ['Version', 'Records, deprecation, version numbers, target versions, justification file.'],
        ['Transpose', '66 rules, three levels, one human decision per loss.'],
        ['Generate', 'C# for Curiosity, Cypher for Neo4j, OGS export for Neo4j, GraphQL schema, transposition report.'],
        ['Query', 'Search in plain words, guided search, or free SPARQL, on an endpoint or the local test triplestore. Predefined queries, and real values read from the graph.'],
        ['Krakie', 'An assistant that proposes changes as cards. Nothing applies without your click.'],
        ['Share', 'Accounts, reader and editor roles, French and English, light and dark.'],
      ],
      // L79: one capture each for the Query and Generate groups, under the grid (caption, capture, alternative text)
      groupShots: [
        ['Query: guided search', 'requete', 'Query screen in guided search mode, on the AutoMaint sample and the local test triplestore: the sentence "Vehicle model made by Brand, where Brand is one of brand_renault" built from a typed question, the columns to show for each row, and the query code in SPARQL with Cypher, Curiosity and GraphQL tabs and the points to check (computer); the guided sentence (phone).'],
        ['Generate: OGS export', 'ogs', 'Exports screen with Neo4j as the target: the OGS export panel in YAML, with the node, relationship and constraint counts, the warnings grouped as lost, approximated and good to know, and the start of the YAML file to copy or download (computer); the YAML preview (phone).'],
      ],
      more: ['Read the docs', doc('en', 'utilisateur')],
      workshop: { title: 'Data Therapy', text: 'A guided session for a business analyst and experts: glossary, questions, votes, a projected view. Nothing enters the model before you click Promote.', note: 'Report export (Word, PDF, Google Docs) is not available yet.',
        shots: [['workshop-ba', 'Facilitator desk: phases and timer, glossary with statuses, the term card, what it is in the model, competency questions and participants\' proposals to accept or reject.'], ['workshop-projected', 'Projected view: map of the things promoted so far, the term under discussion, questions with their coverage and pending suggestions.']] },
    },
    how: {
      title: 'Three steps, one decision point.',
      steps: [
        { title: 'Draw or import', text: 'Draw or import an OWL ontology.', shot: 'conformite', alt: 'OWL 2 conformance screen.' },
        { title: 'Review the findings', text: 'Review what the 66 rules found: automatic, to arbitrate, lost.', shot: 'analyse', alt: 'Analysis and decisions screen.' },
        { title: 'Decide and generate', text: 'Decide, then generate the code for Curiosity or Neo4j.', shot: 'modele', alt: 'Target model screen: property graph diagram and node types.' },
      ],
      rules: ['Read the docs', doc('en', 'utilisateur')],
    },
    docs: {
      title: 'Docs', intro: 'The guide ships with the code, in English and French, and is built into the app, readable offline.',
      items: [['utilisateur', 'User guide', 'How to use each screen.'], ['regles', 'Transposition rules', 'The 66 rules, with OWL examples.'], ['limites', 'Known limits', 'What is not verified, and why.'], ['glossaire', 'Glossary', 'OWL, SHACL and property graph terms.'], ['architecture', 'Architecture', 'Modules and data flow.'], ['api', 'API', 'The REST API, to automate.'], ['contribuer', 'Contributing', 'Develop, test, regenerate the screenshots.']],
      readme: ['README: start with Docker', README.en],
    },
    about: {
      title: 'About',
      ps: ['OntoForge helps you design an ontology and turn it into a model a graph database can hold. Between the two, some things disappear or change meaning.', 'It transposes what is trivial and shows you what is not. The decision stays human and is kept in writing.', 'Built by a team of Claude agents coordinated by a project lead. Contracts, reviews and decisions are in the repository.', 'Priority target: Curiosity. Neo4j is supported too. Curiosity is a third-party product, and OntoForge is not an official extension of it.'],
      link: ['Source code viewable on GitHub', REPO],
    },
    limits: {
      title: 'Known limits',
      items: ['The generated C# has not been compiled and the Cypher has not been run on a real database.', 'The OGS export (Neo4j Ontology Graph Specification) has not yet been validated against the official 3.0.0 schema. It is an export only: there is no OGS import.', 'Uncertain calls are marked <code>À&nbsp;VÉRIFIER</code> ("to verify").'],
      link: ['All known limits', doc('en', 'limites')],
    },
    blog: {
      title: 'Blog', intro: 'Nothing is published yet. The articles below are drafts.',
      draft: 'Draft, not published', by: 'OntoForge team', read: 'min read', pillar: 'Pillar', back: 'All articles', further: 'Further reading', docLink: ['Transposition rules', doc('en', 'regles')], inFrench: '(in French)',
    },
    krakie: {
      open: 'Questions', close: 'Close', title: 'Krakie', hello: 'Hi, I\'m Krakie. Pick a question.', note: 'Answers written in advance. Nothing is sent.',
      qa: [
        ['What is OntoForge for?', 'Designing an OWL 2 ontology and turning it into a Curiosity or Neo4j model. What gets lost is flagged, and you decide.', 'User guide', doc('en', 'utilisateur')],
        ['Can I model an ontology in it?', 'Yes. Draw it, or import RDF, SQL, CSV or JSON Schema, then check conformance and SHACL shapes.', 'The editor', doc('en', 'utilisateur', ghSlug('5. Ontology: the graphical editor {#ontologie-l-editeur-graphique}'))],
        ['What gets lost from OWL to a property graph?', 'Class disjointness, for example, has no native equivalent. OntoForge flags it and proposes a validation, a query or a materialization.', 'The 66 rules', doc('en', 'regles')],
        ['How do I try it?', 'Run "docker compose up --build", then open http://localhost:8088. It listens on your machine only.', 'Try it locally', README.en],
        ['Is the generated code reliable?', 'Not verified end to end: the C# has not been compiled and the Cypher has not been run on a real database.', 'Known limits', doc('en', 'limites')],
      ],
    },
  },

  fr: {
    locale: 'fr_FR', other: 'en',
    ui: {
      skip: 'Aller au contenu', nav: 'Navigation principale', menu: 'Menu', theme: 'Basculer le thème clair ou sombre',
      home: 'OntoForge, accueil', langLabel: 'English version', langShort: 'EN', footerNav: 'Pied de page',
      footer: 'OntoForge · sans traceur ni cookie.',
      pages: { features: 'Fonctionnalités', how: 'Comment ça marche', docs: 'Documentation', blog: 'Blog', about: 'À propos', limits: 'Limites connues' },
      github: 'Code source consultable sur GitHub', other: 'English',
    },
    meta: {
      // Home title is Jerem's promise (67 characters, above the cm 60 target: kept on purpose).
      home: { title: 'Modélisez vos données, de l\'ontologie au property graph | OntoForge', desc: 'Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j. Chaque perte est signalée, vous arbitrez. Sur votre poste.' },
      features: { title: 'Fonctionnalités : concevoir, vérifier, transposer | OntoForge', desc: 'Concevoir, importer, vérifier, versionner, transposer, générer, interroger : ce que fait OntoForge pour les ontologies OWL 2 / SHACL et Curiosity ou Neo4j.' },
      how: { title: 'Comment ça marche : de l\'ontologie OWL au graphe | OntoForge', desc: 'Dessinez ou importez une ontologie OWL, relisez ce que les 66 règles de transposition ont trouvé, puis décidez et générez le code pour Curiosity ou Neo4j.' },
      docs: { title: 'Documentation : guide, règles, limites | OntoForge', desc: 'Le guide d\'OntoForge est livré avec le code, en français et en anglais : guide utilisateur, 66 règles de transposition, limites, glossaire, architecture, API.' },
      about: { title: 'À propos : des ontologies aux bases graphe | OntoForge', desc: 'OntoForge aide à concevoir une ontologie et à en faire un modèle qu\'une base graphe peut accueillir. La décision reste humaine et se garde par écrit.' },
      blog: { title: 'Blog : ontologies, SHACL et property graphs | OntoForge', desc: 'Articles de fond sur les ontologies OWL, SHACL, les property graphs et l\'export OGS de Neo4j : ce qui se perd et comment l\'arbitrer. Brouillons, non publiés.' },
      limits: { title: 'Limites connues : ce qui n\'est pas vérifié | OntoForge', desc: 'Ce qu\'OntoForge n\'a pas encore vérifié : le C# généré n\'est pas compilé et le Cypher n\'a pas été exécuté sur une base réelle. Voir la liste complète.' },
    },
    home: {
      title: 'Modélisez vos données, de l\'ontologie au property graph.',
      lead: 'Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j.',
      cta1: ['Essayer en local', README.fr], cta2: ['Lire la doc', doc('fr', 'utilisateur')],
      specs: 'OWL 2 · SHACL · 66 règles de transposition · Curiosity et Neo4j',
      heroShot: ['ontologie', 'OntoForge sur l\'exemple AutoMaint : l\'éditeur graphique avec l\'arbre et le graphe des classes (ordinateur), ou l\'arbitrage d\'un constat perdu (téléphone).'],
      capsTitle: 'Un seul atelier, de la première classe au code généré.',
      caps: [
        { title: 'Modéliser', text: 'Dessinez une ontologie OWL 2, ou importez du RDF, du SQL, du CSV ou du JSON Schema.', shot: ['carte-metier', 'Carte métier de l\'exemple AutoMaint : types regroupés en zones teintées, reliés par des relations nommées.'] },
        { title: 'Valider', text: 'Vérifiez les profils OWL 2, les bonnes pratiques et les formes SHACL.', shot: ['conformite', 'Écran Conformité OWL 2 : profils, complétude des fiches et en-tête de l\'ontologie.'] },
        { title: 'Versionner', text: 'Gardez les fiches, les versions et la raison de chaque décision.', shot: ['exports', 'Écran Exports : dossier de justification à télécharger et fichiers générés avec aperçu du code.'] },
        { title: 'Data Therapy', text: 'Un atelier métier guidé : les experts nomment leurs termes et leurs questions, et vous les promouvez dans l\'ontologie.', shot: ['workshop-projected', 'Vue projetée d\'un atelier Data Therapy sur l\'exemple AutoMaint : phase 4 sur 8, carte des choses promues, terme en discussion avec sa définition, question indispensable à laquelle le modèle sait répondre, propositions des participants en attente.'] },
      ],
      transpose: {
        title: 'Transposer, sans perte silencieuse.',
        text: 'Chaque perte est signalée. Vous arbitrez.',
        shot: ['analyse', 'Écran Analyse et arbitrage : compteurs des constats automatiques, à arbitrer et perdus, puis constats groupés par règle avec l\'option recommandée.'],
        states: [['auto', 'Automatique.', 'Appliqué sans vous demander.'], ['review', 'À arbitrer.', 'Une option recommandée, vous décidez.'], ['lost', 'Perdu.', 'Pas d\'équivalent natif : vous choisissez une compensation.']],
      },
      cta: { title: 'Essayer sur un exemple.', text: 'Un projet d\'exemple et une ontologie « piège » couvrant les 66 règles sont fournis. La démo dure environ dix minutes.', b1: ['Essayer en local', README.fr], limits: 'Limites connues', source: 'Code source consultable sur GitHub' },
    },
    features: {
      title: 'Ce que fait OntoForge', intro: '',
      shot: ['analyse', 'Écran Analyse et arbitrage d\'OntoForge.'],
      groups: [
        ['Concevoir', 'Éditeur graphique, vue liste, saisie rapide, carte métier.'],
        ['Importer', 'Fichiers RDF, SQL, CSV et JSON Schema, avec un aperçu avant toute écriture.'],
        ['Vérifier', 'Profils OWL 2, bonnes pratiques, raisonneur HermiT en option, formes SHACL.'],
        ['Versionner', 'Fiches, dépréciation, numéros de version, versions cibles, dossier de justification.'],
        ['Transposer', '66 règles, trois niveaux, une décision humaine par perte.'],
        ['Générer', 'C# pour Curiosity, Cypher pour Neo4j, export OGS pour Neo4j, schéma GraphQL, rapport de transposition.'],
        ['Interroger', 'Recherche en mots simples, recherche guidée ou SPARQL libre, sur un endpoint ou le triplestore local de test. Requêtes prédéfinies, et valeurs réelles lues dans le graphe.'],
        ['Krakie', 'Un assistant qui propose des modifications en cartes. Rien ne s\'applique sans votre clic.'],
        ['Partager', 'Comptes, rôles lecteur et éditeur, français et anglais, thème clair et sombre.'],
      ],
      groupShots: [
        ['Interroger : recherche guidée', 'requete', 'Écran Requêtes en recherche guidée, sur l\'exemple AutoMaint et le triplestore local de test : la phrase « Modèle de véhicule fabriqué par Marque, dont Marque est l\'un de brand_renault » construite depuis une question tapée, les colonnes affichées pour chaque ligne, et le code de la requête en SPARQL avec les onglets Cypher, Curiosity et GraphQL et les points à vérifier (ordinateur) ; la phrase guidée (téléphone).'],
        ['Générer : export OGS', 'ogs', 'Écran Exports avec Neo4j comme cible : le panneau d\'export OGS en YAML, avec le nombre de nœuds, de relations et de contraintes, les avertissements classés en perdu, approximé et à savoir, et le début du fichier YAML à copier ou télécharger (ordinateur) ; l\'aperçu YAML (téléphone).'],
      ],
      more: ['Lire la doc', doc('fr', 'utilisateur')],
      workshop: { title: 'Data Therapy', text: 'Une séance guidée pour un business analyst et des experts : glossaire, questions, votes, vue projetée. Rien n\'entre dans le modèle avant votre clic sur Promouvoir.', note: 'L\'export du compte rendu (Word, PDF, Google Docs) n\'est pas encore disponible.',
        shots: [['workshop-ba', 'Poste de l\'animateur : phases et minuteur, glossaire avec statuts, fiche du terme, ce qu\'il est dans le modèle, questions de compétence et propositions des participants à accepter ou rejeter.'], ['workshop-projected', 'Vue projetée : carte des choses promues, terme en discussion, questions avec leur couverture et propositions en attente.']] },
    },
    how: {
      title: 'Trois étapes, un point de décision.',
      steps: [
        { title: 'Dessiner ou importer', text: 'Dessinez ou importez une ontologie OWL.', shot: 'conformite', alt: 'Écran Conformité OWL 2.' },
        { title: 'Relire les constats', text: 'Relisez ce que les 66 règles ont trouvé : automatique, à arbitrer, perdu.', shot: 'analyse', alt: 'Écran Analyse et arbitrage.' },
        { title: 'Décider et générer', text: 'Décidez, puis générez le code pour Curiosity ou Neo4j.', shot: 'modele', alt: 'Écran Modèle cible : diagramme du property graph et types de nœuds.' },
      ],
      rules: ['Lire la doc', doc('fr', 'utilisateur')],
    },
    docs: {
      title: 'Documentation', intro: 'Le guide est livré avec le code, en français et en anglais, et intégré à l\'application, lisible hors ligne.',
      items: [['utilisateur', 'Guide utilisateur', 'Comment utiliser chaque écran.'], ['regles', 'Règles de transposition', 'Les 66 règles, avec exemples OWL.'], ['limites', 'Limites connues', 'Ce qui n\'est pas vérifié, et pourquoi.'], ['glossaire', 'Glossaire', 'Termes OWL, SHACL et property graph.'], ['architecture', 'Architecture', 'Modules et flux de données.'], ['api', 'API', 'L\'API REST, pour automatiser.'], ['contribuer', 'Contribuer', 'Développer, tester, régénérer les captures.']],
      readme: ['README : démarrer avec Docker', README.fr],
    },
    about: {
      title: 'À propos',
      ps: ['OntoForge aide à concevoir une ontologie et à en faire un modèle qu\'une base graphe peut accueillir. Entre les deux, des choses disparaissent ou changent de sens.', 'Il transpose ce qui est trivial et vous montre ce qui ne l\'est pas. La décision reste humaine et se garde par écrit.', 'Construit par une équipe d\'agents Claude coordonnée par un chef de projet. Contrats, revues et décisions sont dans le dépôt.', 'Cible prioritaire : Curiosity. Neo4j est pris en charge aussi. Curiosity est un produit tiers, OntoForge n\'en est pas une extension officielle.'],
      link: ['Code source consultable sur GitHub', REPO],
    },
    limits: {
      title: 'Limites connues',
      items: ['Le C# généré n\'a pas été compilé et le Cypher n\'a pas été exécuté sur une base réelle.', 'L\'export OGS (Neo4j Ontology Graph Specification) n\'est pas encore validé contre le schéma officiel 3.0.0. C\'est un export seul : il n\'y a pas d\'import OGS.', 'Les appels incertains sont marqués <code>À&nbsp;VÉRIFIER</code>.'],
      link: ['Toutes les limites', doc('fr', 'limites')],
    },
    blog: {
      title: 'Blog', intro: 'Rien n\'est encore publié. Les articles ci-dessous sont des brouillons.',
      draft: 'Brouillon, non publié', by: 'Équipe OntoForge', read: 'min de lecture', pillar: 'Pilier', back: 'Tous les articles', further: 'Pour aller plus loin', docLink: ['Les règles de transposition', doc('fr', 'regles')],
    },
    krakie: {
      open: 'Questions', close: 'Fermer', title: 'Krakie', hello: 'Bonjour, je suis Krakie. Choisissez une question.', note: 'Réponses écrites à l\'avance. Rien n\'est envoyé.',
      qa: [
        ['À quoi sert OntoForge ?', 'À concevoir une ontologie OWL 2 et à en faire un modèle Curiosity ou Neo4j. Ce qui se perd est signalé, et vous décidez.', 'Guide utilisateur', doc('fr', 'utilisateur')],
        ['Puis-je y modéliser une ontologie ?', 'Oui. Dessinez-la, ou importez du RDF, du SQL, du CSV ou du JSON Schema, puis vérifiez la conformité et les formes SHACL.', 'L\'éditeur', doc('fr', 'utilisateur', ghSlug('5. Ontologie : l\'éditeur graphique {#ontologie-l-editeur-graphique}'))],
        ['Que perd-on entre OWL et un property graph ?', 'Une disjonction de classes, par exemple, n\'a pas d\'équivalent natif. OntoForge la signale et propose une validation, une requête ou une matérialisation.', 'Les 66 règles', doc('fr', 'regles')],
        ['Comment l\'essayer ?', 'Lancez « docker compose up --build », puis ouvrez http://localhost:8088. L\'interface n\'écoute que sur votre machine.', 'Essayer en local', README.fr],
        ['Le code généré est-il fiable ?', 'Pas vérifié de bout en bout : le C# n\'a pas été compilé et le Cypher n\'a pas été exécuté sur une base réelle.', 'Limites connues', doc('fr', 'limites')],
      ],
    },
  },
}

// Blog articles (source: docs/editorial/articles/, edito). Rendered as drafts until published.
export const articles = [
  { slug: 'what-you-lose-owl-to-property-graph', lang: 'en', pair: 'ce-quon-perd-owl-property-graph', title: 'What you lose from OWL to a property graph | OntoForge', pillar: 'P3 · Transpose and arbitrate', source: 'articles/01-what-you-lose-owl-to-property-graph.en.md' },
  { slug: 'ce-quon-perd-owl-property-graph', lang: 'fr', pair: 'what-you-lose-owl-to-property-graph', title: 'Ce qu\'on perd entre OWL et property graph | OntoForge', pillar: 'P3 · Transposer et arbitrer', source: 'articles/01-ce-quon-perd-owl-property-graph.md' },
  { slug: 'ogs-export-neo4j', lang: 'en', pair: 'export-ogs-neo4j', title: 'The OGS export: what it is and what it leaves out | OntoForge', pillar: 'P4 · Curiosity and Neo4j', source: 'articles/02-ogs-export-neo4j.en.md',
    docLink: ['OGS export in the guide', doc('en', 'utilisateur', ghSlug('OGS export (Neo4j Ontology Graph Specification) {#export-ogs}'))] },
  { slug: 'export-ogs-neo4j', lang: 'fr', pair: 'ogs-export-neo4j', title: 'L\'export OGS : ce que c\'est et ce qu\'il laisse de côté | OntoForge', pillar: 'P4 · Curiosity et Neo4j', source: 'articles/02-export-ogs-neo4j.md',
    docLink: ['Export OGS dans le guide', doc('fr', 'utilisateur', ghSlug('Export OGS (Neo4j Ontology Graph Specification) {#export-ogs}'))] },
]
