// L93 : correctifs de la relecture de sécurité de L90 côté écran (SEC-L90-01, 05, 06, 10). Logique pure et branchements.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { badEnv, blockedFrom, canApprove } from '../src/screens/settings/customLlm.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')

test('SEC-L90-01 : raison du refus lue seulement si elle a la bonne forme', () => {
  assert.equal(blockedFrom({ enabled: false, blocked: 'noauth' }), 'noauth')
  for (const x of [null, {}, { blocked: 1 }, { blocked: '<b>x</b>' }, { blocked: 'x'.repeat(40) }]) assert.equal(blockedFrom(x), '')
})

test('SEC-L90-05 : approbation seulement sur le code enregistré, sans erreur de diagnostic', () => {
  const p = { approved: false }
  assert.equal(canApprove(p, false, []), true)
  assert.equal(canApprove(p, true, []), false)
  assert.equal(canApprove(p, false, [{ severity: 'error', line: 3, message: 'caractère Unicode bidirectionnel' }]), false)
  assert.equal(canApprove(p, false, [{ severity: 'warning', line: 3, message: 'x' }]), true)
  assert.equal(canApprove({ approved: true }, false, []), false)
  assert.equal(canApprove(undefined, false, []), false)
})

test('SEC-L90-05 : éditeur avec caractères spéciaux visibles, confirmation d\'approbation avec empreintes', () => {
  assert.match(src('CodeEditor.tsx'), /highlightSpecialChars\(\{ addSpecialChars: SPECIAL_CHARS \}\)/)
  const s = src('screens/settings/CustomLlmSection.tsx')
  for (const k of ['cllm-approve-confirm', 'cllm-approve-reviewed', 'cur.fingerprint', 'cllm.confirm.config', 'disabled={busy || !reviewed}']) assert.ok(s.includes(k), k)
  assert.match(src('screens/settings/customLlmApi.ts'), /\{ sha256, fingerprint \}/)
})

test('SEC-L90-06 : variables de pip, de Python et des mandataires refusées comme au serveur', () => {
  assert.deepEqual(badEnv(['AWS_REGION', 'PIP_INDEX_URL', 'HTTPS_PROXY', 'PYTHONPATH', 'NO_PROXY', 'PROXY_HOST']), ['PIP_INDEX_URL', 'HTTPS_PROXY', 'PYTHONPATH', 'NO_PROXY'])
})
