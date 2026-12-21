// Requêtes prédéfinies et endpoints configurables dans le cœur (exigence de Jerem, L72) : registres, exécuteur SPARQL 1.1
// Protocol, exécution de predefined-queries.example.json et config.endpoints.json contre un serveur SPARQL factice local
// (node:http), cas de sécurité (endpoint hors liste, redirection, réponse géante, délai, mise à jour déguisée, secret absent de
// toute sortie). Le fetch injecté route l'hôte de l'exemple (sparql.example.org) vers le serveur local : la configuration
// d'exemple reste telle quelle et le registre continue de refuser les adresses internes.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { after, before, describe, test } from 'node:test'
import {
  EndpointRegistry, PredefinedRegistry, QgiError, SparqlHttpExecutor, forceLimit, isLiteralInternalHost, queryForm, type Executor,
  type FetchLike,
} from '../dist/index.js'
import { loadEndpointRegistry, loadPredefinedRegistry } from '../dist/schema.js'
import { readJson, vocab } from './helpers.js'

const SECRET = 'S3CRET-token-ne-doit-jamais-sortir'
/** 0.4.0 (SEC-L83-01) : la configuration d'exemple ne porte plus de liste blanche ; celle de l'hôte (adaptateur endpointPolicy) est
 * ajoutée ici pour les appels directs du cœur (objet de confiance), et passée en option `policy` au chargement validé. */
const EXAMPLE_CONFIG = readJson('contracts/examples/config.endpoints.json')
const POLICY = { allowed_hosts: ['sparql.example.org'], user_urls: false, deny_private_networks: true as const }
const CONFIG = { ...EXAMPLE_CONFIG, endpoint_policy: POLICY }
const EXAMPLE = readJson('contracts/examples/predefined-queries.example.json')

interface Hit { path: string; method: string; headers: IncomingMessage['headers']; query: string }
const hits: Hit[] = []
let server: Server
let port = 0

function varsOf(q: string): string[] {
  const m = /SELECT\s+(?:DISTINCT\s+)?((?:\?\w+\s*)+)/i.exec(q)
  return m ? m[1].trim().split(/\s+/).map((v) => v.slice(1)) : ['s']
}
function rows(vars: string[], n: number) {
  return Array.from({ length: n }, (_, i) => Object.fromEntries(vars.map((v) => [v, { type: 'uri', value: `https://example.org/${v}/${i}` }])))
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body = ''
  for await (const chunk of req) body += chunk
  const [path, qs] = (req.url ?? '/').split('?')
  const params = new URLSearchParams(req.method === 'POST' ? body : qs ?? '')
  const query = params.get('query') ?? ''
  hits.push({ path, method: req.method ?? '', headers: req.headers, query })
  const json = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/sparql-results+json' }); res.end(JSON.stringify(o)) }
  if (path === '/slow') { setTimeout(() => json({ head: { vars: [] }, results: { bindings: [] } }), 3000); return }
  if (path === '/big') {
    res.writeHead(200, { 'content-type': 'application/sparql-results+json' })
    const chunk = '{"x":"' + 'a'.repeat(64 * 1024) + '"},'
    let sent = 0
    const pump = () => { while (sent < 400 && res.write(chunk)) sent++; if (sent < 400) res.once('drain', pump); else res.end() }
    res.on('error', () => undefined)
    pump()
    return
  }
  if (path === '/redirect-out') { res.writeHead(302, { location: 'https://evil.example.net/steal' }); res.end(); return }
  if (path === '/redirect-in') { res.writeHead(303, { location: '/catalogue/query' }); res.end(); return }
  if (path === '/redirect-ip') { res.writeHead(307, { location: 'http://2130706433/x' }); res.end(); return }
  if (path === '/err') { res.writeHead(500, { 'content-type': 'text/plain' }); res.end('stack trace with ' + SECRET); return }
  if (path === '/garbage') { res.writeHead(200, { 'content-type': 'application/sparql-results+json' }); res.end('<html>' + SECRET); return }
  if (path === '/many') { json({ head: { vars: ['s'] }, results: { bindings: rows(['s'], 600) } }); return }
  if (/^\s*(PREFIX[^\n]*\n\s*)*ASK/i.test(query)) { json({ boolean: true }); return }
  if (/CONSTRUCT|DESCRIBE/i.test(query)) {
    res.writeHead(200, { 'content-type': 'application/n-triples' })
    res.end(Array.from({ length: 5 }, (_, i) => `<https://example.org/s${i}> <https://example.org/p> "o" .`).join('\n'))
    return
  }
  json({ head: { vars: varsOf(query) }, results: { bindings: rows(varsOf(query), 3) } })
}

/** fetch injecté : l'hôte autorisé de l'exemple et l'hôte « malveillant » aboutissent au serveur local (pour voir s'il est appelé). */
const routed: string[] = []
const testFetch: FetchLike = async (url, init) => {
  routed.push(url)
  const local = url.replace(/^https:\/\/(sparql\.example\.org|evil\.example\.net)/, `http://127.0.0.1:${port}`)
  return (await fetch(local, init as unknown as RequestInit)) as unknown as ReturnType<FetchLike> extends Promise<infer R> ? R : never
}

const auth = (ref: string) => (ref === 'catalogue-reader' ? { Authorization: `Bearer ${SECRET}` } : null)
const ep = (id: string, path: string, extra: Record<string, unknown> = {}) =>
  ({ id, labels: { fr: id }, kind: 'sparql-http', url: `https://sparql.example.org${path}`, auth_ref: 'catalogue-reader', ...extra })
const TEST_CONFIG = {
  ...CONFIG,
  endpoints: [...CONFIG.endpoints,
    { id: 'project-store', labels: { fr: 'Triplestore du projet', en: 'Project store' }, kind: 'host', provider: 'project' },
    ep('slow', '/slow', { timeout_s: 0.5 }), ep('big', '/big'), ep('redirect-out', '/redirect-out'), ep('redirect-in', '/redirect-in'),
    ep('redirect-ip', '/redirect-ip'), ep('err', '/err'), ep('garbage', '/garbage'), ep('many', '/many', { max_rows: 500 }),
    ep('get', '/catalogue/query', { method: 'GET', auth_ref: null })],
}

const hostCalls: { query: string; opts: unknown }[] = []
const hostExec: Executor = {
  kind: 'sparql',
  async run(query, opts) {
    hostCalls.push({ query, opts })
    return { form: 'SELECT', columns: ['order'], rows: [{ order: { type: 'uri', value: 'https://example.org/o/1' } }], truncated: false,
      boolean: null, graph: null, elapsed_ms: 0, endpoint: 'project-store' }
  },
}

function registries() {
  const { registry, issues } = EndpointRegistry.from(TEST_CONFIG)
  assert.deepEqual(issues, [])
  const ex = new SparqlHttpExecutor(registry!, { fetch: testFetch, auth, hosts: { 'app-proxy': hostExec, project: hostExec }, maxResponseBytes: 1024 * 1024 })
  return { endpoints: registry!, ex }
}

before(async () => {
  server = createServer((req, res) => { handle(req, res).catch(() => res.destroy()) })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  port = (server.address() as { port: number }).port
})
after(() => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()) }))

/** Le secret n'apparaît dans aucune sortie : résultat, erreur, état sérialisé des registres et de l'exécuteur. */
function noSecret(x: unknown): void {
  const s = x instanceof Error ? `${x.name} ${x.message} ${JSON.stringify(x)}` : JSON.stringify(x)
  assert.ok(!s.includes(SECRET), 'secret présent dans une sortie')
}

describe('lecture seule et LIMIT (avant tout appel réseau)', () => {
  const UPDATES = [
    'DELETE WHERE { ?s ?p ?o }', 'PREFIX ex: <http://ex.org/>\n# SELECT\nINSERT DATA { ex:a ex:b ex:c }',
    'SELECT * WHERE { ?s ?p ?o } ; DROP ALL', '# commentaire\n  DROP ALL', 'select * {}\n#\nCLEAR DEFAULT',
    'SELECT * WHERE { ?s ?p "x" } # }\nLOAD <http://evil/>', 'WITH <g> DELETE { ?s ?p ?o } WHERE { ?s ?p ?o }',
    'PREFIX a: <x:> CREATE GRAPH <g>', 'SELECT ?x WHERE { ?x ?p ?o } MOVE DEFAULT TO <g>', 'COPY <a> TO <b>', 'ADD <a> TO <b>',
  ]
  for (const q of UPDATES) test(`refusée : ${JSON.stringify(q).slice(0, 60)}`, () => assert.throws(() => queryForm(q), (e: any) => e.code === 'read-only'))
  test('formes acceptées, mots clés dans les chaînes, IRI, variables et noms préfixés ignorés', () => {
    assert.equal(queryForm('PREFIX drop: <http://ex.org/drop#>\nSELECT ?delete WHERE { ?delete drop:insert "DROP ALL" . <http://x/LOAD> ?p ?o }'), 'SELECT')
    assert.equal(queryForm('# DROP\nASK { ?s ?p ?o }'), 'ASK')
    assert.equal(queryForm('CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }'), 'CONSTRUCT')
    assert.equal(queryForm("DESCRIBE <http://ex.org/a> # 'quote"), 'DESCRIBE')
    assert.throws(() => queryForm('   '), (e: any) => e.code === 'invalid-query')
    assert.throws(() => queryForm('hello'), (e: any) => e.code === 'invalid-query')
  })
  test('LIMIT de niveau supérieur plafonné ou ajouté (référence endpoint.force_limit)', () => {
    assert.deepEqual(forceLimit('SELECT * { ?s ?p ?o } LIMIT 10000', 501), ['SELECT * { ?s ?p ?o } LIMIT 501', 10000])
    assert.deepEqual(forceLimit('SELECT * { ?s ?p ?o } LIMIT 10', 501), ['SELECT * { ?s ?p ?o } LIMIT 10', 10])
    assert.deepEqual(forceLimit('SELECT * { { SELECT * { ?s ?p ?o } LIMIT 9999 } }', 501)[0], 'SELECT * { { SELECT * { ?s ?p ?o } LIMIT 9999 } }\nLIMIT 501\n')
    assert.equal(forceLimit('SELECT * { ?s ?p "LIMIT 3" }', 5)[1], null)
  })
})

describe('registre d’endpoints (config.endpoints.json)', () => {
  test('exemple accepté, liste sans URL ni nom d’identifiant, défaut', () => {
    const { registry, issues } = loadEndpointRegistry(EXAMPLE_CONFIG, { policy: POLICY })
    assert.deepEqual(issues, [])
    assert.deepEqual(registry!.list('en'), [
      { id: 'catalogue', label: 'Public catalogue', kind: 'sparql-http', default: true },
      { id: 'via-host', label: 'Application proxy', kind: 'host', default: false }])
    assert.equal(registry!.get().id, 'catalogue')
    assert.throws(() => registry!.get('autre'), (e: any) => e.code === 'not-configured')
  })
  const BAD: [string, Record<string, unknown>][] = [
    ['hôte hors liste blanche', { endpoints: [ep('x', '/q', { url: 'https://other.example.com/q' })] }],
    ['IP en chiffres', { endpoints: [ep('x', '/q', { url: 'http://2130706433/q' })], endpoint_policy: { allowed_hosts: ['2130706433'] } }],
    ['IP hexadécimale', { endpoints: [ep('x', '/q', { url: 'http://0x7f.1/q' })] }],
    ['localhost', { endpoints: [ep('x', '/q', { url: 'http://localhost/q' })], endpoint_policy: { allowed_hosts: ['localhost'] } }],
    ['identifiants dans l’URL', { endpoints: [ep('x', '/q', { url: 'https://u:p@sparql.example.org/q' })] }],
    ['en-tête secret', { endpoints: [ep('x', '/q', { headers: { Authorization: 'Bearer x' } })] }],
    ['injection d’en-tête', { endpoints: [ep('x', '/q', { headers: { Accept: 'a\r\nX: 1' } })] }],
    ['secret en clair', { endpoints: [ep('x', '/q', { password: 'p' })] }],
    ['auth_ref qui ressemble à une valeur', { endpoints: [ep('x', '/q', { auth_ref: 'Bearer abc.def' })] }],
    ['écriture', { endpoints: [ep('x', '/q', { read_only: false })] }],
    ['défaut inconnu', { default_endpoint: 'nope' }],
    ['identifiant en double', { endpoints: [ep('x', '/q'), ep('x', '/r')] }],
    ['réseaux privés autorisés', { endpoint_policy: { allowed_hosts: ['sparql.example.org'], deny_private_networks: false } }],
    ['autre port que celui de la liste', { endpoints: [ep('x', '/q', { url: 'https://sparql.example.org:8443/q' })] }],
  ]
  for (const [name, patch] of BAD) {
    test(`refusé : ${name}`, () => {
      const cfg = { ...CONFIG, ...patch, endpoint_policy: { ...CONFIG.endpoint_policy, ...(patch.endpoint_policy as object ?? {}) } }
      if (patch.endpoints) cfg.default_endpoint = (patch.endpoints as { id: string }[])[0].id
      const { registry, issues } = EndpointRegistry.from(cfg)
      assert.equal(registry, null)
      assert.ok(issues.length > 0)
    })
  }
  test('URL hors configuration : refusée sans l’option d’administration, soumise à la liste blanche avec', () => {
    const { registry } = EndpointRegistry.from({ ...CONFIG, endpoint_policy: { ...CONFIG.endpoint_policy, user_urls: true } })
    assert.throws(() => registry!.adHoc('https://sparql.example.org/other'), (e: any) => e.code === 'not-configured')
    const admin = EndpointRegistry.from({ ...CONFIG, endpoint_policy: { ...CONFIG.endpoint_policy, user_urls: true } }, { allowUserUrls: true }).registry!
    assert.equal(admin.adHoc('https://sparql.example.org/other').url, 'https://sparql.example.org/other')
    assert.throws(() => admin.adHoc('https://evil.example.net/q'), (e: any) => e.code === 'not-configured')
    const noPolicy = EndpointRegistry.from(CONFIG, { allowUserUrls: true }).registry!
    assert.throws(() => noPolicy.adHoc('https://sparql.example.org/other'), (e: any) => e.code === 'not-configured')
  })
  test('0.4.0 : politique de l’hôte (option policy) ; une liste blanche portée par la configuration est alors refusée', () => {
    assert.ok(loadEndpointRegistry(CONFIG).issues.length > 0) // schéma 0.4.0 : endpoint_policy hors configuration
    const r = EndpointRegistry.from(CONFIG, { policy: POLICY })
    assert.equal(r.registry, null)
    assert.ok(r.issues.some((i) => i.path === '/endpoint_policy'))
    // politique vide de l'hôte : endpoint sparql-http refusé (seuls les endpoints host passent)
    assert.equal(EndpointRegistry.from(EXAMPLE_CONFIG, { policy: {} }).registry, null)
    assert.equal(EndpointRegistry.from(EXAMPLE_CONFIG, { policy: null }).registry, null)
    const hostOnly = { endpoints: [EXAMPLE_CONFIG.endpoints[1]] }
    assert.ok(EndpointRegistry.from(hostOnly, { policy: {} }).registry)
  })
  test('adresses internes littérales', () => {
    for (const h of ['localhost', '127.0.0.1', '2130706433', '0x7f.0.0.1', '017700000001', '10.0.0.1', 'a.localhost', 'metadata.google.internal']) {
      assert.ok(isLiteralInternalHost(h), h)
    }
    assert.ok(!isLiteralInternalHost('sparql.example.org'))
  })
})

describe('registre des requêtes prédéfinies', () => {
  test('config.endpoints.json ne déclare pas l’endpoint « project-store » de l’exemple : chargement refusé avec le chemin', () => {
    const { registry: endpoints } = EndpointRegistry.from(CONFIG)
    const r = loadPredefinedRegistry(EXAMPLE, { vocab, endpoints })
    assert.equal(r.registry, null)
    assert.deepEqual(r.issues, [{ path: '/queries/3/endpoint', message: 'endpoint inconnu « project-store »' }])
  })
  test('liste filtrée, facettes, libellés, exécution automatique', () => {
    const { endpoints } = registries()
    const reg = loadPredefinedRegistry(EXAMPLE, { vocab, endpoints }).registry!
    assert.deepEqual(reg.list({ lang: 'en' }).map((q) => [q.id, q.label]), [['brands', 'All brands'], ['models_by_brand', 'Models of a brand'],
      ['vehicles_by_fuel', 'Vehicles by fuel'], ['repair_orders_since', 'Repair orders opened since a date']])
    assert.deepEqual(reg.list({ group: 'catalogue' }).map((q) => q.id), ['brands', 'models_by_brand'])
    assert.deepEqual(reg.list({ tag: 'date' }).map((q) => q.id), ['repair_orders_since'])
    assert.deepEqual(reg.facets(), { groups: ['atelier', 'catalogue', 'parc'], tags: ['date', 'marque', 'modèle'] })
    assert.deepEqual(reg.autoRun(), ['brands'])
    assert.equal(reg.list({ lang: 'de', requireLang: true }).length, 0)
    assert.equal(reg.list({ lang: 'fr-CA' })[0].label, 'Toutes les marques')
  })
  test('formulaire des paramètres décrit en données', () => {
    const reg = PredefinedRegistry.from(EXAMPLE, { vocab }).registry!
    const brand = reg.form('models_by_brand', 'en').fields[0]
    assert.deepEqual(brand, { name: 'brand', type: 'text', input: 'text', label: 'Brand', description: null, required: true,
      default: 'Renault', minLength: 1, maxLength: 80 })
    const fuel = reg.form('vehicles_by_fuel', 'fr').fields[0]
    assert.equal(fuel.input, 'vocabulary')
    assert.ok(fuel.options!.some((o) => o.value === 'https://w3id.org/ontoforge/automaint#Diesel'))
    assert.ok(fuel.options!.every((o) => vocab.individuals.has(o.value as string)))
    const since = reg.form('repair_orders_since').fields[0]
    assert.deepEqual([since.input, since.min, since.default], ['datetime', '2000-01-01', '2025-01-01'])
    assert.throws(() => reg.form('nope'), (e: any) => e.code === 'not-configured')
  })
  test('erreurs de chargement : tout le fichier est refusé', () => {
    const bad = JSON.parse(JSON.stringify(EXAMPLE))
    bad.queries[1].parameters[0].binds = ['/filters/9/value']
    const r = PredefinedRegistry.from(bad, { vocab })
    assert.equal(r.registry, null)
    assert.deepEqual(r.issues.map((i) => i.path), ['/queries/1/parameters/0/binds/0'])
    assert.equal(PredefinedRegistry.from('{', {}).issues[0].message, 'JSON illisible')
    assert.match(PredefinedRegistry.from('x'.repeat(300_000)).issues[0].message, /octets/)
    assert.equal(loadPredefinedRegistry({ ...EXAMPLE, extra: 1 }).registry, null)
  })
})

describe('exécution contre un serveur SPARQL factice', () => {
  test('les quatre requêtes d’exemple : paramètres liés, LIMIT plafonné, en-têtes, secret seulement vers l’endpoint', async () => {
    const { endpoints, ex } = registries()
    const reg = loadPredefinedRegistry(EXAMPLE, { vocab, endpoints }).registry!
    hits.length = 0
    const brands = await reg.run('brands', null, ex)
    assert.equal(brands.endpoint, 'catalogue')
    assert.deepEqual(brands.columns, ['brand', 'brand_brandName'])
    assert.equal(brands.rows.length, 3)
    const models = await reg.run('models_by_brand', { brand: 'Ren") } DROP ALL #' }, ex)
    const fuel = await reg.run('vehicles_by_fuel', null, ex)
    const repair = await reg.run('repair_orders_since', { since: '2026-01-01' }, ex)
    assert.equal(repair.endpoint, 'project-store')
    assert.match(hostCalls[hostCalls.length - 1].query, /VALUES \(\?since\) \{ \("2026-01-01T00:00:00"\^\^<http:\/\/www\.w3\.org\/2001\/XMLSchema#dateTime>\) \}/)
    assert.equal(hits.length, 3, 'trois appels HTTP, la quatrième requête passe par l’exécuteur de l’hôte')
    for (const h of hits) {
      assert.equal(h.method, 'POST')
      assert.equal(h.headers.authorization, `Bearer ${SECRET}`)
      assert.equal(h.headers.accept, 'application/sparql-results+json')
      assert.equal(queryForm(h.query), 'SELECT')
    }
    assert.match(hits[0].query, /LIMIT 100\n$/)
    assert.doesNotMatch(hits[1].query, /DROP ALL|Ren"/, 'valeur saisie jamais recopiée telle quelle (repli d’accents : métacaractères neutralisés)')
    assert.match(hits[2].query, /IN \(am:Diesel\)/)
    for (const r of [brands, models, fuel, repair]) noSecret(r)
    noSecret(reg)
    noSecret(endpoints)
    noSecret(ex)
  })
  test('GET, ASK, CONSTRUCT ; troncature signalée quand le serveur ignore le LIMIT', async () => {
    const { ex } = registries()
    hits.length = 0
    const g = await ex.run('SELECT ?s WHERE { ?s ?p ?o }', { endpointId: 'get' })
    assert.equal(hits[0].method, 'GET')
    assert.equal(hits[0].headers.authorization, undefined)
    assert.equal(g.rows.length, 3)
    assert.equal((await ex.run('ASK { ?s ?p ?o }')).boolean, true)
    const c = await ex.run('CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }', { limit: 2 })
    assert.equal(c.graph!.split('\n').length, 2)
    assert.equal(c.truncated, true)
    const many = await ex.run('SELECT ?s WHERE { ?s ?p ?o }', { endpointId: 'many', limit: 9999 })
    assert.equal(many.rows.length, 500)
    assert.equal(many.truncated, true)
    assert.match(hits[hits.length - 1].query, /LIMIT 501\n$/)
  })
  test('redirection interne revalidée et suivie ; secret jamais envoyé hors de l’origine', async () => {
    const { ex } = registries()
    hits.length = 0
    routed.length = 0
    const r = await ex.run('SELECT ?s WHERE { ?s ?p ?o }', { endpointId: 'redirect-in' })
    assert.equal(r.rows.length, 3)
    assert.deepEqual(hits.map((h) => [h.path, h.method]), [['/redirect-in', 'POST'], ['/catalogue/query', 'GET']])
  })
})

describe('sécurité de l’exécution', () => {
  const sec = async (endpointId: string, query = 'SELECT ?s WHERE { ?s ?p ?o }') => {
    const { ex } = registries()
    try {
      await ex.run(query, { endpointId })
    } catch (e) {
      noSecret(e)
      assert.ok(e instanceof QgiError)
      return e
    }
    assert.fail('erreur attendue')
  }
  test('endpoint hors configuration', async () => assert.equal((await sec('inconnu')).code, 'not-configured'))
  test('redirection vers un hôte hors liste : refusée, jamais appelé', async () => {
    routed.length = 0
    const e = await sec('redirect-out')
    assert.equal(e.code, 'unreachable')
    assert.equal(e.status, 302)
    assert.ok(!routed.some((u) => u.includes('evil.example.net')))
  })
  test('redirection vers une IP écrite en chiffres : refusée', async () => assert.equal((await sec('redirect-ip')).code, 'unreachable'))
  test('réponse géante : arrêt à la borne', async () => assert.equal((await sec('big')).code, 'too-large'))
  test('délai dépassé', async () => {
    const t0 = Date.now()
    assert.equal((await sec('slow')).code, 'timeout')
    assert.ok(Date.now() - t0 < 2500)
  })
  test('annulation par l’appelant', async () => {
    const { ex } = registries()
    const ctl = new AbortController()
    const p = ex.run('SELECT ?s WHERE { ?s ?p ?o }', { endpointId: 'slow', signal: ctl.signal })
    ctl.abort(new Error('frappe suivante'))
    await assert.rejects(p, /frappe suivante/)
  })
  test('mise à jour déguisée : refusée sans aucun appel réseau', async () => {
    hits.length = 0
    for (const q of ['# SELECT\nDROP ALL', 'SELECT * {} ; DELETE WHERE { ?s ?p ?o }', 'PREFIX x: <y:>\nINSERT DATA { x:a x:b x:c }']) {
      assert.equal((await sec('catalogue', q)).code, 'read-only')
    }
    assert.equal(hits.length, 0)
  })
  test('erreur distante : code stable, aucun texte distant', async () => {
    const e = await sec('err')
    assert.deepEqual(e.toEvent(), { code: 'unreachable', status: 500, message: 'Endpoint indisponible.' })
    const g = await sec('garbage')
    assert.equal(g.code, 'internal')
  })
  test('identifiant demandé sans fournisseur : refusé avant l’appel', async () => {
    const { registry } = EndpointRegistry.from(TEST_CONFIG)
    hits.length = 0
    const ex = new SparqlHttpExecutor(registry!, { fetch: testFetch })
    await assert.rejects(ex.run('SELECT ?s WHERE { ?s ?p ?o }'), (e: any) => e.code === 'not-configured')
    assert.equal(hits.length, 0)
  })
  test('endpoint « host » sans exécuteur de l’hôte', async () => {
    const { registry } = EndpointRegistry.from(TEST_CONFIG)
    const ex = new SparqlHttpExecutor(registry!, { fetch: testFetch, auth })
    await assert.rejects(ex.run('SELECT ?s WHERE { ?s ?p ?o }', { endpointId: 'via-host' }), (e: any) => e.code === 'not-configured')
  })
})
