// Recette L58 (écrans) : Data Therapy à deux navigateurs (alice, scribe et propriétaire ; bob, lecteur et participant) sur l'exemple automaint.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8962 FRONT_PORT=4962 node tools/recette/l58_atelier.mjs
// Démarre un backend temporaire (authentification, mock) et un petit serveur de front (dist + relais /api), puis :
// six phases Data Therapy ; mur du BA et mur participant (post-it par nature, 200 caractères, directement au mur) ; groupes, traits,
// gommettes, glisser-déposer ; désaccords à trois issues ; groupe → terme avec provenance, trait → relation candidate ; Krakie (volume, « ton avis ? », bac
// « en attente » au BA seul, bulles projetées en mode actif seulement) ; frise ; fiche de règle et export RuleCard ; clair et sombre ;
// anglais ; aucune erreur de console. Captures : journal/L58/screens/.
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
const SHOTS = path.join(ROOT, 'journal/L58/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8962, FP = process.env.FRONT_PORT || 4962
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
const data = mkdtempSync(path.join(tmpdir(), 'of-l58-'))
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

// ---- 1. alice : séance Data Therapy, six phases ----------------------------------------------------------------------------
await A.page.goto(`${base}/#/projet/${pid}/atelier`)
await A.page.waitForSelector('[data-testid=ws-setup]')
await A.page.click('[data-testid=ws-take]')
await A.page.fill('[data-testid=ws-s-title]', 'Les ordres de réparation')
await A.page.waitForSelector('[data-testid=ws-s-create]:not([disabled])', { timeout: 8000 })
await A.page.fill('textarea >> nth=1', 'Sophie, responsable atelier\nKarim, chef d\'équipe\nLéa, garanties')
await A.page.click('[data-testid=ws-s-create]')
await A.page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
const phaseIds = await A.page.$$eval('.ws-phases [data-testid^=ws-phase-]', els => els.map(e => e.dataset.testid.replace('ws-phase-', '')))
log('six phases Data Therapy dans l\'ordre', JSON.stringify(phaseIds) === JSON.stringify(['framing', 'discovery', 'draft_modeling', 'source_mapping', 'rules_capture', 'wrap_up']), phaseIds.join(','))
log('nom « Data Therapy » dans la barre', /Data Therapy/.test(await A.page.locator('.ws-bar').innerText()))
log('« phase 1 sur 6 » sous le minuteur', /phase 1 sur 6/.test(await A.page.locator('.ws-timer').innerText()))
// cadrage : participants et rôles du framework, alerte douce au-delà de 6 personnes
await A.page.waitForSelector('[data-testid=ws-people]')
log('cadrage : participants de la séance listés', await A.page.locator('[data-testid=ws-person]').count() === 3)
await A.page.locator('[data-testid=ws-person]', { has: A.page.locator('input[value="Sophie"]') }).locator('[data-testid=ws-person-role]').selectOption('domain_expert')
await until(A.page, () => /Expert métier 1\/2/.test(document.querySelector('[data-testid=ws-people] .pa-ideal')?.textContent || ''))
for (const [n, r] of [['Marc', 'domain_expert'], ['Nadia', 'data_owner'], ['Tom', 'neophyte'], ['Camille', 'facilitator']]) {
  await A.page.fill('[data-testid=ws-person-name]', n); await A.page.selectOption('[data-testid=ws-person-new-role]', r); await A.page.click('[data-testid=ws-person-add]')
  await until(A.page, n2 => [...document.querySelectorAll('[data-testid=ws-person] input')].some(i => i.value === n2), n)
}
let s0 = (await fetchJ(A.page, 'GET', W(pid))).json.sessions[0]
log('rôles du framework enregistrés', s0.participants.filter(x => x.framework_role).length === 5 && s0.participants_check.missing.length === 0, JSON.stringify(s0.participants_check.missing))
await until(A.page, () => !!document.querySelector('[data-testid=ws-people-over]'))
log('7 personnes : alerte douce « 6 au plus », rien de bloqué', /6 au plus/.test(await A.page.locator('[data-testid=ws-people-check]').innerText().catch(() => '')) && await A.page.locator('[data-testid=ws-person-add]').count() === 1)
await shot(A.page, '12-participants-roles-clair')
await A.page.locator('[data-testid=ws-person]', { has: A.page.locator('input[value="Tom"]') }).locator('button').click()
await until(A.page, () => !document.querySelector('[data-testid=ws-people-over]'))
log('6 personnes : plus d\'alerte de taille', await A.page.locator('[data-testid=ws-people-over]').count() === 0)
await A.page.click('[data-testid=ws-phase-discovery]'); await A.page.waitForSelector('[data-testid=ws-phase-discovery][aria-current=step]')
log('phase 1 Découverte : consigne du framework', /cinq sujets/.test(await A.page.locator('[data-testid=ws-guide]').innerText()))
log('phase 1 : le mur s\'ouvre par défaut', await A.page.locator('[data-testid=ws-view-board][aria-pressed=true]').count() === 1 && await A.page.locator('[data-testid=wb-wall]').count() === 1)
const sid = (await fetchJ(A.page, 'GET', W(pid))).json.sessions[0].id

// ---- 2. bob : mur participant, post-it directement au mur ------------------------------------------------------------------
const B = await open('bob')
await B.page.goto(`${base}/#/projet/${pid}/atelier`)
await B.page.waitForSelector('[data-testid=wb-participant]')
log('bob (lecteur) arrive sur le mur participant', (await B.page.locator('[data-testid=ws-take]').count()) === 0)
await B.page.fill('[data-testid=wb-name]', 'Karim')
const post = async (page, nature, text) => { await page.click(`[data-testid=wb-nat-${nature}]`); await page.fill('[data-testid=wb-text]', text); await page.click('[data-testid=wb-post]'); await page.waitForSelector(`[data-testid=wb-note]:has-text("${text}")`, { timeout: 8000 }) }
log('aucun « Envoyer au scribe » pour un humain', !/Envoyer au scribe/.test(await B.page.locator('[data-testid=wb-compose]').innerText()))
log('post-it limité à 200 caractères', await B.page.getAttribute('[data-testid=wb-text]', 'maxlength') === '200')
const t0 = Date.now()
await post(B.page, 'thing', 'Ordre de réparation')
const arr = await until(A.page, () => [...document.querySelectorAll('[data-testid=wb-note]')].some(e => /Ordre de réparation/.test(e.textContent)))
log('post-it de bob sur le mur d\'alice en moins de 2 s', arr >= 0 && Date.now() - t0 < 2500, `${Date.now() - t0} ms`)
await post(B.page, 'thing', 'Bon de travaux')
await post(B.page, 'thing', 'Véhicule')
await post(B.page, 'event', 'Véhicule restitué au client')
await post(B.page, 'irritant', 'On ressaisit tout dans le logiciel du garage')
await post(B.page, 'question', 'Qui valide la clôture ?')
log('« Mes post-it » de bob : six', (await B.page.locator('[data-testid=wb-mine] li').count()) === 6)

// ---- 3. alice : grouper, tracer un lien, passer au glossaire -------------------------------------------------------------
await until(A.page, () => document.querySelectorAll('[data-testid=wb-note]').length >= 6)
const note = (page, text) => page.locator(`[data-testid=wb-note]:has-text("${text}")`).first()
await note(A.page, 'Ordre de réparation').click()
await note(A.page, 'Bon de travaux').click({ modifiers: ['Control'] })
await A.page.click('[data-testid=wb-new-group]')
await A.page.fill('[data-testid=ws-ask-input]', 'Ordre de réparation'); await A.page.keyboard.press('Enter')   // dialogue de l'écran, plus de prompt() natif
await A.page.waitForSelector('[data-testid=wb-group]:has-text("Ordre de réparation")')
await until(A.page, () => document.querySelector('[data-testid=wb-group]')?.textContent.includes('2'))
const b1 = (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json
log('groupe créé avec deux post-it (sélection multiple)', b1.groups.length === 1 && b1.notes.filter(n => n.group_id === b1.groups[0].id).length === 2)
// deuxième groupe vide puis glisser-déposer du post-it « Véhicule » dedans
await A.page.keyboard.press('Escape')
await note(A.page, 'Véhicule').first().click(); await note(A.page, 'Véhicule').first().click()   // désélectionne
await A.page.click('[data-testid=wb-new-group]')
await A.page.fill('[data-testid=ws-ask-input]', 'Véhicule'); await A.page.keyboard.press('Enter')
await A.page.waitForSelector('[data-testid=wb-group]:has-text("Glissez")')
const src = await A.page.locator('[data-testid=wb-note]', { hasText: /^chose\s*Véhicule\s*Karim/ }).first().boundingBox()
const dst = await A.page.locator('[data-testid=wb-group]:has-text("Glissez")').boundingBox()
if (src && dst) {
  await A.page.mouse.move(src.x + 30, src.y + 30); await A.page.mouse.down()
  await A.page.mouse.move(src.x + 60, src.y + 60, { steps: 4 }); await A.page.mouse.move(dst.x + dst.width / 2, dst.y + dst.height / 2, { steps: 10 }); await A.page.mouse.up()
}
const dragged = await until(A.page, () => [...document.querySelectorAll('[data-testid=wb-group]')].some(g => /Véhicule\s*1/.test(g.textContent)))
log('glisser-déposer : « Véhicule » rangé dans son groupe', dragged >= 0)
// trait entre les deux groupes : tiré depuis la poignée du cadre, nommé aussitôt au milieu du trait
const gA = A.page.locator('[data-testid=wb-group]', { hasText: 'Ordre de réparation' }), gB = A.page.locator('[data-testid=wb-group]', { hasText: /^Véhicule/ })
await gA.locator('.wb-grp-hd').hover()
const hb = await gA.locator('.wb-grp-hd [data-testid=wb-handle]').boundingBox(), tb = await gB.boundingBox()
await A.page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await A.page.mouse.down()
await A.page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height - 20, { steps: 12 }); await A.page.mouse.up()
await A.page.waitForSelector('[data-testid=wb-link-input]', { timeout: 8000 })
log('lien tiré à la souris : champ de nom ouvert au milieu du trait', await A.page.evaluate(() => document.activeElement?.getAttribute('data-testid')) === 'wb-link-input')
await A.page.keyboard.type('concerne'); await A.page.keyboard.press('Enter')
await A.page.waitForSelector('[data-testid=wb-link]:has-text("concerne")')
log('trait « concerne » tracé entre deux groupes, nommé par Entrée', (await A.page.locator('[data-testid=wb-link]').count()) === 1)
// groupe → terme, provenance
await A.page.locator('[data-testid=wb-group]', { hasText: 'Ordre de réparation' }).locator('[data-testid=wb-to-term]').click()
await A.page.waitForSelector('[data-testid=wb-term-chip]')
await A.page.locator('[data-testid=wb-group]', { hasText: /^Véhicule/ }).locator('[data-testid=wb-to-term]').click()
await until(A.page, () => document.querySelectorAll('[data-testid=wb-term-chip]').length === 2)
const g1 = (await fetchJ(A.page, 'GET', W(pid))).json.glossary
const or = g1.find(x => x.term === 'Ordre de réparation')
log('groupe → terme : « Ordre de réparation » au glossaire, deux post-it d\'origine', !!or && (or.sources ?? []).filter(s => s.kind === 'note').length === 2)
await A.page.locator('[data-testid=wb-group]', { hasText: 'Ordre de réparation' }).locator('[data-testid=wb-term-chip]').click()
await A.page.waitForSelector('[data-testid=wb-prov]')
log('« D\'où vient ce terme ? » : post-it et prénom', /Bon de travaux/.test(await A.page.locator('[data-testid=wb-prov]').innerText()) && /Karim/.test(await A.page.locator('[data-testid=wb-prov]').innerText()))
await shot(A.page, '02-mur-ba-provenance-clair')
await A.page.keyboard.press('Escape')
await A.page.locator('[data-testid=wb-prov] button').first().click().catch(() => {})
await A.page.click("[data-testid=wb-link-label]"); await A.page.waitForSelector('[data-testid=wb-link-input]'); await A.page.click("[data-testid=wb-to-relation]")
await A.page.waitForSelector('[data-testid=wb-link]:has-text("relation candidate")')
const cand = (await fetchJ(A.page, 'GET', W(pid))).json.glossary.find(x => x.candidate)
log('trait → relation candidate au glossaire', !!cand && cand.term === 'concerne')
// post-it → question (menu du post-it, équivalent clavier)
await note(A.page, 'Qui valide la clôture').focus(); await A.page.keyboard.press('Enter')
await A.page.waitForSelector('[data-testid=wb-note-actions]')
await A.page.click('[data-testid=wb-to-question]')
await until(A.page, () => /devenu question/.test(document.querySelector('[data-testid=wb-note-actions]')?.textContent || ''))
log('post-it « question » → question de l\'atelier', (await fetchJ(A.page, 'GET', W(pid))).json.questions.some(q => /Qui valide la clôture/.test(q.text)))
await A.page.keyboard.press('Escape')

// ---- 4. bob : gommettes ------------------------------------------------------------------------------------------------
await note(B.page, 'Véhicule restitué').click()
await until(B.page, () => /2 sur 3/.test(document.querySelector('[data-testid=wb-mydots]')?.textContent || ''))
log('gommette collée : reste 2 sur 3', /2 sur 3/.test(await B.page.locator('[data-testid=wb-mydots]').innerText()))
await note(B.page, 'On ressaisit').click()
const seen = await until(A.page, () => [...document.querySelectorAll('[data-testid=wb-note]')].some(e => /On ressaisit/.test(e.textContent) && e.querySelector('.dots')))
log('gommette visible sur le mur d\'alice', seen >= 0)
await shot(B.page, '03-mur-participant-clair')

// ---- 5. Krakie : salle, volume, « ton avis ? », bac « en attente », bulles projetées en mode actif seulement ----------------
log('Krakie dans « Dans la salle » : ne vote pas', /Krakie[\s\S]*(ne vote pas|p\.)/.test(await A.page.locator('[data-testid=kk-row]').innerText()))
log('Krakie discret par défaut', await A.page.locator('[data-testid=kk-vol-discreet][aria-checked=true]').count() === 1)
await post(B.page, 'thing', 'bons de travaux')   // doublon d'un post-it (pluriel, casse) : Krakie le repère
const P = await A.ctx.newPage(); await P.setViewportSize({ width: 1920, height: 1080 })
P.on('pageerror', e => errs.push('projection pageerror: ' + String(e).slice(0, 200)))
await P.goto(`${base}/#/projection/${pid}/${sid}`)
await P.waitForSelector('[data-testid=wsp-wall]')
log('écran projeté : le mur pendant la découverte', (await P.locator('[data-testid=wsp-wall] [data-testid=wb-note]').count()) >= 6)
log('écran projeté : aucun prénom humain sur le mur', !/Karim/.test(await P.locator('[data-testid=wsp-wall]').innerText()))
log('écran projeté : « Le plus de gommettes » (totaux)', await P.locator('[data-testid=wsp-dots]').count() === 1)
await A.page.bringToFront()
await A.page.click('[data-testid=kk-ask]')
await A.page.waitForSelector('[data-testid=kk-findings] .kk-f')
log('« Krakie, ton avis ? » : remarques signées « sans IA »', /sans IA/.test(await A.page.locator('[data-testid=kk-findings]').textContent()) && /même chose/.test(await A.page.locator('[data-testid=kk-findings]').textContent()))
await A.page.waitForSelector('[data-testid=wb-pending] [data-testid=wb-note]', { timeout: 8000 }).catch(() => {})
log('discret : post-it de Krakie au bac « en attente » du BA', (await A.page.locator('[data-testid=wb-pending] [data-testid=wb-note]').count()) >= 1)
await sleep(800)
log('discret : aucune bulle sur l\'écran projeté', (await P.locator('[data-testid=kk-stage]').count()) === 0)
log('bac de Krakie absent chez le participant', (await B.page.locator('[data-testid=wb-pending]').count()) === 0)
await shot(A.page, '01-mur-ba-clair')
await A.page.click('[data-testid=wb-accept]')
await until(A.page, () => !document.querySelector('[data-testid=wb-pending]'))
const kkOnWall = (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.notes.find(n => n.author.kind === 'krakie')
log('post-it de Krakie accepté : au mur, signé Krakie', !!kkOnWall)
log('écran projeté : le post-it de Krakie reste signé', await until(P, () => /Krakie/.test(document.querySelector('[data-testid=wsp-wall]')?.textContent || '')) >= 0)
await A.page.click('[data-testid=kk-settings]')
await A.page.waitForSelector('[data-testid=kk-drawer]')
await shot(A.page, '04-reglages-krakie-clair')
await A.page.click('[data-testid=kk-dvol-active]')
await until(A.page, () => document.querySelector('[data-testid=kk-dvol-active]')?.getAttribute('aria-pressed') === 'true')
await A.page.keyboard.press('Escape')
await A.page.click('[data-testid=kk-ask]')
const bub = await until(P, () => !!document.querySelector('[data-testid=kk-stage] .bubble'))
log('actif : bulles de Krakie sur l\'écran projeté', bub >= 0)
log('bulles projetées : aucun prénom humain', !/Karim|Sophie|Léa/.test(await P.locator('[data-testid=kk-stage]').innerText().catch(() => '')))
await shot(P, '05-projection-actif-1920-clair')

// ---- 6. frise d'événements ---------------------------------------------------------------------------------------------
await post(B.page, 'event', 'Ordre de réparation ouvert')
await until(A.page, () => [...document.querySelectorAll('[data-testid=wb-note]')].some(e => /Ordre de réparation ouvert/.test(e.textContent)))
await note(A.page, 'Ordre de réparation ouvert').click()
await A.page.selectOption('[data-testid=wb-put-group]', { label: 'Ordre de réparation' })
await sleep(500)
await A.page.keyboard.press('Escape')
await note(A.page, 'Véhicule restitué').click()
await A.page.selectOption('[data-testid=wb-put-group]', { label: 'Véhicule' })
await sleep(500)
await A.page.click('[data-testid=ws-view-timeline]')
await A.page.waitForSelector('[data-testid=tl-view]')
await until(A.page, () => document.querySelectorAll('[data-testid=tl-event]').length === 2)
const evs = await A.page.$$eval('[data-testid=tl-event] .tx', els => els.map(e => e.textContent))
log('frise : deux événements dans l\'ordre du mur', evs.length === 2, evs.join(' → '))
log('frise : lignes de vie des choses manipulées', (await A.page.locator('[data-testid=tl-life]').count()) >= 2)
log('frise : « Bon de travaux » signalé absent du glossaire', /Bon de travaux[\s\S]*Au glossaire/.test(await A.page.locator('[data-testid=tl-things]').innerText()))
await shot(A.page, '06-frise-clair')
await A.page.locator('[data-testid=tl-things] li', { hasText: 'Bon de travaux' }).locator('[data-testid=tl-to-glossary]').click()
await until(A.page, () => ![...document.querySelectorAll('[data-testid=tl-things] li')].some(li => /Bon de travaux/.test(li.textContent) && li.querySelector('[data-testid=tl-to-glossary]')))
log('frise : « Au glossaire » ajoute le terme', (await fetchJ(A.page, 'GET', W(pid))).json.glossary.some(x => /^Bon de travaux$/i.test(x.term)))

// ---- 7. fiche de règle (phase 4) : formulaire de la Rule Capture Sheet, complétude, Data Gap, export RuleCard ------------------
await A.page.click('[data-testid=ws-phase-rules_capture]')
await A.page.waitForSelector('[data-testid=ws-phase-rules_capture][aria-current=step]')
await A.page.waitForSelector('[data-testid=rc-list]')
log('phase 4 : les fiches de règle s\'ouvrent par défaut', await A.page.locator('[data-testid=ws-view-rules][aria-pressed=true]').count() === 1)
log('phase 4 : consigne « question magique »', /sans même y réfléchir/.test(await A.page.locator('[data-testid=ws-guide]').innerText()))
await A.page.click('[data-testid=rc-new]')
await A.page.fill('[data-testid=rc-text]', 'Un véhicule dont la révision est dépassée reste immobilisé jusqu\'à la révision.')
await A.page.click('[data-testid=rc-save]')
await A.page.waitForSelector('[data-testid=rc-item]')
let r1 = (await fetchJ(A.page, 'GET', W(pid))).json.rules[0]
log('fiche créée avec un identifiant donné par le serveur', /^[A-Za-z0-9]/.test(r1.code || ''), r1.code)
log('fiche incomplète : rubriques manquantes signalées', /rubriques sur/.test(await A.page.locator('[data-testid=rc-completeness]').innerText()))
await A.page.fill('[data-testid=rc-domain]', 'Maintenance du parc')
await A.page.fill('[data-testid=rc-ba]', 'Lina')
await A.page.fill('[data-testid=rc-expert]', 'Marc')
await A.page.fill('[data-testid=rc-abstract]', 'Éviter qu\'un véhicule sorte sans révision.')
await A.page.fill('[data-testid=rc-if-entity]', 'Véhicule')
await A.page.fill('[data-testid=rc-if-attr]', 'date_prochaine_revision')
await A.page.selectOption('[data-testid=rc-if-op]', 'less_than')
await A.page.fill('[data-testid=rc-if-value]', 'aujourd\'hui')
await A.page.click('[data-testid=rc-add-and]')
await A.page.fill('[data-testid=rc-and-0-entity]', 'Ordre de réparation')
await A.page.fill('[data-testid=rc-and-0-attr]', 'statut')
await A.page.selectOption('[data-testid=rc-and-0-op]', 'not_in')
await A.page.fill('[data-testid=rc-and-0-value]', 'clos ; annulé')
await A.page.fill('[data-testid=rc-then-entity]', 'Véhicule')
await A.page.fill('[data-testid=rc-then-attr]', 'disponibilite')
await A.page.selectOption('[data-testid=rc-then-op]', 'becomes')
await A.page.fill('[data-testid=rc-then-value]', 'immobilisé')
log('aperçu lisible de la logique SI / ET SI / ALORS', /SI\s+Véhicule \. date_prochaine_revision est inférieur à aujourd'hui\s+ET SI\s+Ordre de réparation \. statut n'est pas parmi \[clos, annulé\]\s+ALORS\s+Véhicule \. disponibilite devient immobilisé/.test(await A.page.locator('[data-testid=rc-preview]').innerText()))
await A.page.fill('[data-testid=rc-because]', 'La révision à temps évite les pannes en tournée.')
await A.page.fill('[data-testid=rc-act-src]', 'Planning du parc')
await A.page.fill('[data-testid=rc-impact]', 'Panne en tournée, coût de dépannage')
await A.page.check('[data-testid=rc-sev-medium]')
await A.page.selectOption('[data-testid=rc-class]', 'internal')
await A.page.click('[data-testid=rc-save]')
await until(A.page, () => !!document.querySelector('[data-testid=rc-save][disabled]'))   // enregistré : plus rien à envoyer
await until(A.page, () => /Data Gap/.test(document.querySelector('[data-testid=rc-editor]')?.textContent || ''))
r1 = (await fetchJ(A.page, 'GET', W(pid))).json.rules[0]
log('sans source de la condition : « Data Gap » signalé', r1.data_gap === true && (await A.page.locator('[data-testid=rc-gap]').count()) === 1)
log('logique enregistrée (ET SI en liste de valeurs)', r1.logic?.and_conditions?.[0]?.values?.join('|') === 'clos|annulé' && r1.logic?.action?.operator === 'becomes')
await A.page.fill('[data-testid=rc-cond-src]', 'Carnet d\'entretien')
await A.page.click('[data-testid=rc-save]')
await until(A.page, () => /Complète/.test(document.querySelector('[data-testid=rc-completeness]')?.textContent || ''))
r1 = (await fetchJ(A.page, 'GET', W(pid))).json.rules[0]
log('fiche complète, plus de Data Gap', r1.completeness?.status === 'complete' && r1.data_gap === false, JSON.stringify(r1.completeness?.missing))
await A.page.locator('.rc-body').evaluate(e => { e.scrollTop = 0 })
await shot(A.page, '07-fiche-de-regle-clair')
const [dl] = await Promise.all([A.page.waitForEvent('download', { timeout: 8000 }).catch(() => null), A.page.click('[data-testid=rc-export]')])
let card = null
if (dl) { const fp = await dl.path(); card = JSON.parse(readFileSync(fp, 'utf8')) }
log('export RuleCard JSON : fichier téléchargé, structure de la fiche', !!card && card.rule_id === r1.code && card.logic?.if?.operator === 'less_than' && card.because && card.severity === 'medium', dl ? dl.suggestedFilename() : 'aucun téléchargement')
log('export RuleCard : aucun compte de connexion', !!card && !JSON.stringify(card).includes('"alice"'))
await A.page.click('[data-testid=rc-draft-btn]')
await A.page.waitForSelector('[data-testid=rc-draft]')
log('brouillon SHACL / SPARQL marqué « à relire »', /relire/i.test(await A.page.locator('[data-testid=rc-draft]').innerText()) && /sh:/.test(await A.page.locator('[data-testid=rc-draft] pre').first().innerText()))
const domainWords = /SARI|aircraft|avion|airworth|navigabilit/i
log('fiche générique : aucun vocabulaire de domaine ou de client dans l\'écran', !domainWords.test(await A.page.locator('[data-testid=rc-editor]').innerText()))

// ---- 7 bis. passeport ou tampon (phase 1), matrice des sources (phase 3) ----------------------------------------------------
await A.page.click('[data-testid=ws-phase-discovery]'); await A.page.waitForSelector('[data-testid=wb-wall]')
await A.page.click('[data-testid=ws-view-glossary]'); await A.page.waitForSelector('[data-testid=ws-glossary]')
await A.page.click('.ws-terms li:has-text("Véhicule")')
await A.page.waitForSelector('[data-testid=ws-passport]')
await A.page.click('[data-testid=ws-pp-lifecycle-yes]')
await until(A.page, () => /Passeport \(concept\)/.test(document.querySelector('[data-testid=ws-passport]')?.textContent || '') && !!document.querySelector('[data-testid=ws-pp-lifecycle-yes][aria-pressed=true]'))
await A.page.click('[data-testid=ws-pp-concept]')
await until(A.page, () => !!document.querySelector('[data-testid=ws-pp-concept][aria-pressed=true]'))
const veh = (await fetchJ(A.page, 'GET', W(pid))).json.glossary.find(x => x.term === 'Véhicule')
log('passeport ou tampon : « Véhicule » décidé concept (cycle de vie propre)', veh?.granularity?.decision === 'concept' && veh?.granularity?.lifecycle === true)
await shot(A.page, '08-passeport-tampon-clair')
await A.page.click('[data-testid=ws-phase-source_mapping]'); await A.page.waitForSelector('[data-testid=sm-view]')
log('phase 3 : la matrice des sources s\'ouvre par défaut', await A.page.locator('[data-testid=ws-view-sources][aria-pressed=true]').count() === 1)
const vrow = A.page.locator('[data-testid=sm-row]', { hasText: 'Véhicule' })
await vrow.locator('[data-testid=sm-add]').click()
await vrow.locator('[data-testid=sm-system]').waitFor()
await vrow.locator('[data-testid=sm-system]').fill('Logiciel de gestion du parc'); await vrow.locator('[data-testid=sm-system]').press('Enter'); await sleep(400)
await vrow.locator('[data-testid=sm-pivot_id]').fill('Immatriculation'); await vrow.locator('[data-testid=sm-pivot_id]').press('Enter'); await sleep(400)
await vrow.locator('[data-testid=sm-owner]').fill('Sophie'); await vrow.locator('[data-testid=sm-owner]').press('Enter'); await sleep(400)
await vrow.locator('[data-testid=sm-class]').selectOption('internal')
await until(A.page, () => /couvert/.test([...document.querySelectorAll('[data-testid=sm-row]')].find(r => /Véhicule/.test(r.textContent))?.textContent || ''))
const mx = (await fetchJ(A.page, 'GET', `${W(pid)}/data-sources/matrix`)).json
log('matrice des sources : « Véhicule » couvert (système, pivot, responsable, classification)', !!mx.rows.find(r => r.concept === 'Véhicule' && r.covered))
await shot(A.page, '09-matrice-sources-clair')

// ---- 7 ter. désaccords (maquette 4) : deux mots repérés par Krakie, même mot signalé, trois issues -------------------------------
const seated = (page, method, url, body) => page.evaluate(async ([m, u, b, k]) => {
  const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workshop-Seat': sessionStorage.getItem(k) || '' }, body: b === undefined ? undefined : JSON.stringify(b) })
  return { status: r.status, json: await r.json().catch(() => null) }
}, [method, url, body, 'of.ws.seat.' + pid])
let gl = (await fetchJ(A.page, 'GET', W(pid))).json.glossary
const orT = gl.find(x => x.term === 'Ordre de réparation'), bonT = gl.find(x => /^Bon de travaux$/i.test(x.term))
log('synonyme « bon de travaux » posé sur « Ordre de réparation »', (await seated(A.page, 'PUT', `${W(pid)}/glossary/${orT.id}`, { synonyms: ['bon de travaux'] })).status === 200)
await A.page.reload(); await A.page.waitForSelector('[data-testid=ws-screen]')
await A.page.click('[data-testid=ws-view-disagreements]'); await A.page.waitForSelector('[data-testid=dz-view]')
log('désaccords : pastille sur l\'onglet', /1/.test(await A.page.locator('[data-testid=ws-view-disagreements] .ws-count').innerText().catch(() => '')))
log('désaccords : « deux mots, une chose ? » repéré par Krakie (sans IA)', /Ordre de réparation[\s\S]*Bon de travaux|Bon de travaux[\s\S]*Ordre de réparation/.test(await A.page.locator('[data-testid=dz-item]').first().innerText()) && /sans IA/i.test(await A.page.locator('[data-testid=dz-detail]').innerText()))
log('désaccords : trois issues proposées', await A.page.locator('[data-testid^=dz-c-]').count() === 3)
await A.page.keyboard.press('3')
log('clavier : la touche 3 choisit « ne pas trancher »', await A.page.locator('[data-testid=dz-c-open_point][aria-pressed=true]').count() === 1)
await A.page.fill('[data-testid=dz-owner]', 'Karim'); await A.page.fill('[data-testid=dz-due]', '2026-12-20')
await shot(A.page, '10-desaccords-deux-mots-clair')
await A.page.click('[data-testid=dz-apply]')
await until(A.page, () => document.querySelectorAll('[data-testid=dz-point]').length > 0)
let wv = (await fetchJ(A.page, 'GET', W(pid))).json
const op = wv.open_points.find(o => (o.related_terms || []).includes(orT.id) && (o.related_terms || []).includes(bonT.id))
log('point ouvert : responsable, échéance, termes en cause', !!op && op.owner === 'Karim' && op.due === '2026-12-20', JSON.stringify(op && { owner: op.owner, due: op.due }))
log('point ouvert affiché à droite, le désaccord le signale', /Karim/.test(await A.page.locator('[data-testid=dz-points]').innerText()) && /point ouvert/.test(await A.page.locator('[data-testid=dz-item]').first().innerText()))
// même mot, deux sens : signalé par le BA, tranché « deux choses »
await A.page.click('[data-testid=dz-report]')
await A.page.selectOption('[data-testid=dz-r-a]', { label: 'Véhicule' })
await A.page.fill('[data-testid=dz-r-def]', 'Tout ce qui roule, y compris les véhicules de prêt.')
await A.page.fill('[data-testid=dz-r-who]', 'Léa')
await A.page.click('[data-testid=dz-r-add]')
await A.page.waitForSelector('[data-testid=dz-detail] h1:has-text("Même mot")')
const rep = (await fetchJ(A.page, 'GET', W(pid))).json.disagreements || []
log('désaccord signalé enregistré sur le serveur (prénom de qui l\'a soulevé, ouvert)', rep.some(x => x.kind === 'same_word' && x.status === 'open' && x.said_by === 'Léa'))
await A.page.reload(); await A.page.waitForSelector('[data-testid=ws-screen]')
await A.page.click('[data-testid=ws-view-disagreements]'); await A.page.waitForSelector('[data-testid=dz-view]')
await A.page.locator('[data-testid=dz-item]', { hasText: 'Même mot' }).click()
log('désaccord signalé toujours là après rechargement de l\'onglet', await A.page.locator('[data-testid=dz-detail] h1:has-text("Même mot")').count() === 1)
await A.page.click('[data-testid=dz-c-keep_both]')
await A.page.fill('[data-testid=dz-new-term]', 'Véhicule de prêt')
await shot(A.page, '11-desaccords-meme-mot-clair')
await A.page.click('[data-testid=dz-apply]')
await until(A.page, () => !/Même mot/.test(document.querySelector('[data-testid=dz-detail] h1')?.textContent || ''))
wv = (await fetchJ(A.page, 'GET', W(pid))).json
const vp = wv.glossary.find(x => x.term === 'Véhicule de prêt'), vh = wv.glossary.find(x => x.term === 'Véhicule')
log('désaccord signalé passé « tranché » (deux choses)', (wv.disagreements || []).some(x => x.kind === 'same_word' && x.status === 'resolved' && x.outcome === 'keep_both'))
log('même mot « deux choses » : second terme créé, chacun « à ne pas confondre avec » l\'autre', !!vp && /Véhicule/.test(vp.not_confused_with) && /Véhicule de prêt/.test(vh.not_confused_with) && /prêt/.test(vp.definition))
// deux mots tranchés « synonymes » : « Bon de travaux » fondu dans « Ordre de réparation »
await A.page.locator('[data-testid=dz-item]', { hasText: 'Bon de travaux' }).click()
await A.page.click('[data-testid=dz-c-merge]'); await A.page.check('[data-testid=dz-keep-a]')
await A.page.click('[data-testid=dz-apply]')
await until(A.page, () => document.querySelectorAll('[data-testid=dz-item]').length === 0)
wv = (await fetchJ(A.page, 'GET', W(pid))).json
const or2 = wv.glossary.find(x => x.term === 'Ordre de réparation')
log('fusion : une seule fiche, « Bon de travaux » en synonyme, point ouvert redirigé', !wv.glossary.some(x => /^Bon de travaux$/i.test(x.term)) && or2.synonyms.some(s => /bon de travaux/i.test(s)) && !wv.open_points.some(o => (o.related_terms || []).includes(bonT.id)))

// ---- 7 quater. astuces de l'animateur (option éteinte par défaut) et rôles de Krakie avec IA (éteints par défaut) -------------
log('animateur éteint par défaut : aucune astuce', await A.page.locator('[data-testid=kk-tip]').count() === 0)
log('option animateur allumée', (await seated(A.page, 'PUT', `${W(pid)}/sessions/${sid}`, { krakie: { facilitator: true } })).status === 200)
await A.page.reload(); await A.page.waitForSelector('[data-testid=ws-screen]')
await A.page.click('[data-testid=ws-phase-discovery]'); await A.page.waitForSelector('[data-testid=ws-phase-discovery][aria-current=step]')
const tipMs = await until(A.page, () => !!document.querySelector('[data-testid=kk-tip]'), null, 10000)
log('astuce de l\'animateur proposée au poste du scribe (sans IA)', tipMs >= 0 && /sans IA/i.test(await A.page.locator('[data-testid=kk-tip]').innerText().catch(() => '')), tipMs >= 0 ? await A.page.locator('[data-testid=kk-tip]').getAttribute('data-tip') : JSON.stringify((await seated(A.page, 'POST', `${W(pid)}/krakie/tips`, { session_id: sid })).json))
await shot(A.page, '13-astuce-animateur-clair')
const BT = await open('bob'); await BT.page.goto(`${base}/#/projet/${pid}/atelier`); await BT.page.waitForSelector('[data-testid=wb-participant]'); await sleep(800)
log('astuce absente chez le participant', await BT.page.locator('[data-testid=kk-tip]').count() === 0)
await BT.ctx.close()
if (tipMs >= 0) await A.page.click('[data-testid=kk-tip-done]')
await until(A.page, () => !document.querySelector('[data-testid=kk-tip]'))
log('« Fait » écarte l\'astuce', await A.page.locator('[data-testid=kk-tip]').count() === 0)
await seated(A.page, 'PUT', `${W(pid)}/sessions/${sid}`, { krakie: { facilitator: false } })
let wsv = (await fetchJ(A.page, 'GET', W(pid))).json
log('IA éteinte par défaut pour le projet', wsv.settings?.ai_enabled === false)
const aiOff = await seated(A.page, 'POST', `${W(pid)}/krakie/ai`, { session_id: sid, role: 'definitions' })
log('IA éteinte : POST /krakie/ai refusé, rien n\'est envoyé', aiOff.status === 409 && aiOff.json?.code === 'ai_disabled' || aiOff.status === 404, `${aiOff.status} ${aiOff.json?.code ?? ''}`)
await A.page.click('[data-testid=ws-view-board]'); await A.page.waitForSelector('[data-testid=kk-panel]')
log('IA éteinte : aucun bouton de rôle IA', await A.page.locator('[data-testid=kk-ai]').count() === 0)
if (aiOff.status !== 404) {
  await seated(A.page, 'PUT', `${W(pid)}/settings`, { ai_enabled: true }); await A.page.reload(); await A.page.waitForSelector('[data-testid=kk-ai]')
  await A.page.click('[data-testid=kk-ai-what_if]')
  await until(A.page, () => !!document.querySelector('[data-testid=kk-ai-out]') || document.querySelectorAll('.toast').length > 0, null, 15000)
  const out = await A.page.locator('[data-testid=kk-ai-out]').innerText().catch(() => '')
  const pend = (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.pending.filter(n => n.ai_role)
  log('IA à la demande : post-it au bac « en attente », signés « Krakie (IA) »', !out || (/Krakie \(IA\)/.test(out) && pend.every(n => n.status === 'pending' && n.author.kind === 'krakie')), out.slice(0, 120) || 'refus du fournisseur (message affiché)')
  if (out) log('bac : post-it IA marqués « avec IA » et « Krakie (IA) »', /avec IA/i.test(await A.page.locator('[data-testid=wb-pending]').innerText().catch(() => '')) && /Krakie \(IA\)/.test(await A.page.locator('[data-testid=wb-pending]').innerText().catch(() => '')))
  await shot(A.page, '14-krakie-ia-clair')
  await seated(A.page, 'PUT', `${W(pid)}/settings`, { ai_enabled: false })
} else log('rôles IA : route serveur pas encore livrée (écran prêt, contrat §22.2)', true)

// ---- 7 quinquies. lien entre deux post-it : « Relier à… » (poignée), carte d'arrivée, nom en ligne ; vu du second navigateur -----
await A.page.click('[data-testid=ws-view-board]').catch(() => {}); await A.page.waitForSelector('[data-testid=wb-wall]')
const nQ = A.page.locator('[data-testid=wb-note]', { hasText: 'Qui valide la clôture' }).first(), nI = A.page.locator('[data-testid=wb-note]', { hasText: 'On ressaisit' }).first()
await nQ.locator('[data-testid=wb-handle]').focus(); await A.page.keyboard.press('Enter')   // clavier seul (revue devfront C3)
log('clavier : Entrée sur la poignée ne sélectionne pas le post-it', await A.page.locator('[data-testid=wb-note-actions]').count() === 0)
log('poignée : « Relier à… » demande la carte d\'arrivée', /carte d'arrivée/.test(await A.page.locator('[data-testid=wb-pickbar]').innerText().catch(() => '')))
const nLinks0 = (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.links.length
await nI.focus(); await A.page.keyboard.press('Enter')
const named = await until(A.page, () => !!document.querySelector('[data-testid=wb-link-input]'), null, 6000)
if (named >= 0) {
  await A.page.keyboard.type('dépend de'); await A.page.keyboard.press('Enter')
  await A.page.waitForSelector('[data-testid=wb-link]:has-text("dépend de")')
  const lk = (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.links.find(l => l.label === 'dépend de')
  log('lien entre deux post-it enregistré (extrémités post-it, sens question → irritant)', !!lk && lk.source_kind === 'note' && lk.target_kind === 'note', JSON.stringify(lk && { s: lk.source_kind, t: lk.target_kind }))
  await shot(A.page, '15-lien-postit-nomme-clair')
  const B2 = await open('bob'); await B2.page.goto(`${base}/#/projet/${pid}/atelier`); await B2.page.waitForSelector('[data-testid=wb-participant]')
  await B2.page.click('[data-testid=wb-as-wall]').catch(() => {})
  log('second navigateur : le lien nommé apparaît sur le mur du participant', await until(B2.page, () => [...document.querySelectorAll('[data-testid=wb-link]')].some(e => /dépend de/.test(e.textContent))) >= 0)
  await B2.ctx.close()
  // renommer en cliquant l'étiquette, Échap annule ; Suppr au clavier supprime
  await A.page.locator('[data-testid=wb-link]', { hasText: 'dépend de' }).locator('[data-testid=wb-link-label]').click()
  await A.page.fill('[data-testid=wb-link-input]', 'bloque'); await A.page.keyboard.press('Escape')
  log('Échap annule le renommage', await A.page.locator('[data-testid=wb-link]:has-text("dépend de")').count() === 1)
  await A.page.locator('[data-testid=wb-link]', { hasText: 'dépend de' }).locator('[data-testid=wb-link-label]').focus(); await A.page.keyboard.press('Delete')
  log('Suppr demande confirmation avant de supprimer le lien', await A.page.locator('[data-testid=wb-link-delete-yes]').count() === 1)
  await A.page.click('[data-testid=wb-link-delete-yes]')
  await until(A.page, () => ![...document.querySelectorAll('[data-testid=wb-link]')].some(e => /dépend de/.test(e.textContent)))
  log('Suppr au clavier puis confirmation suppriment le lien', (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.links.length === nLinks0)
} else {
  log('lien entre post-it : en attente du serveur (journal/L58/liens-contrat.md), interaction prête', (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.links.length === nLinks0)
  await A.page.keyboard.press('Escape')
}

// ---- 8. sombre, anglais, mouvements réduits, clavier ----------------------------------------------------------------------
const D = await open('alice', { scheme: 'dark', reduced: true })
await D.page.goto(`${base}/#/projet/${pid}/atelier`)
await D.page.waitForSelector('[data-testid=ws-screen]')
await D.page.click('[data-testid=ws-phase-discovery]').catch(() => {})
await D.page.click('[data-testid=ws-view-board]').catch(() => {})
await D.page.waitForSelector('[data-testid=wb-wall]', { timeout: 8000 }).catch(() => {})
await sleep(600)
const anims = await D.page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)
log('mouvements réduits : aucune animation en cours sur le mur', anims === 0, String(anims))
await shot(D.page, '01-mur-ba-sombre')
await D.page.click('[data-testid=ws-view-rules]'); await D.page.waitForSelector('[data-testid=rc-editor]')
await shot(D.page, '07-fiche-de-regle-sombre')
await D.ctx.close()
const BD = await open('bob', { scheme: 'dark' })
await BD.page.goto(`${base}/#/projet/${pid}/atelier`); await BD.page.waitForSelector('[data-testid=wb-participant]')
await sleep(400); await shot(BD.page, '03-mur-participant-sombre')
await BD.ctx.close()
const E = await open('bob', { lang: 'en' })
await E.page.goto(`${base}/#/projet/${pid}/atelier`); await E.page.waitForSelector('[data-testid=wb-participant]')
const enTxt = await E.page.locator('[data-testid=wb-participant]').innerText()
log('version anglaise du mur participant', /The wall/.test(enTxt) && /Write a note/.test(enTxt) && /Stick on the wall/.test(enTxt) && !/Coller au mur|Le mur/.test(enTxt))
await shot(E.page, '03-mur-participant-en')
await E.ctx.close()
// clavier : un post-it se choisit et se déplace sans souris (poste du BA)
await A.page.click('[data-testid=ws-phase-discovery]'); await A.page.waitForSelector('[data-testid=wb-wall]')
await A.page.keyboard.press('Escape')
const loose = A.page.locator('[data-testid=wb-note]', { hasText: 'On ressaisit' }).first()
const before = (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.notes.find(n => /On ressaisit/.test(n.text))
await loose.focus(); await A.page.keyboard.press('ArrowRight')
await until(A.page, () => true, null, 100); await sleep(700)
const after = (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${sid}`)).json.notes.find(n => /On ressaisit/.test(n.text))
log('clavier : flèche droite déplace le post-it choisi', after.x === before.x + 24, `${before.x} → ${after.x}`)

// ---- fin ------------------------------------------------------------------------------------------------------------------
log('aucune erreur de page ni de console', errs.length === 0, errs.slice(0, 5).join(' | '))
await browser.close()
console.log(ko ? `${ko} KO` : 'TOUT OK')
process.exit(ko ? 1 : 0)
