// Builds site/assets/og-fr.png and og-en.png (1200x630) from local files only: node journal/L54/site/og.mjs
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
const require = createRequire(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../frontend/package.json'))
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const A = pathToFileURL(path.join(ROOT, 'site/assets')).href
const TXT = { fr: ['OWL 2 · SHACL · Curiosity · Neo4j', "Modélisez vos données, de l'ontologie au property graph."], en: ['OWL 2 · SHACL · Curiosity · Neo4j', 'Model your data, from ontology to property graph.'] }
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } })
for (const lang of ['en', 'fr']) {
const html = `<!DOCTYPE html><html><head><style>
@font-face{font-family:P;src:url(${A}/fonts/ibm-plex-sans-latin-700-normal.woff2)}
@font-face{font-family:M;src:url(${A}/fonts/ibm-plex-mono-latin-400-normal.woff2)}
body{margin:0;width:1200px;height:630px;background:#fff;overflow:hidden;font-family:P;color:#14213d;position:relative}
.t{position:absolute;left:72px;top:84px;width:600px}
.e{font:15px M;letter-spacing:.08em;color:#0b6e6e;text-transform:uppercase}
h1{font-size:54px;line-height:1.08;margin:22px 0 0;letter-spacing:-.02em}
.b{position:absolute;left:72px;bottom:64px;display:flex;align-items:center;gap:14px;font-size:30px}
.b img{width:56px;height:56px;image-rendering:pixelated}.b span{color:#0b6e6e}
.s{position:absolute;left:690px;top:96px;width:760px;border:1px solid #e1e6ec;border-radius:14px;overflow:hidden;box-shadow:0 12px 40px rgba(20,33,61,.12)}
.s img{width:100%;display:block}
.k{position:absolute;left:600px;top:400px;width:150px;height:150px;image-rendering:pixelated}
</style></head><body>
<div class="t"><div class="e">${TXT[lang][0]}</div><h1>${TXT[lang][1]}</h1></div>
<div class="b"><img src="${A}/krakie/accueil.svg"><div>Onto<span>Forge</span></div></div>
<div class="s"><img src="${A}/img/app/${lang}/clair/ontologie.webp"></div>
<img class="k" src="${A}/krakie/reflechit.svg">
</body></html>`
const tmp = path.join(mkdtempSync(path.join(tmpdir(), 'og-')), 'og.html'); writeFileSync(tmp, html)
await p.goto(pathToFileURL(tmp).href, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready)
await p.screenshot({ path: path.join(ROOT, `site/assets/og-${lang}.png`) })
}
await b.close()
