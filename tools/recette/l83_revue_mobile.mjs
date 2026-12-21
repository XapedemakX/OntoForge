// L83 (revue mobile) : audit au doigt et au clavier du composant <qgi-view> sur sa page de démonstration.
// Mesure, par appareil (téléphone 390, petit téléphone 360, tablette 768, paysage 844×390, refusion 320 et 640 = zoom 400 % / 200 %),
// par thème (clair, sombre) et par langue : débordement horizontal, cibles < 44 px, champs < 16 px (zoom automatique iOS),
// contrastes < 4,5:1 (texte normal) ou < 3:1 (grand texte), contrôles sans nom accessible, ordre de tabulation et focus visible,
// annonces aria-live, défilement imbriqué du tableau, liste de suggestions sous un clavier virtuel simulé (hauteur réduite),
// états de chargement et d'erreur (réponses de la démo retardées ou refusées). Écrit un résumé JSON et des captures dans
// journal/L83/screens-revue/. Ne vérifie pas un comportement attendu : c'est un relevé (sortie 0), lu par la revue.
// Usage : cd qgi && npm ci && npm run build && cd .. && QGI_DEMO_PORT=5297 node tools/recette/l83_revue_mobile.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
let chromium
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/home/claude/.npm-global/lib/node_modules/playwright']) {
  try { ({ chromium } = require(p)); break } catch { /* suivant */ }
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const UI = path.join(ROOT, 'qgi/packages/ui')
const SHOTS = path.join(ROOT, 'journal/L83/screens-revue'); mkdirSync(SHOTS, { recursive: true })
if (!existsSync(path.join(UI, 'dist/qgi-view.js'))) { console.error('build manquant : cd qgi && npm run build'); process.exit(2) }
const PORT = process.env.QGI_DEMO_PORT || 5297
const BASE = `http://127.0.0.1:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const server = spawn(process.execPath, [path.join(UI, 'scripts/serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(PORT) }, stdio: 'ignore' })
process.on('exit', () => server.kill())
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/demo/')).ok) break } catch { /* attente */ } await sleep(200) }

const browser = await chromium.launch()
const report = { console: [], csp: [], runs: {} }
// captures seulement pour les appareils cités par la revue (le relevé couvre tous les appareils)
const KEEP = /^(telephone360|telephone390|paysage844-fr-light-3|reflow320-fr-light-6)/
const shot = (page, name, full = true) => !KEEP.test(name) ? null : page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full })

async function open(qs, { viewport, dark = false, reduced = false, touch = true } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light', reducedMotion: reduced ? 'reduce' : 'no-preference', hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    window.__csp = []; window.__live = []
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`))
  })
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.console.push(`${qs} ${m.type()} ${m.text()}`) })
  page.on('pageerror', (e) => report.console.push(`${qs} pageerror ${e.message}`))
  await page.goto(`${BASE}/demo/${qs}`)
  return { ctx, page, v: page.locator('qgi-view') }
}
const ready = (page) => page.waitForFunction(() => window.__qgiEvents?.some((e) => e.type === 'qgi-ready'))

/** Observe le texte des régions aria-live / role=status|alert du Shadow DOM. */
async function watchLive(page) {
  await page.evaluate(() => {
    const root = document.querySelector('qgi-view').shadowRoot
    const seen = (n) => { const el = n.nodeType === 1 ? n : n.parentElement; const live = el?.closest('[aria-live],[role=status],[role=alert]'); if (live) { const s = live.textContent.trim(); if (s && window.__live.at(-1) !== s) window.__live.push(s) } }
    new MutationObserver((ms) => ms.forEach((m) => { seen(m.target); m.addedNodes.forEach(seen) })).observe(root, { subtree: true, childList: true, characterData: true })
  })
}

/** Relevé dans le Shadow DOM : débordements, cibles, polices des champs, contrastes, noms accessibles. */
function audit() {
  const host = document.querySelector('qgi-view')
  const root = host.shadowRoot
  const hr = host.getBoundingClientRect()
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[hidden]') }
  const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  const inScroller = (el) => !!el.closest('.qgi-table-wrap,.qgi-code,.qgi-sugg,.qgi-checklist')
  const out = { pageOverflow: document.documentElement.scrollWidth - innerWidth, wide: [], smallTargets: [], smallFonts: [], lowContrast: [], unnamed: [], nestedScroll: [] }
  for (const el of root.querySelectorAll('*')) {
    if (!vis(el) || inScroller(el)) continue
    const r = el.getBoundingClientRect()
    if (r.right > hr.right + 1 || r.left < hr.left - 1) out.wide.push(`${el.tagName.toLowerCase()}.${el.className?.baseVal ?? el.className} ${Math.round(r.width)}px`)
  }
  const inter = root.querySelectorAll('button,select,input,textarea,summary,[role=option],[role=tab],[tabindex="0"]')
  for (const el of inter) {
    if (!vis(el)) continue
    const target = el.matches('input[type=checkbox]') ? el.closest('label') ?? el : el
    const r = target.getBoundingClientRect()
    if (r.height < 43.5 || (r.width < 43.5 && !el.matches('input,select,textarea'))) out.smallTargets.push(`${el.tagName.toLowerCase()} « ${name(el) || el.className} » ${Math.round(r.width)}×${Math.round(r.height)}`)
    if (el.matches('input:not([type=checkbox]):not([type=range]),select,textarea')) { const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 16) out.smallFonts.push(`${el.tagName.toLowerCase()} « ${name(el) || el.getAttribute('placeholder') || el.className} » ${fs}px${el.readOnly ? ' (lecture seule)' : ''}`) }
    if (el.matches('button,[role=tab],summary') && !name(el) && !el.getAttribute('aria-labelledby')) out.unnamed.push(el.outerHTML.slice(0, 80))
  }
  for (const el of root.querySelectorAll('.qgi-table-wrap,.qgi-sugg,.qgi-checklist')) if (vis(el) && el.scrollHeight > el.clientHeight + 1) out.nestedScroll.push(`${el.className} ${el.clientHeight}/${el.scrollHeight}px`)
  // contrastes
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1] }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const mix = (fg, bg, a) => [0, 1, 2].map((i) => fg[i] * a + bg[i] * (1 - a))
  const bgOf = (el) => {
    const stack = []
    for (let n = el; n; n = n.parentElement ?? n.getRootNode()?.host) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break } }
    let bg = [255, 255, 255]
    if (!stack.length || stack.at(-1)[3] < 1) bg = matchMedia('(prefers-color-scheme: dark)').matches ? [11, 16, 22] : [255, 255, 255]
    for (const c of stack.reverse()) bg = mix(c, bg, c[3])
    return bg
  }
  const opac = (el) => { let o = 1; for (let n = el; n && n !== host; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o }
  const seen = new Set()
  for (const el of root.querySelectorAll('*')) {
    if (!vis(el) || el.closest(':disabled') || el.matches(':disabled')) continue
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!own) continue
    const cs = getComputedStyle(el)
    const fg = parse(cs.color); if (!fg) continue
    const bg = bgOf(el)
    const f = mix(fg, bg, fg[3] * opac(el))
    const L1 = lum(f), L2 = lum(bg)
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5
    if (ratio < need) { const k = `${el.className} ${ratio.toFixed(2)}`; if (!seen.has(k)) { seen.add(k); out.lowContrast.push(`${el.tagName.toLowerCase()}.${el.className} « ${el.textContent.trim().slice(0, 24)} » ${ratio.toFixed(2)}:1 (${need})`) } }
  }
  out.wide = [...new Set(out.wide)].slice(0, 12)
  out.smallTargets = [...new Set(out.smallTargets)]
  out.smallFonts = [...new Set(out.smallFonts)]
  return out
}

/** Tabulation : séquence des éléments atteints et présence d'un indicateur de focus. */
async function tabOrder(page, n = 40) {
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0) })
  await page.locator('#scenario').focus()
  const seq = []
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab')
    const s = await page.evaluate(() => {
      let a = document.activeElement
      if (a?.tagName !== 'QGI-VIEW') return a ? `[page] ${a.tagName.toLowerCase()}#${a.id}` : null
      a = a.shadowRoot.activeElement
      if (!a) return null
      const cs = getComputedStyle(a)
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'
      const r = a.getBoundingClientRect()
      const lbl = (a.getAttribute('aria-label') || a.textContent || a.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 30)
      return `${a.tagName.toLowerCase()}${a.getAttribute('role') ? '[' + a.getAttribute('role') + ']' : ''} « ${lbl} »${ring ? '' : ' SANS FOCUS VISIBLE'}${r.bottom < 0 || r.top > innerHeight ? ' (hors écran)' : ''}`
    })
    seq.push(s)
    if (s?.startsWith('[page] ') && i > 2) break
  }
  return seq
}

const DEVICES = {
  telephone390: { width: 390, height: 844 },
  telephone360: { width: 360, height: 780 },
  tablette768: { width: 768, height: 1024 },
  paysage844: { width: 844, height: 390 },
  reflow320: { width: 320, height: 640 },
  zoom200: { width: 640, height: 450 },
}

async function scenarioSearch(key, viewport, { lang = 'fr', dark = false } = {}) {
  const scheme = dark ? 'dark' : 'light'
  const { ctx, page, v } = await open(`?lang=${lang}&scheme=${scheme}`, { viewport, dark })
  await ready(page); await watchLive(page)
  const r = { }
  r.initial = await page.evaluate(audit)
  await shot(page, `${key}-${lang}-${scheme}-1-accueil`)
  const input = v.locator('[data-testid=qgi-search-input]')
  await input.tap()
  await page.keyboard.type(lang === 'fr' ? 'modè' : 'vehic', { delay: 30 })
  await v.locator('[data-testid=qgi-suggestions] li').first().waitFor()
  // clavier virtuel simulé : on réduit la hauteur utile à ~55 % et on regarde où tombe la liste
  const kb = await page.evaluate(() => {
    const root = document.querySelector('qgi-view').shadowRoot
    const inp = root.querySelector('[data-testid=qgi-search-input]').getBoundingClientRect()
    const ul = root.querySelector('[data-testid=qgi-suggestions]').getBoundingClientRect()
    return { inputTop: Math.round(inp.top), listTop: Math.round(ul.top), listBottom: Math.round(ul.bottom), keyboardTop: Math.round(innerHeight * 0.55), opts: root.querySelectorAll('[role=option]').length }
  })
  r.keyboard = kb
  r.suggestions = await page.evaluate(audit)
  await shot(page, `${key}-${lang}-${scheme}-2-suggestions`, false)
  await page.locator('[data-testid=qgi-suggestions] li').first().tap()
  const text = lang === 'fr' ? 'quels modèles sont fabriqués par renault' : 'vehicle model made by renault or toyota'
  await input.fill(text)
  await v.locator('[data-testid=qgi-table] tbody tr').first().waitFor({ timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(400)
  r.results = await page.evaluate(audit)
  r.table = await page.evaluate(() => { const w = document.querySelector('qgi-view').shadowRoot.querySelector('.qgi-table-wrap'); return w ? { clientW: w.clientWidth, scrollW: w.scrollWidth, clientH: w.clientHeight, scrollH: w.scrollHeight } : null })
  r.positions = await page.evaluate(() => {
    const root = document.querySelector('qgi-view').shadowRoot
    const y = (s) => Math.round(root.querySelector(s)?.getBoundingClientRect().top + scrollY)
    return { input: y('[data-testid=qgi-search-input]'), run: y('[data-testid=qgi-run]'), reading: y('[data-testid=qgi-reading]'), table: y('[data-testid=qgi-table]'), viewportH: innerHeight }
  })
  await shot(page, `${key}-${lang}-${scheme}-3-resultats`)
  r.live = await page.evaluate(() => window.__live.slice(0, 20))
  r.csp = await page.evaluate(() => window.__csp)
  await ctx.close()
  return r
}

async function scenarioGuided(key, viewport, { lang = 'fr', dark = false } = {}) {
  const scheme = dark ? 'dark' : 'light'
  const { ctx, page, v } = await open(`?lang=${lang}&scheme=${scheme}`, { viewport, dark })
  await ready(page); await watchLive(page)
  const r = {}
  await v.locator('[data-testid=qgi-tab-guided]').tap()
  r.picker = await page.evaluate(audit)
  await shot(page, `${key}-${lang}-${scheme}-4-guidee-classes`)
  await v.locator('[data-testid=qgi-classes] button', { hasText: lang === 'fr' ? 'Modèle de véhicule' : 'Vehicle model' }).tap()
  await v.locator('[data-testid=qgi-add-and]').tap()
  r.addPanel = await page.evaluate(audit)
  await shot(page, `${key}-${lang}-${scheme}-5-guidee-menu`)
  await v.locator('[data-testid=qgi-addpanel] button', { hasText: lang === 'fr' ? 'année modèle' : 'model year' }).tap()
  await v.locator('[data-testid=qgi-filter] input').first().fill('2022')
  await v.locator('[data-testid=qgi-add-or]').tap()
  await v.locator('[data-testid=qgi-addpanel] button', { hasText: lang === 'fr' ? 'fabriqué par' : 'made by' }).first().tap()
  await v.locator('[data-testid=qgi-add-and-inner]').tap()
  await v.locator('[data-testid=qgi-addpanel] button', { hasText: lang === 'fr' ? 'nom de marque' : 'brand name' }).tap()
  await v.locator('[data-testid=qgi-related] [data-testid=qgi-filter-value]').fill('Renault')
  await v.locator('[data-testid=qgi-group-next]').first().tap().catch(() => {})
  const toggle = v.locator('[data-testid=qgi-cols-toggle]')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.tap()
  r.built = await page.evaluate(audit)
  r.depth = await page.evaluate(() => { const root = document.querySelector('qgi-view').shadowRoot; const f = [...root.querySelectorAll('[data-testid=qgi-related] [data-testid=qgi-filter]')].at(-1); return f ? Math.round(f.getBoundingClientRect().width) : null })
  await shot(page, `${key}-${lang}-${scheme}-6-guidee-groupes`)
  await v.locator('[data-testid=qgi-guided-run]').tap()
  await page.waitForTimeout(400)
  r.live = await page.evaluate(() => window.__live.slice(0, 30))
  if (key === 'telephone390' && !dark) r.tab = await tabOrder(page, 60)
  await ctx.close()
  return r
}

async function scenarioMisc(key, viewport) {
  const r = {}
  // individus ambigus
  {
    const { ctx, page, v } = await open('?lang=en&scheme=light&scenario=ambiguous', { viewport })
    await ready(page)
    await v.locator('[data-testid=qgi-search-input]').fill('vehicle model made by renault')
    await v.locator('[data-testid=qgi-choices]').waitFor({ timeout: 8000 }).catch(() => {})
    r.ambiguous = await page.evaluate(audit)
    await v.locator('[data-testid=qgi-choices]').scrollIntoViewIfNeeded().catch(() => {})
    await shot(page, `${key}-en-light-7-ambigus`)
    await ctx.close()
  }
  // requêtes prédéfinies
  {
    const { ctx, page, v } = await open('?lang=fr&scheme=light', { viewport })
    await ready(page)
    await v.locator('[data-testid=qgi-predefined] summary').tap()
    const pq = v.locator('[data-testid=qgi-pq]')
    for (let i = 0; i < await pq.count(); i++) { if ((await pq.nth(i).textContent()).includes('Modèles')) { await pq.nth(i).tap(); break } }
    await page.waitForTimeout(300)
    r.predefined = await page.evaluate(audit)
    await shot(page, `${key}-fr-clair-8-predefinies`)
    await ctx.close()
  }
  // SPARQL libre
  {
    const { ctx, page, v } = await open('?lang=fr&scheme=light', { viewport })
    await ready(page)
    await v.locator('[data-testid=qgi-tab-free]').tap()
    r.free = await page.evaluate(audit)
    await shot(page, `${key}-fr-clair-9-sparql`)
    await ctx.close()
  }
  return r
}

async function scenarioStates(viewport) {
  const r = {}
  // chargement lent puis vocabulaire en échec : adaptateur de démonstration remplacé, configuration reposée
  const swap = (page, mode) => page.evaluate(async (mode) => {
    const m = await import('/qgi-view.js')
    const vocab = await (await fetch('./data/vocabulary.json')).json()
    const wait = (ms) => new Promise((res) => setTimeout(res, ms))
    const load = mode === 'slow' ? async () => { await wait(4000); return vocab } : mode === 'fail' ? async () => { await wait(200); throw new Error('down') } : async () => vocab
    const cols = ['modele', 'marque', 'annee', 'carburant', 'immatriculation', 'commentaire']
    const run = mode === 'wide' ? async () => ({ columns: cols, rows: Array.from({ length: 40 }, (_, i) => Object.fromEntries(cols.map((c) => [c, { type: c === 'modele' ? 'uri' : 'literal', value: c === 'modele' ? `https://w3id.org/ontoforge/automaint#model_${i}_avec_un_nom_long` : c === 'commentaire' ? 'Révision complète effectuée, plaquettes de frein changées, prochaine visite dans un an' : `${c} ${i}` }]))), truncated: false, total: 40, elapsed_ms: 9 })
      : async () => { await wait(1500); throw Object.assign(new Error('x'), { code: 'unreachable' }) }
    m.registerAdapters('demo', { vocabulary: { load }, executor: { kind: 'sparql', run } })
    const el = document.querySelector('qgi-view'); const c = { ...el.config, providers: { vocabulary: 'demo', executor: 'demo' } }; delete c.predefined_queries; el.config = c
  }, mode)
  {
    const { ctx, page } = await open('?lang=fr&scheme=light', { viewport })
    await ready(page); await swap(page, 'slow'); await page.waitForTimeout(500)
    r.loading = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.textContent.trim())
    await page.locator('qgi-view').scrollIntoViewIfNeeded()
    await shot(page, 'telephone390-fr-clair-10-chargement', false)
    await swap(page, 'fail'); await page.waitForTimeout(800)
    r.fatal = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.textContent.trim())
    await shot(page, 'telephone390-fr-clair-11-erreur-vocabulaire', false)
    await ctx.close()
  }
  {
    const { ctx, page, v } = await open('?lang=fr&scheme=light', { viewport })
    await ready(page); await swap(page, 'wide'); await page.waitForTimeout(500)
    await v.locator('[data-testid=qgi-live]').uncheck().catch(() => {})
    await v.locator('[data-testid=qgi-search-input]').fill('modèles fabriqués par Renault')
    await v.locator('[data-testid=qgi-run]').tap()
    await v.locator('[data-testid=qgi-table] tbody tr').first().waitFor()
    r.wideTable = await page.evaluate(() => { const w = document.querySelector('qgi-view').shadowRoot.querySelector('.qgi-table-wrap'); const td = w.querySelector('tbody td'); return { clientW: w.clientWidth, scrollW: w.scrollWidth, clientH: w.clientHeight, scrollH: w.scrollHeight, firstCell: Math.round(td.getBoundingClientRect().width), rowH: Math.round(w.querySelector('tbody tr').getBoundingClientRect().height), pageOverflow: document.documentElement.scrollWidth - innerWidth } })
    await v.locator('.qgi-table-wrap').scrollIntoViewIfNeeded()
    await shot(page, 'telephone390-fr-clair-14-tableau-large', false)
    await ctx.close()
  }
  {
    // exécuteur en échec : on remplace l'adaptateur de démonstration par un exécuteur qui lève une erreur d'accès
    const { ctx, page, v } = await open('?lang=fr&scheme=light', { viewport })
    await ready(page); await watchLive(page)
    await swap(page, 'error')
    await page.waitForTimeout(600)
    await v.locator('[data-testid=qgi-live]').uncheck().catch(() => {})
    await v.locator('[data-testid=qgi-search-input]').fill('modèles fabriqués par Renault')
    await v.locator('[data-testid=qgi-run]').tap()
    await page.waitForTimeout(300)
    await shot(page, 'telephone390-fr-clair-12-execution-en-cours')
    r.busyText = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.querySelector('.qgi-status')?.textContent)
    await page.waitForTimeout(1800)
    r.runError = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.querySelector('[data-testid=qgi-run-error]')?.textContent ?? null)
    await shot(page, 'telephone390-fr-clair-13-erreur-execution')
    r.live = await page.evaluate(() => window.__live)
    await ctx.close()
  }
  {
    const { ctx, page } = await open('?lang=fr&scheme=light', { viewport, reduced: true })
    await ready(page)
    r.reducedMotion = await page.evaluate(() => getComputedStyle(document.querySelector('qgi-view').shadowRoot.querySelector('.qgi-fold > summary > .qgi-icon')).transitionDuration)
    await ctx.close()
  }
  return r
}

for (const [key, vp] of Object.entries(DEVICES)) {
  if (process.env.ONLY_STATES) break
  console.log('…', key)
  report.runs[key] = { search: await scenarioSearch(key, vp), guided: await scenarioGuided(key, vp) }
  if (['telephone390', 'telephone360'].includes(key)) {
    report.runs[key].searchDark = await scenarioSearch(key, vp, { dark: true })
    report.runs[key].guidedDark = await scenarioGuided(key, vp, { dark: true })
    report.runs[key].searchEn = await scenarioSearch(key, vp, { lang: 'en' })
    Object.assign(report.runs[key], await scenarioMisc(key, vp))
  }
}
report.states = await scenarioStates(DEVICES.telephone390)
writeFileSync(path.join(SHOTS, process.env.ONLY_STATES ? 'releve-etats.json' : 'releve.json'), JSON.stringify(report, null, 2))
console.log('relevé : journal/L83/screens-revue/releve.json ; console', report.console.length)
await browser.close()
server.kill()
