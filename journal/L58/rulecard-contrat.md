# L58 : contrat de la fiche de règle (Rule Capture Sheet), pour l'agent des écrans

Serveur : branche `lot/L58-serveur`. Code : `backend/ontoforge/workshop/model.py` (`BusinessRule`, `RuleLogic`, `RuleClause`,
`ClassificationLevel`), `service.py` (`_apply_rule`, `rule_view`, `validate_rule`), `rulecard.py` (complétude, Data Gap).
Tests : `backend/tests/test_l58_rulecard.py`. Référence détaillée : `docs/CONTRACTS.md` §22.1.

La fiche est **générique** : aucun vocabulaire de domaine ni de client dans les libellés, les exemples ou les valeurs par
défaut. Exemples du dépôt : automaint (maintenance d'un parc de véhicules).

## Fiche (`GET …/workshop` → `rules[]`, réponse de `POST`/`PUT …/workshop/rules[/{id}]`)

```json
{
  "id": "r-1a2b3c4d",
  "code": "BR-001",
  "domain": "Maintenance du parc",
  "business_analyst": "Lina",
  "domain_expert": "Marc",
  "abstract": "Un véhicule dont la révision est dépassée ne doit pas sortir.",
  "text": "Un véhicule en retard de révision est immobilisé jusqu'à la révision.",
  "logic": {
    "condition":      {"entity": "Véhicule", "attribute": "date_prochaine_revision", "operator": "less_than", "value": "aujourd'hui", "values": [], "term_id": "t-…"},
    "and_conditions": [{"entity": "Ordre de réparation", "attribute": "statut", "operator": "not_equals", "value": "clos", "values": [], "term_id": null}],
    "action":         {"entity": "Véhicule", "attribute": "disponibilite", "operator": "becomes", "value": "immobilisé", "values": [], "term_id": null}
  },
  "because": "La révision à temps évite les pannes en tournée.",
  "condition_source": "Carnet d'entretien",
  "condition_source_id": null,
  "action_source": "Planning du parc",
  "action_source_id": null,
  "impact": "Panne en tournée, coût de dépannage",
  "severity": "medium",
  "classification": "internal",
  "remarks": "",
  "related_terms": ["t-…"],
  "category": null,
  "about": null,
  "origin": {"session_id": "s-…", "phase": "rules_capture", "author": "Lina", "at": "…"},
  "sources": [],
  "created_at": "…", "updated_at": "…", "created_by": "…",
  "completeness": {"status": "complete", "missing": [], "filled": 15, "total": 15},
  "data_gap": false
}
```

| Champ | Rubrique de la fiche | Type, limite | Notes |
|---|---|---|---|
| `code` | Identifiant de règle (Rule ID) | texte 40, `[A-Za-z0-9][A-Za-z0-9._-]*` | donné à la création (`BR-001`, `BR-002`…), modifiable ; unique sans casse (409 `duplicate_rule_code`) ; 422 `bad_rule_code` |
| `domain` | Domaine | texte 120 | |
| `business_analyst` | Business analyst | texte 80 | prénom ou rôle ; pas d'adresse ni de suite de chiffres, pas « Krakie » (422 `bad_first_name`) |
| `domain_expert` | Expert métier référent | texte 80 | mêmes contrôles |
| `abstract` | Résumé (besoin et raison) | texte 1 000, multiligne | |
| `text` | Énoncé « pour un nouveau venu » | texte 1 000, multiligne, **obligatoire** | c'est le texte libre des règles L56/L57 |
| `logic.condition` | SI | clause ou `null` | opérateurs de condition |
| `logic.and_conditions` | ET SI (facultatif) | liste de clauses, 5 au plus | opérateurs de condition |
| `logic.action` | ALORS | clause ou `null` | opérateurs d'action |
| `because` | Justification « PARCE QUE » | texte 1 000, multiligne | |
| `condition_source` / `condition_source_id` | Source de la condition | texte 300 / id de la matrice des sources ou `null` | l'un ou l'autre suffit (404 `data_source_not_found`) |
| `action_source` / `action_source_id` | Source de l'action | idem | |
| `impact` | Impact si non appliquée | texte 1 000, multiligne | |
| `severity` | Sévérité | `low` \| `medium` \| `critical` \| `null` | |
| `classification` | Classification des données | id d'un niveau du projet ou `null` | 422 `bad_value` si inconnu |
| `remarks` | Remarques | texte 2 000, multiligne | facultatif |
| `related_terms` | Termes liés | ids de termes, 20 au plus | 404 `term_not_found` ; retirés quand le terme est supprimé |
| `category`, `about`, `origin`, `sources` | (L56 à L58) | inchangés | |
| `completeness` | Statut de complétude | calculé, jamais envoyé | `missing` : noms de champs dans l'ordre de la fiche |
| `data_gap` | « Data Gap » | calculé, jamais envoyé | vrai si la source de la condition manque, ou si la ligne de matrice liée n'a ni système ni identifiant pivot |

**Clause** : `{entity (120), attribute (120), operator, value (200), values (50 valeurs de 200 au plus), term_id}`. Champ inconnu :
422 `unknown_field`. `operator` vide accepté (fiche en cours).
- Opérateurs de condition (`condition`, `and_conditions`) : `equals`, `not_equals`, `contains`, `not_contains`, `in`, `not_in`,
  `greater_than`, `greater_or_equal`, `less_than`, `less_or_equal`, `is_empty`, `is_not_empty`.
- Opérateurs d'action (`action`) : `becomes` (inférence : la valeur est posée), `must_equal`, `must_not_equal`, `must_be_in`,
  `must_be_empty`, `must_not_be_empty` (contrôle).
- `values` pour `in`, `not_in`, `must_be_in` ; rien pour `is_empty`, `is_not_empty`, `must_be_empty`, `must_not_be_empty` ;
  `value` pour les autres. Une clause est complète si `entity`, `attribute`, `operator` et la valeur attendue sont présents.

**Champs requis pour `complete`** (ordre de `missing`) : `code`, `domain`, `business_analyst`, `domain_expert`, `abstract`, `text`,
`logic.condition`, `logic.action`, `because`, `condition_source`, `action_source`, `impact`, `severity`, `classification` ; plus
chaque ligne ET SI commencée (`logic.and_conditions[i]`). `total` = 14 + nombre de lignes ET SI.

**Mise à jour partielle** (`PUT`) : seuls les champs présents changent ; dans `logic`, chaque emplacement présent
(`condition`, `and_conditions`, `action`) remplace l'ancien, les autres restent ; `logic: null` vide la logique.

**Niveaux de classification** : `GET …/workshop` → `settings.classification_levels [{id, label}]`, par projet. Défaut neutre :
`public`, `internal`, `confidential`, `restricted` avec `label` vide (l'écran affiche alors le libellé par défaut, fr :
Public, Interne, Confidentiel, Restreint ; en : Public, Internal, Confidential, Restricted).

## Méta pour l'éditeur (`GET …/workshop`)
- `rule_sheet` : `{operators: {condition: [...], action: [...]}, no_value_operators, list_operators, severities: ["low","medium","critical"],
  required: [...], classification_levels: [{id, label, custom_label}], limits: {and_conditions: 5, clause_values: 50, related_terms: 20}}`.
  Construire les listes déroulantes à partir de là, pas en dur.
- `settings.classification_levels` : valeurs brutes (`label` vide pour un niveau par défaut).
- `limits.text` : longueurs maximales par type de champ (`code` 40, `domain` 120, `abstract` 1 000, `because` 1 000, `source_text` 300,
  `impact` 1 000, `remarks` 2 000, `entity` 120, `attribute` 120, `clause_value` 200).

## Routes (sous `/api/projects/{pid}/workshop`)

| Méthode | Chemin | Qui | Réponse |
|---|---|---|---|
| POST ; PUT, DELETE | `/rules` ; `/rules/{id}` | scribe (`X-Workshop-Seat`) | fiche (ci-dessus) |
| POST | `/rules/validate?rule_id=` | tout membre, rien n'est enregistré | `{completeness, data_gap}` ; mêmes erreurs 422/404/409 que l'écriture |
| POST ; DELETE | `/rules/{id}/terms` `{term_id}` ; `/rules/{id}/terms/{term_id}` | scribe | fiche |
| GET | `/rules/{id}/rulecard` | tout membre | RuleCard (ci-dessous) |
| GET | `/rules/rulecards` | tout membre | `{format: "ontoforge.rulecard-list", version: 1, generated_at, count, complete, cards: [RuleCard]}` |
| GET | `/rules/{id}/draft` | tout membre | `{rule_id, internal_id, status: "to_review", applied: false, kind: "inference"\|"constraint", label: "À relire", shacl, sparql, resolved: [{kind, text, iri, in_model}], warnings: [{code, message, …}]}` ; 409 `rule_logic_incomplete` avec `missing` |
| GET | `/rules/drafts` | tout membre | `{status: "to_review", applied: false, drafts: [...], skipped: [{id, rule_id, missing}]}` |
| PUT | `/settings` `{classification_levels: [{id, label}]}` | scribe | réglages ; 409 `classification_in_use` |
| POST | `/inbox` `{kind: "rule", text, detail}` | tout membre | proposition ; acceptée, elle devient une fiche incomplète (`detail` → `abstract`) |

Le brouillon n'est jamais appliqué : l'écran l'affiche avec la mention « À relire » et propose seulement de le copier ou de le
télécharger. L'appliquer reste une action de l'architecte (éditeur de formes, `apply_ops`).

**Événements** : `rule.added|updated|deleted` → `{id, code, text, severity, completeness: "complete"|"incomplete", data_gap}`.

## RuleCard (export JSON)

```json
{
  "format": "ontoforge.rulecard", "version": 1,
  "rule_id": "BR-001", "internal_id": "r-…",
  "domain": "…", "business_analyst": "…", "domain_expert": "…",
  "abstract": "…", "statement": "…",
  "logic": {
    "if":     {"entity": "Véhicule", "attribute": "date_prochaine_revision", "operator": "less_than", "value": "aujourd'hui",
               "term": {"id": "t-…", "term": "Véhicule"}, "expression": "Véhicule.date_prochaine_revision less_than aujourd'hui", "complete": true},
    "and_if": [],
    "then":   {"entity": "Véhicule", "attribute": "disponibilite", "operator": "becomes", "value": "immobilisé", "term": null, "expression": "…", "complete": true}
  },
  "because": "…",
  "data_mapping": {"condition_source": {"text": "…", "matrix": null}, "action_source": {"text": "…", "matrix": {"id": "d-…", "concept": "…", "system": "…", "pivot_id": "…", "owner": "…", "classification": "internal"}}},
  "impact": "…", "severity": "medium", "classification": {"id": "internal", "label": "Interne"}, "remarks": "…",
  "related_terms": [{"id": "t-…", "term": "Véhicule"}],
  "completeness": {"status": "complete", "missing": [], "filled": 14, "total": 14}, "data_gap": false,
  "provenance": {"session_id": "s-…", "phase": "rules_capture", "author": "Lina", "board": [{"kind": "note", "text": "…", "author": "Lina"}]},
  "created_at": "…", "updated_at": "…"
}
```
Clause de RuleCard : `values` à la place de `value` pour les opérateurs de liste, ni l'un ni l'autre pour les opérateurs de vide.

## Autres objets livrés avec la fiche (détail : CONTRACTS §22.1)
- Matrice des sources : `/data-sources` (CRUD, scribe), `GET /data-sources/matrix` ; ligne `{id, concept, term_id, system, pivot_id, owner, classification, security_notes, interface_contract, origin, gaps}`.
- Passeport ou tampon : `glossary[].granularity {lifecycle, independent_links, decision, attribute_of}` et `granularity_suggestion`.
- Participants : `participants[].framework_role`, `sessions[].participants_check`, `framework.participant_roles`.
- Désaccords : `POST /glossary/{id}/disagreement`.
