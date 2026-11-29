// Reusable social visuals (cm request): 1080x1350 (feed, carousels) and 1080x1920 (stories, Reels), 8% safe margins.
// Local files only. Usage: node journal/L54/site/social.mjs  → journal/L54/site/social/*.png
// To add an episode of "Krakie explique", append to EPISODES (texts come from edito; max ~12 words per line).
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { writeFileSync, mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const require = createRequire(path.join(ROOT, 'frontend/package.json'))
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const A = pathToFileURL(path.join(ROOT, 'site/assets')).href
const OUT = path.join(ROOT, 'journal/L54/site/social'); mkdirSync(OUT, { recursive: true })
// raw phone captures from app-captures.mjs (MOBILE_ONLY=1 MOBILE_DSF=2.26), not committed
const RAW = pathToFileURL(path.join(ROOT, 'journal/L54/site/app-raw')).href
const SIZES = [[1080, 1350], [1080, 1920]]

// English first, French second. Texts: edito, textes-site(.en).md « Krakie explains » (lot/L54-voix eba14df).
const L = {
  en: { series: 'Krakie explains', cap: 'OntoForge · app screenshot',
    episodes: [{ n: 1, face: 'reflechit', q: 'What does OntoForge do?', lines: ['You design an OWL ontology.', 'It becomes a Curiosity or Neo4j model.', 'What gets lost is flagged. You decide.'] },
      { n: 2, face: 'loupe', q: 'Data Therapy', lines: ['Experts name their terms and questions.', 'Each term keeps its origin.', 'Nothing enters the model until you click Promote.'] }],
    shots: [{ name: 'ontologie', title: 'Draw the ontology' }, { name: 'carte-metier', title: 'Show it as a business map' }, { name: 'analyse', title: 'Decide what gets lost' }] },
  fr: { series: 'Krakie explique', cap: 'OntoForge · capture de l\'application',
    episodes: [{ n: 1, face: 'reflechit', q: 'OntoForge, ça fait quoi ?', lines: ['Vous concevez une ontologie OWL.', 'Elle devient un modèle Curiosity ou Neo4j.', 'Ce qui se perd est signalé. Vous décidez.'] },
      { n: 2, face: 'loupe', q: 'Data Therapy', lines: ['Les experts nomment leurs termes et leurs questions.', 'Chaque terme garde son origine.', 'Rien n\'entre dans le modèle avant votre clic sur Promouvoir.'] }],
    shots: [{ name: 'ontologie', title: 'Dessiner l\'ontologie' }, { name: 'carte-metier', title: 'La présenter en carte métier' }, { name: 'analyse', title: 'Décider de ce qui se perd' }] },
}

// Safe zones: feed 1080x1350 keeps 8 % margins; stories 1080x1920 keep all text and the logo between y=270 and
// y=1580 (network UI covers about 250 px at the top and 340 px at the bottom). Side margins: 88 px.
const SIDE = 88
const zone = h => h > 1500 ? { top: 270, bottom: 340 } : { top: 108, bottom: 108 }
const css = (w, h) => `
@font-face{font-family:P;src:url(${A}/fonts/ibm-plex-sans-latin-400-normal.woff2);font-weight:400}
@font-face{font-family:P;src:url(${A}/fonts/ibm-plex-sans-latin-700-normal.woff2);font-weight:700}
@font-face{font-family:M;src:url(${A}/fonts/ibm-plex-mono-latin-400-normal.woff2)}
*{box-sizing:border-box}body{margin:0;width:${w}px;height:${h}px;overflow:hidden;font-family:P;color:#14213d;background:#f5f7f9}
.safe{position:absolute;top:${zone(h).top}px;bottom:${zone(h).bottom}px;left:${SIDE}px;right:${SIDE}px;display:flex;flex-direction:column}
.e{font:26px M;letter-spacing:.08em;text-transform:uppercase;color:#0b6e6e}
.brand{display:flex;align-items:center;gap:14px;font-weight:700;font-size:34px;margin-top:auto}.brand img{width:56px;height:56px;image-rendering:pixelated}.brand span{color:#0b6e6e}
.px{image-rendering:pixelated}`

function krakie(ep, w, h, lang) {
  const tall = h > 1500
  return `<style>${css(w, h)}
h1{font-size:${tall ? 76 : 72}px;line-height:1.08;letter-spacing:-.02em;margin:24px 0 0}
.k{width:${tall ? 340 : 330}px;height:${tall ? 340 : 330}px;margin:${tall ? 40 : 28}px 0 ${tall ? 36 : 28}px -16px}
.bubble{background:#fff;border:2px solid #e1e6ec;border-radius:28px;padding:40px;font-size:${tall ? 42 : 42}px;line-height:1.3}
.bubble p{margin:0}.bubble p+p{margin-top:16px}
</style><div class="safe"><div class="e">${L[lang].series} · ${lang === 'en' ? '#' : 'n°'}${ep.n}</div><h1>${ep.q}</h1>
<img class="k px" src="${A}/krakie/${ep.face}.svg">
<div class="bubble">${ep.lines.map(l => `<p>${l}</p>`).join('')}</div>
<div class="brand"><img src="${A}/krakie/accueil.svg"><div>Onto<span>Forge</span></div></div></div>`
}
// Capture visuals: a crop of the app's phone layout (raw m-<name>.png, 400 css px at 2.26x = 904 px wide), shown at
// 1:1 between the 88 px side margins, so the app's 12 px text becomes about 27 px on 1080. Krakie sits by the title.
function shot(s, w, h, lang) {
  const tall = h > 1500
  const { top, bottom } = zone(h)
  const frameH = h - top - bottom - (tall ? 150 : 120) - 40 - 40 - 56
  return `<style>${css(w, h)}
.head{display:flex;align-items:center;justify-content:space-between;gap:24px}
h1{font-size:${tall ? 66 : 60}px;line-height:1.08;letter-spacing:-.02em;margin:0}
.k{width:120px;height:120px;flex:none}
.frame{margin-top:40px;width:${w - 2 * SIDE}px;height:${frameH}px;border:1px solid #e1e6ec;border-radius:22px;overflow:hidden;box-shadow:0 18px 50px rgba(20,33,61,.14);background:#fff}
.frame img{display:block;width:100%}
.brand{margin-top:40px}
</style><div class="safe"><div class="head"><h1>${s.title}</h1><img class="k px" src="${A}/krakie/contente.svg"></div>
<div class="frame"><img src="${RAW}/${lang}/clair/m-${s.name}.png"></div>
<div class="brand"><img src="${A}/krakie/accueil.svg"><div>Onto<span>Forge</span></div></div></div>`
}

const b = await chromium.launch()
const tmp = mkdtempSync(path.join(tmpdir(), 'social-'))
async function render(html, w, h, file) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const f = path.join(tmp, 'p.html'); writeFileSync(f, '<!DOCTYPE html><meta charset="utf-8">' + html)
  await p.goto(pathToFileURL(f).href, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: path.join(OUT, file) }); await p.close(); console.log('  ' + file)
}
for (const lang of ['en', 'fr']) for (const [w, h] of SIZES) {
  for (const ep of L[lang].episodes.filter(e => !process.env.EPISODE || String(e.n) === process.env.EPISODE)) await render(krakie(ep, w, h, lang), w, h, `${lang}-krakie-${String(ep.n).padStart(2, '0')}-${w}x${h}.png`)
  if (!process.env.ONLY_KRAKIE) for (const s of L[lang].shots) await render(shot(s, w, h, lang), w, h, `${lang}-capture-${s.name}-${w}x${h}.png`)
}
await b.close()
