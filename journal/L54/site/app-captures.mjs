// L54: clean product captures for the showcase site (no numbered markers), light and dark.
// Usage: node journal/L54/site/app-captures.mjs   (front built: cd frontend && npm run build)
// Throwaway backend (mock assistant, temp data) + vite preview on free ports (never 5061); automaint sample.
// Output: journal/L54/site/app-raw/<lang>/<theme>/<name>.png (desktop 1440x900, mobile m-*.png 400x860 css at MOBILE_DSF),
// then converted by site/_src/images.py. MOBILE_ONLY=1 skips the desktop shots.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const require = createRequire(path.join(ROOT, 'frontend/package.json'))
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const PY = process.env.PYTHON || '/home/claude/venv/bin/python'
const BP = process.env.BACKEND_PORT || 8954, FP = process.env.FRONT_PORT || 4954
const OUT = path.join(ROOT, 'journal/L54/site/app-raw')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (cmd, args, o) => { const p = spawn(cmd, args, { stdio: 'ignore', ...o }); procs.push(p); return p }
const stopAll = () => procs.forEach(p => { try { p.kill() } catch {} })
process.on('exit', stopAll)
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: mkdtempSync(path.join(tmpdir(), 'of-site-')), ONTOFORGE_LLM_PROVIDER: 'mock' } })
run(process.execPath, [path.join(ROOT, 'frontend/node_modules/vite/bin/vite.js'), 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend') })
for (let i = 0; i < 80; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 80; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }

const J = { 'content-type': 'application/json' }
const LANG = process.env.LANG_UI || 'fr'
await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: LANG, labels: LANG, assistant: LANG } }) })
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'AutoMaint', sample: 'automaint' }) })).json()).id
// run the analysis once so the arbitration and target model screens have content
for (const target of ['curiosity', 'neo4j']) await fetch(`${B}/projects/${pid}/analyze`, { method: 'POST', headers: J, body: JSON.stringify({ target }) }).catch(() => {})

const SHOTS = [
  ['tableau', 'tableau'], ['ontologie', 'ontologie'], ['carte-metier', 'carte-metier'], ['ontologie-liste', 'liste'],
  ['conformite', 'conformite'], ['shacl', 'shacl'], ['shapes', 'shapes'], ['analyse', 'analyse'], ['modele', 'modele'],
  ['exports', 'exports'], ['versions', 'versions'], ['requetes', 'requetes'], ['assistant', 'assistant'],
]
const browser = await chromium.launch()
const errs = []
for (const theme of ['clair', 'sombre']) {
  const dir = path.join(OUT, LANG, theme); mkdirSync(dir, { recursive: true })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme === 'sombre' ? 'dark' : 'light', locale: LANG === 'fr' ? 'fr-FR' : 'en-GB' })
  await ctx.route(`${base}/api/**`, r => r.continue({ url: r.request().url().replace(base, `http://127.0.0.1:${BP}`) }))
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.ed.legend', 'closed') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(theme + ' ' + String(e).slice(0, 140)))
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'button.ag-fab{visibility:hidden !important}'; document.head.append(s) }))
  if (!process.env.MOBILE_ONLY) for (const [route, name] of SHOTS) {
    await page.goto(`${base}/#/projet/${pid}/${route}`, { waitUntil: 'load' })
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
    await sleep(route === 'ontologie' || route === 'carte-metier' || route === 'modele' ? 2500 : 1200)
    await page.screenshot({ path: path.join(dir, name + '.png'), animations: 'disabled', caret: 'hide' })
    console.log('  ' + theme + ' ' + name)
  }
  // mobile arbitration (400 px)
  const m = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: Number(process.env.MOBILE_DSF || 2), isMobile: true, hasTouch: true, colorScheme: theme === 'sombre' ? 'dark' : 'light', locale: LANG === 'fr' ? 'fr-FR' : 'en-GB' })
  await m.route(`${base}/api/**`, r => r.continue({ url: r.request().url().replace(base, `http://127.0.0.1:${BP}`) }))
  await m.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } catch {} })
  const mp = await m.newPage()
  await mp.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'button.ag-fab,.ag-fab{visibility:hidden !important}'; document.head.append(s) }))
  for (const [route, name] of ['ontologie', 'carte-metier', 'conformite', 'exports', 'analyse', 'modele'].map(r => [r, 'm-' + r])) {
    await mp.goto(`${base}/#/projet/${pid}/${route}`, { waitUntil: 'load' })
    await mp.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {}); await sleep(1500)
    await mp.screenshot({ path: path.join(dir, name + '.png'), animations: 'disabled', caret: 'hide' })
    console.log('  ' + theme + ' ' + name)
  }
  await m.close(); await ctx.close()
}
await browser.close()
if (errs.length) console.log('page errors:', errs.slice(0, 5))
stopAll(); process.exit(0)
