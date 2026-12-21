// L96 : négation, mot à la fois classe et valeur, libellé de relation écrit en entier (écran Requêtes, projet automaint, interface en anglais).
// 1. « Model not made by renault » : négation lue, relation surlignée, reprise en phrase guidée sans erreur, NOT EXISTS (D-L96-01) ;
// 2. « Part part of » : « part of » surligné d'un bloc comme relation (D-L96-03) ;
// 3. négation non appliquée : signalée sous la barre.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8896 FRONT_PORT=4896 PYTHON=python3 node tools/recette/l96_negation.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = path.join(ROOT, 'journal/L96'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8896), FP = +(process.env.FRONT_PORT || 4896)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })   // seulement les processus lancés ici
process.on('exit', killAll)
for (const port of [BP, FP]) {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
}
// plafonds du service Cloud Run (deploy/cloudrun/env.yaml), inchangés
const CAPS = { ONTOFORGE_LOCAL_STORE_SLOTS: '1', ONTOFORGE_LOCAL_STORE_MEMORY_MB: '640', ONTOFORGE_LOCAL_STORE_LOAD_SLOTS: '1', ONTOFORGE_LOCAL_STORE_MAX_TRIPLES: '50000',
  ONTOFORGE_LOCAL_STORE_MAX_UPLOAD_MB: '5', ONTOFORGE_LOCAL_STORE_TOTAL_MB: '64', ONTOFORGE_AKINATOR: '1' }
const d = mkdtempSync(path.join(tmpdir(), 'of-l96-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0', ...CAPS } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const wait = async url => { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).ok) return } catch {} await sleep(500) } throw new Error('indisponible : ' + url) }
await Promise.all([wait(`http://127.0.0.1:${BP}/api/health`), wait(`http://127.0.0.1:${FP}`)])
const B = `http://127.0.0.1:${BP}/api`, J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Automaint', sample: 'automaint' }) })).json()).id
const fd = new FormData(); fd.append('sample', 'demo'); fd.append('inference', 'none')
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: fd })
await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'en', labels: 'en', assistant: 'en' } }) })

const browser = await chromium.launch()
const out = []; const errs = []; const res = {}
const ok = (n, c, dd = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (dd ? ' :: ' + dd : '')) }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, colorScheme: 'dark', locale: 'en-GB' })
await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', 'en'); localStorage.setItem('ontoforge.search.live', JSON.stringify({ live: false, delay: 100 })) } catch {} })
const page = await ctx.newPage()
page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
try {
  await page.goto(`http://127.0.0.1:${FP}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 30000 })
  await page.locator('.qep select').selectOption('__local').catch(() => {})
  await sleep(500)
  const input = page.locator('[data-testid=qs-input]'), reading = page.locator('[data-testid=qs-reading]')
  const read = async (text, word) => {
    await input.fill(text)
    const t0 = Date.now()
    while (Date.now() - t0 < 30000 && !(await reading.innerText().catch(() => '')).includes(word)) await sleep(300)
    await sleep(2500)
    return reading.locator('mark').evaluateAll(els => els.map(e => [e.textContent, e.className]))
  }
  // --- 2. libellé de relation écrit en entier
  res.partof = await read('Part part of', 'part of')
  ok('« part of » : un seul bloc, relation', res.partof.some(([t, c]) => t === 'part of' && /relation/.test(c)), JSON.stringify(res.partof))
  // --- 3. négation non appliquée
  res.ignored = await read('Model made by renault not toyota', 'toyota')
  res.notes = (await page.locator('[data-testid=qsearch]').innerText()).replace(/\s+/g, ' ')
  ok('négation non appliquée : signalée', /not taken into account[^.]*not|ignored[^.]*not|unrecogni[sz]ed[^.]*not/i.test(res.notes), res.notes.slice(0, 500))
  // --- 1. négation d'une relation avec sa valeur
  res.neg = await read('Model not made by renault', 'renault')
  ok('« made by » surligné d\'un bloc derrière « not »', res.neg.some(([t, c]) => t === 'made by' && /relation/.test(c)), JSON.stringify(res.neg))
  await page.locator('[data-testid=qsearch]').screenshot({ path: `${SHOTS}/1-negation.png` })
  await page.click('[data-testid=qs-ai]')
  await page.waitForSelector('[data-testid=q-sentence]', { timeout: 30000 })
  await sleep(2500)
  res.sentence = (await page.locator('[data-testid=q-sentence]').innerText()).replace(/\s+/g, ' ')
  res.code = (await page.locator('.qcode-ed').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
  ok('guidé : SPARQL NOT EXISTS sur Renault', /NOT EXISTS/.test(res.code) && /brand_renault/.test(res.code), res.code.slice(0, 500))
  await page.screenshot({ path: `${SHOTS}/2-guide.png` })
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally {
  writeFileSync(path.join(OUT, 'recette.json'), JSON.stringify(res, null, 1))
  await browser.close(); killAll()
}
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
