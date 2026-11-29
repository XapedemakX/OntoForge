// L54b: real captures of the business workshop (L57 screens) for the showcase site, en and fr, light and dark.
// Usage: cd frontend && npm run build && cd .. && node journal/L54/site/workshop-captures.mjs
// Throwaway backend (local mode, no account, mock assistant, temp data) + small front relay (SSE unbuffered) on free ports
// (never 5061). Prepares a session on the automaint sample (steps inspired by tools/recette/l57_atelier.mjs), then shoots
// the BA station and the projected view at 1440x900 → journal/L54/site/app-raw/<lang>/<theme>/{workshop-ba,workshop-projected}.png
// (not committed; site/_src/images.py converts them).
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const require = createRequire(path.join(ROOT, 'frontend/package.json'))
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const PY = process.env.PYTHON || '/home/claude/venv/bin/python'
const BP = process.env.BACKEND_PORT || 8959, FP = process.env.FRONT_PORT || 4959
const OUT = path.join(ROOT, 'journal/L54/site/app-raw')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
process.on('exit', () => procs.forEach(p => { try { p.kill() } catch {} }))
procs.push(spawn(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'], { stdio: 'ignore',
  cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: mkdtempSync(path.join(tmpdir(), 'of-site-ws-')), ONTOFORGE_LLM_PROVIDER: 'mock' } }))
const DIST = path.join(ROOT, 'frontend/dist')
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.md': 'text/markdown; charset=utf-8' }
const front = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const up = http.request({ host: '127.0.0.1', port: BP, path: req.url, method: req.method, headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); res.flushHeaders?.(); r.pipe(res) })
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() }); req.pipe(up); res.on('close', () => up.destroy()); return
  }
  let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0]))
  if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f))
}).listen(Number(FP), '127.0.0.1')
process.on('exit', () => front.close())
const base = `http://127.0.0.1:${FP}`, API = `http://127.0.0.1:${BP}/api`
for (let i = 0; i < 80; i++) { try { if ((await fetch(API + '/health')).ok) break } catch {} await sleep(500) }

const J = { 'content-type': 'application/json' }
const T = {
  en: { title: 'Work orders', goal: 'Track fleet interventions to plan vehicle downtime.', people: 'Sophie, workshop manager\nKarim, team leader\nLea, warranty manager',
    terms: ['Work order', 'Workshop slot', 'Downtime', 'Fitted part', 'Warranty claim', 'books'], def: 'Document opened by a garage when a vehicle arrives; it describes the operations carried out.', def2: 'A half day when a bay is reserved for one vehicle.', def3: 'The time a vehicle is out of service for repair.',
    q: 'Which vehicles had more than two work orders this month?', prop: ['Job sheet', 'what we print for the mechanic'], q2: ['Which warranty covers a repair?', 'the 24-month manufacturer warranty'] },
  fr: { title: 'Les ordres de travail', goal: 'Suivre les interventions du parc pour planifier les immobilisations.', people: 'Sophie, responsable atelier\nKarim, chef d\'équipe\nLéa, gestionnaire garanties',
    terms: ['Ordre de travail', 'Créneau d\'atelier', 'Immobilisation', 'Pièce posée', 'Demande de garantie', 'réserve'], def: 'Document ouvert par un garage à l\'arrivée d\'un véhicule ; il décrit les opérations réalisées.', def2: 'Une demi-journée où un pont est réservé pour un véhicule.', def3: 'Le temps pendant lequel un véhicule est hors service pour réparation.',
    q: 'Quels véhicules ont eu plus de deux ordres de travail ce mois-ci ?', prop: ['Bon de travaux', 'ce qu\'on imprime pour le mécanicien'], q2: ['Quelle garantie couvre une réparation ?', 'la garantie constructeur de 24 mois'] },
}
const browser = await chromium.launch()
const errs = []
for (const lang of ['en', 'fr']) {
  const X = T[lang]
  await fetch(API + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lang, labels: lang, assistant: lang } }) })
  const pid = (await (await fetch(API + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: lang === 'en' ? 'Fleet maintenance' : 'Maintenance parc', sample: 'automaint' }) })).json()).id
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: lang === 'en' ? 'en-GB' : 'fr-FR', colorScheme: 'light' })
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(lang + ' ' + String(e).slice(0, 160)))
  // ---- session prepared through the BA screen (same steps as the L57 recipe)
  await page.goto(`${base}/#/projet/${pid}/atelier`); await page.waitForSelector('[data-testid=ws-setup]')
  await page.click('[data-testid=ws-take]')
  await page.fill('[data-testid=ws-s-title]', X.title)
  await page.waitForSelector('[data-testid=ws-s-create]:not([disabled])', { timeout: 8000 })
  await page.fill('textarea >> nth=0', X.goal); await page.fill('textarea >> nth=1', X.people)
  await page.click('[data-testid=ws-s-create]'); await page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
  await page.click('[data-testid=ws-phase-glossary]'); await page.waitForSelector('[data-testid=ws-phase-glossary][aria-current=step]')
  for (const t of X.terms) { await page.fill('[data-testid=ws-add-term]', t); await page.press('[data-testid=ws-add-term]', 'Enter'); await page.waitForSelector(`.ws-terms li:has-text("${t}")`) }
  // define and validate three terms
  for (const [i, d] of [[0, X.def], [1, X.def2], [2, X.def3]]) {
    await page.click(`.ws-terms li:has-text("${X.terms[i]}")`)
    await page.fill('.ws-fields textarea', d); await page.click('.ws-fiche h1')
    await page.click('.ws-stepper button >> nth=2'); await sleep(300)
  }
  await page.click(`.ws-terms li:has-text("${X.terms[0]}")`)
  await page.click('[data-testid=ws-focus]'); await page.waitForSelector('[data-testid=ws-focus][aria-pressed=true]')
  await page.click('[data-testid=ws-phase-entities]'); await page.waitForSelector('[data-testid=ws-phase-entities][aria-current=step]')
  await page.click('[data-testid=ws-start]')
  await page.fill('.ws-qadd input[type=text]', X.q); await page.selectOption('.ws-qadd select', 'must'); await page.click('.ws-qadd button[type=submit]')
  await page.waitForSelector('[data-testid=ws-questions] li[data-level]')
  // promote three terms as tracked things (classes), then the link between the first two
  for (const i of [0, 1, 2]) {
    await page.click(`.ws-terms li:has-text("${X.terms[i]}")`)
    await page.click('[data-testid=ws-kind-class]'); await page.click('[data-testid=ws-promote-go]'); await page.waitForSelector('.ws-promo .ws-done')
  }
  const rel = X.terms[X.terms.length - 1]
  await page.click(`.ws-terms li:has-text("${rel}")`); await page.click('[data-testid=ws-kind-relation]')
  await page.selectOption('[data-testid=ws-pf-domain]', { label: X.terms[0] })
  await page.selectOption('[data-testid=ws-pf-range]', { label: X.terms[1] })
  await page.click('[data-testid=ws-promote-go]'); await page.waitForSelector('.ws-promo .ws-done')
  const sid = (await (await fetch(`${API}/projects/${pid}/workshop`)).json()).sessions[0].id
  // participants' proposals (pending), as a laptop participant would send them
  for (const [kind, [text, detail]] of [['term', X.prop], ['question', X.q2]]) {
    await fetch(`${API}/projects/${pid}/workshop/inbox`, { method: 'POST', headers: J, body: JSON.stringify({ kind, text, detail, name: 'Karim', session_id: sid }) })
  }
  await page.click(`.ws-terms li:has-text("${X.terms[0]}")`); await sleep(600)
  // ---- captures, light then dark
  for (const theme of ['clair', 'sombre']) {
    const dir = path.join(OUT, lang, theme); mkdirSync(dir, { recursive: true })
    await ctx.addInitScript(t => { try { localStorage.setItem('of-theme', t) } catch {} }, theme === 'sombre' ? 'dark' : 'light')
    await page.emulateMedia({ colorScheme: theme === 'sombre' ? 'dark' : 'light' })
    await page.evaluate(t => { try { localStorage.setItem('of-theme', t) } catch {} }, theme === 'sombre' ? 'dark' : 'light')
    await page.reload(); await page.waitForSelector('[data-testid=ws-screen]')
    if (!(await page.locator('[data-testid=ws-seat]').count())) { await page.click('[data-testid=ws-take]').catch(() => {}); await sleep(400) }
    await page.click(`.ws-terms li:has-text("${X.terms[0]}")`).catch(() => {}); await sleep(900)
    await page.screenshot({ path: path.join(dir, 'workshop-ba.png'), animations: 'disabled', caret: 'hide' })
    const P = await ctx.newPage(); await P.emulateMedia({ colorScheme: theme === 'sombre' ? 'dark' : 'light' })
    await P.goto(`${base}/#/projection/${pid}/${sid}`); await P.waitForSelector('[data-testid=wsp-map]'); await sleep(1500)
    await P.screenshot({ path: path.join(dir, 'workshop-projected.png'), animations: 'disabled', caret: 'hide' })
    await P.close()
    console.log(`  ${lang} ${theme}`)
  }
  await ctx.close()
}
await browser.close()
if (errs.length) console.log('page errors:', errs.slice(0, 5))
process.exit(0)
