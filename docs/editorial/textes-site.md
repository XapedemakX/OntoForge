# Textes du site OntoForge (version française, traduction)

L'anglais est la langue source du site et de toute la communication : source `textes-site.en.md`. Ce fichier reprend les textes affichés par `site/_src/content.mjs`, avec les mêmes identifiants (chemin de la clé), et porte le tableau « Preuves ».

Règles depuis le 21/12 : le site ne cite pas de dépôt de code, ne promet pas de code accessible et n'invite pas à installer l'outil. Tous les liens restent sur le site. La documentation publiée est tirée de `docs/guide/` à la construction (voir `site/README.md`).

## Accueil

- `home.title` : Modélisez vos données, de l'ontologie au property graph.
- `home.lead` : Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j. OntoForge vous montre ce qui se perd en route, et vous décidez quoi en faire.
- `home.cta1.1` : Voir comment ça marche
- `home.cta2.1` : Lire la documentation
- `home.specs` : OWL 2, SHACL, 66 règles de transposition, Curiosity et Neo4j
- `home.heroShot.1` : ontologie
- `home.heroShot.2` : L'éditeur graphique sur l'exemple AutoMaint : l'arbre des classes à gauche, le graphe des classes au centre.
- `home.ledger.title` : Aucune perte silencieuse.
- `home.ledger.text` : Un property graph ne porte pas tout ce qu'OWL sait dire. Chaque constat reçoit un de ces trois niveaux.
- `home.ledger.owl` : En OWL
- `home.ledger.rule` : Règle
- `home.ledger.rows.1.1` : Automatique
- `home.ledger.rows.1.2` : Une classe devient un type de nœud
- `home.ledger.rows.1.3` : Appliqué sans vous demander.
- `home.ledger.rows.1.4` : un type de nœud (classe C#)
- `home.ledger.rows.1.5` : un label
- `home.ledger.rows.2.1` : À arbitrer
- `home.ledger.rows.2.2` : Une classe a deux parents
- `home.ledger.rows.2.3` : Une option est recommandée. Vous choisissez.
- `home.ledger.rows.2.4` : un parent principal, les autres deviennent des booléens
- `home.ledger.rows.2.5` : un label par parent
- `home.ledger.rows.3.1` : Perdu
- `home.ledger.rows.3.2` : Une relation est transitive
- `home.ledger.rows.3.3` : Pas d'équivalent natif. Vous choisissez une compensation.
- `home.ledger.rows.3.4` : une arête dérivée, recalculée après ingestion
- `home.ledger.rows.3.5` : une requête à longueur variable
- `home.ledger.more.1` : Voir les 66 règles
- `home.decide.title` : Vous décidez, et la raison est gardée.
- `home.decide.text` : Les constats sont groupés par règle, avec une option recommandée pour chaque cible. Acceptez-la ou choisissez-en une autre, et écrivez pourquoi. Qui a décidé, quand et pourquoi : tout va dans un dossier de justification à télécharger.
- `home.decide.link.1` : Relire et arbitrer
- `home.decide.shot.1` : analyse
- `home.decide.shot.2` : Écran Analyse et arbitrage : 118 constats transposés automatiquement, 40 à arbitrer, 1 perdu. Le constat perdu est ouvert, avec ses deux options et la recommandation pour Curiosity.
- `home.stages.title` : Un seul atelier, quatre étapes.
- `home.stages.items.1.1` : Concevoir
- `home.stages.items.1.2` : Dessinez classes et relations, ou importez du RDF, du SQL, du CSV ou du JSON Schema. La carte métier rend le modèle lisible par tous.
- `home.stages.items.1.4` : carte-metier
- `home.stages.items.1.5` : Carte métier de l'exemple AutoMaint : types groupés en zones teintées, reliés par des relations nommées.
- `home.stages.items.2.1` : Vérifier
- `home.stages.items.2.2` : Profils OWL 2, bonnes pratiques, formes SHACL, et un raisonneur en option.
- `home.stages.items.2.4` : conformite
- `home.stages.items.2.5` : Écran Conformité OWL 2 : profils, complétude des fiches et en-tête de l'ontologie.
- `home.stages.items.3.1` : Transposer
- `home.stages.items.3.2` : Les 66 règles comparent l'ontologie à la cible. Vous tranchez ce qui demande une décision, puis vous lisez le modèle obtenu.
- `home.stages.items.3.4` : modele
- `home.stages.items.3.5` : Modèle cible pour Curiosity : les 18 types de nœuds avec leurs labels, leur clé, leurs propriétés et les classes dont ils viennent.
- `home.stages.items.4.1` : Générer
- `home.stages.items.4.2` : Téléchargez le code pour la cible, le schéma GraphQL et le rapport de transposition.
- `home.stages.items.4.4` : exports
- `home.stages.items.4.5` : Écran Exports : la liste des fichiers générés et le code C# de Schema.cs.
- `home.workshop.title` : Data Therapy
- `home.workshop.text` : Un atelier métier guidé. Les experts posent leurs mots et leurs questions sur un mur commun, le groupe s'accorde sur les définitions, et vous promouvez dans l'ontologie ce qui est prêt.
- `home.workshop.link.1` : Conduire un atelier
- `home.workshop.shot.1` : workshop-projected
- `home.workshop.shot.2` : Vue projetée d'un atelier : post-it groupés en ordre de travail, véhicule et créneau d'atelier, reliés par des relations nommées, et une question ouverte à droite.
- `home.files.title` : Ce que vous emportez
- `home.files.curiosity` : Pour Curiosity
- `home.files.neo4j` : Pour Neo4j
- `home.files.both` : Pour les deux
- `home.files.bothFiles.1` : schema.graphql
- `home.files.bothFiles.2` : rapport-transposition.md
- `home.files.notes.1` : Types de nœuds, arêtes, enregistrement et connecteur, en C#.
- `home.files.notes.2` : Contraintes, ingestion et validation en Cypher, un diagramme, et un export au format OGS de Neo4j.
- `home.files.notes.3` : Un schéma GraphQL et le rapport de ce qui est transposé, compensé ou perdu.
- `home.files.caveat` : Le C# généré n'a pas encore été compilé, et le Cypher n'a pas été exécuté sur une base réelle.
- `home.files.caveatLink.1` : Limites connues
- `home.cta.title` : Regardez-le écran par écran.
- `home.cta.text` : Le guide utilisateur décrit chaque écran, de la première classe aux fichiers générés.
- `home.cta.b1.1` : Lire la documentation
- `home.cta.b2.1` : Voir les fonctionnalités

## Fonctionnalités

- `features.title` : Ce que fait OntoForge
- `features.intro` : Quatre étapes, de la première classe aux fichiers générés, avec un atelier avant et des requêtes après.
- `features.blocks.1.title` : Concevoir
- `features.blocks.1.link.1` : L'éditeur d'ontologie
- `features.blocks.1.shot.1` : ontologie
- `features.blocks.1.shot.2` : Éditeur graphique sur l'exemple AutoMaint : arbre et graphe des classes.
- `features.blocks.1.items.1.1` : Éditeur graphique
- `features.blocks.1.items.1.2` : Classes, relations et restrictions sur un canevas, chaque geste vérifié selon OWL 2.
- `features.blocks.1.items.2.1` : Vue liste et saisie rapide
- `features.blocks.1.items.2.2` : La même ontologie en fiches, ou une ligne par axiome.
- `features.blocks.1.items.3.1` : Carte métier
- `features.blocks.1.items.3.2` : Les types groupés en zones, pour qui ne connaît pas OWL.
- `features.blocks.1.items.4.1` : Import
- `features.blocks.1.items.4.2` : Fichiers RDF, SQL, CSV et JSON Schema, avec un aperçu avant toute écriture.
- `features.blocks.2.title` : Vérifier
- `features.blocks.2.link.1` : Les contrôles
- `features.blocks.2.shot.1` : conformite
- `features.blocks.2.shot.2` : Écran Conformité OWL 2 : profils, complétude des fiches et en-tête de l'ontologie.
- `features.blocks.2.items.1.1` : Profils OWL 2
- `features.blocks.2.items.1.2` : DL, EL, QL et RL, avec la référence de la spécification.
- `features.blocks.2.items.2.1` : Bonnes pratiques
- `features.blocks.2.items.2.2` : Libellés, définitions, auteurs, sources, statut, et pièges à relire.
- `features.blocks.2.items.3.1` : Formes SHACL
- `features.blocks.2.items.3.2` : Écrites à la main, ou générées depuis l'ontologie.
- `features.blocks.2.items.4.1` : Raisonneur
- `features.blocks.2.items.4.2` : HermiT en option : cohérence et classes inférées.
- `features.blocks.3.title` : Transposer
- `features.blocks.3.link.1` : L'arbitrage
- `features.blocks.3.shot.1` : analyse
- `features.blocks.3.shot.2` : Écran Analyse et arbitrage : constats groupés par règle, le constat perdu ouvert avec ses deux options.
- `features.blocks.3.items.1.1` : 66 règles, trois niveaux
- `features.blocks.3.items.1.2` : Automatique, à arbitrer, perdu.
- `features.blocks.3.items.2.1` : Une recommandation par cible
- `features.blocks.3.items.2.2` : Curiosity et Neo4j n'appellent pas les mêmes choix.
- `features.blocks.3.items.3.1` : Une décision avec sa raison
- `features.blocks.3.items.3.2` : Un constat, une règle ou une branche à la fois.
- `features.blocks.3.items.4.1` : Dossier de justification
- `features.blocks.3.items.4.2` : Le modèle retenu, les pertes, les compensations, et qui a décidé quoi.
- `features.blocks.4.title` : Générer
- `features.blocks.4.link.1` : Les exports
- `features.blocks.4.shot.1` : exports
- `features.blocks.4.shot.2` : Écran Exports : liste des fichiers générés et code C# de Schema.cs.
- `features.blocks.4.items.1.1` : Curiosity
- `features.blocks.4.items.1.2` : Types de nœuds, arêtes, enregistrement et connecteur en C#.
- `features.blocks.4.items.2.1` : Neo4j
- `features.blocks.4.items.2.2` : Contraintes, ingestion et validation en Cypher, et un export OGS.
- `features.blocks.4.items.3.1` : GraphQL
- `features.blocks.4.items.3.2` : Un schéma pour chaque cible.
- `features.blocks.4.items.4.1` : Versions
- `features.blocks.4.items.4.2` : Versions des cibles, entités dépréciées et historique des générations.
- `features.blocks.5.title` : Interroger
- `features.blocks.5.link.1` : Les requêtes
- `features.blocks.5.shot.1` : requete
- `features.blocks.5.shot.2` : Écran Requêtes : la question tapée « modèles fabriqués par Renault ou Toyota », les mots reconnus en couleur, et les résultats.
- `features.blocks.5.items.1.1` : Recherche en mots simples
- `features.blocks.5.items.1.2` : Les mots reconnus sont colorés selon leur rôle. Aucun modèle de langage n'est nécessaire.
- `features.blocks.5.items.2.1` : Recherche guidée et SPARQL
- `features.blocks.5.items.2.2` : Construisez la phrase pas à pas, ou écrivez la requête vous-même.
- `features.blocks.5.items.3.1` : Un petit magasin de données intégré
- `features.blocks.5.items.3.2` : Chargez des données d'exemple et testez vos questions avant de choisir une base.
- `features.blocks.5.items.4.1` : Traduction
- `features.blocks.5.items.4.2` : La requête guidée est aussi écrite en Cypher, en C# Curiosity et en GraphQL, avec les points à vérifier.
- `features.blocks.6.title` : Data Therapy
- `features.blocks.6.link.1` : Conduire un atelier
- `features.blocks.6.shot.1` : workshop-ba
- `features.blocks.6.shot.2` : Vue de l'animateur d'un atelier : les six phases et le minuteur, le mur de post-it et les personnes dans la salle.
- `features.blocks.6.items.1.1` : Un atelier métier guidé
- `features.blocks.6.items.1.2` : Six phases minutées : cadrage, glossaire, brouillon du modèle, sources, règles, restitution.
- `features.blocks.6.items.2.1` : Trois vues
- `features.blocks.6.items.2.2` : L'animateur, chaque participant et le mur projeté.
- `features.blocks.6.items.3.1` : Vous promouvez
- `features.blocks.6.items.3.2` : Rien n'entre dans l'ontologie avant que l'animateur clique sur Promouvoir.
- `features.blocks.6.items.4.1` : Compte rendu
- `features.blocks.6.items.4.2` : En Word ou PDF, avec le glossaire, les règles et les points ouverts.
- `features.more.title` : Et autour
- `features.more.items.1.1` : Krakie
- `features.more.items.1.2` : Une assistante qui propose des modifications en cartes. Rien ne s'applique sans votre clic.
- `features.more.items.2.1` : Partage
- `features.more.items.2.2` : Chaque projet a un propriétaire, des éditeurs et des lecteurs.
- `features.more.items.3.1` : Téléphone et tablette
- `features.more.items.3.2` : Arbitrez, suivez un atelier ou cherchez depuis un téléphone.
- `features.more.items.4.1` : Deux langues
- `features.more.items.4.2` : Français et anglais, thème clair et sombre.

## Comment ça marche

- `how.title` : Trois étapes, un point de décision.
- `how.intro` : L'exemple ci-dessous est AutoMaint, une ontologie d'exemple sur l'entretien automobile.
- `how.steps.1.title` : Dessiner ou importer
- `how.steps.1.text` : Partez d'un canevas vide, d'un fichier RDF, ou d'une structure SQL, CSV ou JSON Schema. OntoForge vérifie l'ontologie selon OWL 2 au fil de vos gestes.
- `how.steps.1.shot` : ontologie
- `how.steps.1.alt` : Éditeur graphique avec l'arbre et le graphe des classes de l'exemple AutoMaint.
- `how.steps.1.link.1` : L'éditeur d'ontologie
- `how.steps.2.title` : Relire les constats
- `how.steps.2.text` : Choisissez une cible. Les 66 règles classent chaque élément : automatique, à arbitrer ou perdu. Chaque constat vient avec ses options et une recommandation.
- `how.steps.2.shot` : analyse
- `how.steps.2.alt` : Écran Analyse et arbitrage : constats groupés par règle, le constat perdu ouvert avec ses options.
- `how.steps.2.link.1` : Les 66 règles
- `how.steps.3.title` : Décider et générer
- `how.steps.3.text` : Tranchez ce qui demande une décision et écrivez pourquoi. Lisez le modèle cible, puis téléchargez le code et le rapport pour Curiosity ou Neo4j.
- `how.steps.3.shot` : modele
- `how.steps.3.alt` : Modèle cible pour Curiosity : les types de nœuds avec leurs labels, leur clé, leurs propriétés et les classes dont ils viennent.
- `how.steps.3.link.1` : Les exports
- `how.end.title` : Vous pouvez changer d'avis.
- `how.end.text` : Tant que vous n'avez pas décidé, la recommandation s'applique et le rapport le dit. Changez une décision ou l'ontologie, relancez l'analyse : le modèle et les fichiers suivent.
- `how.end.b.1` : Lire la documentation

## Documentation

- `docs.title` : Documentation
- `docs.suffix` : Documentation OntoForge
- `docs.intro` : Une page par sujet, en français et en anglais.
- `docs.groups.1.1` : Guide utilisateur
- `docs.groups.1.2.1` : getting-started
- `docs.groups.1.2.2` : data-therapy
- `docs.groups.1.2.3` : ontology-editor
- `docs.groups.1.2.4` : business-map
- `docs.groups.1.2.5` : checks
- `docs.groups.1.2.6` : decisions
- `docs.groups.1.2.7` : exports
- `docs.groups.1.2.8` : queries
- `docs.groups.1.2.9` : krakie
- `docs.groups.1.2.10` : mobile
- `docs.groups.2.1` : Référence
- `docs.groups.2.2.1` : rules
- `docs.groups.2.2.2` : glossary
- `docs.limits` : Ce qui n'est pas vérifié, et ce que l'outil ne fait pas.
- `docs.pages.getting-started.1` : Premiers pas
- `docs.pages.getting-started.2` : Les quatre étapes, les projets, l'import, le partage.
- `docs.pages.data-therapy.1` : Data Therapy
- `docs.pages.data-therapy.2` : Conduire un atelier métier guidé.
- `docs.pages.ontology-editor.1` : Éditeur d'ontologie
- `docs.pages.ontology-editor.2` : Graphe, vue liste, saisie rapide, fichiers.
- `docs.pages.business-map.1` : Carte métier
- `docs.pages.business-map.2` : Une carte des types, lisible par tous.
- `docs.pages.checks.1` : Contrôles
- `docs.pages.checks.2` : OWL 2, bonnes pratiques, raisonneur, SHACL.
- `docs.pages.decisions.1` : Arbitrage
- `docs.pages.decisions.2` : Constats, options, raisons, modèle cible.
- `docs.pages.exports.1` : Exports
- `docs.pages.exports.2` : Fichiers pour Curiosity et Neo4j, OGS, versions.
- `docs.pages.queries.1` : Requêtes
- `docs.pages.queries.2` : Mots simples, recherche guidée, SPARQL.
- `docs.pages.krakie.1` : Krakie
- `docs.pages.krakie.2` : L'assistante : ce qu'elle propose, ce qu'elle ne fait jamais.
- `docs.pages.mobile.1` : Téléphone et tablette
- `docs.pages.mobile.2` : Ce que l'on peut faire sur un petit écran.
- `docs.pages.rules.1` : Les 66 règles de transposition
- `docs.pages.rules.2` : Chaque règle avec son exemple OWL, pour Curiosity et Neo4j.
- `docs.pages.glossary.1` : Glossaire
- `docs.pages.glossary.2` : Termes OWL, SHACL et property graph.
- `docs.descs.getting-started` : Guide utilisateur d'OntoForge : les quatre étapes en un coup d'œil, créer et importer un projet, SQL, CSV ou JSON Schema, partage et tableau de bord.
- `docs.descs.data-therapy` : Guide utilisateur d'OntoForge : conduire une séance Data Therapy, un atelier métier guidé en six phases, avec un mur commun et un compte rendu.
- `docs.descs.ontology-editor` : Guide utilisateur d'OntoForge : dessiner une ontologie OWL 2, lire la légende et la notation VOWL, utiliser la vue liste et l'éditeur de fichiers.
- `docs.descs.business-map` : Guide utilisateur d'OntoForge : la carte métier groupe les types d'une ontologie en zones, avec relations nommées et volumes, pour un public non technique.
- `docs.descs.checks` : Guide utilisateur d'OntoForge : profils OWL 2, bonnes pratiques, complétude des fiches, contrôles de conception, raisonneur HermiT et formes SHACL.
- `docs.descs.decisions` : Guide utilisateur d'OntoForge : lire les constats des 66 règles, choisir une option, écrire la raison, exporter le dossier de justification.
- `docs.descs.exports` : Guide utilisateur d'OntoForge : les fichiers générés pour Curiosity et Neo4j, l'export OGS, et le suivi des versions des normes et des cibles.
- `docs.descs.queries` : Guide utilisateur d'OntoForge : chercher en mots simples, construire une requête guidée, écrire du SPARQL, et jouer à la Devinette sur vos données.
- `docs.descs.krakie` : Guide utilisateur d'OntoForge : Krakie, l'assistante. Elle esquisse une ontologie depuis un document et propose des cartes que vous acceptez ou non.
- `docs.descs.mobile` : Guide utilisateur d'OntoForge : arbitrer, suivre un atelier, modifier une fiche ou chercher dans les données sur un téléphone ou une tablette.
- `docs.descs.rules` : Les 66 règles d'OntoForge pour passer d'une ontologie OWL 2 / SHACL à un property graph : exemple OWL, option Curiosity et Neo4j, ce qui se perd.
- `docs.descs.glossary` : Glossaire des termes utilisés dans OntoForge : OWL, RDF, SHACL, property graph, Curiosity, Neo4j, arbitrage et atelier Data Therapy.

## À propos

- `about.title` : À propos
- `about.ps.1` : OntoForge aide à concevoir une ontologie et à en faire un modèle qu'une base graphe peut accueillir. Entre les deux, des choses disparaissent ou changent de sens.
- `about.ps.2` : Il transpose ce qui est trivial et vous montre ce qui ne l'est pas. La décision reste humaine et se garde par écrit.
- `about.ps.3` : Il est construit par une équipe d'agents Claude coordonnée par un chef de projet.
- `about.ps.4` : La cible prioritaire est Curiosity. Neo4j est pris en charge aussi. Ce sont des produits tiers, et OntoForge n'est une extension officielle ni de l'un ni de l'autre.
- `about.links.1.1` : Comment ça marche
- `about.links.2.1` : Limites connues

## Limites connues

- `limits.title` : Limites connues
- `limits.intro` : Ce qui n'est pas encore vérifié, ce qu'un property graph ne sait pas porter et ce que l'outil ne fait pas.
- `limits.groups.1.1` : Code généré
- `limits.groups.1.2.1` : Le C# pour Curiosity n'a pas été compilé. Sa syntaxe est contrôlée, et les appels non confirmés portent la marque <code>À VÉRIFIER</code>.
- `limits.groups.1.2.2` : Le Cypher pour Neo4j n'a pas été exécuté sur une base réelle. Les contraintes réservées à l'édition Enterprise sont rangées dans une section à part.
- `limits.groups.1.2.3` : L'export OGS n'a pas été validé avec le schéma officiel 3.0.0. C'est un export seul : il n'y a pas d'import OGS.
- `limits.groups.1.2.4` : Le schéma GraphQL est à vérifier avec votre version de la bibliothèque Neo4j. Pour Curiosity, c'est un contrat de lecture.
- `limits.groups.2.1` : Transposition
- `limits.groups.2.2.1` : Un constat perdu reste perdu. Une validation, une requête ou une matérialisation limite les dégâts, et le rapport dit laquelle s'applique.
- `limits.groups.2.2.2` : Les classes définies, les axiomes généraux et les chaînes de propriétés sont des règles d'inférence. Un property graph n'en a pas l'équivalent.
- `limits.groups.2.2.3` : Transposer un axiome en contrainte le durcit : OWL infère, un property graph contrôle. Le rapport le dit.
- `limits.groups.2.2.4` : Neo4j n'a pas de type décimal exact. La valeur devient un flottant, ou du texte si vous la voulez exacte.
- `limits.groups.3.1` : Contrôles
- `limits.groups.3.2.1` : Les ontologies importées (<code>owl:imports</code>) ne sont pas téléchargées. Leurs termes sont gardés par adresse et signalés.
- `limits.groups.3.2.2` : Les contrôles des profils EL, QL et RL reposent sur des listes qui restent à relire avec la spécification.
- `limits.groups.3.2.3` : Le raisonneur HermiT dit si l'ontologie est cohérente. Il n'explique pas pourquoi elle ne l'est pas, et ne garantit ses résultats que pour OWL 2 DL.
- `limits.groups.3.2.4` : Les formes générées depuis l'ontologie ne lui sont pas équivalentes. L'écran liste ce qu'elles ne reproduisent pas.
- `limits.groups.4.1` : Requêtes
- `limits.groups.4.2.1` : La recherche en mots simples ne compte pas, n'additionne pas et ne trie pas. Certaines négations sont listées comme non reconnues au lieu d'être appliquées.
- `limits.groups.4.2.2` : Les traductions d'une requête en Cypher et en C# Curiosity sont à vérifier avant usage.
- `limits.groups.4.2.3` : La Devinette fonctionne sur des classes de 5 000 individus au plus.
- `limits.groups.5.1` : Assistante et atelier
- `limits.groups.5.2.1` : L'assistante n'a été testée qu'avec des réponses simulées, pas avec un vrai modèle de langage.
- `limits.groups.5.2.2` : Il n'y a pas de coédition en temps réel. Si deux personnes enregistrent en même temps, la seconde recharge d'abord le projet.
- `limits.groups.5.2.3` : L'import du compte rendu dans Google Docs n'a pas été essayé.
- `limits.link.1` : Retour à la documentation

## Blog

- `blog.title` : Blog
- `blog.intro` : Articles sur les ontologies et les property graphs.
- `blog.introDraft` : Ces articles sont des brouillons en relecture.
- `blog.draft` : Brouillon
- `blog.by` : Équipe OntoForge
- `blog.read` : min de lecture
- `blog.back` : Tous les articles
- `blog.further` : Pour aller plus loin
- `blog.docLink.1` : Les 66 règles

## Krakie

- `krakie.open` : Questions
- `krakie.close` : Fermer
- `krakie.title` : Krakie
- `krakie.hello` : Bonjour, je suis Krakie. Choisissez une question.
- `krakie.note` : Réponses écrites à l'avance. Rien n'est envoyé.
- `krakie.qa.1.1` : À quoi sert OntoForge ?
- `krakie.qa.1.2` : À concevoir une ontologie OWL 2 et à en faire un modèle Curiosity ou Neo4j. Ce qui se perd est signalé, et vous décidez.
- `krakie.qa.1.3` : Comment ça marche
- `krakie.qa.2.1` : Puis-je partir de données existantes ?
- `krakie.qa.2.2` : Oui. Importez du RDF, du SQL, du CSV ou du JSON Schema, regardez l'aperçu, puis modifiez l'ontologie sur le canevas.
- `krakie.qa.2.3` : Premiers pas
- `krakie.qa.3.1` : Que perd-on entre OWL et un property graph ?
- `krakie.qa.3.2` : Une relation transitive, par exemple, n'a pas d'équivalent natif. OntoForge la signale et propose une arête dérivée ou une requête.
- `krakie.qa.3.3` : Les 66 règles
- `krakie.qa.4.1` : Qu'est-ce que j'obtiens à la fin ?
- `krakie.qa.4.2` : Des fichiers C# pour Curiosity ou Cypher pour Neo4j, un schéma GraphQL, et un rapport de ce qui est transposé, compensé ou perdu.
- `krakie.qa.4.3` : Les exports
- `krakie.qa.5.1` : Le code généré est-il fiable ?
- `krakie.qa.5.2` : Pas vérifié de bout en bout : le C# n'a pas été compilé et le Cypher n'a pas été exécuté sur une base réelle.
- `krakie.qa.5.3` : Limites connues

## Menus et pied de page

- `ui.skip` : Aller au contenu
- `ui.nav` : Navigation principale
- `ui.menu` : Menu
- `ui.theme` : Basculer le thème clair ou sombre
- `ui.home` : OntoForge, accueil
- `ui.langLabel` : English version
- `ui.langShort` : EN
- `ui.footerNav` : Pied de page
- `ui.footer` : OntoForge. Sans traceur ni cookie.
- `ui.pages.features` : Fonctionnalités
- `ui.pages.how` : Comment ça marche
- `ui.pages.docs` : Documentation
- `ui.pages.blog` : Blog
- `ui.pages.about` : À propos
- `ui.pages.limits` : Limites connues
- `ui.other` : English
- `ui.ogAlt` : OntoForge : capture de l'éditeur et Krakie, la mascotte.
- `ui.docNav` : Pages de la documentation
- `ui.onPage` : Sur cette page
- `ui.prev` : Précédent
- `ui.next` : Suivant

## Titres et descriptions

- `meta.home.title` : Modélisez vos données, de l'ontologie au property graph | OntoForge
- `meta.home.desc` : Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j. Chaque perte est signalée, vous décidez, la raison est gardée.
- `meta.features.title` : Fonctionnalités : concevoir, vérifier, transposer | OntoForge
- `meta.features.desc` : Concevoir, importer, vérifier, transposer, générer, interroger : ce que fait OntoForge pour les ontologies OWL 2 / SHACL et les modèles Curiosity ou Neo4j.
- `meta.how.title` : Comment ça marche : de l'ontologie OWL au graphe | OntoForge
- `meta.how.desc` : Dessinez ou importez une ontologie OWL, relisez ce que les 66 règles de transposition ont trouvé, puis décidez et générez le code pour Curiosity ou Neo4j.
- `meta.docs.title` : Documentation : guide, 66 règles, glossaire | OntoForge
- `meta.docs.desc` : Lire la documentation d'OntoForge : le guide utilisateur écran par écran, les 66 règles de transposition avec exemples OWL, un glossaire et les limites.
- `meta.about.title` : À propos : des ontologies aux bases graphe | OntoForge
- `meta.about.desc` : OntoForge aide à concevoir une ontologie et à en faire un modèle qu'une base graphe peut accueillir. La décision reste humaine et se garde par écrit.
- `meta.blog.title` : Blog : ontologies, SHACL et property graphs | OntoForge
- `meta.blog.desc` : Articles de fond sur les ontologies OWL, SHACL, les property graphs et l'export OGS de Neo4j : ce qui se perd en route et comment décider quoi en faire.
- `meta.limits.title` : Limites connues : ce qui n'est pas vérifié | OntoForge
- `meta.limits.desc` : Ce qu'OntoForge n'a pas encore vérifié, ce qu'un property graph ne sait pas porter et ce que l'outil ne fait pas : code généré, contrôles, requêtes, assistant.

## Preuves (source de chaque affirmation)

Les textes courts ci-dessus reprennent des affirmations déjà sourcées ci-dessous ; aucune nouvelle capacité n'a été ajoutée.

| Affirmation | Source dans le dépôt |
|---|---|
| Concevoir OWL 2 / SHACL, vérifier, transposer pour Curiosity (prioritaire) ou Neo4j, arbitrage humain | `README.md` (intro), `docs/guide/utilisateur.md` (intro) |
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
| Exemples automaint (24 classes) et trap (66 règles) | `README.md` |
| Fr/en ; consultation et arbitrage sur téléphone | `utilisateur.md` « Sur téléphone et tablette », « Langue de l'interface » |
| Carte métier : zones, rôles, scénarios, export SVG/PNG | `utilisateur.md` « Carte métier » |
| Éditeur : double-clic, poignée, Ctrl+Z, saisie rapide, vue liste, périmètres | `README.md` parcours de démo, `utilisateur.md` §5 |
| Tableau de bord, prochaine action | `utilisateur.md` §4 |
| Assistant plein écran : brouillon depuis un document, 5 à 10 questions de compétence couvertes / non couvertes | `utilisateur.md` « Amorcer depuis un document » |
| Fiches (complétude), dépréciation, en-tête, version SemVer proposée | `utilisateur.md` « Bonnes pratiques : fiche, dépréciation, versions » |
| Écran Versions (Neo4j, Cypher, Curiosity.Library, SHACL, SPARQL, RDF) | `utilisateur.md` §15 |
| SHACL : diff avant application, grille, validation de données groupée | `utilisateur.md` §8 |
| Requêtes : langage naturel avec repli, SPARQL libre, tableau/graphe, CSV, SPARQL/Cypher/Curiosity/GraphQL, bibliothèque, petit magasin de données intégré | `utilisateur.md` §12 |
| Thème clair/sombre, fr/en | `utilisateur.md` §2, « Langue de l'interface » |

## Points à confirmer par Jerem
- Adresse de contact : non fournie, le site n'en affiche pas.
- Lien public vers l'instance en ligne : non affiché tant qu'il n'est pas décidé.
- Publication des articles du blog : l'étiquette « Brouillon » dépend de `BLOG_DRAFT` dans `site/_src/config.mjs`.
- Licence : aucune pour l'instant. Ne jamais écrire « open source » ni « libre ».
