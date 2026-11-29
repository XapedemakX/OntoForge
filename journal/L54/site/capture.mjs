// L54 site captures and checks: node journal/L54/site/capture.mjs [iteration]  (opens site/ in file://, no server)
// Every page, fr and en, desktop 1440 and mobile 400, light and dark: fails on a JS error, a non-file request,
// a missing local file or a horizontal overflow. Saves screenshots for the pages listed in SAVE.
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import path from 'node:path'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const require = createRequire(path.join(ROOT, 'frontend/package.json'))
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }
const OUT = path.join(ROOT, 'journal/L54/site')
const IT = process.argv[2] || 'it4'
const SITE = path.join(ROOT, 'site')
const pages = []
const walk = d => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (f.startsWith('_') || f === 'assets') continue; if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.html')) pages.push(path.relative(SITE, p)) } }
walk(SITE)
// generated pages must match their sources: rebuild and compare
const digest = () => createHash('sha1').update(pages.map(p => readFileSync(path.join(SITE, p))).join('')).digest('hex')
const before = digest()
execFileSync(process.execPath, [path.join(SITE, '_src/build.mjs')], { env: { ...process.env, SITE_URL: '' } })
let ko = 0
if (digest() !== before) { ko++; console.log('KO  generated pages were out of date (rebuilt now): rerun and commit') }
// page -> short name; full-page shots for these, plus viewport + Krakie for the home pages
const SAVE = { 'index.html': 'accueil' }
const browser = await chromium.launch()
for (const [dev, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 400, height: 860 }]]) {
  for (const theme of ['clair', 'sombre']) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dev === 'mobile' ? 2 : 1, colorScheme: theme === 'sombre' ? 'dark' : 'light' })
    for (const rel of pages) {
      const page = await ctx.newPage()
      const errors = [], foreign = [], missing = []
      page.on('pageerror', e => errors.push(String(e)))
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
      page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) foreign.push(r.url()) })
      page.on('requestfailed', r => missing.push(r.url().replace(pathToFileURL(SITE).href, '')))
      await page.goto(pathToFileURL(path.join(SITE, rel)).href, { waitUntil: 'load' })
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(async () => { document.querySelectorAll('img').forEach(i => { i.loading = 'eager' }); await Promise.all([...document.images].filter(i => i.offsetParent).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r }))) })
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 30)) } window.scrollTo(0, 0) })
      await page.evaluate(async () => { await Promise.all([...document.images].filter(i => i.offsetParent).map(i => i.decode().catch(() => {}))) })
      await page.waitForTimeout(400)
      await page.waitForTimeout(150)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      const name = process.env.NOSAVE ? null : SAVE[rel]
      if (name) {
        const base = `apercu-${IT}-${name}-${dev}-${theme}`
        await page.screenshot({ path: path.join(OUT, `${base}-pleine.png`), fullPage: true })
        if (name === 'accueil') {
          await page.screenshot({ path: path.join(OUT, `${base}.png`) })
          await page.click('.kk-toggle'); await page.click('.kk-qs li:nth-child(2) button'); await page.waitForTimeout(200)
          await page.screenshot({ path: path.join(OUT, `${base}-krakie.png`) })
        }
      }
      const ok = !errors.length && !foreign.length && !overflow && !missing.length
      if (!ok) { ko++; console.log(`KO  ${dev} ${theme} ${rel}`, errors.join(' | '), foreign.join(' '), missing.join(' '), overflow ? 'horizontal overflow' : '') }
      await page.close()
    }
    console.log(`${dev} ${theme}: ${pages.length} pages checked`)
    await ctx.close()
  }
}
// tablet widths: the header must stay on one line (French labels are the longest)
for (const width of [768, 820, 900, 960, 1024]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } })
  for (const rel of ['index.html', 'fr/index.html']) {
    const page = await ctx.newPage()
    await page.goto(pathToFileURL(path.join(SITE, rel)).href, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    const m = await page.evaluate(() => ({ header: document.querySelector('.top').getBoundingClientRect().height,
      wrapped: [...document.querySelectorAll('.nav a')].filter(a => a.offsetParent && a.getBoundingClientRect().height > 30).map(a => a.textContent) }))
    if (m.header > 70 || m.wrapped.length) { ko++; console.log(`KO  header ${width}px ${rel}`, m) }
    if (!process.env.NOSAVE && rel === 'fr/index.html' && width === 768) await page.screenshot({ path: path.join(OUT, `apercu-${IT}-entete-fr-768-clair.png`), clip: { x: 0, y: 0, width, height: 420 } })
    await page.close()
  }
  await ctx.close()
}
console.log('tablet widths 768-1024: header checked')
await browser.close()
console.log(ko ? `${ko} KO` : 'all OK')
process.exit(ko ? 1 : 0)
