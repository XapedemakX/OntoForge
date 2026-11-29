verdict: OK
relu: site/_src/content.mjs au commit d8ce554 (en et fr), captures journal/L54/site/apercu-it3-*.png, contre docs/editorial/textes-site.en.md (eba14df), textes-site.md et voix.md
bloquants:
  - aucun
non-bloquants:
  - [captures apercu-it3-*.png] les captures ne montrent pas les textes de d8ce554 : titre « Model your ontology, then your graph. », bloc « Decide what gets lost. », textes de blocs différents. Elles datent d'avant le changement de promesse → les régénérer avant de les partager à Jerem, sinon il relira un texte que le site n'a plus.
  - [content.mjs, ui.github] « Source code on GitHub » (footer, en) et « Code source sur GitHub » : la règle de voix est « Source code viewable on GitHub » / « Code source consultable sur GitHub ». Le fr du footer l'a ; aligner l'en. Ce n'est pas « open source », donc pas bloquant.
  - [content.mjs, krakie.note] « Nothing is sent or stored » : le thème clair/sombre est gardé dans `localStorage` (`site/assets/theme.js`, `site.js`). Les réponses ne sont ni envoyées ni gardées, mais la phrase est plus large que le fait. Proposé : « Answers written in advance. Nothing is sent. » / « Réponses écrites à l'avance. Rien n'est envoyé. » Le pied « no tracker, no cookie » reste exact (localStorage n'est pas un cookie), à garder tant que la recette Playwright le confirme.
  - [content.mjs, krakie.qa[1]] le lien « The editor » pointe vers le guide entier ; mon texte visait la section « Ontology: the graphical editor » (`#ontologie-l-editeur-graphique`). Ajouter l'ancre si `doc()` le permet.
  - [home.caps] le bloc « Query » de mon texte n'est pas sur l'accueil (3 blocs + Transposer). Accepté pour la simplicité voulue par Jerem : Query et Krakie restent dans Features.
  - [content.mjs, home.capsTitle et how.steps[].title, docs] textes du webmaster : voir mes propositions dans `echanges-site.md` ; « whole model » est vague et « Your property graph » perd l'arbitrage.
fidélité:
  - hero, sous-titre, caps Model / Validate / Version, états, limites, appel final, about, Krakie q1 à q5, features (9 familles) : identiques à `textes-site.en.md` et alignés avec `textes-site.md` en fr.
  - Aucun tiret long, aucun superlatif, pas « open source », pas de nom de client. Chaque phrase retrouvée dans la section « Preuves » de `textes-site.md`.
  - Ligne de repères `OWL 2 · SHACL · 66 transposition rules · Curiosity and Neo4j` : vérifiable (README, guide), gardée.
skill: rien
