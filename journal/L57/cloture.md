# L57 : clôture (29/11/2026)

**Livré.** Écrans de l'atelier métier, à partir des maquettes validées (`docs/explorations/atelier-metier/maquettes/`) et de l'API L56 : poste du BA (phases avec consignes, minuteur serveur, saisie réservée au scribe, glossaire, panneaux par phase pour cadrage, exemples et contre-exemples, règles, priorités, promotion « métier (technique) », couverture, propositions, points ouverts), vue projetée (carte, votes anonymes, propositions en attente, bandeau, lisible à distance), vue participant sur PC portable, restitution (export en L59). Direct avec repli et reprise sur coupure. Guide « Conduire un atelier métier » fr/en.

**Décisions de Jerem.** D-L57-01 (votes, propositions en attente, libellés), D-L57-02 et D-L57-03 (Krakie collègue virtuel, animateur en option, projeté en mode actif : réalisés en L58), D-L57-04 (réactions visibles de tous au choix du BA).

**Relectures.** scout KO it1 (consignes et panneaux par phase, lisibilité projetée, abréviation, captures) puis OK it2 ; devfront KO it1 (reprise sur échec de chargement, données périmées non signalées) puis OK it2 ; secu OK (quatre constats faibles corrigés). Documentaliste : `doc-ok.md`. Humaniseur : `humaniseur.md`.

**Vérification sur master.** Suite backend 1822 réussis ; `npm test` 43/43, build OK ; recettes l57_atelier (à deux navigateurs, 0,65 s du participant au BA), l40_partage et e2e_ui vertes.

**Reste.** L58 (tableau blanc à post-it, frise, Krakie collègue, désaccords ; maquettes validées, D-L58-01), L59 (export Word, PDF, Google Docs), L60, L61, accès sans compte, recette du direct sur Cloud Run (`--concurrency`).
