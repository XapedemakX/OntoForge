# L69 : défauts relevés et écarts restants

| Point | Fichier:ligne | Constat | Gravité |
|---|---|---|---|
| Limite reprise de la barre | `frontend/src/screens/queries/Builder.tsx:497` | Une requête reprise de la barre a `limit: 200` (`search.LIVE_LIMIT`) ; la liste « Limite de lignes » ne propose pas 200 et affiche la première option (10) alors que 200 est appliqué. Antérieur à L69, non corrigé ici. | mineure |
| Note Curiosity non traduite | `backend/ontoforge/queries/translate.py:1753` | « calculer l'ensemble puis set.Contains(n.UID) » reste en français dans l'interface anglaise (texte de l'exception, hors table de `localize`). | mineure |
| Curiosity | `backend/ontoforge/queries/translate.py:1753` | Tout `FILTER` avec `EXISTS` (donc tout arbre non linéaire) n'est pas traduit en Query API : note `[curiosity]`, sortie partielle. Équivalence des trois cibles vérifiée seulement SPARQL ↔ Cypher (structure), Cypher non exécuté faute de moteur. | moyenne |
| VALUES | `backend/ontoforge/queries/builder.py` (`_Logic.expr`) | Les listes d'individus restent en `FILTER(?s IN (…))` (composable dans `\|\|`) plutôt qu'en `VALUES` : équivalent, choix documenté. | info |
| Sémantique « ET » | `backend/ontoforge/queries/builder.py` (`lower_logic`) | Groupe tout ET : deux critères sur le même attribut partagent la valeur (forme d'avant) ; avec OU ou NON, chaque critère est un `EXISTS` indépendant. Écart visible seulement sur un attribut multivalué (D-L69-01). | info |
| Phrase guidée → phrase libre | `frontend/src/screens/queries/Builder.tsx` (`Sentence`) | Non livré : seule la copie de la phrase lisible est proposée ; la barre ne relit pas toutes les formes (groupes, conditions liées). | info |
| Valeur sans rien de cherchable | `backend/ontoforge/queries/builder.py` (`_folded`) | Un critère texte replié qui ne contient que des symboles (« 😀 ») donne 422 « Rien de cherchable » : explicite, mais bloque la traduction tant que le critère reste. | mineure |
