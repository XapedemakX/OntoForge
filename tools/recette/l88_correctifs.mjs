// L88 : recette des deux corrections de la recherche guidée, de bout en bout (backend jetable, front buildé, ports uniques) :
//  1. « mann » (données de démo, interface en français) est cherché dans la propriété de nom PROPRE à la classe (brandName) et trouve Mann-Filter ;
//  2. la liste à cocher du guidé écrit « Renault » et non « brand_renault ».
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8988 FRONT_PORT=4988 PYTHON=python3 node tools/recette/l88_correctifs.mjs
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
const OUT = path.join(ROOT, 'journal/L88'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8988), FP = +(process.env.FRONT_PORT || 4988)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })   // seulement nos processus
process.on('exit', killAll)
for (const port of [BP, FP]) if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
const d = mkdtempSync(path.join(tmpdir(), 'of-l88-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'], { cwd: path.join(ROOT, 'backend'),
  env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const wait = async url => { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).ok) return } catch {} await sleep(500) } throw new Error('indisponible : ' + url) }
await Promise.all([wait(`http://127.0.0.1:${BP}/api/health`), wait(`http://127.0.0.1:${FP}`)])
const J = { 'content-type': 'application/json' }
const B = `http://127.0.0.1:${BP}/api`
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l88', sample: 'automaint' }) })).json()).id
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
  // 1. « mann » en français, sur les données de démo : la barre cherche brandName et trouve Mann-Filter (API : lignes)
  const live = await (await fetch(`${B}/projects/${pid}/query/search/live`, { method: 'POST', headers: J, body: JSON.stringify({ text: 'marque mann', lang: 'fr', endpoint: { kind: 'local' } }) })).json()
  const names = (live.result?.rows ?? []).map(r => Object.values(r).map(x => x.value).join(' ')).join(' ')
  results.mann = { sparql: live.sparql, rows: live.result?.rows?.length, names }
  ok('mann : SPARQL sur brandName, pas displayName', /am:brandName/.test(live.sparql) && !/am:displayName/.test(live.sparql), live.sparql)
  ok('mann : une marque trouvée (Mann-Filter)', live.result?.rows?.length === 1 && /mann_filter/.test(names), names)
  { const { ctx, page } = await open()
    const g = await toGuided(page, 'marque mann'); results.mannGuide = g
    ok('mann : le guidé écrit « nom de la marque », pas « nom affiché »', /mann/i.test(g.sentence) && !/nom affiché/i.test(g.sentence), g.sentence)
    await page.screenshot({ path: `${SHOTS}/apres-mann-guide.png`, clip: { x: 236, y: 60, width: 1204, height: 600 } }).catch(() => {}); await ctx.close() }
  // 2. liste à cocher : « Renault » et non « brand_renault »
  { const { ctx, page } = await open()
    const g = await toGuided(page, 'vehicle model made by renault or toyota'); results.liste = g
    const all = (g.sentence + ' ' + g.checks.join(' '))
    ok('liste : aucun identifiant brand_… affiché', !/brand_/.test(all), all)
    ok('liste : Renault et Toyota écrits (phrase)', /Renault/.test(g.sentence) && /Toyota/.test(g.sentence), g.sentence)
    ok('liste : cases cochées au libellé', g.checks.length === 0 || (g.checks.some(x => /Renault/.test(x)) && g.checks.some(x => /Toyota/.test(x))), g.checks.join(', '))
    await page.screenshot({ path: `${SHOTS}/apres-liste-guide.png`, clip: { x: 236, y: 60, width: 1204, height: 700 } }).catch(() => {}); await ctx.close() }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally {
  writeFileSync(path.join(OUT, 'resultats-apres.json'), JSON.stringify(results, null, 1))
  await browser.close(); killAll()
}
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
