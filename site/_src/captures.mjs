// Clean product captures for the site (no numbered markers), en and fr, light and dark.
// A throwaway backend (mock assistant, temporary data) and a small relay serving the built front run on free local ports.
//   PYTHON=<venv python> DIST=<built front> RAW_DIR=<work folder> node site/_src/captures.mjs [name,name]
//   RAW_DIR=<work folder> python3 -I site/_src/images.py        → WebP files in site/assets/img/app/
// Raw PNG files stay in RAW_DIR, outside the repository.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const PY = process.env.PYTHON || 'python3', DIST = path.resolve(process.env.DIST || path.join(ROOT, 'frontend/dist'))
if (!process.env.RAW_DIR) { console.error('RAW_DIR is required'); process.exit(2) }
const OUT = path.resolve(process.env.RAW_DIR), ONLY = process.argv[2]?.split(',')
const BP = Number(process.env.BACKEND_PORT || 8961), FP = Number(process.env.FRONT_PORT || 4961)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const wants = n => !ONLY || ONLY.includes(n)
const LANGS = (process.env.LANGS || 'en,fr').split(',')

const data = mkdtempSync(path.join(tmpdir(), 'of-site-'))
const api = spawn(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'], { stdio: 'ignore', cwd: path.join(ROOT, 'backend'),
  env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_RATE_GLOBAL_PER_MIN: '100000', ONTOFORGE_RATE_HEAVY_PER_MIN: '100000' } })
process.on('exit', () => api.kill()); for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(1))
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff' }
http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    const up = http.request({ host: '127.0.0.1', port: BP, path: req.url, method: req.method, headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); res.flushHeaders(); r.pipe(res) })
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() }); req.pipe(up); res.on('close', () => up.destroy()); return
  }
  let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0]))
  if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f))
}).listen(FP, '127.0.0.1')
const base = `http://127.0.0.1:${FP}`, API = `http://127.0.0.1:${BP}/api`
for (let i = 0; i < 80; i++) { try { if ((await fetch(API + '/health')).ok) break } catch {} await sleep(500) }

const send = async (method, url, body, headers = {}) => {
  const form = body instanceof FormData
  const r = await fetch(API + url, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), ...headers }, body: form ? body : JSON.stringify(body) })
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${(await r.text()).slice(0, 200)}`)
  return r.json()
}
const newProject = async name => (await send('POST', '/projects', { name, sample: 'automaint' })).id

const TXT = {
  en: {
    question: 'models made by Renault or Toyota', fleet: 'Fleet maintenance', title: 'Work orders', goal: 'Track repairs to plan vehicle downtime.',
    people: 'Sophie, workshop manager\nKarim, team leader\nLea, warranty manager',
    groups: [['Work order', ['Work order', 'Job sheet', 'Repair ticket']], ['Vehicle', ['Vehicle', 'Fleet car']], ['Workshop slot', ['Workshop slot', 'Reserved bay']]],
    links: ['concerns', 'books'], singles: [['event', 'Vehicle returned to the driver'], ['question', 'Who approves the closing?'], ['irritant', 'Everything is typed twice'], ['rule', 'No repair without a signed quote']],
    def: 'Document opened by a garage when a vehicle arrives; it describes the operations carried out.',
  },
  fr: {
    question: 'modèles fabriqués par Renault ou Toyota', fleet: 'Maintenance du parc', title: 'Les ordres de travail', goal: 'Suivre les réparations pour planifier les immobilisations.',
    people: 'Sophie, responsable atelier\nKarim, chef d\'équipe\nLéa, gestionnaire garanties',
    groups: [['Ordre de travail', ['Ordre de travail', 'Bon de travaux', 'Fiche de réparation']], ['Véhicule', ['Véhicule', 'Voiture du parc']], ['Créneau d\'atelier', ['Créneau d\'atelier', 'Pont réservé']]],
    links: ['concerne', 'réserve'], singles: [['event', 'Véhicule rendu au conducteur'], ['question', 'Qui valide la clôture ?'], ['irritant', 'Tout est saisi deux fois'], ['rule', 'Pas de réparation sans devis signé']],
    def: 'Document ouvert par un garage à l\'arrivée d\'un véhicule ; il décrit les opérations réalisées.',
  },
}

const browser = await chromium.launch(), errs = []
async function open(lang, theme, phone = false) {
  const ctx = await browser.newContext({ locale: lang === 'fr' ? 'fr-FR' : 'en-GB', colorScheme: theme === 'sombre' ? 'dark' : 'light',
    ...(phone ? { viewport: { width: 400, height: 860 }, deviceScaleFactor: 2.26, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 }) })
  await ctx.addInitScript(() => { try { for (const [k, v] of [['ontoforge.tour.done', '1'], ['ontoforge.tour.offer', '1'], ['ontoforge.ed.legend', 'closed'], ['ontoforge.side', 'closed']]) localStorage.setItem(k, v) } catch {}
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.ag-fab{visibility:hidden !important}'; document.head.append(s) }) })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(`${lang} ${theme} ${String(e).slice(0, 160)}`))
  return { ctx, page }
}
async function shoot(page, lang, theme, name, clip) {
  await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 7000 }).catch(() => {})
  await page.mouse.move(0, 0); await sleep(300)
  const dir = path.join(OUT, lang, theme); mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: path.join(dir, name + '.png'), animations: 'disabled', caret: 'hide', ...(clip && { clip }) }); console.log(' ', lang, theme, name)
}
async function goto(page, pid, route, wait = 1300) {
  await page.goto('about:blank'); await page.goto(`${base}/#/projet/${pid}/${route}`, { waitUntil: 'load' })
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {}); await sleep(wait)
}
// The model diagram has a random layout: load it a few times and keep the one with the least overlap between labels
async function calmDiagram(page, load) {
  const overlap = () => page.evaluate(() => {
    const cy = [...document.querySelectorAll('div')].map(d => d._cyreg?.cy).find(Boolean); if (!cy) return 1e9
    const b = cy.nodes().map(n => n.renderedBoundingBox({ includeLabels: true })); let sum = 0
    b.forEach((p, i) => b.slice(i + 1).forEach(q => { sum += Math.max(0, Math.min(p.x2, q.x2) - Math.max(p.x1, q.x1)) * Math.max(0, Math.min(p.y2, q.y2) - Math.max(p.y1, q.y1)) }))
    return sum
  })
  let best = Infinity
  for (let i = 0; i < 16; i++) {   // the first 8 set the bar, then the first layout as good is kept
    await load(); const o = await overlap()
    if (o === 0 || (i >= 8 && o <= best * 1.05)) return
    best = Math.min(best, o)
  }
}
const PLAIN = [['ontologie', 2600], ['carte-metier', 2600], ['conformite', 1300], ['modele', 2600]]

for (const lang of LANGS) {
  const X = TXT[lang]
  await send('PUT', '/settings', { language: { ui: lang, labels: lang, assistant: lang } })
  const pid = await newProject('AutoMaint'), neo = await newProject('AutoMaint')
  for (const target of ['curiosity', 'neo4j']) await send('POST', `/projects/${pid}/analyze?target=${target}`, {}).catch(() => {})
  const demo = new FormData(); demo.append('sample', 'demo'); await send('POST', `/projects/${pid}/store/load`, demo)
  await send('PUT', `/projects/${neo}`, { ...(await (await fetch(`${API}/projects/${neo}`)).json()), target: 'neo4j' })
  await send('POST', `/projects/${neo}/analyze?target=neo4j`, {}).catch(() => {})

  // Data Therapy session: created in the screen (it takes the pen), then filled through the API with the same seat
  let wall
  if (wants('workshop-ba') || wants('workshop-projected')) {
    const wpid = await newProject(X.fleet), { ctx, page } = await open(lang, 'clair')
    let seat; page.on('request', r => { seat = r.headers()['x-workshop-seat'] || seat })
    await goto(page, wpid, 'atelier'); await page.click('[data-testid=ws-take]')
    await page.fill('[data-testid=ws-s-title]', X.title); await page.waitForSelector('[data-testid=ws-s-create]:not([disabled])')
    await page.fill('textarea >> nth=0', X.goal); await page.fill('textarea >> nth=1', X.people)
    await page.click('[data-testid=ws-s-create]'); await page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
    await page.click('[data-testid=ws-phase-discovery]'); await page.waitForSelector('[data-testid=wb-wall]'); await page.click('[data-testid=ws-start]'); await sleep(500)
    const W = `/projects/${wpid}/workshop`, H = { 'x-workshop-seat': seat }
    const sid = (await (await fetch(API + W)).json()).sessions[0].id, groups = [], GX = [40, 520, 520], GY = [40, 40, 300]
    for (const [i, [name, notes]] of X.groups.entries()) {
      const ids = []
      for (const [j, text] of notes.entries()) ids.push((await send('POST', W + '/board/notes', { session_id: sid, nature: 'thing', text, name: ['Karim', 'Sophie', 'Lea'][j], x: GX[i] + j * 120, y: GY[i] + 40 }, H)).id)
      groups.push(await send('POST', W + '/board/groups', { session_id: sid, name, x: GX[i], y: GY[i], note_ids: ids }, H))
    }
    for (const [i, [nature, text]] of X.singles.entries()) {
      const n = await send('POST', W + '/board/notes', { session_id: sid, nature, text, name: 'Karim', x: 60 + (i % 2) * 170, y: 280 + Math.floor(i / 2) * 150 }, H)
      if (nature === 'question') await send('POST', `${W}/board/notes/${n.id}/to-item`, {}, H)
    }
    for (const [i, label] of X.links.entries()) await send('POST', W + '/board/links', { session_id: sid, label, source: { kind: 'group', id: groups[0].id }, target: { kind: 'group', id: groups[i + 1].id } }, H)
    for (const g of groups) await send('POST', `${W}/board/groups/${g.id}/to-term`, {}, H)
    wall = { ctx, page, wpid, sid }
  }

  for (const theme of ['clair', 'sombre']) {
    const { ctx, page } = await open(lang, theme)
    for (const [name, ms] of PLAIN) if (ONLY ? ONLY.includes(name) : true) {
      await goto(page, pid, name, ms)
      if (name === 'modele') {   // on a computer: the table of node types with their labels, key and properties, under the tabs
        await page.setViewportSize({ width: 1280, height: 1500 }); await sleep(600)
        const y = await page.evaluate(() => [...document.querySelectorAll('main table')].pop().getBoundingClientRect().top)
        await shoot(page, lang, theme, name, { x: 56, y: Math.round(y) - 66, width: 1224, height: 690 }); await page.setViewportSize({ width: 1280, height: 800 }); continue
      }
      if (name === 'carte-metier') { await page.locator('button', { hasText: lang === 'fr' ? 'Tout voir' : 'Fit' }).first().click().catch(() => {}); await sleep(500); await page.mouse.move(130, 150); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -100); await sleep(150) } }
      await shoot(page, lang, theme, name)
    }
    if (wants('analyse')) {
      await goto(page, pid, 'analyse')
      // open the only lost rule, then its finding: the two options and the recommendation become visible
      await page.locator('button, summary, [role=button]').filter({ hasText: 'O06' }).first().click({ timeout: 4000 }).catch(e => errs.push('analyse ' + String(e).slice(0, 80))); await sleep(900)
      await shoot(page, lang, theme, 'analyse')
    }
    if (wants('exports')) {
      await goto(page, pid, 'exports'); await page.getByText('Schema.cs', { exact: true }).first().click().catch(() => {}); await sleep(900)
      await page.evaluate(() => { document.querySelector('.cm-scroller').scrollTop = 330 }); await sleep(400)
      await shoot(page, lang, theme, 'exports')
    }
    if (wants('ogs')) {
      await goto(page, neo, 'exports'); await page.check('[data-testid=ogs-fmt-yaml]'); await page.click('[data-testid=ogs-make]')
      await page.waitForSelector('[data-testid=ogs-preview] .cm-content'); await sleep(900)
      await page.evaluate(() => document.querySelector('[data-testid=ogs]').scrollIntoView({ block: 'start' }))
      await shoot(page, lang, theme, 'ogs')
    }
    if (wants('requete')) { await page.setViewportSize({ width: 1280, height: 660 }); await query(page, lang, theme, pid, 'requete') }
    await ctx.close()

    const m = await open(lang, theme, true)
    for (const [name, ms] of [...PLAIN, ['exports', 1300], ['analyse', 1500]]) if (wants(name) || wants('m-' + name)) { if (name === 'modele') await calmDiagram(m.page, () => goto(m.page, pid, name, 1500)); else await goto(m.page, pid, name, ms); await shoot(m.page, lang, theme, 'm-' + name) }
    if (wants('requete')) await query(m.page, lang, theme, pid, 'm-requete')
    if (wants('ogs')) {
      await goto(m.page, neo, 'exports'); await m.page.click('[data-testid=ogs-make]'); await m.page.waitForSelector('[data-testid=ogs-preview] .cm-content'); await sleep(900)
      await m.page.evaluate(() => document.querySelector('[data-testid=ogs] .pane').scrollIntoView({ block: 'start' }))
      await shoot(m.page, lang, theme, 'm-ogs')
    }
    await m.ctx.close()

    if (wall) {
      const dark = theme === 'sombre'
      await wall.page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' }); await wall.page.reload(); await wall.page.waitForSelector('[data-testid=wb-wall]'); await sleep(1500)
      await shoot(wall.page, lang, theme, 'workshop-ba')
      const P = await wall.ctx.newPage(); await P.emulateMedia({ colorScheme: dark ? 'dark' : 'light' })
      await P.goto(`${base}/#/projection/${wall.wpid}/${wall.sid}`); await P.setViewportSize({ width: 1280, height: 700 }); await P.waitForSelector('[data-testid=wsp-wall]'); await sleep(1500)
      await shoot(P, lang, theme, 'workshop-projected'); await P.close()
    }
  }
  if (wall) await wall.ctx.close()
}
// Query screen, free search: the typed sentence, the words it understood, the SPARQL and the rows
async function query(page, lang, theme, pid, name) {
  await goto(page, pid, 'requetes'); await page.waitForSelector('[data-testid=qs-input]')
  await page.click('[data-testid=qs-input]'); await page.keyboard.type(TXT[lang].question, { delay: 15 }); await sleep(1800)
  await page.keyboard.press('Enter'); await sleep(3000)
  await page.evaluate(() => document.querySelector('[data-testid=qsearch]').scrollIntoView({ block: 'start' }))
  await shoot(page, lang, theme, name)
}
await browser.close()
if (errs.length) console.log('page errors:', errs.slice(0, 8))
process.exit(0)
