# L83 : composant web `<qgi-view>` (rapport, devfront, 20/12)

Branche `lot/L83-qgi-view` (worktree `/home/claude/wt/L83`), depuis `main` local (e0f6ff4). Rien de poussé, rien de fusionné. Plan : `journal/L83/plan.md`.

## 1. Livré {#livre}

| Livrable | Chemin |
|---|---|
| Paquet du composant (`@qgi/ui` 0.1.0, privé, nom À CONFIRMER) | `qgi/packages/ui/` : `src/` (élément, configuration, adaptateurs, événements, exécution, individus, édition guidée, résultats, thème, i18n), `src/ui/` (vues React), `scripts/` (build, poids, serveur de démo) |
| Bundle | `dist/qgi-view.js` (module ES unique, React 18.3.1 et `@qgi/core` empaquetés) et `dist/qgi-view.js.LEGAL.txt` (avis MIT de React), produits par `npm run build` |
| Page de démonstration autonome | `qgi/packages/ui/demo/` (vocabulaire automaint, individus L75, requêtes prédéfinies d'exemple, deux endpoints `host` simulés, exécuteur simulé à partir des fixtures, scénarios `ambiguous` et `hostile`), servie par `npm run demo` avec une CSP stricte |
| Tests unitaires et de contrat | `qgi/packages/ui/test/` : 47 tests `node:test` |
| Recette Playwright | `tools/recette/l83_qgi_view.mjs` : 42 / 42 ; captures `journal/L83/screens/` (10) |
| Docs fr / en | `qgi/packages/ui/README.md` et `README.en.md` ; `docs/qgi/ARCHITECTURE*.md` (statut, section « Composant web livré (L83) », librairies, décisions, pièges) ; `docs/qgi/CHANGELOG*.md` ; `docs/qgi/COUPLAGE*.md` (étape 7) ; `qgi/README*.md` ; `qgi/contracts/adapters.md` (enregistrement) |
| Outillage | `qgi/package.json` (build, test et poids enchaînent cœur puis composant), job CI `qgi-core` (même commande, libellé mis à jour), test `backend/tests/test_l70_qgi.py` adapté (`ui` autorisé, licence toujours interdite) |
| Journal | `journal/L83/defauts.md`, `journal/L83/echanges.md`, D-L83-01 dans `journal/decisions.md`, deux lignes dans `journal/events.jsonl` |

Fonctions v1 : barre libre avec autocomplétion (combobox ARIA), lecture de la phrase, « essayez : », notes ; résultats en tableau en direct ou à la demande ; recherche guidée (ET / OU à chaque jointure dont la racine, groupes, NON, conditions liées de 1 à 3 relations, « est l'un de », colonnes repliables mémorisées, tri, limite, sous-classes) ; SPARQL libre réduit ; individus à la demande avec choix d'un individu ambigu ; requêtes prédéfinies (liste groupée, formulaire) ; endpoints nommés. Pas de Devinette.

Aucun métier dans l'interface : analyse, arbre, SPARQL, autocomplétion, liaison des requêtes prédéfinies, registre d'endpoints et exécuteur viennent de `@qgi/core` (contrôlé par `test/bundle.test.ts` : aucune fonction métier redéfinie, aucun SPARQL écrit à la main). Preuve de fidélité : les 17 arbres L69 des fixtures, rouverts dans l'éditeur guidé puis réécrits, redonnent le SPARQL des fixtures au caractère près.

## 2. Vérifications {#verifications}

| Commande | Résultat |
|---|---|
| `cd qgi && npm ci && npm test` | cœur 277 / 277 (inchangé), composant 47 / 47 |
| `cd qgi && npm run size` | `@qgi/ui` 369,3 Kio minifiés, 116,8 Kio gzip, 101,0 Kio brotli ; `@qgi/core` 32,8 Kio gzip, `@qgi/core/schema` 28,8 Kio gzip |
| `QGI_DEMO_PORT=5183 node tools/recette/l83_qgi_view.mjs` | 42 / 42 |
| `cd frontend && npm test && npm run build` | 183 / 183, build vert (aucun fichier du front modifié) |
| `python3 qgi/tools/export_fixtures.py --check` | « Fixtures à jour. » |
| `cd backend && PYTHONPATH=. python3 -m pytest -q -p no:cacheprovider tests/test_l70_qgi.py tests/test_docs_bilingual.py` | 98 passed |
| `git diff main --stat -- frontend backend/ontoforge` | vide : aucun changement de comportement d'OntoForge |

La recette couvre : fr / en ; clair, sombre, auto (préférence système sombre) ; ordinateur 1280 px, tablette 820 px, téléphone 390 px (aucun débordement, cibles de 44 px au moins) ; clavier (Tab jusqu'au champ, flèches et Entrée dans la combobox, flèches dans les onglets avec déplacement du focus) ; mouvement réduit ; aucune fuite de style (document sans feuille ajoutée, paragraphe témoin inchangé, feuille construite dans l'ombre seulement) ; aucune erreur ni avertissement console ; aucune violation de CSP (`script-src 'self'`, `style-src 'self'`) ; aucune requête externe ; contenus hostiles (libellés `<img onerror>` et `<svg onload>`, IRI `javascript:`, valeur `=HYPERLINK`, jeton `url()`) sans exécution ni élément injecté ; plus de 50 événements reçus, tous conformes à `events.schema.json`, avec `bubbles` et `composed`.

Contrastes des couleurs par défaut, calculés (formule WCAG) sur les valeurs de `qgi/packages/ui/src/theme.ts` : texte 13,1:1 au moins sur tous les fonds (clair) et 9,4:1 (sombre) ; texte secondaire 5,9:1 (clair) et 7,7:1 (sombre) ; texte sur accent 5,5:1 (clair) et 9,2:1 (sombre) ; anneau de focus 6,7:1 (clair) et 10,3:1 (sombre).

## 3. Limites {#limites}

- SPARQL libre réduit à une zone de texte (pas de CodeMirror, pas de coloration ni d'autocomplétion SPARQL) ; pas d'aperçu en graphe.
- Bibliothèque (`QueryStore.list/save`), assistant, sorties de l'hôte (`host_outputs`, Cypher et Curiosity d'OntoForge) : acceptés par la configuration, pas encore affichés.
- Valeurs proposées pour un attribut texte (`VocabularyProvider.values`) non demandées ; « est l'un de » propose les individus du vocabulaire, pas ceux chargés à la demande.
- Un arbre produit par la barre libre (`steps`, `filters`) ne s'ouvre pas dans l'éditeur guidé (`open({ tree })` renvoie faux) ; la conversion serait une fonction du cœur.
- Pas de « résultats gardés » quand la phrase suivante n'en donne pas (comportement L67 / L68 de l'écran d'OntoForge).
- L'exécuteur simulé de la démonstration ne connaît que la première colonne et les comptes des fixtures ; une requête hors des fixtures rend un tableau vide (dit sur la page).
- Poids : React représente 138 Kio minifiés sur 369 ; Preact ou Lit le réduiraient sans changer le contrat.

## 4. À VÉRIFIER {#a-verifier}

- Disponibilité du nom : registre npm (`qgi`, `qgi-core`, `qgi-ui`, `qgi-view`, `@qgi/core`, `@qgi/ui` : tous inconnus, réponse 404 le 20/12) et PyPI (`qgi`, `qgi-core`, `qgi-ui` : 404) vérifiés ; organisation GitHub `qgi`, portée npm `@qgi` (organisation) et registres de marques (INPI, EUIPO, USPTO) **non consultables** avec les outils de la session (pages refusées) ; une recherche web rapide n'a rien montré pour « QGI » dans les requêtes de graphe, mais signale une marque américaine voisine « QGRAPH ». La proximité avec QGIS reste à juger.
- Lecteurs d'écran réels (NVDA, VoiceOver) : seuls les attributs ARIA et les annonces ont été vérifiés par la recette.
- Navigateurs autres que Chromium (Firefox, Safari) : feuilles construites et requêtes de conteneur supportées d'après leurs versions récentes, non testées ici.

## 5. Relectures demandées {#relectures}

mobile (téléphone, tablette), scout (UX), secu (CSP, contenus hostiles, exécution), devback (docs QGI, `adapters.md`), puis doc et humain sur les README et `docs/qgi/`. Détail : `journal/L83/echanges.md`.

## 6. Décision D-L83-01 : quatre questions pour Jerem {#decision}

Le composant est prêt pour une démonstration autonome ; OntoForge ne l'utilise pas encore. Hypothèses prises pendant le lot : React empaqueté, pas de CodeMirror, variable racine tirée de l'IRI, nom `@qgi/ui`.

**Question 1. Migrer l'écran Requêtes d'OntoForge sur `<qgi-view>` ?**

- A. Oui, dans un lot dédié dès maintenant : l'écran monte le composant avec des adaptateurs HTTP vers les routes actuelles ; il faut d'abord combler les manques (résultats gardés, valeurs proposées, Cypher et Curiosity par `host_outputs`, bibliothèque, éditeur SPARQL complet), puis rejouer les recettes L65 à L69 sans régression. Une seule interface ensuite.
- B. Plus tard : d'abord compléter le composant (CodeMirror, bibliothèque, `host_outputs`) dans un lot QGI, migrer ensuite.
- C. Non : OntoForge garde son écran, le composant sert les autres hôtes. Deux interfaces sur le même cœur, à maintenir l'une et l'autre.

Recommandation : B, puis A. Migrer maintenant ferait perdre à l'écran ses fonctions absentes du composant.

**Question 2. Nom du paquet et de l'élément ?**

- A. `@qgi/ui` et `<qgi-view>` (actuel, symétrique de `@qgi/core`).
- B. `qgi-ui` sans portée npm, élément `<qgi-view>`.
- C. Autre nom, à donner (la recherche de marque reste à faire).

**Question 3. Licence du composant (et du cœur) ?**

- A. MIT (la plus simple, comme React).
- B. Apache-2.0 (clause de brevets explicite).
- C. AGPL-3.0 (oblige à publier les modifications d'un service en ligne).
- D. Pas encore : on reste privé.

**Question 4. Hébergement du bundle ?**

- A. Fichier servi par chaque hôte (copie de `dist/qgi-view.js`), aucune publication.
- B. Paquet npm (une fois nom et licence choisis).
- C. CDN public en plus du paquet npm (avec empreintes d'intégrité).

Recommandation : A tant que le nom et la licence ne sont pas choisis.
