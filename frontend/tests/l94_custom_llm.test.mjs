// L94 : correctifs de la seconde relecture de sécurité (SEC-L93-02) côté écran : adresses affichées à l'approbation, blancs signalés.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { addressText } from '../src/screens/settings/customLlm.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')

test('SEC-L93-02 : adresse affichée par son hôte ASCII, puis son origine', () => {
  assert.equal(addressText({ url: 'https://xn--pi-7kc.openai.com', host: 'аpi.openai.com', ascii_host: 'xn--pi-7kc.openai.com', non_ascii: true, line: 4 }), 'xn--pi-7kc.openai.com (l. 4)')
  assert.equal(addressText({ url: 'https://a.example', host: 'a.example', ascii_host: 'a.example', non_ascii: false, setting: 'base_url' }), 'a.example (base_url)')
  assert.equal(addressText({ url: 'x://', host: '', ascii_host: '', non_ascii: false }), '?')
})

test('SEC-L93-02 : confirmation avec la liste des adresses ; éditeur qui montre les blancs Lo / So', () => {
  const s = src('screens/settings/CustomLlmSection.tsx')
  for (const k of ['cllm-approve-addresses', 'cllm.confirm.addresses', 'addressText']) assert.ok(s.includes(k), k)
  const re = new RegExp(src('CodeEditor.tsx').match(/SPECIAL_CHARS = \/(\[[^\]]+\])\//)[1].replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))))
  for (const ch of ['\u2800', '\u3164', '\uffa0', '\u115f', '\u1160']) assert.ok(re.test(ch), ch.codePointAt(0).toString(16))
  for (const f of ['i18n/fr.json', 'i18n/en.json']) assert.ok(JSON.parse(src(f))['cllm.confirm.addresses'].includes('{list}'), f)
})
