// L95 (D-L95-02) : un libellé de plusieurs mots est surligné d'un seul tenant (src/screens/queries/readingSpans.ts).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readingSpans } from '../src/screens/queries/readingSpans.ts'

const AM = 'https://w3id.org/ontoforge/automaint#'
const tok = (text, start, role, use, iri) => ({ start, end: start + text.length, text, role, use, iri })
const shown = (toks, text) => readingSpans(toks, text).map(s => text.slice(s.start, s.end))

test('« made by » : un seul segment ; valeurs différentes séparées', () => {
  const text = 'Model made by renault or toyota'
  const toks = [tok('Model', 0, 'class', 'root', AM + 'VehicleModel'), tok('made', 6, 'relation', 'step', AM + 'madeBy'),
    tok('by', 11, 'relation', 'step', AM + 'madeBy'), tok('renault', 14, 'value', 'filter', AM + 'brand_renault'),
    tok('or', 22, 'operator', 'filter', null), tok('toyota', 25, 'value', 'filter', AM + 'brand_toyota')]
  assert.deepEqual(shown(toks, text), ['Model', 'made by', 'renault', 'or', 'toyota'])
})

test('mots sans IRI jamais fusionnés ; ponctuation entre deux jetons : pas de fusion', () => {
  const text = 'foo bar, x-y'
  const toks = [tok('foo', 0, 'text', 'filter', null), tok('bar', 4, 'text', 'filter', null),
    tok('x', 9, 'value', 'filter', AM + 'a'), tok('y', 11, 'value', 'filter', AM + 'a')]
  assert.deepEqual(shown(toks, text), ['foo', 'bar', 'x', 'y'])
})

test('positions UTF-16 fournies par l\'hôte', () => {
  const text = '😀 made by'
  const toks = [{ ...tok('made', 2, 'relation', 'step', AM + 'madeBy'), start_utf16: 3, end_utf16: 7 }, { ...tok('by', 7, 'relation', 'step', AM + 'madeBy'), start_utf16: 8, end_utf16: 10 }]
  const s = readingSpans(toks, text, k => [k.start_utf16, k.end_utf16])
  assert.deepEqual(s.map(x => text.slice(x.start, x.end)), ['made by'])
})

test('la lecture de la barre utilise les segments', () => {
  const src = readFileSync(new URL('../src/screens/queries/SearchBar.tsx', import.meta.url), 'utf8')
  assert.ok(src.includes('readingSpans(tokens, text'))
})
