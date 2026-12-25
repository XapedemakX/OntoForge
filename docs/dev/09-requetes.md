# 09. Requêtes : traduction SPARQL, requêtage guidé, endpoints {#requetes}

Le paquet `backend/ontoforge/queries/` fait trois choses : traduire une requête SPARQL écrite sur l'ontologie en requête sur le property graph généré (Cypher, Curiosity, GraphQL) ; construire des requêtes guidées façon Sparnatural, y compris depuis une question en langage naturel ; exécuter une requête en lecture seule sur un endpoint SPARQL ou sur le triplestore local (chapitre [10](10-triplestore-local.md)).

Sources lues : `backend/ontoforge/queries/translate.py`, `backend/ontoforge/queries/builder.py`, `backend/ontoforge/queries/nl.py`, `backend/ontoforge/queries/endpoint.py`, `backend/ontoforge/queries/options.py`, `backend/ontoforge/queries/saved.py`, `backend/ontoforge/queries/competency.py`, `backend/ontoforge/queries/search.py` (L69 : `logic_tree`), `frontend/src/screens/queries/logic.ts`, `backend/ontoforge/api/queries.py`, `backend/ontoforge/api/analysis.py`, `docs/CONTRACTS.md` §6. Traductions exécutées sur `samples/automaint/automaint.ttl`.

## Fichiers {#fichiers}

| Fichier | Responsabilité |
|---|---|
| `backend/ontoforge/queries/translate.py` | `translate(sparql, pg, onto) -> TranslationResult` : SPARQL → Cypher, pseudo-code Curiosity, GraphQL, notes de perte |
| `backend/ontoforge/queries/builder.py` | `GuidedQuery` (racine, étapes, filtres, sélection, tri), `validate_guided`, `to_sparql`, `Suggester` (suggestions pilotées par l'ontologie et les shapes), `build_all`, `guided_from_sparql` |
| `backend/ontoforge/queries/guided.py` | L71 : arbre de requête (`GuidedQuery`, `Cond`…), `validate_structure`, `lower_logic`, `to_sparql` sur un `Vocabulary` ; pur (ni ontologie ni rdflib), réexporté par `builder.py` |
| `backend/ontoforge/queries/vocabulary.py` | L71 : `Vocabulary`, lecture du vocabulaire QGI (`qgi/contracts/vocabulary.schema.json`) : libellés, hiérarchie, domaines et portées effectifs, navigation ; mêmes réponses que `Suggester` |
| `backend/ontoforge/queries/vocabulary_export.py` | L71 : `vocabulary_from_project` (ontologie + shapes → vocabulaire), `project_vocabulary` (cache par instance partagée du projet) |
| `backend/ontoforge/queries/paths.py` | L71 : `_Graph`, `_shortest`, `_var_for`, `_name_prop`, purs, partagés par la recherche et l'assistant |
| `backend/ontoforge/queries/predefined.py` | L71 : requêtes prédéfinies QGI : `check` (contrôles de chargement à chemin JSON), `bind` (liaison typée des paramètres) ; pas encore de route |
| `backend/ontoforge/queries/constants.py` | L71 : constantes partagées (`qgi_constants.json`, copie de `qgi/contracts/constants.json`) |
| `backend/ontoforge/queries/nl.py` | question en langage naturel → `GuidedQuery` : pré-analyse déterministe, LLM facultatif, validation stricte (`sanitize`), repli déterministe ; point d'entrée `interpret` |
| `backend/ontoforge/queries/sparql_lock.py` | verrou unique de l'analyseur SPARQL de rdflib (`parse_query`, `parse_update`, `prepare_query`, `translate_parsed`) ; tout appel au parseur du processus serveur y passe (L53, DF-B17) |
| `backend/ontoforge/queries/endpoint.py` | exécution sur un endpoint SPARQL : `query_form` (refus des mises à jour), `force_limit`, `run_select`, `ping`, `graph_preview` |
| `backend/ontoforge/queries/options.py` | valeurs possibles connues sans endpoint (individus, `owl:oneOf`, `sh:in`, DataOneOf, enum du PGModel) |
| `backend/ontoforge/queries/saved.py` | requêtes sauvegardées (`queries.json` du projet, écriture atomique sous verrou) |
| `backend/ontoforge/queries/competency.py` | 5 à 10 questions de compétence générées depuis le PGModel, traduites par `translate` |
| `backend/ontoforge/api/queries.py` | routes `/api/projects/{pid}/query/*` et `/queries/saved*` |

## Traduction SPARQL → property graph {#traduction}

```mermaid
flowchart LR
  S[SPARQL] --> P[rdflib prepareQuery → algèbre]
  P --> IX[_Index : IRI → types, propriétés, arêtes du PGModel via les champs source]
  IX --> T[_Translator.run : BGP, FILTER, OPTIONAL, UNION, agrégats, chemins]
  T --> CY[Cypher]
  T --> CU[pseudo-code C# Curiosity, À VÉRIFIER]
  T --> GQ[GraphQL si lecture simple]
  T --> N["notes [perte] / [info] / [curiosity] / [graphql]"]
```

- Analyse : `rdflib.plugins.sparql.prepareQuery` (appelé par `queries/sparql_lock.py::prepare_query`, voir les pièges) donne l'algèbre SPARQL ; une requête illisible (ou une mise à jour) donne `supported: false` et une note `[erreur]`, jamais une exception.
- Correspondance IRI → PG (`_Index`) : par les champs `source` du `PGModel` (`NodeType.source`, `PGProperty.source`, `EdgeType.source`), complétés par l'ontologie (inverses, sous-propriétés, sous-classes, transitivité). Avec les multi-labels Neo4j, une classe parente correspond aussi aux sous-types qui portent son label.
- Sous-ensemble traduit (docstring du module) : BGP, FILTER (comparaisons, regex, `CONTAINS`, `STRSTARTS`, `IN`, `BOUND`, `EXISTS`…), OPTIONAL, MINUS, UNION (Cypher), BIND, ORDER BY / LIMIT / OFFSET / DISTINCT, agrégats et GROUP BY / HAVING, chemins `/ | ^ + * ?`, ASK.
- Règle de prudence : une classe ou une propriété absente du PG ne doit jamais produire un motif plus large (sur-ensemble). Le traducteur émet alors un motif qui ne renvoie rien (`false`) et une note `[perte]`. Une classe absente mais dont des sous-classes sont transposées est remplacée par ces sous-classes (note `[info]`, équivaut à une inférence RDFS).
- Sortie : `TranslationResult` (`cypher`, `curiosity`, `graphql`, `notes`, `lossy`, `supported`, `variables`). Les notes sont préfixées `[perte]`, `[info]`, `[curiosity]`, `[graphql]`, `[erreur]` ; `lossy` est vrai dès qu'une note `[perte]` existe.

Exemple exécuté (cible neo4j) : `SELECT ?v ?vin WHERE { ?v a am:Vehicle ; am:vin ?vin . FILTER(STRSTARTS(?vin, "VF")) } ORDER BY ?vin LIMIT 10` donne :

```cypher
MATCH (v:Vehicle)
WHERE v.vin STARTS WITH 'VF'
RETURN v.uri AS v, v.vin AS vin
ORDER BY vin
LIMIT 10
```

Sur la cible neo4j, `am:Vehicle` est portée par trois types de nœuds (`Vehicle`, `ElectricVehicle`, `CombustionVehicle`) qui ont tous le label `Vehicle` (multi-labels) : `backend/ontoforge/queries/translate.py::_Translator.node_pat` fait l'union des types possibles, chacun valant « label » ou « label et valeur du discriminant », et la simplifie ; ici elle se réduit au seul label `:Vehicle`. Plusieurs labels donnent une condition `WHERE (v:A OR v:B)`. Avant L52, ce cas donnait `MATCH (v)` (tous les nœuds, DF-B06). Si un type possible n'avait pas de label (le générateur n'en produit pas aujourd'hui), le motif resterait non filtré avec une note `[perte]`.

### Sous-motifs EXISTS, NOT EXISTS et MINUS {#sous-motifs}

`backend/ontoforge/queries/translate.py::_Translator.sub_condition` traduit le sous-motif de `FILTER EXISTS`, `FILTER NOT EXISTS` (appelé par `exists_pattern`) et de `MINUS` (appelé par `render_block`, `MINUS` étant lu comme `NOT EXISTS`). Pendant la traduction du sous-motif, `_sub_ctx` contient les nœuds déjà liés à l'extérieur :

- Un typage `?v a C` d'un nœud extérieur n'est pas ajouté au type de `?v` : il devient une condition, construite par `type_predicate` avec la même union « label » ou « label et discriminant » que `node_pat`. Sur neo4j, où le chargement pose le label général et le label propre (`targets/neo4j.py`), on obtient `v:ElectricVehicle` ou `NOT v:ElectricVehicle`. Sur curiosity (type aplati), on obtient `(v:Vehicle AND coalesce(v.VehicleKind = 'ElectricVehicle', false))` : grâce au `coalesce`, `NOT …` garde les nœuds sans discriminant. Une classe absente du PG donne `false`, avec la note `[perte]` de `resolve_class`. Un typage incompatible avec les types PG du nœud (`_check_sub_types`, par exemple ElectricVehicle sous CombustionVehicle : aucun type de nœud commun sur neo4j, discriminants différents sur curiosity) garde son prédicat, mais reçoit la même note `[perte]` qu'au niveau principal (intersection non représentable) : `lossy = true`.
- Si le sous-motif ajoute des nœuds ou des relations, la sortie est `[NOT] EXISTS { MATCH … WHERE … }` et les prédicats de type vont dans le `WHERE`.
- Si le sous-motif n'ajoute aucun nœud mais porte des conditions, il est ancré sur un nœud extérieur : `NOT EXISTS { MATCH (v) WHERE v.vin IS NOT NULL AND … }`. Dans un sous-motif, une propriété liée à une nouvelle variable est exigée (`IS NOT NULL`, ou `size(…) > 0` pour une liste), parce que `NOT EXISTS { ?v am:vin ?x }` veut dire « sans vin ».
- Si rien ne se traduit, une note `[perte]` est ajoutée et la condition vaut `false`.
- Sous-motif sur une variable d'`OPTIONAL` qui peut ne pas être liée (condition placée après l'`OPTIONAL MATCH`, `_opt_keys`) : `MINUS` garde la ligne quand la variable n'est pas liée (domaines disjoints, SPARQL 1.1 §18.5), d'où `(v IS NULL OR NOT …)`. `EXISTS` / `NOT EXISTS` évaluent alors le sous-motif sur tout le graphe (§18.6) : pour un typage seul, `CASE WHEN v IS NULL THEN [NOT] EXISTS { MATCH (_any1) WHERE … } ELSE … END`. Dans les autres cas (relation, propriété, `MINUS` qui touche aussi une autre variable), une note `[perte]` est ajoutée.
- Le sous-motif ne déborde pas (DF-B18) : `sub_condition` retire après le rendu les nœuds, propriétés, `BIND` et blocs qu'il a créés. Un `OPTIONAL` dans le sous-motif est ignoré, ce qui est exact pour `EXISTS` / `NOT EXISTS` et pour un `MINUS` dont l'`OPTIONAL` ne lie aucune variable du motif principal ; sinon, une note `[perte]` est ajoutée. Un `BIND` sur une variable du motif principal donne `[perte]`. Une variable propre au sous-motif est hors de portée (SPARQL 1.1 §18.2.1) : pas de colonne avec `SELECT *` ; nommée dans le `SELECT`, elle vaut `null`, avec une note `[info]`.
- Sous `NOT EXISTS` ou `MINUS`, un sous-motif rendu insatisfiable par un élément absent du PG (classe, propriété, nouveau nœud au type absent) donne `false` pour toute la condition, avec une note `[perte]` : une perte ne doit jamais élargir le résultat.
- `MINUS` dont le sous-motif ne partage aucune variable avec le motif principal n'exclut rien (SPARQL 1.1, §8.3.3) : la condition est retirée, avec une note `[info]` (`_Translator.pattern`, DF-B14).
- Pseudo-code Curiosity : un typage seul se traduit par `.Where(n => …)` sur le discriminant (`cs_type_check`). Quand le type du nœud suffit à trancher, le filtre disparaît (toujours vrai) ou devient `.Where(n => false)`. Si le nœud a plusieurs types possibles, ou si le typage vise un autre type de nœud qui porte son label (sous-type multi-labels), une note `[curiosity]` est ajoutée et la sortie est marquée partielle. Un filtre sur un nœud absent de la traversée (nœud d'`OPTIONAL`) n'est pas écrit : note `[curiosity]` et sortie partielle. Plus généralement, tout `FILTER` non traduit en Query API marque la sortie partielle. Tout `EXISTS`, `NOT EXISTS` ou `MINUS` non traduit en C# (par exemple avec une relation) marque aussi la sortie partielle (« Traduction partielle »).
- Garde générique (`translate`, `_EMPTY_MATCH`) : un Cypher qui contient un `MATCH` sans motif, hors chaînes et identifiants entre accents graves (`_CY_STRINGS`), n'est jamais renvoyé. On obtient `cypher = null`, `supported = false` et une note `[perte]`.

Avant L53 (DF-B12), ces sous-motifs donnaient `WHERE [NOT] EXISTS { MATCH  }` (Cypher invalide) sans note. Le typage modifiait aussi le type de la variable extérieure : la classe du sous-motif était perdue, le C# filtrait à l'envers (`NOT EXISTS { ?v a am:ElectricVehicle }` donnait un filtre « = ElectricVehicle ») et des pertes fausses étaient signalées.

La route `POST /api/projects/{pid}/queries/translate` (dans `backend/ontoforge/api/analysis.py::translate`) recalcule le PGModel de la cible puis appelle `translate`.

## Requêtage guidé {#guide}

`backend/ontoforge/queries/guided.py::GuidedQuery` (réexporté par `builder.py`) décrit une « phrase » : `root {var, class_iri}`, `steps` (propriété, sens, classe cible, optionnelle, niée), `filters` (texte, égalité, regex, langue, plages numériques et de dates, liste de valeurs), `select`, `order`, `limit`. `to_sparql` produit du SPARQL 1.1 avec les préfixes de l'ontologie ; `build_all` y ajoute Cypher, Curiosity et GraphQL **en réutilisant `translate`** (pas de second traducteur).

`Suggester` propose, pour une classe, les propriétés sortantes et entrantes valides (domaine et portée, sous-classes, sous-propriétés, unions), les propriétés de données filtrables et les classes cibles, affinées par `sh:class` quand une shape le précise. La route `GET /query/suggest` y ajoute, pour chaque classe cible, le nombre d'individus connus (`options.known_count`).

### Langage naturel {#nl}

`backend/ontoforge/queries/nl.py::interpret` : (1) pré-analyse déterministe des mots de la question contre les libellés, `skos:altLabel` et noms locaux (racinisation simple, petit lexique fr → en) ; (2) si un fournisseur LLM réel est configuré (pas `mock`), envoi d'un résumé compact du schéma (`schema_digest`) et des indices, réponse attendue en JSON `GuidedQuery` ; (3) validation stricte du JSON contre l'ontologie (`sanitize` : étapes corrigées ou retirées, termes écartés dans `unmatched`) ; (4) sinon repli entièrement déterministe (`deterministic` : meilleures classes, plus courts chemins entre classes citées). La question est un texte non fiable : elle est encadrée par `backend/ontoforge/assistant/untrusted.py::fence` avant d'aller au LLM (chapitre [11](11-assistant-krakie.md)). Sans fournisseur exploitable, la route utilise le repli sans erreur.

### Recherche directe {#recherche-directe}

`backend/ontoforge/queries/search.py` (L65, D-L65-01, CONTRACTS §26), sans assistant. `tokenize` découpe la phrase (mots, nombres, opérateurs, textes entre guillemets) en gardant les positions ; `_index` associe à chaque libellé (toutes langues, `skos:altLabel`, nom local découpé) sa clé repliée (`core.names.to_ascii`, minuscules, pluriel -s/-x retiré, mots vides de `nl.STOP` ôtés) ; `_match` prend la plus longue suite de mots (5 au plus) puis, à défaut, un mot d'un libellé composé s'il ne désigne qu'une entité. `parse` construit la `GuidedQuery` : première classe = racine (sinon domaine d'un attribut ou type d'une valeur), classes suivantes par `nl._shortest`, attributs avec opérateur et nombre avant ou après, valeurs connues en `in_values` ; puis `builder.to_sparql`, seul endroit où un texte de l'utilisateur entre dans la requête (échappé). Routes `GET /query/search/vocab`, `POST /query/search/parse` et `/query/search/live` dans `api/queries.py` ; `_executor(..., max_timeout_s)` plafonne le délai (local et distant). Front : `frontend/src/lib/vocabComplete.ts`, `VocabCombo.tsx`, `vocabApi.ts`, `screens/queries/SearchBar.tsx` ; la saisie de l'assistant (`assistant-global/AssistantDock.tsx`) réutilise la même combobox avec `glossary=true`.

```mermaid
sequenceDiagram
  participant U as Saisie
  participant F as SearchBar
  participant B as /query/search/*
  U->>F: frappe
  F->>F: suggestions locales (vocabulaire en cache)
  F->>F: pause (délai 100 à 1 500 ms)
  F->>B: parse (ou live si la case est cochée), requête précédente annulée
  B->>B: tokenize, _match, GuidedQuery, to_sparql
  B-->>F: jetons, SPARQL, résultat (200 lignes, 3 s)
```

L67 (D-L67-01) : tolérance (`STOP`, `PARTICIPLES`, `_loose` avec `osa` et `tolerance`, premier nom pris comme classe, homonymes de relation dans `_Tok.alts`, valeur inconnue après une relation en `regex` par `accent_regex`), total par `count_query`, onglet « Recherche » par défaut et triplestore local par défaut côté front, autocomplétion de `CodeEditor` (`completions`, `lib/sparqlComplete.ts`). Les classes CSS des jetons sont préfixées (`qs-r-<rôle>`, `qs-u-<usage>`) : un nom nu comme `step` ou `class` heurtait des styles globaux.

L71 (D-L71-01) : `parse(texte, vocabulaire, …)` et `vocab(vocabulaire, …)` ne lisent plus que `queries.vocabulary.Vocabulary` ; les routes l'obtiennent par `vocabulary_export.project_vocabulary(load_shared(pid))` (calculé une fois par version de `project.json`). Chaque note est `{code, params, text}` (`search.NOTE_CODES`) : l'API garde `notes` (textes, écran actuel) et ajoute `notes_detail` ; chaque jeton porte aussi `start_utf16` / `end_utf16`. Mots vides, fautes admises et bornes viennent de `qgi/contracts/constants.json`. Équivalence prouvée par `backend/tests/test_l71_vocabulary_reference.py` (73 phrases et 17 arbres rejoués sur le seul fichier de vocabulaire ; réponses de `Vocabulary` égales à celles de `Suggester` sur automaint et trap).

L95 (D-L95-02) : `search._extend_labels`, appelé juste avant `_finish`, prolonge chaque suite de jetons d'une même entité (même rôle, même IRI) par les mots vides voisins encore libres qui continuent un de ses termes (libellés, nom local découpé, libellés alternatifs), mot à mot par `stem` : « made BY », « fabriqués PAR », « HAS model ». Avant, `_key` retirait ces mots de la clé d'index et seul « made » était coloré. Affichage seulement : requête, notes et mots non reconnus inchangés (`test_extension_is_display_only`). Front : `screens/queries/readingSpans.ts` (et `qgi/packages/ui/src/reading.ts`) fusionne les jetons voisins de même rôle, même IRI et même usage, séparés par des espaces, en une seule marque ; positions UTF-16 quand l'API les donne. Port TypeScript : `extendLabels` (`parse.ts`).

L86 à L89, valeurs de texte : une valeur unique devient un critère « contient » (ou « égal à ») avec `fold`, qui garde le texte tapé et donne le même `REGEX` qu'avant ; si la propriété n'est pas textuelle, le filtre `regex` est conservé (`search._text_value_filter`). Valeurs mixtes (L87, D-L87-01) : après une relation, les individus connus sont lus en IRI exactes et seuls les mots inconnus restent en texte, réunis en un groupe OU (`_mixed_filter`) ; au-delà de 18 mots inconnus, ou pour un mot de plus de 200 caractères, tout reste en texte. Une valeur trop longue est tronquée à 200 caractères avec la note `result_widened` (refusée pour « égal à », `_clip_value`). L'attribut « nom » d'une classe (L88, L89, `paths._name_prop`) est, parmi les attributs texte au nom évocateur, le plus proche de la classe (`brandName` avant `displayName` hérité) ; à égalité, le plus petit IRI, quelle que soit la langue.

L96 : la négation (`constants.json`, `negation` : « sans », « pas », « non », « without », « not ») est cherchée avant l'entité (`_neg_before`, mots vides tolérés) et entre une relation et ses valeurs (`_neg_between`). Un pas nié qui porte des critères ou d'autres pas passe dans `logic` comme condition liée niée (`_nest_negations`), car un filtre n'a pas de sens sur une variable niée ; un pas nié seul reste un `Step(negated=True)`. Un mot de négation resté libre devient « non reconnu » dans `_finish`. `_values_by_range` lit un mot classe / individu selon la portée de la relation (individus à charger demandés par `wanted`) ; `_full_labels` préfère la relation dont le libellé est écrit en entier. Limite : une négation devant un attribut sans valeur (« vehicles without mileage ») n'est pas appliquée, elle est signalée.

Une négation qui a reçu sa valeur est fermée (`closed`, SEC-L96-01) : `var_for_class`, `var_for_prop`, `attach` et le choix de la source d'une relation l'ignorent, donc la suite de la phrase porte sur ce qui est cherché. Avec une négation, une relation n'est jamais prise à rebours si une classe citée la porte. Un lien nié dont la valeur est incherchable ou tronquée est retiré et signalé. `_number_op` protège « over 1000 » du rapprochement par faute de frappe.

L97 : une relation suivie d'une valeur (`forward`) n'est plus prise à rebours si une classe citée la porte, sauf si la valeur est elle-même une source de la relation (`subject`). « made by renault made by toyota » donne donc l'intersection.

L97 (D-L97-01) : `search.vocab` donne à chaque classe ses ancêtres (`up`) et à chaque relation ou attribut son domaine et sa portée effectifs (`dom`, `rng` : liste d'unions, toutes requises ; absents si non déclarés ou approchés). `vocabContext` (`frontend/src/lib/vocabComplete.ts`, `qgi/packages/core/src/complete.ts`, même code) lit les mots avant le curseur et `contextFit` classe : 0 convient, 1 possible ou indéterminé, 2 ne s'applique pas. Les correspondances par faute de frappe restent derrière ; sous trois lettres, un début de mot interne aussi. Rien n'est retiré, seul l'ordre change (et donc ce qui tient dans les 8 places). Limite : un domaine donné seulement par une forme SHACL compte comme indéterminé.

L68 : `_value_groups`, `_group_value`, `any_of`, jetons `sep` ; `tests/test_l68_search_or.py::test_every_generated_sparql_parses` fait passer chaque phrase des recettes par rdflib et Oxigraph : toute nouvelle tournure doit y être ajoutée.

Pièges : les positions `start`/`end` des jetons portent sur le texte analysé, pas sur la saisie courante (le front garde ce texte avec l'analyse) ; le repli « un mot d'un libellé composé » parcourt tout l'index (acceptable jusqu'à quelques milliers de libellés, À CONFIRMER au-delà) ; `nl.FR_EN` n'est pas utilisé ici (lexique propre à l'exemple livré).

### Critères combinés : ET, OU, NON, condition liée (L69) {#logique}

`GuidedQuery.logic` (`backend/ontoforge/queries/builder.py`, classe `Cond`) associe à une variable de la phrase un arbre de critères. Il s'ajoute en ET aux `filters` linéaires, qui restent la forme d'avant L69.

| Nœud `Cond.type` | Champs | Sens | Rendu SPARQL (`_Logic.expr`) |
|---|---|---|---|
| `group` | `items`, `ops` (« and » / « or » entre l'élément i et i+1, « and » par défaut), `negate` | combinaison ; ET prioritaire sur OU | chaque suite de « et » entre parenthèses, puis `\|\|` ; NON → `!( … )` |
| `filter` | `filter` (un `QFilter`, `var` ignoré), `negate` | « a au moins une valeur qui… » | `EXISTS { ?s :p ?x . FILTER(…) }` ; NON → `NOT EXISTS` ; sans propriété (« est l'un de ») : `?s IN (…)` |
| `related` | `path` (1 à 3 `PathHop` : propriété, sens, classe), `where` (groupe sur la fin du chemin), `negate` | « dont le modèle est fabriqué par… » | `EXISTS { chemin typé . FILTER(where) }` ; NON → `NOT EXISTS` |

```mermaid
flowchart LR
  E[Builder.tsx : CondBox, GroupView, RelView] --> L[logic.ts : boxToG]
  L -->|tout en ET| F[filters linéaires]
  L -->|sinon| G["logic {var: Cond}"]
  G --> V[validate_guided : _check_logic, bornes]
  V --> W[lower_logic : groupe tout ET → filters]
  W --> S[to_sparql : FILTER parenthésé par variable]
  S --> T[translate : Cypher WHERE AND/OR/NOT + EXISTS]
```

- **Exactitude.** Chaque critère est un `EXISTS`, défini même pour une propriété multivaluée ou absente ; la variable sujet est toujours liée. Aucune expression ne lève donc d'erreur SPARQL : la logique reste à deux valeurs et `!(…)` est la négation exacte (vérifié par `tests/test_l69_guided_logic.py`, cas « non A » et « non (A ou B) »). `UNION` n'est jamais nécessaire.
- **Rétrocompatibilité.** `lower_logic` remet un groupe tout ET de critères simples dans `filters` : le SPARQL est alors identique à celui d'avant L69 (`test_flat_and_tree_lowers_to_linear_filters`). Le front fait de même (`model.ts::toGuided`, `isFlat`) : une requête linéaire enregistrée n'a pas de clé `logic`. `SavedQuery` et l'annexe `queries.json` du `.krk` lisent les deux formes (champ optionnel).
- **Repli de casse et d'accents.** `QFilter.fold` (nouveau, faux par défaut) : « contient » et « égal à » sur du texte passent par `search.accent_regex` (même motif que la recherche libre L68), `REGEX(STR(?x), "…", "i")`, ancré `^…$` pour « égal à ». Le front pose `fold: true` sur tout nouveau critère texte ; une ancienne requête garde `CONTAINS(LCASE(…))`. Un texte sans rien de cherchable (que des symboles) donne 422 « Rien de cherchable ».
- **Bornes** (`builder.py`, D-L69-01) : `MAX_LOGIC_DEPTH` = 3 niveaux de groupes (critères d'un nœud = 1, sous-groupe ou condition liée = +1), `MAX_LOGIC_NODES` = 40 nœuds, `MAX_PATH_HOPS` = 3, `MAX_LOGIC_VALUE` = 200 caractères, `MAX_LOGIC_VALUES` = 100 valeurs ; dépassement → `GuidedError` → 422. Les IRI passent par `_Terms.iri` (IRIREF et PN_LOCAL stricts), les textes par `_Terms.string`. Lecture seule et plafond de débit inchangés.
- **Variables internes** : `_Logic.fresh` (`?brand_1`, `?modelYear_3`…), jamais en collision avec celles de l'utilisateur.
- **Cibles.** Cypher : `translate` rend les `EXISTS` en `EXISTS { MATCH … WHERE … }` et garde `AND` / `OR` / `NOT` parenthésés ; le test compare le nombre de `||`, de négations et de sous-motifs entre SPARQL et Cypher. Curiosity : un `FILTER` avec `EXISTS` n'est pas traduit en Query API (note `[curiosity]`, sortie partielle, `À VÉRIFIER`) : à filtrer en C# après la traversée. GraphQL : pas de requête (lecture non simple).
- **Depuis la barre libre** : `search.logic_tree` (route `parse` et `live`, champ `guided_tree`) transforme chaque filtre « l'une des valeurs » en texte (REGEX en alternance) en groupe OU de critères simples repliés. L95 (D-L95-01, décision de Jerem « un seul groupe coché ») : un `in_values` de plusieurs individus connus reste UN critère « est l'un de » avec toutes ses valeurs (`as_values` faux dans l'arbre), placé dans le groupe de la variable ; avant L95 il devenait un OU de critères à une valeur, affiché comme deux « Brand is one of » à une case cochée chacun. Le OU ne relie donc que des critères différents (connues OU texte d'une valeur inconnue, textes entre eux). Même ensemble de lignes (`test_free_sentence_rebuilds_an_or_tree`, `backend/tests/test_l95_recherche.py`). Port TypeScript : `logicTree` dans `qgi/packages/core/src/parse.ts`. La barre garde sa règle « l'une des valeurs » ; « Reprendre en phrase guidée » (`SearchBar.tsx`) prend `guided_tree` s'il existe.
- **Front** : `frontend/src/screens/queries/logic.ts` (fonctions pures testées par `frontend/tests/l69_guided_logic.test.mjs` : `addTo`, `toggleOp`, `removeAt`, `moveAt`, `groupWithNext`, `ungroupAt`, `mapBox`, `mapCond`, `boxToG`, `condFromG`, `stateText`) ; `Builder.tsx` (`CondBox`, `CondItem`, `GroupView`, `RelView`, `CondAdd`, `Sentence`). Annonces par une région `aria-live` (`data-testid="q-live"`) ; chaque action (bascule, ajout, retrait, déplacement, NON) est un bouton, sans glisser-déposer.

## Exécution sur un endpoint {#endpoints}

`backend/ontoforge/api/queries.py::_executor` choisit l'exécutant : triplestore local (`endpoint: {kind: "local"}`), endpoint temporaire saisi en ligne (`InlineEndpoint`, jamais enregistré ni journalisé) ou endpoint enregistré dans les paramètres (`endpoint_id`, sinon l'endpoint actif ; aucun → 409).

Garde-fous de `backend/ontoforge/queries/endpoint.py` :

| Garde-fou | Implémentation |
|---|---|
| Lecture seule | `query_form` analyse la requête avec le parseur SPARQL de rdflib ; si elle ne se lit qu'en mise à jour → 403, illisible → 422. Aucun appel réseau dans ces cas |
| `LIMIT` | `force_limit` plafonne le `LIMIT` de niveau supérieur à `limit + 1` (ou l'ajoute) ; `_scan` et `_top_level` ignorent commentaires, chaînes, IRI et sous-requêtes. `HARD_LIMIT` = 5000. La ligne de plus sert à détecter la troncature |
| Délai | `timeout_s` de l'endpoint (1 à 300 s, 30 par défaut) ; dépassement → 504 |
| Appels sortants | `make_client` = `netguard.client` : adresses privées refusées et adresse vérifiée après résolution quand la protection est active (chapitre [16](16-securite.md)) |
| Secrets | authentification `basic` ou `bearer` construite par `_auth` ; le secret est chiffré dans les paramètres et n'apparaît dans aucun message |
| Messages d'erreur | avec la protection active, ni le début de la réponse d'un hôte ni l'adresse d'un endpoint enregistré dans l'erreur (D-L41-01) |

`graph_preview` construit un aperçu `{nodes, edges}` (300 nœuds au plus) à partir des colonnes de résultat et des étapes de la requête guidée.

### Requêtes prédéfinies et endpoints nommés (L74) {#predefinies}

Fichier de configuration d'instance lu par `backend/ontoforge/queries/instance_config.py::load` (jamais d'exception : entrée invalide ignorée, `Notice(path, message, line, file)`), gardé en mémoire (`current`, `reload`). Exécution par `backend/ontoforge/queries/named_endpoints.py::execute` : `localstore.runner.guard` (mise à jour et `SERVICE` : 403), SELECT et ASK seulement, bornes `bounds`, puis triplestore du projet (`host`) ou appel HTTP (`sparql-http`) par `netguard.guarded_client(…, strict=True)` : contrôle SSRF sans exemption interne, même en usage local, redirections refusées, `Accept-Encoding: identity`, réponse lue par morceaux et bornée, délai total borné. Routes : `GET /query/predefined`, `POST /query/predefined/{qid}/run` (`predefined.bind`, erreurs 422 `{detail, path, parameter}`), `GET /query/endpoints`, `config_endpoint` de `POST /query/run`, `GET|POST /api/admin/query-config[/reload]`. Le validateur JSON Schema embarqué `schema_lite.py` remplace `jsonschema` (dépendance de développement seulement) ; parité testée. Écran : `frontend/src/screens/queries/Predefined.tsx`, logique pure `predefined.ts`. Détail et tableau des règles : `docs/qgi/ARCHITECTURE.md`, section « Configuration d'instance ».

### Individus chargés à la demande (L75) {#individus}

La recherche libre remplace la regex de valeur par les IRI d'individus connus (`VALUES ?var { … }`) quand la relation fixe la classe attendue (« modèle fabriqué par renault ou toyota » : `madeBy` a pour portée `Brand`). Code : `queries/individuals.py` (pur : requêtes de comptage, de pages et de préfixe, nettoyage des libellés, `IndividualCache`), `queries/individuals_load.py` (chargement par l'exécuteur de l'appelant, cache de session), `queries/vocabulary.py` (`with_individuals`, `individual_key`), `queries/search.py` (`_individual_filter`). Route `GET|POST /query/individuals`, paramètres `picks` et `refresh_individuals` des routes de recherche. Seuil `ONTOFORGE_INDIVIDUALS_MAX_COMPLETE` (20 000) ; au-delà, recherche par préfixe. Mot sans individu : recherche en texte ; dans une phrase qui mêle connus et inconnus, les connus restent en IRI exactes ([recherche directe](#recherche-directe), L87). Même libellé deux fois : jamais de choix automatique (`ambiguous_individual`). Détail : `docs/qgi/ARCHITECTURE.md`, section « Individus chargés à la demande ».

### Fiche d'un objet (L100) {#objet}

`queries/objects.py` lit une ressource en quatre ou cinq SELECT : types et littéraux ; liens comptés par sens et par relation ; recompte des liens entrants dont la relation inverse est déjà un lien sortant ; six premiers objets par relation ; libellés et types de ces objets. Un échec sur les liens laisse les attributs affichés (`links_error`). Route : `POST /query/object` (`api/queries.py::object_card`), mêmes contrôles que `/query/run`.

À l'écran, `ObjectPanel.tsx` fournit trois choses : `ObjectScope` (la source d'où viennent les objets affichés dessous), `ObjLink` (un texte qui ouvre la fiche) et `ObjectPanel`. La logique sans interface est dans `objects.ts`. Pour rendre un nouvel objet cliquable : `<ObjLink iri={…} label={…}>`. Hors de l'écran Requêtes, `ObjLink` rend son texte seul.

Dans QGI, `Backend.object` répond à la route avec `qgi/packages/core/src/objects.ts` ; `objects.test.ts` compare requêtes et résultats avec Python.

### Devinette (L77) {#devinette}

Onglet actif par défaut depuis L85 (décision de Jerem le 20/12, D-L77-01) ; `ONTOFORGE_AKINATOR=0` le coupe (`GET /api/features/akinator` rend alors `enabled: false`, la route de calcul 404). Lecture commune : `flag_enabled(name)` dans `backend/ontoforge/api/system.py` (absente ou vide = allumé ; `0`, `false`, `no`, `off`, casse indifférente, coupent ; toute autre valeur allume). Côté client, `fetchAkinatorFlag()` (`screens/queries/akinator/api.ts`) part avec le drapeau de Krakie dans `KrakiePresenceProvider` : l'onglet est connu avant l'affichage de l'écran Requêtes. Code : `queries/akinator.py` (pur : table candidats × attributs, masques de bits par question, choix par entropie binaire, `to_guided`), `queries/akinator_load.py` (extraction SPARQL bornée par pages, `TableCache` par compte, projet, source, classe et langue : 8 tables, 5 min), `api/akinator.py` (route `POST /query/akinator/step`, mêmes contrôles que `/query/individuals`, famille de débit `heavy`), `frontend/src/screens/queries/akinator/`. Bornes : 5 000 candidats, 60 réponses, 12 attributs, 8 relations, 200 000 lignes, 25 s. L95 (D-L95-03) : un plafond atteint par le fils du triplestore local arrive en `endpoint.CappedError` ; `build_table` réduit alors de moitié la page (300 individus au départ, 25 au plus petit) ou le paquet de libellés des cibles (150, puis 20), et s'arrête au plus petit paquet avec `AkinatorError(TOO_HEAVY, 503, "too_heavy")` (message clair, jamais le code brut du fils) ; les libellés des cibles restent facultatifs (nom local affiché). La cause de l'erreur « code -6 » de Jerem n'était pas le volume : voir [chapitre 10](10-triplestore-local.md#plafonds). Les valeurs des réponses ne sont jamais interpolées : comparées en Python ; le SPARQL équivalent est rendu par `builder.to_sparql`. Fiche : `lots/L77.md`.

## Librairies {#librairies}

| Librairie | Version | Pourquoi |
|---|---|---|
| rdflib | 7.1.1 | parseur et algèbre SPARQL 1.1 (`prepareQuery`, `parseQuery`, `parseUpdate`) |
| httpx | 0.28.1 | client HTTP vers les endpoints (enveloppé par `netguard`) |
| pydantic | 2.10.3 | `GuidedQuery`, `TranslationResult`, `QueryResult` |
| pyoxigraph | 0.5.13 | triplestore local ; L69 : contrôle que tout SPARQL combiné se parse et s'exécute (tests) |

## Décisions {#decisions}

- D-018 : la traduction Curiosity est la deuxième fonction coupée en cas de manque de temps ; elle reste du pseudo-code `À VÉRIFIER`.
- D-L15-01 : requêtage guidé façon Sparnatural (CONTRACTS §6).
- D-L95-01 : des valeurs connues d'une même variable forment un seul critère « est l'un de » ; D-L95-02 : libellé de plusieurs mots surligné en entier ; D-L95-03 : Devinette allégée, plafonds inchangés (voir `journal/decisions.md`).
- D-L87-01 : valeurs mixtes, connues en individus exacts, inconnues en texte ; D-L89-04 et 05 : valeur de texte bornée à 200 caractères, départage de l'attribut « nom » par l'IRI.
- D-L96-01 à 03 : négation dans la barre libre, mot classe / individu lu selon la portée de la relation, libellé de relation écrit en entier.
- D-L69-01 : critères combinés de la phrase guidée (ET par défaut, profondeur 3, NON = « aucune valeur / aucune entité liée ne vérifie », forme de la phrase lisible) (À CONFIRMER).
- D-L68-01 : « l'une des valeurs » (or/ou/,/« / », and/et lus comme or) (À CONFIRMER).
- D-L67-01 : recherche tolérante, point d'entrée unique, source locale par défaut, résultats progressifs (À CONFIRMER).
- D-L65-01 : recherche directe déterministe, résultats en direct désactivés par défaut (À CONFIRMER).
- D-L41-01 : protection des adresses sortantes dès que l'authentification est active ; messages d'erreur sans détail d'hôte.

## Pièges et limites {#pieges}

- Pas de raisonnement côté endpoint : `?x a C` ne ramène pas les instances des sous-classes ; le requêtage guidé propose `subclasses: true`. Les sous-propriétés ne sont pas développées dans la requête exécutée.
- Prédicat variable (`?s ?p ?o`) : pas d'équivalent en property graph (les types de relation sont du schéma) ; triplet ignoré avec une note `[perte]`.
- Propriétés d'arête (R01 dé-réifié) : une propriété portée par une relation n'est pas réécrite automatiquement ; note `[perte]`.
- Curiosity : la sortie est du pseudo-code de la Query API ; la documentation de référence est dans `CURIOSITY_DOC`. Rien n'est exécuté contre Curiosity.
- `MINUS` est traduit comme `NOT EXISTS` quand les deux motifs partagent une variable. Si une variable partagée n'est liée que d'un côté par un `OPTIONAL`, l'équivalence n'est pas vérifiée.
- Un `FILTER` qui cite une variable liée seulement par un `OPTIONAL` est placé après l'`OPTIONAL MATCH`, dans `WITH * WHERE …` (`render_one`, DF-B15) ; avant L53, il était placé dans le premier `WHERE`, où la variable n'existe pas encore (Cypher invalide).
- Curiosity : un sous-motif `EXISTS` ou `MINUS` qui contient une relation n'est pas traduit dans le pseudo-code C# (note `[curiosity]`, sortie marquée partielle) ; seul le typage seul d'un nœud l'est ([sous-motifs](#sous-motifs)).
- Sur neo4j, une relation vers un sous-type (`?o am:concerns ?v . ?v a am:ElectricVehicle`) donne une fausse note `[perte]` « Relation incompatible » (DF-B16, ouvert) : la résolution des relations ignore les labels portés par les sous-types.
- L'ordre des colonnes d'un `SELECT *` n'est pas déterministe d'une exécution à l'autre (ordre d'itération d'un ensemble de variables) ; il existait avant L53 et aucun test n'en dépend. À fixer si un client lit les colonnes par position.
- L'analyseur SPARQL de rdflib (pyparsing) n'est pas réentrant (DF-B17, corrigé en L53) : deux analyses simultanées échouaient au hasard (422 « SPARQL invalide : Param.postParse2() missing… » sur une requête valide). Tout appel à `parseQuery`, `parseUpdate`, `prepareQuery` ou `translateQuery` passe donc par `queries/sparql_lock.py` (verrou réentrant, tenu le temps d'une analyse, jamais pendant l'exécution ni un appel réseau). Un nouvel appel direct au parseur casse `test_b17_no_sparql_parser_call_outside_the_lock`, qui lit tous les fichiers de `backend/ontoforge` (`__init__.py` et `conformance/_owlrl_core.py` compris ; seuls les quatre scripts de processus fils sont exclus, par leur nom) et refuse aussi `prepareUpdate`, `translateUpdate`, les imports renommés, `from rdflib.plugins.sparql` hors des trois fichiers qui n'importent que l'algèbre, et `.query(` / `Graph.update(` hors d'Oxigraph. Hors de la garde : les bibliothèques tierces qui appellent elles-mêmes le parseur. pySHACL tourne dans le serveur pour la méta-validation de `editing/files.py` ; zéro appel au parseur mesuré pour ces entrées (les shapes de l'utilisateur sont des données, la méta-shape n'a pas de contrainte SPARQL, `advanced=False`), vérifié par `test_b17_pyshacl_in_the_server_does_not_reach_the_sparql_parser`, qui compte les analyses aux points d'entrée de la grammaire (`Query.parseString`, `UpdateUnit.parseString`, partagés par toutes les copies de `parseQuery`) et dont le témoin positif `test_b17_counter_sees_graph_query_calls` prouve que le compteur voit un `Graph.query`. Si cela change (mode avancé, contrainte SPARQL dans la méta-shape), entourer l'appel de `sparql_lock.LOCK`. Coût mesuré : 4,8 ms par analyse d'une requête simple (5,2 ms avant, écart sans signification) ; 5 fils simultanés : médiane 24 ms, chacun attend les autres, comme sous le verrou global de l'interpréteur (le temps total pour 500 analyses est le même).
- L69 : deux critères sur le même attribut dans un groupe tout ET redeviennent des filtres linéaires et partagent la même valeur (forme d'avant L69) ; dès qu'un OU ou un NON entre en jeu, chaque critère est un `EXISTS` indépendant (« une valeur vérifie A et une valeur vérifie B »). Différence visible seulement sur une propriété multivaluée. Les critères d'un nœud optionnel sont rendus dans son `OPTIONAL`, comme les filtres.

## Comment ajouter… {#comment-ajouter}

**…un construct SPARQL au traducteur.** Repérer le nœud d'algèbre dans `_Translator.run` (ou la méthode de bloc correspondante), produire la clause Cypher, et appeler `self.lost(...)` pour tout ce qui n'est pas équivalent : un construct non géré doit donner une note, jamais un résultat plus large. Ajouter un cas dans `backend/tests/test_translate.py`.

**…un genre de filtre guidé.** Étendre `QFilter.kind` dans `builder.py`, le rendre dans `to_sparql`, le valider dans `validate_guided`, et l'accepter dans `nl.sanitize` (`_bad_filter`) si le LLM peut le proposer. Le front a sa propre liste de filtres (chapitre [15](15-front.md)).

**…un genre d'endpoint.** Ajouter un modèle de corps dans `api/queries.py`, une branche dans `_executor` qui renvoie `(id, fonction(sparql, limite) -> QueryResult)`, et garder les mêmes garde-fous (lecture seule, `LIMIT`, délai, `netguard`).

**…un nœud à l'arbre logique (L69).** Étendre `Cond.type` dans `builder.py`, le borner dans `_check_logic`, le rendre dans `_Logic.expr` sans expression qui puisse lever une erreur (sinon `!(…)` n'est plus une négation exacte), l'ajouter à `logic.ts` (`condToG`, `condFromG`, `condText`) et à `Builder.tsx` ; ajouter un cas compté à la main dans `tests/test_l69_guided_logic.py::CASES`.
