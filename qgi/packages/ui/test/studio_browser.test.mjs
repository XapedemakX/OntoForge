// Le composant livré dans un vrai navigateur (Chromium, Playwright), sous CSP stricte, avec des contenus hostiles : l'écran Requêtes
// d'OntoForge dans le Shadow DOM, ses modes, ses événements, l'isolement entre deux configurations, la largeur du conteneur.
// Usage : cd qgi/packages/ui && npm run build && QGI_DEMO_PORT=5984 node test/studio_browser.test.mjs   (sortie : OK / KO par contrôle)
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
let chromium
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright']) { try { ({ chromium } = require(p)); break } catch {} }
const UI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = process.env.QGI_DEMO_PORT || 5984
const BASE = `http://127.0.0.1:${PORT}`
const server = spawn(process.execPath, [path.join(UI, 'scripts/serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(PORT) }, stdio: 'ignore' })
process.on('exit', () => server.kill())
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/demo/')).ok) break } catch {} await new Promise((r) => setTimeout(r, 200)) }
let bad = 0
const ok = (n, c, d = '') => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + n + (c ? '' : ' :: ' + String(d).slice(0, 400))) }
const browser = await chromium.launch()
async function open(qs = '', width = 1280) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  page.setDefaultTimeout(8000)
  const external = [], errs = []
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)) })
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url()) })
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(`${BASE}/demo/${qs}`)
  await page.locator('#view [data-testid=qs-input]').waitFor()
  return { page, v: page.locator('#view'), external, errs }
}
const audit = (page) => page.evaluate(() => {
  const r = document.querySelector('#view').shadowRoot
  return { pwned: window.__qgiPwned ?? null, csp: window.__csp, active: r.querySelectorAll('script,iframe,object,embed,form,a[href],[onerror],[onload],[onclick]').length, sheets: document.adoptedStyleSheets.length + document.querySelectorAll('style').length,
    over: document.documentElement.scrollWidth - innerWidth, bg: r.host.style.getPropertyValue('--qgi-bg') }
})
async function walk(name, qs, width) {
  const { page, v, external, errs } = await open(qs, width)
  const tab = (re) => v.getByText(re).first().click()
  await v.locator('[data-testid=qs-input]').fill('modèles fabriqués par Renault')
  await v.locator('[data-testid=qs-input]').press('Enter')
  await v.locator('[data-testid=qs-reading]').waitFor()
  await v.locator('[data-testid=qs-to-guided]').click()
  await v.locator('[data-testid=q-sentence]').waitFor()
  await v.getByRole('button', { name: /^Exécuter/ }).first().click()
  await v.locator('.qres').getByText(/ligne/).first().waitFor()
  if (width > 760) { await tab(/^SPARQL libre$/); await v.locator('.qbuilder').waitFor() }
  await page.waitForTimeout(200)
  const a = await audit(page)
  ok(`${name} : rien d'exécuté, aucune violation CSP, aucun élément actif, rien d'ajouté au document`, a.pwned === null && !a.csp.length && a.active === 0 && a.sheets === 0, JSON.stringify(a))
  ok(`${name} : aucun débordement, aucune requête externe, aucune erreur`, a.over <= 0 && !external.length && !errs.length, JSON.stringify([a.over, external, errs]))
  ok(`${name} : jeton url() refusé`, !/url/.test(a.bg), a.bg)
  const ev = await page.evaluate(() => window.__qgiEvents)
  const types = new Set(ev.map((e) => e.type))
  ok(`${name} : événements reçus par la page`, ['qgi-vocabulary-loaded', 'qgi-ready', 'qgi-query-change', 'qgi-run-start', 'qgi-results', 'qgi-mode-change'].every((t) => types.has(t)) && ev.every((e) => e.composed), [...types].join())
  await page.close()
}
await Promise.all([walk('ordinateur', '', 1280), walk('hostile', '?scenario=hostile', 1280), walk('largeur moyenne', '', 820), walk('téléphone', '', 390), walk('téléphone étroit', '?scenario=hostile', 340), walk('léger', '?bundle=lite', 1280)])

// une mise à jour SPARQL n'atteint pas la source ; un changement de configuration efface tout ce qui vient de la précédente
{
  const { page } = await open()
  const r = await page.evaluate(async () => {
    const m = await import('/qgi-view.js')
    const voc = await (await fetch('/demo/data/vocabulary.json')).json()
    let calls = 0
    const reg = (n, v) => m.registerAdapters(n, { vocabulary: { load: async () => voc }, executor: { kind: 'sparql', run: async () => { calls++; return { columns: ['s'], rows: [{ s: { type: 'uri', value: 'https://x.invalid/' + v } }], truncated: false } } } })
    reg('a', 'ACCOUNTA_SECRET'); reg('b', 'ACCOUNTB')
    const cfg = (n) => ({ contract_version: '0.4.0', modes: ['free'], languages: { ui: 'fr', labels: 'fr' }, providers: { vocabulary: n, executor: n } })
    const el = document.createElement('qgi-view'); el.config = cfg('a'); document.body.append(el)
    const wait = async (f) => { for (let i = 0; i < 60; i++) { if (f()) return true; await new Promise((s) => setTimeout(s, 50)) } return false }
    const run = () => [...el.shadowRoot.querySelectorAll('button')].filter((b) => /^Exécuter/.test(b.textContent.trim())).at(-1)
    const has = () => /ACCOUNTA_SECRET/.test(el.shadowRoot.textContent)
    await wait(() => run() && !run().disabled); run().click()
    const before = await wait(has)
    const n = calls
    el.open({ sparql: 'DELETE WHERE { ?s ?p ?o }' }); await new Promise((s) => setTimeout(s, 200)); run().click(); await new Promise((s) => setTimeout(s, 200))
    const refused = calls === n
    el.config = cfg('b'); await new Promise((s) => setTimeout(s, 200)); await wait(run)
    return { before, refused, after: has(), kept: JSON.stringify(Object.entries(localStorage)) + document.cookie }
  })
  ok('mise à jour SPARQL refusée sans appel à la source', r.before && r.refused, JSON.stringify(r))
  ok('changement de configuration : rien de la source précédente, rien de gardé dans le navigateur', !r.after && !/ACCOUNT|SELECT/.test(r.kept), JSON.stringify(r))
}
await browser.close()
console.log(bad ? `${bad} écart(s)` : 'tout est OK')
process.exit(bad ? 1 : 0)
