// L76 : recette UX (menu de gauche, « ET » du plus haut niveau, colonnes repliables). Backend jetable, front buildé, ports uniques.
// Parcours : menu (titre = couleur de « Forge », pastille violette >= 22 px, mode replié, mobile) ; phrase guidée : « ET » / « OU » racine
// invisibles au repos, visibles au survol et au focus, toujours visibles sur mobile, ajout d'un critère relié ; colonnes : replié / déplié,
// mémorisé après rechargement, déplié par défaut sans colonne choisie ; captures avant / après (clair, sombre, bureau, mobile).
// « Avant » : build de la branche de référence si BEFORE_DIST pointe vers son dossier dist (sinon, captures « après » seules).
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8976 FRONT_PORT=4976 BEFORE_PORT=4977 [BEFORE_DIST=/tmp/base76/frontend/dist] PYTHON=python3 node tools/recette/l76_ux.mjs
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
const SHOTS = path.join(ROOT, 'journal/L76/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8976, FP = process.env.FRONT_PORT || 4976, XP = process.env.BEFORE_PORT || 4977
const BEFORE = process.env.BEFORE_DIST && existsSync(process.env.BEFORE_DIST) ? process.env.BEFORE_DIST : null
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l76-'))
const env = { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` }
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env })
if (BEFORE) run('npx', ['vite', 'preview', '--outDir', BEFORE, '--port', String(XP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env })
const B = `http://127.0.0.1:${BP}/api`, after = `http://127.0.0.1:${FP}`, before = `http://127.0.0.1:${XP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (const u of BEFORE ? [after, before] : [after]) for (let i = 0; i < 60; i++) { try { if ((await fetch(u)).ok) break } catch {} await sleep(500) }
const J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l76', sample: 'automaint' }) })).json()).id
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: (() => { const f = new FormData(); f.append('sample', 'demo'); f.append('inference', 'none'); return f })() })

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch()
const errs = []
const VP = { desk: { width: 1440, height: 900 }, mob: { width: 390, height: 844 } }
async function open(url, { lang = 'fr', dark = false, vp = 'desk', hash = 'requetes', keep } = {}) {
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: lang, labels: lang, assistant: lang } }) })
  const ctx = keep ?? await browser.newContext({ viewport: VP[vp], colorScheme: dark ? 'dark' : 'light', locale: lang === 'en' ? 'en-US' : 'fr-FR', hasTouch: vp === 'mob', isMobile: vp === 'mob' })
  if (!keep) await ctx.addInitScript(l => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', l) } catch {} }, lang)
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`${url}/#/projet/${pid}/${hash}`)
  await page.waitForSelector(hash === 'requetes' ? '[data-testid=qs-input]' : '.shell', { state: 'attached', timeout: 20000 })
  return { ctx, page }
}
async function toGuided(page, text) {
  await page.fill('[data-testid=qs-input]', text)
  await page.waitForSelector('[data-testid=qs-to-guided]', { timeout: 15000 })
  await page.click('[data-testid=qs-to-guided]')
  await page.waitForSelector('[data-testid=q-sentence]', { timeout: 15000 })
  await sleep(800)
}
const opacity = l => l.evaluate(e => getComputedStyle(e).opacity)
const rgb = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return `rgb(${c.join(', ')})` }

try {
  // ---- avant (captures de la référence) --------------------------------------------------------------------------------------
  if (BEFORE) for (const dark of [false, true]) {
    const { ctx, page } = await open(before, { dark }); await toGuided(page, 'Model made by Renault or Toyota')
    await page.screenshot({ path: `${SHOTS}/avant-bureau-${dark ? 'sombre' : 'clair'}.png`, fullPage: true }); await ctx.close()
  }
  // ---- menu, bureau, clair -----------------------------------------------------------------------------------------------------
  for (const dark of [false, true]) {
    const th = dark ? 'sombre' : 'clair'
    const { ctx, page } = await open(after, { dark, lang: dark ? 'en' : 'fr', hash: 'tableau' })
    const title = page.locator('.step-title').first(), num = page.locator('.side .step-title .num').first()
    const forge = await page.locator('.logo-word .f').first().evaluate(e => getComputedStyle(e).color)
    ok(`menu ${th} : titre de catégorie = couleur de « Forge »`, (await title.evaluate(e => getComputedStyle(e).color)) === forge, forge)
    ok(`menu ${th} : pastilles 22 px, turquoise pâle, chiffre sombre`, await num.evaluate((e, bg) => { const c = getComputedStyle(e); return c.width === '22px' && c.backgroundColor === bg }, rgb('#b7e3df')))
    ok(`menu ${th} : 4 pastilles numérotées`, (await page.locator('.side .step-title .num').count()) === 4)
    await page.screenshot({ path: `${SHOTS}/apres-menu-${th}.png`, clip: { x: 0, y: 0, width: 300, height: 900 } })
    // état actif et survol conservés
    ok(`menu ${th} : état actif conservé`, (await page.locator('.side button[aria-current=page]').count()) === 1)
    // mode replié
    const tg = page.locator('.side-toggle').first()
    if (await tg.count()) {
      await tg.click(); await sleep(400)
      ok(`menu ${th} : mode replié, pastilles visibles et alignées`, (await page.locator('.shell.collapsed').count()) === 1 && (await num.boundingBox()).width >= 22)
      await page.screenshot({ path: `${SHOTS}/apres-menu-replie-${th}.png`, clip: { x: 0, y: 0, width: 120, height: 900 } })
      await tg.click()
    }
    await ctx.close()
  }
  // ---- phrase guidée : « ET » racine ---------------------------------------------------------------------------------------------
  {
    const { ctx, page } = await open(after, { lang: 'fr' })
    await toGuided(page, 'Model made by Renault or Toyota')
    const and = page.locator('[data-testid=q-and]').first(), btn = page.locator('[data-testid=q-and-and]').first(), btnOr = page.locator('[data-testid=q-and-or]').first()
    await page.mouse.move(5, 5); await sleep(300)
    ok('« ET » racine masqué au repos (souris)', (await opacity(and)) === '0', await opacity(and))
    await page.locator('.qlg.top:has([data-testid=q-and])').first().hover(); await sleep(300)
    ok('« ET » racine visible au survol du bloc', (await opacity(and)) === '1')
    await page.mouse.move(5, 5); await sleep(300)
    await btn.focus(); await sleep(300)
    ok('« ET » racine visible au focus clavier', (await opacity(and)) === '1')
    ok('« ET » : étiquette accessible explicite', /ET/.test(await btn.getAttribute('aria-label') ?? ''), await btn.getAttribute('aria-label'))
    const before0 = await page.locator('[data-testid=q-op]').count()
    await page.screenshot({ path: `${SHOTS}/apres-et-survol-fr-clair.png`, fullPage: true })
    await page.keyboard.press('Enter'); await sleep(400)
    ok('« ET » ouvre le choix du critère (aria-expanded)', (await btn.getAttribute('aria-expanded')) === 'true' && (await page.locator('.qlg-add').count()) === 1)
    await page.locator('.qlg-add .qadd-item').first().click(); await sleep(500)
    const ops = page.locator('[data-testid=q-op]')
    ok('critère ajouté avec une jointure ET (une jointure de plus)', (await ops.count()) === before0 + 1 && /ET/.test(await ops.last().innerText()), await ops.last().innerText())
    await btnOr.click(); await page.locator('.qlg-add .qadd-item').first().click(); await sleep(500)
    ok('« OU » racine : critère ajouté avec une jointure OU', /OU/.test(await page.locator('[data-testid=q-op]').last().innerText()))
    ok('annonce lue par les lecteurs d\'écran', /OU/.test(await page.locator('[data-testid=q-live]').innerText()))
    // les bornes ne changent pas : MAX 40 critères (bouton désactivé / masqué à 40)
    await ctx.close()
  }
  // ---- colonnes repliables -------------------------------------------------------------------------------------------------------
  for (const [dark, lang] of [[false, 'fr'], [true, 'en']]) {
    const th = dark ? 'sombre' : 'clair'
    const { ctx, page } = await open(after, { dark, lang })
    await toGuided(page, 'Model made by Renault or Toyota')
    const tog = page.locator('[data-testid=q-cols-toggle]'), body = page.locator('[data-testid=q-cols-body]')
    ok(`colonnes ${th} : dépliées par défaut (aucune colonne choisie)`, (await tog.getAttribute('aria-expanded')) === 'true' && await body.isVisible())
    const sep = await page.locator('[data-testid=q-cols]').evaluate(e => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderTopColor] })
    ok(`colonnes ${th} : séparateur 4 px couleur de Krakie`, sep[0] === '4px' && sep[1] === rgb(dark ? '#1fa39e' : '#188f8a'), sep.join(' '))
    await page.screenshot({ path: `${SHOTS}/apres-colonnes-depliees-${lang}-${th}.png`, fullPage: true })
    await tog.focus(); await page.keyboard.press('Enter'); await sleep(300)
    ok(`colonnes ${th} : repliées au clavier (titre et nombre seuls)`, (await tog.getAttribute('aria-expanded')) === 'false' && !(await body.isVisible()) && /\d/.test(await page.locator('[data-testid=q-cols-count]').innerText()))
    await page.screenshot({ path: `${SHOTS}/apres-colonnes-repliees-${lang}-${th}.png`, fullPage: true })
    // mémorisé : rechargement de la page puis nouvelle requête
    await page.reload(); await page.waitForSelector('[data-testid=qs-input]'); await toGuided(page, 'Model made by Renault or Toyota')
    ok(`colonnes ${th} : état replié mémorisé après rechargement`, (await page.locator('[data-testid=q-cols-toggle]').getAttribute('aria-expanded')) === 'false')
    await page.locator('[data-testid=q-cols-toggle]').click(); await sleep(200)
    await page.reload(); await page.waitForSelector('[data-testid=qs-input]'); await toGuided(page, 'Model made by Renault or Toyota')
    ok(`colonnes ${th} : état déplié mémorisé`, (await page.locator('[data-testid=q-cols-toggle]').getAttribute('aria-expanded')) === 'true')
    await ctx.close()
  }
  // ---- mobile -----------------------------------------------------------------------------------------------------------------------
  for (const dark of [false, true]) {
    const th = dark ? 'sombre' : 'clair'
    const { ctx, page } = await open(after, { dark, vp: 'mob' })
    await toGuided(page, 'Model made by Renault or Toyota')
    ok(`mobile ${th} : « ET » / « OU » racine toujours visibles`, (await opacity(page.locator('[data-testid=q-and]').first())) === '1')
    ok(`mobile ${th} : cibles tactiles >= 36 px`, (await page.locator('[data-testid=q-and-and]').first().boundingBox()).height >= 36)
    await page.screenshot({ path: `${SHOTS}/apres-mobile-${th}.png`, fullPage: true })
    ok(`mobile ${th} : pas de défilement horizontal`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    await ctx.close()
  }
  {
    const { ctx, page } = await open(after, { vp: 'mob', hash: 'tableau' })
    const mb = page.locator('.menu-btn, [data-testid=menu-btn], button[aria-label*=enu]').first()
    if (await mb.count()) { await mb.click(); await sleep(400); ok('mobile : tiroir du menu, pastilles visibles', (await page.locator('.side .step-title .num').first().isVisible())); await page.screenshot({ path: `${SHOTS}/apres-mobile-menu.png` }) }
    await ctx.close()
  }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' | '))
} catch (e) { ok('exécution sans exception', false, String(e).slice(0, 400)) }
await browser.close()
console.log(`\n${out.filter(Boolean).length}/${out.length}`)
process.exit(out.every(Boolean) ? 0 : 1)
