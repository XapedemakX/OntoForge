// Recette L58 : atelier Data Therapy sur téléphone (390 × 844, 360 × 780) et tablette (820 × 1180), en version web reproduite
// (tools/recette/web_server.mjs : authentification, CSP, HTTPS). Données posées par l'API (aucun parcours long), puis :
// téléphone : vue participant pour tous (mur, écrire un post-it, glossaire), poste du BA annoncé « sur tablette ou ordinateur » ;
// tablette : mur du BA (glisser au doigt, sélection multiple), frise, désaccords, fiche de règle, matrice des sources ;
// partout : aucun débordement horizontal de la page, cibles tactiles d'au moins 40 px, champs à 16 px, aucune erreur de console
// ni violation de CSP. Captures : journal/L58/screens/ (20-… téléphone, 30-… tablette).
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=9158 FRONT_PORT=5158 node tools/recette/mobile_l58.mjs
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { startWeb, apiClient, ROOT } from './web_server.mjs'
const require = createRequire(import.meta.url)
let pw
try { pw = require('playwright') } catch { pw = require('/opt/node22/lib/node_modules/playwright') }
const { chromium } = pw
const SHOTS = path.join(ROOT, 'journal/L58/screens'); mkdirSync(SHOTS, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))
let ko = 0
const log = (name, ok, detail = '') => { if (!ok) ko++; console.log((ok ? 'OK  ' : 'KO  ') + name + (detail ? ' :: ' + detail : '')) }

const srv = await startWeb({ mode: 'web', backendPort: process.env.BACKEND_PORT || 9158, frontPort: process.env.FRONT_PORT || 5158 })
const browser = await chromium.launch()
try {
  // ---- données : projet automaint d'alice, séance en phase Découverte, mur, glossaire, fiche, matrice ; bob lecteur ----------
  const api = apiClient(srv.base); await api.login('alice', srv.users.alice)
  const pid = (await api.call('POST', '/api/projects', { name: 'Maintenance parc', sample: 'automaint' })).json.id
  const W = `/api/projects/${pid}/workshop`
  await api.call('GET', W, undefined, { 'x-ontoforge-load': '1' })
  const seat = (await api.call('POST', W + '/scribe', { force: false })).json.seat
  const S = { 'x-workshop-seat': seat }
  const w = (m, u, b) => api.call(m, W + u, b, S)
  const ses = (await w('POST', '/sessions', { title: 'Les ordres de réparation', objective: 'Savoir quand un véhicule peut sortir.',
    participants: [{ first_name: 'Sophie', role: 'responsable atelier', framework_role: 'domain_expert' }, { first_name: 'Karim', role: "chef d'équipe", framework_role: 'domain_expert' },
      { first_name: 'Léa', role: 'garanties', framework_role: 'data_owner' }, { first_name: 'Tom', role: 'stagiaire', framework_role: 'neophyte' }] })).json
  const sid = ses.id
  await w('PUT', `/sessions/${sid}`, { phase: 'discovery' })
  const note = async (nature, text, name, x, y) => (await w('POST', '/board/notes', { session_id: sid, nature, text, name, x, y })).json
  const n1 = await note('thing', 'Ordre de réparation', 'Sophie', 40, 40), n2 = await note('thing', 'Bon de travaux', 'Karim', 180, 40)
  const n3 = await note('event', 'Véhicule arrivé au garage', 'Sophie', 40, 200), n4 = await note('event', 'Ordre de réparation clos', 'Karim', 180, 200)
  await note('rule', 'Pas de sortie sans révision à jour', 'Léa', 320, 200); await note('question', 'Qui valide la clôture ?', 'Tom', 460, 40)
  await note('irritant', 'On ressaisit tout dans le logiciel du garage', 'Karim', 460, 200); await note('thing', 'Véhicule', 'Léa', 320, 40)
  const g1 = (await w('POST', '/board/groups', { session_id: sid, name: 'Ordre de réparation', x: 40, y: 380, note_ids: [n1.id, n2.id] })).json
  const g2 = (await w('POST', '/board/groups', { session_id: sid, name: 'Cycle du véhicule', x: 520, y: 380, note_ids: [n3.id, n4.id] })).json
  await w('POST', '/board/links', { session_id: sid, source: g1.id, target: g2.id, label: 'concerne' })
  const term = async (b) => (await w('POST', '/glossary', { status: 'heard', origin: { session_id: sid }, ...b })).json
  await term({ term: 'Ordre de réparation', definition: 'Document ouvert par le garage à l\'arrivée d\'un véhicule.', synonyms: ['bon de travaux'], status: 'defined' })
  await term({ term: 'Bon de travaux', definition: 'Ce qu\'on imprime pour le mécano, avec la liste des opérations.' })
  const veh = await term({ term: 'Véhicule', definition: 'Engin du parc, identifié par son immatriculation.', status: 'validated' })
  await w('POST', '/rules', { text: 'Un véhicule dont la révision est dépassée reste immobilisé jusqu\'à la révision.', domain: 'Maintenance du parc', business_analyst: 'Lina', domain_expert: 'Marc',
    logic: { condition: { entity: 'Véhicule', attribute: 'date_prochaine_revision', operator: 'less_than', value: 'aujourd\'hui', values: [], term_id: null }, and_conditions: [], action: { entity: 'Véhicule', attribute: 'disponibilite', operator: 'becomes', value: 'immobilisé', values: [], term_id: null } },
    severity: 'medium', origin: { session_id: sid } })
  await w('POST', '/data-sources', { concept: 'Véhicule', term_id: veh.id, system: 'Logiciel de gestion du parc', pivot_id: 'Immatriculation', owner: 'Sophie', classification: 'internal' })
  await w('POST', '/open-points', { text: 'Un véhicule de prêt fait-il partie du parc ?', owner: 'Sophie', origin: { session_id: sid } })
  log('données de séance posées par l\'API', !!sid && !!g1.id)
  log('partage avec bob en lecteur', (await api.call('POST', `/api/projects/${pid}/access/members`, { login: 'bob', role: 'reader' })).status === 200)

  // ---- navigateur émulé ------------------------------------------------------------------------------------------------
  const errs = []
  const open = async (who, { vp, scheme = 'light', mobile = true } = {}) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: mobile, hasTouch: true, locale: 'fr-FR', colorScheme: scheme, ignoreHTTPSErrors: true,
      userAgent: mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' : undefined })
    await ctx.addInitScript(([k, v]) => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective))
      try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', 'fr'); if (v) sessionStorage.setItem(k, v) } catch {} }, ['of.ws.seat.' + pid, who === 'alice' ? seat : ''])
    const page = await ctx.newPage()
    page.on('pageerror', e => errs.push(`${who} ${vp.width} pageerror: ` + String(e).slice(0, 160)))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(`${who} ${vp.width} console: ` + m.text().slice(0, 160)) })
    await page.goto(srv.base + '/'); await page.waitForSelector('[data-testid=login]')
    await page.fill('[data-testid=login-user]', who); await page.fill('[data-testid=login-password]', srv.users[who]); await page.click('[data-testid=login-submit]')
    await page.waitForSelector('[data-testid=logout], .proj-grid, h1', { timeout: 10000 })
    await page.goto(`${srv.base}/#/projet/${pid}/atelier`); await page.waitForSelector('[data-testid=ws-screen]', { timeout: 15000 }); await sleep(800)
    return { ctx, page }
  }
  const shot = async (page, name, full = false) => { await sleep(300); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full }) }
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  /** Cibles tactiles trop petites dans l'atelier (boutons, liens, champs visibles) : moins de 40 px de haut ou de large.
 *  Un interrupteur dans son libellé (label.ws-aisw, 44 px) compte par son libellé. */
  const smallTargets = page => page.evaluate(() => [...document.querySelectorAll('[data-testid=ws-screen] button, [data-testid=ws-screen] a.btn, [data-testid=ws-screen] select, [data-testid=ws-screen] input:not([type=checkbox]):not([type=radio])')]
    .filter(e => !e.closest('label.ws-aisw')).filter(e => { const r = e.getBoundingClientRect(); const st = getComputedStyle(e); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight * 3 && (r.height < 40 || r.width < 40) })
    .map(e => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 24) + ` ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`))
  const tinyFields = page => page.evaluate(() => [...document.querySelectorAll('[data-testid=ws-screen] input:not([type=checkbox]):not([type=radio]), [data-testid=ws-screen] textarea, [data-testid=ws-screen] select')]
    .filter(e => e.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.getAttribute('aria-label') || e.getAttribute('data-testid') || e.tagName))
  const csp = page => page.evaluate(() => window.__csp.length)

  // ---- 1. téléphone, bob (participant) -----------------------------------------------------------------------------------
  for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 780 }]) {
    const B = await open('bob', { vp })
    await B.page.waitForSelector('[data-testid=wb-participant]')
    log(`téléphone ${vp.width} : bob arrive sur le mur participant`, true)
    log(`téléphone ${vp.width} : aucun débordement horizontal (mur)`, await overflow(B.page) <= 1, String(await overflow(B.page)))
    const small = await smallTargets(B.page)
    log(`téléphone ${vp.width} : cibles tactiles d'au moins 40 px (mur participant)`, small.length === 0, small.slice(0, 8).join(' | '))
    log(`téléphone ${vp.width} : champs à 16 px (pas de zoom iOS)`, (await tinyFields(B.page)).length === 0, (await tinyFields(B.page)).join())
    if (vp.width === 390) {
      await shot(B.page, '20-mobile-mur-participant-clair')
      const lh = await B.page.locator('[data-testid=wb-list]').evaluate(e => e.getBoundingClientRect().height).catch(() => 0)
      log('téléphone : le mur en liste par défaut, lisible (groupes en cartes)', lh > 200 && await B.page.locator('[data-testid=wb-as-list][aria-pressed=true]').count() === 1, `${Math.round(lh)} px`)
      await B.page.locator('[data-testid=wb-list]').evaluate(e => e.scrollIntoView({ block: 'start' }))
      await shot(B.page, '20-mobile-mur-liste-clair')
      await B.page.locator('[data-testid=wb-list] [data-testid=wb-note]', { hasText: 'Qui valide' }).tap()
      await B.page.waitForFunction(() => /2 sur 3/.test(document.querySelector('[data-testid=wb-mydots]')?.textContent || ''), null, { timeout: 8000 }).then(() => log('téléphone : toucher un post-it pose une gommette', true), () => log('téléphone : toucher un post-it pose une gommette', false))
      await B.page.locator('[data-testid=ws-screen] .ws-work-board').evaluate(e => { e.scrollTop = 0 })
      // écrire un post-it au pouce
      await B.page.fill('[data-testid=wb-name]', 'Tom').catch(() => {})
      await B.page.locator('[data-testid=wb-nat-question]').tap()
      await B.page.fill('[data-testid=wb-text]', 'Un véhicule de prêt a-t-il un ordre de réparation ?')
      await B.page.locator('[data-testid=wb-post]').tap()
      await B.page.waitForSelector('[data-testid=wb-note]:has-text("véhicule de prêt")', { timeout: 8000 }).then(() => log('téléphone : post-it écrit et collé au pouce', true), () => log('téléphone : post-it écrit et collé au pouce', false))
      await B.page.locator('[data-testid=ws-pview-glossary]').tap(); await sleep(700)
      log('téléphone : glossaire et questions lisibles sans débordement', await overflow(B.page) <= 1, String(await overflow(B.page)))
      await shot(B.page, '21-mobile-glossaire-participant-clair')
    }
    await B.ctx.close()
  }
  const BD = await open('bob', { vp: { width: 390, height: 844 }, scheme: 'dark' })
  await BD.page.waitForSelector('[data-testid=wb-participant]'); await shot(BD.page, '20-mobile-mur-participant-sombre'); await BD.ctx.close()

  // ---- 2. téléphone, alice (éditrice) : participe ; le poste du BA est annoncé sur tablette ou ordinateur --------------------
  const AP = await open('alice', { vp: { width: 390, height: 844 } })
  log('téléphone : l\'éditrice participe (vue participant)', await AP.page.locator('[data-testid=wb-participant]').count() === 1 && await AP.page.locator('.ws-phases').count() === 0)
  const hint = await AP.page.locator('[data-testid=ws-desk-hint]').innerText().catch(() => '')
  log('téléphone : « poste du BA sur tablette ou ordinateur » dit clairement', /tablette ou (un )?ordinateur/i.test(hint), hint.slice(0, 120))
  log('téléphone : pas de bandeau générique « plus confortable sur ordinateur » en plus', await AP.page.locator('[data-testid=desktop-hint]').count() === 0)
  log('téléphone : aucun débordement (éditrice)', await overflow(AP.page) <= 1)
  await shot(AP.page, '22-mobile-poste-ba-annonce-clair')
  log('téléphone : aucune violation de CSP', await csp(AP.page) === 0)
  await AP.ctx.close()

  // ---- 3. tablette 820 × 1180, alice tient la main : mur, frise, désaccords, fiche de règle, matrice ---------------------------
  const T = await open('alice', { vp: { width: 820, height: 1180 } })
  await T.page.waitForSelector('.ws-phases')
  await T.page.locator('[data-testid=ws-view-board]').tap(); await T.page.waitForSelector('[data-testid=wb-wall]')
  log('tablette : poste du BA disponible, mur du BA', true)
  log('tablette : aucun débordement horizontal (mur)', await overflow(T.page) <= 1, String(await overflow(T.page)))
  await shot(T.page, '30-tablette-mur-ba-clair')
  // glisser au doigt : un post-it libre déplacé (événements pointeur tactiles)
  const free = T.page.locator('[data-testid=wb-note]', { hasText: 'On ressaisit' }).first()
  const box = await free.boundingBox()
  const before = (await api.call('GET', `${W}/board?session_id=${sid}`)).json.notes.find(n => /On ressaisit/.test(n.text))
  const cdp = await T.ctx.newCDPSession(T.page)
  const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await tp('touchStart', box.x + 30, box.y + 30); for (let i = 1; i <= 8; i++) { await tp('touchMove', box.x + 30 + i * 10, box.y + 30 + i * 5); await sleep(16) } await tp('touchEnd')
  await sleep(1200)
  const after = (await api.call('GET', `${W}/board?session_id=${sid}`)).json.notes.find(n => /On ressaisit/.test(n.text))
  log('tablette : glisser un post-it au doigt le déplace', after.x !== before.x || after.y !== before.y, `${before.x},${before.y} → ${after.x},${after.y}`)
  // sélection multiple sans clavier
  await T.page.locator('[data-testid=wb-multi]').tap()
  await T.page.locator('[data-testid=wb-note]', { hasText: 'Pas de sortie' }).first().tap()
  await T.page.locator('[data-testid=wb-note]', { hasText: 'Qui valide' }).first().tap()
  log('tablette : sélection multiple au doigt (deux post-it)', /2/.test(await T.page.locator('[data-testid=wb-new-group]').innerText()), await T.page.locator('[data-testid=wb-new-group]').innerText())
  await shot(T.page, '30-tablette-mur-ba-selection-clair')
  await T.page.locator('[data-testid=wb-multi]').tap()
  const views = [['timeline', 'tl-', '31-tablette-frise-clair'], ['disagreements', 'dz-view', '32-tablette-desaccords-clair'], ['rules', 'rc-list', '33-tablette-fiche-regle-clair'], ['sources', 'sm-view', '34-tablette-matrice-sources-clair']]
  for (const [v, sel, name] of views) {
    await T.page.locator(`[data-testid=ws-view-${v}]`).tap(); await sleep(1200)
    if (v === 'disagreements') await T.page.locator('[data-testid=dz-item]').first().tap().catch(() => {})
    const ov = await overflow(T.page)
    log(`tablette : ${v} sans débordement horizontal de la page`, ov <= 1, String(ov))
    const tiny = await tinyFields(T.page)
    log(`tablette : ${v} champs à 16 px`, tiny.length === 0, tiny.slice(0, 6).join())
    await shot(T.page, name)
  }
  const small = await smallTargets(T.page)
  log('tablette : cibles tactiles d\'au moins 40 px (matrice)', small.length === 0, small.slice(0, 8).join(' | '))
  log('tablette : aucune violation de CSP', await csp(T.page) === 0)
  await T.ctx.close()
  // tablette en paysage
  const TL = await open('alice', { vp: { width: 1180, height: 820 } })
  await TL.page.locator('[data-testid=ws-view-board]').tap().catch(() => {}); await sleep(900)
  log('tablette paysage : aucun débordement horizontal', await overflow(TL.page) <= 1, String(await overflow(TL.page)))
  await shot(TL.page, '35-tablette-paysage-mur-ba-clair')
  await TL.ctx.close()

  log('aucune erreur de page ni de console', errs.length === 0, errs.slice(0, 4).join(' | '))
} finally {
  await browser.close(); await srv.stop()
}
console.log(ko ? `${ko} KO` : 'TOUT OK')
process.exit(ko ? 1 : 0)
