// Devinette : parcours dans un vrai navigateur (Chromium, Playwright), démo locale sous CSP stricte, exécuteur en page (aucun
// accès externe) avec des libellés hostiles. Clavier, fil modifiable, retour, recherche guidée, 320 px, cibles de 44 px.
// Usage : cd qgi/packages/ui && npm run build && QGI_DEMO_PORT=5986 node test/guess_browser.test.mjs   (sortie : OK / KO)
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
let chromium
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/home/claude/.npm-global/lib/node_modules/playwright']) { try { ({ chromium } = require(p)); break } catch {} }
const UI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = process.env.QGI_DEMO_PORT || 5986
const BASE = `http://127.0.0.1:${PORT}`
const server = spawn(process.execPath, [path.join(UI, 'scripts/serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(PORT) }, stdio: 'ignore' })
process.on('exit', () => server.kill())
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/demo/')).ok) break } catch {} await sleep(200) }
let bad = 0
const ok = (n, c, d = '') => { if (!c) bad++; console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + String(d).slice(0, 300) : '')) }
const browser = await chromium.launch()

async function open(width, scheme = 'light') {
  const ctx = await browser.newContext({ viewport: { width, height: 800 } })
  const page = await ctx.newPage()
  const external = []; const errs = []
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective)) })
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) external.push(r.url()) })
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(`${BASE}/demo/`)
  await page.waitForFunction(() => window.__qgiDemoReady)
  await page.evaluate(async (scheme) => {
    const m = await import('/qgi-view.js')
    const vocab = await (await fetch('/demo/data/vocabulary.json')).json()
    const AM = 'https://w3id.org/ontoforge/automaint#'
    const HOSTILE = '<img src=x onerror="window.__qgiPwned=1">'
    const uri = (v) => ({ type: 'uri', value: v })
    const lit = (v) => ({ type: 'literal', value: v })
    const rows = []
    for (let i = 0; i < 12; i++) {
      const s = uri(AM + 'm' + String(i).padStart(2, '0'))
      rows.push([{ s, p: uri(AM + 'modelName'), o: lit(i === 5 ? HOSTILE : 'Modèle ' + i) }, { s, p: uri(AM + 'modelYear'), o: lit(String(2000 + i)) },
        { s, p: uri(AM + 'madeBy'), o: uri(AM + 'brand' + (i % 3)) }])
    }
    const run = async (q) => {
      let out = []
      if (q.includes('COUNT(')) out = [{ n: lit(String(rows.length)) }]
      else if (/SELECT \?s \?p \?o/.test(q)) { const [, size, off] = /LIMIT (\d+) OFFSET (\d+)/.exec(q); out = rows.slice(+off, +off + +size).flat() }
      else out = [0, 1, 2].map((b) => ({ s: uri(AM + 'brand' + b), p: uri('http://www.w3.org/2000/01/rdf-schema#label'), l: lit(b === 1 ? HOSTILE : 'Marque ' + b) }))
      return { columns: Object.keys(out[0] ?? {}), rows: out, truncated: false }
    }
    m.registerAdapters('guess', { vocabulary: { load: async () => vocab }, executor: { kind: 'sparql', run } })
    const el = document.createElement('qgi-view')
    el.id = 'g'
    window.__events = []
    el.addEventListener('qgi-query-change', (e) => window.__events.push(e.detail))
    el.config = { contract_version: '0.4.0', modes: ['guess', 'guided', 'free'], theme: { scheme }, providers: { vocabulary: 'guess', executor: 'guess' } }
    document.querySelector('main').replaceChildren(el)
  }, scheme)
  await page.waitForSelector('#g [data-testid=qgi-guess-start]')
  return { ctx, page, external, errs }
}
const tid = (id) => `#g [data-testid=${id}]`
const state = (page) => page.locator(tid('qgi-guess')).getAttribute('data-state')
const measure = (page) => page.evaluate(() => {
  const sr = document.getElementById('g').shadowRoot
  const small = [...sr.querySelectorAll('button,select,summary,[role=tab]')].filter((e) => e.getClientRects().length)
    .map((e) => [e.textContent.trim().slice(0, 20), Math.round(e.getBoundingClientRect().height), Math.round(e.getBoundingClientRect().width)]).filter(([, h, w]) => h < 44 || w < 44)
  return { over: document.documentElement.scrollWidth - window.innerWidth, inner: sr.querySelector('.qgi-root').scrollWidth - sr.querySelector('.qgi-root').clientWidth,
    small, active: sr.querySelectorAll('img,script,iframe,a[href]').length, pwned: window.__qgiPwned ?? null, csp: window.__csp }
})

for (const [width, scheme] of [[320, 'dark'], [1280, 'light']]) {
  const { ctx, page, external, errs } = await open(width, scheme)
  await page.selectOption(tid('qgi-guess-class'), 'https://w3id.org/ontoforge/automaint#VehicleModel')
  await page.click(tid('qgi-guess-start'))
  await page.waitForSelector(tid('qgi-guess-question'), { timeout: 5000 }).catch(async () => { throw new Error(await page.evaluate(() => document.getElementById('g').shadowRoot.textContent)) })
  const first = await page.textContent(tid('qgi-guess-question'))
  let m = await measure(page)
  ok(`${width}px question : pas de débordement, cibles de 44 px`, m.over <= 0 && m.inner <= 0 && !m.small.length, JSON.stringify(m))
  await page.locator(tid('qgi-guess-yes')).focus()
  await page.keyboard.press('o'); await page.keyboard.press('?'); await page.keyboard.press('n')
  ok(`${width}px clavier O, ?, N : trois réponses`, (await page.locator('#g .qgi-guess-thread > li').count()) === 3, await state(page))
  await page.click(tid('qgi-guess-back'))
  ok(`${width}px retour : deux réponses`, (await page.locator('#g .qgi-guess-thread > li').count()) === 2)
  await page.click(tid('qgi-guess-chg-0-no'))
  ok(`${width}px réponse modifiée`, (await page.getAttribute(tid('qgi-guess-chg-0-no'), 'aria-pressed')) === 'true')
  for (let i = 0; i < 12 && (await state(page)) === 'question'; i++) await page.click(tid('qgi-guess-yes'))
  const end = await state(page)
  ok(`${width}px fin de partie`, ['found', 'few', 'none'].includes(end), end)
  await page.click(tid('qgi-guess-restart'))
  await page.click(tid('qgi-guess-start'))
  await page.waitForSelector(tid('qgi-guess-question'))
  ok(`${width}px recommencer : même première question`, (await page.textContent(tid('qgi-guess-question'))) === first)
  await page.click(tid('qgi-guess-yes'))
  await page.click('#g [data-testid=qgi-guess-sparql] summary')
  m = await measure(page)
  ok(`${width}px fil et SPARQL ouverts : pas de débordement, cibles de 44 px`, m.over <= 0 && m.inner <= 0 && !m.small.length, JSON.stringify(m))
  const ev = await page.evaluate(() => window.__events.at(-1))
  ok(`${width}px qgi-query-change : mode guess avec SPARQL`, ev?.mode === 'guess' && /SELECT/.test(ev.sparql), JSON.stringify(ev))
  await page.click(tid('qgi-guess-open'))
  ok(`${width}px ouverture en recherche guidée`, (await page.getAttribute(tid('qgi-tab-guided'), 'aria-selected')) === 'true')
  await page.click(tid('qgi-tab-guess'))
  ok(`${width}px la partie survit au changement d'onglet`, (await page.locator('#g .qgi-guess-thread > li').count()) === 1)
  m = await measure(page)
  ok(`${width}px libellés hostiles : texte seulement, aucune violation CSP`, m.pwned === null && m.active === 0 && !m.csp.length, JSON.stringify(m))
  ok(`${width}px aucune requête externe, aucune erreur`, !external.length && !errs.length, external.concat(errs).join(','))
  await ctx.close()
}
await browser.close()
server.kill()
console.log(bad ? `${bad} KO` : 'tout OK')
process.exit(bad ? 1 : 0)
