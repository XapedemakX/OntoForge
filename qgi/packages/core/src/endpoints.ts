/**
 * Registre des endpoints nommés (config.schema.json : `endpoints`, `default_endpoint`, `endpoint_policy`). Exigence de Jerem
 * (L72) : les endpoints configurables font partie du cœur.
 *
 * Ce que le registre garantit : identifiants uniques, défaut connu, lecture seule, en-têtes non secrets (noms d'authentification
 * et retours à la ligne refusés), `auth_ref` = un NOM (jamais une valeur), URL http(s) sans identifiant, hôte dans
 * `endpoint_policy.allowed_hosts`, adresses littérales refusées (localhost, IP écrites en chiffres sous toutes leurs formes,
 * IPv6, métadonnées cloud). Une URL hors configuration n'est acceptée que si l'hôte a donné l'option d'administration
 * (`allowUserUrls`) ET que la configuration le permet (`endpoint_policy.user_urls`), et elle reste soumise à la liste blanche.
 * Ce qu'il ne peut PAS garantir : qu'un nom autorisé ne résout pas vers une adresse interne (contrôle après résolution DNS,
 * côté serveur), ni l'accès CORS d'un navigateur (voir docs/qgi/ARCHITECTURE.md, section « Exécution par le cœur »).
 */
import { QgiError } from './errors.js'
import { pickLabel, type Labels } from './labels.js'

export interface EndpointConfig {
  id: string; labels: Labels; kind: 'sparql-http' | 'host'; url?: string; method?: 'GET' | 'POST'; headers?: Record<string, string>
  timeout_s?: number; max_rows?: number; read_only?: true; auth_ref?: string | null; provider?: string
}
export interface EndpointPolicy { allowed_hosts?: string[]; user_urls?: boolean; deny_private_networks?: true }
export interface EndpointsConfig { endpoints?: EndpointConfig[]; default_endpoint?: string; endpoint_policy?: EndpointPolicy }
/** Endpoint résolu (valeurs par défaut appliquées), figé. */
export interface Endpoint {
  readonly id: string; readonly labels: Labels; readonly kind: 'sparql-http' | 'host'; readonly url: string | null
  readonly method: 'GET' | 'POST'; readonly headers: Readonly<Record<string, string>>; readonly timeoutMs: number
  readonly maxRows: number; readonly authRef: string | null; readonly provider: string | null; readonly adHoc: boolean
}
export interface ConfigIssue { path: string; message: string }

export const MAX_ENDPOINTS = 20
export const HARD_MAX_ROWS = 5000
const ID = /^[a-z][a-z0-9_.-]{0,63}$/
const NAME = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/
const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/
const SECRET_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key', 'api-key', 'x-auth-token'])
const ALLOWED_HOST = /^(\*\.)?[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?$/

/** Lecture d'une URL http(s) sans normalisation implicite (pas de `URL` : il convertit « 0x7f000001 » en 127.0.0.1). */
export interface ParsedUrl { scheme: 'http' | 'https'; host: string; port: number; path: string; origin: string }

export function parseUrl(url: string): ParsedUrl | null {
  if (typeof url !== 'string' || url.length > 2000 || /[\s\x00-\x1f\x7f]/.test(url)) return null
  const m = /^(https?):\/\/([^/?#@\\]+)([/?][^#]*)?$/i.exec(url)
  if (!m) return null
  const scheme = m[1].toLowerCase() as 'http' | 'https'
  const hp = /^([A-Za-z0-9.-]+)(?::([0-9]{1,5}))?$/.exec(m[2])
  if (!hp) return null
  const host = hp[1].toLowerCase().replace(/\.$/, '')
  const port = hp[2] !== undefined ? Number(hp[2]) : scheme === 'https' ? 443 : 80
  if (!host || port < 1 || port > 65535) return null
  let path = m[3] ?? '/'
  if (path.startsWith('?')) path = '/' + path
  return { scheme, host, port, path, origin: `${scheme}://${host}${hp[2] !== undefined ? ':' + port : ''}` }
}

/** Hôte littéral interne ou numérique (toutes formes d'adresse IPv4 en chiffres, hexadécimal, octal), refusé par le cœur. */
export function isLiteralInternalHost(host: string): boolean {
  const h = host.toLowerCase()
  if (h === 'localhost' || h.endsWith('.localhost') || h === 'metadata.google.internal' || h.endsWith('.internal')) return true
  // une adresse IP écrite en chiffres (127.0.0.1, 2130706433, 0x7f.1, 017700000001…) : jamais un nom d'endpoint
  return h.split('.').every((label) => /^(0x[0-9a-f]*|[0-9]+)$/.test(label))
}

function hostAllowed(p: ParsedUrl, allowed: readonly string[]): boolean {
  for (const raw of allowed) {
    const [namePart, portPart] = raw.toLowerCase().replace(/\.(?=:|$)/, '').split(':')
    const port = portPart !== undefined ? Number(portPart) : p.scheme === 'https' ? 443 : 80
    if (port !== p.port) continue
    if (namePart.startsWith('*.')) {
      if (p.host.endsWith(namePart.slice(1)) && p.host.length > namePart.length - 1) return true
    } else if (p.host === namePart) return true
  }
  return false
}

function isObj(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x)
}

/** Registre des endpoints d'une configuration. `issues` non vide = configuration refusée par `EndpointRegistry.from`. */
export class EndpointRegistry {
  private readonly byId: Map<string, Endpoint>
  readonly defaultId: string | null
  private readonly allowed: readonly string[]
  private readonly userUrls: boolean

  private constructor(eps: Endpoint[], defaultId: string | null, allowed: string[], userUrls: boolean) {
    this.byId = new Map(eps.map((e) => [e.id, e]))
    this.defaultId = defaultId
    this.allowed = Object.freeze([...allowed])
    this.userUrls = userUrls
    Object.freeze(this)
  }

  /** Valide puis construit le registre. Options : `allowUserUrls` = option d'administration de l'hôte (jamais de l'utilisateur
   * final) pour accepter une URL hors configuration, si la politique a `user_urls` vrai ; `policy` (0.4.0, SEC-L83-01) = politique
   * d'endpoints fournie par l'HÔTE (adaptateur `endpointPolicy`). Avec `policy` (même `{}`), `config.endpoint_policy` est refusée :
   * une configuration venue d'un attribut HTML ne peut pas élargir sa propre liste blanche. Sans `policy` (appel direct du cœur par
   * l'hôte, objet de confiance), `config.endpoint_policy` est lue comme avant. */
  static from(config: EndpointsConfig | unknown, opts: { allowUserUrls?: boolean; policy?: EndpointPolicy | null } = {}): { registry: EndpointRegistry | null; issues: ConfigIssue[] } {
    const issues: ConfigIssue[] = []
    const add = (path: string, message: string) => issues.push({ path, message })
    if (!isObj(config)) return { registry: null, issues: [{ path: '', message: 'configuration : objet attendu' }] }
    const hostPolicy = opts.policy !== undefined
    if (hostPolicy && config.endpoint_policy !== undefined) add('/endpoint_policy', 'politique d’endpoints fixée par l’hôte (adaptateur endpointPolicy), jamais par la configuration')
    const pol = hostPolicy ? (opts.policy ?? {}) : config.endpoint_policy === undefined ? {} : config.endpoint_policy
    if (!isObj(pol)) add('/endpoint_policy', 'objet attendu')
    const policy = (isObj(pol) ? pol : {}) as EndpointPolicy
    const allowed = Array.isArray(policy.allowed_hosts) ? policy.allowed_hosts : []
    if (policy.allowed_hosts !== undefined && !Array.isArray(policy.allowed_hosts)) add('/endpoint_policy/allowed_hosts', 'liste attendue')
    allowed.forEach((h, i) => {
      if (typeof h !== 'string' || !ALLOWED_HOST.test(h) || isLiteralInternalHost(h.replace(/^\*\./, '').split(':')[0])) {
        add(`/endpoint_policy/allowed_hosts/${i}`, 'nom d’hôte invalide ou interne')
      }
    })
    if (policy.deny_private_networks !== undefined && policy.deny_private_networks !== true) {
      add('/endpoint_policy/deny_private_networks', 'non désactivable')
    }
    if (policy.user_urls !== undefined && typeof policy.user_urls !== 'boolean') add('/endpoint_policy/user_urls', 'booléen attendu')
    const list = config.endpoints === undefined ? [] : config.endpoints
    if (!Array.isArray(list)) add('/endpoints', 'liste attendue')
    const eps: Endpoint[] = []
    const seen = new Set<string>()
    if (Array.isArray(list)) {
      if (list.length > MAX_ENDPOINTS) add('/endpoints', `au plus ${MAX_ENDPOINTS} endpoints`)
      list.slice(0, MAX_ENDPOINTS).forEach((raw, i) => {
        const e = EndpointRegistry.check(raw, `/endpoints/${i}`, allowed, add, false)
        if (!e) return
        if (seen.has(e.id)) add(`/endpoints/${i}/id`, `identifiant en double « ${e.id} »`)
        seen.add(e.id)
        eps.push(e)
      })
    }
    let def: string | null = null
    if (config.default_endpoint !== undefined) {
      if (typeof config.default_endpoint !== 'string' || !seen.has(config.default_endpoint)) add('/default_endpoint', 'endpoint inconnu')
      else def = config.default_endpoint
    } else if (eps.length) def = eps[0].id
    if (issues.length) return { registry: null, issues }
    return { registry: new EndpointRegistry(eps, def, allowed, Boolean(policy.user_urls) && opts.allowUserUrls === true), issues }
  }

  private static check(raw: unknown, path: string, allowed: readonly string[], add: (p: string, m: string) => void, adHoc: boolean): Endpoint | null {
    if (!isObj(raw)) {
      add(path, 'objet attendu')
      return null
    }
    const n0 = 0
    let bad = n0
    const err = (p: string, m: string) => { bad++; add(path + p, m) }
    const known = new Set(['id', 'labels', 'kind', 'url', 'method', 'headers', 'timeout_s', 'max_rows', 'read_only', 'auth_ref', 'provider'])
    for (const k of Object.keys(raw)) if (!known.has(k)) err('/' + k, 'champ non permis (aucun secret dans la configuration)')
    if (typeof raw.id !== 'string' || !ID.test(raw.id)) err('/id', 'identifiant invalide')
    if (!isObj(raw.labels) || !Object.keys(raw.labels).length || !Object.values(raw.labels).every((x) => typeof x === 'string' && x.length > 0 && x.length <= 100)) {
      err('/labels', 'libellés requis')
    }
    if (raw.kind !== 'sparql-http' && raw.kind !== 'host') err('/kind', 'sparql-http ou host')
    if (raw.read_only !== undefined && raw.read_only !== true) err('/read_only', 'lecture seule imposée')
    if (raw.method !== undefined && raw.method !== 'GET' && raw.method !== 'POST') err('/method', 'GET ou POST')
    const timeout = raw.timeout_s === undefined ? 30 : raw.timeout_s
    if (typeof timeout !== 'number' || !(timeout >= 0.5 && timeout <= 300)) err('/timeout_s', 'entre 0,5 et 300 secondes')
    const maxRows = raw.max_rows === undefined ? 1000 : raw.max_rows
    if (typeof maxRows !== 'number' || !Number.isInteger(maxRows) || maxRows < 1 || maxRows > HARD_MAX_ROWS) err('/max_rows', `entre 1 et ${HARD_MAX_ROWS}`)
    if (raw.auth_ref !== undefined && raw.auth_ref !== null && (typeof raw.auth_ref !== 'string' || !NAME.test(raw.auth_ref))) {
      err('/auth_ref', 'nom d’identifiant attendu (jamais sa valeur)')
    }
    const headers: Record<string, string> = {}
    if (raw.headers !== undefined) {
      if (!isObj(raw.headers) || Object.keys(raw.headers).length > 10) err('/headers', 'au plus 10 en-têtes')
      else {
        for (const [k, v] of Object.entries(raw.headers)) {
          if (!HEADER_NAME.test(k) || SECRET_HEADERS.has(k.toLowerCase())) err(`/headers/${k}`, 'en-tête non permis (secret : auth_ref)')
          else if (typeof v !== 'string' || v.length > 200 || /[\r\n\x00]/.test(v)) err(`/headers/${k}`, 'valeur non permise')
          else headers[k] = v
        }
      }
    }
    let url: string | null = null
    if (raw.kind === 'sparql-http') {
      const p = typeof raw.url === 'string' ? parseUrl(raw.url) : null
      if (!p) err('/url', 'URL http(s) sans identifiant attendue')
      else if (isLiteralInternalHost(p.host)) err('/url', 'adresse interne refusée')
      else if (!hostAllowed(p, allowed)) err('/url', 'hôte absent de endpoint_policy.allowed_hosts')
      else if (typeof raw.auth_ref === 'string' && p.scheme !== 'https') err('/auth_ref', 'un identifiant (auth_ref) exige une URL https:// (jamais en clair)') // SEC-L84-03, parité avec auth_transport_ok
      else url = raw.url as string
    } else if (raw.kind === 'host') {
      if (raw.url !== undefined) err('/url', 'un endpoint « host » n’a pas d’URL')
      if (raw.provider !== undefined && (typeof raw.provider !== 'string' || !NAME.test(raw.provider))) err('/provider', 'nom invalide')
    }
    if (bad) return null
    return Object.freeze({
      id: raw.id as string, labels: Object.freeze({ ...(raw.labels as Labels) }), kind: raw.kind as 'sparql-http' | 'host', url,
      method: (raw.method as 'GET' | 'POST') ?? 'POST', headers: Object.freeze(headers), timeoutMs: Math.round((timeout as number) * 1000),
      maxRows: maxRows as number, authRef: (raw.auth_ref as string | null | undefined) ?? null,
      provider: (raw.provider as string | undefined) ?? null, adHoc,
    })
  }

  /** Endpoint `id` (absent : l'endpoint par défaut). QgiError `not-configured` s'il n'existe pas. */
  get(id?: string | null): Endpoint {
    const key = id ?? this.defaultId
    const e = key !== null ? this.byId.get(key) : undefined
    if (!e) throw new QgiError('not-configured', key === null ? 'Aucun endpoint configuré.' : `Endpoint inconnu « ${String(key).slice(0, 64)} ».`)
    return e
  }

  has(id: string): boolean {
    return this.byId.has(id)
  }

  ids(): Set<string> {
    return new Set(this.byId.keys())
  }

  /** Liste à afficher (aucune URL ni nom d'identifiant : l'interface n'en a pas besoin). */
  list(lang = 'fr'): { id: string; label: string; kind: 'sparql-http' | 'host'; default: boolean }[] {
    return [...this.byId.values()].map((e) => ({ id: e.id, label: pickLabel(e.labels, lang, e.id), kind: e.kind, default: e.id === this.defaultId }))
  }

  /** L'URL `url` est-elle autorisée (liste blanche, pas d'adresse interne littérale) ? Sert aussi à revalider une redirection. */
  allows(url: string): boolean {
    const p = parseUrl(url)
    return p !== null && !isLiteralInternalHost(p.host) && hostAllowed(p, this.allowed)
  }

  /** Endpoint temporaire pour une URL saisie : seulement avec l'option d'administration de l'hôte et `endpoint_policy.user_urls`. */
  adHoc(url: string, opts: { method?: 'GET' | 'POST'; timeout_s?: number; max_rows?: number } = {}): Endpoint {
    if (!this.userUrls) throw new QgiError('not-configured', 'Endpoint hors configuration refusé (option d’administration absente).')
    const issues: ConfigIssue[] = []
    const e = EndpointRegistry.check({ id: 'ad-hoc', labels: { '': 'ad hoc' }, kind: 'sparql-http', url, ...opts }, '', this.allowed,
      (path, message) => issues.push({ path, message }), true)
    if (!e) throw new QgiError('not-configured', `Endpoint refusé : ${issues.map((i) => i.message).join(' ; ')}.`)
    return e
  }
}
