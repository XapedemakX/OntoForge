# Proxy d'exécution de l'hôte : contrat HTTP de référence (OntoForge, L74, contrat 0.2.0, À CONFIRMER) {#host-proxy}

Le cœur QGI (`qgi/packages/core`) tient le registre des requêtes prédéfinies, le registre des endpoints et sait lier des paramètres (`bind`) et contrôler un document (`check`). Dans un navigateur, il ne peut pas garantir : le contrôle SSRF après résolution DNS, le secret d'un endpoint, la lecture seule et les bornes face à un client modifié. Un hôte qui expose ses endpoints au composant le fait donc par un **proxy d'exécution** côté serveur ; le composant l'utilise par un `Executor` « proxy » (`qgi/contracts/adapters.md`, section Executor). OntoForge est l'hôte de référence : routes ci-dessous, implémentation `backend/ontoforge/api/queries.py`, `backend/ontoforge/queries/named_endpoints.py`, `backend/ontoforge/queries/instance_config.py` ; tests `backend/tests/test_l74_predefined_routes.py`, `backend/tests/test_l74_ssrf.py`.

Préfixe des routes chez OntoForge : `/api/projects/{pid}` (le projet fournit le vocabulaire et les droits). Un autre hôte peut choisir son préfixe ; les corps et les codes sont le contrat.

## Garanties du serveur {#garanties}

| Garantie | Règle |
|---|---|
| Liste blanche | l'endpoint est désigné par son `id`, jamais par une URL ; inconnu : 404 `not-configured` |
| Secrets | `auth_ref` résolu côté serveur (variable d'environnement ou gestionnaire de secrets) ; ni URL, ni hôte, ni en-tête, ni nom de secret dans les réponses ; aucun en-tête accepté du client |
| SSRF | `http` / `https` seulement, hôte dans `endpoint_policy.allowed_hosts`, résolution DNS unique, TOUTES les adresses contrôlées (privées, bouclage, lien-local, métadonnées cloud, IPv6 et IPv4 encapsulées, écritures numériques détournées), connexion sur l'adresse contrôlée (rebinding), redirections refusées ; au chargement ET à chaque appel |
| Lecture seule | requête analysée par le serveur ; mise à jour et `SERVICE` : 403 `read-only` ; SELECT et ASK exécutées, CONSTRUCT et DESCRIBE : 422 `invalid-query` |
| Liaison | requête prédéfinie : le serveur relie lui-même les valeurs (`predefined.bind`, même algorithme que le cœur) ; il n'exécute jamais un SPARQL lié par le navigateur pour une requête prédéfinie |
| Bornes | lignes `min(limit, limite de l'arbre, max_rows de l'endpoint, plafond serveur)`, `LIMIT` forcé (une ligne de plus pour `truncated`) ; délai et taille de réponse plafonnés ; débit limité (429 `rate-limited`) |
| Messages | sans hôte, adresse ni extrait de réponse distante ; 500 caractères au plus |

## Routes {#routes}

### Fragment de configuration {#qgi-config}

`GET …/query/qgi-config` → objet conforme à `config.schema.json` : `contract_version`, `read_only: true`, `endpoint_policy` (vide côté navigateur), `endpoints` (chacun `kind: "host"`, `provider: "ontoforge"`, `labels`, `max_rows` et `timeout_s` déjà plafonnés ; ni `url` ni `auth_ref`), `default_endpoint`, `predefined_queries` (document `predefined-queries.schema.json` réduit aux requêtes visibles pour ce projet et ce rôle). Clés absentes quand rien n'est configuré. Le cœur peut charger ce fragment dans ses registres tel quel.

### Liste pour l'écran {#liste}

`GET …/query/predefined?lang=fr|en` → `{configured, queries: [{id, label, description, group, tags, order, kind: "tree"|"sparql", auto_run, endpoint, pinned_endpoint, parameters: [{name, type, label, description, required, default, datatype, constraints}]}], endpoints: [{id, label, labels, kind}], default_endpoint, limits: {rows, timeout_s}, admin?: {warnings}}`. Libellés déjà choisis dans la langue ; `constraints.choices` d'une valeur du vocabulaire calculées par l'hôte (100 au plus). Pas de SPARQL.

`GET …/query/endpoints?lang=` → `{configured, endpoints: [{id, label, labels, kind}], default_endpoint}`.

### Exécution d'une requête prédéfinie {#run-predefined}

`POST …/query/predefined/{id}/run`

```json
{ "values": { "brand": "toyota" }, "endpoint": "project-store", "limit": 100 }
```

`values` : nom → texte, nombre, booléen ou `null` (10 au plus, 2 000 caractères par valeur ; absent = valeur par défaut) ; `endpoint` facultatif (refusé s'il diffère de l'endpoint imposé par la requête) ; `limit` de 1 à 5 000. Réponse 200 :

```json
{ "columns": ["model", "model_modelName"], "rows": [{"model": {"type": "uri", "value": "…"}, "model_modelName": {"type": "literal", "value": "…"}}],
  "truncated": false, "elapsed_ms": 12, "boolean": null, "sparql": "PREFIX …", "graph": {"nodes": [], "edges": []},
  "endpoint_id": "project-store", "predefined_id": "models_by_brand" }
```

### Exécution d'un SPARQL ou d'un arbre {#run}

`POST …/query/run` avec `{"sparql": "…"}` OU `{"guided": <arbre query-tree>}`, `"config_endpoint": "<id>"`, `"limit": n`. Même réponse (sans `predefined_id`). Le serveur revalide lecture seule et bornes : c'est l'`Executor` proxy du composant pour la recherche libre, la phrase guidée et le SPARQL libre.

## Erreurs {#erreurs}

Corps : `{"detail": "<message localisé>", "code": "<code QGI>", "status": <HTTP>}`, plus `path` (pointeur JSON, RFC 6901) et `parameter` pour une valeur refusée ; en-tête `Retry-After` pour 503. Codes : ceux de `events.schema.json` (`$defs/error`), plus `invalid-document` du cœur (`PredefinedError`).

| HTTP | `code` | Cas |
|---|---|---|
| 404 | `not-configured` | requête prédéfinie inconnue ou invisible pour ce projet ou ce rôle ; endpoint inconnu |
| 422 | `not-configured` | endpoint différent de celui imposé par la requête |
| 422 | `invalid-document` | valeur de paramètre refusée (`path` : `/parameters/<i>`, `parameter` : nom) ; paramètre inconnu (`path` : `/parameters`) |
| 422 | `invalid-query` | SPARQL illisible, arbre invalide, CONSTRUCT ou DESCRIBE, `config_endpoint` combiné à `endpoint` |
| 403 | `not-configured` | requête libre (SPARQL ou arbre) refusée sur cet endpoint : fermée par défaut s'il porte un `auth_ref`, ouverte par l'hôte (`endpoint_access`) ; le texte n'est jamais transmis |
| 403 | `read-only` | mise à jour SPARQL ou `SERVICE` |
| 403 | `unreachable` | adresse refusée par la protection SSRF (aucun détail d'adresse) |
| 429 | `rate-limited` | débit dépassé (corps du limiteur de l'hôte, `Retry-After`) |
| 502 | `unreachable` | endpoint injoignable, réponse HTTP d'erreur, authentification refusée, redirection, réponse illisible |
| 502 | `too-large` | réponse au-delà du plafond de taille |
| 503 | `unreachable` | exécuteur local occupé, ou trop d'appels simultanés vers le même endpoint (`Retry-After`) |
| 504 | `timeout` | délai dépassé |

À CONFIRMER avec le lot du cœur : `invalid-document` n'est pas dans l'énumération de `events.schema.json` ; soit l'ajouter au contrat, soit le traduire en `invalid-query` dans l'événement `qgi-error`.

## Administration {#administration}

Hors composant : `GET /api/admin/query-config` (état, avertissements `{file, line, path, message}`) et `POST /api/admin/query-config/reload` (rechargement à chaud), administrateurs seulement.
