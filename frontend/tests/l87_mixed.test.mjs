// L87 : valeurs mixtes (D-L86-01 A) : un groupe OU lisible « Marque est l'un de Renault ou nom de marque contient « zorglub » ».
import test from 'node:test'
import assert from 'node:assert/strict'
import { leafText } from '../src/screens/queries/logic.ts'
import { rememberValueLabels, valueLabel } from '../src/screens/queries/valueLabels.ts'

const AM = 'https://w3id.org/ontoforge/automaint#'
const W = { and: 'et', or: 'ou', not: 'non', whose: 'dont', contains: 'contient', equals: '=', matches: 'correspond à', lang: 'en', between: 'entre', to: 'et', atLeast: '≥', atMost: '≤', oneOf: "est l'un de", is: 'est', yes: 'oui', no: 'non', noneOf: 'aucun lien', then: '→', quote: ['« ', ' »'], valueLabel }
const leaf = (o = {}) => ({ id: 'f', prop: null, propLabel: '', valueKind: 'other', kind: 'in_values', value: '', value2: '', lang: '', negate: false, caseInsensitive: true, ...o })

test('connues en libellés + inconnue en « contient » avec le texte tapé', () => {
  rememberValueLabels([[AM + 'brand_renault', 'Renault'], [AM + 'brand_toyota', 'Toyota']])
  const known = leaf({ value: AM + 'brand_renault\n' + AM + 'brand_toyota' })
  const unknown = leaf({ prop: AM + 'brandName', propLabel: 'nom de marque', valueKind: 'text', kind: 'text_contains', value: 'zorglub', fold: true })
  assert.equal(leafText(known, W, 'Marque'), "Marque est l'un de Renault, Toyota")
  assert.equal(leafText(unknown, W, 'Marque'), 'nom de marque contient « zorglub »')
  assert.ok(!/\[|\\|\(\?/.test(leafText(unknown, W, 'Marque')))
})
