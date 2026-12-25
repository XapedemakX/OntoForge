# API REST d'OntoForge {#api-rest-d-ontoforge}

Préfixe `/api`, JSON, erreurs `{"detail": "…"}` (messages en français). Spécification OpenAPI complète : `GET /openapi.json` ; documentation interactive : `/docs` (FastAPI, port du backend 8000 ; derrière nginx, seul `/api` est proxifié). Contrat normatif : `docs/CONTRACTS.md`.

Les exemples ci-dessous sont des réponses réelles (backend lancé avec `ONTOFORGE_LLM_PROVIDER=mock`, exemple `automaint`, données dans un dossier temporaire). Les champs volumineux sont abrégés (`…`, `{…}` = objet abrégé, `[…]` = liste abrégée). Dans les commandes, `$P` est l'identifiant du projet et `$B` l'URL de base (`http://localhost:8000` en développement ; `http://localhost:8088` derrière nginx).

## Conventions {#conventions}

- Cible : `curiosity` ou `neo4j` (paramètre `target`, ou segment de chemin). Sur `analyze`, `queries/translate` et `queries/competency`, `target` est facultatif : défaut = cible du projet (`Project.target`). Toute autre valeur → `422 Cible inconnue « x » : attendu curiosity ou neo4j`.
- Erreurs : `404` projet / exemple / constat introuvable, `422` entrée invalide (corps, fichier vide ou illisible, format inconnu), `413` fichier trop volumineux (assistant), `501` module absent (`module … pas encore disponible`), `502` / `503` assistant (réponse LLM invalide / non configuré). Les erreurs de validation pydantic donnent `422` avec `detail` (résumé lisible) et `errors` (liste détaillée).
- Identifiants de constat : `<règle>:<IRI sujet>[:<suffixe>]` ; une décision groupée s'écrit `"<règle>:*"`.
- IRIs absolues dans tous les modèles.

## Récapitulatif des routes {#recapitulatif-des-routes}

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/health` | santé et version |
| GET | `/api/samples` | exemples disponibles |
| GET | `/api/projects` | liste des projets (résumés) |
| POST | `/api/projects` | créer un projet (vide ou depuis un exemple) |
| GET / PUT / DELETE | `/api/projects/{pid}` | lire / remplacer / supprimer |
| POST | `/api/projects/{pid}/import` | importer un fichier (ontologie ou shapes) |
| PUT | `/api/projects/{pid}/onto` | remplacer l'`OntoModel` |
| PUT | `/api/projects/{pid}/shapes` | remplacer le `ShapesModel` |
| POST | `/api/projects/{pid}/dsl` | appliquer la saisie rapide |
| GET | `/api/projects/{pid}/export/ontology` | ontologie sérialisée |
| GET | `/api/projects/{pid}/export/shapes` | shapes sérialisées |
| GET | `/api/projects/{pid}/conformance` | conformité OWL 2 |
| POST | `/api/projects/{pid}/shacl/generate` | générer des shapes depuis l'ontologie |
| POST | `/api/projects/{pid}/shacl/validate` | valider un fichier de données |
| POST | `/api/projects/{pid}/analyze` | analyser (cible) |
| PUT | `/api/projects/{pid}/decisions/{target}` | enregistrer des décisions |
| POST | `/api/projects/{pid}/decisions/{target}/accept-recommended` | accepter les recommandations des constats à arbitrer (`?include_lost=true` : aussi les perdus) |
| POST | `/api/projects/{pid}/decisions/{target}/branch` | décider une branche de hiérarchie (L47) |
| GET | `/api/projects/{pid}/justification/{target}` | dossier de justification, HTML ou Markdown (L47) |
| POST | `/api/import/schema/preview` · `/api/projects/{pid}/import/schema/preview` · `/api/projects/{pid}/import/schema/apply` | importer un schéma SQL, CSV ou JSON Schema : aperçu, application (L48) |
| GET | `/api/projects/{pid}/generate/{target}` | fichiers générés |
| GET | `/api/projects/{pid}/generate/{target}/zip` | archive zip |
| POST | `/api/projects/{pid}/queries/translate` | traduire du SPARQL |
| GET | `/api/projects/{pid}/queries/competency` | questions de compétence |
| GET | `/api/assistant/status` | état du fournisseur LLM |
| POST | `/api/assistant/draft` | brouillon d'ontologie |
| POST | `/api/assistant/shapes` | proposition de shapes |
| POST | `/api/assistant/explain` | explication d'un constat |
| GET | `/api/projects/{pid}/generations` | historique des générations (itération 2, §7) |
| GET / PUT | `/api/settings` | paramètres (vue publique, secrets jamais renvoyés) |
| POST / PUT / DELETE | `/api/settings/providers[/{id}]` | fournisseurs LLM |
| POST | `/api/settings/providers/{id}/test` · `/api/settings/sparql/test` | tests de connexion |
| GET / POST / PUT / DELETE | `/api/settings/endpoints[/{id}]` · `PUT /endpoints/active` · `POST /endpoints/{id}/test` | endpoints SPARQL |
| POST | `/api/assistant/chat` · `/api/assistant/upload` | conversation, dépôt de fichier |
| POST | `/api/projects/{pid}/ops` · `/ops/undo` · `/ops/redo` · GET `/ops/history` | éditeur : opérations |
| GET | `/api/projects/{pid}/graph` · `/api/icons` | graphe du canvas, icônes |
| GET / POST / PUT / DELETE | `/api/projects/{pid}/perimeters[/{id}]` · `PUT /perimeters/active` · `GET /perimeters/{id}/preview` | périmètres |
| GET / POST | `/api/projects/{pid}/query/suggest` · `/query/build` · `/query/run` · `/query/values` · `/query/nl` | requêtage guidé |
| GET / POST / PUT / DELETE | `/api/projects/{pid}/queries/saved[/{qid}]` · GET `/queries/competency/guided` | requêtes sauvegardées |
| GET / PUT | `/api/projects/{pid}/business-map?source=ontology\|target` | carte métier : lecture, enregistrement (L36) |
| POST | `/api/projects/{pid}/business-map/suggest-zones` · `/suggest-frames` · `/layout` | propositions de zones et de cadres, mise en page |
| GET / POST / DELETE | `/api/projects/{pid}/access`, `/access/members`, `/access/transfer` | partage d'un projet : accès, rôles, transfert (L40) |
| POST / GET | `/api/projects/{pid}/presence` · `/activity` | présence des comptes, journal d'activité (L40) |
| GET / POST / DELETE | `/api/admin/accounts`, `/api/admin/audit` | administration des comptes, administrateurs seulement (L42) |
| POST / PUT | `/api/auth/password` · `/api/auth/preferences` | changer son mot de passe, choisir sa langue (L42) |
| | | autres routes : [Autres routes](#autres-routes) |

## Système {#systeme}


### `GET /api/health` {#get-api-health}

Santé du backend (utilisée par le healthcheck Docker).

**Réponse 200**

```json
{
  "status": "ok",
  "version": "0.1.0"
}
```

### `GET /api/samples` {#get-api-samples}

Exemples livrés dans `samples/` (les fichiers `*-nondl.*` sont ignorés, D-037).

**Réponse 200**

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

## Projets {#projets}


### `POST /api/projects` {#post-api-projects}

Crée un projet. `name` obligatoire ; `sample` (`automaint` | `trap`) charge ontologie, shapes et décisions initiales ; sans `sample`, projet vide. Réponse : `Project` complet (`onto`, `shapes`, `decisions`…).

**Requête**

```bash
curl -X POST $B/api/projects -H "Content-Type: application/json" \
  -d '{"name":"Demo","sample":"automaint"}'
```

**Réponse 201**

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

Résumés (sans le contenu des modèles).

**Réponse 200**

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

Le `Project` complet. `404` si l'identifiant est inconnu :

**Réponse 200**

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

Exemple d'erreur :

```json
{
  "detail": "Projet « nope » introuvable"
}
```

### `PUT /api/projects/{pid}` {#put-api-projects-pid}

Remplace le projet (corps = `Project`, mêmes champs que la réponse de `GET`) ; `updated_at` est mis à jour. Sert au changement de cible par défaut (`target`). Réponse : `Project`.

### `DELETE /api/projects/{pid}` {#delete-api-projects-pid}

Supprime le dossier du projet ; renvoie le `Project` supprimé.

### `POST /api/projects/{pid}/import` {#post-api-projects-pid-import}

Import multipart : champ `file` et `kind` = `ontology` | `shapes` | `auto` (détection par contenu). Formats d'ontologie : Turtle, RDF/XML, JSON-LD, N-Triples, N3, TriG ; `warnings` liste ce que l'import n'a pas pu structurer.

**Requête**

```bash
curl -X POST $B/api/projects/$P/import -F file=@samples/automaint/automaint.ttl -F kind=auto
```

**Réponse 200**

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

### `PUT /api/projects/{pid}/onto` et `PUT /api/projects/{pid}/shapes` {#put-api-projects-pid-onto-et-put-api-projects-pid-shapes}

Remplacent respectivement l'`OntoModel` et le `ShapesModel` (corps = le modèle, cf. [`architecture.md`](architecture.md) §5). Réponse : `Project`. Utilisés par les écrans d'édition.

### `POST /api/projects/{pid}/dsl` {#post-api-projects-pid-dsl}

Applique la saisie rapide (une ligne = un axiome). `merge: true` fusionne avec l'ontologie existante, `false` la remplace. Les erreurs de syntaxe ne lèvent pas d'exception : elles sont renvoyées par ligne, le reste est appliqué.

**Requête**

```json
{"text": "Warehouse \"Entrepôt\"@fr\nStockItem < Part", "merge": true}
```

**Réponse 200**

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

Exemple d'erreur de ligne :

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

Ontologie sérialisée. `format` : `turtle` (défaut), `xml` (RDF/XML), `json-ld`, `nt`, `n3`. Réponse en texte (`text/turtle`, `application/rdf+xml`, `application/ld+json`, `application/n-triples`, `text/n3`). Format inconnu → `422`.

**Réponse 200**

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

Shapes du projet en Turtle.

**Réponse 200**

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

`ConformanceReport` : `profiles` (DL, EL, QL, RL, RDFS), `profile_violations` (raisons par profil), `issues` (`level` = `error` | `warning` | `info`, `code` W01–W07 / BP01–BP28, `message`, `subject`, `spec_ref`), `completeness` (L49).

**Réponse 200**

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

Génère des shapes depuis l'ontologie. `merge: true` conserve les shapes existantes, `false` les remplace. `notes` : ce qui n'est pas équivalent. Avec `dry_run: true`, rien n'est enregistré : la réponse est `{project, generated, notes, dry_run: true}` (`project` inchangé, `generated` = shapes produites), utilisé par l'aperçu de l'écran Shapes.

**Requête**

```json
{"merge": true, "dry_run": false}
```

**Réponse 200**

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

Valide un fichier RDF (multipart `file`) contre les shapes du projet, sans inférence (D-034). Fichier vide → `422`.

**Requête**

```bash
curl -X POST $B/api/projects/$P/shacl/validate -F file=@samples/automaint/automaint-data.ttl
```

**Réponse 200**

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

## Analyse et arbitrage {#analyse-et-arbitrage}


### `POST /api/projects/{pid}/analyze?target=curiosity` {#post-api-projects-pid-analyze-target-curiosity}

Lance le moteur sur l'ontologie et les shapes du projet ; les décisions enregistrées pour la cible sont appliquées. Réponse : `PGModel` (voir [`architecture.md`](architecture.md) §5). Sur l'exemple automaint : 18 types de nœuds, 24 relations, 83 validations, 159 constats ({'auto': 117, 'review': 41, 'lost': 1}).

**Réponse 200**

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

Fusionne des décisions `{constat: option}` dans le projet et renvoie le `PGModel` recalculé. Une valeur `null` retire la décision. Clé groupée `"<règle>:*"` : appliquée à tous les constats de la règle sans décision individuelle. Option inconnue pour la cible → ignorée, constat `G02`.

**Requête**

```json
{
  "C07:https://w3id.org/ontoforge/automaint#ElectricVehicle": "validation",
  "D13:*": "validation"
}
```

**Réponse 200**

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

Enregistre l'option recommandée des constats à arbitrer (`review`) comme décision. Les constats perdus (`lost`) restent à arbitrer par l'humain, sauf si `?include_lost=true` (mode « tout »). Réponse : `PGModel` ; sur automaint, `decisions` ne contient plus que les constats `review` (+ les `lost` avec `include_lost=true`).

**Réponse 200**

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

## Génération {#generation}


### `GET /api/projects/{pid}/generate/{target}` {#get-api-projects-pid-generate-target}

**Écriture (L42).** Cette route enregistre l'historique des générations : elle est réservée au propriétaire et aux éditeurs (un lecteur reçoit 403 `read_only`), exige le jeton `X-CSRF-Token` avec l'authentification, `If-Match` sur un projet partagé (428 sinon), et laisse une entrée « generate » dans le journal d'activité.

Fichiers de la cible + `schema.graphql` + `README-graphql.md` + `rapport-transposition.md`, en tenant compte des décisions. Réponse : `{files: {nom: contenu}}` (tailles en octets sur automaint : `Connector.cs` 65516, `Edges.cs` 7479, `README-curiosity.md` 22903, `RegisterSchema.cs` 1973, `Schema.cs` 18624, `schema.graphql` 26451, `README-graphql.md` 3106, `rapport-transposition.md` 33721).

**Réponse 200**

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

Pour Neo4j : `README-neo4j.md`, `ingest.cypher`, `model.mmd`, `schema.cypher`, `validation.cypher`, `schema.graphql`, `README-graphql.md`, `rapport-transposition.md`.

**Langue des fichiers** : paramètre optionnel `?lang=fr|en` (422 si autre valeur). Sans lui, la langue de l'interface (`settings.language.ui`). Elle règle les commentaires, en-têtes, README, messages d'exécution du connecteur et le rapport de transposition. Le code (identifiants, noms de types, d'arêtes et de propriétés) et les libellés ou commentaires de l'ontologie ne sont jamais traduits : ce sont des données.

### `GET /api/projects/{pid}/generate/{target}/zip` {#get-api-projects-pid-generate-target-zip}

Les mêmes fichiers en archive (même paramètre `?lang=fr|en`). Comme `generate/{target}`, c'est une écriture (L42) : propriétaire et éditeur seulement, jeton CSRF, `If-Match` sur un projet partagé ; un lecteur reçoit 403 `read_only`. En-têtes réels : `content-type: application/zip`, `content-disposition: attachment; filename="<pid>-neo4j.zip"`.

### `GET /api/projects/{pid}/generate/neo4j/ogs` {#get-api-projects-pid-generate-target-ogs}

Export [Neo4j Ontology Graph Specification](https://neo4j.com/docs/ontology-graph-spec/) 3.0.0 (Apache 2.0, consultée le 19/12/2026 ; export seulement) (cible `neo4j` seulement, 422 sinon). Paramètres : `format=yaml|json` (défaut `yaml`, 422 sinon), `perimeter`, `lang=fr|en` (langue des avertissements), `model_version` (champ `version` du document, 64 caractères au plus, défaut `1`). Réponse : `{format, filename, spec_version, content, warnings: [{code, kind: loss|approx|info, subject?, message, findings?}], stats: {nodes, relationships, constraints, indexes, bytes}}`. **Lecture seule** (accessible au lecteur) : ni projet ni historique de génération écrits ; `generate/{target}` et `generate/{target}/zip` ne changent pas. 413 au-delà de 16 Mio. Sortie déterministe (aucune date) ; sérialisation par `yaml.safe_dump` ou `json.dumps`, jamais par concaténation.

## Requêtes {#requetes}


### `POST /api/projects/{pid}/queries/translate?target=neo4j` {#post-api-projects-pid-queries-translate-target-neo4j}

Traduit une requête SPARQL `SELECT` en Cypher, Curiosity (pseudo-C# de la Query API, `À VÉRIFIER`) et GraphQL. `lossy: true` signale une perte ; `notes` détaille chaque perte (`[perte]`, `[curiosity]`, `[graphql]`).

**Requête**

```json
{
  "sparql": "PREFIX am: <https://w3id.org/ontoforge/automaint#>\nSELECT ?v ?vin WHERE { ?v a am:Vehicle ; am:vin ?vin } LIMIT 10"
}
```

**Réponse 200**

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

Questions de compétence déduites du modèle : chacune porte sa traduction.

**Réponse 200**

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

Fournisseur actif.

**Réponse 200**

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

Brouillon d'`OntoModel` depuis un texte (`kind` = `text`), un CSV (`csv`) ou un `CREATE TABLE` (`sql`). `base_iri` facultatif. **Ne modifie aucun projet** : le front applique les éléments acceptés via `PUT /onto`. Erreurs : `422` (texte vide / kind), `413` (trop long), `503` (non configuré), `502` (JSON du LLM invalide après relance).

**Requête**

```json
{"text": "Un client possède plusieurs véhicules", "kind": "text"}
```

**Réponse 200**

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

Shapes proposées pour un projet (génération déterministe `generate_shapes` + enrichissement LLM : motifs, plages, énumérations).

**Requête**

```json
{"project_id": "<pid>"}
```

**Réponse 200**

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

Explication en langage naturel d'un constat (repli déterministe sans LLM). `404` si le constat n'existe pas.

**Requête**

```json
{
  "project_id": "<pid>",
  "target": "curiosity",
  "finding_id": "C02:https://w3id.org/ontoforge/automaint#Engine"
}
```

**Réponse 200**

```json
{
  "text": "Constat C02 — Héritage simple\n\nCe que cela signifie : Hiérarchie de am:Engine : 2 sous-classe(s) à parent unique (am:ElectricMotor, am:InternalCombustionEngine) ; une décision pour toute la hiérarchie..\nÉlément concerné : https://w3id.org/ontoforge/automaint#Engine.\n\nOptions possibles :\n- Multi-labels\n- Aplatir sur la racine concrète (recommandée)\n- Type de nœud distinct\n\nPourquoi pour Curiosity : l'option « flatten_…"
}
```

Les trois routes `POST /api/assistant/*` acceptent aussi un champ facultatif `provider_id` (fournisseur à utiliser) : fonctionnalité de l'itération 2 en cours de livraison.

## Itération 2 : paramètres, assistant, éditeur, requêtage {#iteration-2-parametres-assistant-editeur-requetage}

Contrats normatifs : `docs/CONTRACTS.md` §4 (paramètres, assistant), §5 (éditeur), §6 (requêtage), §7 (générations). Ces routes sont stabilisées à la clôture de L8, L9, L10, L15. Code : `api/settings.py`, `api/assistant.py`, `api/editing.py`, `api/queries.py`. Les exemples ci-dessous sont construits d'après les contrats et les modèles pydantic (ils n'ont pas été rejoués contre un backend lancé : `httpx` est absent de l'environnement du documentaliste). Les champs volumineux sont abrégés.

### Paramètres — `/api/settings` {#parametres-api-settings}

| Méthode | Chemin | Remarques |
|---|---|---|
| GET | `/api/settings` | vue publique de `Settings` ; **crée `settings.json` au premier appel** |
| PUT | `/api/settings` | sous-ensemble ; `llm_providers` fusionnés par `id`, `language` / `defaults` champ à champ |
| POST | `/api/settings/providers` | 201 ; 409 si l'`id` existe |
| PUT / DELETE | `/api/settings/providers/{id}` | DELETE : 200 `{deleted, default_provider_id}` ; 409 pour `mock` ; le défaut retombe sur `mock` |
| POST | `/api/settings/providers/{id}/test` | corps facultatif `{api_key?, base_url?, model?}` (test sans enregistrer) → `{ok, latency_ms, model, message}` |
| POST | `/api/settings/sparql/test` | `{url?, auth?}` → `{ok, latency_ms, message}` (`ASK {}`) |
| GET / POST | `/api/settings/endpoints` | POST : 201 ; 409 id pris, 422 URL |
| PUT / DELETE | `/api/settings/endpoints/{id}` | secret : absent ou `""` = inchangé, `null` = supprimé |
| PUT | `/api/settings/endpoints/active` | `{id \| null}` ; 404 si inconnu |
| POST | `/api/settings/endpoints/{id}/test` | `{ok, latency_ms, message}` |

Les secrets ne sont jamais renvoyés : `has_key`, `key_last4`, `key_unreadable`, `auth.has_secret` / `has_secret`, `secret_unreadable`. Dans `PUT`, une clé absente ou `""` est inchangée, `null` la supprime, une chaîne la remplace. `kind` : `anthropic | openai_compat | ollama | mock`.

```bash
curl -s -X POST $B/api/settings/providers -H 'content-type: application/json' \
  -d '{"name":"Claude","kind":"anthropic","model":"<modèle>","api_key":"sk-ant-…"}'
# 201 → {"id":"claude","name":"Claude","kind":"anthropic","model":"…","has_key":true,"key_last4":"…","configured":true,…}

curl -s -X POST $B/api/settings/endpoints -H 'content-type: application/json' \
  -d '{"id":"local","name":"Local","url":"http://localhost:3030/sparql","timeout_s":30}'
curl -s -X PUT $B/api/settings/endpoints/active -H 'content-type: application/json' -d '{"id":"local"}'
# → {"active_endpoint_id":"local"}
```

L'ancien champ `sparql_endpoint` est migré vers l'endpoint `default` et reste accepté en `PUT` (miroir).

### Assistant (extension) {#assistant-extension}

`GET /api/assistant/status` renvoie en plus `default_provider_id` et `providers: [{id, name, kind, model, configured, default}]`. `draft`, `shapes`, `explain` acceptent `provider_id?` (inconnu : 404 ; non configuré : 503).

| Méthode | Chemin | Entrée | Sortie |
|---|---|---|---|
| POST | `/api/assistant/chat` | `{project_id, messages:[{role, content}], provider_id?, attachments?:[{name, kind: csv\|sql\|text\|markdown, content}]}` | `{reply, proposal: OntoModel \| null, warnings}` |
| POST | `/api/assistant/upload` | multipart `file` (2 Mo max : 413 au-delà ; fichier vide : 422) | `{name, kind, preview:{lines (20), total_lines, truncated, columns?, tables?}, size, content}` |

Sans `project_id`, la requête n'est acceptée que pour `context: {screen: "settings", extra?: {section}}` (Krakie sur l'écran Paramètres, 422 sinon). La réponse est alors `{reply, actions, warnings, proposal: null}` avec les actions `settings_goto`, `settings_test` et `help` ; ni clé d'API, ni mot de passe, ni jeton n'entrent dans le contexte envoyé au LLM ni dans la réponse (contrat : `docs/CONTRACTS.md` §14).

`content` (texte décodé) est renvoyé pour que le front le remette tel quel dans `attachments`. Extensions reconnues : `.csv`, `.tsv`, `.sql`, `.md`, `.markdown`, `.txt`, sinon détection par le contenu.

### Éditeur — opérations, graphe, périmètres {#editeur-operations-graphe-perimetres}

```bash
curl -s -X POST $B/api/projects/$P/ops -H 'content-type: application/json' -d '{
  "label": "Nouvelle classe",
  "ops": [{"op":"add_class","name":"Trailer","label":"Remorque","parent":"https://w3id.org/ontoforge/automaint#Vehicle"}]}'
# → {"ok":true,"project":{…},"applied":1,"errors":[],"warnings":[],"can_undo":true,"can_redo":false}
```

`POST /ops` est tout ou rien : en cas d'erreur, HTTP **200** avec `ok=false`, `errors: [{index, message}]` et projet inchangé (500 opérations max par appel). Les messages suivent la langue de l'interface. Une sous-classe qui fermerait un cycle est refusée (« Cycle de sous-classes : … fermerait la boucle », avec le chemin) ; `POST /dsl` fait de même et renvoie la ligne en erreur. Liste des opérations et règles de validation (IRI absolue, pas de cycle, propriétés simples, datatypes de la carte OWL 2…) : CONTRACTS §5. `POST /ops/undo` et `/ops/redo` répondent comme `/ops` plus `label` (409 si la pile est vide) ; `GET /ops/history` donne `{undo, redo, limit: 200, can_undo, can_redo}`.

`GET /api/projects/{pid}/graph?perimeter=&lang=fr&include=datatypes,individuals` → `{nodes, edges, skipped}` (nœuds `{id, label, kind, icon, position, abstract, deprecated, collapsed}` ; arêtes `{id, source, target, kind, label, iri}`, `id = kind|iri|source|target`, tri stable). `GET /api/icons?q=` → `{icons:[{id:"fa-car", style, label:{fr,en}, keywords}], total}` (recherche insensible aux accents).

Périmètres : `GET|POST /perimeters`, `GET|PUT|DELETE /perimeters/{id}`, `GET /perimeters/{id}/preview` → `{counts, excluded:[{id, rule, title, detail}]}`, `PUT /perimeters/active` `{id|null}` (état d'interface). Classes et propriétés inconnues : 422 ; identifiant pris : 409 ; périmètre inconnu : 404. `?perimeter=<id>` s'applique à `analyze`, `generate/{target}` et `generate/{target}/zip` (sans le paramètre, `all` ou `none` : ontologie complète ; l'état actif n'est jamais appliqué implicitement).

### Requêtage guidé {#requetage-guide}

```bash
curl -s "$B/api/projects/$P/query/suggest?class=https://w3id.org/ontoforge/automaint%23Vehicle"
# → {"class":…,"label":"Véhicule","ancestors":[…],"subclasses":[…],"outgoing":[…],"incoming":[…],"data_properties":[…]}

curl -s -X POST $B/api/projects/$P/query/nl -H 'content-type: application/json' \
  -d '{"question":"véhicules réparés par Camille"}'
# → {"guided":{…},"explanation":"…","confidence":0.72,"unmatched":["réparés"],"mode":"deterministic","provider":"mock","sparql":"…","cypher":"…","curiosity":"…","notes":[…],"lossy":true,"warnings":[]}

curl -s -X POST $B/api/projects/$P/query/run -H 'content-type: application/json' -d '{"guided":{…},"limit":100}'
# → {"columns":[…],"rows":[{"vehicle":{"type":"uri","value":"…"},…}],"truncated":false,"elapsed_ms":42,"sparql":"…","endpoint_id":"local","graph":{"nodes":[…],"edges":[…]}}
```

| Méthode | Chemin | Rôle / erreurs |
|---|---|---|
| GET | `/query/suggest?class=` | relations sortantes / entrantes et propriétés de données d'une classe (404 classe inconnue) |
| GET | `/query/suggest?property=&from=[&inverse=true]` | classes cibles d'une propriété (404 propriété inconnue) |
| GET | `/query/suggest` | classes racines possibles |
| POST | `/query/build` | `{guided, target?}` → `{sparql, cypher, curiosity, graphql, notes, lossy, supported, warnings}` ; 422 variable invalide |
| POST | `/query/run` | `{guided \| sparql, endpoint_id?, limit}` : lecture seule (UPDATE → 403, syntaxe → 422), pas d'endpoint actif → 409, délai → 504, erreur endpoint → 502 ; plafond dur 5000 lignes |
| GET | `/query/values?class=&property=&q=&endpoint_id=` | 20 valeurs suggérées depuis l'endpoint |
| POST | `/query/nl` | `{question, provider_id?, lang?, target?}` ; fournisseur inconnu 404, question vide 422 ; `mode`: `llm` ou `deterministic` |
| GET / POST | `/queries/saved` | 201 `{id, name, description, guided, sparql, created_at, updated_at}` |
| GET / PUT / DELETE | `/queries/saved/{qid}` | — |
| GET | `/queries/competency/guided?target=` | questions de compétence avec version guidée quand elle existe |

Sans raisonnement côté endpoint, `a C` ne ramène pas les sous-classes : utiliser `subclasses: true`. Les sous-propriétés ne sont pas développées dans la requête générée.

### Carte métier — `/api/projects/{pid}/business-map` {#carte-metier-api}

Contrat normatif : `docs/CONTRACTS.md` §13. Code : `backend/ontoforge/businessmap/`, `api/business_map.py`. `?source=ontology` (défaut) dessine les classes et propriétés d'objet de l'ontologie ; `?source=target` dessine les types de nœud et d'arête du modèle cible courant ; autre valeur : 422.

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/business-map?source=` | carte complète : `nodes` (rôle, zone, volume, position), `edges` (`link` : `inverse` ou `symmetric`, `union`), `zones` (avec rectangle, même vides), `frames`, `scenarios`, `legend`, `meta` (dont `skipped` : propriétés non dessinées, et `n_union`). Sans carte enregistrée : proposition initiale (`generated: true`), gardée en mémoire sans écrire dans le projet |
| PUT | `/business-map?source=` | enregistre tout ou partie de `{zones, roles, role_colors, faded, pinned, positions, frames, scenarios, title}` et renvoie la carte recalculée ; 422 si identifiants vides ou en double, type dans deux zones, rôle invalide, style inconnu |
| POST | `/business-map/suggest-zones` | `{strategy: perimeters\|hierarchy\|namespace\|communities\|llm, apply=false}` : aperçu, ou remplacement des zones avec `apply: true` |
| POST | `/business-map/suggest-frames` | `{apply=false}` : types qui partagent une même relation vers une même cible |
| POST | `/business-map/layout` | `{iterations, seed, time_limit_s, apply=false}` : recuit simulé qui respecte les positions épinglées |

Les rôles par défaut sont `main`, `component`, `hub`, `lookup`, `context`, `reference`, `document`, `settings` ; un rôle libre est accepté, et les anciens identifiants (`issue`, `key`, `classifier`…) sont lus comme leur équivalent actuel. Le projet porte un champ optionnel `business_maps` (rétrocompatible).

### Historique des générations {#historique-des-generations}

`GET /api/projects/{pid}/generations` → liste, la plus récente d'abord : `{target, perimeter, at, files, findings_summary, project_updated_at}` (`findings_summary` : nombres auto / review / lost et `pending`). Chaque `GET /generate/{target}` (pas le zip) ajoute une entrée (50 maximum) dans le fichier annexe `generations.json`, sans toucher à `project.json` ; une génération est « obsolète » si `project_updated_at` est antérieur à la dernière modification du projet. `GET /api/projects` expose aussi `created_at` et `source_files`.

### Sémantique de `chosen` et des décisions {#semantique-de-chosen-et-des-decisions}

`Finding.chosen` vaut l'identifiant d'option décidée par l'humain (`None` = non arbitré) ; `Finding.recommended` est l'option appliquée par défaut. `PGModel.decisions` conserve aussi les décisions dont le constat a disparu, pour les rejouer s'il réapparaît (`mapping/decisions.py`, docstring).

### Partage et collaboration — `/api/projects/{pid}/access` {#partage-api}

Disponibles avec l'authentification activée (sans elle : un utilisateur implicite « local » possède tout, `sharing_available=false`, les écritures de partage répondent 409 `auth_required_for_sharing`). Un projet inaccessible répond **404**, jamais 403 ; un rôle insuffisant répond **403** (`read_only`, `owner_only`).

| Méthode | Chemin | Niveau | Rôle |
|---|---|---|---|
| GET | `/access` | lecture | `{owner, members:[{login, role}], role, me, sharing_available, admin, rev, last_actor, last_at}` |
| POST | `/access/members` | propriétaire | `{login, role: reader\|editor}` : partage ou change le rôle. Identifiant inconnu ou propriétaire du projet : même réponse 422 `share_refused` ; plus de 10 essais par minute : 429 |
| DELETE | `/access/members/{login}` | propriétaire, ou le membre lui-même | retire un accès ; un membre peut quitter le projet |
| POST | `/access/transfer` | propriétaire | `{login}` : transfère la propriété ; l'ancien propriétaire devient éditeur |
| POST | `/presence` | lecture | battement (toutes les ~20 s) → `{present:[{user, role, me}], rev, last_actor, last_at, role, me}` ; expiration à 60 s |
| GET | `/activity?limit=100` | lecture | journal `[{at, user, action, detail?}]`, le plus récent d'abord (500 entrées conservées) |

`GET /api/projects` ajoute `owner`, `role` (`owner`, `editor`, `reader`), `shared` et `via_admin` à chaque résumé. Un administrateur reçoit tous les projets : `via_admin: true` marque ceux d'un autre compte auxquels il n'est pas invité (rôle effectif `owner`).

**Version et conflits.** Toute réponse d'une route de projet réussie porte `ETag: "<rev>"` ; `rev` augmente quand `project.json` change. Une écriture envoie `If-Match: "<rev>"` : si la version a changé, **409** `{code: "conflict", current_rev, last_actor, last_at}` et rien n'est écrit. Sans `If-Match`, l'écriture passe sur un projet non partagé ; sur un projet partagé elle répond **428** `precondition_required`. `If-Match: *` désactive le contrôle.

**Réglages.** `PUT`, `POST` et `DELETE` sous `/api/settings` (y compris les routes `/test`) répondent 403 `admin_only` aux comptes qui ne sont pas administrateurs ; `GET /api/settings` renvoie à ceux-là une vue réduite (nom, type, modèle des fournisseurs ; nom des endpoints, sans adresse).

### Comptes et administration — `/api/admin` {#administration-api}

Réservé aux administrateurs (403 `admin_only` pour les autres, 401 sans session). Sans authentification : 409 `auth_required_for_accounts`. Les comptes de la configuration répondent 409 `managed_by_config` à toute modification sauf celle de leur mot de passe (réinitialisation, retour à la configuration). Une action dont la trace du journal ne peut pas être écrite répond 500 `audit_write_failed`. Un mot de passe est refusé s'il a moins de 10 caractères (422 `password_too_short`).

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/accounts` | `{accounts:[{login, source: config\|interface, managed, admin, active, must_change, created_at, last_login, lang, projects, pw_override, cfg_changed}]}` ; jamais de hachage |
| POST | `/accounts` | `{login, password?, admin?}` → 201 `{account, provisional_password}` ; sans `password`, un mot de passe provisoire est généré et renvoyé UNE fois (`null` sinon) ; 409 `login_taken`, 422 `bad_login` |
| POST | `/accounts/{login}/reset-password` | `{password?}` → `{account, provisional_password}` ; coupe les sessions, impose le changement ; sur un compte de la configuration, pose un masque (`pw_override`) |
| POST | `/accounts/{login}/revert-password` | compte de la configuration : supprime le masque, sessions coupées ; 409 `no_override` ou `not_config_account` |
| POST | `/accounts/{login}/disable` · `/enable` | désactive (sessions coupées) ou réactive ; 409 `last_admin` si c'est le dernier administrateur actif |
| POST | `/accounts/{login}/admin` | `{admin: bool}` : promeut ou rétrograde ; 409 `last_admin` |
| DELETE | `/accounts/{login}?transfer_to=<login>` | supprime ; s'il possède des projets, `transfer_to` (compte actif existant) est obligatoire (409 `transfer_required`) ; → `{ok, projects_moved, transferred_to}` |
| GET | `/audit?limit=200` | journal d'administration `[{at, actor, action, target, detail?}]`, le plus récent d'abord ; jamais de mot de passe |

Compte courant, pour tout compte connecté (routes sous `/api/auth`, qui contrôlent elles-mêmes la session et le jeton CSRF) :

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/auth/password` | `{current, new}` : change son mot de passe (403 `bad_current_password`, 422 `password_too_short` ou `password_unchanged`, 409 `password_changed_meanwhile`) ; tout compte, y compris de la configuration (le hachage masque celui de la configuration) ; limiteur de la connexion et 5 tentatives par minute et par compte (429) ; renvoie la session renouvelée (nouveau `csrf`) |
| PUT | `/auth/preferences` | `{lang: fr\|en}` : langue du compte, enregistrée côté serveur |

`GET /api/auth/session` ajoute `must_change`, `source` et `lang` (langue du compte). Tant que `must_change` vaut vrai, toute autre route `/api` répond 403 `password_change_required`.

### Fournisseurs LLM par code — `/api/admin/llm-custom` (L90) {#fournisseurs-code-api}

Réservé aux administrateurs (403 `admin_only`) et au drapeau `ONTOFORGE_CUSTOM_LLM=1` (404 sinon). Sur une instance sans authentification, 404 aussi sauf garde du mode PC réellement montée avec une écoute en boucle locale (L94 : la variable `ONTOFORGE_LOCAL_PC_PORT` seule ne suffit pas) ou `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1` (L93). `GET /api/features/custom-llm` → `{enabled}`, plus `blocked: "noauth"` dans ce cas (tout compte). Manuel : `docs/dev/22-fournisseur-llm-code.md`.

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/templates` | gabarits `{templates:{echo, openai_compat, bedrock, lambda}, factory}` |
| POST | `/diagnostics` | `{code}` → `{diagnostics:[{severity, line, col, message}], sha256}` ; compilation seule, aucune exécution |
| GET | `/projects/{project}` | `{providers:[vue administrateur + usage], limits}` ; la vue contient le code, `sha256`, `fingerprint` (empreinte de la configuration, L93), `code_lines`, `approved`, `approval` (`sha256`, `config`, `by`, `at` ; jamais la signature), `env` et `env_present` (présence, jamais la valeur), `addresses` (L94 : adresses des textes du code et des réglages, `{url, host, ascii_host, non_ascii, line | setting}`) |
| POST | `/projects/{project}` | `{name, id?, model?, code, env?, extra?, shared?, timeout_s?}` → 201 ; jamais approuvé ni activé à la création ; 422 clé littérale, nom de variable refusé (`ONTOFORGE_*`, `PIP_*`, `PYTHON*`, `*_PROXY`) ou réglage secret dans `extra`, 413 code trop long, 409 plus de 10 fournisseurs |
| PUT | `/projects/{project}/{id}` | mêmes champs ; un code, une variable, un réglage, le modèle, le délai ou la portée modifiés rendent l'approbation caduque (L93) ; le nom, non |
| DELETE | `/projects/{project}/{id}` | supprime |
| POST | `/projects/{project}/{id}/test` | corps facultatif `{code?, model?, env?, extra?, timeout_s?}` (brouillon de l'éditeur, exécuté) ; sans `code`, le code enregistré n'est exécuté que s'il est approuvé → `{ok, executed, diagnostics, sample?, stream?, limits?, usage?, message, latency_ms}` |
| POST | `/projects/{project}/{id}/approve` | `{sha256, fingerprint}` (les deux obligatoires depuis L94 : 422 sans `fingerprint`) : doivent égaler les empreintes du code et de la configuration enregistrés (409 sinon, ou si l'un change pendant l'approbation) ; 422 si un diagnostic est en erreur (dont code trompeur, L93) |
| POST | `/projects/{project}/{id}/revoke` | retire l'approbation |
| POST | `/projects/{project}/{id}/enable` | `{enabled: bool}` ; 409 si non approuvé |
| GET | `/packages` | `{requirements, uploads:[{name, sha256, size, by, at}], installed:[{name, version}], last, busy, upload_max}` |
| POST | `/packages/install` | `{requirements: [..]}` : noms PyPI avec version facultative (422 sinon), roues seulement ; pip vérifie l'empreinte de chaque fichier quand l'index la donne ; `last.files:[{name, version, file, sha256, hash_from_index}]` ; 409 si une installation est en cours |
| POST | `/packages/upload` | multipart `file` (.whl seulement ; 422 pour une archive source) → `{name, sha256, size, ...}` ; 413 au-delà de 50 Mo |
| POST | `/packages/install-uploads` | `{names: [..]}` : installation hors réseau des fichiers téléversés (empreinte revérifiée) |
| DELETE | `/packages/uploads/{name}` | retire un fichier téléversé |
| POST | `/packages/reset` | vide les packages installés |

Utilisation : `GET /api/assistant/status?project_id=<pid>` ajoute à `providers` les fournisseurs par code du projet (`{id: "custom:<pid>:<id>", name, kind: "custom_code", model, configured, project, default: false}`) que le compte peut voir ; cet `id` se passe en `provider_id` aux routes de l'assistant et de Krakie IA **du même projet** (`project_id` de la requête, `pid` du chemin ; `POST /api/assistant/document/estimate` accepte `project_id` pour cela) ; ailleurs, ou sans projet, refus « ne sert que dans son propre projet ». Export `.krk` : entrée `annex/llm-custom.json` pour le propriétaire du projet ou un administrateur seulement, sans approbation ni activation ; import : avertissement `krk_llm_custom_pending`.

### Versions publiées et en-tête — `/api/projects/{pid}/releases`, `/metadata` (L49) {#versions-publiees-api}

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/releases` | `{releases:[{version, at, by, previous, proposed, level, counts, version_iri}]}`, de la plus récente à la plus ancienne (lecteur) |
| GET | `/releases/preview` | diff avec la dernière version : `{previous, current, proposed, level: major\|minor\|patch\|null, unchanged, counts, changes:[{level, change, collection, iri, field?, replaced_by?}], truncated, version_iri, note}` ; `level: null` et `unchanged: true` quand rien n'a changé depuis la dernière version ; `proposed` vaut alors le correctif suivant, l'interface désactive l'enregistrement tant qu'aucun numéro n'est saisi, et `POST /releases` reste accepté (lecteur) |
| GET | `/releases/{version}` | une version avec `changes` et `note` (Markdown) ; 404 inconnue (lecteur) |
| POST | `/releases` | `{version?, note?}` → 201 `{release, project}` : pose `owl:versionInfo`, `owl:versionIRI`, `owl:priorVersion`, `dcterms:modified` ; `release.downgraded: true` si le numéro est plus faible que le niveau des changements (accepté, signalé dans la note) ; 422 si la version n'est pas SemVer ou pas supérieure à la précédente (éditeur). Opération annulable : `POST /ops/undo` sur l'entrée `version <x>` retire aussi la version de `GET /releases` (elle peut être réenregistrée), `POST /ops/redo` la remet |
| GET | `/metadata` | en-tête de l'ontologie `{header, card, fields}` (lecteur) ; la modification passe par `POST /ops` (`set_annotations`, `set_version_iri`) |

Nouvelles opérations de `POST /ops` : `set_deprecated {iri, value, replaced_by?}`, `set_annotations {iri, property, values, lang?}` (liste fermée de propriétés : SKOS, DCMI, `vs:term_status`, `owl:versionInfo`, `owl:priorVersion`), `set_version_iri {version_iri}`. `GET /conformance` ajoute `completeness` (score par entité et pour l'ontologie) et les constats BP08–BP16. Détail : `docs/CONTRACTS.md` §19.

### Arbitrage par branche et dossier de justification (L47) {#arbitrage-justification-api}

`PUT /decisions/{cible}` accepte toujours `{constat: option}`. Il accepte aussi `{decisions: {…}, reason?, reasons?: {constat: raison}, via?}` : la raison tient sur une ligne, 280 caractères au plus (422 au-delà). Le compte et la date de chaque décision sont enregistrés dans `Project.decision_notes`.

`POST /decisions/{cible}/branch` prend `{root, rule?, option?, reason?, overwrite?}` (éditeur) et renvoie `{model, applied, skipped}`. Sans `option`, il applique la recommandation à chaque constat non décidé de la branche, sauf les constats perdus. Avec `option`, `rule` est obligatoire (422 sinon) ; une décision d'un autre compte n'est remplacée qu'avec `overwrite: true`. 404 si la racine n'a aucun constat d'héritage.

`GET /projects/{pid}/justification/{cible}?format=html|md&lang=fr|en` (lecteur compris) renvoie le dossier en pièce jointe `justification-<id>-<cible>.<ext>`. Le HTML est autonome, sans script, et tout texte y est échappé. Détail : `docs/CONTRACTS.md` §20.

### Import de schéma — `/api/import/schema`, `/api/projects/{pid}/import/schema` (L48) {#import-schema-api}

Formulaire multipart : `files[]`, `kind` (`auto|sql|csv|json-schema`), `options` (JSON), `base_iri` et, pour l'application, `expect_digest`. L'aperçu hors projet est ouvert à tout compte connecté ; l'aperçu et l'application dans un projet demandent le droit d'écriture. L'aperçu renvoie classes, décisions, avis, éléments ignorés et une empreinte (`digest`). `apply` exige `expect_digest` (422 `missing_digest` sinon) et répond 409 `stale_preview` si le projet ou les fichiers ont changé depuis l'aperçu ; l'import s'annule avec `POST /ops/undo`. Plafonds : 2 Mo par fichier, 10 Mo par requête (413), 50 fichiers, 400 tables. Détail : `docs/CONTRACTS.md` §18.

### Atelier Data Therapy — `/api/projects/{pid}/workshop` (L56 à L61) {#atelier-data-therapy-api}

Contrats exacts : `docs/CONTRACTS.md` §21 (séances, glossaire, file, flux), §22 (mur, passage au modèle, Krakie), §22.1 (fiche de règle, matrice, désaccords), §22.2 (astuces, IA), §22.3 (déroulé, pause, clôture, instantanés, cycle de vie, L60), §22.4 (demandes des participants, L61). Ici, le plan des routes ; les corps et les codes d'erreur stables (`scribe_required`, `ai_disabled`, `board_author_limit`…) sont dans les contrats. Les écritures de contenu demandent le rôle éditeur **et** la main du scribe (en-tête `X-Workshop-Seat`) ; le niveau `contribute` (tout membre, lecteur compris) vaut pour le mur, les propositions, les votes et les liens.

| Groupe | Routes (sous `/api/projects/{pid}/workshop`) |
|---|---|
| Atelier, séances, main | `GET /`, `POST /sessions`, `PUT\|DELETE /sessions/{sid}`, `GET /sessions/{sid}/projection`, `POST\|DELETE /scribe`, `GET /events` (flux SSE ou `poll=1`), `PUT /settings` (IA et niveaux exclus de l'IA : propriétaire seulement, 403 `ai_owner_only` ; niveaux de classification : scribe), `GET /coverage` |
| Glossaire, questions, points ouverts | `POST /glossary`, `PUT\|DELETE /glossary/{id}`, `POST /glossary/{id}/promote`, `…/promote-candidate`, `…/disagreement` ; `POST /questions`, `POST /open-points` (et `PUT\|DELETE …/{id}`) |
| Mur | `GET /board`, `GET /board/timeline`, `POST /board/notes`, `PUT\|DELETE /board/notes/{id}`, `…/accept`, `…/reject`, `…/to-item`, `POST /board/groups`, `…/to-term`, `POST /board/links`, `PUT\|DELETE /board/links/{id}`, `…/to-relation`, `POST /board/dots`, `DELETE /board/dots/{id}` |
| Fiche de règle | `POST /rules`, `PUT\|DELETE /rules/{id}`, `POST /rules/validate`, `POST /rules/{id}/terms`, `DELETE /rules/{id}/terms/{term}`, `GET /rules/{id}/rulecard`, `GET /rules/rulecards`, `GET /rules/{id}/draft`, `GET /rules/drafts` |
| Matrice des sources | `POST /data-sources`, `PUT\|DELETE /data-sources/{id}`, `GET /data-sources/matrix` |
| Désaccords signalés | `GET\|POST /disagreements`, `PUT\|DELETE /disagreements/{id}` |
| Propositions des participants | `GET\|POST /inbox`, `POST /inbox/{id}/accept\|reject`, `DELETE /inbox/{id}` |
| Pause, clôture, instantanés (L60) | `POST /sessions/{sid}/pause`, `…/resume`, `…/close`, `…/reopen` (éditeur et main du scribe ; 409 `session_bad_transition`) ; `GET\|POST /sessions/{sid}/snapshots`, `GET\|DELETE /sessions/{sid}/snapshots/{id}` |
| Cycle de vie (L60) | `PUT\|DELETE /glossary/{id}/lifecycle` (option de séance ; 409 `lifecycle_disabled`) |
| Demandes des participants (L61) | `GET\|POST /requests` (tout membre peut créer), `DELETE /requests/{id}` (auteur), `POST /requests/{id}/acknowledge\|done\|dismiss\|give-floor\|pause-session` (scribe) |
| Krakie | `POST /krakie/opinion`, `POST /krakie/tips`, `POST /krakie/tips/{id}/dismiss`, `POST /krakie/ai` (409 `ai_disabled` tant que l'IA n'est pas activée pour le projet) |

Exemple : `curl -b cookies.txt -H "Content-Type: application/json" -H "X-Workshop-Seat: $SEAT" -d '{"session_id":"s-1","nature":"thing","text":"Commande"}' http://localhost:8088/api/projects/atelier/workshop/board/notes` (le post-it d'un éditeur va au mur ; celui de Krakie au bac).

### Archive de projet — `/api/projects/{pid}/export.krk`, `/api/projects/import-krk` (L59) {#archive-krk-api}

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/projects/{pid}/export.krk?workshop=true&local_data=true` | archive `.krk` en pièce jointe (lecture suffit ; un lecteur reçoit ce qu'il voit) |
| POST | `/projects/import-krk` | multipart : `file`, `workshop`, `local_data` ; 201 `{project, warnings, source}` ; crée toujours un nouveau projet |

Refus avec `{detail, code}` (`krk_too_big`, `krk_ratio`, `krk_unknown_file`, `krk_checksum`, `krk_future_version`, `krk_invalid`, `krk_local_data`…), 429 `krk_rate` (10 par minute), 503 + `Retry-After` quand les places de chargement du triplestore sont prises. Avertissements : `krk_id_changed`, `krk_inference`, `krk_ai_reset` (l'IA de l'atelier repart éteinte). Exemple : `curl -OJ -b cookies.txt "http://localhost:8088/api/projects/atelier/export.krk"` puis `curl -b cookies.txt -F file=@atelier.krk http://localhost:8088/api/projects/import-krk`. Détail, plafonds et liste blanche : `docs/CONTRACTS.md` §23 et §23.1.

### Exports de l'atelier — `/api/projects/{pid}/workshop/exports` (L59) {#exports-atelier-api}

Documents Word (.docx) et PDF de l'atelier Data Therapy. Lecture pour tout membre, comme les autres exports ; aucune de ces routes n'écrit `project.json`. Réponse : pièce jointe (`Content-Disposition: attachment; filename="…"; filename*=UTF-8''…`, nom limité aux lettres, chiffres, point, tiret et soulignement), `X-Content-Type-Options: nosniff`. 12 exports par minute et par compte au plus (429).

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/rules/{item_id}?format=docx\|pdf&lang=fr\|en` | une fiche de règle (Rule Capture Sheet), « BROUILLON » si incomplète ; 404 règle inconnue |
| GET | `/rules?format=…&lang=…` | toutes les fiches : sommaire puis une fiche par page |
| GET | `/sessions/{sid}/report?format=…&lang=…&scope=session\|project` | compte rendu Data Therapy ; 404 séance inconnue |
| GET | `/template` | gabarit du projet : `{primary, accent, footer, language: auto\|fr\|en, use_logo, has_logo, defaults, limits}` (lecteur) |
| PUT | `/template` | mise à jour partielle (`primary`, `accent` en `#RRGGBB`, `footer` 160 caractères, `language`, `use_logo`) ; 422 sinon (éditeur) |
| GET | `/template/logo` | le logo enregistré, en PNG ; 404 sans logo |
| POST | `/template/logo` | multipart, champ `file` : PNG, JPEG ou SVG, 512 Ko au plus (413 au-delà), 4000 pixels par côté ; 201 `{format, width, height, bytes, …}` ; 422 si le contenu est refusé (éditeur) |
| DELETE | `/template/logo` | retire le logo (éditeur) |

Si des rendus sont déjà en cours, 503 avec `Retry-After: 5` (réessayer). `lang` absent : la langue du gabarit, sinon celle de l'interface. Exemple : `curl -OJ -b cookies.txt "http://localhost:8088/api/projects/atelier/workshop/exports/rules/r-1a2b3c4d?format=pdf&lang=en"`.

Le logo n'est jamais conservé tel que reçu : le format est lu dans le contenu (pas dans le nom ni le type annoncé), l'image est décodée puis ré-encodée en PNG (800 pixels au plus, sans métadonnées ni octets en trop) ; un SVG est reconstruit à partir d'une liste d'éléments autorisés (pas de script, de style, d'image, de `use`, de `foreignObject`, de référence externe, d'entité) puis rastérisé une fois. Google Docs : pas d'API, le .docx s'importe par Fichier > Ouvrir > Importer.

## Autres routes (L16 à L96) {#autres-routes}

Routes non détaillées plus haut. Les corps et les réponses complets sont dans `/openapi.json` et `docs/CONTRACTS.md`.

### Connexion, drapeaux, configuration d'instance {#connexion-drapeaux}

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/api/auth/login` · `/api/auth/logout` | ouvrir (`{username, password}`, 401 `bad_credentials`, 429 `rate_limited`) ou fermer la session |
| GET | `/api/features/akinator` · `/api/features/krakie-unique` | `{enabled}` : Devinette (`ONTOFORGE_AKINATOR`) et Krakie unique (`ONTOFORGE_KRAKIE_UNIQUE`), actives par défaut, coupées par `0`, `false`, `no` ou `off` |
| GET | `/api/admin/query-config` | administrateur : état de la configuration d'instance du requêtage (source, requêtes, endpoints sans secret, avertissements) |
| POST | `/api/admin/query-config/reload` | administrateur : recharge ce fichier à chaud |

### Projet, archive, versions, raisonnement {#projet-autres}

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/api/projects/import-krk` | 201, crée un nouveau projet depuis une archive `.krk` (multipart `file`, `workshop`, `local_data`) |
| GET | `/api/projects/{pid}/export.krk` | archive du projet |
| PUT | `/api/projects/{pid}/mapping-options` | `{ascii_names?, name_lang?}` (L64) |
| POST | `/api/projects/{pid}/reason` | HermiT : `{reasoner: "hermit", timeout?}` ; 501 sans Java ou owlready2 |
| GET | `/api/standards` | référence des versions (W3C, Neo4j, Curiosity.Library) |
| GET / PUT | `/api/projects/{pid}/versions` · GET `…/versions/check` | versions cibles du projet et écarts avec la référence |
| GET | `/api/projects/{pid}/files` · `/files/{path}` | fichiers du projet, vus par l'éditeur de fichiers |
| POST | `/api/projects/{pid}/files/validate` · `/files/diff` | `{path, content}` : diagnostics, aperçu des changements |
| PUT | `/api/projects/{pid}/files/{path}` | `{content, base_etag?, force?}` : applique ; les fichiers générés sont en lecture seule (403) |
| GET | `/api/projects/{pid}/generate/{target}/ogs` | export OGS, voir [Génération](#generation) |

### Assistant : shapes et documents {#assistant-documents}

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/api/assistant/shapes/apply` | `{project_id, patches, label?}` : applique des correctifs de shapes proposés (annulable) |
| GET | `/api/assistant/document/demo?lang=` | document de démonstration |
| POST | `/api/assistant/document/upload` | lit un `.txt`, `.md` ou `.pdf` (texte natif) ; aucun appel réseau |
| POST | `/api/assistant/document/estimate` | `{document, provider_id?, project_id?}` : nombre d'appels et taille envoyée ; n'envoie rien |
| POST | `/api/assistant/document/draft` | `{project_id, document, provider_id?, confirm_hosted?}` : brouillon traçable ; rien n'est appliqué |

### Requêtage : recherche, individus, prédéfinies, triplestore local {#requetage-autres}

| Méthode | Chemin | Rôle |
|---|---|---|
| GET | `/api/projects/{pid}/query/options` | valeurs connues de l'ontologie, sans endpoint (`local=true` : aussi le triplestore local) |
| GET | `/api/projects/{pid}/query/search/vocab` | vocabulaire d'autocomplétion (`glossary=true` : termes de l'atelier) |
| POST | `/api/projects/{pid}/query/search/parse` · `/search/live` | `{text (300 caractères au plus), lang?, endpoint_id? \| endpoint?, picks?, refresh_individuals?}` : analyse seule, ou analyse puis exécution en lecture seule (200 lignes, 3 s ; erreur dans `run_error`) |
| GET / POST | `/api/projects/{pid}/query/individuals` | individus d'une classe à la demande (`class`, `q`, `limit` 1 à 50, L75) |
| POST | `/api/projects/{pid}/query/akinator/step` | Devinette : question suivante (404 si le drapeau est coupé) |
| POST | `/api/projects/{pid}/query/object` | détails d'un objet : types, attributs, liens ; avec `property`, la suite d'une relation (L100) |
| POST | `/api/projects/{pid}/query/endpoint-test` | `ASK {}` sur un endpoint temporaire, sans l'enregistrer |
| GET | `/api/projects/{pid}/query/endpoints` | endpoints nommés de la configuration d'instance (sans URL) |
| GET | `/api/projects/{pid}/query/predefined` | requêtes prédéfinies visibles (sans le SPARQL) |
| POST | `/api/projects/{pid}/query/predefined/{qid}/run` | `{values?, endpoint?, limit?, lang?}` : exécution, paramètres liés par le serveur |
| GET | `/api/projects/{pid}/query/qgi-config` | configuration du composant QGI en mode proxy |
| GET | `/api/projects/{pid}/store/stats` | triplestore local : contenu et limites |
| POST | `/api/projects/{pid}/store/load` | multipart `file?` ou `sample?`, `inference?` (`none`, `rdfs`, `owlrl`, `both`) |
| DELETE | `/api/projects/{pid}/store` | vide le triplestore |
| POST | `/api/projects/{pid}/store/validate` | validation SHACL des individus et des données |

Depuis L96, `search/parse` comprend la négation devant une relation suivie de valeurs (« sans », « pas », « non », « without », « not ») et lit un mot qui est à la fois classe et valeur selon ce que la relation attend (`backend/ontoforge/queries/search.py`).

### Atelier : reprise des éléments {#atelier-autres}

`POST /api/projects/{pid}/workshop/sessions/{sid}/attach-orphans` (scribe) : rattache à la séance les éléments sans séance d'origine, tous ou `{ids}` (L63).
