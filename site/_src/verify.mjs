// Checks a built site: node site/_src/verify.mjs [folder] [--base /ontoforge/] [--shots folder]
//   static, on every page: links, anchors, files, unique ids, words that must not be published, external resources
//   in Chromium, every page × computer and phone × light and dark: overflow, broken images, errors, external requests,
//   text contrast (WCAG AA), then keyboard, menu, theme and Krakie on one page. Exit code 1 on a finding.
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, existsSync, statSync, mkdirSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')) }

const argv = process.argv.slice(2), opt = n => argv.includes(n) ? argv[argv.indexOf(n) + 1] : null
const DIR = path.resolve(argv[0] && !argv[0].startsWith('--') ? argv[0] : path.join(path.dirname(fileURLToPath(import.meta.url)), '..'))
const BASE = opt('--base') || '/', SHOTS = opt('--shots')
const bad = [], note = (where, what) => bad.push(`${where}: ${what}`)
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.name === '_src' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
const files = walk(DIR), pages = files.filter(f => f.endsWith('.html')).map(f => path.relative(DIR, f)).sort()
const html = Object.fromEntries(pages.map(p => [p, readFileSync(path.join(DIR, p), 'utf8')]))
const ids = Object.fromEntries(pages.map(p => [p, [...html[p].matchAll(/ id="([^"]+)"/g)].map(m => m[1])]))

// ---------------------------------------------------------------- static checks
const FORBIDDEN = [/github/i, /docker/i, /localhost|127\.0\.0\.1/i, /\bJerem/i, /open.?source|code source|source code/i, /ONTOFORGE_/, /(journal|lots|samples|backend|frontend)\//, /\bL\d{2}\b/, /\bD-L?\d{2,}/,
  /README\.(md|en)/, /[\w.-]+@[\w-]+\.[a-z]{2,}(?![^<]*<\/code>)/i, /\bundefined\b|\[object|NaN\b/, /en local\b|try it locally|on your machine|sur votre poste/i]
for (const f of files.filter(f => /\.(html|xml|txt|css|js|svg|htaccess)$/.test(f))) {
  const s = readFileSync(f, 'utf8')
  for (const r of FORBIDDEN) { const m = s.match(r); if (m) note(path.relative(DIR, f), `"${m[0]}" in "…${s.slice(Math.max(0, m.index - 50), m.index + 40).replace(/\s+/g, ' ')}…"`) }
}
let links = 0
for (const p of pages) {
  const dup = ids[p].filter((x, i, a) => a.indexOf(x) !== i); if (dup.length) note(p, 'duplicate ids ' + [...new Set(dup)])
  const hrefs = [...html[p].matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map(m => m[1]), kk = html[p].match(/id="kk-data">(.*?)<\/script>/s)
  if (kk) hrefs.push(...JSON.parse(kk[1]).qa.map(q => q.href))
  for (const h of hrefs) {
    links++
    if (/^https?:/.test(h)) { if (!/^https:\/\/(www\.w3\.org|neo4j\.com|www\.neo4j\.com|docs\.curiosity\.ai|curiosity\.ai|www\.nuget\.org)\//.test(h) && !(BASE !== '/' && h.includes(BASE))) note(p, 'external link ' + h); continue }
    const [file, hash] = h.split('#')
    const to = !file ? p : path.normalize(h.startsWith('/') ? (h.startsWith(BASE) ? file.slice(BASE.length) : '..' + file) : path.join(path.dirname(p), file))
    if (!existsSync(path.join(DIR, to))) note(p, 'broken link ' + h)
    else if (hash && !ids[to]?.includes(hash)) note(p, 'broken anchor ' + h)
  }
  if (!/<h1[ >]/.test(html[p]) || (html[p].match(/<h1[ >]/g).length !== 1)) note(p, 'needs exactly one h1')
  const levels = [...html[p].matchAll(/<h([1-4])[ >]/g)].map(m => +m[1]); levels.forEach((l, i) => { if (i && l > levels[i - 1] + 1) note(p, `heading jump h${levels[i - 1]} to h${l}`) })
  if ((html[p].match(/<img(?![^>]* alt=)/g) || []).length) note(p, 'image without alt')
  const t = html[p].match(/<title>(.*?)<\/title>/)[1], d = html[p].match(/name="description" content="([^"]*)"/)?.[1]
  if (d && (d.length < 60 || d.length > 175)) note(p, `description of ${d.length} characters`); if (t.length > 80) note(p, `title of ${t.length} characters`)
}
for (const p of pages) if (!p.startsWith('fr/') && !/^404|^blog\/.+-/.test(p) && !pages.includes('fr/' + p)) note(p, 'no French page')

// ---------------------------------------------------------------- in the browser
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' }
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]); let f = path.join(DIR, u.startsWith(BASE) ? u.slice(BASE.length) : '-')
  if (existsSync(f) && statSync(f).isDirectory()) f = path.join(f, 'index.html')
  if (!existsSync(f)) { r.writeHead(404); return r.end() }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); r.end(readFileSync(f))
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch()
const inPage = () => {
  const out = [], W = document.documentElement.clientWidth
  if (document.documentElement.scrollWidth > W) out.push('horizontal overflow ' + (document.documentElement.scrollWidth - W) + ' px: ' + [...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > W + 1 && !e.closest('.table-wrap, pre')).slice(0, 3).map(e => e.tagName + '.' + e.className))
  for (const i of document.images) if (i.offsetParent && i.complete && !i.naturalWidth) out.push('broken image ' + i.src)
  const rgb = c => { const m = c.match(/[\d.]+/g).map(Number); return /color\(srgb/.test(c) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1] }
  const lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2] }
  const seen = new Set(), walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n; (n = walker.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.offsetParent || e.closest('script')) continue
    const s = getComputedStyle(e); let b = e, back = null
    while (b && !back) { const c = rgb(getComputedStyle(b).backgroundColor); if (c[3] > .85) back = c; b = b.parentElement }
    back ||= rgb(getComputedStyle(document.documentElement).backgroundColor)
    const [x, y] = [lum(rgb(s.color)), lum(back)].sort((p, q) => q - p), ratio = (x + .05) / (y + .05), size = parseFloat(s.fontSize)
    if (ratio < (size >= 24 || (size >= 18.66 && s.fontWeight >= 700) ? 3 : 4.5)) { const k = e.tagName + '.' + e.className; if (!seen.has(k)) { seen.add(k); out.push(`contrast ${ratio.toFixed(2)} on ${k} "${n.data.trim().slice(0, 30)}"`) } }
    if (size < 12.8 && !seen.has('s' + e.tagName)) { seen.add('s' + e.tagName); out.push(`text of ${size}px in ${e.tagName}`) }
  }
  return out
}
let views = 0
for (const [device, width, height] of [['desktop', 1440, 900], ['tablet', 820, 1100], ['phone', 400, 860], ['small', 340, 700]]) for (const theme of ['light', 'dark']) {
  if (theme === 'dark' && (device === 'tablet' || device === 'small')) continue
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: theme, isMobile: device === 'phone', hasTouch: device === 'phone', reducedMotion: 'reduce' }), page = await ctx.newPage()
  let where = ''
  page.on('request', q => { if (!q.url().startsWith(origin) && !q.url().startsWith('data:')) note(where, 'external request ' + q.url()) })
  page.on('response', r => { if (r.status() >= 400) note(where, r.status() + ' ' + r.url()) })
  page.on('pageerror', e => note(where, 'script error ' + e)); page.on('console', m => { if (m.type() === 'error') note(where, 'console ' + m.text()) })
  for (const p of pages) {
    where = `${p} (${device}, ${theme})`; views++
    await page.goto(origin + BASE + p, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
    if (/^(fr\/)?(index|features)/.test(p)) await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 40)) } scrollTo(0, 0) })
    for (const x of await page.evaluate(inPage)) note(where, x)
    if (SHOTS && !['tablet', 'small'].includes(device)) {
      mkdirSync(SHOTS, { recursive: true })
      await page.evaluate(async () => { for (const i of document.images) i.loading = 'eager'; await Promise.all([...document.images].filter(i => i.offsetParent).map(i => i.decode().catch(() => {}))) })
      await page.screenshot({ path: path.join(SHOTS, `${p.replace(/\//g, '_').replace('.html', '')}-${device}-${theme}.png`), fullPage: !/docs_|blog_|docs\/|blog\//.test(p) })
    }
  }
  await ctx.close()
}
// keyboard: skip link first, every stop has a visible focus ring, menu, theme, Krakie
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' }), page = await ctx.newPage(), ok = (t, c) => { if (!c) note('keyboard', t) }
  for (const p of ['index.html', 'fr/docs/decisions.html']) {
    await page.goto(origin + BASE + p); await page.keyboard.press('Tab')
    ok(p + ' skip link', await page.evaluate(() => document.activeElement.className === 'skip'))
    const count = await page.evaluate(() => [...document.querySelectorAll('a[href], button, summary, [tabindex="0"]')].filter(e => e.offsetParent).length), seen = new Set()
    for (let i = 0; i < count + 5; i++) {
      const r = await page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); if (e === document.body) return null; return [[...document.querySelectorAll('*')].indexOf(e), e.className === 'skip' || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2)] })
      if (r) { seen.add(r[0]); if (!r[1]) note('keyboard', `${p} no focus ring, element ${r[0]}`) }
      await page.keyboard.press('Tab')
    }
    ok(`${p} reaches ${seen.size} of ${count}`, seen.size >= count)
  }
  await page.goto(origin + BASE + 'index.html'); await page.focus('#theme-btn'); await page.keyboard.press('Enter')
  ok('theme button', await page.evaluate(() => document.documentElement.dataset.theme === 'dark')); await page.reload(); ok('theme kept', await page.evaluate(() => document.documentElement.dataset.theme === 'dark'))
  await page.focus('.kk-toggle'); await page.keyboard.press('Enter'); ok('Krakie opens', await page.isVisible('#kk-panel'))
  for (const b of await page.locator('.kk-qs button').all()) { await b.focus(); await page.keyboard.press('Enter'); ok('Krakie answers', (await page.innerText('#kk-answer')).length > 40) }
  await page.keyboard.press('Escape'); ok('Krakie closes', !(await page.isVisible('#kk-panel')))
  await page.setViewportSize({ width: 400, height: 800 }); await page.focus('#menu-btn'); await page.keyboard.press('Enter'); ok('menu opens', await page.isVisible('#nav')); await page.keyboard.press('Escape'); ok('menu closes', !(await page.isVisible('#nav')))
  await page.goto(origin + BASE + 'fr/docs/rules.html'); await page.click('.doc-menu summary'); ok('docs menu', await page.isVisible('.doc-menu li a'))
}
await browser.close(); server.close()
console.log(`${pages.length} pages, ${links} links, ${views} views`); console.log(bad.length ? `${bad.length} findings\n` + [...new Set(bad)].join('\n') : 'no finding'); process.exit(bad.length ? 1 : 0)
