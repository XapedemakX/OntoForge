// Initialisation depuis un endpoint : source simulée par un petit magasin de réponses (aucun moteur SPARQL ici ; l'essai sur un vrai
// moteur est dans packages/qgi). On vérifie les règles : déclaré avant observé, échantillon jamais présenté comme une règle, pannes tolérées.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { INIT_QUERIES, QgiError, Vocabulary, createSetup, directUrl, introspect, openEndpoint, parse, prefixesFor, queryForm, readSetup, sparqlVocabulary, type Executor } from '../dist/index.js'
import { validateVocabulary } from '../dist/schema.js'

const E = 'https://ex.org/fleet#'
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#'
const OWL = 'http://www.w3.org/2002/07/owl#'
const XSD = 'http://www.w3.org/2001/XMLSchema#'
const u = (value: string) => ({ type: 'uri', value })
const l = (value: string, lang?: string) => ({ type: 'literal', value, ...(lang ? { 'xml:lang': lang } : {}) })
const n = (x: number) => ({ type: 'literal', value: String(x) })
type R = Record<string, any>[]

interface Fake { declared?: boolean; car?: number; fail?: (q: string) => QgiError | null; ask?: boolean; named?: boolean; label?: string; badIri?: boolean; page?: number }
function source(f: Fake = {}): Executor & { log: string[] } {
  const log: string[] = []
  const car = f.car ?? 3
  const rows = (q: string): R => {
    if (q.includes('VALUES ?t { owl:Class')) return f.declared ? [{ c: u(E + 'Car') }, { c: u(E + 'Brand') }, { c: u(E + 'Truck') }, { c: u(OWL + 'Thing') }] : []
    if (q.includes('GROUP BY ?c')) return [{ c: u(E + 'Car'), n: n(car) }, { c: u(E + 'Brand'), n: n(2) }, { c: u(OWL + 'Class'), n: n(9) }, ...(f.badIri ? [{ c: u('https://ex.org/a> } DROP ALL #'), n: n(1) }] : [])]
    if (q.includes('SELECT DISTINCT ?c WHERE { ?s a ?c')) return [{ c: u(E + 'Car') }, { c: u(E + 'Brand') }]
    if (q.includes('rdfs:subClassOf ?x')) return f.declared ? [{ c: u(E + 'Truck'), x: u(E + 'Car') }] : []
    if (q.includes('SELECT DISTINCT ?p ?t')) return f.declared ? [{ p: u(E + 'madeBy'), t: u(OWL + 'ObjectProperty') }, { p: u(E + 'fuel'), t: u(OWL + 'DatatypeProperty') }] : []
    if (q.includes('rdfs:subPropertyOf owl:inverseOf')) return f.declared ? [{ p: u(E + 'madeBy'), l: u(RDFS + 'domain'), x: u(E + 'Car') }, { p: u(E + 'madeBy'), l: u(RDFS + 'range'), x: u(E + 'Brand') }] : []
    if (q.includes(`a <${E}Car> } LIMIT`)) return [{ p: u(E + 'madeBy'), k: u('urn:qgi:iri'), tc: u(E + 'Brand'), n: n(3) }, { p: u(E + 'fuel'), k: u(XSD + 'string'), n: n(3) }, { p: u(E + 'power'), k: u(XSD + 'integer'), n: n(3) }]
    if (q.includes('VALUES ?s {')) return f.declared ? [{ s: u(E + 'Car'), p: u(RDFS + 'label'), l: l(f.label ?? 'voiture', 'fr') }, { s: u(E + 'madeBy'), p: u(RDFS + 'label'), l: l('fabriqué par', 'fr') }, { s: u(E + 'Brand'), p: u(RDFS + 'label'), l: l('marque', 'fr') }] : []
    if (q.includes(`<${E}fuel> ?v`)) return [{ v: l('diesel') }, { v: l('essence') }]
    if (q.includes(`?s a <${E}Brand> . FILTER`)) return [{ s: u(E + 'renault'), p: u(RDFS + 'label'), l: l('Renault') }, { s: u(E + 'toyota'), p: u(RDFS + 'label'), l: l('Toyota') }]
    return []
  }
  return {
    log, kind: 'sparql',
    async run(q, o = {}) {
      queryForm(q) // toute requête de l'initialisation passe le contrôle de lecture seule
      log.push(q)
      const e = f.fail?.(q)
      if (e) throw e
      const base = { columns: [], graph: null, elapsed_ms: 1, endpoint: 'x' }
      if (q.startsWith('ASK')) return { ...base, form: 'ASK' as const, rows: [], truncated: false, boolean: q.includes('GRAPH') ? f.named === true : f.ask !== false }
      let all = rows(q)
      const off = /OFFSET (\d+)/.exec(q)
      if (off) all = all.slice(Number(off[1]), f.page ? Number(off[1]) + f.page : undefined)
      const lim = o.limit ?? 5000
      return { ...base, form: 'SELECT' as const, rows: all.slice(0, lim), truncated: all.length > lim, boolean: null }
    },
  }
}

test('schéma déclaré : domaines, libellés, sous-classes, listes de valeurs ; document valide et phrase comprise', async () => {
  const { vocabulary: d, report } = await introspect(source({ declared: true }))
  assert.deepEqual(validateVocabulary(d), [])
  assert.deepEqual([report.classes, report.relations, report.attributes, report.instances], [3, 1, 2, 5])
  const v = new Vocabulary(d as any)
  assert.deepEqual(v.effective(E + 'madeBy', 'domain').all_of, [E + 'Car'])
  assert.equal(v.applies(E + 'madeBy', E + 'Truck'), true)
  const a = parse('voitures fabriquées par renault ou toyota', v, { lang: 'fr' })
  assert.match(a.sparql!, /fleet:renault, fleet:toyota/)
  assert.deepEqual(a.unmatched, [])
})

test('aucun schéma : tout vient des données ; lecture complète = règle, échantillon = simple piste', async () => {
  const full = await introspect(source())
  assert.equal(full.report.exhaustive, true)
  assert.ok(full.report.warnings.some((w) => w.code === 'no-declared-schema'))
  const v1 = new Vocabulary(full.vocabulary as any)
  assert.equal(v1.applies(E + 'madeBy', E + 'Brand'), false)
  const part = await introspect(source({ car: 100000 }))
  assert.equal(part.report.exhaustive, false)
  assert.ok(part.report.warnings.some((w) => w.code === 'usage-partial'))
  const v2 = new Vocabulary(part.vocabulary as any)
  assert.equal(v2.applies(E + 'madeBy', E + 'Brand'), null, 'jamais déclaré impossible à cause d’un échantillon')
  assert.deepEqual(v2.navigation.get(E + 'Car')!.outgoing.map((e) => [e.property, e.targets]), [[E + 'madeBy', [E + 'Brand']]])
  assert.equal(v2.attributes.get(E + 'power')!.value_kind, 'number')
  assert.deepEqual(validateVocabulary(part.vocabulary), [])
})

test('une étape en panne n’arrête pas l’initialisation ; la connexion, si', async () => {
  const slow = source({ declared: true, fail: (q) => (/GROUP BY/.test(q) ? new QgiError('timeout', 't') : null) })
  const { report } = await introspect(slow)
  assert.equal(report.instances, null)
  assert.equal(report.exhaustive, false)
  assert.deepEqual([...new Set(report.warnings.map((w) => w.code))].filter((c) => ['step-failed', 'counts-missing'].includes(c)).sort(), ['counts-missing', 'step-failed'])
  await assert.rejects(introspect(source({ fail: () => new QgiError('unreachable', 'x') })), (e: QgiError) => e.code === 'unreachable')
})

test('source vide ou en graphes nommés : cause claire', async () => {
  await assert.rejects(introspect(source({ ask: false })), /vide/)
  await assert.rejects(introspect(source({ ask: false, named: true })), /graphes nommés/)
})

test('réponses hostiles : IRI qui sortirait de la requête ignorée, libellé nettoyé et borné', async () => {
  const s = source({ declared: true, badIri: true, label: 'a\u202e\u0000<img src=x>' + 'x'.repeat(900) })
  const { vocabulary: d } = await introspect(s)
  assert.ok(s.log.every((q) => !q.includes('DROP')))
  const label = d.classes.find((c) => c.iri === E + 'Car')!.labels.fr
  assert.ok(label.length <= 200 && !/[\u202e\u0000]/.test(label))
})

test('source qui plafonne ses pages en silence : tout est lu', async () => {
  const { report } = await introspect(source({ declared: true, page: 1 }))
  assert.equal(report.classes, 3)
})

test('budget de temps et annulation', async () => {
  let t = 0
  const { report } = await introspect(source({ declared: true }), { budgetMs: 1000, now: () => (t += 300) })
  assert.ok(report.warnings.some((w) => w.code === 'time-budget'))
  const c = new AbortController()
  await assert.rejects(introspect(source(), { signal: c.signal, onProgress: (p) => { if (p.step === 'classes') c.abort(new Error('stop')) } }), /stop/)
})

test('toutes les requêtes fixes sont en lecture seule', () => {
  for (const q of [INIT_QUERIES.connect, INIT_QUERIES.namedGraphs, INIT_QUERIES.declaredClasses(5), INIT_QUERIES.usedClasses(5), INIT_QUERIES.parents(5), INIT_QUERIES.links(5), INIT_QUERIES.unions(5), INIT_QUERIES.expressions(5)]) assert.ok(queryForm(q))
})

test('adresse directe : chemins, adresses locales, https exigé pour un en-tête', () => {
  assert.equal(directUrl({ url: '/sparql', pageUrl: 'https://app.example.org/x' }), 'https://app.example.org/sparql')
  assert.equal(directUrl({ url: 'http://localhost:3030/ds', pageUrl: 'http://localhost:5173/' }), 'http://localhost:3030/ds')
  assert.throws(() => directUrl({ url: 'http://localhost:3030/ds', pageUrl: 'https://app.example.org/' }), /locale/)
  assert.equal(directUrl({ url: 'http://127.0.0.1:3030/ds', allowLocal: true }), 'http://127.0.0.1:3030/ds')
  for (const url of ['//evil.example/x', 'https://u:p@h.example/', 'javascript:alert(1)', 'ftp://h.example/', '', '/x\n']) assert.throws(() => directUrl({ url }))
  assert.throws(() => openEndpoint({ url: 'http://db.example.org/sparql', headers: () => ({ Authorization: 'x' }) }), /https/)
})

test('en-têtes demandés à chaque appel, jamais envoyés à une redirection', async () => {
  let calls = 0
  const seen: any[] = []
  const ex = openEndpoint({
    url: 'https://db.example.org/sparql', headers: () => ({ Authorization: 'Bearer ' + ++calls }),
    fetch: async (url, init) => { seen.push([url, init.headers.Authorization]); return { status: seen.length < 3 ? 200 : 302, headers: { get: (k: string) => (k === 'location' ? 'https://other.example.org/' : null) }, text: async () => '{"head":{},"boolean":true}' } as any },
  })
  await ex.run('ASK {}')
  await ex.run('ASK {}')
  assert.deepEqual(seen.map((x) => x[1]), ['Bearer 1', 'Bearer 2'])
  await assert.rejects(ex.run('ASK {}'), /Redirection/)
  assert.equal(seen.length, 3)
})

test('initialisation enregistrée : aller-retour JSON, version vérifiée, aucune adresse dedans', async () => {
  const s = await createSetup(source({ declared: true }), { lang: 'fr', date: '2026-12-22T00:00:00Z' })
  assert.deepEqual(readSetup(JSON.parse(JSON.stringify(s))).config.languages, { ui: 'fr', labels: 'fr' })
  assert.throws(() => readSetup({ ...s, qgi_setup: 99 }), /qgi init/)
  for (const x of [null, 3, {}, []]) assert.throws(() => readSetup(x))
})

test('fournisseur : classe inconnue refusée, motif sans métacaractère, préfixes uniques', async () => {
  const s = source({ declared: true })
  const { vocabulary: d } = await introspect(s)
  const p = sparqlVocabulary(s, d)
  await assert.rejects(p.individuals({ classIri: 'https://x/> } DROP', q: 'a' }))
  s.log.length = 0
  await p.values({ classIri: E + 'Car', propertyIri: E + 'fuel', q: '"} .*DROP' })
  assert.equal(s.log.length, 1)
  assert.ok(!s.log[0].includes('.*'))
  assert.deepEqual(prefixesFor(['http://a.org/fleet#x', 'http://b.org/fleet#y', 'http://a.org/fleet#z']), { fleet: 'http://a.org/fleet#', fleet2: 'http://b.org/fleet#' })
})
