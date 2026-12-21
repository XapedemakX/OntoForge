// L84 : recette des compléments et des corrections des revues de <qgi-view> sur la page de démonstration autonome.
// Contrôles (assertions, code de sortie 1 au premier écart) :
// - revue mobile : rien ne dépasse le composant à 320 et 360 px avec une recherche guidée chargée (groupe, condition liée) ;
//   tableau large en cartes sous 640 px, bascule « Tableau » avec défilement horizontal confiné et sans défilement vertical
//   imbriqué ; focus jamais sur <body> après une action de la recherche guidée (au clavier) ; individus homonymes distingués par
//   l'IRI abrégée et choix annoncé ; bordure des champs à 3:1 ; éditeur SPARQL à 16 px sur téléphone et SPARQL produit en <pre> ;
//   réglages repliés ; barre d'exécution collante ; onglets courts ; « Réessayer » après un échec du vocabulaire ; bouton
//   d'exécution d'une requête prédéfinie nommé ;
// - variantes de bundle (D-L84-01) : complet, léger (?bundle=lite) et découpé (?bundle=split) chargent, exécutent du SPARQL libre ;
// - sécurité (SEC-L83-01) : une configuration qui porte encore `endpoint_policy` est refusée avec son chemin ;
// - partout : aucune erreur console, aucune violation de CSP, aucune requête externe.
// Captures : journal/L84/screens/. Usage : cd qgi && npm ci && npm run build && cd .. && QGI_DEMO_PORT=5184 node tools/recette/l84_qgi_view.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
let chromium
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/home/claude/.npm-global/lib/node_modules/playwright']) {
  try { ({ chromium } = require(p)); break } catch { /* suivant */ }
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const UI = path.join(ROOT, 'qgi/packages/ui')
const SHOTS = path.join(ROOT, 'journal/L84/screens'); mkdirSync(SHOTS, { recursive: true })
if (!existsSync(path.join(UI, 'dist/qgi-view.js'))) { console.error('build manquant : cd qgi && npm run build'); process.exit(2) }
const PORT = process.env.QGI_DEMO_PORT || 5184
const BASE = `http://127.0.0.1:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const server = spawn(process.execPath, [path.join(UI, 'scripts/serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(PORT) }, stdio: 'ignore' })
process.on('exit', () => server.kill())
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/demo/')).ok) break } catch { /* attente */ } await sleep(200) }

const out = []
const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + String(d).replace(/\s+/g, ' ').slice(0, 200) : '')) }
const browser = await chromium.launch()
const consoleErrors = []
const external = []
const csp = []

async function open(qs, { viewport = { width: 1280, height: 900 }, touch = false, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`))
  })
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${qs} ${m.type()} ${m.text()}`) })
  page.on('pageerror', (e) => consoleErrors.push(`${qs} pageerror ${e.message}`))
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url()) })
  await page.goto(`${BASE}/demo/${qs}`)
  const close = async () => { csp.push(...(await page.evaluate(() => window.__csp))); await ctx.close() }
  return { ctx, page, v: page.locator('qgi-view'), close }
}
const ready = (page) => page.waitForFunction(() => window.__qgiEvents?.some((e) => e.type === 'qgi-ready'), null, { timeout: 15000 })
const shot = (page, name, full = true) => page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full })

/** Éléments visibles du Shadow DOM qui dépassent la boîte du composant (hors zones à défilement voulues). */
const overflow = () => {
  const host = document.querySelector('qgi-view')
  const hr = host.getBoundingClientRect()
  const bad = []
  for (const el of host.shadowRoot.querySelectorAll('*')) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || el.closest('[hidden]') || el.closest('.qgi-table-wrap,.qgi-code,.qgi-sugg,.qgi-graph-wrap,.cm-editor')) continue
    if (r.right > hr.right + 1 || r.left < hr.left - 1) bad.push(`${el.tagName.toLowerCase()}.${el.className?.baseVal ?? el.className} ${Math.round(r.left - hr.left)}..${Math.round(r.right - hr.left)}/${Math.round(hr.width)}`)
  }
  return { bad: [...new Set(bad)].slice(0, 6), page: document.documentElement.scrollWidth - innerWidth }
}
/** Élément actif : null si le focus est retombé hors du composant (sur <body>). */
const active = () => {
  const a = document.activeElement
  if (a?.tagName !== 'QGI-VIEW') return null
  const s = a.shadowRoot.activeElement
  return s ? `${s.tagName.toLowerCase()} « ${(s.getAttribute('aria-label') || s.textContent || '').trim().slice(0, 30)} »` : null
}

// ------------------------------------------------------------------ recherche guidée chargée à 320 et 360 px (B1)
async function buildGuided(v, page, tap) {
  const act = (l) => (tap ? l.tap() : l.click())
  await act(v.locator('[data-testid=qgi-tab-guided]'))
  await act(v.locator('[data-testid=qgi-classes] button', { hasText: 'Modèle de véhicule' }))
  await act(v.locator('[data-testid=qgi-add-and]'))
  await act(v.locator('[data-testid=qgi-addpanel] button', { hasText: 'année modèle' }))
  await v.locator('[data-testid=qgi-filter] input').first().fill('2022')
  await act(v.locator('[data-testid=qgi-add-or]'))
  await act(v.locator('[data-testid=qgi-addpanel] button', { hasText: 'fabriqué par' }).first())
  await act(v.locator('[data-testid=qgi-add-and-inner]'))
  await act(v.locator('[data-testid=qgi-addpanel] button', { hasText: 'nom de marque' }))
  await v.locator('[data-testid=qgi-related] [data-testid=qgi-filter-value]').fill('Renault')
  await act(v.locator('[data-testid=qgi-group-next]').first())
  await page.waitForTimeout(200)
}
for (const width of [320, 360]) {
  const { page, v, close } = await open('?lang=fr&scheme=light', { viewport: { width, height: 760 }, touch: true })
  await ready(page)
  await buildGuided(v, page, true)
  const o = await page.evaluate(overflow)
  ok(`B1 ${width} px : rien ne dépasse le composant (recherche guidée avec groupe et condition liée)`, o.bad.length === 0 && o.page <= 0, JSON.stringify(o))
  ok(`B1 ${width} px : groupe créé, condition liée visible`, await v.locator('[data-testid=qgi-group] [data-testid=qgi-related]').count() === 1)
  const sticky = await page.evaluate(() => getComputedStyle(document.querySelector('qgi-view').shadowRoot.querySelector('.qgi-guided > .qgi-actions')).position)
  ok(`I7 ${width} px : barre d'exécution collante en mode guidé`, sticky === 'sticky', sticky)
  const tabs = await page.evaluate(() => [...document.querySelector('qgi-view').shadowRoot.querySelectorAll('[role=tab]')].map((b) => ({ h: Math.round(b.getBoundingClientRect().height), name: b.getAttribute('aria-label'), shown: b.innerText.trim() })))
  ok(`C1 ${width} px : onglets sur une ligne, libellés courts, nom complet en aria-label`, tabs.every((x) => x.h <= 56) && tabs[0].shown === 'Libre' && tabs[0].name === 'Recherche libre', JSON.stringify(tabs))
  await shot(page, `l84-${width}-guidee-groupes`)
  await close()
}

// ------------------------------------------------------------------ focus jamais perdu au clavier (I2)
{
  const { page, v, close } = await open('?lang=fr&scheme=light')
  await ready(page)
  await v.locator('[data-testid=qgi-tab-guided]').click()
  const steps = []
  const press = async (loc, name) => { await loc.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(120); steps.push([name, await page.evaluate(active)]) }
  await press(v.locator('[data-testid=qgi-classes] button', { hasText: 'Modèle de véhicule' }), 'choix de la classe')
  await press(v.locator('[data-testid=qgi-add-and]'), 'ouvrir le menu')
  await press(v.locator('[data-testid=qgi-addpanel] button', { hasText: 'année modèle' }), 'ajout d’un critère')
  const afterAdd = steps.at(-1)[1] ?? ''
  await press(v.locator('[data-testid=qgi-add-or]'), 'ouvrir le menu OU')
  await press(v.locator('[data-testid=qgi-addpanel] button', { hasText: 'fabriqué par' }).first(), 'ajout d’une condition liée')
  await press(v.locator('[data-testid=qgi-group-next]').first(), 'grouper avec le suivant')
  await press(v.locator('[data-testid=qgi-ungroup]').first(), 'dégrouper')
  await press(v.locator('[data-testid=qgi-remove]').last(), 'retrait')
  await press(v.locator('[data-testid=qgi-remove]').first(), 'retrait du dernier critère')
  await press(v.locator('[data-testid=qgi-add-and]'), 'ouvrir le menu (vide)')
  await v.locator('[data-testid=qgi-addpanel]').press('Escape'); await page.waitForTimeout(120); steps.push(['fermer le menu (Échap)', await page.evaluate(active)])
  await press(v.locator('[data-testid=qgi-guided] .qgi-actions .qgi-ghost'), 'recommencer')
  const lost = steps.filter(([, a]) => !a)
  ok('I2 : focus jamais sur <body> après une action de la recherche guidée', lost.length === 0, JSON.stringify(steps))
  ok('I2 : après ajout, focus sur le premier champ du nouveau critère', /^(select|input)/.test(afterAdd), afterAdd)
  await close()
}

// ------------------------------------------------------------------ tableau large en cartes, bascule tableau (B2)
const swapWide = (page) => page.evaluate(async () => {
  const m = await import('/qgi-view.js')
  const vocab = await (await fetch('./data/vocabulary.json')).json()
  const cols = ['modele', 'marque', 'annee', 'carburant', 'immatriculation', 'commentaire\u200F\u202E']
  const run = async () => ({ columns: cols, rows: Array.from({ length: 120 }, (_, i) => Object.fromEntries(cols.map((c) => [c, { type: c === 'modele' ? 'uri' : 'literal', value: c === 'modele' ? `https://w3id.org/ontoforge/automaint#model_${i}_avec_un_nom_long` : c.startsWith('commentaire') ? 'Révision complète effectuée, plaquettes de frein changées, prochaine visite dans un an' : `${c} ${i}` }]))), truncated: false, total: 120, elapsed_ms: 9 })
  m.registerAdapters('wide', { vocabulary: { load: async () => vocab }, executor: { kind: 'sparql', run } })
  const el = document.querySelector('qgi-view'); const c = { ...el.config, providers: { vocabulary: 'wide', executor: 'wide' }, live: { enabled: false } }
  delete c.predefined_queries; delete c.endpoints; delete c.default_endpoint; el.config = c
})
{
  const { page, v, close } = await open('?lang=fr&scheme=light', { viewport: { width: 390, height: 844 }, touch: true })
  await ready(page); await swapWide(page); await page.waitForTimeout(400)
  await v.locator('[data-testid=qgi-search-input]').fill('modèles fabriqués par Renault')
  await v.locator('[data-testid=qgi-run]').tap()
  await v.locator('[data-testid=qgi-cards] .qgi-card').first().waitFor()
  const cards = await page.evaluate(() => { const r = document.querySelector('qgi-view').shadowRoot; return { n: r.querySelectorAll('.qgi-card').length, table: r.querySelectorAll('[data-testid=qgi-table]').length, dt: [...r.querySelectorAll('.qgi-card dt')].slice(0, 6).map((x) => x.textContent) } })
  ok('B2 390 px : résultats en cartes (50 d’abord), pas de tableau', cards.n === 50 && cards.table === 0, JSON.stringify(cards))
  ok('SEC-L83-04/05 : en-tête nettoyé (aucune marque bidirectionnelle)', cards.dt.every((x) => !/[\u200e\u200f\u202a-\u202e]/.test(x)), JSON.stringify(cards.dt))
  const o = await page.evaluate(overflow)
  ok('B2 390 px : rien ne dépasse le composant en cartes', o.bad.length === 0 && o.page <= 0, JSON.stringify(o))
  await v.locator('[data-testid=qgi-cards-more]').tap()
  ok('B2 : « Afficher plus » ajoute des cartes', await v.locator('.qgi-card').count() === 100)
  ok('I6 390 px : la ligne d’état des résultats est sous la lecture de la phrase', await v.locator('[data-testid=qgi-res-jump]').isVisible())
  await v.locator('.qgi-cards').scrollIntoViewIfNeeded()
  await shot(page, 'l84-390-resultats-cartes', false)
  await v.locator('[data-testid=qgi-res-layout]').tap()
  const tw = await page.evaluate(() => { const w = document.querySelector('qgi-view').shadowRoot.querySelector('.qgi-table-wrap'); return { cw: w.clientWidth, sw: w.scrollWidth, ch: w.clientHeight, sh: w.scrollHeight } })
  ok('B2 390 px : bascule « Tableau » : défilement horizontal confiné, pas de défilement vertical imbriqué', tw.sw > tw.cw && tw.sh <= tw.ch + 1, JSON.stringify(tw))
  const o2 = await page.evaluate(overflow)
  ok('B2 390 px : en tableau, la page ne déborde pas', o2.page <= 0, JSON.stringify(o2))
  await v.locator('.qgi-table-wrap').scrollIntoViewIfNeeded()
  await shot(page, 'l84-390-resultats-tableau', false)
  await close()
}
{
  const { page, v, close } = await open('?lang=fr&scheme=light', { viewport: { width: 1280, height: 900 } })
  await ready(page); await swapWide(page); await page.waitForTimeout(400)
  await v.locator('[data-testid=qgi-search-input]').fill('modèles fabriqués par Renault')
  await v.locator('[data-testid=qgi-run]').click()
  await v.locator('[data-testid=qgi-table] tbody tr').first().waitFor()
  const w = await page.evaluate(() => { const r = document.querySelector('qgi-view').shadowRoot; const th = r.querySelector('.qgi-table th'); return { cards: r.querySelectorAll('[data-testid=qgi-cards]').length, minTh: Math.round(th.getBoundingClientRect().width) } })
  ok('B2 ordinateur : tableau (pas de cartes), colonnes d’au moins 8 rem', w.cards === 0 && w.minTh >= 127, JSON.stringify(w))
  await close()
}

// ------------------------------------------------------------------ individus homonymes (I3), réglages (I6), champs (I4), éditeur (I5)
{
  const { page, v, close } = await open('?lang=en&scheme=light&scenario=ambiguous', { viewport: { width: 360, height: 780 }, touch: true })
  await ready(page)
  await v.locator('[data-testid=qgi-search-input]').fill('vehicle model made by renault')
  await v.locator('[data-testid=qgi-choices]').waitFor({ timeout: 8000 })
  const iris = await v.locator('[data-testid=qgi-choice-iri]').allTextContents()
  ok('I3 : sous chaque libellé en double, l’IRI abrégée visible', iris.length >= 2 && new Set(iris).size === iris.length, JSON.stringify(iris))
  const status = await v.locator('[data-testid=qgi-search-status]').textContent()
  ok('I3 / C4 : choix annoncé par la région d’état permanente', /matches \d+ individuals/.test(status), status)
  const settings = await page.evaluate(() => { const d = document.querySelector('qgi-view').shadowRoot.querySelector('[data-testid=qgi-settings]'); return d ? { open: d.open } : null })
  ok('I6 360 px : direct, pause et rafraîchissement dans « Réglages », fermé', settings && settings.open === false, JSON.stringify(settings))
  await v.locator('[data-testid=qgi-choices]').scrollIntoViewIfNeeded()
  await shot(page, 'l84-360-ambigus', false)
  await v.locator('[data-testid=qgi-reading] mark').first().tap()
  ok('I8 : un mot touché affiche son rôle', await v.locator('[data-testid=qgi-token-detail]').isVisible())
  const sr = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.querySelector('[data-testid=qgi-reading] mark .qgi-sr')?.textContent ?? '')
  ok('I8 : rôle écrit en texte masqué après le mot', /\(.+\)/.test(sr), sr)
  await close()
}
for (const dark of [false, true]) {
  const { page, v, close } = await open(`?lang=fr&scheme=${dark ? 'dark' : 'light'}`, { viewport: { width: 390, height: 844 }, touch: true, dark })
  await ready(page)
  const ratio = await page.evaluate(() => {
    const root = document.querySelector('qgi-view').shadowRoot
    const rgb = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number)
    const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
    const inp = root.querySelector('[data-testid=qgi-search-input]')
    const a = lum(rgb(getComputedStyle(inp).borderTopColor)); const b = lum(rgb(getComputedStyle(root.querySelector('.qgi-root')).backgroundColor))
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  })
  ok(`I4 ${dark ? 'sombre' : 'clair'} : bordure des champs à 3:1 au moins`, ratio >= 3, ratio.toFixed(2))
  if (!dark) {
    await v.locator('[data-testid=qgi-tab-free]').tap()
    await v.locator('.cm-content, textarea.qgi-editor').first().waitFor()
    const fs = await page.evaluate(() => { const r = document.querySelector('qgi-view').shadowRoot; const el = r.querySelector('.cm-content') ?? r.querySelector('textarea.qgi-editor'); return parseFloat(getComputedStyle(el).fontSize) })
    ok('I5 390 px : éditeur SPARQL à 16 px au moins (pas de zoom d’iOS)', fs >= 16, fs)
    await v.locator('[data-testid=qgi-tab-search]').tap()
    await v.locator('[data-testid=qgi-search-input]').fill('quels modèles sont fabriqués par renault')
    await v.locator('[data-testid=qgi-sparql-out] summary').waitFor()
    ok('I5 : SPARQL produit en <pre> focalisable', await page.evaluate(() => { const e = document.querySelector('qgi-view').shadowRoot.querySelector('[data-testid=qgi-sparql]'); return e?.tagName === 'PRE' && e.tabIndex === 0 }))
  }
  await close()
}

// ------------------------------------------------------------------ vocabulaire en échec puis « Réessayer » (C2), prédéfinie (C3)
{
  const { page, v, close } = await open('?lang=fr&scheme=light', { viewport: { width: 390, height: 844 }, touch: true })
  await ready(page)
  await page.evaluate(async () => {
    const m = await import('/qgi-view.js')
    const vocab = await (await fetch('./data/vocabulary.json')).json()
    window.__fail = true
    m.registerAdapters('flaky', { vocabulary: { load: async () => { if (window.__fail) throw new Error('down'); return vocab } }, executor: { kind: 'sparql', run: async () => ({ columns: [], rows: [] }) } })
    const el = document.querySelector('qgi-view'); const c = { ...el.config, providers: { vocabulary: 'flaky', executor: 'flaky' } }
    delete c.predefined_queries; delete c.endpoints; delete c.default_endpoint; el.config = c
  })
  await v.locator('[data-testid=qgi-retry]').waitFor({ timeout: 5000 })
  ok('C2 : vocabulaire en échec : bouton « Réessayer »', true)
  await page.evaluate(() => { window.__fail = false })
  await v.locator('[data-testid=qgi-retry]').tap()
  await v.locator('[data-testid=qgi-search-input]').waitFor({ timeout: 5000 })
  ok('C2 : « Réessayer » relance le chargement', await v.locator('[data-testid=qgi-fatal]').count() === 0)
  await close()
}
{
  const { page, v, close } = await open('?lang=fr&scheme=light', { viewport: { width: 360, height: 780 }, touch: true })
  await ready(page)
  await v.locator('[data-testid=qgi-predefined] summary').tap()
  const pq = v.locator('[data-testid=qgi-pq]')
  for (let i = 0; i < await pq.count(); i++) { if ((await pq.nth(i).textContent()).includes('Modèles')) { await pq.nth(i).tap(); break } }
  const label = await v.locator('[data-testid=qgi-pq-run]').textContent()
  ok('C3 : bouton d’exécution de la requête prédéfinie nommé', /^Exécuter « .+ »$/.test(label.trim()), label)
  await shot(page, 'l84-360-predefinie')
  await close()
}

// ------------------------------------------------------------------ variantes de bundle (D-L84-01)
for (const bundle of ['full', 'lite', 'split']) {
  const { page, v, close } = await open(`?lang=fr&scheme=light&bundle=${bundle}`)
  await ready(page)
  await v.locator('[data-testid=qgi-tab-free]').click()
  const editor = bundle === 'lite' ? 'textarea.qgi-editor' : '.cm-content'
  await v.locator(editor).first().waitFor({ timeout: 8000 })
  await v.locator('[data-testid=qgi-free-run]').click()
  await v.locator('[data-testid=qgi-results] .qgi-status').filter({ hasText: /ligne/ }).waitFor({ timeout: 8000 }).catch(() => {})
  const st = await v.locator('[data-testid=qgi-results] .qgi-status').textContent()
  ok(`bundle ${bundle} : chargé, éditeur ${bundle === 'lite' ? 'zone de texte' : 'CodeMirror'}, SPARQL libre exécuté`, /ligne/.test(st), st)
  await close()
}

// ------------------------------------------------------------------ SEC-L83-01 : liste blanche refusée dans la configuration
{
  const { page, v, close } = await open('?lang=fr&scheme=light')
  await ready(page)
  await page.evaluate(() => {
    const el = document.querySelector('qgi-view')
    el.config = { ...el.config, endpoint_policy: { allowed_hosts: ['evil.example'] }, endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'https://evil.example/sparql', auth_ref: 'prod-token' }], default_endpoint: 'e' }
  })
  await v.locator('[data-testid=qgi-fatal]').waitFor({ timeout: 5000 })
  const txt = await v.locator('[data-testid=qgi-fatal]').textContent()
  ok('SEC-L83-01 : configuration portant endpoint_policy refusée (chemin affiché), aucun appel', txt.includes('/endpoint_policy'), txt)
  await close()
}

ok('aucune violation de CSP', csp.length === 0, csp.join(' | '))
ok('aucune erreur ni avertissement console', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
ok('aucune requête externe', external.length === 0, external.slice(0, 3).join(' | '))
console.log(`\n${out.filter(Boolean).length} / ${out.length}`)
await browser.close()
server.kill()
process.exit(out.every(Boolean) ? 0 : 1)
