// Autocomplétion pure (port de frontend/src/lib/vocabComplete.ts aligné sur le serveur) et utilitaires de compatibilité Python.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { applySuggestion, currentWord, fold, osa, suggest, tolerance, tryInstead, vocabContext, vocabItems } from '../dist/index.js'
import { cmpStr, pyFloat, pyInt, reprFloat } from '../dist/py.js'
import { vocab } from './helpers.js'

const { items, truncated } = vocabItems(vocab, 'fr')

describe('entrées du vocabulaire', () => {
  test('classes, attributs, relations puis valeurs ; ordre stable ; pas de troncature sur automaint', () => {
    assert.equal(truncated, false)
    const order = items.map((i) => ({ class: 0, attribute: 1, relation: 2, value: 3 } as Record<string, number>)[i.kind])
    assert.deepEqual(order, [...order].sort((a, b) => a - b))
    assert.equal(items.filter((i) => i.kind === 'class').length, vocab.classes.size)
    assert.equal(vocabItems(vocab, 'fr', 5).truncated, true)
  })
})

describe('suggestions', () => {
  const labels = (w: string, max = 3) => suggest(items, w, { max }).map((s) => `${s.item.kind}:${s.item.label}`)
  test('début de mot, faute de frappe, pluriel', () => {
    assert.equal(suggest(items, 'vehic')[0].item.iri, 'https://w3id.org/ontoforge/automaint#Vehicle')
    assert.equal(suggest(items, 'vehicules')[0].item.iri, 'https://w3id.org/ontoforge/automaint#Vehicle')
    assert.equal(suggest(items, 'vehcile')[0].item.iri, 'https://w3id.org/ontoforge/automaint#Vehicle')
    assert.ok(labels('marq').length > 0)
  })
  test('mots vides et accents', () => {
    assert.deepEqual(suggest(items, 'les'), [])
    assert.deepEqual(suggest(items, 'which'), [], 'liste du serveur (constants.json)')
    assert.deepEqual(labels('véhic'), labels('vehic'))
    assert.deepEqual(labels('VEHIC'), labels('vehic'))
  })
  test('« essayez : » et repli sur les premières classes', () => {
    assert.ok(tryInstead(items, ['vehicels']).length > 0)
    const none = tryInstead(items, ['zzzzzz'])
    assert.ok(none.every((x) => x.word === null && x.item.kind === 'class'))
  })
})

describe('L97 : classement selon les classes déjà écrites', () => {
  const en = vocabItems(vocab, 'en').items
  const top = (text: string, max = 8) => {
    const w = currentWord(text, text.length)
    return suggest(en, w.word, { max, context: vocabContext(en, text.slice(0, w.start)) }).map((s) => s.item.label)
  }
  test('sans classe écrite, ordre inchangé', () => {
    assert.equal(vocabContext(en, 'show me the '), null)
    assert.deepEqual(top('part', 4), ['Part', 'Party', 'Part reference', 'part of'])
  })
  test('les relations et attributs de la classe écrite passent devant, les autres restent proposés', () => {
    assert.equal(top('Part part')[0], 'part of')
    assert.equal(top('Vehicle eng')[0], 'has engine')
    assert.equal(top('Model mad')[0], 'made by')
    const v = top('Vehicle part', 20)
    assert.ok(v.indexOf('part of') > v.indexOf('Part reference'), 'partOf ne part pas de Vehicle : après les classes')
  })
  test('juste après une relation, la classe attendue ; une fois la valeur donnée, la classe de départ', () => {
    assert.equal(top('Model made by bra')[0], 'Brand')
    for (const s of ['Model made by Renault mod', 'Model not made by zorglub mod']) assert.deepEqual(top(s, 2), ['model name', 'model year'])
  })
  test('une ou deux lettres : pas de bruit devant un début de terme', () => {
    assert.equal(top('Vehicle p')[0], 'Part')
  })
})

describe('mot en cours et insertion (positions UTF-16)', () => {
  test('mot sous le curseur, émojis et caractères hors du plan de base', () => {
    assert.deepEqual(currentWord('quels véhic', 11), { start: 6, end: 11, word: 'véhic' })
    assert.deepEqual(currentWord('😀 véh', 6), { start: 3, end: 6, word: 'véh' })
    assert.deepEqual(currentWord('a 𝔸𝔹 b', 6), { start: 2, end: 6, word: '𝔸𝔹' })
  })
  test('insertion d’une suggestion', () => {
    assert.deepEqual(applySuggestion('quels véhic', 11, 'véhicules'), { text: 'quels véhicules ', caret: 16 })
    assert.deepEqual(applySuggestion('véh fabriqués', 3, 'véhicules'), { text: 'véhicules fabriqués', caret: 10 })
  })
})

describe('compatibilité Python', () => {
  test('repr des flottants', () => {
    const cases: [number, string][] = [[1, '1.0'], [1.5, '1.5'], [1e16, '1e+16'], [1.5e16, '1.5e+16'], [1e-5, '1e-05'], [0.0001, '0.0001'],
      [123456789012345, '123456789012345.0'], [-0, '-0.0'], [1e22, '1e+22'], [0.1 + 0.2, '0.30000000000000004'], [-2.5e-7, '-2.5e-07']]
    for (const [x, s] of cases) assert.equal(reprFloat(x), s)
  })
  test('int() et float() de Python', () => {
    assert.equal(pyInt(' +7 '), 7n)
    assert.equal(pyInt('٣٠'), 30n)
    assert.equal(pyInt('1_000'), 1000n)
    assert.equal(pyInt('1__0'), null)
    assert.equal(pyFloat('1_0.5'), 10.5)
    assert.equal(pyFloat('abc'), null)
    assert.equal(pyFloat('inf'), Infinity)
  })
  test('tri par point de code', () => {
    assert.deepEqual(['￿', '😀', 'a'].sort(cmpStr), ['a', '￿', '😀'])
  })
  test('une seule distance d’édition, plafond explicite', () => {
    assert.equal(osa('vehicle', 'vehcile', 2), 1)
    assert.equal(osa('abcdef', 'ghijkl', 3), 4)
    assert.equal(osa('abcdef', 'ghijkl', 2), 3)
    assert.deepEqual(['abc', 'abcd', 'abcdefg'].map(tolerance), [0, 1, 2])
  })
  test('repli : ligatures, accents, écritures non latines retirées', () => {
    assert.equal(fold('ŒUVRE Straße Citroën'), 'oeuvre strasse citroen')
    assert.equal(fold('日本'), '')
  })
})
