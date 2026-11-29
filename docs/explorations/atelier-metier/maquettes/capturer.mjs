// Captures des maquettes de l'atelier métier (L57). Usage : node docs/explorations/atelier-metier/maquettes/capturer.mjs
// Ouvre chaque page en file:// (aucun serveur, aucun port), clair et sombre, et attend que le « direct » simulé ait joué.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
const require = createRequire(import.meta.url)
const HERE = path.dirname(fileURLToPath(import.meta.url))
let chromium
try { ({ chromium } = require(path.resolve(HERE, '../../../../frontend/node_modules/playwright'))) } catch {
  try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) } }
const OUT = path.join(HERE, 'captures'); mkdirSync(OUT, { recursive: true })

const PAGES = [
  { file: '1-poste-ba.html', name: '1-poste-ba', sizes: [[1440, 900]], wait: 2900 },
  { file: '2-vue-projetee.html', name: '2-vue-projetee', sizes: [[1920, 1080], [1440, 900]], wait: 3600 },
  { file: '3-participant.html', name: '3-participant', sizes: [[1440, 900]], wait: 2600 },
  { file: '4-restitution.html', name: '4-restitution', sizes: [[1440, 900]], wait: 1500 },
]
const only = process.argv[2]
const browser = await chromium.launch()
const errors = []
for (const p of PAGES) {
  if (only && !p.name.startsWith(only)) continue
  for (const [w, h] of p.sizes) for (const theme of ['clair', 'sombre']) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    page.on('pageerror', e => errors.push(`${p.file}: ${e.message}`))
    page.on('console', m => { if (m.type() === 'error') errors.push(`${p.file}: ${m.text()}`) })
    const url = pathToFileURL(path.join(HERE, p.file)).href + `?capture=1&theme=${theme === 'clair' ? 'light' : 'dark'}`
    await page.goto(url)
    await page.waitForTimeout(p.wait)
    const out = path.join(OUT, `${p.name}-${w}x${h}-${theme}.png`)
    await page.screenshot({ path: out })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    console.log((overflow ? 'DÉBORDE ' : 'ok      ') + path.relative(HERE, out))
    await page.close()
  }
}
await browser.close()
if (errors.length) { console.log('Erreurs :\n' + errors.join('\n')); process.exitCode = 1 }
