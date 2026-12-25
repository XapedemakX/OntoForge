# Veille : OntoBricks (Databricks Labs)

Consulté le 25/12/2026, version 0.9.5 : README, guide utilisateur, feuille de route de décembre, lus dans le dépôt public `databrickslabs/ontobricks`. Le site ontobricks.org n'était pas accessible depuis la session. L'outil n'a pas été essayé : ce qui suit vient de sa documentation.

## En bref

OntoBricks fabrique un graphe de connaissances à partir de tables Databricks : ontologie OWL, correspondance avec les tables (R2RML), construction du graphe, raisonnement, requêtes, serveur MCP. Il ne fonctionne que dans Databricks.

**Licence** : Databricks License, usage limité aux services Databricks. Reprendre des idées, jamais de code ni de texte.

**Différence** : OntoBricks part des données et fait tourner le graphe. OntoForge part du métier et justifie la transposition vers Curiosity ou Neo4j. Les cibles Curiosity, l'arbitrage des pertes, le dossier de justification et l'atelier métier n'ont pas d'équivalent dans leur documentation.

## À reprendre (proposition)

| # | Idée chez eux | Chez nous aujourd'hui | Gain | Effort |
|---|---|---|---|---|
| OB-01 | Contrôle qualité d'un seul objet depuis sa fiche, avec un résultat par famille de règles | La fiche (L100) et la validation SHACL du triplestore local existent, sans lien entre elles | 4 | S-M |
| OB-02 | Serveur MCP : un agent interroge l'ontologie, choix de ce qui est exposé | Rien ; déjà noté V-16 | 4 | M |
| OB-03 | Correspondance colonnes → modèle, export R2RML, alerte si une colonne source disparaît | L'import SQL / CSV crée le modèle mais ne garde pas le lien vers les colonnes ; déjà noté P-27 | 5 | L |
| OB-04 | « Evolve » (encore en relecture chez eux) : pour une question sans réponse, montrer ce qui manque et proposer l'ajout | Questions de compétence et atelier existent ; déjà noté V-12 | 4 | M |
| OB-05 | Relecture avant publication : approbations, quorum, trace des décisions | Versions, partage et audit existent ; déjà noté P-18 | 3 | M |
| OB-06 | Règle de qualité conditionnelle (« si statut = actif, alors e-mail obligatoire ») | Pas dans l'éditeur de shapes. Leur réimport perd les conditions : à éviter | 3 | M |
| OB-07 | Import d'ontologies de référence en un clic (FIBO, CDISC, IOF, FHIR), réutilisation de termes | Import de fichier seulement ; déjà noté P-17 | 3 | M |
| OB-08 | Santé du modèle : classes sans relation, peu utiles dans un graphe | Bonnes pratiques OWL ; rien sur les données. Rejoint P-33 et V-10 | 3 | S |

## À ne pas reprendre

- Construction et synchronisation du graphe à grande échelle : c'est le rôle de Curiosity ou Neo4j.
- Analyses de graphe (centralité, communautés, cohortes, simulation) : même raison.
- Actions sur les objets (fonctions, jobs) : liées à Databricks, et contraires à la lecture seule de l'écran Requêtes.
- Déjà couvert : recherche et navigation dans le graphe, SPARQL libre, génération assistée depuis des documents, contrôles de conception (BP01 à BP28), raisonnement, écran bilingue.

## À vérifier

- La qualité réelle de la correspondance automatique par IA : non essayée.
- « Evolve » et l'interface traduite sont des demandes de fusion ouvertes, pas des fonctions livrées.
