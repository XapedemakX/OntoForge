// Textes affichés : contrôles et marques bidirectionnelles neutralisés, longueur bornée (tableau et CSV : écran d'OntoForge).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeText } from '../src/results.js'

test('control characters and bidirectional overrides are neutralised, length bounded', () => {
  assert.equal(safeText('a\u0000b\u202ec\u2066d'), 'a\uFFFDb\uFFFDc\uFFFDd')
  assert.equal(safeText('x'.repeat(5000)).length, 1000)
})
