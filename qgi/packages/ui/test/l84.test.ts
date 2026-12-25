// L84 : sorties de l'hôte, bibliothèque, valeurs proposées, configuration et adaptateurs.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { toSparql } from '@qgi/core'
import { registerAdapters, unregisterAdapters } from '../src/adapters.js'
import { readConfig } from '../src/config.js'
import { detail } from '../src/events.js'
import { safeOutput, shownOutputs, MAX_NOTES, MAX_OUTPUT_TEXT } from '../src/hostout.js'
import { MAX_SAVED, readLibrary, readSaved, saveBody } from '../src/library.js'
import { readValues, MAX_VALUES } from '../src/values.js'
import { validateEvent } from '@qgi/core/schema'
import { readJson, vocab } from './helpers.js'

describe('host outputs', () => {
  const cfg: { id: string; labels: Record<string, string>; syntax: string }[] = [{ id: 'cypher', labels: { fr: 'Cypher FR', en: 'Cypher' }, syntax: 'cypher' }, { id: 'graphql', labels: {}, syntax: 'graphql' }]
  const tr = { outputs: () => ['cypher', 'curiosity'], translate: async () => ({ id: 'x', text: '', notes: [] }) }
  test('shown only when declared by the configuration AND the adapter', () => {
    assert.deepEqual(shownOutputs(cfg, tr, 'fr').map((o) => [o.id, o.label]), [['cypher', 'Cypher FR']])
    assert.deepEqual(shownOutputs(cfg, null, 'fr'), [])
    assert.deepEqual(shownOutputs(cfg, { outputs: () => { throw new Error('x') }, translate: tr.translate }, 'fr'), [])
    assert.deepEqual(shownOutputs(cfg, { outputs: () => 'cypher' as unknown as string[], translate: tr.translate }, 'fr'), [])
  })
  test('a host answer is bounded text, never markup', () => {
    const o = safeOutput({ text: 'x'.repeat(MAX_OUTPUT_TEXT + 10), notes: [...Array(80)].map(() => 'n'.repeat(900)), lossy: true }, 'cypher')
    assert.equal(o.text!.length, MAX_OUTPUT_TEXT)
    assert.equal(o.notes.length, MAX_NOTES)
    assert.ok(o.notes.every((n) => n.length === 500))
    assert.equal(o.lossy, true)
    const bad = safeOutput({ text: { html: '<b>' }, notes: 'x' }, 'c')
    assert.deepEqual(bad, { id: 'c', text: null, notes: [], lossy: false, supported: false })
    assert.equal(safeOutput(null, 'c').supported, false)
  })
})

describe('library', () => {
  const g = readJson('fixtures/guided-trees.automaint.json').cases[0]
  test('entries from the host are re-read: id, name, valid tree or SPARQL', () => {
    const r = readLibrary([
      { id: 'a', name: '  A ', tree: g.tree, updated_at: '2026-12-20T10:00:00Z' },
      { id: 'a', name: 'duplicate', sparql: 'ASK {}' },
      { id: '../x', name: 'bad id', sparql: 'ASK {}' },
      { id: 'b', name: '', sparql: 'ASK {}' },
      { id: 'c', name: 'bad tree', tree: { root: { var: 'bad var' } } },
      { id: 'd', name: '<img src=x onerror=alert(1)>', sparql: 'SELECT * WHERE { ?s ?p ?o }' },
      'junk', null,
    ])
    assert.deepEqual(r.items.map((x) => x.id), ['a', 'd'])
    assert.equal(r.items[0].name, 'A')
    assert.equal(r.items[0].updated, '2026-12-20')
    assert.equal(toSparql(r.items[0].tree!, vocab('en')), g.sparql)
    assert.equal(r.items[1].name, '<img src=x onerror=alert(1)>') // texte : rendu par React, jamais interprété
    assert.equal(r.skipped, 6)
    assert.equal(readLibrary('x').items.length, 0)
    assert.equal(readLibrary([...Array(MAX_SAVED + 5)].map((_, i) => ({ id: 'q' + i, name: 'n', sparql: 'ASK {}' }))).items.length, MAX_SAVED)
  })
  test('save body: bounded name, tree or SPARQL; the save event conforms to events.schema.json', () => {
    const b = saveBody('x'.repeat(300), { tree: g.tree, sparql: null })
    assert.equal(b.name.length, 200)
    assert.equal(saveBody('n', { tree: null, sparql: 'ASK {}' }, 'id1').id, 'id1')
    const d = detail.save('q1', b.name, g.tree, null)
    assert.deepEqual(validateEvent({ contract_version: '0.3.0', type: 'qgi-save', detail: d }), [])
    assert.equal(readSaved({ id: 'x', name: 'n' }), null)
  })
})

describe('proposed values', () => {
  test('bounded, deduplicated, text only', () => {
    const r = readValues({ values: [...Array(40)].map((_, i) => ({ value: 'v' + (i % 30), label: i === 0 ? '<b>x</b>' : '', is_iri: false })), truncated: false })
    assert.equal(r.values.length, MAX_VALUES)
    assert.equal(r.values[0].label, '<b>x</b>')
    assert.equal(r.values[1].label, 'v1')
    assert.equal(r.truncated, true)
    assert.deepEqual(readValues({ values: [{ value: 3 }, { value: '' }, null] }), { values: [], truncated: false })
  })
})

describe('configuration and adapters', () => {
  test('host_outputs and library are resolved with their defaults', () => {
    const { config } = readConfig({ contract_version: '0.3.0', host_outputs: [{ id: 'cypher', labels: { en: 'Cypher' } }] })
    assert.deepEqual(config!.host_outputs, [{ id: 'cypher', labels: { en: 'Cypher' }, syntax: 'text' }])
    assert.deepEqual(config!.library, { enabled: true, editable: true, competency: false })
  })
  test('translator and store methods are shape-checked', () => {
    assert.throws(() => registerAdapters('t1', { translator: { outputs: () => [] } as never }), /translator/)
    assert.throws(() => registerAdapters('t1', { store: { list: 'x' } as never }), /store\.list/)
    registerAdapters('t1', { translator: { outputs: () => [], translate: async () => ({ id: 'x', text: null, notes: [] }) }, store: { list: async () => [] } })
    unregisterAdapters('t1')
  })
})
