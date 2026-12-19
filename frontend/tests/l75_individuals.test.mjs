// L75 : individus chargés à la demande côté écran : classe attendue au mot en cours, suggestions, clé de cache de session, rang, choix.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rank, expectedIndividualClass, individualItems, individualCacheKey, iriTail } from '../src/lib/vocabComplete.ts'

const AM = 'https://w3id.org/ontoforge/automaint#'
// « vehicle model made by ren » : classe, classe, relation, mot inconnu
const tokens = [
  { start: 0, end: 7, role: 'class', use: 'root', iri: AM + 'VehicleModel' },
  { start: 8, end: 12, role: 'relation', use: 'step', iri: AM + 'madeBy' },
  { start: 13, end: 15, role: 'stop', use: null, iri: null },
  { start: 16, end: 19, role: 'unknown', use: null, iri: null },
]
const steps = [{ property_iri: AM + 'madeBy', to_class_iri: AM + 'Brand', inverse: false }]

test('la classe attendue est la portée de la relation tapée juste avant', () => {
  assert.equal(expectedIndividualClass(tokens, steps, 16), AM + 'Brand')
})
test('après une classe citée (« brand Toy »), c\'est cette classe', () => {
  const t = [{ start: 0, end: 5, role: 'class', use: 'root', iri: AM + 'Brand' }, { start: 6, end: 9, role: 'unknown', use: null, iri: null }]
  assert.equal(expectedIndividualClass(t, [], 6), AM + 'Brand')
})
test('sans contexte (mot seul, relation sans portée, pas de jeton) : aucun chargement', () => {
  assert.equal(expectedIndividualClass([], steps, 0), null)
  assert.equal(expectedIndividualClass([{ start: 0, end: 3, role: 'unknown', use: null, iri: null }], steps, 4), null)
  assert.equal(expectedIndividualClass(tokens, [{ property_iri: AM + 'madeBy', to_class_iri: null }], 16), null)
  assert.equal(expectedIndividualClass(tokens, undefined, 16), null)
  assert.equal(expectedIndividualClass(tokens, steps, 8), AM + 'VehicleModel')   // juste après une classe citée : ses individus
})
test('les individus passent avant les classes et attributs proches, sans doublon', () => {
  const base = [{ kind: 'class', iri: AM + 'Region', label: 'Region', terms: ['Region'] }, { kind: 'value', iri: AM + 'brand_renault', label: 'Renault', terms: ['Renault'] }]
  const ind = individualItems([{ iri: AM + 'brand_renault', label: 'Renault' }, { iri: AM + 'brand_r2', label: 'Renault Trucks' }], AM + 'Brand')
  const out = rank([...ind, ...base], 'ren', 8).map(s => s.item.label)
  assert.deepEqual(out, ['Renault', 'Renault Trucks', 'Region'].slice(0, out.length).filter(x => out.includes(x)))
  assert.equal(out[0], 'Renault')
  assert.equal(out.filter(x => x === 'Renault').length, 1)
})
test('libellés non fiables : vides et non textes écartés, rien n\'est interprété', () => {
  const evil = '<img src=x onerror=alert(1)>'
  const it = individualItems([{ iri: 'a', label: '  ' }, { iri: 'b', label: evil }, { iri: 'c', label: 3 }, { iri: 4, label: 'x' }], AM + 'Brand')
  assert.deepEqual(it.map(x => x.label), [evil])
  const src = readFileSync(new URL('../src/screens/queries/SearchBar.tsx', import.meta.url), 'utf8')
  assert.ok(!/dangerouslySetInnerHTML|innerHTML/.test(src), 'aucun HTML injecté depuis les libellés d\'individus')
})
test('clé de cache de session : projet, source, classe et début de mot replié', () => {
  const k = (p, s, c, q) => individualCacheKey(p, s, c, q)
  assert.equal(k('p', '{}', 'C', 'Rén'), k('p', '{}', 'C', ' ren '))
  assert.notEqual(k('p', '{}', 'C', 'ren'), k('q', '{}', 'C', 'ren'))
  assert.notEqual(k('p', '{}', 'C', 'ren'), k('p', '{"endpoint_id":"x"}', 'C', 'ren'))
})
test('queue d\'IRI pour départager deux individus de même libellé', () => {
  assert.equal(iriTail(AM + 'brand_renault'), 'brand_renault')
  assert.equal(iriTail('http://x/a#b'), 'b')
  assert.equal(iriTail('x'.repeat(200)).length, 60)
})
test('écran : source envoyée aussi sans exécution, choix, rafraîchissement et classe CSS d\'individu', () => {
  const src = readFileSync(new URL('../src/screens/queries/SearchBar.tsx', import.meta.url), 'utf8')
  assert.match(src, /\.\.\.ep, \.\.\.\(Object\.keys\(picks\)/)
  assert.match(src, /refresh_individuals: true/)
  assert.match(src, /data-testid="qs-choices"/)
  assert.match(src, /data-testid="qs-ind-refresh"/)
  const css = readFileSync(new URL('../src/screens/queries/queries.css', import.meta.url), 'utf8')
  assert.match(css, /\.qs-tok\.qs-ind/)
})
