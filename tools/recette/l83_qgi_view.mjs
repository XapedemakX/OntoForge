// L83 : recette du composant web <qgi-view> sur sa page de démonstration autonome (sans OntoForge, sans backend).
// Parcours : barre libre (autocomplétion au clavier, individus L75, résultats), recherche guidée (ET / OU, NON, groupe, colonnes
// repliables mémorisées, ouverture d'un arbre des fixtures), SPARQL libre (mise à jour refusée sans appel), requêtes prédéfinies,
// endpoints nommés ; fr / en, clair / sombre / auto, ordinateur / tablette / téléphone, mouvement réduit ; aucune fuite de style hors
// du Shadow DOM, aucune erreur console, aucune violation de CSP, aucune requête externe ; contenus hostiles (configuration,
// vocabulaire, valeurs) ; chaque événement reçu validé par events.schema.json. Captures : journal/L83/screens/.
// Usage : cd qgi && npm ci && npm run build && cd .. && QGI_DEMO_PORT=5183 node tools/recette/l83_qgi_view.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
let chromium
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/home/claude/.npm-global/lib/node_modules/playwright']) {
  try { ({ chromium } = require(p)); break } catch { /* suivant */ }
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const UI = path.join(ROOT, 'qgi/packages/ui')
const SHOTS = path.join(ROOT, 'journal/L83/screens'); mkdirSync(SHOTS, { recursive: true })
if (!existsSync(path.join(UI, 'dist/qgi-view.js'))) { console.error('build manquant : cd qgi && npm run build'); process.exit(2) }
const { validateEvent } = await import(pathToFileURL(path.join(ROOT, 'qgi/packages/core/dist/schema.js')).href)
const PORT = process.env.QGI_DEMO_PORT || 5183
const BASE = `http://127.0.0.1:${PORT}`
const fx = (f) => JSON.parse(readFileSync(path.join(ROOT, 'qgi/fixtures', f), 'utf8'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const server = spawn(process.execPath, [path.join(UI, 'scripts/serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(PORT) }, stdio: 'ignore' })
process.on('exit', () => server.kill())
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/demo/')).ok) break } catch { /* attente */ } await sleep(200) }

const out = []
const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + String(d).replace(/\s+/g, ' ').slice(0, 160) : '')) }
const browser = await chromium.launch()
const consoleErrors = []
const external = []
const events = []

async function open(qs = '', opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 900 }, colorScheme: opts.colorScheme ?? 'light', reducedMotion: opts.reducedMotion ?? 'no-preference', hasTouch: !!opts.touch, isMobile: !!opts.touch })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile ?? ""}:${e.lineNumber}:${e.columnNumber}`))
  })
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${qs} ${m.type()} ${m.text()}`) })
  page.on('pageerror', (e) => consoleErrors.push(`${qs} pageerror ${e.message}`))
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url()) })
  await page.goto(`${BASE}/demo/${qs}`)
  await page.waitForFunction(() => window.__qgiEvents?.some((e) => e.type === 'qgi-ready'))
  return { ctx, page, v: page.locator('qgi-view') }
}
async function collect(page) {
  const evs = await page.evaluate(() => window.__qgiEvents)
  events.push(...evs)
  return evs
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true })

// ------------------------------------------------------------------------------------------- 1. fr, clair, ordinateur : barre libre
{
  const { ctx, page, v } = await open('?lang=fr&scheme=light')
  const iso = await page.evaluate(() => {
    const probe = getComputedStyle(document.getElementById('probe'))
    const host = document.querySelector('qgi-view')
    return {
      probe: [probe.color, probe.fontSize, probe.fontFamily.slice(0, 20)], docSheets: document.styleSheets.length, docAdopted: document.adoptedStyleSheets.length,
      headStyles: document.querySelectorAll('style').length, shadowMode: host.shadowRoot?.mode, shadowAdopted: host.shadowRoot?.adoptedStyleSheets.length,
      shadowStyleTags: host.shadowRoot?.querySelectorAll('style').length, bodyMargin: getComputedStyle(document.body).margin,
    }
  })
  ok('Shadow DOM ouvert, feuille construite dans l’ombre seulement', iso.shadowMode === 'open' && iso.shadowAdopted === 1 && iso.shadowStyleTags === 0, JSON.stringify(iso))
  ok('aucune fuite de style : document sans feuille ajoutée, témoin inchangé', iso.docSheets === 1 && iso.docAdopted === 0 && iso.headStyles === 0 && iso.probe[0] === 'rgb(120, 40, 160)' && iso.probe[1] === '15px')
  const tab = v.locator('[data-testid=qgi-tab-search]')
  ok('onglets fr (Recherche libre sélectionnée)', (await tab.textContent()).includes('Recherche libre') && (await tab.getAttribute('aria-selected')) === 'true')
  // clavier : Tab jusqu'au champ, autocomplétion
  await page.locator('#scenario').focus()
  let reached = false
  for (let i = 0; i < 12 && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.activeElement?.getAttribute('data-testid') === 'qgi-search-input')
  }
  ok('clavier : champ de recherche atteint par Tab', reached)
  await page.keyboard.type('modè', { delay: 30 })
  await v.locator('[data-testid=qgi-suggestions] li').first().waitFor()
  await page.keyboard.press('ArrowDown')
  const input = v.locator('[data-testid=qgi-search-input]')
  const act = await input.getAttribute('aria-activedescendant')
  ok('combobox : flèche bas active une option (aria-activedescendant)', !!act && (await input.getAttribute('aria-expanded')) === 'true')
  await page.keyboard.press('Enter')
  const val = await input.inputValue()
  ok('combobox : Entrée insère la suggestion', /^Modèle de véhicule /.test(val), val)
  await page.keyboard.press('Escape')
  const fr = fx('individuals.automaint.json').cases.find((c) => c.id === 'l75-resolved-one-fr')
  await input.fill(fr.text)
  await v.locator('[data-testid=qgi-reading]').waitFor()
  await page.keyboard.press('Enter')
  await v.locator('[data-testid=qgi-table] tbody tr').first().waitFor()
  const rows = await v.locator('[data-testid=qgi-table] tbody tr').count()
  ok('fr : individus chargés à la demande, résultats du jeu L75', rows === fr.counts.rows, `${rows} / ${fr.counts.rows}`)
  await v.locator('[data-testid=qgi-sparql-out] summary').click()
  const sparql = await v.locator('[data-testid=qgi-sparql]').textContent()
  ok('SPARQL affiché = SPARQL de la fixture (VALUES, sans REGEX sur la marque)', sparql === fr.sparql.replace(/LIMIT \d+/, (m) => m) && /VALUES \?brand/.test(sparql))
  const reading = await v.locator('[data-testid=qgi-reading] mark').count()
  ok('lecture de la phrase : mots marqués par rôle', reading >= 3)
  await shot(page, 'l83-fr-clair-ordinateur-recherche')
  // onglets au clavier
  await v.locator('[data-testid=qgi-tab-search]').focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(100)
  const focused = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.activeElement?.getAttribute('data-testid'))
  ok('onglets : flèche droite ouvre la recherche guidée et y met le focus', (await v.locator('[data-testid=qgi-tab-guided]').getAttribute('aria-selected')) === 'true' && focused === 'qgi-tab-guided', focused)
  // ------------------------------------------------------------------------------------- recherche guidée
  await v.locator('[data-testid=qgi-classes] button', { hasText: 'Modèle de véhicule' }).click()
  await v.locator('[data-testid=qgi-add-and]').click()
  await v.locator('[data-testid=qgi-addpanel] button', { hasText: 'année modèle' }).click()
  await v.locator('[data-testid=qgi-filter] input').first().fill('2022')
  await v.locator('[data-testid=qgi-add-or]').click()
  await v.locator('[data-testid=qgi-addpanel] button', { hasText: 'fabriqué par' }).first().click()
  await v.locator('[data-testid=qgi-add-and-inner]').click()
  await v.locator('[data-testid=qgi-addpanel] button', { hasText: 'nom de marque' }).click()
  await v.locator('[data-testid=qgi-related] [data-testid=qgi-filter-value]').fill('Renault')
  const opBtn = v.locator('[data-testid=qgi-criteria] > [data-testid=qgi-op]').first()
  ok('jointure racine OU affichée', (await opBtn.textContent()) === 'OU')
  await v.locator('[data-testid=qgi-sparql-out] summary').click()
  let gs = await v.locator('[data-testid=qgi-sparql]').textContent()
  ok('guidé : SPARQL du cœur avec OU et condition liée', gs.includes('||') && gs.includes('am:madeBy'), gs.slice(0, 80))
  await opBtn.click()
  gs = await v.locator('[data-testid=qgi-sparql]').textContent()
  ok('bascule ET / OU au clic (annonce lecteur d’écran)', !gs.includes('||'))
  await v.locator('[data-testid=qgi-criteria] > [data-testid=qgi-filter] [data-testid=qgi-not]').click()
  gs = await v.locator('[data-testid=qgi-sparql]').textContent()
  ok('NON sur un critère', gs.includes('NOT EXISTS') || gs.includes('!('))
  await v.locator('[data-testid=qgi-criteria] > [data-testid=qgi-filter] [data-testid=qgi-group-next]').click()
  ok('groupe (parenthèses) créé', (await v.locator('[data-testid=qgi-group]').count()) === 1)
  const toggle = v.locator('[data-testid=qgi-cols-toggle]')
  const before = await toggle.getAttribute('aria-expanded')
  await toggle.click()
  const shown = async () => (await v.locator('[data-testid=qgi-cols-body]').boundingBox()) !== null
  ok('colonnes repliables (aria-expanded bascule, contenu masqué ou affiché)', (await toggle.getAttribute('aria-expanded')) !== before && (await shown()) === ((await toggle.getAttribute('aria-expanded')) === 'true'))
  await v.locator('[data-testid=qgi-guided-run]').click()
  await page.waitForFunction(() => window.__qgiEvents.filter((e) => e.type === 'qgi-results').length >= 2)
  await shot(page, 'l83-fr-clair-ordinateur-guidee')
  const expanded = await toggle.getAttribute('aria-expanded')
  await page.reload()
  await page.waitForFunction(() => window.__qgiEvents?.some((e) => e.type === 'qgi-ready'))
  await v.locator('[data-testid=qgi-tab-guided]').click()
  await v.locator('[data-testid=qgi-classes] button', { hasText: 'Marque' }).click()
  ok('colonnes : état replié / déplié mémorisé après rechargement', (await v.locator('[data-testid=qgi-cols-toggle]').getAttribute('aria-expanded')) === expanded)
  // ouverture d'un arbre des fixtures par l'API publique
  const ab = fx('guided-trees.automaint.json').cases.find((c) => c.id === 'l69-A_and_B')
  const opened = await page.evaluate((t) => document.querySelector('qgi-view').open({ tree: t }), ab.tree)
  await v.locator('[data-testid=qgi-guided-run]').click()
  await v.locator('[data-testid=qgi-table] tbody tr').first().waitFor()
  ok('open({ tree }) : arbre L69 rouvert, mêmes lignes que la fixture', opened && (await v.locator('[data-testid=qgi-table] tbody tr').count()) === ab.counts.rows)
  // SPARQL libre : mise à jour refusée sans appel
  await v.locator('[data-testid=qgi-tab-free]').click()
  const nRes = (await collect(page)).filter((e) => e.type === 'qgi-results').length
  await v.locator('[data-testid=qgi-free-input]').fill('DELETE WHERE { ?s ?p ?o }')
  await v.locator('[data-testid=qgi-free-run]').click()
  await v.locator('[data-testid=qgi-run-error]').waitFor()
  const evs = await page.evaluate(() => window.__qgiEvents)
  ok('SPARQL libre : mise à jour refusée (read-only), aucun résultat', evs.at(-1).type === 'qgi-error' && evs.at(-1).detail.code === 'read-only' && evs.filter((e) => e.type === 'qgi-results').length === nRes)
  await shot(page, 'l83-fr-clair-ordinateur-sparql-refuse')
  // requêtes prédéfinies et endpoints
  await v.locator('[data-testid=qgi-predefined] summary').click()
  await v.locator('[data-testid=qgi-pq]', { hasText: 'Toutes les marques' }).click()
  await v.locator('[data-testid=qgi-pq-run]').click()
  const pq = fx('predefined-queries.automaint.json').cases.find((c) => c.id === 'pq-01')
  await v.locator('[data-testid=qgi-predefined] [data-testid=qgi-table] tbody tr').first().waitFor()
  ok('requête prédéfinie « Toutes les marques » : 14 lignes', (await v.locator('[data-testid=qgi-predefined] [data-testid=qgi-table] tbody tr').count()) === pq.counts.rows)
  await v.locator('[data-testid=qgi-pq]', { hasText: 'Ordres de réparation' }).click()
  await v.locator('[data-testid=qgi-pq-run]').click()
  await page.waitForFunction(() => window.__qgiEvents.at(-1)?.type === 'qgi-results' || window.__qgiEvents.at(-1)?.type === 'qgi-error')
  const last = await page.evaluate(() => window.__qgiEvents.at(-1))
  ok('requête prédéfinie à paramètre date (xsd:dateTime, défaut) liée et exécutée', last.type === 'qgi-results', JSON.stringify(last.detail))
  ok('endpoints nommés proposés', (await v.locator('[data-testid=qgi-endpoint] option').count()) === 2)
  await shot(page, 'l83-fr-clair-ordinateur-predefinies')
  await collect(page)
  ok('aucune violation de CSP', (await page.evaluate(() => window.__csp)).length === 0, (await page.evaluate(() => window.__csp)).join(' | '))
  await ctx.close()
}

// ------------------------------------------------------------------------------------------- 2. en, sombre ; auto ; mouvement réduit
{
  const { ctx, page, v } = await open('?lang=en&scheme=dark')
  const bg = await v.evaluate((el) => getComputedStyle(el.shadowRoot.querySelector('.qgi-root')).backgroundColor)
  ok('en : libellés anglais', (await v.locator('[data-testid=qgi-tab-search]').textContent()).includes('Free search'))
  ok('sombre : fond du composant sombre', bg === 'rgb(15, 20, 27)', bg)
  const c = fx('free-sentences.automaint.json').cases.find((x) => x.id === 'l68-expected-03')
  await v.locator('[data-testid=qgi-search-input]').fill(c.text)
  await v.locator('[data-testid=qgi-table] tbody tr').first().waitFor()
  ok('en : résultats en direct (3 lignes)', (await v.locator('[data-testid=qgi-table] tbody tr').count()) === 3)
  await shot(page, 'l83-en-sombre-ordinateur')
  await collect(page)
  await ctx.close()
}
{
  const { ctx, page, v } = await open('?lang=fr&scheme=auto', { colorScheme: 'dark', reducedMotion: 'reduce' })
  const st = await v.evaluate((el) => {
    const r = el.shadowRoot
    return { bg: getComputedStyle(r.querySelector('.qgi-root')).backgroundColor, tr: getComputedStyle(r.querySelector('.qgi-fold > summary > .qgi-icon')).transitionDuration }
  })
  ok('auto : suit prefers-color-scheme sombre', st.bg === 'rgb(15, 20, 27)', st.bg)
  ok('mouvement réduit : aucune transition', st.tr === '0s', st.tr)
  await collect(page)
  await ctx.close()
}

// ------------------------------------------------------------------------------------------- 3. tablette et téléphone
for (const [name, viewport] of [['tablette', { width: 820, height: 1180 }], ['telephone', { width: 390, height: 844 }]]) {
  const { ctx, page, v } = await open('?lang=fr&scheme=light', { viewport, touch: true })
  await v.locator('[data-testid=qgi-search-input]').fill('modèles fabriqués par Renault')
  await v.locator('[data-testid=qgi-reading]').waitFor()
  await page.waitForTimeout(400)
  const m = await page.evaluate(() => {
    const r = document.querySelector('qgi-view').shadowRoot
    const small = []
    for (const el of r.querySelectorAll('button, input:not([type=checkbox]):not([type=range]), select, summary')) {
      const b = el.getBoundingClientRect()
      if (b.width === 0 && b.height === 0) continue
      if (b.height < 44 || (el.tagName === 'BUTTON' && b.width < 44)) small.push(`${el.tagName}.${el.className} ${Math.round(b.width)}x${Math.round(b.height)}`)
    }
    const root = r.querySelector('.qgi-root').getBoundingClientRect()
    const outside = []
    for (const el of r.querySelectorAll('button, input, select, textarea, .qgi-tab, .qgi-chip, .qgi-box, .qgi-fold')) {
      const b = el.getBoundingClientRect()
      if (b.width && b.right > root.right + 1 && !el.closest('.qgi-table-wrap, .qgi-code')) outside.push(`${el.tagName}.${String(el.className).slice(0, 30)} +${Math.round(b.right - root.right)}`)
    }
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, small, outside }
  })
  ok(`${name} : rien ne déborde du composant`, m.outside.length === 0, m.outside.slice(0, 4).join(' ; '))
  ok(`${name} : pas de débordement horizontal`, m.overflow <= 1, String(m.overflow))
  ok(`${name} : cibles de 44 px au moins`, m.small.length === 0, m.small.slice(0, 4).join(' ; '))
  await shot(page, `l83-fr-clair-${name}`)
  await v.locator('[data-testid=qgi-tab-guided]').click()
  await v.locator('[data-testid=qgi-classes] button', { hasText: 'Modèle de véhicule' }).click()
  await v.locator('[data-testid=qgi-add-and]').click()
  await shot(page, `l83-fr-clair-${name}-guidee`)
  await collect(page)
  await ctx.close()
}

// ------------------------------------------------------------------------------------------- 4. contenus hostiles
{
  const { ctx, page, v } = await open('?lang=en&scheme=light&scenario=hostile')
  await v.locator('[data-testid=qgi-search-input]').fill('Model made by Renault or Toyota')
  await page.keyboard.press('Enter')
  await v.locator('[data-testid=qgi-table] tbody tr').first().waitFor()
  await v.locator('[data-testid=qgi-tab-guided]').click()
  await v.locator('[data-testid=qgi-classes] button').first().waitFor()
  const h = await page.evaluate(() => {
    const r = document.querySelector('qgi-view').shadowRoot
    const host = document.querySelector('qgi-view')
    return {
      pwned: window.__qgiPwned ?? null, imgs: r.querySelectorAll('img, svg[onload], script, a, iframe').length,
      literal: r.textContent.includes('<img src=x'), bg: host.style.getPropertyValue('--qgi-bg'), accent: host.style.getPropertyValue('--qgi-accent'),
      unknown: host.style.getPropertyValue('--qgi-not-a-token'),
    }
  })
  ok('hostile : aucun script exécuté, aucun élément injecté', h.pwned === null && h.imgs === 0, JSON.stringify(h))
  ok('hostile : libellés affichés comme texte', h.literal)
  ok('hostile : jeton url() refusé, variable hors liste ignorée, jeton sûr appliqué', h.bg === '' && h.unknown === '' && h.accent === '#7c3aed')
  await shot(page, 'l83-en-clair-hostile')
  await collect(page)
  ok('hostile : aucune violation de CSP', (await page.evaluate(() => window.__csp)).length === 0)
  await ctx.close()
}

// ------------------------------------------------------------------------------------------- 5. bilan transversal
const bad = events.filter((e) => validateEvent({ contract_version: '0.3.0', type: e.type, detail: e.detail }).length || !e.bubbles || !e.composed)
ok(`événements conformes à events.schema.json, bubbles + composed (${events.length})`, events.length > 20 && bad.length === 0, bad.slice(0, 2).map((e) => e.type).join(','))
const types = new Set(events.map((e) => e.type))
ok('événements émis : ready, vocabulary-loaded, query-change, run-start, results, error, mode-change, individuals-loaded',
  ['qgi-ready', 'qgi-vocabulary-loaded', 'qgi-query-change', 'qgi-run-start', 'qgi-results', 'qgi-error', 'qgi-mode-change', 'qgi-individuals-loaded'].every((t) => types.has(t)), [...types].join(','))
ok('aucune erreur ni avertissement console', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
ok('aucune requête externe', external.length === 0, external.slice(0, 3).join(' | '))
await browser.close()
server.kill()
const n = out.filter(Boolean).length
console.log(`\n${n} / ${out.length}`)
process.exit(n === out.length ? 0 : 1)
