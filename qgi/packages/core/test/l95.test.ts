// L95 (D-L95-01, D-L95-02) : parité avec backend/tests/test_l95_recherche.py.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vocabulary, parse } from '../dist/index.js'
import { readJson } from './helpers.js'

const AM = 'https://w3id.org/ontoforge/automaint#'
const doc = readJson('fixtures/vocabulary.automaint.json')
const brands = (...ks: [string, string][]) => ({ items: ks.map(([k, l]) => ({ iri: AM + 'brand_' + k, labels: { en: l } })), total: ks.length, complete: true })
const voc = (): Vocabulary => new Vocabulary(doc, 'en').withIndividuals({ [AM + 'Brand']: brands(['renault', 'Renault'], ['toyota', 'Toyota']) })

test('D-L95-01 : deux valeurs connues = UN critère « est l\'un de » avec les deux, aucun OU', () => {
  const a = parse('Model made by renault or toyota', voc(), { lang: 'en', msgLang: 'en' })
  const g = a.tree_logic!.logic!.brand
  assert.equal(g.items.length, 1)
  assert.deepEqual(g.items[0].filter!.values, [AM + 'brand_renault', AM + 'brand_toyota'])
  assert.equal(g.items[0].filter!.as_values, false)
  assert.deepEqual(g.ops, [])
})

test('D-L95-01 : connues + texte = un OU de deux critères différents', () => {
  const a = parse('Model made by renault or toyota or zorglub', voc(), { lang: 'en', msgLang: 'en' })
  const g = a.tree_logic!.logic!.brand
  assert.deepEqual(g.ops, ['or'])
  assert.deepEqual(g.items.map((i: any) => i.filter.kind), ['in_values', 'text_contains'])
  assert.equal(g.items[0].filter!.values.length, 2)
})

test('D-L95-02 : « by » de « made by » porte le rôle de la relation', () => {
  const a = parse('Model made by renault or toyota', voc(), { lang: 'en', msgLang: 'en' })
  const by = a.tokens.find((t: any) => t.text === 'by')!
  assert.equal(by.role, 'relation')
  assert.equal(by.iri, AM + 'madeBy')
  const fr = parse('quels modèles sont fabriqués par renault', voc(), { lang: 'fr', msgLang: 'fr' })
  assert.equal(fr.tokens.find((t: any) => t.text === 'par')!.role, 'relation')
  assert.equal(fr.tokens.find((t: any) => t.text === 'sont')!.role, 'stop')
})
