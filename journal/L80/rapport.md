# L80 : deuxième article de blog, l'export OGS (brouillon)

Auteur : edito. Branche `lot/L80-site-blog-ogs`. Rien n'est publié ni poussé.

## Fichiers
- Sources : `docs/editorial/articles/02-ogs-export-neo4j.en.md` (anglais, langue de base), `02-export-ogs-neo4j.md` (français), plan ajouté à `plans.md`.
- Copies pour le site : `site/_src/articles/02-*`.
- Mécanique : `site/_src/content.mjs` (deux entrées d'article, intro et description du blog), `site/_src/build.mjs` (lien « Pour aller plus loin » propre à l'article, `a.docLink`), site régénéré (`node site/_src/build.mjs`, noindex).

## Plan de l'article (environ 1 100 mots, P4)
1. Ce qu'est l'OGS (3.0.0, Apache 2.0, format strict, ni RDF ni OWL).
2. Ce qu'OntoForge exporte (export seul, mêmes noms que le DDL, extrait réel d'automaint).
3. Ce qu'on perd d'OWL et de SHACL (tableau de dix lignes, avertissements de l'export).
4. Ce qui n'est pas vérifié : schéma JSON officiel non utilisé, sens `from` / `to` déduit, éditions Community / Enterprise.
5. Pourquoi l'export reste complémentaire du DDL, qui reste la sortie principale.

## Vérifications
- 0 lien cassé sur 480 liens locaux ; tests `-k "site or docs"` : 259 passés.
- Trois citations de la spécification, une par page, moins de 15 mots : « not allowed » (Model / Rules), « per node at this end » (Relationships), « every movie has at least one actor » (Concepts).
- Aucun nom de client, aucun tiret long, pas d'« open source ».
- Passe humaniseur : appliquée par l'auteur selon `skills/humanizer/SKILL.md` (pas de sous-agent humaniseur disponible dans ce lot). À repasser par l'agent si Jerem le souhaite.

## Points à confirmer par Jerem
1. Les trois citations viennent de `journal/L78/spec-ogs.md`, lues par résumé d'outil : à comparer mot à mot aux pages officielles avant publication.
2. Écart repéré : l'extrait YAML du guide (`claim-garage`) n'existe pas dans `docs/exemples/ogs/automaint.ogs.yaml`. L'article utilise un extrait réel (`applies-to-model`). Le guide pourrait être aligné.
3. Les bornes exactes de 2 ou plus ne sont pas écrites dans `count` (proposition D-L78-03 en attente) : l'article le dit, sans promesse.
4. Même chose pour l'option Community (D-L78-05) : l'article décrit l'état actuel seulement.
5. Calendrier : aucune ligne OGS dans `calendrier.md`. À proposer à `cm` (blog, P4). La ligne du 06/01 « Curiosity ou Neo4j » reste valable.
6. Article 1 annonce « 66 règles » alors que le catalogue en compte 72 (revue de L78) : à revérifier, hors lot.
