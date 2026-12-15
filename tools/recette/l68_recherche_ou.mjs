// L68 : recette de la disjonction de valeurs (« made by Renault or Toyota », « fabriqués par Renault ou Toyota »), sur automaint ; chaque SPARQL
// renvoyé par le direct est revalidé par le serveur (/queries/translate). Dérivée de la recette L67.
// (en-tête L67 :) recette des correctifs de la recherche directe sur l'exemple livré automaint (phrases réelles de Jerem, fr et en, fautes et mots
// vides), source locale par défaut, démo chargée depuis la barre, résultats progressifs, « made by renault », phrase guidée -> recherche,
// autocomplétion du SPARQL libre. Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8968 FRONT_PORT=4968 PYTHON=python3 node tools/recette/l68_recherche_ou.mjs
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
const SHOTS = path.join(ROOT, 'journal/L68/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8968, FP = process.env.FRONT_PORT || 4968
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l68-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'l68', sample: 'automaint' }) })).json()).id

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: (() => { const f = new FormData(); f.append('sample', 'demo'); f.append('inference', 'none'); return f })() })
const browser = await chromium.launch()
const errs = [], sparqls = []
const ROWS = '[data-testid=qsearch] .qres tbody tr'
const settle = async (page, ms = 1300) => { await sleep(ms); await page.waitForFunction(() => !document.querySelector('[data-testid=qsearch] [aria-busy=true]'), null, { timeout: 15000 }).catch(() => {}) }
const roleOf = (page, w) => page.locator('[data-testid=qs-reading] mark', { hasText: w }).first().getAttribute('class')
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  page.on('response', async r => { if (/query\/search\/live$/.test(r.url())) { try { const j = await r.json(); if (j.sparql) sparqls.push(j.sparql) } catch {} } })
  await page.goto(`${base}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 20000 })
  await page.check('[data-testid=qs-live]')
  const inp = '[data-testid=qs-input]'
  await page.click(inp); await page.keyboard.type('Model made by Renault', { delay: 20 }); await settle(page)
  const n1 = await page.locator(ROWS).count()
  await page.keyboard.type(' or Toyota', { delay: 20 }); await settle(page)
  const n2 = await page.locator(ROWS).count()
  ok('« … made by Renault » puis « … or Toyota » : jamais moins de lignes', n1 > 0 && n2 >= n1, `${n1} -> ${n2}`)
  ok('Toyota coloré comme valeur, pas « non reconnu »', /qs-r-text/.test(await roleOf(page, 'Toyota')) && (await page.locator('[data-testid=qs-unmatched]').count()) === 0, await roleOf(page, 'Toyota'))
  ok('« or » marqué comme connecteur du filtre', /qs-r-operator/.test(await roleOf(page, 'or')))
  const sp = await page.locator('[data-testid=qs-sparql]').innerText()
  ok('une seule condition REGEX avec alternance', (sp.match(/REGEX\(/g) || []).length === 1 && /\|/.test(sp))
  await page.screenshot({ path: `${SHOTS}/01-renault-or-toyota.png` })
  await page.keyboard.type(', Peugeot', { delay: 20 }); await settle(page)
  const n3 = await page.locator(ROWS).count()
  ok('« …, Peugeot » : liste de trois valeurs, lignes en plus', n3 > n2, `${n2} -> ${n3}`)
  await page.fill(inp, ''); await page.click(inp); await page.keyboard.type('modèles fabriqués par Renault ou Peugeot', { delay: 20 }); await settle(page)
  ok('fr : « modèles fabriqués par Renault ou Peugeot »', (await page.locator(ROWS).count()) === n3 - (n2 - n1) || (await page.locator(ROWS).count()) > n1, String(await page.locator(ROWS).count()))
  await page.fill(inp, ''); await page.click(inp); await page.keyboard.type('models made by Renault and Peugeot', { delay: 20 }); await settle(page)
  ok('« and » entre valeurs : « l\'une des valeurs », note discrète', (await page.locator('[data-testid=qsearch] .qs-notes li').count()) === 1 && (await page.locator(ROWS).count()) > n1)
  await page.screenshot({ path: `${SHOTS}/02-and-note.png` })
  await page.fill(inp, ''); await page.click(inp); await page.keyboard.type('engines diesel or electric', { delay: 20 }); await settle(page)
  ok('valeurs connues de la même classe : l\'une ou l\'autre', (await page.locator(ROWS).count()) > 0, String(await page.locator(ROWS).count()))
  // R6 : un mot non compris ne remplace pas des résultats valides ; note visible
  await page.fill(inp, ''); await page.click(inp); await page.keyboard.type('Model made by Renault or Toyota', { delay: 20 }); await settle(page)
  const nOk = await page.locator(ROWS).count()
  await page.fill(inp, 'modèles de Toyota'); await settle(page)
  ok('« modèles de Toyota » (non compris) : résultats précédents gardés, note visible', (await page.locator('[data-testid=qs-kept]').count()) === 1 && (await page.locator(ROWS).count()) === nOk && /Toyota/.test(await page.locator('[data-testid=qs-notes]').innerText()), String(await page.locator(ROWS).count()))
  await page.screenshot({ path: `${SHOTS}/03-non-compris-garde.png` })
  // B3 : la valeur porte sur la cible de la relation (pas sur le garage)
  await page.fill(inp, 'repair orders concerning vehicles made by Toyota'); await settle(page, 1800)
  const sp2 = await page.locator('[data-testid=qs-sparql]').innerText()
  ok('« repair orders concerning vehicles made by Toyota » : filtre sur la marque via madeBy', /madeBy/.test(sp2) && !/garage/i.test(sp2) && (await page.locator(ROWS).count()) > 0)
  await page.fill(inp, 'brand Toyota'); await settle(page)
  ok('« brand Toyota » : une marque', (await page.locator(ROWS).count()) === 1, String(await page.locator(ROWS).count()))
  await page.fill(inp, 'repair orders opened after 2025'); await settle(page, 1800)
  ok('« opened after 2025 » : borne au 1er janvier 2026, sans 23:59:59', /2026-01-01T00:00:00/.test(await page.locator('[data-testid=qs-sparql]').innerText()))
  // chaque SPARQL reçu du direct est revalidé par le serveur
  let bad = 0
  for (const q of sparqls) { const r = await fetch(`${B}/projects/${pid}/queries/translate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sparql: q, target: 'neo4j' }) }); if (r.status !== 200) bad++ }
  ok(`tous les SPARQL du direct se parsent (${sparqls.length})`, sparqls.length > 5 && bad === 0, `${bad} refusé(s)`)
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally { await browser.close(); procs.forEach(p => p.kill()) }
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
