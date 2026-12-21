// L90 : recette « fournisseur LLM par code » (lots/L90.md, CA-14). Backend jetable (mode local : le compte implicite est administrateur),
// drapeau ONTOFORGE_CUSTOM_LLM=1, front compilé servi par vite preview. Parcours : Paramètres > LLM > « Fournisseurs par code (projet) »,
// gabarit minimal, enregistrer, tester (diagnostic de syntaxe puis exécution), approuver l'empreinte, activer, case de portée ; le fournisseur
// apparaît dans le sélecteur de l'écran Assistant du projet ; une modification du code le repasse « à réapprouver » ; drapeau éteint : section absente.
// L93 (SEC-L90-01) : sans authentification la fonction est refusée ; le backend principal pose donc ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1
// (dérogation explicite, instance jetable sur 127.0.0.1) et un troisième backend (drapeau allumé, sans dérogation) montre le refus.
// L93 (SEC-L90-05, 10) : approbation en deux temps (confirmation avec empreintes et case « J'ai relu »), refusée sur un code trompeur ;
// la portée fait partie de la configuration approuvée (réapprobation après la case).
// L94 (SEC-L93-02 à 04) : la confirmation liste les adresses du code ; une adresse à lettre cyrillique ne s'approuve pas ; l'approbation sans
// empreinte de configuration est refusée ; deux backends de plus : variable du mode PC + écoute déclarée publique (fermé), mode PC réel (ouvert).
// Usage : cd frontend && npm run build && cd .. && BACKEND_PORT=8890 BACKEND2_PORT=8891 BACKEND3_PORT=8892 FRONT_PORT=4890 FRONT2_PORT=4891 FRONT3_PORT=4892 \
//   RECETTE_OUT=journal/L93 PYTHON=python3 node tools/recette/l90_custom_llm.mjs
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
const OUT = path.join(ROOT, process.env.RECETTE_OUT || 'journal/L90'); const SHOTS = path.join(OUT, 'screens'); mkdirSync(SHOTS, { recursive: true })
const BP = +(process.env.BACKEND_PORT || 8890), BP2 = +(process.env.BACKEND2_PORT || 8891), FP = +(process.env.FRONT_PORT || 4890), FP2 = +(process.env.FRONT2_PORT || 4891)
const BP3 = +(process.env.BACKEND3_PORT || 8892), FP3 = +(process.env.FRONT3_PORT || 4892)
const BP4 = +(process.env.BACKEND4_PORT || 8893), BP5 = +(process.env.BACKEND5_PORT || 8894)
const PY = process.env.PYTHON || (existsSync('/home/claude/venv/bin/python') ? '/home/claude/venv/bin/python' : 'python3')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const procs = []
const run = (c, a, o) => { const p = spawn(c, a, { stdio: 'ignore', detached: true, ...o }); procs.push(p); return p }
const killAll = () => procs.forEach(p => { try { process.kill(-p.pid) } catch {} })   // seulement les processus lancés ici
process.on('exit', killAll)
for (const port of [BP, BP2, BP3, BP4, BP5, FP, FP2, FP3]) {
  if (await fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false)) { console.error('port déjà utilisé : ' + port); process.exit(2) }
}
const backend = (port, flag, allowNoauth = '', more = {}) => { const d = mkdtempSync(path.join(tmpdir(), 'of-l90-')); return run(PY, ['-m', 'uvicorn', 'ontoforge.main:app', '--port', String(port), '--log-level', 'warning'],
  { cwd: path.join(ROOT, 'backend'), env: { ...process.env, PYTHONPATH: '.', ONTOFORGE_DATA: d, ONTOFORGE_LOCAL_STORE_DIR: path.join(d, 'ls'), ONTOFORGE_LLM_PROVIDER: 'mock',
    ONTOFORGE_RATE_LIMIT: '0', ONTOFORGE_CUSTOM_LLM: flag, ONTOFORGE_CUSTOM_LLM_PACKAGES: path.join(d, 'pk'), ONTOFORGE_AUTH: '',
    ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH: allowNoauth, ONTOFORGE_LOCAL_PC_PORT: '', ONTOFORGE_BIND_HOST: '', ...more } }) }
backend(BP, '1', '1'); backend(BP2, ''); backend(BP3, '1')
// L94 (SEC-L93-03) : 4 = variable du mode PC + écoute déclarée publique : fermé ; 5 = mode PC (garde montée, 127.0.0.1) : ouvert
backend(BP4, '1', '', { ONTOFORGE_LOCAL_PC_PORT: String(BP4), ONTOFORGE_BIND_HOST: '0.0.0.0' }); backend(BP5, '1', '', { ONTOFORGE_LOCAL_PC_PORT: String(BP5) })
const front = (fp, bp) => run('npx', ['vite', 'preview', '--port', String(fp), '--strictPort'], { cwd: path.join(ROOT, 'frontend'), env: { ...process.env, ONTOFORGE_API: `http://127.0.0.1:${bp}` } })
front(FP, BP); front(FP2, BP2); front(FP3, BP3)
const wait = async url => { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).ok) return } catch {} await sleep(500) } throw new Error('indisponible : ' + url) }
await Promise.all([BP, BP2, BP3, BP4, BP5].map(p => wait(`http://127.0.0.1:${p}/api/health`)).concat([FP, FP2, FP3].map(p => wait(`http://127.0.0.1:${p}`))))
const J = { 'content-type': 'application/json' }
const B = `http://127.0.0.1:${BP}/api`
const pid = (await (await fetch(B + '/projects', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Recette L90', sample: 'automaint' }) })).json()).id
await fetch(B + '/settings', { method: 'PUT', headers: J, body: JSON.stringify({ language: { ui: 'fr', labels: 'fr', assistant: 'fr' } }) })

const results = []
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail }); console.log((ok ? 'OK  ' : 'KO  ') + id + (detail ? ' — ' + detail : '')) }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1360, height: 1000 } })
await ctx.addInitScript(() => { try { localStorage.setItem('ontoforge.tour.done', '1'); localStorage.setItem('ontoforge.tour.offer', '1'); localStorage.setItem('ontoforge.lang', 'fr') } catch {} })
const page = await ctx.newPage()
const shot = async name => page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true })
const typeCode = async text => {   // remplace le contenu de l'éditeur CodeMirror
  const ed = page.locator('[data-testid="cllm-code"] .cm-content'); await ed.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Delete')
  await page.evaluate(t => { const v = document.querySelector('[data-testid="cllm-code"] .cm-content'); v.focus(); document.execCommand('insertText', false, t) }, text)
}
try {
  await page.goto(`http://127.0.0.1:${FP}/#/parametres`); await page.waitForSelector('[data-testid="cllm-section"]', { timeout: 20000 })
  check('section-visible-drapeau-allume', await page.locator('[data-testid="cllm-section"]').isVisible())
  await page.selectOption('[data-testid="cllm-project"]', pid)
  await page.click('[data-testid="cllm-add"]'); await page.waitForSelector('[data-testid="cllm-form"]')
  await page.fill('[data-testid="cllm-name"]', 'Écho de recette')
  await page.selectOption('[data-testid="cllm-template"]', 'echo'); await sleep(300)
  await page.click('[data-testid="cllm-save"]'); await page.waitForSelector('[data-testid="cllm-status"]')
  check('enregistre-non-approuve', (await page.textContent('[data-testid="cllm-status"]')).includes('approuver'))
  await shot('01-enregistre-a-approuver')
  // diagnostic de compilation : erreur de syntaxe montrée sans exécution
  await typeCode('def create_provider(ctx):\n    return (\n'); await sleep(900)
  await page.click('[data-testid="cllm-test"]'); await page.waitForSelector('[data-testid="cllm-test-result"]')
  const r1 = await page.textContent('[data-testid="cllm-test-result"]')
  check('test-erreur-syntaxe', /syntaxe/i.test(r1) && /ligne/.test(r1), r1.slice(0, 120))
  await shot('02-diagnostic-syntaxe')
  await page.selectOption('[data-testid="cllm-template"]', 'echo'); await sleep(900)   // retour au code enregistré (gabarit)
  if (await page.isEnabled('[data-testid="cllm-save"]')) { await page.click('[data-testid="cllm-save"]'); await sleep(600) }
  await page.click('[data-testid="cllm-test"]'); await page.waitForFunction(() => /OK ping|exécuté/.test(document.querySelector('[data-testid="cllm-test-result"]')?.textContent || ''), null, { timeout: 20000 })
  const r2 = await page.textContent('[data-testid="cllm-test-result"]')
  check('test-execute-complete-et-stream', r2.includes('OK ping') && /Flux/.test(r2), r2.slice(0, 160))
  await shot('03-test-reussi')
  // L93 (SEC-L90-05) : un caractère bidirectionnel dans le code enregistré rend l'approbation impossible
  await typeCode('# piège \u202e fin\n' + (await (await fetch(`${B}/admin/llm-custom/templates`)).json()).templates.echo.code)
  await page.click('[data-testid="cllm-save"]'); await sleep(1500)
  const trap = await page.textContent('[data-testid="cllm-form"]')
  check('code-trompeur-approbation-impossible', await page.isDisabled('[data-testid="cllm-approve"]') && /bidirectionnel/.test(trap), trap.match(/[^.]*bidirectionnel[^.]*/)?.[0]?.slice(0, 120))
  await shot('03b-code-trompeur-refuse')
  await page.selectOption('[data-testid="cllm-template"]', 'echo'); await sleep(900)
  await page.click('[data-testid="cllm-save"]'); await sleep(900)
  // approbation en deux temps (L93) : confirmation avec empreintes, case « J'ai relu », puis activation et portée
  const approve = async () => {
    await page.click('[data-testid="cllm-approve"]'); await page.waitForSelector('[data-testid="cllm-approve-confirm"]')
    const goOff = await page.isDisabled('[data-testid="cllm-approve-go"]')
    await page.check('[data-testid="cllm-approve-reviewed"]'); await page.click('[data-testid="cllm-approve-go"]')
    await page.waitForSelector('[data-testid="cllm-approve-confirm"]', { state: 'detached' })
    return goOff
  }
  await page.click('[data-testid="cllm-approve"]'); await page.waitForSelector('[data-testid="cllm-approve-confirm"]')
  const conf = await page.textContent('[data-testid="cllm-approve-confirm"]')
  check('confirmation-empreintes', /SHA-256/.test(conf) && /configuration/.test(conf) && /ligne/.test(conf) && await page.isDisabled('[data-testid="cllm-approve-go"]'), conf.slice(0, 160))
  const addrTxt = await page.textContent('[data-testid="cllm-approve-addresses"]').catch(() => '')
  check('confirmation-adresses', /Adresses/.test(addrTxt || ''), (addrTxt || '').slice(0, 120))
  await shot('04a-confirmation-approbation')
  await page.check('[data-testid="cllm-approve-reviewed"]'); await page.click('[data-testid="cllm-approve-go"]'); await page.waitForSelector('[data-testid="cllm-enable"]')
  await page.click('[data-testid="cllm-enable"]'); await page.waitForSelector('[data-testid="cllm-disable"]')
  check('approuve-et-actif', (await page.textContent('[data-testid="cllm-status"]')).includes('Actif'))
  await page.check('[data-testid="cllm-shared"]'); await page.click('[data-testid="cllm-save"]'); await sleep(800)
  check('portee-a-reapprouver', /réapprouver/.test(await page.textContent('[data-testid="cllm-status"]')))
  check('reapprobation-apres-portee', await approve())
  await sleep(500)
  await shot('04-approuve-actif-portee')
  const api = await (await fetch(`${B}/admin/llm-custom/projects/${pid}`)).json()
  const prov = api.providers[0]
  check('api-approuve-partage', prov.approved && prov.enabled && prov.shared && prov.approval?.sha256 === prov.sha256)
  // L94 (SEC-L93-02, 04) : adresse à lettre cyrillique refusée ; approbation sans empreinte de configuration refusée ; adresses en ASCII
  const tpl = (await (await fetch(`${B}/admin/llm-custom/templates`)).json()).templates.echo.code
  const hom = await (await fetch(`${B}/admin/llm-custom/projects/${pid}`, { method: 'POST', headers: J, body: JSON.stringify({ name: 'Sosie', code: tpl + 'URL = "https://\u0430pi.example.org/v1"\n' }) })).json()
  const rHom = await fetch(`${B}/admin/llm-custom/projects/${pid}/${hom.id}/approve`, { method: 'POST', headers: J, body: JSON.stringify({ sha256: hom.sha256, fingerprint: hom.fingerprint }) })
  check('adresse-sosie-refusee', rHom.status === 422 && /lettre non latine|non ASCII/.test((await rHom.json()).detail) && hom.addresses?.[0]?.ascii_host?.startsWith('xn--'), `${rHom.status} ${hom.addresses?.[0]?.ascii_host}`)
  const plain = await (await fetch(`${B}/admin/llm-custom/projects/${pid}`, { method: 'POST', headers: J, body: JSON.stringify({ name: 'Sans empreinte', code: tpl }) })).json()
  const rNoFp = await fetch(`${B}/admin/llm-custom/projects/${pid}/${plain.id}/approve`, { method: 'POST', headers: J, body: JSON.stringify({ sha256: plain.sha256 }) })
  check('approbation-sans-empreinte-refusee', rNoFp.status === 422, String(rNoFp.status))
  for (const x of [hom, plain]) await fetch(`${B}/admin/llm-custom/projects/${pid}/${x.id}`, { method: 'DELETE' })
  // sélecteur de l'écran Assistant du projet
  await page.goto(`http://127.0.0.1:${FP}/#/projet/${pid}/assistant`); await sleep(2500)
  const opts = await page.$$eval('select option', os => os.map(o => o.value))
  check('selecteur-assistant', opts.includes(prov.provider_id), opts.join(' | '))
  await shot('05-selecteur-assistant')
  // une ligne changée : à réapprouver, plus listé comme utilisable
  await fetch(`${B}/admin/llm-custom/projects/${pid}/${prov.id}`, { method: 'PUT', headers: J, body: JSON.stringify({ code: prov.code + '\n# modifié\n' }) })
  const st = await (await fetch(`${B}/assistant/status?project_id=${pid}`)).json()
  const row = st.providers.find(x => x.id === prov.provider_id)
  check('modification-invalide-approbation', row && row.configured === false)
  await page.goto(`http://127.0.0.1:${FP}/#/parametres`); await page.waitForSelector('[data-testid="cllm-table"]')
  await page.selectOption('[data-testid="cllm-project"]', pid); await sleep(800)
  check('tableau-a-reapprouver', (await page.textContent('[data-testid="cllm-table"]')).includes('réapprouver'))
  await shot('06-code-modifie-a-reapprouver')
  // drapeau éteint (autre backend) : pas de section
  const p2 = await ctx.newPage()
  await p2.goto(`http://127.0.0.1:${FP2}/#/parametres`); await sleep(2500)
  check('drapeau-eteint-section-absente', (await p2.locator('[data-testid="cllm-section"]').count()) === 0)
  await p2.screenshot({ path: path.join(SHOTS, '07-drapeau-eteint.png'), fullPage: true })
  // L93 (SEC-L90-01) : drapeau allumé, aucune authentification, aucune dérogation : refus expliqué, API en 404
  const p3 = await ctx.newPage()
  await p3.goto(`http://127.0.0.1:${FP3}/#/parametres`); await p3.waitForSelector('[data-testid="cllm-blocked"]', { timeout: 20000 }).catch(() => {})
  const blockedTxt = (await p3.locator('[data-testid="cllm-blocked"]').textContent().catch(() => '')) || ''
  const st3 = (await fetch(`http://127.0.0.1:${BP3}/api/admin/llm-custom/templates`)).status
  check('sans-authentification-refuse', /authentification/.test(blockedTxt) && (await p3.locator('[data-testid="cllm-section"]').count()) === 0 && st3 === 404, `${st3} ${blockedTxt.slice(0, 80)}`)
  await p3.screenshot({ path: path.join(SHOTS, '08-sans-authentification-refuse.png'), fullPage: true })
  // L94 (SEC-L93-03) : la variable du mode PC ne suffit pas (écoute déclarée publique) ; le vrai mode PC (garde montée, boucle locale) ouvre
  const f4 = await (await fetch(`http://127.0.0.1:${BP4}/api/features/custom-llm`)).json()
  const f5 = await (await fetch(`http://127.0.0.1:${BP5}/api/features/custom-llm`)).json()
  check('mode-pc-variable-seule-ferme', f4.enabled === false && f4.blocked === 'noauth', JSON.stringify(f4))
  check('mode-pc-garde-montee-ouvert', f5.enabled === true, JSON.stringify(f5))
} catch (e) {
  check('exception', false, String(e).slice(0, 300)); await shot('zz-erreur').catch(() => {})
} finally {
  await browser.close()
  writeFileSync(path.join(OUT, 'recette.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1))
  const ko = results.filter(r => !r.ok).length
  console.log(`${results.length - ko}/${results.length} OK`)
  killAll(); process.exit(ko ? 1 : 0)
}
