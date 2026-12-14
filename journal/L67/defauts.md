# L67 : défauts relevés

| Fichier | Constat | Gravité |
|---|---|---|
| `frontend/src/screens/queries/queries.css` (L65) | La barre L65 réutilisait la classe `.qsearch` du choix de classe de la phrase guidée : le champ de la phrase guidée prenait l'allure de la barre (cause de la confusion de Jerem). Corrigé en L67 (`.qfind`). | majeure (corrigée) |
| `frontend/src/screens/queries/SearchBar.tsx` (L65) | Classes de jetons nues (`step`, `class`…) heurtant des styles globaux : « fabriqués » s'affichait en bloc pleine largeur. Corrigé en L67 (`qs-r-*`, `qs-u-*`). | mineure (corrigée) |
| `backend/ontoforge/queries/search.py` | « who made the models » : la racine est déduite du domaine de la relation puis la classe citée est rattachée, le résultat est vide sur la démo. Forme passive inversée non traitée. | mineure (ouverte) |
| Exécution ad hoc hors pytest | `python3 /tmp/script.py` importe `ontoforge` du dépôt principal et non du worktree (chemin d'import) : lancer avec `PYTHONPATH=.` depuis `backend/` du worktree. | info |
