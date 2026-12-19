# L75 : revue de sécurité (résumé publiable)

Verdict : **OK** pour la fusion (après le commit `fix(secu)` de cette revue). Aucun blocant propre au lot.

Revue du 16/12/2026 par l'agent cybersécurité, tests d'attaque reproductibles dans `backend/tests/test_l75_secu_attack.py` (serveurs factices locaux, secrets factices, aucun appel extérieur) et comparaison du cœur TypeScript à la référence Python (`qgi/tools/secu_l75_ts.mjs`). Contrôles tenus : injection par les IRI et libellés d'individus et par les mots tapés, classes hors vocabulaire, choix forgés, cloisonnement des comptes et des projets dans le cache, droits (projet, rôle, endpoint nommé), CSRF et Origin, appels sortants, secrets et journaux, affichage côté navigateur. Les points S-02 et S-03 de la revue L74 sont fermés et tenus par le lot.

Corrigés dans un commit `fix(secu)`, avec tests de non-régression : borne en taille du cache d'individus, rejet des caractères Unicode invalides ou trompeurs dans les libellés et IRI venant d'un endpoint, réponses d'endpoint de forme inattendue, signature du cache lors d'un changement de réglage de la source.

Restent ouverts (suivis dans le dossier d'audit non publié `journal/securite/`) : lecture de réponse non bornée des endpoints temporaires et enregistrés (S-19, avant toute exposition publique), coût des analyses de phrase qui chargent des individus (décision sur le débit et le nombre de recherches par appel), plafond de concurrence par source, durée de vie du cache.
