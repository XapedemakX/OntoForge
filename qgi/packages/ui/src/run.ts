/**
 * Exécution d'une requête par le composant. Deux chemins, tous deux en lecture seule contrôlée AVANT tout appel :
 * - endpoints configurés (`config.endpoints`) : exécuteur SPARQL 1.1 Protocol du cœur (`SparqlHttpExecutor`) sur le registre
 *   d'endpoints (liste blanche, adresses internes littérales refusées, redirections revalidées, délai, taille), les endpoints
 *   `kind: host` étant confiés aux exécuteurs enregistrés par l'hôte (`provider` = nom du jeu d'adaptateurs) ;
 * - sinon : adaptateur `executor` désigné par `config.providers.executor`.
 * Les erreurs sont ramenées aux codes de events.schema.json ; aucun texte venu d'un hôte distant n'est gardé.
 */
import { EndpointRegistry, QgiError, SparqlHttpExecutor, queryForm, type AuthProvider, type EndpointPolicy, type Executor, type FetchLike, type Row, type Term } from '@qgi/core'
import { ERROR_CODES, type ErrorCode } from './events.js'
import { safeText } from './results.js'

export interface RunRequest { endpointId?: string | null; limit: number; timeoutMs: number; signal?: AbortSignal }
export interface Result {
  columns: string[]; rows: Row[]; truncated: boolean; total: number | null; elapsed_ms: number | null; boolean: boolean | null
  endpoint: string | null
}
export interface RunError { code: ErrorCode; status: number | null }

export const MAX_COLUMNS = 200
/** SEC-L83-04 : longueur maximale d'un nom de colonne affiché (en-tête du tableau, détail des événements) */
export const MAX_COLUMN_NAME = 200
const MAX_VALUE = 10000

/** Erreur de code stable ; `null` pour une annulation (frappe suivante, démontage). */
export function toRunError(e: unknown): RunError | null {
  if (e && typeof e === 'object') {
    const o = e as { name?: unknown; code?: unknown; status?: unknown }
    if (o.name === 'AbortError') return null
    if (typeof o.code === 'string') {
      const status = typeof o.status === 'number' && Number.isInteger(o.status) ? o.status : null
      if ((ERROR_CODES as readonly string[]).includes(o.code)) return { code: o.code as ErrorCode, status }
      // codes propres au cœur (vocabulaire, document, classe inconnue) : requête impossible à former
      if (e instanceof QgiError) return { code: 'invalid-query', status }
    }
  }
  return { code: 'internal', status: null }
}

function term(x: unknown): Term | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  if (typeof o.value !== 'string' || !['uri', 'literal', 'bnode', 'triple'].includes(o.type as string)) return null
  const t: Term = { type: o.type as Term['type'], value: o.value.slice(0, MAX_VALUE) }
  if (typeof o.datatype === 'string') t.datatype = o.datatype.slice(0, 500)
  if (typeof o['xml:lang'] === 'string') t['xml:lang'] = (o['xml:lang'] as string).slice(0, 35)
  return t
}

/** Forme sûre d'un résultat venu d'un adaptateur : colonnes en texte, lignes bornées à `limit`, termes vérifiés. */
export function normalizeResult(r: unknown, limit: number, endpoint: string | null = null): Result {
  const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
  const source = (Array.isArray(o.columns) ? o.columns : []).filter((c): c is string => typeof c === 'string').slice(0, MAX_COLUMNS)
  // SEC-L83-04 : noms venus de l'exécuteur (head.vars d'un endpoint distant) nettoyés comme les cellules et bornés ; deux noms
  // devenus identiques sont distingués par un suffixe. Les lignes sont relues sous le nom d'origine, rangées sous le nom nettoyé.
  const columns: string[] = []
  for (const c of source) {
    const base = safeText(c, MAX_COLUMN_NAME) || '?'
    let name = base
    for (let i = 2; columns.includes(name); i++) name = `${base.slice(0, MAX_COLUMN_NAME - 6)} (${i})`
    columns.push(name)
  }
  const raw = Array.isArray(o.rows) ? o.rows : []
  const rows: Row[] = []
  for (const x of raw.slice(0, limit)) {
    if (!x || typeof x !== 'object') continue
    const row: Row = {}
    source.forEach((c, i) => {
      const t = Object.prototype.hasOwnProperty.call(x, c) ? term((x as Record<string, unknown>)[c]) : null
      // defineProperty : une colonne nommée « __proto__ » reste une propriété propre (aucun changement de prototype)
      if (t) Object.defineProperty(row, columns[i], { value: t, enumerable: true, writable: true, configurable: true })
    })
    rows.push(row)
  }
  const total = typeof o.total === 'number' && Number.isInteger(o.total) && o.total >= 0 ? o.total : null
  return {
    columns, rows, truncated: Boolean(o.truncated) || raw.length > limit, total,
    elapsed_ms: typeof o.elapsed_ms === 'number' && Number.isFinite(o.elapsed_ms) ? o.elapsed_ms : null,
    boolean: typeof o.boolean === 'boolean' ? o.boolean : null,
    endpoint: typeof o.endpoint === 'string' ? o.endpoint.slice(0, 64) : endpoint,
  }
}

export interface RunnerOptions {
  /** `config.endpoints` (sous-ensemble endpoints / default_endpoint) ou null */
  endpoints: Record<string, unknown> | null
  /** politique d'endpoints de l'HÔTE (adaptateur `endpointPolicy`, SEC-L83-01) ; absente = liste blanche vide (endpoints `host` seuls).
   * Une `endpoint_policy` glissée dans `endpoints` est refusée par le cœur. */
  policy?: EndpointPolicy | null
  /** exécuteur de `config.providers.executor` (chemin sans endpoints configurés) */
  executor: Executor | null
  /** exécuteurs enregistrés par nom (endpoints `kind: host`) */
  hosts: Record<string, Executor>
  auth?: AuthProvider | null
  fetch?: FetchLike
}

export class Runner {
  readonly registry: EndpointRegistry | null
  readonly issues: { path: string; message: string }[]
  private readonly core: SparqlHttpExecutor | null
  private readonly executor: Executor | null

  constructor(o: RunnerOptions) {
    this.executor = o.executor
    if (o.endpoints) {
      // la configuration entière a déjà été validée par config.schema.json (readConfig) : contrôles du registre seulement
      const sub = Object.fromEntries(Object.entries(o.endpoints).filter(([, v]) => v !== undefined))
      const { registry, issues } = EndpointRegistry.from(sub, { policy: o.policy ?? {} })
      this.registry = registry
      this.issues = issues
      this.core = registry ? new SparqlHttpExecutor(registry, { hosts: o.hosts, auth: o.auth ?? undefined, fetch: o.fetch }) : null
    } else {
      this.registry = null
      this.issues = []
      this.core = null
    }
  }

  /** Endpoints proposés à l'utilisateur (id, libellé dans `lang`) ; vide sans configuration d'endpoints. */
  endpoints(lang: string): { id: string; label: string }[] {
    return this.registry ? this.registry.list(lang).map((e) => ({ id: e.id, label: e.label })) : []
  }

  get defaultEndpoint(): string | null {
    return this.registry?.defaultId ?? null
  }

  /** Exécuteur à passer à `PredefinedRegistry.run` (même contrôle de lecture seule) ; sans endpoint propre à l'entrée,
   * `fallbackEndpoint` (celui choisi dans l'interface). */
  asExecutor(fallbackEndpoint: string | null = null): Executor {
    return {
      kind: 'sparql',
      run: (q, opts = {}) => this.run(q, {
        endpointId: opts.endpointId ?? fallbackEndpoint, limit: opts.limit ?? 100, timeoutMs: opts.timeoutMs ?? 30000, signal: opts.signal as AbortSignal | undefined,
      }) as never,
    }
  }

  get ready(): boolean {
    return this.registry ? this.core !== null : this.executor !== null
  }

  async run(query: string, req: RunRequest): Promise<Result> {
    queryForm(query) // lecture seule et taille, avant tout appel (lève QgiError read-only / too-large / invalid-query)
    if (this.registry) {
      if (!this.core) throw new QgiError('not-configured', 'endpoints')
      const id = req.endpointId ?? this.registry.defaultId
      if (!id || !this.registry.has(id)) throw new QgiError('not-configured', 'endpoint')
      const r = await this.core.run(query, { endpointId: id, limit: req.limit, timeoutMs: req.timeoutMs, signal: req.signal })
      return normalizeResult(r, req.limit, id)
    }
    if (!this.executor) throw new QgiError('not-configured', 'executor')
    const r = await this.executor.run(query, { limit: req.limit, timeoutMs: req.timeoutMs, signal: req.signal })
    return normalizeResult(r, req.limit, null)
  }
}
