# Journal des décisions — OntoForge

Format : `D-NNN | date | décideur | décision | justification / impact`. Une décision ne se modifie pas : on en ajoute une nouvelle qui la remplace (« remplace D-xxx »).

## Décisions de Jerem (docs/PLAN.md, 2 nov. 2026)

| ID | Date | Décideur | Décision | Justification / impact |
|---|---|---|---|---|
| D-001 | 2026-11-02 | Jerem | Nom du produit : **OntoForge**. | — |
| D-002 | 2026-11-02 | Jerem | Backend **Python FastAPI**, front web **React + TypeScript + Vite** (Cytoscape, CodeMirror). | Écosystème RDF Python (rdflib, pySHACL, owlrl). |
| D-003 | 2026-11-02 | Jerem | Exécution **Docker uniquement** (`docker compose up`, backend :8000, frontend nginx :8080 avec proxy `/api`). | Zéro installation chez Jerem. |
| D-004 | 2026-11-02 | Jerem | **SHACL dès la v0.1** (import, génération depuis OWL, validation, traduction vers contraintes PG). | Les shapes sont plus proches d'un schéma LPG qu'OWL. |
| D-005 | 2026-11-02 | Jerem | Cibles : **Curiosity (priorité 1)**, puis **Neo4j**. | Curiosity = cible du projet EKF ; en cas de manque de temps, Neo4j est coupé avant Curiosity. |
| D-006 | 2026-11-02 | Jerem | **Assistant IA de conception** : Claude par défaut, fournisseur configurable (Anthropic, compatible OpenAI/Azure, Bedrock, Ollama, mock). Toute proposition est soumise à revue humaine, jamais appliquée automatiquement. | — |
| D-007 | 2026-11-02 | Jerem | Équipe de 6 agents qui s'auto-valident (docs/TEAM.md) + skills réutilisables dans `skills/`. | — |
| D-008 | 2026-11-02 | Jerem | Suivi depuis le téléphone via la **Salle des agents** (artifact claude.ai, collection `events`). | — |
| D-009 | 2026-11-02 | Jerem | **Minimum d'action de Jerem** : il ne valide que les démos (fin L3, fin L5, recette L7). Questions métier non bloquantes → `journal/questions-jerem.md` avec hypothèse. | Protège le délai. |
| D-010 | 2026-11-02 | Jerem | ~~Livraison v0.1 vendredi 6 nov. 2026~~ — **remplacée par D-022**. Définition du « concret » = 5 points de docs/PLAN.md. | — |

## Décisions de cadrage L0 (chef, 2 nov. 2026 soir)

| ID | Date | Décideur | Décision | Justification / impact |
|---|---|---|---|---|
| D-011 | 2026-11-02 | Jerem (via chef) | (Conventions remplacées par D-030.) **Domaine de l'exercice de base : MAINTENANCE AUTOMOBILE** — Vehicle, VehicleModel, Brand, Engine, Part, PartReference, ServiceOperation, MaintenancePlan, RepairOrder, Garage, Technician, Customer/Owner, MileageReading, DiagnosticTroubleCode, Recall, Warranty. Espace de noms d'exemple : `https://example.org/auto#` (préfixe `auto:`). | Tous les exemples, tests, samples et critères d'acceptation l'utilisent. Données fictives uniquement (TEAM.md). |
| D-012 | 2026-11-02 | chef | **Docker Hub inaccessible depuis l'environnement de build** : `docker compose up --build` n'est vérifiable que chez Jerem. Chaque lot a des critères exécutables ici (`/home/claude/venv/bin/python`, `pytest`, `uvicorn`, `npm run build`) ; `docker compose up --build` devient le critère de recette **chez Jerem en L7** (unique action manuelle hors démos). | Le Dockerfile et le compose sont relus statiquement (chef + lead) à chaque lot qui les touche. |
| D-013 | 2026-11-02 | chef | ~~Remplacée par D-028.~~ **Contrat d'API d'abord** : L1 crée tous les routers `backend/ontoforge/api/*.py` avec leurs signatures définitives (réponse 501 tant que non implémentés) + un test de contrat OpenAPI. Les lots suivants remplissent les routers sans changer chemins ni schémas. | Permet à L5 (front) de démarrer sur l'API sans attendre L2–L4 ; supprime les conflits sur `main.py`. Ajout du dossier `backend/ontoforge/api/` à l'arborescence de PLAN.md. |
| D-014 | 2026-11-02 | chef | `mapping/profiles.py` devient un paquet `mapping/profiles/` : `__init__.py` (lead, registre + interface), `curiosity.py` (curiosity), `neo4j.py` (neo4j). | Règle « un fichier = un propriétaire » alors que 3 agents écrivent les recommandations par cible en L3. |
| D-015 | 2026-11-02 | chef | Fichiers transverses à propriétaire permanent : `backend/pyproject.toml`, `backend/Dockerfile`, `docker-compose.yml`, `backend/ontoforge/main.py`, `backend/tests/conftest.py`, `frontend/**` → **lead**. Un besoin de dépendance passe par une demande au lead dans la revue. | Évite les conflits de fusion. |
| D-016 | 2026-11-02 | chef | `targets/report.py` (rapport de transposition) est livré en **L3** par le lead (et non en L4). | Nécessaire à la démo fin L3 « rapport d'analyse sur l'ontologie piège » et à l'export de l'itération 1. |
| D-017 | 2026-11-02 | chef | ~~Remplacée par D-028.~~ Contrat des générateurs (figé en L1) : `generate(pg: PGModel, options: GenerateOptions) -> list[GeneratedFile]` ; `GeneratedFile{path, language, content}` défini dans `core/pg_model.py`. | Permet à L4 de travailler en parallèle (curiosity / neo4j / query). |
| D-018 | 2026-11-02 | chef | Ordre de coupe (du premier coupé au dernier), valable pour chaque itération : HermiT/owlready2 → traduction Curiosity des requêtes → GraphQL → Neo4j ingestion/validations → assistant (fournisseurs autres qu'Anthropic + mock) → Neo4j DDL. Jamais coupés : import, conformité de base, SHACL validate, analyse Curiosity, génération Curiosity, arbitrage, export. | Protège la cible prioritaire. |
| D-019 | 2026-11-02 | chef | ~~Remplacée par D-028.~~ Stockage projet : `ONTOFORGE_DATA` (défaut `/data`, déjà dans le Dockerfile) ; un projet = un dossier `<data>/<project_id>/` (`project.json`, `onto.ttl`, `shapes.ttl`, `data.ttl` optionnel, `decisions.json`). Les tests utilisent `tmp_path` via `conftest.py`. | Aligné sur PLAN.md. |
| D-020 | 2026-11-02 | chef | ~~Remplacée par D-028.~~ Identifiant de constat stable : `Finding.id = "<rule>:<subject_local_or_iri>[:<qualifier>]"` (ex. `C02:auto:Car`, `O06:auto:isPartOf`). Les décisions sont rejouées par id. | Sans id stable, l'arbitrage mémorisé (concret §3) est impossible. |
| D-021 | 2026-11-02 | chef | Assistant IA : le fournisseur **mock** est le défaut des tests et de la CI ; aucun test ne dépend d'une clé API. | Pas de clé dans l'environnement de build. |

## Replanification (coordinateur pour Jerem, lun. 2 nov. 22 h 34)

| ID | Date | Décideur | Décision | Justification / impact |
|---|---|---|---|---|
| D-022 | 2026-11-02 | Jerem | **Itération 1 livrée mardi 3 nov. ~19 h (Paris)** ; vendredi 6 nov. = **itération 2**. Remplace D-010 pour la date. | Planning ~20 h : L1 cette nuit, L2/L3/L4 en parallèle, L5/L6 en parallèle, L7 mardi fin d'après-midi. |
| D-024 | 2026-11-02 | chef | ~~Remplacée par D-028.~~ L'API complète (36 endpoints, L1) reste **figée dès L1** ; les endpoints d'itération 2 répondent 501 `not_implemented` (lot + itération). | Le front et les lots parallèles ne dépendent jamais d'un changement de contrat. |
| D-025 | 2026-11-02 | chef | ~~Annulée par D-029.~~ Réaffectations pour le parallélisme (le lead pilote déjà L3 et L5) : **L6 assistant → shacl** (après L2), écran Assistant dans L5 (lead) ; **query** (sans livrable it1 en L4) possède en L5 `frontend/src/api/*` et `frontend/scripts/*` (client API, contrôle de contrat, smoke) — exception tracée à D-015. | Le lead est le goulot ; query et shacl sont libres en matinée. |
| D-026 | 2026-11-02 | chef | ~~Remplacée par D-028.~~ L1 livre une **fixture PGModel** `backend/tests/fixtures/pg_auto.json` (domaine auto, à la main) pour que L4 code ses générateurs contre le contrat sans attendre L3. | Parallélisme L3/L4. |
| D-027 | 2026-11-02 | chef | ~~Remplacée par D-033.~~ Horaires cibles (heure de Paris) : L1 lun. 23 h → mar. 2 h ; L2 2 h → 7 h ; L3 2 h → 10 h (démo rapport trap 10 h 30, non bloquante) ; L4 5 h → 11 h (après les profils cibles de L3) ; L5 2 h (query) / 10 h (lead) → 16 h ; L6 7 h → 14 h ; L7 16 h → 19 h ; recette Docker chez Jerem mar. 19 h. Itération 2 : recadrage chef mer. 9 h. | ~20 h de bout en bout. |

## Alignement sur les contrats figés par le lead (lun. 2 nov. 22 h 45)

Le lead a figé `backend/ontoforge/core/` (onto_model, shapes_model, pg_model, project) et `docs/CONTRACTS.md` (API + signatures de service + propriétaires) ; les agents travaillent déjà en parallèle. Les contrats de lot `lots/L*.md` deviennent des **contrats d'acceptation et de revue** de ce travail en cours.

| ID | Date | Décideur | Décision | Justification / impact |
|---|---|---|---|---|
| D-028 | 2026-11-02 | lead (acté par chef) | **`docs/CONTRACTS.md` + `backend/ontoforge/core/*.py` sont normatifs.** Ils remplacent D-013 (routers 501 / 36 endpoints), D-017 (générateurs → `dict[str, str]` nom de fichier → contenu), D-019 (stockage `$ONTOFORGE_DATA/projects/<id>/`), D-020 (id `f"{rule}:{subject}"` + suffixe), D-024, D-026 (pas de fixture imposée : chaque générateur construit la sienne dans ses tests). | Un seul contrat, déjà utilisé par les agents. |
| D-029 | 2026-11-02 | coordinateur (acté par chef) | Attribution : w3c → `io/*`, `conformance/*`, `samples/automaint/` ; shacl → `shacl/*`, `samples/automaint/*-shapes*`, `*-data*` ; curiosity → `mapping/profiles/curiosity.py`, `targets/curiosity.py` ; neo4j → `mapping/profiles/neo4j.py`, `targets/neo4j.py` ; query → `targets/graphql.py`, `queries/*` ; lead → `projects/store.py`, `main.py` (routers), `mapping/engine.py`, `mapping/rules/*`, `targets/report.py`, `frontend/**`, `assistant/**`. **D-025 annulée** (pas de réaffectation de L5/L6). | Charge du lead = risque n°1, suivi par le chef (L5/L6). |
| D-030 | 2026-11-02 | chef | Remplace D-011 pour les conventions : espace de noms des exemples **`am: <https://w3id.org/ontoforge/automaint#>`** (celui de l'ontologie piège), samples dans **`samples/automaint/`**. Domaine inchangé : maintenance automobile. | Cohérence avec `samples/trap/`. |
| D-031 | 2026-11-02 | w3c (acté provisoirement par chef) | **Catalogue de règles étendu à 66 règles** (36 d'ARCHITECTURE §4 + 30 ajoutées : C10–C13, D08–D13, K04–K05, O14–O21, R02, A02–A03, M01–M02, G01, I02–I05) et sévérités corrigées **K02 auto → review**, **C05 lost → review** (`samples/trap/expected-findings.yaml`). Le vocabulaire d'identifiants d'options du YAML est **le vocabulaire normatif** des `Option.id`. | Justification attendue dans `journal/L0/review-w3c-catalogue.md` (absent à 22 h 50, cf. revue chef L0) ; ARCHITECTURE §4 à mettre à jour par son propriétaire (lead). |
| D-032 | 2026-11-02 | chef | **Must itération 1** (remplace l'ancienne D-023) : import TTL / OWL (RDF/XML) + shapes SHACL ; conformité de base (DL + lint) + validation SHACL ; moteur de mapping sur **28 règles principales** : C01 C02 C03 C04 C05 C07 · K01 K02 K03 · D01 D02 D04 D05 D06 D07 · O01 O02 O03 O04 O05 O06 O07 O09 O10 · R01 R02 · A01 · N01 ; les 38 autres règles produisent un constat générique **`X00`** (`severity: lost`, sujet = sujet du construct) → aucune perte silencieuse ; les `must_not` du YAML sont exigés dès l'it1 ; générateur **Curiosity complet** (nodes, edges, enregistrement du schéma, connecteur) + **Neo4j DDL** ; rapport de transposition ; front minimal **charger / voir constats / arbitrer / exporter** ; assistant minimal **brouillon d'ontologie depuis un texte**. Le reste → Should (itération 2, vendredi). | Demande de Jerem (D-022) ; BACKLOG.md. |
| D-033 | 2026-11-02 | chef | Horaires cibles (Paris), remplace D-027 : L1 socle → mar. **02 h** ; L2 → mar. **08 h** ; L3 → mar. **11 h** (rapport trap publié 11 h 30, non bloquant) ; L4 → mar. **12 h** ; L5 → mar. **16 h** ; L6 → mar. **16 h** ; L7 recette **16 h → 19 h** ; Docker chez Jerem mar. **19 h**. Itération 2 recadrée par le chef mer. 9 h. | Travail démarré en parallèle à 22 h 45. |

## Revue w3c des contrats de lot (L0, it1 → it2, lun. 2 nov. 23 h)

| ID | Date | Décideur | Décision | Justification / impact |
|---|---|---|---|---|
| D-031bis | 2026-11-02 | lead | **D-031 confirmée** : le lead accepte toutes les corrections du catalogue (`journal/L0/review-w3c-catalogue.md`) — 66 règles de transposition + 7 règles de conformité **W01–W07** (L2), sévérités K02 / C05 en `review`, vocabulaire d'options du YAML normatif. ARCHITECTURE §4 à mettre à jour par le lead. | Fin du caractère provisoire de D-031. |
| D-034 | 2026-11-02 | chef (sur bloquant w3c) | `shacl/validate.py::validate(..., inference: str = "none")` : **pas d'inférence par défaut**, RDFS en option explicite. **CONTRACTS.md §1 à corriger par le lead** (actuellement `"rdfs"`). | En RDFS, `sh:closed` voit les super-propriétés entaillées : trap-shapes × trap.ttl donne 1 violation en `rdfs` ; les 8 violations de trap-data ne sont garanties qu'en `none` (rejoué par chef avec pyshacl 0.29.1). |
| D-035 | 2026-11-02 | chef (sur bloquant w3c) | Format normatif de `Finding.id` : `f"{rule}:{subject_iri}"` (IRI absolue, CONTRACTS §3) ; suffixe `:{property_iri}` pour les constats portant sur une restriction (O09–O17, D13, I04) ; construct anonyme : suffixe `:{sha1(triplet canonique)[:8]}`. Précise le commentaire de `core/pg_model.py` sans changer le modèle. | Ids déterministes indispensables au rejeu des décisions (L3 A5). |
| D-036 | 2026-11-02 | chef | `samples/trap/trap-nondl.ttl` (w3c, L2) : fixture **non-DL** séparée, un cas par règle W01–W05 ; `trap.ttl` reste OWL 2 DL par construction. | Le piège principal ne peut pas servir à tester les erreurs DL. |
- D-L2-01 (lead, 3/11) : validate() SHACL sans inférence par défaut (inference="none"), cf. revue W3C §4.
- D-L4-01 (lead, 3/11) : pas de type Decimal dans PGType pour l'itération 1 ; xsd:decimal → Float (perte signalée) ou String (option). Ajout de Decimal envisagé en itération 2.
- D-L2-02 (lead, 3/11) : codes de conformité = W01..W07 (règles DL) et BP01..BP07 (bonnes pratiques) ; l'oracle expected-findings.yaml est à aligner (W3C-00x → W0x).

## Itération 2 des contrats — alignement sur l'état réel (chef, mar. 3 nov. 03 h)

| ID | Date | Décideur | Décision | Justification / impact |
|---|---|---|---|---|
| D-037 | 2026-11-03 | chef | `samples.py` (lead) **ignore les fichiers `*-nondl.*`** pour le classement des exemples ; `trap-nondl.ttl` reste dans `samples/trap/` (D-036) mais n'est pas chargé par `POST /projects {sample:"trap"}`. Les tests de conformité le lisent par chemin. | `test_repo_samples_listed` rouge : sinon l'exemple `trap` aurait deux ontologies et la recette J2 chargerait un piège non-DL. |
| D-038 | 2026-11-03 | chef | **Pas de fichiers `tests/golden/*`** : les générateurs (curiosity, neo4j, graphql) sont vérifiés par déterminisme, invariants, formes autorisées (regex) et — dès l'ajout des paquets — tree-sitter pour le C#. Les critères « == golden » des lots sont remplacés. | Les agents ont livré des invariants plus robustes que des goldens figés pendant que le moteur bouge. |
| D-039 | 2026-11-03 | chef | **Chemin critique = L3 (moteur).** Jalons : 07 h `analyze` Curiosity sur trap (X00 pour le reste), 09 h deux cibles + décisions, 10 h `report`, 11 h clôture. À 07 h manquant : réduction à 20 règles + `X00` (D-018). L4 clôt à 13 h (intégration), L5/L6 à 16 h. L5 : build vert avant tout nouvel écran. | `engine.py`, `report.py`, `assistant/service.py`, `frontend/scripts/*`, `README.md` absents à 03 h. |
| D-040 | 2026-11-03 | chef | Le Dockerfile ne doit plus installer `openjdk-17-jre-headless` (absent de Debian 13) : action lead, critère L1 A14. HermiT reste Could (US-40). | Bloquerait `docker compose up` chez Jerem. |
| D-041 | 2026-11-03 | chef | L'avance It2 (DSL, EL/QL/RL, reasoner, owl_to_shacl, ingestion Neo4j, GraphQL, traduction, compétence) est **conservée** mais ne rentre pas dans la clôture mardi : les critères It2 de ces modules sont déjà exécutables et rejoués en L7 (A1). | Éviter de défaire du travail vert ; ne pas élargir la recette de mardi. |
- D-L4-02 (lead, 3/11) : conventions PGModel — Materialization.chain = noms d'edges ; propriété IRI marquée source=urn:ontoforge:iri ; clé de repli = IRI (voir CONTRACTS §3).
- D-L13-01 (lead, 3/11) : lève D-L4-01. `PGType` gagne `Decimal`. Curiosity : xsd:decimal → `Decimal` (C# `decimal`, sans perte, plus de constat D05 pour ce type). Neo4j : pas de décimal natif, arbitrage = on garde `Float` avec perte signalée (D05) ; alternatives STRING lexical / INTEGER centimes documentées dans la recommandation. GraphQL : scalaire `Decimal` (chaîne). Requêtes C# : accès `GetDouble` pour Decimal (pas d'API GetDecimal confirmée, À VÉRIFIER).
- D-L8-01 (lead, 3/11) : paramètres serveur (`settings/`, `api/settings.py`, CONTRACTS §4). Clés d'API chiffrées Fernet (cryptography==50.0.2), clé maître `ONTOFORGE_SECRET_KEY` (HKDF) ou `.secret` généré (600) ; jamais renvoyées (`has_key`, `key_last4`). Compatibilité : `settings.json` créé depuis l'environnement au premier démarrage ; sans fichier, l'assistant garde le pilotage par variables d'environnement. `get_provider(provider_id=None)`. Choix : DELETE répond 200 `{deleted,…}` (pas 204) ; l'upload renvoie aussi `content` ; `/assistant/status` conserve ses clés historiques et ajoute `providers`. Test SPARQL/LLM : appels sortants vers l'URL configurée par l'administrateur (pas de filtrage SSRF, outil mono-utilisateur auto-hébergé — à revoir si exposition publique). Les tests `status` existants passent en comparaison de sous-ensemble.
- D-L9-01 (lead, 3/11) : éditeur graphique backend (CONTRACTS §5). Choix : `/ops` répond 200 avec `ok=false` + `errors` par index (le front lit le corps sans exception) ; annuler/rétablir par instantanés des seuls champs modifiés dans `ops-history.json` (bornés à 200) ; périmètre jamais appliqué implicitement (`active_perimeter` = état d'interface) ; constats d'information P00–P03 en `severity: auto` faute de niveau `info` dans le contrat (voir demandes-contrat) ; `api/analysis.py` modifié a minima (`?perimeter`, `run_analysis(p, target, perimeter=None)`). Icône non transmise au PGModel (aucun champ prévu).
- D-L9-02 (lead, 4/11) : demandes de contrat L9 acceptées pour L11 — `NodeType.icon: Optional[str]` (icône transmise au modèle cible et aux diagrammes) ; nouvelle sévérité `info` pour les constats de périmètre (P00–P03), exclue des compteurs auto/review/lost ; champ explicite `OntClass.abstract` envisagé en itération 3.
- D-L15-01 (lead, 4/11) : héritage sous une classe abstraite fusionnée (C04 `merge_into_leaves`) = recopie des propriétés/relations de l'ancêtre dans chaque feuille concrète (`node_targets` traverse les classes repliées jusqu'aux types propres) ; Technician, Garage, Customer, Brand restent des types distincts avec DisplayName ; repli + discriminant (`PartyKind`, `VehicleKind`) seulement sous une racine concrète. Traducteur : filtre discriminant et `type_family` (labels secondaires Neo4j) conservés. Tests : `test_translate.py` (abstract_ancestor / folded_subclass / neo4j_inherited), oracle 100 %.

- D-L14-01 (lead, 4/11) : SHACL piège via projet = 8 violations (oracle inchangé). Cause de la 9e (`ro_2026_0001`, QualifiedMinCount sur `includesOperation`) : l'API passait l'`OntoModel` entier comme `ont_graph` pySHACL, donc **les individus de l'ontologie** (`trap.ttl`, dont `ro_2026_0001` avec `op_oil_change` typé `PreventiveOperation`, sans inférence donc pas `MaintenanceOperation`) étaient fusionnés aux données et validés. Ce n'est pas une perte d'aller-retour : export/import ShapesModel vérifié identique (8). Correction : `shacl.validate` ne fournit que la TBox (individus retirés) ; test `test_trap_with_project_ontology_still_eight`. Docs inchangées sur le nombre (8), note ajoutée dans limites.md et plan de recette.
- D-L14-02 (lead, 4/11) : `POST /decisions/{target}/accept-recommended` n'accepte plus les constats `lost` par défaut (principe : ce qui se perd est arbitré par l'humain) ; `?include_lost=true` pour le mode « tout ». Le front envoie `include_lost=true` seulement si « seulement les constats à arbitrer » est décoché. Tests : `test_accept_recommended.py`.
- D-L14-03 (lead, 4/11) : cosmétiques — classe CSV nommée d'après le fichier (PascalCase singulier) pour les pièces jointes du chat ; entrée Concevoir > Shapes = écran SHACL (onglet shapes), Vérifier > SHACL ouvre l'onglet validation ; écrans et CodeMirror chargés en `React.lazy` (JS initial 621 → 243 ko ; `dist` total reste 2,7 Mo : polices + Krakie 780 ko + CodeMirror chargé à la demande).

## D-L21-01 (7/11, Jerem) : pas de veille mensuelle planifiée pour l'instant
La tâche planifiée proposée dans docs/veille/processus-mise-a-jour.md n'est pas créée. La veille se fait à la demande.

## D-L21-02 (7/11, Jerem) : pas de montée de version, on reste sur une base stable
rdflib 7.1.1, pyshacl 0.29.1, owlrl, React 18 et Vite 5 restent aux versions actuelles. Dependabot peut signaler les mises à jour, mais aucune n'est fusionnée sans décision de Jerem (mises à jour de sécurité comprises : elles sont proposées, puis arbitrées).

## D-L21-03 (7/11, Jerem) : validation Neo4j et Curiosity manuelle
Les fichiers générés (Cypher Neo4j, C# Curiosity) sont validés par Jerem, par import manuel dans Neo4j et dans Curiosity. Pas de testcontainers Neo4j ni de compilation Curiosity automatisée en CI pour l'instant. La CI se limite aux tests backend, au build front et aux recettes.

## D-L19-01 (8/11, query) : graphe par défaut du triplestore local = union dédupliquée matérialisée
Oxigraph 0.5.13 sert `use_default_graph_as_union` et plusieurs `FROM` en multi-ensemble (COUNT = 2 pour un triplet dans deux graphes), écart à SPARQL 1.1 §13. Le graphe par défaut du magasin est désormais reconstruit à chaque écriture (union dédupliquée des graphes nommés), l'option n'est plus utilisée ; plusieurs `FROM` sont fusionnés en ensemble dans un magasin mémoire temporaire du processus fils. `FROM` / `FROM NAMED` remplacent le jeu de données. Coût mesuré dans `journal/L19/fix-it1.md`. CONTRACTS §6.1 et guide §11 mis à jour.

## D-L36-01 (15/11, chef) : rôles génériques de la carte métier, contrat §13 aligné sur L36c
Les rôles par défaut de la carte métier reprenaient presque à l'identique une légende tierce (workspace pro de Jerem, exclu du dépôt). Ils sont remplacés par un jeu propre à OntoForge (`main`, `component`, `hub`, `lookup`, `context`, `reference`, `document`, `settings`), avec des teintes nouvelles et des heuristiques structurelles plutôt que des mots métier. Les anciens ids enregistrés sont relus comme leur équivalent (`LEGACY_ROLES`). CONTRACTS §13 décrit aussi désormais `link`, `union`, `meta.skipped`, `meta.n_union`, la conservation des zones vides et les effectifs avec fermeture `rdfs:subClassOf`.

## D-L38-01 (15/11, lead) : Krakie sur l'écran Paramètres, route de chat sans projet
Demande de Jerem : « je veux que Krakie soit également disponible dans les paramètres pour aider à configurer ». `POST /api/assistant/chat` accepte `project_id` absent pour `context.screen = settings` (§14 de CONTRACTS), plutôt qu'une route nouvelle : un seul point d'entrée côté front, même format de réponse, rétrocompatible. Choix de fond : (1) le LLM ne reçoit qu'un instantané non sensible et tout passe par un masquage des secrets, testé ; (2) sans LLM, réponses déterministes par section, car le premier lancement n'a aucun LLM configuré et c'est précisément là qu'on a besoin d'aide ; (3) les actions du mode (`settings_goto`, `settings_test`, `help`) ne modifient aucun réglage, le test réutilise les routes de test existantes ; (4) guide ouvrable hors projet par `#/aide/…`.

## D-L40-01 (15/11, lead, valeurs par défaut à confirmer par Jerem) : projets nominatifs et partage collaboratif
Demande de Jerem (15/11) : « on a normalement une page d'authentification, donc projet nominatif ; on rajouterait bien le fait de pouvoir partager un projet pour faire du collaboratif ». Choix par défaut, que Jerem peut changer :
1. **Propriété** : chaque projet a un propriétaire (le compte qui le crée). Un compte ne voit que ses projets et ceux partagés avec lui ; un projet inaccessible répond 404 (pas 403). Contrôle côté serveur sur toutes les routes qui portent un identifiant de projet, table exhaustive et test qui parcourt toutes les routes.
2. **Partage** : le propriétaire saisit l'identifiant d'un compte existant, avec un rôle « éditeur » ou « lecteur » ; il change le rôle, retire l'accès, transfère la propriété. Un éditeur ne partage ni ne supprime. Identifiant inconnu : message neutre ; 10 recherches par minute.
3. **Réglages globaux** : écriture réservée aux administrateurs (`ONTOFORGE_AUTH_ADMINS`, sinon le premier compte déclaré). Les autres comptes utilisent les fournisseurs sans les voir. Ferme une partie de SEC-03.
4. **Mode local** sans authentification : inchangé, utilisateur implicite « local » propriétaire de tout ; l'écran de partage dit que le partage demande l'authentification.
5. **Migration** : au premier démarrage avec authentification, les projets sans propriétaire vont au premier administrateur ; idempotent.
6. **Collaboratif sans temps réel** : concurrence optimiste (ETag / If-Match, 409 explicite, « recharger et réappliquer »), présence (battement 20 s, expiration 60 s), bandeau « X a modifié le projet » par sondage, journal d'activité.
Précisions prises à l'implémentation : l'`If-Match` est facultatif sur un projet non partagé (scripts et recettes existants) et obligatoire (428) sur un projet partagé ; les administrateurs ne voient pas les projets des autres comptes ; « recharger et réappliquer » ne rejoue que les écritures sans risque d'écrasement (opérations, arbitrages, périmètres, requêtes enregistrées, versions), les autres rechargent seulement ; les montées de starlette et python-multipart restent reportées (D-L21-02). Contrat : CONTRACTS §15. Constat de l'audit du 15/11 : SEC-19 corrigé par L40.

## D-L41-01 (15/11, lead, choix de sécurité par défaut, Jerem peut revenir dessus) : contrôle des adresses sortantes dès que l'authentification est activée
Constat L40-03 de la relecture sécurité : hors `ONTOFORGE_PUBLIC=1`, tout compte connecté pouvait faire émettre au serveur une requête vers une adresse interne ; L40 rend l'usage multi-comptes officiel. Choix par défaut :
1. `netguard` est actif avec `ONTOFORGE_AUTH=password` OU `ONTOFORGE_PUBLIC=1`. Sans authentification (mono-utilisateur local) : comportement d'avant, endpoints locaux autorisés.
2. Option explicite pour les endpoints internes nommés quand l'authentification est active : `ONTOFORGE_EGRESS_ALLOW_INTERNAL` (noms ou adresses, `*.exemple.org` accepté). Variable distincte de `ONTOFORGE_EGRESS_ALLOW` (qui reste une liste de destinations permises, restriction, sémantique inchangée en mode public) pour ne pas changer le sens d'un réglage de déploiement existant. Les adresses de métadonnées (link-local, `fd00:ec2`), multicast et non spécifiées restent refusées même listées ; contrôle après résolution, épinglage et contrôle des redirections inchangés.
3. Les erreurs ne reprennent plus le début de la réponse d'un hôte quand le contrôle est actif, et ne citent ni l'hôte ni l'adresse résolue d'un endpoint enregistré.
Alternative écartée : réserver aux administrateurs les endpoints temporaires en ligne (empêcherait un lecteur de tester un endpoint public). À revoir par Jerem si un usage interne est gêné : lister l'hôte, ou revenir au comportement d'avant en retirant la condition `ONTOFORGE_AUTH` dans `netguard.enabled()`.

## D-L42-01 (15/11, lead, réponses de Jerem à Q-L40-1) : langue par compte, pas de génération par le lecteur, administration des comptes, administrateur sur tous les projets
Jerem a répondu le 15/11 à Q-L40-1 ; ses quatre réponses remplacent les hypothèses (a) à (d) de D-L40-01 :
1. **Langue par compte** : chaque compte choisit fr / en, enregistré côté serveur, appliqué à l'interface, à Krakie et aux textes générés à l'affichage ; le réglage global devient la langue par défaut des nouveaux comptes ; le sélecteur est dans le menu du compte, accessible à tous ; mode local inchangé.
2. **Pas de génération par le lecteur** : `generate/{target}` (et son zip) reclassés en écriture (éditeur, propriétaire ; verrou, `If-Match`, journal d'activité) ; bouton désactivé « lecture seule » ; le lecteur garde la consultation et l'export de l'existant.
3. **Compte admin avec panneau d'administration** : « Administration › Comptes » (lister, créer avec mot de passe provisoire affiché une fois, réinitialiser, désactiver, supprimer avec transfert des projets, promouvoir) ; magasin persistant 600 fusionné avec la configuration (comptes de la configuration non modifiables) ; au moins un administrateur actif ; sessions coupées immédiatement ; journal d'administration sans secret ; limiteur conservé.
4. **L'administrateur voit tous les projets** avec les droits du propriétaire, actions tracées « en tant qu'administrateur ».
Précisions prises à l'implémentation (à confirmer par Jerem si besoin) :
- **Zip de génération** : classé en écriture comme `generate/{target}` (il génère à la volée), alors qu'il n'écrit pas d'historique ; cohérent avec « pas de génération par le lecteur ». Le lecteur exporte l'ontologie et les shapes. Alternative : le laisser en lecture.
- **`GET` qui écrit** : on garde le verbe pour ne pas casser les clients ; le jeton CSRF est exigé pour ces deux routes.
- **Compte de la configuration** : pas de changement de mot de passe depuis l'interface (409 `managed_by_config`) ; « changer son mot de passe pour tout compte » vaut pour les comptes créés dans l'interface. Alternative écartée : un mot de passe du magasin qui masque celui de la configuration, source de surprises quand la configuration change.
- **Suppression d'un compte propriétaire de projets** : transfert obligatoire à un compte actif, jamais de suppression de projets.
- **Traçabilité** : écritures et actions de propriétaire seulement ; les lectures d'un administrateur ne sont pas journalisées (le journal serait noyé). Une suppression de projet par un administrateur va aussi au journal d'administration.
- **Langue** : un compte neuf reçoit la langue globale au moment de sa création ; un compte de la configuration sans choix suit le réglage global.
Contrat : CONTRACTS §17. Pas de montée de version (D-L21-02).

## D-L42-02 (15/11, Jerem) : confirmations sur L42
- Le lecteur n'a pas l'archive zip des fichiers générés (classée avec la génération) ; il garde l'export de l'ontologie et des shapes.
- ~~Les comptes déclarés dans la configuration (.env) ne changent leur mot de passe que par la configuration ; les comptes créés dans l'interface le changent eux-mêmes.~~ **Remplacé le 15/11 par D-L43-01** (tout compte change son mot de passe depuis l'interface).
- Seules les écritures et actions de propriétaire d'un administrateur sur le projet d'un autre sont tracées, pas ses lectures.

## D-L43-01 (15/11, Jerem) : changement de mot de passe pour TOUS les comptes
Demande de Jerem : « donne la possibilité, une fois connecté, de changer de mot de passe », y compris pour les comptes de `ONTOFORGE_AUTH_USERS`. Remplace le point 2 de D-L42-02 (et l'alternative écartée de D-L42-01, désormais retenue).
1. **Masque.** Le changement d'un compte de la configuration écrit un hachage argon2 dans `accounts.json` (`config.<login>.hash`, 600) qui MASQUE celui de la configuration : l'ancien mot de passe de la configuration ne fonctionne plus. Existence, rôle et état restent gérés par la configuration.
2. **Administrateur.** Il peut réinitialiser le mot de passe d'un compte de la configuration (provisoire, à changer à la connexion, même masque) et « revenir au mot de passe de la configuration » (supprime le masque, sessions coupées). Le panneau affiche « mot de passe redéfini dans l'interface ».
3. **Priorité du masque.** Si le hachage de la configuration change (édition du `.env`), le masque reste prioritaire. Pour éviter la surprise (le nouveau mot de passe du `.env` « ne marche pas »), l'empreinte du hachage de la configuration est notée à la pose du masque et le panneau affiche un avertissement tant qu'elle diffère. Remède : « Revenir au mot de passe de la configuration ». Si `accounts.json` est perdu, les mots de passe de la configuration redeviennent valables (documenté dans les limites).
4. **Sessions.** Chaque changement renouvelle `gen` : les autres sessions sont coupées, la courante reçoit une nouvelle session.
5. **Corrections L42** (relecture sécurité) : L42-01 (hachage hors verrou, relecture de `hash`/`gen` sous verrou, 409 `password_changed_meanwhile` ; limiteur `pwd:<login>` 5/min compté sur toutes les tentatives, plus strict que « réussites seulement », avant tout calcul) ; L42-03 (rotation avec archives, `ONTOFORGE_AUDIT_ARCHIVES`, 10 par défaut ; échec d'écriture du journal = action refusée, magasin rétabli) ; L42-05 (champ en `type=password`).
Alternative écartée : refuser le changement tant que la configuration porte un autre hachage (bloque Jerem hors de son propre usage). Contrat : CONTRACTS §17. Pas de montée de version (D-L21-02).

## D-L44-01 (16/11, Jerem) : l'appli sur téléphone, navigation par onglets et modification limitée
Réponses de Jerem à la maquette de la phase 1 du lot L44 (agent « mobile »).
1. **Barre d'onglets du bas : Accueil · Ontologie · Requêtes · Arbitrer · Plus.** « Requêtes » remplace « Carte » ; la carte métier passe en tête de « Plus » ; badge du nombre de points à décider sur « Arbitrer ». Plus de tiroir latéral sur téléphone ; en-tête court (retour, nom du projet, partage) ; le bandeau bleu « consultation » est remplacé par une mention ciblée « Sur ordinateur ».
2. **Modification limitée autorisée sur téléphone**, depuis la fiche (feuille du bas) d'une classe ou d'une propriété : ajouter une sous-classe, ajouter une propriété (attribut ou relation), renommer libellé et commentaire. L'édition lourde reste « Sur ordinateur » (glisser-créer dans le graphe, éditeur de fichiers, grille SHACL, carte métier en édition), signalée dans « Plus » avec « M'envoyer le lien ». Le lecteur reste en lecture seule ; verrou optimiste (`If-Match`) et journal d'activité inchangés (mêmes opérations `ops` que sur ordinateur).
3. **Seuil du téléphone.** Jerem a écrit « ≤ 760 px, à confirmer par le plan » ; le plan retenait 700 px (ou paysage de moins de 500 px de haut). **Retenu : 700 px** (précision prise à l'implémentation, à confirmer par Jerem) : un iPad mini en portrait (768 px) garde la mise en page large avec des cibles tactiles de 44 px, un iPhone ou un Pixel (390 à 430 px) passe en mise en page téléphone. Alternative : 760 px, qui ne change aucun appareil courant.
Précisions prises à l'implémentation :
- **Visite guidée** : ni lancée ni proposée sur téléphone (elle vise le bandeau latéral, absent) ; elle reste sur ordinateur et tablette. Alternative : une visite dédiée au téléphone (hors lot).
- **Krakie** : bouton fixe de 56 px au-dessus de la barre d'onglets et panneau plein écran ; l'aquarium reste sur ordinateur et tablette.
- **Arbitrage** : une carte par point, recommandation présélectionnée, un toucher pour valider ; « Appliquer la recommandation aux N de la règle » avec cinq secondes pour annuler.
- **Pas de montée de version** (D-L21-02) : @xyflow/react 12.8.4, feuille du bas écrite à la main, aucune dépendance ajoutée.

## D-L44-02 (16/11, Jerem) : tablettes en version ordinateur
- Seuil de l'interface mobile confirmé à 700 px de large : téléphones en mode mobile (onglets, fiches du bas) ; iPad et tablettes gardent pour le moment la version ordinateur, avec cibles tactiles de 44 px.

## D-L46-01 (16/11, Jerem) : « lance le tout »
Jerem lance tous les travaux en attente : montée FastAPI / Starlette / python-multipart (lève le report de SEC-09 et, pour cette montée seulement, D-L21-02), dossier de justification et arbitrage par racine (L47), import déterministe SQL / CSV / JSON Schema (L48), bonnes pratiques d'ontologie (L49), finitions mobiles et déploiement automatique préparé (L50). Les commandes sur le compte Google Cloud restent exécutées par Jerem. Lots L46 à L50.

## D-L48-01 (17/11, lot L48, à confirmer par Jerem) : import déterministe SQL / CSV / JSON Schema
- **Sans IA, aperçu obligatoire.** Le résultat est calculé de façon pure ; l'application le recalcule et refuse (409) si l'empreinte diffère de celle de l'aperçu. Les pertes (index, déclencheurs, `CHECK` complexes, mots-clés JSON Schema) sont listées, jamais silencieuses.
- **Nommage.** Propriété courte en camelCase si unique dans tout l'import, sinon préfixée par la classe (indépendant de l'ordre). Table d'association : propriété objet nommée d'après la table.
- **Décisions laissées à l'humain.** Table d'association (relation ou classe réifiée), clé étrangère servant de clé primaire (relation ou sous-classe), colonnes `xxx_id` de CSV. Défaut : la lecture la plus simple (relation).
- **Clés.** Clé primaire et `UNIQUE` sur colonnes non nulles : `hasKey` ; `UNIQUE` nullable : avis seulement. CSV : clé supposée sur une colonne type identifiant (avis `assumed_key`).
- **Types.** `date`, `time`, `duration`, `gYear` ne sont pas dans les types OWL 2 : dégradés (dateTime, string, integer) avec avis. Entiers précis conservés (short, int, long, non signés).
- **Obligatoire d'après l'échantillon CSV** : option, désactivée par défaut (un échantillon ne prouve pas une contrainte).
- **Énumérations `xsd:string`** : littéraux simples, sinon `sh:in` compare mal sous pyshacl.
- **Aperçu hors projet** autorisé à tout compte connecté ; l'écriture exige le droit d'écriture (L40/L42). Les IRI existantes ne sont jamais modifiées.

## D-L49-01 (17/11, w3c) : vocabulaires des bonnes pratiques d'ontologie
Choix pour la fiche d'entité, la dépréciation, la version et l'en-tête (lot L49), tous W3C ou DCMI :
1. **Définition** : `skos:definition` (SKOS Reference §7), `rdfs:comment` accepté (OWL 2 SS §5.5). **Libellés** : `rdfs:label` ou `skos:prefLabel` (SKOS §5) ; W07 accepte désormais les deux.
2. **Auteur, source, en-tête** : DCMI Metadata Terms (`dcterms:creator`, `contributor`, `source`, `title`, `description`, `created`, `modified`, `subject`, `license`). Vocabulaires réutilisés sans import : `dcterms:references` (alternative écartée : `voaf:reliesOn`, hors W3C/DCMI ; `owl:imports` reste réservé aux vrais imports). Dates en `xsd:dateTime` pour rester dans la carte OWL 2 DL (SS §4).
3. **Statut de revue** : `vs:term_status` (Semantic Web Vocabulary Status, vocabulaire publié par le W3C, non normatif, valeurs `unstable`, `testing`, `stable`, `archaic`), utilisé par FOAF et SIOC. Alternatives écartées : `adms:status` (vocabulaire contrôlé externe à gérer), `bibo:status`.
4. **Justification d'une caractéristique** : `skos:editorialNote` (sous-propriété de `skos:note`, SKOS §7), note portée par la propriété. Toute sous-propriété de `skos:note` est acceptée en lecture. Alternative plus précise mais non retenue pour l'éditeur : annotation d'axiome (`owl:Axiom` sur `rdf:type owl:FunctionalProperty`, OWL 2 MAP §2.3.2), conservée telle quelle si elle est importée.
5. **Dépréciation** : `owl:deprecated true` (SS §5.5) + `dcterms:isReplacedBy`, statut `archaic`. A03 devient `review` (une entité dépréciée n'est pas générée par défaut, l'humain peut la garder avec drapeau).
6. **Version** : `owl:versionInfo` SemVer 2.0.0, `owl:versionIRI` = IRI de l'ontologie + `/<version>` (l'espace de noms des termes ne porte jamais la version, SS §3.3), `owl:priorVersion`.
Les règles BP08–BP16 sont des avertissements ou des informations, jamais des erreurs. Contrat : CONTRACTS §19.

## D-L49-02 (17/11, w3c) : règles du diff SemVer entre versions de projet
Règles du contrat L49 appliquées au diff de deux OntoModel : **majeure** = ajout ou retrait de classe, de relation, d'attribut ou de datatype, ou changement d'un axiome qui les définit (hiérarchie, domaine, portée, caractéristiques, restrictions, clés, disjonctions, équivalences, inverses, chaînes), imports, axiomes hors modèle ; **mineure** = libellés, définitions, commentaires ; **correctif** = autres annotations et en-tête. Précisions prises à l'implémentation : la dépréciation est **mineure** (Semantic Versioning 2.0.0 §7 : marquer une fonctionnalité dépréciée incrémente la version mineure) ; un ajout ou retrait d'individu est **mineur** (données de référence, pas le schéma) ; un ajout ou retrait de propriété d'annotation est un **correctif**. Note : le contrat classe l'ajout d'une classe en majeure, plus strict que SemVer (où un ajout compatible est mineur) ; retenu tel quel car un schéma property graph généré change de forme. Alternative : ajout = mineure, retrait = majeure (à confirmer par Jerem, voir questions). Les versions publiées vivent dans `releases.json` ; l'enregistrement passe par une opération d'édition journalisée.

## D-L47-01 (16/11, lead) : constats sans vrai choix reclassés en `auto`
1. **Règle.** Un constat `review` dont l'option recommandée pour la cible ne perd rien, et dont l'autre option consiste seulement à abandonner la contrainte, passe en `auto` (`Finding.auto_reason`). Table `catalog.NO_CHOICE` : D09 (validation, deux cibles) ; O09, D13 et O10 (validation) pour Neo4j ; O09 pour Curiosity seulement quand il ne renforce pas (voir point 6). Jamais un constat `lost` (D-L14-02). Une décision humaine sur un tel constat reste appliquée ; le dossier de justification et le rapport de transposition en gardent la trace.
2. **Écarts d'oracle** (`samples/trap/expected-findings.yaml`) : f-D09a, f-D09b, f-O09a, f-O09b passent de `review` à `auto` pour les deux cibles (dans le piège, O09 est une fonctionnelle et un `max` : ils ne renforcent pas, l'oracle reste valable après it2) ; f-D13, f-O10, f-O10b pour Neo4j seulement (Curiosity reste `review`).
3. **Non reclassés, à dessein.** K02 : l'oracle (D-031bis) le veut `review`, hasKey infère sameAs et l'unicité des valeurs est un renforcement ; ni Curiosity (`uri_key`) ni Neo4j. Règles à une seule option (D03, D10, O03, R01, R02, A02) : elles signalent un risque que l'oracle veut visible (D10 : typage d'origine perdu). Le mécanisme existe (`catalog.SINGLE_OPTION_AUTO`, vide) ; une règle s'y ajoute après relecture de l'expert de la cible.
4. **Correction it1 (revue curiosity)** : pour Curiosity, D13 (some / min / exactly) et O10 sortent de `NO_CHOICE`. Sous OWA, `some` / `min 1` n'obligent pas à connaître la valeur ; le connecteur Curiosity sort en code 2 sur violation, donc exiger la donnée est un renforcement et un vrai choix (rigueur ou tolérance). Pour Neo4j, ce sont des requêtes de détection qui ne bloquent pas le chargement ; le motif le dit (IS NOT NULL Enterprise à décommenter).
5. **Mesure** (automaint, constats `review` + `lost` non décidés), recalculée en it2 : Neo4j 48 → 19 ; Curiosity 42 → **41**. La cible < 25 est tenue sur les constats pour Neo4j seulement ; en décisions groupées (une par racine de hiérarchie, une par règle), 8 pour Neo4j et 9 pour Curiosity (racines Engine, Party, Vehicle ; règles C08, D13, K02, O06, O09, O10). À valider par Jerem : la cible se lit-elle en constats ou en décisions groupées ?
6. **Correction it2 (revue curiosity)** : (a) le générateur Curiosity ignorait la forme restriction `{kind, n}` des validations (il ne lisait que `min`/`max`) : les 10 constats O09 d'automaint sortaient en `NotChecked` alors que le dossier disait « validation », et les D13 `max`/`exactly` sur propriété de données n'étaient pas transposés. `targets/curiosity._bounds` lit maintenant `exactly n` = min n + max n, `max n`, `min n`, `some` = min 1, pour les arêtes et les propriétés ; un scalaire à « au plus une valeur » devient `Guaranteed`. (b) Pour Curiosity, O09 ne reste en `auto` que pour `max` / fonctionnelle ; `exactly n >= 1` contient un minimum (renforcement bloquant, code 2), il revient à arbitrer comme O10. Les dix O09 d'automaint sont des `exactly 1` : ils repassent tous à arbitrer. (c) D09 : une facette `range` sur un scalaire numérique non nullable lisait l'absence (0) comme violation ; le code généré porte une garde de présence (`!= 0 &&`), comme `pattern`, donc D09 reste `auto` avec un motif exact. Alternatives écartées : corriger le texte du motif seulement (refusé : le défaut était dans le générateur).
Alternatives écartées : reclasser aussi K02 (refusé, D-031bis) ; garder D13/O10 en auto pour Curiosity avec la conséquence dans le motif (refusé : cache un vrai choix).

## D-L47-02 (16/11, lead) : trace des décisions et arbitrage par branche
1. **Trace à côté des décisions.** `Project.decisions` ne change pas (format lu par le moteur et par tous les `decisions.json` existants) ; la raison, le compte et la date vivent dans `Project.decision_notes[cible][id]` (`DecisionNote`). Un ancien projet n'a pas de trace : « choix sans raison », auteur et date non renseignés.
2. **`PUT /decisions/{cible}`** garde l'ancien corps plat ; un corps `{decisions, reason, reasons, via}` s'y ajoute (aucun identifiant de constat ne s'appelle `decisions`). Raison en une ligne, 280 caractères au plus (422 au-delà : on refuse plutôt que de tronquer une justification).
3. **Branche.** `Finding.root` (racine de hiérarchie, plus petite IRI s'il y en a plusieurs) pour C02, C03, C04, C10. Route `POST /decisions/{cible}/branch` : décisions individuelles par constat (pas de nouvelle clé `:*`), donc chacune porte sa raison. Sans option : recommandation des constats non décidés, hors `lost`. Avec option : tout constat de la règle qui la propose. Droits : écriture (éditeur, propriétaire), `If-Match` et CSRF comme `PUT /decisions`.

## D-L47-03 (16/11, lead) : dossier de justification
`GET /projects/{pid}/justification/{cible}?format=html|md&lang=` : lecture (droits lecteur), sans écriture ni historique de génération. HTML autonome sans script ni ressource distante, `default-src 'none'` en `<meta>` et en en-tête ; `SecurityHeaders` conserve une politique qui commence par `default-src 'none'` au lieu d'imposer celle de l'application. Markdown : mise en forme, HTML et liens neutralisés. Textes fixes dans la langue demandée (`lang`, sinon interface) ; textes du moteur traduits comme pour les exports ; libellés d'ontologie, noms de compte et raisons restent tels que saisis. Contrat : CONTRACTS §20. Pas de montée de version (D-L21-02).

## D-L49-03 (17/11, Jerem) : un ajout est une version mineure (Q-L49-1)
Réponse de Jerem à Q-L49-1 : l'ajout d'une classe, d'une relation, d'un attribut ou d'un datatype passe en **mineure** (SemVer : ajout compatible). Le retrait et le changement d'un axiome restent majeurs. Remplace la règle d'ajout de D-L49-02. Code : `projects/releases.py` ; doc : guide fr/en, CONTRACTS §19, skills w3c-ontology-conformance et ontology-rapid-design.

## D-L47-04 (17/11, Jerem) : Q-L47-1 close en l'état
Réponse de Jerem : OntoForge est une démo, la question de la mesure (constats ou décisions groupées) est close sans changement. Mesure automaint conservée telle quelle : Neo4j 19 constats (8 décisions groupées), Curiosity 41 (9).

## D-L51-01 (23/11, Jerem) : manuel du développeur
Deux nouveaux agents, expert dev backend (Opus) et expert dev front et intégration (Sonnet), rédigent un manuel du développeur exhaustif dans `docs/dev/`, bilingue fr/en, publié sur GitHub et non intégré à l'appli. Relecture croisée, puis documentaliste et humaniseur. Lot L51.

## D-L52-01 (24/11, Jerem) : corriger les 20 défauts de L51, Bedrock écarté
Jerem lance la correction des 20 défauts relevés par L51, avec une documentation problème / résultat par défaut (`journal/L52/corrections.md`). Le fournisseur Bedrock prévu par D-006 est écarté pour le moment. Les points `À CONFIRMER` du manuel sont reportés.

## D-L53-01 (24/11, Jerem) : corriger DF-B12 et DF-B13
Jerem : « corrige les défauts ». Lot L53 : DF-B12 (traduction de EXISTS / NOT EXISTS / MINUS réduits à un typage), DF-B13 (somme des plafonds mémoire des processus fils sur Cloud Run) et l'installation sans contraintes de deux jobs CI. Les autres choix de `journal/L52/corrections.md` restent ouverts.

## D-L53-02 (24/11, Jerem) : borner le disque du triplestore local par un plafond total et une purge
Sur Cloud Run, le disque du conteneur est en mémoire et compte dans les 2 Gio de l'instance ; les bases du triplestore local n'étaient jamais vidées. Question posée avec quatre options (plafond total, purge des bases inactives, les deux, instance de 4 Gio). Jerem : « Les deux ». Plafond d'espace total (refus 413 au-delà) et purge des bases inactives, les deux réglables ; le budget disque entre dans la somme du README, d'env.yaml et du test.

## D-L54-01 (28/11, Jerem) : site vitrine, ligne éditoriale, nouveaux agents
Jerem : ajouter un webmaster (site sobre et épuré dans le style de curiosity.ai, Krakie très limitée, visuels partagés tôt), un community manager (codes du web, ligne éditoriale et calendrier, « stockons cela pour plus tard ») et un éditorialiste, avec des skills. Modèles : webmaster Opus (travail visuel), community manager et éditorialiste Sonnet. Rien n'est mis en ligne ni publié dans ce lot.

## D-L54-02 (28/11, Jerem) : positionnement, dépôt et licence du site vitrine
Retours sur l'accueil it1 : bouton principal « Essayer en local » ; le site met en avant tout l'aspect modélisation (conception, validation, versions, imports), la transposition vers Curiosity / Neo4j restant un point fort ; ligne éditoriale centrée sur LinkedIn et Instagram. Dépôt GitHub : un compte dédié OntoForge sera créé plus tard (adresse du dépôt en un seul endroit, `{REPO}` dans le calendrier). Licence : aucune pour l'instant (« code source consultable », jamais « open source »). Hébergement : plus tard.

## D-L55-01 (28/11, Jerem) : atelier métier guidé, premiers choix
Un seul scribe ; assistant IA au choix du BA, par projet (l'atelier marche sans IA) ; atelier neutre vis-à-vis de la cible ; compte rendu en Word au format OntoForge (gabarit OntoForge par défaut, personnalisable, par exemple avec un logo, en gardant le format ; logo ou charte chargés à l'exécution, jamais versionnés). Détail : `docs/explorations/atelier-metier.md#reponses-jerem`.

## D-L55-02 (28/11, Jerem) : licence dans l'appli, avec essai gratuit limité
Ajouter au backlog (US-60) un endroit dans l'appli pour saisir une licence, et un mode gratuit d'essai à durée limitée sans licence. À cadrer avant tout lot (durée, fin d'essai, périmètre, vérification hors ligne).

## D-L55-03 (28/11, Jerem) : compte rendu d'atelier en trois formats
Le compte rendu de l'atelier (L59) s'exporte en Word, PDF et Google Docs, au format OntoForge personnalisable (D-L55-01). Google Docs : à cadrer en L59 (envoi vers Google Drive avec conversion, qui demande une connexion au compte Google de l'utilisateur, ou simple .docx à importer) ; rien n'est envoyé sans action explicite de l'utilisateur.

## D-L54-03 (28/11, Jerem) : simplicité à la curiosity.ai, anglais d'abord
« Base-toi sur curiosity.ai, j'aime cette simplicité » : accueil réduit (peu de sections, peu de texte, grands visuels produit), sans rien copier. « Pars sur l'anglais en langue de base pour le site et tout le reste » : site en anglais à la racine et français sous /fr/ ; textes, articles, posts et visuels écrits d'abord en anglais. Interprétation retenue : communication (site, ligne éditoriale, contenus) ; l'appli et sa documentation restent bilingues comme aujourd'hui (confirmé, D-L55-04).

## D-L55-04 (28/11, Jerem) : atelier interactif et vivant ; anglais d'abord pour la communication seulement
« Pour la partie atelier métier, il faut que ce soit interactif et vivant. » L56 ajoute un flux d'événements de séance (mise à jour quasi instantanée de la vue projetée), un minuteur serveur et une file de contributions des participants (propositions, votes, réactions) que le scribe accepte ou rejette ; le modèle n'a toujours qu'un seul scribe. Confirmé aussi : l'anglais d'abord concerne la communication (site, contenus) ; l'appli reste bilingue comme aujourd'hui.

## D-L55-05 (28/11, Jerem) : participants de l'atelier sur leur PC portable
Les experts métier participent depuis leur PC portable (navigateur) : lien d'invitation de séance, prénom seulement, propositions, votes et réactions que le scribe accepte ou rejette. Le téléphone (QR code) reste une option intéressante pour plus tard.

## D-L56-01 (28/11, devback, choix par défaut ; Jerem peut revenir dessus) : atelier métier dans le projet, un seul scribe, promotion par les opérations, atelier vivant
Contrat : CONTRACTS §21. Choix et raisons :
1. **Où** : `Project.workshop` facultatif (absent = projet d'avant L56, rechargé à l'identique), écrit seulement par les routes `/workshop` ; `PUT /projects/{pid}` garde l'atelier existant, pour qu'un client d'avant L56 ne l'efface pas. Le glossaire, les questions, les points ouverts et les règles sont au niveau du projet (une démarche = plusieurs séances), chaque élément porte son origine (séance, phase, auteur).
2. **Un seul scribe** (D-L55-01) : bail par compte ET par onglet (jeton `X-Workshop-Seat`, condensat seul sur disque, dans un fichier annexe), 409 propre ; inactif 15 min, il se reprend ; le propriétaire peut forcer. Le jeton par onglet couvre deux personnes sur le même compte et le mode local, où tout le monde est « local ».
3. **Promotion** : uniquement par `apply_ops` (aucune écriture d'OWL ailleurs), une seule opération ajoutée, `add_enum_value` (portée `DataOneOf` d'une propriété de données, forme de L48), parce qu'aucune opération existante ne posait de valeur d'énumération et que `add_individual` est prévu en L60. `dcterms:source` est un littéral (la propriété est littérale dans la liste `practices.WRITABLE`) ; pour une valeur d'énumération, il est posé sur la propriété porteuse (un littéral ne s'annote pas). Annuler une promotion dans l'éditeur ne touche pas l'atelier : le terme passe en `promotion_state: undone`.
4. **Atelier vivant** (consigne de Jerem du 28/11) : Server-Sent Events plutôt que WebSocket (aucune dépendance, traverse les mandataires HTTP, reconnexion native d'EventSource avec `Last-Event-ID`), sondage court de repli, flux bornés en nombre et en durée (240 s, sous les 300 s de Cloud Run), bus en mémoire (une instance). Minuteur tenu par le serveur et diffusé.
5. **Contributions des participants** : file annexe, jamais dans le modèle ; le scribe accepte ou rejette les propositions ; votes et réactions comptés. Niveau d'accès nouveau `contribute` (le lecteur écrit dans la file seulement). **L'accès sans compte (lien d'invitation, jeton de séance) n'est pas activé** : il ajoute une porte sans authentification devant des données de projet et une exemption dans les gardes d'authentification et de cloisonnement ; il attend la relecture `secu` et la réponse de Jerem à la question encore ouverte sur les comptes des experts (exploration §8, Q2). D'ici là, les experts participent avec un compte lecteur depuis leur navigateur de bureau. Mise à jour du 29/11 : `secu` a validé la conception sous dix conditions (CONTRACTS §21) ; l'accès sans compte reste un lot à venir, non codé.

## D-L57-01 (29/11, Jerem) : choix d'affichage de l'atelier métier
Après les maquettes : votes anonymes sur l'écran projeté (total seulement), prénoms visibles sur le poste du BA ; propositions en attente affichées sur l'écran projeté, marquées « en attente » ; libellés métier suivis du terme technique (« Chose suivie (classe) », « Caractéristique (attribut) », « Lien (relation) », « Valeur de liste »).

## D-L57-02 (29/11, Jerem) : Krakie, collègue virtuel de l'atelier
« Je veux que Krakie soit un vrai acteur de cet atelier, comme un collègue virtuel. » Krakie devient un participant de la séance (présent dans la liste, contributions signées Krakie) au lieu d'un simple panneau sur le poste du BA. Ses propositions passent par la même file que celles des humains : le scribe accepte ou rejette, Krakie n'écrit jamais dans le modèle ; la provenance « proposé par Krakie, accepté par <scribe> » est tracée. Volume réglable par le BA. Sans modèle de langue, Krakie garde ses rôles déterministes (doublons, couverture, désaccords, temps). À concevoir en L58 avec le tableau blanc ; remplace « Krakie jamais projeté » des maquettes.

## D-L57-03 (29/11, Jerem) : Krakie animateur, en option
Le rôle d'animation de Krakie (relancer un participant silencieux, proposer un tour de table, rythmer la séance) est une option que le business analyste active ou non, par séance ; désactivée par défaut. Krakie sur l'écran projeté (Jerem, 29/11 : « part sur cette idée ») : oui en mode actif (avatar et bulles devant tout le monde), poste du BA seul en mode discret, rien en mode silencieux.

## D-L58-01 (29/11, Jerem) : tableau blanc, choix après les maquettes
Les post-it des participants humains vont directement au mur ; seuls ceux de Krakie passent par le bac « en attente » du scribe. Sur l'écran projeté, les post-it de Krakie restent signés « Krakie » (les prénoms humains n'y figurent pas). Gommettes : nombre réglable par le BA, 3 par personne et par phase par défaut.

## D-L57-04 (29/11, Jerem) : réactions « pas d'accord », visibles au choix du BA
Les totaux de réactions (dont « pas d'accord ») sont visibles du BA ; une option du BA, par séance, les rend visibles de tous (participants et écran projeté). Désactivée par défaut.

## D-L58-03 (29/11, Jerem) : l'atelier s'appelle DATA THERAPY ; la Rule Capture Sheet est un livrable
« J'aimerais que l'on appelle l'atelier DATA THERAPY. » La méthode s'appuie sur le Data Therapy Framework V1.1 et la Rule Capture Sheet V1.0, écrits par Jerem (copies de référence dans le projet claude.ai, dossier DataTherapy ; pas dans le dépôt public : exemples métier neutres dans l'appli et la doc). « Garder la partie rule capture sheet : c'est un vrai livrable qui a de la valeur. » Chaque règle capturée devient une fiche structurée (identifiant, domaine, BA, expert, résumé, énoncé « pour un nouveau venu », logique SI / ET SI / ALORS, sources de la condition et de l'action, impact, sévérité, classification des données, remarques), exportable seule ou en lot, et rattachée aux termes et aux sources.

## D-L58-04 (29/11, Jerem) : déroulé Data Therapy et formats de la fiche de règle
Déroulé de l'outil : Cadrage, puis les 4 phases du framework (1 Discovery & Glossary, 2 Draft modeling sur le tableau blanc, 3 Source-to-Concept mapping, 4 Business Rules Capture), puis Restitution ; les exemples, questions et priorités se rangent dans ces phases. Rule Capture Sheet exportée en Word et PDF au gabarit du framework, en JSON (RuleCard) et en brouillon SHACL / SPARQL à relire par l'architecte (pas Google Docs pour la fiche).

## D-L54-04 (29/11, Jerem) : hébergement du site vitrine
Le site sera hébergé sur l'hébergement mutualisé de Jerem (dépôt par FTP/SFTP, fait par Jerem), à l'adresse www.ajlx.fr/ontoforge ; la démo de l'appli reste sur ontoforge.ajlx.fr. Les agents préparent un dossier prêt à déposer (sans `_src/`) et un `.htaccess` ; ils ne manipulent aucun identifiant d'hébergement. La mise en ligne et l'ouverture à l'indexation restent une décision de Jerem.

## D-L58-05 (06/12, Jerem) : la priorisation des questions de compétence vit en phase 1 (Discovery)
Les anciennes phases L56/L57 sont rattachées aux phases Data Therapy (D-L58-04) ; pour `prioritization`, Jerem a tranché : phase 1, Discovery & Glossary. Le serveur migre `prioritization` → `discovery` (séances, minuteurs fusionnés, `origin.phase`) ; les écrans suivent. Les anciens identifiants restent acceptés en entrée. CONTRACTS §22. Validée par Jerem le 06/12 à 23 h 27 (« OK je valide »).

## D-L58-06 (06/12, Jerem) : fiche de règle générique, cinq choix validés tels quels
Validés sans modification, le 06/12 à 23h27 : (1) l'énoncé « pour un nouveau venu » reprend le champ `text` des règles L56/L57 (seul champ obligatoire, une ancienne règle se charge en fiche incomplète) ; (2) l'ALORS distingue `becomes` (inférence, brouillon `sh:SPARQLRule` / `CONSTRUCT`) des contrôles `must_*` (brouillon `sh:SPARQLConstraint`) ; (3) niveaux de classification par défaut : public, interne, confidentiel, restreint (réglables par projet) ; (4) « Data Gap » quand la source de la condition manque, ou que la ligne de matrice liée n'a ni système ni identifiant pivot ; (5) signal « tout est critique » à partir de 3 fiches notées, toutes critiques. La fiche est générique : aucun vocabulaire de domaine ni de client dans le code, les libellés ou les exemples. CONTRACTS §22.1, `journal/L58/rulecard-contrat.md`.

## D-L58-07 (06/12, Jerem) : astuces de l'animateur, déclencheurs et seuils validés tels quels
Seuils : une astuce au plus toutes les 180 s par séance, la même pas avant 15 min ; énoncé de règle « trop long » au-delà de 30 mots ; « question magique » quand il y a moins de 5 règles après 5 min de phase 4 ; participant silencieux = aucun post-it signé de son prénom dans la phase alors que d'autres en ont. L'option animateur reste éteinte par défaut (D-L57-03). Le rythme vit en mémoire (une instance) : il n'est pas dans le `.krk` (D-L59K-01). CONTRACTS §22.2, `journal/L58/animateur-ia-contrat.md`. Validée par Jerem le 06/12 à 23 h 27 (« OK je valide »).

## D-L58-08 (06/12, Jerem) : Krakie avec IA, sorties au bac seulement
Validés tels quels : le brouillon de synthèse arrive au bac « en attente » en 5 post-it au plus (pas de document séparé) ; une définition proposée par l'IA et acceptée va au mur, la reporter dans le terme reste un geste du scribe ; seul le fournisseur `mock` a été exercé, le rendu avec les fournisseurs réels reste À VÉRIFIER. L'IA est éteinte par défaut et l'atelier marche sans elle (D-L55-01) ; rien n'écrit dans le modèle (D-L57-02). CONTRACTS §22.2. Validée par Jerem le 06/12 à 23 h 27 (« OK je valide »).

## D-L58-09 (06/12, Jerem) : compte rendu et panneaux de phase
Validés tels quels : les « décisions » du compte rendu sont déduites des données du projet (points ouverts résolus, arbitrages concept ou attribut, éléments portés au modèle), sans champ « décision » libre ni journal de décisions ; les panneaux « Exemples » et « Priorités » du poste du BA sont retirés (la priorité d'une question reste un réglage de la question, l'exemple et le contre-exemple restent sur la fiche du terme). Corrige la liste de la revue scout F1. Validée par Jerem le 06/12 à 23 h 27 (« OK je valide »).

## D-L58-10 (06/12, Jerem) : liens nommés entre cartes du mur
Demande de Jerem : un lien relie deux cartes quelconques (post-it ou groupe), avec un nom (un verbe) et un sens, tracé par tout participant comme un post-it, retouché par son auteur ou le scribe. Krakie ne trace aucun lien. Réalisation : `board.Link` (`source_kind`, `target_kind`), `journal/L58/liens-contrat.md`, CONTRACTS §22. Validée par Jerem le 06/12 à 23 h 27 (« OK je valide »).

## D-L59K-01 (06/12, prise par devback dans le lot, validée par Jerem) : format d'archive de projet `.krk`
Archive zip à liste blanche exacte de chemins, version de format entière (1), manifeste avec empreinte SHA-256 et taille de chaque fichier, sans compte ni nom de personne. L'import crée toujours un nouveau projet (jamais d'écrasement), propriété de l'importeur, tout ou rien, chaque fichier validé par les modèles puis réécrit. L'export respecte les droits (un lecteur reçoit ce qu'il voit). Les jeux du triplestore local sont exportés en N-Triples et rechargés selon les plafonds de l'instance d'arrivée (refus propre sinon, réimport sans eux proposé). Exclus : partage, journal d'activité, main du scribe, comptes, réglages et secrets, fichiers recalculés. Détail : `journal/L59/krk.md`, CONTRACTS §23. Validée par Jerem le 06/12 à 23 h 27 (« OK je valide »).

## D-L59-01 (07/12, devback, provisoire ; À CONFIRMER par Jerem) : activation de l'IA de l'atelier par un éditeur, avec trace (SEC-L59-02)
En attendant la décision de Jerem, l'activation reste au choix du BA (D-L55-01) : tout éditeur qui tient la main peut activer ou désactiver l'IA du projet, et chaque changement est inscrit au journal d'activité (`ai_enabled`, `ai_disabled`) avec le compte. Autre option, non retenue pour l'instant : la réserver au propriétaire. Le projet importé d'un `.krk` repart avec l'IA éteinte (`krk_ai_reset`). CONTRACTS §23.1 ; question ouverte à Jerem dans `journal/L58/echanges.md`.

## D-L60-01 (07/12, Jerem) : cycle de vie optionnel, activable par séance
L'atelier sert d'abord à cartographier des concepts ; tous n'ont pas de cycle de vie. `Session.lifecycle_enabled` (faux par défaut). Option active : un terme promu porte des états ordonnés et des transitions nommées, la frise d'événements est disponible, le signal « entité fantôme » se lit comme un terme promu sans cycle de vie (et non plus un groupe vide). Option éteinte : ni signal, ni champ exposé, ni astuce qui en parle ; rien n'est perdu. Réalisation : CONTRACTS §22.3, `journal/L60/contrat.md`.

## D-L60-02 (07/12, Jerem) : phases souples et adaptables
Un déroulé par séance (`Session.agenda`) : activer, désactiver, réordonner, durées, libellés, 3 phases personnalisées avec consigne ; modèles « Atelier complet », « Cartographie des concepts », « Express » ; navigation libre ; « Phase n sur N » parmi les phases actives ; migration sans perte (6 phases par défaut).

## D-L60-03 (07/12, Jerem) : pause, clôture, reprise, instantanés (réalise D-L58-05)
Statut `live|paused|closed` ; pause : minuteurs figés, participants suspendus, le scribe garde la main ; clôture : lecture seule et instantané immuable ; réouverture par le scribe ; instantanés manuels, limités, dans le `.krk` et le compte rendu.

## D-L60-04 (07/12, Jerem) : activation de l'IA réservée au propriétaire (remplace D-L59-01)
`ai_enabled` et `ai_excluded_levels` : propriétaire du projet seulement (403 `ai_owner_only`), trace au journal d'activité conservée. Clôt SEC-L59-02 et Q-DOC-16.

## D-L60-05 (07/12, Jerem) : marqueur ≠
Un désaccord ouvert expose sur la vue projetée et la vue participant un marqueur par terme ou carte du mur concernés (identifiants et libellés, jamais de prénom) ; il disparaît à la résolution.

## D-L60-06 (07/12, Jerem) : questions « passeport ou tampon » masquées quand le cycle de vie est éteint
Option éteinte : ces questions du framework n'apparaissent plus (animateur, guide de séance, astuces). Option allumée : inchangées.

## D-L60-07 (07/12, Jerem) : périmètre de l'entité fantôme
Retenu : terme promu en classe (ou relié à une classe) sans cycle de vie, seulement option active. Attribut, relation et valeur de liste ne sont pas visés.

## D-L60-08 (07/12, Jerem) : libellés des deux pauses et déroulé sur téléphone
« Mettre la séance en pause » / « Reprendre la séance » pour la séance ; « Pause du minuteur » / « Lancer le minuteur » pour la phase. Téléphone : lecture du déroulé et changement de phase ; l'édition reste sur tablette et ordinateur.
## D-L61-01 (07/12, demande de Jerem ; forme prise par devback dans le lot) : demandes des participants dans un fichier annexe
Un participant demande une pause, une clarification ou lève la main sur un sujet (terme, post-it, groupe, règle ou sujet libre). Les demandes vivent dans `workshop-requests.json` (comme le tableau blanc), jamais dans `project.json` : un lecteur peut demander sans toucher au modèle ni prendre le verrou d'écriture. Auteur posé par le serveur (compte), `participant_id` facultatif ; statuts `open`, `acknowledged`, `done`, `dismissed` ; file des mains levées par ordre d'arrivée (rang `seq` posé par le serveur). CONTRACTS §22.4, `journal/L61/contrat.md`.

## D-L61-02 (07/12, devback, À CONFIRMER par Jerem) : bornes des demandes
Une demande active (`open` ou `acknowledged`) par type, par compte et par séance ; dix actives par séance ; six créations par minute et par compte ; texte d'une ligne de 120 caractères ; 300 demandes gardées par séance (les plus anciennes terminées partent d'abord). Chiffres choisis pour une salle de 5 à 6 personnes (framework) ; à ajuster après une séance réelle.

## D-L61-03 (07/12, Jerem) : une demande de pause n'arrête rien toute seule
Le BA décide. Depuis la demande, un geste (`POST /requests/{id}/pause-session`) met la séance en pause et passe la demande « traitée ». Une demande de pause faite pendant la pause signifie « reprendre » (`resume: true`) : le même geste reprend la séance.

## D-L61-04 (07/12, Jerem) : demandes autorisées pendant la pause, refusées après la clôture
Pendant la pause de séance, les participants demandent encore (reprise, clarification) et le scribe traite ; le mur reste suspendu (L60). Séance close : 409 `session_closed` pour tous, lecture conservée.

## D-L61-05 (07/12, devback) : astuce « une clarification attend »
Dixième astuce de l'animateur, déterministe : une demande de clarification active depuis plus de 3 minutes. Priorité la plus haute, toutes phases y compris personnalisées, cible `{kind: request}`. La vue projetée signale aussi l'attente (`requests.tip`), par calcul pur, sans dépendre du réglage de Krakie.

## D-L61-06 (07/12, devback) : demandes dans les instantanés, le `.krk` et le compte rendu, sans nom
Instantané : demandes de la séance sans compte ni identifiant de participant. `.krk` : `workshop/requests.json`, modèle validé et bornes rejouées ; un lecteur reçoit ses demandes en clair et celles d'autrui sous pseudonyme. Compte rendu : section « 11. Demandes des participants » (nombres par type et statut, liste avec cible en libellé, texte, statut, heure ; jamais de prénom ni de compte). Le cache des exports suit désormais aussi les fichiers des instantanés et des demandes.

## D-L61-07 (07/12, Jerem) : le texte d'une main levée n'est jamais affiché sur la projection
La vue projetée ne porte que les compteurs, le rang, le statut et le sujet visé (libellé) ; le texte libre de la demande reste visible du scribe seulement. Clôt le « À CONFIRMER » de D-L61-02 sur ce point.

## D-L62-01 (08/12, devfront) : l'atelier affiche la lecture du serveur plus les gestes en cours (mises à jour optimistes)
Cause des 1 à 2 s : trois allers-retours en série après chaque écriture (`reload()` : atelier et file, puis tableau, puis relecture de l'événement du direct). Décision : correctifs purs, absolus et idempotents par-dessus la lecture (`Overlay`), une file par objet avec fusion « dernier mot gagne » (`Outbox`), retour arrière sur refus avec message traduit et annonce `role="alert"`, relecture du seul tableau pour les événements du tableau. Détail : `docs/dev/19-atelier-metier.md#reactivite`. Rejeu silencieux d'un 409 `If-Match` non fait (`À CONFIRMER`).

## D-L63-01 (13/12, Jerem) : projection stricte par séance, active par défaut, réglable
Réglage de séance `strict_scope` (vrai par défaut, y compris pour les séances existantes) : la vue projetée, sa carte, sa file et ses marqueurs ≠, et le compte rendu de séance ne montrent que les éléments nés dans la séance. Éteint : comportement L62 (éléments sans séance d'origine visibles partout). Réglable par le scribe (pas réservé au propriétaire), tracé au journal d'activité, dans le `.krk` et le compte rendu. Migration sans perte : aucune donnée réécrite ; compteur `orphans` pour l'avertissement « N éléments sans séance d'origine sont masqués » et geste explicite « rattacher à cette séance » (`attach-orphans`), pour qu'un ancien projet ne paraisse pas vide sans issue. Les éléments d'une séance supprimée comptent comme orphelins (rattachables).

## D-L63-02 (13/12, Jerem) : « Prendre la main » ouvert aux éditeurs
La reprise forcée de la main n'est plus réservée au propriétaire : tout membre éditeur (BA ou scribe potentiel) peut la prendre ; jamais un lecteur ni un jeton de place prêté (403, test conservé). Garde-fous : confirmation à l'écran (`force: true` explicite), version précise du projet (`If-Match`, `*` refusé), écritures du projet sérialisées, une reprise par projet toutes les 10 s et 5 par compte sur 10 min, événement `scribe.taken_over` (comptes seulement, rien sur l'écran projeté), journal d'activité `scribe_forced`.

## D-L63-03 (13/12, devback) : écritures du glossaire, fichiers dérivés regroupés, mode `direct` non activé
Corps de réponse déjà minimaux (delta), révision par `ETag` ; marqueurs ≠ ajoutés aux réponses des désaccords. Fichiers dérivés (`decisions.json`, `onto.ttl`, `shapes.ttl`) et historique d'annulation écrits avec les autres fichiers de la requête, en parallèle ; `stat` mémorisés par fichier. Objectif < 150 ms non atteint (200 à 215 ms, 150 à 165 ms en mode `direct`) : plancher du modèle (trois allers-retours par écriture atomique) plus l'analyse de `project.json`. Mode `ONTOFORGE_FS_WRITE_MODE=direct` étudié dans la doc gcsfuse, non activé : sûr seulement avec écritures en flux désactivées au montage (À VÉRIFIER sur Cloud Run). Détail : `journal/L63/perf.md`.
