// L77 : recette de la « Devinette » (Akinator). Backends jetables, front buildé, ports uniques, démo automaint. Depuis L85 la Devinette est
// active par défaut : APRÈS = ONTOFORGE_AKINATOR vide (défaut), COUPÉ = ONTOFORGE_AKINATOR=0.
// Parcours : drapeau coupé -> pas d'onglet ; défaut -> onglet, présent dès l'affichage de l'écran (pas d'onglet qui surgit) ; retrouver model_clio puis model_yaris_h par questions (oracle qui
// connaît l'élément) ; « je ne sais pas », retour, modification d'une réponse, aucun candidat, SPARQL, reprise en phrase guidée ;
// clavier ; captures (clair / sombre, bureau / mobile, fr / en).
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8977 FRONT_PORT=4977 OFF_BACKEND_PORT=8978 OFF_FRONT_PORT=4978 node tools/recette/l77_akinator.mjs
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
const SHOTS = path.join(ROOT, 'journal/L77/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8977, FP = process.env.FRONT_PORT || 4977, OBP = process.env.OFF_BACKEND_PORT || 8978, OFP = process.env.OFF_FRONT_PORT || 4978
const PY = process.env.PYTHON || 'python3'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const AM = 'https://w3id.org/ontoforge/automaint#'
function boot(bp, fp, flag) {
  const data = mkdtempSync(path.join(tmpdir(), 'of-l77-'))
  run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(bp), '--log-level', 'warning'],
    { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0', ONTOFORGE_AKINATOR: flag } })
  run('npx', ['vite', 'preview', '--port', String(fp), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${bp}` } })
}
boot(BP, FP, ''); boot(OBP, OFP, '0')
const J = { 'content-type': 'application/json' }
for (const u of [`http://127.0.0.1:${BP}/api/health`, `http://127.0.0.1:${FP}`, `http://127.0.0.1:${OBP}/api/health`, `http://127.0.0.1:${OFP}`]) for (let i = 0; i < 80; i++) { try { if ((await fetch(u)).ok) break } catch {} await sleep(500) }
async function project(bp) {
  const B = `http://127.0.0.1:${bp}/api`
  const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l77', sample: 'automaint' }) })).json()).id
  const f = new FormData(); f.append('sample', 'demo'); f.append('inference', 'none')
  await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: f })
  return { B, pid }
}
const on = await project(BP), off = await project(OBP)

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch(); const errs = []
const VP = { desk: { width: 1280, height: 900 }, mob: { width: 390, height: 844 } }
async function open(p, fp, { lang = 'fr', dark = false, vp = 'desk' } = {}) {
  await fetch(p.B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lang, labels: lang, assistant: lang } }) })
  const ctx = await browser.newContext({ viewport: VP[vp], colorScheme: dark ? 'dark' : 'light', locale: lang === 'en' ? 'en-US' : 'fr-FR', hasTouch: vp === 'mob', isMobile: vp === 'mob' })
  await ctx.addInitScript(l => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', l) } catch {} }, lang)
  const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`http://127.0.0.1:${fp}/#/projet/${p.pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { state: 'attached', timeout: 20000 })
  return { ctx, page }
}
const tab = (page, lang) => page.locator('.qmode button', { hasText: lang === 'en' ? 'Guess it' : 'Devinette' })
async function startAk(page, lang, cls = 'VehicleModel') {
  await tab(page, lang).click()
  await page.waitForSelector('[data-testid=ak-class]')
  await page.locator('[data-testid=ak-class]').selectOption(AM + cls)
  await page.click('[data-testid=ak-start]')
  await page.waitForSelector('[data-testid=ak-question], [data-testid=ak-found], [data-testid=ak-few]', { timeout: 20000 })
}
// Oracle : l'élément pensé, décrit par ses faits (marque, année) ; il répond d'après le texte de la question affichée.
const FACTS = { model_clio: { brand: 'Renault', year: 2021, name: 'Clio' }, model_yaris_h: { brand: 'Toyota', year: 2023, name: 'Yaris' } }
function oracle(text, f) {
  const m = text.match(/(?:supérieure ou égale à|greater than or equal to) (-?[\d.]+)/)
  if (m) return f.year >= Number(m[1]) ? 'yes' : 'no'
  const q = [...text.matchAll(/[«“]([^»”]+)[»”]/g)].map(x => x[1])
  if (q.some(x => x === f.brand)) return 'yes'
  if (q.some(x => x.includes(f.name))) return 'yes'
  return 'no'
}
async function play(page, f, shot) {
  const asked = []
  for (let i = 0; i < 20; i++) {
    const q = page.locator('[data-testid=ak-question]')
    if (!(await q.count())) break
    const text = (await q.innerText()).replace(/^.*\n/, '')
    const a = oracle(text, f); asked.push([text, a])
    if (shot && i === 0) await page.screenshot({ path: `${SHOTS}/${shot}-question.png`, fullPage: true })
    await page.click(`[data-testid=ak-${a}]`); await sleep(500)
    await page.waitForFunction(() => !document.querySelector('[data-testid=ak-question]') || document.querySelector('[data-testid=ak-question]').closest('[aria-busy]')?.getAttribute('aria-busy') !== 'true', null, { timeout: 15000 }).catch(() => {})
  }
  return asked
}
try {
  // ---- drapeau par défaut / coupé ------------------------------------------------------------------------------------------
  { const dOn = (await (await fetch(`${on.B}/features/akinator`)).json()).enabled, dOff = (await (await fetch(`${off.B}/features/akinator`)).json()).enabled
    ok('drapeau : actif par défaut (variable vide), coupé par ONTOFORGE_AKINATOR=0', dOn === true && dOff === false, `défaut=${dOn} coupé=${dOff}`) }
  { const { ctx, page } = await open(off, OFP); await sleep(800)
    ok('drapeau coupé : pas d\'onglet Devinette, onglets existants intacts', (await tab(page, 'fr').count()) === 0 && (await page.locator('.qmode button').count()) === 3)
    const r = await fetch(`${off.B}/projects/${off.pid}/query/akinator/step`, { method: 'POST', headers: J, body: JSON.stringify({ class: AM + 'VehicleModel', endpoint: { kind: 'local' } }) })
    ok('drapeau coupé : la route répond 404', r.status === 404)
    await ctx.close() }
  // ---- retrouver model_clio puis model_yaris_h --------------------------------------------------------------------------------
  for (const [dark, lang, id] of [[false, 'fr', 'model_clio'], [true, 'en', 'model_yaris_h']]) {
    const th = dark ? 'sombre' : 'clair'
    const { ctx, page } = await open(on, FP, { lang, dark })
    const first = await page.locator('.qmode button').count()
    ok(`onglet présent dès l'affichage de l'écran (${lang}) : aucun onglet qui surgit après coup`, first === 4, `onglets=${first}`)
    await page.waitForSelector('.qmode button:nth-child(4)', { timeout: 10000 }).catch(() => {})
    ok(`onglet présent (${lang})`, (await tab(page, lang).count()) === 1 && (await page.locator('.qmode button').count()) === 4)
    await tab(page, lang).click(); await page.waitForSelector('[data-testid=ak-start]')
    await page.screenshot({ path: `${SHOTS}/accueil-${lang}-${th}.png`, fullPage: true })
    ok(`Krakie accueille (${lang}) : pose « accueil » et bulle d'accroche`, (await page.locator('[data-testid=ak-krakie]').getAttribute('data-pose')) === 'accueil' && /Krakie/.test(await page.locator('[data-testid=ak-bubble]').innerText()))
    await startAk(page, lang)
    ok(`Krakie pose la question dans la bulle (${lang}) : pose « loupe », bulle aria-live`, (await page.locator('[data-testid=ak-krakie]').getAttribute('data-pose')) === 'loupe' && (await page.locator('[data-testid=ak-bubble]').getAttribute('aria-live')) === 'polite' && (await page.locator('[data-testid=ak-bubble] [data-testid=ak-question]').count()) === 1)
    ok(`image de Krakie décorative (${lang})`, (await page.locator('[data-testid=ak-krakie] img').getAttribute('aria-hidden')) === 'true')
    const asked = await play(page, FACTS[id], `${id}-${lang}-${th}`)
    console.log('     questions : ' + asked.map(x => `${x[0]} => ${x[1]}`).join(' | '))
    ok(`Krakie a trouvé (${lang}) : pose « trophee »`, (await page.locator('[data-testid=ak-krakie]').getAttribute('data-pose')) === 'trophee')
    const cand = page.locator('[data-testid=ak-cand]')
    ok(`${id} retrouvé (${lang}, ${th}) en ${asked.length} question(s)`, (await cand.count()) >= 1 && (await cand.count()) <= 3 && (await cand.evaluateAll((els, i) => els.some(e => e.dataset.iri.endsWith('#' + i)), id)) && asked.length <= 4)
    await page.screenshot({ path: `${SHOTS}/trouve-${id}-${lang}-${th}.png`, fullPage: true })
    // SPARQL équivalent + reprise en phrase guidée
    await page.locator('[data-testid=ak-sparql] summary').click()
    ok(`SPARQL équivalent affiché (${lang})`, /SELECT/.test(await page.locator('[data-testid=ak-sparql] pre').innerText()))
    await page.click('[data-testid=ak-to-guided]'); await page.waitForSelector('[data-testid=q-sentence]', { timeout: 15000 })
    ok(`reprise en recherche guidée (${lang})`, (await page.locator('[data-testid=q-sentence]').innerText()).length > 5)
    await page.screenshot({ path: `${SHOTS}/guidee-${id}-${lang}-${th}.png`, fullPage: true })
    await ctx.close()
  }
  // ---- je ne sais pas, retour, modification, aucun candidat, clavier -------------------------------------------------------
  { const { ctx, page } = await open(on, FP)
    await startAk(page, 'fr', 'Vehicle')
    const n0 = Number(((await page.locator('[data-testid=ak-count]').innerText()).match(/(\d+) candidat/) ?? [])[1])
    const q1 = await page.locator('[data-testid=ak-question]').innerText()
    await page.click('[data-testid=ak-unknown]'); await page.waitForFunction(() => document.querySelector('[data-testid=ak-thread]'))
    const n1 = Number(((await page.locator('[data-testid=ak-count]').innerText()).match(/(\d+) candidat/) ?? [])[1])
    ok('« je ne sais pas » ne filtre pas et change de question', n1 === n0 && (await page.locator('[data-testid=ak-question]').innerText()) !== q1, `${n0} -> ${n1}`)
    await page.keyboard.press('o'); await sleep(900)
    const n2 = Number(((await page.locator('[data-testid=ak-count]').innerText()).match(/(\d+) candidat/) ?? [])[1])
    ok('clavier : « o » répond oui', n2 < n1 && (await page.locator('[data-testid=ak-thread] li').count()) === 2, `${n1} -> ${n2}`)
    await page.click('[data-testid=ak-back]'); await sleep(800)
    ok('retour : annule la dernière réponse', (await page.locator('[data-testid=ak-thread] li').count()) === 1)
    await page.click('[data-testid=ak-chg-0-no]'); await sleep(800)
    ok('modification d\'une réponse du fil', (await page.locator('[data-testid=ak-chg-0-no]').getAttribute('aria-pressed')) === 'true')
    await page.screenshot({ path: `${SHOTS}/fil-fr-clair.png`, fullPage: true })
    await page.click('[data-testid=ak-restart]'); await page.waitForSelector('[data-testid=ak-start]')
    // aucun candidat : réponse serveur forgée (le rendu et le retour sont testés ; le calcul l'est côté backend)
    const qv = (text, remaining, a) => ({ q: { k: 'has', p: AM + 'x', v: null, text, prop_label: 'x', value_label: null }, a, remaining })
    const canned = { state: 'none', total: 8, remaining: 0, est_questions: 0, conflict: 1, question: null, candidates: [], answers: [qv('Première question ?', 3, 'yes'), qv('Seconde question ?', 0, 'yes')],
      class: AM + 'VehicleModel', class_label: 'Modèle', cached: true, guided: null, sparql: null, inexpressible: [] }
    await page.locator('[data-testid=ak-class]').selectOption(AM + 'VehicleModel')
    await page.click('[data-testid=ak-start]'); await page.waitForSelector('[data-testid=ak-question]')
    await page.click('[data-testid=ak-yes]'); await page.waitForSelector('[data-testid=ak-thread]'); await sleep(500)
    await page.route('**/query/akinator/step', r => r.fulfill({ json: canned }), { times: 1 })
    await page.keyboard.press('o'); await page.waitForSelector('[data-testid=ak-none]')
    ok('plus aucun candidat : message, réponse en conflit signalée, retour proposé', /Revenir avant la réponse 2/.test(await page.locator('[data-testid=ak-none]').innerText()) && (await page.locator('.ak-thread li.conflict').count()) === 1)
    ok('Krakie perplexe sans candidat : pose « inquiete »', (await page.locator('[data-testid=ak-krakie]').getAttribute('data-pose')) === 'inquiete')
    await page.screenshot({ path: `${SHOTS}/aucun-fr-clair.png`, fullPage: true })
    await page.route('**/query/akinator/step', async r => { const b = JSON.parse(r.request().postData()); ok('retour avant le conflit : une seule réponse renvoyée', b.answers.length === 1); await r.continue() }, { times: 1 })
    await page.locator('[data-testid=ak-none] button').click(); await page.waitForSelector('[data-testid=ak-question], [data-testid=ak-few], [data-testid=ak-found]', { timeout: 15000 })
    await ctx.close() }
  // ---- mobile ----------------------------------------------------------------------------------------------------------------------
  for (const dark of [false, true]) {
    const th = dark ? 'sombre' : 'clair'
    const { ctx, page } = await open(on, FP, { vp: 'mob', dark })
    await startAk(page, 'fr')
    for (const a of ['yes', 'no', 'unknown']) ok(`mobile ${th} : bouton ${a} >= 56 px`, (await page.locator(`[data-testid=ak-${a}]`).boundingBox()).height >= 56)
    ok(`mobile ${th} : pas de défilement horizontal`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    await page.screenshot({ path: `${SHOTS}/mobile-${th}.png`, fullPage: true })
    await ctx.close()
  }
  // mouvement réduit : image fixe (pas de frames /krakie/anim/)
  { const ctx = await browser.newContext({ viewport: VP.desk, reducedMotion: 'reduce' })
    await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1') } catch {} })
    const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
    await page.goto(`http://127.0.0.1:${FP}/#/projet/${on.pid}/requetes`); await page.waitForSelector('[data-testid=qs-input]', { state: 'attached', timeout: 20000 })
    await startAk(page, 'fr'); await sleep(900)
    ok('mouvement réduit : Krakie reste une image fixe', !/\/anim\//.test(await page.locator('[data-testid=ak-krakie] img').getAttribute('src')))
    await ctx.close() }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' | '))
} catch (e) { ok('exécution sans exception', false, String(e).slice(0, 500)) }
await browser.close()
console.log(`\n${out.filter(Boolean).length}/${out.length}`)
process.exit(out.every(Boolean) ? 0 : 1)
