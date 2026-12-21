// L89 (SEC-L87-01, 02, 04 ; D-L89-05) : parité avec backend/tests/test_l89_securite.py.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Terms, Vocabulary, accentRegex, parse } from '../dist/index.js'
import { readJson } from './helpers.js'

test('SEC-L87-01 : aucune suite « \\s+.\\s+ » ; séparateurs mélangés = une classe de non-lettres', () => {
  const p = accentRegex('a' + ' .'.repeat(8) + ' z')
  assert.doesNotMatch(p, /\\s\+\.\\s\+/)
  assert.match(p, /\[\^0-9A-Za-z[^\]]*\]\{17,\}/)
  assert.equal(accentRegex('renault trucks').includes('\\s+'), true)
  assert.equal(accentRegex('a..b').includes('..'), true)
  const t = Date.now()
  new RegExp(accentRegex('a' + ' . b'.repeat(6) + ' . c'), 'i').test('a' + 'b'.repeat(120))
  assert.ok(Date.now() - t < 500)
})

test('SEC-L87-02 : « u » / « U » après un antislash et chiffres hexadécimaux suivants écrits en \\u00XX', () => {
  assert.equal(Terms.string('\\u0041'), '"\\\\\\u0075\\u0030\\u0030\\u0034\\u0031"')
  assert.equal(Terms.string('a\\U00'), '"a\\\\\\u0055\\u0030\\u0030"')
  assert.equal(Terms.string('\x010041'), '"\\u0001\\u0030\\u0030\\u0034\\u0031"')
  assert.equal(Terms.string('a"b\\c\n'), '"a\\"b\\\\c\\n"')
  assert.equal(Terms.string('é'), '"é"')
})

test('SEC-L87-04 : valeur inconnue de plus de 200 caractères tronquée dès l\'analyse (« égal à » refusé), note result_widened', () => {
  const voc = new Vocabulary(readJson('fixtures/vocabulary.automaint.json') as never, 'en')
  const codes = (t: string) => parse(t, voc, { lang: 'en', msgLang: 'en' })
  const a = codes('vehicle model made by renault or ' + 'w'.repeat(250))
  assert.ok(a.notes.some((n) => n.code === 'result_widened'))
  assert.equal(a.widened, true)
  assert.equal((a.sparql ?? '').split('w[').length - 1, 200)
  const b = codes('brand = "' + 'x'.repeat(250) + '"')
  assert.ok(b.notes.some((n) => n.code === 'result_widened'))
  assert.equal((b.sparql ?? '').includes('x['), false)
  const ok = codes('vehicle model made by renault or ' + 'w'.repeat(200))
  assert.equal(ok.notes.some((n) => n.code === 'result_widened'), false)
})
