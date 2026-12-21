// L97 : autocomplétion classée selon les classes déjà écrites (même règle que qgi/packages/core/src/complete.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { currentWord, rank, vocabContext } from '../src/lib/vocabComplete.ts'

const I = [
  { kind: 'class', iri: 'x:Part', label: 'Part', terms: ['Part', 'Pièce'], up: [] },
  { kind: 'class', iri: 'x:Vehicle', label: 'Vehicle', terms: ['Vehicle'], up: [] },
  { kind: 'class', iri: 'x:Truck', label: 'Truck', terms: ['Truck'], up: ['x:Vehicle'] },
  { kind: 'class', iri: 'x:Brand', label: 'Brand', terms: ['Brand'], up: [] },
  { kind: 'relation', iri: 'x:partOf', label: 'part of', terms: ['part of'], dom: [['x:Part']], rng: [['x:Part']] },
  { kind: 'relation', iri: 'x:madeBy', label: 'made by', terms: ['made by'], dom: [['x:Vehicle']], rng: [['x:Brand']] },
  { kind: 'attribute', iri: 'x:payload', label: 'payload', terms: ['payload'], dom: [['x:Truck']] },
  { kind: 'attribute', iri: 'x:note', label: 'partial note', terms: ['partial note'] },
  { kind: 'value', iri: 'x:bravo', label: 'Bravo', terms: ['Bravo'], of: ['x:Brand'] },
]
const top = text => { const w = currentWord(text, text.length); return rank(I, w.word, 8, 1, vocabContext(I, text.slice(0, w.start))).map(s => s.item.label) }

test('relation de la classe écrite en tête, relation étrangère en dernier', () => {
  assert.equal(top('part')[0], 'Part')
  assert.equal(top('Pièces part')[0], 'part of')
  assert.deepEqual(top('Vehicle part'), ['Part', 'partial note', 'part of'])
})
test('héritage : la sous-classe reçoit les relations de sa mère ; attribut de sous-classe possible, pas exclu', () => {
  assert.equal(top('Truck mad')[0], 'made by')
  assert.equal(top('Truck pay')[0], 'payload')
  assert.deepEqual(top('Vehicle pay'), ['payload'])
})
test('après une relation, la classe attendue et ses individus', () => {
  assert.deepEqual(top('Vehicle made by bra'), ['Brand', 'Bravo'])
})
