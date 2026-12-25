// L100 : fiche d'un objet ; mêmes requêtes et même lecture que la référence Python (backend/ontoforge/queries/objects.py).
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { QgiError, Vocabulary, objectCard, objectPage, type Row, type Term } from '../dist/index.js'
import { VOCAB_DOC, canon, python, stopPython } from './helpers.js'

after(stopPython)
const AM = 'https://w3id.org/ontoforge/automaint#', RDFS = 'http://www.w3.org/2000/01/rdf-schema#', RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#'
const XSD = 'http://www.w3.org/2001/XMLSchema#', VEH = AM + 'veh_1'
const u = (value: string): Term => ({ type: 'uri', value })
const l = (value: string, lang?: string, datatype?: string): Term => ({ type: 'literal', value, ...(lang ? { 'xml:lang': lang } : {}), ...(datatype ? { datatype } : {}) }) as Term
type Reply = { rows: Row[]; truncated?: boolean } | null

const FACTS: Row[] = [
  { p: u(RDF + 'type'), v: u(AM + 'Vehicle') }, { p: u(RDF + 'type'), v: u('http://www.w3.org/2002/07/owl#NamedIndividual') }, { p: u(RDF + 'type'), v: u('http://x/Autre') },
  { p: u(RDFS + 'label'), v: l('Clio \u202e<b>', 'fr') }, { p: u(RDFS + 'label'), v: l('Clio', 'en') }, { p: u(RDFS + 'comment'), v: l('a\u2028b\r\n c \x00d ') },
  { p: u(AM + 'vin'), v: l('X'.repeat(4500)) }, { p: u('http://x/note'), v: l('12', undefined, XSD + 'integer') }, { p: u('pas une iri'), v: l('x') }, { p: u(AM + 'vin'), v: l('  ') },
]
const COUNTS: Row[] = [
  { d: l('out'), p: u(AM + 'hasRepairOrder'), b: l('false'), n: l('9') }, { d: l('in'), p: u(AM + 'concerns'), b: l('false'), n: l('12') },
  { d: l('out'), p: u('http://x/lien'), b: l('true'), n: l('2') }, { d: l('in'), p: u('http://x/lien'), b: l('0'), n: l('1') }, { d: l('ailleurs'), p: u(AM + 'concerns'), n: l('1') }, { d: l('in'), p: u(AM + 'covers'), n: l('-1') },
]
const RECOUNT: Row[] = [{ k: l('0'), n: l('3') }, { k: l('7'), n: l('3') }]
const ITEMS: Row[] = [{ k: l('0'), x: u(AM + 'ro_1') }, { k: l('0'), x: u(AM + 'ro_2') }, { k: l('1'), x: u(AM + 'ro_3') }, { k: l('99'), x: u(AM + 'ro_4') }, { k: l('1'), x: u('javascript:<x>') }]
const NAMES: Row[] = [{ s: u(AM + 'ro_1'), p: u(RDFS + 'label'), v: l('Ordre 1') }, { s: u(AM + 'ro_1'), p: u(RDF + 'type'), v: u(AM + 'RepairOrder') }, { s: u(AM + 'ro_2'), p: u(RDFS + 'label'), v: l('Order 2', 'en') }]
const FULL: Reply[] = [{ rows: FACTS }, { rows: COUNTS }, { rows: RECOUNT }, { rows: ITEMS }, { rows: NAMES }]

const player = (script: Reply[]) => {
  const queries: [string, number][] = []
  return { queries, run: async (q: string, limit: number) => {
    const r = script[queries.length]
    queries.push([q, limit])
    if (!r) throw new QgiError('timeout', 'source')
    return { rows: r.rows, truncated: r.truncated ?? false }
  } }
}

test('card: attributes, links counted once when recorded in both directions, hostile text cleaned', async () => {
  const p = player(FULL)
  const c = await objectCard(new Vocabulary(VOCAB_DOC, 'fr'), VEH, p.run, () => 'non')
  assert.equal(p.queries.length, 5)
  assert.equal(c.label, 'Clio <b>')
  assert.deepEqual(c.types.map((t) => t.known), [true, false])
  const of = (d: string, i: string) => c.links.find((g) => g.direction === d && g.iri === i)!
  assert.equal(of('out', AM + 'hasRepairOrder').count, 9)
  assert.equal(of('in', AM + 'concerns').count, 3)
  assert.deepEqual(of('out', AM + 'hasRepairOrder').items.map((i) => i.label), ['Ordre 1', 'Order 2'])
  assert.equal(c.attributes.find((a) => a.iri === AM + 'vin')!.values[0].value.length, 2000)
})

test('links that fail keep the attributes; a cancelled call is rethrown', async () => {
  const c = await objectCard(new Vocabulary(VOCAB_DOC, 'fr'), VEH, player([FULL[0], null]).run, () => 'délai')
  assert.deepEqual([c.links_error, c.links.length, c.found], ['délai', 0, true])
  await assert.rejects(objectCard(new Vocabulary(VOCAB_DOC, 'fr'), VEH, player([FULL[0], null]).run, (e) => { throw e }), QgiError)
})

test('an unsafe IRI is refused before any query', async () => {
  const p = player([])
  for (const bad of ['', 'x', 'http://x/> } DROP ALL #', 'http://x/a b', 'http://x/\u202e', 'http://x/' + 'a'.repeat(600)]) {
    await assert.rejects(objectCard(new Vocabulary(VOCAB_DOC, 'fr'), bad, p.run, String), QgiError)
    await assert.rejects(objectPage(new Vocabulary(VOCAB_DOC, 'fr'), VEH, bad, 'out', 0, p.run), QgiError)
  }
  assert.equal(p.queries.length, 0)
})

test('same queries and same reading as the Python reference', async (t) => {
  const py = await python()
  if (!py) return t.skip('Python absent')
  const many: Row[] = Array.from({ length: 31 }, (_, i) => ({ x: u(`${AM}ro_${i}`) }))
  const cards: Reply[][] = [FULL, [{ rows: [] }, { rows: [] }], [{ rows: FACTS, truncated: true }, null], [{ rows: FACTS }, { rows: [COUNTS[1]] }, { rows: ITEMS }, { rows: [] }]]
  for (const lang of ['fr', 'en']) {
    const v = new Vocabulary(VOCAB_DOC, lang)
    for (const responses of cards) {
      const p = player(responses)
      const out = await objectCard(v, VEH, p.run, () => 'échec')
      assert.equal(canon({ queries: p.queries, out }), canon(await py.call({ op: 'object', lang, iri: VEH, responses })))
    }
    for (const page of [{ property: AM + 'concerns', direction: 'in' as const, offset: 0 }, { property: AM + 'hasRepairOrder', direction: 'out' as const, offset: 30 }]) {
      const responses: Reply[] = [{ rows: page.offset ? many.slice(0, 4) : many }, { rows: NAMES }]
      const p = player(responses)
      const out = await objectPage(v, VEH, page.property, page.direction, page.offset, p.run)
      assert.equal(out.next, page.offset ? null : 30)
      assert.equal(canon({ queries: p.queries, out }), canon(await py.call({ op: 'object', lang, iri: VEH, responses, page })))
    }
  }
})
