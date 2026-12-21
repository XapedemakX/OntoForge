// L81 : recette de « Krakie unique » (D-L81-01 confirmé par Jerem le 20/12, actif par défaut depuis L85). Deux backends jetables, même front buildé,
//   ports uniques : AVANT = drapeau coupé (ONTOFORGE_KRAKIE_UNIQUE=0, comportement d'avant L81), APRÈS = variable vide (défaut). Devinette par défaut.
// Mesure : nombre de Krakie visibles à l'écran (images et aquarium ; le logo et les post-it exemptés « note » ne sont pas comptés), au repos ET au maximum observé
// à chaque image peinte (échantillonneur requestAnimationFrame posé avant le chargement : un « flash » serait compté).
// Écrans : tableau de bord, recherche, état vide (shapes d'un projet vierge), assistant ouvert, visite guidée (dont l'étape du bouton de
// Krakie), Devinette ; bureau, tablette 768 px, téléphone 390 px ; clair / sombre ; fr / en. Plus : même boîte (aucun saut de mise en page),
// cibles tactiles, pas de défilement horizontal, aucune erreur de console. Choix du 20/12 : logo sans Krakie (drapeau allumé, même boîte),
// Krakie gardée sur les post-it de l'atelier (exemptée, lisible), titre de la dernière étape de la visite reformulé.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8981 FRONT_PORT=4981 OFF_BACKEND_PORT=8982 OFF_FRONT_PORT=4982 node tools/recette/l81_krakie_unique.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SHOTS = path.join(ROOT, 'journal/L81/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8981, FP = process.env.FRONT_PORT || 4981, OBP = process.env.OFF_BACKEND_PORT || 8982, OFP = process.env.OFF_FRONT_PORT || 4982
const PY = process.env.PYTHON || 'python3'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const AM = 'https://w3id.org/ontoforge/automaint#'
function boot(bp, fp, flag) {
  const data = mkdtempSync(path.join(tmpdir(), 'of-l81-'))
  run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(bp), '--log-level', 'warning'],
    { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0', ONTOFORGE_AKINATOR: '', ONTOFORGE_KRAKIE_UNIQUE: flag } })
  run('npx', ['vite', 'preview', '--port', String(fp), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${bp}` } })
}
boot(BP, FP, ''); boot(OBP, OFP, '0')
const J = { 'content-type': 'application/json' }
for (const u of [`http://127.0.0.1:${BP}/api/health`, `http://127.0.0.1:${FP}`, `http://127.0.0.1:${OBP}/api/health`, `http://127.0.0.1:${OFP}`]) for (let i = 0; i < 80; i++) { try { if ((await fetch(u)).ok) break } catch {} await sleep(500) }
async function projects(bp) {
  const B = `http://127.0.0.1:${bp}/api`
  const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l81', sample: 'automaint' }) })).json()).id
  const f = new FormData(); f.append('sample', 'demo'); f.append('inference', 'none')
  await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: f })
  const blank = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l81-vierge' }) })).json()).id
  return { B, pid, blank }
}
const SIDES = { apres: { fp: FP, ...(await projects(BP)) }, avant: { fp: OFP, ...(await projects(OBP)) } }
const flagOn = (await (await fetch(`http://127.0.0.1:${BP}/api/features/krakie-unique`)).json()).enabled
const flagOff = (await (await fetch(`http://127.0.0.1:${OBP}/api/features/krakie-unique`)).json()).enabled

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
ok('drapeau : actif par défaut (variable vide), coupé par ONTOFORGE_KRAKIE_UNIQUE=0', flagOn === true && flagOff === false, `avant=${flagOff} après=${flagOn}`)
const browser = await chromium.launch(); const errs = { avant: [], apres: [] }
const VP = { desk: { width: 1280, height: 900 }, tab: { width: 768, height: 1024 }, mob: { width: 390, height: 844 } }

// Compte des Krakie visibles (logo et post-it exemptés « note » exclus) ; échantillonneur posé avant le chargement de l'appli.
const PROBE = () => {
  const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false } return true }
  const list = () => [...document.querySelectorAll('[data-krakie="on"]:not([data-presence="note"]), .ag-fab:not(.off):not(.mob)')].filter(e => !e.closest('.logo')).filter(vis)
  window.__krakie = () => list().map(e => (e.getAttribute('data-presence') || 'aquarium') + ':' + (e.getAttribute('data-pose') || ''))
  window.__knotes = () => [...document.querySelectorAll('[data-krakie="on"][data-presence="note"]')].filter(vis).length
  window.__kmax = 0; window.__kmaxWhat = []
  const tick = () => { if (document.readyState !== 'loading') { const l = list(); if (l.length > window.__kmax) { window.__kmax = l.length; window.__kmaxWhat = l.map(e => e.getAttribute('data-presence') || 'aquarium') } } requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}
async function open(side, route, { lang = 'fr', dark = false, vp = 'desk', tourDone = true, pid } = {}) {
  const S = SIDES[side]
  await fetch(S.B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lang, labels: lang, assistant: lang } }) })
  const mob = vp === 'mob'
  const ctx = await browser.newContext({ viewport: VP[vp], colorScheme: dark ? 'dark' : 'light', locale: lang === 'en' ? 'en-US' : 'fr-FR', hasTouch: vp !== 'desk', isMobile: mob })
  await ctx.addInitScript(({ l, done }) => { try { if (done) { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } localStorage.setItem('ontoforge.lang', l) } catch {} }, { l: lang, done: tourDone })
  await ctx.addInitScript(PROBE)
  const page = await ctx.newPage()
  page.on('pageerror', e => errs[side].push(String(e).slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs[side].push(m.text().slice(0, 200)) })
  await page.goto(`http://127.0.0.1:${S.fp}/#/projet/${pid ?? S.pid}/${route}`)
  await page.waitForSelector('.page, [data-tour-root], .ak, main', { state: 'attached', timeout: 20000 }).catch(() => {})
  await sleep(1500)
  return { ctx, page }
}
const count = page => page.evaluate(() => ({ now: window.__krakie(), max: window.__kmax, maxWhat: window.__kmaxWhat }))
const reset = page => page.evaluate(() => { window.__kmax = 0; window.__kmaxWhat = [] })
const hScroll = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') })

/** Un écran en AVANT puis en APRÈS : avant >= minBefore (constat), après exactement 1 au repos et jamais plus de 1 à l'image près. */
async function scene(name, route, opts = {}, { minBefore = 2, act, expectAfter = 1, pid } = {}) {
  const res = {}
  for (const side of ['avant', 'apres']) {
    const { ctx, page } = await open(side, route, { ...opts, pid: pid?.(SIDES[side]) })
    if (act) { await act(page); await sleep(900) }
    const c = await count(page); res[side] = c
    const hs = await hScroll(page)
    await shot(page, `${name}-${side}`)
    if (side === 'apres') {
      ok(`${name} : après, une seule Krakie (au repos et à chaque image)`, c.now.length === expectAfter && c.max <= 1, `repos=${JSON.stringify(c.now)} max=${c.max} ${JSON.stringify(c.maxWhat)}`)
      ok(`${name} : pas de défilement horizontal`, !hs)
    }
    await ctx.close()
  }
  ok(`${name} : avant, Krakie en plusieurs exemplaires (constat)`, res.avant.now.length >= minBefore, JSON.stringify(res.avant.now))
  return res
}

// ---------------- bureau
await scene('01-tableau-bureau', 'tableau')
await scene('02-recherche-bureau', 'requetes')
await scene('03-etat-vide-bureau', 'shapes', {}, { pid: S => S.blank })
await scene('04-assistant-ouvert-bureau', 'requetes', {}, { act: async p => { await p.keyboard.press('Control+k'); await p.waitForSelector('.ag-panel') } })
await scene('05-devinette-bureau', 'requetes', {}, { act: async p => { await p.locator('.qmode button', { hasText: 'Devinette' }).click(); await p.waitForSelector('[data-testid=ak-krakie]') } })
await scene('06-devinette-question-bureau', 'requetes', {}, { act: async p => {
  await p.locator('.qmode button', { hasText: 'Devinette' }).click(); await p.waitForSelector('[data-testid=ak-class]')
  await p.locator('[data-testid=ak-class]').selectOption(AM + 'VehicleModel'); await p.click('[data-testid=ak-start]')
  await p.waitForSelector('[data-testid=ak-question], [data-testid=ak-found], [data-testid=ak-few]', { timeout: 20000 }) } })
// ---------------- thème sombre, anglais
await scene('07-tableau-sombre-en', 'tableau', { dark: true, lang: 'en' })
await scene('08-devinette-sombre-en', 'requetes', { dark: true, lang: 'en' }, { act: async p => { await p.locator('.qmode button', { hasText: 'Guess it' }).click(); await p.waitForSelector('[data-testid=ak-krakie]') } })
// ---------------- tablette 768 px et téléphone 390 px
await scene('09-tableau-tablette', 'tableau', { vp: 'tab' })
await scene('10-tableau-mobile', 'tableau', { vp: 'mob' })
await scene('11-etat-vide-mobile-sombre', 'shapes', { vp: 'mob', dark: true }, { pid: S => S.blank })
await scene('12-devinette-mobile', 'requetes', { vp: 'mob' }, { act: async p => { await p.locator('.qmode button', { hasText: 'Devinette' }).click(); await p.waitForSelector('[data-testid=ak-krakie]') } })

// ---------------- visite guidée (bureau) : la bulle est la seule Krakie ; à l'étape du bouton de Krakie, c'est le bouton qui la porte
{
  const st = page => page.evaluate(() => window.ontoforgeTour.state())
  for (const side of ['avant', 'apres']) {
    const { ctx, page } = await open(side, 'tableau?tour=1', { tourDone: false })
    for (let k = 0; k < 80 && !(await st(page)).ready; k++) await sleep(100)
    await sleep(700)
    let c = await count(page); await shot(page, `13-visite-debut-${side}`)
    if (side === 'apres') ok('visite : première étape, la bulle seule porte Krakie', c.now.length === 1 && /^modal:/.test(c.now[0]) && c.max <= 1, JSON.stringify(c))
    else ok('visite : avant, la bulle s\'ajoute aux autres Krakie (constat)', c.now.length >= 2, JSON.stringify(c.now))
    const total = (await st(page)).total
    let fab = -1
    for (let i = 0; i < total; i++) { await page.evaluate(n => window.ontoforgeTour.goto(n), i); await sleep(150); if ((await st(page)).id === 'fab') { fab = i; break } }
    for (let k = 0; k < 60 && !(await st(page)).ready; k++) await sleep(100)
    await reset(page); await sleep(900)
    c = await count(page); await shot(page, `14-visite-etape-bouton-${side}`)
    if (side === 'apres') ok('visite : étape « bouton de Krakie », la bulle cède la place à l\'aquarium', fab >= 0 && c.now.length === 1 && c.now[0].startsWith('aquarium') && c.max <= 1, `étape=${fab} ${JSON.stringify(c)}`)
    await page.keyboard.press('Escape'); await sleep(500); await reset(page); await sleep(500)
    c = await count(page)
    if (side === 'apres') ok('visite finie : Krakie revient à sa place, toujours une seule', c.now.length === 1 && c.max <= 1, JSON.stringify(c))
    await ctx.close()
  }
}

// ---------------- même boîte (aucun saut de mise en page), repli sobre, cibles tactiles, accessibilité
{
  const box = async (side, vp) => { const { ctx, page } = await open(side, 'tableau', { vp })
    const b = await page.evaluate(() => { const s = document.querySelector('[data-tour="dash-next"]')?.getBoundingClientRect(); const k = document.querySelector('[data-tour="dash-next"] [data-krakie]')?.getBoundingClientRect(); return { h: s?.height, kw: k?.width, kh: k?.height } })
    await ctx.close(); return b }
  const a = await box('avant', 'desk'), b = await box('apres', 'desk')
  ok('tableau : même hauteur de bloc et même boîte avant / après (pas de saut)', a.h === b.h && a.kw === b.kw && a.kh === b.kh, `avant=${JSON.stringify(a)} après=${JSON.stringify(b)}`)
  // bascule en direct (assistant ouvert puis fermé) : la boîte de l'invitation du tableau ne bouge pas
  const { ctx, page } = await open('apres', 'tableau')
  const g = () => page.evaluate(() => { const r = document.querySelector('[data-tour="dash-next"] [data-krakie]').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(',') + ':' + document.querySelector('[data-tour="dash-next"] [data-krakie]').getAttribute('data-krakie') })
  const g0 = await g()
  await page.keyboard.press('Control+k'); await page.waitForSelector('.ag-panel'); await sleep(700); const g1 = await g()
  await page.locator('.ag-head button[aria-label]').last().click(); await sleep(700); const g2 = await g()
  ok('bascule en direct : boîte identique quand Krakie part à l\'assistant puis revient', g0.split(':')[0] === g1.split(':')[0] && g1.split(':')[0] === g2.split(':')[0], `${g0} | ${g1} | ${g2}`)
  const off = await page.evaluate(() => [...document.querySelectorAll('[data-krakie="off"]')].map(e => ({ live: !!e.closest('[aria-live]') && e.closest('[aria-live]') === e, label: e.getAttribute('aria-label'), hidden: e.getAttribute('aria-hidden') })))
  ok('repli : aucun annonceur ajouté (aria-live inchangé)', off.every(o => !o.live), JSON.stringify(off.slice(0, 4)))
  await ctx.close()
  // bouton d'accès sobre : même action, même libellé, cible >= 44 px (bureau) ; mobile : bouton 44 px+
  const s2 = await open('apres', 'tableau')
  const fb = await s2.page.evaluate(() => { const b = document.querySelector('[data-testid="krakie-fab-off"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, label: b.getAttribute('aria-label') } })
  ok('bouton d\'accès sobre : présent, libellé, cible >= 44 px', fb && fb.w >= 44 && fb.h >= 44 && !!fb.label, JSON.stringify(fb))
  await s2.page.click('[data-testid="krakie-fab-off"]'); await sleep(600)
  ok('bouton d\'accès sobre : ouvre l\'assistant', await s2.page.locator('.ag-panel').count() === 1)
  await s2.ctx.close()
  const s3 = await open('apres', 'requetes', { vp: 'mob' })
  const fm = await s3.page.evaluate(() => { const b = document.querySelector('[data-testid="krakie-fab"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, k: b.querySelector('[data-krakie]')?.getAttribute('data-krakie') } })
  ok('mobile : bouton de Krakie >= 44 px', fm && fm.w >= 44 && fm.h >= 44, JSON.stringify(fm))
  await s3.ctx.close()
  // mouvement réduit : le repli n'anime pas
  const ctx4 = await browser.newContext({ viewport: VP.desk, reducedMotion: 'reduce' }); await ctx4.addInitScript(() => { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') })
  const p4 = await ctx4.newPage(); await p4.goto(`http://127.0.0.1:${FP}/#/projet/${SIDES.apres.pid}/tableau`); await sleep(1800)
  const anim = await p4.evaluate(() => [...document.querySelectorAll('.krakie-off, .ag-fab.off')].map(e => getComputedStyle(e).animationName))
  ok('mouvement réduit : aucun fondu sur les replis', anim.length > 0 && anim.every(a => a === 'none'), JSON.stringify(anim))
  await ctx4.close()
}

// ---------------- logo (choix du 20/12) : drapeau allumé, plus de Krakie dans le logo, même boîte ; drapeau éteint, inchangé.
// Bureau : barre latérale (mot-symbole) ; tablette 768 px : en-tête (monogramme). Le téléphone n'a pas de logo dans son en-tête (L44).
{
  const logo = async (side, vp) => {
    const { ctx, page } = await open(side, 'tableau', { vp })
    const sel = vp === 'tab' ? '.topbar a.logo' : '.side .brand a.logo'
    const b = await page.evaluate(s => { const a = document.querySelector(s); const r = a?.getBoundingClientRect(); const br = a?.closest('.brand, .topbar')?.getBoundingClientRect()
      const mono = a?.querySelector('.logo-mono'); const cs = mono && getComputedStyle(mono.querySelector('.o'))
      return a && { k: a.querySelectorAll('[data-krakie]').length, mono: !!mono, word: !!a.querySelector('.logo-word'), x: Math.round(r.x), h: Math.round(r.height), barH: Math.round(br.height), w: Math.round(r.width), color: cs?.color, label: a.getAttribute('aria-label') } }, sel)
    const clip = await page.evaluate(s => { const r = document.querySelector(s).closest('.brand, .topbar').getBoundingClientRect(); return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, 420), height: r.height } }, sel)
    await page.screenshot({ path: path.join(SHOTS, `${vp === 'tab' ? '16-logo-tablette' : '15-logo-bureau'}-${side}.png`), clip })
    await ctx.close(); return b
  }
  for (const vp of ['desk', 'tab']) {
    const a = await logo('avant', vp), b = await logo('apres', vp)
    ok(`logo ${vp} : drapeau éteint, Krakie dans le logo comme avant`, a && a.k === 1 && !a.mono, JSON.stringify(a))
    ok(`logo ${vp} : drapeau allumé, aucune Krakie dans le logo`, b && b.k === 0 && b.label === 'OntoForge' && (vp === 'tab' ? b.mono && !b.word : b.word && !b.mono), JSON.stringify(b))
    ok(`logo ${vp} : même place et même hauteur de barre (mise en page inchangée)`, a.x === b.x && a.barH === b.barH && a.h === b.h && (vp !== 'tab' || a.w === b.w), `avant=${JSON.stringify(a)} après=${JSON.stringify(b)}`)
    if (vp === 'tab') ok('logo tablette : monogramme lisible sur l\'en-tête clair (encre, pas blanc)', b.color && b.color !== 'rgb(255, 255, 255)', b.color)
  }
}

// ---------------- visite (hypothèse du 20/12) : titre de la dernière étape reformulé quand le drapeau est allumé
for (const side of ['avant', 'apres']) {
  const { ctx, page } = await open(side, 'requetes?tour=1', { tourDone: false })
  for (let k = 0; k < 80 && !(await page.evaluate(() => window.ontoforgeTour.state().ready)); k++) await sleep(100)
  const total = await page.evaluate(() => window.ontoforgeTour.state().total)
  await page.evaluate(n => window.ontoforgeTour.goto(n), total - 1); await sleep(900)
  const title = await page.locator('#tour-title').innerText().catch(() => '')
  ok(`visite ${side} : titre de la dernière étape`, side === 'apres' ? title === "Krakie t'attend ici" : title === 'Krakie est partout', title)
  await ctx.close()
}

// ---------------- atelier (choix du 20/12) : Krakie reste sur les post-it et messages, sans compter dans la règle
{
  const wall = async side => {
    const { ctx, page } = await open(side, 'atelier', { vp: 'desk' })
    await page.waitForSelector('[data-testid=ws-setup], [data-testid=ws-screen]', { timeout: 15000 })
    if (await page.locator('[data-testid=ws-take]').count()) await page.click('[data-testid=ws-take]')
    if (await page.locator('[data-testid=ws-s-title]').count()) {
      await page.fill('[data-testid=ws-s-title]', 'Les ordres de réparation')
      await page.waitForSelector('[data-testid=ws-s-create]:not([disabled])', { timeout: 8000 })
      await page.click('[data-testid=ws-s-create]')
    }
    await page.waitForSelector('[data-testid=ws-screen][data-mode=ba]', { timeout: 15000 })
    await page.click('[data-testid=ws-phase-discovery]'); await page.waitForSelector('[data-testid=wb-wall]')
    if (await page.locator('[data-testid=wb-ba-compose]:not([open])').count()) await page.click('[data-testid=wb-ba-compose] > summary')
    for (const txt of ['Ordre de réparation', 'Bon de travaux', 'bons de travaux']) {
      await page.click('[data-testid=wb-nat-thing]'); await page.fill('[data-testid=wb-text]', txt); await page.click('[data-testid=wb-post]')
      await page.waitForSelector(`[data-testid=wb-note]:has-text("${txt}")`, { timeout: 8000 })
    }
    await page.click('[data-testid=kk-ask]'); await page.waitForSelector('[data-testid=kk-findings] .kk-f', { timeout: 10000 })
    await page.waitForSelector('[data-testid=wb-pending] [data-testid=wb-accept]', { timeout: 8000 }).catch(() => {})
    if (await page.locator('[data-testid=wb-accept]').count()) await page.locator('[data-testid=wb-accept]').first().click()
    await sleep(1200); await reset(page); await sleep(700)
    const c = await count(page), notes = await page.evaluate(() => window.__knotes())
    const sig = await page.evaluate(() => { const n = [...document.querySelectorAll('[data-testid=wb-note]')].find(e => e.querySelector('.by [data-krakie]'))
      if (!n) return null; const k = n.querySelector('.by [data-krakie]'); const by = n.querySelector('.by'); const r = k.getBoundingClientRect(); const cs = getComputedStyle(by)
      return { k: k.getAttribute('data-krakie'), w: Math.round(r.width), h: Math.round(r.height), text: by.textContent.trim(), font: parseFloat(cs.fontSize), robot: !!n.querySelector('.fa-robot') } })
    const room = await page.getAttribute('[data-testid=kk-row] [data-krakie]', 'data-krakie').catch(() => null)
    const hs = await hScroll(page)
    await shot(page, `17-atelier-postit-${side}`)
    const card = page.locator('[data-testid=wb-note]', { has: page.locator('.by [data-krakie]') }).first()
    if (await card.count()) await card.screenshot({ path: path.join(SHOTS, `18-postit-krakie-${side}.png`) })
    await ctx.close(); return { c, notes, sig, hs, room }
  }
  const a = await wall('avant'), b = await wall('apres')
  ok('atelier : avant, Krakie en plusieurs exemplaires (constat, post-it compris)', a.c.now.length + a.notes >= 2, JSON.stringify({ now: a.c.now, notes: a.notes }))
  ok('atelier : après, une seule Krakie hors post-it (au repos et à chaque image)', b.c.now.length <= 1 && b.c.max <= 1, JSON.stringify(b.c))
  ok('atelier : après, Krakie toujours affichée sur les post-it et messages (exemptée, non comptée)', b.notes >= 1, `post-it/avatars=${b.notes}`)
  ok('post-it de Krakie : signature lisible (image Krakie, nom écrit, pas d\'icône robot, même boîte)', b.sig && b.sig.k === 'on' && !b.sig.robot && /Krakie/.test(b.sig.text) && a.sig && a.sig.w === b.sig.w && a.sig.h === b.sig.h, `avant=${JSON.stringify(a.sig)} après=${JSON.stringify(b.sig)}`)
  ok('atelier : « Dans la salle » (liste, pas un message) suit la règle : repli sobre après, Krakie avant', a.room === 'on' && b.room === 'off', `avant=${a.room} après=${b.room}`)
  ok('atelier : pas de défilement horizontal', !b.hs)
}

ok('aucune erreur de console (avant)', errs.avant.length === 0, JSON.stringify(errs.avant.slice(0, 3)))
ok('aucune erreur de console (après)', errs.apres.length === 0, JSON.stringify(errs.apres.slice(0, 3)))
await browser.close(); procs.forEach(p => p.kill())
const ko = out.filter(x => !x).length
console.log(`\n=== L81 Krakie unique : ${out.length - ko} OK / ${ko} KO`); process.exit(ko ? 1 : 0)
