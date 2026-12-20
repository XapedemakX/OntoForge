# Plans d'articles de fond

Brouillons de l'éditorialiste (`edito`), lot L54. Rien n'est publié. Sources : `README.md`, `docs/guide/regles.md`, `utilisateur.md`, `limites.md`, `glossaire.md`. Chaque plan indique ce que le lecteur doit savoir faire à la fin, les sources à citer et les limites à écrire.

## Article 1 : Ce qu'on perd en passant d'OWL à un property graph, et comment l'arbitrer
Source (anglais) : `01-what-you-lose-owl-to-property-graph.en.md` ; traduction française : `01-ce-quon-perd-owl-property-graph.md`. Les plans 2 et 3 seront rédigés en anglais d'abord.

Lecteur : un modélisateur qui connaît les bases graphes, moins OWL.
À la fin, il sait : (a) classer un axiome en automatique, à arbitrer, perdu ; (b) choisir entre validation, requête de détection, matérialisation ; (c) garder une trace de sa décision.

Plan :
1. Deux modèles qui ne répondent pas à la même question (OWL infère, un property graph contraint).
2. Ce qui passe tout seul : classe → type ou label, propriété de données → propriété, propriété objet → arête (C01, D01, O01).
3. Ce qui demande un choix : héritage multiple (C03).
4. Ce qui se perd : disjonction (C07), classe définie (C06), transitivité (O06).
5. Trois compensations : validation, requête de détection, matérialisation.
6. Arbitrer sans se perdre : décider par règle ou par branche, écrire la raison, relire le dossier de justification.
7. Ce que l'outil ne garantit pas encore.

## Article 2 : Curiosity ou Neo4j : la même ontologie, deux modèles
Lecteur : une personne qui doit choisir ou justifier une cible.
À la fin, il sait où les deux cibles divergent sur l'héritage, les clés et les contraintes, et ce que cela change pour l'ingestion.

Plan :
1. Point de départ : l'exemple automaint (24 classes), analysé pour les deux cibles. Montrer les compteurs de constats à arbitrer côté Neo4j et côté Curiosity (chiffres du guide, section « Constats sans choix à faire », à revérifier au moment d'écrire car ils évoluent avec le moteur).
2. Héritage : plusieurs labels côté Neo4j, un seul type côté Curiosity avec parent principal et booléens `is<Parent>` (règle C03).
3. Clés : `owl:hasKey` (K02) : `NODE KEY` Neo4j réservé à l'édition Enterprise, `IS UNIQUE` en Community ; côté Curiosity, clé `[Key]` et connecteur d'ingestion idempotente.
4. Cardinalités et restrictions (O09, O10, D13) : requête de détection côté Neo4j, contrôle du connecteur côté Curiosity qui s'arrête avec le code 2 en cas d'échec.
5. Fichiers générés pour chaque cible (liste du guide, section Exports).
6. Ce qui n'est pas vérifié : C# non compilé, Cypher non exécuté sur une base réelle, `À VÉRIFIER` à confirmer sur votre version de `Curiosity.Library`.
7. Comment choisir : trois questions à se poser (un ou plusieurs types par nœud, où vit le contrôle, qui relit les pertes). Pas de classement des deux produits.
Points à vérifier avant rédaction : ne rien affirmer sur Curiosity ou Neo4j au-delà de ce que le dépôt documente.

## Article 3 : Monde ouvert, monde clos : pourquoi une validation est un renforcement
Lecteur : une personne qui a déjà vu une contrainte OWL « ne pas faire ce qu'on croyait ».
À la fin, il comprend pourquoi `some`, `min 1` ou `exactly 1` ne veulent pas dire « la valeur est obligatoire » en OWL, et ce que change le fait de les transformer en contrôle.

Plan :
1. Un exemple court : un ordre de réparation doit avoir un technicien. En OWL, l'absence n'est pas une erreur, c'est une information manquante (monde ouvert).
2. Le property graph, lui, travaille sur ce qu'il contient (monde clos, noms uniques supposés).
3. Transposer en contrainte : un renforcement, pas une équivalence. Le guide le dit : « validation » reste un renforcement du monde ouvert.
4. Le choix concret : rigueur du chargement contre tolérance aux jeux incomplets. Cas du connecteur Curiosity qui s'arrête sur une validation qui échoue.
5. Pourquoi l'outil ne décide pas à votre place pour `D13`, `O10`, `O09` « exactement n » côté Curiosity, et décide automatiquement quand l'autre option consiste seulement à abandonner la contrainte.
6. SHACL : le bon outil pour contraindre des données, avec ses propres limites (la génération de shapes ne reproduit pas tout à l'identique : voir `limites.md`).
7. Résumé en trois lignes à garder sous les yeux.
Points à vérifier avant rédaction : relire les sections « Constats sans choix à faire » et « Les shapes générées équivalent-elles à l'ontologie ? ».

## Article OGS (L80, rédigé)
Sources : `02-ogs-export-neo4j.en.md` (anglais), `02-export-ogs-neo4j.md` (français). Pilier P4. Lecteur : une personne qui cible Neo4j et se demande à quoi sert le fichier OGS à côté du DDL.
Plan : ce qu'est l'OGS (version 3.0.0, Apache 2.0) ; ce qu'OntoForge exporte, avec un extrait réel ; ce qu'on perd d'OWL et de SHACL (tableau) ; ce qui n'est pas vérifié (schéma officiel, sens de `from` / `to`, éditions) ; pourquoi l'export reste complémentaire du DDL.
Ce brouillon passe avant le plan « Curiosity ou Neo4j » ci-dessus, qui reste à rédiger.
