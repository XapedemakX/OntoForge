// Validation par les schémas des contrats (point d'entrée @qgi/core/schema) : exemples et fixtures acceptés, documents dangereux
// refusés (listes reprises de backend/tests/test_l71_predefined_queries.py), chargement strict des requêtes prédéfinies, et
// accord avec jsonschema (Python) sur des documents modifiés quand la référence est disponible.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, describe, test } from 'node:test'
import { loadPredefined, validate, validateConfig, validateEvent, validateVocabulary, type SchemaKind } from '../dist/schema.js'
import { QGI, python, readJson, stopPython, vocab } from './helpers.js'

after(stopPython)

const V = '0.2.0'

describe('exemples et fixtures conformes', () => {
  for (const f of readdirSync(join(QGI, 'contracts', 'examples')).filter((x) => !x.endsWith('.yaml'))) {   // L75 : le YAML d'instance (L74) est lu par l'hôte, pas un document de contrat
    test(f, () => {
      const doc = readJson(`contracts/examples/${f}`)
      if (f.startsWith('config.')) assert.deepEqual(validateConfig(doc), [])
      else if (f.startsWith('predefined')) assert.deepEqual(validate('predefined-queries', doc), [])
      else if (f.startsWith('events')) {
        const evs = Array.isArray(doc) ? doc : Object.values(doc).flat()
        for (const ev of evs as unknown[]) assert.deepEqual(validateEvent(ev), [])
      }
    })
  }
  test('vocabulaire automaint', () => assert.deepEqual(validateVocabulary(readJson('fixtures/vocabulary.automaint.json')), []))
  test('chargement strict de l’exemple de requêtes prédéfinies', () => {
    const r = loadPredefined(readJson('contracts/examples/predefined-queries.example.json'), { vocab, endpoints: new Set(['project-store']) })
    assert.deepEqual(r.errors, [])
    assert.equal(r.document?.queries.length, 4)
  })
})

const q = (kw: Record<string, unknown> = {}) => ({ contract_version: V, queries: [{ id: 'q1', labels: { fr: 'Q' }, sparql: 'SELECT ?s WHERE { ?s ?p ?o }', ...kw }] })
const BAD_PREDEFINED: unknown[] = [
  q({ tree: { root: { var: 's' } } }), q({ read_only: false }), q({ id: 'Bad Id' }), q({ labels: {} }),
  q({ parameters: [{ name: 'c', type: 'choice', labels: { fr: 'C' } }] }),
  q({ parameters: [{ name: 'v', type: 'vocabulary_value', labels: { fr: 'V' } }] }),
  q({ parameters: [{ name: '?x', type: 'text', labels: { fr: 'X' } }] }),
  q({ parameters: [{ name: 'n', type: 'number', labels: { fr: 'N' }, default: '12; DROP' }] }),
  q({ parameters: [{ name: 'd', type: 'date', labels: { fr: 'D' }, default: 'demain' }] }),
  q({ sparql: 'x'.repeat(20001) }),
  q({ parameters: Array.from({ length: 11 }, (_, i) => ({ name: `p${i}`, type: 'text', labels: { fr: 'P' } })) }),
  q({ unknown: 1 }),
  { contract_version: V, queries: Array.from({ length: 201 }, () => q().queries[0]) },
  { contract_version: V, queries: [{ id: 't', labels: { fr: 'T' }, tree: { root: { var: '?bad' } } }] },
]
const ep = (kw: Record<string, unknown> = {}) => {
  const e: Record<string, unknown> = { id: 'ep', labels: { fr: 'E' }, kind: 'sparql-http', url: 'https://sparql.example.org/q', ...kw }
  if (e.url === null) delete e.url
  return { contract_version: V, endpoints: [e] }
}
const BAD_CONFIG: unknown[] = [
  ep({ headers: { Authorization: 'Bearer x' } }), ep({ headers: { cookie: 's=1' } }), ep({ headers: { 'X-Api-Key': 'k' } }),
  ep({ headers: { Accept: 'a\r\nX-Injected: 1' } }), ep({ url: 'https://user:pass@sparql.example.org/q' }),
  ep({ url: 'http://localhost:7200/repositories/x' }), ep({ url: 'http://127.0.0.1/q' }), ep({ url: 'http://10.0.0.5/q' }),
  ep({ url: 'http://192.168.1.2/q' }), ep({ url: 'http://172.16.0.1/q' }), ep({ url: 'http://169.254.169.254/latest/meta-data/' }),
  ep({ url: 'http://metadata.google.internal/' }), ep({ url: 'http://[::1]/q' }), ep({ url: 'javascript:alert(1)' }),
  ep({ url: 'file:///etc/passwd' }), ep({ read_only: false }), ep({ timeout_s: 10000 }), ep({ max_rows: 100000 }),
  ep({ password: 'x' }), ep({ auth_ref: 'Bearer abc.def' }), ep({ kind: 'sparql-http', url: null }),
  ep({ kind: 'host', url: 'https://sparql.example.org/q' }),
  { contract_version: V, endpoint_policy: { deny_private_networks: false } },
  { contract_version: V, endpoint_policy: { allowed_hosts: ['https://x.org/path'] } },
  { contract_version: V, predefined_queries: '../../etc/passwd' },
  { contract_version: V, predefined_queries: 'https://evil.example/q.json' },
  { contract_version: V, targets: ['cypher'] },
]

describe('documents refusés', () => {
  BAD_PREDEFINED.forEach((doc, i) => test(`requêtes prédéfinies bad-${i}`, () => {
    assert.notDeepEqual(validate('predefined-queries', doc), [])
    assert.equal(loadPredefined(doc).document, null)
  }))
  BAD_CONFIG.forEach((doc, i) => test(`configuration bad-${i}`, () => assert.notDeepEqual(validateConfig(doc), [])))
  test('fichier trop gros, JSON illisible, chemins des erreurs', () => {
    assert.match(loadPredefined('x'.repeat(256 * 1024 + 1)).errors[0].message, /octets/)
    assert.equal(loadPredefined('{').errors[0].message, 'JSON illisible')
    const errs = validate('predefined-queries', q({ id: 'Bad Id' }))
    assert.ok(errs.some((e) => e.path === '/queries/0/id' && e.keyword === 'pattern'))
  })
  test('profondeur bornée', () => {
    let c: any = { type: 'group', items: [] }
    for (let k = 0; k < 500; k++) c = { type: 'group', items: [c] }
    const errs = validate('query-tree', { contract_version: V, root: { var: 'x' }, logic: { x: c } })
    assert.equal(errs[0].keyword, 'depth')
  })
})

test('accord avec jsonschema (Python) sur des documents modifiés', async (t) => {
  const py = await python()
  if (!py) return t.skip('référence Python indisponible')
  const docs: [SchemaKind, unknown][] = [
    ...BAD_PREDEFINED.map((d) => ['predefined-queries', d] as [SchemaKind, unknown]),
    ...BAD_CONFIG.map((d) => ['config', d] as [SchemaKind, unknown]),
  ]
  const base = readJson('contracts/examples/predefined-queries.example.json')
  const muts = [(d: any) => { d.queries[0].tree.limit = 0 }, (d: any) => { d.queries[0].tree.extra = 1 },
    (d: any) => { d.queries[1].tree.filters[0].kind = 'nope' }, (d: any) => { d.queries[1].tree.root.var = 'a b' },
    (d: any) => { d.queries[2].parameters[0].binds = ['nope'] }, (d: any) => { d.queries[3].parameters[0].default = '2025-1-1' },
    (d: any) => { d.queries[0].tree.logic = { brand: { type: 'related', path: [] } } },
    (d: any) => { d.queries[0].tree.logic = { brand: { type: 'filter' } } },
    (d: any) => { d.queries[0].tags = ['a', 'a'] }, (d: any) => { d.queries[0].labels = { 'fr-FR-x-toolongtag': 'x' } }]
  for (const m of muts) {
    const d = JSON.parse(JSON.stringify(base))
    m(d)
    docs.push(['predefined-queries', d])
  }
  for (const f of readdirSync(join(QGI, 'contracts', 'examples')).filter((x) => x.startsWith('config.'))) docs.push(['config', readJson(`contracts/examples/${f}`)])
  docs.push(['vocabulary', readJson('fixtures/vocabulary.automaint.json')])
  for (const [kind, doc] of docs) {
    const p = await py.call({ op: 'schema', kind, doc })
    assert.equal(validate(kind, doc).length === 0, p.valid, `${kind} ${JSON.stringify(doc).slice(0, 200)}`)
  }
})
