// L89 : recette des correctifs de la revue de sécurité (SEC-L87-01, 02, 04) et du départage du nom, de bout en bout (backend jetable, front buildé, ports uniques) :
//  1. un mot inconnu de 250 caractères ne donne ni erreur ni 500 : note de repli, « Reprendre en phrase guidée » accepté ;
//  2. « a . . . z » n'émet plus de suite ambiguë et répond vite ; « \u0041 » tapé est cherché tel quel (arbre guidé) ;
//  3. « marque mann » en français et en anglais : brandName.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8989 FRONT_PORT=4989 PYTHON=python3 node tools/recette/l89_correctifs.mjs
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
const OUT = path.join(ROOT, 'journal/L89'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8989), FP = +(process.env.FRONT_PORT || 4989)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })   // seulement nos processus
process.on('exit', killAll)
for (const port of [BP, FP]) if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
const d = mkdtempSync(path.join(tmpdir(), 'of-l89-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'], { cwd: path.join(ROOT, 'backend'),
  env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const wait = async url => { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).ok) return } catch {} await sleep(500) } throw new Error('indisponible : ' + url) }
await Promise.all([wait(`http://127.0.0.1:${BP}/api/health`), wait(`http://127.0.0.1:${FP}`)])
const J = { 'content-type': 'application/json' }
const B = `http://127.0.0.1:${BP}/api`
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l89', sample: 'automaint' }) })).json()).id
const fd = new FormData(); fd.append('sample', 'demo'); fd.append('inference', 'none')
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: fd })
await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'fr', labels: 'fr', assistant: 'fr' } }) })

const browser = await chromium.launch()
const results = {}; const out = []; const errs = []
const ok = (n, c, dd = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (dd ? ' :: ' + dd : '')) }
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, colorScheme: 'light', locale: 'fr-FR' })
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', 'fr'); localStorage.setItem('ontoforge.search.live', JSON.stringify({ live: false, delay: 100 })) } catch {} })
  const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`http://127.0.0.1:${FP}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 30000 })
  return { ctx, page }
}
async function toGuided(page, text) {
  await page.fill('[data-testid=qs-input]', text); await sleep(2500)
  await page.click('[data-testid=qs-ai]')
  await page.waitForSelector('[data-testid=q-sentence]', { timeout: 30000 }); await sleep(2200)
  const sentence = (await page.locator('[data-testid=q-sentence]').innerText()).replace(/\s+/g, ' ')
  const checks = await page.locator('.qchk-i').allInnerTexts()
  const rows = await page.locator('.qf').evaluateAll(els => els.map(e => [...e.querySelectorAll('select')].map(s => s.selectedOptions[0]?.textContent).join(' | ')))
  return { sentence, checks, rows }
}
try {
  const post = (u, b) => fetch(B + u, { method: 'POST', headers: J, body: JSON.stringify(b) })
  // 1. mot inconnu de 250 caractères
  const long = 'vehicle model made by renault or toyota or ' + 'w'.repeat(250)
  const r1 = await post(`/projects/${pid}/query/search/parse`, { text: long, lang: 'en' }); const j1 = await r1.json()
  results.long = { status: r1.status, notes: j1.notes_detail?.map(n => n.code) }
  ok('mot de 250 caractères : 200, pas 500', r1.status === 200, String(r1.status))
  ok('mot de 250 caractères : repli annoncé (result_widened, widened)', j1.notes_detail?.some(n => n.code === 'result_widened') && j1.widened === true, JSON.stringify(results.long))
  const live = await (await post(`/projects/${pid}/query/search/live`, { text: long, lang: 'en', endpoint: { kind: 'local' } })).json()
  ok('mot de 250 caractères : exécution sans erreur', live.run_error === null && !!live.sparql, String(live.run_error))
  // 2. suite « a . . . z » : réponse rapide, plus de suite ambiguë
  const t0 = Date.now()
  const r2 = await post(`/projects/${pid}/query/search/live`, { text: 'vehicle model made by a . . . . . . . . . z', lang: 'en', endpoint: { kind: 'local' } }); const j2 = await r2.json()
  ok('suite « a . . . z » : 200, sans « \\s+.\\s+ », rapide', r2.status === 200 && !(j2.sparql || '').includes('\\\\s+.\\\\s+') && Date.now() - t0 < 5000, `${Date.now() - t0} ms`)
  // 3. antislash-u tapé en valeur d'un arbre guidé : cherché tel quel (jamais lu « A »)
  const guided = { root: { var: 'brand', class_iri: 'https://w3id.org/ontoforge/automaint#Brand' }, steps: [], select: [{ var: 'brand' }], limit: 5,
    filters: [{ var: 'brand', kind: 'equals', property_iri: 'https://w3id.org/ontoforge/automaint#brandName', value: '\\u0041', fold: false }] }
  const r3 = await post(`/projects/${pid}/query/build`, { guided }); const j3 = await r3.json(); results.u = { status: r3.status, sparql: j3.sparql }
  ok('antislash-u : SPARQL accepté, valeur non décodée', r3.status === 200 && (j3.sparql || '').includes('\\\\\\u0075') && !(j3.sparql || '').includes('"\\u0041"'), String(j3.sparql).slice(-160))
  // 4. nom : brandName dans les deux langues
  for (const [text, lang] of [['marque mann', 'fr'], ['brand mann', 'en']]) {
    const l = await (await post(`/projects/${pid}/query/search/live`, { text, lang, endpoint: { kind: 'local' } })).json()
    ok(`nom (${lang}) : brandName et une marque trouvée`, /am:brandName/.test(l.sparql) && !/am:displayName/.test(l.sparql) && l.result?.rows?.length === 1, l.sparql)
  }
  // 5. écran : la phrase longue se reprend en phrase guidée
  { const { ctx, page } = await open()
    const g = await toGuided(page, long); results.guide = g
    ok('écran : phrase guidée affichée', /renault/i.test(g.sentence), g.sentence.slice(0, 200))
    ok('écran : pas de « Valeur trop longue »', (await page.locator('text=/Valeur trop longue/').count()) === 0)
    await page.screenshot({ path: `${SHOTS}/apres-mot-long-guide.png`, clip: { x: 236, y: 60, width: 1204, height: 600 } }).catch(() => {}); await ctx.close() }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally {
  writeFileSync(path.join(OUT, 'resultats-apres.json'), JSON.stringify(results, null, 1))
  await browser.close(); killAll()
}
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
