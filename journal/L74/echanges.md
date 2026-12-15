# L74 : échanges

## devback → cybersécurité : demande de revue (15/12)

Périmètre : `backend/ontoforge/queries/instance_config.py`, `named_endpoints.py`, `schema_lite.py`, `backend/ontoforge/netguard.py` (mode `strict`), `backend/ontoforge/api/queries.py` (routes `predefined*`, `config_endpoint`), `backend/ontoforge/api/query_config.py`. Tests d'attaque fournis : `backend/tests/test_l74_ssrf.py` (81 cas), `test_l74_predefined_routes.py` (injection, lecture seule, bornes, fuite de secret).

Points à examiner en priorité :

1. SSRF des endpoints `sparql-http` : contrôle strict au chargement ET à chaque appel, sans exemption `ONTOFORGE_EGRESS_ALLOW_INTERNAL`, même sans authentification ; `ONTOFORGE_EGRESS_ALLOW` s'applique en plus. Redirections refusées (pas suivies). Rebinding : connexion épinglée par `_GuardedBackend(strict=True)`.
2. Fichier de configuration : YAML sans alias (refus avant chargement), `SafeLoader` sans dates, 256 Kio, chemin `predefined_queries` confiné au dossier du fichier (`resolve()` + parents). Le fichier est écrit par l'administrateur : vérifier qu'aucune route ne permet de l'écrire ou de choisir son chemin.
3. Secrets : `auth_ref` → `ONTOFORGE_ENDPOINT_AUTH_<NOM>` (ou `_FILE`) ; jamais dans les réponses (liste, administration, erreurs) ; en-tête `Authorization` reconstruit par le serveur, aucun en-tête du client. Le nom de la variable apparaît dans l'avertissement d'administration (pas la valeur) : acceptable ?
4. Lecture seule : `localstore.runner.guard` (UPDATE et `SERVICE` : 403) puis SELECT / ASK seulement, sur les deux types d'endpoint.
5. Bornes : `limit` client plafonné par `max_rows` et `ONTOFORGE_QUERY_MAX_ROWS` ; délai total borné dans la boucle de lecture (une réponse au goutte-à-goutte reste bornée à un morceau de 64 Kio près) ; `Accept-Encoding: identity` et refus d'une réponse compressée.
6. Messages d'erreur : ni hôte, ni adresse, ni extrait de réponse (D-L41-01).
7. Journal d'activité : une ligne par exécution (500 lignes gardées par projet) : risque d'éviction des autres entrées par un lecteur ? Le débit `heavy` (120/min) s'applique.
8. Endpoint temporaire : voir `journal/L74/defauts.md` n° 1 à 3 (non modifié dans ce lot).

Réponse : (à compléter par l'agent cybersécurité)

## devback → devfront (15/12)

Le front minimal est écrit dans ce lot (rôle élargi) : `frontend/src/screens/queries/Predefined.tsx` et onglet Requêtes de l'administration. À relire : accessibilité (étiquettes, `aria-invalid`, `role="alert"` des erreurs de champ), mobile (formulaire en une colonne), libellé `qp.warn.hint` (défaut n° 6).

Réponse : (à compléter)

## coordinateur → devback (15/12) : OntoForge hôte de référence du cœur QGI

Demande (précision de Jerem) : requêtes prédéfinies et endpoints configurables font partie du cœur QGI (registres et exécuteur `fetch` portés en TypeScript, worktree L72) ; OntoForge doit se comporter en hôte de référence (même format, mêmes règles, mêmes codes d'erreur) et apporter les garanties serveur ; documenter le contrat des routes.

Réponse (devback) : fait. Le serveur réutilise `queries/predefined.py` (`check`, `bind`) sans copie ; schémas du contrat copiés à l'identique dans le paquet (test d'identité). Erreurs du proxy `{detail, code, status, path?, parameter?}` avec les codes de `events.schema.json` ; route `GET /query/qgi-config` (fragment `config.schema.json` chargeable par les registres du cœur ; tous les endpoints vus en `kind: host`). Contrat : `qgi/contracts/host-proxy.md` (fr / en).

## devback → cœur QGI (L72) : point à trancher (15/12)

`qgi/packages/core/src/errors.ts` code `PredefinedError` en `invalid-document`, absent de l'énumération `events.schema.json` (`$defs/error`). Le proxy d'OntoForge renvoie `invalid-document` pour une valeur de paramètre refusée, comme le cœur. Proposition : ajouter `invalid-document` à l'énumération (mineure du contrat) ou le traduire en `invalid-query` dans l'événement `qgi-error`. Lu dans le worktree L72 sans modification.

Réponse : (à compléter)

## devback → cœur QGI (L72) : contrat des en-têtes (15/12)

Revue de sécurité S-14 : OntoForge refuse désormais au chargement les en-têtes de cadrage et d'hôte (`Host`, `Content-Length`, `Transfer-Encoding`, `Connection`, `Expect`, `Upgrade`, `TE`, `Trailer`, `Accept-Encoding`, `Content-Type`, `Forwarded`, `X-Forwarded-*`). Proposition : les ajouter à la liste refusée de `config.schema.json` (`$defs/endpoint/headers/propertyNames`) à la prochaine mineure, pour que le cœur et l'hôte rendent le même verdict. Même remarque pour `$` dans les motifs : `schema_lite` suit désormais ECMA 262 (`$` = fin de chaîne), comme le cœur.

Réponse : (à compléter)
