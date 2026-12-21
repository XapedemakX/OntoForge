# qgi-server (facultatif)

Service de requêtage côté serveur.

**État (20/12/2026) : aucun code ici.** Ce dossier ne contient que ce fichier et un `package.json`. **Aujourd'hui, c'est l'implémentation Python d'OntoForge**, qui reste la référence et n'est ni copiée ni déplacée :

- `backend/ontoforge/queries/` : analyse de phrase (`search.py`), arbre et SPARQL (`guided.py`, `builder.py`), vocabulaire (`vocabulary.py`), requêtes prédéfinies (`predefined.py`), configuration d'instance (`instance_config.py`), endpoints nommés (`named_endpoints.py`), individus à la demande (`individuals.py`, `individuals_load.py`), traduction Cypher / Curiosity / GraphQL (`translate.py`), exécution en lecture seule (`endpoint.py`), bibliothèque (`saved.py`), assistant (`nl.py`) ;
- `backend/ontoforge/api/queries.py` : routes `/api/projects/{pid}/query/*` et `/queries/saved*`, dont le proxy d'exécution décrit par `qgi/contracts/host-proxy.md` (L74) ;
- hors périmètre QGI pour l'instant : la Devinette (L77, `backend/ontoforge/queries/akinator.py`, `akinator_load.py`, `backend/ontoforge/api/akinator.py`), logique pure portable en TypeScript si Jerem décide de l'extraire (piste, non faite).

Ce dossier n'accueillera du code qu'après décision (D-L70-01) : soit un paquet Python séparé, soit un service Node qui réutilise `@qgi/core` (`EndpointRegistry`, `SparqlHttpExecutor`, plus la résolution DNS contrôlée que le cœur ne peut pas faire seul). Rôle quel que soit le choix : porter les secrets, exécuter en lecture seule avec bornes, traduire vers les cibles property graph. Avancement global : `docs/qgi/ARCHITECTURE.md`, section « État d'avancement ».
