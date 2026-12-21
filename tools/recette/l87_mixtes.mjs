// L87 : recette « valeurs mixtes » (D-L86-01 A, révise D-L75-01) : dans une phrase qui mêle des valeurs CONNUES (individus chargés) et INCONNUES
// (mots qui ne sont pas des individus), les connues sont lues en individus exacts (IN / VALUES) et seules les inconnues restent en texte
// (« contient », casse et accents ignorés). Pour chaque cas : barre libre (SPARQL), phrase guidée après « Aller à la recherche guidée », SPARQL
// regénéré, marques réellement trouvées (le SPARQL de la barre est rejoué sur un petit endpoint), avec capture. Backend jetable, démo d'automaint.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8887 BACKEND2_PORT=8897 FRONT_PORT=4887 FRONT2_PORT=4897 EP_PORT=8888 \
//           PYTHON=python3 node tools/recette/l87_mixtes.mjs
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
const OUT = path.join(ROOT, 'journal/L87'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8887), BP2 = +(process.env.BACKEND2_PORT || 8897), FP = +(process.env.FRONT_PORT || 4887), FP2 = +(process.env.FRONT2_PORT || 4897), EP = +(process.env.EP_PORT || 8888)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })   // seulement les processus lancés ici
process.on('exit', killAll)

for (const port of [BP, BP2, FP, FP2, EP, EP + 1]) {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
}
const tmp = mkdtempSync(path.join(tmpdir(), 'of-l87-'))
const DEMO = path.join(ROOT, 'samples/automaint/automaint-demo-data.ttl')
const PFX = '@prefix am: <https://w3id.org/ontoforge/automaint#> .\n'
// B : marque homonyme « Renault » ; D : « Renault Trucks » (mot proche, jamais un individu « renault ») ; C : 150 marques (au-dessus du seuil de 100)
const TTL_B = PFX + 'am:brand_renault_bis a am:Brand ; am:brandName "Renault" ; am:displayName "Renault" .\n'
const TTL_D = PFX + 'am:brand_renault_trucks a am:Brand ; am:brandName "Renault Trucks" ; am:displayName "Renault Trucks" .\nam:model_rt a am:VehicleModel ; am:madeBy am:brand_renault_trucks ; am:modelName "Magnum" .\n'
const TTL_C = PFX + Array.from({ length: 150 }, (_, i) => `am:brand_zz${i} a am:Brand ; am:brandName "Zzmarque ${i}" ; am:displayName "Zzmarque ${i}" .`).join('\n') + '\n'
const fB = path.join(tmp, 'b.ttl'), fC = path.join(tmp, 'c.ttl'), fD = path.join(tmp, 'd.ttl')
writeFileSync(fB, TTL_B); writeFileSync(fC, TTL_C); writeFileSync(fD, TTL_D)
const EPS = { a: EP, d: EP + 1 }
run(PY, [path.join(ROOT, 'tools/recette/l86_sparql_endpoint.py'), String(EPS.a), DEMO])
run(PY, [path.join(ROOT, 'tools/recette/l86_sparql_endpoint.py'), String(EPS.d), DEMO, fD])

const backend = (port, extra = {}) => { const d = mkdtempSync(path.join(tmpdir(), 'of-l87d-')); return run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(port), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0', ...extra } }) }
backend(BP); backend(BP2, { ONTOFORGE_INDIVIDUALS_MAX_COMPLETE: '100' })
const front = (fp, bp) => run('npx', ['vite', 'preview', '--port', String(fp), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${bp}` } })
front(FP, BP); front(FP2, BP2)
const wait = async url => { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).ok) return } catch {} await sleep(500) } throw new Error('indisponible : ' + url) }
const J = { 'content-type': 'application/json' }
const form = f => { const x = new FormData(); for (const [k, v] of Object.entries(f)) x.append(k, v); return x }
await Promise.all([wait(`http://127.0.0.1:${BP}/api/health`), wait(`http://127.0.0.1:${BP2}/api/health`), wait(`http://127.0.0.1:${FP}`), wait(`http://127.0.0.1:${FP2}`)])
for (const p of Object.values(EPS)) await wait(`http://127.0.0.1:${p}/sparql?query=${encodeURIComponent('ASK {}')}`)

async function mkProject(bp, name, extraTtl) {
  const B = `http://127.0.0.1:${bp}/api`
  const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name, sample: 'automaint' }) })).json()).id
  await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: form({ sample: 'demo', inference: 'none' }) })
  if (extraTtl) { const fd = new FormData(); fd.append('file', new Blob([extraTtl], { type: 'text/turtle' }), 'extra.ttl'); fd.append('inference', 'none'); await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: fd }) }
  await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'fr', labels: 'fr', assistant: 'fr' } }) })
  return pid
}
const world = {
  a: { fp: FP, bp: BP, pid: await mkProject(BP, 'l87a'), epUrl: EPS.a },
  b: { fp: FP, bp: BP, pid: await mkProject(BP, 'l87b', TTL_B), epUrl: EPS.a },
  c: { fp: FP2, bp: BP2, pid: await mkProject(BP2, 'l87c', TTL_C), epUrl: EPS.a },
  d: { fp: FP, bp: BP, pid: await mkProject(BP, 'l87d', TTL_D), epUrl: EPS.d },
}
await fetch(`http://127.0.0.1:${BP}/api/settings/endpoints`, { method: 'POST', headers: J, body: JSON.stringify({ id: 'ep-a', name: 'ep-a', url: `http://127.0.0.1:${EPS.a}/sparql`, auth: 'none' }) })

// ---------- cas. kind : forme attendue de la barre ; mixte = IN (…) + REGEX ; found / notFound : marques réellement trouvées (SPARQL de la barre rejoué)
const MIX = { kind: 'mixte' }
const ALL = ['local', 'nommé', 'temporaire']
const CASES = [
  { id: 'm1-renault-inconnu', w: 'a', text: 'vehicle model made by renault or mann', ...MIX, v: ['Renault', 'mann'], found: ['Renault'], srcs: ALL },
  { id: 'm2-deux-connues-une-inconnue', w: 'a', text: 'vehicle model made by renault or toyota or mann', ...MIX, v: ['Renault', 'Toyota', 'mann'], found: ['Renault', 'Toyota'], srcs: ['local'] },
  { id: 'm3-tout-connu', w: 'a', text: 'vehicle model made by renault or toyota', kind: 'values', v: ['Renault', 'Toyota'], found: ['Renault', 'Toyota'], srcs: ['local'] },
  { id: 'm4-tout-inconnu', w: 'a', text: 'vehicle model made by mann or zorglub', kind: 'texte', v: ['mann', 'zorglub'], found: [], srcs: ['local'] },
  { id: 'm5-homonyme-et-connu', w: 'b', text: 'vehicle model made by renault or toyota', kind: 'texte', v: ['renault', 'toyota'], choices: 2, srcs: ['local'] },
  { id: 'm5b-homonyme-choisi-et-inconnu', w: 'b', text: 'vehicle model made by renault or mann', pick: 0, ...MIX, v: ['Renault', 'mann'], srcs: ['local'] },
  { id: 'm6-seuil-depasse', w: 'c', text: 'vehicle model made by toyota or mann', ...MIX, v: ['Toyota', 'mann'], srcs: ['local'] },
  { id: 'm7-renault-trucks-exclu', w: 'd', text: 'vehicle model made by renault or zorglub', ...MIX, v: ['Renault', 'zorglub'], found: ['Renault'], notFound: ['Renault Trucks'], srcs: ['local'] },
  { id: 'm8-inconnue-qui-correspond', w: 'd', text: 'vehicle model made by renault or trucks', ...MIX, v: ['Renault', 'trucks'], found: ['Renault', 'Renault Trucks'], srcs: ['local'] },
  { id: 'm9-connue-seule-exacte', w: 'd', text: 'vehicle model made by renault', kind: 'values', v: ['Renault'], found: ['Renault'], notFound: ['Renault Trucks'], srcs: ['local'] },
]
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean)
const browser = await chromium.launch()
const results = []; const out = []; const errs = []
const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }

async function open(w) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, colorScheme: 'light', locale: 'fr-FR' })
  await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', 'fr'); localStorage.setItem('ontoforge.search.live', JSON.stringify({ live: false, delay: 100 })) } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`http://127.0.0.1:${world[w].fp}/#/projet/${world[w].pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 30000 })
  return { ctx, page }
}
async function chooseSource(page, w, kind) {
  const sel = page.locator('.qep select')
  if (kind === 'local') await sel.selectOption('__local')
  else if (kind === 'nommé') await sel.selectOption('ep-a')
  else {
    await sel.selectOption('__new')
    await page.locator('.qtmp input[type=url]').fill(`http://127.0.0.1:${world[w].epUrl}/sparql`)
    await page.locator('.qtmp').getByRole('button', { name: /Utiliser|Use/ }).click()
  }
  await sleep(600)
}
const BAD = /\u0300-\u036f|correspond à l'expression|matches the expression/
const shape = s => (/IN \(/.test(s) && /REGEX/.test(s) ? 'mixte' : /VALUES \?|IN \(/.test(s) ? 'values' : /REGEX/.test(s) ? 'texte' : 'aucun')
async function brandsOf(w, sparql) {   // marques réellement trouvées : le SPARQL de la barre est rejoué sur l'endpoint de test (démo, + Renault Trucks pour d)
  const r = await fetch(`http://127.0.0.1:${world[w].epUrl}/sparql`, { method: 'POST', headers: { 'content-type': 'application/sparql-query', accept: 'application/sparql-results+json' }, body: sparql.replace(/\bLIMIT\s+\d+/, 'LIMIT 1000') })
  const j = await r.json()
  const names = new Set()
  for (const b of j.results.bindings) if (b.brand) names.add(b.brand.value.split('#brand_').pop())
  return [...names]
}
const NAMES = { renault: 'Renault', toyota: 'Toyota', mann_filter: 'Mann-Filter', renault_trucks: 'Renault Trucks' }
async function probe(c, src) {
  const { ctx, page } = await open(c.w)
  const r = { id: c.id, source: src, text: c.text }
  try {
    await chooseSource(page, c.w, src)
    await page.fill('[data-testid=qs-input]', c.text)
    const bar = async () => (await page.locator('[data-testid=qs-sparql]').innerText().catch(() => '')).replace(/\s+/g, ' ')
    const t0 = Date.now()
    while (Date.now() - t0 < 40000) { const b = await bar(); if (shape(b) === c.kind || (c.kind === 'mixte' && shape(b) === 'mixte')) break; await sleep(500) }
    await sleep(1500)
    if (c.pick !== undefined) {
      r.choices = await page.locator('[data-testid=qs-choice]').count()
      await page.locator('[data-testid=qs-choice]').nth(c.pick).click(); await sleep(2500)
    }
    r.bar = await bar(); r.barKind = shape(r.bar); r.choices = r.choices ?? await page.locator('[data-testid=qs-choice]').count()
    if (!c.pick) await page.locator('[data-testid=qsearch]').screenshot({ path: `${SHOTS}/apres-${c.id}-${src.slice(0, 3)}-1-barre.png` }).catch(() => {})
    if (c.found && src === 'local') {   // même analyse que la barre (source locale : individus chargés), SPARQL rejoué sur l'endpoint de test
      const pr = await (await fetch(`http://127.0.0.1:${world[c.w].bp}/api/projects/${world[c.w].pid}/query/search/parse`, { method: 'POST', headers: J, body: JSON.stringify({ text: c.text, lang: 'fr', endpoint: { kind: 'local' } }) })).json()
      r.brands = (await brandsOf(c.w, pr.sparql)).map(x => NAMES[x] ?? x)
    }
    await page.click('[data-testid=qs-ai]')
    await page.waitForSelector('[data-testid=q-sentence]', { timeout: 30000 })
    await sleep(2200)
    const sentence = (await page.locator('[data-testid=q-sentence]').innerText()).replace(/\s+/g, ' ')
    const rows = await page.locator('.qf').evaluateAll(els => els.map(e => [...e.querySelectorAll('select')].map(s => s.selectedOptions[0]?.textContent).concat([...e.querySelectorAll('input[type=text],input[type=search],input:not([type]),textarea')].map(i => i.value)).join(' | ')))
    const code = (await page.locator('.qcode-ed').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    Object.assign(r, { sentence, rows, guidedKind: shape(code), motifAffiche: BAD.test(sentence + ' ' + rows.join(' ')) })
    await page.screenshot({ path: `${SHOTS}/apres-${c.id}-${src.slice(0, 3)}-2-guide.png`, clip: { x: 236, y: 60, width: 1204, height: 760 } }).catch(() => {})
  } catch (e) { r.erreur = e.message.split('\n')[0] }
  await ctx.close()
  return r
}

try {
  // réchauffe le cache de la source nommée (le petit endpoint est lent sur les recherches par préfixe)
  for (const c of CASES.filter(x => !ONLY.length || ONLY.some(o => x.id.startsWith(o)))) for (const src of c.srcs) {
    const r = await probe(c, src); results.push(r)
    const tag = `${c.id} [${src}]`
    console.log(`   barre=${r.barKind} guidé « ${r.sentence ?? ''} » | rows=${JSON.stringify(r.rows)} | SPARQL guidé=${r.guidedKind} | trouvées=${JSON.stringify(r.brands)}`)
    ok(tag + ' : aucune erreur', !r.erreur, r.erreur)
    if (r.erreur) continue
    ok(tag + ` : barre = ${c.kind}`, r.barKind === c.kind, r.barKind)
    ok(tag + ' : guidé = même forme que la barre', r.guidedKind === c.kind, r.guidedKind)
    ok(tag + ' : aucun motif d\'accents affiché', !r.motifAffiche, r.sentence)
    const sen = r.sentence.toLowerCase().replace(/\w+_\w+/g, '')
    ok(tag + ' : la phrase écrit les valeurs (' + c.v.join(', ') + ')', c.v.every(x => sen.includes(x.toLowerCase())), r.sentence)
    if (c.kind === 'mixte') ok(tag + ' : « contient » pour l\'inconnue, « est l\'un de » pour la connue', /contient/.test(r.sentence) && /l'un de/.test(r.sentence), r.sentence)
    if (c.choices) ok(tag + ` : ${c.choices} candidats proposés, jamais devinés`, r.choices === c.choices, String(r.choices))
    if (r.brands) {
      for (const f of c.found ?? []) ok(tag + ` : « ${f} » trouvée`, r.brands.includes(f), r.brands.join(', '))
      for (const f of c.notFound ?? []) ok(tag + ` : « ${f} » NON trouvée`, !r.brands.includes(f), r.brands.join(', '))
    }
  }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally {
  writeFileSync(path.join(OUT, 'resultats-apres.json'), JSON.stringify(results, null, 1))
  await browser.close(); killAll()
}
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
