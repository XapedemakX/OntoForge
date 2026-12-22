// Catalogues fr / en : mêmes clés, mêmes paramètres, toutes les clés utilisées par l'interface présentes ; adaptateur de l'hôte.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FILTER_KINDS, KINDS } from '@qgi/core'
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
  assert.ok(used.size > 80)
  const families = [
    ...ERROR_CODES.map((c) => `qgi.err.${c}`), ...['config', 'noVocabulary', 'vocabulary', 'invalid-vocabulary'].map((c) => `qgi.err.${c}`),
    ...FILTER_KINDS.map((k) => `qgi.fk.${k}`), ...Object.keys(KINDS).map((k) => `qgi.vk.${k}`),
    ...['class', 'relation', 'attribute', 'value', 'term'].map((k) => `qgi.kind.${k}`),
    ...['class', 'relation', 'attribute', 'value', 'number', 'operator', 'text', 'stop', 'unknown', 'individual'].map((k) => `qgi.role.${k}`),
    ...['search', 'guided', 'free', 'guess'].map((m) => `qgi.mode.${m}`),
    ...['invalid', 'too_many', 'too_heavy', 'source'].map((r) => `qgi.guess.err.${r}`),
    ...['yes', 'no', 'unknown'].map((r) => `qgi.guess.${r}`), ...['found', 'few', 'stuck', 'none'].map((r) => `qgi.guess.${r}`),
  ]
  for (const k of [...used, ...families]) assert.ok(k in CATALOGS.fr, `clé absente : ${k}`)
})

test('parameters are inserted as text; a missing parameter stays visible', () => {
  assert.equal(format('{n} ligne(s)', { n: 3 }), '3 ligne(s)')
  assert.equal(format('« {w} »', { w: '<img src=x>' }), '« <img src=x> »')
  assert.equal(format('{n} / {of}', { n: 1 }), '1 / {of}')
  assert.equal(format('{constructor}', {}), '{constructor}')
})

test('language selection, host adapter first, safe fallback', () => {
  assert.equal(createTranslator('en')('qgi.run'), 'Run')
  assert.equal(createTranslator('en-GB')('qgi.run'), 'Run')
  assert.equal(createTranslator('de')('qgi.run'), 'Exécuter')
  assert.equal(createTranslator('fr')('qgi.unknown.key'), 'qgi.unknown.key')
  const host = { t: (k: string) => (k === 'qgi.run' ? 'Ausführen' : k) }
  assert.equal(createTranslator('de', host)('qgi.run'), 'Ausführen')
  assert.equal(createTranslator('de', host)('qgi.copy'), 'Copier')
  const broken = { t: () => { throw new Error('x') } }
  assert.equal(createTranslator('en', broken)('qgi.run'), 'Run')
})
