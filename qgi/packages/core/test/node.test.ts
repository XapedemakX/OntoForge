// Chargeur facultatif `@qgi/core/node` : lecture bornée d'un fichier JSON ou YAML (analyseur YAML fourni par l'hôte).
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { readDocumentFile } from '../dist/node.js'
import { PredefinedRegistry } from '../dist/index.js'
import { readJson, vocab } from './helpers.js'

const dir = mkdtempSync(join(tmpdir(), 'qgi-node-'))
after(() => rmSync(dir, { recursive: true, force: true }))

test('JSON lu puis chargé dans le registre', async () => {
  const p = join(dir, 'q.json')
  writeFileSync(p, JSON.stringify(readJson('contracts/examples/predefined-queries.example.json')))
  const { registry, issues } = PredefinedRegistry.from(await readDocumentFile(p), { vocab })
  assert.deepEqual(issues, [])
  assert.equal(registry!.list().length, 4)
})

test('YAML : analyseur de l’hôte exigé ; taille et contenu illisible', async () => {
  const y = join(dir, 'q.yaml')
  writeFileSync(y, 'contract_version: 0.2.0\nqueries: []\n')
  await assert.rejects(readDocumentFile(y), (e: any) => e.code === 'not-configured')
  const fake = (t: string) => ({ contract_version: '0.2.0', queries: [], lines: t.split('\n').length })
  assert.deepEqual(await readDocumentFile(y, { parseYaml: fake }), { contract_version: '0.2.0', queries: [], lines: 3 })
  await assert.rejects(readDocumentFile(y, { parseYaml: () => { throw new Error('ligne 2 : secret') } }), (e: any) => e.code === 'invalid-document' && !e.message.includes('secret'))
  const big = join(dir, 'big.json')
  writeFileSync(big, ' '.repeat(300_000))
  await assert.rejects(readDocumentFile(big), (e: any) => e.code === 'too-large')
  await assert.rejects(readDocumentFile(dir), (e: any) => e.code === 'invalid-document')
})
