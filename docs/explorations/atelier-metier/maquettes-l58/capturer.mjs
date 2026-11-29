// Captures des maquettes L58 (tableau blanc, frise, Krakie, désaccords).
// Usage : node docs/explorations/atelier-metier/maquettes-l58/capturer.mjs [préfixe]
// Pages ouvertes en file:// (aucun serveur, aucun port), clair et sombre, après le « direct » simulé.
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
  { file: '1-tableau-ba.html', name: '1-tableau-ba', sizes: [[1440, 900]], wait: 3200 },
  { file: '1-tableau-ba.html', q: 'panneau=krakie', name: '1-tableau-ba-reglages-krakie', sizes: [[1440, 900]], wait: 2600 },
  { file: '2-tableau-participant.html', name: '2-tableau-participant', sizes: [[1440, 900]], wait: 2800 },
  { file: '3-frise.html', name: '3-frise', sizes: [[1440, 900]], wait: 2600 },
  { file: '4-desaccords.html', name: '4-desaccords-meme-mot', sizes: [[1440, 900]], wait: 2600 },
  { file: '4-desaccords.html', q: 'cas=2', name: '4-desaccords-deux-mots', sizes: [[1440, 900]], wait: 1600 },
  { file: '5-projection.html', name: '5-projection-actif', sizes: [[1920, 1080], [1440, 900]], wait: 3600 },
  { file: '5-projection.html', q: 'volume=discret', name: '5-projection-discret', sizes: [[1920, 1080]], wait: 2400 },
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
    page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) errors.push(`${p.file}: requête externe ${r.url()}`) })
    const url = pathToFileURL(path.join(HERE, p.file)).href + `?capture=1&theme=${theme === 'clair' ? 'light' : 'dark'}${p.q ? '&' + p.q : ''}`
    await page.goto(url)
    await page.waitForTimeout(p.wait)
    const out = path.join(OUT, `${p.name}-${w}x${h}-${theme}.png`)
    await page.screenshot({ path: out })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight)
    console.log((overflow ? 'DÉBORDE ' : 'ok      ') + path.relative(HERE, out))
    await page.close()
  }
}
await browser.close()
if (errors.length) { console.log('Erreurs :\n' + [...new Set(errors)].join('\n')); process.exitCode = 1 }
