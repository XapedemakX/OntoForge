// L95 (D-L95-02) : la lecture de la phrase surligne un libellé de plusieurs mots d'un seul tenant (« made by »), depuis l'analyse du cœur.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from '@qgi/core'
import { readingSpans } from '../src/reading.js'
import { vocab } from './helpers.js'

const spans = (text: string): string[] => {
  const a = parse(text, vocab(), { lang: 'en', msgLang: 'en' })
  return readingSpans(a.tokens, text, (k) => [k.start_utf16, k.end_utf16]).filter((s) => s.first.role !== 'stop').map((s) => `${text.slice(s.start, s.end)}:${s.first.role}`)
}

test('« made by » highlighted as one relation, values kept apart', () => {
  assert.deepEqual(spans('Model made by renault or toyota').filter((x) => !x.endsWith(':text') && !x.endsWith(':value')),
    ['Model:class', 'made by:relation', 'or:operator'])
})

test('multi-word class and leading stop word of a relation', () => {
  assert.ok(spans('vehicle model made by renault').includes('vehicle model:class'))
  assert.ok(spans('vehicles that has model clio').includes('has model:relation'))
})
