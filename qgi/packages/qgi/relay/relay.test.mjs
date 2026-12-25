// Tests d'attaque du relais : un faux amont note tout ce qu'il reçoit, le relais est appelé comme le ferait un attaquant.
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { after, before, beforeEach, test } from 'node:test'
import { createRelay } from './relay.mjs'

const SECRET = 'Basic c2VjcmV0OnBhc3M='
const OK = JSON.stringify({ head: { vars: ['s'] }, results: { bindings: [] } })
const Q = 'SELECT * WHERE { ?s ?p ?o }'
let seen = []
let behave
const servers = []

async function listen(handler) {
  const server = createServer(handler)
  servers.push(server)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return `http://127.0.0.1:${server.address().port}`
}

let upstream
let base
before(async () => {
  upstream = await listen((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() })
      behave(req, res)
    })
  })
  base = await relay()
})
beforeEach(() => {
  seen = []
  behave = (req, res) => res.writeHead(200, { 'content-type': 'application/sparql-results+json', 'x-amont': 'privé', 'set-cookie': 's=1' }).end(OK)
})
after(() => { for (const s of servers) { s.closeAllConnections(); s.close() } })

const relay = (options = {}) => listen(createRelay({ endpoint: upstream + '/repo/sparql', headers: { authorization: SECRET }, ...options }))

/** Requête brute (http.request) : permet de choisir Origin, Sec-Fetch-Site, Host et le corps. */
function call(url, { method = 'POST', headers = {}, body, query = Q } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ?? (method === 'POST' ? new URLSearchParams({ query }).toString() : undefined)
    const h = method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(payload), ...headers } : headers
    let answered = false
    const req = request(url, { method, headers: h }, (res) => {
      answered = true
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString()
        resolve({ status: res.statusCode, headers: res.headers, text, code: res.statusCode === 200 ? null : JSON.parse(text).error.code })
      })
      res.on('error', reject)
    })
    req.on('error', (e) => { if (!answered) reject(e) })
    req.end(payload)
  })
}

async function refused(options, status, code, url = base) {
  const r = await call(url, options)
  assert.equal(r.status, status, r.text)
  assert.equal(r.code, code)
  assert.equal(seen.length, 0, 'rien ne doit atteindre l’amont')
}

test('lecture : POST et GET passent, seul `query` part, avec le secret et un Accept limité', async () => {
  const post = await call(base, { headers: { accept: 'text/html, application/sparql-results+json;q=0.9', cookie: 'session=abc', authorization: 'Bearer du-navigateur' },
    body: new URLSearchParams({ query: Q, timeout: '999', url: 'http://pirate.invalid' }).toString() })
  assert.equal(post.status, 200)
  assert.equal(post.text, OK)
  const got = await call(base + '/?query=' + encodeURIComponent(Q) + '&_=123', { method: 'GET' })
  assert.equal(got.status, 200)
  for (const s of seen) {
    assert.equal(s.method, 'POST')
    assert.equal(s.url, '/repo/sparql')
    assert.equal(s.body, new URLSearchParams({ query: Q }).toString())
    assert.equal(s.headers.authorization, SECRET)
    assert.equal(s.headers.cookie, undefined)
  }
  assert.equal(seen[0].headers.accept, 'application/sparql-results+json;q=0.9')
  assert.equal(post.headers['x-amont'], undefined)
  assert.equal(post.headers['set-cookie'], undefined)
  assert.equal(post.headers['access-control-allow-origin'], undefined)
  assert.equal(post.headers['x-content-type-options'], 'nosniff')
})

test('Accept : */* ou format étranger ramené au format de résultat attendu', async () => {
  await call(base, { headers: { accept: '*/*' } })
  await call(base, { headers: { accept: 'text/html' }, query: 'CONSTRUCT WHERE { ?s ?p ?o }' })
  assert.deepEqual(seen.map((s) => s.headers.accept), ['application/sparql-results+json', 'application/n-triples'])
})

for (const [name, query, status = 403, code = 'read-only'] of [
  ['INSERT DATA', 'INSERT DATA { <a:a> <a:b> <a:c> }'],
  ['mise à jour après un SELECT', 'SELECT * WHERE { ?s ?p ?o } ; DROP ALL'],
  ['échappement \\u', '\\u0049NSERT DATA { <a:a> <a:b> <a:c> }', 400, 'invalid-query'],
  ['SERVICE', 'SELECT * WHERE { SERVICE <http://169.254.169.254/> { ?s ?p ?o } }'],
  ['SERVICE SILENT collé', 'SELECT * WHERE { ?s ?p true.SERVICE SILENT <http://pirate.invalid/> { ?a ?b ?c } }'],
  ['SERVICE collé à un nombre', 'SELECT * WHERE { ?s ?p 1SERVICE <http://pirate.invalid/> { ?a ?b ?c } }'],
  ['SERVICE collé à un nom préfixé', 'PREFIX : <http://pirate.invalid/> SELECT * WHERE { SERVICE:x { ?a ?b ?c } }'],
  ['SERVICE caché par un échappement', "PREFIX ex: <a:> SELECT * WHERE { ?s ?p ex:a\\' . SERVICE <http://pirate.invalid/> { ?a ?b ?c } }", 400, 'invalid-query'],
  ['FROM', 'SELECT * FROM <file:///etc/passwd> WHERE { ?s ?p ?o }'],
  ['FROM NAMED', 'SELECT * FROM NAMED <http://pirate.invalid/g> WHERE { ?s ?p ?o }'],
]) {
  test(`refus : ${name}`, async () => {
    await refused({ query }, status, code)
    await refused({ method: 'GET' }, status, code, base + '/?query=' + encodeURIComponent(query))
  })
}

test('refus : champs d’écriture ou de jeu de données, dans le corps ou dans l’URL', async () => {
  await refused({ body: 'update=CLEAR+ALL' }, 403, 'read-only')
  await refused({ body: new URLSearchParams({ query: Q, 'default-graph-uri': 'http://pirate.invalid/g' }).toString() }, 400, 'dataset-forbidden')
  await refused({ method: 'GET' }, 400, 'dataset-forbidden', base + '/?named-graph-uri=x:y&query=' + encodeURIComponent(Q))
  await refused({}, 400, 'dataset-forbidden', base + '/?default-graph-uri=x:y')
  await refused({ body: 'query=ASK%7B%7D&query=DROP+ALL' }, 400, 'bad-request')
  await refused({ body: '' }, 400, 'bad-request')
  await refused({ headers: { 'content-type': 'application/sparql-update' }, body: 'CLEAR ALL' }, 415, 'unsupported-media-type')
  await refused({ headers: { 'content-type': 'application/sparql-query' }, body: Q }, 415, 'unsupported-media-type')
})

test('refus : méthodes autres que GET et POST', async () => {
  for (const method of ['PUT', 'DELETE', 'OPTIONS', 'PATCH']) await refused({ method }, 405, 'method-not-allowed')
})

test('corps géant : 413, annoncé ou envoyé par morceaux, et le serveur reste debout', async () => {
  const small = await relay({ maxBodyBytes: 1000 })
  const body = 'query=' + 'a'.repeat(2_000_000)
  await refused({ body }, 413, 'too-large', small)
  await refused({ body, headers: { 'content-length': undefined, 'transfer-encoding': 'chunked' } }, 413, 'too-large', small).catch((e) => {
    // la connexion peut être coupée pendant que le client écrit encore : c'est aussi un refus
    assert.match(e.code ?? '', /ECONNRESET|EPIPE|ERR_HTTP_INVALID_HEADER_VALUE/)
  })
  await refused({ method: 'GET' }, 413, 'too-large', small + '/?query=' + 'a'.repeat(1500))
  assert.equal(seen.length, 0)
  assert.equal((await call(small)).status, 200)
})

test('corps envoyé trop lentement : 408', async () => {
  const slow = await relay({ timeoutMs: 150 })
  const res = await new Promise((resolve, reject) => {
    const req = request(slow, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'content-length': 100 } }, resolve)
    req.on('error', reject)
    req.write('query=')
  })
  assert.equal(res.statusCode, 408)
  res.destroy()
})

test('réponse géante : 502, avec ou sans Content-Length', async () => {
  const small = await relay({ maxResponseBytes: 1000 })
  for (const announced of [true, false]) {
    behave = (req, res) => {
      const big = 'x'.repeat(100_000)
      res.writeHead(200, { 'content-type': 'application/sparql-results+json', ...(announced ? { 'content-length': big.length } : {}) })
      res.end(big)
    }
    const r = await call(small)
    assert.equal(r.status, 502)
    assert.equal(r.code, 'response-too-large')
  }
})

test('redirection amont refusée, et non suivie', async () => {
  const other = []
  const target = await listen((req, res) => { other.push(req.headers); res.end() })
  for (const status of [301, 302, 303, 307, 308]) {
    behave = (req, res) => res.writeHead(status, { location: target + '/' }).end()
    const r = await call(base)
    assert.equal(r.code, 'upstream-redirect')
    assert.equal(r.headers.location, undefined)
  }
  assert.equal(other.length, 0, 'le secret ne doit pas partir ailleurs')
})

test('erreurs de l’amont : code stable, jamais son texte ni le secret', async () => {
  for (const [status, code, expected] of [[400, 'query-rejected', 400], [401, 'upstream-auth', 502], [403, 'upstream-auth', 502], [500, 'upstream-error', 502], [429, 'rate-limited', 429]]) {
    behave = (req, res) => res.writeHead(status, { 'content-type': 'text/html', 'www-authenticate': 'Basic realm="interne"' }).end(`<h1>Stacktrace db-interne:7200 ${req.headers.authorization}</h1>`)
    const r = await call(base)
    assert.equal(r.status, expected)
    assert.equal(r.code, code)
    assert.doesNotMatch(r.text, /Stacktrace|db-interne|c2VjcmV0/)
    assert.equal(r.headers['www-authenticate'], undefined)
  }
  behave = (req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<script>alert(1)</script>')
  assert.equal((await call(base)).code, 'upstream-invalid')
})

test('amont injoignable et délai dépassé (avant l’en-tête, puis au milieu de la réponse)', async () => {
  const dead = await listen(createRelay({ endpoint: 'http://127.0.0.1:1/sparql' }))
  assert.equal((await call(dead)).code, 'upstream-unreachable')
  const hasty = await relay({ timeoutMs: 150 })
  behave = () => {}
  assert.equal((await call(hasty)).code, 'upstream-timeout')
  behave = (req, res) => { res.writeHead(200, { 'content-type': 'application/sparql-results+json' }); res.write('{"head":') }
  const r = await call(hasty)
  assert.equal(r.status, 504)
  assert.equal(r.code, 'upstream-timeout')
})

test('origine tierce refusée ; même origine et client sans navigateur acceptés', async () => {
  const host = new URL(base).host
  for (const headers of [
    { origin: 'https://pirate.invalid' },
    { origin: 'null' },
    { origin: 'http://127.0.0.1:1' },
    { origin: `http://${host}.pirate.invalid` },
    { origin: `http://${host}`, 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
  ]) await refused({ headers }, 403, 'forbidden-origin')
  for (const headers of [{ origin: `http://${host}`, 'sec-fetch-site': 'same-origin' }, { origin: `https://${host}` }, { 'sec-fetch-site': 'none' }, {}]) {
    assert.equal((await call(base, { headers })).status, 200, JSON.stringify(headers))
  }
  const proxied = await relay({ allowedOrigins: ['https://portail.example'] })
  assert.equal((await call(proxied, { headers: { origin: 'https://portail.example', 'sec-fetch-site': 'same-site' } })).status, 200)
})

test('authorize : refus, exception, acceptation', async () => {
  const guarded = await relay({ authorize: (req) => { if (req.headers['x-user'] === 'boom') throw new Error('détail interne'); return req.headers['x-user'] === 'ana' } })
  await refused({}, 403, 'forbidden', guarded)
  await refused({ headers: { 'x-user': 'boom' } }, 403, 'forbidden', guarded)
  assert.equal((await call(guarded, { headers: { 'x-user': 'ana' } })).status, 200)
})

test('en-têtes CRLF : ni injection vers l’amont, ni fuite', async () => {
  // Node refuse déjà CR/LF dans un en-tête reçu ; on vérifie le champ qui passe (la requête) et la configuration
  const r = await call(base, { body: new URLSearchParams({ query: 'ASK {}\r\nX-Injecte: oui\r\n' }).toString() })
  assert.equal(seen.length <= 1, true)
  assert.equal(seen[0]?.headers['x-injecte'], undefined, r.text)
  seen = []
  assert.throws(() => request(base, { headers: { accept: 'text/csv\r\nX-Injecte: oui' } }), /Invalid character/)
  const broken = await relay({ headers: { authorization: 'Bearer abc\r\nX-Injecte: secret' } })
  const out = await call(broken)
  assert.equal(out.code, 'internal')
  assert.doesNotMatch(out.text, /abc|secret/)
  assert.equal(seen.length, 0)
})

test('impossible de choisir l’amont', async () => {
  const other = []
  const target = await listen((req, res) => { other.push(1); res.end() })
  const host = target.slice('http://'.length)
  for (const path of ['/?endpoint=' + target, '/?url=' + target, '//' + host + '/sparql', '/../../admin']) {
    const r = await call(base + path, { headers: { 'x-forwarded-host': host }, body: new URLSearchParams({ query: Q, endpoint: target }).toString() })
    assert.equal(r.status, 200, path)
  }
  await call(base, { headers: { host, origin: target } })
  assert.equal(other.length, 0)
  assert.deepEqual([...new Set(seen.map((s) => s.url))], ['/repo/sparql'])
})

test('corps déjà lu par un analyseur (Express) : mêmes contrôles', async () => {
  const handler = createRelay({ endpoint: upstream + '/repo/sparql' })
  const parsed = await listen((req, res) => {
    let text = ''
    req.on('data', (c) => (text += c))
    req.on('end', () => { req.body = Object.fromEntries(new URLSearchParams(text)); setImmediate(() => handler(req, res)) })
  })
  assert.equal((await call(parsed)).status, 200)
  seen = []
  await refused({ query: 'DROP ALL' }, 403, 'read-only', parsed)
})

test('configuration refusée au démarrage', () => {
  for (const endpoint of [undefined, '/sparql', 'file:///etc/passwd', 'http://u:motdepasse@db/sparql']) {
    assert.throws(() => createRelay({ endpoint }), (e) => e instanceof TypeError && !e.message.includes('motdepasse'))
  }
  assert.throws(() => createRelay({ endpoint: 'http://db/sparql', timeoutMs: 0 }), TypeError)
})
