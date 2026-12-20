// L79: site check after adding the Query and OGS captures. Opens every page of site/ in file://, en and fr,
// at 1440 (computer), 820 (tablet) and 400 (phone), light and dark; fails on a JS error, a non file: request,
// a broken image or internal link, or horizontal overflow. Full-page previews of the features page in journal/L79/site/.
// Usage: node journal/L79/site/verify.mjs
import { createRequire } from 'node:module'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const require = createRequire(path.join(ROOT, 'frontend/package.json'))
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const SITE = path.join(ROOT, 'site'), OUT = path.join(ROOT, 'journal/L79/site')
const pages = []
const walk = d => readdirSync(d).forEach(f => { const p = path.join(d, f); if (f === '_src' || f === 'assets') return; if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.html')) pages.push(path.relative(SITE, p)) })
walk(SITE)
const bad = []
// static check: every local href/src/srcset target exists
for (const rel of pages) {
  const html = readFileSync(path.join(SITE, rel), 'utf8'), dir = path.dirname(path.join(SITE, rel))
  const refs = [...html.matchAll(/(?:href|src)="([^"#?]+)[^"]*"/g)].map(m => m[1]).concat([...html.matchAll(/srcset="([^" ]+)/g)].map(m => m[1]))
  for (const r of refs) { if (/^(https?:|mailto:|data:)/.test(r)) continue; if (!existsSync(path.resolve(dir, decodeURI(r)))) bad.push(`${rel}: missing ${r}`) }
}
const browser = await chromium.launch()
const sizes = [['desktop', 1440, 900], ['tablet', 820, 1180], ['mobile', 400, 860]]
let n = 0
for (const [label, w, h] of sizes) for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', e => errs.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  page.on('request', r => { if (!r.url().startsWith('file:')) errs.push('non-file request ' + r.url()) })
  for (const rel of pages) {
    errs.length = 0
    await page.goto(pathToFileURL(path.join(SITE, rel)).href, { waitUntil: 'load' })
    await page.evaluate(async () => { document.querySelectorAll('img[loading=lazy]').forEach(i => { i.loading = 'eager' }); for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 30)) } window.scrollTo(0, 0) })
    const r = await page.evaluate(async () => {
      const shown = [...document.images].filter(i => i.offsetParent !== null || i.closest('picture')?.offsetParent !== null).filter(i => getComputedStyle(i.closest('picture') || i).display !== 'none')
      await Promise.all(shown.map(i => i.decode().catch(() => {})))
      return { broken: shown.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.currentSrc || i.src), overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        noAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length }
    })
    if (r.broken.length) bad.push(`${label} ${scheme} ${rel}: broken ${r.broken.join(', ')}`)
    if (r.overflow) bad.push(`${label} ${scheme} ${rel}: horizontal overflow`)
    if (r.noAlt) bad.push(`${label} ${scheme} ${rel}: ${r.noAlt} img without alt`)
    errs.forEach(e => bad.push(`${label} ${scheme} ${rel}: ${e.slice(0, 160)}`))
    n++
    if (/features\.html$/.test(rel)) {
      const lang = rel.startsWith('fr') ? 'fr' : 'en'
      await page.locator('.group-shots').scrollIntoViewIfNeeded()
      await page.screenshot({ path: path.join(OUT, `apercu-${lang}-fonctionnalites-${label}-${scheme === 'light' ? 'clair' : 'sombre'}.png`), fullPage: label !== 'desktop' ? false : true })
      // which variant was served for the theme/size: only one per figure must be visible
      const vis = await page.evaluate(() => [...document.querySelectorAll('.group-shots picture')].filter(p => getComputedStyle(p).display !== 'none').map(p => p.querySelector('img').currentSrc.split('/').slice(-3).join('/')))
      console.log(`  ${label} ${scheme} ${rel}: ${vis.join(' ; ')}`)
    }
  }
  await ctx.close()
}
await browser.close()
console.log(`${pages.length} pages, ${n} loads`)
if (bad.length) { console.log(bad.join('\n')); process.exit(1) }
console.log('OK: 0 broken image or link, 0 JS error, 0 external request, 0 overflow')
