// L74 : recette des requêtes prédéfinies et des endpoints nommés (configuration d'instance) sur automaint.
// Configuration : copie de qgi/contracts/examples/ontoforge-instance.automaint.yaml (+ predefined-queries.example.json) dans le dossier
// des données de l'instance jetable, plus une entrée volontairement invalide (endpoint vers une adresse de métadonnées) pour vérifier
// qu'elle est ignorée avec un avertissement visible. Parcours : menu groupé -> requête paramétrée (défaut Renault : 2, toyota : 1)
// -> requête à exécution automatique (14 marques) -> valeur du vocabulaire (Diesel : 10) -> contrôle d'un champ invalide -> sélecteur
// d'endpoint nommé (endpoint HTTP d'exemple injoignable : erreur lisible, sans hôte) -> administration (avertissement avec chemin
// et ligne, rechargement) -> sans configuration : écran inchangé ; captures clair / sombre, fr / en, mobile lecture.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8974 FRONT_PORT=4974 PYTHON=python3 node tools/recette/l74_predefinies.mjs
// Les PNG régénérés hors lot se restaurent par `git checkout -- journal` (seul journal/L74/screens appartient au lot).
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SHOTS = path.join(ROOT, 'journal/L74/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8974, FP = process.env.FRONT_PORT || 4974
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const EX = path.join(ROOT, 'qgi/contracts/examples')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l74-'))
// configuration d'exemple + une entrée invalide (ignorée, avertissement attendu)
const cfgText = readFileSync(path.join(EX, 'ontoforge-instance.automaint.yaml'), 'utf8').replace('default_endpoint: project-store',
  '  - id: metadata\n    labels: { fr: "Interdit", en: "Forbidden" }\n    kind: sparql-http\n    url: "http://169.254.169.254/latest/meta-data/"\n\ndefault_endpoint: project-store')
writeFileSync(path.join(data, 'query-config.yaml'), cfgText)
copyFileSync(path.join(EX, 'predefined-queries.example.json'), path.join(data, 'predefined-queries.example.json'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }
const J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l74', sample: 'automaint' }) })).json()).id
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: (() => { const f = new FormData(); f.append('sample', 'demo'); f.append('inference', 'none'); return f })() })

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch()
const errs = []
const ROWS = '[data-testid=qp] .qres tbody tr, [data-testid=qp] .qres .qcard'
async function open(opts) {
  const lg = opts.lang || 'fr'
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lg, labels: lg, assistant: lg } }) })
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 1440, height: 900 }, colorScheme: opts.dark ? 'dark' : 'light', locale: lg === 'en' ? 'en-US' : 'fr-FR' })
  await ctx.addInitScript(l => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', l) } catch {} }, lg)
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`${base}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 20000 })
  return { ctx, page }
}
const rows = async page => { await page.waitForSelector(`${ROWS}, [data-testid=qp] .qres .empty, [data-testid=qp] .qres [role=alert], [data-testid=qp] .notice.error`, { timeout: 15000 }).catch(() => {}); await sleep(500); return page.locator(ROWS).count() }
const pick = async (page, id) => { await page.selectOption('[data-testid=qp-select]', id); await sleep(400) }

try {
  const st = await (await fetch(B + '/admin/query-config')).json()
  ok('configuration chargée : 4 requêtes, 2 endpoints, 1 avertissement (adresse de métadonnées ignorée)', st.queries === 4 && st.endpoints.length === 2 && st.warnings.length === 1 && st.warnings[0].path === '/endpoints/2/url' && st.warnings[0].line > 0,
    JSON.stringify(st.warnings))
  // ---- parcours principal (fr, clair) ----------------------------------------------------------------------------------------
  const { ctx, page } = await open({ lang: 'fr' })
  await page.waitForSelector('[data-testid=qp]', { timeout: 15000 })
  ok('panneau « Requêtes prédéfinies » affiché', await page.locator('#qp-title').innerText().then(s => /prédéfinies/.test(s)))
  ok('menu groupé (optgroup par groupe)', (await page.locator('[data-testid=qp-select] optgroup').count()) === 3)
  ok('sélecteur d\'endpoint nommé (2 endpoints, sans URL)', (await page.locator('[data-testid=qp-endpoint] option').count()) === 2 && !(await page.locator('[data-testid=qp-endpoint]').innerText()).includes('example.org'))
  ok('avertissement de configuration visible (administrateur)', await page.locator('[data-testid=qp-warnings]').isVisible())
  await pick(page, 'models_by_brand')
  ok('formulaire : paramètre « Marque » prérempli (Renault)', (await page.inputValue('[data-testid=qp-param-brand]')) === 'Renault' && (await page.locator('label[for=qp-brand]').innerText()).includes('Marque'))
  await page.click('[data-testid=qp-run]')
  const n1 = await rows(page)
  ok('Modèles d\'une marque (Renault) : 2', n1 === 2, String(n1))
  await page.fill('[data-testid=qp-param-brand]', 'toyota'); await page.press('[data-testid=qp-param-brand]', 'Enter')
  const n2 = await rows(page)
  ok('clavier : Entrée dans le champ exécute ; toyota : 1', n2 === 1, String(n2))
  await page.screenshot({ path: `${SHOTS}/01-parametree-fr-clair.png`, fullPage: true })
  await page.fill('[data-testid=qp-param-brand]', ''); await page.press('[data-testid=qp-param-brand]', 'Enter'); await sleep(300)
  ok('champ obligatoire vide : erreur annoncée, rien n\'est exécuté', (await page.locator('.qpre-err[role=alert]').count()) === 1 && (await page.getAttribute('[data-testid=qp-param-brand]', 'aria-invalid')) === 'true')
  await pick(page, 'brands')
  const n3 = await rows(page)
  ok('exécution automatique : 14 marques', n3 === 14, String(n3))
  await pick(page, 'vehicles_by_fuel')
  ok('valeur du vocabulaire : liste (Diesel présent)', (await page.locator('[data-testid=qp-param-fuel] option', { hasText: 'Diesel' }).count()) === 1)
  await page.selectOption('[data-testid=qp-param-fuel]', { label: 'Diesel' }); await page.click('[data-testid=qp-run]')
  const n4 = await rows(page)
  ok('Véhicules diesel : 10', n4 === 10, String(n4))
  await pick(page, 'repair_orders_since')
  ok('requête liée à son endpoint : sélecteur verrouillé', await page.locator('[data-testid=qp-endpoint]').isDisabled())
  await page.click('[data-testid=qp-run]')
  const n5 = await rows(page)
  ok('ordres depuis 2025-01-01 (date typée) : 120', n5 === 120, String(n5))
  // endpoint HTTP d'exemple : injoignable dans la recette ; erreur lisible, ni hôte ni adresse
  await pick(page, 'brands'); await rows(page)
  await page.selectOption('[data-testid=qp-endpoint]', 'catalogue'); await page.click('[data-testid=qp-run]'); await sleep(7000)
  const errText = await page.locator('[data-testid=qp] .qres').innerText().catch(() => '')
  ok('endpoint HTTP injoignable : erreur affichée sans hôte ni adresse', /catalogue/.test(errText) && !/example\.org|\d+\.\d+\.\d+\.\d+/.test(errText), errText.slice(0, 160))
  await page.selectOption('[data-testid=qp-endpoint]', 'project-store')
  // le reste de l'écran est inchangé : recherche libre toujours là
  ok('recherche libre toujours présente', await page.locator('[data-testid=qs-input]').isVisible())
  await ctx.close()
  // ---- administration ---------------------------------------------------------------------------------------------------------
  {
    const { ctx: ca, page: pa } = await open({ lang: 'fr' })
    await pa.goto(`${base}/#/administration`); await sleep(1200)
    const tab = pa.getByRole('tab', { name: 'Requêtes' }).or(pa.getByRole('button', { name: 'Requêtes' }))
    if (await tab.count()) { await tab.first().click(); await sleep(800) }
    const has = await pa.locator('[data-testid=adm-qcfg]').count()
    ok('administration › Requêtes : avertissement avec fichier, ligne et chemin (ou écran réservé sans authentification)', has === 0 || /query-config\.yaml:\d+ \/endpoints\/2\/url/.test(await pa.locator('[data-testid=adm-qcfg-warnings]').innerText()))
    await ca.close()
  }
  // ---- captures : sombre fr, clair et sombre en, mobile ---------------------------------------------------------------------
  for (const o of [{ lang: 'fr', dark: true, f: '02-fr-sombre' }, { lang: 'en', dark: false, f: '03-en-clair' }, { lang: 'en', dark: true, f: '04-en-sombre' }]) {
    const { ctx: c2, page: p2 } = await open(o)
    await p2.waitForSelector('[data-testid=qp]', { timeout: 15000 })
    await pick(p2, 'models_by_brand')
    await p2.click('[data-testid=qp-run]')
    const n = await rows(p2)
    const title = await p2.locator('#qp-title').innerText()
    ok(`${o.f} : libellés ${o.lang}, 2 modèles`, n === 2 && (o.lang === 'en' ? /Predefined/.test(title) && (await p2.locator('label[for=qp-brand]').innerText()).includes('Brand') : /prédéfinies/.test(title)), `${title} ${n}`)
    await p2.locator('[data-testid=qp]').screenshot({ path: `${SHOTS}/${o.f}.png` })
    await c2.close()
  }
  const { ctx: c3, page: p3 } = await open({ lang: 'fr', vp: { width: 390, height: 844 } })
  await p3.waitForSelector('[data-testid=qp]', { timeout: 15000 })
  await pick(p3, 'brands')
  const nm = await rows(p3)
  const over = await p3.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ok('mobile (390 px) : exécution automatique lisible, pas de débordement horizontal', nm === 14 && over <= 2, `${nm} lignes, débord ${over}px`)
  await p3.screenshot({ path: `${SHOTS}/05-mobile-lecture.png`, fullPage: true })
  await c3.close()
  // ---- sans configuration : écran inchangé ------------------------------------------------------------------------------------
  renameSync(path.join(data, 'query-config.yaml'), path.join(data, 'query-config.yaml.off'))
  await fetch(B + '/admin/query-config/reload', { method: 'POST' })
  const { ctx: c4, page: p4 } = await open({ lang: 'fr' })
  await sleep(1500)
  ok('sans fichier de configuration : aucun panneau ni avertissement', (await p4.locator('[data-testid=qp], [data-testid=qp-warnings]').count()) === 0)
  await c4.close()
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'fr', labels: 'fr', assistant: 'fr' } }) })
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally { await browser.close(); procs.forEach(p => p.kill()) }
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
