// Recette L57 : atelier métier à deux navigateurs (alice, scribe et propriétaire ; bob, lecteur et participant) sur l'exemple automaint.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8958 FRONT_PORT=4958 node tools/recette/l57_atelier.mjs
// Démarre un backend temporaire (authentification, mock) et un petit serveur de front (dist + relais /api), puis :
// alice ouvre une séance, ajoute des termes et une question, met un terme à l'écran ; la vue projetée s'ouvre ; bob propose un terme
// (arrivée chez alice et sur la vue projetée en moins de 2 s), vote +1 (prénom visible chez alice, total seul sur l'écran projeté) ;
// alice accepte, promeut le terme, la couverture de la question change ; consignes et panneaux par phase ; texte hostile affiché comme du
// texte (sur un projet à part, pour que les captures du guide restent propres) ; reprise d'un premier chargement en échec ; aucune IRI projetée ;
// restitution (export disponible, L59) ; mouvements réduits ; version anglaise. Captures : journal/L57/screens/.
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
const SHOTS = path.join(ROOT, 'journal/L57/screens'); mkdirSync(SHOTS, { recursive: true })
const SHOTS60 = path.join(ROOT, 'journal/L60/screens'); mkdirSync(SHOTS60, { recursive: true })
const SHOTS61 = path.join(ROOT, 'journal/L61/screens'); mkdirSync(SHOTS61, { recursive: true })
const BP = process.env.BACKEND_PORT || 8958, FP = process.env.FRONT_PORT || 4958
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (cmd, args, opts) => { const p = spawn(cmd, args, { stdio: 'ignore', ...opts }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
let ko = 0
const log = (name, ok, detail = '') => { if (!ok) ko++; console.log((ok ? 'OK  ' : 'KO  ') + name + (detail ? ' :: ' + detail : '')) }

// mots de passe de recette tirés au hasard à l'exécution (aucun secret en clair dans le dépôt)
const PW = { alice: 'rc-' + randomBytes(9).toString('hex'), bob: 'rc-' + randomBytes(9).toString('hex') }
const hashOf = u => execFileSync(PY, ['-m', 'ontoforge.auth', 'hash', '--stdin', '--user', u], { cwd: path.join(ROOT, 'backend'), input: PW[u] }).toString().trim()
const secret = execFileSync(PY, ['-m', 'ontoforge.auth', 'secret'], { cwd: path.join(ROOT, 'backend') }).toString().trim()
const data = mkdtempSync(path.join(tmpdir(), 'of-l57-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'], {
  cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock',
    ONTOFORGE_AUTH: 'password', ONTOFORGE_AUTH_USERS: `${hashOf('alice')};${hashOf('bob')}`, ONTOFORGE_SECRET_KEY: secret, ONTOFORGE_COOKIE_SECURE: '0' } })
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' }
const DIST = path.join(ROOT, 'frontend/dist')
// relais /api sans tampon : le flux d'événements (Server-Sent Events) passe octet par octet
const front = http.createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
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
  await page.waitForSelector('[data-testid=logout]', { timeout: 10000 })
  if (await page.evaluate(() => document.documentElement.lang) !== lang) {
    await page.evaluate(async l => { const csrf = (await (await fetch('/api/auth/session')).json()).csrf; await fetch('/api/auth/preferences', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ lang: l }) }) }, lang)
    await page.reload(); await page.waitForSelector('[data-testid=logout]')
  }
  return { ctx, page }
}
const fetchJ = (page, method, url, body) => page.evaluate(async ([m, u, b]) => {
  const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) })
  return { status: r.status, json: await r.json().catch(() => null) }
}, [method, url, body])
const calm = async page => { try { await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 7000 }) } catch {} await sleep(200) }
const shot = async (page, name) => { await calm(page); await page.screenshot({ path: path.join(SHOTS, name + '.png') }) }
const shot60 = async (page, name) => { await calm(page); await sleep(450); await page.screenshot({ path: path.join(SHOTS60, name + '.png') }) }
const shot61 = async (page, name) => { await calm(page); await sleep(450); await page.screenshot({ path: path.join(SHOTS61, name + '.png') }) }
const SHOTS62 = path.join(ROOT, 'journal/L62/screens'); mkdirSync(SHOTS62, { recursive: true })
const shot62 = async (page, name) => { await calm(page); await sleep(450); await page.screenshot({ path: path.join(SHOTS62, name + '.png') }) }
/** Attend qu'une condition soit vraie dans la page ; renvoie la durée en ms (ou -1). */
const until = async (page, fn, arg, timeout = 8000) => { const t0 = Date.now(); try { await page.waitForFunction(fn, arg, { timeout, polling: 50 }); return Date.now() - t0 } catch { return -1 } }

// ---- préparation : projet automaint d'alice, partagé avec bob en lecteur -------------------------------------------------
const A = await open('alice')
const pr = await fetchJ(A.page, 'POST', '/api/projects', { name: 'Maintenance parc', sample: 'automaint' })
const pid = pr.json.id
log('projet automaint créé', pr.status === 201 || pr.status === 200, String(pr.status))
log('partage avec bob en lecteur', (await fetchJ(A.page, 'POST', `/api/projects/${pid}/access/members`, { login: 'bob', role: 'reader' })).status === 200)
const W = `/api/projects/${pid}/workshop`

// ---- 1. alice : séance, saisie, termes, question --------------------------------------------------------------------------
await A.page.goto(`${base}/#/projet/${pid}/atelier`)
await A.page.waitForSelector('[data-testid=ws-setup]')
log('écran atelier : pas de choix de cible (atelier neutre)', (await A.page.locator('[data-tour=target]').count()) === 0)
await A.page.click('[data-testid=ws-take]')
await A.page.fill('[data-testid=ws-s-title]', 'Les ordres de travail')
await A.page.waitForSelector('[data-testid=ws-s-create]:not([disabled])', { timeout: 8000 })
await A.page.fill('textarea >> nth=0', 'Suivre les interventions du parc pour planifier les immobilisations.')
await A.page.fill('textarea >> nth=1', 'Sophie, responsable atelier\nKarim, chef d\'équipe\nLéa, gestionnaire garanties')
await A.page.click('[data-testid=ws-s-create]')
await A.page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
log('séance ouverte, poste du BA, « Vous tenez la saisie »', (await A.page.locator('[data-testid=ws-seat]').count()) === 1)
log('pas de proposition de visite guidée sur l\'atelier', (await A.page.locator('.tour-prop').count()) === 0)
log('phase Cadrage : panneau de cadrage à la place de la fiche', (await A.page.locator('[data-testid=ws-panel-framing]').count()) === 1)
await A.page.click('[data-testid=ws-phase-discovery]'); await A.page.waitForSelector('[data-testid=ws-phase-discovery][aria-current=step]')
await A.page.click('[data-testid=ws-view-glossary]')   // L58 : le mur s'ouvre d'abord ; le poste L57 est la vue « Glossaire »
const addTerm = async t => { await A.page.fill('[data-testid=ws-add-term]', t); await A.page.press('[data-testid=ws-add-term]', 'Enter'); await A.page.waitForSelector(`.ws-terms li:has-text("${t}")`) }
for (const t of ['Ordre de travail', 'Immobilisation', 'Pièce posée']) await addTerm(t)
log('trois termes au glossaire', (await A.page.locator('.ws-terms li[role=option]').count()) === 3)
await A.page.click('.ws-terms li:has-text("Ordre de travail")')
await A.page.fill('.ws-fields textarea', 'Document ouvert par un garage à l\'arrivée d\'un véhicule ; il décrit les opérations réalisées.')
await A.page.click('.ws-fiche h1')   // quitte le champ : enregistrement
await A.page.click('.ws-stepper button:has-text("validé")')
await A.page.waitForSelector('.ws-stepper button[aria-pressed=true]:has-text("validé")')
await A.page.click('[data-testid=ws-focus]')
await A.page.waitForSelector('[data-testid=ws-focus][aria-pressed=true]')
await A.page.click('[data-testid=ws-phase-draft_modeling]')
await A.page.waitForSelector('[data-testid=ws-phase-draft_modeling][aria-current=step]')
await A.page.click('[data-testid=ws-view-glossary]')
await A.page.click('[data-testid=ws-start]')
log('consigne de la phase sur le poste du BA (objectif, question, sortie)', /question à poser au groupe/i.test(await A.page.locator('[data-testid=ws-guide]').innerText()))
await A.page.fill('.ws-qadd input[type=text]', 'Quels véhicules ont eu plus de deux ordres de travail ce mois-ci ?')
await A.page.selectOption('.ws-qadd select', 'must')
await A.page.click('.ws-qadd button[type=submit]')
await A.page.waitForSelector('[data-testid=ws-questions] li[data-level]')
const lvl0 = await A.page.locator('[data-testid=ws-questions] li[data-level]').first().getAttribute('data-level')
log('question indispensable : couverture partielle tant que « Ordre de travail » n\'est pas promu', lvl0 === 'partial', lvl0)
log('indice « à promouvoir » sur la question', (await A.page.locator('[data-testid=ws-hint]').count()) >= 1)
const sid = (await fetchJ(A.page, 'GET', W)).json.sessions[0].id

// ---- 2. vue projetée (fenêtre à part, 1920 × 1080) ----------------------------------------------------------------------
const P = await A.ctx.newPage(); await P.setViewportSize({ width: 1920, height: 1080 })
P.on('pageerror', e => errs.push('projection pageerror: ' + String(e).slice(0, 200)))
await P.goto(`${base}/#/projection/${pid}/${sid}`)
await P.waitForSelector('[data-testid=ws-projection]')
await P.waitForSelector('[data-testid=wsp-focus]')
log('projection : terme en discussion affiché', /Ordre de travail/.test(await P.locator('[data-testid=wsp-focus]').innerText()))
log('projection : consigne courte de la phase', /Qui fait quoi à qui/.test(await P.locator('[data-testid=wsp-guide]').innerText()))
log('projection : contrôles hors du bandeau d\'événements', (await P.locator('.wsp-ticker [data-testid=wsp-controls]').count()) === 0 && (await P.locator('[data-testid=wsp-controls]').count()) === 1)
log('projection : phase 3 sur 6 et minuteur', /Phase 3 sur 6/.test(await P.locator('.wsp-ph').innerText()) && /\d\d:\d\d/.test(await P.locator('.wsp-timer .clock').innerText()))

// ---- 3. bob, participant sur son PC portable ----------------------------------------------------------------------------
const B = await open('bob')
await B.page.goto(`${base}/#/projet/${pid}/atelier`)
await B.page.waitForSelector('[data-testid=ws-pview-glossary]'); await B.page.click('[data-testid=ws-pview-glossary]')   // L58 : le mur d'abord
await B.page.waitForSelector('[data-testid=ws-participant]')
log('bob (lecteur) arrive sur la vue participant', (await B.page.locator('[data-testid=ws-take]').count()) === 0)
await B.page.waitForFunction(() => /En direct/.test(document.querySelector('.ws-live')?.textContent || ''), null, { timeout: 8000 }).catch(() => {})
log('bob : direct par flux d\'événements', /En direct/.test(await B.page.locator('.ws-live').first().innerText()))
await shot(B.page, '00-participant-avant')
await B.page.fill('[data-testid=ws-p-name]', 'Karim')
await B.page.fill('[data-testid=ws-p-text]', 'Bon de travaux')
await B.page.fill('[data-testid=ws-p-detail]', 'ce qu\'on imprime pour le mécanicien')
const sentAt = Date.now()
await B.page.click('[data-testid=ws-p-send]')
const [tA, tP] = await Promise.all([
  until(A.page, () => [...document.querySelectorAll('[data-testid=ws-contrib] .what')].some(e => e.textContent === 'Bon de travaux')),
  until(P, () => /Bon de travaux/.test(document.querySelector('[data-testid=wsp-pending]')?.textContent || '')),
])
const dA = tA < 0 ? -1 : Date.now() - sentAt, dP = tP < 0 ? -1 : Date.now() - sentAt
log('proposition de bob chez alice en moins de 2 s', tA >= 0 && dA < 2000, `${dA} ms`)
log('proposition de bob sur l\'écran projeté, marquée « en attente », en moins de 2 s', tP >= 0 && dP < 2000 && /en attente/i.test(await P.locator('[data-testid=wsp-pending]').innerText()), `${dP} ms`)
log('écran projeté : pas d\'auteur pour une proposition en attente', !/Karim/.test(await P.locator('[data-testid=wsp-pending]').innerText()))

// deux autres propositions : un terme hors sujet (qui sera écarté) et une question (qui restera en attente)
await B.page.fill('[data-testid=ws-p-text]', 'Facture')
await B.page.click('[data-testid=ws-p-send]')
await B.page.click('[data-testid=ws-propose] .seg button >> nth=1')
await B.page.fill('[data-testid=ws-p-text]', 'Quelle garantie couvre une réparation ?')
await B.page.fill('[data-testid=ws-p-detail]', 'la garantie constructeur de 24 mois')
await B.page.click('[data-testid=ws-p-send]')
await until(P, () => (document.querySelectorAll('[data-testid=wsp-pending] li').length >= 3))
log('écran projeté : trois propositions en attente', (await P.locator('[data-testid=wsp-pending] li').count()) >= 3)
await sleep(500); await shot(P, '02-vue-projetee-attente-1920-clair')

// vote +1 de bob sur le terme à l'écran
await B.page.click('[data-testid=ws-plus1]')
const tv = await until(A.page, () => /Karim/.test(document.querySelector('[data-testid=ws-voters]')?.textContent || ''))
log('vote +1 : prénom du votant visible chez alice (D-L57-01)', tv >= 0)
const tvp = await until(P, () => /1/.test(document.querySelector('[data-testid=wsp-focus] .wsp-rx')?.textContent || ''))
log('vote +1 : total sur l\'écran projeté, sans nom', tvp >= 0 && !/Karim/.test(await P.locator('body').innerText()))
await shot(A.page, '01-poste-ba-clair')
await shot(P, '02-vue-projetee-1920-clair')

// D-L57-04 : totaux de réactions visibles du BA ; publics seulement si le BA active l'option de la séance
await B.page.locator('[data-testid=ws-now] .ws-rbtn:has-text("Pas d\'accord")').click()
await until(A.page, () => /Pas d'accord\s*1/.test(document.querySelector('.ws-reacts')?.textContent || ''))
log('réactions : total « pas d\'accord » visible du BA', /Pas d'accord\s*1/.test(await A.page.locator('.ws-reacts').innerText()))
await sleep(600)
log('réactions : aucun total chez le participant ni sur l\'écran projeté (option éteinte)', (await B.page.locator('[data-testid=ws-now] .ws-rbtn:not(.plus) b').count()) === 0 && !/Pas d'accord/.test(await P.locator('[data-testid=wsp-focus]').innerText()))
await A.page.click('[data-testid=ws-show-reactions]')
log('réactions publiques : totaux chez le participant', await until(B.page, () => document.querySelectorAll('[data-testid=ws-now] .ws-rbtn:not(.plus) b').length === 4) >= 0)
log('réactions publiques : totaux sur l\'écran projeté', await until(P, () => /Pas d'accord\s*1/.test(document.querySelector('[data-testid=wsp-focus]')?.textContent || '')) >= 0)
await A.page.click('[data-testid=ws-show-reactions]')
await B.page.locator('[data-testid=ws-now] .ws-rbtn:has-text("Pas d\'accord")').click()   // retire la réaction (captures sans « pas d'accord »)

// ---- 3 bis. L60 : pause du minuteur ≠ pause de la séance ; séance en pause vue du participant (PC portable) et de l'écran projeté --
{
  const tl = await A.page.locator('[data-testid=ws-pause], [data-testid=ws-start]').first().innerText()
  log('L60 : bouton du minuteur nommé « minuteur », pause de séance à part', /minuteur/i.test(tl) && /séance en pause/i.test(await A.page.locator('[data-testid=ses-pause]').innerText()), tl)
  await A.page.click('[data-testid=ses-pause]'); await A.page.fill('[data-testid=ws-ask-input]', 'Retour dans cinq minutes'); await A.page.click('[data-testid=ws-ask-ok]')
  await A.page.waitForSelector('[data-testid=ses-banner-paused]')
  log('L60 pause : bandeau participant avec le message', await until(B.page, () => /cinq minutes/.test(document.querySelector('[data-testid=ses-banner-paused]')?.textContent || '')) >= 0)
  log('L60 pause : proposition désactivée, avec l\'explication', await B.page.locator('[data-testid=ws-propose] fieldset[disabled]').count() === 1 && /pause/i.test(await B.page.locator('[data-testid=ws-propose]').innerText()))
  await B.page.click('[data-testid=ws-plus1]')
  log('L60 pause : vote refusé à l\'écran, avec explication', await until(B.page, () => [...document.querySelectorAll('.toast')].some(x => /pause/i.test(x.textContent))) >= 0)
  const fb = await fetchJ(B.page, 'POST', W + '/inbox', { kind: 'term', text: 'Essai pendant la pause', session_id: sid, name: 'Karim' })
  log('L60 pause : le serveur refuse aussi (409 session_paused)', fb.status === 409 && fb.json?.code === 'session_paused', `${fb.status} ${fb.json?.code ?? ''}`)
  log('L60 pause : écran projeté « Séance en pause »', await until(P, () => !!document.querySelector('[data-testid=wsp-status]')) >= 0)
  await shot60(B.page, '55-participant-portable-seance-en-pause-clair')
  await A.page.click('[data-testid=ses-resume]')
  log('L60 reprise : bandeaux retirés', await until(B.page, () => !document.querySelector('[data-testid=ses-banner-paused]')) >= 0 && await until(P, () => !document.querySelector('[data-testid=wsp-status]')) >= 0)
  log('L60 reprise : la proposition se rouvre', await until(B.page, () => !document.querySelector('[data-testid=ws-propose] fieldset[disabled]')) >= 0)
}

// ---- 3 ter. L61 : demandes des participants (main levée, pause, clarification) : bob demande, alice traite, projection sans prénom --
{
  // L62 : « Demander… » dans la zone de contenu, jamais sur la barre latérale de l'application (repliée ou ouverte), ni sur le mur
  const rects = () => B.page.evaluate(() => {
    const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { l: b.left, t: b.top, r: b.right, b: b.bottom } : null }
    return { fab: r('[data-testid=rq-fab]'), panel: r('[data-testid=rq-panel]'), side: r('aside.side'), main: r('[data-testid=ws-screen]'), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }
  })
  const apart = (a, b) => !a || !b || a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t
  for (const pref of ['auto', 'open']) {
    await B.page.evaluate(v => { localStorage.setItem('ontoforge.side', v); dispatchEvent(new Event('ontoforge:side-pref')) }, pref); await sleep(400)
    const g = await rects()
    log(`L62 : « Demander… » hors de la barre latérale (${pref === 'open' ? 'ouverte' : 'repliée'})`, !!g.fab && !!g.side && apart(g.fab, g.side) && g.fab.l >= g.main.l && g.sw <= g.cw, JSON.stringify({ fab: g.fab, side: g.side }))
    await B.page.click('[data-testid=rq-fab]'); await B.page.waitForSelector('[data-testid=rq-panel]'); await sleep(200)
    const g2 = await rects()
    log(`L62 : panneau « Demander… » hors de la barre latérale (${pref === 'open' ? 'ouverte' : 'repliée'})`, !!g2.panel && apart(g2.panel, g2.side), JSON.stringify({ panel: g2.panel, side: g2.side }))
    if (pref === 'open') await shot62(B.page, 'e-01-demander-barre-laterale-ouverte-clair')
    await B.page.keyboard.press('Escape'); await until(B.page, () => !document.querySelector('[data-testid=rq-panel]'))
  }
  await B.page.evaluate(() => { localStorage.setItem('ontoforge.side', 'auto'); dispatchEvent(new Event('ontoforge:side-pref')) }); await sleep(300)
  await B.page.click('[data-testid=rq-fab]'); await B.page.waitForSelector('[data-testid=rq-panel]')
  log('L61 : panneau « Demander… » à trois choix', (await B.page.locator('[data-testid^=rq-kind-]').count()) === 3)
  log('L61 : « Lever la main » = demander la parole (≠ pause de la séance, ≠ minuteur)', /parole/i.test(await B.page.locator('[data-testid=rq-kind-raise_hand]').innerText()))
  await B.page.click('[data-testid=rq-kind-raise_hand]')
  const opt = await B.page.locator('[data-testid=rq-topic] option').first().innerText()
  log('L61 : le sujet en cours est proposé d\'abord', /Ordre de travail/.test(opt), opt)
  await B.page.fill('[data-testid=rq-text]', 'x'.repeat(130))
  log('L61 : texte borné à 120 caractères, compteur', (await B.page.inputValue('[data-testid=rq-text]')).length === 120 && /120 \/ 120/.test(await B.page.locator('.rq-cnt').innerText()))
  await B.page.fill('[data-testid=rq-text]', 'un cas de garantie oublié')
  await shot61(B.page, '10-participant-portable-demander-clair')
  const t0 = Date.now()
  await B.page.click('[data-testid=rq-send]')
  const ta = await until(A.page, () => document.querySelector('[data-testid=rq-badge-n]')?.textContent === '1')
  log('L61 : pastille du scribe à 1 en moins de 2 s', ta >= 0 && Date.now() - t0 < 2000, `${Date.now() - t0} ms`)
  log('L61 : étape « Envoyée » chez bob', await until(B.page, () => document.querySelector('[data-testid=rq-my]')?.dataset.step === 'sent') >= 0)
  log('L61 : projection « 1 main levée », sans prénom', await until(P, () => /1 main levée/.test(document.querySelector('[data-testid=wsp-requests]')?.textContent || '')) >= 0
    && !/Karim/.test(await P.locator('body').innerText()))
  // pause demandée : n'arrête rien d'elle-même
  await B.page.click('[data-testid=rq-kind-pause]'); await B.page.click('[data-testid=rq-send]')
  log('L61 : deux demandes en cours chez bob', await until(B.page, () => document.querySelectorAll('[data-testid=rq-my]').length === 2) >= 0)
  log('L61 : une demande de pause n\'arrête pas la séance', (await fetchJ(A.page, 'GET', W)).json.sessions[0].status === 'live')
  const dup = await fetchJ(B.page, 'POST', W + '/requests', { session_id: sid, kind: 'pause' })
  log('L61 : une seule demande active par type (409 request_already_open)', dup.status === 409 && dup.json?.code === 'request_already_open')
  log('L61 : projection « 1 main levée · 1 demande de pause »', await until(P, () => /1 main levée · 1 demande de pause/.test(document.querySelector('[data-testid=wsp-requests]')?.textContent || '')) >= 0)
  await B.page.click('[data-testid=rq-close]')
  log('L61 : le panneau se ferme, focus rendu au bouton', await until(B.page, () => !document.querySelector('[data-testid=rq-panel]') && document.activeElement?.dataset.testid === 'rq-fab') >= 0)
  // alice : volet « Demandes »
  await A.page.click('[data-testid=rq-badge]'); await A.page.waitForSelector('[data-testid=rq-desk]')
  log('L61 : volet du scribe, demande de pause en tête', await until(A.page, () => document.querySelectorAll('[data-testid=rq-item]').length >= 2 && document.querySelector('[data-testid=rq-item]')?.dataset.kind === 'pause') >= 0)   // attend les deux demandes : la liste se charge après l'ouverture du volet
  log('L61 : le scribe voit le prénom et le sujet', /Karim/.test(await A.page.locator('[data-testid=rq-desk]').innerText()) && /Ordre de travail/.test(await A.page.locator('[data-testid=rq-desk]').innerText()))
  await A.page.click('[data-testid=rq-f-raise_hand]')
  log('L61 : filtre par type', (await A.page.locator('[data-testid=rq-item]').count()) === 1 && (await A.page.locator('[data-testid=rq-item]').getAttribute('data-kind')) === 'raise_hand')
  await A.page.click('[data-testid=rq-f-all]')
  await shot61(A.page, '20-poste-ba-volet-demandes-clair')
  await shot61(P, '30-vue-projetee-bandeau-demandes-1920-clair')
  await A.page.click('[data-testid=rq-item][data-kind=pause] [data-testid=rq-a-pause_session]')
  log('L61 : « Mettre la séance en pause » en un geste', await until(A.page, () => !!document.querySelector('[data-testid=ses-banner-paused]')) >= 0)
  log('L61 : bob voit sa demande de pause « Traitée » et la séance en pause', await until(B.page, () => !!document.querySelector('[data-testid=ses-banner-paused]')) >= 0)
  // pendant la pause : bob peut encore demander (clarification sur un sujet libre, avec un mot)
  await B.page.click('[data-testid=rq-fab]'); await B.page.waitForSelector('[data-testid=rq-panel]')
  log('L61 pause : « La reprise » proposée à la place de la pause', /reprise/i.test(await B.page.locator('[data-testid=rq-kind-pause]').innerText()))
  await B.page.click('[data-testid=rq-kind-clarification]'); await B.page.selectOption('[data-testid=rq-topic]', 'free')
  log('L61 : clarification sans sujet ni mot : envoi impossible', await B.page.locator('[data-testid=rq-send]').isDisabled())
  await B.page.fill('[data-testid=rq-text]', 'la différence entre immobilisation et arrêt')
  await B.page.click('[data-testid=rq-send]')
  log('L61 pause : clarification acceptée pendant la pause', await until(A.page, () => document.querySelector('[data-testid=rq-badge-n]')?.textContent === '2') >= 0)
  await shot61(B.page, '11-participant-portable-demandes-en-cours-pause-clair')
  await B.page.click('[data-testid=rq-close]')
  await A.page.click('[data-testid=ses-resume]'); await A.page.waitForSelector('[data-testid=ses-banner-paused]', { state: 'detached' })
  // parole donnée
  await A.page.click('[data-testid=rq-item][data-kind=raise_hand] [data-testid=rq-a-give_floor]')
  log('L61 : bob « a la parole »', await until(B.page, () => document.querySelector('[data-testid=rq-fab]')?.classList.contains('floor')) >= 0)
  log('L61 : projection « Parole sur « Ordre de travail » », sans prénom', await until(P, () => /Parole sur « Ordre de travail »/.test(document.querySelector('[data-testid=wsp-floor]')?.textContent || '')) >= 0 && !/Karim/.test(await P.locator('[data-testid=wsp-requests]').innerText()))
  await A.page.click('[data-testid=rq-item][data-kind=clarification] [data-testid=rq-a-acknowledge]')
  log('L61 : clarification prise en compte, vue par bob', await until(B.page, () => [...document.querySelectorAll('.toast')].some(x => /prise en compte/i.test(x.textContent))) >= 0)
  await A.page.click('[data-testid=rq-item][data-kind=raise_hand] [data-testid=rq-a-done]')
  await A.page.click('[data-testid=rq-item][data-kind=clarification] [data-testid=rq-a-done]')
  log('L61 : tout traité : pastille vide, bandeau projeté retiré', await until(A.page, () => !document.querySelector('[data-testid=rq-badge-n]')) >= 0 && await until(P, () => !document.querySelector('[data-testid=wsp-requests]')) >= 0)
  // annulation par l'auteur
  await B.page.click('[data-testid=rq-fab]'); await B.page.click('[data-testid=rq-kind-raise_hand]'); await B.page.click('[data-testid=rq-send]')
  await B.page.waitForSelector('[data-testid=rq-cancel]'); await B.page.click('[data-testid=rq-cancel]')
  log('L61 : bob annule sa main levée', await until(A.page, () => !document.querySelector('[data-testid=rq-badge-n]')) >= 0)
  await B.page.click('[data-testid=rq-close]'); await A.page.click('[data-testid=rq-desk-close]')
  const pj = (await fetchJ(A.page, 'GET', `${W}/sessions/${sid}/projection`)).json
  log('L61 : vue projetée sans compte ni prénom dans « requests »', !!pj.requests && !/bob|Karim|participant_id|login/.test(JSON.stringify(pj.requests)))
}

// ---- 4. alice accepte, rejette, promeut ; la couverture change -----------------------------------------------------------
await A.page.locator('[data-testid=ws-contrib]:has-text("Facture") [data-testid=ws-reject]').click()
await A.page.fill('[data-testid=ws-ask-input]', 'hors du périmètre de cet atelier'); await A.page.click('[data-testid=ws-ask-ok]')   // dialogue de l'écran (L58, M8)
await A.page.locator('[data-testid=ws-contrib]:has-text("Bon de travaux") [data-testid=ws-accept]').click()
await A.page.waitForSelector('.ws-terms li:has-text("Bon de travaux")')
log('proposition acceptée : terme au glossaire', true)
const tB = await until(B.page, () => [...document.querySelectorAll('[data-testid=ws-p-mine] li')].some(l => /Bon de travaux/.test(l.textContent) && l.dataset.status === 'accepted'))
log('bob voit sa proposition retenue', tB >= 0)
log('bob voit la raison du refus', await until(B.page, () => /hors du périmètre/.test(document.querySelector('[data-testid=ws-p-mine]')?.textContent || '')) >= 0)
const tBg = await until(B.page, () => /Bon de travaux/.test(document.querySelector('[data-testid=ws-p-glossary]')?.textContent || ''))
log('bob voit le terme accepté dans le glossaire de la séance', tBg >= 0)
log('écran projeté : la proposition acceptée n\'est plus en attente', await until(P, () => !/Bon de travaux/.test(document.querySelector('[data-testid=wsp-pending]')?.textContent || '')) >= 0)

await A.page.click('.ws-terms li:has-text("Ordre de travail")')
await A.page.click('[data-testid=ws-kind-class]')
await A.page.click('[data-testid=ws-promote-go]')
await A.page.waitForSelector('.ws-promo .ws-done')
log('promotion : « Ordre de travail » devient une chose suivie (classe)', /chose suivie \(classe\)/.test(await A.page.locator('.ws-promo .ws-done').innerText()))
const lvl1 = await until(A.page, () => document.querySelector('[data-testid=ws-questions] li[data-level]')?.dataset.level === 'full')
log('couverture de la question : partielle → couverte', lvl1 >= 0)
log('écran projeté : question couverte', await until(P, () => document.querySelector('[data-testid=wsp-questions] li')?.dataset.level === 'full') >= 0)
log('écran projeté : la carte montre « Ordre de travail »', await until(P, () => !!document.querySelector('[data-testid=wsp-map] [data-node="Ordre de travail"]')) >= 0)
const pjText = await P.locator('body').innerText()
const pjJson = (await fetchJ(A.page, 'GET', `${W}/sessions/${sid}/projection`)).json
log('aucune IRI ni terme OWL sur l\'écran projeté', !/https?:\/\/|owl:|rdfs:|xsd:/.test(pjText) && !/https?:\/\//.test(JSON.stringify(pjJson)))
const onto = (await fetchJ(A.page, 'GET', `/api/projects/${pid}`)).json.onto
const cls = Object.entries(onto.classes).find(([, e]) => Object.values(e.labels).includes('Ordre de travail'))
log('modèle : classe créée avec dcterms:source (atelier)', !!cls && cls[1].annotations.some(a => a.property.endsWith('/source') && /Atelier/.test(a.value)))

// relation : un ordre de travail concerne un véhicule (lien vers une classe existante)
await addTerm('concerne le véhicule')
await A.page.click('.ws-terms li:has-text("concerne le véhicule")')
await A.page.click('[data-testid=ws-kind-relation]')
await A.page.selectOption('[data-testid=ws-pf-domain]', { label: 'Ordre de travail' })
const veh = await A.page.locator('[data-testid=ws-pf-range] option').evaluateAll(os => os.find(o => /^V[ée]hicule$|^Vehicle$/.test(o.textContent))?.value)
if (veh) await A.page.selectOption('[data-testid=ws-pf-range]', veh)
await A.page.click('[data-testid=ws-promote-go]')
await A.page.waitForSelector('.ws-promo .ws-done')
log('écran projeté : le lien apparaît sur la carte', await until(P, () => /concerne le véhicule/.test(document.querySelector('[data-testid=wsp-map]')?.textContent || '')) >= 0)
await sleep(1200)
await shot(P, '02-vue-projetee-1920-clair')
await P.setViewportSize({ width: 1440, height: 900 }); await sleep(400); await shot(P, '02-vue-projetee-1440-clair'); await P.setViewportSize({ width: 1920, height: 1080 })
await A.page.click('.ws-terms li:has-text("Ordre de travail")'); await sleep(400)
await shot(A.page, '01-poste-ba-clair')

// Krakie (L58) : remarques sur le glossaire tant qu'il n'est pas en silencieux
log('Krakie (discret par défaut) : remarques sur le glossaire au poste du BA', (await A.page.locator('[data-testid=ws-krakie]').count()) === 1)
await A.page.click('[data-testid=kk-vol-silent]')
log('Krakie silencieux : plus de remarques sur le glossaire', await until(A.page, () => !document.querySelector('[data-testid=ws-krakie]')) >= 0)
await A.page.click('[data-testid=kk-vol-discreet]')
log('panneau Krakie du poste du BA absent de l\'écran projeté', (await P.locator('text=Krakie').count()) === 0)
await shot(A.page, '01-poste-ba-krakie-clair')

// participant : capture après les échanges
await B.page.bringToFront(); await sleep(300); await shot(B.page, '03-participant-clair')

// ---- 4 bis. panneaux par phase ------------------------------------------------------------------------------------------
await A.page.click('[data-testid=ws-phase-framing]'); await A.page.waitForSelector('[data-testid=ws-panel-framing]')
await A.page.fill('[data-testid=ws-panel-framing] textarea >> nth=1', 'Ordres de travail, véhicules, opérations');
await A.page.click('[data-testid=ws-panel-framing] h1')
await sleep(600)
await shot(A.page, '08-phase-cadrage-clair')
log('cadrage : périmètre modifié en séance', (await fetchJ(A.page, 'GET', W)).json.sessions[0].scope === 'Ordres de travail, véhicules, opérations')
// L58 : le panneau « Exemples » (exemple et contre-exemple) vit dans la fiche du terme ; plus de phase dédiée
await A.page.click('[data-testid=ws-phase-rules_capture]'); await A.page.waitForSelector('[data-testid=rc-list]'); await A.page.click('[data-testid=ws-view-glossary]'); await A.page.waitForSelector('.ws-qtabs [role=tab][aria-selected=true]:has-text("Règles")')
await A.page.fill('.ws-qadd input[type=text]', 'Un ordre clôturé a au moins une opération réalisée')
await A.page.selectOption('[data-testid=ws-rule-about]', { label: 'Ordre de travail' })
await A.page.click('.ws-qadd button[type=submit]')
log('règles : onglet Règles ouvert, règle liée au terme', await until(A.page, () => /porte sur « Ordre de travail »/.test(document.querySelector('.ws-olist')?.textContent || '')) >= 0)
await shot(A.page, '09-phase-regles-clair')
// L58 : plus de phase « Priorités » (la priorité se règle dans la liste des questions)

// ---- 5. restitution ----------------------------------------------------------------------------------------------------
await A.page.click('[data-testid=ws-phase-wrap_up]')
await A.page.waitForSelector('[data-testid=ws-wrapup]')
log('restitution : synthèse affichée, export Word/PDF disponible (L59)', await A.page.locator('[data-testid=ws-export]').isEnabled())
await shot(A.page, '04-restitution-clair')
log('projection : phase 6 sur 6 annoncée', await until(P, () => /Phase 6 sur 6/.test(document.querySelector('.wsp-ph')?.textContent || '')) >= 0)

// ---- 5 bis. texte hostile, sur un projet à part (les captures du guide restent propres) ------------------------------------
const pr2 = await fetchJ(A.page, 'POST', '/api/projects', { name: 'Essai sécurité', sample: 'automaint' })
const pid2 = pr2.json.id
await fetchJ(A.page, 'POST', `/api/projects/${pid2}/access/members`, { login: 'bob', role: 'reader' })
const H = await A.ctx.newPage(); await H.setViewportSize({ width: 1440, height: 900 })
H.on('pageerror', e => errs.push('hostile pageerror: ' + String(e).slice(0, 200)))
await H.goto(`${base}/#/projet/${pid2}/atelier`); await H.waitForSelector('[data-testid=ws-setup]')
await H.click('[data-testid=ws-take]'); await H.fill('[data-testid=ws-s-title]', 'Essai <b>gras</b>')
await H.waitForSelector('[data-testid=ws-s-create]:not([disabled])'); await H.click('[data-testid=ws-s-create]'); await H.waitForSelector('[data-testid=ws-screen]')
const sid2 = (await fetchJ(H, 'GET', `/api/projects/${pid2}/workshop`)).json.sessions[0].id
const hostile = '<img src=x onerror="window.__pwned=1">'
await fetchJ(B.page, 'POST', `/api/projects/${pid2}/workshop/inbox`, { kind: 'term', text: hostile, name: 'Karim', session_id: sid2 })
await until(H, () => [...document.querySelectorAll('[data-testid=ws-contrib] .what')].some(e => e.textContent.startsWith('<img')))
log('texte hostile affiché tel quel chez le scribe (aucune balise créée)', (await H.locator('[data-testid=ws-contrib] img').count()) === 0 && !(await H.evaluate(() => window.__pwned)))
const HP = await A.ctx.newPage(); await HP.setViewportSize({ width: 1440, height: 900 })
await HP.goto(`${base}/#/projection/${pid2}/${sid2}`); await HP.waitForSelector('[data-testid=wsp-pending]')
log('texte hostile affiché tel quel sur l\'écran projeté', /<img src=x/.test(await HP.locator('[data-testid=wsp-pending]').innerText()) && (await HP.locator('[data-testid=wsp-pending] img').count()) === 0 && !(await HP.evaluate(() => window.__pwned)))
log('titre hostile : texte seul', /Essai <b>gras<\/b>/.test(await HP.locator('.wsp-head').innerText()) && (await HP.locator('.wsp-head b b').count()) === 0)
await H.close(); await HP.close()

// ---- 5 ter. premier chargement en échec : l'écran réessaie seul ; rechargement en échec : données périmées signalées ---------
const RP = await A.ctx.newPage(); await RP.setViewportSize({ width: 1440, height: 900 })
let cut = 1
await RP.route('**/workshop/sessions/*/projection', r => { if (cut > 0) { cut--; return r.abort() } return r.continue() })
await RP.goto(`${base}/#/projection/${pid}/${sid}`)
log('premier chargement en échec : message et bouton « Réessayer »', (await until(RP, () => !!document.querySelector('[data-testid=ws-load-error] [data-testid=ws-retry]'), null, 4000)) >= 0)
log('premier chargement : reprise automatique', (await until(RP, () => !!document.querySelector('[data-testid=ws-projection]'), null, 6000)) >= 0)
let block = true
await RP.unroute('**/workshop/sessions/*/projection')
await RP.route('**/workshop/sessions/*/projection', r => (block ? r.abort() : r.continue()))
await A.page.click('[data-testid=ws-phase-draft_modeling]')   // un événement : la vue projetée recharge… et échoue
log('rechargement en échec : bandeau « données peut-être périmées »', (await until(RP, () => !!document.querySelector('[data-testid=wsp-stale]'), null, 6000)) >= 0)
block = false
log('rechargement : le bandeau disparaît quand le serveur répond', (await until(RP, () => !document.querySelector('[data-testid=wsp-stale]'), null, 8000)) >= 0)
await RP.close()

// ---- 6. thème sombre, mouvements réduits, anglais ------------------------------------------------------------------------
const D = await open('alice', { scheme: 'dark' })
await D.page.evaluate(() => localStorage.setItem('of-theme', 'dark'))
await D.page.goto(`${base}/#/projet/${pid}/atelier`); await D.page.waitForSelector('[data-testid=ws-screen]')
await D.page.click('[data-testid=ws-take]')
await D.page.waitForSelector('[data-testid=ws-ask]'); log('L63 reprise de la main : confirmation explicite (qui perd la main, ce que cela change)', /tient la main/.test(await D.page.locator('[data-testid=ws-ask]').innerText()))
await D.page.click('[data-testid=ws-ask-ok]'); await D.page.waitForSelector('[data-testid=ws-seat]')
log('second onglet du même compte : reprend la main (un seul scribe à la fois)', true)
const lost = await until(A.page, () => !document.querySelector('[data-testid=ws-seat]'))
log('le premier onglet voit qu\'il ne tient plus la saisie', lost >= 0)
await D.page.click('[data-testid=ws-phase-draft_modeling]'); await D.page.waitForSelector('[data-testid=ws-phase-draft_modeling][aria-current=step]')
await D.page.waitForSelector('[data-testid=wb-wall]'); await D.page.click('[data-testid=ws-view-glossary]')
await D.page.click('.ws-terms li:has-text("Ordre de travail")'); await sleep(400)
await shot(D.page, '01-poste-ba-sombre')
const DP = await D.ctx.newPage(); await DP.setViewportSize({ width: 1920, height: 1080 })
await DP.goto(`${base}/#/projection/${pid}/${sid}`); await DP.waitForSelector('[data-testid=wsp-map]'); await sleep(800)
await shot(DP, '02-vue-projetee-1920-sombre')
const DB = await open('bob', { scheme: 'dark' })
await DB.page.evaluate(() => localStorage.setItem('of-theme', 'dark'))
await DB.page.goto(`${base}/#/projet/${pid}/atelier`); await DB.page.click('[data-testid=ws-pview-glossary]'); await DB.page.waitForSelector('[data-testid=ws-participant]'); await sleep(600)
await shot(DB.page, '03-participant-sombre')
await D.page.click('[data-testid=ws-phase-wrap_up]'); await D.page.waitForSelector('[data-testid=ws-wrapup]')
await shot(D.page, '04-restitution-sombre')
await D.page.click('[data-testid=ws-phase-draft_modeling]')

const R = await open('bob', { reduced: true })
await R.page.goto(`${base}/#/projection/${pid}/${sid}`); await R.page.waitForSelector('[data-testid=wsp-map]')
await R.page.evaluate(() => document.querySelector('.wsp-node')?.classList.add('new'))
const anim = await R.page.evaluate(() => getComputedStyle(document.querySelector('.wsp-node')).animationName)
log('mouvements réduits : aucune animation sur la carte', anim === 'none', anim)

const E = await open('alice', { lang: 'en' })
await E.page.goto(`${base}/#/projet/${pid}/atelier`); await E.page.waitForSelector('[data-testid=ws-screen]'); await E.page.click('[data-testid=ws-view-glossary]')
log('version anglaise : libellés de l\'atelier', /Glossary/.test(await E.page.locator('[data-testid=ws-glossary]').innerText()))
await shot(E.page, '05-poste-ba-en')
const EP = await E.ctx.newPage(); await EP.setViewportSize({ width: 1920, height: 1080 })
await EP.goto(`${base}/#/projection/${pid}/${sid}`); await EP.waitForSelector('[data-testid=wsp-map]'); await sleep(600)
log('vue projetée en anglais', /Our questions/.test(await EP.locator('body').innerText()))
await shot(EP, '05-vue-projetee-en')
await EP.setViewportSize({ width: 1440, height: 900 }); await sleep(400); await shot(EP, '05-vue-projetee-en-1440')
const EB = await open('bob', { lang: 'en' })
await EB.page.goto(`${base}/#/projet/${pid}/atelier`); await EB.page.click('[data-testid=ws-pview-glossary]'); await EB.page.waitForSelector('[data-testid=ws-participant]'); await sleep(600)
log('vue participant en anglais', /Suggest/.test(await EB.page.locator('[data-testid=ws-participant]').innerText()))
await shot(EB.page, '05-participant-en')

log('aucune erreur de page ni de console', errs.length === 0, errs.slice(0, 5).join(' | '))
await browser.close()
console.log(ko ? `${ko} KO` : 'Recette L57 : tout est OK')
process.exit(ko ? 1 : 0)
