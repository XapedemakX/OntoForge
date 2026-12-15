# qgi-server (facultatif)

Service de requêtage côté serveur. **Aujourd'hui, c'est l'implémentation Python d'OntoForge**, qui reste la référence et n'est ni copiée ni déplacée en L70 :

- `backend/ontoforge/queries/` : analyse de phrase (`search.py`), arbre et SPARQL (`builder.py`), traduction Cypher / Curiosity / GraphQL (`translate.py`), exécution en lecture seule (`endpoint.py`), bibliothèque (`saved.py`), assistant (`nl.py`) ;
- `backend/ontoforge/api/queries.py` : routes `/api/projects/{pid}/query/*` et `/queries/saved*`.

Ce dossier n'accueillera du code qu'après décision (D-L70-01) : soit un paquet Python séparé, soit un service Node qui réutilise `qgi-core`. Rôle quel que soit le choix : porter les secrets, exécuter en lecture seule avec bornes, traduire vers les cibles property graph.
