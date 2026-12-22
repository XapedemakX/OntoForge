/**
 * Relais SPARQL en lecture seule, à poser dans le serveur de l'hôte quand la base n'est pas joignable depuis un navigateur
 * (CORS, mot de passe). Il n'est PAS une authentification : contrôler l'utilisateur avec `authorize(req)` ou en amont.
 *
 * Garanties : adresse amont fixe (rien de la requête ne la change), seule la requête de lecture passe (`queryForm` de @qgi/core :
 * ni mise à jour, ni SERVICE, ni FROM), seul le champ `query` est transmis, corps et réponse bornés, délai, redirection amont
 * refusée, secret jamais renvoyé ni journalisé (le relais n'écrit aucun journal), erreurs à codes stables sans texte de l'amont,
 * requête d'une autre origine refusée.
 */
import { QgiError, queryForm } from '@qgi/core'

const DEFAULTS = Object.freeze({ maxBodyBytes: 256 * 1024, timeoutMs: 30_000, maxResponseBytes: 10 * 1024 * 1024 })

const RESULT_TYPES = ['application/sparql-results+json', 'application/sparql-results+xml', 'application/json', 'text/csv', 'text/tab-separated-values']
const GRAPH_TYPES = ['application/n-triples', 'text/turtle', 'application/ld+json', 'application/rdf+xml']
const ALLOWED = new Set([...RESULT_TYPES, ...GRAPH_TYPES])
const FORM_TYPE = 'application/x-www-form-urlencoded'
/** Paramètres du protocole qui changeraient le jeu de données ou écriraient : refusés au lieu d'être ignorés en silence. */
const DATASET_PARAMS = ['default-graph-uri', 'named-graph-uri']
const WRITE_PARAMS = ['update', 'using-graph-uri', 'using-named-graph-uri']

/** code → [statut HTTP, message]. Les messages sont fixes : jamais de texte venu de l'amont ou de la requête. */
const ERRORS = Object.freeze({
  'bad-request': [400, 'Requête HTTP invalide.'],
  'invalid-query': [400, 'Requête SPARQL non reconnue (SELECT, ASK, CONSTRUCT ou DESCRIBE attendu).'],
  'dataset-forbidden': [400, 'Le choix du jeu de données (default-graph-uri, named-graph-uri) n’est pas autorisé.'],
  'read-only': [403, 'Seules les requêtes en lecture sont autorisées (ni mise à jour, ni SERVICE, ni FROM).'],
  'forbidden-origin': [403, 'Requête d’une autre origine refusée.'],
  forbidden: [403, 'Accès refusé.'],
  'method-not-allowed': [405, 'Méthode non autorisée (GET ou POST).'],
  'too-large': [413, 'Requête trop volumineuse.'],
  'unsupported-media-type': [415, 'Type de contenu non pris en charge (application/x-www-form-urlencoded attendu).'],
  'query-rejected': [400, 'La base a refusé la requête.'],
  'rate-limited': [429, 'La base reçoit trop de requêtes. Réessayer plus tard.'],
  'upstream-auth': [502, 'La base a refusé l’identification du relais.'],
  'upstream-redirect': [502, 'La base a répondu par une redirection, refusée par le relais.'],
  'upstream-error': [502, 'La base a répondu par une erreur.'],
  'upstream-unreachable': [502, 'Base injoignable.'],
  'upstream-invalid': [502, 'Réponse de la base dans un format inattendu.'],
  'response-too-large': [502, 'Réponse de la base trop volumineuse.'],
  'upstream-timeout': [504, 'La base n’a pas répondu à temps.'],
  'request-timeout': [408, 'Corps de la requête reçu trop lentement.'],
  internal: [500, 'Erreur du relais.'],
})

class RelayError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}
const fail = (code) => { throw new RelayError(code) }

const SECURITY_HEADERS = Object.freeze({
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; sandbox",
  'cross-origin-resource-policy': 'same-origin',
})

function positive(value, fallback, name) {
  if (value === undefined) return fallback
  if (!Number.isFinite(value) || value <= 0) throw new TypeError(`createRelay : ${name} doit être un nombre positif.`)
  return value
}

/** Adresse amont vérifiée une fois pour toutes. Le message d'erreur ne répète pas l'URL (elle peut contenir un secret). */
function upstreamUrl(endpoint) {
  let u
  try { u = new URL(endpoint) } catch { throw new TypeError('createRelay : endpoint doit être une URL http(s) absolue.') }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new TypeError('createRelay : endpoint doit être une URL http(s) absolue.')
  if (u.username || u.password) throw new TypeError('createRelay : pas d’identifiant dans l’URL, utiliser l’option headers.')
  u.hash = ''
  return u.href
}

/** Vrai si la requête ne vient pas d'un navigateur d'une autre origine. Sans Origin ni Sec-Fetch-Site : client non navigateur. */
function sameOrigin(req, allowed) {
  const origin = req.headers.origin
  const site = req.headers['sec-fetch-site']
  if (origin !== undefined) {
    if (allowed.has(origin)) return true
    if (site === 'cross-site' || site === 'same-site') return false
    let o
    try { o = new URL(origin) } catch { return false } // « null » (bac à sable, fichier local) compris
    const host = String(req.headers.host ?? '').toLowerCase()
    const defaultPort = o.protocol === 'https:' ? ':443' : ':80'
    return o.host !== '' && (host === o.host || host === o.host + defaultPort)
  }
  return site === undefined || site === 'same-origin' || site === 'none'
}

function readBody(req, max, timeoutMs) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    const done = (error, value) => {
      clearTimeout(timer)
      req.off('data', onData).off('end', onEnd).off('error', onError).off('aborted', onError)
      if (error) reject(error)
      else resolve(value)
    }
    const onData = (chunk) => {
      size += chunk.length
      if (size > max) done(new RelayError('too-large'))
      else chunks.push(chunk)
    }
    const onEnd = () => done(null, Buffer.concat(chunks).toString('utf8'))
    const onError = () => done(new RelayError('bad-request'))
    const timer = setTimeout(() => done(new RelayError('request-timeout')), timeoutMs)
    req.on('data', onData).on('end', onEnd).on('error', onError).on('aborted', onError)
  })
}

/** Champs du formulaire ou de l'URL. Accepte un corps déjà lu par un analyseur d'Express (objet, texte ou tampon). */
async function parameters(req, maxBodyBytes, timeoutMs) {
  const url = String(req.url ?? '')
  const at = url.indexOf('?')
  const search = at < 0 ? '' : url.slice(at + 1)
  if (Buffer.byteLength(search) > maxBodyBytes) fail('too-large')
  if (req.method === 'GET') return new URLSearchParams(search)

  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
  if (type !== FORM_TYPE) fail('unsupported-media-type')
  if (Number(req.headers['content-length']) > maxBodyBytes) fail('too-large')
  let body
  if (req.readableEnded) {
    const parsed = req.body
    if (typeof parsed === 'string' || Buffer.isBuffer(parsed)) body = String(parsed)
    else if (parsed && typeof parsed === 'object') {
      const form = new URLSearchParams()
      for (const [key, value] of Object.entries(parsed)) {
        for (const v of Array.isArray(value) ? value : [value]) {
          if (typeof v !== 'string') fail('bad-request')
          form.append(key, v)
        }
      }
      body = form.toString()
    } else fail('bad-request')
    if (Buffer.byteLength(body) > maxBodyBytes) fail('too-large')
  } else body = await readBody(req, maxBodyBytes, timeoutMs)
  const params = new URLSearchParams(body)
  // les paramètres d'URL d'un POST ne sont jamais transmis, mais ceux qui sont interdits le restent
  for (const [key, value] of new URLSearchParams(search)) if (DATASET_PARAMS.includes(key) || WRITE_PARAMS.includes(key)) params.append(key, value)
  return params
}

/** La seule donnée de la requête qui part vers l'amont : le texte de la requête SPARQL, contrôlé. */
function readOnlyQuery(params) {
  if (WRITE_PARAMS.some((p) => params.has(p))) fail('read-only')
  if (DATASET_PARAMS.some((p) => params.has(p))) fail('dataset-forbidden')
  const all = params.getAll('query')
  if (all.length !== 1) fail('bad-request')
  try {
    return { query: all[0], form: queryForm(all[0]) }
  } catch (e) {
    if (e instanceof QgiError) fail(e.code === 'read-only' ? 'read-only' : e.code === 'too-large' ? 'too-large' : 'invalid-query')
    throw e
  }
}

/** Accept du navigateur réduit aux formats de résultat (reconstruit : aucune autre partie de l'en-tête n'est recopiée). */
function acceptHeader(accept, form) {
  const graph = form === 'CONSTRUCT' || form === 'DESCRIBE'
  const usable = graph ? GRAPH_TYPES : RESULT_TYPES
  const kept = []
  for (const part of String(accept ?? '').slice(0, 2000).split(',')) {
    const [type, ...options] = part.split(';').map((s) => s.trim().toLowerCase())
    if (!usable.includes(type)) continue
    const q = options.find((o) => /^q=(0(\.\d{0,3})?|1(\.0{0,3})?)$/.test(o))
    kept.push(q ? `${type};${q}` : type)
  }
  return kept.length ? kept.join(', ') : usable[0]
}

async function readCapped(response, max) {
  if (Number(response.headers.get('content-length')) > max) fail('response-too-large')
  const chunks = []
  let size = 0
  if (response.body) {
    for await (const chunk of response.body) {
      size += chunk.byteLength
      if (size > max) fail('response-too-large') // quitter la boucle annule le flux amont
      chunks.push(chunk)
    }
  }
  return Buffer.concat(chunks)
}

const STATUS_CODES = Object.freeze({ 400: 'query-rejected', 401: 'upstream-auth', 403: 'upstream-auth', 413: 'too-large', 429: 'rate-limited', 504: 'upstream-timeout' })

/** @param {import('./relay.d.ts').RelayOptions} options @returns {import('./relay.d.ts').RelayHandler} */
export function createRelay(options) {
  if (!options || typeof options !== 'object') throw new TypeError('createRelay : options attendues ({ endpoint }).')
  const endpoint = upstreamUrl(options.endpoint)
  const maxBodyBytes = positive(options.maxBodyBytes, DEFAULTS.maxBodyBytes, 'maxBodyBytes')
  const timeoutMs = positive(options.timeoutMs, DEFAULTS.timeoutMs, 'timeoutMs')
  const maxResponseBytes = positive(options.maxResponseBytes, DEFAULTS.maxResponseBytes, 'maxResponseBytes')
  const allowedOrigins = new Set(options.allowedOrigins ?? [])
  const { headers, authorize } = options

  /** Appel amont : une seule échéance couvre la connexion et la lecture de toute la réponse. */
  async function forward(req, res, { query, form }) {
    let h
    try {
      h = new Headers((typeof headers === 'function' ? await headers(req) : headers) ?? {})
    } catch {
      fail('internal') // en-tête de configuration invalide : son contenu ne doit pas sortir
    }
    h.set('content-type', FORM_TYPE)
    h.set('accept', acceptHeader(req.headers.accept, form))
    const ctl = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; ctl.abort() }, timeoutMs)
    const onClose = () => ctl.abort() // le navigateur est parti : inutile de continuer
    res.once('close', onClose)
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: h, body: new URLSearchParams({ query }).toString(), redirect: 'manual', signal: ctl.signal })
      const type = String(response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
      if (response.status !== 200 || !ALLOWED.has(type)) {
        await response.body?.cancel().catch(() => undefined)
        if (response.status >= 300 && response.status < 400) fail('upstream-redirect')
        fail(response.status === 200 ? 'upstream-invalid' : STATUS_CODES[response.status] ?? 'upstream-error')
      }
      return { type, body: await readCapped(response, maxResponseBytes) }
    } catch (e) {
      if (timedOut) fail('upstream-timeout')
      if (e instanceof RelayError) throw e
      return fail('upstream-unreachable')
    } finally {
      clearTimeout(timer)
      res.off('close', onClose)
    }
  }

  return async function relay(req, res) {
    try {
      if (req.method !== 'GET' && req.method !== 'POST') fail('method-not-allowed')
      if (!sameOrigin(req, allowedOrigins)) fail('forbidden-origin')
      if (authorize) {
        let ok = false
        try { ok = await authorize(req) } catch { ok = false }
        if (!ok) fail('forbidden')
      }
      const checked = readOnlyQuery(await parameters(req, maxBodyBytes, timeoutMs))
      const { type, body } = await forward(req, res, checked)
      if (res.writableEnded || res.destroyed) return
      res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': type + '; charset=utf-8', 'content-length': body.length })
      res.end(body)
    } catch (e) {
      sendError(req, res, e instanceof RelayError ? e.code : 'internal')
    }
  }
}

function sendError(req, res, code) {
  if (res.headersSent || res.writableEnded || res.destroyed) return
  const [status, message] = ERRORS[code]
  const body = Buffer.from(JSON.stringify({ error: { code, message } }))
  const head = { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-length': body.length }
  if (status === 405) head.allow = 'GET, POST'
  // corps non lu : on le jette sans le garder, puis la connexion est fermée
  if (!req.complete) {
    head.connection = 'close'
    req.resume()
  }
  res.writeHead(status, head)
  res.end(body)
}
