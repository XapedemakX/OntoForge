# L90 : défauts relevés (hors périmètre, non corrigés)

| Fichier:ligne | Constat | Gravité |
|---|---|---|
| `backend/ontoforge/settings/store.py:220` (`slug_id`) | L'identifiant tiré du nom ne garde que l'ASCII : « Écho » donne `cho`. Touche aussi les fournisseurs de l'instance et les endpoints. CORRIGÉ au 2e passage : `slug_id` normalise en NFKD avant de filtrer (« Écho » donne `echo`) ; contournement de `api/llm_custom.py` retiré ; identifiants existants inchangés ; test `test_slug_id_keeps_accented_letters`. | faible |
| `backend/tests/test_l68_search_or.py::test_equals_is_anchored_and_folded` | Échoue sur la base du lot (8ae7be5) : attend `regex`, reçoit `equals` (changement L86). Corrigé par L88 ; RÉSOLU par la fusion de `main` (03263d6) dans la branche (suite verte). Sans lien avec L90. | faible |
