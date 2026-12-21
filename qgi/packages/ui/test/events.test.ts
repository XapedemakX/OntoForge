// Événements : chaque `detail` construit par le composant est conforme à events.schema.json ; bornes ; bubbles + composed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateEvent } from '@qgi/core/schema'
import { ERROR_CODES, EVENT_TYPES, detail, emit, envelope, type QgiEventType } from '../src/events.js'
import { readJson } from './helpers.js'

const ok = (type: QgiEventType, d: object) => assert.deepEqual(validateEvent(envelope(type, d)), [], `${type} ${JSON.stringify(d).slice(0, 200)}`)

test('event names and error codes are those of the contract', () => {
  const schema = readJson('contracts/events.schema.json')
  assert.deepEqual([...EVENT_TYPES].sort(), [...schema.properties.type.enum].sort())
  assert.deepEqual([...ERROR_CODES].sort(), [...schema.$defs.error.properties.code.enum].sort())
})

test('every detail builder produces a conforming event', () => {
  ok('qgi-ready', detail.ready(['search', 'guided'], '0.1.0'))
  ok('qgi-mode-change', detail.modeChange('search', 'guided'))
  ok('qgi-query-change', detail.queryChange({ mode: 'search', text: 'x', tree: { root: { var: 'm' } }, sparql: 'SELECT * WHERE {}', unmatched: ['zorglub'] }))
  ok('qgi-query-change', detail.queryChange({ mode: 'guided', tree: null, sparql: null }))
  ok('qgi-run-start', detail.runStart('r1', true))
  ok('qgi-results', detail.results('r1', { columns: ['a'], rows: [{}, {}], truncated: true, total: 10, elapsed_ms: 3 }))
  ok('qgi-results', detail.results('r1', { columns: [], rows: [], truncated: false, total: -1 as number, elapsed_ms: NaN }))
  ok('qgi-error', detail.error('r1', 'read-only', 'refusée', 400))
  ok('qgi-error', detail.error(null, 'secret-leak', 'x'.repeat(2000), 1.5))
  ok('qgi-vocabulary-loaded', detail.vocabularyLoaded({ source: 'automaint', classes: 1, relations: 2, attributes: 3, values: 4, truncated: false }))
  ok('qgi-individuals-loaded', detail.individualsLoaded('https://e.org/C', 3, null, true, false))
  ok('qgi-individual-ambiguous', detail.individualAmbiguous('renault', 'https://e.org/C', 1))
})

test('details are bounded and never carry result rows', () => {
  const long = 'é'.repeat(400) + '😀'.repeat(10)
  const q = detail.queryChange({ mode: 'search', text: long }) as { text: string }
  assert.equal(Array.from(q.text).length, 300)
  const r = detail.results('r', { columns: ['a'], rows: [{ a: { type: 'literal', value: 'secret' } }], truncated: false })
  assert.equal(JSON.stringify(r).includes('secret'), false)
  assert.equal((r as { row_count: number }).row_count, 1)
  const e = detail.error('r', 'not-a-code', 'm')
  assert.equal((e as { code: string }).code, 'internal')
})

test('emit dispatches a CustomEvent that bubbles and is composed', () => {
  const t = new EventTarget()
  const got: CustomEvent[] = []
  t.addEventListener('qgi-ready', (e) => { got.push(e as CustomEvent) })
  emit(t, 'qgi-ready', detail.ready(['search'], '0.1.0'))
  assert.equal(got.length, 1)
  assert.equal(got[0].bubbles, true)
  assert.equal(got[0].composed, true)
  assert.deepEqual(got[0].detail, { modes: ['search'], version: '0.1.0' })
})
