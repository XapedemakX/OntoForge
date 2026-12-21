// L84 : résultats gardés, sorties de l'hôte, bibliothèque, aperçu en graphe, valeurs proposées, configuration et adaptateurs.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { parse, stepsToLogic, toSparql } from '@qgi/core'
import { registerAdapters, unregisterAdapters } from '../src/adapters.js'
import { readConfig } from '../src/config.js'
import { detail } from '../src/events.js'
import { buildGraph, MAX_EDGES, MAX_NODES } from '../src/graph.js'
import { safeOutput, shownOutputs, MAX_NOTES, MAX_OUTPUT_TEXT } from '../src/hostout.js'
import { isGood, keptReason } from '../src/kept.js'
import { MAX_SAVED, readLibrary, readSaved, saveBody } from '../src/library.js'
import { fromTree } from '../src/guided.js'
import { readValues, MAX_VALUES } from '../src/values.js'
import { validateEvent } from '@qgi/core/schema'
import { AM, readJson, vocab } from './helpers.js'

describe('kept results (L68 R6 behaviour)', () => {
  const good = { text: 'models made by Renault' }
  const run = { ran: true, busy: false, rows: 3, forText: 'x' }
  test('nothing kept without a previous good result or for the same sentence', () => {
    assert.equal(keptReason(null, { text: 'a', tree: null, widened: false }, run), null)
    assert.equal(keptReason(good, { text: good.text, tree: null, widened: true }, run), null)
  })
  test('sentence not understood (no tree, or widened): kept', () => {
    assert.equal(keptReason(good, { text: 'models made by Ren', tree: null, widened: false }, run), 'nomatch')
    assert.equal(keptReason(good, { text: 'models made by Renault xx', tree: {}, widened: true }, run), 'nomatch')
  })
  test('understood but empty run for this very sentence: kept; still running or another sentence: not kept', () => {
    const an = { text: 'models made by Renault and Fiat', tree: {}, widened: false }
    assert.equal(keptReason(good, an, { ran: true, busy: false, rows: 0, forText: an.text }), 'empty')
    assert.equal(keptReason(good, an, { ran: true, busy: true, rows: 0, forText: an.text }), null)
    assert.equal(keptReason(good, an, { ran: true, busy: false, rows: 0, forText: 'other' }), null)
    assert.equal(keptReason(good, an, { ran: true, busy: false, rows: 2, forText: an.text }), null)
  })
  test('a good result needs a full tree and at least one row', () => {
    assert.equal(isGood({ tree: {}, widened: false }, 1), true)
    assert.equal(isGood({ tree: {}, widened: true }, 4), false)
    assert.equal(isGood({ tree: null, widened: false }, 4), false)
    assert.equal(isGood({ tree: {}, widened: false }, 0), false)
  })
})

describe('free search tree opened in guided search', () => {
  test('every fixture sentence with a tree opens in the guided editor (core stepsToLogic, then fromTree)', () => {
    const v = vocab('en')
    let n = 0
    for (const c of readJson('fixtures/free-sentences.automaint.json').cases) {
      const a = parse(c.text, v, { lang: c.lang })
      if (!a.tree) continue
      const lf = stepsToLogic(a.tree_logic) ?? stepsToLogic(a.tree)
      assert.ok(lf, c.id)
      const d = fromTree(lf.tree, v)
      assert.ok(d, c.id)
      n += 1
    }
    assert.ok(n >= 60)
  })
})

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

describe('graph preview', () => {
  const uri = (v: string) => ({ type: 'uri' as const, value: AM + v })
  test('layers by column, edges between neighbouring IRIs of a row, deduplicated', () => {
    const g = buildGraph(['m', 'b', 'n'], [{ m: uri('m1'), b: uri('b1'), n: { type: 'literal', value: 'x' } }, { m: uri('m2'), b: uri('b1') }, { m: uri('m1'), b: uri('b1') }])!
    assert.deepEqual(g.columns, ['m', 'b'])
    assert.equal(g.nodes.length, 3)
    assert.equal(g.edges.length, 2)
    assert.ok(g.nodes.every((n) => n.x >= 0 && n.y >= 0 && n.x <= g.width && n.y <= g.height))
  })
  test('no IRI: no graph; bounded nodes and edges', () => {
    assert.equal(buildGraph(['x'], [{ x: { type: 'literal', value: 'a' } }]), null)
    const rows = [...Array(500)].map((_, i) => ({ a: uri('a' + i), b: uri('b' + (i % 300)) }))
    const g = buildGraph(['a', 'b'], rows)!
    assert.equal(g.nodes.length, MAX_NODES)
    assert.ok(g.edges.length <= MAX_EDGES)
    assert.equal(g.truncated, true)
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
