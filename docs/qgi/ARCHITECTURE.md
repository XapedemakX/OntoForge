# QGI : architecture cible du composant de requêtage {#architecture}

QGI (query graph interface, nom de travail, décision D-L70-01 confirmée le 19/12) est la vue « Requêtes » d'OntoForge rendue indépendante : barre libre en langage naturel avec autocomplétion et résultats en direct, phrase guidée (ET / OU / NON, conditions liées), éditeur SPARQL libre, requêtes prédéfinies, bibliothèque de requêtes ; il produit un arbre de requête et du SPARQL. La traduction vers Cypher et Curiosity n'est pas une fonction du composant : elle reste dans OntoForge (décision de Jerem, 2026-12-15, [périmètre](#perimetre)). OntoForge reste le premier client et garde **une seule source** : le composant extrait remplacera l'écran actuel, il ne s'y ajoutera pas.

Statut au 21/12/2026 (détail : [État d'avancement](#avancement)) : L70 a posé le cadrage ; L71 a rendu la référence Python pilotée par le seul vocabulaire JSON (`backend/ontoforge/queries/vocabulary.py`, `backend/ontoforge/queries/guided.py`) et ajouté au contrat les requêtes prédéfinies et les endpoints configurables ; **L72 a livré le cœur TypeScript** (`qgi/packages/core`, [section dédiée](#coeur-ts)), qui rejoue toutes les fixtures au caractère près ; L74 et L75 ont ajouté chez OntoForge les requêtes prédéfinies, les endpoints nommés et les individus chargés à la demande (contrats 0.3.0) ; **L83 et L84 ont livré le composant web `<qgi-view>`** (`qgi/packages/ui`, [section dédiée](#composant-l83)), construit sur le cœur, avec sa page de démonstration autonome (contrat 0.4.0 en L84). L'implémentation de référence reste `backend/ontoforge/queries/` (chapitre [09 du manuel](../dev/09-requetes.md)) : elle fait foi en cas d'écart. Les écrans d'OntoForge (`frontend/src/screens/queries/`) ne consomment encore ni le cœur ni le composant : leur migration est une décision séparée (D-L83-01). Les contrats sont dans `qgi/contracts/`, le jeu de tests communs dans `qgi/fixtures/`, l'inventaire de ce qu'il faut couper dans [COUPLAGE.md](COUPLAGE.md).

Sources lues : `backend/ontoforge/api/queries.py`, `backend/ontoforge/queries/search.py`, `backend/ontoforge/queries/builder.py`, `backend/ontoforge/queries/endpoint.py`, `backend/ontoforge/queries/translate.py`, `backend/ontoforge/ratelimit.py`, `backend/ontoforge/collab/routes.py`, `frontend/src/screens/queries/index.tsx`, `frontend/src/lib/vocabComplete.ts`, `frontend/src/lib/http.ts`, `frontend/src/CodeEditor.tsx`.

## État d'avancement {#avancement}

Relevé au 21/12/2026, vérifié contre le code, les contrats (`qgi/contracts/constants.json` : `contract_version` 0.4.0), les fixtures (`qgi/fixtures/manifest.json`) et `cd qgi && npm test` (cœur : 310 tests ; composant : 108 tests ; aucun `todo`).

| Étape | Lot | État | Contenu et preuve |
|---|---|---|---|
| Cadrage, contrats 0.1.0, fixtures | L70 | fait | schémas JSON, jeu de tests communs généré par `qgi/tools/export_fixtures.py`, test de péremption `backend/tests/test_l70_qgi.py` |
| Référence Python pilotée par le vocabulaire | L71 | fait | `backend/ontoforge/queries/vocabulary.py`, `guided.py`, `predefined.py` ; contrats 0.2.0 (requêtes prédéfinies, endpoints) |
| Cœur TypeScript `@qgi/core` 0.1.0 | L72 | fait | `qgi/packages/core`, 310 tests (277 à la livraison, 310 après L96), rejoue les fixtures au caractère près, comparé à Python par `qgi/tools/compare_ts_py.mjs` ; 103,3 Kio minifié, 37,4 Kio gzip |
| Requêtes prédéfinies, endpoints nommés, configuration d'instance | L74 | fait (chez OntoForge) | `backend/ontoforge/queries/instance_config.py`, `named_endpoints.py`, routes de `backend/ontoforge/api/queries.py`, écran `frontend/src/screens/queries/Predefined.tsx`, contrat HTTP `qgi/contracts/host-proxy.md` ; le cœur fournit les registres et l'exécuteur depuis L72 |
| Individus chargés à la demande | L75 | fait | contrats 0.3.0, `backend/ontoforge/queries/individuals.py`, `individuals_load.py`, cœur (`Vocabulary.withIndividuals`, `parse(…, { picks })`), fixtures `individuals.automaint.json` (27 cas) |
| ET / OU du plus haut niveau, colonnes repliables | L76 | fait (écran d'OntoForge seulement) | `frontend/src/screens/queries/Builder.tsx`, `colsPref.ts` ; aucun changement de contrat ni de cœur : l'arbre est celui de L69 (la sortie `tree_logic` de l'analyse, ET / OU reconstruit par la barre libre, est inchangée) |
| Devinette (prototype « Akinator ») | L77 | backend et écran d'OntoForge seulement, pas extraite dans QGI | `backend/ontoforge/queries/akinator.py`, `akinator_load.py`, `frontend/src/screens/queries/akinator/`, drapeau `ONTOFORGE_AKINATOR` (actif par défaut depuis L85) ; piste : la logique de choix est pure et portable en TypeScript, à décider après avis de Jerem (`lots/L77.md`) |
| Export OGS | L78 | sans lien avec QGI | export Neo4j, voir le journal d'OntoForge |
| Repli texte lisible de la recherche guidée | L86 | fait (cœur et écran) | `qgi/packages/core/src/parse.ts`, `tree.ts` : une valeur de texte devient un critère « contient » avec le texte tapé, jamais un motif d'accents ; fixtures régénérées, 0 écart TypeScript / Python ; décision D-L86-01 (tranchée en L87 et L96) |
| Drapeaux Devinette et Krakie unique | L85 | fait (écran d'OntoForge seulement) | actifs par défaut depuis le 20/12, coupables par `ONTOFORGE_AKINATOR=0` et `ONTOFORGE_KRAKIE_UNIQUE=0` |
| Composant `<qgi-view>` (`qgi/packages/ui`) | L83, L84 | fait (composant), montage dans OntoForge non fait | `qgi/packages/ui` (108 tests), contrat 0.4.0 (politique d'endpoints fournie par l'hôte), recettes `tools/recette/l83_qgi_view.mjs` et `l84_qgi_view.mjs` ; le composant reste sur sa branche et l'écran d'OntoForge n'est pas migré (D-L83-01, étape 7 de l'[ordre d'extraction](COUPLAGE.md#ordre)) |
| Valeurs mixtes, puis motif de repli borné | L87, L89 | fait (cœur et référence) | connues en individus exacts, inconnues en texte (D-L87-01) ; correctifs de revue D-L89-01 à 05 ([individus](#individus)) |
| Valeurs regroupées et libellés surlignés | L95 | fait (cœur, référence, composant) | un seul critère « est l'un de » pour des valeurs connues d'une même variable ; libellés de plusieurs mots (« made by ») surlignés d'un bloc (`qgi/packages/ui/src/reading.ts`) |
| Négation et mots ambigus | L96 | fait (cœur et référence) | « without », « not », « sans », « pas », « non » devant une relation avec valeurs (`NOT EXISTS`) ; mot à la fois classe et individu lu selon la portée de la relation ; libellé de relation écrit en entier (D-L96-01 à 03) ; limites : `journal/L96/defauts.md` |
| Serveur autonome (`qgi/packages/server`) | | à venir | aucun code ; décision D-L70-01 (paquet Python ou service Node) |
| Mode 100 % navigateur | | à venir | triplestore WASM À VÉRIFIER |
| Ouverture et licence | | à venir | licence non choisie, [liste de contrôle](COUPLAGE.md#avant-ouverture) ; noms gardés (D-L70-01, D-L72-01, D-L83-01), disponibilité à vérifier avant toute ouverture |

## Couches {#couches}

```mermaid
flowchart TB
  subgraph Hote[Application hôte]
    H1[Fournisseur de vocabulaire]
    H2[Service : exécution, bibliothèque, assistant, traduction facultative]
  end
  subgraph UI["qgi-ui : élément &lt;qgi-view&gt; (Shadow DOM)"]
    U1[Barre libre + autocomplétion]
    U2[Phrase guidée ET/OU/NON]
    U3[SPARQL libre]
    U4[Résultats, requêtes prédéfinies, bibliothèque]
  end
  subgraph Core["qgi-core (TypeScript, sans DOM)"]
    C1[Vocabulaire : index des libellés]
    C2[Analyse de phrase libre]
    C3[Arbre de requête : validation, bornes]
    C4[Génération SPARQL]
  end
  subgraph Ad[Adaptateurs]
    A1[VocabularyProvider]
    A2[Executor]
    A3[Translator facultatif]
    A4[QueryStore]
    A5[Assistant facultatif]
    A6[I18n]
  end
  UI --> Core
  UI --> Ad
  Core --> A1
  A1 --> H1
  A2 --> H2
  A3 --> H2
  A4 --> H2
  A5 --> H2
```

### Cœur sans interface {#coeur}

`qgi-core`, TypeScript sans dépendance au DOM, exécutable dans un navigateur, Node ou Electron. Il reçoit le vocabulaire en JSON (`qgi/contracts/vocabulary.schema.json`) et ne dépend ni de rdflib ni d'un raisonneur : la navigation (relations valides par classe, sous-classes, attributs filtrables) est **pré-calculée par l'hôte**. Fonctions portées du Python de référence (L72, [cœur TypeScript](#coeur-ts)) :

| Fonction | Référence Python | Contrat |
|---|---|---|
| index et autocomplétion | `backend/ontoforge/queries/search.py::vocab`, `frontend/src/lib/vocabComplete.ts::rank` | `vocabulary.schema.json` |
| analyse de phrase libre | `backend/ontoforge/queries/search.py::parse`, `tokenize`, `logic_tree` | `qgi/fixtures/free-sentences.automaint.json` |
| arbre, validation, bornes | `backend/ontoforge/queries/guided.py::validate_structure`, `lower_logic` | `query-tree.schema.json` |
| SPARQL | `backend/ontoforge/queries/guided.py::to_sparql` | fixtures, champ `sparql` |
| lecture du vocabulaire | `backend/ontoforge/queries/vocabulary.py::Vocabulary` | `vocabulary.schema.json` |
| résultat d'analyse, notes à codes | `backend/ontoforge/queries/search.py::NOTE_CODES` | `analysis.schema.json` |
| liaison des paramètres des requêtes prédéfinies | `backend/ontoforge/queries/predefined.py::bind` | `predefined-queries.schema.json` |
| constantes partagées | `backend/ontoforge/queries/constants.py` | `qgi/contracts/constants.json` |

Hors composant : la traduction Cypher / Curiosity / GraphQL. `backend/ontoforge/queries/translate.py::translate` (près de 2 000 lignes) travaille sur l'algèbre SPARQL de rdflib et sur le modèle property graph (`PGModel`) produit par le moteur d'analyse d'OntoForge : c'est un adaptateur côté serveur d'OntoForge, qui reçoit l'arbre ou le SPARQL produit par le composant ([périmètre](#perimetre)).

### Cœur TypeScript (L72) {#coeur-ts}

Paquet `qgi/packages/core` (nom `@qgi/core`, D-L72-01 ; disponibilité à vérifier avant ouverture) : ESM, types générés par `tsc`, aucune dépendance d'exécution, aucun accès réseau, aucune évaluation dynamique. Mode d'emploi, API et exemples : `qgi/packages/core/README.md`.

| Fichier | Rôle | Port de |
|---|---|---|
| `qgi/packages/core/src/vocabulary.ts` | vocabulaire indexé, domaines et portées effectifs (vrai, faux, indéterminé), navigation, individus chargés à la demande (`withIndividuals`, L75) | `backend/ontoforge/queries/vocabulary.py` |
| `qgi/packages/core/src/parse.ts` | jetons (automate écrit à la main), correspondances, chemins, notes, arbre, reconstruction ET / OU, résolution des individus et `picks` (L75) | `backend/ontoforge/queries/search.py`, `backend/ontoforge/queries/paths.py` |
| `qgi/packages/core/src/tree.ts` | lecture d'un arbre avec valeurs par défaut, validation et bornes, rendu SPARQL (dont `VALUES` pour `as_values`, L75) | `backend/ontoforge/queries/guided.py` |
| `qgi/packages/core/src/text.ts` | translittération, racinisation, distance d'édition unique à plafond explicite, motifs insensibles aux accents | `backend/ontoforge/core/names.py`, `backend/ontoforge/queries/search.py` |
| `qgi/packages/core/src/complete.ts` | autocomplétion pure | `backend/ontoforge/queries/search.py`, `frontend/src/lib/vocabComplete.ts` |
| `qgi/packages/core/src/predefined.ts` | requêtes prédéfinies : `check`, `bind`, accolade du groupe WHERE | `backend/ontoforge/queries/predefined.py` |
| `qgi/packages/core/src/registry.ts` | registre des requêtes prédéfinies : liste filtrée, libellés, formulaire en données, exécution par `id` | `backend/ontoforge/queries/predefined.py` |
| `qgi/packages/core/src/endpoints.ts` | registre des endpoints nommés : liste blanche, défaut, option d'administration | `qgi/contracts/config.schema.json` |
| `qgi/packages/core/src/executor.ts`, `qgi/packages/core/src/protocol.ts` | exécuteur SPARQL 1.1 Protocol : lecture seule, LIMIT, délai, taille, redirections, authentification par l'hôte | `backend/ontoforge/queries/endpoint.py` |
| `qgi/packages/core/src/node.ts` | point d'entrée `@qgi/core/node` : lecture bornée d'un fichier JSON ou YAML | sans objet |
| `qgi/packages/core/src/schema.ts` | point d'entrée `@qgi/core/schema` : validateur interprété des schémas des contrats, chargement strict | `jsonschema` (tests L70, L71) |
| `qgi/packages/core/src/py.ts` | compatibilité Python : points de code, tri, classes Unicode, `repr`, `int()`, `float()` | sans objet |

```mermaid
flowchart LR
  T[Texte saisi] --> N["NFC, 300 points de code"]
  N --> J[Jetons]
  V[Vocabulaire JSON] --> I[Index des termes]
  J --> C[Correspondances]
  I --> C
  C --> A[Arbre de requête]
  A --> S[SPARQL]
  A --> L[Arbre ET / OU]
  C --> R[Notes à codes]
```

Validation (310 tests, `cd qgi && npm test`) : `qgi/packages/core/test/conformance.test.ts` rejoue toutes les fixtures (jetons et positions UTF-16, notes par code et paramètres, arbre, arbre ET / OU, SPARQL au caractère près, requête libre par défaut, liaisons et contrôles des requêtes prédéfinies, individus chargés à la demande) ; `qgi/tools/compare_ts_py.mjs` compare le cœur à la référence sur des entrées générées (phrases perturbées, arbres modifiés, liaisons, contrôles) ; `qgi/tools/check_ts_sparql.py` exécute le SPARQL produit par le cœur sur automaint et compare les comptes.

### Intégration minimale {#integration}

| Environnement | Chargement | Vocabulaire | Exécution |
|---|---|---|---|
| Node 20 ou plus | `import { Vocabulary, parse } from '@qgi/core'` | `Vocabulary.fromJSON(texte)` (8 Mio au plus) | service de l'hôte |
| Navigateur | module ES (`<script type="module">`), sans outil de build | réponse JSON de l'adaptateur `VocabularyProvider` | adaptateur `Executor` (proxy de l'hôte) |
| Electron | comme Node (processus principal) ou comme le navigateur (rendu) | idem | idem |

Exemples complets : `qgi/packages/core/README.md`, section « Intégration minimale ».

### Composant web {#composant}

`qgi-ui` expose un élément personnalisé `<qgi-view>` (nom à confirmer ; un élément personnalisé doit contenir un tiret). **Livré en L83 et complété en L84** (section [Composant web livré](#composant-l83)). Choix de conception : Shadow DOM ouvert, React 18 empaqueté dans un premier temps (celui de l'écran actuel), Preact ou Lit possibles ensuite sans changer le contrat.

- Entrées : attribut `config` (JSON conforme à `config.schema.json`) ou propriété `.config` ; adaptateurs enregistrés par l'hôte sous un nom (`qgi/contracts/adapters.md`).
- Sorties : événements `qgi-*` (`events.schema.json`), `bubbles` et `composed`.
- Thème : variables CSS publiques `--qgi-*` posées sur l'élément ; `config.theme.scheme` clair, sombre ou automatique.
- Icônes : SVG embarqués. Les polices d'icônes posées sur le document (Font Awesome aujourd'hui, `frontend/src/kit/index.tsx::Icon`) ne traversent pas le Shadow DOM.

### Composant web livré (L83) {#composant-l83}

Paquet `qgi/packages/ui` (nom `@qgi/ui`, gardé, D-L83-01) : un module ES unique (`dist/qgi-view.js`, React 18 et le cœur empaquetés), mode d'emploi dans `qgi/packages/ui/README.md`. Il ne réimplémente aucune règle : analyse, arbre, SPARQL, autocomplétion, requêtes prédéfinies, endpoints et exécuteur viennent de `@qgi/core` ; l'édition guidée (`qgi/packages/ui/src/guided.ts`) ne fait que déplacer des nœuds de l'arbre du contrat.

| Point | État en L83 |
|---|---|
| Modes | barre libre, recherche guidée (ET / OU à chaque jointure, groupes, NON, conditions liées, colonnes repliables), SPARQL libre réduit (zone de texte) |
| Individus (L75) | chargés par l'adaptateur `VocabularyProvider.individuals`, relance unique, choix d'un individu ambigu |
| Requêtes prédéfinies, endpoints | `PredefinedRegistry`, `EndpointRegistry`, `SparqlHttpExecutor` du cœur ; endpoint `host` confié à l'exécuteur enregistré sous son `provider` |
| Contrats | configuration validée par `config.schema.json`, événements conformes à `events.schema.json` (vérifiés en test et en recette) |
| Thème, i18n, accessibilité | liste fermée de variables `--qgi-*`, clair / sombre / auto ; catalogues fr / en `qgi.*` ; clavier, ARIA, cibles de 44 px, mouvement réduit |
| Sécurité | aucun HTML injecté, aucune évaluation dynamique, CSP stricte possible (feuille construite), lecture seule avant tout appel |
| Taille | 369,3 Kio minifiés, 116,8 Kio gzip (dont React 137,7 Kio et le cœur 138,9 Kio minifiés) ; L84 : complet 742,5 Kio (237,5 gzip), léger 415,8 Kio (130,2 gzip), découpé 415,0 + 325,1 Kio à la demande (D-L84-01 : complet, confirmé par Jerem le 21/12) ; mesure du 21/12 après L96 : complet 751,8 Kio (241,0 gzip) |
| Non livré | L84 a ajouté bibliothèque, sorties de l'hôte, aperçu en graphe, éditeur SPARQL CodeMirror, valeurs proposées et corrections des revues mobile et sécurité ; restent l'assistant et le montage dans OntoForge (plus tard, décision de Jerem du 20/12) |

Validation : `qgi/packages/ui/test/` (108 tests au 21/12, dont l'aller-retour des 17 arbres L69 au caractère près) ; recette `tools/recette/l83_qgi_view.mjs` sur la page de démonstration (`qgi/packages/ui/demo/`, exécuteur simulé à partir des fixtures).

### Adaptateurs {#adaptateurs}

| Adaptateur | Rôle | Équivalent OntoForge aujourd'hui |
|---|---|---|
| `VocabularyProvider` | vocabulaire, valeurs d'un attribut | `GET /query/search/vocab`, `/query/suggest`, `/query/options`, `/query/values` |
| `Executor` | exécuter un SELECT / ASK, compter | `POST /query/run`, `/query/search/live` (`_executor`) |
| `Translator` (facultatif, hôte) | sorties de l'hôte à partir de l'arbre ou du SPARQL (OntoForge : Cypher, Curiosity, GraphQL) | `POST /query/build`, `POST /queries/translate` |
| `QueryStore` | bibliothèque | `/queries/saved*` (`backend/ontoforge/queries/saved.py`) |
| `Assistant` (facultatif) | question vers arbre, par LLM | `POST /query/nl` (`backend/ontoforge/queries/nl.py`) |
| `I18n` | messages de l'interface | `frontend/src/i18n/fr.json`, clés `q.*` et `qs.*` |

Signatures : `qgi/contracts/adapters.md`.

### Périmètre du composant {#perimetre}

Décision de Jerem (2026-12-15, ajoutée à D-L70-01) : le composant npm n'a besoin que de la barre libre en langage naturel (autocomplétion, résultats en direct), de la phrase guidée (ET / OU / NON, conditions liées) et de l'éditeur SPARQL libre ; il **produit un arbre de requête et du SPARQL**. La traduction vers Cypher et Curiosity n'est nécessaire que dans OntoForge : un adaptateur côté serveur d'OntoForge prend l'arbre ou le SPARQL (`backend/ontoforge/queries/builder.py::build_all`, `backend/ontoforge/queries/translate.py::translate`). Le risque 3 de L70 (traduction liée au serveur) est donc fermé.

| Élément | Dans le composant | Chez l'hôte OntoForge |
|---|---|---|
| Arbre de requête, SPARQL | oui (`outputs` de `config.schema.json`) | revalidation (lecture seule, bornes) |
| Cypher, Curiosity, GraphQL | non | adaptateur `translate`, affiché si `host_outputs` le déclare |
| Fixtures | `tree`, `sparql`, `analysis` | `host_outputs` (référence de l'adaptateur, non exigée du cœur) |
| Endpoint temporaire avec saisie d'un secret dans la page | non | fonction d'OntoForge, hors composant |

## Flux {#flux}

Saisie dans la barre libre avec résultats en direct, en mode « composant embarqué + service » :

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant V as qgi-view
  participant C as qgi-core
  participant S as Service de l'hôte
  participant E as Endpoint ou triplestore
  U->>V: frappe
  V->>C: suggestions (index local du vocabulaire)
  V->>V: pause (100 à 1 500 ms, 300 par défaut)
  V->>C: parse(texte) puis toSparql(arbre)
  C-->>V: jetons, arbre, SPARQL
  V->>S: Executor.run(SPARQL, limite 200, délai 3 s), appel précédent annulé
  S->>S: lecture seule, LIMIT forcé, délai, plafond de débit
  S->>E: requête (secret ajouté côté serveur)
  E-->>S: lignes
  S-->>V: colonnes, lignes, troncature, total
  V-->>U: tableau ; événement qgi-results
```

Différence avec OntoForge aujourd'hui : l'analyse et la génération SPARQL se font côté serveur (`POST /query/search/live`). Dans QGI, elles passent dans le cœur ; le serveur ne reçoit plus que du SPARQL et le revalide (lecture seule, bornes). Le serveur ne doit jamais exécuter un texte d'utilisateur sans cette validation (voir [sécurité](#securite)).

## Modes de déploiement {#deploiement}

```mermaid
flowchart LR
  subgraph M1[1. Embarqué + service]
    A1[Page de l'hôte + qgi-view] -->|HTTPS, cookie ou jeton de l'hôte| B1[Service hôte : qgi-server]
    B1 --> D1[(Endpoint SPARQL / Neo4j / Curiosity)]
  end
  subgraph M2[2. Service autonome]
    A2[Page servie par qgi-server] --> B2[qgi-server]
    B2 --> D2[(Endpoint)]
  end
  subgraph M3[3. 100 % navigateur]
    A3[Page statique + qgi-view] --> W3[(Triplestore WASM en mémoire)]
  end
```

| Mode | Pour qui | Exécution | Secrets | Bibliothèque |
|---|---|---|---|---|
| Embarqué + service | OntoForge, applications tierces | proxy de l'hôte | côté serveur | service de l'hôte |
| Service autonome | équipe sans application hôte | `qgi-server` | côté serveur | `qgi-server` |
| 100 % navigateur | démonstrations, documentation | triplestore WASM (Oxigraph, À VÉRIFIER) | aucun | stockage local du navigateur |

### Embarqué + service {#embarque}

Mode cible d'OntoForge. L'hôte fournit les adaptateurs, son service porte l'authentification, les droits (`backend/ontoforge/collab/routes.py` aujourd'hui) et le plafond de débit (`backend/ontoforge/ratelimit.py`, catégories `search` et `heavy`).

### Service autonome {#autonome}

`qgi-server` sert la page et les routes. Aujourd'hui, seul le Python d'OntoForge existe ; un service séparé suppose de découpler `api/queries.py` du projet OntoForge (`load_project`, paramètres), voir [COUPLAGE.md](COUPLAGE.md).

### 100 % navigateur {#navigateur}

Vocabulaire statique (fichier JSON), exécution par un triplestore compilé en WebAssembly, bibliothèque dans le stockage local. Aucun réseau. Réservé aux démonstrations : volume limité par la mémoire du navigateur, aucune donnée confidentielle. Paquet et API du triplestore WASM À VÉRIFIER avant le lot concerné.

## Versions {#versions}

| Objet | Règle |
|---|---|
| Paquets `qgi-core`, `qgi-ui` | semver ; `0.x` tant que la v1 n'est pas publiée (tout peut changer en mineure) |
| `contract_version` des contrats | semver indépendant du paquet : majeure = champ retiré, renommé ou sens changé ; mineure = champ facultatif ajouté ; correctif = description ou exemple |
| Compatibilité | un composant accepte tout document de même majeure ; il refuse une majeure inconnue avec une erreur `invalid-query` explicite |
| Fixtures | régénérées dans le même commit que le changement de comportement ; un diff de fixture est relu comme du code |
| Historique des contrats | 0.2.0 (L71) ; 0.3.0 (L75 : individus, champs facultatifs) ; 0.4.0 (L84, SEC-L83-01 : `endpoint_policy` retirée de la configuration du composant et déplacée dans `$defs`, fournie par l'hôte par l'adaptateur `endpointPolicy`). Champ retiré d'un document de configuration : rupture limitée à une configuration qui le portait (refusée avec le chemin `/endpoint_policy`), tout autre document 0.2.0 ou 0.3.0 reste lu ; mineure faute de v1 publiée (`0.x`) |

Versions actuelles : contrats `0.4.0` (`qgi/contracts/constants.json`), paquets `@qgi/core` `0.1.0` (`qgi/packages/core/package.json`) et `@qgi/ui` `0.1.0` (`qgi/packages/ui/package.json`) ; `qgi-server` : `0.0.0`, sans code.

`contract_version` est accepté (et ignoré) par `backend/ontoforge/queries/guided.py::GuidedQuery` (réexporté par `builder.py`), qui ignore les champs inconnus : une requête versionnée produit le même SPARQL (`backend/tests/test_l70_qgi.py::test_backend_accepts_a_versioned_tree_unchanged`).

## Sécurité d'un composant embarqué {#securite}

Un composant chargé dans la page d'un tiers hérite des droits de cette page. Règles de conception :

| Règle | Conséquence |
|---|---|
| Aucun secret côté composant | aucun mot de passe, jeton ou clé d'API dans `config`, un attribut, un événement ou le stockage local ; le schéma de configuration refuse tout champ inconnu (`additionalProperties: false`) |
| Exécution par proxy serveur ou par le cœur | un endpoint protégé par un secret de longue durée passe par le service de l'hôte, qui ajoute l'authentification, filtre les adresses sortantes après résolution DNS (`backend/ontoforge/netguard.py` aujourd'hui) et épure les messages d'erreur ; L72 : l'exécuteur du cœur n'appelle directement qu'un endpoint de la liste blanche, avec un jeton de courte durée fourni par l'hôte ([exécution par le cœur](#execution)) |
| Lecture seule | `read_only` vaut toujours vrai en v1 ; l'exécuteur refuse une mise à jour avant tout appel réseau, le serveur revalide (`backend/ontoforge/queries/endpoint.py::query_form`) |
| Bornes | texte 300 caractères, 40 jetons, 200 lignes et 3 s en direct, 5 000 lignes au plus, profondeur 3, 40 nœuds, chemin de 3 relations, valeurs de 200 caractères ; appliquées par le cœur ET par le serveur |
| CSP compatible | pas d'`eval`, pas de script en ligne, pas de style en ligne injecté hors du Shadow DOM ; feuilles de style construites (`adoptedStyleSheets`) ou fichier CSS livré ; liste des origines `connect-src` = celles du service de l'hôte |
| Données non fiables | libellés du vocabulaire, valeurs, résultats et réponses de l'assistant sont affichés comme texte, jamais comme HTML ; une réponse d'assistant est revalidée par le cœur avant affichage |
| Événements sobres | pas de ligne de résultat ni de texte brut d'erreur distante dans un événement (`events.schema.json`) |
| Shadow DOM | isole les styles, pas la sécurité : le script de la page hôte peut lire le composant |

Les variables CSS du thème sont filtrées (`--qgi-*`, sans `;`, `{`, `}`, `<`, `>`) : `config.schema.json`, propriété `theme.tokens`. Depuis L84 (SEC-L83-02), le composant n'applique en plus que les valeurs conformes à la grammaire du jeton (`qgi/packages/ui/src/theme.ts::safeTokenValue`).

## Requêtes prédéfinies {#requetes-predefinies}

Exigence de Jerem (L71) : des requêtes prêtes à l'emploi dans un fichier de configuration. Contrat : `qgi/contracts/predefined-queries.schema.json` ; exemple sur automaint : `qgi/contracts/examples/predefined-queries.example.json` ; référence Python de la liaison : `backend/ontoforge/queries/predefined.py`. Chargement, écran (menu groupé, formulaire de paramètres) et exécution dans OntoForge : L74, section [Configuration d'instance](#configuration-instance).

| Point | Règle |
|---|---|
| Fichier | JSON ; YAML accepté par l'hôte, converti en JSON avant validation ; 256 Kio, 200 entrées, 10 paramètres par entrée, 20 000 caractères de SPARQL |
| Référence | `config.predefined_queries` : nom de ressource résolu par l'hôte (jamais une URL saisie par l'utilisateur, pas de `..`) ou objet en ligne |
| Entrée | `id` stable, libellés et descriptions multilingues, groupe, étiquettes, ordre, arbre (`query-tree`) OU SPARQL, paramètres, endpoint nommé, `auto_run`, `read_only` toujours vrai |
| Paramètres | texte, nombre, date (`xsd:date` ou `xsd:dateTime`), choix dans une liste, valeur du vocabulaire (classe, individu, valeur littérale) ; valeur par défaut, bornes, longueur, nombre entier |
| Liaison dans un arbre | pointeurs JSON (`binds`) ; la valeur typée remplace la valeur pointée, puis le rendu SPARQL l'échappe |
| Liaison dans du SPARQL | la variable `?nom` est liée par une clause `VALUES` insérée en tête du groupe WHERE, termes sérialisés par le cœur ; jamais de concaténation du texte saisi |
| Validation | stricte au chargement : schéma, puis contrôles hors schéma (`predefined.py::check` : identifiants uniques, variable présente, pointeur existant, défaut conforme, endpoint connu) ; chaque erreur donne son chemin JSON (et la ligne pour un fichier YAML, côté hôte) ; un fichier fautif n'affiche aucune requête |

Tests : `backend/tests/test_l71_predefined_queries.py` (schéma, documents refusés, chemins d'erreur, tentatives d'injection, exécution des exemples sur automaint avec comptes attendus).

## Endpoints configurables {#endpoints}

`config.endpoints` liste des endpoints nommés (`id`, libellés, `kind` : `sparql-http` pour SPARQL 1.1 Protocol par le proxy de l'hôte, ou `host` pour un adaptateur d'exécution de l'hôte ; URL, méthode, en-têtes non secrets, délai maximal, limite de lignes, `read_only` toujours vrai, `auth_ref`) ; `default_endpoint` désigne celui par défaut ; les règles fixées par l'hôte (`endpoint_policy`, `$defs/endpoint_policy`) viennent depuis 0.4.0 de l'adaptateur `endpointPolicy` pour le composant, de la configuration d'instance côté serveur.

| Menace | Parade dans le contrat | Parade côté serveur (obligatoire) |
|---|---|---|
| Secret exposé dans la page | aucun champ de secret ; en-têtes `Authorization`, `Cookie`, `X-Api-Key`… refusés ; identifiants dans l'URL refusés ; `auth_ref` n'est qu'un NOM | le proxy résout le nom en secret, côté serveur seulement |
| URL choisie par l'utilisateur final | pas de saisie d'URL, sauf option d'administration `user_urls` de la politique de l'hôte | liste blanche `allowed_hosts` appliquée à chaque appel |
| Un mot nu suivi d'un point cachait `SERVICE` (SEC-L84-01), marques invisibles et libellés non filtrés dans le graphe, les valeurs, la bibliothèque et les sorties de l'hôte (SEC-L84-02), jeton envoyé sur un endpoint non `https:` (SEC-L84-03) | 0.4.0 : `scan` ne garde plus `.` dans un mot nu ; `safeText` partout et filtre étendu ; le cœur refuse `auth_ref` hors `https:` ; l'`AuthProvider` contrôle aussi le schéma de `ctx.origin` | `protocol.ts`, `results.ts`, `endpoints.ts` |
| Liste blanche déclarée par la configuration elle-même (SEC-L83-01) | 0.4.0 : la politique vient de l'hôte (adaptateur `endpointPolicy`), une configuration qui porte `endpoint_policy` est refusée ; l'`AuthProvider` contrôle `ctx.origin` | configuration d'instance du serveur (`$defs/endpoint_policy`) |
| Requête fédérée ou jeu de données par IRI (SEC-L83-03) | `SERVICE`, `FROM`, `FROM NAMED`, échappements `\u` hors chaîne refusés par `queryForm` du cœur | `SERVICE` refusé (403) par `localstore/runner.py::guard` |
| SSRF | adresses internes littérales refusées (localhost, 127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, IPv6 entre crochets, métadonnées cloud) | contrôle après résolution DNS, redirections comprises (OntoForge : `backend/ontoforge/netguard.py`) ; `deny_private_networks` non désactivable en v1 |
| CORS | le composant n'appelle pas un endpoint tiers directement | le proxy de l'hôte est la seule origine de `connect-src` |
| Mise à jour SPARQL | `read_only` constant | revalidation de la forme (SELECT, ASK) et des bornes même si le composant l'a fait (`backend/ontoforge/queries/endpoint.py::query_form`) |
| Injection d'en-tête | valeurs sans retour à la ligne | en-têtes reconstruits par le proxy |

L'endpoint temporaire d'OntoForge, qui fait saisir un secret dans la page (`frontend/src/screens/queries/index.tsx`, `InlineEndpoint` de `backend/ontoforge/api/queries.py`), reste une fonction d'OntoForge hors du composant.

### Exécution par le cœur (L72) {#execution}

Exigence de Jerem (L72) : les requêtes prédéfinies et les endpoints configurables font partie du cœur. Le cœur fournit un registre des endpoints (`EndpointRegistry`), un registre des requêtes prédéfinies (`PredefinedRegistry`) et un exécuteur SPARQL 1.1 Protocol (`SparqlHttpExecutor`, `fetch` injectable) ; un hôte qui a son propre proxy passe par l'adaptateur d'exécution (endpoint `kind: host`).

```mermaid
sequenceDiagram
  participant V as Interface
  participant R as PredefinedRegistry
  participant X as SparqlHttpExecutor
  participant A as AuthProvider de l'hôte
  participant E as Endpoint (liste blanche)
  V->>R: run(id, valeurs)
  R->>R: liaison typée (VALUES ou pointeurs)
  R->>X: run(SPARQL, endpoint)
  X->>X: lecture seule, LIMIT, délai
  X->>A: en-têtes pour auth_ref
  X->>E: POST query= (redirect manual)
  E-->>X: JSON SPARQL (taille bornée)
  X-->>V: colonnes, lignes, troncature
```

| Responsabilité | Cœur | Hôte ou proxy |
|---|---|---|
| Lecture seule (forme, mots clés de mise à jour) | oui, avant tout appel | revalidation côté serveur |
| Liste blanche des hôtes, adresses internes littérales | oui | oui |
| Adresses internes après résolution DNS (SSRF), rebinding | non (le navigateur ne donne pas l'adresse) | proxy côté serveur |
| Redirections | revalidées par le registre, 3 au plus ; refusées si opaques (navigateur) | proxy si l'endpoint redirige |
| CORS | non | l'endpoint, ou le proxy (endpoint `kind: host`) |
| Secret | jamais stocké : en-têtes demandés à l'`AuthProvider` pour une requête | jeton de courte durée, ou secret ajouté par le proxy |
| Délai, lignes, taille de réponse | oui | oui |
| Limite de débit | non | service de l'hôte |

Un proxy de référence pour Node (`qgi/packages/server`) reste une piste : il demande une résolution DNS contrôlée avec épinglage de l'adresse.
## Configuration d'instance d'OntoForge (L74) {#configuration-instance}

OntoForge, premier hôte, lit les requêtes prédéfinies et les endpoints nommés dans un fichier de configuration d'instance (exigences de Jerem : requêtes prédéfinies dans un fichier, endpoints configurables). Code : `backend/ontoforge/queries/instance_config.py` (lecture, validation, `auth_ref`), `backend/ontoforge/queries/named_endpoints.py` (exécution), `backend/ontoforge/api/queries.py::predefined_run` (routes), `backend/ontoforge/api/query_config.py` (administration). Exemple sur automaint : `qgi/contracts/examples/ontoforge-instance.automaint.yaml`.

```mermaid
flowchart LR
  F[query-config.yaml] -->|démarrage ou rechargement| L[instance_config.load]
  L -->|entrée invalide ignorée + avertissement chemin/ligne| A[Administration]
  L --> C[(configuration en mémoire)]
  U[Écran Requêtes] -->|id + valeurs + id d'endpoint| R[POST /query/predefined/id/run]
  R --> C
  R -->|predefined.bind| S[SPARQL lié]
  S --> N[named_endpoints.execute : lecture seule, bornes]
  N -->|host| T[(triplestore du projet)]
  N -->|sparql-http, SSRF strict, auth_ref| E[(endpoint distant)]
```

| Point | Règle |
|---|---|
| Emplacement | `ONTOFORGE_QUERY_CONFIG` ; sinon `query-config.yaml` (puis `.yml`, `.json`) du dossier des données ; absent : écran inchangé |
| Clés | `contract_version`, `predefined_queries` (objet en ligne ou fichier voisin), `endpoints`, `default_endpoint`, `endpoint_policy` ; extensions OntoForge `predefined_access` (identifiants de projets, rôles ; jamais le nom) et `endpoint_access` (requêtes libres par endpoint : fermées par défaut si `auth_ref`, `free_sparql: true` pour les ouvrir) |
| Validation | validateur embarqué `backend/ontoforge/queries/schema_lite.py` sur les schémas copiés dans le paquet, puis `predefined.py::check` ; une entrée invalide est ignorée, avertissement `{fichier, ligne, chemin, message}` ; jamais d'arrêt de l'instance |
| YAML | sans alias, sans étiquette d'objet, dates gardées en texte ; 256 Kio au plus par fichier ; clés en double signalées |
| Endpoints | `host` / `ontoforge` = triplestore du projet ; `sparql-http` : hôte dans `allowed_hosts`, contrôle SSRF strict au chargement et à chaque appel, redirections refusées, réponse bornée ; `endpoints` absent = `project-store` implicite |
| Secrets | `auth_ref` exige `https://` ; résolu par `ONTOFORGE_ENDPOINT_AUTH_<NOM>` ou `…_FILE` (`bearer:…` ou `basic:…:…`), Secret Manager sur Cloud Run ; non résolu = endpoint ignoré ; jamais renvoyé |
| Visibilité | règle `predefined_access` éventuelle, puis, pour un arbre, classes connues du vocabulaire du projet |
| Bornes | lignes `min(demande, max_rows, ONTOFORGE_QUERY_MAX_ROWS)`, délai `min(timeout_s, ONTOFORGE_QUERY_MAX_TIMEOUT_S)`, réponse `ONTOFORGE_QUERY_MAX_RESPONSE_MB` ; débit : famille `heavy` |

Contrat HTTP du proxy d'exécution (routes, corps, codes d'erreur QGI) pour un composant branché sur OntoForge : `qgi/contracts/host-proxy.md`.

Tests : `backend/tests/test_l74_instance_config.py`, `backend/tests/test_l74_predefined_routes.py`, `backend/tests/test_l74_ssrf.py` ; recette : `tools/recette/l74_predefinies.mjs`.

## Individus chargés à la demande (L75) {#individus}

Décision de Jerem (16/12) : remplacer la recherche d'une valeur par expression régulière (`REGEX(STR(?marque), "(r[̀-ͯ]*[eé…)", "i")`) par les IRI d'individus **connus**, sans charger toute la base. D-L75-01 (confirmée le 19/12, révisée par D-L87-01). Le dictionnaire reste le vocabulaire JSON (pas de SKOS, décidé).

Exemple : « vehicle model made by renault or toyota ». Le modèle dit que `madeBy` a pour portée `Brand`. Le serveur charge **une fois** les individus de `Brand`, les garde pour la session ; « renault » et « toyota » deviennent `am:brand_renault` et `am:brand_toyota`, et le SPARQL contient `VALUES ?brand { am:brand_renault am:brand_toyota }` au lieu de la regex.

```mermaid
sequenceDiagram
  participant U as Écran
  participant S as Serveur (_parse)
  participant K as Cache de session
  participant E as Source (triplestore local ou endpoint)
  U->>S: phrase + source (+ choix)
  S->>K: ensembles déjà chargés (compte, projet, source)
  S->>S: parse(vocabulaire + individus)
  alt un mot inconnu suit une relation de portée C, C pas encore chargée
    S->>E: COUNT, puis pages (≤ seuil) ou préfixe (> seuil), mêmes contrôles que /query/run
    S->>K: garde l'ensemble de C
    S->>S: parse (une seule relance)
  end
  S-->>U: SPARQL (VALUES), mots reconnus, notes, choix éventuels
```

| Point | Règle |
|---|---|
| Modèle | classes, propriétés et relations : vocabulaire chargé à l'initialisation, comme avant |
| Quand charger | un mot inconnu suit une relation (portée = classe attendue) ou une classe citée (« brand Toyota ») ; sinon rien (mot seul : repli par texte, inchangé) |
| Quoi | individus de la classe ET de ses sous-classes ; libellés : `rdfs:label`, `skos:prefLabel`, `skos:altLabel`, attributs textuels « nom » de la classe |
| Rapprochement | clé = ASCII, minuscules, suites de lettres et chiffres (« Mann-Filter » = « mann filter », « Citroen » = « Citroën ») ; égalité de clé, jamais de proximité |
| Seuil | classe au plus `ONTOFORGE_INDIVIDUALS_MAX_COMPLETE` individus (20 000 par défaut, borné de 100 à 200 000) : chargement complet par pages de 1 000 ; au-delà : aucune page, recherche par préfixe par mot tapé (`LIMIT 20`, libellés les plus courts d'abord), mots déjà cherchés mémorisés (`looked_up`) |
| Hybride | mot sans individu connu : repli sur la regex actuelle, inchangé. **Mélange connu / inconnu (L87, D-L86-01 A, révise D-L75-01)** : les connues sont lues en individus exacts, seules les inconnues restent en texte ; un groupe OU de la variable (critère `in_values` sur les IRI connues OU un « contient » avec `fold` par mot inconnu), sans changer le contrat ; SPARQL : `FILTER(?v IN (…) \|\| EXISTS { … REGEX(…) })`. Inchangés : homonymes non tranchés, repli texte pour tout, source lente, seuil de chargement (mot pas encore cherché : chargé d'abord) |
| Affichage du repli (L86) | une seule valeur de texte : critère « contient » (ou « égal à ») avec le texte tapé et `fold`, qui rend la même REGEX ; l'écran guidé n'affiche donc jamais le motif d'accents |
| Ambiguïté | deux individus de même clé dans la classe : jamais devinée ; note `ambiguous_individual`, `individual_choices` (candidats), repli par texte ; l'écran propose le choix, renvoyé en `picks` (clé du mot, IRI) ; un choix hors candidats ne tranche rien |
| SPARQL | filtre `in_values` avec `as_values` : `VALUES ?var { … }` dans le groupe de la variable ; dans l'arbre ET / OU, le même filtre redevient une expression ; IRI validées par `_Terms.iri` (aucun libellé n'entre dans le SPARQL) |
| Cache | mémoire du serveur, borné (64 ensembles, 300 000 individus), clé (compte, projet, source, classe), durée de vie 15 min (ensemble vide : 30 s), signature du triplestore local ; détruit à la déconnexion, à la suppression du projet, ou par « Rafraîchir individus » (`refresh_individuals`, `refresh`) |
| Droits | `GET`/`POST /query/individuals` et le chargement des routes de recherche passent par `load_shared` (projet, rôle lecteur), `_executor` (local, endpoint enregistré ou temporaire) ou `_named_executor` (+ `free_sparql_allowed`, revue S-03), lecture seule revalidée, bornes de lignes et de délai, SSRF strict, débit `heavy` ; aucune donnée d'un autre compte ; aucun secret côté page ; journal sobre (classe, comptes, jamais de libellé) |
| Données non fiables | IRI de la réponse validée (500 caractères, `valid_iri`, pas de nœud anonyme), libellés nettoyés (contrôles remplacés, 200 caractères, 8 par individu), affichés comme texte |

Contrat (0.3.0) : `vocabulary.schema.json` (`individuals`), `analysis.schema.json` (`individual_requests`, `individual_choices`, notes `individual_resolved`, `ambiguous_individual`), `query-tree.schema.json` (`as_values`), `events.schema.json` (`qgi-individuals-loaded`, `qgi-individual-ambiguous`), `constants.json` (`individuals`), adaptateur `VocabularyProvider.individuals` (`qgi/contracts/adapters.md`). Cœur TypeScript : `Vocabulary.withIndividuals`, `parse(…, { picks })`. Fixtures : `qgi/fixtures/individuals.automaint.json` (27 cas : résolution, repli, ambiguïté, seuil, libellés et IRI hostiles). Limites : portée d'une relation et classe citée seulement (pas les valeurs d'un attribut texte, ni les mots seuls) ; un libellé absent du triplestore n'est pas résolu ; cache par instance (pas partagé entre instances Cloud Run).

Tests : `backend/tests/test_l75_individuals.py`, `frontend/tests/l75_individuals.test.mjs`, `qgi/packages/core/test/conformance.test.ts` et `property.test.ts`, recette `tools/recette/l75_individus.mjs`.

## Confort de l'écran (L76) et Devinette (L77) {#l76-l77}

Deux lots touchent l'écran Requêtes d'OntoForge sans toucher au contrat ni au cœur : les fixtures, `qgi/tools/compare_ts_py.mjs` et la référence Python n'ont pas changé pour eux.

- **L76** (`lots/L76.md`, D-L76-01) : boutons « ET » / « OU » du plus haut niveau de la phrase guidée (`frontend/src/screens/queries/Builder.tsx`) ; zone « Colonnes, tri et limite » repliable, état mémorisé dans le navigateur (`frontend/src/screens/queries/colsPref.ts`, clé `ontoforge.q.cols.open.v1`) ; style du menu. L'arbre produit est celui de L69 (ET / OU à chaque jointure), donc déjà couvert par `query-tree.schema.json`.
- **L77** (`lots/L77.md`, D-L77-01) : onglet « Devinette », active par défaut depuis L85 (coupable par `ONTOFORGE_AKINATOR=0`). La logique de choix (`backend/ontoforge/queries/akinator.py`) est pure ; elle n'est pas extraite dans QGI et n'a de sens dans le composant que si l'hôte fournit une table de candidats (vocabulaire et individus). Piste, à décider après avis de Jerem.

L83 a livré `<qgi-view>` sans migrer l'écran d'OntoForge : ces éléments restent dans l'écran, en double avec le composant ([COUPLAGE.md](COUPLAGE.md#ecran)).

## Librairies {#librairies}

Versions actuelles, reprises de `frontend/package.json` et `backend/constraints.txt` (licences : [COUPLAGE.md](COUPLAGE.md#licences)).

| Librairie | Version | Couche | Pourquoi |
|---|---|---|---|
| react, react-dom | 18.3.1 | qgi-ui | empaquetés dans `<qgi-view>` (L83) ; Preact ou Lit possibles plus tard |
| @codemirror/* | 6.x (view 6.43.14, state 6.7.6, autocomplete 6.20.4) | écran d'OntoForge, qgi-ui | éditeur SPARQL libre et autocomplétion ; embarqué dans `<qgi-view>` depuis L84 (absent du bundle léger) ; coloration Cypher dans l'écran d'OntoForge seulement |
| cytoscape | 3.30.2 | écran d'OntoForge | aperçu en graphe des résultats ; non embarqué dans `<qgi-view>`, qui dessine son propre SVG borné (L84) |
| rdflib | 7.1.1 | qgi-server | analyse et algèbre SPARQL pour la traduction et la lecture seule |
| pyoxigraph | 0.5.13 | qgi-server | triplestore local (tests, démonstration côté serveur) |
| fastapi | 0.133.0 | qgi-server | routes |
| jsonschema | 4.26.0 (extra `dev` de `backend/pyproject.toml`, L71) | tests | validation des contrats ; références entre schémas par `referencing` |
| typescript | 5.6.3 (développement, `qgi/packages/core/package.json`) | qgi-core | compilation et types ; même version que `frontend/package.json` |
| esbuild | 0.21.5 (développement) | qgi-core, qgi-ui | mesure de la taille empaquetée (`npm run size`), bundle `dist/qgi-view.js` ; même version que celle du front |
| @types/node | 22.20.8 (développement) | qgi-core, qgi-ui | types des tests (`node:test`) |
| @types/react, @types/react-dom | 18.3.12, 18.3.1 (développement) | qgi-ui | types de React ; mêmes versions que `frontend/package.json` |

## Décisions {#decisions}

- D-L70-01 (confirmée par Jerem le 19/12) : pile, nom de travail QGI et nom de l'élément, licence non choisie, versions, périmètre fermé de la v1 ; périmètre resserré le 2026-12-15 par Jerem (traduction hors composant) (`journal/decisions.md`).
- D-L71-01 (confirmée par Jerem le 19/12) : vocabulaire étendu (domaines et portées effectifs, types par classe), notes à codes, positions UTF-16, contrat 0.2.0, requêtes prédéfinies et endpoints.
- D-L72-01 (confirmée par Jerem le 19/12) : nom du paquet `@qgi/core`, alignement écran / serveur (plafond de distance 2 ou 3, mots « mes » / « mon »), ce que le cœur retient, validateur de schémas interprété plutôt qu'ajv.
- D-L74-01 (confirmée par Jerem le 19/12) : fichier de configuration d'instance, endpoints nommés en liste blanche, SSRF strict, `auth_ref` par variable d'environnement.
- D-L87-01 (CONFIRMÉ sur le principe) : valeurs mixtes = connues en individus exacts + inconnues en texte (révise D-L75-01), groupe OU sans changement de contrat.
- D-L75-01 (confirmée par Jerem le 19/12, révisée par D-L87-01) : individus chargés à la demande guidés par la portée de la relation, seuil de 20 000, stratégie hybride (repli sur la regex), ambiguïtés non devinées, contrat 0.3.0.
- D-L76-01 (confirmée par Jerem le 19/12) : confort des requêtes et du menu, turquoise de « Forge » pour le titre de catégorie.
- D-L77-01 (confirmée par Jerem le 19/12) : onglet « Devinette », derrière `ONTOFORGE_AKINATOR`, Krakie comme personnage ; activée par défaut le 20/12 (décision de Jerem, L85) ; extraction dans QGI non décidée.
- D-L83-01 (réponses de Jerem le 20/12) : composant `<qgi-view>` livré sans migration d'OntoForge ; bundle servi par chaque hôte ; composant laissé sur sa branche ; licence pas encore choisie ; migration de l'écran Requêtes plus tard ; nom inchangé, à vérifier avant ouverture.
- D-L84-01 (confirmée par Jerem le 21/12, D-L96-04) : bundle complet livré par défaut.
- D-L84-02 (confirmée sur le principe par Jerem le 20/12) : la politique d'endpoints vient de l'hôte par un adaptateur, contrat 0.4.0.
- D-L86-01 (tranchée : A en L87, B en L96) : « Aller à la recherche guidée » écrit la valeur lisible, jamais un motif d'accents.
- D-L96-01 à D-L96-04 (Jerem, 21/12) : négation comme complément exact ; mot classe et individu lu selon la relation ; libellé de relation écrit en entier (précision « seulement si la relation peut s'appliquer » À CONFIRMER) ; bundle complet.
- D-L65-01, D-L67-01, D-L68-01, D-L69-01 : comportement de la recherche libre et de la phrase guidée, repris tel quel.
- D-018 : la traduction Curiosity reste du pseudo-code `À VÉRIFIER`.
- D-L41-01 : messages d'erreur sans détail d'hôte, adresses sortantes filtrées.

## Pièges et limites {#pieges}

- Logique dupliquée avant même l'extraction : `frontend/src/lib/vocabComplete.ts` réimplémente le repli, la distance d'édition et les mots vides du serveur, avec des écarts figés en L71 (`journal/L71/ecarts-ui-serveur.md`). Les valeurs du serveur sont dans `qgi/contracts/constants.json` ; le cœur TypeScript les lit (`qgi/packages/core/src/generated/constants.ts`, copie contrôlée au build).
- Notes de l'analyse : code stable, paramètres typés, texte dérivé (`analysis.schema.json`) ; comparer les codes. Les notes des traductions (`[perte]`, `[info]`, `[curiosity]`) restent des textes de l'hôte.
- Positions des jetons : `start` / `end` en points de code (écrans actuels) et `start_utf16` / `end_utf16` pour JavaScript ; elles portent sur le texte normalisé NFC et tronqué à 300 caractères.
- L'ordre des listes du vocabulaire départage certains choix (premier domaine, premier type d'un individu, autocomplétion) : un hôte qui trie son vocabulaire peut changer un résultat ambigu.
- Les expressions régulières générées pour le repli d'accents utilisent des plages de marques combinantes ; elles doivent rester acceptées par rdflib, Oxigraph et le moteur cible (test L68 `test_every_generated_sparql_parses_in_rdflib_and_oxigraph`).
- CodeMirror dans un Shadow DOM : passer la racine à l'éditeur (`EditorView`, option `root`) ; en L84 l'éditeur CodeMirror du composant tourne dans le Shadow DOM (`view.root`, `qgi/packages/ui/src/editor/sparql.ts`) ; zone de texte dans le bundle léger.
- Le mode 100 % navigateur n'a ni droits ni plafond de débit : jamais de données réelles.
- Cœur TypeScript : Node suit une version d'Unicode plus récente que Python (17 contre 15.1) ; un caractère attribué entre les deux est une lettre côté TypeScript seulement. JSON.parse ne distingue pas `1.0` de `1` : un nombre écrit `1.0` dans un arbre devient `1` dans le SPARQL du cœur.
- Le cœur reproduit aussi les défauts de la référence (un mot non latin rapproché d'un libellé non latin quelconque, par exemple) : ils sont consignés dans `journal/L72/defauts.md` et se corrigent d'abord en Python, puis dans les fixtures et le cœur.

## Comment ajouter… {#comment-ajouter}

**…un adaptateur.** Décrire l'interface dans `qgi/contracts/adapters.md`, ajouter son nom à `config.schema.json` (`providers`), un exemple dans `qgi/contracts/examples/`, et monter `contract_version` d'une mineure.

**…une sortie de l'hôte (traduction).** Hors composant : étendre `backend/ontoforge/queries/translate.py` (chapitre 09 du manuel), la déclarer dans `config.host_outputs` et l'ajouter aux `host_outputs` des fixtures via `qgi/tools/export_fixtures.py` (`TARGETS`).

**…une requête prédéfinie.** L'ajouter au fichier de l'hôte (exemple : `qgi/contracts/examples/predefined-queries.example.json`), la valider (schéma puis `predefined.py::check`) ; un paramètre de SPARQL est une variable `?nom`, jamais un morceau de texte.

**…un cas de test commun.** L'ajouter au test d'origine (`backend/tests/test_l68_search_or.py`, `backend/tests/test_l69_guided_logic.py`) avec son compte vérifié, puis `python3 qgi/tools/export_fixtures.py` et relire le diff.

**…une langue.** Fournir un catalogue `I18n` (clés `qgi.*`) ; les libellés du vocabulaire viennent de l'hôte, dans toutes les langues qu'il connaît.
