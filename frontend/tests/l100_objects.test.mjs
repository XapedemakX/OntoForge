// L100 : fiche d'un objet (src/screens/queries/objects.ts) : parcours, valeurs, recherche guidée de départ, textes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { commonType, follow, guidedFrom, showValue, splitLangs, tail, MAX_TRAIL } from '../src/screens/queries/objects.ts'

const X = 'http://www.w3.org/2001/XMLSchema#'
const src = { endpoint: { kind: 'local' } }
const st = (iri, source = src) => ({ iri, label: iri, source })
const v = (value, datatype = null, lang = null) => ({ value, datatype, lang })

test('parcours : suivre, ne pas empiler deux fois le même objet, parcours borné, sources distinctes', () => {
  let t = follow([], st('a')); t = follow(t, st('a')); assert.equal(t.length, 1)
  t = follow(t, st('b')); t = follow(t, st('a')); assert.deepEqual(t.map(x => x.iri), ['a', 'b', 'a'])
  assert.equal(follow([st('a')], st('a', { config_endpoint: 'x' })).length, 2)
  for (let i = 0; i < 200; i++) t = follow(t, st('n' + i))
  assert.equal(t.length, MAX_TRAIL)
})

test('valeurs : dates et booléens lisibles, le reste inchangé', () => {
  assert.equal(showValue(v('2025-03-14', X + 'date'), 'fr', 'oui', 'non'), '14 mars 2025')
  assert.equal(showValue(v('2025-03-14T09:05:00Z', X + 'dateTime'), 'en', 'yes', 'no'), '14 March 2025, 09:05')
  assert.equal(showValue(v('2023-10-26T00:00:00', X + 'dateTime'), 'fr', 'oui', 'non'), '26 octobre 2023')
  assert.equal(showValue(v('2025-02-31', X + 'date'), 'fr', 'oui', 'non'), '2025-02-31')
  assert.equal(showValue(v('true', X + 'boolean'), 'fr', 'oui', 'non'), 'oui')
  assert.equal(showValue(v('2023', X + 'integer'), 'fr', 'oui', 'non'), '2023')
  assert.equal(showValue(v('2025-03-14'), 'fr', 'oui', 'non'), '2025-03-14')
})

test('langues : celle de l\'écran d\'abord, rien de perdu', () => {
  const vs = [v('Car', null, 'en'), v('Voiture', null, 'fr')]
  assert.deepEqual(splitLangs(vs, 'fr'), { main: [vs[1]], other: [vs[0]] })
  assert.deepEqual(splitLangs([vs[0]], 'fr'), { main: [vs[0]], other: [] })
})

test('type commun d\'une relation, nom local', () => {
  const T = { iri: 'T', label: 'Véhicule' }
  assert.equal(commonType([{ type: T }, { type: T }]), 'Véhicule')
  assert.equal(commonType([{ type: T }, { type: null }]), null)
  assert.equal(tail('http://x/a#b'), 'b'); assert.equal(tail('http://x/a/'), 'a')
})

test('recherche guidée : la classe connue et l\'objet ; rien hors de l\'ontologie', () => {
  const g = guidedFrom({ iri: 'http://x/veh', types: [{ iri: 'http://o/Zz', known: false }, { iri: 'http://o#Vehicle', known: true }] })
  assert.equal(g.root.var, 'vehicle'); assert.equal(g.root.class_iri, 'http://o#Vehicle'); assert.deepEqual(g.filters[0].values, ['http://x/veh'])
  assert.equal(guidedFrom({ iri: 'x', types: [{ iri: 'http://o/Zz', known: false }] }), null)
})

test('textes fr et en, aucun HTML injecté', () => {
  const read = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')
  const code = read('screens/queries/ObjectPanel.tsx') + read('screens/queries/Builder.tsx')
  const [fr, en] = ['fr', 'en'].map(l => JSON.parse(read(`i18n/${l}.json`)))
  const used = [...code.matchAll(/'(q\.obj\.[\w.]+)'/g)].map(m => m[1])
  assert.ok(used.length > 15)
  for (const k of used) assert.ok(fr[k] && en[k], k)
  assert.ok(!/dangerouslySetInnerHTML|innerHTML/.test(code))
})
