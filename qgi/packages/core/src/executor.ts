/**
 * Exécuteur SPARQL 1.1 Protocol fourni par le cœur (exigence de Jerem, L72), basé sur `fetch` (injectable : tests, hôtes qui
 * passent par leur propre proxy). Contrat : adaptateur `Executor` de qgi/contracts/adapters.md.
 *
 * Garanties, avant tout appel réseau : lecture seule (`queryForm` : SELECT, ASK, CONSTRUCT, DESCRIBE seulement, mots clés de mise
 * à jour refusés où qu'ils soient), endpoint pris dans le registre (liste blanche), LIMIT plafonné à `max_rows + 1` pour détecter
 * la troncature. Pendant l'appel : délai maximal (AbortController), taille de réponse bornée (lecture par morceaux, arrêt au-delà),
 * redirections non suivies sauf revalidation par le registre (3 au plus, authentification retirée si l'origine change), en-têtes de
 * la configuration non secrets ; l'authentification vient d'un fournisseur injecté par l'hôte à partir du NOM `auth_ref` et ne vit
 * que le temps de la requête (jamais dans la configuration, l'état, le résultat ni un message d'erreur). Erreurs : QgiError aux
 * codes stables de `events.schema.json` ; jamais le texte d'une réponse distante.
 *
 * Ce que l'exécuteur ne peut PAS garantir dans un navigateur : CORS (l'endpoint doit l'autoriser, sinon passer par le proxy de
 * l'hôte), SSRF après résolution DNS (un nom autorisé qui résout vers une adresse interne), confidentialité d'un secret remis par
 * le fournisseur d'authentification au code de la page. Voir docs/qgi/ARCHITECTURE.md, section « Exécution par le cœur ».
 */
import type { Endpoint, EndpointRegistry } from './endpoints.js'
import { parseUrl } from './endpoints.js'
import { QgiError } from './errors.js'
import { forceLimit, queryForm, type QueryForm } from './protocol.js'

/** Signal d'annulation (AbortSignal du navigateur ou de Node). */
export interface SignalLike {
  readonly aborted: boolean
  readonly reason?: unknown
  addEventListener?(type: 'abort', fn: () => void, opts?: { once?: boolean }): void
  removeEventListener?(type: 'abort', fn: () => void): void
}
interface ReaderLike { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(reason?: unknown): Promise<void> }
/** Sous-ensemble de `Response` utilisé. */
export interface FetchResponseLike {
  readonly status: number
  readonly type?: string
  readonly headers: { get(name: string): string | null }
  readonly body?: { getReader(): ReaderLike } | null
  text(): Promise<string>
}
export interface FetchInit { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string; signal: SignalLike; redirect: 'manual' }
export type FetchLike = (url: string, init: FetchInit) => Promise<FetchResponseLike>
/** Fournisseur d'authentification de l'hôte : en-têtes à ajouter pour le nom `authRef` (ex. un jeton de courte durée), ou null. */
export type AuthProvider = (authRef: string, ctx: { endpointId: string; origin: string }) =>
  Promise<Record<string, string> | null> | Record<string, string> | null

export interface Term { type: 'uri' | 'literal' | 'bnode' | 'triple'; value: string; datatype?: string; 'xml:lang'?: string }
export type Row = Record<string, Term>
export interface RunResult {
  form: QueryForm; columns: string[]; rows: Row[]; truncated: boolean; boolean: boolean | null
  /** CONSTRUCT / DESCRIBE : triplets N-Triples (une ligne par triplet), bornés à la limite */
  graph: string | null
  elapsed_ms: number; endpoint: string
}
export interface RunOptions { endpointId?: string | null; endpoint?: Endpoint; limit?: number; timeoutMs?: number; signal?: SignalLike }
/** Adaptateur d'exécution (qgi/contracts/adapters.md). */
export interface Executor { readonly kind: 'sparql'; readonly endpointId?: string; run(query: string, opts?: RunOptions): Promise<RunResult> }

export interface ExecutorOptions {
  fetch?: FetchLike
  auth?: AuthProvider
  /** exécuteurs de l'hôte pour les endpoints `kind: host` (clé = `provider`) */
  hosts?: Record<string, Executor>
  maxResponseBytes?: number
  maxRedirects?: number
  now?: () => number
}

export const DEFAULT_MAX_RESPONSE_BYTES = 16 * 1024 * 1024
const ACCEPT_RESULTS = 'application/sparql-results+json'
const ACCEPT_GRAPH = 'application/n-triples'
const TERM_TYPES = new Set(['uri', 'literal', 'bnode', 'triple', 'typed-literal'])
const MAX_COLUMNS = 200
const MAX_VALUE = 100_000
const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/

class TimeoutMarker {}

function statusError(status: number): QgiError {
  if (status === 400) return new QgiError('invalid-query', 'Requête refusée par l’endpoint (syntaxe).', status)
  if (status === 401 || status === 403) return new QgiError('not-configured', 'Accès refusé par l’endpoint (identifiant absent ou refusé).', status)
  if (status === 404) return new QgiError('not-configured', 'Endpoint introuvable à l’adresse configurée.', status)
  if (status === 408 || status === 504) return new QgiError('timeout', 'Délai dépassé côté endpoint.', status)
  if (status === 413 || status === 414) return new QgiError('too-large', 'Requête trop grande pour l’endpoint.', status)
  if (status === 429) return new QgiError('rate-limited', 'Trop de requêtes : réessayer plus tard.', status)
  return new QgiError('unreachable', 'Endpoint indisponible.', status)
}

function resolveLocation(base: string, loc: string | null): string | null {
  if (!loc || loc.length > 2000) return null
  if (/^https?:\/\//i.test(loc)) return loc
  const b = parseUrl(base)
  if (!b || !loc.startsWith('/') || loc.startsWith('//')) return null
  return b.origin + loc
}

function cleanAuthHeaders(h: unknown): Record<string, string> {
  if (h === null || h === undefined) return {}
  if (typeof h !== 'object' || Array.isArray(h)) throw new QgiError('not-configured', 'Fournisseur d’authentification : en-têtes attendus.')
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(h as Record<string, unknown>)) {
    if (!HEADER_NAME.test(k) || typeof v !== 'string' || /[\r\n\x00]/.test(v)) {
      throw new QgiError('not-configured', 'Fournisseur d’authentification : en-tête invalide.')
    }
    out[k] = v
  }
  return out
}

async function readCapped(resp: FetchResponseLike, max: number): Promise<string> {
  const len = Number(resp.headers.get('content-length') ?? NaN)
  if (Number.isFinite(len) && len > max) throw new QgiError('too-large', `Réponse de plus de ${max} octets.`)
  const body = resp.body
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader()
    const dec = new TextDecoder('utf-8')
    let total = 0
    let out = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > max) {
          await reader.cancel().catch(() => undefined)
          throw new QgiError('too-large', `Réponse de plus de ${max} octets.`)
        }
        out += dec.decode(value, { stream: true })
      }
    }
    return out + dec.decode()
  }
  const text = await resp.text()
  if (text.length > max) throw new QgiError('too-large', `Réponse de plus de ${max} octets.`)
  return text
}

function parseResults(text: string, form: QueryForm, limit: number): { columns: string[]; rows: Row[]; truncated: boolean; boolean: boolean | null } {
  let js: unknown
  try {
    js = JSON.parse(text)
  } catch {
    throw new QgiError('internal', 'Réponse de l’endpoint illisible (JSON attendu).')
  }
  const o = js as Record<string, any>
  if (form === 'ASK') {
    if (typeof o?.boolean !== 'boolean') throw new QgiError('internal', 'Réponse de l’endpoint illisible (booléen attendu).')
    return { columns: [], rows: [], truncated: false, boolean: o.boolean }
  }
  const vars = o?.head?.vars
  const bindings = o?.results?.bindings
  if (!Array.isArray(vars) || vars.length > MAX_COLUMNS || !vars.every((v) => typeof v === 'string' && v.length <= 200) || !Array.isArray(bindings)) {
    throw new QgiError('internal', 'Réponse de l’endpoint illisible (résultats SPARQL JSON attendus).')
  }
  const truncated = bindings.length > limit
  const rows: Row[] = []
  for (const b of bindings.slice(0, limit)) {
    if (b === null || typeof b !== 'object' || Array.isArray(b)) throw new QgiError('internal', 'Réponse de l’endpoint illisible (ligne).')
    const row: Row = {}
    for (const v of vars as string[]) {
      if (!Object.prototype.hasOwnProperty.call(b, v)) continue
      const t = (b as Record<string, any>)[v]
      if (!t || typeof t !== 'object' || !TERM_TYPES.has(t.type) || typeof t.value !== 'string' || t.value.length > MAX_VALUE) {
        throw new QgiError('internal', 'Réponse de l’endpoint illisible (valeur).')
      }
      const term: Term = { type: t.type === 'typed-literal' ? 'literal' : t.type, value: t.value }
      if (typeof t.datatype === 'string') term.datatype = t.datatype
      if (typeof t['xml:lang'] === 'string') term['xml:lang'] = t['xml:lang']
      row[v] = term
    }
    rows.push(row)
  }
  return { columns: [...vars], rows, truncated, boolean: null }
}

/** Exécuteur SPARQL 1.1 Protocol sur les endpoints d'un registre. */
export class SparqlHttpExecutor {
  readonly kind = 'sparql' as const
  private readonly registry: EndpointRegistry
  private readonly fetchFn: FetchLike | null
  private readonly auth: AuthProvider | null
  private readonly hosts: Readonly<Record<string, Executor>>
  private readonly maxBytes: number
  private readonly maxRedirects: number
  private readonly now: () => number

  constructor(registry: EndpointRegistry, opts: ExecutorOptions = {}) {
    this.registry = registry
    const g = globalThis as unknown as { fetch?: FetchLike }
    this.fetchFn = opts.fetch ?? (typeof g.fetch === 'function' ? (g.fetch.bind(globalThis) as FetchLike) : null)
    this.auth = opts.auth ?? null
    this.hosts = Object.freeze({ ...(opts.hosts ?? {}) })
    this.maxBytes = opts.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES
    this.maxRedirects = Math.min(opts.maxRedirects ?? 3, 5)
    this.now = opts.now ?? (() => Date.now())
  }

  /** Adaptateur lié à un endpoint (forme `Executor` de adapters.md). */
  forEndpoint(id: string): Executor {
    const ep = this.registry.get(id)
    return { kind: 'sparql', endpointId: ep.id, run: (q, o = {}) => this.run(q, { ...o, endpoint: ep }) }
  }

  async run(query: string, opts: RunOptions = {}): Promise<RunResult> {
    const ep = opts.endpoint ?? this.registry.get(opts.endpointId)
    const form = queryForm(query)
    const limit = Math.max(1, Math.min(opts.limit ?? ep.maxRows, ep.maxRows))
    const timeoutMs = Math.max(1, Math.min(opts.timeoutMs ?? ep.timeoutMs, ep.timeoutMs))
    if (ep.kind === 'host') {
      const ex = ep.provider !== null ? this.hosts[ep.provider] : undefined
      if (!ex) throw new QgiError('not-configured', `Exécuteur de l’hôte absent pour l’endpoint « ${ep.id} ».`)
      return ex.run(query, { limit, timeoutMs, signal: opts.signal })
    }
    if (!this.fetchFn) throw new QgiError('not-configured', 'Aucune fonction fetch disponible : injecter `fetch` ou un exécuteur de l’hôte.')
    if (opts.signal?.aborted) throw opts.signal.reason ?? new QgiError('internal', 'Exécution annulée.')
    const q = form === 'ASK' ? query : forceLimit(query, limit + 1)[0]
    const t0 = this.now()
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(new TimeoutMarker()), timeoutMs)
    const onAbort = () => ctl.abort(opts.signal?.reason)
    opts.signal?.addEventListener?.('abort', onAbort, { once: true })
    let authHeaders: Record<string, string> = {}
    try {
      let url = ep.url as string
      const origin0 = parseUrl(url)?.origin ?? ''
      if (ep.authRef !== null) {
        if (!this.auth) throw new QgiError('not-configured', `Identifiant « ${ep.authRef} » demandé mais aucun fournisseur d’authentification.`)
        authHeaders = cleanAuthHeaders(await this.auth(ep.authRef, { endpointId: ep.id, origin: origin0 }))
      }
      let method: 'GET' | 'POST' = ep.method
      for (let hop = 0; ; hop++) {
        const sameOrigin = parseUrl(url)?.origin === origin0
        const headers: Record<string, string> = { Accept: form === 'CONSTRUCT' || form === 'DESCRIBE' ? ACCEPT_GRAPH : ACCEPT_RESULTS, ...ep.headers }
        if (sameOrigin) Object.assign(headers, authHeaders)
        let target = url
        let body: string | undefined
        if (method === 'POST') {
          headers['Content-Type'] = 'application/x-www-form-urlencoded'
          body = 'query=' + encodeURIComponent(q)
        } else target = url + (url.includes('?') ? '&' : '?') + 'query=' + encodeURIComponent(q)
        let resp: FetchResponseLike
        try {
          resp = await this.fetchFn(target, { method, headers, body, signal: ctl.signal, redirect: 'manual' })
        } catch (e) {
          if (e instanceof QgiError) throw e
          throw ctl.signal.aborted ? e : new QgiError('unreachable', 'Endpoint injoignable.')
        }
        if (resp.type === 'opaqueredirect') throw new QgiError('unreachable', 'Redirection non suivie (non vérifiable dans le navigateur).')
        if ([301, 302, 303, 307, 308].includes(resp.status)) {
          const next = resolveLocation(url, resp.headers.get('location'))
          if (hop >= this.maxRedirects || next === null || !this.registry.allows(next)) {
            throw new QgiError('unreachable', 'Redirection refusée (destination hors de la liste blanche).', resp.status)
          }
          if (resp.status === 301 || resp.status === 302 || resp.status === 303) method = 'GET'
          url = next.replace(/[?&]query=[^&]*/, '')
          continue
        }
        if (resp.status < 200 || resp.status >= 300) {
          await resp.body?.getReader().cancel().catch(() => undefined)
          throw statusError(resp.status)
        }
        const text = await readCapped(resp, this.maxBytes)
        if (form === 'CONSTRUCT' || form === 'DESCRIBE') {
          const lines = text.split('\n').filter((l) => l.trim() && !l.trimStart().startsWith('#'))
          return { form, columns: [], rows: [], truncated: lines.length > limit, boolean: null, graph: lines.slice(0, limit).join('\n'),
            elapsed_ms: this.now() - t0, endpoint: ep.id }
        }
        const r = parseResults(text, form, limit)
        return { form, ...r, graph: null, elapsed_ms: this.now() - t0, endpoint: ep.id }
      }
    } catch (e) {
      if (ctl.signal.aborted && ctl.signal.reason instanceof TimeoutMarker) throw new QgiError('timeout', `Délai dépassé (${timeoutMs} ms).`)
      throw e
    } finally {
      authHeaders = {}
      clearTimeout(timer)
      opts.signal?.removeEventListener?.('abort', onAbort)
    }
  }
}
