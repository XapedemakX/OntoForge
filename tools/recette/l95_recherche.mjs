// L95 : recette des trois retours de Jerem sur l'écran Requêtes (projet automaint, interface en anglais comme sur ses captures).
// 1. « Model made by renault or toyota » : UN SEUL critère « Brand is one of » avec Renault ET Toyota cochés, aucun OR (D-L95-01) ;
// 2. « made by » choisi dans l'autocomplétion : surligné d'un seul tenant dans la lecture de la phrase (D-L95-02) ;
// 3. « Guess it » sur le triplestore local avec les plafonds de deploy/cloudrun/env.yaml : chargement sans « code -6 » (D-L95-03).
// Backend jetable (démo d'automaint), front buildé (vite preview), ports uniques. Captures dans journal/L95/screens.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8895 FRONT_PORT=4895 PYTHON=python3 node tools/recette/l95_recherche.mjs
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
const OUT = path.join(ROOT, 'journal/L95'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8895), FP = +(process.env.FRONT_PORT || 4895)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })   // seulement les processus lancés ici
process.on('exit', killAll)
for (const port of [BP, FP]) {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
}
// plafonds du service Cloud Run (deploy/cloudrun/env.yaml), inchangés par L95
const CAPS = { ONTOFORGE_LOCAL_STORE_SLOTS: '1', ONTOFORGE_LOCAL_STORE_MEMORY_MB: '640', ONTOFORGE_LOCAL_STORE_LOAD_SLOTS: '1', ONTOFORGE_LOCAL_STORE_MAX_TRIPLES: '50000',
  ONTOFORGE_LOCAL_STORE_MAX_UPLOAD_MB: '5', ONTOFORGE_LOCAL_STORE_TOTAL_MB: '64', ONTOFORGE_AKINATOR: '1' }
const d = mkdtempSync(path.join(tmpdir(), 'of-l95-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0', ...CAPS } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const wait = async url => { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).ok) return } catch {} await sleep(500) } throw new Error('indisponible : ' + url) }
await Promise.all([wait(`http://127.0.0.1:${BP}/api/health`), wait(`http://127.0.0.1:${FP}`)])
const B = `http://127.0.0.1:${BP}/api`, J = { 'content-type': 'application/json' }
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Automaint', sample: 'automaint' }) })).json()).id
const fd = new FormData(); fd.append('sample', 'demo'); fd.append('inference', 'none')
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: fd })
await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'en', labels: 'en', assistant: 'en' } }) })

const browser = await chromium.launch()
const out = []; const errs = []; const res = {}
const ok = (n, c, dd = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (dd ? ' :: ' + dd : '')) }
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, colorScheme: 'dark', locale: 'en-GB' })
await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', 'en'); localStorage.setItem('ontoforge.search.live', JSON.stringify({ live: false, delay: 100 })) } catch {} })
const page = await ctx.newPage()
page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
try {
  await page.goto(`http://127.0.0.1:${FP}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 30000 })
  await page.locator('.qep select').selectOption('__local').catch(() => {})
  await sleep(500)
  // --- 2. autocomplétion : « made by » choisi dans la liste
  const input = page.locator('[data-testid=qs-input]')
  await input.click(); await input.pressSequentially('Model ma', { delay: 60 })
  const opt = page.locator('[role=option]').filter({ has: page.locator('.vc-label', { hasText: /^made by$/ }) }).first()
  await opt.waitFor({ timeout: 15000 })
  await opt.click()
  await input.pressSequentially('renault or toyota', { delay: 40 })
  res.text = await input.inputValue()
  ok('autocomplétion : la phrase contient le libellé « made by »', /Model made by renault or toyota/.test(res.text), res.text)
  const reading = page.locator('[data-testid=qs-reading]')
  const t0 = Date.now()
  while (Date.now() - t0 < 30000 && !/toyota/i.test(await reading.innerText().catch(() => ''))) await sleep(400)
  await sleep(1500)
  res.marks = await reading.locator('mark').evaluateAll(els => els.map(e => [e.textContent, e.className]))
  const made = res.marks.find(([tx]) => /^made/.test(tx))
  ok('lecture : « made by » surligné d\'un seul tenant', !!made && made[0] === 'made by' && /qs-r-relation/.test(made[1]), JSON.stringify(res.marks))
  ok('lecture : « by » n\'est plus un mot isolé non coloré', !res.marks.some(([tx]) => tx === 'by'), JSON.stringify(res.marks))
  await page.locator('[data-testid=qsearch]').screenshot({ path: `${SHOTS}/apres-2-made-by.png` }).catch(() => {})
  // --- 1. un seul groupe coché
  await page.click('[data-testid=qs-ai]')
  await page.waitForSelector('[data-testid=q-sentence]', { timeout: 30000 })
  await sleep(2500)
  res.groups = await page.locator('.qf-ent').count()
  res.checked = await page.locator('.qf-ent .qchk-i.on').evaluateAll(els => els.map(e => e.textContent.trim()))
  res.ors = await page.locator('[data-testid=q-op]').evaluateAll(els => els.map(e => e.textContent.trim()))
  res.sentence = (await page.locator('[data-testid=q-sentence]').innerText()).replace(/\s+/g, ' ')
  res.code = (await page.locator('.qcode-ed').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
  ok('guidé : un seul critère « is one of »', res.groups === 1, String(res.groups))
  ok('guidé : Renault ET Toyota cochés dans ce critère', ['Renault', 'Toyota'].every(x => res.checked.includes(x)) && res.checked.length === 2, res.checked.join(', '))
  ok('guidé : aucun OR entre critères', !res.ors.some(x => /or/i.test(x)), res.ors.join(', '))
  ok('guidé : SPARQL sans « || » ni doublon', !res.code.includes('||') && /IN \(am:brand_renault, am:brand_toyota\)|VALUES \?brand/.test(res.code), res.code.slice(0, 300))
  await page.screenshot({ path: `${SHOTS}/apres-1-un-groupe.png`, fullPage: false }).catch(() => {})
  // --- 3. Guess it (Devinette) sous les plafonds de Cloud Run
  res.guess = []
  for (const cls of ['Vehicle', 'Vehicle model', 'Repair order', 'Part', 'Mileage reading']) {
    const pg = await ctx.newPage()   // page neuve par classe : la partie précédente n'est pas reprise
    pg.on('pageerror', e => errs.push(String(e).slice(0, 200)))
    await pg.goto(`http://127.0.0.1:${FP}/#/projet/${pid}/requetes`)
    await pg.waitForSelector('.qmode', { timeout: 30000 })
    await pg.locator('.qmode').getByText('Guess it', { exact: true }).click()
    await pg.waitForSelector('[data-testid=ak-class]', { timeout: 20000 })
    const sel = pg.locator('[data-testid=ak-class]')
    let value = null   // la liste des classes se remplit après l'ouverture : attendre la classe voulue
    for (let k = 0; k < 40 && !value; k++) { value = await sel.locator('option').evaluateAll((os, c) => (os.find(o => o.textContent.trim() === c || o.textContent.trim().startsWith(c + ' (')) || {}).value, cls); if (!value) await sleep(250) }
    if (!value) { res.guess.push({ cls, err: 'classe absente de la liste' }); ok(`Guess it « ${cls} » : classe proposée`, false); await pg.close(); continue }
    await sel.selectOption(value)
    await pg.click('[data-testid=ak-start]')
    const t1 = Date.now(); let state = ''
    while (Date.now() - t1 < 40000) {
      if (await pg.locator('[data-testid=ak-err]').count()) { state = 'err'; break }
      if (await pg.locator('[data-testid=ak-question], [data-testid=ak-cand]').count()) { state = 'ok'; break }
      await sleep(400)
    }
    const err = state === 'err' ? (await pg.locator('[data-testid=ak-err]').innerText()).replace(/\s+/g, ' ') : ''
    res.guess.push({ cls, state, err })
    ok(`Guess it « ${cls} » : chargé sans « code -6 »`, state === 'ok', err || state)
    if (cls === 'Vehicle') await pg.screenshot({ path: `${SHOTS}/apres-3-guess-it.png` }).catch(() => {})
    await pg.close()
  }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally {
  writeFileSync(path.join(OUT, 'recette.json'), JSON.stringify(res, null, 1))
  await browser.close(); killAll()
}
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
