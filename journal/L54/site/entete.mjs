// Header-only screenshots (it3b): node journal/L54/site/entete.mjs
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
const ROOT = '/home/claude/wt/L54-site'
const require = createRequire(path.join(ROOT, 'frontend/package.json'))
const { chromium } = require('playwright')
const b = await chromium.launch()
for (const [page, tag] of [['index.html', 'en'], ['fr/index.html', 'fr']])
for (const [dev, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 400, height: 860 }]])
for (const theme of ['clair', 'sombre']) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: dev === 'mobile' ? 2 : 1, colorScheme: theme === 'sombre' ? 'dark' : 'light' })
  const p = await ctx.newPage(); await p.goto(pathToFileURL(path.join(ROOT, 'site', page)).href, { waitUntil: 'load' })
  await p.evaluate(() => document.fonts.ready); await p.evaluate(async () => Promise.all([...document.images].filter(i => i.offsetParent && i.loading !== 'lazy').map(i => i.decode().catch(() => {}))))
  await p.waitForTimeout(300)
  await p.screenshot({ path: path.join(ROOT, `journal/L54/site/apercu-it3b-entete-${tag}-${dev}-${theme}.png`) }); await ctx.close()
}
await b.close()
