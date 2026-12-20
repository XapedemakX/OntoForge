// L79: two more clean product captures for the showcase site, same recipe as journal/L54/site/app-captures.mjs:
// throwaway backend (mock assistant, temp data and local store), built front on free ports, automaint sample.
//  - requete: Query screen, guided search built from a typed question, run on the local test triplestore (demo data), result columns
//  - ogs: Exports screen with Neo4j as target, OGS panel generated in YAML (preview)
// Usage: cd frontend && npm run build && cd .. && LANG_UI=fr node journal/L79/site/app-captures.mjs (then LANG_UI=en)
// Output: journal/L79/site/app-raw/<lang>/<theme>/{requete,ogs}.png (1440x900) and m-*.png (400 css px at 2.26x),
// then RAW_DIR=journal/L79/site/app-raw python3 -I site/_src/images.py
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
const PY = process.env.PYTHON || 'python3'
const BP = process.env.BACKEND_PORT || 8979, FP = process.env.FRONT_PORT || 4979
const OUT = path.join(ROOT, 'journal/L79/site/app-raw')
const LANG = process.env.LANG_UI || 'fr'
const DSF = Number(process.env.MOBILE_DSF || 2.26)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (cmd, args, o) => { const p = spawn(cmd, args, { stdio: 'ignore', ...o }); procs.push(p); return p }
const stopAll = () => procs.forEach(p => { try { p.kill() } catch {} })
process.on('exit', stopAll)
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
const data = mkdtempSync(path.join(tmpdir(), 'of-l79-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_AKINATOR: '' } })
run(process.execPath, [path.join(ROOT, 'frontend/node_modules/vite/bin/vite.js'), 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend') })
for (let i = 0; i < 80; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 80; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }

const J = { 'content-type': 'application/json' }
await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: LANG, labels: LANG, assistant: LANG } }) })
const mk = async name => (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name, sample: 'automaint' }) })).json()).id
// one project for the Query screen (Curiosity, the default target), one with Neo4j as target for the OGS panel
const qpid = await mk('AutoMaint')
const fd = new FormData(); fd.append('sample', 'demo')
const st = await fetch(`${B}/projects/${qpid}/store/load`, { method: 'POST', body: fd })
if (!st.ok) throw new Error('store load ' + st.status)
const opid = await mk('AutoMaint')
const proj = await (await fetch(`${B}/projects/${opid}`)).json()
const put = await fetch(`${B}/projects/${opid}`, { method: 'PUT', headers: J, body: JSON.stringify({ ...proj, target: 'neo4j' }) })
if (!put.ok) throw new Error('target neo4j ' + put.status)
await fetch(`${B}/projects/${opid}/analyze?target=neo4j`, { method: 'POST' }).catch(() => {})

const QUESTION = LANG === 'fr' ? 'quels modèles sont fabriqués par renault ?' : 'which model is made by renault ?'
const L = LANG === 'fr' ? { run: 'Exécuter' } : { run: 'Run' }
const browser = await chromium.launch()
const errs = []
async function prep(ctx) {
  await ctx.route(`${base}/api/**`, r => r.continue({ url: r.request().url().replace(base, `http://127.0.0.1:${BP}`) }))
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.ed.legend', 'closed') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 160)))
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'button.ag-fab,.ag-fab{visibility:hidden !important}'; document.head.append(s) }))
  return page
}
async function queryShot(page, file, mobile) {
  await page.goto(`${base}/#/projet/${qpid}/requetes`, { waitUntil: 'load' })
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 20000 })
  await page.click('[data-testid=qs-input]'); await page.keyboard.type(QUESTION, { delay: 15 })
  await sleep(1500); await page.waitForFunction(() => !document.querySelector('[data-testid=qsearch] [aria-busy=true]'), null, { timeout: 15000 }).catch(() => {})
  await page.waitForSelector('[data-testid=qs-ai]:not([disabled])', { timeout: 20000 }).catch(async () => { await page.screenshot({ path: file.replace('.png', '-debug.png') }); throw new Error('guided not available') })
  await page.click('[data-testid=qs-ai]')
  await page.waitForSelector('.qbuilder', { timeout: 10000 })
  await sleep(800)
  await page.click(`.qrun button:has-text("${L.run}")`)
  await page.waitForSelector('.qres tbody tr, .qres-anchor .qcards > *, .qres-anchor [role=table]', { timeout: 20000 }).catch(() => console.log('  (no result rows seen)'))
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {}); await sleep(1200)
  // back to the top of the screen: mode switch, guided sentence, then columns and results below
  await page.evaluate(m => { document.querySelectorAll('*').forEach(x => { if (x.scrollTop > 0) x.scrollTop = 0 }); window.scrollTo(0, 0)
    // scroll the app's own scroll container (never the document, which would shift the shell) so the mode switch sits at the top
    const q = document.querySelector('.qmode')
    for (let el = q?.parentElement; el && el !== document.body; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) { el.scrollTop += q.getBoundingClientRect().top - el.getBoundingClientRect().top - 14; break }
    }
    window.scrollTo(0, 0) }, mobile)
  await page.mouse.move(0, 0); await sleep(300)
  await sleep(400)
  await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' })
}
async function ogsShot(page, file, mobile) {
  await page.goto(`${base}/#/projet/${opid}/exports`, { waitUntil: 'load' })
  await page.waitForSelector('[data-testid=ogs-make]', { timeout: 20000 })
  await page.check('[data-testid=ogs-fmt-yaml]')
  await page.click('[data-testid=ogs-make]')
  await page.waitForSelector('[data-testid=ogs-preview] .cm-content', { timeout: 20000 })
  await sleep(1200)
  // phone: the useful top crop (about 620 css px) starts at the YAML preview; computer: whole panel, preview at the bottom
  await page.evaluate(m => { const el = m ? document.querySelector('[data-testid=ogs] .pane') : document.querySelector('[data-testid=ogs]'); el?.scrollIntoView({ block: 'start' }); const sc = document.scrollingElement; if (!m) { /* leave a little air above the panel */ document.querySelectorAll('*').forEach(x => { if (x.scrollTop > 0 && x.contains(el)) x.scrollTop -= 16 }) } }, mobile)
  await page.mouse.move(0, 0); await sleep(500)
  await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' })
}
for (const theme of ['clair', 'sombre']) {
  const dir = path.join(OUT, LANG, theme); mkdirSync(dir, { recursive: true })
  const common = { colorScheme: theme === 'sombre' ? 'dark' : 'light', locale: LANG === 'fr' ? 'fr-FR' : 'en-GB' }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...common })
  const page = await prep(ctx)
  await queryShot(page, path.join(dir, 'requete.png'), false); console.log('  ' + theme + ' requete')
  await ogsShot(page, path.join(dir, 'ogs.png'), false); console.log('  ' + theme + ' ogs')
  await ctx.close()
  const m = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true, ...common })
  const mp = await prep(m)
  await queryShot(mp, path.join(dir, 'm-requete.png'), true); console.log('  ' + theme + ' m-requete')
  await ogsShot(mp, path.join(dir, 'm-ogs.png'), true); console.log('  ' + theme + ' m-ogs')
  await m.close()
}
await browser.close()
if (errs.length) { console.log('page errors:', errs.slice(0, 5)); stopAll(); process.exit(1) }
stopAll(); process.exit(0)
