// L75 : recette des individus chargés à la demande (D-L75-01) sur automaint. Backend jetable, front buildé, ports uniques.
// Parcours : « vehicle model made by renault or toyota » -> 3 lignes ; SPARQL affiché avec VALUES et sans REGEX ; mots reconnus comme
// individus (marque visuelle) ; autocomplétion des individus de la classe attendue après « made by » ; mot inconnu : repli sur REGEX ;
// ambiguïté (deux marques « Renault » chargées dans le triplestore) : choix proposé, jamais deviné, puis VALUES ; « Rafraîchir » ;
// captures fr / en, clair / sombre ; aucune erreur JavaScript.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8975 FRONT_PORT=4975 PYTHON=python3 node tools/recette/l75_individus.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SHOTS = path.join(ROOT, 'journal/L75/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8975, FP = process.env.FRONT_PORT || 4975
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l75-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }
const J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l75', sample: 'automaint' }) })).json()).id
const form = f => { const x = new FormData(); for (const [k, v] of Object.entries(f)) x.append(k, v); return x }
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: form({ sample: 'demo', inference: 'none' }) })

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch()
const errs = []
async function open(opts) {
  const lg = opts.lang || 'en'
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lg, labels: lg, assistant: lg } }) })
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 1440, height: 900 }, colorScheme: opts.dark ? 'dark' : 'light', locale: lg === 'en' ? 'en-US' : 'fr-FR' })
  await ctx.addInitScript(l => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', l); localStorage.setItem('ontoforge.search.live', JSON.stringify({ live: true, delay: 100 })) } catch {} }, lg)
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`${base}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 20000 })
  return { ctx, page }
}
const ROWS = '[data-testid=qsearch] .qs-res .qtable tbody tr, [data-testid=qsearch] .qs-res .qcard'
const ask = async (page, text) => {
  await page.fill('[data-testid=qs-input]', text)
  await page.waitForFunction(t => document.querySelector('[data-testid=qs-reading]')?.textContent?.includes(t.split(' ').pop()), text, { timeout: 15000 }).catch(() => {})
  await sleep(1500)
}
const sparql = page => page.locator('[data-testid=qs-sparql]').innerText().catch(() => '')

try {
  const { ctx, page } = await open({ lang: 'en' })
  await ask(page, 'vehicle model made by renault or toyota')
  const n = await page.locator(ROWS).count()
  ok('« vehicle model made by renault or toyota » : 3 lignes', n === 3, String(n))
  const sp = await sparql(page)
  ok('SPARQL affiché : VALUES des deux marques, plus de REGEX', /VALUES \?brand \{\s*am:brand_renault am:brand_toyota\s*\}/.test(sp) && !/REGEX/.test(sp), sp.replace(/\s+/g, ' ').slice(0, 300))
  ok('mots reconnus comme individus (2, marqués)', (await page.locator('[data-testid=qs-reading] .qs-ind').count()) === 2)
  ok('notes : « reconnu comme individu » (en anglais)', /recognised as an individual/.test(await page.locator('[data-testid=qs-notes]').innerText().catch(() => '')))
  await page.screenshot({ path: `${SHOTS}/01-individus-en-clair.png`, fullPage: true })

  await page.fill('[data-testid=qs-input]', 'vehicle model made by ren'); await page.focus('[data-testid=qs-input]')
  await page.waitForSelector('.vc-opt.value', { timeout: 10000 }).catch(() => {})
  const opts = await page.locator('.vc-opt.value .vc-label').allInnerTexts()
  ok('autocomplétion après « made by » : les marques commençant par « ren » (Renault)', opts.includes('Renault'), JSON.stringify(opts))
  await page.screenshot({ path: `${SHOTS}/02-autocompletion-en.png` })
  await page.keyboard.press('Escape')

  await ask(page, 'vehicle model made by zorglub')
  const sp2 = await sparql(page)
  ok('mot inconnu : repli sur la recherche par texte (REGEX), aucun individu inventé', /REGEX/.test(sp2) && !/VALUES/.test(sp2) && (await page.locator('[data-testid=qs-reading] .qs-ind').count()) === 0)

  // ambiguïté : une seconde marque « Renault » dans le triplestore
  const ttl = '@prefix am: <https://w3id.org/ontoforge/automaint#> .\nam:brand_renault_bis a am:Brand ; am:brandName "Renault" .\n'
  const fd = new FormData(); fd.append('file', new Blob([ttl], { type: 'text/turtle' }), 'bis.ttl'); fd.append('inference', 'none')
  const lr = await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: fd })
  ok('chargement d\'une marque homonyme dans le triplestore', lr.ok, String(lr.status))
  await page.click('[data-testid=qs-ind-refresh]'); await sleep(500)
  await ask(page, 'vehicle model made by renault')
  ok('ambiguïté : choix proposé (2 candidats), jamais deviné', (await page.locator('[data-testid=qs-choice]').count()) === 2 && !/VALUES/.test(await sparql(page)))
  await page.screenshot({ path: `${SHOTS}/03-ambiguite-en.png`, fullPage: true })
  await page.locator('[data-testid=qs-choice]').first().click(); await sleep(2000)
  ok('choix fait : VALUES d\'un seul individu, plus de choix à faire', /VALUES \?brand \{\s*am:brand_renault\w*\s*\}/.test(await sparql(page)) && (await page.locator('[data-testid=qs-choices] [data-testid=qs-choice]').count()) <= 2 && (await page.locator('[data-testid=qs-reading] .qs-ind').count()) === 1)
  await ctx.close()

  for (const o of [{ lang: 'fr', dark: true, f: '04-individus-fr-sombre' }, { lang: 'en', dark: true, f: '05-individus-en-sombre' }]) {
    const { ctx: c2, page: p2 } = await open(o)
    await ask(p2, 'vehicle model made by toyota')
    const txt = await p2.locator('[data-testid=qs-notes]').innerText().catch(() => '')
    ok(`${o.f} : libellés ${o.lang}, individu reconnu`, (await p2.locator('[data-testid=qs-reading] .qs-ind').count()) === 1 && (o.lang === 'fr' ? /reconnu comme individu/.test(txt) : /recognised as an individual/.test(txt)), txt.slice(0, 120))
    await p2.locator('[data-testid=qsearch]').screenshot({ path: `${SHOTS}/${o.f}.png` })
    await c2.close()
  }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally { await browser.close(); procs.forEach(p => p.kill()) }
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
