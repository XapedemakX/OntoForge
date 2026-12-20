// Builds the static site from content.mjs: English at the root, French under fr/. No dependency.
//   node site/_src/build.mjs                       → pages written into site/ (committed draft, relative links)
//   SITE_URL=https://www.ajlx.fr/ontoforge node site/_src/build.mjs --out site-dist
//                                                  → a folder ready to upload (no _src/), still a draft (noindex)
//   ... --out site-dist --index                    → same, open to indexing (Jerem's decision only)
// The site may live in a sub-folder: SITE_URL carries the path (canonical, hreflang, og:image, sitemap follow it).
// The repository URL lives only in config.mjs. Generated HTML files are committed so site/ opens without a build.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { content, articles, LANGS } from './content.mjs'
import { REPO, doc, SITE_URL } from './config.mjs'

const SRC = path.dirname(fileURLToPath(import.meta.url))
const SITE = path.resolve(SRC, '..')
const argv = process.argv.slice(2)
const outArg = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : null
const TARGET = outArg ? path.resolve(process.cwd(), outArg) : SITE
const INDEX = argv.includes('--index')
if (INDEX && !SITE_URL) { console.error('--index needs SITE_URL (the public address)'); process.exit(2) }
if (outArg && TARGET === SITE) { console.error('--out must not be site/ itself'); process.exit(2) }
// path part of SITE_URL, e.g. "/ontoforge/" (used by .htaccess and the 404 page, which can be served at any depth)
const BASE_PATH = SITE_URL ? new URL(SITE_URL + '/').pathname : '/'
const ROOT_LANG = LANGS[0]
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Typography: French no-break spaces before ? ! : ; » and after «; keep "À VÉRIFIER" on one line in both languages.
const nb = (s, lang) => {
  s = String(s).replace(/À VÉRIFIER/g, 'À&nbsp;VÉRIFIER')
  return lang === 'fr' ? s.replace(/ ([?!:;»])/g, '&nbsp;$1').replace(/« /g, '«&nbsp;') : s
}
const ext = href => /^https?:/.test(href)
const extAttr = href => ext(href) ? ' rel="noopener noreferrer"' : ''
// Absolute URL of a page when SITE_URL is set, else the given relative path
const pageUrl = (lang, file) => SITE_URL + '/' + prefix(lang) + file.replace(/(^|\/)index\.html$/, '$1')
const CSP = "default-src 'none'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'"
const prefix = lang => lang === ROOT_LANG ? '' : lang + '/'

const PAGES = [
  { key: 'home', file: 'index.html' },
  { key: 'features', file: 'features.html' },
  { key: 'how', file: 'how-it-works.html' },
  { key: 'docs', file: 'docs.html' },
  { key: 'blog', file: 'blog/index.html' },
  { key: 'about', file: 'about.html' },
  { key: 'limits', file: 'limits.html' },
]
const NAV = ['features', 'how', 'docs', 'blog', 'about']
const fileOf = k => PAGES.find(p => p.key === k).file

function layout({ lang, file, title, desc, body, current, otherFile, ogType = 'website' }) {
  const C = content[lang], U = C.ui
  const depth = (prefix(lang) ? 1 : 0) + (file.split('/').length - 1)
  const rel = '../'.repeat(depth)                  // to site root
  const here = rel + prefix(lang)                   // to this language root
  const there = rel + prefix(C.other)               // to the other language root
  const A = rel + 'assets/'
  const kk = { ...C.krakie, qa: C.krakie.qa.map(([q, a, label, href]) => ({ q: nb(esc(q), lang), a: nb(esc(a), lang), label, href: ext(href) ? href : here + href })), img: A + 'krakie/' }
  const navLinks = NAV.map(k => `<a href="${here}${fileOf(k)}"${k === current ? ' aria-current="page"' : ''}>${esc(U.pages[k])}</a>`).join('\n      ')
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${INDEX ? '' : '<meta name="robots" content="noindex, nofollow">\n'}<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<meta property="og:type" content="${ogType}">
<meta property="og:locale" content="${C.locale}">
<meta property="og:locale:alternate" content="${content[C.other].locale}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${SITE_URL ? `<meta property="og:url" content="${pageUrl(lang, file)}">\n<link rel="canonical" href="${pageUrl(lang, file)}">\n` : ''}<meta property="og:image" content="${SITE_URL ? SITE_URL + '/assets/' : A}og-${lang}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(lang === 'fr' ? 'OntoForge : capture de l\'éditeur et Krakie, la mascotte.' : 'OntoForge: editor screenshot and Krakie, the mascot.')}">
<meta name="twitter:card" content="summary_large_image">
<link rel="alternate" hreflang="${lang}" href="${SITE_URL ? pageUrl(lang, file) : here + file}">
<link rel="alternate" hreflang="${C.other}" href="${SITE_URL ? pageUrl(C.other, otherFile) : there + otherFile}">
<link rel="alternate" hreflang="x-default" href="${SITE_URL ? pageUrl(ROOT_LANG, lang === ROOT_LANG ? file : otherFile) : rel + (lang === ROOT_LANG ? file : otherFile)}">
<link rel="icon" href="${A}krakie/accueil.svg" type="image/svg+xml">
<link rel="stylesheet" href="${A}site.css">
<script src="${A}theme.js"></script>
</head>
<body>
<a class="skip" href="#main">${esc(U.skip)}</a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="${here}index.html" aria-label="${esc(U.home)}">
      <img src="${A}krakie/accueil.svg" alt="" width="32" height="32">
      <span>Onto<b>Forge</b></span>
    </a>
    <nav class="nav" id="nav" aria-label="${esc(U.nav)}">
      ${navLinks}
    </nav>
    <div class="tools">
      <a class="icon-btn" href="${there}${otherFile}" hreflang="${C.other}" lang="${C.other}" aria-label="${esc(U.langLabel)}">${U.langShort}</a>
      <button class="icon-btn" type="button" id="theme-btn" aria-label="${esc(U.theme)}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>
      </button>
      <button class="icon-btn menu-btn" type="button" id="menu-btn" aria-expanded="false" aria-controls="nav" aria-label="${esc(U.menu)}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      </button>
    </div>
  </div>
</header>
<main id="main">
${body({ rel, here, A, lang })}
</main>
<footer>
  <div class="wrap">
    <p>${esc(U.footer)}</p>
    <nav aria-label="${esc(U.footerNav)}">
      ${[...NAV, 'limits'].map(k => `<a href="${here}${fileOf(k)}">${esc(U.pages[k])}</a>`).join('\n      ')}
      <a href="${REPO}" rel="noopener noreferrer">${esc(U.github)}</a>
      <a href="${there}${otherFile}" hreflang="${C.other}" lang="${C.other}">${esc(U.other)}</a>
    </nav>
  </div>
</footer>
<script type="application/json" id="kk-data">${JSON.stringify(kk).replace(/</g, '\\u003c')}</script>
<script src="${A}site.js" defer></script>
<script src="${A}krakie.js" defer></script>
</body>
</html>
`
}

// Product screenshot in a light/dark pair; the site theme decides which one shows. Under 600 px a cropped capture of
// the app's own phone layout is served (legible text). All lazy: the hidden theme is never downloaded.
// height of the 720 px phone variants (images.py): phone layout crops 1115, desktop crops of the workshop screens
const M_H = { 'workshop-projected': 1111, 'workshop-ba': 481 }
function shot(A, lang, name, alt, { eager = false, cls = '', mobileName = name, caption = '' } = {}) {
  const dir = theme => `${A}img/app/${lang}/${theme}/`
  const pic = theme => {
    const base = `${dir(theme)}${name}`
    return `<picture class="only-${theme === 'clair' ? 'light' : 'dark'}">
          <source media="(max-width: 600px)" srcset="${dir(theme)}${mobileName}-m.webp" width="720" height="${M_H[mobileName] || 1115}">
          <img src="${base}.webp" width="1440" height="900" loading="lazy"${eager ? ' fetchpriority="high"' : ''} decoding="async" alt="${esc(alt)}">
        </picture>`
  }
  const fig = `<figure class="shot${cls ? ' ' + cls : ''}">
        ${pic('clair')}
        ${pic('sombre')}${caption ? `
        <figcaption>${nb(esc(caption), lang)}</figcaption>` : ''}
      </figure>`
  return fig
}
const btn = ([label, href], cls, lang, here = '') => `<a class="btn ${cls}" href="${ext(href) ? href : here + href}"${extAttr(href)}>${nb(esc(label), lang)}</a>`
const head = (title, intro, lang) => `  <section class="page-head">
    <div class="wrap">
      <h1>${nb(esc(title), lang)}</h1>
      ${intro ? `<p class="lead">${nb(esc(intro), lang)}</p>` : ''}
    </div>
  </section>`

const bodies = {
  // 4 sections: hero, capabilities, arbitrated transposition, final call to action.
  home: lang => ({ A, here }) => {
    const H = content[lang].home
    return `  <section class="hero">
    <div class="wrap">
      <h1>${nb(esc(H.title), lang)}</h1>
      <p class="lead">${nb(esc(H.lead), lang)}</p>
      <div class="actions">${btn(H.cta1, 'btn-primary', lang)}${btn(H.cta2, 'btn-link', lang, here)}</div>
      <p class="specs">${esc(H.specs)}</p>
    </div>
    <div class="wrap wide-wrap">
      ${shot(A, lang, H.heroShot[0], H.heroShot[1], { eager: true, cls: 'hero-shot', mobileName: 'analyse' })}
    </div>
  </section>

  <section class="caps">
    <div class="wrap">
      <h2 class="section-title">${nb(esc(H.capsTitle), lang)}</h2>
${H.caps.map(c => `      <div class="cap">
        <div class="cap-text">
          <h3>${nb(esc(c.title), lang)}</h3>
          <p>${nb(esc(c.text), lang)}</p>
        </div>
        ${shot(A, lang, c.shot[0], c.shot[1])}
      </div>`).join('\n')}
    </div>
  </section>

  <section class="transpose">
    <div class="wrap">
      <h2 class="section-title">${nb(esc(H.transpose.title), lang)}</h2>
      <p class="lead center">${nb(esc(H.transpose.text), lang)}</p>
      <ul class="chips">${H.transpose.states.map(([cls, t, s]) => `<li class="${cls}"><b>${nb(esc(t), lang)}</b> ${nb(esc(s), lang)}</li>`).join('')}</ul>
    </div>
    <div class="wrap wide-wrap">
      ${shot(A, lang, H.transpose.shot[0], H.transpose.shot[1])}
    </div>
  </section>

  <section class="cta">
    <div class="wrap">
      <img class="cta-krakie" src="${A}krakie/contente.svg" alt="" width="80" height="80">
      <h2>${nb(esc(H.cta.title), lang)}</h2>
      <p class="lead center">${nb(esc(H.cta.text), lang)}</p>
      <div class="cmd" role="group" aria-label="docker compose"><span aria-hidden="true">$</span><code>docker compose up --build</code></div>
      <div class="actions">${btn(H.cta.b1, 'btn-primary', lang)}</div>
      <p class="small-links"><a href="${here}limits.html">${nb(esc(H.cta.limits), lang)}</a> · <a href="${REPO}" rel="noopener noreferrer">${nb(esc(H.cta.source), lang)}</a></p>
    </div>
  </section>`
  },

  features: lang => ({ A }) => {
    const F = content[lang].features
    return `${head(F.title, F.intro, lang)}
  <section class="page-body">
    <div class="wrap wide-wrap">${shot(A, lang, F.shot[0], F.shot[1], { eager: true })}</div>
    <div class="wrap">
      <ul class="grid9">
${F.groups.map(([t, d]) => `        <li><h2>${nb(esc(t), lang)}</h2><p>${nb(esc(d), lang)}</p></li>`).join('\n')}
      </ul>
${F.groupShots ? `      <div class="preview-pair group-shots">
${F.groupShots.map(([c, n, alt]) => `        ${shot(A, lang, n, alt, { caption: c })}`).join('\n')}
      </div>` : ''}
    </div>
    <div class="wrap workshop-block" id="workshop">
      <h2>${nb(esc(F.workshop.title), lang)}</h2>
      <p class="lead">${nb(esc(F.workshop.text), lang)}</p>
      ${F.workshop.note ? `<p class="small-note">${nb(esc(F.workshop.note), lang)}</p>` : ''}
      <div class="preview-pair">
${F.workshop.shots.map(([n, alt]) => `        ${shot(A, lang, n, alt)}`).join('\n')}
      </div>
      <p class="center mt-l">${btn(F.more, 'btn-link', lang)}</p>
    </div>
  </section>`
  },

  how: lang => ({ A }) => {
    const W = content[lang].how
    return `${head(W.title, '', lang)}
  <section class="page-body">
    <div class="wrap">
${W.steps.map((s, i) => `      <div class="cap">
        <div class="cap-text">
          <p class="step-num">0${i + 1}</p>
          <h2 class="h3">${nb(esc(s.title), lang)}</h2>
          <p>${nb(esc(s.text), lang)}</p>
        </div>
        ${shot(A, lang, s.shot, s.alt)}
      </div>`).join('\n')}
      <p class="center mt-l">${btn(W.rules, 'btn-link', lang)}</p>
    </div>
  </section>`
  },

  docs: lang => () => {
    const D = content[lang].docs
    return `${head(D.title, D.intro, lang)}
  <section class="page-body">
    <div class="wrap narrow">
      <ul class="doc-list">
${D.items.map(([f, t, d]) => `        <li><a href="${doc(lang, f)}" rel="noopener noreferrer"><b>${nb(esc(t), lang)}</b><span>${nb(esc(d), lang)}</span></a></li>`).join('\n')}
      </ul>
      <p class="mt-l">${btn(D.readme, 'btn-primary', lang)}</p>
    </div>
  </section>`
  },

  about: lang => ({ A }) => {
    const B = content[lang].about
    return `${head(B.title, '', lang)}
  <section class="page-body">
    <div class="wrap narrow">
${B.ps.map(p => `      <p class="prose-p">${nb(p, lang)}</p>`).join('\n')}
      <p class="mt-l">${btn(B.link, 'btn-link', lang)}</p>
    </div>
  </section>`
  },

  limits: lang => () => {
    const L = content[lang].limits
    return `${head(L.title, '', lang)}
  <section class="page-body">
    <div class="wrap narrow">
      <ul class="checklist">
${L.items.map(x => `        <li>${nb(x, lang)}</li>`).join('\n')}
      </ul>
      <p class="mt-l">${btn(L.link, 'btn-link', lang)}</p>
    </div>
  </section>`
  },

  blog: lang => ({ here, rel }) => {
    const G = content[lang].blog
    return `${head(G.title, G.intro, lang)}
  <section class="page-body">
    <div class="wrap narrow">
      <ul class="post-list">
${articles.filter(a => a.lang === lang || !articles.some(b => b.lang === lang && b.pair === a.slug)).map(a => {
    const md = readFileSync(path.join(SRC, a.source), 'utf8'), title = md.match(/^# (.+)$/m)[1]
    const href = rel + prefix(a.lang) + 'blog/' + a.slug + '.html'
    const foreign = a.lang !== lang
    return `        <li><a href="${href}"${foreign ? ` hreflang="${a.lang}"` : ''}><span class="badge">${esc(content[a.lang].blog.draft)}</span><b${foreign ? ` lang="${a.lang}"` : ''}>${nb(esc(title), a.lang)}</b><span>${esc(a.pillar)} · ${esc(G.by)}${foreign ? ' ' + esc(G.inFrench || '') : ''}</span></a></li>`
  }).join('\n')}
      </ul>
    </div>
  </section>`
  },
}

// Minimal Markdown for edito drafts: headings, paragraphs, lists, tables, fenced code, inline code, emphasis.
function md2html(md, lang) {
  const inline = s => nb(esc(s), lang).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>')
  const out = [], lines = md.replace(/<!--[\s\S]*?-->\n?/g, '').split('\n')
  let i = 0
  while (i < lines.length) {
    const l = lines[i]
    if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`); continue }
    if (/^#{2,3} /.test(l)) { const n = l.match(/^#+/)[0].length; out.push(`<h${n}>${inline(l.slice(n + 1))}</h${n}>`); i++; continue }
    if (/^# /.test(l)) { i++; continue }
    if (/^- /.test(l)) { const buf = []; while (i < lines.length && /^- /.test(lines[i])) buf.push(`<li>${inline(lines[i++].slice(2))}</li>`); out.push(`<ul>${buf.join('')}</ul>`); continue }
    if (/^\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++])
      const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim())
      out.push(`<div class="table-wrap"><table><thead><tr>${cells(rows[0]).map(c => `<th scope="col">${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(2).map(r => `<tr>${cells(r).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)
      continue
    }
    if (!l.trim()) { i++; continue }
    const buf = []; while (i < lines.length && lines[i].trim() && !/^(#|- |\||```)/.test(lines[i])) buf.push(lines[i++])
    out.push(`<p>${inline(buf.join(' '))}</p>`)
  }
  return out.join('\n        ')
}

function articlePage(a) {
  const lang = a.lang, G = content[lang].blog
  const md = readFileSync(path.join(SRC, a.source), 'utf8')
  const title = md.match(/^# (.+)$/m)[1]
  const minutes = Math.max(1, Math.round(md.split(/\s+/).length / 220))
  const desc = md.replace(/<!--[\s\S]*?-->/g, '').split('\n').find(l => l && !/^[#`|-]/.test(l)).replace(/^(.{0,150}[.!?])\s.*$/, '$1')
  return layout({ lang, file: `blog/${a.slug}.html`, otherFile: a.pair ? `blog/${a.pair}.html` : 'blog/index.html', title: a.title || `${title} | OntoForge`, desc, current: 'blog', ogType: 'article',
    body: ({ here }) => `  <article class="post">
    <div class="wrap narrow">
      <p class="post-meta"><span class="badge">${esc(G.draft)}</span> ${esc(G.pillar)} ${esc(a.pillar)}</p>
      <h1>${nb(esc(title), lang)}</h1>
      <p class="post-meta">${esc(G.by)} · ${minutes} ${esc(G.read)}</p>
      <div class="prose">
        ${md2html(md, lang)}
      </div>
      <aside class="post-foot">
        <h2 class="h3">${esc(G.further)}</h2>
        <p>${btn(a.docLink || G.docLink, 'btn-link', lang)}</p>
        <p><a href="${here}blog/index.html">← ${esc(G.back)}</a></p>
      </aside>
    </div>
  </article>` })
}

// output folder: for --out, a fresh copy of the static files (never _src/), then the generated pages
if (outArg) {
  rmSync(TARGET, { recursive: true, force: true })
  mkdirSync(TARGET, { recursive: true })
  cpSync(path.join(SITE, 'assets'), path.join(TARGET, 'assets'), { recursive: true })
} else {
  // clean previous outputs in site/ (generated HTML only)
  for (const f of ['index.html', 'fonctionnalites.html', 'parcours.html', 'documentation.html', 'a-propos.html', '404.html', ...PAGES.map(p => p.file)]) {
    for (const dir of ['', 'en/', 'fr/']) if (existsSync(path.join(SITE, dir, f))) rmSync(path.join(SITE, dir, f))
  }
  for (const dir of ['en', 'fr', '']) for (const a of articles) rmSync(path.join(SITE, dir, 'blog', a.slug + '.html'), { force: true })
  rmSync(path.join(SITE, 'en'), { recursive: true, force: true })
}

let n = 0
for (const lang of LANGS) {
  for (const p of PAGES) {
    const M = content[lang].meta[p.key]
    const html = layout({ lang, file: p.file, otherFile: p.file, title: M.title, desc: M.desc, current: p.key === 'home' ? null : p.key, body: bodies[p.key](lang) })
    const out = path.join(TARGET, prefix(lang), p.file)
    mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, html); n++
  }
}
for (const a of articles) {
  const out = path.join(TARGET, prefix(a.lang), 'blog', a.slug + '.html')
  mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, articlePage(a)); n++
}

// 404 page: served by the web server at any depth, so its links are absolute paths under BASE_PATH
// (relative in the local draft, where it is opened from the site root).
{
  const B = outArg ? BASE_PATH : ''
  writeFileSync(path.join(TARGET, '404.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found | OntoForge</title>
<meta name="robots" content="noindex, nofollow">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="${B}assets/krakie/accueil.svg" type="image/svg+xml">
<link rel="stylesheet" href="${B}assets/site.css">
<script src="${B}assets/theme.js"></script>
</head>
<body>
<main id="main">
  <section class="page-head">
    <div class="wrap narrow center">
      <img class="cta-krakie" src="${B}assets/krakie/loupe.svg" alt="" width="80" height="80">
      <h1>Page not found.</h1>
      <p class="lead center">This page does not exist, or has moved. <span lang="fr">Cette page n'existe pas, ou a changé d'adresse.</span></p>
      <div class="actions"><a class="btn btn-primary" href="${B}index.html">Home</a><a class="btn btn-link" href="${B}fr/index.html" lang="fr" hreflang="fr">Accueil en français</a></div>
    </div>
  </section>
</main>
</body>
</html>
`); n++
}

// robots.txt and sitemap.xml. Note: crawlers only read robots.txt at the root of the host; under a sub-folder
// (www.ajlx.fr/ontoforge/) this file is informative and the noindex meta + X-Robots-Tag carry the draft state.
if (SITE_URL) {
  const urls = []
  for (const p of PAGES) urls.push(LANGS.map(l => [l, p.file]))
  for (const a of articles.filter(a => a.lang === ROOT_LANG)) urls.push([[a.lang, `blog/${a.slug}.html`], ...(a.pair ? [[articles.find(b => b.slug === a.pair).lang, `blog/${a.pair}.html`]] : [])])
  const entry = group => group.map(([l, f]) => `  <url>\n    <loc>${pageUrl(l, f)}</loc>\n${group.map(([l2, f2]) => `    <xhtml:link rel="alternate" hreflang="${l2}" href="${pageUrl(l2, f2)}"/>`).join('\n')}\n    <xhtml:link rel="alternate" hreflang="x-default" href="${pageUrl(...group[0])}"/>\n  </url>`).join('\n')
  writeFileSync(path.join(TARGET, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map(entry).join('\n')}\n</urlset>\n`)
} else rmSync(path.join(TARGET, 'sitemap.xml'), { force: true })
writeFileSync(path.join(TARGET, 'robots.txt'), INDEX
  ? `User-agent: *\nAllow: ${BASE_PATH}\nSitemap: ${SITE_URL}/sitemap.xml\n`
  : 'User-agent: *\nDisallow: /\n')

// .htaccess for Apache shared hosting (only in the upload folder; no credentials, nothing host-specific but BASE_PATH)
if (outArg) writeFileSync(path.join(TARGET, '.htaccess'), htaccess())
function htaccess() {
  return `# OntoForge showcase site: Apache configuration for shared hosting (generated by site/_src/build.mjs).
# Folder: ${BASE_PATH}  Mode: ${INDEX ? 'open to indexing' : 'draft (noindex)'}. Contains no credentials.
# Every block is wrapped in <IfModule>: if the host lacks a module, the line is skipped instead of breaking the site.

Options -Indexes
DirectoryIndex index.html
AddDefaultCharset utf-8
ErrorDocument 404 ${BASE_PATH}404.html

# MIME types some shared hosts do not know yet
AddType font/woff2 .woff2
AddType image/webp .webp
AddType image/svg+xml .svg
AddType application/xml .xml

# Sources are never uploaded; refuse them anyway if someone copies site/ as is
<IfModule mod_alias.c>
  RedirectMatch 404 /_src(/|$)
  RedirectMatch 404 /\\.(git|env)
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "no-referrer"
  # Pages already carry a CSP in a <meta>; frame-ancestors only works as a header (no framing of the site)
  Header always set Content-Security-Policy "frame-ancestors 'none'"
  Header always set X-Frame-Options "DENY"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(), interest-cohort=()"
${INDEX ? '' : '  # Draft: ask search engines not to index anything here (remove by rebuilding with --index)\n  Header always set X-Robots-Tag "noindex, nofollow"\n'}
  # HSTS is left commented on purpose: it applies to the whole host www.ajlx.fr (every site on it, not only
  # ${BASE_PATH}) and browsers remember it for max-age. Enable it only once HTTPS works everywhere on the host,
  # start with a short max-age (300), then raise it. Do not add includeSubDomains without checking every subdomain.
  # Header always set Strict-Transport-Security "max-age=300"

  # Pages: always revalidated (texts change); assets: cached
  <FilesMatch "\\.(html|xml|txt)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
  <FilesMatch "\\.(webp|png|svg|woff2)$">
    Header set Cache-Control "public, max-age=2592000"
  </FilesMatch>
  <FilesMatch "\\.(css|js)$">
    Header set Cache-Control "public, max-age=86400"
  </FilesMatch>
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType image/webp "access plus 30 days"
  ExpiresByType image/png "access plus 30 days"
  ExpiresByType image/svg+xml "access plus 30 days"
  ExpiresByType font/woff2 "access plus 30 days"
  ExpiresByType text/css "access plus 1 day"
  ExpiresByType text/javascript "access plus 1 day"
  ExpiresByType application/javascript "access plus 1 day"
  ExpiresByType text/html "access plus 0 seconds"
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css text/javascript application/javascript application/xml image/svg+xml
</IfModule>
`
}
console.log(`${n} pages → ${path.relative(process.cwd(), TARGET) || '.'}, ${SITE_URL ? 'SITE_URL ' + SITE_URL : 'no SITE_URL (relative links)'}, ${INDEX ? 'OPEN TO INDEXING' : 'draft (noindex)'}`)
