// L67 : recette des correctifs de la recherche directe sur l'exemple livré automaint (phrases réelles de Jerem, fr et en, fautes et mots
// vides), source locale par défaut, démo chargée depuis la barre, résultats progressifs, « made by renault », phrase guidée -> recherche,
// autocomplétion du SPARQL libre. Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8967 FRONT_PORT=4967 PYTHON=python3 node tools/recette/l67_recherche_automaint.mjs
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
const SHOTS = path.join(ROOT, 'journal/L67/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8967, FP = process.env.FRONT_PORT || 4967
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l67-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'l67', sample: 'automaint' }) })).json()).id

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch()
const errs = []
const OPTS = '[data-testid=qsearch] [role=listbox]:not([hidden]) [role=option]'
const ROWS = '[data-testid=qsearch] .qres tbody tr'
const rows = async page => page.locator(ROWS).count()
const settle = async (page, ms = 1200) => { await sleep(ms); await page.waitForFunction(() => !document.querySelector('[data-testid=qsearch] [aria-busy=true]'), null, { timeout: 15000 }).catch(() => {}) }
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`${base}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 20000 })
  // 1. un seul point d'entrée, source locale par défaut
  ok('mode « Recherche » par défaut : la phrase guidée n\'est pas affichée', (await page.locator('input[placeholder="Chercher une classe"]').count()) === 0)
  ok('source par défaut : triplestore local', /local/i.test(await page.locator('[data-testid=qs-source]').innerText()), await page.locator('[data-testid=qs-source]').innerText())
  // 2. autocomplétion sur la phrase de Jerem (en), mot en cours, fautes
  const inp = '[data-testid=qs-input]'
  await page.click(inp); await page.keyboard.type("i'm looking for v", { delay: 30 })
  await page.waitForSelector(OPTS, { timeout: 5000 })
  ok('« v » (1 lettre, après des mots vides) : Véhicule proposé', /V[ée]hicule/.test((await page.locator(OPTS).allInnerTexts()).join(' ')))
  await page.keyboard.type('ehicules', { delay: 30 }); await sleep(300)
  ok('« vehicules » (pluriel français) : Véhicule toujours proposé', /V[ée]hicule/.test((await page.locator(OPTS).allInnerTexts()).join(' ')))
  await page.keyboard.type(' with fu', { delay: 30 }); await sleep(300)
  ok('« fu » : Carburant / Fuel type proposé', /Carburant|Fuel/.test((await page.locator(OPTS).allInnerTexts()).join(' ')))
  await page.keyboard.type('el engine', { delay: 30 }); await settle(page)
  await page.screenshot({ path: `${SHOTS}/01-phrase-en-autocompletion.png` })
  ok('aucun mot non reconnu dans la phrase de Jerem', (await page.locator('[data-testid=qs-unmatched]').count()) === 0)
  // 3. direct sans données : message explicite et démo depuis la barre
  await page.check('[data-testid=qs-live]'); await settle(page)
  await page.waitForSelector('[data-testid=qs-nodata]', { timeout: 10000 })
  ok('triplestore local vide : message explicite (jamais de silence)', true)
  await page.screenshot({ path: `${SHOTS}/02-local-vide-message.png` })
  await page.click('[data-testid=qs-demo]')
  await page.waitForSelector(ROWS, { timeout: 60000 }); await settle(page)
  ok('démo chargée depuis la barre : résultats en direct', (await rows(page)) > 0, String(await rows(page)))
  // 4. français avec fautes et mots vides
  await page.fill(inp, ''); await page.click(inp); await page.keyboard.type('je cherche les vehicule avec un moteur diesel', { delay: 15 }); await settle(page)
  ok('fr : « je cherche les vehicule avec un moteur diesel » : résultats, rien de non reconnu', (await rows(page)) > 0 && (await page.locator('[data-testid=qs-unmatched]').count()) === 0, String(await rows(page)))
  // 5. résultats progressifs : quels modèles -> fabriqués par -> renault
  await page.fill(inp, ''); await page.click(inp)
  await page.keyboard.type('quels modèles', { delay: 20 }); await settle(page)
  const n1 = await rows(page)
  await page.keyboard.type(' sont fabriqués par', { delay: 20 }); await settle(page)
  const n2 = await rows(page), c2 = await page.locator('[data-testid=qsearch] .qres thead th').count()
  await page.keyboard.type(' renault ?', { delay: 20 }); await settle(page)
  const n3 = await rows(page)
  ok('progressif : tous les modèles, puis fabricant en colonne, puis filtré sur renault', n1 > 0 && n2 === n1 && c2 === 2 && n3 > 0 && n3 < n1, `${n1} -> ${n2} (${c2} colonnes) -> ${n3}`)
  ok('« renault » reconnu comme valeur (pas de mot non reconnu)', (await page.locator('[data-testid=qs-unmatched]').count()) === 0)
  await page.screenshot({ path: `${SHOTS}/03-progressif-renault.png` })
  await page.keyboard.type(' zzqx', { delay: 20 }); await settle(page)
  ok('mot inconnu en plus : derniers résultats conservés et indiqués', (await page.locator('[data-testid=qs-kept]').count()) === 1 && (await rows(page)) === n3, String(await rows(page)))
  // 6. anglais : which model is made by renault ?
  await page.fill(inp, ''); await page.click(inp); await page.keyboard.type('which model is made by renault ?', { delay: 15 }); await settle(page)
  ok('en : « which model is made by renault ? » : modèles filtrés', (await rows(page)) === n3 && (await page.locator('[data-testid=qs-unmatched]').count()) === 0, String(await rows(page)))
  // 7. aucune correspondance : « essayez : »
  await page.fill(inp, ''); await page.click(inp); await page.keyboard.type('qqqqq', { delay: 15 }); await settle(page)
  ok('rien de reconnu : message et propositions « Essayez : »', (await page.locator('[data-testid=qs-nomatch]').count()) === 1 && (await page.locator('[data-testid=qs-try] button').count()) > 0)
  await page.screenshot({ path: `${SHOTS}/04-essayez.png` })
  // 8. phrase tapée dans la phrase guidée : renvoi vers la recherche
  await page.click('.qmode button:has-text("Recherche guidée")')
  await page.fill('input[placeholder="Chercher une classe"]', 'vehicules with fuel engine')
  await page.click('[data-testid=q-root-tosearch]')
  ok('phrase guidée : une phrase part dans la recherche libre', (await page.inputValue(inp)) === 'vehicules with fuel engine')
  // 9. SPARQL libre : autocomplétion
  await page.click('.qmode button:has-text("SPARQL libre")')
  await page.click('.qfree .cm-content'); await page.keyboard.press('Control+End'); await page.keyboard.type('\n# am:Vehicl', { delay: 30 })
  await page.waitForSelector('.cm-tooltip-autocomplete', { timeout: 5000 }).catch(() => {})
  const tip = await page.locator('.cm-tooltip-autocomplete').allInnerTexts().catch(() => [])
  ok('SPARQL libre : « am:Vehicl » propose am:Vehicle', /am:Vehicle/.test(tip.join(' ')), tip.join(' ').slice(0, 120))
  await page.screenshot({ path: `${SHOTS}/05-sparql-autocompletion.png` })
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally { await browser.close(); procs.forEach(p => p.kill()) }
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
