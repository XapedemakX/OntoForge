# Host execution proxy: reference HTTP contract (OntoForge, L74, contract 0.2.0, TO BE CONFIRMED) {#host-proxy}

The QGI core (`qgi/packages/core`) holds the predefined-query registry and the endpoint registry, and can bind parameters (`bind`) and check a document (`check`). In a browser it cannot guarantee: the SSRF check after DNS resolution, an endpoint's secret, read-only and bounds against a modified client. A host that exposes its endpoints to the component therefore does so through a server-side **execution proxy**; the component uses it through a "proxy" `Executor` (`qgi/contracts/adapters.md`, Executor section). OntoForge is the reference host: routes below, implementation `backend/ontoforge/api/queries.py`, `backend/ontoforge/queries/named_endpoints.py`, `backend/ontoforge/queries/instance_config.py`; tests `backend/tests/test_l74_predefined_routes.py`, `backend/tests/test_l74_ssrf.py`.

Route prefix in OntoForge: `/api/projects/{pid}` (the project provides the vocabulary and the rights). Another host may choose its prefix; bodies and codes are the contract.

## Server guarantees {#garanties}

| Guarantee | Rule |
|---|---|
| Whitelist | the endpoint is named by its `id`, never by a URL; unknown: 404 `not-configured` |
| Secrets | `auth_ref` resolved on the server (environment variable or secret manager); no URL, host, header or secret name in responses; no header accepted from the client |
| SSRF | `http` / `https` only, host in `endpoint_policy.allowed_hosts`, single DNS resolution, ALL addresses checked (private, loopback, link-local, cloud metadata, IPv6 and embedded IPv4, misleading numeric forms), connection to the checked address (rebinding), redirects refused; at load time AND on every call |
| Read-only | query parsed by the server; update and `SERVICE`: 403 `read-only`; SELECT and ASK run, CONSTRUCT and DESCRIBE: 422 `invalid-query` |
| Binding | predefined query: the server binds the values itself (`predefined.bind`, same algorithm as the core); it never runs SPARQL bound by the browser for a predefined query |
| Bounds | rows `min(limit, tree limit, endpoint max_rows, server cap)`, forced `LIMIT` (one extra row for `truncated`); timeout and response size capped; rate limited (429 `rate-limited`) |
| Messages | no host, address or remote response excerpt; 500 characters at most |

## Routes {#routes}

### Configuration fragment {#qgi-config}

`GET …/query/qgi-config` → object conforming to `config.schema.json`: `contract_version`, `read_only: true`, `endpoint_policy` (empty on the browser side), `endpoints` (each `kind: "host"`, `provider: "ontoforge"`, `labels`, `max_rows` and `timeout_s` already capped; neither `url` nor `auth_ref`), `default_endpoint`, `predefined_queries` (a `predefined-queries.schema.json` document reduced to the queries visible for this project and role). Keys are absent when nothing is configured. The core can load this fragment into its registries as is.

### List for the screen {#liste}

`GET …/query/predefined?lang=fr|en` → `{configured, queries: [{id, label, description, group, tags, order, kind: "tree"|"sparql", auto_run, endpoint, pinned_endpoint, parameters: [{name, type, label, description, required, default, datatype, constraints}]}], endpoints: [{id, label, labels, kind}], default_endpoint, limits: {rows, timeout_s}, admin?: {warnings}}`. Labels already picked in the language; `constraints.choices` of a vocabulary value computed by the host (100 at most). No SPARQL.

`GET …/query/endpoints?lang=` → `{configured, endpoints: [{id, label, labels, kind}], default_endpoint}`.

### Running a predefined query {#run-predefined}

`POST …/query/predefined/{id}/run`

```json
{ "values": { "brand": "toyota" }, "endpoint": "project-store", "limit": 100 }
```

`values`: name → text, number, boolean or `null` (10 at most, 2,000 characters per value; absent = default value); optional `endpoint` (refused if it differs from the endpoint the query is tied to); `limit` from 1 to 5,000. 200 response:

```json
{ "columns": ["model", "model_modelName"], "rows": [{"model": {"type": "uri", "value": "…"}, "model_modelName": {"type": "literal", "value": "…"}}],
  "truncated": false, "elapsed_ms": 12, "boolean": null, "sparql": "PREFIX …", "graph": {"nodes": [], "edges": []},
  "endpoint_id": "project-store", "predefined_id": "models_by_brand" }
```

### Running SPARQL or a tree {#run}

`POST …/query/run` with `{"sparql": "…"}` OR `{"guided": <query-tree>}`, `"config_endpoint": "<id>"`, `"limit": n`. Same response (without `predefined_id`). The server revalidates read-only and bounds: this is the component's proxy `Executor` for free search, the guided sentence and free SPARQL.

## Errors {#erreurs}

Body: `{"detail": "<localised message>", "code": "<QGI code>", "status": <HTTP>}`, plus `path` (JSON pointer, RFC 6901) and `parameter` for a refused value; `Retry-After` header for 503. Codes: those of `events.schema.json` (`$defs/error`), plus the core's `invalid-document` (`PredefinedError`).

| HTTP | `code` | Case |
|---|---|---|
| 404 | `not-configured` | predefined query unknown or not visible for this project or role; unknown endpoint |
| 422 | `not-configured` | endpoint other than the one the query is tied to |
| 422 | `invalid-document` | parameter value refused (`path`: `/parameters/<i>`, `parameter`: name); unknown parameter (`path`: `/parameters`) |
| 422 | `invalid-query` | unreadable SPARQL, invalid tree, CONSTRUCT or DESCRIBE, `config_endpoint` combined with `endpoint` |
| 403 | `not-configured` | free query (SPARQL or tree) refused on this endpoint: closed by default when it has an `auth_ref`, opened by the host (`endpoint_access`); the text is never forwarded |
| 403 | `read-only` | SPARQL update or `SERVICE` |
| 403 | `unreachable` | address refused by the SSRF protection (no address detail) |
| 429 | `rate-limited` | rate exceeded (host limiter body, `Retry-After`) |
| 502 | `unreachable` | endpoint unreachable, HTTP error response, authentication refused, redirect, unreadable response |
| 502 | `too-large` | response above the size cap |
| 503 | `unreachable` | local executor busy, or too many simultaneous calls to the same endpoint (`Retry-After`) |
| 504 | `timeout` | timeout |

TO BE CONFIRMED with the core work package: `invalid-document` is not in the `events.schema.json` enumeration; either add it to the contract, or map it to `invalid-query` in the `qgi-error` event.

## Administration {#administration}

Outside the component: `GET /api/admin/query-config` (status, warnings `{file, line, path, message}`) and `POST /api/admin/query-config/reload` (hot reload), administrators only.
