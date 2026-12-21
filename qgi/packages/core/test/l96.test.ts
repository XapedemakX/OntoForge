// L96 (réponses de Jerem du 21/12) : parité avec backend/tests/test_l96_negation.py ; le comparateur couvre le reste.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vocabulary, parse } from '../dist/index.js'
import { readJson } from './helpers.js'

const AM = 'https://w3id.org/ontoforge/automaint#'
const doc = readJson('fixtures/vocabulary.automaint.json')
const items = ['Renault', 'Toyota', 'Engine'].map((l) => ({ iri: AM + 'brand_' + l.toLowerCase(), labels: { en: l } }))
const voc = (): Vocabulary => new Vocabulary(doc, 'en').withIndividuals({ [AM + 'Brand']: { items, total: items.length, complete: true } })
const run = (text: string) => parse(text, voc(), { lang: 'en', msgLang: 'en' })

test('négation : un lien nié avec ses valeurs, jamais une erreur ni une phrase positive', () => {
  for (const text of ['Model without made by renault', 'Model not made by renault', 'Model made by not renault', 'modèles pas fabriqués par renault']) {
    const a = run(text)
    assert.deepEqual(a.unmatched, [], text)
    const c = a.tree!.logic!.vehicleModel.items[0]
    assert.equal(c.type, 'related')
    assert.equal(c.negate, true)
    assert.deepEqual(c.where!.items[0].filter!.values, [AM + 'brand_renault'])
    assert.match(a.sparql!, /NOT EXISTS/)
  }
})

test('négation non appliquée : toujours signalée', () => {
  const a = run('Model made by renault not toyota')
  assert.ok(a.unmatched.includes('not') && a.widened)
})

test('D-L86-01 B : « made by engine » lit la marque, la relation attend une marque', () => {
  assert.match(run('Model made by engine').sparql!, /am:brand_engine/)
  assert.match(run('Vehicle has engine').sparql!, /am:Engine/)
})

test('D-L95-02 : « part of » entier est la relation du graphe', () => {
  const [, part, of] = run('Part part of').tokens
  assert.deepEqual([part.role, of.role, part.iri, of.iri], ['relation', 'relation', AM + 'partOf', AM + 'partOf'])
})
