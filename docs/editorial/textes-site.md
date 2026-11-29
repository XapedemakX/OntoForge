# Textes du site OntoForge (version française, traduction)

L'anglais est la langue source du site et de toute la communication (décision du 28/11) : source `textes-site.en.md`. Ce fichier en est la traduction, mêmes identifiants, et porte le tableau « Preuves ». Rien n'est publié.

Conventions : `{REPO}` = https://github.com/XapedemakX/ontoforge ; `{DOC}` = `{REPO}/blob/main/docs/guide` (branche et visibilité à confirmer). Licence : aucune pour l'instant, on écrit « code source consultable sur GitHub », jamais « open source ».

## Accueil

- `home.hero.title` : Modélisez vos données, de l'ontologie au property graph
- `home.hero.subtitle` : Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j.
- `home.hero.cta1` : Essayer en local → `{REPO}#démarrer-docker`
- `home.hero.cta2` : Lire la doc → `{DOC}/utilisateur.md`

Valeurs :
- `home.values.1` : **Modéliser.** Dessinez une ontologie OWL 2, ou importez du RDF, du SQL, du CSV ou du JSON Schema.
- `home.values.2` : **Valider.** Vérifiez les profils OWL 2, les bonnes pratiques et les formes SHACL.
- `home.values.3` : **Versionner.** Gardez les fiches, les versions et la raison de chaque décision.
- `home.values.4` : **Transposer, sans perte silencieuse.** Chaque perte est signalée. Vous arbitrez.
- `home.values.5` : **Interroger.** Posez la question par une phrase guidée ou en langage naturel.

Comment ça marche :
- `home.how.1` : Dessinez ou importez une ontologie OWL.
- `home.how.2` : Relisez ce que les 66 règles ont trouvé : automatique, à arbitrer, perdu.
- `home.how.3` : Décidez, puis générez le code pour Curiosity ou Neo4j.
- `home.how.link` : Le parcours en détail → `{DOC}/utilisateur.md`

États d'un constat :
- `states.auto` : Automatique. Appliqué sans vous demander.
- `states.review` : À arbitrer. Une option recommandée, vous décidez.
- `states.lost` : Perdu. Pas d'équivalent natif : vous choisissez une compensation.

Limites :
- `home.honest.title` : Limites connues
- `home.honest.text` : Le C# généré n'a pas été compilé et le Cypher n'a pas été exécuté sur une base réelle. Les appels incertains sont marqués `À VÉRIFIER`.
- `home.honest.link` : Toutes les limites → `{DOC}/limites.md`

Appel final :
- `home.cta.title` : Essayer sur un exemple
- `home.cta.text` : Un projet d'exemple et une ontologie « piège » couvrant les 66 règles sont fournis. La démo dure environ dix minutes.
- `home.cta.button1` : Essayer en local → `{REPO}#démarrer-docker`
- `home.cta.source` : Code source consultable sur GitHub → `{REPO}`

## Fonctionnalités

- `features.title` : Ce que fait OntoForge
- `features.design` : **Concevoir.** Éditeur graphique, vue liste, saisie rapide, carte métier.
- `features.import` : **Importer.** Fichiers RDF, SQL, CSV et JSON Schema, avec un aperçu avant toute écriture.
- `features.check` : **Vérifier.** Profils OWL 2, bonnes pratiques, raisonneur HermiT en option, formes SHACL.
- `features.version` : **Versionner.** Fiches, dépréciation, numéros de version, versions cibles, dossier de justification.
- `features.transpose` : **Transposer.** 66 règles, trois niveaux, une décision humaine par perte.
- `features.generate` : **Générer.** C# pour Curiosity, Cypher pour Neo4j, schéma GraphQL, rapport de transposition.
- `features.query` : **Interroger.** Questions guidées ou en langage naturel, sur un endpoint SPARQL ou le triplestore local de test.
- `features.krakie` : **Krakie.** Un assistant qui propose des modifications en cartes. Rien ne s'applique sans votre clic.
- `features.team` : **Partager.** Comptes, rôles lecteur et éditeur, français et anglais, thème clair et sombre.

## À propos

- `about.title` : À propos
- `about.p1` : OntoForge aide à concevoir une ontologie et à en faire un modèle qu'une base graphe peut accueillir. Entre les deux, des choses disparaissent ou changent de sens.
- `about.p2` : Il transpose ce qui est trivial et vous montre ce qui ne l'est pas. La décision reste humaine et se garde par écrit.
- `about.p3` : Construit par une équipe d'agents Claude coordonnée par un chef de projet. Contrats, revues et décisions sont dans le dépôt.
- `about.p4` : Cible prioritaire : Curiosity. Neo4j est pris en charge aussi. Curiosity est un produit tiers, OntoForge n'en est pas une extension officielle.
- `about.link` : Code source consultable sur GitHub → `{REPO}`

## Bulle Krakie du site

Questions à choisir, réponses écrites à l'avance, un lien chacune. Aucune saisie libre.

- `krakie.greeting` : Bonjour, je suis Krakie. Choisissez une question.
1. `krakie.q1.q` : À quoi sert OntoForge ?
   `krakie.q1.a` : À concevoir une ontologie OWL 2 et à en faire un modèle Curiosity ou Neo4j. Ce qui se perd est signalé, et vous décidez.
   `krakie.q1.link` : Guide utilisateur → `{DOC}/utilisateur.md`
2. `krakie.q2.q` : Puis-je y modéliser une ontologie ?
   `krakie.q2.a` : Oui. Dessinez-la, ou importez du RDF, du SQL, du CSV ou du JSON Schema, puis vérifiez la conformité et les formes SHACL.
   `krakie.q2.link` : L'éditeur → `{DOC}/utilisateur.md` (section « Ontologie : l'éditeur graphique »)
3. `krakie.q3.q` : Que perd-on entre OWL et un property graph ?
   `krakie.q3.a` : Une disjonction de classes, par exemple, n'a pas d'équivalent natif. OntoForge la signale et propose une validation, une requête ou une matérialisation.
   `krakie.q3.link` : Les 66 règles → `{DOC}/regles.md`
4. `krakie.q4.q` : Comment l'essayer ?
   `krakie.q4.a` : Lancez `docker compose up --build`, puis ouvrez http://localhost:8088. L'interface n'écoute que sur votre machine.
   `krakie.q4.link` : Essayer en local → `{REPO}#démarrer-docker`
5. `krakie.q5.q` : Le code généré est-il fiable ?
   `krakie.q5.a` : Pas vérifié de bout en bout : le C# n'a pas été compilé et le Cypher n'a pas été exécuté sur une base réelle.
   `krakie.q5.link` : Limites connues → `{DOC}/limites.md`
- `krakie.fallback` : Je ne réponds qu'à ces questions. L'application comprend davantage : voir le guide. Vos données restent dans votre volume Docker, sauf si vous configurez un fournisseur de modèle de langage.

## Krakie explique (série réseaux)

- `explain.1.title` : OntoForge, ça fait quoi ?
- `explain.1.l1` : Vous concevez une ontologie OWL.
- `explain.1.l2` : Elle devient un modèle Curiosity ou Neo4j.
- `explain.1.l3` : Ce qui se perd est signalé. Vous décidez.

## Preuves (source de chaque affirmation)

Les textes courts ci-dessus reprennent des affirmations déjà sourcées ci-dessous ; aucune nouvelle capacité n'a été ajoutée.

| Affirmation | Source dans le dépôt |
|---|---|
| Concevoir OWL 2 / SHACL, vérifier, transposer pour Curiosity (prioritaire) ou Neo4j, arbitrage humain | `README.md` (intro), `docs/guide/utilisateur.md` (intro) |
| Docker, port 8088, local par défaut (127.0.0.1) | `README.md` « Démarrer », `utilisateur.md` §1 |
| Formats d'import RDF ; SQL, CSV, JSON Schema, aperçu obligatoire, sans LLM | `utilisateur.md` §3 |
| Profils DL/EL/QL/RL, bonnes pratiques, HermiT | `utilisateur.md` §6, `limites.md` |
| 66 règles ; `auto` / `review` / `lost` ; compensation | `README.md`, `docs/guide/regles.md` « Lire une fiche » |
| Exemples de pertes (C07 disjonction, C06 classe définie, C13 GCI) et compensations | `regles.md` index (C06, C07, C13) |
| Pertes jamais reclassées automatiquement ; décisions conservées entre analyses ; raison 280 caractères ; compte et date | `utilisateur.md` §9 |
| Recommandation appliquée tant qu'on n'a pas décidé | `utilisateur.md` §9 point 5 |
| Fichiers exportés Curiosity / Neo4j / communs, dossier de justification HTML ou Markdown | `utilisateur.md` §11 et « Dossier de justification » |
| Code non compilé / non exécuté, `À VÉRIFIER` | `README.md` « Ce qu'il faut savoir », `limites.md` |
| Krakie : cartes, aperçu, Appliquer / Annuler (dernière modification), phrases sans LLM | `utilisateur.md` « Krakie, l'assistant global » |
| LLM réels non éprouvés | `README.md`, `limites.md` « Assistant IA » |
| Requêtes SPARQL lecture seule, trois langages, traduction Curiosity à vérifier | `README.md`, `limites.md` |
| Authentification, partage lecteur/éditeur, conflits, pas de temps réel | `utilisateur.md` §3 « Partager un projet » |
| Données : volume `ontoforge-data`, rien d'externe sauf LLM configuré | `limites.md` « Où sont mes données ? » |
| Exemples automaint (24 classes) et trap (66 règles) ; démo 10 minutes | `README.md` |
| Fr/en ; consultation et arbitrage sur téléphone | `utilisateur.md` « Sur téléphone et tablette », « Langue de l'interface » |
| Carte métier : zones, rôles, scénarios, export SVG/PNG | `utilisateur.md` « Carte métier » |
| Éditeur : double-clic, poignée, Ctrl+Z, saisie rapide, vue liste, périmètres | `README.md` parcours de démo, `utilisateur.md` §5 |
| Tableau de bord, prochaine action | `utilisateur.md` §4 |
| Assistant plein écran : brouillon depuis un document, 5 à 10 questions de compétence couvertes / non couvertes | `utilisateur.md` « Amorcer depuis un document » |
| Fiches (complétude), dépréciation, en-tête, version SemVer proposée | `utilisateur.md` « Bonnes pratiques : fiche, dépréciation, versions » |
| Écran Versions (Neo4j, Cypher, Curiosity.Library, SHACL, SPARQL, RDF) | `utilisateur.md` §15 |
| SHACL : diff avant application, grille, validation de données groupée | `utilisateur.md` §8 |
| Requêtes : langage naturel avec repli, SPARQL libre, tableau/graphe, CSV, SPARQL/Cypher/Curiosity/GraphQL, bibliothèque, triplestore local de test | `utilisateur.md` §12 |
| Visite guidée de 21 étapes, documentation intégrée hors ligne, Ctrl+K | `utilisateur.md` §16, §17, « Krakie, l'assistant global » |
| Thème clair/sombre, fr/en | `utilisateur.md` §2, « Langue de l'interface » |
| Équipe d'agents, `lots/`, `journal/` | `docs/TEAM.md`, `README.md` (organisation du dépôt) |

## Points à confirmer par Jerem
- Licence : aucune pour l'instant (décision du 28/11). Le site écrit « code source consultable sur GitHub », jamais « open source » ni « libre ».
- Dépôt public ou non, branche par défaut (pour les liens `{DOC}`).
- Adresse de contact ou de suivi des demandes : non fournie, le site n'en affiche pas.
