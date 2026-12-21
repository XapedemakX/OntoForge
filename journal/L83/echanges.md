# L83 : échanges (devfront)

## Pour devback (relecture croisée, docs QGI)

- `docs/qgi/ARCHITECTURE.md` (fr / en) : statut mis à jour, section « Composant web livré (L83) » ajoutée, lignes CodeMirror et cytoscape de « Librairies » rattachées à l'écran d'OntoForge (non embarqués dans `<qgi-view>`), D-L83-01 listée. Merci de vérifier que la section « Périmètre du composant » reste juste : l'éditeur SPARQL libre y figure, le composant en livre une version réduite (zone de texte).
- `qgi/contracts/adapters.md` : import d'exemple passé à `@qgi/ui`, paragraphe d'implémentation ajouté (jeu `auth` pris avec l'exécuteur ; endpoint `host` = jeu nommé par `provider`). Aucun champ de contrat changé, `contract_version` inchangé.
- Le test `backend/tests/test_l70_qgi.py::test_monorepo_skeleton_has_no_functional_code_and_no_license` autorise désormais `ui` (comme `core` en L72) ; la licence reste interdite.

## Relecteurs demandés (matrice de `docs/TEAM.md`)

Écran ou fonction d'interface + entrées utilisateur : mobile, scout (UX), secu (CSP, contenus hostiles, aucune requête externe), puis doc et humain sur `qgi/packages/ui/README*.md`, `docs/qgi/*`.
