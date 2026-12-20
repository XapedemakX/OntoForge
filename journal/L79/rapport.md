# L79 : captures du site vitrine (écran Requêtes, panneau OGS)

20/12, web. Branche `lot/L79-site-captures`, rien de poussé ni fusionné.

## Livré
- Deux nouvelles captures de l'appli, en fr et en, clair et sombre, ordinateur (1440 × 900) et téléphone (`-m`, mise en page téléphone à 400 px CSS rendue à 2,26x, recadrée en 720 × 1115) : 16 WebP dans `site/assets/img/app/<langue>/<thème>/{requete,ogs}[-m].webp`, de 31 à 122 Ko chacune (1,2 Mo au total).
  - `requete` : écran Requêtes en recherche guidée sur l'exemple AutoMaint, triplestore local de test avec les données de démo ; phrase construite depuis la question tapée « quels modèles sont fabriqués par renault ? » (en : « which model is made by renault ? »), colonnes, code SPARQL avec les onglets Cypher, Curiosity et GraphQL. Téléphone : la phrase guidée.
  - `ogs` : écran Exports, cible Neo4j, panneau OGS généré en YAML (compteurs, avertissements perdu / approximé / à savoir, début de l'aperçu). Téléphone : l'aperçu YAML.
- Même procédé que L54 : `journal/L79/site/app-captures.mjs` (backend jetable en mode simulé, données et triplestore temporaires, front buildé en `vite preview`, ports 8979 / 4979, Playwright), puis `RAW_DIR=journal/L79/site/app-raw python3 -I site/_src/images.py` (ajout de `RAW_DIR` et des deux noms dans `USED`). Les PNG bruts ne sont pas versionnés.
- Page Fonctionnalités (fr et en) : sous la grille, une paire de captures légendées « Interroger : recherche guidée » / « Générer : export OGS » (`features.groupShots` dans `content.mjs`, `figcaption` optionnelle dans `shot()`, deux règles CSS). Pas d'autre changement de mise en page. Textes alternatifs précis, mêmes éléments en fr et en.
- `site/README.md` et `skills/site-vitrine-sobre/SKILL.md` mis à jour (recette, `RAW_DIR`, `groupShots`, défilement du conteneur de l'appli).

## Vérifié
- `node journal/L79/site/verify.mjs` : 17 pages, en et fr, à 1440, 820 et 400 px, clair et sombre (102 chargements) : 0 image ni lien interne cassé, 0 erreur JS, 0 requête hors `file:`, 0 débordement horizontal, toutes les images ont un `alt`. Seule la variante du thème et de la taille actifs est servie (`requete-m.webp` sous 600 px).
- Contraste de la légende : 8,95:1 en clair, 11,56:1 en sombre.
- Parité fr/en de `content.mjs` : mêmes clés (seul écart, déjà présent : `blog.inFrench`).
- `pytest -k "site or docs"` : 259 réussis.
- Le site reste en brouillon `noindex`. Aperçus : `journal/L79/site/apercu-*-fonctionnalites-*.png`.

## À savoir
- Les captures montrent les données de l'exemple livré (noms de marques présents dans `automaint`, comme `brand_renault`) : aucune donnée de client.
- Le panneau OGS de l'appli affiche le nom de la spécification (« Neo4j Ontology Graph Specification ») et l'adresse de son schéma : c'est un format d'export, le site n'affirme aucune affiliation.
