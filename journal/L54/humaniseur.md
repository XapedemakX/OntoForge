# L54 : passe de l'humaniseur

verdict: OK (humain, 29/11/2026, branche `integration/L54`, après la passe du documentaliste)

## Périmètre lu

`docs/editorial/` en français (`ligne-editoriale.md`, `calendrier.md`, `codes-web.md`, `manifeste.md`, `textes-site.md`, `articles/01-ce-quon-perd-owl-property-graph.md`, `articles/plans.md`), la section L54 de `docs/guide/CHANGELOG.md` et les ajouts du lot à `README.md` et `docs/guide/contribuer.md`. `voix.md` et les textes anglais (`.en.md`, `content.mjs`) : relus pour les tics, rien à changer.

## Constat

Les textes ont été écrits avec les règles de `skills/humanizer/SKILL.md` : aucun tiret long ou demi-cadratin dans `docs/editorial/`, aucune transition de la liste interdite (« en outre », « cependant », « il est important de noter », « en conclusion »), pas de mot gonflé (crucial, robuste, écosystème, tirer parti). Les deux contrastes « pas X, c'est Y » restants (`codes-web.md` l. 94, `articles/plans.md` l. 39) corrigent une idée reçue réelle du lecteur : conservés.

## Modifications

- `docs/editorial/ligne-editoriale.md` : gras retiré en début de chacune des 11 puces de la section « Codes d'Instagram pour un produit B2B technique » et sur la première phrase de la section « Langue ». Aucun mot changé.

## Laissé tel quel

- `textes-site.md` : le gras des lignes `home.values.*` et `features.*` fait partie du texte du site (titre court de bloc, repris par `content.mjs`). Identifiants de textes et sens inchangés.
- Tableaux du calendrier et du CSV : cellules de données, non touchées.
- Aucune modification de `site/_src/content.mjs` : le site n'a pas été régénéré et la recette `capture.mjs it4` n'a pas été relancée (aucune capture versionnée touchée).

## Contrôle

Le diff ne contient que des suppressions de `**` : blocs de code, liens, nombres, identifiants entre backticks et ancres identiques avant et après.

## Question pour le documentaliste

Aucune.
