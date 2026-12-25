# QGI : inventaire du couplage avec OntoForge {#couplage}

Ce document liste, fichier par fichier, ce que le code actuel des requêtes emprunte à OntoForge, et ce qu'il faut en faire pour extraire le composant QGI ([ARCHITECTURE.md](ARCHITECTURE.md)). Relevé initial sur `main` après L69, par lecture des imports et des appels (commandes `grep` sur les imports, lecture des fichiers cités) ; complété le 20/12/2026 (L82) pour les fichiers ajoutés par L74 à L77 (requêtes prédéfinies, endpoints nommés, individus, colonnes repliables, Devinette). Aucun fichier n'est encore déplacé hors d'OntoForge : l'avancement est dans [ARCHITECTURE.md](ARCHITECTURE.md#avancement).

Légende des actions : **couper** (la dépendance disparaît du composant), **adaptateur** (abstraite derrière une interface de `qgi/contracts/adapters.md`, OntoForge en fournit l'implémentation), **hôte** (la fonction reste dans OntoForge, hors composant). Effort : S (moins d'une journée), M (quelques jours), L (une semaine ou plus) ; estimations À CONFIRMER.

> **L99** : le couplage est coupé à la construction. Quatre modules d'OntoForge (`lib/http.ts`, `api.ts`, `shell/sidePref.ts`, `krakie/assets.ts`) sont remplacés par ceux de `qgi/packages/ui/src/host/` ; le reste de l'écran est embarqué tel quel. L'inventaire ci-dessous est antérieur.

## Vue d'ensemble {#vue}

```mermaid
flowchart LR
  subgraph Q[Code des requêtes]
    QB[queries/search, builder, nl, options]
    QT[queries/translate, competency]
    QE[queries/endpoint, saved, sparql_lock]
    QA[api/queries.py]
    QF[screens/queries/*, lib/vocab*, lib/sparqlComplete]
  end
  subgraph O[OntoForge]
    OM[core : OntoModel, ShapesModel, PGModel, names]
    AN[moteur d'analyse : run_analysis]
    PR[projets, fsutil, krk]
    ST[paramètres, endpoints, netguard]
    LS[triplestore local]
    AS[assistant, Krakie]
    SE[auth, collab, ratelimit, localize]
    UI[kit, ui, i18n, shell, design]
  end
  QB --> OM
  QT --> OM
  QT --> AN
  QE --> PR
  QE --> ST
  QA --> PR
  QA --> LS
  QA --> AS
  QA --> SE
  QF --> UI
  QF --> AS
  LS -.dépend de.-> QE
  AS -.dépend de.-> QB
  PR -.dépend de.-> QE
```

Les flèches pointillées sont des **dépendances inverses** : du code d'OntoForge hors requêtes importe le paquet `queries`. Elles fixent l'ordre d'extraction (le composant doit exposer ces fonctions avant qu'OntoForge ne puisse les consommer depuis un paquet).

## Serveur : paquet queries {#serveur-queries}

| Fichier | Emprunt à OntoForge | Action | Effort |
|---|---|---|---|
| `backend/ontoforge/queries/search.py` | L71 : plus aucun ; lit `queries.vocabulary.Vocabulary`, `queries.guided`, `queries.paths`, `queries.constants`, `core.iris`, `core.names.to_ascii` | fait en L71 (test de dépendances `backend/tests/test_l71_vocabulary_reference.py`) ; `to_ascii` est à porter tel quel | fait |
| `backend/ontoforge/queries/builder.py` | `core.onto_model` (classes, propriétés, domaines, portées, `ancestors`), `core.shapes_model` (`sh:class`), `core.pg_model.PGModel` (seulement dans `build_all`) | L71 : l'arbre et le rendu SPARQL sont dans `backend/ontoforge/queries/guided.py` (pur) ; `Suggester` reste côté hôte et alimente `backend/ontoforge/queries/vocabulary_export.py::vocabulary_from_project` | fait |
| `backend/ontoforge/queries/nl.py` | `assistant.untrusted.fence`, `assistant.service._ask_json`, `assistant.providers.LLMError` (import tardif), `core.onto_model`, `core.shapes_model` | hôte : reste l'implémentation OntoForge de l'adaptateur `Assistant` ; `_shortest`, `_Graph`, `_name_prop` déplacés en L71 dans `backend/ontoforge/queries/paths.py` (pur) | M |
| `backend/ontoforge/queries/options.py` | `core.onto_model`, `core.shapes_model`, `core.pg_model` (énumérations) | hôte : alimente `values` du vocabulaire | S |
| `backend/ontoforge/queries/translate.py` | `core.onto_model`, `core.pg_model` (types de nœuds, d'arêtes, champs `source`), `targets.graphql` (`camel`, `pascal`, `relation_fields`…), rdflib (algèbre, chemins) | hôte, hors composant (décision de Jerem du 2026-12-15) : adaptateur `translate` côté serveur d'OntoForge, à partir de l'arbre ou du SPARQL ; jamais porté | aucun |
| `backend/ontoforge/queries/competency.py` | `core.pg_model`, `translate` | hôte | S |
| `backend/ontoforge/queries/endpoint.py` | `netguard` (filtre des adresses sortantes), `settings.models.EndpointConfig` (endpoint enregistré, secret chiffré) | hôte : implémentation serveur de l'`Executor` ; garde-fous (`query_form`, `force_limit`, `HARD_LIMIT`) à garder côté serveur quel que soit l'hôte | S |
| `backend/ontoforge/queries/saved.py` | `projects.store` (dossier du projet), `fsutil` (écriture atomique), `builder.GuidedQuery` | adaptateur `QueryStore` ; le fichier `queries.json` du projet reste le stockage d'OntoForge | S |
| `backend/ontoforge/queries/instance_config.py`, `backend/ontoforge/queries/named_endpoints.py` | L74 : `netguard` (SSRF), `localstore.runner` (triplestore du projet, pour l'endpoint `host`), PyYAML ; variables d'environnement `ONTOFORGE_*` | hôte : configuration d'instance et exécution des endpoints nommés propres à OntoForge ; le contrat HTTP est `qgi/contracts/host-proxy.md` | S |
| `backend/ontoforge/queries/individuals.py`, `backend/ontoforge/queries/individuals_load.py` | L75 : `queries.vocabulary`, `queries.endpoint` (`QueryResult`, `EndpointError`) ; le chargement passe par les mêmes exécuteurs que `/query/run` | référence Python de la résolution ; chargement : adaptateur `VocabularyProvider.individuals` côté hôte | S |
| `backend/ontoforge/queries/akinator.py`, `backend/ontoforge/queries/akinator_load.py` | L77 : `akinator.py` pur (aucun import d'OntoForge) ; `akinator_load.py` : `core.iris`, `queries.individuals`, `endpoint`, `guided`, `vocabulary` | hôte pour l'instant, hors QGI ; logique de choix portable en TypeScript si Jerem le décide | aucun |
| `backend/ontoforge/queries/sparql_lock.py` | aucun import, mais verrou partagé par tout le processus (L53, DF-B17) et contrôlé sur tout `backend/ontoforge` par le test B17 | hôte : reste dans OntoForge ; un `qgi-server` séparé aurait son propre verrou | S |

## Serveur : routes et dépendances inverses {#serveur-routes}

| Fichier | Emprunt ou dépendance | Action | Effort |
|---|---|---|---|
| `backend/ontoforge/api/queries.py` | `load_project`, `check_target`, `dump` (`api/_common.py`) ; `api.analysis.run_analysis` (PGModel par cible) ; `settings.store` (langue des libellés par défaut, endpoints) ; `localize` (`tr_deep`, `ui_lang`) ; `localstore.runner` et `localstore.store` ; glossaire de l'atelier (`p.workshop.glossary`, option `glossary=true`) ; `assistant.providers.get_provider` | hôte : ces routes deviennent l'implémentation OntoForge des adaptateurs ; le glossaire de l'atelier reste propre à OntoForge | M |
| `backend/ontoforge/api/analysis.py` | routes `/queries/translate` et `/queries/competency` (hors `api/queries.py`) | hôte, regroupées derrière `Translator` | S |
| `backend/ontoforge/collab/routes.py` | droit de lecture ou d'écriture par route (`/queries/saved` en écriture « queries ») | hôte : les droits ne sont pas du ressort du composant | S |
| `backend/ontoforge/ratelimit.py` | catégories `search` (`/query/search/*`), `heavy` (`/query/run`, `/queries/translate`, `/query/values`, `/query/options`, `/query/predefined/{id}/run`, `/query/individuals`, `/query/akinator/step`), `assistant` (`/query/nl`) | hôte ; une nouvelle route d'exécution « SPARQL venu du cœur » devra entrer dans `search` ou `heavy` | S |
| `backend/ontoforge/localstore/runner.py` | **inverse** : importe `queries.endpoint` (`QueryResult`, `EndpointError`, `HARD_LIMIT`) et `queries.sparql_lock` | à garder en tête : le type `QueryResult` devient le `RunResult` du contrat ; OntoForge continue d'importer depuis son paquet Python | S |
| `backend/ontoforge/assistant/agent.py` | **inverse** : `_guided` appelle `nl.interpret` et `builder.build_all` | hôte : Krakie reste client du service, pas du composant | S |
| `backend/ontoforge/projects/krk.py` | **inverse** : annexe `queries.json` et validation par `SavedQuery` | hôte ; un changement de forme de l'arbre doit rester lisible par les `.krk` existants (rétrocompatibilité L69) | S |
| `backend/ontoforge/api/settings.py` | **inverse** : test d'un endpoint enregistré par `queries.endpoint` | hôte | S |

## Écran : vue Requêtes {#ecran}

| Fichier | Emprunt à OntoForge | Action | Effort |
|---|---|---|---|
| `frontend/src/screens/queries/index.tsx` | `ScreenProps` (`p.id`, `p.onto.meta`, `p.updated_at`, `target`) ; `settings/activeEndpoint` ; `useAssistantContext` ; `shell/sidePref::useMobile` ; `Fold` (préférences d'écran) ; clé `localStorage` `ontoforge.pending-query.<pid>` et événement `ontoforge:open-query` envoyés par `frontend/src/assistant-global/run.ts` ; requête SPARQL libre par défaut écrite pour l'exemple (`:Vehicle`) ; attributs `data-tour` de la visite guidée | couper (`ScreenProps`, `Fold`, `data-tour`, exemple codé en dur) ; adaptateur (endpoint actif → `Executor`) ; hôte (assistant, visite guidée, ouverture d'une requête : passera par une méthode publique `open(tree | sparql)` de l'élément) | M |
| `frontend/src/screens/queries/SearchBar.tsx` | `kit` (`Button`, `Icon`, `Krakie`), `i18n`, `ui::CodeEditor`, `lib/vocabApi`, `lib/VocabCombo`, `lib/vocabComplete` ; chargement des données de démo (`qapi.storeLoad`, `sample: 'demo'`) | couper `Krakie` (mascotte d'OntoForge) ; hôte : « charger la démo » devient l'événement `qgi-open-request` (`what: demo-data`) | M |
| `frontend/src/screens/queries/Builder.tsx` | `kit`, `i18n`, `lib/vocabComplete` (`fold`, `rank`), `qapi.suggest`, `qapi.options`, `qapi.values` ; L76 : ET / OU du plus haut niveau, zone « Colonnes, tri et limite » repliable (`colsPref.ts`, `localStorage`) | adaptateur `VocabularyProvider` (`navigation`, `values`) ; `colsPref.ts` : préférence d'affichage, à reprendre par le composant (stockage injectable) | M |
| `frontend/src/screens/queries/Predefined.tsx`, `predefined.ts` | L74 : `kit` (`Button`, `Icon`), `i18n`, `qapi` (routes `/query/predefined*`), `Results` | le composant lira la liste et le formulaire dans `PredefinedRegistry` du cœur ; l'exécution passe par le proxy de l'hôte | M |
| `frontend/src/screens/queries/akinator/` | L77 : `kit` dont `Krakie`, `krakie/Krakie`, `shell/sidePref::useMobile`, `lib/http`, `api::ApiError`, `i18n` (clés `ak.*`) | hôte : onglet d'OntoForge, drapeau `ONTOFORGE_AKINATOR` (actif par défaut depuis L85), hors QGI tant que la décision n'est pas prise | aucun |
| `frontend/src/screens/queries/logic.ts`, `model.ts` | aucun (fonctions pures, types de `qapi.ts`) | passent au cœur tels quels ; `model.ts` duplique `lower_logic` (`isFlat`) : une seule version à garder | S |
| `frontend/src/screens/queries/qapi.ts` | `lib/http::request` (qui passe par le `fetch` global d'`AuthGate` : jeton CSRF, `If-Match`), `api::ApiError` ; routes `/api/projects/{pid}/…`, `/settings/endpoints` ; `/store/*` du triplestore local | adaptateur : devient l'implémentation HTTP d'OntoForge des adaptateurs ; le composant ne connaît plus aucune route | M |
| `frontend/src/screens/queries/Results.tsx` | `cytoscape`, `kit`, `i18n` (`tr`), `useMobile`, `ui::download` | couper `useMobile` (requête média dans le composant) ; cytoscape non repris : `<qgi-view>` dessine son propre SVG borné (L84) | S |
| `frontend/src/screens/queries/CodePanel.tsx`, `FreeSparql.tsx` | `ui::CodeEditor`, `copy`, `useToast`, `ErrorView`, `Tabs` ; `api.translate` (client général) | adaptateur `Translator` ; un éditeur CodeMirror propre au composant | M |
| `frontend/src/screens/queries/Library.tsx` | `ui::useLoad`, `useToast`, `qapi.saved`, `qapi.competency` | adaptateur `QueryStore` ; questions de compétence : option `library.competency` | S |
| `frontend/src/screens/queries/LocalStorePanel.tsx`, `localStore.ts` | gestion du triplestore local du projet (`/store/stats`, `/store/load`, `/store/validate`, inférence) | hôte : hors composant | S |
| `frontend/src/screens/queries/TempEndpoint.tsx`, `tempEndpoint.ts` | endpoint temporaire avec **secret saisi dans la page** (gardé en mémoire, envoyé au serveur à chaque appel) | hôte : contraire à la règle « aucun secret côté composant » ; reste une fonction d'OntoForge, hors `<qgi-view>` | S |
| `frontend/src/screens/queries/queries.css` | une trentaine de jetons de la charte OntoForge (`--accent`, `--s3`, `--panel`, `--lost`, `--review`…, `frontend/src/design/tokens.css`) | adaptateur de thème : variables `--qgi-*` avec valeurs par défaut ; OntoForge les relie à ses jetons | M |
| `frontend/src/screens/queries/ClassChip.tsx`, `classIcon.ts` | `kit::Icon` (Font Awesome, police globale) | couper : icônes SVG embarquées (une police posée sur le document ne traverse pas le Shadow DOM) | S |

## Écran : bibliothèques partagées {#ecran-lib}

| Fichier | Emprunt ou dépendance | Action | Effort |
|---|---|---|---|
| `frontend/src/lib/vocabComplete.ts` | aucun import ; **utilisé aussi par** `assistant-global/AssistantDock.tsx` (`loadAssistVocab`, `saveAssistVocab`) ; réimplémente `fold`, `osa`, `STOP`, `tolerance` du serveur avec des écarts (plafond `osa` 2 contre 3, listes de mots vides différentes) | passe au cœur ; OntoForge l'importe depuis le paquet (une seule source) ; écarts à résoudre par les fixtures | M |
| `frontend/src/lib/VocabCombo.tsx`, `vocabCombo.css` | `i18n::useT` ; **utilisé aussi par** l'assistant global (`AssistantDock.tsx`, saisie avec glossaire) | passe dans `qgi-ui` ; l'assistant d'OntoForge l'importe depuis le paquet | M |
| `frontend/src/lib/vocabApi.ts` | `lib/http::request`, `api::ApiError` ; route `/query/search/vocab` ; **utilisé aussi par** `AssistantDock.tsx` | adaptateur `VocabularyProvider` (implémentation OntoForge) | S |
| `frontend/src/lib/sparqlComplete.ts` | aucun ; **son type `SparqlOption` est importé par** `frontend/src/CodeEditor.tsx` et `frontend/src/ui.tsx` | passe au cœur ; le type devient un export du paquet | S |
| `frontend/src/CodeEditor.tsx` | éditeur général d'OntoForge (Turtle, JSON, YAML, Cypher, SPARQL), thème lié aux variables d'OntoForge | couper : le composant embarque un éditeur réduit (SPARQL, Cypher en lecture) ; OntoForge garde le sien | M |
| `frontend/src/i18n/fr.json`, `en.json` | 255 clés `q.*` et 43 clés `qs.*` ; fonction `useT` et `tr` globales ; parité contrôlée par les tests de l'écran | adaptateur `I18n` ; clés renommées `qgi.*` ; catalogues fr et en livrés avec le composant | M |

## Tests existants {#tests}

| Fichier | Lien | Action |
|---|---|---|
| `backend/tests/test_l65_search.py` à `backend/tests/test_l69_guided_logic.py`, `backend/tests/test_query_builder.py`, `backend/tests/test_translate.py` | référence Python | restent ; sources des fixtures (`qgi/tools/export_fixtures.py`) |
| `frontend/tests/l65_search.test.mjs`, `l67_search_fixes.test.mjs`, `l68_search_or.test.mjs`, `l69_guided_logic.test.mjs` | importent des modules de `screens/queries` et `lib/` | suivent les modules dans le paquet ; rejouent ensuite les fixtures |
| `tools/recette/l65_recherche.mjs` à `tools/recette/l69_phrase_guidee_logique.mjs` | recettes Playwright sur l'écran OntoForge | restent : elles prouveront que l'écran monté avec `<qgi-view>` ne régresse pas |

## Licences des dépendances embarquées {#licences}

Relevé des champs `license` de `frontend/node_modules/*/package.json` et des métadonnées des paquets Python installés (versions de `frontend/package.json` et `backend/constraints.txt`). Compatibilité vue pour un composant publié sous MIT, Apache-2.0 ou AGPL-3.0 ; avis juridique À CONFIRMER avant publication.

| Dépendance | Version | Licence | Couche | MIT | Apache-2.0 | AGPL-3.0 | Remarque |
|---|---|---|---|---|---|---|---|
| react, react-dom, scheduler | 18.3.1, 18.3.1, 0.23.2 | MIT | ui | oui | oui | oui | avis de copyright à reprendre dans le paquet |
| @codemirror/view, state, commands, language, autocomplete, lint, legacy-modes | 6.x | MIT | ui | oui | oui | oui | |
| @lezer/highlight, @lezer/common, @lezer/lr, style-mod, w3c-keyname, crelt | 1.x à 4.x | MIT | ui | oui | oui | oui | transitives de CodeMirror |
| cytoscape | 3.30.2 | MIT | ui | oui | oui | oui | |
| @fortawesome/fontawesome-free | 7.3.1 | CC-BY-4.0 (icônes), OFL-1.1 (polices), MIT (code) | ui aujourd'hui | oui avec attribution | oui avec attribution | oui avec attribution | à ne pas embarquer : icônes SVG propres au composant |
| @fontsource/ibm-plex-sans, ibm-plex-mono | 5.3.0 | OFL-1.1 | hôte | n/a | n/a | n/a | polices de l'hôte, non embarquées (le composant hérite de la police de la page) |
| bibliothèque i18n | aucune | n/a | ui | n/a | n/a | n/a | i18n maison (`frontend/src/i18n/index.tsx`) |
| oxigraph (WASM, mode navigateur) | À VÉRIFIER | MIT OR Apache-2.0 (À VÉRIFIER) | démo | oui | oui | oui | paquet et version à confirmer |
| rdflib | 7.1.1 | BSD-3-Clause | server | oui | oui | oui | |
| pyparsing | 3.3.3 | MIT | server | oui | oui | oui | transitive de rdflib |
| pyoxigraph | 0.5.13 | MIT OR Apache-2.0 | server | oui | oui | oui | |
| fastapi | 0.133.0 | MIT | server | oui | oui | oui | |
| starlette | 1.3.1 | BSD-3-Clause | server | oui | oui | oui | |
| pydantic | 2.10.3 | MIT | server | oui | oui | oui | |
| httpx | 0.28.1 | BSD-3-Clause | server | oui | oui | oui | |
| uvicorn | 0.32.1 | BSD-3-Clause | server | oui | oui | oui | |
| jsonschema | 4.26.0 (extra `dev`, L71) | MIT | tests | oui | oui | oui | dépendance de développement déclarée |

Toutes les dépendances embarquées sont permissives : aucune n'impose sa licence au composant. Le choix entre MIT, Apache-2.0 (clause de brevets explicite) et AGPL-3.0 (obligation de publier les modifications d'un service en ligne) reste ouvert (D-L70-01). Éléments propres à OntoForge à ne pas embarquer : la mascotte Krakie (`kit::Krakie`), les jetons de charte, les textes du guide.

## Liste de contrôle avant ouverture {#avant-ouverture}

- [ ] Aucun nom de client ni donnée sensible dans le code, les contrats, les fixtures et les captures : exemple automaint seulement (`backend/tests/test_l70_qgi.py::test_vocabulary_fixture_conforms` vérifie l'espace de noms des fixtures).
- [ ] Aucune image, icône ni portion de code reprise d'un autre produit ; icônes SVG dessinées pour le composant ou sous licence compatible avec attribution.
- [ ] Aucun secret : recherche de motifs de secret sur tout l'historique publié, pas seulement sur le dernier état.
- [ ] Historique git propre : dépôt créé à partir d'un export du sous-dossier, sans l'historique d'OntoForge (journaux, revues, captures).
- [ ] Dépôt et compte dédiés (organisation, gestionnaires de paquets) ; noms npm et PyPI réservés après vérification de collision (D-L70-01).
- [ ] Licence choisie par Jerem, fichier de licence et en-têtes ajoutés à ce moment-là seulement ; avis des dépendances (`THIRD_PARTY_NOTICES`) générés.
- [ ] Politique de contribution (`CONTRIBUTING.md`) et de sécurité (`SECURITY.md` : canal de signalement, délais) à rédiger.
- [ ] Marque : vérifier le nom retenu (proximité avec QGIS, logiciel de cartographie libre) auprès des registres de marques et des dépôts publics avant toute communication.
- [ ] Documentation publique relue par le documentaliste et l'humaniseur ; aucun renvoi à un journal interne.

Le dépôt OntoForge actuel ne change pas de licence.

## Ordre d'extraction proposé {#ordre}

| Étape | Contenu | Pourquoi à ce rang | Effort |
|---|---|---|---|
| 1 | Référence Python alimentée par le vocabulaire JSON : `search.parse` et `guided.to_sparql` lisent `vocabulary.schema.json` au lieu d'`OntoModel` ; fixtures identiques hors champs ajoutés | **fait en L71** ; risque 2 de L70 levé sur les 73 phrases et 17 arbres | M |
| 2 | Codes stables des notes, positions de jetons en unités UTF-16, constantes partagées, contrats des requêtes prédéfinies et des endpoints | **fait en L71** ; contrat 0.2.0, puis 0.3.0 en L75 et 0.4.0 en L84 (politique d'endpoints fournie par l'hôte) | S |
| 3 | `qgi-core` : modules purs du front (`logic.ts`, `model.ts`, `vocabComplete.ts`, `sparqlComplete.ts`) déplacés dans le paquet et importés par OntoForge ; un seul `osa` / `STOP` lus dans `qgi/contracts/constants.json` | une seule source dès le premier déplacement ; dépendances inverses de l'assistant résolues | M ; **pas fait** : le cœur existe (étape 4) mais l'écran garde ses copies (`frontend/src/lib/vocabComplete.ts`), non fait par L83 (composant livré sans migration d'OntoForge, D-L83-01) |
| 4 | `qgi-core` : port de `tokenize`, `parse`, `logic_tree`, `validate_structure`, `to_sparql`, liaison des paramètres ; rejoue les fixtures au caractère près | cœur utilisable hors OntoForge ; **fait en L72** (`@qgi/core` 0.1.0 ; 310 tests au 21/12 après L96) | L |
| 5 | Adaptateurs d'OntoForge (HTTP vers les routes existantes) ; route d'exécution « SPARQL du cœur » revalidée côté serveur ; endpoints nommés derrière le proxy (liste blanche, SSRF) | bascule de l'analyse vers le cœur sans perte de garde-fou ; **partiel** : proxy d'exécution et endpoints nommés faits en L74 (`qgi/contracts/host-proxy.md`), l'analyse de l'écran passe encore par le serveur | M |
| 6 | Requêtes prédéfinies dans OntoForge : chargement JSON / YAML validé avec chemins d'erreur, liste et formulaire de paramètres | exigence de Jerem ; dépend des étapes 4 et 5 ; **fait en L74** (fichier de configuration d'instance, liste et formulaire de paramètres dans l'écran) | M |
| 7 | `qgi-ui` : `<qgi-view>` (Shadow DOM, thème `--qgi-*`, icônes SVG, i18n `qgi.*`), monté par l'écran Requêtes d'OntoForge ; recettes L65 à L69 vertes | l'écran actuel devient le premier client ; **composant livré en L83 et complété en L84** (`qgi/packages/ui`, contrat 0.4.0), montage dans OntoForge non fait (D-L83-01) | L |
| 8 | Mode 100 % navigateur (triplestore WASM) et page de démonstration, puis préparation de l'ouverture (liste de contrôle ci-dessus) | après stabilisation des contrats ; à venir | M |
