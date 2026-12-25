// L100 : recette de la fiche d'un objet (écran Requêtes, projet automaint, données de démonstration, interface en français).
// Tableau, navigation et retour, phrase, graphe, recherche guidée (icône et « Chercher à partir de cet objet »), Devinette, téléphone.
// Backend jetable, front construit, ports uniques. Captures dans journal/L100/screens.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8900 FRONT_PORT=4900 PYTHON=python3 node tools/recette/l100_objets.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = path.join(ROOT, 'journal/L100'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8900), FP = +(process.env.FRONT_PORT || 4900)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })   // seulement les processus lancés ici
process.on('exit', killAll)
for (const port of [BP, FP]) {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
}
const d = mkdtempSync(path.join(tmpdir(), 'of-l100-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0', ONTOFORGE_LOCAL_STORE_SLOTS: '4' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const wait = async url => { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).ok) return } catch {} await sleep(500) } throw new Error('indisponible : ' + url) }
await Promise.all([wait(`http://127.0.0.1:${BP}/api/health`), wait(`http://127.0.0.1:${FP}`)])
const B = `http://127.0.0.1:${BP}/api`, J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Automaint', sample: 'automaint' }) })).json()).id
const fd = new FormData(); fd.append('sample', 'demo'); fd.append('inference', 'none')
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: fd })
await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'fr', labels: 'fr', assistant: 'fr' } }) })


const browser = await chromium.launch()
const out = []; const errs = []
const ok = (n, c, dd = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (dd ? ' :: ' + dd : '')) }
const open = async (o, scale = 1) => {
  const c = await browser.newContext({ locale: 'fr-FR', deviceScaleFactor: scale, ...o })
  await c.addInitScript(() => { try { for (const k of ['tour.done', 'tour.offer']) localStorage.setItem('ontoforge.' + k, '1'); localStorage.setItem('ontoforge.lang', 'fr'); localStorage.setItem('ontoforge.search.live', JSON.stringify({ live: false, delay: 100 })) } catch {} })
  const p = await c.newPage(); p.setDefaultTimeout(12000)
  p.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await p.goto(`http://127.0.0.1:${FP}/#/projet/${pid}/requetes`)
  await p.waitForSelector('[data-testid=qs-input]', { timeout: 30000 })
  return p
}
const ask = async (p, q) => { await p.fill('[data-testid=qs-input]', q); await p.keyboard.press('Enter'); await p.locator('.qres [data-testid=qobj-link]').first().waitFor() }
const loaded = p => p.locator('[data-testid=qobj][aria-busy=false]').waitFor()
const title = p => p.locator('[data-testid=qobj-label]').innerText()
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` })
const Q = 'ordres de réparation sur véhicules fabriqués par Toyota'
const desktop = async () => {
  const p = await open({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' })
  await ask(p, Q)
  const row = p.locator('.qtable tbody tr').first()
  await row.locator('[data-testid=qobj-link]').nth(1).click(); await loaded(p); await sleep(300)
  const veh = await title(p)
  ok('tableau : le véhicule cliqué ouvre sa fiche, avec son libellé', !/^veh_/.test(veh), veh)
  ok('fiche : attributs, liens et liens entrants', await p.locator('.qobj-part').count() === 3)
  ok('fiche à droite, résultats toujours visibles', await row.isVisible() && (await p.locator('.qobj').boundingBox()).x > (await p.locator('.qres').boundingBox()).x + 500)
  await shot(p, '1-tableau')
  const grp = p.locator('[data-testid=qobj-group][data-dir=in]').first(); const before = await grp.locator('li').count()
  if (await grp.locator('[data-testid=qobj-more]').count()) { await grp.locator('[data-testid=qobj-more]').click(); await p.waitForFunction(n => document.querySelectorAll('[data-testid=qobj-group][data-dir=in] li').length > n, before); ok('« Voir plus » ajoute des objets', true, `${before} -> ${await grp.locator('li').count()}`) }
  await p.locator('[data-testid=qobj-group][data-dir=out] [data-testid=qobj-item]').first().click()
  await p.waitForFunction(v => document.querySelector('[data-testid=qobj-label]')?.textContent !== v, veh); await loaded(p)
  ok('navigation vers un objet lié', true, await title(p)); await shot(p, '2-navigation')
  await p.locator('[data-testid=qobj-back]').click(); ok('retour à l’objet précédent', await title(p) === veh)
  await p.keyboard.press('Escape'); await sleep(100)
  ok('Échap ferme et rend le focus à la cellule', await p.locator('.qobj').count() === 0 && await row.locator('[data-testid=qobj-link]').nth(1).evaluate(e => e === document.activeElement))
  await p.locator('[data-testid=qs-reading] [data-testid=qobj-link]').first().click(); await loaded(p); await sleep(200)
  ok('phrase : « Toyota » ouvre la marque', await title(p) === 'Toyota', await title(p)); await shot(p, '3-phrase')
  await p.locator('[data-testid=qobj-close]').click()   // fiche fermée : le nœud touché peut être l'objet déjà ouvert
  await p.locator('.qres [role=tab]').nth(1).click(); await sleep(900)
  const b = await p.locator('.qgraph').boundingBox(); let hit = false
  for (let y = b.height - 20; y > 0 && !hit; y -= 14) for (let x = 20; x < b.width && !hit; x += 30) { await p.mouse.move(b.x + x, b.y + y); if (await p.locator('.qgraph').evaluate(e => e.style.cursor === 'pointer')) { await p.mouse.click(b.x + x, b.y + y); hit = true } }
  await sleep(500); await loaded(p); ok('graphe : un nœud ouvre sa fiche', hit && await p.locator('.qobj').count() === 1, await title(p)); await shot(p, '4-graphe')
  await p.locator('[data-testid=qobj-guided]').click(); await p.locator('.qchk-i.on').waitFor()
  ok('« Chercher à partir de cet objet » : recherche guidée remplie, fiche fermée', await p.locator('.qobj').count() === 0, (await p.locator('.qchk-i.on').first().innerText()))
  await p.locator('[data-testid=qchk-obj]').nth(1).click(); await loaded(p); await sleep(200)
  ok('valeur à cocher : l’icône ouvre la fiche sans cocher', await p.locator('.qchk-i.on').count() === 1, await title(p)); await shot(p, '5-guidee')
  await p.close()
}
const guess = async () => {
  const p = await open({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' })
  await p.getByRole('button', { name: 'Devinette' }).click()
  await p.locator('.ak select').first().selectOption({ label: await p.locator('.ak select option').filter({ hasText: /^Marque/ }).first().innerText() }).catch(() => {})
  await p.locator('[data-testid=ak-start]').click()
  for (let i = 0; i < 20 && !await p.locator('[data-testid=ak-cand]').count(); i++) { await p.locator('[data-testid=ak-yes]:not([disabled])').click({ timeout: 4000 }).catch(() => {}); await sleep(350) }
  await p.locator('[data-testid=ak-cand] [data-testid=qobj-link]').first().click(); await loaded(p); await sleep(200)
  ok('Devinette : l’objet trouvé ouvre sa fiche', true, await title(p)); await shot(p, '6-devinette'); await p.close()
}
const phone = async () => {
  const p = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }, 2)
  await ask(p, Q)
  await p.locator('.qcard [data-testid=qobj-link]').nth(1).tap(); await loaded(p); await sleep(300)
  const b = await p.locator('.qobj').boundingBox()
  ok('téléphone : plein écran, sans débordement', b.x === 0 && b.y === 0 && b.width === 390 && b.height === 844 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify(b))
  ok('téléphone : la fiche est au premier plan', await p.evaluate(() => [[195, 30], [195, 420], [195, 830], [350, 780]].every(([x, y]) => document.elementFromPoint(x, y)?.closest('.qobj'))))
  await shot(p, '7-telephone')
  await p.locator('[data-testid=qobj-close]').tap(); await sleep(150); ok('téléphone : fermer rend les résultats', await p.locator('.qobj').count() === 0); await p.close()
}
const onFail = async (f, e) => {
  ok(`exception ${f.name} : ` + e.message.split('\n').slice(0, 3).join(' '), false)
  if (process.env.DEBUG_DIR) for (const [n, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${process.env.DEBUG_DIR}/${f.name}-${n}.png` }).catch(() => {})
}
await Promise.all([desktop, guess, phone].map(f => f().catch(e => onFail(f, e))))
ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
await browser.close(); killAll()
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
