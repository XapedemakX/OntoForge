// L62 : fraîcheur de la vue projetée (logic.ts) et clés i18n du témoin.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ageSeconds, latestOnly, projectionStale, PROJECTION_MAX_AGE_MS } from '../src/screens/workshop/logic.ts'

test('âge en secondes, jamais négatif', () => {
  assert.equal(ageSeconds(1000, 4500), 3)
  assert.equal(ageSeconds(5000, 1000), 0)
})
test('relecture automatique : onglet visible et lecture vieille de 30 s ou plus', () => {
  assert.equal(PROJECTION_MAX_AGE_MS, 30000)
  assert.equal(projectionStale(0, 29_999, false), false)
  assert.equal(projectionStale(0, 30_000, false), true)
  assert.equal(projectionStale(0, 120_000, true), false)   // onglet en arrière-plan : on relit au retour (visibilitychange)
})
test('réponses dans le désordre : seule la dernière lecture demandée est gardée', () => {
  const g = latestOnly()
  const a = g.next(), b = g.next()
  assert.equal(g.isLatest(b), true)
  assert.equal(g.isLatest(a), false)   // la lecture ancienne revient après la récente : jetée
})
test('i18n du témoin de fraîcheur en fr et en, avec {n}', () => {
  for (const l of ['fr', 'en']) {
    const j = JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url), 'utf8'))
    assert.match(j['ws.pj.fresh'], /\{n\}/); assert.ok(j['ws.pj.freshTitle'])
  }
})
test('la vue projetée relit au retour de l\'onglet et du réseau et remplace sans fusionner', () => {
  const src = readFileSync(new URL('../src/screens/workshop/Projection.tsx', import.meta.url), 'utf8')
  assert.match(src, /visibilitychange/); assert.match(src, /'online'/); assert.match(src, /latest\.current\.isLatest/)
  assert.doesNotMatch(src, /setData\(\s*(d|p)\s*=>/)   // jamais de fusion avec l'état précédent
})
