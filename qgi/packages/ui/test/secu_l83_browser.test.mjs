// Revue sécurité L83 : attaques dans un vrai navigateur (Chromium, Playwright), page de démonstration locale sous CSP stricte.
// Usage : cd qgi/packages/ui && npm run build && QGI_DEMO_PORT=5984 node test/secu_l83_browser.test.mjs   (sortie : OK / KO par contrôle)
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
let chromium
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/home/claude/.npm-global/lib/node_modules/playwright']) { try { ({ chromium } = require(p)); break } catch {} }
const UI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = process.env.QGI_DEMO_PORT || 5984
const BASE = `http://127.0.0.1:${PORT}`
const SECRET = ['sk', 'FAKE', 'SECRET', '1234'].join('-')
const server = spawn(process.execPath, [path.join(UI, 'scripts/serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(PORT) }, stdio: 'ignore' })
process.on('exit', () => server.kill())
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/demo/')).ok) break } catch {} await sleep(200) }
let bad = 0
const ok = (n, c, d = '') => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + String(d).slice(0, 200) : '')) }
const browser = await chromium.launch()
async function open(qs = '', relax = '') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  const external = []; const csp = []; const errs = []
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)) })
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url()) })
  page.on('pageerror', (e) => errs.push(e.message))
  if (relax) await ctx.route(`${BASE}/**`, async (route) => { const r = await route.fetch(); const h = { ...r.headers() }; h['content-security-policy'] = h['content-security-policy'].replace("connect-src 'self'", "connect-src 'self' " + relax); await route.fulfill({ response: r, headers: h }) })
  await page.goto(`${BASE}/demo/${qs}`)
  await page.waitForFunction(() => window.__qgiDemoReady)
  await page.waitForSelector('qgi-view >> [data-testid=qgi-search-input]', { timeout: 10000 })
  return { ctx, page, external, csp, errs }
}

// 1. contenus hostiles : aucun script exécuté, aucun élément injecté, aucune requête externe, aucune violation CSP
{
  const { ctx, page, external, errs } = await open('?scenario=hostile')
  const input = page.locator('qgi-view >> [data-testid=qgi-search-input]')
  await input.fill('marque'); await page.click('qgi-view >> [data-testid=qgi-run]'); await sleep(900)
  await input.fill('brand'); await page.click('qgi-view >> [data-testid=qgi-run]'); await sleep(900)
  const r = await page.evaluate(() => ({ pwned: window.__qgiPwned ?? null, csp: window.__csp, inj: document.querySelector('qgi-view').shadowRoot.querySelectorAll('img,svg[onload],script,iframe,a[href],object,embed,form[action]').length - document.querySelector('qgi-view').shadowRoot.querySelectorAll('svg.qgi-icon').length, anchors: document.querySelector('qgi-view').shadowRoot.querySelectorAll('a').length, inlineStyleAttrs: document.querySelector('qgi-view').shadowRoot.querySelectorAll('[style]').length, bg: getComputedStyle(document.querySelector('qgi-view')).getPropertyValue('--qgi-bg') }))
  ok('hostile: aucun script exécuté (__qgiPwned)', r.pwned === null, r.pwned)
  ok('hostile: aucune violation CSP', r.csp.length === 0, r.csp.join(';'))
  ok('hostile: aucun élément actif injecté, aucun lien, aucun style en ligne', r.inj <= 0 && r.anchors === 0 && r.inlineStyleAttrs === 0, JSON.stringify(r))
  ok('hostile: jeton url() refusé (variable non posée)', !/url\(/.test(r.bg), r.bg)
  ok('hostile: aucune requête externe, aucune erreur de page', external.length === 0 && errs.length === 0, external.concat(errs).join(','))
  await ctx.close()
}

// 2. config en attribut hostile : jetons, JSON invalide, prototype pollution, noms d'adaptateurs
{
  const { ctx, page } = await open()
  const r = await page.evaluate(async () => {
    const out = {}
    const mk = (cfg) => { const e = document.createElement('qgi-view'); e.setAttribute('config', typeof cfg === 'string' ? cfg : JSON.stringify(cfg)); document.body.append(e); return e }
    const e1 = mk('{"contract_version":"0.3.0","theme":{"tokens":{"--qgi-bg":"url(https://x.invalid/a.png)","--qgi-not-listed":"red","--qgi-focus":"#123456"}}}')
    const e2 = mk('{not json'); const e3 = mk({ contract_version: '9.0.0' })
    await new Promise((r) => setTimeout(r, 400))
    out.polluted = ({}).polluted ?? null
    out.e1 = [getComputedStyle(e1).getPropertyValue('--qgi-bg'), getComputedStyle(e1).getPropertyValue('--qgi-ink'), getComputedStyle(e1).getPropertyValue('--qgi-focus')]
    out.e1style = e1.getAttribute('style')
    out.e2 = e2.shadowRoot.textContent.slice(0, 120); out.e3 = e3.shadowRoot.textContent.slice(0, 160)
    return out
  })
  ok('config: pas de pollution de prototype', r.polluted === null)
  ok('config: jetons dangereux non posés (bg, ink), jeton sûr posé', !/url|background/.test(r.e1[0] + r.e1[1]) && r.e1[2].trim() === '#123456', JSON.stringify(r.e1))
  ok('config: JSON invalide et contrat inconnu : erreur affichée sans plantage', r.e2.length > 0 && r.e3.length > 0, r.e2 + ' | ' + r.e3)
  await ctx.close()
}

// 3. événements : composed, aucune ligne de résultat, ni secret, ni auth_ref, ni URL d'endpoint ; fuite de style ; stockage local
{
  const { ctx, page } = await open('', 'https://sparql.example.org')
  await page.evaluate(async ([SECRET]) => {
    const m = await import('/qgi-view.js')
    window.__authCalls = []
    m.registerAdapters('sec', {
      vocabulary: { load: async () => (await fetch('/demo/data/vocabulary.json')).json() },
      // 0.4.0 (SEC-L83-01) : la liste blanche vient de l'hôte ; l'AuthProvider contrôle aussi l'origine
      endpointPolicy: { allowed_hosts: ['sparql.example.org'] },
      auth: (ref, ctx) => { window.__authCalls.push([ref, ctx.origin]); return ctx.origin === 'https://sparql.example.org' ? { Authorization: 'Bearer ' + SECRET } : null },
    })
    const cfg = { contract_version: '0.4.0', modes: ['search', 'free'], providers: { vocabulary: 'sec', executor: 'sec' },
      endpoints: [{ id: 'remote', labels: { fr: 'Distant' }, kind: 'sparql-http', url: 'https://sparql.example.org/sparql', auth_ref: 'prod-token' }], default_endpoint: 'remote' }
    window.__ev = []
    for (const t of ['qgi-ready', 'qgi-query-change', 'qgi-run-start', 'qgi-results', 'qgi-error', 'qgi-vocabulary-loaded']) window.addEventListener(t, (e) => window.__ev.push({ t, d: e.detail, composed: e.composed }))
    const v = document.createElement('qgi-view'); v.id = 'sec'; v.config = cfg; document.body.append(v)
  }, [SECRET])
  const reqs = []; page.on('requestfailed', (r) => console.log('FAILED', r.url(), r.failure()?.errorText)); page.on('console', (m) => { if (process.env.DBG) console.log('CONSOLE', m.text()) })
  await page.route('https://sparql.example.org/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, accept', 'access-control-allow-methods': '*' } })
    reqs.push({ url: route.request().url(), headers: route.request().headers(), post: route.request().postData() })
    await route.fulfill({ status: 200, headers: { 'content-type': 'application/sparql-results+json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, accept' }, body: JSON.stringify({ head: { vars: ['x'] }, results: { bindings: [{ x: { type: 'literal', value: 'SECRETROW' } }] } }) })
  })
  await page.waitForSelector('#sec >> [data-testid=qgi-tab-free]')
  await page.click('#sec >> [data-testid=qgi-tab-free]')
  await page.click('#sec >> [data-testid=qgi-free-run]'); await sleep(800)
  await page.fill('#sec >> [data-testid=qgi-free-input]', 'INSERT DATA { <a:b> <a:c> <a:d> }')
  const before = reqs.length
  await page.click('#sec >> [data-testid=qgi-free-run]'); await sleep(500)
  const r = await page.evaluate(() => ({ ev: window.__ev, ls: Object.fromEntries(Object.entries(localStorage)), ss: Object.keys(sessionStorage), cookie: document.cookie, auth: window.__authCalls, html: document.querySelector('#sec').shadowRoot.innerHTML }))
  const evJson = JSON.stringify(r.ev)
  ok('événements: tous composed et reçus sur window', r.ev.length > 0 && r.ev.every((e) => e.composed), r.ev.length)
  ok('événements: aucune valeur de ligne, secret, auth_ref ni URL d\'endpoint', !/SECRETROW|prod-token|sparql\.example\.org/.test(evJson) && !evJson.includes(SECRET))
  ok('mise à jour SPARQL refusée sans appel réseau', reqs.length === before && r.ev.some((e) => e.t === 'qgi-error' && e.d.code === 'read-only'), reqs.length + ' / ' + before)
  ok('jeton d\'authentification : fourni au fournisseur de l\'hôte avec le seul nom et l\'origine, présent dans l\'en-tête seulement', r.auth.length >= 1 && reqs[0]?.headers.authorization === 'Bearer ' + SECRET, JSON.stringify(r.auth) + JSON.stringify(reqs.map((q) => [q.url, Object.keys(q.headers)])))
  ok('stockage local : aucune donnée sensible (secret, requête, endpoint)', !JSON.stringify(r.ls).includes(SECRET) && !/SECRETROW|sparql|prod-token/.test(JSON.stringify(r.ls)) && r.ss.length === 0 && r.cookie === '', JSON.stringify(r.ls))
  ok('DOM : ni secret ni auth_ref dans le Shadow DOM', !r.html.includes(SECRET) && !r.html.includes('prod-token'))
  const hdr = await page.evaluate(() => getComputedStyle(document.getElementById('probe')).fontWeight + '|' + document.styleSheets.length + '|' + document.adoptedStyleSheets.length)
  ok('Shadow DOM : aucune feuille ajoutée au document hôte', /\|1\|0$|\|[01]\|0$/.test(hdr), hdr)
  await ctx.close()
}

// 4. adaptateur hostile et gros résultat : la page reste réactive
{
  const { ctx, page, errs } = await open()
  const r = await page.evaluate(async () => {
    const m = await import('/qgi-view.js')
    const voc = await (await fetch('/demo/data/vocabulary.json')).json()
    const rows = Array.from({ length: 5000 }, (_, i) => Object.fromEntries(Array.from({ length: 20 }, (_, c) => ['c' + c, { type: 'literal', value: 'v' + i + '-' + c + '<b>' }])))
    m.registerAdapters('big', { vocabulary: { load: async () => voc }, executor: { kind: 'sparql', run: async () => ({ columns: Array.from({ length: 20 }, (_, c) => 'c' + c), rows, truncated: true }) } })
    m.registerAdapters('bad', { vocabulary: { load: async () => voc }, executor: { kind: 'sparql', run: async () => { throw Object.assign(new Error('Authorization: Bearer LEAK https://internal.invalid'), { code: 'timeout', status: 504 }) } } })
    const mk = (n) => { const e = document.createElement('qgi-view'); e.id = n; e.config = { contract_version: '0.3.0', modes: ['free'], limits: { rows: 5000 }, providers: { vocabulary: n, executor: n } }; document.body.append(e); return e }
    mk('big'); mk('bad'); return true
  })
  await page.waitForSelector('#big >> [data-testid=qgi-free-run]')
  const t0 = Date.now()
  await page.click('#big >> [data-testid=qgi-free-run]')
  await page.waitForSelector('#big >> [data-testid=qgi-table]', { timeout: 30000 })
  const render = Date.now() - t0
  const t1 = Date.now(); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))); const frame = Date.now() - t1
  ok('gros résultat 5000 x 20 : tableau rendu en moins de 10 s, page réactive', render < 10000 && frame < 2000, `rendu ${render} ms, image suivante ${frame} ms`)
  await page.click('#bad >> [data-testid=qgi-free-run]'); await sleep(500)
  const txt = await page.evaluate(() => document.getElementById('bad').shadowRoot.textContent)
  ok('adaptateur hostile : le message d\'erreur de l\'hôte n\'est pas affiché', !/LEAK|internal\.invalid|Bearer/.test(txt), txt.slice(0, 120))
  ok('aucune erreur de page non attrapée', errs.length === 0, errs.join(';'))
  await ctx.close()
}
await browser.close(); server.kill()
console.log(bad ? `${bad} contrôle(s) en échec` : 'tous les contrôles passent'); process.exit(bad ? 1 : 0)
