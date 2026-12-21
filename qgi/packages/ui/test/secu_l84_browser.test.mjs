// Revue de sécurité L84 : attaques dans un vrai navigateur (Chromium, Playwright), démo locale sous CSP stricte, aucun accès externe.
// Défaut constaté et non corrigé au moment de la revue : SEC-L84-02 (dernier contrôle, KO attendu).
// Usage : cd qgi/packages/ui && npm run build && QGI_DEMO_PORT=5985 node test/secu_l84_browser.test.mjs   (sortie : OK / KO par contrôle)
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
let chromium
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/home/claude/.npm-global/lib/node_modules/playwright']) { try { ({ chromium } = require(p)); break } catch {} }
const UI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = process.env.QGI_DEMO_PORT || 5985
const BASE = `http://127.0.0.1:${PORT}`
const server = spawn(process.execPath, [path.join(UI, 'scripts/serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(PORT) }, stdio: 'ignore' })
process.on('exit', () => server.kill())
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/demo/')).ok) break } catch {} await sleep(200) }
let bad = 0
const ok = (n, c, d = '') => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + String(d).slice(0, 300) : '')) }
const browser = await chromium.launch()
async function open(qs = '', ready = true) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  const external = []; const errs = []; const reqs = []
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)) })
  page.on('request', (r) => { reqs.push(r.url()); if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url()) })
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(`${BASE}/demo/${qs}`)
  if (ready) { await page.waitForFunction(() => window.__qgiDemoReady, null, { timeout: 15000 }); await page.waitForSelector('qgi-view >> [data-testid=qgi-search-input]', { timeout: 10000 }) }
  return { ctx, page, external, errs, reqs }
}
const shadowInfo = (page) => page.evaluate(() => {
  const sr = document.querySelector('qgi-view').shadowRoot
  return {
    csp: window.__csp, styleAttrs: sr.querySelectorAll('[style]').length, styleEls: sr.querySelectorAll('style').length,
    headStyle: document.head.querySelectorAll('style').length, docSheets: document.styleSheets.length, docAdopted: document.adoptedStyleSheets.length,
    active: sr.querySelectorAll('script,iframe,object,embed,a[href],foreignObject,use,image,form[action]').length, pwned: window.__qgiPwned ?? null,
  }
})

// 1. éditeur CodeMirror sous CSP, pour chaque variante de bundle
for (const bundle of ['full', 'split', 'lite']) {
  const { ctx, page, external, errs, reqs } = await open('?bundle=' + bundle)
  await page.click('qgi-view >> [data-testid=qgi-tab-free]')
  await page.waitForSelector('qgi-view >> [data-testid=qgi-free-input]', { timeout: 10000 })
  await sleep(600)
  const kind = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.querySelector('[data-editor]')?.getAttribute('data-editor'))
  ok(`éditeur ${bundle} : type attendu`, bundle === 'lite' ? kind === 'textarea' : kind === 'codemirror', kind)
  const cm = page.locator('qgi-view >> .cm-content')
  if (bundle !== 'lite') {
    await cm.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('SELECT * WHERE { ?s ?p ?o } LIMIT 5')
    await page.keyboard.press('Control+A'); await page.keyboard.type('x')            // frappe sur sélection colorée (repli beforeinput)
    await page.keyboard.press('Control+A'); await page.keyboard.type('SELECT ?s WHERE { ?s ?p ?o } ')
    await page.keyboard.press('Control+Space'); await sleep(300)
    await page.keyboard.press('Escape')
    await page.evaluate(() => navigator.clipboard?.writeText?.('x').catch(() => {}))
  }
  const s = await shadowInfo(page)
  ok(`éditeur ${bundle} : aucune violation CSP`, s.csp.length === 0, s.csp.join(';'))
  ok(`éditeur ${bundle} : aucune balise style ni feuille ajoutée au document (les attributs style posés par CodeMirror via le CSSOM ne sont pas bloqués par la CSP)`, s.headStyle === 0 && s.docAdopted === 0, JSON.stringify(s))
  ok(`éditeur ${bundle} : aucun élément actif`, s.active === 0 && s.pwned === null)
  const chunk = reqs.filter((u) => /editor/.test(u))
  ok(`éditeur ${bundle} : chunk éventuel de même origine, aucune requête externe`, external.length === 0 && chunk.every((u) => u.startsWith(BASE + '/split/')), JSON.stringify({ external, chunk }))
  ok(`éditeur ${bundle} : aucune erreur de page`, errs.length === 0, errs.join('|'))
  await ctx.close()
}

// 2. éditeur : plafond de taille (collage de 300 000 caractères), page réactive
{
  const { ctx, page } = await open()
  await page.click('qgi-view >> [data-testid=qgi-tab-free]')
  await page.waitForSelector('qgi-view >> .cm-content')
  const r = await page.evaluate(async () => {
    const cm = document.querySelector('qgi-view').shadowRoot.querySelector('.cm-content')
    cm.focus()
    const dt = new DataTransfer(); dt.setData('text/plain', 'SELECT ' + '?a '.repeat(100000))
    const t0 = performance.now()
    cm.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    await new Promise((r) => setTimeout(r, 400))
    return { len: cm.textContent.length, ms: Math.round(performance.now() - t0) }
  })
  ok('éditeur : collage de 300 000 caractères refusé ou borné, page réactive', r.len <= 100000 && r.ms < 5000, JSON.stringify(r))
  await ctx.close()
}

// 3. ?bundle= malformé : aucune injection, aucun chargement externe (au pire la démo ne démarre pas)
for (const q of ['__proto__', 'constructor', 'toString', '..%2f..%2fx', 'https://evil.invalid/x.js', '//evil.invalid/x.js', 'data:text/javascript,window.__qgiPwned=9', '%00', 'full%0d%0a']) {
  const { ctx, page, external } = await open('?bundle=' + q, false)
  await sleep(700)
  const r = await page.evaluate(() => ({ pwned: window.__qgiPwned ?? null, ready: !!window.__qgiDemoReady }))
  ok(`?bundle=${q} : rien d'exécuté, aucune requête externe`, r.pwned === null && external.length === 0, JSON.stringify({ r, external }) + (r.ready ? '' : ' (démo non démarrée)'))
  await ctx.close()
}

// 4. contenus hostiles (bibliothèque, sorties de l'hôte, valeurs, graphe) : texte seulement
{
  const { ctx, page, external, errs } = await open('?scenario=hostile')
  await page.click('qgi-view >> [data-testid=qgi-library] summary')
  await sleep(300)
  const items = await page.locator('qgi-view >> [data-testid=qgi-lib-item]').count()
  await page.click('qgi-view >> [data-testid=qgi-lib-run] >> nth=1'); await sleep(900)
  await page.fill('qgi-view >> [data-testid=qgi-search-input]', 'marque'); await page.click('qgi-view >> [data-testid=qgi-run]'); await sleep(900)
  const hasGraph = await page.locator('qgi-view >> [data-testid=qgi-view-graph]').count()
  if (hasGraph) { await page.click('qgi-view >> [data-testid=qgi-view-graph]'); await sleep(300) }
  await page.click('qgi-view >> [data-testid=qgi-host-out] summary').catch(() => {})
  await sleep(700)
  const s = await shadowInfo(page)
  const txt = await page.evaluate(() => document.querySelector('qgi-view').shadowRoot.textContent)
  ok('hostile L84 : aucun script, aucune violation CSP, aucun élément actif, aucun style en ligne', s.pwned === null && s.csp.length === 0 && s.active === 0 && s.styleAttrs === 0, JSON.stringify(s))
  ok('hostile L84 : entrées de bibliothèque invalides écartées (id « ../bad », arbre invalide)', !txt.includes('id refusé') && !txt.includes('arbre invalide'), items)
  ok('hostile L84 : aucune requête externe, aucune erreur', external.length === 0 && errs.length === 0, external.concat(errs).join(','))
  ok('hostile L84 : graphe présent ou non, jamais de lien', s.active === 0, 'graphe=' + hasGraph)
  await ctx.close()
}

// 5. résultats gardés et fuite entre configurations / comptes
{
  const { ctx, page } = await open()
  const r = await page.evaluate(async () => {
    const m = await import('/qgi-view.js')
    const voc = await (await fetch('/demo/data/vocabulary.json')).json()
    const mkRes = (v) => ({ columns: ['s'], rows: [{ s: { type: 'uri', value: 'https://x.invalid/' + v } }], truncated: false })
    const reg = (n, v) => m.registerAdapters(n, { vocabulary: { load: async () => voc }, executor: { kind: 'sparql', run: async () => mkRes(v) } })
    reg('acctA', 'ACCOUNTA_SECRET'); reg('acctB', 'ACCOUNTB')
    const cfg = (n) => ({ contract_version: '0.4.0', modes: ['free'], providers: { vocabulary: n, executor: n } })
    const el = document.createElement('qgi-view'); el.id = 'leak'; el.config = cfg('acctA'); document.body.append(el)
    const wait = async (f) => { for (let i = 0; i < 60; i++) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)) } return false }
    await wait(() => el.shadowRoot.querySelector('[data-testid=qgi-free-run]'))
    el.shadowRoot.querySelector('[data-testid=qgi-free-run]').click()
    await wait(() => /ACCOUNTA_SECRET/.test(el.shadowRoot.textContent))
    const before = /ACCOUNTA_SECRET/.test(el.shadowRoot.textContent)
    el.config = cfg('acctB')
    await wait(() => el.shadowRoot.querySelector('[data-testid=qgi-free-run]'))
    await new Promise((r) => setTimeout(r, 300))
    const afterSwitch = /ACCOUNTA_SECRET/.test(el.shadowRoot.textContent)
    reg('acctB', 'ACCOUNTB2')
    await new Promise((r) => setTimeout(r, 500))
    const afterReregister = /ACCOUNTA_SECRET/.test(el.shadowRoot.textContent)
    const ls = JSON.stringify(Object.entries(localStorage)) + JSON.stringify(Object.entries(sessionStorage)) + document.cookie
    const dbs = indexedDB.databases ? (await indexedDB.databases()).length : 0
    return { before, afterSwitch, afterReregister, ls, dbs, events: (window.__qgiEvents || []).filter((e) => /ACCOUNTA/.test(JSON.stringify(e))).length }
  })
  ok('résultats gardés : visibles avant le changement de configuration (contrôle du test)', r.before)
  ok('résultats gardés : rien du compte A après changement de configuration ni ré-enregistrement', !r.afterSwitch && !r.afterReregister, JSON.stringify(r))
  ok('stockage : ni résultat ni requête dans localStorage / sessionStorage / cookie / indexedDB', !/ACCOUNT|SELECT/.test(r.ls) && r.dbs === 0, r.ls)
  ok('événements : aucune valeur de résultat', r.events === 0)
  await ctx.close()
}

// 6. graphe : gros résultat d'IRI (DoS), libellés hostiles, bornes
{
  const { ctx, page } = await open()
  const r = await page.evaluate(async () => {
    const m = await import('/qgi-view.js')
    const voc = await (await fetch('/demo/data/vocabulary.json')).json()
    const bidi = '\u202Eevil\u202C'
    const rows = Array.from({ length: 5000 }, (_, i) => Object.fromEntries(Array.from({ length: 20 }, (_, c) => ['c' + c, { type: 'uri', value: 'https://x.invalid/n' + i + '_' + c + (i === 0 ? '/' + bidi + '<script>window.__qgiPwned=11</script>' + 'z'.repeat(9000) : '') }])))
    m.registerAdapters('gbig', { vocabulary: { load: async () => voc }, executor: { kind: 'sparql', run: async () => ({ columns: Array.from({ length: 20 }, (_, c) => 'c' + c), rows, truncated: true }) } })
    const el = document.createElement('qgi-view'); el.id = 'g'; el.config = { contract_version: '0.4.0', modes: ['free'], limits: { rows: 5000 }, providers: { vocabulary: 'gbig', executor: 'gbig' } }; document.body.append(el)
    const wait = async (f) => { for (let i = 0; i < 100; i++) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)) } return false }
    await wait(() => el.shadowRoot.querySelector('[data-testid=qgi-free-run]'))
    const t0 = performance.now()
    el.shadowRoot.querySelector('[data-testid=qgi-free-run]').click()
    await wait(() => el.shadowRoot.querySelector('[data-testid=qgi-table]'))
    const tTable = Math.round(performance.now() - t0)
    el.shadowRoot.querySelector('[data-testid=qgi-view-graph]')?.click()
    await new Promise((r) => setTimeout(r, 500))
    const g = el.shadowRoot.querySelector('[data-testid=qgi-graph]')
    return { tTable, nodes: g?.querySelectorAll('.qgi-g-node').length ?? -1, edges: g?.querySelectorAll('.qgi-g-edge').length ?? -1, pwned: window.__qgiPwned ?? null,
      titleLen: Math.max(0, ...[...(g?.querySelectorAll('title') ?? [])].map((t) => t.textContent.length)), bidiInGraph: g ? /[\u202a-\u202e\u2066-\u2069]/.test(g.textContent + [...g.querySelectorAll('title')].map((t) => t.textContent).join('')) : null,
      bidiInTable: /[\u202a-\u202e\u2066-\u2069]/.test(el.shadowRoot.querySelector('[data-testid=qgi-table]')?.textContent ?? '') }
  })
  ok('graphe : au plus 60 nœuds et 150 arêtes sur 5000 x 20 IRI, page réactive', r.nodes >= 0 && r.nodes <= 60 && r.edges <= 150 && r.tTable < 15000, JSON.stringify(r))
  ok('graphe : aucun script exécuté', r.pwned === null)
  ok('graphe : marques bidirectionnelles filtrées comme dans le tableau (SEC-L84-02)', r.bidiInGraph === false && r.bidiInTable === false, `graphe=${r.bidiInGraph} tableau=${r.bidiInTable}`)
  await ctx.close()
}

await browser.close()
console.log(bad ? `${bad} contrôle(s) en échec` : 'tous les contrôles passent')
process.exit(0)
