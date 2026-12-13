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
const SHOTS60 = path.join(ROOT, 'journal/L60/screens'); mkdirSync(SHOTS60, { recursive: true })
const SHOTS61 = path.join(ROOT, 'journal/L61/screens'); mkdirSync(SHOTS61, { recursive: true })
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
  // L60 : la frise n'existe qu'avec l'option « cycle de vie » de la séance (éteinte par défaut) ; un terme promu pour le volet
  log('L60 : option « cycle de vie » activée sur la séance', (await w('PUT', `/sessions/${sid}`, { lifecycle_enabled: true })).status === 200)
  log('L60 : « Véhicule » promu en classe (volet cycle de vie)', (await w('POST', `/glossary/${veh.id}/promote`, { kind: 'class' })).status === 200)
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
      // L62 : la gommette est comptée à l'écran sans attendre la relecture du serveur, et le post-it n'est plus « en cours d'enregistrement » ensuite
      log('téléphone (L62) : la gommette n\'est plus en cours d\'enregistrement après confirmation', await B.page.waitForFunction(() => !document.querySelector('[data-testid=wb-list] [aria-busy=true]'), null, { timeout: 8000 }).then(() => true, () => false))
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

  // ---- 4. L60 : déroulé, pause, marqueur ≠, cycle de vie, instantanés, au téléphone (390 × 844) et à la tablette (820 × 1180) ----
  // projet partagé : chaque écriture par l'API relit d'abord la version connue (sinon 428, If-Match)
  const wl = async (m, u, b) => {
    const r = await w(m, u, b)
    return r.status === 428 && r.json?.current_rev !== undefined ? api.call(m, W + u, b, { ...S, 'if-match': `"${r.json.current_rev}"` }) : r
  }
  const shot60 = async (page, name) => { await sleep(600); await page.screenshot({ path: path.join(SHOTS60, name + '.png') }) }
  const drawerSmall = page => page.evaluate(() => [...document.querySelectorAll('[data-testid=ses-drawer] button, [data-testid=ses-drawer] input:not([type=checkbox]), [data-testid=ses-drawer] select')]
    .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 40 || r.width < 40) }).map(e => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 24) + ` ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`))
  {
    // téléphone, alice (tient la main) : lecture du déroulé et changement de phase ; l'édition est annoncée sur tablette ou ordinateur
    const P = await open('alice', { vp: { width: 390, height: 844 } })
    await P.page.locator('[data-testid=ses-open-phone]').tap(); await P.page.waitForSelector('[data-testid=ses-agenda-read]')
    log('L60 téléphone : déroulé en lecture, éditeur annoncé sur tablette ou ordinateur', /tablette ou (un )?ordinateur/i.test(await P.page.locator('[data-testid=ses-agenda-phone]').innerText()) && await P.page.locator('[data-testid=ses-agenda]').count() === 0)
    log('L63 téléphone : « Prendre la main » absent du tiroir en vue participant (DF-L60-13)', await P.page.locator('[data-testid=ses-take]').count() === 0)
    log('L60 téléphone : aucun débordement (déroulé)', await overflow(P.page) <= 1, String(await overflow(P.page)))
    const sm = await drawerSmall(P.page)
    log('L60 téléphone : cibles tactiles d\'au moins 40 px (déroulé)', sm.length === 0, sm.slice(0, 6).join(' | '))
    await shot60(P.page, '60-mobile-deroule-clair')
    await P.page.locator('[data-testid=ses-go-draft_modeling]').tap()
    await P.page.waitForFunction(() => /en cours/.test([...document.querySelectorAll('.ses-ar li')].find(li => li.querySelector('[data-testid=ses-go-discovery]'))?.parentElement?.textContent || ''), null, { timeout: 8000 }).catch(() => {})
    await sleep(600)
    log('L60 téléphone : « Passer à cette phase » change la phase', (await api.call('GET', W, undefined, { 'x-ontoforge-load': '1' })).json.sessions.find(x => x.id === sid).phase === 'draft_modeling')
    await P.ctx.close()
    await wl('PUT', `/sessions/${sid}`, { phase: 'discovery' })
    // téléphone, bob : séance en pause (bandeau, post-it désactivé) puis marqueur ≠ au glossaire
    const pz = await wl('POST', `/sessions/${sid}/pause`, { message: 'On reprend après le café' })
    log('L60 : séance mise en pause (API)', pz.status === 200 && pz.json?.status === 'paused', `${pz.status} ${JSON.stringify(pz.json).slice(0, 160)}`)
    const Bp = await open('bob', { vp: { width: 390, height: 844 } })
    await Bp.page.waitForSelector('[data-testid=ses-banner-paused]')
    log('L60 téléphone : bandeau « Séance en pause » avec le message', /après le café/.test(await Bp.page.locator('[data-testid=ses-banner-paused]').innerText()))
    log('L60 téléphone : écrire un post-it désactivé avec explication', await Bp.page.locator('fieldset.ws-fs[disabled] [data-testid=wb-text]').count() === 1)
    log('L60 téléphone : aucun débordement (pause)', await overflow(Bp.page) <= 1)
    await shot60(Bp.page, '61-mobile-seance-en-pause-clair')
    await wl('POST', `/sessions/${sid}/resume`)
    const ord = (await api.call('GET', W, undefined, { 'x-ontoforge-load': '1' })).json.glossary.find(x => x.term === 'Ordre de réparation')
    const dz = (await wl('POST', '/disagreements', { session_id: sid, kind: 'same_word', term_id: ord.id, definition: 'Pour la compta, c\'est la facture.', reason: 'deux usages' })).json
    await Bp.page.locator('[data-testid=ws-pview-glossary]').tap()
    await Bp.page.waitForSelector('[data-testid=ws-p-glossary] [data-testid=ws-ne]', { timeout: 8000 }).then(() => log('L60 téléphone : marqueur ≠ et légende au glossaire', true), () => log('L60 téléphone : marqueur ≠ et légende au glossaire', false))
    await Bp.page.locator('[data-testid=ws-p-glossary]').evaluate(e => e.scrollIntoView({ block: 'start' }))
    await shot60(Bp.page, '62-mobile-marqueur-desaccord-clair')
    if (dz?.id) await wl('DELETE', `/disagreements/${dz.id}`)
    await Bp.ctx.close()
    // tablette 820 × 1180, alice : éditeur du déroulé, volet cycle de vie, instantanés
    const Tb = await open('alice', { vp: { width: 820, height: 1180 } })
    await Tb.page.waitForSelector('.ws-phases')
    await Tb.page.locator('[data-testid=ws-agenda-edit]').tap(); await Tb.page.waitForSelector('[data-testid=ses-agenda]')
    log('L60 tablette : éditeur du déroulé sans débordement', await overflow(Tb.page) <= 1, String(await overflow(Tb.page)))
    const tsm = await drawerSmall(Tb.page)
    log('L60 tablette : cibles tactiles d\'au moins 40 px (éditeur du déroulé)', tsm.length === 0, tsm.slice(0, 6).join(' | '))
    const tiny = await Tb.page.evaluate(() => [...document.querySelectorAll('[data-testid=ses-drawer] input, [data-testid=ses-drawer] textarea')].filter(e => e.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(e).fontSize) < 16).length)
    log('L60 tablette : champs du déroulé à 16 px', tiny === 0, String(tiny))
    // glisser au doigt : la poignée de « Restitution » remonte d'une place
    const grip = Tb.page.locator('[data-testid=ses-row][data-phase=wrap_up] [data-testid=ses-grip]'), up = Tb.page.locator('[data-testid=ses-row][data-phase=rules_capture]')
    const gb = await grip.boundingBox(), ub = await up.boundingBox()
    const cdp = await Tb.ctx.newCDPSession(Tb.page)
    const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    await tp('touchStart', gb.x + gb.width / 2, gb.y + gb.height / 2)
    for (let i = 1; i <= 8; i++) { await tp('touchMove', gb.x + gb.width / 2, gb.y + gb.height / 2 + (ub.y + ub.height / 2 - gb.y - gb.height / 2) * i / 8); await sleep(30) }
    await tp('touchEnd'); await sleep(300)
    const ord2 = await Tb.page.$$eval('[data-testid=ses-row]', els => els.map(e => e.dataset.phase))
    log('L60 tablette : réordonner au doigt (poignée)', ord2.indexOf('wrap_up') < ord2.indexOf('rules_capture'), ord2.join(','))
    await shot60(Tb.page, '63-tablette-editeur-deroule-clair')
    await Tb.page.locator('[data-testid=ses-tab-snapshots]').tap(); await Tb.page.waitForSelector('[data-testid=ses-snapshots]')
    await Tb.page.locator('[data-testid=ses-snap-take]').tap(); await Tb.page.locator('[data-testid=ws-ask-ok]').tap()
    await Tb.page.waitForSelector('[data-testid=ses-snap-item]', { timeout: 8000 }).catch(() => {})
    await Tb.page.locator('[data-testid=ses-snap-open]').first().tap(); await Tb.page.waitForSelector('[data-testid=ses-snap-view]')
    log('L60 tablette : instantané consulté en lecture seule', /lecture seule/.test(await Tb.page.locator('[data-testid=ses-snap-view]').innerText()))
    await shot60(Tb.page, '64-tablette-instantane-clair')
    await Tb.page.keyboard.press('Escape'); await sleep(200); await Tb.page.keyboard.press('Escape'); await sleep(200)
    await Tb.page.locator('[data-testid=ws-view-glossary]').tap()
    await Tb.page.locator('.ws-terms li', { has: Tb.page.locator('.t > span', { hasText: /^Véhicule$/ }) }).first().tap()
    await Tb.page.waitForSelector('[data-testid=ws-lifecycle]', { timeout: 8000 }).then(() => log('L60 tablette : volet cycle de vie (entité fantôme) sur la fiche du terme promu', true), () => log('L60 tablette : volet cycle de vie sur la fiche du terme promu', false))
    await Tb.page.locator('[data-testid=ws-lifecycle]').evaluate(e => e.scrollIntoView({ block: 'center' })).catch(() => {})
    log('L60 tablette : aucun débordement (fiche et cycle de vie)', await overflow(Tb.page) <= 1)
    await shot60(Tb.page, '65-tablette-cycle-de-vie-clair')
    log('L60 tablette : aucune violation de CSP', await csp(Tb.page) === 0)
    await Tb.ctx.close()
    const Ts = await open('alice', { vp: { width: 820, height: 1180 }, scheme: 'dark' })
    await Ts.page.locator('[data-testid=ses-open]').tap(); await Ts.page.waitForSelector('[data-testid=ses-agenda]')
    await shot60(Ts.page, '63-tablette-editeur-deroule-sombre')
    await Ts.ctx.close()
  }

  // ---- 5. L61 : demandes des participants : bob au téléphone (390 × 844) demande, alice à la tablette (820 × 1180) traite ---------
  {
    const shot61 = async (page, name) => { await sleep(600); await page.screenshot({ path: path.join(SHOTS61, name + '.png') }) }
    const panelSmall = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s + ' button, ' + s + ' select, ' + s + ' input')]
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 40 || r.width < 40) }).map(e => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 24) + ` ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`), sel)
    await wl('PUT', `/sessions/${sid}`, { focus: { kind: 'term', id: veh.id } })
    const B = await open('bob', { vp: { width: 390, height: 844 } })
    await B.page.waitForSelector('[data-testid=rq-fab]')
    const geo = await B.page.evaluate(() => {
      const f = document.querySelector('[data-testid=rq-fab]').getBoundingClientRect(), tabs = document.querySelector('.mtabs')?.getBoundingClientRect()
      return { h: Math.round(f.height), bottom: Math.round(f.bottom), right: Math.round(f.right), tabsTop: tabs ? Math.round(tabs.top) : innerHeight, w: innerWidth }
    })
    log('L61 téléphone : bouton « Demander… » de 44 px au moins, au-dessus de la barre d\'onglets', geo.h >= 44 && geo.bottom <= geo.tabsTop, JSON.stringify(geo))
    log('L61 téléphone : bouton à gauche, laisse la droite à Krakie', geo.right < geo.w / 2 + 40, JSON.stringify(geo))
    await shot61(B.page, '40-mobile-bouton-demander-clair')
    await B.page.locator('[data-testid=rq-fab]').tap(); await B.page.waitForSelector('[data-testid=rq-panel]')
    await sleep(400); const sheet = await B.page.locator('[data-testid=rq-panel]').boundingBox()
    log('L61 téléphone : feuille qui monte du bas, pleine largeur', Math.round(sheet.x) === 0 && Math.round(sheet.width) === 390 && Math.round(sheet.y + sheet.height) === 844, JSON.stringify(sheet))
    await B.page.locator('[data-testid=rq-kind-clarification]').tap()
    log('L61 téléphone : sujet en cours proposé d\'abord', /Véhicule/.test(await B.page.locator('[data-testid=rq-topic] option').first().innerText()))
    await B.page.fill('[data-testid=rq-text]', 'immatriculation ou numéro de parc ?')
    log('L61 téléphone : aucun débordement (panneau)', await overflow(B.page) <= 1, String(await overflow(B.page)))
    const ps = await panelSmall(B.page, '[data-testid=rq-panel]')
    log('L61 téléphone : cibles tactiles d\'au moins 40 px (panneau)', ps.length === 0, ps.slice(0, 6).join(' | '))
    const fs = await B.page.evaluate(() => [...document.querySelectorAll('[data-testid=rq-panel] input, [data-testid=rq-panel] select')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length)
    log('L61 téléphone : champs du panneau à 16 px (pas de zoom iOS)', fs === 0, String(fs))
    await shot61(B.page, '41-mobile-panneau-demander-clair')
    await B.page.locator('[data-testid=rq-send]').tap()
    await B.page.waitForSelector('[data-testid=rq-my][data-step=sent]', { timeout: 8000 }).then(() => log('L61 téléphone : demande envoyée, étape visible', true), () => log('L61 téléphone : demande envoyée, étape visible', false))
    await B.page.locator('[data-testid=rq-kind-raise_hand]').tap(); await B.page.locator('[data-testid=rq-send]').tap()
    await B.page.waitForFunction(() => document.querySelectorAll('[data-testid=rq-my]').length === 2, null, { timeout: 8000 }).catch(() => {})
    await shot61(B.page, '42-mobile-demandes-en-cours-clair')
    await B.page.locator('[data-testid=rq-close]').tap()
    // tablette, alice : pastille, volet, traitement
    const T = await open('alice', { vp: { width: 820, height: 1180 } })
    await T.page.waitForSelector('[data-testid=rq-badge-n]', { timeout: 8000 }).catch(() => {})
    log('L61 tablette : pastille « 2 » dans la barre de séance', (await T.page.locator('[data-testid=rq-badge-n]').innerText().catch(() => '')) === '2')
    await T.page.locator('[data-testid=rq-badge]').tap(); await T.page.waitForSelector('[data-testid=rq-desk]')
    log('L61 tablette : volet sans débordement', await overflow(T.page) <= 1, String(await overflow(T.page)))
    const ds = await panelSmall(T.page, '[data-testid=rq-desk]')
    log('L61 tablette : cibles tactiles d\'au moins 40 px (volet)', ds.length === 0, ds.slice(0, 6).join(' | '))
    log('L61 tablette : clarification avant main levée', (await T.page.locator('[data-testid=rq-item]').first().getAttribute('data-kind')) === 'clarification')
    await shot61(T.page, '50-tablette-volet-demandes-clair')
    await T.page.locator('[data-testid=rq-item][data-kind=raise_hand] [data-testid=rq-a-give_floor]').tap()
    await B.page.waitForFunction(() => document.querySelector('[data-testid=rq-fab]')?.classList.contains('floor'), null, { timeout: 8000 }).then(() => log('L61 : bob, au téléphone, a la parole', true), () => log('L61 : bob, au téléphone, a la parole', false))
    await shot61(B.page, '43-mobile-vous-avez-la-parole-clair')
    await T.page.locator('[data-testid=rq-item][data-kind=clarification] [data-testid=rq-a-done]').tap()
    await T.page.locator('[data-testid=rq-item][data-kind=raise_hand] [data-testid=rq-a-done]').tap()
    await T.page.waitForFunction(() => !document.querySelector('[data-testid=rq-badge-n]'), null, { timeout: 8000 }).then(() => log('L61 tablette : demandes traitées, pastille vide', true), () => log('L61 tablette : demandes traitées, pastille vide', false))
    log('L61 tablette : aucune violation de CSP', await csp(T.page) === 0)
    await T.ctx.close()
    // séance close : bouton désactivé avec explication
    await wl('POST', `/sessions/${sid}/close`, {})
    await B.page.waitForFunction(() => document.querySelector('[data-testid=rq-fab]')?.classList.contains('off'), null, { timeout: 8000 }).catch(() => {})
    await B.page.locator('[data-testid=rq-fab]').tap(); await B.page.waitForSelector('[data-testid=rq-panel]')
    log('L61 téléphone : séance close, demandes fermées avec explication', /close/i.test(await B.page.locator('[data-testid=rq-closed]').innerText().catch(() => '')) && await B.page.locator('[data-testid=rq-kind-pause]').isDisabled())
    await shot61(B.page, '44-mobile-seance-close-clair')
    log('L61 téléphone : aucune violation de CSP', await csp(B.page) === 0)
    await B.ctx.close()
    await wl('POST', `/sessions/${sid}/reopen`)
    // sombre : panneau au téléphone et volet à la tablette
    await wl('POST', '/requests', { session_id: sid, kind: 'pause' })
    const BD = await open('bob', { vp: { width: 390, height: 844 }, scheme: 'dark' })
    await BD.page.locator('[data-testid=rq-fab]').tap(); await BD.page.waitForSelector('[data-testid=rq-panel]'); await BD.page.locator('[data-testid=rq-kind-raise_hand]').tap()
    await shot61(BD.page, '41-mobile-panneau-demander-sombre'); await BD.ctx.close()
    const TD = await open('alice', { vp: { width: 820, height: 1180 }, scheme: 'dark' })
    await TD.page.locator('[data-testid=rq-badge]').tap(); await TD.page.waitForSelector('[data-testid=rq-desk]')
    await shot61(TD.page, '50-tablette-volet-demandes-sombre'); await TD.ctx.close()
  }

  // ---- 6. revue L60 (DF-L60-08) : les écrans L60 et L61 au plus petit téléphone (360 × 780) ; cibles de 44 px au volet des demandes ------
  {
    const small44 = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s + ' button, ' + s + ' select, ' + s + ' input')]
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5) }).map(e => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 24) + ` ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`), sel)
    const B6 = await open('bob', { vp: { width: 360, height: 780 } })
    await B6.page.locator('[data-testid=rq-fab]').tap(); await B6.page.waitForSelector('[data-testid=rq-panel]'); await sleep(400)
    await B6.page.locator('[data-testid=rq-kind-clarification]').tap()
    const sh6 = await B6.page.locator('[data-testid=rq-panel]').boundingBox()
    log('L61 téléphone 360 : feuille pleine largeur, collée en bas', Math.round(sh6.x) === 0 && Math.round(sh6.width) === 360 && Math.round(sh6.y + sh6.height) === 780, JSON.stringify(sh6))
    log('L61 téléphone 360 : aucun débordement (panneau)', await overflow(B6.page) <= 1, String(await overflow(B6.page)))
    log('L61 téléphone 360 : cibles de 44 px (panneau)', (await small44(B6.page, '[data-testid=rq-panel]')).length === 0, (await small44(B6.page, '[data-testid=rq-panel]')).slice(0, 5).join(' | '))
    await B6.page.keyboard.press('Escape'); await sleep(300)
    log('L61 téléphone 360 : Échap ferme la feuille', await B6.page.locator('[data-testid=rq-panel]').count() === 0)
    await B6.ctx.close()
    const A6 = await open('alice', { vp: { width: 360, height: 780 } })
    await A6.page.locator('[data-testid=ses-open-phone]').tap(); await A6.page.waitForSelector('[data-testid=ses-agenda-read]')
    log('L60 téléphone 360 : aucun débordement (déroulé)', await overflow(A6.page) <= 1, String(await overflow(A6.page)))
    log('L60 téléphone 360 : cibles de 44 px (déroulé)', (await small44(A6.page, '[data-testid=ses-drawer]')).length === 0, (await small44(A6.page, '[data-testid=ses-drawer]')).slice(0, 5).join(' | '))
    await A6.ctx.close()
    // tablette : cibles du volet des demandes et d'un toast au-dessus du tiroir (DF-L60-02, DF-L60-06)
    await wl('POST', '/requests', { session_id: sid, kind: 'raise_hand' })
    const T6 = await open('alice', { vp: { width: 820, height: 1180 } })
    await T6.page.locator('[data-testid=rq-badge]').tap(); await T6.page.waitForSelector('[data-testid=rq-desk]'); await sleep(400)
    log('L61 tablette : cibles de 44 px (volet des demandes)', (await small44(T6.page, '[data-testid=rq-desk]')).length === 0, (await small44(T6.page, '[data-testid=rq-desk]')).slice(0, 6).join(' | '))
    await T6.page.evaluate(() => document.querySelector('[data-testid=ses-open]').click()); await T6.page.waitForSelector('[data-testid=ses-drawer]'); await sleep(400)
    const top = await T6.page.evaluate(() => { const d = document.querySelector('[data-testid=ses-drawer]').getBoundingClientRect(); const x = d.left + d.width - 60, y = d.top + 120; const el = document.elementFromPoint(x, y); return !!el && !!el.closest('[data-testid=ses-drawer]') })
    log('L60 tablette : le volet des demandes ne recouvre pas le tiroir de la séance', top)
    await T6.ctx.close()
  }

  // ---- 7. L62 : Krakie sur le mur du participant (selon le volume) et « Demander… » à sa place, téléphone et tablette ----------------
  {
    const SHOTS62 = path.join(ROOT, 'journal/L62/screens'); mkdirSync(SHOTS62, { recursive: true })
    const shot62 = async (page, name) => { await sleep(600); await page.screenshot({ path: path.join(SHOTS62, name + '.png') }) }
    const geo = page => page.evaluate(() => {
      const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) } : null }
      return { fab: r('[data-testid=rq-fab]'), kk: r('[data-testid=kk-mate]'), tabs: r('.mtabs'), side: r('aside.side'), w: innerWidth, h: innerHeight }
    })
    const state = page => page.evaluate(() => document.querySelector('[data-testid=kk-mate]')?.getAttribute('data-state'))
    await wl('PUT', `/sessions/${sid}`, { focus: null, krakie: { volume: 'silent' } })
    const B = await open('bob', { vp: { width: 390, height: 844 } })
    await B.page.waitForSelector('[data-testid=kk-mate]')
    log('L62 téléphone : Krakie sur le mur du participant, état « Silencieux »', await state(B.page) === 'silent' && /Krakie participe à la séance/.test(await B.page.locator('[data-testid=kk-mate]').innerText()))
    log('L62 téléphone : aucune commande du BA chez le participant', await B.page.locator('[data-testid=kk-mate] button, [data-testid=kk-ask], [data-testid^=kk-vol-], [data-testid=wb-pending]').count() === 0)
    await wl('PUT', `/sessions/${sid}`, { krakie: { volume: 'discreet' } })
    await B.page.waitForFunction(() => document.querySelector('[data-testid=kk-mate]')?.getAttribute('data-state') === 'discreet', null, { timeout: 8000 }).then(() => log('L62 téléphone : volume « Discret » suivi en direct', true), () => log('L62 téléphone : volume « Discret » suivi en direct', false))
    await wl('POST', '/krakie/opinion', { session_id: sid })
    await sleep(1200)
    log('L62 téléphone : discret, aucune bulle chez le participant', await B.page.locator('[data-testid=kk-mate-bubbles] .bubble').count() === 0)
    await wl('PUT', `/sessions/${sid}`, { krakie: { volume: 'active' } })
    await B.page.waitForFunction(() => document.querySelector('[data-testid=kk-mate]')?.getAttribute('data-state') === 'active', null, { timeout: 8000 }).catch(() => {})
    const op = await wl('POST', '/krakie/opinion', { session_id: sid, propose: false })
    const said = op.json?.bubbles?.length ?? 0
    await B.page.waitForSelector('[data-testid=kk-mate-bubbles] .bubble', { timeout: 8000 }).then(() => log('L62 téléphone : actif, bulles de Krakie sur le mur', true), () => log('L62 téléphone : actif, bulles de Krakie sur le mur', false, `bulles émises : ${said}`))
    log('L62 téléphone : bulles sans prénom humain', !/Sophie|Karim|Léa|Tom|bob/.test(await B.page.locator('[data-testid=kk-mate-bubbles]').innerText().catch(() => '')))
    log('L62 téléphone : aucun débordement (Krakie au mur)', await overflow(B.page) <= 1, String(await overflow(B.page)))
    await B.page.locator('[data-testid=kk-mate]').scrollIntoViewIfNeeded(); await B.page.evaluate(() => scrollBy(0, -120))
    const g = await geo(B.page)
    const apart = (a, b) => !a || !b || a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t
    log('L62 téléphone : « Demander… » au-dessus de la barre d\'onglets, toujours à gauche', !!g.fab && !!g.tabs && g.fab.b <= g.tabs.t && g.fab.r < g.w / 2 + 40, JSON.stringify(g))
    await shot62(B.page, 'e-20-mobile-krakie-actif-clair')
    await B.page.evaluate(() => document.documentElement.classList.add('kb-open')); await sleep(100)
    log('L62 téléphone : clavier virtuel ouvert, « Demander… » s\'efface', await B.page.locator('[data-testid=rq-fab]').isHidden())
    await B.page.evaluate(() => document.documentElement.classList.remove('kb-open'))
    log('L62 téléphone : aucune violation de CSP', await csp(B.page) === 0)
    await B.ctx.close()
    // sombre, téléphone : état actif
    const BD = await open('bob', { vp: { width: 390, height: 844 }, scheme: 'dark' })
    await BD.page.waitForSelector('[data-testid=kk-mate][data-state=active]'); await BD.page.locator('[data-testid=kk-mate]').scrollIntoViewIfNeeded(); await BD.page.evaluate(() => scrollBy(0, -120))
    await shot62(BD.page, 'e-21-mobile-krakie-actif-sombre'); await BD.ctx.close()
    // tablette, bob : bouton à droite de la zone de contenu, hors du menu de l'application ; Krakie au mur
    const TB = await open('bob', { vp: { width: 820, height: 1180 } })
    await TB.page.waitForSelector('[data-testid=kk-mate]')
    const gt = await geo(TB.page)
    log('L62 tablette : « Demander… » en bas à droite, hors de la barre latérale', !!gt.fab && gt.fab.l > gt.w / 2 && apart(gt.fab, gt.side) && gt.fab.b <= gt.h, JSON.stringify(gt))
    log('L62 tablette : « Demander… » ne recouvre pas Krakie', apart(gt.fab, gt.kk), JSON.stringify(gt))
    log('L62 tablette : aucun débordement', await overflow(TB.page) <= 1, String(await overflow(TB.page)))
    await shot62(TB.page, 'e-30-tablette-participant-krakie-demander-clair')
    await TB.page.locator('[data-testid=rq-fab]').tap(); await TB.page.waitForSelector('[data-testid=rq-panel]'); await sleep(300)
    const pn = await TB.page.locator('[data-testid=rq-panel]').boundingBox()
    log('L62 tablette : panneau au-dessus du bouton, à droite', pn && pn.x + pn.width >= gt.fab.r - 2 && pn.y + pn.height <= gt.fab.t + 2, JSON.stringify(pn))
    await shot62(TB.page, 'e-31-tablette-panneau-demander-clair')
    await TB.ctx.close()
    // pause : Krakie se tait chez le participant
    await wl('POST', `/sessions/${sid}/pause`, { message: '' })
    const BP = await open('bob', { vp: { width: 390, height: 844 } })
    await BP.page.waitForSelector('[data-testid=kk-mate]')
    log('L62 téléphone : séance en pause, Krakie « En pause », sans bulle', await state(BP.page) === 'paused' && await BP.page.locator('[data-testid=kk-mate-bubbles] .bubble').count() === 0)
    await BP.ctx.close()
    await wl('POST', `/sessions/${sid}/resume`)
  }

  log('aucune erreur de page ni de console', errs.length === 0, errs.slice(0, 4).join(' | '))
} finally {
  await browser.close(); await srv.stop()
}
console.log(ko ? `${ko} KO` : 'TOUT OK')
process.exit(ko ? 1 : 0)
