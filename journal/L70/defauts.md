# L70 : défauts relevés (aucun corrigé : lot de cadrage, code applicatif non modifié)

| Point | Fichier:ligne | Constat | Gravité |
|---|---|---|---|
| Décalage non borné | `backend/ontoforge/queries/builder.py:114` | `GuidedQuery.offset` accepte un entier négatif ; `to_sparql` écrit `OFFSET -1` (ligne 489), que `query_form` refuse ensuite (422 « SPARQL invalide »). `/query/build` renvoie donc un SPARQL invalide sans erreur. Le contrat `query-tree.schema.json` impose `minimum: 0`. | mineure |
| Logique dupliquée et divergente | `frontend/src/lib/vocabComplete.ts:34`, `backend/ontoforge/queries/search.py:288` | `osa` plafonné à 2 côté écran, 3 côté serveur ; listes de mots vides différentes (`vocabComplete.ts:29` contre `search.py::STOP` + `nl.STOP`). Suggestions et analyse peuvent ne pas comprendre les mêmes fautes. À unifier au portage du cœur. | mineure |
| Exemple codé en dur | `frontend/src/screens/queries/index.tsx:45` | La requête SPARQL libre par défaut cite `:Vehicle` (classe de l'exemple automaint) quel que soit le projet. À retirer du composant générique. | mineure |
| Validation des contrats sautée en CI | `backend/pyproject.toml` (extra `dev`) | `jsonschema` n'est pas déclarée : `test_l70_qgi.py` saute les validations de schéma si elle manque (présente ici en 4.26.0, transitive d'un outil local). Proposition dans D-L70-01. | moyenne |
| Positions de jetons | `backend/ontoforge/queries/search.py` (`Analysis.to_json`) | `start` / `end` sont des indices Python (points de code) ; le front les applique à une chaîne JavaScript (unités UTF-16) : décalage après un émoji ou un caractère hors plan de base. Sans effet visible aujourd'hui (surlignage), bloquant pour la comparaison avec un cœur TypeScript. | mineure |
| Notes sans code | `backend/ontoforge/queries/translate.py`, `search.py` (`MSG`) | Les notes sont des phrases (françaises, traduites par `localize`) sans identifiant stable : impossible à comparer entre deux implémentations. | info |
