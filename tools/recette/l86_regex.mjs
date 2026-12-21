// L86 : recette « recherche libre -> Aller à la recherche guidée » : plus de motif d'accents (REGEX) à l'écran quand une valeur est tapée.
// Pour chaque cas : le SPARQL de la barre libre, l'arbre guidé obtenu après « Aller à la recherche guidée » (phrase, critères affichés),
// le SPARQL regénéré depuis le guidé (panneau « Code de la requête »), avec une capture. Sources : triplestore local, endpoint nommé
// (distant, enregistré), endpoint temporaire (saisi à l'écran) ; backend jetable, données de démo d'automaint, ports uniques.
// MODE=avant : constate seulement (captures `avant-*`, résultats `resultats-avant.json`) ; MODE=apres (défaut) : vérifie (code 1 si écart).
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8986 BACKEND2_PORT=8996 FRONT_PORT=4986 FRONT2_PORT=4996 EP_PORT=8987 \
//           PYTHON=python3 [MODE=avant FRONT_DIST=/chemin/ancien/dist] node tools/recette/l86_regex.mjs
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
const MODE = process.env.MODE === 'avant' ? 'avant' : 'apres'
const OUT = path.join(ROOT, 'journal/L86'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8986), BP2 = +(process.env.BACKEND2_PORT || 8996), FP = +(process.env.FRONT_PORT || 4986), FP2 = +(process.env.FRONT2_PORT || 4996), EP = +(process.env.EP_PORT || 8987)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const DIST = process.env.FRONT_DIST ? ['--outDir', process.env.FRONT_DIST] : []
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
// groupe de processus à part : `npx` lance vite dans un enfant, qu'un simple kill() laisserait vivant (et qui servirait l'ancien front à la recette suivante)
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })
process.on('exit', killAll)

// ---------- données : démo d'automaint ; B : marque homonyme + marques dont le nom est un mot du vocabulaire ; C : 150 marques (au-dessus du seuil de 100)
for (const port of [BP, BP2, FP, FP2, EP, EP + 1, EP + 2]) {   // un port déjà servi : une recette plus ancienne tourne encore, ses réponses fausseraient celle-ci
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
}
const tmp = mkdtempSync(path.join(tmpdir(), 'of-l86-'))
const DEMO = path.join(ROOT, 'samples/automaint/automaint-demo-data.ttl')
const PFX = '@prefix am: <https://w3id.org/ontoforge/automaint#> .\n'
const TTL_B = PFX + 'am:brand_renault_bis a am:Brand ; am:brandName "Renault" ; am:displayName "Renault" .\nam:brand_engine a am:Brand ; am:brandName "Engine" ; am:displayName "Engine" .\n'
const TTL_C = PFX + Array.from({ length: 150 }, (_, i) => `am:brand_zz${i} a am:Brand ; am:brandName "Zzmarque ${i}" ; am:displayName "Zzmarque ${i}" .`).join('\n') + '\n'
const fB = path.join(tmp, 'b.ttl'), fC = path.join(tmp, 'c.ttl'); writeFileSync(fB, TTL_B); writeFileSync(fC, TTL_C)
const EPS = { a: EP, b: EP + 1, c: EP + 2 }
run(PY, [path.join(ROOT, 'tools/recette/l86_sparql_endpoint.py'), String(EPS.a), DEMO])
run(PY, [path.join(ROOT, 'tools/recette/l86_sparql_endpoint.py'), String(EPS.b), DEMO, fB])
run(PY, [path.join(ROOT, 'tools/recette/l86_sparql_endpoint.py'), String(EPS.c), DEMO, fC])

const backend = (port, extra = {}) => { const d = mkdtempSync(path.join(tmpdir(), 'of-l86d-')); return run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(port), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock', ONTOFORGE_QUERY_CONFIG: '', ONTOFORGE_RATE_LIMIT: '0', ...extra } }) }
backend(BP); backend(BP2, { ONTOFORGE_INDIVIDUALS_MAX_COMPLETE: '100' })
const front = (fp, bp) => run('npx', ['vite', 'preview', '--port', String(fp), '--strictPort', ...DIST], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${bp}` } })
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
async function mkEndpoint(bp, id, port) {
  const r = await fetch(`http://127.0.0.1:${bp}/api/settings/endpoints`, { method: 'POST', headers: J, body: JSON.stringify({ id, name: id, url: `http://127.0.0.1:${port}/sparql`, auth: 'none' }) })
  if (!r.ok) throw new Error('endpoint ' + id + ' : ' + r.status)
}
const world = {
  a: { fp: FP, bp: BP, pid: await mkProject(BP, 'l86a'), ep: 'ep-a', epUrl: EPS.a },
  b: { fp: FP, bp: BP, pid: await mkProject(BP, 'l86b', TTL_B), ep: 'ep-b', epUrl: EPS.b },
  c: { fp: FP2, bp: BP2, pid: await mkProject(BP2, 'l86c', TTL_C), ep: 'ep-c', epUrl: EPS.c },
}
await mkEndpoint(BP, 'ep-a', EPS.a); await mkEndpoint(BP, 'ep-b', EPS.b); await mkEndpoint(BP2, 'ep-c', EPS.c)

// ---------- cas. v : valeurs attendues affichées dans le guidé ; bar : VALUES ou REGEX dans la barre libre ; srcs : sources essayées
const ALL = ['local', 'nommé', 'temporaire']
const CASES = [
  { id: 'a1-connues-ou', w: 'a', text: 'vehicle model made by renault or toyota', bar: 'VALUES', v: ['Renault', 'Toyota'], srcs: ALL },
  { id: 'a2-accent', w: 'a', text: 'vehicle model made by citroen', bar: 'VALUES', v: ['Citroën'], srcs: ALL },
  { id: 'a3-classe-citee', w: 'a', text: 'brand citroën', bar: 'VALUES', v: ['Citroën'], srcs: ['local'] },
  { id: 'a4-inconnue', w: 'a', text: 'vehicle model made by zorglub', bar: 'REGEX', v: ['zorglub'], text_filter: true, srcs: ALL },
  { id: 'a5-mixte', w: 'a', text: 'vehicle model made by renault or zorglub', bar: 'REGEX', v: ['renault', 'zorglub'], text_filter: true, srcs: ALL },
  { id: 'a6-attribut-texte', w: 'a', text: 'vehicle model with model name Yaris', bar: 'REGEX', v: ['Yaris'], text_filter: true, srcs: ['local'] },
  { id: 'a7-guillemets', w: 'a', text: 'vehicle model made by "Renault Trucks"', bar: 'REGEX', v: ['Renault Trucks'], text_filter: true, srcs: ['local'] },
  { id: 'a8-course-frappe-clic', w: 'a', text: 'vehicle model made by renault', pre: 'vehicle model made by ren', race: true, bar: 'VALUES', v: ['Renault'], srcs: ['local'] },
  { id: 'b1-homonymes', w: 'b', text: 'vehicle model made by renault', bar: 'REGEX', v: ['renault'], text_filter: true, choices: 2, srcs: ['local', 'nommé'] },
  { id: 'b2-homonymes-choix', w: 'b', text: 'vehicle model made by renault', pick: 0, bar: 'VALUES', v: ['Renault'], srcs: ['local', 'nommé'] },
  { id: 'b3-valeur-mot-de-vocabulaire', w: 'b', text: 'vehicle model made by engine', constat: true, srcs: ['local'] },
  { id: 'b4-valeur-mot-de-vocabulaire-guillemets', w: 'b', text: 'vehicle model made by "engine"', bar: 'VALUES', v: ['Engine'], srcs: ['local'] },
  { id: 'c1-seuil-connue', w: 'c', text: 'vehicle model made by renault', bar: 'VALUES', v: ['Renault'], srcs: ['local', 'nommé'] },
  { id: 'c2-seuil-inconnue', w: 'c', text: 'vehicle model made by zorglub', bar: 'REGEX', v: ['zorglub'], text_filter: true, srcs: ['local', 'nommé'] },
  { id: 'c3-seuil-mixte', w: 'c', text: 'vehicle model made by toyota or zorglub', bar: 'REGEX', v: ['toyota', 'zorglub'], text_filter: true, srcs: ['local'] },
]

const ONLY = (process.env.ONLY || '').split(',').filter(Boolean)   // ex. ONLY=a1,a8 : ne rejouer que ces cas (préfixe d'identifiant)
// Le petit endpoint de test (rdflib) met une dizaine de secondes à répondre à une recherche par préfixe ; le serveur plafonne le chargement des
// individus à 10 s et, au-delà, garde le repli par texte (comportement voulu de L75). On réchauffe donc le cache du serveur, une requête après
// l'autre, pour que la recette mesure l'écran et non la lenteur de cet endpoint.
for (const c of CASES.filter(x => x.w === 'c' && x.srcs.includes('nommé'))) {
  await fetch(`http://127.0.0.1:${world.c.bp}/api/projects/${world.c.pid}/query/search/parse`, { method: 'POST', headers: J, body: JSON.stringify({ text: c.text, lang: 'fr', endpoint_id: world.c.ep }), signal: AbortSignal.timeout(90000) }).catch(() => {})
}
const browser = await chromium.launch()
const results = []; const out = []; const errs = []
const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }

async function open(w, delay = 100) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, colorScheme: 'light', locale: 'fr-FR' })
  await ctx.addInitScript(d => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', 'fr'); localStorage.setItem('ontoforge.search.live', JSON.stringify({ live: false, delay: d })) } catch {} }, delay)
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`http://127.0.0.1:${world[w].fp}/#/projet/${world[w].pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 30000 })
  return { ctx, page }
}
async function chooseSource(page, w, kind) {
  const sel = page.locator('.qep select')
  if (kind === 'local') { await sel.selectOption('__local') }
  else if (kind === 'nommé') { await sel.selectOption(world[w].ep) }
  else {
    await sel.selectOption('__new')
    await page.locator('.qtmp input[type=url]').fill(`http://127.0.0.1:${world[w].epUrl}/sparql`)
    await page.locator('.qtmp').getByRole('button', { name: /Utiliser|Use/ }).click()
  }
  await sleep(600)
}
const BAD = /\u0300-\u036f|correspond à l'expression|matches the expression/
async function probe(c, src) {
  const { ctx, page } = await open(c.w, c.race ? 900 : 100)
  const r = { id: c.id, source: src, text: c.text }
  try {
    await chooseSource(page, c.w, src)
    const bar = async () => (await page.locator('[data-testid=qs-sparql]').innerText().catch(() => '')).replace(/\s+/g, ' ')
    if (c.race) {   // frappe d'abord une phrase courte (« … ren » : motif), attend l'analyse, puis complète et clique AUSSITÔT (analyse du mot complet pas encore revenue)
      await page.fill('[data-testid=qs-input]', c.pre); await sleep(2500)
      await page.fill('[data-testid=qs-input]', c.text)
    } else {
      await page.fill('[data-testid=qs-input]', c.text)
      // une source lente (chargement des individus par préfixe) répond après la frappe : on attend la barre attendue (40 s au plus), puis on constate
      const t0 = Date.now()
      while (Date.now() - t0 < 40000) { const b = await bar(); if (c.bar && b.includes(c.bar === 'VALUES' ? 'VALUES ?' : 'REGEX')) break; if (!c.bar && b) break; await sleep(500) }
      await sleep(1500)
      if (c.pick !== undefined) {
        r.choices = await page.locator('[data-testid=qs-choice]').count()
        await page.locator('[data-testid=qs-choice]').nth(c.pick).click(); await sleep(2500)
      }
    }
    if (!c.race) { r.bar = await bar(); r.barKind = /REGEX/.test(r.bar) ? 'REGEX' : /VALUES \?/.test(r.bar) ? 'VALUES' : 'aucun'; r.choices = r.choices ?? await page.locator('[data-testid=qs-choice]').count() }
    if (!c.pick && !c.race) await page.locator('[data-testid=qsearch]').screenshot({ path: `${SHOTS}/${MODE}-${c.id}-${src.slice(0, 3)}-1-barre.png` }).catch(() => {})
    await page.click('[data-testid=qs-ai]')
    await page.waitForSelector('[data-testid=q-sentence]', { timeout: 30000 })
    await sleep(2200)   // le panneau de code se reconstruit après une petite attente
    const sentence = (await page.locator('[data-testid=q-sentence]').innerText()).replace(/\s+/g, ' ')
    const rows = await page.locator('.qf').evaluateAll(els => els.map(e => [...e.querySelectorAll('select')].map(s => s.selectedOptions[0]?.textContent).concat([...e.querySelectorAll('input[type=text],input[type=search],input:not([type]),textarea')].map(i => i.value), [...e.querySelectorAll('input[type=checkbox]:checked')].map(i => i.closest('label')?.innerText || 'coché')).join(' | ')))
    const code = (await page.locator('.qcode-ed').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    Object.assign(r, { sentence, rows, guidedRegexInSparql: /REGEX/.test(code), guidedValues: /VALUES|IN \(/.test(code), motifAffiche: BAD.test(sentence + ' ' + rows.join(' ')) })
    if (c.race) { r.barKind = 'n/a (clic immédiat)' }
    await page.screenshot({ path: `${SHOTS}/${MODE}-${c.id}-${src.slice(0, 3)}-2-guide.png`, clip: { x: 236, y: 60, width: 1204, height: 760 } }).catch(() => {})
  } catch (e) { r.erreur = e.message.split('\n')[0] }
  await ctx.close()
  return r
}

try {
  for (const c of CASES.filter(x => !ONLY.length || ONLY.some(o => x.id.startsWith(o)))) for (const src of c.srcs) {
    const r = await probe(c, src); results.push(r)
    const tag = `${c.id} [${src}]`
    console.log(`   barre=${r.barKind} guidé « ${r.sentence ?? ''} » | rows=${JSON.stringify(r.rows)} | regex dans le SPARQL regénéré : ${r.guidedRegexInSparql}`)
    if (MODE === 'avant') { ok(tag + ' (constat)', !r.erreur, r.erreur); continue }
    if (c.constat) { ok(tag + ' : constaté, sans plantage', !r.erreur, r.sentence); continue }
    ok(tag + ' : aucune erreur', !r.erreur, r.erreur)
    if (r.erreur) continue
    if (!c.race) ok(tag + ` : barre = ${c.bar}`, r.barKind === c.bar, r.barKind)
    ok(tag + ' : aucun motif d\'accents affiché dans le guidé', !r.motifAffiche, r.sentence)
    const hay = (r.sentence + ' ' + r.rows.join(' ')).toLowerCase()
    const sen = r.sentence.toLowerCase()   // la PHRASE écrit la valeur (libellé ou texte tapé), pas seulement la liste à cocher
    ok(tag + ' : la phrase écrit la valeur (' + c.v.join(', ') + ')', c.v.every(x => sen.replace(/\w+_\w+/g, '').includes(x.toLowerCase())) && c.v.every(x => hay.includes(x.toLowerCase())), r.sentence)
    if (!c.text_filter) ok(tag + ' : SPARQL regénéré sans REGEX (valeur directe)', !r.guidedRegexInSparql)
    if (c.choices) ok(tag + ` : ${c.choices} candidats proposés, jamais devinés`, r.choices === c.choices, String(r.choices))
  }
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally {
  writeFileSync(path.join(OUT, `resultats-${MODE}.json`), JSON.stringify(results, null, 1))
  await browser.close(); killAll()
}
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(MODE === 'avant' || out.every(Boolean) ? 0 : 1)
