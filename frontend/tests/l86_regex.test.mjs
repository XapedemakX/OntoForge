// L86 : « recherche libre -> Aller à la recherche guidée » : la phrase guidée écrit la VALEUR (libellé de l'individu, texte tapé), jamais
// un motif d'accents ni la fin d'une IRI quand le libellé est connu ; « Aller à la recherche guidée » attend une analyse à jour.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { leafText } from '../src/screens/queries/logic.ts'
import { rememberValueLabels, valueLabel } from '../src/screens/queries/valueLabels.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
const AM = 'https://w3id.org/ontoforge/automaint#'
const W = { and: 'et', or: 'ou', not: 'non', whose: 'dont', contains: 'contient', equals: '=', matches: 'correspond à', lang: 'en', between: 'entre', to: 'et', atLeast: '≥', atMost: '≤', oneOf: "est l'un de", is: 'est', yes: 'oui', no: 'non', noneOf: 'aucun lien', then: '→', quote: ['« ', ' »'] }
const leaf = (o = {}) => ({ id: 'f', prop: null, propLabel: '', valueKind: 'other', kind: 'in_values', value: '', value2: '', lang: '', negate: false, caseInsensitive: true, ...o })

test('un texte tapé affiché en « contient » (fold) est écrit tel quel, sans motif', () => {
  const f = leaf({ prop: AM + 'brandName', propLabel: 'nom de marque', valueKind: 'text', kind: 'text_contains', value: 'citroen', fold: true })
  assert.equal(leafText(f, W, 'Marque'), 'nom de marque contient « citroen »')
  assert.ok(!/\[/.test(leafText(f, W, 'Marque')))
})

test('un individu reconnu est écrit avec son libellé quand il est connu, sinon avec la fin de l\'IRI (comme avant)', () => {
  const f = leaf({ value: AM + 'brand_citroen' })
  assert.equal(leafText(f, W, 'Marque'), "Marque est l'un de brand_citroen")
  rememberValueLabels([[AM + 'brand_citroen', 'Citroën']])
  assert.equal(valueLabel(AM + 'brand_citroen'), 'Citroën')
  assert.equal(leafText(f, { ...W, valueLabel }, 'Marque'), "Marque est l'un de Citroën")
  assert.equal(leafText(leaf({ value: AM + 'brand_renault\n' + AM + 'brand_citroen' }), { ...W, valueLabel }, 'Marque'), "Marque est l'un de brand_renault, Citroën")
})

test('les libellés mémorisés sont bornés et ignorent ce qui n\'est pas du texte', () => {
  rememberValueLabels([['urn:a', ''], ['urn:b', null], [42, 'x'], ['urn:c', 'y'.repeat(500)]])
  assert.equal(valueLabel('urn:a'), undefined); assert.equal(valueLabel('urn:b'), undefined)
  assert.equal(valueLabel('urn:c').length, 200)
})

test('« Aller à la recherche guidée » n\'utilise qu\'une analyse à jour : phrase, choix et source d\'aujourd\'hui, sinon relance et attend', () => {
  const s = src('screens/queries/SearchBar.tsx')
  assert.match(s, /anKey\.current = JSON\.stringify\(\[q, picks, ep\]\)/)
  assert.match(s, /const fresh = an && !busy && anKey\.current === JSON\.stringify\(\[text, picks, ep\]\)/)
  assert.match(s, /toGuidedFrom\(fresh \? an : await go\(text, prefs\.live\)\)/)
  assert.match(s, /onClick=\{\(\) => void toGuided\(\)\} data-testid="qs-ai"/)
  assert.match(s, /rememberValueLabels\(tokens\.map/)
})

test('L88 : la liste à cocher écrit le libellé de l\'individu coché (Renault), l\'IRI seulement si le libellé est inconnu', async () => {
  const { checklistLabel } = await import('../src/screens/queries/valueLabels.ts')
  rememberValueLabels([[AM + 'brand_renault', 'Renault']])
  assert.equal(checklistLabel(AM + 'brand_renault', 'brand_renault'), 'Renault')
  assert.equal(checklistLabel(AM + 'brand_inconnue', 'brand_inconnue'), 'brand_inconnue')
  const s = src('screens/queries/Builder.tsx')
  assert.match(s, /orphan\.map\(v => \(\{ value: v, label: checklistLabel\(v, localName\(v\)\) \}\)\)/)
})
