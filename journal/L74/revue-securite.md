# L74 : revue de sécurité (résumé publiable)

Verdict : **KO** pour la fusion, à lever par deux points : (1) la règle d'accès `predefined_access` ne doit pas dépendre du nom de projet ; (2) décision écrite sur le SPARQL libre des endpoints nommés (D-L74-01).

Revue du 15/12/2026 par l'agent cybersécurité, tests d'attaque reproductibles dans `backend/tests/test_l74_secu_attack.py` (serveurs factices locaux, secrets factices, aucun appel extérieur). Contrôles tenus : SSRF (adresses, DNS, rebinding, redirections, liste blanche), lecture seule, liaison des paramètres, lecture du fichier de configuration, secrets, cloisonnement des projets, droits d'administration, XSS.

Six défauts mineurs ou moyens ont été corrigés dans un commit `fix(secu)` séparé, avec tests de non-régression. Les autres constats (concurrence par endpoint, longueur du SPARQL libre, journal d'activité, validations de configuration, endpoint temporaire) sont ouverts et suivis dans le dossier d'audit non publié `journal/securite/revue-L74-2026-12-15.md`.
