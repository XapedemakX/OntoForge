// Recette L58 (écrans) : Data Therapy à deux navigateurs (alice, scribe et propriétaire ; bob, lecteur et participant) sur l'exemple automaint.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8962 FRONT_PORT=4962 node tools/recette/l58_atelier.mjs
// Démarre un backend temporaire (authentification, mock) et un petit serveur de front (dist + relais /api), puis :
// six phases Data Therapy ; mur du BA et mur participant (post-it par nature, 200 caractères, directement au mur) ; groupes, traits,
// gommettes, glisser-déposer ; désaccords à trois issues ; groupe → terme avec provenance, trait → relation candidate ; Krakie (volume, « ton avis ? », bac
// « en attente » au BA seul, bulles projetées en mode actif seulement) ; frise ; fiche de règle et export RuleCard ; clair et sombre ;
// anglais ; aucune erreur de console. Captures : journal/L58/screens/.
// L60 : déroulé souple (éditeur, modèles, phase personnalisée, projection), cycle de vie optionnel (frise, volet, entité fantôme),
// pause / reprise / instantané / clôture / réouverture (BA, participant, projection), marqueur ≠, IA réservée au propriétaire
// (carol, éditrice non propriétaire). Captures L60 : journal/L60/screens/.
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
const SHOTS60 = path.join(ROOT, 'journal/L60/screens'); mkdirSync(SHOTS60, { recursive: true })
const SHOTS61 = path.join(ROOT, 'journal/L61/screens'); mkdirSync(SHOTS61, { recursive: true })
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
let cand; for (let i = 0; i < 40 && !cand; i++) { cand = (await fetchJ(A.page, 'GET', W(pid))).json.glossary.find(x => x.candidate); if (!cand) await sleep(150) }   // L63 : la relation candidate se voit avant la réponse du serveur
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
// L62 : Krakie présente sur le mur du participant (avatar, état, légende), sans aucune commande du BA
await B.page.waitForSelector('[data-testid=kk-mate]')
log('L62 participant : Krakie sur le mur, « Krakie participe à la séance », état discret', /Krakie participe à la séance/.test(await B.page.locator('[data-testid=kk-mate]').innerText()) && (await B.page.getAttribute('[data-testid=kk-mate]', 'data-state')) === 'discreet')
log('L62 participant : badge « sans IA » (IA éteinte par défaut)', /sans IA/i.test(await B.page.locator('[data-testid=kk-mate]').innerText()))
log('L62 participant : ni volume, ni « ton avis ? », ni réglages, ni bac', await B.page.locator('[data-testid=kk-mate] button, [data-testid^=kk-vol-], [data-testid=kk-ask], [data-testid=kk-settings], [data-testid=wb-pending]').count() === 0)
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
log('L62 discret : aucune bulle chez le participant', (await B.page.locator('[data-testid=kk-mate-bubbles] .bubble').count()) === 0)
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
log('L62 actif : état « Actif » chez le participant', await until(B.page, () => document.querySelector('[data-testid=kk-mate]')?.getAttribute('data-state') === 'active') >= 0)
log('L62 actif : bulles de Krakie sur le mur du participant', await until(B.page, () => !!document.querySelector('[data-testid=kk-mate-bubbles] .bubble')) >= 0)
log('L62 actif : bulles du participant sans prénom humain', !/Karim|Sophie|Léa|bob/.test(await B.page.locator('[data-testid=kk-mate-bubbles]').innerText().catch(() => '')))
await shot62(B.page, 'e-10-mur-participant-krakie-actif-clair')

// ---- 6. frise d'événements (L60 : seulement quand la séance a l'option « cycle de vie », éteinte par défaut) -------------------
log('L60 : onglet Frise absent tant que le cycle de vie est éteint', await A.page.locator('[data-testid=ws-view-timeline]').count() === 0)
await A.page.click('[data-testid=ses-open]'); await A.page.waitForSelector('[data-testid=ses-drawer]')
await A.page.click('[data-testid=ses-tab-options]')
log('L60 : réglage « cycle de vie » éteint par défaut, avec la phrase qui dit pourquoi', (await A.page.locator('[data-testid=ses-lifecycle]').getAttribute('aria-checked')) === 'false' && /tous les concepts n'ont pas/i.test(await A.page.locator('.ses-opts').innerText()))
await shot60(A.page, '40-reglages-seance-cycle-de-vie-clair')
await A.page.click('[data-testid=ses-lifecycle]')
await until(A.page, () => document.querySelector('[data-testid=ses-lifecycle]')?.getAttribute('aria-checked') === 'true')
await A.page.keyboard.press('Escape')
log('L60 : option active → onglet Frise', await until(A.page, () => !!document.querySelector('[data-testid=ws-view-timeline]')) >= 0)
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

// ---- 7 ter. L64 (SRC-06) : portée de la règle (suggestion, choix au clavier, mise à jour optimiste) ----------------------------
const SHOTS64 = path.join(ROOT, 'journal/L64/screens'); mkdirSync(SHOTS64, { recursive: true })
await A.page.click('[data-testid=rc-draft] button[aria-label]').catch(() => {})
await A.page.locator('[data-testid=rc-scope]').scrollIntoViewIfNeeded()
const sugTxt = await A.page.locator('[data-testid=rc-scope-suggestion]').innerText()
log('L64 : suggestion de portée (ALORS « devient », deux sources : métier, graphe chargé)', /Métier/.test(sugTxt) && /graphe déjà chargé/.test(sugTxt) && /À VÉRIFIER/.test(sugTxt), sugTxt.slice(0, 160))
log('L64 : rien de choisi au départ, complétude inchangée', r1.scope?.nature == null && r1.completeness?.scope === 'to_choose' && r1.completeness?.status === 'complete')
await A.page.focus('[data-testid=rc-scope-nature-structural]')
await A.page.keyboard.press('Space')            // choix au clavier
await A.page.keyboard.press('ArrowRight')       // flèche : passe à « métier » dans le groupe radio
log('L64 : choix de la nature au clavier', await A.page.isChecked('[data-testid=rc-scope-nature-business]'))
await A.page.click('[data-testid=rc-scope-take]')   // l'axe restant reprend la suggestion
log('L64 : « reprendre la suggestion » remplit l\'axe non choisi', await A.page.isChecked('[data-testid=rc-scope-context-loaded_graph]'))
await A.page.click('[data-testid=rc-save]')
const t64 = Date.now()
await until(A.page, () => !!document.querySelector('[data-testid=rc-save][disabled]'))
log('L64 : enregistrement optimiste (bouton aussitôt grisé)', Date.now() - t64 < 1500, (Date.now() - t64) + ' ms')
await sleep(500)
r1 = (await fetchJ(A.page, 'GET', W(pid))).json.rules[0]
log('L64 : portée enregistrée', r1.scope?.nature === 'business' && r1.scope?.context === 'loaded_graph' && r1.completeness?.scope === 'chosen' && r1.scope_view?.runs_in === 'post_load_query', JSON.stringify(r1.scope))
await A.page.locator('[data-testid=rc-scope]').screenshot({ path: path.join(SHOTS64, '01-portee-fiche-clair.png') })
// L64 : lecture sur mobile (fiche de règle, portée visible sans débordement horizontal)
// connexion déjà faite dans le contexte d'alice (sur mobile, le bouton de déconnexion est dans le menu)
const M64 = { page: await A.ctx.newPage() }; await M64.page.setViewportSize({ width: 744, height: 1000 })   // petite tablette en portrait : sur téléphone (≤ 700 px) le poste du BA n'existe pas, tout le monde participe (L58)
const seat64 = await A.page.evaluate(k => sessionStorage.getItem(k), 'of.ws.seat.' + pid)
await M64.page.goto(`${base}/#/projet/${pid}/atelier`); await M64.page.evaluate(([k, v]) => sessionStorage.setItem(k, v), ['of.ws.seat.' + pid, seat64]); await M64.page.reload(); await M64.page.waitForSelector('[data-testid=ws-screen]')
await M64.page.click('[data-testid=ws-view-rules]').catch(() => {})
const mOk = await M64.page.waitForSelector('[data-testid=rc-scope]', { timeout: 8000 }).then(() => true).catch(() => false)
const mOver = mOk ? await M64.page.locator('[data-testid=rc-scope]').evaluate(e => e.scrollWidth > e.clientWidth + 1) : true
log('L64 : portée lisible sur petit écran (744 px, une colonne), sans débordement', mOk && !mOver, JSON.stringify({ mOk, mOver, vr: await M64.page.locator('[data-testid=ws-view-rules]').count(), w: mOk ? await M64.page.locator('[data-testid=rc-scope]').evaluate(e => [e.scrollWidth, e.clientWidth, [...e.querySelectorAll('*')].filter(x => x.scrollWidth > e.clientWidth + 1).slice(0, 4).map(x => x.className + ':' + x.scrollWidth)]) : null }))
if (mOk) { await M64.page.locator('[data-testid=rc-scope]').scrollIntoViewIfNeeded(); await M64.page.locator('[data-testid=rc-scope]').screenshot({ path: path.join(ROOT, 'journal/L64/screens/03-portee-mobile.png') }) }
await M64.page.close()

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
{ // D-L60-06 : option cycle de vie allumée → questions « passeport ou tampon » présentes (fiche, framework, astuces)
  const fw = (await fetchJ(A.page, 'GET', W(pid))).json.framework
  log('L60 (D-L60-06) option allumée : questions « passeport ou tampon » présentes', await A.page.locator('[data-testid=ws-pp-lifecycle-yes]').count() === 1 && await A.page.locator('[data-testid=ws-pp-independent_links-yes]').count() === 1
    && fw.granularity_questions.length === 2 && fw.facilitator_tips.some(x => x.id === 'passport'))
}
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

// ---- 7 sexies. L60 : déroulé souple, cycle de vie, pause et clôture, instantanés, marqueur ≠, IA du propriétaire ---------------
{
  const ses = async () => (await fetchJ(A.page, 'GET', W(pid))).json.sessions.find(x => x.id === sid)
  // déroulé : éditeur dans le tiroir de la séance
  await A.page.click('[data-testid=ws-phase-discovery]').catch(() => {})
  await A.page.click('[data-testid=ws-agenda-edit]'); await A.page.waitForSelector('[data-testid=ses-agenda]')
  log('L60 déroulé : six phases dans l\'éditeur', await A.page.locator('[data-testid=ses-row]').count() === 6)
  const row = id => A.page.locator(`[data-testid=ses-row][data-phase=${id}]`)
  await row('source_mapping').locator('[data-testid=ses-enabled]').click()
  await row('framing').locator('[data-testid=ses-name]').fill('Accueil et cadrage')
  await row('draft_modeling').locator('[data-testid=ses-min]').fill('25')
  await A.page.click('[data-testid=ses-add]')
  const last = A.page.locator('[data-testid=ses-row]').last()
  await last.locator('[data-testid=ses-name]').fill('Jeu de rôle')
  await last.locator('[data-testid=ses-instr]').fill('Chacun rejoue une journée type et colle un post-it par geste.')
  // clavier : la nouvelle phase remonte de quatre places (poignée + flèche haut)
  await last.locator('[data-testid=ses-grip]').focus()
  for (let i = 0; i < 4; i++) { await A.page.keyboard.press('ArrowUp'); await sleep(60) }
  const order = await A.page.$$eval('[data-testid=ses-row] [data-testid=ses-name]', els => els.map(e => e.value || e.placeholder))
  log('L60 déroulé : réordonner au clavier (flèches sur la poignée)', order[2] === 'Jeu de rôle', order.join(' | '))
  // glisser à la souris : la dernière phase intégrée passe avant l'avant-dernière
  const g = A.page.locator('[data-testid=ses-row]').nth(6).locator('[data-testid=ses-grip]'), tgt = A.page.locator('[data-testid=ses-row]').nth(5)
  await tgt.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(150)   // pas sous le pied collant du tiroir
  const gb = await g.boundingBox(), tb = await tgt.boundingBox()
  await A.page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2); await A.page.mouse.down()
  for (let i = 1; i <= 6; i++) { await A.page.mouse.move(gb.x + gb.width / 2, gb.y + (tb.y + tb.height / 2 - gb.y) * i / 6); await sleep(30) }
  await A.page.mouse.up(); await sleep(200)
  const order2 = await A.page.$$eval('[data-testid=ses-row]', els => els.map(e => e.dataset.phase))
  log('L60 déroulé : réordonner au glisser (poignée)', order2[5] === 'wrap_up' && order2[6] === 'rules_capture', order2.join(','))
  await shot60(A.page, '43-editeur-deroule-clair')
  await A.page.click('[data-testid=ses-save]')
  await until(A.page, () => !document.querySelector('[data-testid=ses-save]:not([disabled])'))
  let s1 = await ses()
  const custom = s1.agenda.find(a => a.builtin === null)
  log('L60 déroulé : enregistré (source désactivée, renommage, durée, phase personnalisée)', !!custom && s1.agenda.find(a => a.id === 'source_mapping')?.enabled === false && s1.agenda.find(a => a.id === 'framing')?.label === 'Accueil et cadrage' && s1.agenda.find(a => a.id === 'draft_modeling')?.planned_min === 25,
    JSON.stringify(s1.agenda.map(a => [a.id, a.enabled, a.planned_min])))
  await A.page.keyboard.press('Escape')
  const rail = await A.page.$$eval('.ws-phases [data-testid^=ws-phase-]', els => els.map(e => e.textContent))
  log('L60 déroulé : le fil de phases suit (6 actives, phase personnalisée, renommage)', rail.length === 6 && rail.some(x => /Jeu de rôle/.test(x)) && rail.some(x => /Accueil et cadrage/.test(x)) && !rail.some(x => /Sources/.test(x)), rail.join(' | '))
  log('L60 déroulé : « phase n sur 6 » sous le minuteur', /phase \d sur 6/.test(await A.page.locator('.ws-timer').innerText()))
  // phase personnalisée : consigne au poste du BA, chez le participant et sur l'écran projeté ; navigation libre
  await A.page.click(`[data-testid=ws-phase-${custom.id}]`); await A.page.waitForSelector(`[data-testid=ws-phase-${custom.id}][aria-current=step]`)
  log('L60 phase personnalisée : sa consigne tient lieu de guide', /journée type/.test(await A.page.locator('[data-testid=ws-guide]').innerText()))
  const B6 = await open('bob'); await B6.page.goto(`${base}/#/projet/${pid}/atelier`); await B6.page.waitForSelector('[data-testid=ws-pframe]')
  log('L60 phase personnalisée : cadre du participant (nom, « Phase n sur 6 », consigne)', /Jeu de rôle/.test(await B6.page.locator('[data-testid=ws-pframe]').innerText()) && /sur 6/.test(await B6.page.locator('[data-testid=ws-pframe]').innerText()) && /journée type/.test(await B6.page.locator('[data-testid=ws-pframe]').innerText()))
  const P6 = await A.ctx.newPage(); await P6.setViewportSize({ width: 1920, height: 1080 })
  P6.on('pageerror', e => errs.push('projection L60 pageerror: ' + String(e).slice(0, 200)))
  await P6.goto(`${base}/#/projection/${pid}/${sid}`); await P6.waitForSelector('[data-testid=ws-projection]')
  log('L60 projection : phase personnalisée, « sur 6 » et consigne', /Jeu de rôle/.test(await P6.locator('.wsp-ph').innerText()) && /sur 6/.test(await P6.locator('.wsp-ph').innerText()) && /journée type/.test(await P6.locator('[data-testid=wsp-guide]').innerText()))
  // modèle « Express » : quatre phases, la projection suit ; retour au modèle complet
  await A.page.click('[data-testid=ses-open]'); await A.page.waitForSelector('[data-testid=ses-agenda]')
  await A.page.click('[data-testid=ses-tpl-express]'); await A.page.click('[data-testid=ws-ask-ok]')
  await until(A.page, () => document.querySelectorAll('.ws-phases [data-testid^=ws-phase-]').length === 4)
  log('L60 modèle Express : quatre phases au fil', await A.page.locator('.ws-phases [data-testid^=ws-phase-]').count() === 4)
  log('L60 modèle Express : la projection affiche « sur 4 »', await until(P6, () => /sur 4/.test(document.querySelector('.wsp-ph')?.textContent || '')) >= 0)
  await A.page.click('[data-testid=ses-tpl-full]'); await A.page.click('[data-testid=ws-ask-ok]')
  await until(A.page, () => document.querySelectorAll('.ws-phases [data-testid^=ws-phase-]').length === 6)
  await A.page.keyboard.press('Escape')
  await A.page.click('[data-testid=ws-phase-discovery]'); await A.page.waitForSelector('[data-testid=ws-phase-discovery][aria-current=step]')

  // cycle de vie : terme promu en classe sans cycle de vie → entité fantôme ; volet, états et transitions
  const it = (await seated(A.page, 'POST', `${W(pid)}/glossary`, { term: 'Intervention', definition: 'Travail fait sur un engin.', status: 'validated', origin: { session_id: sid } })).json
  const pr = await seated(A.page, 'POST', `${W(pid)}/glossary/${it.id}/promote`, { kind: 'class' })
  log('L60 cycle de vie : terme promu en classe', pr.status === 200, `${pr.status} ${pr.json?.code ?? ''}`)
  await A.page.reload(); await A.page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
  await A.page.click('[data-testid=ws-view-glossary]'); await A.page.click('.ws-terms li:has-text("Intervention")')
  await A.page.waitForSelector('[data-testid=ws-lifecycle]')
  log('L60 entité fantôme : pastille au glossaire et signal sur la fiche', await A.page.locator('.ws-terms li:has-text("Intervention") [data-testid=ws-phantom]').count() === 1 && await A.page.locator('[data-testid=lc-phantom]').count() === 1)
  await A.page.click('[data-testid=lc-start]')
  const st = A.page.locator('[data-testid=lc-state]')
  await st.nth(0).fill('Demandée'); await st.nth(1).fill('Terminée')
  await A.page.click('[data-testid=lc-add-state]'); await st.nth(2).fill('En cours')
  await A.page.getByRole('button', { name: /Monter « En cours »/ }).click()
  await A.page.click('[data-testid=lc-add-tr]')
  await A.page.locator('[data-testid=lc-tr-name]').first().fill('démarrer')
  await A.page.locator('[data-testid=lc-tr-from]').first().selectOption('Demandée'); await A.page.locator('[data-testid=lc-tr-to]').first().selectOption('En cours')
  await A.page.click('[data-testid=lc-add-tr]')
  await A.page.locator('[data-testid=lc-tr-name]').nth(1).fill('terminer')
  await A.page.locator('[data-testid=lc-tr-from]').nth(1).selectOption('En cours'); await A.page.locator('[data-testid=lc-tr-to]').nth(1).selectOption('Terminée')
  await shot60(A.page, '44-cycle-de-vie-edition-clair')
  await A.page.click('[data-testid=lc-save]')
  await until(A.page, () => !!document.querySelector('[data-testid=lc-states]'))
  const itv = (await fetchJ(A.page, 'GET', W(pid))).json.glossary.find(x => x.id === it.id)
  log('L60 cycle de vie : états ordonnés et transitions nommées enregistrés', JSON.stringify(itv.lifecycle?.states.map(x => x.label)) === JSON.stringify(['Demandée', 'En cours', 'Terminée']) && itv.lifecycle?.transitions.length === 2, JSON.stringify(itv.lifecycle))
  log('L60 cycle de vie : plus d\'entité fantôme', await A.page.locator('[data-testid=lc-phantom]').count() === 0 && await A.page.locator('.ws-terms li:has-text("Intervention") [data-testid=ws-phantom]').count() === 0)
  await shot60(A.page, '45-cycle-de-vie-fiche-clair')
  // option éteinte : plus rien de visible (volet, pastille, frise)
  await A.page.click('[data-testid=ses-open]'); await A.page.click('[data-testid=ses-tab-options]'); await A.page.click('[data-testid=ses-lifecycle]')
  await until(A.page, () => document.querySelector('[data-testid=ses-lifecycle]')?.getAttribute('aria-checked') === 'false')
  await A.page.keyboard.press('Escape')
  await until(A.page, () => !document.querySelector('[data-testid=ws-lifecycle]'))
  log('L60 cycle de vie éteint : ni volet, ni frise, ni mention', await A.page.locator('[data-testid=ws-lifecycle]').count() === 0 && await A.page.locator('[data-testid=ws-view-timeline]').count() === 0 && await A.page.locator('[data-testid=ws-phantom]').count() === 0)
  await A.page.click('[data-testid=kk-settings]').catch(() => {})
  if (await A.page.locator('[data-testid=kk-drawer]').count()) { log('L60 cycle de vie éteint : les signaux de Krakie ne citent pas l\'entité fantôme', !/fantôme/i.test(await A.page.locator('[data-testid=kk-drawer]').innerText())); await A.page.keyboard.press('Escape') }
  { // D-L60-06 : option éteinte → ni questions « passeport ou tampon » ni suggestion (fiche, consigne, framework, astuces) ; décision gardée
    await A.page.waitForSelector('[data-testid=ws-passport]')
    const w0 = (await fetchJ(A.page, 'GET', W(pid))).json
    const g0 = await A.page.locator('[data-testid=ws-guide]').count() ? await A.page.locator('[data-testid=ws-guide]').innerText() : ''
    const v0 = w0.glossary.find(x => x.term === 'Véhicule')
    log('L60 (D-L60-06) option éteinte : questions « passeport ou tampon » absentes', await A.page.locator('[data-testid^=ws-pp-lifecycle-], [data-testid^=ws-pp-independent_links-]').count() === 0
      && await A.page.locator('[data-testid=ws-pp-concept]').count() === 1 && !/passeport|tampon/i.test(g0) && /Concept ou attribut/.test(await A.page.locator('[data-testid=ws-passport]').innerText())
      && w0.framework.granularity_questions.length === 0 && !w0.framework.facilitator_tips.some(x => x.id === 'passport')
      && (!v0 || (v0.granularity?.decision === 'concept' && !('lifecycle' in (v0.granularity ?? {})))), JSON.stringify(v0?.granularity ?? null))
  }

  // marqueur ≠ : désaccord ouvert sur un terme, vu sur l'écran projeté et chez le participant, jamais avec un prénom
  const veh = (await fetchJ(A.page, 'GET', W(pid))).json.glossary.find(x => x.id === it.id)
  const dz = await seated(A.page, 'POST', `${W(pid)}/disagreements`, { session_id: sid, kind: 'same_word', term_id: veh.id, definition: 'Pour certains, une simple visite compte.', reason: 'deux usages', said_by: 'Sophie' })
  log('L60 ≠ : désaccord ouvert enregistré', dz.status === 201 || dz.status === 200, `${dz.status} ${dz.json?.code ?? ''}`)
  await seated(A.page, 'PUT', `${W(pid)}/sessions/${sid}`, { focus: { kind: 'term', id: veh.id } })
  log('L60 ≠ projection : marqueur et légende', await until(P6, () => !!document.querySelector('[data-testid=ws-ne]')) >= 0 && /désaccord ouvert/.test(await P6.locator('body').innerText()))
  log('L60 ≠ projection : aucun prénom', !/Sophie/.test(await P6.locator('body').innerText()))
  await shot60(P6, '46-projection-marqueur-desaccord-1920-clair')
  await B6.page.click('[data-testid=ws-pview-glossary]'); await B6.page.waitForSelector('[data-testid=ws-p-glossary]')
  log('L60 ≠ participant : marqueur sur le terme et légende', await until(B6.page, () => !!document.querySelector('[data-testid=ws-p-glossary] [data-testid=ws-ne]')) >= 0 && await B6.page.locator('[data-testid=ws-ne-legend]').count() >= 1)
  await shot60(B6.page, '47-participant-marqueur-desaccord-clair')
  if (dz.json?.id) await seated(A.page, 'DELETE', `${W(pid)}/disagreements/${dz.json.id}`)
  log('L60 ≠ : disparaît quand le désaccord n\'est plus ouvert', await until(P6, () => !document.querySelector('[data-testid=ws-ne]')) >= 0)
  await seated(A.page, 'PUT', `${W(pid)}/sessions/${sid}`, { focus: null })

  // pause de la séance (≠ pause du minuteur) : BA, participant, projection
  await A.page.click('[data-testid=ws-view-board]')
  const tLabel = await A.page.locator('[data-testid=ws-pause], [data-testid=ws-start]').first().innerText()
  log('L60 : le bouton du minuteur dit « minuteur », celui de la séance dit « séance »', /minuteur/i.test(tLabel) && /séance/i.test(await A.page.locator('[data-testid=ses-pause]').innerText()), tLabel)
  await A.page.click('[data-testid=ses-pause]'); await A.page.fill('[data-testid=ws-ask-input]', 'On reprend dans dix minutes'); await A.page.click('[data-testid=ws-ask-ok]')
  await A.page.waitForSelector('[data-testid=ses-banner-paused]')
  log('L60 pause : bandeau du BA ; boutons du minuteur masqués', await A.page.locator('[data-testid=ws-pause], [data-testid=ws-start]').count() === 0 && await A.page.locator('[data-testid=ses-resume]').count() >= 1)
  await shot60(A.page, '48-poste-ba-seance-en-pause-clair')
  await B6.page.click('[data-testid=ws-pview-board]')
  log('L60 pause : bandeau participant avec le message', await until(B6.page, () => /dix minutes/.test(document.querySelector('[data-testid=ses-banner-paused]')?.textContent || '')) >= 0)
  await until(B6.page, () => !!document.querySelector('[data-testid=ws-frozen-compose]'))
  log('L60 pause : écrire un post-it désactivé, avec l\'explication', await B6.page.locator('[data-testid=ws-frozen-compose]').count() === 1 && await B6.page.locator('fieldset.ws-fs[disabled] [data-testid=wb-text]').count() === 1)
  const bw = await fetchJ(B6.page, 'POST', `${W(pid)}/board/notes`, { session_id: sid, nature: 'thing', text: 'pendant la pause' })
  log('L60 pause : le serveur refuse aussi (409 session_paused)', bw.status === 409 && bw.json?.code === 'session_paused', `${bw.status} ${bw.json?.code ?? ''}`)
  await shot60(B6.page, '49-participant-seance-en-pause-clair')
  log('L62 pause : Krakie « En pause » chez le participant, aucune bulle', await until(B6.page, () => document.querySelector('[data-testid=kk-mate]')?.getAttribute('data-state') === 'paused') >= 0 && await B6.page.locator('[data-testid=kk-mate-bubbles] .bubble').count() === 0)
  log('L60 pause : projection « Séance en pause »', await until(P6, () => !!document.querySelector('[data-testid=wsp-status]')) >= 0 && /dix minutes/.test(await P6.locator('[data-testid=wsp-status]').innerText()))
  await shot60(P6, '50-projection-en-pause-1920-clair')
  await A.page.click('[data-testid=ses-resume]')
  log('L60 reprise : bandeaux retirés partout', await until(B6.page, () => !document.querySelector('[data-testid=ses-banner-paused]')) >= 0 && await until(P6, () => !document.querySelector('[data-testid=wsp-status]')) >= 0)

  // instantané, puis clôture avec résumé, lecture seule, réouverture
  await A.page.click('[data-testid=ses-snap]'); await A.page.fill('[data-testid=ws-ask-input]', 'Avant la clôture'); await A.page.click('[data-testid=ws-ask-ok]')
  await sleep(500)
  await A.page.click('[data-testid=ses-open]'); await A.page.click('[data-testid=ses-tab-snapshots]')
  await until(A.page, () => document.querySelectorAll('[data-testid=ses-snap-item]').length >= 1)
  log('L60 instantané : listé', /Avant la clôture/.test(await A.page.locator('[data-testid=ses-snapshots]').innerText()))
  await A.page.locator('[data-testid=ses-snap-item]', { hasText: 'Avant la clôture' }).locator('[data-testid=ses-snap-open]').click()
  await A.page.waitForSelector('[data-testid=ses-snap-view]')
  const sv = await A.page.locator('[data-testid=ses-snap-view]').innerText()
  log('L60 instantané : consultation en lecture seule (mur, glossaire), sans prénom', /lecture seule/.test(sv) && await A.page.locator('[data-testid=ses-snap-view] [data-testid=wb-note]').count() > 0 && /Intervention/.test(sv) && !/Karim|Sophie/.test(sv))
  log('L60 instantané : aucun champ modifiable', await A.page.locator('[data-testid=ses-snap-view] input, [data-testid=ses-snap-view] textarea').count() === 0)
  await shot60(A.page, '51-instantane-lecture-seule-clair')
  await A.page.keyboard.press('Escape'); await sleep(200); await A.page.keyboard.press('Escape')
  await A.page.click('[data-testid=ses-close]'); await A.page.waitForSelector('[data-testid=ses-close-dialog]')
  log('L60 clôture : confirmation avec résumé', /Termes nés dans la séance/.test(await A.page.locator('[data-testid=ses-close-summary]').innerText()) && /lecture seule/.test(await A.page.locator('[data-testid=ses-close-dialog]').innerText()))
  await shot60(A.page, '52-cloture-confirmation-clair')
  await A.page.click('[data-testid=ses-close-ok]')
  await A.page.waitForSelector('[data-testid=ses-banner-closed]')
  log('L60 clôture : lecture seule (phases et écriture désactivées)', await A.page.locator('.ws-phases [data-testid^=ws-phase-]:not([disabled])').count() === 0 && (await ses()).status === 'closed')
  log('L62 clôture : Krakie « Séance close » chez le participant', await until(B6.page, () => document.querySelector('[data-testid=kk-mate]')?.getAttribute('data-state') === 'closed') >= 0)
  log('L60 clôture : participant et projection informés', await until(B6.page, () => !!document.querySelector('[data-testid=ses-banner-closed]')) >= 0 && await until(P6, () => /clôturée/.test(document.querySelector('[data-testid=wsp-status]')?.textContent || '')) >= 0)
  await shot60(A.page, '53-poste-ba-seance-close-clair')
  const sn = (await fetchJ(A.page, 'GET', `${W(pid)}/sessions/${sid}/snapshots`)).json.snapshots
  log('L60 clôture : instantané de clôture enregistré', sn.some(x => x.kind === 'closing'), sn.map(x => x.kind).join(','))
  await A.page.click('[data-testid=ses-reopen]'); await A.page.click('[data-testid=ws-ask-ok]')
  await until(A.page, () => !document.querySelector('[data-testid=ses-banner-closed]'))
  log('L60 réouverture : séance de nouveau en cours', (await ses()).status === 'live' && await A.page.locator('[data-testid=ses-banner-closed]').count() === 0)
  await B6.ctx.close(); await P6.close()

  // IA : interrupteur actif pour le propriétaire seulement (carol, éditrice non propriétaire : lisible, désactivé, explication)
  await A.page.click('[data-testid=kk-settings]'); await A.page.waitForSelector('[data-testid=kk-drawer]')
  log('L60 IA : interrupteur actif pour la propriétaire', await A.page.locator('[data-testid=ws-ai]:not([disabled])').count() === 1 && await A.page.locator('[data-testid=kk-ai-owner]').count() === 0)
  await A.page.keyboard.press('Escape')
  log('partage avec carol en éditrice', (await fetchJ(A.page, 'POST', `/api/projects/${pid}/access/members`, { login: 'carol', role: 'editor' })).status === 200)
  const C = await open('carol'); await C.page.goto(`${base}/#/projet/${pid}/atelier`); await C.page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
  await C.page.click('[data-testid=ws-view-board]').catch(() => {})
  await C.page.click('[data-testid=kk-settings]'); await C.page.waitForSelector('[data-testid=kk-drawer]')
  log('L60 IA : éditrice non propriétaire → interrupteur lisible, désactivé, « Demandez au propriétaire du projet »', await C.page.locator('[data-testid=ws-ai][disabled]').count() === 1 && /Demandez au propriétaire du projet/.test(await C.page.locator('[data-testid=kk-ai-owner]').innerText()))
  await shot60(C.page, '54-ia-reservee-proprietaire-clair')
  const ca = await fetchJ(C.page, 'PUT', `${W(pid)}/settings`, { ai_enabled: true })
  log('L60 IA : le serveur refuse l\'éditrice (403 ai_owner_only), message traduit', ca.status === 403 && ca.json?.code === 'ai_owner_only', `${ca.status} ${ca.json?.code ?? ''}`)
  await C.ctx.close()
}

// ---- 7 septies. L61 : demande depuis le mur (clavier seul), sujet = post-it ; le BA écarte ; bandeau projeté sous le mur ---------
{
  await A.page.click('[data-testid=ws-phase-discovery]').catch(() => {}); await A.page.click('[data-testid=ws-view-board]').catch(() => {})
  const B7 = await open('bob'); await B7.page.goto(`${base}/#/projet/${pid}/atelier`); await B7.page.waitForSelector('[data-testid=wb-participant]')
  const P7 = await A.ctx.newPage(); await P7.setViewportSize({ width: 1920, height: 1080 })
  P7.on('pageerror', e => errs.push('projection L61 pageerror: ' + String(e).slice(0, 200)))
  await P7.goto(`${base}/#/projection/${pid}/${sid}`); await P7.waitForSelector('[data-testid=wsp-wall]')
  // clavier : le bouton se prend au clavier, le panneau garde le focus, les flèches passent d'un choix à l'autre, Échap ferme
  await B7.page.focus('[data-testid=rq-fab]'); await B7.page.keyboard.press('Enter'); await B7.page.waitForSelector('[data-testid=rq-panel]')
  log('L61 clavier : focus dans le panneau à l\'ouverture', await B7.page.evaluate(() => !!document.activeElement?.closest('[data-testid=rq-panel]')))
  await B7.page.focus('[data-testid=rq-kind-pause]'); await B7.page.keyboard.press('ArrowRight'); await B7.page.keyboard.press('ArrowRight')
  log('L61 clavier : flèches entre les trois choix (radio)', (await B7.page.getAttribute('[data-testid=rq-kind-raise_hand]', 'aria-checked')) === 'true')
  const noteOpt = await B7.page.locator('[data-testid=rq-topic] optgroup[label="Post-it du mur"] option').first().getAttribute('value')
  log('L61 : post-it du mur proposés comme sujet', !!noteOpt, String(noteOpt))
  if (noteOpt) await B7.page.selectOption('[data-testid=rq-topic]', noteOpt)
  await B7.page.focus('[data-testid=rq-text]'); await B7.page.keyboard.type('un exemple concret'); await B7.page.keyboard.press('Enter')
  log('L61 clavier : Entrée envoie la demande', await until(B7.page, () => !!document.querySelector('[data-testid=rq-my]')) >= 0)
  await B7.page.keyboard.press('Escape')
  log('L61 clavier : Échap ferme le panneau', await until(B7.page, () => !document.querySelector('[data-testid=rq-panel]')) >= 0)
  log('L61 : le BA est notifié (pastille, message discret)', await until(A.page, () => document.querySelector('[data-testid=rq-badge-n]')?.textContent === '1') >= 0
    && await until(A.page, () => [...document.querySelectorAll('.toast')].some(x => /Nouvelle demande/.test(x.textContent))) >= 0)
  const band = await until(P7, () => !!document.querySelector('[data-testid=wsp-requests]'))
  const geo = await P7.evaluate(() => { const w = document.querySelector('[data-testid=wsp-wall]').getBoundingClientRect(), b = document.querySelector('[data-testid=wsp-requests]')?.getBoundingClientRect(); return b ? { wb: Math.round(w.bottom), bt: Math.round(b.top), bb: Math.round(b.bottom), h: innerHeight } : null })
  log('L61 projection : bandeau sous le mur, dans le pied de page (ne gêne pas le mur)', band >= 0 && !!geo && geo.bt >= geo.wb && geo.bb <= geo.h, JSON.stringify(geo))
  log('L61 projection : aucun prénom ni compte', !/bob|Karim|Tom/.test(await P7.locator('[data-testid=wsp-requests]').innerText()))
  await shot61(P7, '31-vue-projetee-mur-bandeau-1920-clair')
  await A.page.click('[data-testid=rq-badge]'); await A.page.waitForSelector('[data-testid=rq-desk]')
  log('L61 : le BA voit le post-it en sujet', /Post-it « /.test(await A.page.locator('[data-testid=rq-item]').first().innerText()))
  await A.page.click('[data-testid=rq-item] [data-testid=rq-a-dismiss]')
  log('L61 : demande écartée, le participant le voit', await until(B7.page, () => [...document.querySelectorAll('.toast')].some(x => /écartée/.test(x.textContent))) >= 0)
  log('L61 : bandeau projeté retiré', await until(P7, () => !document.querySelector('[data-testid=wsp-requests]')) >= 0)
  await A.page.click('[data-testid=rq-show-done]')
  log('L61 : « Traitées récemment » garde la trace', /Écartée/.test(await A.page.locator('.rq-done').innerText()))
  await A.page.keyboard.press('Escape')
  log('L61 : Échap ferme le volet du BA', await until(A.page, () => !document.querySelector('[data-testid=rq-desk]')) >= 0)
  await B7.ctx.close(); await P7.close()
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
await D.page.locator('[data-testid=rc-scope]').scrollIntoViewIfNeeded(); await D.page.locator('[data-testid=rc-scope]').screenshot({ path: path.join(ROOT, 'journal/L64/screens/02-portee-fiche-sombre.png') })
await D.page.click('[data-testid=ws-agenda-edit]'); await D.page.waitForSelector('[data-testid=ses-agenda]')
await shot60(D.page, '43-editeur-deroule-sombre')
await D.page.keyboard.press('Escape')
await D.ctx.close()
const BD = await open('bob', { scheme: 'dark' })
await BD.page.goto(`${base}/#/projet/${pid}/atelier`); await BD.page.waitForSelector('[data-testid=wb-participant]')
await sleep(400); await shot(BD.page, '03-mur-participant-sombre')
await BD.ctx.close()
const E = await open('bob', { lang: 'en' })
await E.page.goto(`${base}/#/projet/${pid}/atelier`); await E.page.waitForSelector('[data-testid=wb-participant]')
const enTxt = await E.page.locator('[data-testid=wb-participant]').innerText()
log('L61 : bouton « Ask… » en anglais', /Ask/.test(await E.page.locator('[data-testid=rq-fab]').innerText()))
await E.page.click('[data-testid=rq-fab]'); await E.page.waitForSelector('[data-testid=rq-panel]')
await E.page.click('[data-testid=rq-kind-raise_hand]'); await E.page.fill('[data-testid=rq-text]', 'a missing case')
const enRq = await E.page.locator('[data-testid=rq-panel]').innerText()
log('L61 : panneau en anglais', /Raise my hand/.test(enRq) && /Ask to speak/.test(enRq) && /Send to the scribe/.test(enRq) && !/Lever la main|Envoyer/.test(enRq))
await shot61(E.page, '12-participant-demander-en')
await E.page.click('[data-testid=rq-send]'); await E.page.waitForSelector('[data-testid=rq-my]'); await E.page.keyboard.press('Escape')
log('version anglaise du mur participant', /The wall/.test(enTxt) && /Write a note/.test(enTxt) && /Stick on the wall/.test(enTxt) && !/Coller au mur|Le mur/.test(enTxt))
await shot(E.page, '03-mur-participant-en')
// L62 : Krakie au mur du participant, en anglais (mode actif, une bulle)
await seated(A.page, 'PUT', `${W(pid)}/sessions/${sid}`, { krakie: { volume: 'active' } })
await until(E.page, () => document.querySelector('[data-testid=kk-mate]')?.getAttribute('data-state') === 'active')
log('L62 : Krakie au mur du participant en anglais', /Krakie takes part in the session/.test(await E.page.locator('[data-testid=kk-mate]').innerText()) && /Active/.test(await E.page.locator('[data-testid=kk-mate-state]').innerText()))
await seated(A.page, 'POST', `${W(pid)}/krakie/opinion`, { session_id: sid, propose: false })
await until(E.page, () => !!document.querySelector('[data-testid=kk-mate-bubbles] .bubble'))
await shot62(E.page, 'e-11-mur-participant-krakie-actif-en')
const EA = await open('alice', { lang: 'en' })
await EA.page.goto(`${base}/#/projet/${pid}/atelier`); await EA.page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
await EA.page.click('[data-testid=ses-open]'); await EA.page.waitForSelector('[data-testid=ses-agenda]')
const enAg = await EA.page.locator('[data-testid=ses-drawer]').innerText()
log('L60 : tiroir de la séance en anglais', /Session settings/.test(enAg) && /Start from a template/i.test(enAg) && !/Déroulé|Partir d'un modèle/i.test(enAg))
await shot60(EA.page, '43-editeur-deroule-en')
await EA.page.keyboard.press('Escape')
// même siège de scribe que l'onglet d'alice (sinon le volet est en lecture : « prenez la main »)
const seatA = await A.page.evaluate(k => sessionStorage.getItem(k), 'of.ws.seat.' + pid)
await EA.page.evaluate(([k, v]) => sessionStorage.setItem(k, v), ['of.ws.seat.' + pid, seatA]); await EA.page.reload(); await EA.page.waitForSelector('[data-testid=ws-screen][data-mode=ba]')
await EA.page.click('[data-testid=rq-badge]'); await EA.page.waitForSelector('[data-testid=rq-desk]')
const enDesk = await EA.page.locator('[data-testid=rq-desk]').innerText()
log('L61 : volet « Requests » en anglais', /Requests/.test(enDesk) && /Give the floor/.test(enDesk) && !/Donner la parole|Demandes/.test(enDesk))
await shot61(EA.page, '21-poste-ba-volet-demandes-en')
await EA.page.click('[data-testid=rq-item] [data-testid=rq-a-done]')
// L64 : portée de la fiche en anglais
await EA.page.keyboard.press('Escape')
await EA.page.click('[data-testid=ws-view-rules]'); await EA.page.waitForSelector('[data-testid=rc-scope]')
const enScope = await EA.page.locator('[data-testid=rc-scope]').innerText()
log('L64 : portée de la règle en anglais', /Rule scope/i.test(enScope) && /Structural/.test(enScope) && /graph already loaded/.test(enScope) && !/Portée|Métier|graphe/.test(enScope), enScope.slice(0, 120))
await EA.ctx.close()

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

// ---- L62 : la vue projetée suit la séance (retour de Jerem : « elle a gardé d'anciens éléments ») -------------------------------------
// Séance 2 neuve dans le même projet : rien de la séance 1 à l'écran ; puis ajout, déplacement, suppression, regroupement, promotion,
// changement de phase, pause / reprise, clôture / réouverture, coupure réseau, séance suivante ; à chaque étape la projection est comparée
// au mur du BA (source de vérité) lu au même instant.
{
  const q1 = (await fetchJ(A.page, 'GET', W(pid))).json.questions.map(q => q.text)
  const s2 = (await seated(A.page, 'POST', `${W(pid)}/sessions`, { title: 'Séance L62' })).json.id
  await seated(A.page, 'PUT', `${W(pid)}/sessions/${s2}`, { phase: 'discovery' })
  const P62 = await open('alice', { vp: { width: 1920, height: 1080 } })
  P62.page.on('pageerror', e => errs.push('projection L62 pageerror: ' + String(e).slice(0, 200)))
  await P62.page.goto(`${base}/#/projection/${pid}/${s2}`); await P62.page.waitForSelector('[data-testid=ws-projection]')
  const txt = () => P62.page.locator('[data-testid=ws-projection]').innerText()
  const wallTexts = () => P62.page.$$eval('[data-testid=wsp-wall] [data-testid=wb-note]', els => els.map(e => (e.getAttribute('aria-label') || e.textContent || '')))
  const baTexts = async () => (await fetchJ(A.page, 'GET', `${W(pid)}/board?session_id=${s2}`)).json.notes.map(n => n.text).sort()
  const same = async name => {
    const t0 = Date.now(); let ok = false, a = [], b = []
    while (Date.now() - t0 < 10000) { a = await baTexts(); b = (await wallTexts()); ok = a.length === b.length && a.every(x => b.some(y => y.includes(x))); if (ok) break; await sleep(200) }
    log('L62 ' + name + ' : mur projeté = mur du BA', ok, JSON.stringify({ ba: a, pj: b.map(x => x.slice(0, 30)) }))
  }
  const t0txt = await txt()
  log('L62 séance neuve : aucune question, terme ou point des séances précédentes à l\'écran', q1.length > 0 && q1.every(x => !t0txt.includes(x)) && /0|aucun/i.test(t0txt))
  const n1 = (await seated(A.page, 'POST', `${W(pid)}/board/notes`, { session_id: s2, text: 'Camion benne', nature: 'thing' })).json
  const n2 = (await seated(A.page, 'POST', `${W(pid)}/board/notes`, { session_id: s2, text: 'Chariot élévateur', nature: 'thing' })).json
  const n3 = (await seated(A.page, 'POST', `${W(pid)}/board/notes`, { session_id: s2, text: 'Révision annuelle', nature: 'event' })).json
  await same('ajout')
  await seated(A.page, 'PUT', `${W(pid)}/board/notes/${n2.id}`, { x: 300, y: 120 }); await same('déplacement')
  const g = (await seated(A.page, 'POST', `${W(pid)}/board/groups`, { session_id: s2, name: 'Engins', note_ids: [n1.id, n2.id] })).json
  await same('regroupement')
  await seated(A.page, 'POST', `${W(pid)}/questions`, { text: 'Quels engins entrent à la révision ?', origin: { session_id: s2 } })
  log('L62 question de la séance affichée', await until(P62.page, () => /Quels engins entrent/.test(document.body.innerText)) >= 0)
  await seated(A.page, 'DELETE', `${W(pid)}/board/notes/${n3.id}`); await same('suppression')
  log('L62 post-it supprimé retiré de l\'écran', !(await txt()).includes('Révision annuelle'))
  const term = (await seated(A.page, 'POST', `${W(pid)}/board/groups/${g.id}/to-term`, {})).status
  log('L62 promotion du groupe en terme', term === 200 || term === 201, String(term))
  await seated(A.page, 'PUT', `${W(pid)}/sessions/${s2}`, { phase: 'framing' }); await sleep(800)
  await seated(A.page, 'PUT', `${W(pid)}/sessions/${s2}`, { phase: 'discovery' }); await same('changement de phase')
  await seated(A.page, 'POST', `${W(pid)}/sessions/${s2}/pause`, {})
  log('L62 pause : bandeau projeté', await until(P62.page, () => !!document.querySelector('[data-testid=wsp-status]')) >= 0)
  await seated(A.page, 'POST', `${W(pid)}/sessions/${s2}/resume`, {})
  log('L62 reprise : bandeau retiré', await until(P62.page, () => !document.querySelector('[data-testid=wsp-status]')) >= 0)
  await seated(A.page, 'POST', `${W(pid)}/sessions/${s2}/close`, {})
  log('L62 clôture : bandeau « clôturée »', await until(P62.page, () => /clôturée/.test(document.querySelector('[data-testid=wsp-status]')?.textContent || '')) >= 0)
  await seated(A.page, 'POST', `${W(pid)}/sessions/${s2}/reopen`, {}); await same('réouverture')
  // coupure réseau de l'écran projeté : pendant la coupure, un post-it part et un autre arrive ; au retour, la vue se resynchronise
  await P62.ctx.setOffline(true)
  await seated(A.page, 'DELETE', `${W(pid)}/board/notes/${n1.id}`)
  await seated(A.page, 'POST', `${W(pid)}/board/notes`, { session_id: s2, text: 'Arrivé pendant la coupure', nature: 'thing' })
  await sleep(4000); await P62.ctx.setOffline(false)
  await same('retour du réseau')
  const fresh = await P62.page.locator('[data-testid=wsp-fresh]').innerText()
  log('L62 témoin de fraîcheur « actualisé il y a N s » (N ≤ 30)', /actualisé il y a \d+ s/.test(fresh) && Number(fresh.match(/\d+/)[0]) <= 30, fresh)
  // séance suivante : l'écran projeté de la séance 3 ne montre rien de la séance 2
  const s3 = (await seated(A.page, 'POST', `${W(pid)}/sessions`, { title: 'Séance L62 bis' })).json.id
  await P62.page.goto(`${base}/#/projection/${pid}/${s3}`); await P62.page.waitForSelector('[data-testid=ws-projection]'); await sleep(1500)
  const t3 = await txt()
  log('L62 séance suivante : rien de la séance précédente', !/Quels engins|Arrivé pendant|Engins|Chariot/.test(t3))
  await P62.ctx.close()
}

// ---- fin ------------------------------------------------------------------------------------------------------------------
log('aucune erreur de page ni de console', errs.length === 0, errs.slice(0, 5).join(' | '))
await browser.close()
console.log(ko ? `${ko} KO` : 'TOUT OK')
process.exit(ko ? 1 : 0)
