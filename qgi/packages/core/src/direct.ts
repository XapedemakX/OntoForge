/**
 * Endpoint SPARQL donné directement par le code de l'hôte (« une adresse, et ça marche »). C'est l'entrée de `mountQgi` et de la
 * commande `qgi init` : l'adresse vient d'un programme de confiance, jamais d'un attribut HTML ni d'une saisie de l'utilisateur
 * (pour ceux-là : `EndpointRegistry` et sa liste blanche). Aucune redirection n'est suivie, la lecture seule reste contrôlée avant
 * l'envoi, et un en-tête d'authentification ne part qu'en https (ou vers une adresse locale).
 */
import { EndpointRegistry, HARD_MAX_ROWS, isLiteralInternalHost, parseUrl, type Endpoint } from './endpoints.js'
import { QgiError } from './errors.js'
import { SparqlHttpExecutor, type Executor, type FetchLike, type RunOptions } from './executor.js'

export interface DirectOptions {
  /** URL http(s) absolue, ou chemin (« /sparql ») si `pageUrl` est donné */
  url: string
  /** adresse de la page hôte : résout un chemin et autorise sa propre origine, même locale */
  pageUrl?: string
  /** autorise une adresse locale ou littérale (localhost, 127.0.0.1). Toujours vrai pour l'origine de la page */
  allowLocal?: boolean
  /** en-têtes à ajouter à chaque appel (jeton de courte durée) ; rappelée à chaque requête, jamais gardée */
  headers?: () => Promise<Record<string, string> | null> | Record<string, string> | null
  method?: 'GET' | 'POST'
  timeoutMs?: number
  maxRows?: number
  fetch?: FetchLike
}

/** URL absolue vérifiée ; lève `not-configured` avec un message utile sinon. */
export function directUrl(o: Pick<DirectOptions, 'url' | 'pageUrl' | 'allowLocal'>): string {
  const page = o.pageUrl ? parseUrl(o.pageUrl) : null
  let url = typeof o.url === 'string' ? o.url.trim() : ''
  if (url.startsWith('/') && !url.startsWith('//')) {
    if (!page) throw new QgiError('not-configured', 'Endpoint : un chemin seul exige une page (donner une URL complète).')
    url = page.origin + url
  }
  const p = parseUrl(url)
  if (!p) throw new QgiError('not-configured', 'Endpoint : URL http(s) sans identifiant attendue.')
  const local = o.allowLocal === true || (page !== null && (page.origin === p.origin || isLiteralInternalHost(page.host)))
  if (isLiteralInternalHost(p.host) && !local) throw new QgiError('not-configured', 'Endpoint : adresse locale refusée (option allowLocal).')
  return url
}

/** Exécuteur lié à une seule adresse. */
export function openEndpoint(o: DirectOptions): Executor & { readonly url: string; readonly origin: string } {
  const url = directUrl(o)
  const p = parseUrl(url)!
  if (o.headers && p.scheme !== 'https' && !isLiteralInternalHost(p.host)) {
    throw new QgiError('not-configured', 'Endpoint : un en-tête d’authentification exige https.')
  }
  const ep: Endpoint = Object.freeze({
    id: 'main', labels: Object.freeze({ '': p.host }), kind: 'sparql-http' as const, url, method: o.method ?? 'POST', headers: Object.freeze({}),
    timeoutMs: Math.max(500, Math.min(o.timeoutMs ?? 30_000, 300_000)), maxRows: Math.max(1, Math.min(o.maxRows ?? HARD_MAX_ROWS, HARD_MAX_ROWS)),
    authRef: o.headers ? 'direct' : null, provider: null, adHoc: true,
  })
  const registry = EndpointRegistry.from({}, { policy: {} }).registry! // vide : aucune redirection acceptée
  const headers = o.headers
  const http = new SparqlHttpExecutor(registry, { fetch: o.fetch, auth: headers ? () => headers() : undefined })
  return { kind: 'sparql', endpointId: ep.id, url, origin: p.origin, run: (q: string, r: RunOptions = {}) => http.run(q, { ...r, endpointId: undefined, endpoint: ep }) }
}
