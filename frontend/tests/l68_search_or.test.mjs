// L68 : une phrase en partie non comprise ne remplace pas des résultats valides (R6) ; note visible.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
test('résultats gardés si la phrase est en partie non comprise, note visible', () => {
  const s = src('screens/queries/SearchBar.tsx')
  assert.match(s, /\(!an\.guided \|\| !!an\.widened \|\| \(ran && !!res && res\.rows\.length === 0\)\)/)
  assert.match(s, /a\.guided && !a\.widened && a\.result/)   // un résultat élargi ne devient jamais la référence
  assert.match(s, /data-testid="qs-notes"/)
  assert.match(src('lib/vocabApi.ts'), /widened\?: boolean/)
})
