# L90 : revue de sécurité (résumé publiable)

Verdict : **OK avec réserves**. Revue indépendante du 21/12/2026 par l'agent cybersécurité (code du produit non modifié).

Contrôles tenus : drapeau éteint par défaut sur toutes les routes et tous les chemins, approbation par empreinte (course, normalisation, import forgé), limite au projet, droits et CSRF des routes d'administration, annexe `.krk`, installation en roues seules, secrets, affichage du front. Constats ouverts : SEC-L90-01 (conditionnel : ne pas allumer le drapeau sans authentification avant correction), SEC-L90-02, SEC-L90-05 (moyens), SEC-L90-03, 04, 06 à 11 (faibles). Détail, scénarios et tests d'attaque dans le dossier non publié `journal/securite/revue-L90/`. Corrections à faire dans un lot dédié, relu par secu.
