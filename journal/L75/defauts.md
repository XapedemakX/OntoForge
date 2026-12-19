# L75 : défauts et limites relevés

| # | Fichier | Constat | Gravité | Suite |
|---|---|---|---|---|
| 1 | `qgi/packages/core/test/schema.test.ts` | Échec antérieur au lot (L74) : l'exemple `ontoforge-instance.automaint.yaml` était lu comme du JSON. Corrigé : les `.yaml` sont sautés dans la boucle des exemples. | faible (tests) | fait |
| 2 | `backend/ontoforge/queries/search.py` | Les individus ne guident que la valeur d'une relation (portée connue) et le mot qui suit un nom de classe (« brand Toyota »). Les valeurs de texte d'un attribut restent en regex. | limite voulue | lot suivant si Jerem le demande |
| 3 | `backend/ontoforge/queries/individuals_load.py` | Cache par instance serveur (mémoire) : deux instances ne partagent rien, une instance redémarrée recharge. | faible | voulu (destruction en fin de session) |
| 4 | idem | Un libellé absent du magasin n'est pas résolu : retour à la regex, sans note. | limite voulue | à confirmer (D-L75-01 point 3) |
| 5 | `frontend/src/screens/queries/SearchBar.tsx` | L'autocomplétion des individus demande au moins une lettre saisie après la relation. | faible | à confirmer |
| 6 | `backend/ontoforge/api/queries.py` (`_parse`) | `search/parse` et `search/live` chargent désormais des individus quand une source est envoyée (une requête de comptage et des pages, bornées, débit `heavy` inchangé). | à surveiller | revue sécurité |
| 7 | `qgi/packages/ui`, `qgi/packages/server` | Non touchés par le lot : l'interface du composant ne propose pas encore les individus. | limite | lot suivant |
| 8 | `backend/ontoforge/queries/endpoint.py` (`run_select`) | Lecture de réponse non bornée des endpoints enregistrés (S-19, défaut L74 n° 7) : le chargement d'individus en dépend pour un endpoint enregistré ; le plafond de lignes (`PAGE_ROWS`) et le délai de 10 s limitent l'effet, pas la taille d'une réponse hostile. | élevée (déjà ouverte) | reprendre la lecture bornée avant exposition publique |

## Relecture de sécurité du diff (16/12)

Libellés : jamais dans le SPARQL ; IRI validés avant `VALUES` ; termes de préfixe réduits à des alphanumériques ; classe validée par le vocabulaire (404 sinon). Cache : clé (compte, projet, source), empreinte de source sans secret dans la clé, détruit à la déconnexion et à la suppression de projet ; un endpoint devenu inaccessible n'est plus servi (l'exécuteur est reconstruit avant toute lecture du cache). Journaux sans libellé ni IRI d'individu. Aucun défaut nouveau bloquant.
