// Code livré et sources : pas d'évaluation dynamique, pas de HTML injecté, pas de logique métier dupliquée, aucune origine
// externe dans la démonstration ; version et poids.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { VERSION } from '../src/version.js'
import { UI } from './helpers.js'

const BUNDLE = join(UI, 'dist', 'qgi-view.js')
const LITE = join(UI, 'dist', 'qgi-view-lite.js')
const SPLIT = join(UI, 'dist', 'split')
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p] })
}
const SRC = files(join(UI, 'src'))

const DYNAMIC = [/\beval\(/, /new Function\b/, /\bFunction\(\s*["'`]/, /document\.write\(/, /importScripts\(/, /setTimeout\(\s*["'`]/]

// L84 : seuils de poids (minifié, gzip) ; complet = React + CodeMirror 6 + cœur ; léger = sans CodeMirror (relevés en L99 : lecture d’un endpoint, écran d’initialisation, Devinette ; D-L99-03)
for (const [name, file, maxMin, maxGz, cm] of [
  ['full', BUNDLE, 860, 275, true], ['lite', LITE, 535, 168, false], ['split main', join(SPLIT, 'qgi-view.js'), 535, 168, false],
] as const) {
  test(`${name} bundle: no dynamic evaluation, weight bounded, CodeMirror ${cm ? 'included' : 'absent'}`, () => {
    assert.ok(existsSync(file), 'npm run build')
    const js = readFileSync(file, 'utf8')
    for (const bad of DYNAMIC) assert.ok(!bad.test(js), String(bad))
    const gz = gzipSync(Buffer.from(js)).length
    assert.ok(js.length < maxMin * 1024, `minifié ${js.length}`)
    assert.ok(gz < maxGz * 1024, `gzip ${gz}`)
    assert.equal(js.includes('cm-lineNumbers'), cm) // classe propre à CodeMirror (absente de styles.ts)
    assert.ok(existsSync(file + '.LEGAL.txt'), 'avis de licence des dépendances')
  })
}

test('split build: the editor chunk is separate, loaded by a relative dynamic import only', () => {
  const chunks = readdirSync(SPLIT).filter((f) => /^qgi-view-editor-[A-Z0-9]+\.js$/.test(f))
  assert.ok(chunks.length >= 1)
  const main = readFileSync(join(SPLIT, 'qgi-view.js'), 'utf8')
  for (const m of main.matchAll(/import\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) assert.match(m[1], /^\.\/qgi-view-editor-[A-Z0-9]+\.js$/)
  for (const c of chunks) for (const bad of DYNAMIC) assert.ok(!bad.test(readFileSync(join(SPLIT, c), 'utf8')), c + ' ' + String(bad))
})

test('sources never inject HTML, never set inline style attributes, never render a link', () => {
  for (const f of SRC) {
    const s = readFileSync(f, 'utf8')
    for (const bad of [/dangerouslySetInnerHTML/, /\.innerHTML\b/, /outerHTML/, /insertAdjacentHTML/, /setAttribute\(\s*['"]style/, /\bhref=/, /<a\s/, /\beval\(/, /new Function/]) {
      assert.ok(!bad.test(s), `${f} : ${bad}`)
    }
  }
})

test('no business logic is re-implemented in the UI (it all comes from @qgi/core)', () => {
  const owned = /export (function|const) (parse|tokenize|toSparql|validateTree|osa|fold|tolerance|stem|suggest|accentRegex|bind|queryForm|forceLimit)\b/
  for (const f of SRC) {
    const s = readFileSync(f, 'utf8')
    assert.ok(!owned.test(s), f)
    assert.ok(!/REGEX\(|FILTER\(|SELECT DISTINCT/.test(s), `${f} : SPARQL écrit à la main`)
    assert.ok(!/stop_words|STOP\s*=/.test(s), `${f} : mots vides recopiés`)
  }
})

test('version matches package.json; the demo references no external origin', () => {
  assert.equal(JSON.parse(readFileSync(join(UI, 'package.json'), 'utf8')).version, VERSION)
  for (const f of files(join(UI, 'demo'))) {
    const s = readFileSync(f, 'utf8')
    const ext = [...s.matchAll(/https?:\/\/[^\s"'`)<]+/g)].map((m) => m[0]).filter((u) => !u.startsWith('https://example.invalid/'))
    assert.deepEqual(ext, [], f)
    assert.ok(!/<script>|<style>|\sstyle=|\son[a-z]+=/i.test(s.replace(/'<img[^']*'|"><svg[^']*'|'<b[^']*'/g, '')) || f.endsWith('.js'), f)
  }
})
