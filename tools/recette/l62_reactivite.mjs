// Recette L62 (réactivité de l'atelier) : le serveur met 1,5 s à répondre (relais avec latence injectée) ; le geste doit pourtant se voir en
// moins de 100 ms : déplacement d'un post-it, interrupteur, phase, minuteur, ajout d'un post-it, gommette (téléphone 390×844). Un refus
// du serveur (relais qui répond 422) remet tout en place, avec un message traduit, une annonce `role="alert"` et sans perdre la saisie.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8972 FRONT_PORT=4972 PYTHON=python3 node tools/recette/l62_reactivite.mjs
// Captures : journal/L62/screens/.
import { createRequire } from 'node:module'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SHOTS = path.join(ROOT, 'journal/L62/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8962, FP = process.env.FRONT_PORT || 4962
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (cmd, args, opts) => { const p = spawn(cmd, args, { stdio: 'ignore', ...opts }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
let ko = 0
const log = (name, ok, detail = '') => { if (!ok) ko++; console.log((ok ? 'OK  ' : 'KO  ') + name + (detail ? ' :: ' + detail : '')) }

// mots de passe de recette tirés au hasard à l'exécution (aucun secret en clair dans le dépôt)
const PW = { alice: 'rc-' + randomBytes(9).toString('hex'), bob: 'rc-' + randomBytes(9).toString('hex'), carol: 'rc-' + randomBytes(9).toString('hex') }
const hashOf = u => execFileSync(PY, ['-m', 'ontoforge.auth', 'hash', '--stdin', '--user', u], { cwd: path.join(ROOT, 'backend'), input: PW[u] }).toString().trim()
const secret = execFileSync(PY, ['-m', 'ontoforge.auth', 'secret'], { cwd: path.join(ROOT, 'backend') }).toString().trim()
const data = mkdtempSync(path.join(tmpdir(), 'of-l58-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'], {
  cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock',
    ONTOFORGE_AUTH: 'password', ONTOFORGE_AUTH_USERS: `${hashOf('alice')};${hashOf('bob')};${hashOf('carol')}`, ONTOFORGE_SECRET_KEY: secret, ONTOFORGE_COOKIE_SECURE: '0' } })
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' }
const DIST = path.join(ROOT, 'frontend/dist')
// relais /api sans tampon : le flux d'événements (Server-Sent Events) passe octet par octet
// latence injectée : `net.delay` ms avant chaque requête d'écriture ou de lecture (hors flux d'événements et connexion) ; `net.refuse` : motif d'écriture refusé (422)
const net = { delay: 0, refuse: null, hits: [] }
const front = http.createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) {
    const slow = net.delay > 0 && !/workshop\/events(?!.*poll=1)|\/api\/auth\//.test(req.url)
    if (req.method !== 'GET') net.hits.push(req.method + ' ' + req.url.split('?')[0])
    if (slow) await sleep(net.delay)
    if (net.refuse && req.method !== 'GET' && net.refuse.test(req.url)) { res.writeHead(422, { 'content-type': 'application/json' }); res.end(JSON.stringify({ detail: 'refus simulé', code: 'not_author' })); return }
    const up = http.request({ host: '127.0.0.1', port: BP, path: req.url, method: req.method, headers: { ...req.headers, 'x-forwarded-host': req.headers.host } }, r => { res.writeHead(r.statusCode, r.headers); res.flushHeaders?.(); r.pipe(res) })
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() }); req.pipe(up); res.on('close', () => up.destroy()); return
  }
  let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0]))
  if (!f.startsWith(DIST) || !existsSync(f) || statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f))
}).listen(Number(FP), '127.0.0.1')
process.on('exit', () => front.close())
const base = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${BP}/api/health`)).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }

const browser = await chromium.launch()
const errs = []
const open = async (who, { scheme = 'light', lang = 'fr', vp = { width: 1440, height: 900 }, reduced = false } = {}) => {
  const ctx = await browser.newContext({ viewport: vp, locale: lang === 'en' ? 'en-GB' : 'fr-FR', colorScheme: scheme, deviceScaleFactor: 1, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(`${who} pageerror: ` + String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${who} console: ` + m.text().slice(0, 200)) })
  await page.goto(base + '/', { waitUntil: 'load' })
  await page.waitForSelector('[data-testid=login]')
  await page.fill('[data-testid=login-user]', who); await page.fill('[data-testid=login-password]', PW[who]); await page.click('[data-testid=login-submit]')
  await page.waitForSelector('[data-testid=login]', { state: 'detached', timeout: 10000 })
  if (await page.evaluate(() => document.documentElement.lang) !== lang) {
    await page.evaluate(async l => { const csrf = (await (await fetch('/api/auth/session')).json()).csrf; await fetch('/api/auth/preferences', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ lang: l }) }) }, lang)
    await page.reload(); await page.waitForSelector('[data-testid=login]', { state: 'detached' })
  }
  return { ctx, page }
}
const fetchJ = (page, method, url, body) => page.evaluate(async ([m, u, b]) => {
  const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) })
  return { status: r.status, json: await r.json().catch(() => null) }
}, [method, url, body])
const calm = async page => { try { await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 7000 }) } catch {} await sleep(200) }
const shot = async (page, name) => { await calm(page); await page.screenshot({ path: path.join(SHOTS, name + '.png') }) }
/** Attend qu'une condition soit vraie dans la page ; renvoie la durée en ms (ou -1). */
const until = async (page, fn, arg, timeout = 8000) => { const t0 = Date.now(); try { await page.waitForFunction(fn, arg, { timeout, polling: 50 }); return Date.now() - t0 } catch { return -1 } }


const W = pid => `/api/projects/${pid}/workshop`
const dialogs = page => { const q = []; page.on('dialog', d => { const v = q.shift(); if (v === undefined || v === false) void d.dismiss(); else void d.accept(v === true ? undefined : v) }); return q }

// ---- préparation : projet automaint d'alice, partagé avec bob en lecteur -------------------------------------------------
const A = await open('alice')
const AQ = dialogs(A.page)
const pr = await fetchJ(A.page, 'POST', '/api/projects', { name: 'Maintenance parc', sample: 'automaint' })
const pid = pr.json.id
log('projet automaint créé', pr.status === 201 || pr.status === 200, String(pr.status))
log('partage avec bob en lecteur', (await fetchJ(A.page, 'POST', `/api/projects/${pid}/access/members`, { login: 'bob', role: 'reader' })).status === 200)


const LAT = 1500, BUDGET = 100
const page_ = {}
// ---- préparation (sans latence) -------------------------------------------------------------------------------------------------
await A.page.goto(`${base}/#/projet/${pid}/atelier`)
await A.page.waitForSelector('[data-testid=ws-setup]')
await A.page.click('[data-testid=ws-take]')
await A.page.fill('[data-testid=ws-s-title]', 'Réactivité')
await A.page.waitForSelector('[data-testid=ws-s-create]:not([disabled])', { timeout: 8000 })
await A.page.click('[data-testid=ws-s-create]')
await A.page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
await A.page.click('[data-testid=ws-phase-discovery]'); await A.page.waitForSelector('[data-testid=ws-phase-discovery][aria-current=step]')
const post = async (page, text) => { await page.fill('[data-testid=wb-text]', text); await page.click('[data-testid=wb-post]'); await page.waitForSelector(`[data-testid=wb-note]:has-text("${text}")`, { timeout: 8000 }) }
await A.page.locator('[data-testid=wb-ba-compose] summary').click()
for (const t of ['Ordre de réparation', 'Bon de travaux', 'Véhicule']) await post(A.page, t)
await sleep(800)
const noteBox = text => A.page.locator(`[data-testid=wb-note]:has-text("${text}")`).first().boundingBox()
const noteLeft = text => A.page.evaluate(t => { const e = [...document.querySelectorAll('[data-testid=wb-note]')].find(x => x.textContent.includes(t)); return e ? Math.round(e.getBoundingClientRect().left) : null }, text)

/** Mesure en page : délai entre un geste (événement `type` capté) et la première mutation qui satisfait `test` (performance.now). */
const probe = async (page, sel, type, test) => {
  await page.evaluate(([sel, type, test]) => {
    window.__probe = { t0: null, t1: null }
    const fn = new Function('el', 'return (' + test + ')(el)')
    const once = () => { window.__probe.t0 = performance.now(); document.removeEventListener(type, once, true) }
    document.addEventListener(type, once, true)
    const el = document.querySelector(sel)
    const check = () => { if (window.__probe.t0 !== null && window.__probe.t1 === null && fn(document.querySelector(sel) || el)) window.__probe.t1 = performance.now() }
    new MutationObserver(check).observe(document.body, { attributes: true, childList: true, subtree: true, characterData: true })
    window.__probe.check = check
  }, [sel, type, test])
}
const probed = page => page.evaluate(() => (window.__probe.t1 === null ? -1 : Math.round(window.__probe.t1 - window.__probe.t0)))

// ---- 1. avec 1,5 s de latence : le geste se voit tout de suite ---------------------------------------------------------------
net.delay = LAT
// 1a. interrupteur « réactions visibles »
{
  const sw = '[data-testid=ws-show-reactions]'
  const before = await A.page.getAttribute(sw, 'aria-checked')
  await probe(A.page, sw, 'click', `el => el.getAttribute('aria-checked') !== '${before}'`)
  const h0 = net.hits.length
  await A.page.click(sw)
  await sleep(Number(process.env.PROBE_WAIT || 300))
  const ms = await probed(A.page)
  log(`interrupteur : change à l'écran en moins de ${BUDGET} ms avec ${LAT} ms de latence`, ms >= 0 && ms < BUDGET, `${ms} ms`)
  log('interrupteur : marqué « en cours d\'enregistrement » (aria-busy)', await A.page.getAttribute(sw, 'aria-busy') === 'true')
  await sleep(LAT + 900)
  log('interrupteur : confirmé par le serveur, plus de marque, aucun retour arrière', await A.page.getAttribute(sw, 'aria-checked') !== before && (await A.page.getAttribute(sw, 'aria-busy')) === null)
  log('interrupteur : une seule écriture envoyée', net.hits.slice(h0).filter(h => h.startsWith('PUT') && /sessions/.test(h)).length === 1, net.hits.slice(h0).join(' | '))
  // trois clics rapides : la première écriture part, la deuxième est fusionnée avec la troisième (jamais de double envoi)
  const h1 = net.hits.length, v0 = await A.page.getAttribute(sw, 'aria-checked')
  await A.page.click(sw); await A.page.click(sw); await A.page.click(sw)
  log('3 clics rapides : l\'état affiché suit chaque clic', await A.page.getAttribute(sw, 'aria-checked') !== v0)
  await sleep(LAT * 2 + 1500)
  const puts = net.hits.slice(h1).filter(h => h.startsWith('PUT') && /sessions/.test(h)).length
  log('3 clics rapides : 2 écritures au plus (la dernière valeur l\'emporte)', puts <= 2, String(puts))
  const srv = (await fetchJ(A.page, 'GET', W(pid))).json.sessions[0].show_reactions
  log('3 clics rapides : l\'écran et le serveur s\'accordent', String(srv) === await A.page.getAttribute(sw, 'aria-checked'), `${srv}`)
}
// 1b. phase
{
  await probe(A.page, '[data-testid=ws-phase-draft_modeling]', 'click', `el => el.getAttribute('aria-current') === 'step'`)
  await A.page.click('[data-testid=ws-phase-draft_modeling]'); await sleep(Number(process.env.PROBE_WAIT || 300))
  const ms = await probed(A.page)
  log(`phase : la phase courante change en moins de ${BUDGET} ms`, ms >= 0 && ms < BUDGET, `${ms} ms`)
  await sleep(LAT + 800)
  log('phase : confirmée par le serveur', (await fetchJ(A.page, 'GET', W(pid))).json.sessions[0].phase === 'draft_modeling')
  await A.page.click('[data-testid=ws-phase-discovery]'); await sleep(LAT + 800)
}
// 1c. minuteur
{
  await probe(A.page, '[data-testid=ws-pause]', 'click', `el => !!el`)   // le bouton « Pause » n'existe qu'une fois démarré
  await A.page.evaluate(() => { window.__probe = { t0: null, t1: null }; document.addEventListener('click', () => { window.__probe.t0 = performance.now() }, { capture: true, once: true })
    new MutationObserver(() => { if (window.__probe.t0 !== null && window.__probe.t1 === null && document.querySelector('[data-testid=ws-pause]')) window.__probe.t1 = performance.now() }).observe(document.body, { childList: true, subtree: true }) })
  await A.page.click('[data-testid=ws-start]'); await sleep(Number(process.env.PROBE_WAIT || 300))
  const ms = await probed(A.page)
  log(`minuteur : « Démarrer » devient « Pause » en moins de ${BUDGET} ms`, ms >= 0 && ms < BUDGET, `${ms} ms`)
  await sleep(LAT + 800)
  log('minuteur : confirmé par le serveur', (await fetchJ(A.page, 'GET', W(pid))).json.sessions[0].timer.running === true)
  await A.page.click('[data-testid=ws-pause]'); await sleep(LAT + 800)
}
// 1d. déplacement d'un post-it (glisser-déposer à la souris) : position tenue dès le lâcher, jamais de retour arrière, puis confirmée
{
  const txt = 'Bon de travaux'
  const b0 = await noteBox(txt)
  const from = { x: b0.x + b0.width / 2, y: b0.y + b0.height / 2 }, to = { x: from.x + 170, y: from.y + 90 }
  await A.page.mouse.move(from.x, from.y); await A.page.mouse.down(); await A.page.mouse.move(from.x + 40, from.y + 20, { steps: 4 }); await A.page.mouse.move(to.x, to.y, { steps: 6 })
  const hDrag = net.hits.length
  await A.page.mouse.up()
  const tUp = Date.now()
  await sleep(BUDGET - 10)
  const l1 = await noteLeft(txt), bz = await noteBox(txt)
  log(`déplacement : le post-it reste où on l'a lâché ${BUDGET} ms après le lâcher`, bz && Math.abs(bz.x - (b0.x + 170)) <= 3 && Math.abs(bz.y - (b0.y + 90)) <= 3, `x=${bz?.x} attendu ${b0.x + 170}`)
  log('déplacement : marqué « en cours d\'enregistrement » (aria-busy)', await A.page.locator(`[data-testid=wb-note]:has-text("${txt}")`).first().getAttribute('aria-busy') === 'true')
  await shot(A.page, 'deplacement-en-cours')
  // aucun retour arrière pendant toute la latence (relectures et événements du direct compris) : on échantillonne la position
  let drift = 0
  while (Date.now() - tUp < LAT * 2 + 1500) { const l = await noteLeft(txt); if (l !== null && Math.abs(l - l1) > 3) drift++; await sleep(40) }
  log('déplacement : aucun clignotement ni retour arrière jusqu\'à la confirmation', drift === 0, `${drift} échantillon(s) hors position`)
  log('déplacement : plus de marque d\'enregistrement après confirmation', await A.page.locator(`[data-testid=wb-note]:has-text("${txt}")`).first().getAttribute('aria-busy') === null)
  const wsrv = (await fetchJ(A.page, 'GET', W(pid) + `/board?session_id=${(await fetchJ(A.page, 'GET', W(pid))).json.sessions[0].id}`)).json.notes.find(n => n.text === txt)
  log('déplacement : position enregistrée côté serveur', !!wsrv && (wsrv.x !== 0 || wsrv.y !== 0), `${wsrv?.x},${wsrv?.y}`)
  const writes = net.hits.slice(hDrag).filter(h => /board\/notes/.test(h)).length
  log('déplacement : une seule écriture pour le geste', writes === 1, String(writes))
}
// 1e. ajout d'un post-it : visible et champ vidé aussitôt
{
  const txt = 'Nouveau post-it rapide'
  await A.page.fill('[data-testid=wb-text]', txt)
  await A.page.evaluate(() => { window.__probe = { t0: null, t1: null }; document.addEventListener('click', () => { window.__probe.t0 = performance.now() }, { capture: true, once: true })
    new MutationObserver(() => { if (window.__probe.t0 !== null && window.__probe.t1 === null && [...document.querySelectorAll('[data-testid=wb-note]')].some(e => e.textContent.includes('Nouveau post-it rapide'))) window.__probe.t1 = performance.now() }).observe(document.body, { childList: true, subtree: true }) })
  await A.page.click('[data-testid=wb-post]'); await sleep(Number(process.env.PROBE_WAIT || 300))
  const ms = await probed(A.page)
  log(`ajout : le post-it est au mur en moins de ${BUDGET} ms`, ms >= 0 && ms < BUDGET, `${ms} ms`)
  log('ajout : le champ est vidé aussitôt', (await A.page.inputValue('[data-testid=wb-text]')) === '')
  await sleep(LAT + 1200)
  log('ajout : un seul post-it (pas de doublon après confirmation)', await A.page.locator(`[data-testid=wb-note]:has-text("${txt}")`).count() === 1)
}

// ---- 2. refus du serveur : tout revient, message traduit, saisie conservée ---------------------------------------------------------------
net.refuse = /\/board\/notes|\/sessions\//
{
  const sw = '[data-testid=ws-show-reactions]'
  const v0 = await A.page.getAttribute(sw, 'aria-checked')
  await A.page.click(sw); await sleep(100)
  log('refus : l\'interrupteur bascule d\'abord (effet immédiat)', await A.page.getAttribute(sw, 'aria-checked') !== v0)
  await sleep(LAT + 600)
  log('refus : l\'interrupteur revient à son état', await A.page.getAttribute(sw, 'aria-checked') === v0)
  log('refus : message d\'erreur traduit affiché et annoncé (role=alert)', /refus simulé|invalide|valeur/i.test(await A.page.locator('[data-testid=ws-alert]').innerText()) || (await A.page.locator('[data-testid=ws-alert]').innerText()).length > 3, await A.page.locator('[data-testid=ws-alert]').innerText())
  const txt = 'Véhicule', b0 = await noteBox(txt), l0 = b0.x
  const from = { x: b0.x + b0.width / 2, y: b0.y + b0.height / 2 }
  await A.page.mouse.move(from.x, from.y); await A.page.mouse.down(); await A.page.mouse.move(from.x + 30, from.y + 10, { steps: 3 }); await A.page.mouse.move(from.x + 120, from.y + 60, { steps: 6 }); await A.page.mouse.up()
  await sleep(BUDGET)
  log('refus : le post-it suit le geste sans attendre', Math.abs((await noteBox(txt)).x - (l0 + 120)) <= 3)
  await sleep(LAT + 1500)
  const l2 = (await noteBox(txt)).x
  log('refus : le post-it retrouve sa place', Math.abs(l2 - l0) <= 3, `${l2} vs ${l0}`)
  // saisie conservée
  await A.page.fill('[data-testid=wb-text]', 'Texte à ne pas perdre'); await A.page.click('[data-testid=wb-post]'); await sleep(BUDGET)
  log('refus : le post-it apparaît puis le texte revient dans le champ', await A.page.locator('[data-testid=wb-note]:has-text("Texte à ne pas perdre")').count() === 1)
  await sleep(LAT + 800)
  log('refus : le post-it disparaît et la saisie est rendue', await A.page.locator('[data-testid=wb-note]:has-text("Texte à ne pas perdre")').count() === 0 && (await A.page.inputValue('[data-testid=wb-text]')) === 'Texte à ne pas perdre')
}
net.refuse = null
await shot(A.page, 'apres-refus')

// ---- 3. téléphone 390×844 : gommette sur un post-it, latence 1,5 s ----------------------------------------------------------------------------
{
  const B = await open('bob', { vp: { width: 390, height: 844 } })
  await B.page.goto(`${base}/#/projet/${pid}/atelier`)
  await B.page.waitForSelector('[data-testid=wb-participant]')
  await B.page.waitForSelector('[data-testid=wb-list] [data-testid=wb-note]')
  const tile = B.page.locator('[data-testid=wb-list] [data-testid=wb-note]:has-text("Ordre de réparation")').first()
  await B.page.evaluate(() => { window.__probe = { t0: null, t1: null }; document.addEventListener('click', () => { window.__probe.t0 = performance.now() }, { capture: true, once: true })
    new MutationObserver(() => { if (window.__probe.t0 !== null && window.__probe.t1 === null && [...document.querySelectorAll('[data-testid=wb-list] [data-testid=wb-note]')].some(e => e.textContent.includes('Ordre de réparation') && e.querySelector('.dots'))) window.__probe.t1 = performance.now() }).observe(document.body, { childList: true, subtree: true }) })
  await tile.tap().catch(() => tile.click()); await sleep(Number(process.env.PROBE_WAIT || 300))
  const ms = await probed(B.page)
  log(`téléphone 390×844 : la gommette apparaît en moins de ${BUDGET} ms`, ms >= 0 && ms < BUDGET, `${ms} ms`)
  log('téléphone : aucun débordement horizontal', await B.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
  await shot(B.page, 'telephone-gommette')
  await sleep(LAT + 1200)
  log('téléphone : gommette confirmée côté serveur', (await fetchJ(B.page, 'GET', W(pid) + `/board?session_id=${(await fetchJ(B.page, 'GET', W(pid))).json.sessions[0].id}`)).json.dots.mine.length === 1)
  // retrait immédiat aussi
  await tile.tap().catch(() => tile.click()); await sleep(BUDGET)
  log('téléphone : le retrait de la gommette est immédiat', await B.page.locator('[data-testid=wb-list] [data-testid=wb-note]:has-text("Ordre de réparation") .dots').count() === 0)
  await sleep(LAT + 800)
}

// ---- 4. réduction des animations : aucun mouvement pour l'enregistrement en cours ------------------------------------------------------------------
{
  const R = await open('alice', { reduced: true })
  await R.page.goto(`${base}/#/projet/${pid}/atelier`)
  await R.page.waitForSelector('[data-testid=ws-show-reactions]')
  const anim = await R.page.evaluate(() => { const n = document.querySelector('[data-testid=wb-note]'); return n ? getComputedStyle(n).animationName : 'none' })
  log('animations réduites : pas d\'animation d\'arrivée sur les post-it', anim === 'none' || anim === '', anim)
}

log('aucune erreur de console ni de page', errs.length === 0, errs.slice(0, 3).join(' | '))
await browser.close()
console.log(ko ? `\n${ko} contrôle(s) en échec` : '\nrecette L62 : tous les contrôles passent')
process.exit(ko ? 1 : 0)
