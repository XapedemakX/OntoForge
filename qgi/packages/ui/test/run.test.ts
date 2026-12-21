// Exécution : lecture seule contrôlée avant tout appel, choix de l'exécuteur (adaptateur ou registre d'endpoints du cœur),
// résultats normalisés, erreurs à code stable.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { QgiError, type Executor, type FetchLike } from '@qgi/core'
import { Runner, normalizeResult, toRunError } from '../src/run.js'

function recorder(result: unknown = { columns: ['x'], rows: [{ x: { type: 'literal', value: '1' } }], truncated: false }) {
  const calls: { q: string; opts: any }[] = []
  const ex: Executor = { kind: 'sparql', run: async (q, opts) => { calls.push({ q, opts }); return result as never } }
  return { ex, calls }
}

const UPDATES = [
  'DELETE WHERE { ?s ?p ?o }', 'INSERT DATA { <a:b> <a:c> <a:d> }', 'PREFIX x: <a:> CLEAR ALL', '# c\nDROP GRAPH <g>',
  'SELECT * WHERE { ?s ?p ?o } ; LOAD <http://example.org/x>',
]

test('updates are refused before any call (adapter path and endpoint path)', async () => {
  const a = recorder()
  const r1 = new Runner({ endpoints: null, executor: a.ex, hosts: {} })
  const b = recorder()
  const r2 = new Runner({ endpoints: { endpoints: [{ id: 'p', labels: { fr: 'P' }, kind: 'host', provider: 'app' }] }, executor: null, hosts: { app: b.ex } })
  for (const q of UPDATES) {
    for (const r of [r1, r2]) await assert.rejects(r.run(q, { limit: 10, timeoutMs: 1000 }), (e: QgiError) => e.code === 'read-only', q)
  }
  assert.equal(a.calls.length, 0)
  assert.equal(b.calls.length, 0)
})

test('adapter path: the configured executor receives the bounds; the result is normalised', async () => {
  const a = recorder({ columns: ['x', 7, 'y'], rows: [{ x: { type: 'uri', value: 'a:b' }, y: { type: 'evil', value: 'z' } }, 'junk', { x: { type: 'literal', value: 'v', 'xml:lang': 'fr' } }], truncated: false, total: 2 })
  const r = new Runner({ endpoints: null, executor: a.ex, hosts: {} })
  assert.equal(r.ready, true)
  const out = await r.run('SELECT ?x ?y WHERE { ?x ?p ?y }', { limit: 1, timeoutMs: 3000 })
  assert.equal(a.calls[0].opts.limit, 1)
  assert.equal(a.calls[0].opts.timeoutMs, 3000)
  assert.deepEqual(out.columns, ['x', 'y'])
  assert.equal(out.rows.length, 1)
  assert.deepEqual(out.rows[0], { x: { type: 'uri', value: 'a:b' } })
  assert.equal(out.truncated, true)
  await assert.rejects(new Runner({ endpoints: null, executor: null, hosts: {} }).run('SELECT * WHERE {}', { limit: 1, timeoutMs: 1 }), (e: QgiError) => e.code === 'not-configured')
})

test('endpoint path: host endpoints go to the registered executor named by provider, default endpoint first', async () => {
  const a = recorder()
  const b = recorder()
  const r = new Runner({
    endpoints: { endpoints: [{ id: 'one', labels: { fr: 'Un', en: 'One' }, kind: 'host', provider: 'pa' }, { id: 'two', labels: { fr: 'Deux' }, kind: 'host', provider: 'pb' }], default_endpoint: 'two' },
    executor: null, hosts: { pa: a.ex, pb: b.ex },
  })
  assert.deepEqual(r.endpoints('en'), [{ id: 'one', label: 'One' }, { id: 'two', label: 'Deux' }])
  assert.equal(r.defaultEndpoint, 'two')
  await r.run('SELECT * WHERE { ?s ?p ?o }', { limit: 5, timeoutMs: 1000 })
  assert.equal(b.calls.length, 1)
  await r.run('SELECT * WHERE { ?s ?p ?o }', { endpointId: 'one', limit: 5, timeoutMs: 1000 })
  assert.equal(a.calls.length, 1)
  await assert.rejects(r.run('SELECT * WHERE {}', { endpointId: 'nope', limit: 1, timeoutMs: 1 }), (e: QgiError) => e.code === 'not-configured')
  const pq = await r.asExecutor('one').run('SELECT * WHERE { ?s ?p ?o }', {})
  assert.equal(a.calls.length, 2)
  assert.equal(pq.columns[0], 'x')
})

test('sparql-http endpoints: allow-list of the core, no call to a host outside it, internal addresses refused at load', async () => {
  const urls: string[] = []
  const fetch: FetchLike = async (url) => {
    urls.push(url)
    return new Response(JSON.stringify({ head: { vars: ['s'] }, results: { bindings: [{ s: { type: 'uri', value: 'https://example.org/a' } }] } }),
      { status: 200, headers: { 'content-type': 'application/sparql-results+json' } }) as never
  }
  const ok = new Runner({
    endpoints: { endpoints: [{ id: 'cat', labels: { fr: 'C' }, kind: 'sparql-http', url: 'https://sparql.example.org/q' }] },
    policy: { allowed_hosts: ['sparql.example.org'] }, executor: null, hosts: {}, fetch,
  })
  const out = await ok.run('SELECT ?s WHERE { ?s ?p ?o }', { limit: 10, timeoutMs: 2000 })
  assert.equal(out.rows.length, 1)
  assert.deepEqual(urls.map((u) => new URL(u).host), ['sparql.example.org'])
  const notAllowed = new Runner({ endpoints: { endpoints: [{ id: 'cat', labels: { fr: 'C' }, kind: 'sparql-http', url: 'https://evil.example.net/q' }] }, policy: { allowed_hosts: ['sparql.example.org'] }, executor: null, hosts: {}, fetch })
  assert.equal(notAllowed.registry, null)
  assert.ok(notAllowed.issues.length > 0)
  const internal = new Runner({ endpoints: { endpoints: [{ id: 'm', labels: { fr: 'M' }, kind: 'sparql-http', url: 'http://2852039166/latest' }] }, policy: { allowed_hosts: ['2852039166'] }, executor: null, hosts: {}, fetch })
  assert.equal(internal.registry, null)
  // SEC-L83-01 (0.4.0) : une liste blanche glissée dans la configuration est refusée, sans politique de l'hôte rien n'est appelé
  const fromConfig = new Runner({ endpoints: { endpoints: [{ id: 'cat', labels: { fr: 'C' }, kind: 'sparql-http', url: 'https://sparql.example.org/q' }], endpoint_policy: { allowed_hosts: ['sparql.example.org'] } }, policy: { allowed_hosts: ['sparql.example.org'] }, executor: null, hosts: {}, fetch })
  assert.equal(fromConfig.registry, null)
  assert.ok(fromConfig.issues.some((i) => i.path === '/endpoint_policy'))
  const noHostPolicy = new Runner({ endpoints: { endpoints: [{ id: 'cat', labels: { fr: 'C' }, kind: 'sparql-http', url: 'https://sparql.example.org/q' }] }, executor: null, hosts: {}, fetch })
  assert.equal(noHostPolicy.registry, null)
  assert.equal(urls.length, 1)
})

test('errors keep only a stable code (never the remote text)', () => {
  assert.equal(toRunError(Object.assign(new Error('x'), { name: 'AbortError' })), null)
  assert.deepEqual(toRunError(new QgiError('timeout', 'remote said: secret', 504)), { code: 'timeout', status: 504 })
  assert.deepEqual(toRunError(new QgiError('unknown-class', 'x')), { code: 'invalid-query', status: null })
  assert.deepEqual(toRunError({ code: 'rate-limited', status: 429, message: 'host text' }), { code: 'rate-limited', status: 429 })
  assert.deepEqual(toRunError(new Error('stack')), { code: 'internal', status: null })
  assert.deepEqual(toRunError('boom'), { code: 'internal', status: null })
  const n = normalizeResult({ columns: ['a'], rows: [{ a: { type: 'literal', value: 'x'.repeat(20000), datatype: 'd'.repeat(900) } }], boolean: 'yes' }, 10)
  assert.equal(n.rows[0].a.value.length, 10000)
  assert.equal(n.rows[0].a.datatype!.length, 500)
  assert.equal(n.boolean, null)
})
