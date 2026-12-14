// L65 : recette courte de la recherche directe (écran Requêtes) et des suggestions de vocabulaire dans la saisie de l'assistant.
// Ontologie générique (livres, auteurs) importée, données chargées dans le triplestore local. Clair et sombre, fr et en.
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8965 FRONT_PORT=4965 PYTHON=python3 node tools/recette/l65_recherche.mjs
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
const SHOTS = path.join(ROOT, 'journal/L65/screens'); mkdirSync(SHOTS, { recursive: true })
const BP = process.env.BACKEND_PORT || 8965, FP = process.env.FRONT_PORT || 4965
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', ...o }); procs.push(p); return p }
process.on('exit', () => procs.forEach(p => p.kill()))
const data = mkdtempSync(path.join(tmpdir(), 'of-l65-'))
run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(BP), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, ONTOFORGE_DATA: data, ONTOFORGE_LOCAL_STORE_DIR: path.join(data, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock' } })
run('npx', ['vite', 'preview', '--port', String(FP), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${BP}` } })
const B = `http://127.0.0.1:${BP}/api`, base = `http://127.0.0.1:${FP}`
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/health')).ok) break } catch {} await sleep(500) }
for (let i = 0; i < 60; i++) { try { if ((await fetch(base)).ok) break } catch {} await sleep(500) }

const EX = 'https://example.org/lib#'
const TTL = `@prefix : <${EX}> . @prefix owl: <http://www.w3.org/2002/07/owl#> . @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
<${EX}> a owl:Ontology .
:Book a owl:Class ; rdfs:label "Livre"@fr, "Book"@en .
:Author a owl:Class ; rdfs:label "Auteur"@fr, "Author"@en .
:writtenBy a owl:ObjectProperty ; rdfs:domain :Book ; rdfs:range :Author ; rdfs:label "écrit par"@fr, "written by"@en .
:pageCount a owl:DatatypeProperty ; rdfs:domain :Book ; rdfs:range xsd:integer ; rdfs:label "nombre de pages"@fr, "page count"@en .
:title a owl:DatatypeProperty ; rdfs:domain :Book ; rdfs:range xsd:string ; rdfs:label "titre"@fr, "title"@en .`
const DATA = `@prefix : <${EX}> .
:b1 a :Book ; :title "Premier" ; :pageCount 120 ; :writtenBy :a1 .
:b2 a :Book ; :title "Second" ; :pageCount 450 ; :writtenBy :a1 .
:b3 a :Book ; :title "Troisième" ; :pageCount 14 .
:a1 a :Author .`
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'l65' }) })).json()).id
const form = (name, text, extra = {}) => { const f = new FormData(); f.append('file', new Blob([text]), name); for (const [k, v] of Object.entries(extra)) f.append(k, v); return f }
await fetch(`${B}/projects/${pid}/import`, { method: 'POST', body: form('lib.ttl', TTL, { kind: 'ontology' }) })
await fetch(`${B}/projects/${pid}/store/load`, { method: 'POST', body: form('d.ttl', DATA, { inference: 'none' }) })

const out = []; const ok = (n, c, d = '') => { out.push(!!c); console.log((c ? 'OK  ' : 'KO  ') + n + (d ? ' :: ' + d : '')) }
const browser = await chromium.launch()
const errs = []
const openPage = async (scheme, lang) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, locale: lang === 'en' ? 'en-GB' : 'fr-FR' })
  await ctx.addInitScript(l => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', l) } catch {} }, lang)
  const page = await ctx.newPage()
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)))
  await page.goto(`${base}/#/projet/${pid}/requetes`)
  await page.waitForSelector('[data-testid=qs-input]', { timeout: 20000 })
  await page.selectOption('.qep select', '__local')
  return page
}
try {
  const page = await openPage('light', 'fr')
  const posts = []; page.on('request', r => { if (r.method() === 'POST') posts.push(r.url().replace(/^.*\/api/, '')) })
  // 1. autocomplétion au clavier
  await page.click('[data-testid=qs-input]'); await page.keyboard.type('liv')
  await page.waitForSelector('[role=listbox]:not([hidden]) [role=option]', { timeout: 5000 })
  const first = await page.locator('[role=listbox]:not([hidden]) [role=option]').first().innerText()
  ok('autocomplétion : « liv » propose la classe Livre', /Livre/.test(first), first.replace(/\n/g, ' '))
  await page.screenshot({ path: `${SHOTS}/01-autocompletion.png` })
  await page.keyboard.press('ArrowDown')
  ok('option active annoncée (aria-activedescendant)', !!(await page.getAttribute('[data-testid=qs-input]', 'aria-activedescendant')))
  await page.keyboard.press('Enter')
  ok('Entrée insère le libellé', (await page.inputValue('[data-testid=qs-input]')) === 'Livre ', await page.inputValue('[data-testid=qs-input]'))
  // 2. analyse, mots surlignés, résultats en direct désactivés par défaut
  ok('« Résultats en direct » décoché par défaut', !(await page.isChecked('[data-testid=qs-live]')))
  ok('curseur de délai grisé tant que la case est décochée', await page.isDisabled('[data-testid=qs-delay]'))
  await page.keyboard.type('de plus de 100 pages zorglub')
  await page.waitForSelector('[data-testid=qs-reading] mark.qs-r-attribute', { timeout: 5000 })
  const classes = await page.locator('[data-testid=qs-reading] mark').evaluateAll(ms => ms.map(m => m.className))
  ok('« Livre » surligné comme classe, « pages » comme filtre', classes.some(c => /qs-r-class/.test(c)) && classes.some(c => /qs-r-attribute qs-u-filter/.test(c)), classes.join(' | '))
  ok('mot non reconnu signalé', /zorglub/.test(await page.locator('[data-testid=qs-unmatched]').innerText()))
  ok('SPARQL affiché', /SELECT[\s\S]*>= 101/.test(await page.locator('[data-testid=qs-sparql]').innerText()))
  ok('aucune exécution sans « Résultats en direct »', !posts.some(u => /search\/live|query\/run/.test(u)), posts.join(' '))
  await page.screenshot({ path: `${SHOTS}/02-lecture-sans-direct.png` })
  // 3. résultats en direct, curseur au clavier
  await page.check('[data-testid=qs-live]')
  ok('curseur actif une fois la case cochée', !(await page.isDisabled('[data-testid=qs-delay]')))
  await page.focus('[data-testid=qs-delay]'); await page.keyboard.press('ArrowRight')
  const vt = await page.getAttribute('[data-testid=qs-delay]', 'aria-valuetext')
  ok('flèche droite : 350 ms, valeur lue en clair', vt === '350 ms', vt)
  await page.waitForSelector('[data-testid=qsearch] .qres tbody tr', { timeout: 15000 })
  ok('résultats en direct : 2 livres de plus de 100 pages', (await page.locator('[data-testid=qsearch] .qres tbody tr').count()) === 2, String(await page.locator('[data-testid=qsearch] .qres tbody tr').count()))
  const pref = await page.evaluate(() => localStorage.getItem('ontoforge.search.live'))
  ok('préférences locales retenues', pref === JSON.stringify({ live: true, delay: 350 }), pref)
  await page.screenshot({ path: `${SHOTS}/03-resultats-direct.png` })
  // 4. requête modifiable dans l'éditeur
  await page.click('[data-testid=qs-to-editor]')
  await page.waitForSelector('.qfree .cm-content', { timeout: 5000 })
  ok('« Ouvrir dans l\'éditeur » : SPARQL libre prérempli', /pageCount|>= 101/.test(await page.locator('.qfree .cm-content').innerText()))
  // 5. assistant : suggestions de vocabulaire, aucun appel avant l'envoi
  await page.keyboard.press('Control+k')   // raccourci de l'assistant (le bouton flottant est recouvert par la bibliothèque à 1440×900, voir defauts.md)
  await page.waitForSelector('[data-testid=ag-vocab]', { timeout: 10000 })
  ok('suggestions de vocabulaire désactivées par défaut dans l\'assistant', !(await page.isChecked('[data-testid=ag-vocab]')))
  await page.check('[data-testid=ag-vocab]')
  const before = posts.length
  await page.click('[data-testid=ag-input]'); await page.keyboard.type('Combien de liv')
  await page.waitForSelector('.ag-compose [role=listbox]:not([hidden]) [role=option]', { timeout: 5000 })
  ok('saisie de l\'assistant : « liv » propose Livre', /Livre/.test(await page.locator('.ag-compose [role=option]').first().innerText()))
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter')
  ok('Entrée insère sans envoyer', /Combien de Livre /.test(await page.inputValue('[data-testid=ag-input]')) && posts.length === before, posts.slice(before).join(' '))
  await page.screenshot({ path: `${SHOTS}/04-assistant-vocabulaire.png` })
  // 6. sombre et anglais
  const st = await (await fetch(B + '/settings')).json(); st.language = { ...st.language, ui: 'en' }
  await fetch(B + '/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(st) })
  const dark = await openPage('dark', 'en')
  await dark.click('[data-testid=qs-input]'); await dark.keyboard.type('books page count 14')
  await dark.waitForSelector('[data-testid=qs-reading] mark.qs-r-class', { timeout: 5000 })
  ok('anglais : libellés anglais reconnus, interface en anglais', />= 14/.test(await dark.locator('[data-testid=qs-sparql]').innerText()) && /Live results/.test(await dark.locator('[data-testid=qsearch]').innerText()))
  await dark.screenshot({ path: `${SHOTS}/05-sombre-en.png` })
  ok('aucune erreur JavaScript', errs.length === 0, errs.join(' ; '))
} catch (e) { ok('exception ' + e.message.split('\n')[0], false) } finally { await browser.close(); procs.forEach(p => p.kill()) }
console.log(`${out.filter(Boolean).length}/${out.length}`); process.exit(out.every(Boolean) ? 0 : 1)
