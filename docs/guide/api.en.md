# OntoForge REST API {#api-rest-d-ontoforge}

Prefix `/api`, JSON, errors `{"detail": "…"}` (messages in French). Full OpenAPI specification: `GET /openapi.json`. Interactive documentation: `/docs` (FastAPI, backend port 8000; behind nginx, only `/api` is proxied). Normative contract: `docs/CONTRACTS.md`.

The examples below are real responses (backend started with `ONTOFORGE_LLM_PROVIDER=mock`, `automaint` example, data in a temporary folder). Large fields are abbreviated (`…`, `{…}` = abbreviated object, `[…]` = abbreviated list). In the commands, `$P` is the project identifier and `$B` the base URL (`http://localhost:8000` in development; `http://localhost:8088` behind nginx).

## Conventions {#conventions}

- Target: `curiosity` or `neo4j` (`target` parameter, or path segment). On `analyze`, `queries/translate` and `queries/competency`, `target` is optional: the default is the project's target (`Project.target`). Any other value → `422 Cible inconnue « x » : attendu curiosity ou neo4j`.
- Errors: `404` project / example / finding not found, `422` invalid input (body, empty or unreadable file, unknown format), `413` file too large (assistant), `501` module missing (`module … pas encore disponible`), `502` / `503` assistant (invalid LLM response / not configured). Pydantic validation errors give `422` with `detail` (readable summary) and `errors` (detailed list).
- Finding identifiers: `<règle>:<IRI sujet>[:<suffixe>]`. A grouped decision is written `"<règle>:*"`.
- Absolute IRIs in all models.

## Route summary {#recapitulatif-des-routes}

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | health and version |
| GET | `/api/samples` | available examples |
| GET | `/api/projects` | list of projects (summaries) |
| POST | `/api/projects` | create a project (empty or from an example) |
| GET / PUT / DELETE | `/api/projects/{pid}` | read / replace / delete |
| POST | `/api/projects/{pid}/import` | import a file (ontology or shapes) |
| PUT | `/api/projects/{pid}/onto` | replace the `OntoModel` |
| PUT | `/api/projects/{pid}/shapes` | replace the `ShapesModel` |
| POST | `/api/projects/{pid}/dsl` | apply quick input |
| GET | `/api/projects/{pid}/export/ontology` | serialised ontology |
| GET | `/api/projects/{pid}/export/shapes` | serialised shapes |
| GET | `/api/projects/{pid}/conformance` | OWL 2 conformance |
| POST | `/api/projects/{pid}/shacl/generate` | generate shapes from the ontology |
| POST | `/api/projects/{pid}/shacl/validate` | validate a data file |
| POST | `/api/projects/{pid}/analyze` | analyse (target) |
| PUT | `/api/projects/{pid}/decisions/{target}` | save decisions |
| POST | `/api/projects/{pid}/decisions/{target}/accept-recommended` | accept the recommendations of the findings to decide (`?include_lost=true`: the lost ones too) |
| POST | `/api/projects/{pid}/decisions/{target}/branch` | decide a hierarchy branch (L47) |
| GET | `/api/projects/{pid}/justification/{target}` | justification file, HTML or Markdown (L47) |
| POST | `/api/import/schema/preview` · `/api/projects/{pid}/import/schema/preview` · `/api/projects/{pid}/import/schema/apply` | import an SQL, CSV or JSON Schema: preview, apply (L48) |
| GET | `/api/projects/{pid}/generate/{target}` | generated files |
| GET | `/api/projects/{pid}/generate/{target}/zip` | zip archive |
| POST | `/api/projects/{pid}/queries/translate` | translate SPARQL |
| GET | `/api/projects/{pid}/queries/competency` | competency questions |
| GET | `/api/assistant/status` | LLM provider status |
| POST | `/api/assistant/draft` | ontology draft |
| POST | `/api/assistant/shapes` | shapes proposal |
| POST | `/api/assistant/explain` | explanation of a finding |
| GET | `/api/projects/{pid}/generations` | generation history (iteration 2, §7) |
| GET / PUT | `/api/settings` | settings (public view, secrets never sent back) |
| POST / PUT / DELETE | `/api/settings/providers[/{id}]` | LLM providers |
| POST | `/api/settings/providers/{id}/test` · `/api/settings/sparql/test` | connection tests |
| GET / POST / PUT / DELETE | `/api/settings/endpoints[/{id}]` · `PUT /endpoints/active` · `POST /endpoints/{id}/test` | SPARQL endpoints |
| POST | `/api/assistant/chat` · `/api/assistant/upload` | conversation, file upload |
| POST | `/api/projects/{pid}/ops` · `/ops/undo` · `/ops/redo` · GET `/ops/history` | editor: operations |
| GET | `/api/projects/{pid}/graph` · `/api/icons` | canvas graph, icons |
| GET / POST / PUT / DELETE | `/api/projects/{pid}/perimeters[/{id}]` · `PUT /perimeters/active` · `GET /perimeters/{id}/preview` | perimeters |
| GET / POST | `/api/projects/{pid}/query/suggest` · `/query/build` · `/query/run` · `/query/values` · `/query/nl` | guided querying |
| GET / POST / PUT / DELETE | `/api/projects/{pid}/queries/saved[/{qid}]` · GET `/queries/competency/guided` | saved queries |
| GET / PUT | `/api/projects/{pid}/business-map?source=ontology\|target` | business map: read, save (L36) |
| POST | `/api/projects/{pid}/business-map/suggest-zones` · `/suggest-frames` · `/layout` | zone and frame suggestions, layout |
| GET / POST / DELETE | `/api/projects/{pid}/access`, `/access/members`, `/access/transfer` | project sharing: access, roles, transfer (L40) |
| POST / GET | `/api/projects/{pid}/presence` · `/activity` | account presence, activity log (L40) |
| GET / POST / DELETE | `/api/admin/accounts`, `/api/admin/audit` | account administration, administrators only (L42) |
| POST / PUT | `/api/auth/password` · `/api/auth/preferences` | change your password, pick your language (L42) |
| | | other routes: [Other routes](#autres-routes) |

## System {#systeme}


### `GET /api/health` {#get-api-health}

Backend health (used by the Docker healthcheck).

**Response 200**

```json
{
  "status": "ok",
  "version": "0.1.0"
}
```

### `GET /api/samples` {#get-api-samples}

Examples shipped in `samples/` (files `*-nondl.*` are ignored, D-037).

**Response 200**

```json
[
  {
    "name": "automaint",
    "title": "Automaint",
    "files": [
      "automaint-data.ttl",
      "automaint-shapes.ttl",
      "… 3 autres"
    ],
    "ontology": [
      "automaint.owl",
      "automaint.ttl"
    ],
    "shapes": [
      "automaint-shapes.ttl"
    ],
    "data": [
      "automaint-data.ttl"
    ]
  },
  {
    "name": "trap",
    "title": "Trap",
    "files": [
      "expected-findings.yaml",
      "trap-data.ttl",
      "… 3 autres"
    ],
    "ontology": [
      "trap.ttl"
    ],
    "shapes": [
      "trap-shapes.ttl"
    ],
    "data": [
      "trap-data.ttl"
    ]
  }
]
```

## Projects {#projets}


### `POST /api/projects` {#post-api-projects}

Creates a project. `name` is required. `sample` (`automaint` | `trap`) loads the initial ontology, shapes and decisions. Without `sample`, the project is empty. Response: the full `Project` (`onto`, `shapes`, `decisions`…).

**Request**

```bash
curl -X POST $B/api/projects -H "Content-Type: application/json" \
  -d '{"name":"Demo","sample":"automaint"}'
```

**Response 201**

```json
{
  "id": "demo-abb898",
  "name": "Demo",
  "description": "",
  "created_at": "2026-11-03T21:37:43+00:00",
  "updated_at": "2026-11-03T21:37:43+00:00",
  "target": "curiosity",
  "onto": {
    "meta": {
      "iri": "https://w3id.org/ontoforge/automaint",
      "labels": "{…}",
      "comments": "{…}",
      "annotations": "[…]",
      "deprecated": false,
      "…": "3 autres champs"
    },
    "classes": {
      "https://w3id.org/ontoforge/automaint#ElectricVehicle": "{…}",
      "https://w3id.org/ontoforge/automaint#Organization": "{…}",
      "https://w3id.org/ontoforge/automaint#Brand": "{…}",
      "https://w3id.org/ontoforge/automaint#MileageReading": "{…}",
      "https://w3id.org/ontoforge/automaint#RepairOrder": "{…}",
      "…": "19 autres champs"
    },
    "object_properties": {
      "https://w3id.org/ontoforge/automaint#installedIn": "{…}",
      "https://w3id.org/ontoforge/automaint#partOf": "{…}",
      "https://w3id.org/ontoforge/automaint#assignedTo": "{…}",
      "https://w3id.org/ontoforge/automaint#addresses": "{…}",
      "https://w3id.org/ontoforge/automaint#usesPart": "{…}",
      "…": "20 autres champs"
    },
    "datatype_properties": {
      "https://w3id.org/ontoforge/automaint#standardDurationMin": "{…}",
      "https://w3id.org/ontoforge/automaint#brandName": "{…}",
      "https://w3id.org/ontoforge/automaint#readingMileageKm": "{…}",
      "https://w3id.org/ontoforge/automaint#orderNumber": "{…}",
      "https://w3id.org/ontoforge/automaint#closedAt": "{…}",
      "…": "20 autres champs"
    },
    "annotation_properties": {
      "http://purl.org/dc/terms/created": "{…}",
      "http://www.w3.org/2004/02/skos/core#definition": "{…}",
      "http://purl.org/dc/terms/title": "{…}",
      "http://purl.org/dc/terms/description": "{…}"
    },
    "datatypes": {
      "https://w3id.org/ontoforge/automaint#ModelYear": "{…}"
    },
    "individuals": {
      "https://w3id.org/ontoforge/automaint#Hydrogen": "{…}",
      "https://w3id.org/ontoforge/automaint#Diesel": "{…}",
      "https://w3id.org/ontoforge/automaint#Electric": "{…}",
      "https://w3id.org/ontoforge/automaint#Petrol": "{…}"
    },
    "all_different": [],
    "…": "1 autres champs"
  },
  "shapes": {
    "shapes": {
      "https://w3id.org/ontoforge/automaint-shapes#BrandShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#DtcShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#GarageShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#MileageReadingShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#PartReferenceShape": "{…}",
      "…": "6 autres champs"
    },
    "property_shapes": {},
    "prefixes": {
      "sh": "http://www.w3.org/ns/shacl#",
      "skos": "http://www.w3.org/2004/02/skos/core#",
      "owl": "http://www.w3.org/2002/07/owl#",
      "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
      "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
      "…": "3 autres champs"
    },
    "warnings": []
  },
  "…": "3 autres champs"
}
```

### `GET /api/projects` {#get-api-projects}

Summaries (without the model contents).

**Response 200**

```json
[
  {
    "id": "demo-abb898",
    "name": "Demo",
    "description": "",
    "updated_at": "2026-11-03T21:37:43+00:00",
    "target": "curiosity",
    "stats": {
      "classes": 24,
      "object_properties": 25,
      "datatype_properties": 25,
      "individuals": 4,
      "shapes": 11
    }
  }
]
```

### `GET /api/projects/{pid}` {#get-api-projects-pid}

The full `Project`. `404` if the identifier is unknown:

**Response 200**

```json
{
  "id": "demo-abb898",
  "name": "Demo",
  "description": "",
  "created_at": "2026-11-03T21:37:43+00:00",
  "updated_at": "2026-11-03T21:37:43+00:00",
  "target": "curiosity",
  "onto": {
    "meta": {
      "iri": "https://w3id.org/ontoforge/automaint",
      "labels": "{…}",
      "comments": "{…}",
      "annotations": "[…]",
      "deprecated": false,
      "…": "3 autres champs"
    },
    "classes": {
      "https://w3id.org/ontoforge/automaint#ElectricVehicle": "{…}",
      "https://w3id.org/ontoforge/automaint#Organization": "{…}",
      "https://w3id.org/ontoforge/automaint#Brand": "{…}",
      "https://w3id.org/ontoforge/automaint#MileageReading": "{…}",
      "https://w3id.org/ontoforge/automaint#RepairOrder": "{…}",
      "…": "19 autres champs"
    },
    "object_properties": {
      "https://w3id.org/ontoforge/automaint#installedIn": "{…}",
      "https://w3id.org/ontoforge/automaint#partOf": "{…}",
      "https://w3id.org/ontoforge/automaint#assignedTo": "{…}",
      "https://w3id.org/ontoforge/automaint#addresses": "{…}",
      "https://w3id.org/ontoforge/automaint#usesPart": "{…}",
      "…": "20 autres champs"
    },
    "datatype_properties": {
      "https://w3id.org/ontoforge/automaint#standardDurationMin": "{…}",
      "https://w3id.org/ontoforge/automaint#brandName": "{…}",
      "https://w3id.org/ontoforge/automaint#readingMileageKm": "{…}",
      "https://w3id.org/ontoforge/automaint#orderNumber": "{…}",
      "https://w3id.org/ontoforge/automaint#closedAt": "{…}",
      "…": "20 autres champs"
    },
    "annotation_properties": {
      "http://purl.org/dc/terms/created": "{…}",
      "http://www.w3.org/2004/02/skos/core#definition": "{…}",
      "http://purl.org/dc/terms/title": "{…}",
      "http://purl.org/dc/terms/description": "{…}"
    },
    "datatypes": {
      "https://w3id.org/ontoforge/automaint#ModelYear": "{…}"
    },
    "individuals": {
      "https://w3id.org/ontoforge/automaint#Hydrogen": "{…}",
      "https://w3id.org/ontoforge/automaint#Diesel": "{…}",
      "https://w3id.org/ontoforge/automaint#Electric": "{…}",
      "https://w3id.org/ontoforge/automaint#Petrol": "{…}"
    },
    "all_different": [],
    "…": "1 autres champs"
  },
  "shapes": {
    "shapes": {
      "https://w3id.org/ontoforge/automaint-shapes#BrandShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#DtcShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#GarageShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#MileageReadingShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#PartReferenceShape": "{…}",
      "…": "6 autres champs"
    },
    "property_shapes": {},
    "prefixes": {
      "sh": "http://www.w3.org/ns/shacl#",
      "skos": "http://www.w3.org/2004/02/skos/core#",
      "owl": "http://www.w3.org/2002/07/owl#",
      "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
      "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
      "…": "3 autres champs"
    },
    "warnings": []
  },
  "…": "3 autres champs"
}
```

Error example:

```json
{
  "detail": "Projet « nope » introuvable"
}
```

### `PUT /api/projects/{pid}` {#put-api-projects-pid}

Replaces the project (body = `Project`, same fields as the `GET` response); `updated_at` is updated. Used to change the default target (`target`). Response: `Project`.

### `DELETE /api/projects/{pid}` {#delete-api-projects-pid}

Deletes the project folder and returns the deleted `Project`.

### `POST /api/projects/{pid}/import` {#post-api-projects-pid-import}

Multipart import: field `file` and `kind` = `ontology` | `shapes` | `auto` (detection by content). Ontology formats: Turtle, RDF/XML, JSON-LD, N-Triples, N3, TriG. `warnings` lists what the import could not structure.

**Request**

```bash
curl -X POST $B/api/projects/$P/import -F file=@samples/automaint/automaint.ttl -F kind=auto
```

**Response 200**

```json
{
  "kind": "ontology",
  "warnings": [
    "[format] : format détecté turtle, 578 triplets"
  ],
  "project": {
    "id": "demo-abb898",
    "name": "Demo",
    "description": "",
    "created_at": "2026-11-03T21:37:43+00:00",
    "updated_at": "2026-11-03T21:37:43+00:00",
    "target": "curiosity",
    "onto": {
      "meta": "{…}",
      "classes": "{…}",
      "object_properties": "{…}",
      "datatype_properties": "{…}",
      "annotation_properties": "{…}",
      "…": "4 autres champs"
    },
    "shapes": {
      "shapes": "{…}",
      "property_shapes": "{…}",
      "prefixes": "{…}",
      "warnings": "[…]"
    },
    "…": "3 autres champs"
  }
}
```

### `PUT /api/projects/{pid}/onto` and `PUT /api/projects/{pid}/shapes` {#put-api-projects-pid-onto-et-put-api-projects-pid-shapes}

Replace the `OntoModel` and the `ShapesModel` respectively (body = the model, see [`architecture.en.md`](architecture.en.md) §5). Response: `Project`. Used by the editing screens.

### `POST /api/projects/{pid}/dsl` {#post-api-projects-pid-dsl}

Applies quick input (one line = one axiom). `merge: true` merges with the existing ontology, `false` replaces it. Syntax errors do not raise an exception: they are returned per line and the rest is applied.

**Request**

```json
{"text": "Warehouse \"Entrepôt\"@fr\nStockItem < Part", "merge": true}
```

**Response 200**

```json
{
  "errors": [],
  "project": {
    "id": "demo-abb898",
    "name": "Demo",
    "description": "",
    "created_at": "2026-11-03T21:37:43+00:00",
    "updated_at": "2026-11-03T21:37:43+00:00",
    "target": "curiosity",
    "onto": {
      "meta": "{…}",
      "classes": "{…}",
      "object_properties": "{…}",
      "datatype_properties": "{…}",
      "annotation_properties": "{…}",
      "…": "4 autres champs"
    },
    "shapes": {
      "shapes": "{…}",
      "property_shapes": "{…}",
      "prefixes": "{…}",
      "warnings": "[…]"
    },
    "…": "3 autres champs"
  }
}
```

Line error example:

```json
{
  "errors": [
    {
      "line": 1,
      "message": "ligne non reconnue (voir l'aide du DSL)"
    }
  ]
}
```

### `GET /api/projects/{pid}/export/ontology?format=turtle` {#get-api-projects-pid-export-ontology-format-turtle}

Serialised ontology. `format`: `turtle` (default), `xml` (RDF/XML), `json-ld`, `nt`, `n3`. Plain-text response (`text/turtle`, `application/rdf+xml`, `application/ld+json`, `application/n-triples`, `text/n3`). Unknown format → `422`.

**Response 200**

```text
# OntoForge — export Turtle de <https://w3id.org/ontoforge/automaint>
@prefix am: <https://w3id.org/ontoforge/automaint#> .
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
…
```

### `GET /api/projects/{pid}/export/shapes?format=turtle` {#get-api-projects-pid-export-shapes-format-turtle}

The project's shapes in Turtle.

**Response 200**

```text
@prefix am: <https://w3id.org/ontoforge/automaint#> .
@prefix ams: <https://w3id.org/ontoforge/automaint-shapes#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

ams:BrandShape a sh:NodeShape ;
    sh:property [ sh:datatype xsd:string ;
            sh:minCount 1 ;
            sh:path am:brandName ] ;
…
```

### `GET /api/projects/{pid}/conformance` {#get-api-projects-pid-conformance}

`ConformanceReport`: `profiles` (DL, EL, QL, RL, RDFS), `profile_violations` (reasons per profile), `issues` (`level` = `error` | `warning` | `info`, `code` W01–W07 / BP01–BP28, `message`, `subject`, `spec_ref`), `completeness` (L49).

**Response 200**

```json
{
  "profiles": {
    "DL": true,
    "EL": false,
    "QL": false,
    "RL": false,
    "RDFS": false
  },
  "profile_violations": {
    "DL": [],
    "EL": [
      "Brand : cardinalité (exactement 1) dans SubClassOf (hors OWL 2 EL).",
      "MileageReading : cardinalité (exactement 1) dans SubClassOf (hors OWL …",
      "… 28 autres"
    ],
    "QL": [
      "Brand : cardinalité en position de super-classe dans SubClassOf (hors …",
      "MileageReading : cardinalité en position de super-classe dans SubClass…",
      "… 22 autres"
    ],
    "RL": [
      "ElectricVehicle : ObjectSomeValuesFrom en position de super-classe dan…",
      "Brand : cardinalité exactly 1 (seules max 0 et max 1 sont permises) da…",
      "… 19 autres"
    ],
    "RDFS": [
      "axiome anonyme : utilise owl:Restriction, construction OWL absente de …",
      "partOf : utilise owl:TransitiveProperty, construction OWL absente de R…",
      "… 12 autres"
    ]
  },
  "issues": [
    {
      "level": "warning",
      "code": "W07",
      "message": "Propriété objet hasMileageReading : label manquant en fr et en.",
      "subject": "https://w3id.org/ontoforge/automaint#hasMileageReading",
      "spec_ref": "Bonnes pratiques (rdfs:label)"
    }
  ],
  "reasoner": {
    "used": "owlrl",
    "consistent": true,
    "unsatisfiable": [],
    "notes": []
  }
}
```

### `POST /api/projects/{pid}/shacl/generate` {#post-api-projects-pid-shacl-generate}

Generates shapes from the ontology. `merge: true` keeps the existing shapes, `false` replaces them. `notes`: what is not equivalent. With `dry_run: true`, nothing is saved: the response is `{project, generated, notes, dry_run: true}` (`project` unchanged, `generated` = the shapes produced), used by the preview on the Shapes screen.

**Request**

```json
{"merge": true, "dry_run": false}
```

**Response 200**

```json
{
  "notes": [
    "[OWA] Les shapes valident les données explicites (monde clos) : un axi…",
    "[HÉRITAGE] sh:targetClass couvre les instances des sous-classes unique…",
    "… 189 autres"
  ],
  "project": {
    "id": "demo-ddcee2",
    "…": "Project complet"
  }
}
```

### `POST /api/projects/{pid}/shacl/validate` {#post-api-projects-pid-shacl-validate}

Validates an RDF file (multipart `file`) against the project's shapes, without inference (D-034). Empty file → `422`.

**Request**

```bash
curl -X POST $B/api/projects/$P/shacl/validate -F file=@samples/automaint/automaint-data.ttl
```

**Response 200**

```json
{
  "conforms": false,
  "results": [
    {
      "focus": "https://w3id.org/ontoforge/automaint#ro_no_garage",
      "path": "https://w3id.org/ontoforge/automaint#performedAt",
      "severity": "Violation",
      "constraint": "http://www.w3.org/ns/shacl#MinCountConstraintComponent",
      "message": "Less than 1 values on am:ro_no_garage->am:performedAt",
      "…": "2 autres champs"
    },
    {
      "focus": "https://w3id.org/ontoforge/automaint#tech_idle",
      "path": "https://w3id.org/ontoforge/automaint#worksAt",
      "severity": "Violation",
      "constraint": "http://www.w3.org/ns/shacl#MinCountConstraintComponent",
      "message": "Less than 1 values on am:tech_idle->am:worksAt",
      "…": "2 autres champs"
    },
    "… 2 autres"
  ],
  "inference": "none",
  "warnings": [],
  "text": "Validation Report\nConforms: False\nResults (4):\nConstraint Violation in…"
}
```

## Analysis and arbitration {#analyse-et-arbitrage}


### `POST /api/projects/{pid}/analyze?target=curiosity` {#post-api-projects-pid-analyze-target-curiosity}

Runs the engine on the project's ontology and shapes. The decisions saved for the target are applied. Response: `PGModel` (see [`architecture.en.md`](architecture.en.md) §5). On the automaint example: 18 node types, 24 relations, 83 validations, 159 findings ({'auto': 117, 'review': 41, 'lost': 1}).

**Response 200**

```json
{
  "target": "curiosity",
  "meta": {
    "name": "AutoMaint — ontologie de maintenance automobile",
    "iri": "https://w3id.org/ontoforge/automaint",
    "generated_at": null,
    "ontoforge_version": "0.1.0"
  },
  "node_types": {
    "Brand": {
      "name": "Brand",
      "labels": "[…]",
      "source": "[…]",
      "key": "[…]",
      "properties": "[…]",
      "…": "1 autres champs"
    }
  },
  "edge_types": [
    {
      "name": "Addresses",
      "from": "ServiceOperation",
      "to": "DiagnosticTroubleCode",
      "reverse": "AddressedBy",
      "source": "https://w3id.org/ontoforge/automaint#addresses",
      "…": "7 autres champs"
    }
  ],
  "validations": [
    {
      "id": "C08:https://w3id.org/ontoforge/automaint#FuelType#v1",
      "kind": "enum",
      "node_type": "FuelType",
      "edge_type": null,
      "property": null,
      "…": "4 autres champs"
    }
  ],
  "materializations": [
    {
      "id": "O06:https://w3id.org/ontoforge/automaint#partOf#m1",
      "kind": "transitiveClosure",
      "edge_type": "PartOfTransitive",
      "chain": "[…]",
      "parent": null,
      "…": "4 autres champs"
    }
  ],
  "findings": [
    {
      "id": "C07:https://w3id.org/ontoforge/automaint#ElectricVehicle",
      "rule": "C07",
      "severity": "auto",
      "title": "Disjonction de classes",
      "detail": "am:ElectricVehicle disjointe de am:CombustionVehicle. Garanti par construction (types de nœuds distincts ou di…",
      "…": "6 autres champs"
    }
  ],
  "decisions": {}
}
```

### `PUT /api/projects/{pid}/decisions/{target}` {#put-api-projects-pid-decisions-target}

Merges `{finding: option}` decisions into the project and returns the recomputed `PGModel`. A `null` value removes the decision. Grouped key `"<règle>:*"`: applied to all findings of the rule that have no individual decision. Unknown option for the target → ignored, finding `G02`.

**Request**

```json
{
  "C07:https://w3id.org/ontoforge/automaint#ElectricVehicle": "validation",
  "D13:*": "validation"
}
```

**Response 200**

```json
{
  "decisions": {
    "C07:https://w3id.org/ontoforge/automaint#ElectricVehicle": "validation",
    "D13:*": "validation"
  },
  "…": "PGModel recalculé"
}
```

### `POST /api/projects/{pid}/decisions/{target}/accept-recommended` {#post-api-projects-pid-decisions-target-accept-recommended}

Saves the recommended option of the findings to decide (`review`) as a decision. Lost findings (`lost`) stay for the human to decide, unless `?include_lost=true` ("all" mode). Response: `PGModel`. On automaint, `decisions` then contains only the `review` findings (+ the `lost` ones with `include_lost=true`).

**Response 200**

```json
{
  "target": "neo4j",
  "decisions": {
    "C02:https://w3id.org/ontoforge/automaint#Engine": "multi_label",
    "C02:https://w3id.org/ontoforge/automaint#Party": "multi_label",
    "C02:https://w3id.org/ontoforge/automaint#Vehicle": "multi_label"
  },
  "…": "PGModel"
}
```

## Generation {#generation}


### `GET /api/projects/{pid}/generate/{target}` {#get-api-projects-pid-generate-target}

**Write (L42).** This route records the generation history: it is reserved for the owner and editors (a reader gets 403 `read_only`), needs the `X-CSRF-Token` header with authentication, `If-Match` on a shared project (428 otherwise), and leaves a "generate" entry in the activity log.

The target's files + `schema.graphql` + `README-graphql.md` + `rapport-transposition.md`, taking the decisions into account. Response: `{files: {name: content}}` (sizes in bytes on automaint: `Connector.cs` 65516, `Edges.cs` 7479, `README-curiosity.md` 22903, `RegisterSchema.cs` 1973, `Schema.cs` 18624, `schema.graphql` 26451, `README-graphql.md` 3106, `rapport-transposition.md` 33721).

**Response 200**

```json
{
  "files": {
    "Connector.cs": "// <auto-generated>\n// Généré par OntoForge 0.1.0 — cible Cu…",
    "Edges.cs": "// <auto-generated>\n// Généré par OntoForge 0.1.0 — cible Cu…",
    "README-curiosity.md": "# Schéma Curiosity — AutoMaint — ontologie de maintenance au…",
    "…": "5 autres fichiers"
  }
}
```

For Neo4j: `README-neo4j.md`, `ingest.cypher`, `model.mmd`, `schema.cypher`, `validation.cypher`, `schema.graphql`, `README-graphql.md`, `rapport-transposition.md`.

**File language**: optional `?lang=fr|en` parameter (422 for any other value). Without it, the interface language (`settings.language.ui`). It sets the comments, headers, READMEs, the connector's run-time messages and the transposition report. Code (identifiers, node, edge and property names) and the ontology's labels or comments are never translated: they are data.

### `GET /api/projects/{pid}/generate/{target}/zip` {#get-api-projects-pid-generate-target-zip}

The same files as an archive (same `?lang=fr|en` parameter). Like `generate/{target}`, it is a write (L42): owner and editors only, CSRF token, `If-Match` on a shared project; a reader gets 403 `read_only`. Actual headers: `content-type: application/zip`, `content-disposition: attachment; filename="<pid>-neo4j.zip"`.

### `GET /api/projects/{pid}/generate/neo4j/ogs` {#get-api-projects-pid-generate-target-ogs}

[Neo4j Ontology Graph Specification](https://neo4j.com/docs/ontology-graph-spec/) 3.0.0 export (Apache 2.0, consulted on 19/12/2026; export only) (`neo4j` target only, 422 otherwise). Parameters: `format=yaml|json` (default `yaml`, 422 otherwise), `perimeter`, `lang=fr|en` (language of the warnings), `model_version` (the document's `version` field, at most 64 characters, default `1`). Response: `{format, filename, spec_version, content, warnings: [{code, kind: loss|approx|info, subject?, message, findings?}], stats: {nodes, relationships, constraints, indexes, bytes}}`. **Read-only** (open to readers): neither the project nor the generation history is written; `generate/{target}` and `generate/{target}/zip` are unchanged. 413 above 16 MiB. Deterministic output (no date); serialized with `yaml.safe_dump` or `json.dumps`, never by concatenation.

## Queries {#requetes}


### `POST /api/projects/{pid}/queries/translate?target=neo4j` {#post-api-projects-pid-queries-translate-target-neo4j}

Translates a SPARQL `SELECT` query into Cypher, Curiosity (Query API pseudo-C#, `À VÉRIFIER`) and GraphQL. `lossy: true` flags a loss. `notes` details each loss (`[perte]`, `[curiosity]`, `[graphql]`).

**Request**

```json
{
  "sparql": "PREFIX am: <https://w3id.org/ontoforge/automaint#>\nSELECT ?v ?vin WHERE { ?v a am:Vehicle ; am:vin ?vin } LIMIT 10"
}
```

**Response 200**

```json
{
  "sparql": "PREFIX am: <https://w3id.org/ontoforge/automaint#>\nSELECT ?v ?vin WHERE { ?v a am:Vehicle ; am:vin ?vin } LIMIT 10",
  "query_form": "select",
  "cypher": "MATCH (v)\nRETURN v.uri AS v, v.vin AS vin\nLIMIT 10",
  "curiosity": null,
  "graphql": null,
  "notes": [
    "[curiosity] Type du nœud de départ inconnu : StartAt impossible sans type.",
    "[graphql] Type de la racine ambigu : pas de requête GraphQL."
  ],
  "lossy": false,
  "supported": true,
  "…": "1 autres champs"
}
```

### `GET /api/projects/{pid}/queries/competency?target=neo4j` {#get-api-projects-pid-queries-competency-target-neo4j}

Competency questions deduced from the model, each with its translation.

**Response 200**

```json
[
  {
    "id": "CQ01",
    "question": "Quels sont les Vehicle et leur vin ?",
    "sparql": "SELECT ?x ?l WHERE { ?x a <https://w3id.org/ontoforge/automaint#Vehicle> ; <https://w3id.org/ontoforge/automaint#vin> ?l . } ORDER BY ?l LIM…",
    "cypher": "MATCH (x)\nRETURN x.uri AS x, x.vin AS l\nORDER BY l\nLIMIT 50",
    "curiosity": null,
    "lossy": false,
    "notes": [
      "[curiosity] Type du nœud de départ inconnu : StartAt impossible sans type.",
      "… 1 autres"
    ],
    "pattern": "list"
  },
  "… 8 autres"
]
```

## Assistant {#assistant}


### `GET /api/assistant/status` {#get-api-assistant-status}

Active provider.

**Response 200**

```json
{
  "provider": "mock",
  "model": "mock",
  "configured": true,
  "default_provider_id": "mock",
  "providers": [
    {
      "id": "mock",
      "name": "Mock (démonstration)",
      "kind": "mock",
      "model": "mock",
      "configured": true,
      "…": "1 autres champs"
    }
  ]
}
```

### `POST /api/assistant/draft` {#post-api-assistant-draft}

Ontology draft (`OntoModel`) from a text (`kind` = `text`), a CSV (`csv`) or a `CREATE TABLE` (`sql`). `base_iri` is optional. It changes no project: the front end applies the accepted elements through `PUT /onto`. Errors: `422` (empty text / kind), `413` (too long), `503` (not configured), `502` (invalid LLM JSON after a retry).

**Request**

```json
{"text": "Un client possède plusieurs véhicules", "kind": "text"}
```

**Response 200**

```json
{
  "proposal": {
    "meta": {
      "iri": "https://w3id.org/ontoforge/draft",
      "labels": "{…}",
      "comments": "{…}",
      "annotations": "[…]",
      "deprecated": false,
      "…": "3 autres champs"
    },
    "classes": {
      "https://w3id.org/ontoforge/draft#Vehicle": "{…}",
      "https://w3id.org/ontoforge/draft#Car": "{…}",
      "https://w3id.org/ontoforge/draft#Truck": "{…}",
      "https://w3id.org/ontoforge/draft#Person": "{…}",
      "https://w3id.org/ontoforge/draft#Owner": "{…}",
      "…": "3 autres champs"
    },
    "object_properties": {
      "https://w3id.org/ontoforge/draft#owns": "{…}",
      "https://w3id.org/ontoforge/draft#ownedBy": "{…}",
      "https://w3id.org/ontoforge/draft#concernsVehicle": "{…}",
      "https://w3id.org/ontoforge/draft#assignedTo": "{…}",
      "https://w3id.org/ontoforge/draft#usesPart": "{…}"
    },
    "datatype_properties": {
      "https://w3id.org/ontoforge/draft#vin": "{…}",
      "https://w3id.org/ontoforge/draft#mileage": "{…}",
      "https://w3id.org/ontoforge/draft#registrationDate": "{…}",
      "https://w3id.org/ontoforge/draft#name": "{…}",
      "https://w3id.org/ontoforge/draft#orderNumber": "{…}",
      "…": "3 autres champs"
    },
    "annotation_properties": {},
    "datatypes": {},
    "individuals": {},
    "all_different": [],
    "…": "1 autres champs"
  },
  "explanation": "Modèle minimal pour répondre à : quels véhicules, quels propriétaires,…",
  "warnings": [
    "Le rôle Owner/Technician en sous-classes impose une classification sta…",
    "… 1 autres"
  ]
}
```

### `POST /api/assistant/shapes` {#post-api-assistant-shapes}

Shapes proposed for a project (deterministic generation `generate_shapes` + LLM enrichment: patterns, ranges, enumerations).

**Request**

```json
{"project_id": "<pid>"}
```

**Response 200**

```json
{
  "proposal": {
    "shapes": {
      "https://w3id.org/ontoforge/automaint-shapes#BrandShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#DtcShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#GarageShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#MileageReadingShape": "{…}",
      "https://w3id.org/ontoforge/automaint-shapes#PartReferenceShape": "{…}",
      "…": "6 autres champs"
    },
    "property_shapes": {},
    "prefixes": {
      "sh": "http://www.w3.org/ns/shacl#",
      "skos": "http://www.w3.org/2004/02/skos/core#",
      "owl": "http://www.w3.org/2002/07/owl#",
      "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
      "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
      "…": "3 autres champs"
    },
    "warnings": [
      "[OWA] Les shapes valident les données explicites (monde clos) : un axi…",
      "… 191 autres"
    ]
  },
  "explanation": "Shapes générées depuis l'ontologie (domaines, portées, cardinalités, c…"
}
```

### `POST /api/assistant/explain` {#post-api-assistant-explain}

Natural-language explanation of a finding (deterministic fallback without an LLM). `404` if the finding does not exist.

**Request**

```json
{
  "project_id": "<pid>",
  "target": "curiosity",
  "finding_id": "C02:https://w3id.org/ontoforge/automaint#Engine"
}
```

**Response 200**

```json
{
  "text": "Constat C02 — Héritage simple\n\nCe que cela signifie : Hiérarchie de am:Engine : 2 sous-classe(s) à parent unique (am:ElectricMotor, am:InternalCombustionEngine) ; une décision pour toute la hiérarchie..\nÉlément concerné : https://w3id.org/ontoforge/automaint#Engine.\n\nOptions possibles :\n- Multi-labels\n- Aplatir sur la racine concrète (recommandée)\n- Type de nœud distinct\n\nPourquoi pour Curiosity : l'option « flatten_…"
}
```

The three `POST /api/assistant/*` routes also accept an optional `provider_id` field (the provider to use): an iteration 2 feature being delivered.

## Iteration 2: settings, assistant, editor, querying {#iteration-2-parametres-assistant-editeur-requetage}

Normative contracts: `docs/CONTRACTS.md` §4 (settings, assistant), §5 (editor), §6 (querying), §7 (generations). These routes are stabilised at the closure of L8, L9, L10, L15. Code: `api/settings.py`, `api/assistant.py`, `api/editing.py`, `api/queries.py`. The examples below are built from the contracts and the pydantic models (they were not replayed against a running backend: `httpx` is missing from the documentation writer's environment). Large fields are abbreviated.

### Settings: `/api/settings` {#parametres-api-settings}

| Method | Path | Notes |
|---|---|---|
| GET | `/api/settings` | public view of `Settings`; **creates `settings.json` on the first call** |
| PUT | `/api/settings` | subset; `llm_providers` merged by `id`, `language` / `defaults` field by field |
| POST | `/api/settings/providers` | 201; 409 if the `id` exists |
| PUT / DELETE | `/api/settings/providers/{id}` | DELETE: 200 `{deleted, default_provider_id}`; 409 for `mock`; the default falls back to `mock` |
| POST | `/api/settings/providers/{id}/test` | optional body `{api_key?, base_url?, model?}` (test without saving) → `{ok, latency_ms, model, message}` |
| POST | `/api/settings/sparql/test` | `{url?, auth?}` → `{ok, latency_ms, message}` (`ASK {}`) |
| GET / POST | `/api/settings/endpoints` | POST: 201; 409 id taken, 422 URL |
| PUT / DELETE | `/api/settings/endpoints/{id}` | secret: absent or `""` = unchanged, `null` = deleted |
| PUT | `/api/settings/endpoints/active` | `{id \| null}`; 404 if unknown |
| POST | `/api/settings/endpoints/{id}/test` | `{ok, latency_ms, message}` |

Secrets are never sent back: `has_key`, `key_last4`, `key_unreadable`, `auth.has_secret` / `has_secret`, `secret_unreadable`. In `PUT`, an absent or `""` key is unchanged, `null` deletes it, a string replaces it. `kind`: `anthropic | openai_compat | ollama | mock`.

```bash
curl -s -X POST $B/api/settings/providers -H 'content-type: application/json' \
  -d '{"name":"Claude","kind":"anthropic","model":"<modèle>","api_key":"sk-ant-…"}'
# 201 → {"id":"claude","name":"Claude","kind":"anthropic","model":"…","has_key":true,"key_last4":"…","configured":true,…}

curl -s -X POST $B/api/settings/endpoints -H 'content-type: application/json' \
  -d '{"id":"local","name":"Local","url":"http://localhost:3030/sparql","timeout_s":30}'
curl -s -X PUT $B/api/settings/endpoints/active -H 'content-type: application/json' -d '{"id":"local"}'
# → {"active_endpoint_id":"local"}
```

The old `sparql_endpoint` field is migrated to the `default` endpoint and is still accepted in `PUT` (mirror).

### Assistant (extension) {#assistant-extension}

`GET /api/assistant/status` also returns `default_provider_id` and `providers: [{id, name, kind, model, configured, default}]`. `draft`, `shapes` and `explain` accept `provider_id?` (unknown: 404; not configured: 503).

| Method | Path | Input | Output |
|---|---|---|---|
| POST | `/api/assistant/chat` | `{project_id, messages:[{role, content}], provider_id?, attachments?:[{name, kind: csv\|sql\|text\|markdown, content}]}` | `{reply, proposal: OntoModel \| null, warnings}` |
| POST | `/api/assistant/upload` | multipart `file` (2 MB max: 413 beyond; empty file: 422) | `{name, kind, preview:{lines (20), total_lines, truncated, columns?, tables?}, size, content}` |

Without `project_id`, the request is accepted only for `context: {screen: "settings", extra?: {section}}` (Krakie on the Settings screen, 422 otherwise). The reply is then `{reply, actions, warnings, proposal: null}` with the `settings_goto`, `settings_test` and `help` actions; no API key, password or token enters the context sent to the LLM or the reply (contract: `docs/CONTRACTS.md` §14).

`content` (decoded text) is returned so that the front end can put it back unchanged in `attachments`. Recognised extensions: `.csv`, `.tsv`, `.sql`, `.md`, `.markdown`, `.txt`; otherwise detection by content.

### Editor: operations, graph, perimeters {#editeur-operations-graphe-perimetres}

```bash
curl -s -X POST $B/api/projects/$P/ops -H 'content-type: application/json' -d '{
  "label": "Nouvelle classe",
  "ops": [{"op":"add_class","name":"Trailer","label":"Remorque","parent":"https://w3id.org/ontoforge/automaint#Vehicle"}]}'
# → {"ok":true,"project":{…},"applied":1,"errors":[],"warnings":[],"can_undo":true,"can_redo":false}
```

`POST /ops` is all or nothing: on error, HTTP 200 with `ok=false`, `errors: [{index, message}]` and the project unchanged (500 operations max per call). Messages follow the interface language. A subclass that would close a cycle is refused ("Subclass cycle: … would close the loop", with the path); `POST /dsl` does the same and returns the offending line. The list of operations and validation rules (absolute IRI, no cycle, simple properties, datatypes of the OWL 2 map…) is in CONTRACTS §5. `POST /ops/undo` and `/ops/redo` answer like `/ops` plus `label` (409 if the stack is empty). `GET /ops/history` gives `{undo, redo, limit: 200, can_undo, can_redo}`.

`GET /api/projects/{pid}/graph?perimeter=&lang=fr&include=datatypes,individuals` → `{nodes, edges, skipped}` (nodes `{id, label, kind, icon, position, abstract, deprecated, collapsed}`; edges `{id, source, target, kind, label, iri}`, `id = kind|iri|source|target`, stable sort). `GET /api/icons?q=` → `{icons:[{id:"fa-car", style, label:{fr,en}, keywords}], total}` (accent-insensitive search).

Perimeters: `GET|POST /perimeters`, `GET|PUT|DELETE /perimeters/{id}`, `GET /perimeters/{id}/preview` → `{counts, excluded:[{id, rule, title, detail}]}`, `PUT /perimeters/active` `{id|null}` (interface state). Unknown classes and properties: 422; identifier taken: 409; unknown perimeter: 404. `?perimeter=<id>` applies to `analyze`, `generate/{target}` and `generate/{target}/zip` (without the parameter, `all` or `none`: the full ontology; the active state is never applied implicitly).

### Guided querying {#requetage-guide}

```bash
curl -s "$B/api/projects/$P/query/suggest?class=https://w3id.org/ontoforge/automaint%23Vehicle"
# → {"class":…,"label":"Véhicule","ancestors":[…],"subclasses":[…],"outgoing":[…],"incoming":[…],"data_properties":[…]}

curl -s -X POST $B/api/projects/$P/query/nl -H 'content-type: application/json' \
  -d '{"question":"véhicules réparés par Camille"}'
# → {"guided":{…},"explanation":"…","confidence":0.72,"unmatched":["réparés"],"mode":"deterministic","provider":"mock","sparql":"…","cypher":"…","curiosity":"…","notes":[…],"lossy":true,"warnings":[]}

curl -s -X POST $B/api/projects/$P/query/run -H 'content-type: application/json' -d '{"guided":{…},"limit":100}'
# → {"columns":[…],"rows":[{"vehicle":{"type":"uri","value":"…"},…}],"truncated":false,"elapsed_ms":42,"sparql":"…","endpoint_id":"local","graph":{"nodes":[…],"edges":[…]}}
```

| Method | Path | Purpose / errors |
|---|---|---|
| GET | `/query/suggest?class=` | outgoing / incoming relations and data properties of a class (404 unknown class) |
| GET | `/query/suggest?property=&from=[&inverse=true]` | target classes of a property (404 unknown property) |
| GET | `/query/suggest` | possible root classes |
| POST | `/query/build` | `{guided, target?}` → `{sparql, cypher, curiosity, graphql, notes, lossy, supported, warnings}`; 422 invalid variable |
| POST | `/query/run` | `{guided \| sparql, endpoint_id?, limit}`: read-only (UPDATE → 403, syntax → 422), no active endpoint → 409, timeout → 504, endpoint error → 502; hard ceiling 5000 rows |
| GET | `/query/values?class=&property=&q=&endpoint_id=` | 20 values suggested from the endpoint |
| POST | `/query/nl` | `{question, provider_id?, lang?, target?}`; unknown provider 404, empty question 422; `mode`: `llm` or `deterministic` |
| GET / POST | `/queries/saved` | 201 `{id, name, description, guided, sparql, created_at, updated_at}` |
| GET / PUT / DELETE | `/queries/saved/{qid}` | - |
| GET | `/queries/competency/guided?target=` | competency questions with a guided version when one exists |

Without reasoning on the endpoint side, `a C` does not return the subclasses: use `subclasses: true`. Subproperties are not expanded in the generated query.

### Business map — `/api/projects/{pid}/business-map` {#carte-metier-api}

Normative contract: `docs/CONTRACTS.md` §13. Code: `backend/ontoforge/businessmap/`, `api/business_map.py`. `?source=ontology` (default) draws the ontology's classes and object properties; `?source=target` draws the node and edge types of the current target model; any other value: 422.

| Method | Path | Role |
|---|---|---|
| GET | `/business-map?source=` | full map: `nodes` (role, zone, count, position), `edges` (`link`: `inverse` or `symmetric`, `union`), `zones` (with rectangle, even when empty), `frames`, `scenarios`, `legend`, `meta` (including `skipped`: properties not drawn, and `n_union`). With no saved map: initial suggestion (`generated: true`), kept in memory without writing to the project |
| PUT | `/business-map?source=` | saves all or part of `{zones, roles, role_colors, faded, pinned, positions, frames, scenarios, title}` and returns the recomputed map; 422 on empty or duplicate ids, a type in two zones, an invalid role, an unknown style |
| POST | `/business-map/suggest-zones` | `{strategy: perimeters\|hierarchy\|namespace\|communities\|llm, apply=false}`: preview, or replace the zones with `apply: true` |
| POST | `/business-map/suggest-frames` | `{apply=false}`: types that share the same relationship to the same target |
| POST | `/business-map/layout` | `{iterations, seed, time_limit_s, apply=false}`: simulated annealing that keeps pinned positions |

The default roles are `main`, `component`, `hub`, `lookup`, `context`, `reference`, `document`, `settings`; a free role is accepted, and the former identifiers (`issue`, `key`, `classifier`…) are read as their current equivalent. The project carries an optional `business_maps` field (backward compatible).

### Generation history {#historique-des-generations}

`GET /api/projects/{pid}/generations` → list, most recent first: `{target, perimeter, at, files, findings_summary, project_updated_at}` (`findings_summary`: auto / review / lost counts and `pending`). Each `GET /generate/{target}` (not the zip) adds an entry (50 at most) to the side file `generations.json`, without touching `project.json`. A generation is "outdated" if `project_updated_at` is earlier than the project's last change. `GET /api/projects` also exposes `created_at` and `source_files`.

### Semantics of `chosen` and of decisions {#semantique-de-chosen-et-des-decisions}

`Finding.chosen` is the identifier of the option decided by the human (`None` = not decided). `Finding.recommended` is the option applied by default. `PGModel.decisions` also keeps the decisions whose finding has disappeared, so they can be replayed if it reappears (`mapping/decisions.py`, docstring).

### Sharing and collaboration — `/api/projects/{pid}/access` {#partage-api}

Available with authentication on (without it: an implicit "local" user owns everything, `sharing_available=false`, sharing writes answer 409 `auth_required_for_sharing`). An inaccessible project answers **404**, never 403; an insufficient role answers **403** (`read_only`, `owner_only`).

| Method | Path | Level | Purpose |
|---|---|---|---|
| GET | `/access` | read | `{owner, members:[{login, role}], role, me, sharing_available, admin, rev, last_actor, last_at}` |
| POST | `/access/members` | owner | `{login, role: reader\|editor}`: shares or changes the role. Unknown identifier or the project's owner: the same 422 `share_refused` answer; more than 10 attempts per minute: 429 |
| DELETE | `/access/members/{login}` | owner, or the member themselves | removes an access; a member can leave the project |
| POST | `/access/transfer` | owner | `{login}`: transfers ownership; the former owner becomes an editor |
| POST | `/presence` | read | heartbeat (every ~20 s) → `{present:[{user, role, me}], rev, last_actor, last_at, role, me}`; expires after 60 s |
| GET | `/activity?limit=100` | read | log `[{at, user, action, detail?}]`, most recent first (500 entries kept) |

`GET /api/projects` adds `owner`, `role` (`owner`, `editor`, `reader`), `shared` and `via_admin` to each summary. An administrator receives every project: `via_admin: true` marks other accounts' projects the administrator is not invited to (effective role `owner`).

**Version and conflicts.** Every successful project-route response carries `ETag: "<rev>"`; `rev` increases when `project.json` changes. A write sends `If-Match: "<rev>"`: if the version changed, **409** `{code: "conflict", current_rev, last_actor, last_at}` and nothing is written. Without `If-Match`, the write goes through on an unshared project; on a shared project it answers **428** `precondition_required`. `If-Match: *` turns the check off.

**Settings.** `PUT`, `POST` and `DELETE` under `/api/settings` (including the `/test` routes) answer 403 `admin_only` to accounts that are not administrators; `GET /api/settings` returns them a reduced view (provider name, type and model; endpoint names, without addresses).

### Accounts and administration — `/api/admin` {#administration-api}

Administrators only (403 `admin_only` for the others, 401 without a session). Without authentication: 409 `auth_required_for_accounts`. Configuration accounts answer 409 `managed_by_config` to any change except their password (reset, revert to the configuration). An action whose log entry cannot be written answers 500 `audit_write_failed`. A password with fewer than 10 characters is refused (422 `password_too_short`).

| Method | Path | Role |
|---|---|---|
| GET | `/accounts` | `{accounts:[{login, source: config\|interface, managed, admin, active, must_change, created_at, last_login, lang, projects, pw_override, cfg_changed}]}`; never a hash |
| POST | `/accounts` | `{login, password?, admin?}` → 201 `{account, provisional_password}`; without `password`, a provisional password is generated and returned ONCE (`null` otherwise); 409 `login_taken`, 422 `bad_login` |
| POST | `/accounts/{login}/reset-password` | `{password?}` → `{account, provisional_password}`; cuts the sessions, forces a change; on a configuration account, sets a mask (`pw_override`) |
| POST | `/accounts/{login}/revert-password` | configuration account: removes the mask, sessions cut; 409 `no_override` or `not_config_account` |
| POST | `/accounts/{login}/disable` · `/enable` | disables (sessions cut) or re-enables; 409 `last_admin` if it is the last active administrator |
| POST | `/accounts/{login}/admin` | `{admin: bool}`: promotes or demotes; 409 `last_admin` |
| DELETE | `/accounts/{login}?transfer_to=<login>` | deletes; if it owns projects, `transfer_to` (an existing active account) is required (409 `transfer_required`); → `{ok, projects_moved, transferred_to}` |
| GET | `/audit?limit=200` | administration log `[{at, actor, action, target, detail?}]`, most recent first; never a password |

Current account, for any signed-in account (routes under `/api/auth`, which check the session and the CSRF token themselves):

| Method | Path | Role |
|---|---|---|
| POST | `/auth/password` | `{current, new}`: changes your password (403 `bad_current_password`, 422 `password_too_short` or `password_unchanged`, 409 `password_changed_meanwhile`); any account, including configuration ones (the hash masks the configuration one); sign-in limiter plus 5 attempts per minute per account (429); returns the renewed session (new `csrf`) |
| PUT | `/auth/preferences` | `{lang: fr\|en}`: the account's language, stored on the server |

`GET /api/auth/session` adds `must_change`, `source` and `lang` (the account's language). While `must_change` is true, every other `/api` route answers 403 `password_change_required`.

### Code-based LLM providers — `/api/admin/llm-custom` (L90) {#fournisseurs-code-api}

Reserved to administrators (403 `admin_only`) and to the flag `ONTOFORGE_CUSTOM_LLM=1` (404 otherwise). On an instance without authentication, 404 as well unless the PC-mode guard is actually mounted with loopback listening (L94: the `ONTOFORGE_LOCAL_PC_PORT` variable alone is not enough) or `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1` is set (L93). `GET /api/features/custom-llm` → `{enabled}`, plus `blocked: "noauth"` in that case (any account). Manual: `docs/dev/22-fournisseur-llm-code.en.md`.

| Method | Path | Role |
|---|---|---|
| GET | `/templates` | templates `{templates:{echo, openai_compat, bedrock, lambda}, factory}` |
| POST | `/diagnostics` | `{code}` → `{diagnostics:[{severity, line, col, message}], sha256}`; compilation only, no execution |
| GET | `/projects/{project}` | `{providers:[admin view + usage], limits}`; the view holds the code, `sha256`, `fingerprint` (configuration fingerprint, L93), `code_lines`, `approved`, `approval` (`sha256`, `config`, `by`, `at`; never the signature), `env` and `env_present` (presence, never the value), `addresses` (L94: addresses of the code's strings and of the settings, `{url, host, ascii_host, non_ascii, line | setting}`) |
| POST | `/projects/{project}` | `{name, id?, model?, code, env?, extra?, shared?, timeout_s?}` → 201; never approved nor enabled at creation; 422 literal key, refused variable name (`ONTOFORGE_*`, `PIP_*`, `PYTHON*`, `*_PROXY`) or secret setting in `extra`, 413 code too long, 409 more than 10 providers |
| PUT | `/projects/{project}/{id}` | same fields; a changed code, variable, setting, model, timeout or scope voids the approval (L93); the name does not |
| DELETE | `/projects/{project}/{id}` | deletes |
| POST | `/projects/{project}/{id}/test` | optional body `{code?, model?, env?, extra?, timeout_s?}` (editor draft, executed); without `code`, the saved code only runs if approved → `{ok, executed, diagnostics, sample?, stream?, limits?, usage?, message, latency_ms}` |
| POST | `/projects/{project}/{id}/approve` | `{sha256, fingerprint}` (both required since L94: 422 without `fingerprint`): must equal the fingerprints of the saved code and configuration (409 otherwise, or if one changes during the approval); 422 if a diagnostic is in error (including deceptive code, L93) |
| POST | `/projects/{project}/{id}/revoke` | withdraws the approval |
| POST | `/projects/{project}/{id}/enable` | `{enabled: bool}`; 409 if not approved |
| GET | `/packages` | `{requirements, uploads:[{name, sha256, size, by, at}], installed:[{name, version}], last, busy, upload_max}` |
| POST | `/packages/install` | `{requirements: [..]}`: PyPI names with optional version (422 otherwise), wheels only; pip checks each file's hash when the index gives it; `last.files:[{name, version, file, sha256, hash_from_index}]`; 409 if an installation is running |
| POST | `/packages/upload` | multipart `file` (.whl only; 422 for a source archive) → `{name, sha256, size, ...}`; 413 beyond 50 MB |
| POST | `/packages/install-uploads` | `{names: [..]}`: offline installation of uploaded files (fingerprint checked again) |
| DELETE | `/packages/uploads/{name}` | removes an uploaded file |
| POST | `/packages/reset` | empties the installed packages |

Use: `GET /api/assistant/status?project_id=<pid>` adds to `providers` the project's code providers (`{id: "custom:<pid>:<id>", name, kind: "custom_code", model, configured, project, default: false}`) that the account may see; this `id` is passed as `provider_id` to the assistant and Krakie AI routes **of the same project** (request `project_id`, path `pid`; `POST /api/assistant/document/estimate` accepts `project_id` for this); elsewhere, or without a project, refused with "only serves in its own project". `.krk` export: entry `annex/llm-custom.json` for the project owner or an administrator only, without approval nor activation; import: warning `krk_llm_custom_pending`.

### Released versions and header — `/api/projects/{pid}/releases`, `/metadata` (L49) {#versions-publiees-api}

| Method | Path | Role |
|---|---|---|
| GET | `/releases` | `{releases:[{version, at, by, previous, proposed, level, counts, version_iri}]}`, newest first (reader) |
| GET | `/releases/preview` | diff with the last version: `{previous, current, proposed, level: major\|minor\|patch\|null, unchanged, counts, changes:[{level, change, collection, iri, field?, replaced_by?}], truncated, version_iri, note}`; `level: null` and `unchanged: true` when nothing changed since the last version ; `proposed` is then the next patch, the interface disables saving until a number is typed, and `POST /releases` is still accepted (reader) |
| GET | `/releases/{version}` | one version with `changes` and `note` (Markdown); 404 if unknown (reader) |
| POST | `/releases` | `{version?, note?}` → 201 `{release, project}`: sets `owl:versionInfo`, `owl:versionIRI`, `owl:priorVersion`, `dcterms:modified`; `release.downgraded: true` when the number is lower than the level of the changes (accepted, flagged in the note); 422 if the version is not SemVer or not greater than the previous one (editor). Undoable: `POST /ops/undo` on the `version <x>` entry also removes the version from `GET /releases` (it can be recorded again), `POST /ops/redo` puts it back |
| GET | `/metadata` | ontology header `{header, card, fields}` (reader); changes go through `POST /ops` (`set_annotations`, `set_version_iri`) |

New `POST /ops` operations: `set_deprecated {iri, value, replaced_by?}`, `set_annotations {iri, property, values, lang?}` (closed list of properties: SKOS, DCMI, `vs:term_status`, `owl:versionInfo`, `owl:priorVersion`), `set_version_iri {version_iri}`. `GET /conformance` adds `completeness` (score per entity and for the ontology) and findings BP08–BP16. Details: `docs/CONTRACTS.md` §19.

### Branch arbitration and justification file (L47) {#arbitrage-justification-api}

`PUT /decisions/{target}` still accepts `{finding: option}`. It also accepts `{decisions: {…}, reason?, reasons?: {finding: reason}, via?}`: the reason is one line, at most 280 characters (422 beyond that). The account and date of each decision are stored in `Project.decision_notes`.

`POST /decisions/{target}/branch` takes `{root, rule?, option?, reason?, overwrite?}` (editor) and returns `{model, applied, skipped}`. Without `option`, it applies the recommendation to every undecided finding of the branch, except lost findings. With `option`, `rule` is required (422 otherwise); a decision made by another account is replaced only with `overwrite: true`. 404 if the root has no inheritance finding.

`GET /projects/{pid}/justification/{target}?format=html|md&lang=fr|en` (readers included) returns the file as an attachment named `justification-<id>-<target>.<ext>`. The HTML is self-contained, has no script, and all text in it is escaped. Details: `docs/CONTRACTS.md` §20.

### Schema import — `/api/import/schema`, `/api/projects/{pid}/import/schema` (L48) {#import-schema-api}

Multipart form: `files[]`, `kind` (`auto|sql|csv|json-schema`), `options` (JSON), `base_iri` and, for apply, `expect_digest`. The preview outside a project is open to any signed-in account; preview and apply inside a project need write access. The preview returns classes, decisions, notices, ignored items and a `digest`. `apply` requires `expect_digest` (422 `missing_digest` otherwise) and answers 409 `stale_preview` if the project or files changed since the preview; the import can be undone with `POST /ops/undo`. Limits: 2 MB per file, 10 MB per request (413), 50 files, 400 tables. Details: `docs/CONTRACTS.md` §18.

### Data Therapy workshop — `/api/projects/{pid}/workshop` (L56 to L61) {#atelier-data-therapy-api}

Exact contracts: `docs/CONTRACTS.md` §21 (sessions, glossary, queue, stream), §22 (wall, hand-over to the model, Krakie), §22.1 (rule sheet, matrix, disagreements), §22.2 (tips, AI), §22.3 (agenda, pause, closing, snapshots, lifecycle, L60), §22.4 (participant requests, L61). Here is the route map; bodies and stable error codes (`scribe_required`, `ai_disabled`, `board_author_limit`…) are in the contracts. Content writes require the editor role **and** the scribe's pen (`X-Workshop-Seat` header); the `contribute` level (any member, reader included) applies to the wall, proposals, votes and links.

| Group | Routes (under `/api/projects/{pid}/workshop`) |
|---|---|
| Workshop, sessions, pen | `GET /`, `POST /sessions`, `PUT\|DELETE /sessions/{sid}`, `GET /sessions/{sid}/projection`, `POST\|DELETE /scribe`, `GET /events` (SSE stream or `poll=1`), `PUT /settings` (AI and AI-excluded levels: owner only, 403 `ai_owner_only`; classification levels: scribe), `GET /coverage` |
| Glossary, questions, open points | `POST /glossary`, `PUT\|DELETE /glossary/{id}`, `POST /glossary/{id}/promote`, `…/promote-candidate`, `…/disagreement`; `POST /questions`, `POST /open-points` (and `PUT\|DELETE …/{id}`) |
| Wall | `GET /board`, `GET /board/timeline`, `POST /board/notes`, `PUT\|DELETE /board/notes/{id}`, `…/accept`, `…/reject`, `…/to-item`, `POST /board/groups`, `…/to-term`, `POST /board/links`, `PUT\|DELETE /board/links/{id}`, `…/to-relation`, `POST /board/dots`, `DELETE /board/dots/{id}` |
| Rule sheet | `POST /rules`, `PUT\|DELETE /rules/{id}`, `POST /rules/validate`, `POST /rules/{id}/terms`, `DELETE /rules/{id}/terms/{term}`, `GET /rules/{id}/rulecard`, `GET /rules/rulecards`, `GET /rules/{id}/draft`, `GET /rules/drafts` |
| Source matrix | `POST /data-sources`, `PUT\|DELETE /data-sources/{id}`, `GET /data-sources/matrix` |
| Reported disagreements | `GET\|POST /disagreements`, `PUT\|DELETE /disagreements/{id}` |
| Participant proposals | `GET\|POST /inbox`, `POST /inbox/{id}/accept\|reject`, `DELETE /inbox/{id}` |
| Pause, closing, snapshots (L60) | `POST /sessions/{sid}/pause`, `…/resume`, `…/close`, `…/reopen` (editor and scribe's pen; 409 `session_bad_transition`); `GET\|POST /sessions/{sid}/snapshots`, `GET\|DELETE /sessions/{sid}/snapshots/{id}` |
| Lifecycle (L60) | `PUT\|DELETE /glossary/{id}/lifecycle` (session option; 409 `lifecycle_disabled`) |
| Participant requests (L61) | `GET\|POST /requests` (any member can create), `DELETE /requests/{id}` (author), `POST /requests/{id}/acknowledge\|done\|dismiss\|give-floor\|pause-session` (scribe) |
| Krakie | `POST /krakie/opinion`, `POST /krakie/tips`, `POST /krakie/tips/{id}/dismiss`, `POST /krakie/ai` (409 `ai_disabled` until AI is enabled for the project) |

Example: `curl -b cookies.txt -H "Content-Type: application/json" -H "X-Workshop-Seat: $SEAT" -d '{"session_id":"s-1","nature":"thing","text":"Order"}' http://localhost:8088/api/projects/atelier/workshop/board/notes` (an editor's sticky note goes to the wall; Krakie's goes to the tray).

### Project archive — `/api/projects/{pid}/export.krk`, `/api/projects/import-krk` (L59) {#archive-krk-api}

| Method | Path | Role |
|---|---|---|
| GET | `/projects/{pid}/export.krk?workshop=true&local_data=true` | `.krk` archive as an attachment (read access is enough; a reader gets what they see) |
| POST | `/projects/import-krk` | multipart: `file`, `workshop`, `local_data`; 201 `{project, warnings, source}`; always creates a new project |

Refusals carry `{detail, code}` (`krk_too_big`, `krk_ratio`, `krk_unknown_file`, `krk_checksum`, `krk_future_version`, `krk_invalid`, `krk_local_data`…), 429 `krk_rate` (10 per minute), 503 + `Retry-After` when the triplestore load slots are taken. Warnings: `krk_id_changed`, `krk_inference`, `krk_ai_reset` (the workshop AI restarts off). Example: `curl -OJ -b cookies.txt "http://localhost:8088/api/projects/atelier/export.krk"` then `curl -b cookies.txt -F file=@atelier.krk http://localhost:8088/api/projects/import-krk`. Detail, caps and whitelist: `docs/CONTRACTS.md` §23 and §23.1.

### Workshop exports — `/api/projects/{pid}/workshop/exports` (L59) {#exports-atelier-api}

Word (.docx) and PDF documents of the Data Therapy workshop. Read access for any member, like the other exports; none of these routes writes `project.json`. Response: an attachment (`Content-Disposition: attachment; filename="…"; filename*=UTF-8''…`, name limited to letters, digits, dot, dash and underscore), `X-Content-Type-Options: nosniff`. At most 12 exports per minute and per account (429).

| Method | Path | Purpose |
|---|---|---|
| GET | `/rules/{item_id}?format=docx\|pdf&lang=fr\|en` | one rule sheet (Rule Capture Sheet), marked “DRAFT” if incomplete; 404 unknown rule |
| GET | `/rules?format=…&lang=…` | all sheets: contents, then one sheet per page |
| GET | `/sessions/{sid}/report?format=…&lang=…&scope=session\|project` | Data Therapy report; 404 unknown session |
| GET | `/template` | project template: `{primary, accent, footer, language: auto\|fr\|en, use_logo, has_logo, defaults, limits}` (reader) |
| PUT | `/template` | partial update (`primary`, `accent` as `#RRGGBB`, `footer` 160 characters, `language`, `use_logo`); 422 otherwise (editor) |
| GET | `/template/logo` | the stored logo, as PNG; 404 without a logo |
| POST | `/template/logo` | multipart, `file` field: PNG, JPEG or SVG, 512 KB at most (413 beyond), 4000 pixels per side; 201 `{format, width, height, bytes, …}`; 422 if the content is refused (editor) |
| DELETE | `/template/logo` | removes the logo (editor) |

If renders are already running, 503 with `Retry-After: 5` (retry). No `lang`: the template language, otherwise the interface language. Example: `curl -OJ -b cookies.txt "http://localhost:8088/api/projects/workshop/workshop/exports/rules/r-1a2b3c4d?format=pdf&lang=en"`.

The logo is never kept as received: the format is read from the content (not from the name or the declared type), the image is decoded then re-encoded as a PNG (800 pixels at most, no metadata, no extra bytes); an SVG is rebuilt from a list of allowed elements (no script, style, image, `use`, `foreignObject`, external reference or entity) and rasterised once. Google Docs: no API, the .docx imports through File > Open > Upload.

## Other routes (L16 to L96) {#autres-routes}

Routes not detailed above. Full bodies and responses are in `/openapi.json` and `docs/CONTRACTS.md`.

### Sign-in, flags, instance configuration {#connexion-drapeaux}

| Method | Path | Role |
|---|---|---|
| POST | `/api/auth/login` · `/api/auth/logout` | open (`{username, password}`, 401 `bad_credentials`, 429 `rate_limited`) or close the session |
| GET | `/api/features/akinator` · `/api/features/krakie-unique` | `{enabled}`: guessing game (`ONTOFORGE_AKINATOR`) and single Krakie (`ONTOFORGE_KRAKIE_UNIQUE`), on by default, turned off by `0`, `false`, `no` or `off` |
| GET | `/api/admin/query-config` | admin: state of the instance query configuration (source, queries, endpoints without secrets, warnings) |
| POST | `/api/admin/query-config/reload` | admin: hot reload of that file |

### Project, archive, versions, reasoning {#projet-autres}

| Method | Path | Role |
|---|---|---|
| POST | `/api/projects/import-krk` | 201, creates a new project from a `.krk` archive (multipart `file`, `workshop`, `local_data`) |
| GET | `/api/projects/{pid}/export.krk` | project archive |
| PUT | `/api/projects/{pid}/mapping-options` | `{ascii_names?, name_lang?}` (L64) |
| POST | `/api/projects/{pid}/reason` | HermiT: `{reasoner: "hermit", timeout?}`; 501 without Java or owlready2 |
| GET | `/api/standards` | version reference (W3C, Neo4j, Curiosity.Library) |
| GET / PUT | `/api/projects/{pid}/versions` · GET `…/versions/check` | project target versions and gaps with the reference |
| GET | `/api/projects/{pid}/files` · `/files/{path}` | project files, as seen by the file editor |
| POST | `/api/projects/{pid}/files/validate` · `/files/diff` | `{path, content}`: diagnostics, preview of changes |
| PUT | `/api/projects/{pid}/files/{path}` | `{content, base_etag?, force?}`: apply; generated files are read-only (403) |
| GET | `/api/projects/{pid}/generate/{target}/ogs` | OGS export, see [Generation](#generation) |

### Assistant: shapes and documents {#assistant-documents}

| Method | Path | Role |
|---|---|---|
| POST | `/api/assistant/shapes/apply` | `{project_id, patches, label?}`: apply proposed shape fixes (undoable) |
| GET | `/api/assistant/document/demo?lang=` | demo document |
| POST | `/api/assistant/document/upload` | reads a `.txt`, `.md` or `.pdf` (native text); no network call |
| POST | `/api/assistant/document/estimate` | `{document, provider_id?, project_id?}`: number of calls and size sent; sends nothing |
| POST | `/api/assistant/document/draft` | `{project_id, document, provider_id?, confirm_hosted?}`: traceable draft; nothing is applied |

### Querying: search, individuals, predefined, local triplestore {#requetage-autres}

| Method | Path | Role |
|---|---|---|
| GET | `/api/projects/{pid}/query/options` | values known from the ontology, no endpoint (`local=true`: also the local triplestore) |
| GET | `/api/projects/{pid}/query/search/vocab` | autocomplete vocabulary (`glossary=true`: workshop terms) |
| POST | `/api/projects/{pid}/query/search/parse` · `/search/live` | `{text (300 characters max), lang?, endpoint_id? \| endpoint?, picks?, refresh_individuals?}`: parse only, or parse then read-only run (200 rows, 3 s; error in `run_error`) |
| GET / POST | `/api/projects/{pid}/query/individuals` | individuals of a class on demand (`class`, `q`, `limit` 1 to 50, L75) |
| POST | `/api/projects/{pid}/query/akinator/step` | guessing game: next question (404 when the flag is off) |
| POST | `/api/projects/{pid}/query/object` | details of an object: types, attributes, links; with `property`, the rest of a relation (L100) |
| POST | `/api/projects/{pid}/query/endpoint-test` | `ASK {}` on a temporary endpoint, not saved |
| GET | `/api/projects/{pid}/query/endpoints` | named endpoints of the instance configuration (no URL) |
| GET | `/api/projects/{pid}/query/predefined` | visible predefined queries (without the SPARQL) |
| POST | `/api/projects/{pid}/query/predefined/{qid}/run` | `{values?, endpoint?, limit?, lang?}`: run, parameters bound by the server |
| GET | `/api/projects/{pid}/query/qgi-config` | configuration of the QGI component in proxy mode |
| GET | `/api/projects/{pid}/store/stats` | local triplestore: content and limits |
| POST | `/api/projects/{pid}/store/load` | multipart `file?` or `sample?`, `inference?` (`none`, `rdfs`, `owlrl`, `both`) |
| DELETE | `/api/projects/{pid}/store` | empties the triplestore |
| POST | `/api/projects/{pid}/store/validate` | SHACL validation of individuals and data |

Since L96, `search/parse` understands negation before a relation followed by values ("sans", "pas", "non", "without", "not") and reads a word that is both a class and a value according to what the relation expects (`backend/ontoforge/queries/search.py`).

### Workshop: taking over items {#atelier-autres}

`POST /api/projects/{pid}/workshop/sessions/{sid}/attach-orphans` (scribe): attaches to the session the items with no origin session, all or `{ids}` (L63).
