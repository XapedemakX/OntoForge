# L75 : échanges

## devback -> cybersécurité : demande de revue (16/12)

Périmètre : `backend/ontoforge/queries/individuals.py`, `individuals_load.py`, `api/queries.py` (`/query/individuals`, `_individual_source`, `picks`), `collab/routes.py`.

Points à examiner en priorité :

1. Injection par libellé ou IRI d'individu : les libellés n'entrent jamais dans le SPARQL ; seuls des IRI validés (`valid_iri`, 500 caractères, ni nœud vide, ni caractère interdit) y entrent, en `VALUES`. Les termes de préfixe passent par `accent_regex` (alphanumériques et séparateurs).
2. Mêmes contrôles que `/query/run` : exécuteur commun, lecture seule, bornes, débit `heavy`, endpoint nommé réservé à `free_sparql_allowed` (S-03).
3. Cache serveur : clé (compte, projet, source, classe), jamais partagé entre comptes ; source en ligne = empreinte sans secret ; détruit à la déconnexion et à la suppression du projet ; bornes 64 ensembles, 300 000 individus, 15 min.
4. Fuite : aucune URL ni secret dans la réponse ; journaux sans libellé ni IRI d'individu ; un lecteur ne charge que ce que son exécuteur lit.
5. Déni de service : seuil borné [100, 200 000], pages adaptatives, délai de 25 s, un verrou par clé.
