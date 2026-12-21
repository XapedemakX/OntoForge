// Cellules de résultats : texte seulement, IRI abrégée, contrôles et marques bidirectionnelles neutralisés, copie sans formule.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cellView, compactIri, safeText, toTsv } from '../src/results.js'
import { AM, vocab } from './helpers.js'

const P = vocab().prefixes

test('IRIs are abbreviated with the longest namespace, or shown whole', () => {
  assert.equal(compactIri(AM + 'brand_renault', P), 'am:brand_renault')
  assert.equal(compactIri('https://example.org/x y', P), '<https://example.org/x y>')
  assert.equal(compactIri(AM + 'a/b', P), `<${AM}a/b>`)
})

test('cells are plain text; labels of known entities are shown', () => {
  const v = vocab('fr')
  const label = (iri: string) => (v.entity(iri) ? v.label(iri) : null)
  assert.deepEqual(cellView({ type: 'uri', value: AM + 'Brand' }, P, label), { text: 'Marque (am:Brand)', title: AM + 'Brand', kind: 'uri' })
  const js = cellView({ type: 'uri', value: 'javascript:alert(1)' }, P, label)
  assert.equal(js.text, '<javascript:alert(1)>')
  assert.equal(cellView({ type: 'literal', value: 'bonjour', 'xml:lang': 'fr' }, P).text, 'bonjour @fr')
  assert.equal(cellView(undefined, P).kind, 'empty')
  assert.equal(cellView({ type: 'bnode', value: 'b0' }, P).text, '_:b0')
})

test('control characters and bidirectional overrides are neutralised, length bounded', () => {
  assert.equal(safeText('a\u0000b\u202ec\u2066d'), 'a\uFFFDb\uFFFDc\uFFFDd')
  assert.equal(safeText('x'.repeat(5000)).length, 1000)
})

test('tab-separated copy never starts a cell with a formula', () => {
  const tsv = toTsv(['a', 'b'], [{ a: { type: 'literal', value: '=HYPERLINK("x")' }, b: { type: 'literal', value: 'x\ty\nz' } }])
  assert.equal(tsv, "a\tb\n'=HYPERLINK(\"x\")\tx y z")
})
