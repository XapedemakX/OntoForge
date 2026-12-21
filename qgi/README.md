# QGI : contrats et jeu de tests communs {#qgi}

QGI (query graph interface, nom de travail confirmé le 19/12, D-L70-01 ; disponibilité à vérifier avant ouverture) est la vue « Requêtes » d'OntoForge, en cours d'extraction en composant indépendant. L70 a livré le cadrage, L71 la référence pilotée par le vocabulaire et les contrats des requêtes prédéfinies et des endpoints, L72 le cœur TypeScript (`qgi/packages/core`, voir `qgi/packages/core/README.md`), L74 les requêtes prédéfinies et les endpoints nommés chez OntoForge (hôte de référence), L75 les individus chargés à la demande (contrats 0.3.0). L83 et L84 le composant web `<qgi-view>` (`qgi/packages/ui`, contrat 0.4.0 : la politique d'endpoints vient de l'hôte). Le serveur, le mode 100 % navigateur et l'ouverture restent à venir (état d'avancement : `docs/qgi/ARCHITECTURE.md`, section « État d'avancement »). L'implémentation de référence reste le Python d'OntoForge (`backend/ontoforge/queries/`), qui ne lit plus que le vocabulaire JSON pour analyser une phrase et produire le SPARQL (`backend/ontoforge/queries/vocabulary.py`).

Architecture : `docs/qgi/ARCHITECTURE.md`. Inventaire du couplage : `docs/qgi/COUPLAGE.md`. Plan : `lots/L70.md` (révisé en L71) ; lot L71 : `lots/L71.md`.

## Contenu {#contenu}

| Chemin | Rôle |
|---|---|
| `qgi/contracts/query-tree.schema.json` | arbre de requête (racine, étapes, filtres, ET / OU / NON, conditions liées, bornes) |
| `qgi/contracts/vocabulary.schema.json` | vocabulaire fourni par l'hôte (entités, libellés, valeurs, navigation pré-calculée, individus d'une classe chargés à la demande, L75) |
| `qgi/contracts/config.schema.json` | configuration du composant (modes, direct, limites, sorties, sorties de l'hôte, requêtes prédéfinies, endpoints, langues, thème, fournisseurs) |
| `qgi/contracts/analysis.schema.json` | résultat de l'analyse d'une phrase libre (jetons, positions UTF-16, notes à codes, `individual_requests` et `individual_choices` depuis L75) |
| `qgi/contracts/predefined-queries.schema.json` | requêtes prédéfinies (arbre ou SPARQL, paramètres typés, liaison par le cœur) |
| `qgi/contracts/constants.json` | constantes partagées (fautes de frappe, mots vides fr / en, disjonction, mots de négation (L96), bornes L69, bornes de l'analyse) |
| `qgi/contracts/events.schema.json` | événements émis par le composant (dont `qgi-individuals-loaded` et `qgi-individual-ambiguous`, L75) |
| `qgi/contracts/adapters.md` | interfaces des adaptateurs (TypeScript décrit) |
| `qgi/contracts/host-proxy.md` | L74 : contrat HTTP du proxy d'exécution de l'hôte (routes, garanties, codes d'erreur) |
| `qgi/contracts/examples/` | exemples valides (configurations, endpoints, un événement de chaque type, requêtes prédéfinies sur automaint, configuration d'instance OntoForge `ontoforge-instance.automaint.yaml`, L74) |
| `qgi/fixtures/` | jeu de tests communs (golden), généré |
| `qgi/tools/export_fixtures.py` | régénération déterministe des fixtures |
| `qgi/packages/` | monorepo : `core` (cœur TypeScript, L72, 310 tests), `ui` (composant web `<qgi-view>`, L83 et L84, 108 tests, voir `qgi/packages/ui/README.md`) ; `server` encore vide |
| `qgi/tools/compare_ts_py.mjs`, `qgi/tools/py_ref.py`, `qgi/tools/check_ts_sparql.py`, `qgi/tools/secu_l75_ts.mjs` | L72 : comparaison du cœur TypeScript à la référence Python, exécution du SPARQL produit par le cœur ; L75 : le cœur sur des individus hostiles (revue de sécurité) |

Chaque document porte `contract_version` (`0.4.0` depuis L84, valeur de `qgi/contracts/constants.json` ; `0.3.0` en L75 ; `0.2.0` en L71 ; `0.1.0` en L70). Les exemples de `qgi/contracts/examples/` écrits en `0.2.0` restent valides (même majeure, L75 n'ajoute que des champs facultatifs). Règle de version : `docs/qgi/ARCHITECTURE.md`, section « Versions ».

## Fixtures {#fixtures}

| Fichier | Contenu |
|---|---|
| `vocabulary.automaint.json` | vocabulaire de l'exemple automaint au format `vocabulary.schema.json` |
| `free-sentences.automaint.json` | phrases libres fr / en (T1 à T21 de la revue SPARQL L68, phrases des recettes L65 à L68, phrases L67) |
| `guided-trees.automaint.json` | arbres de la phrase guidée L69 (ET / OU / NON, conditions liées) |
| `predefined-queries.automaint.json` | L72 : 29 liaisons de référence des requêtes prédéfinies d'exemple (SPARQL ou erreur avec chemin, comptes) et 2 contrôles de chargement |
| `individuals.automaint.json` | L75 : 27 cas d'individus chargés à la demande (résolution, repli, ambiguïté, seuil, libellés et IRI hostiles) : ensembles d'individus fournis, `picks`, `individual_requests`, `individual_choices`, arbre, SPARQL avec `VALUES`, comptes |
| `manifest.json` | nombre de cas par fichier, générateur, sens de `partial` |

Un cas contient : le texte et la langue des libellés (phrases libres), l'analyse (forme `analysis.schema.json` : jetons avec positions en points de code `start` / `end` et en unités UTF-16 `start_utf16` / `end_utf16`, rôle et usage, termes non reconnus, notes `{code, params, text}`), l'arbre attendu (`tree` ; `tree_logic` quand la barre reconstruit un OU), le SPARQL attendu, les comptes sur automaint (`counts.rows`, `counts.distinct_first_column`, valeurs triées de la première colonne) et `host_outputs` : sorties de l'hôte OntoForge, **non exigées du cœur** (`translations` par cible `neo4j`, `curiosity` : Cypher, pseudo-code Query API, notes ; `status` : `complete` ou `partial`, traduction Curiosity partielle ou absente, À VÉRIFIER ; `null` quand la phrase ne donne pas d'arbre). `free-sentences` porte aussi `default_free_query`, la requête SPARQL libre proposée par défaut (première classe du vocabulaire, sinon requête neutre). `expected_by_test` reprend le compte affirmé par le test d'origine.

Comptes : `SELECT` généré exécuté sur le triplestore local (Oxigraph) chargé avec `samples/automaint/automaint-demo-data.ttl`, sans inférence, limite 5000.

Régénérer, depuis la racine du dépôt :

```bash
python3 qgi/tools/export_fixtures.py          # écrit qgi/fixtures/
python3 qgi/tools/export_fixtures.py --check  # code 1 si périmé
```

`backend/tests/test_l70_qgi.py` échoue si une fixture est périmée, si deux graines de hachage donnent des sorties différentes, ou si un compte diffère de celui du test d'origine. Une modification volontaire du comportement de référence se fait donc en deux temps : changer le code et ses tests, puis régénérer et relire le diff des fixtures dans le même commit.

## Consommation par le cœur TypeScript {#consommation}

Le cœur TypeScript (`qgi/packages/core`, L72) rejoue ces fichiers dans `qgi/packages/core/test/conformance.test.ts` (`npm test` depuis `qgi/`) :

1. Charger `vocabulary.automaint.json` comme vocabulaire (sans serveur).
2. Pour chaque cas de `free-sentences` : `parse(text, {lang})` doit donner les mêmes jetons (positions, rôles), les mêmes `unmatched`, un arbre égal à `tree` (égalité JSON après application des valeurs par défaut du schéma) et `toSparql(tree)` égal à `sparql` **au caractère près**. Les notes sont comparées par leur code, pas par le texte (texte localisé, susceptible d'évoluer).
3. Pour chaque cas de `guided-trees` : `validate(tree)` passe et `toSparql(tree)` égale `sparql`.
4. Comptes : rejoués seulement par un exécuteur réel ; L72 exécute le SPARQL produit par le cœur au moyen de la référence (`qgi/tools/check_ts_sparql.py`, test `qgi/packages/core/test/execution.test.ts`).
5. `host_outputs` (Cypher, Curiosity) : jamais comparés au cœur ; ils sont la référence de l'adaptateur `translate` d'OntoForge (décision de Jerem du 2026-12-15).
6. Notes : comparer `code` et `params` ; `text` est le texte français dérivé du code.
7. Positions : comparer `start_utf16` / `end_utf16` (chaînes JavaScript).

Individus (L75) : pour chaque cas de `individuals`, `vocab.withIndividuals(case.individuals)` puis `parse(text, {lang, picks})` doit redonner l'analyse, `individual_requests`, `individual_choices`, l'arbre, l'arbre ET / OU et le SPARQL (`VALUES`) du cas, rejoués par le même `conformance.test.ts`.

Preuve en Python : `backend/tests/test_l71_vocabulary_reference.py` rejoue les 78 phrases et les 17 arbres sur le seul `vocabulary.automaint.json`. L'ordre des listes du vocabulaire compte quand il départage (premier domaine d'une propriété, premier type d'un individu) : garder l'ordre du fichier.

Écarts de format avec L70 (régénération L71) : `contract_version` 0.2.0 ; jetons avec `start_utf16` / `end_utf16` (égaux à `start` / `end` sur les 73 phrases, aucun caractère hors du plan multilingue de base n'y forme un jeton) ; notes en objets, texte identique ; `translations` et `status` déplacés sous `host_outputs` (3 phrases sans arbre : `host_outputs` nul au lieu de `status: partial`) ; `default_free_query` ajouté ; vocabulaire enrichi de `effective_domain`, `effective_range`, `attribute_kinds`, `datatypes`, sans autre changement. Tout le reste est identique au caractère près.

Écarts de format avec L71 (régénération L75) : `contract_version` 0.3.0 ; fichier `individuals.automaint.json` ajouté (22 cas) ; les fixtures existantes portent la nouvelle version ; seuls les filtres de `free-sentences` gagnent la valeur par défaut `"as_values": false`, sans changement de SPARQL.
