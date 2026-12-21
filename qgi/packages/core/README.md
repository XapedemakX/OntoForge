# @qgi/core : cœur TypeScript de QGI {#qgi-core}

Cœur sans interface du composant de requêtage QGI (nom du paquet `@qgi/core`, D-L72-01 ; disponibilité à vérifier avant ouverture). Il lit un vocabulaire JSON, analyse une phrase libre, produit un arbre de requête et du SPARQL 1.1, propose des suggestions d'autocomplétion, gère les requêtes prédéfinies (registre, formulaire de paramètres, liaison typée) et les endpoints configurables (registre, liste blanche), et fournit un exécuteur SPARQL 1.1 Protocol par défaut. ESM et types TypeScript, aucune dépendance d'exécution, aucun DOM : il tourne dans un navigateur, sous Node (20 ou plus) et dans Electron. Seul l'exécuteur fait des appels réseau, vers les endpoints de la configuration et par une fonction `fetch` injectable.

C'est le port de la référence Python d'OntoForge (`backend/ontoforge/queries/`), validé au caractère près par le jeu de tests communs `qgi/fixtures/` (78 phrases, 17 arbres, requête libre par défaut, 29 liaisons et 2 contrôles de requêtes prédéfinies, 27 cas d'individus chargés à la demande depuis L75, contrats 0.3.0). La référence fait foi : un écart est un défaut du cœur.

## Installation et build {#installation}

Depuis `qgi/` (espace de travail npm) :

```bash
npm ci            # dépendances de développement : typescript 5.6.3, esbuild 0.21.5, @types/node 22.20.8
npm run build     # contrôle des fichiers générés, puis tsc -> packages/core/dist (JS ESM + .d.ts)
npm test          # build, puis node --test : 310 tests (conformance, schémas, sécurité, autocomplétion, endpoints, exécution, lecture de fichiers, comparaison au Python)
npm run size      # taille empaquetée et minifiée (esbuild), puis gzip
```

Les constantes et les schémas des contrats sont copiés de `qgi/contracts/` dans `src/generated/` par `npm run gen` (dans `packages/core`) ; `npm run build` échoue si la copie est périmée. Les tests qui comparent au Python (`test/property.test.ts`, `test/execution.test.ts`, une partie de `test/schema.test.ts`) sont sautés si `python3` et le backend d'OntoForge ne sont pas installés ; `QGI_PYTHON` désigne un autre interpréteur, `QGI_SKIP_PYTHON=1` les saute. L'interpréteur doit avoir les dépendances du backend (dont `httpx`) : sinon `test/execution.test.ts` échoue au lieu d'être sauté.

## Exemple : phrase vers SPARQL {#exemple}

```ts
import { Vocabulary, parse, toSparql } from '@qgi/core'

const vocab = new Vocabulary(vocabularyDocument, 'en')          // document conforme à vocabulary.schema.json
const a = parse('Model made by Renault or Toyota', vocab, { lang: 'en' })

a.tokens      // jetons : rôle (class, relation, text…), usage (root, step, filter…), positions start/end et start_utf16/end_utf16
a.notes       // [{ code, params, text }] : comparer code et params, jamais le texte
a.tree        // arbre de requête complet (query-tree.schema.json, $defs/guided)
a.tree_logic  // même requête en groupe OU (phrase guidée) quand « l'une des valeurs » a été reconnu, sinon null
a.sparql      // SELECT DISTINCT ?vehicleModel ?brand WHERE { … FILTER((REGEX(STR(?brand_brandName), "(r…|t…)", "i"))) } LIMIT 200

toSparql(a.tree_logic, vocab)   // l'arbre ET / OU donne le même ensemble de lignes
```

Sur le vocabulaire automaint (`qgi/fixtures/vocabulary.automaint.json`), la phrase ci-dessus donne exactement le SPARQL du cas `l68-expected-03` des fixtures.

## Règles de lecture d'une phrase {#lecture}

Portées de la référence `search.py` ; les mots sont dans `qgi/contracts/constants.json`.

| Règle | Effet |
|---|---|
| Négation (L96, D-L96-01) | « without », « not », « sans », « pas », « non » devant une relation suivie de valeurs : le lien et ses critères sont niés ensemble (`NOT EXISTS`), les éléments sans aucun lien sont compris. Une négation non appliquée reste signalée (mot au rôle `unknown`) |
| Classe ou individu (L96, D-L86-01 B) | après une relation, un mot qui est les deux est lu comme individu si la portée de la relation l'attend (individus chargés) ; sinon la classe |
| Libellé de relation entier (L96, D-L96-03) | « part of » écrit en entier est la relation si une classe déjà citée la porte et que la classe qui suit est dans sa portée |
| Libellés de plusieurs mots (L95) | les mots vides d'un libellé (« made by ») prennent son rôle et son IRI dans `tokens` ; la requête ne change pas |
| Valeurs d'une même variable (L95, D-L95-01) | des valeurs connues donnent un seul critère « est l'un de » dans l'arbre ET / OU |

Limites connues : `journal/L96/defauts.md`.

## API {#api}

| Fonction ou classe | Rôle | Référence Python |
|---|---|---|
| `new Vocabulary(doc, lang?, limits?)`, `Vocabulary.fromJSON(text)` | vue indexée en lecture seule, ordre des listes conservé ; `withLang`, `label`, `up`, `down`, `applies` (vrai, faux ou null = indéterminé), `targetClasses`, `forClass` ; L75 : `withIndividuals(ensembles)` ajoute les individus d'une classe chargés à la demande (nouvelle vue, l'original n'est pas modifié) | `vocabulary.py::Vocabulary` |
| `parse(text, vocab, { lang, msgLang, limit, picks })` | analyse d'une phrase libre (forme de `analysis.schema.json`) ; L75 : `individual_requests` (classes dont il faut charger les individus), `individual_choices` (ambiguïtés) et `picks` (choix de l'utilisateur : clé du mot vers IRI) ; une IRI invalide du vocabulaire donne une note `analysis_error`, comme la route | `search.py::parse`, `api/queries.py::_parse` |
| `tokenize(text)` | jetons bruts (points de code) | `search.py::tokenize` |
| `readTree`, `validateTree`, `validateStructure`, `lowerLogic` | lecture avec valeurs par défaut, validation et bornes, abaissement des groupes ET | `guided.py` |
| `toSparql(tree, vocab?, prefixes?)` | rendu SPARQL 1.1 au caractère près | `guided.py::to_sparql` |
| `logicTree(tree, alts)` | reconstruction ET / OU | `search.py::logic_tree` |
| `defaultFreeSparql(vocab)` | requête libre proposée par défaut | `search.py::default_free_sparql` |
| `vocabItems`, `suggest`, `tryInstead`, `currentWord`, `applySuggestion` | autocomplétion pure | `search.py::vocab`, `frontend/src/lib/vocabComplete.ts` |
| `checkPredefined`, `bindPredefined`, `whereBrace`, `resolvePointer` | requêtes prédéfinies : contrôles hors schéma, liaison typée | `predefined.py` |
| `fold`, `stem`, `osa`, `tolerance`, `accentRegex`, `anyOf` | repli, racinisation, distance d'édition (plafond explicite), motifs insensibles aux accents | `search.py` |
| `PredefinedRegistry.from(doc, { vocab, endpoints })` : `list`, `facets`, `autoRun`, `form`, `bind`, `run` | registre des requêtes prédéfinies : liste filtrée (groupe, étiquette, langue), libellés multilingues, formulaire de paramètres décrit en données, liaison et exécution par `id` | `predefined.py` |
| `EndpointRegistry.from(config, { allowUserUrls, policy })` : `get`, `list`, `allows`, `adHoc` | registre des endpoints nommés (`endpoints`, `default_endpoint`) : liste blanche, défaut, URL hors configuration seulement avec l'option d'administration ; 0.4.0 (SEC-L83-01) : `policy` = politique de l'hôte, `config.endpoint_policy` alors refusée (sans `policy`, objet de confiance de l'hôte, lue comme avant) | `config.schema.json` |
| `new SparqlHttpExecutor(endpoints, { fetch, auth, hosts })` : `run`, `forEndpoint` | exécuteur SPARQL 1.1 Protocol (adaptateur `Executor`) | `endpoint.py::query_form`, `force_limit` |
| `queryForm`, `forceLimit` | lecture seule (forme de la requête), plafond du LIMIT | `endpoint.py` |
| `@qgi/core/schema` : `validate`, `validateVocabulary`, `validateQueryTree`, `validateConfig`, `validateAnalysis`, `validateEvent`, `loadPredefined`, `loadPredefinedRegistry`, `loadEndpointRegistry` | validation par les schémas des contrats ; chargements stricts (taille, schéma, contrôles) | `jsonschema`, `predefined.py::check` |
| `@qgi/core/node` : `readDocumentFile(path, { parseYaml })` | lecture bornée d'un fichier JSON ou YAML (analyseur YAML fourni par l'hôte), Node seulement | sans objet |

Erreurs : `QgiError` (`code` stable : ceux de `events.schema.json` pour l'exécution, `invalid-query`, `read-only`, `timeout`, `rate-limited`, `unreachable`, `not-configured`, `too-large`, `internal`, plus `invalid-vocabulary`, `invalid-document`, `unknown-class` ; `status` HTTP ; `toEvent()` donne la forme de l'événement), `GuidedError` (arbre invalide, messages de la référence), `PredefinedError` (`path` : pointeur JSON de l'élément fautif, `detail` : message).

## Intégration minimale {#integration}

Node (ESM) :

```js
import { readFileSync } from 'node:fs'
import { Vocabulary, parse } from '@qgi/core'
const vocab = Vocabulary.fromJSON(readFileSync('vocabulary.json', 'utf8'), 'fr')
console.log(parse('véhicules fabriqués par Toyota', vocab).sparql)
```

Navigateur (module ES, sans outil de build ; le vocabulaire vient de l'hôte, adaptateur `VocabularyProvider`) :

```html
<script type="module">
  import { Vocabulary, parse, suggest, vocabItems } from './qgi-core/index.js'
  const vocab = new Vocabulary(await (await fetch('/api/qgi/vocabulary')).json(), 'fr')
  const items = vocabItems(vocab).items
  input.addEventListener('input', () => {
    list.replaceChildren(...suggest(items, input.value.split(/\s+/).pop()).map((s) => new Option(s.item.label)))
    out.textContent = parse(input.value, vocab).sparql ?? ''
  })
</script>
```

Exécution : par l'exécuteur du cœur (`SparqlHttpExecutor`, section [Requêtes prédéfinies et endpoints](#execution)) ou par celui de l'hôte (adaptateur `Executor`, `qgi/contracts/adapters.md`) ; dans les deux cas, le serveur qui reçoit la requête revalide la lecture seule et les bornes. Les libellés, valeurs et résultats s'affichent comme du texte, jamais comme du HTML.

## Requêtes prédéfinies et endpoints {#execution}

Exigence de Jerem (L72) : les requêtes prédéfinies et les endpoints configurables font partie du cœur.

```ts
import { EndpointRegistry, PredefinedRegistry, SparqlHttpExecutor } from '@qgi/core'
import { loadEndpointRegistry, loadPredefinedRegistry } from '@qgi/core/schema'

const { registry: endpoints, issues } = loadEndpointRegistry(config)             // config.schema.json puis liste blanche
const { registry: queries } = loadPredefinedRegistry(predefinedDoc, { vocab, endpoints })
const executor = new SparqlHttpExecutor(endpoints, {
  auth: async (authRef) => ({ Authorization: `Bearer ${await host.shortLivedToken(authRef)}` }),  // fournisseur de l'hôte
  hosts: { 'app-proxy': hostExecutor },                                          // endpoints « kind: host »
})
queries.list({ lang: 'fr', group: 'catalogue' })   // [{ id, label, description, tags, ready, … }]
queries.form('models_by_brand', 'fr')              // champs : type, saisie, libellé, bornes, valeurs proposées
await queries.run('models_by_brand', { brand: 'Toyota' }, executor)   // colonnes, lignes, troncature, durée
```

| Garantie | Où |
|---|---|
| Lecture seule : SELECT, ASK, CONSTRUCT, DESCRIBE ; mot clé de mise à jour refusé où qu'il soit (après un commentaire, un PREFIX ou un « ; ») ; L84 (SEC-L83-03) : `SERVICE`, `SERVICE SILENT`, `FROM`, `FROM NAMED` refusés (`read-only`, message de `SERVICE` identique au backend), échappements `\u` / `\U` hors chaîne ou produisant un délimiteur dans une chaîne refusés (`invalid-query`) ; aucun appel réseau dans ce cas | `queryForm` |
| Endpoint pris dans la configuration ; hôte dans `allowed_hosts` (port compris) ; adresses littérales internes ou écrites en chiffres refusées ; URL saisie seulement avec l'option d'administration `allowUserUrls` et `endpoint_policy.user_urls` | `EndpointRegistry` |
| Délai maximal (celui de l'endpoint, 300 s au plus) par AbortController ; annulation par l'appelant | `SparqlHttpExecutor.run` |
| LIMIT plafonné à `max_rows + 1` (5 000 au plus), troncature signalée même si l'endpoint ignore le LIMIT | `forceLimit`, `run` |
| Réponse lue par morceaux, arrêt au-delà de 16 Mio (réglable) ; valeurs et colonnes bornées ; JSON SPARQL vérifié | `run` |
| Redirections : `redirect: 'manual'` ; suivies (3 au plus) seulement si la destination passe la liste blanche ; authentification retirée si l'origine change | `run` |
| En-têtes de la configuration non secrets ; secret obtenu par le fournisseur `auth` à partir du nom `auth_ref`, utilisé pour la requête puis oublié ; jamais dans la configuration, l'état, un résultat ni un message | `run` |
| Erreurs à codes stables, sans texte distant | `QgiError.toEvent` |

Ce que le cœur ne peut PAS garantir seul dans un navigateur, et qui revient à l'hôte ou à un proxy :

| Limite | Pourquoi | Qui |
|---|---|---|
| CORS | le navigateur bloque un endpoint qui n'autorise pas l'origine de la page | l'endpoint (en-têtes CORS) ou le proxy de l'hôte (endpoint `kind: host`) |
| SSRF après résolution DNS | le navigateur ne donne pas l'adresse résolue : un nom autorisé peut pointer vers une adresse interne | proxy côté serveur (contrôle après résolution, redirections comprises) |
| Secret | un jeton remis au code de la page est lisible par tout script de la page | jeton de courte durée et de portée minimale, ou proxy qui ajoute le secret côté serveur |
| Redirections dans un navigateur | `redirect: 'manual'` rend une réponse opaque : la destination n'est pas vérifiable, la requête est refusée | proxy de l'hôte si l'endpoint redirige |
| Limite de débit | le cœur ne connaît pas les autres utilisateurs | service de l'hôte |

Piste (non livrée en L72) : un proxy de référence pour Node (`qgi/packages/server`) qui réutilise `EndpointRegistry` et `SparqlHttpExecutor`, ajoute la résolution DNS et le refus des adresses internes (avec épinglage de l'adresse pour éviter le rebinding) et résout `auth_ref` côté serveur. Le faire correctement demande un agent HTTP à résolution contrôlée : coût supérieur à ce lot.

## Sécurité {#securite}

- Aucune évaluation dynamique (`eval`, `new Function`) : compatible avec une politique de sécurité de contenu stricte ; réseau seulement dans l'exécuteur (`fetch`), système de fichiers seulement dans `@qgi/core/node` ; vérifié par `test/security.test.ts` sur le code livré.
- Aucune expression régulière construite à partir d'une entrée : le découpage en jetons est un automate écrit à la main (temps linéaire) ; seul le validateur de schémas compile les motifs des schémas embarqués.
- Littéraux SPARQL échappés (ECHAR, `\uXXXX` pour les caractères de contrôle), IRI validées (IRIREF, fin de chaîne stricte), étiquettes de langue validées, nombres normalisés, motifs de repli d'accents construits caractère par caractère.
- Bornes : texte 300 points de code, 40 jetons, vocabulaire 4 000 entrées par liste et 8 Mio en JSON, arbre de profondeur 3 et 40 nœuds (garde de pile à 200 niveaux avant validation), valeurs de 200 caractères, `limit` 10 000, requêtes prédéfinies 256 Kio. Temps de l'analyse borné : phrases pathologiques testées sur automaint et sur un vocabulaire de 4 000 classes.

## Taille {#taille}

Mesurée le 2026-12-21 par `npm run size` (esbuild 0.21.5, minifié, ESM) :

| Point d'entrée | Minifié | gzip |
|---|---|---|
| `@qgi/core` | 103,3 Kio | 37,4 Kio |
| `@qgi/core/schema` (schémas embarqués compris) | 95,0 Kio | 29,4 Kio |

## Écarts connus avec la référence {#ecarts}

| Écart | Effet | Suite |
|---|---|---|
| Version Unicode : Node 22 suit Unicode 17, Python 3.13 Unicode 15.1 | un caractère attribué après 15.1 (environ 9 000 points de code) est une lettre ici, un caractère inconnu côté Python | attendu ; aucune différence sur les caractères attribués des deux côtés (`qgi/tools/compare_ts_py.mjs --unicode`) |
| Fin de chaîne stricte des IRI, variables, étiquettes de langue, préfixes | Python accepte un « \n » final (`$`) ; ici refusé, comme par les schémas JSON | volontaire (`journal/L72/defauts.md`) |
| Nombres JSON | `1.0` est un flottant en Python, un entier ici (JSON.parse ne distingue pas) : `1.0` contre `1` dans le SPARQL | sans effet sur les comparaisons numériques SPARQL ; aucun cas dans les fixtures |
| Messages des erreurs de type d'un arbre | la référence rend le texte de pydantic ; ici un message court avec le chemin | chemin d'erreur identique ; non comparé |
| Lecture d'un arbre plus stricte | un booléen ou un entier écrit en texte (`"true"`, `"100"`) est refusé ici, converti par pydantic | les documents conformes au schéma sont identiques |
