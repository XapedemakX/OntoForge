// Builds the static site from content.mjs: English at site/ (root), French at site/fr/. No dependency:
//   node site/_src/build.mjs
// The repository URL lives only in config.mjs. Generated HTML files are committed so site/ opens without a build.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { content, articles, LANGS } from './content.mjs'
import { REPO, doc, SITE_URL } from './config.mjs'

const SRC = path.dirname(fileURLToPath(import.meta.url))
const SITE = path.resolve(SRC, '..')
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
${SITE_URL ? '' : '<meta name="robots" content="noindex, nofollow">\n'}<meta http-equiv="Content-Security-Policy" content="${CSP}">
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
function shot(A, lang, name, alt, { eager = false, cls = '', mobileName = name } = {}) {
  const pic = theme => {
    const base = `${A}img/app/${lang}/${theme}/${name}`
    return `<picture class="only-${theme === 'clair' ? 'light' : 'dark'}">
          <source media="(max-width: 600px)" srcset="${A}img/app/${lang}/${theme}/${mobileName}-m.webp" width="720" height="1115">
          <img src="${base}.webp" width="1440" height="900" loading="lazy"${eager ? ' fetchpriority="high"' : ''} decoding="async" alt="${esc(alt)}">
        </picture>`
  }
  return `<figure class="shot${cls ? ' ' + cls : ''}">
        ${pic('clair')}
        ${pic('sombre')}
      </figure>`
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
        <p>${btn(G.docLink, 'btn-link', lang)}</p>
        <p><a href="${here}blog/index.html">← ${esc(G.back)}</a></p>
      </aside>
    </div>
  </article>` })
}

// clean previous outputs (generated HTML only)
for (const f of ['index.html', 'fonctionnalites.html', 'parcours.html', 'documentation.html', 'a-propos.html', ...PAGES.map(p => p.file)]) {
  for (const dir of ['', 'en/', 'fr/']) if (existsSync(path.join(SITE, dir, f))) rmSync(path.join(SITE, dir, f))
}
for (const dir of ['en', 'fr']) for (const a of articles) rmSync(path.join(SITE, dir, 'blog', a.slug + '.html'), { force: true })
rmSync(path.join(SITE, 'blog', articles[0].slug + '.html'), { force: true })

let n = 0
for (const lang of LANGS) {
  for (const p of PAGES) {
    const M = content[lang].meta[p.key]
    const html = layout({ lang, file: p.file, otherFile: p.file, title: M.title, desc: M.desc, current: p.key === 'home' ? null : p.key, body: bodies[p.key](lang) })
    const out = path.join(SITE, prefix(lang), p.file)
    mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, html); n++
  }
}
for (const a of articles) {
  const out = path.join(SITE, prefix(a.lang), 'blog', a.slug + '.html')
  mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, articlePage(a)); n++
}
for (const dir of ['en']) { try { rmSync(path.join(SITE, dir), { recursive: true }) } catch {} }

// robots.txt and sitemap.xml follow the mode (draft without SITE_URL, published with it)
if (SITE_URL) {
  const urls = []
  for (const p of PAGES) urls.push(LANGS.map(l => [l, p.file]))
  for (const a of articles.filter(a => a.lang === ROOT_LANG)) urls.push([[a.lang, `blog/${a.slug}.html`], ...(a.pair ? [[articles.find(b => b.slug === a.pair).lang, `blog/${a.pair}.html`]] : [])])
  const entry = group => group.map(([l, f]) => `  <url>\n    <loc>${pageUrl(l, f)}</loc>\n${group.map(([l2, f2]) => `    <xhtml:link rel="alternate" hreflang="${l2}" href="${pageUrl(l2, f2)}"/>`).join('\n')}\n    <xhtml:link rel="alternate" hreflang="x-default" href="${pageUrl(...group[0])}"/>\n  </url>`).join('\n')
  writeFileSync(path.join(SITE, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map(entry).join('\n')}\n</urlset>\n`)
  writeFileSync(path.join(SITE, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /_src/\nSitemap: ${SITE_URL}/sitemap.xml\n`)
} else {
  rmSync(path.join(SITE, 'sitemap.xml'), { force: true })
  writeFileSync(path.join(SITE, 'robots.txt'), 'User-agent: *\nDisallow: /\n')
}
console.log(`${n} pages, ${SITE_URL ? 'published mode: ' + SITE_URL : 'draft mode (no SITE_URL)'}`)
