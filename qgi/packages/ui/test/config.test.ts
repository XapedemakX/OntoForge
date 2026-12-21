// Configuration : attribut JSON ou objet, validée par config.schema.json, valeurs par défaut, refus des formes dangereuses.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { CONTRACT_VERSION } from '@qgi/core'
import { MAX_CONFIG_CHARS, readConfig } from '../src/config.js'
import { QGI, readJson } from './helpers.js'

test('absent config gives the documented defaults', () => {
  for (const input of [undefined, null, '', '   ']) {
    const { config, issues } = readConfig(input)
    assert.deepEqual(issues, [])
    assert.equal(config!.contract_version, CONTRACT_VERSION)
    assert.deepEqual(config!.modes, ['search', 'guided', 'free'])
    assert.deepEqual(config!.live, { enabled: false, delay_ms: 300, user_adjustable: true })
    assert.equal(config!.limits.rows, 100)
    assert.equal(config!.limits.live_rows, 200)
    assert.equal(config!.theme.scheme, 'auto')
    assert.equal(config!.providers.vocabulary, 'default')
    assert.equal(config!.endpoints, null)
    assert.equal(config!.predefined_queries, null)
  }
})

test('every example configuration of the contract is accepted (attribute text and object)', () => {
  const dir = join(QGI, 'contracts', 'examples')
  const files = readdirSync(dir).filter((f) => f.startsWith('config.') && f.endsWith('.json'))
  assert.ok(files.length >= 4)
  for (const f of files) {
    const doc = readJson(`contracts/examples/${f}`)
    assert.deepEqual(readConfig(JSON.stringify(doc)).issues, [], f)
    assert.deepEqual(readConfig(doc).issues, [], f)
  }
})

test('the applied configuration is detached from the host object', () => {
  const doc: any = { contract_version: '0.3.0', modes: ['guided'] }
  const { config } = readConfig(doc)
  doc.modes.push('free')
  assert.deepEqual(config!.modes, ['guided'])
})

test('invalid or dangerous configurations are refused as a whole, with paths', () => {
  const bad: [unknown, string][] = [
    ['{not json', 'invalid-json'],
    ['[1,2]', 'object-expected'],
    ['x'.repeat(MAX_CONFIG_CHARS + 1), 'too-large'],
  ]
  for (const [input, msg] of bad) {
    const r = readConfig(input)
    assert.equal(r.config, null)
    assert.equal(r.issues[0].message, msg)
  }
  const refused: Record<string, unknown>[] = [
    { contract_version: '1.0.0' }, // majeure inconnue
    { contract_version: '0.3.0', password: 'x' }, // champ inconnu (aucun secret accepté)
    { contract_version: '0.3.0', read_only: false },
    { contract_version: '0.3.0', modes: ['search', 'devinette'] },
    { contract_version: '0.3.0', theme: { tokens: { color: 'red' } } },
    { contract_version: '0.3.0', theme: { tokens: { '--qgi-bg': 'red;} body{display:none' } } },
    { contract_version: '0.3.0', endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'http://169.254.169.254/latest' }] },
    { contract_version: '0.3.0', endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'https://u:p@example.org/q' }] },
    { contract_version: '0.3.0', endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'https://example.org/q', headers: { Authorization: 'Bearer x' } }] },
    { contract_version: '0.3.0', predefined_queries: '../secrets.yaml' },
    { contract_version: '0.3.0', providers: { vocabulary: 'default', url: 'https://example.org' } },
  ]
  for (const doc of refused) {
    const r = readConfig(doc)
    assert.equal(r.config, null, JSON.stringify(doc).slice(0, 120))
    assert.ok(r.issues.length > 0)
    assert.ok(r.issues.every((i) => typeof i.path === 'string'))
  }
})

test('endpoint keys are passed through only when present', () => {
  const doc = readJson('contracts/examples/config.endpoints.json')
  const { config } = readConfig(doc)
  assert.equal(config!.endpoints!.default_endpoint, 'catalogue')
  assert.equal((config!.endpoints!.endpoints as unknown[]).length, 2)
  assert.equal(config!.predefined_queries, 'queries/predefined.yaml')
})
