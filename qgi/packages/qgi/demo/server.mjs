/**
 * Serveur de démonstration : le portail fictif « Atelier Nord » (demo/portal/), un vrai endpoint SPARQL 1.1 en lecture seule
 * sur /sparql (Oxigraph, données AutoMaint du dépôt) et le même endpoint derrière le relais sur /relay. Écoute 127.0.0.1.
 *
 *   npm run demo -w packages/qgi            puis http://127.0.0.1:5190/
 *   QGI_DEMO_PORT=5200 npm run demo -w packages/qgi
 */
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { forceLimit, queryForm } from '@qgi/core'
import { createRelay } from '../relay/relay.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const samples = join(here, '..', '..', '..', '..', 'samples', 'automaint')

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }
const MAX_BODY = 256 * 1024
const MAX_ROWS = 50_000
const FORMATS = {
  results: ['application/sparql-results+json', 'application/sparql-results+xml', 'text/csv', 'text/tab-separated-values'],
  graph: ['application/n-triples', 'text/turtle', 'application/rdf+xml'],
}

function startEngine({ timeoutMs, maxResponseChars }) {
  let worker = null
  let ready = null
  let queue = Promise.resolve()
  let next = 0
  const spawn = () => {
    worker = new Worker(join(here, 'engine.mjs'), { workerData: { files: [join(samples, 'automaint.ttl'), join(samples, 'automaint-demo-data.ttl')], maxResponseChars } })
    ready = new Promise((res, rej) => { worker.once('message', (m) => res(m.ready)); worker.once('error', rej) })
    ready.catch(() => undefined)
  }
  spawn()
  const ask = async (query, format) => {
    await ready
    return new Promise((res) => {
      const id = ++next
      const done = (value) => { clearTimeout(timer); worker.off('message', onMessage).off('exit', onExit); res(value) }
      const onMessage = (m) => { if (m.id === id) done(m) }
      const onExit = () => { spawn(); done({ error: 'internal' }) }
      const timer = setTimeout(() => { worker.off('exit', onExit); void worker.terminate(); spawn(); done({ error: 'timeout' }) }, timeoutMs)
      worker.on('message', onMessage).on('exit', onExit)
      worker.postMessage({ id, query, format })
    })
  }
  return {
    ready: () => ready,
    run: (query, format) => (queue = queue.then(() => ask(query, format), () => ask(query, format))),
    close: () => worker.terminate(),
  }
}

const STATUS = { 'bad-request': 400, 'invalid-query': 400, 'read-only': 403, 'method-not-allowed': 405, 'too-large': 413, 'unsupported-media-type': 415, 'response-too-large': 500, timeout: 503, internal: 500 }

function refuse(res, code) {
  res.writeHead(STATUS[code] ?? 500, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...(code === 'too-large' ? { connection: 'close' } : {}) })
  res.end(JSON.stringify({ error: { code } }))
}

/** SPARQL 1.1 Protocol, lecture seule : GET ?query=, POST formulaire ou application/sparql-query. */
async function sparql(engine, url, req, res) {
  let params = url.searchParams
  if (req.method === 'POST') {
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    if (type !== 'application/x-www-form-urlencoded' && type !== 'application/sparql-query') return refuse(res, 'unsupported-media-type')
    const chunks = []
    let size = 0
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length
      if (size > MAX_BODY) { req.resume(); return refuse(res, 'too-large') }
      chunks.push(chunk)
    }
    const body = Buffer.concat(chunks).toString('utf8')
    params = type === 'application/sparql-query' ? new URLSearchParams([...url.searchParams, ['query', body]]) : new URLSearchParams(body)
  } else if (req.method !== 'GET') return refuse(res, 'method-not-allowed')

  if (params.has('update') || params.has('using-graph-uri') || params.has('using-named-graph-uri')) return refuse(res, 'read-only')
  if (params.has('default-graph-uri') || params.has('named-graph-uri') || params.getAll('query').length !== 1) return refuse(res, 'bad-request')
  let query = params.get('query')
  let form
  try { form = queryForm(query) } catch (e) { return refuse(res, STATUS[e.code] ? e.code : 'invalid-query') }
  if (form === 'SELECT') query = forceLimit(query, MAX_ROWS)[0]

  const offered = form === 'CONSTRUCT' || form === 'DESCRIBE' ? FORMATS.graph : FORMATS.results
  const accept = String(req.headers.accept ?? '').split(',').map((a) => a.split(';')[0].trim())
  const type = accept.find((a) => offered.includes(a)) ?? offered[0]
  const out = await engine.run(query, type)
  if (out.error) return refuse(res, out.error)
  res.writeHead(200, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; sandbox" })
  res.end(out.text)
}

async function file(root, path, req, res) {
  const full = resolve(root, '.' + path)
  if (!full.startsWith(root + sep) || !TYPES[extname(full)]) { res.writeHead(404).end(); return }
  try {
    const body = await readFile(full)
    res.writeHead(200, { 'content-type': TYPES[extname(full)], 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' })
    res.end(req.method === 'HEAD' ? undefined : body)
  } catch { res.writeHead(404).end() }
}

/** Démarre la démonstration. `dist` : dossier du composant construit, servi sous /vendor/ (entrée attendue : qgi.js). */
export async function startDemo({ port = 0, dist = join(here, '..', 'dist'), timeoutMs = 10_000 } = {}) {
  const engine = startEngine({ timeoutMs, maxResponseChars: 10_000_000 })
  const portal = join(here, 'portal')
  const vendor = resolve(dist)
  let relay
  let hosts
  const server = createServer(async (req, res) => {
    try {
      // un nom d'hôte étranger qui pointe sur 127.0.0.1 (« DNS rebinding ») ne doit rien lire
      if (!hosts.has(req.headers.host)) { res.writeHead(421).end(); return }
      const url = new URL(req.url || '/', 'http://localhost')
      if (url.pathname === '/sparql') return await sparql(engine, url, req, res)
      if (url.pathname === '/relay') return await relay(req, res)
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
      let path
      try { path = decodeURIComponent(url.pathname) } catch { res.writeHead(404).end(); return }
      if (path === '/favicon.ico') { res.writeHead(204).end(); return }
      if (path.startsWith('/vendor/')) return await file(vendor, path.slice('/vendor'.length), req, res)
      return await file(portal, path === '/' ? '/index.html' : path, req, res)
    } catch {
      if (!res.headersSent) refuse(res, 'internal')
      else res.destroy()
    }
  })
  await engine.ready()
  await new Promise((done, failed) => server.once('error', failed).listen(port, '127.0.0.1', done))
  const actual = server.address().port
  hosts = new Set([`127.0.0.1:${actual}`, `localhost:${actual}`])
  relay = createRelay({ endpoint: `http://127.0.0.1:${actual}/sparql`, timeoutMs: timeoutMs + 1000 })
  return {
    url: `http://127.0.0.1:${actual}`,
    close: async () => { server.closeAllConnections(); server.close(); await engine.close() },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startDemo({ port: Number(process.env.QGI_DEMO_PORT || 5190), dist: process.env.QGI_DIST })
  if (!existsSync(join(process.env.QGI_DIST || join(here, '..', 'dist'), 'qgi.js'))) console.warn('Attention : dist/qgi.js est absent, construire le paquet avant d’ouvrir le portail.')
  console.log(`démonstration QGI : ${url}/  (SPARQL : ${url}/sparql, relais : ${url}/relay)`)
}
