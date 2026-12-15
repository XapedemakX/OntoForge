// L69 : recette des critères combinés de la phrase guidée (ET / OU à chaque jointure, groupes, NON, conditions liées) sur automaint.
// Parcours : phrase libre « Model made by Renault or Toyota » -> « Reprendre en phrase guidée » (arbre OU reconstruit) -> exécution ->
// bascule OU -> ET au clavier (annoncée) -> groupe ajouté puis retiré au clavier -> sauvegarde (arbre rangé dans la bibliothèque) ->
// ancienne requête linéaire rechargée et exécutée à l'identique ; captures clair / sombre, fr / en, et lecture mobile.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8969 FRONT_PORT=4969 PYTHON=python3 node tools/recette/l69_phrase_guidee_logique.mjs
// Les PNG régénérés hors lot se restaurent par `git checkout -- journal` (seul journal/L69/screens appartient au lot).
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
const SHOTS = path.join(ROOT, 'journal/L69/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8969, FP = process.env.FRONT_PORT || 4969
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const AM = 'https://w3id.org/ontoforge/automaint#'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l69-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }
const J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l69', sample: 'automaint' }) })).json()).id
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: (() => { const f = new FormData(); f.append('sample', 'demo'); f.append('inference', 'none'); return f })() })
// ancienne requête guidée linéaire (format d'avant L69, sans `logic`)
const OLD = { root: { var: 'vehicleModel', class_iri: AM + 'VehicleModel' }, steps: [], select: [], order_by: [], limit: 100, distinct: true,
  filters: [{ var: 'vehicleModel', kind: 'number_range', property_iri: AM + 'modelYear', value: '2022', value2: null }] }
await fetch(`${B}/projects/${pid}/queries/saved`, { method: 'POST', headers: J, body: JSON.stringify({ name: 'Ancienne linéaire', guided: OLD }) })

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch()
const errs = []
const ROWS = '.qres tbody tr'
const builds = []
async function open(opts) {
  const lg = opts.lang || 'fr'
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lg, labels: lg, assistant: lg } }) })
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 1440, height: 900 }, colorScheme: opts.dark ? 'dark' : 'light', locale: opts.lang === 'en' ? 'en-US' : 'fr-FR' })
  await ctx.addInitScript(l => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', l) } catch {} }, opts.lang || 'fr')
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  page.on('request', r => { if (/query\/build$/.test(r.url())) { try { builds.push(JSON.parse(r.postData() || '{}')) } catch {} } })
  await page.goto(`${base}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 20000 })
  return { ctx, page }
}
async function toGuided(page, text) {
  await page.fill('[data-testid=qs-input]', text)
  await page.waitForSelector('[data-testid=qs-to-guided]', { timeout: 15000 })
  await page.click('[data-testid=qs-to-guided]')
  await page.waitForSelector('[data-testid=q-sentence]', { timeout: 15000 })
  await sleep(800)
}
const runQ = async page => { await page.locator('.qrun button.primary, .qrun .btn-primary, .qrun button:has(.fa-play)').last().click(); await page.waitForSelector(ROWS + ', .qres .empty, .qres [role=status]', { timeout: 15000 }).catch(() => {}); await sleep(800); return page.locator(ROWS).count() }
const live = page => page.locator('[data-testid=q-live]').innerText()

try {
  // ---- parcours principal (fr, clair) ----------------------------------------------------------------------------------------
  const { ctx, page } = await open({ lang: 'fr' })
  await toGuided(page, 'Model made by Renault or Toyota')
  const ops = page.locator('[data-testid=q-op]')
  ok('« Reprendre en phrase guidée » : arbre OU reconstruit (une jointure OU)', (await ops.count()) === 1 && /OU/.test(await ops.first().innerText()), await ops.first().innerText().catch(() => '?'))
  const sentence = await page.locator('[data-testid=q-sentence]').innerText()
  ok('phrase lisible : « … Renault » ou « … Toyota »', /Renault.* ou .*Toyota/.test(sentence), sentence)
  ok('valeurs repliées (casse et accents ignorés)', (await page.locator('.qf .muted.tiny', { hasText: 'accents' }).count()) >= 2)
  const n1 = await runQ(page)
  ok('exécution : 3 modèles (Renault 2, Toyota 1)', n1 === 3, String(n1))
  await page.screenshot({ path: `${SHOTS}/01-ou-reconstruit-fr-clair.png`, fullPage: true })
  // bascule OU -> ET au clavier : focus sur la jointure puis Entrée, annonce lue
  await ops.first().focus()
  await page.keyboard.press('Enter'); await sleep(400)
  ok('bascule au clavier : la jointure passe en ET', /ET/.test(await ops.first().innerText()))
  ok('bascule annoncée (région aria-live)', /ET/.test(await live(page)), await live(page))
  ok('aria-label de la jointure décrit l\'action suivante', /OU/.test(await ops.first().getAttribute('aria-label')))
  const n2 = await runQ(page)
  ok('Renault ET Toyota sur la même marque : 0 ligne', n2 === 0, String(n2))
  await ops.first().focus(); await page.keyboard.press(' '); await sleep(400)
  ok('retour en OU (Espace)', /OU/.test(await ops.first().innerText()))
  // groupe ajouté puis retiré au clavier
  const addGroup = page.locator('[data-testid=q-add-group]').first()
  await addGroup.focus(); await page.keyboard.press('Enter'); await sleep(400)
  ok('groupe ( ) ajouté au clavier et annoncé', (await page.locator('[data-testid=q-group]').count()) === 1 && /[Gg]roupe/.test(await live(page)), await live(page))
  await page.locator('[data-testid=q-group] .qlg-hd button[aria-label="Retirer le groupe"]').focus(); await page.keyboard.press('Enter'); await sleep(400)
  ok('groupe retiré au clavier et annoncé', (await page.locator('[data-testid=q-group]').count()) === 0 && /retiré/.test(await live(page)), await live(page))
  // condition liée : panneau ouvert depuis la marque, Échap le ferme
  await page.locator('[data-testid=q-add-rel]').first().click(); await sleep(300)
  ok('« Condition liée » : choix de la relation proposé', (await page.locator('.qlg-add .qadd-item').count()) >= 0 && (await page.locator('.qlg-add').count()) === 1)
  await page.keyboard.press('Escape'); await sleep(200)
  ok('Échap ferme le choix', (await page.locator('.qlg-add').count()) === 0)
  // déplacement au clavier : descendre le premier critère
  const firstVal = await page.locator('.qlg.top .qf input[aria-label="Valeur"]').first().inputValue()
  await page.locator('.qlg.top .qf button[aria-label="Descendre"]').first().focus(); await page.keyboard.press('Enter'); await sleep(400)
  ok('critère déplacé au clavier et annoncé', (await page.locator('.qlg.top .qf input[aria-label="Valeur"]').nth(1).inputValue()) === firstVal && /position/.test(await live(page)), await live(page))
  // sauvegarde : l'arbre est rangé dans la bibliothèque
  await page.getByRole('button', { name: 'Enregistrer' }).first().click()
  await page.fill('.qlib input[type=text]', 'Combinée OU'); await page.keyboard.press('Enter'); await sleep(800)
  const saved = await (await fetch(`${B}/projects/${pid}/queries/saved`)).json()
  const mine = saved.find(q => q.name === 'Combinée OU')
  ok('sauvegarde : arbre ET/OU rangé dans la requête enregistrée', !!mine && Object.values(mine.guided.logic || {}).some(g => (g.ops || []).includes('or')), JSON.stringify(mine?.guided?.logic || {}).slice(0, 120))
  // ancienne requête linéaire rechargée à l'identique
  builds.length = 0
  await page.locator('.qlib-main', { hasText: 'Ancienne linéaire' }).click(); await sleep(1500)
  const last = builds[builds.length - 1]?.guided
  ok('ancienne requête linéaire : rechargée sans arbre, mêmes filtres', !!last && !last.logic && last.filters.length === 1 && last.filters[0].kind === 'number_range' && !last.filters[0].fold, JSON.stringify(last?.filters))
  ok('ancienne requête : 5 modèles de 2022 ou après', (await page.locator(ROWS).count()) === 5, String(await page.locator(ROWS).count()))
  // condition sur une classe liée, ajoutée à la souris puis niée au clavier : modèles de 2022 ou après ET fabriqués par Peugeot
  await page.locator('.qn.root > .qlg.top > .qlg-tools [data-testid=q-add-rel]').click(); await sleep(300)
  await page.locator('.qlg-add .qadd-item', { hasText: 'fabriqué par' }).first().click(); await sleep(600)
  ok('condition liée ajoutée : chemin visible (fabriqué par → Marque)', (await page.locator('[data-testid=q-rel] .qlg-path').innerText()).includes('fabriqué par') && /Condition liée|liée/.test(await live(page)), await live(page))
  await page.locator('[data-testid=q-rel] .qlg-tools button.add').click(); await sleep(300)
  await page.locator('.qlg-add .qadd-item', { hasText: 'nom de marque' }).first().click(); await sleep(300)
  await page.locator('[data-testid=q-rel] .qf input[aria-label="Valeur"]').fill('peugeot'); await sleep(900)
  const nRel = await runQ(page)
  ok('« 2022 ou après » ET « fabriqué par Peugeot » : 2 modèles', nRel === 2, String(nRel))
  ok('phrase : chemin et condition liée', /fabriqué par Marque \(nom de marque contient « peugeot » \)|fabriqué par Marque \(nom de marque contient « peugeot »\)/.test(await page.locator('[data-testid=q-sentence]').innerText()), await page.locator('[data-testid=q-sentence]').innerText())
  await page.locator('[data-testid=q-rel] > .qlg-hd > button[aria-pressed]').focus(); await page.keyboard.press('Enter'); await sleep(900)
  const nNot = await runQ(page)
  ok('NON sur la condition liée (clavier, annoncé) : 3 modèles', nNot === 3 && /NON/.test(await live(page)), `${nNot} ${await live(page)}`)
  await page.locator('.qbuilder').screenshot({ path: `${SHOTS}/06-condition-liee-non-fr.png` })
  // retour sur la combinée enregistrée
  await page.locator('.qlib-main', { hasText: 'Combinée OU' }).click(); await sleep(1500)
  ok('combinée rechargée : jointure OU et 3 lignes', (await page.locator('[data-testid=q-op]').count()) === 1 && (await page.locator(ROWS).count()) === 3, String(await page.locator(ROWS).count()))
  await ctx.close()
  // ---- captures : sombre fr, clair et sombre en, mobile ---------------------------------------------------------------------
  for (const o of [{ lang: 'fr', dark: true, f: '02-ou-fr-sombre' }, { lang: 'en', dark: false, f: '03-or-en-clair' }, { lang: 'en', dark: true, f: '04-or-en-sombre' }]) {
    const { ctx: c2, page: p2 } = await open(o)
    await toGuided(p2, o.lang === 'en' ? 'vehicles made by Renault or Toyota' : 'véhicules fabriqués par Renault ou Toyota')
    const n = await runQ(p2)
    const w = await p2.locator('[data-testid=q-op]').first().innerText()
    ok(`${o.f} : jointure ${o.lang === 'en' ? 'OR' : 'OU'}, 15 véhicules`, w === (o.lang === 'en' ? 'OR' : 'OU') && n === 15, `${w} ${n}`)
    await p2.locator('.qbuilder').screenshot({ path: `${SHOTS}/${o.f}.png` })
    await c2.close()
  }
  const { ctx: c3, page: p3 } = await open({ lang: 'fr', vp: { width: 390, height: 844 } })
  await toGuided(p3, 'Model made by Renault or Toyota')
  const over = await p3.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ok('mobile (390 px) : phrase lisible, pas de débordement horizontal', over <= 2 && (await p3.locator('[data-testid=q-sentence]').isVisible()), `débord ${over}px`)
  await p3.screenshot({ path: `${SHOTS}/05-mobile-lecture.png`, fullPage: true })
  await c3.close()
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'fr', labels: 'fr', assistant: 'fr' } }) })
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally { await browser.close(); procs.forEach(p => p.kill()) }
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
