// L90 : fournisseurs LLM par code (lots/L90.md, CA-14). Logique pure de l'écran, et branchements (sélecteurs, éditeur Python, i18n).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { badEnv, badRequirement, editorErrors, extraText, featureFrom, parseEnv, parseExtra, shortSha, statusOf } from '../src/screens/settings/customLlm.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')

test('drapeau : seul { enabled: true } allume la section', () => {
  assert.equal(featureFrom({ enabled: true }), true)
  for (const x of [null, undefined, {}, { enabled: 'true' }, { enabled: 1 }, 'x']) assert.equal(featureFrom(x), false)
})

test('état : à approuver, périmé, approuvé éteint, actif', () => {
  assert.equal(statusOf({ approved: false, approval_stale: false, enabled: false }), 'pending')
  assert.equal(statusOf({ approved: false, approval_stale: true, enabled: true }), 'stale')
  assert.equal(statusOf({ approved: true, approval_stale: false, enabled: false }), 'approved')
  assert.equal(statusOf({ approved: true, approval_stale: false, enabled: true }), 'active')
})

test('variables : noms seulement, doublons retirés, préfixe ONTOFORGE_ refusé', () => {
  assert.deepEqual(parseEnv('AWS_REGION, AWS_REGION\nAWS_ACCESS_KEY_ID;'), ['AWS_REGION', 'AWS_ACCESS_KEY_ID'])
  assert.deepEqual(badEnv(['AWS_REGION', 'aws', 'ONTOFORGE_SECRET_KEY']), ['aws', 'ONTOFORGE_SECRET_KEY'])
})

test('réglages non secrets : clé = valeur, nombres et booléens', () => {
  const x = parseExtra('base_url = https://a.example/v1\nn = 3\nflag = true\nbad line')
  assert.deepEqual(x, { base_url: 'https://a.example/v1', n: 3, flag: true })
  assert.equal(extraText(x), 'base_url = https://a.example/v1\nn = 3\nflag = true')
})

test('liste de packages : URL, option, chemin refusés d\'avance', () => {
  for (const l of ['-e .', 'https://x/y.whl', '../a', 'pkg @ https://x', 'a;b']) assert.equal(badRequirement(l), true, l)
  for (const l of ['boto3', 'boto3==1.35.0', '# commentaire', '', 'requests[socks]>=2.0']) assert.equal(badRequirement(l), false, l)
})

test('diagnostics : seules les erreurs à ligne connue vont dans l\'éditeur ; empreinte courte', () => {
  assert.deepEqual(editorErrors([{ severity: 'error', line: 3, message: 'x' }, { severity: 'error', line: null, message: 'y' }, { severity: 'warning', line: 2, message: 'z' }]), [{ line: 3, message: 'x' }])
  assert.equal(shortSha('a'.repeat(64)), 'a'.repeat(12))
})

test('branchements : éditeur Python, section dans l\'onglet LLM, sélecteurs par projet, case de portée', () => {
  assert.match(src('CodeEditor.tsx'), /ext === 'py'/)
  assert.match(src('screens/settings/Settings.tsx'), /<CustomLlmSection \/>/)
  assert.match(src('screens/assistant/index.tsx'), /aapi\.status\(p\.id\)/)
  assert.match(src('assistant-global/AssistantDock.tsx'), /aapi\.status\(p\?\.id\)/)
  assert.match(src('screens/assistant/aapi.ts'), /project_id=/)
  const s = src('screens/settings/CustomLlmSection.tsx')
  assert.match(s, /cllm\.shared/)
  assert.match(s, /approve\(pid, cur\.id, cur\.sha256, cur\.fingerprint\)/, 'on approuve l\'empreinte du code enregistré et de sa configuration (L93)')
  assert.match(s, /canApprove\(cur, dirty, diags\)/, 'pas d\'approbation d\'un brouillon non enregistré (L93 : ni d\'un code en erreur)')
  assert.match(s, /disabled=\{busy \|\| !approvable\}/)
})

test('i18n : toutes les clés cllm.* utilisées existent en fr et en', () => {
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  const used = new Set([...src('screens/settings/CustomLlmSection.tsx').matchAll(/t\('(cllm\.[\w.]*\w)'/g)].map(m => m[1]))
  for (const k of ['pending', 'stale', 'approved', 'active']) used.add('cllm.status.' + k)
  for (const k of ['echo', 'openai_compat', 'bedrock', 'lambda']) used.add('cllm.template.' + k)
  for (const k of used) { assert.ok(k in fr, 'fr ' + k); assert.ok(k in en, 'en ' + k) }
  assert.ok('collab.act.llm_custom' in fr && 'collab.act.llm_custom' in en)
})
