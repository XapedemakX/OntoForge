// L'écran Requêtes d'OntoForge parle à Backend au lieu du serveur : mêmes chemins, mêmes formes, exécuteur en lecture seule.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toSparql, type Row } from '@qgi/core'
import type { QueryStore } from '../src/adapters.js'
import { readConfig, type ResolvedConfig } from '../src/config.js'
import { Backend, graphPreview, openInstance } from '../src/host/backend.js'
import { request } from '../src/host/http.js'
import { createTranslator } from '../src/i18n.js'
import { Runner } from '../src/run.js'
import { AM, UI, readJson, vocab } from './helpers.js'

const uri = (v: string) => ({ type: 'uri' as const, value: AM + v })
interface Seen { sparql: string; limit?: number }
function setup(o: { reply?: (q: string) => { columns: string[]; rows: Row[]; truncated?: boolean }; store?: QueryStore; fail?: unknown; lang?: 'fr' | 'en' } = {}) {
  const cfg = readConfig({ contract_version: '0.3.0', providers: { vocabulary: 'v', executor: 'x' }, languages: { ui: 'fr', labels: o.lang ?? 'fr' }, library: { enabled: true, editable: true } }).config as ResolvedConfig
  assert.ok(cfg)
  const seen: Seen[] = []
  const events: { type: string; d: any }[] = []
  const executor = { run: async (sparql: string, opt: { limit?: number }) => {
    seen.push({ sparql, limit: opt?.limit })
    if (o.fail) throw o.fail
    return { truncated: false, ...(o.reply?.(sparql) ?? { columns: [], rows: [] }) }
  } } as never
  const runner = new Runner({ endpoints: null, executor, hosts: [], auth: null, policy: null } as unknown as ConstructorParameters<typeof Runner>[0])
  const b = new Backend({ cfg, vocab: vocab(o.lang ?? 'fr'), runner, provider: null, predefined: null, store: o.store ?? null, translator: null, t: createTranslator('fr'), emit: (type, d) => events.push({ type, d }) })
  const call = (m: string, p: string, body: object = {}) => { const [path, q] = p.split('?'); return b.handle(m, path, new URLSearchParams(q), body) as Promise<any> }
  return { b, call, seen, events }
}

describe('Backend', () => {
  test('sentences: same tree, same SPARQL as the shared fixtures', async () => {
    const by = { fr: setup({ lang: 'fr' }), en: setup({ lang: 'en' }) }
    let n = 0
    for (const c of readJson('fixtures/free-sentences.automaint.json').cases) {
      const r = await by[c.lang as 'fr' | 'en'].call('POST', '/query/search/parse', { text: c.text })
      assert.equal(r.sparql, c.sparql, c.id)
      assert.deepEqual(r.guided_tree ?? null, c.tree_logic ?? null, c.id)
      assert.ok(r.notes.every((x: unknown) => typeof x === 'string'))
      n += 1
    }
    assert.ok(n >= 70)
  })
  test('guided trees: build and run give the SPARQL of the fixtures, then a graph with the relations of the tree', async () => {
    const { call, seen, events } = setup({ reply: () => ({ columns: ['m', 'b'], rows: [{ m: uri('m1'), b: uri('b1') }] }) })
    const cases = readJson('fixtures/guided-trees.automaint.json').cases
    for (const c of cases) assert.equal((await call('POST', '/query/build', { guided: c.tree })).sparql, c.sparql, c.id)
    const r = await call('POST', '/query/run', { guided: cases[0].tree, limit: 50 })
    assert.equal(r.sparql, toSparql(cases[0].tree, vocab('fr')))
    assert.equal(seen.length, 1)
    assert.deepEqual(events.filter((e) => /start|results/.test(e.type)).map((e) => e.type), ['qgi-run-start', 'qgi-results'])
    const g = graphPreview(['a', 'b'], [{ a: uri('x'), b: uri('y') }, { a: uri('x'), b: uri('y') }], [['a', 'b', AM + 'p']])
    assert.deepEqual([g.nodes.length, g.edges.length, g.edges[0].label], [2, 1, 'p'])
  })
  test('classes and relations offered: shape read by the screen', async () => {
    const { call } = setup()
    const { classes } = await call('GET', '/query/suggest')
    assert.ok(classes.length > 10 && classes.every((c: any) => c.iri && c.label && Array.isArray(c.parents)))
    const v = await call('GET', '/query/suggest?class=' + encodeURIComponent(AM + 'VehicleModel'))
    const made = v.outgoing.find((e: any) => e.iri === AM + 'madeBy')
    assert.equal(made.direction, 'out')
    assert.ok(made.targets.some((x: any) => x.iri === AM + 'Brand'))
    assert.ok(v.data_properties.every((d: any) => d.filter_kinds.length > 0))
  })
  test('object card: relayed to the source without run events, remote error text kept out', async () => {
    const V = AM + 'veh_1'
    const ok = setup({ reply: (q) => (/isLiteral\(\?v\)/.test(q) ? { columns: ['p', 'v'], rows: [{ p: { type: 'uri', value: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type' }, v: uri('Vehicle') }, { p: uri('vin'), v: { type: 'literal', value: 'VF1' } }] } : { columns: [], rows: [] }) })
    const c = await ok.call('POST', '/query/object', { iri: V })
    assert.deepEqual([c.found, c.types[0].label, c.attributes[0].values[0].value], [true, 'Véhicule', 'VF1'])
    assert.equal(ok.events.length, 0)
    await assert.rejects(ok.call('POST', '/query/object', { iri: 'http://x/> }' }), (e: any) => e.status === 422)
    const ko = setup({ fail: new Error('secret interne 10.0.0.4') })
    await assert.rejects(ko.call('POST', '/query/object', { iri: V }), (e: any) => !/10\.0\.0\.4/.test(e.message))
  })
  test('update forms are refused before the executor; remote error text never reaches the screen', async () => {
    const a = setup()
    await assert.rejects(a.call('POST', '/query/run', { sparql: 'DELETE WHERE { ?s ?p ?o }' }), (e: any) => e.status === 403 || e.status === 422)
    assert.equal(a.seen.length, 0)
    const f = setup({ fail: Object.assign(new Error('Bearer secret-123'), { code: 'unreachable' }) })
    await assert.rejects(f.call('POST', '/query/run', { sparql: 'SELECT * WHERE { ?s ?p ?o }' }), (e: any) => !/secret/.test(e.message) && e.status === 502)
    const live = await f.call('POST', '/query/search/live', { text: 'modèles fabriqués par Renault' })
    assert.equal(live.run_error.status, 502)
    assert.ok(!JSON.stringify([live, f.events]).includes('secret'))
  })
  test('a full page of live results is counted', async () => {
    const { call } = setup({ reply: (q) => (q.includes('COUNT(*)') ? { columns: ['total'], rows: [{ total: { type: 'literal', value: '731' } }] } : { columns: ['x'], rows: [...Array(200)].map((_, i) => ({ x: uri('x' + i) })), truncated: true }) })
    const r = await call('POST', '/query/search/live', { text: 'modèles fabriqués par Renault' })
    assert.deepEqual([r.result.rows.length, r.result.total, r.result.truncated], [200, 731, true])
  })
  test('library: listed, saved with an event, removed only when known', async () => {
    const items: any[] = []
    const store = { list: async () => items, save: async (q: any) => { items.push({ ...q, id: 'q1' }); return { ...q, id: 'q1' } }, remove: async () => { items.length = 0 } } as unknown as QueryStore
    const { call, events } = setup({ store })
    const tree = readJson('fixtures/guided-trees.automaint.json').cases[0].tree
    assert.equal((await call('POST', '/queries/saved', { name: ' A ', guided: tree })).id, 'q1')
    assert.ok(events.some((e) => e.type === 'qgi-save'))
    await assert.rejects(call('DELETE', '/queries/saved/zz'))
    assert.deepEqual((await call('GET', '/queries/saved')).map((x: any) => x.name), ['A'])
    await call('DELETE', '/queries/saved/q1')
    assert.equal(items.length, 0)
  })
  test('instances are separate; any other address is refused without a network call', async () => {
    const { b } = setup()
    const close = openInstance('p1', b)
    assert.equal((await request('/api/projects/p1/query/suggest')).ok, true)
    for (const u of ['/api/projects/p2/query/suggest', '/api/settings', 'https://example.invalid/x', '/api/projects/p1/../../x']) assert.equal((await request(u)).ok, false, u)
    close()
    assert.equal((await request('/api/projects/p1/query/suggest')).ok, false)
  })
})

test('studio: declared types follow the real entry, and both screens use the same package versions', () => {
  const front = join(UI, '..', '..', '..', 'frontend')
  const real = readFileSync(join(front, 'src', 'screens', 'queries', 'embed.tsx'), 'utf8')
  const decl = readFileSync(join(UI, 'src', 'studio.d.ts'), 'utf8')
  for (const name of ['pid', 'version', 'lang', 'modes', 'sources', 'defaultSource', 'prefixes', 'initialFree', 'translates', 'live', 'translate', 'library', 'onApi', 'onMode', 'onSource']) {
    assert.match(real, new RegExp(`\\b${name}\\??:`), name)
    assert.match(decl, new RegExp(`\\b${name}\\??:`), name)
  }
  const a = JSON.parse(readFileSync(join(front, 'package.json'), 'utf8'))
  const b = JSON.parse(readFileSync(join(UI, 'package.json'), 'utf8'))
  const mine = { ...b.dependencies, ...b.devDependencies }
  for (const [n, v] of Object.entries({ ...a.dependencies, ...a.devDependencies } as Record<string, string>)) {
    if (mine[n] && !/^(typescript|esbuild|@types\/)/.test(n)) assert.equal(v.replace(/^[\^~]/, ''), mine[n], n)
  }
})
