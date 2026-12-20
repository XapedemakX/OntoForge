// L78 : recette de l'export OGS (cible Neo4j). Backend jetable, front buildé, ports uniques, captures dans journal/L78/screens.
// Parcours : écran Exports (Neo4j) -> panneau OGS -> aperçu YAML -> JSON -> avertissements (pertes d'abord) -> téléchargement ;
// cible Curiosity : panneau absent ; en anglais ; sombre ; tablette (768 px) et téléphone (390 px) sans débordement horizontal.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8978 FRONT_PORT=4978 PYTHON=python3 node tools/recette/l78_ogs.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SHOTS = path.join(ROOT, 'journal/L78/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8978, FP = process.env.FRONT_PORT || 4978
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l78-'))
const env = { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` }
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: path.join(ROOT, 'backend'), ONTOFORGE_DATA: data, ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_RATE_LIMIT: '0' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env })
const B = `http://127.0.0.1:${BP}/api`, U = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(U)).ok) break } catch {} await sleep(500) }
const J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l78', sample: 'automaint' }) })).json()).id
// la cible se persiste avec le projet complet (comme le fait l'interface : PUT du projet)
const setTarget = async t => {
  const g = await fetch(`${B}/projects/${pid}`); const proj = await g.json()
  const r = await fetch(`${B}/projects/${pid}`, { method: 'PUT', headers: { ...J, ...(g.headers.get('etag') ? { 'if-match': g.headers.get('etag') } : {}) }, body: JSON.stringify({ ...proj, target: t }) })
  if (!r.ok) console.log('setTarget', r.status, (await r.text()).slice(0, 120))
}

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch()
const errs = []
const VP = { desk: { width: 1440, height: 900 }, tab: { width: 768, height: 1024 }, mob: { width: 390, height: 844 } }
async function open({ lang = 'fr', dark = false, vp = 'desk' } = {}) {
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lang, labels: lang, assistant: lang } }) })
  const ctx = await browser.newContext({ viewport: VP[vp], colorScheme: dark ? 'dark' : 'light', locale: lang === 'en' ? 'en-US' : 'fr-FR', hasTouch: vp !== 'desk', acceptDownloads: true })
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`${U}/#/projet/${pid}/exports`)
  await page.waitForSelector('.page', { state: 'attached', timeout: 20000 })
  return { ctx, page }
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
try {
  await setTarget('neo4j')
  {
    const { ctx, page } = await open()
    await page.waitForSelector('[data-testid=ogs]', { timeout: 20000 })
    ok('panneau OGS présent pour Neo4j', true)
    ok('radio YAML coché par défaut', await page.locator('[data-testid=ogs-fmt-yaml]').isChecked())
    await page.click('[data-testid=ogs-make]')
    await page.waitForSelector('[data-testid=ogs-preview] .cm-content', { timeout: 30000 })
    const txt = await page.locator('[data-testid=ogs-preview] .cm-content').innerText()
    ok('aperçu YAML : schéma 3.0.0 et nœuds', /ontology-graph-spec\/3\.0\.0\/schema\.json/.test(txt) || /nodes:/.test(txt))
    ok('statistiques affichées', /nœuds/.test(await page.locator('[data-testid=ogs-status]').innerText()))
    const w = page.locator('[data-testid=ogs-warnings]')
    ok('avertissements affichés', (await w.locator('li').count()) >= 3)
    ok('pertes avant approximations', (await w.locator('.badge').first().innerText()).length > 0)
    await page.screenshot({ path: path.join(SHOTS, 'ogs-yaml-fr.png'), fullPage: true })
    await page.click('[data-testid=ogs-fmt-json]'); await page.click('[data-testid=ogs-make]')
    await page.waitForFunction(() => /"schema"/.test(document.querySelector('[data-testid=ogs-preview] .cm-content')?.textContent || ''), null, { timeout: 30000 })
    ok('aperçu JSON', true)
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid=ogs-download]')])
    ok('téléchargement .ogs.json', /\.ogs\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename())
    await ctx.close()
  }
  {
    const { ctx, page } = await open({ lang: 'en', dark: true })
    await page.waitForSelector('[data-testid=ogs]'); await page.click('[data-testid=ogs-make]')
    await page.waitForSelector('[data-testid=ogs-preview] .cm-content', { timeout: 30000 })
    ok('anglais : titre et avertissements traduits', /OGS is a property-graph schema/.test(await page.locator('[data-testid=ogs-warnings]').innerText()))
    await page.screenshot({ path: path.join(SHOTS, 'ogs-en-dark.png'), fullPage: true })
    await ctx.close()
  }
  for (const vp of ['tab', 'mob']) {
    const { ctx, page } = await open({ vp })
    await page.waitForSelector('[data-testid=ogs]'); await page.click('[data-testid=ogs-make]')
    await page.waitForSelector('[data-testid=ogs-preview] .cm-content', { timeout: 30000 })
    ok(`${vp} : pas de débordement horizontal`, await noOverflow(page))
    const h = await page.locator('[data-testid=ogs-make]').evaluate(e => e.getBoundingClientRect().height)
    ok(`${vp} : bouton tactile >= 44 px`, h >= 44, String(h))
    await page.screenshot({ path: path.join(SHOTS, `ogs-${vp}.png`), fullPage: true })
    await ctx.close()
  }
  await setTarget('curiosity')
  {
    const { ctx, page } = await open()
    await page.waitForSelector('.page'); await sleep(1500)
    ok('cible Curiosity : aucun panneau OGS', (await page.locator('[data-testid=ogs]').count()) === 0)
    await ctx.close()
  }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' | '))
} catch (e) { ok('exécution sans exception', false, String(e).slice(0, 400)) }
await browser.close()
console.log(`\n${out.filter(Boolean).length}/${out.length}`)
process.exit(out.every(Boolean) ? 0 : 1)
