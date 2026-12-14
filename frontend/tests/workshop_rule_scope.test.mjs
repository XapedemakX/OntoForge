// L64 (SRC-06, D-L64-02) : portée d'une règle, logique pure de la fiche (src/screens/workshop/logic.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { emptyScope, ruleDiff, scopeIn, scopeShown, SCOPE_CONTEXTS, SCOPE_NATURES } from '../src/screens/workshop/logic.ts'

test('portée lue : ancienne fiche ou valeur inconnue, rien de choisi', () => {
  assert.deepEqual(scopeIn(undefined), emptyScope())
  assert.deepEqual(scopeIn({ nature: 'everything', context: 'batch' }), { nature: null, context: 'batch' })
  assert.deepEqual(scopeIn({ nature: 'business', context: 'loaded_graph' }), { nature: 'business', context: 'loaded_graph' })
})

test('portée affichée : le choix humain l\'emporte, la suggestion comble les axes vides', () => {
  const sug = { nature: 'business', context: 'loaded_graph' }
  assert.deepEqual(scopeShown(emptyScope(), sug), { nature: 'business', context: 'loaded_graph', fromSuggestion: ['nature', 'context'], runsIn: 'post_load_query' })
  assert.deepEqual(scopeShown({ nature: 'structural', context: 'batch' }, sug), { nature: 'structural', context: 'batch', fromSuggestion: [], runsIn: 'connector' })
  assert.deepEqual(scopeShown(emptyScope(), { nature: null, context: null }), { nature: null, context: null, fromSuggestion: [], runsIn: null })
})

test('portée : envoyée seulement quand elle change (mise à jour optimiste par diff)', () => {
  const base = { text: 'a', scope: emptyScope() }
  assert.deepEqual(ruleDiff(base, { ...base }, ['text', 'scope']), {})
  assert.deepEqual(ruleDiff(base, { ...base, scope: { nature: 'business', context: null } }, ['text', 'scope']), { scope: { nature: 'business', context: null } })
})

test('libellés de la portée présents en français et en anglais', () => {
  for (const lang of ['fr', 'en']) {
    const d = JSON.parse(readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), 'utf8'))
    for (const v of [...SCOPE_NATURES, ...SCOPE_CONTEXTS]) assert.ok(d['rc.scope.' + v], lang + ' ' + v)
    for (const k of ['rc.s.scope', 'rc.scope.run.connector', 'rc.scope.run.post_load_query', 'rc.scopeTake', 'rc.scopeClear']) assert.ok(d[k], lang + ' ' + k)
  }
})
