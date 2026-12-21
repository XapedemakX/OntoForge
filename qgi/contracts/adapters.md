# Adaptateurs QGI (contrat 0.4.0, À CONFIRMER)

Interfaces que l'hôte fournit au cœur `qgi-core` et au composant `<qgi-view>`. Écrites en TypeScript pour décrire le contrat ; L72 livre le cœur (`qgi/packages/core`) et, dans le cœur, une implémentation par défaut de `Executor` (SPARQL 1.1 Protocol), le registre des endpoints et celui des requêtes prédéfinies (exigence de Jerem). Chaque objet échangé porte ou dérive d'un schéma de `qgi/contracts/` ; `contract_version` vaut `0.4.0` (L71 : notes à codes, positions UTF-16, vocabulaire étendu, traductions hors composant, requêtes prédéfinies, endpoints ; L75, 0.3.0 : individus à la demande ; L84, 0.4.0 : politique d'endpoints fournie par l'hôte, voir [Politique d'endpoints](#endpoint-policy)). Un document 0.2.0 ou 0.3.0 reste lu, sauf une configuration de composant qui porte `endpoint_policy`.

Règles communes :

- Toute méthode est asynchrone et accepte un `AbortSignal` (frappe suivante, démontage du composant).
- Une erreur est rendue sous la forme `QgiError` (codes de `events.schema.json`, `$defs/error`) ; un adaptateur ne renvoie jamais le texte brut d'un hôte distant (D-L41-01 côté OntoForge).
- Aucun adaptateur ne renvoie de secret au composant, et aucun secret n'est stocké dans la configuration ni dans l'état. Pour un endpoint SPARQL appelé directement par le cœur, l'hôte fournit un `AuthProvider` qui transforme le nom `auth_ref` en en-têtes pour une requête (jeton de courte durée de préférence) ; sinon l'authentification est faite par l'hôte, côté serveur (proxy).
- Lecture seule : un `Executor` refuse toute mise à jour SPARQL (`read-only`) avant tout appel réseau, comme `backend/ontoforge/queries/endpoint.py::query_form`.

```ts
export const CONTRACT_VERSION = '0.4.0'

export type Lang = string                       // BCP 47 : 'fr', 'en'
export type Iri = string
export type Mode = 'search' | 'guided' | 'free'

export interface QgiError { code: 'invalid-query' | 'read-only' | 'timeout' | 'rate-limited' | 'unreachable'
  | 'not-configured' | 'too-large' | 'internal'; status?: number; message: string }

/** Forme de query-tree.schema.json ($defs/guided). */
export interface QueryTree { root: { var: string; class_iri?: Iri | null }; steps?: Step[]; filters?: Filter[]; logic?: Record<string, Cond>;
  select?: SelectItem[]; order_by?: OrderItem[]; limit?: number | null; offset?: number | null; distinct?: boolean;
  subclasses?: boolean; label_lang?: string | null }
// Step, Filter, Cond, PathHop, SelectItem, OrderItem : champs identiques à query-tree.schema.json ($defs)

/** vocabulary.schema.json */
export interface Vocabulary { contract_version: string; source: { name: string; iri?: string | null; version?: string | null };
  languages: Lang[]; prefixes: Record<string, Iri>; datatypes?: Iri[]; classes: unknown[]; relations: unknown[]; attributes: unknown[];
  values: unknown[]; navigation: Record<Iri, unknown> }

/** analysis.schema.json (L71) : résultat de parse(texte). Comparer les notes par `code`, jamais par `text`. */
export interface Note { code: string; params: Record<string, string | number | string[]>; text: string }
export interface Token { start: number; end: number; start_utf16: number; end_utf16: number; text: string; role: string;
  use: string | null; iri: Iri | null; label: string | null }
export interface Analysis { tokens: Token[]; unmatched: string[]; notes: Note[]; widened: boolean;
  tree: QueryTree | null; tree_logic: QueryTree | null; sparql: string | null }
```

Référence Python : `backend/ontoforge/queries/search.py::parse` sur `backend/ontoforge/queries/vocabulary.py::Vocabulary` (aucune lecture de l'ontologie) ; l'hôte OntoForge produit le vocabulaire par `backend/ontoforge/queries/vocabulary_export.py::vocabulary_from_project`.

## VocabularyProvider {#vocabulary}

Fournit le vocabulaire (classes, relations, attributs, libellés, valeurs connues, navigation). Équivalent OntoForge : `GET /api/projects/{pid}/query/search/vocab` et `GET /query/suggest` ; document complet calculé par `backend/ontoforge/queries/vocabulary_export.py::vocabulary_from_project` (domaines et portées effectifs, navigation par classe, formes SHACL comprises).

```ts
export interface VocabularyProvider {
  load(opts: { lang: Lang; signal?: AbortSignal }): Promise<Vocabulary>
  /** Valeurs d'un attribut ou individus d'une classe, filtrés par `q` (20 au plus) ; facultatif. */
  values?(opts: { classIri?: Iri; propertyIri?: Iri; q: string; signal?: AbortSignal }):
    Promise<{ values: { value: string; label: string; is_iri: boolean; lang?: string }[]; truncated: boolean }>
  /** Change quand le schéma change (clé de cache) ; facultatif. */
  version?(): string
  /** L75 (0.3.0), facultatif : individus d'une classe (sous-classes comprises) chargés à la demande, guidés par la portée d'une relation.
   *  `q` : début de libellé (autocomplétion) ; `refresh` : jeter ce que l'hôte garde pour la session et recharger. Au-delà du seuil de
   *  `constants.json` (`individuals.max_complete_*`), `complete` est faux et seule la recherche par préfixe répond. L'hôte applique les
   *  mêmes droits que pour `Executor.run` : jamais d'individu qu'un lecteur ne peut pas lire. */
  individuals?(opts: { classIri: Iri; q?: string; limit?: number; refresh?: boolean; signal?: AbortSignal }):
    Promise<{ items: { iri: Iri; label: string }[]; total: number; complete: boolean; truncated: boolean }>
}
```

Usage avec le cœur (L75) : `parse(texte, vocab)` renvoie `individual_requests` (classes et mots dont des individus lèveraient un repli sur une expression régulière) ; l'hôte charge, construit `vocab.withIndividuals({ [classe]: ensemble })` (forme `individuals` de `vocabulary.schema.json`) et relance `parse` une fois. `individual_choices` liste les mots ambigus : l'interface propose le choix et relance avec `picks` (clé du mot -> IRI). Référence : `backend/ontoforge/api/queries.py::_parse`.

## Executor {#executor}

Exécute un `SELECT` ou un `ASK` déjà généré. Équivalent OntoForge : `backend/ontoforge/api/queries.py::_executor` (triplestore local, endpoint temporaire ou enregistré).

```ts
export interface Row { [column: string]: { type: 'uri' | 'literal' | 'bnode' | 'triple'; value: string; datatype?: Iri; 'xml:lang'?: string } }
export interface RunResult { columns: string[]; rows: Row[]; truncated: boolean; total?: number | null; elapsed_ms?: number; boolean?: boolean | null
  /** L72, facultatifs : forme de la requête, triplets N-Triples d'un CONSTRUCT / DESCRIBE, endpoint utilisé */
  form?: 'SELECT' | 'ASK' | 'CONSTRUCT' | 'DESCRIBE'; graph?: string | null; endpoint?: string }

export interface Executor {
  readonly kind: 'sparql'
  /** Endpoint nommé de config.endpoints (absent = default_endpoint) ; l'URL et le secret restent chez l'hôte. */
  readonly endpointId?: string
  /** `limit` déjà borné par la configuration ; l'exécuteur ajoute ou abaisse le LIMIT (ligne de plus pour détecter la troncature). */
  run(query: string, opts: { limit: number; timeoutMs: number; signal?: AbortSignal }): Promise<RunResult>
  /** Comptage au-delà de la limite (facultatif) : `count_query` côté OntoForge. */
  count?(query: string, opts: { timeoutMs: number; signal?: AbortSignal }): Promise<number | null>
}
```

Implémentations : `SparqlHttpExecutor` (L72, livré dans le cœur : SPARQL 1.1 Protocol par `fetch` injectable, sur les endpoints du registre ; voir `qgi/packages/core/README.md`, section « Requêtes prédéfinies et endpoints ») ; prévues : `HttpProxyExecutor` (appelle le service de l'hôte, qui porte les secrets et les garde-fous), `OxigraphWasmExecutor` (mode démonstration 100 % navigateur, À VÉRIFIER). Neo4j et Curiosity : hors composant.

```ts
/** L72 : en-têtes d'authentification pour le NOM `auth_ref` d'un endpoint (null = aucun), le temps d'une requête.
 * L84 (SEC-L83-01) : DOIT comparer `ctx.origin` à sa propre liste d'origines et rendre null pour toute autre origine. */
export type AuthProvider = (authRef: string, ctx: { endpointId: string; origin: string }) =>
  Promise<Record<string, string> | null> | Record<string, string> | null
```

Endpoints (`config.endpoints`, L71, L72) : un endpoint `sparql-http` est appelé soit par l'exécuteur du cœur (l'endpoint doit autoriser l'origine de la page par CORS ; secret de courte durée fourni par l'`AuthProvider`), soit par le proxy de l'hôte. Le cœur applique la liste blanche `allowed_hosts` de la politique de l'hôte ([ci-dessous](#endpoint-policy)), refuse les adresses internes littérales, revalide toute redirection, impose lecture seule, délai, limite de lignes et taille de réponse. Ce qu'il ne peut pas faire dans un navigateur revient au proxy de l'hôte : refus des adresses internes après résolution DNS (SSRF), secret jamais exposé à la page, limite de débit. Un endpoint `host` désigne un `Executor` enregistré (`provider`). L'endpoint temporaire d'OntoForge à secret saisi dans la page reste hors composant.

Proxy d'exécution de l'hôte (L74) : routes, corps et codes d'erreur de référence dans `qgi/contracts/host-proxy.md` (en : `host-proxy.en.md`) ; un `HttpProxyExecutor` s'y branche (`run` → `POST …/query/run` avec `config_endpoint`, requête prédéfinie → `POST …/query/predefined/{id}/run`, registres → `GET …/query/qgi-config`).

## Politique d'endpoints (0.4.0) {#endpoint-policy}

Revue de sécurité L83, constat SEC-L83-01 ; décision de Jerem du 20/12 (D-L84-02). Jusqu'en 0.3.0, la liste blanche `endpoint_policy` était déclarée par la même configuration que les endpoints : une configuration influencée par un tiers pouvait autoriser sa propre origine et recevoir le jeton de l'`AuthProvider`. Depuis 0.4.0, la politique vient de l'hôte, par un adaptateur :

```ts
/** config.schema.json, $defs/endpoint_policy */
export interface EndpointPolicy { allowed_hosts?: string[]; user_urls?: boolean; deny_private_networks?: true }

registerAdapters('app', {
  executor, auth,
  endpointPolicy: { allowed_hosts: ['sparql.example.org'] },   // copie figée à l'enregistrement
})
```

| Règle | Détail |
|---|---|
| Où la lire | jeu nommé par `config.providers.executor` (le même que `auth`) |
| Absente | liste vide : seuls les endpoints `kind: host` sont acceptés |
| `endpoint_policy` dans `config` | configuration refusée en entier (`/endpoint_policy`, message `host-policy-only`) ; le schéma 0.4.0 ne l'accepte plus au premier niveau |
| Cœur seul | `EndpointRegistry.from(config, { policy })` : avec `policy`, `config.endpoint_policy` est refusée ; sans `policy` (appel direct par l'hôte, objet de confiance), lue comme avant |
| `AuthProvider` | contrôle `ctx.origin` contre sa propre liste (défense en profondeur : une erreur de politique ne suffit pas à livrer un jeton) |
| Serveur de l'hôte | la configuration d'instance (OntoForge : `instance_config.py`, L74) garde sa clé `endpoint_policy`, validée contre `$defs/endpoint_policy` ; `GET …/query/qgi-config` ne la renvoie plus |

Compatibilité : configuration 0.3.0 sans `endpoint_policy` acceptée telle quelle ; avec, à migrer (déplacer la liste dans `registerAdapters`).

## Translator (facultatif, hôte) {#translator}

L71, décision de Jerem : le composant produit l'arbre et le SPARQL ; il ne traduit pas. Un hôte qui veut d'autres sorties fournit un adaptateur `translate` ; le composant affiche ses sorties telles quelles (`config.host_outputs`). OntoForge : Cypher Neo4j, pseudo-code Curiosity, GraphQL, calculés côté serveur (`backend/ontoforge/queries/builder.py::build_all`, `backend/ontoforge/queries/translate.py::translate`, qui dépend du `PGModel` et de l'algèbre SPARQL de rdflib). Les fixtures rangent ces sorties sous `host_outputs`, non exigées du cœur.

```ts
export interface HostOutput { id: string; text: string | null; notes: string[]; lossy?: boolean; supported?: boolean }
export interface Translator {
  outputs(): string[]                           // ids déclarés dans config.host_outputs
  translate(input: { tree?: QueryTree | null; sparql: string }, opts: { output: string; signal?: AbortSignal }): Promise<HostOutput>
}
```

## QueryStore {#store}

Bibliothèque des requêtes enregistrées. Équivalent OntoForge : `backend/ontoforge/queries/saved.py` (fichier `queries.json` du projet, annexe du `.krk`).

```ts
export interface SavedQuery { id: string; name: string; description?: string; tree?: QueryTree | null; sparql?: string | null;
  created_at?: string; updated_at?: string }
export interface QueryStore {
  readonly writable: boolean
  list(signal?: AbortSignal): Promise<SavedQuery[]>
  get(id: string): Promise<SavedQuery>
  save?(q: Omit<SavedQuery, 'id'> & { id?: string }): Promise<SavedQuery>
  remove?(id: string): Promise<void>
  /** L71 : requêtes prédéfinies (predefined-queries.schema.json) ; `ref` = config.predefined_queries quand c'est un nom.
   *  L'hôte lit le fichier (JSON ou YAML), le cœur valide (schéma puis contrôles, erreurs avec chemin) et lie les paramètres. */
  predefined?(ref: string, signal?: AbortSignal): Promise<{ document: unknown; source: string }>
}
```

Requêtes prédéfinies (L72) : le cœur fournit le registre (`PredefinedRegistry` : liste filtrée, libellés, formulaire de paramètres décrit en données, exécution par `id`) ; `predefined()` ne fait que remettre le document. La liaison des paramètres est faite par le cœur (`backend/ontoforge/queries/predefined.py::bind` en référence) : arbre = remplacement typé aux pointeurs `binds` puis rendu SPARQL échappé ; SPARQL libre = clause `VALUES` insérée en tête du groupe WHERE, termes sérialisés par le cœur. Jamais de concaténation de texte saisi. Lecture seule imposée.

Correspondance : le champ `tree` s'appelle `guided` dans `backend/ontoforge/queries/saved.py::SavedQuery` ; l'adaptateur d'OntoForge renomme, le stockage existant ne change pas.

Implémentations prévues : `HttpQueryStore` (hôte), `LocalStorageQueryStore` (démonstration ; jamais de résultat ni de secret stocké).

## Assistant (facultatif) {#assistant}

Question en langage naturel vers arbre de requête, par un LLM de l'hôte. Équivalent OntoForge : `POST /query/nl` (`backend/ontoforge/queries/nl.py::interpret`, validation stricte `sanitize`, repli déterministe). Le composant ne voit jamais la clé du fournisseur.

```ts
export interface Assistant {
  ask(question: string, opts: { lang: Lang; signal?: AbortSignal }):
    Promise<{ tree: QueryTree | null; explanation?: string; unmatched: string[]; notes: string[] }>
}
```

L'arbre renvoyé est revalidé par le cœur (schéma + bornes) avant affichage : une réponse d'assistant est une donnée non fiable.

## I18n {#i18n}

```ts
export interface I18n {
  lang: Lang
  t(key: string, params?: Record<string, string | number>): string
  /** Catalogue fourni par l'hôte pour une langue non livrée ; clés « qgi.* ». */
  extend?(lang: Lang, messages: Record<string, string>): void
}
```

Le composant livre `fr` et `en` (clés aujourd'hui `q.*` et `qs.*` dans `frontend/src/i18n/fr.json`, à renommer `qgi.*` à l'extraction).

## Thème {#theme}

Pas d'adaptateur : variables CSS publiques `--qgi-*` sur l'élément hôte (traversent le Shadow DOM), plus `config.theme.scheme`. Liste fermée et grammaire par jeton en liste blanche (L83, L84 : `qgi/packages/ui/README.md`, section Thème) ; correspondance avec les variables d'OntoForge (`--ink`, `--accent`, `--accent-soft`…) à faire par l'hôte.

## Enregistrement {#registry}

```ts
// côté hôte, avant de monter le composant
import { registerAdapters } from '@qgi/ui'         // nom de paquet gardé (D-L83-01), disponibilité à vérifier ; fichier livré : dist/qgi-view.js
registerAdapters('default', { vocabulary, executor, store, translator, i18n, auth, endpointPolicy })   // L84 : assistant pas encore consommé
// <qgi-view config='{"contract_version":"0.4.0","providers":{"vocabulary":"default","executor":"default"}}'></qgi-view>
```

`config.providers` (voir `config.schema.json`) ne contient que des noms de registre : jamais d'URL avec jeton ni de secret dans un attribut HTML.

Implémentation (L83, `qgi/packages/ui/src/adapters.ts`) : `vocabulary`, `executor`, `store` et `i18n` sont pris dans le jeu nommé par `config.providers` ; `auth` (`AuthProvider`) et `endpointPolicy` (0.4.0) dans le jeu de l'exécuteur ; `translator` et `store` (L84) dans les jeux nommés par `providers.translator` et `providers.store` ; un endpoint `kind: host` désigne par son `provider` le jeu dont l'`executor` l'exécute. Membres décrits ci-dessus que le composant n'appelle pas aujourd'hui : `VocabularyProvider.version`, `Executor.count`, `QueryStore.get`, `I18n.extend` (`I18n.lang` est facultatif, seul `t` est appelé, le catalogue livré sert de repli). `QueryStore` : `writable`, `list`, `save`, `remove`, `predefined` sont facultatifs. Un nom ou une forme invalide lève une `TypeError` ; un réenregistrement recharge les éléments montés qui l'utilisent.
