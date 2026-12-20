# L78 : échanges

- 19/12, demande du chef (coordinateur) : lot OGS, étape 0 obligatoire, périmètre export + API / écran + cohérence + tests, import hors périmètre.
- 19/12, étape 0 : spec lisible (13 pages de la documentation, dépôt, licence Apache 2.0 vérifiée). Schéma JSON officiel illisible verbatim : pas de vendorisation, schéma maison. Décision de poursuivre : la structure est claire, les points incertains sont tous marqués et visibles dans l'export.
- 19/12, incident : `git stash` lancé par erreur dans le worktree a rouvert un stash d'une autre branche (L63) ; fichier de test restauré, stash intact (`git stash list` : 1 entrée, non modifiée par ce lot).
- 19/12, test `test_l40_02` en échec sur `main` indépendamment du lot (voir `defauts.md` 9).
- Questions pour Jerem : D-L78-01 (export) et D-L78-02 à 07 (propositions de cohérence), toutes « À CONFIRMER par Jerem ».
