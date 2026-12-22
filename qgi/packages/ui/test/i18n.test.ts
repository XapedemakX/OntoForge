// Catalogues fr / en : mêmes clés, mêmes paramètres, toutes les clés utilisées par l'interface présentes ; adaptateur de l'hôte.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CATALOGS, createTranslator, format } from '../src/i18n.js'
import { ERROR_CODES } from '../src/events.js'
import { UI } from './helpers.js'

const params = (s: string) => [...s.matchAll(/\{([a-z_]+)\}/gi)].map((m) => m[1]).sort()

test('fr and en have the same keys and the same parameters', () => {
  assert.deepEqual(Object.keys(CATALOGS.fr).sort(), Object.keys(CATALOGS.en).sort())
  for (const k of Object.keys(CATALOGS.fr)) {
    assert.ok(k.startsWith('qgi.'), k)
    assert.deepEqual(params(CATALOGS.fr[k]), params(CATALOGS.en[k]), k)
    assert.ok(CATALOGS.fr[k].trim() && CATALOGS.en[k].trim(), k)
  }
})

test('every literal key used by the interface exists, and every dynamic family is complete', () => {
  const dir = join(UI, 'src', 'ui')
  const used = new Set<string>()
  for (const f of readdirSync(dir)) {
    const src = readFileSync(join(dir, f), 'utf8')
    for (const m of src.matchAll(/'(qgi\.[a-zA-Z0-9.]+)'/g)) if (!m[1].endsWith('.') && !/\.v\d+$/.test(m[1])) used.add(m[1]) // .vN : clé de stockage, pas de message
  }
  assert.ok(used.size >= 4)
  const families = [...ERROR_CODES, 'config', 'noVocabulary', 'vocabulary', 'invalid-vocabulary'].map((c) => `qgi.err.${c}`)
  for (const k of [...used, ...families]) assert.ok(k in CATALOGS.fr, `clé absente : ${k}`)
})

test('parameters are inserted as text; a missing parameter stays visible', () => {
  assert.equal(format('{n} ligne(s)', { n: 3 }), '3 ligne(s)')
  assert.equal(format('« {w} »', { w: '<img src=x>' }), '« <img src=x> »')
  assert.equal(format('{n} / {of}', { n: 1 }), '1 / {of}')
  assert.equal(format('{constructor}', {}), '{constructor}')
})

test('language selection, host adapter first, safe fallback', () => {
  assert.equal(createTranslator('en')('qgi.retry'), 'Try again')
  assert.equal(createTranslator('en-GB')('qgi.retry'), 'Try again')
  assert.equal(createTranslator('de')('qgi.retry'), 'Réessayer')
  assert.equal(createTranslator('fr')('qgi.unknown.key'), 'qgi.unknown.key')
  const host = { t: (k: string) => (k === 'qgi.retry' ? 'Ausführen' : k) }
  assert.equal(createTranslator('de', host)('qgi.retry'), 'Ausführen')
  assert.equal(createTranslator('de', host)('qgi.err.internal'), 'Erreur inattendue.')
  const broken = { t: () => { throw new Error('x') } }
  assert.equal(createTranslator('en', broken)('qgi.retry'), 'Try again')
})
