# L54 : doc-ok

verdict: OK (documentaliste, 29/11/2026, branche `integration/L54`, après fusion de `lot/L54-edito`, `lot/L54-voix` et `lot/L54-site`)

## Ce qui a été vérifié

- **Régénération.** `node site/_src/build.mjs` : 16 pages, aucun fichier modifié dans `git status` (les HTML commités correspondent à `site/_src/content.mjs`).
- **Parité fr / en.** `content.mjs` : mêmes clés dans les deux langues (seule différence voulue : `blog.inFrench`, le suffixe « (in French) » de la liste des articles anglais). `textes-site.md` et `.en.md`, `manifeste.md` et `.en.md`, article 01 (11 titres de chaque côté) : mêmes sections. La table « Preuves » et les points à confirmer n'existent qu'en français (notes internes).
- **Calendrier.** `calendrier.md` et `calendrier.csv` : 39 lignes identiques, 14 colonnes, aucune cellule vide, 9 semaines (8 déc. 2026 au 5 fév. 2027), statut « à rédiger » partout. Répartition P1 10, P2 9, P3 5, P4 4, P5 6, P6 5, conforme à `ligne-editoriale.md`.
- **Faits contre le dépôt.** 66 règles (`docs/guide/regles.md`), exemple automaint 24 classes, port 8088, démo de 10 minutes, fichiers `Schema.cs`, `Edges.cs`, `RegisterSchema.cs`, `Connector.cs` (README, `utilisateur.md`), 280 caractères, visite de 21 étapes, 48 à 19 constats Neo4j (`utilisateur.md` section 9), 7 étapes en 30 à 60 min (`skills/ontology-rapid-design`). C# non compilé et Cypher non exécuté : `README.md`, `limites.md`.
- **Interdits.** Aucun « open source » écrit comme affirmation (seulement dans des consignes qui l'interdisent) ; aucun nom de client ni de projet interne dans `site/`, `docs/editorial/`, les deux skills ni `journal/L54/*.md` ; aucun tiret long dans `docs/editorial/` ; adresse du dépôt écrite à un seul endroit pour le site (`site/_src/config.mjs`) et `{REPO}` dans le calendrier.
- **Liens.** Liens Markdown relatifs de `docs/editorial/`, des articles et des deux skills : tous valides. Liens `href` et `src` internes des 16 pages HTML : aucun cassé.
- **Skills.** `site-vitrine-sobre` et `ligne-editoriale-calendrier` : frontmatter `name` et `description` valide ; le second contient la section « Voix et ton » de `edito`.
- **Échanges.** `journal/L54/echanges-site.md` versé (165 lignes), avec les revues `review-*-site-it1/it2.md` et `fix-site-it1.md`.
- **Tests.** `tests/test_dev_docs.py` et `tests/test_docs_bilingual.py` : 203 verts (un lien symbolique non versionné `frontend/node_modules` vers celui de `L54-site` a été posé dans ce worktree : sans lui, `18-tests` cherche `frontend/node_modules/marked`).

## Corrections de la doc (aucun code du site touché)

- `ligne-editoriale.md` : « graphe de propriétés » remplacé par « property graph » (règle de `voix.md`) ; section Ton : « À fixer par `edito` » devenu « Défini par `edito` dans `voix.md` » (le fichier existe) ; blog « fr puis en » corrigé en « en puis fr » (anglais d'abord, D-L54-03).
- Article 01 (fr et en) : notes de relecture et en-têtes périmés (« version anglaise à faire », « passage de l'humaniseur à faire ») mis à jour.
- `docs/guide/CHANGELOG.md` et `.en.md` : section L54 ajoutée.
- `README.md` et `README.en.md` : lignes `site/` et `docs/editorial/` ajoutées au tableau d'organisation ; nombre de skills 20 devenu 22 (`ls skills` : 22).
- `docs/guide/contribuer.md` et `.en.md` : renvoi vers `docs/TEAM.md` pour les agents `web`, `cm`, `edito`, et vers `lots/L54.md`.
- `docs/TEAM.md` : les trois agents y étaient déjà, avec fiches et skills ; ajout de deux lignes à la matrice des relectures (site vitrine, textes éditoriaux).

## Points laissés

- `docs/skills-inventaire.md` ne couvre pas les deux skills L54 (inventaire daté d'avant le lot, non modifié).
- Le tableau des rôles de `contribuer.md` reste celui des itérations 1 et 2 ; il renvoie maintenant à `TEAM.md` pour la liste complète.
- L'article de blog n'a pas de lien vers sa version française dans la liste anglaise hors suffixe « (in French) » : comportement voulu.
- Dépôt public ou non, branche par défaut et adresse de contact : à confirmer par Jerem (`textes-site.md`, « Points à confirmer »).
- Passe de l'humaniseur : voir `journal/L54/humaniseur.md`, puis relecture croisée de ma part (ci-dessous).

## Relecture croisée après l'humaniseur

Diff de la passe humaniseur : 12 lignes de `ligne-editoriale.md`, uniquement des `**` retirés. Sens, chiffres, identifiants et ancres inchangés. Tests `test_dev_docs.py` et `test_docs_bilingual.py` : 203 verts après la passe.
