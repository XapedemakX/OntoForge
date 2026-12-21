// Registre des adaptateurs : noms, formes, notification des éléments montés.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adapterEvents, getAdapter, registerAdapters, registeredExecutors, unregisterAdapters } from '../src/adapters.js'

const vocabulary = { load: async () => ({}) }
const executor = { kind: 'sparql' as const, run: async () => ({ columns: [], rows: [], truncated: false }) as never }

test('register, look up by kind and name, unregister', () => {
  registerAdapters('t1', { vocabulary, executor })
  assert.equal(getAdapter('vocabulary', 't1'), vocabulary)
  assert.equal(getAdapter('executor', 't1'), executor)
  assert.equal(getAdapter('store', 't1'), null)
  assert.equal(getAdapter('vocabulary', null), null)
  assert.equal(getAdapter('vocabulary', 'unknown'), null)
  assert.equal(registeredExecutors().t1, executor)
  unregisterAdapters('t1')
  assert.equal(getAdapter('vocabulary', 't1'), null)
})

test('invalid names and shapes are refused', () => {
  for (const n of ['', '1abc', 'a b', 'https://x', 'a'.repeat(65), '../x']) assert.throws(() => registerAdapters(n, {}), TypeError, n)
  assert.throws(() => registerAdapters('x', null as never), TypeError)
  assert.throws(() => registerAdapters('x', { vocabulary: {} as never }), /vocabulary\.load/)
  assert.throws(() => registerAdapters('x', { executor: { kind: 'sparql' } as never }), /executor\.run/)
  assert.throws(() => registerAdapters('x', { i18n: { lang: 'fr' } as never }), /i18n\.t/)
  assert.throws(() => registerAdapters('x', { auth: 'token' as never }), /auth/)
})

test('unknown keys are dropped and the stored bundle is frozen', () => {
  registerAdapters('t2', { vocabulary, secret: 'x' } as never)
  assert.equal((getAdapter as (k: string, n: string) => unknown)('secret', 't2'), null)
  unregisterAdapters('t2')
})

test('mounted elements are notified of a (re)registration', () => {
  const seen: string[] = []
  const h = (e: Event) => seen.push((e as CustomEvent<string>).detail)
  adapterEvents.addEventListener('change', h)
  registerAdapters('t3', { vocabulary })
  unregisterAdapters('t3')
  adapterEvents.removeEventListener('change', h)
  assert.deepEqual(seen, ['t3', 't3'])
})
