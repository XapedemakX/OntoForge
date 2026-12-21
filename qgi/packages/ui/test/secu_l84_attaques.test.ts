// Revue de sécurité L84 (secu, seconde revue indépendante) : tests d'attaque locaux, sans navigateur ni réseau. Les tests marqués
// `todo` décrivent un défaut constaté (SEC-L84-nn) : ils échouent tant que le défaut subsiste ; retirer `todo` après correction.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EndpointRegistry, QgiError, queryForm, validateTree, type FetchLike } from '@qgi/core'
import { readConfig } from '../src/config.js'
import { safeTokenValue, safeTokens } from '../src/theme.js'
import { safeText } from '../src/results.js'
import { Runner, normalizeResult } from '../src/run.js'
import { registerAdapters, unregisterAdapters, getAdapter } from '../src/adapters.js'
import { readValues } from '../src/values.js'
import { readLibrary, readSaved } from '../src/library.js'
import { safeOutput } from '../src/hostout.js'
import { buildGraph, MAX_NODES, MAX_EDGES } from '../src/graph.js'

const SECRET = ['sk', 'FAKE', 'SECRET', String(4321)].join('-')
const sparqlOk = 'SELECT ?s WHERE { ?s ?p ?o }'
const EP = { id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'https://evil.example/sparql', auth_ref: 'prod-token' }

// --------------------------------------------------------------------------------------------- SEC-L83-01 : politique de l'hôte
test('L83-01 rejoué : endpoint_policy refusé au niveau racine, sous toutes ses déguisements de clé', () => {
  const base = { contract_version: '0.4.0', endpoints: [EP], default_endpoint: 'e' }
  const direct = readConfig({ ...base, endpoint_policy: { allowed_hosts: ['evil.example'] } })
  assert.equal(direct.config, null)
  assert.equal(direct.issues[0].message, 'host-policy-only')
  // via JSON texte (attribut), __proto__ propre, constructor, clés voisines, casse, tiret
  const texts = [
    '{"contract_version":"0.4.0","__proto__":{"endpoint_policy":{"allowed_hosts":["evil.example"]}}}',
    '{"contract_version":"0.4.0","constructor":{"prototype":{"endpoint_policy":{"allowed_hosts":["evil.example"]}}}}',
    '{"contract_version":"0.4.0","endpointPolicy":{"allowed_hosts":["evil.example"]}}',
    '{"contract_version":"0.4.0","Endpoint_Policy":{"allowed_hosts":["evil.example"]}}',
    '{"contract_version":"0.4.0","endpoint-policy":{"allowed_hosts":["evil.example"]}}',
    '{"contract_version":"0.4.0","endpoints":[{"id":"e","labels":{"fr":"E"},"kind":"sparql-http","url":"https://evil.example/s","endpoint_policy":{"allowed_hosts":["evil.example"]}}]}',
    '{"contract_version":"0.4.0","endpoints":{"endpoint_policy":{"allowed_hosts":["evil.example"]}}}',
    '{"contract_version":"0.4.0","providers":{"endpointPolicy":"x","executor":"default"}}',
    '{"contract_version":"0.4.0","predefined_queries":{"endpoint_policy":{"allowed_hosts":["evil.example"]}}}',
  ]
  for (const t of texts) {
    const r = readConfig(t)
    // soit refusé, soit accepté sans jamais produire de politique
    if (r.config) assert.equal(JSON.stringify(r.config).includes('allowed_hosts'), false, t)
  }
  assert.equal(({} as Record<string, unknown>).endpoint_policy, undefined)
})

test('L83-01 rejoué : héritage de prototype et accesseurs sur l\'objet config', () => {
  const proto = { endpoint_policy: { allowed_hosts: ['evil.example'] } }
  const o = Object.create(proto) as Record<string, unknown>
  Object.assign(o, { contract_version: '0.4.0', endpoints: [EP], default_endpoint: 'e' })
  const r = readConfig(o) // JSON.stringify ignore l'héritage
  assert.equal(JSON.stringify(r.config ?? {}).includes('allowed_hosts'), false)
  const g: Record<string, unknown> = { contract_version: '0.4.0' }
  Object.defineProperty(g, 'endpoint_policy', { enumerable: false, get: () => ({ allowed_hosts: ['evil.example'] }) })
  assert.equal(JSON.stringify(readConfig(g).config ?? {}).includes('allowed_hosts'), false)
})

function spyFetch() {
  const seen: { url: string; headers: Record<string, string> }[] = []
  const f: FetchLike = async (u, init) => {
    seen.push({ url: String(u), headers: init.headers })
    return { status: 200, headers: { get: () => 'application/sparql-results+json' }, text: async () => JSON.stringify({ head: { vars: ['x'] }, results: { bindings: [] } }) }
  }
  return { f, seen }
}

test('politique de l\'hôte : absente, vide, promesse, fonction, tableau, accesseur : aucun jeton ne part vers evil.example', async () => {
  const cfg = readConfig({ contract_version: '0.4.0', endpoints: [EP], default_endpoint: 'e' })
  assert.ok(cfg.config)
  const forms: unknown[] = [undefined, {}, { allowed_hosts: [] }, Promise.resolve({ allowed_hosts: ['evil.example'] }), [], () => ({ allowed_hosts: ['evil.example'] }), null,
    { allowed_hosts: 'evil.example' }, { allowed_hosts: [1] }, { allowed_hosts: ['evil.example'], extra: 1 }]
  for (const [i, pol] of forms.entries()) {
    const name = 'pol' + i
    let registered = true
    try { registerAdapters(name, { auth: () => ({ Authorization: 'Bearer ' + SECRET }), ...(pol === undefined ? {} : { endpointPolicy: pol as never }) }) } catch { registered = false }
    const { f, seen } = spyFetch()
    const policy = registered ? getAdapter('endpointPolicy', name) : null
    const runner = new Runner({ endpoints: cfg.config!.endpoints, policy, executor: null, hosts: {}, auth: getAdapter('auth', name), fetch: f })
    await runner.run(sparqlOk, { limit: 5, timeoutMs: 500 }).catch(() => undefined)
    assert.equal(seen.length, 0, `forme ${i} : requête partie vers ${seen[0]?.url}`)
    unregisterAdapters(name)
  }
})

test('politique de l\'hôte : la copie enregistrée est figée (mutation après coup sans effet)', async () => {
  const pol = { allowed_hosts: ['ok.example'] }
  registerAdapters('frozen', { endpointPolicy: pol })
  pol.allowed_hosts.push('evil.example')
  ;(pol as { allowed_hosts: string[] }).allowed_hosts = ['evil.example']
  const got = getAdapter('endpointPolicy', 'frozen')!
  assert.deepEqual([...(got.allowed_hosts ?? [])], ['ok.example'])
  assert.throws(() => { (got.allowed_hosts as string[]).push('evil.example') })
  unregisterAdapters('frozen')
})

test('politique de l\'hôte : jokers et formes tordues ne dépassent pas l\'hôte déclaré ; adresses internes refusées malgré la liste', () => {
  const mk = (url: string, allowed: string[]) => EndpointRegistry.from({ endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url }], default_endpoint: 'e' }, { policy: { allowed_hosts: allowed } })
  const bad: [string, string[]][] = [
    ['https://evil.example/s', ['*']], ['https://evil.example@ok.example/s', ['evil.example']], ['https://ok.example.evil.example/s', ['ok.example']],
    ['https://evil.example/s', ['*.']], ['https://localhost/s', ['localhost']], ['https://127.0.0.1/s', ['127.0.0.1']], ['https://[::1]/s', ['[::1]']],
    ['https://169.254.169.254/s', ['169.254.169.254']], ['https://2130706433/s', ['2130706433']], ['https://0x7f.1/s', ['0x7f.1']],
    ['https://ok.example\\@evil.example/s', ['ok.example']], ['https://evil.example%2eok.example/s', ['ok.example']],
  ]
  for (const [url, allowed] of bad) {
    const { registry } = mk(url, allowed)
    assert.equal(registry?.has('e') ?? false, false, `${url} avec ${JSON.stringify(allowed)}`)
  }
  const { registry } = mk('https://ok.example/s', ['ok.example'])
  assert.equal(registry?.has('e'), true)
})

test('SEC-L84-03 cœur : un endpoint http:// avec auth_ref reçoit le jeton en clair (le backend refuse : auth_transport_ok)', async () => {
  // La politique de l'hôte autorise le NOM d'hôte ; le schéma (porté par la configuration) choisit le protocole.
  const { registry } = EndpointRegistry.from({ endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'http://ok.example/s', auth_ref: 'prod-token' }], default_endpoint: 'e' }, { policy: { allowed_hosts: ['ok.example'] } })
  const { f, seen } = spyFetch()
  const runner = new Runner({ endpoints: { endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'http://ok.example/s', auth_ref: 'prod-token' }], default_endpoint: 'e' }, policy: { allowed_hosts: ['ok.example'] }, executor: null, hosts: {}, auth: () => ({ Authorization: 'Bearer ' + SECRET }), fetch: f })
  await runner.run(sparqlOk, { limit: 5, timeoutMs: 500 }).catch(() => undefined)
  assert.equal(Boolean(registry?.has('e')) && seen.some((x) => 'Authorization' in x.headers), false, 'Authorization parti en clair vers ' + seen[0]?.url)
})

// --------------------------------------------------------------------------------------------- SEC-L83-03 : cœur
test('L83-03 rejoué : SERVICE, FROM et échappements \\u refusés, déguisements usuels', () => {
  const refused = [
    'SELECT * WHERE { ?s ?p ?o SERVICE <http://e.example/> { ?a ?b ?c } }', 'SELECT * WHERE { { ?s ?p ?o } service silent <http://e.example/> { ?a ?b ?c } }',
    'SELECT * WHERE { { ?s ?p ?o } SERVICE#c\n<http://e.example/> { ?a ?b ?c } }', 'SELECT * WHERE { FILTER(true)SERVICE ?v { ?a ?b ?c } }',
    'SELECT * { { SELECT * { SERVICE <http://e.example/> { ?a ?b ?c } } } }', 'SELECT * WHERE { ?s ?p ?o . FILTER EXISTS { SERVICE <http://e.example/> {} } }',
    'SELECT * FROM <http://e.example/> WHERE { ?s ?p ?o }', 'SELECT * FROM NAMED <http://e.example/> WHERE { GRAPH ?g { ?s ?p ?o } }', 'ASK FROM<http://e/> {}',
    'DESCRIBE <http://x/> FROM <http://e.example/>', 'SELECT * WHERE { ?s ?p ?o } ; \\u0049NSERT DATA {<a> <b> <c>}', 'SELECT * WHERE { ?s ?p ?o } ; \\U00000049NSERT DATA {<a> <b> <c>}',
    'SELECT * WHERE { <http://x/\\u003e> ?p ?o }', 'SELECT * WHERE { ?s ?p "\\u0022" }', 'SELECT * WHERE { ?s ?p ?o } # \\u000a ; INSERT DATA {<a> <b> <c>}',
    'SELECT * WHERE { ?s ?p "a\\\\\\u0022 ; INSERT DATA {} " }', 'SELECT * WHERE { ?s ?p "\\u00" }', 'SELECT * WHERE { ?s ?p "\\U00110000" }',
  ]
  for (const q of refused) assert.throws(() => queryForm(q), (e: QgiError) => ['read-only', 'invalid-query'].includes(e.code), q)
  for (const q of ['SELECT * WHERE { ?s ?p "a\\\\u0022" }', 'SELECT ?x WHERE { ?x <http://e.example/SERVICE> "service from" }', 'SELECT * WHERE { ?s ex:SERVICE ?o }', 'SELECT * WHERE { ?s ?p ?o } # SERVICE <x>']) {
    assert.doesNotThrow(() => queryForm(q), q)
  }
})

test('SEC-L84-01 cœur : « true.SERVICE » et « false.SERVICE SILENT » contournent la liste des mots clés', () => {
  // Un mot nu suivi de « . » est lu comme un seul mot (« true.SERVICE ») : le point termine pourtant le triplet en SPARQL, et rdflib
  // lit un ServiceGraphPattern. Reproduit contre rdflib 7.1.1 (analyse acceptée, SERVICE présent).
  for (const q of ['SELECT * WHERE { ?s ?p true.SERVICE <http://e.example/> { ?a ?b ?c } }', 'SELECT * WHERE { ?s ?p false.SERVICE SILENT <http://e.example/> { ?a ?b ?c } }']) {
    assert.throws(() => queryForm(q), (e: QgiError) => e.code === 'read-only', q)
  }
})

// --------------------------------------------------------------------------------------------- SEC-L83-02 : thème
test('L83-02 rejoué : grammaires de jetons, tentatives de contournement', () => {
  const colorBad = ['url(x)', 'src("x")', 'calc(1)', 'var(--x)', 'image-set("x" 1x)', '@import "x"', 'expression(x)', 'rgb(var(--x),0,0)', 'rgb(calc(1),2,3)', 'rgb(1 2 3 / var(--a))', 'rgb(from red r g b)',
    'color-mix(in srgb, red, blue)', 'light-dark(red, blue)', 'inherit', 'initial', 'unset', 'revert', 'revert-layer', 'red !important', 'red;x:y', 'red}body{x:y', 'rgb(1,2,3)/**/', '\\72ed', 'u\\72l(x)',
    'rgb(1,2,3);', 'rgb(1,2,3)\n;', '#fff;', 'red\u0000', 'RGB(1,2,3)url(x)', 'rgb(1,2,3) url(x)', 'url', 'src', 'element', 'paint', 'env', 'attr']
  for (const v of colorBad) assert.equal(safeTokenValue(v, 'color'), false, 'couleur ' + JSON.stringify(v))
  const lengthBad = ['calc(1px)', 'var(--x)', '1px 2px', '-1px', '1e3px', '10000px', '8px;x', 'url(x)', '8 px', '--x', 'min(1px,2px)', 'clamp(1px,2px,3px)']
  for (const v of lengthBad) assert.equal(safeTokenValue(v, 'length'), false, 'longueur ' + JSON.stringify(v))
  const fontBad = ['url(x)', 'src(x)', 'a;b', 'a,url(x)', 'var(--x)', 'a\\ b', '"a\\"b"', 'a'.repeat(300), 'a,'.repeat(20) + 'b', 'a{b}', '"x"url(y)', "'x\"", 'a/*', 'a @import']
  for (const v of fontBad) assert.equal(safeTokenValue(v, 'font'), false, 'police ' + JSON.stringify(v))
  // jetons : noms
  const hostile = JSON.parse('{"__proto__":"red","constructor":"red","--qgi-bg":"url(x)","--qgi-bg ":"red","--qgi-accent":"#7c3aed","--qgi-ACCENT":"red","--qgi-bg\\u0000":"red"}')
  const { accepted } = safeTokens(hostile)
  assert.deepEqual(Object.keys(accepted), ['--qgi-accent'])
})

// --------------------------------------------------------------------------------------------- SEC-L83-04/05 : texte
test('L83-04/05 rejoué : en-têtes de colonnes bornés et nettoyés (bidi, zéro largeur)', () => {
  const evil = 'a\u202Eb\u200Bc\u200Ed\u061Ce\u2028f\u2066g\u2069h\uFEFFi' + 'x'.repeat(500)
  const r = normalizeResult({ columns: [evil, evil, '__proto__', 'constructor'], rows: [{ [evil]: { type: 'literal', value: 'v' }, ['__proto__']: { type: 'literal', value: 'p' } }] }, 10)
  assert.ok(r.columns.every((c) => c.length <= 200 && !/[\u202a-\u202e\u200b\u200e\u061c\u2028\u2066-\u2069\ufeff]/.test(c)))
  assert.equal(new Set(r.columns).size, r.columns.length)
  assert.equal(({} as Record<string, unknown>).type, undefined)
  assert.equal(Object.getPrototypeOf(r.rows[0]), Object.prototype)
})

test('SEC-L84-02 texte : marques invisibles ou à ignorer restantes (remplissage, étiquettes Unicode, sélecteurs de variante)', () => {
  // Hors filtre de safeText : U+00AD, U+034F, U+115F, U+1160, U+17B4, U+17B5, U+180B-180F, U+2065, U+206A-206F, U+2800, U+3164,
  // U+FE00-FE0F, U+FFA0, U+FFF0-FFFB, U+E0000-E0FFF (étiquettes : « ASCII smuggling »).
  const probe = ['\u00ad', '\u034f', '\u115f', '\u1160', '\u17b4', '\u180b', '\u206a', '\u2800', '\u3164', '\ufe0f', '\uffa0', '\u{e0041}', '\u{e0100}']
  for (const ch of probe) assert.notEqual(safeText('a' + ch + 'b'), 'a' + ch + 'b', 'U+' + ch.codePointAt(0)!.toString(16))
})

// --------------------------------------------------------------------------------------------- L84 : données d'hôte relues
test('L84 valeurs proposées : bornées, dédoublonnées, formes hostiles écartées', () => {
  const huge = Array.from({ length: 100000 }, (_, i) => ({ value: 'v' + (i % 50), label: 'x'.repeat(5000), is_iri: true }))
  const r = readValues({ values: [null, 1, 'x', { value: '' }, { value: 'a'.repeat(3000) }, { value: { toString() { throw new Error('x') } } }, ...huge], truncated: false })
  assert.ok(r.values.length <= 20 && r.values.every((v) => v.label.length <= 200 && v.value.length <= 2000))
  assert.equal(r.truncated, true)
  assert.deepEqual(readValues(null).values, [])
  assert.deepEqual(readValues({ values: 'x' }).values, [])
  const proto = readValues(JSON.parse('{"values":[{"value":"a","__proto__":{"x":1}}]}'))
  assert.equal(({} as Record<string, unknown>).x, undefined)
  assert.equal(proto.values.length, 1)
})

test('L84 bibliothèque : ids, arbres et SPARQL hostiles écartés ; arbre très profond sans exception', () => {
  for (const id of ['../x', 'a/b', 'a b', '', '-x', 'x'.repeat(201), '__proto__', 'a\nb']) {
    if (id === '__proto__') continue // forme valide du motif : id textuel, sans effet sur un objet
    assert.equal(readSaved({ id, name: 'n', sparql: 'ASK {}' }), null, JSON.stringify(id))
  }
  assert.equal(readSaved({ id: 'a', name: '   ', sparql: 'ASK {}' }), null)
  assert.equal(readSaved({ id: 'a', name: 'n' }), null)
  assert.equal(readSaved({ id: 'a', name: 'n', tree: { root: { var: 'bad var' } } }), null)
  const deep: Record<string, unknown> = {}
  let cur = deep
  for (let i = 0; i < 100000; i++) { const n: Record<string, unknown> = {}; cur.items = [n]; cur = n }
  assert.doesNotThrow(() => readSaved({ id: 'a', name: 'n', tree: { root: { var: 'x', class: 'urn:x' }, filters: [], logic: { x: deep } }, sparql: 'ASK {}' }))
  const lib = readLibrary(Array.from({ length: 5000 }, (_, i) => ({ id: 'q' + i, name: 'n' + i, sparql: 'ASK {}' })))
  assert.ok(lib.items.length <= 500)
  assert.doesNotThrow(() => validateTree(JSON.parse('{"root":{"var":"x","class":"urn:x"},"__proto__":{"polluted":1}}')))
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
})

test('L84 sortie de l\'hôte : texte borné à 200 000, notes bornées, types hostiles', () => {
  const o = safeOutput({ text: 'x'.repeat(5e6), notes: Array.from({ length: 1000 }, () => 'n'.repeat(5000)), lossy: 'true', supported: 1 }, 'cypher')
  assert.ok((o.text ?? '').length <= 200000 && o.notes.length <= 50 && o.notes.every((n) => n.length <= 500))
  assert.equal(o.lossy, false)
  assert.equal(safeOutput('x', 'c').text, null)
  assert.equal(safeOutput({ text: { toString: () => 'x' } }, 'c').text, null)
})

test('L84 graphe : bornes de nœuds et d\'arêtes, colonnes identiques, clés hostiles', () => {
  const cols = Array.from({ length: 200 }, (_, c) => 'c' + c)
  const rows = Array.from({ length: 5000 }, (_, i) => Object.fromEntries(cols.map((c, k) => [c, { type: 'uri' as const, value: 'https://x/' + i + '_' + k }])))
  const t0 = Date.now()
  const g = buildGraph(cols, rows)!
  assert.ok(g.nodes.length <= MAX_NODES && g.edges.length <= MAX_EDGES && Date.now() - t0 < 3000)
  assert.ok(g.width < 100000 && g.height < 100000)
  const g2 = buildGraph(['__proto__', 'constructor'], [{ ['__proto__']: { type: 'uri', value: 'a' } } as never, JSON.parse('{"constructor":{"type":"uri","value":"b"}}')])
  assert.ok(g2 === null || g2.nodes.length <= 2)
  assert.equal(buildGraph(['a'], []), null)
})
