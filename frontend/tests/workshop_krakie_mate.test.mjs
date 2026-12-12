// L62 : Krakie sur le mur du participant (src/screens/workshop/logic.ts) : bulles reçues par `krakie.said` (données non fiables),
// état montré (volume, séance en pause ou close), bulles visibles en mode actif seulement ; clés i18n des libellés construits.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BUBBLE_MAX, BUBBLE_TTL_MS, mateState, pushBubbles, visibleBubbles } from '../src/screens/workshop/logic.ts'

const seq = () => { let n = 0; return () => ++n }

test('bulles : chaînes seulement, vides écartées, 300 caractères, 3 au plus (les plus récentes)', () => {
  const next = seq()
  assert.deepEqual(pushBubbles([], 'pas un tableau', 0, next), [])
  assert.deepEqual(pushBubbles([], [1, null, { t: 'x' }, '  '], 0, next), [])
  const a = pushBubbles([], ['un', 'x'.repeat(400)], 10, next)
  assert.equal(a.length, 2); assert.equal(a[1].text.length, 300); assert.equal(a[0].at, 10)
  const b = pushBubbles(a, ['trois', 'quatre', 'cinq', 'six'], 20, next)
  assert.equal(b.length, BUBBLE_MAX)
  assert.deepEqual(b.map(x => x.text), ['trois', 'quatre', 'cinq'])
  assert.equal(new Set(b.map(x => x.id)).size, b.length)
})

test('état de Krakie : la pause et la clôture l\'emportent sur le volume ; discret par défaut', () => {
  assert.equal(mateState(undefined, undefined), 'discreet')
  assert.equal(mateState('silent', 'live'), 'silent')
  assert.equal(mateState('active', 'live'), 'active')
  assert.equal(mateState('bizarre', 'live'), 'discreet')
  assert.equal(mateState('active', 'paused'), 'paused')
  assert.equal(mateState('active', 'closed'), 'closed')
})

test('bulles visibles : mode actif seulement, et pas au-delà de leur durée de vie', () => {
  const list = [{ id: 1, text: 'vieille', at: 0 }, { id: 2, text: 'récente', at: BUBBLE_TTL_MS }]
  const now = BUBBLE_TTL_MS + 10
  assert.deepEqual(visibleBubbles(list, 'active', now).map(b => b.text), ['récente'])
  for (const st of ['silent', 'discreet', 'paused', 'closed']) assert.deepEqual(visibleBubbles(list, st, now), [])
})

test('clés i18n de Krakie au mur du participant, en français et en anglais', () => {
  for (const lang of ['fr', 'en']) {
    const d = JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), 'utf-8'))
    const keys = ['kk.mate.title', 'kk.mate.bubbles', 'kk.mate.noAiTitle',
      ...['silent', 'discreet', 'active', 'paused', 'closed'].flatMap(s => ['kk.mate.st.' + s, 'kk.mate.desc.' + s])]
    for (const k of keys) assert.ok(typeof d[k] === 'string' && d[k].length > 0, `${lang} ${k}`)
  }
})
