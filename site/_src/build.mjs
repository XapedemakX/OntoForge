// Builds the static site from content.mjs: English at the root, French under fr/. No dependency.
//   node site/_src/build.mjs                       → pages written into site/ (committed draft, relative links)
//   SITE_URL=https://www.ajlx.fr/ontoforge node site/_src/build.mjs --out site-dist
//                                                  → a folder ready to upload (no _src/), still a draft (noindex)
//   ... --out site-dist --index                    → same, open to indexing (Jerem's decision only)
// The site may live in a sub-folder: SITE_URL carries the path (canonical, hreflang, og:image, sitemap follow it).
//   ... --show-cuts                                → prints what was removed from the guide (guide.mjs)
// Documentation pages come from docs/guide/ through guide.mjs, which stops the build on an internal reference.
// Generated HTML files are committed so site/ opens without a build.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { content, articles, LANGS, LEDGER, FILES } from './content.mjs'
import { SITE_URL, BLOG_DRAFT } from './config.mjs'
import { DOC_PAGES, guidePage, renderArticle, assertPublic, cuts, esc, nb } from './guide.mjs'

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
const NAV = BLOG_DRAFT ? ['features', 'how', 'docs', 'about'] : ['features', 'how', 'docs', 'blog', 'about']
const FOOT = ['features', 'how', 'docs', 'blog', 'about', 'limits']
const fileOf = k => PAGES.find(p => p.key === k).file

function layout({ lang, file, title, desc, body, current, otherFile, ogType = 'website' }) {
  const C = content[lang], U = C.ui
  const depth = (prefix(lang) ? 1 : 0) + (file.split('/').length - 1)
  const rel = '../'.repeat(depth)                  // to site root
  const here = rel + prefix(lang)                   // to this language root
  const there = rel + prefix(C.other)               // to the other language root
  const A = rel + 'assets/'
  const kk = { ...C.krakie, qa: C.krakie.qa.map(([q, a, label, href]) => ({ q: nb(esc(q), lang), a: nb(esc(a), lang), label, href: here + href })), img: A + 'krakie/' }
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
<meta property="og:image:alt" content="${esc(U.ogAlt)}">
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
    <p>${nb(esc(U.footer), lang)}</p>
    <nav aria-label="${esc(U.footerNav)}">
      ${FOOT.map(k => `<a href="${here}${fileOf(k)}">${esc(U.pages[k])}</a>`).join('\n      ')}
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
// Real pixel sizes, read from the WebP header, so that the browser reserves the right space.
const webpSize = file => { const b = readFileSync(file); return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] }
function shot(A, lang, name, alt, { eager = false, cls = '', mobileName = name } = {}) {
  const pic = theme => {
    const dir = `img/app/${lang}/${theme}/`, size = n => { const [w, h] = webpSize(path.join(SITE, 'assets', dir, n)); return `width="${w}" height="${h}"` }
    return `<picture class="only-${theme === 'clair' ? 'light' : 'dark'}">
          <source media="(max-width: 600px)" srcset="${A}${dir}${mobileName}-m.webp" ${size(mobileName + '-m.webp')}>
          <img src="${A}${dir}${name}.webp" ${size(name + '.webp')} loading="lazy"${eager ? ' fetchpriority="high"' : ''} decoding="async" alt="${esc(alt)}">
        </picture>`
  }
  return `<figure class="shot${cls ? ' ' + cls : ''}">
        ${pic('clair')}
        ${pic('sombre')}
      </figure>`
}
const btn = ([label, href], cls, lang, here) => `<a class="btn ${cls}" href="${here}${href}">${nb(esc(label), lang)}</a>`
const head = (title, intro, lang, width = 'wide-wrap') => `  <section class="page-head">
    <div class="wrap ${width}">
      <h1>${nb(esc(title), lang)}</h1>
      ${intro ? `<p class="lead">${nb(esc(intro), lang)}</p>` : ''}
    </div>
  </section>`

const bodies = {
  home: lang => ({ A, here }) => {
    const H = content[lang].home, t = x => nb(esc(x), lang), L = H.ledger, F = H.files
    return `  <section class="hero">
    <div class="wrap">
      <h1>${t(H.title)}</h1>
      <p class="lead">${t(H.lead)}</p>
      <div class="actions">${btn(H.cta1, 'btn-primary', lang, here)}${btn(H.cta2, 'btn-link', lang, here)}</div>
      <p class="specs">${t(H.specs)}</p>
    </div>
    <div class="wrap wide-wrap">
      ${shot(A, lang, ...H.heroShot, { eager: true, cls: 'hero-shot' })}
    </div>
  </section>

  <section class="alt">
    <div class="wrap wide-wrap">
      <div class="section-head"><h2>${t(L.title)}</h2><p class="lead">${t(L.text)}</p></div>
      <ul class="ledger">
${LEDGER.map((r, i) => { const [state, title, note, cur, neo] = L.rows[i]; return `        <li class="${r.cls}">
          <div class="led-what"><p class="state">${t(state)}</p><h3>${t(title)}</h3><p>${t(note)}</p></div>
          <div class="led-owl"><p class="led-label">${t(L.owl)}</p><pre tabindex="0"><code>${esc(r.owl)}</code></pre></div>
          <dl class="led-to"><div><dt>Curiosity</dt><dd>${t(cur)}</dd></div><div><dt>Neo4j</dt><dd>${t(neo)}</dd></div></dl>
          <a class="led-rule" href="${here}${r.href}">${t(L.rule)} ${r.id}</a>
        </li>` }).join('\n')}
      </ul>
      <p class="after">${btn(L.more, 'btn-link', lang, here)}</p>
    </div>
  </section>

  <section>
    <div class="wrap wide-wrap split">
      <div class="split-text"><h2>${t(H.decide.title)}</h2><p>${t(H.decide.text)}</p>${btn(H.decide.link, 'btn-link', lang, here)}</div>
      ${shot(A, lang, ...H.decide.shot)}
    </div>
  </section>

  <section class="tight">
    <div class="wrap wide-wrap">
      <div class="section-head"><h2>${t(H.stages.title)}</h2></div>
      <ol class="stages">
${H.stages.items.map(([title, text, href, img, alt], i) => `        <li>
          ${shot(A, lang, img, alt)}
          <h3><a href="${here}${href}"><span aria-hidden="true">${i + 1}</span> ${t(title)}</a></h3>
          <p>${t(text)}</p>
        </li>`).join('\n')}
      </ol>
    </div>
  </section>

  <section class="alt">
    <div class="wrap wide-wrap split flip">
      <div class="split-text"><h2>${t(H.workshop.title)}</h2><p>${t(H.workshop.text)}</p>${btn(H.workshop.link, 'btn-link', lang, here)}</div>
      ${shot(A, lang, ...H.workshop.shot)}
    </div>
  </section>

  <section>
    <div class="wrap wide-wrap">
      <div class="section-head"><h2>${t(F.title)}</h2></div>
      <div class="files">
${[[F.curiosity, FILES.curiosity], [F.neo4j, FILES.neo4j], [F.both, F.bothFiles]].map(([title, files], i) => `        <div><h3>${t(title)}</h3><ul>${files.map(f => `<li><code>${esc(f)}</code></li>`).join('')}</ul><p>${t(F.notes[i])}</p></div>`).join('\n')}
      </div>
      <p class="caveat">${t(F.caveat)} <a href="${here}${F.caveatLink[1]}">${t(F.caveatLink[0])}</a></p>
    </div>
  </section>

  <section class="alt cta">
    <div class="wrap">
      <img class="cta-krakie" src="${A}krakie/contente.svg" alt="" width="80" height="80">
      <h2>${t(H.cta.title)}</h2>
      <p class="lead center">${t(H.cta.text)}</p>
      <div class="actions">${btn(H.cta.b1, 'btn-primary', lang, here)}${btn(H.cta.b2, 'btn-link', lang, here)}</div>
    </div>
  </section>`
  },

  features: lang => ({ A, here }) => {
    const F = content[lang].features, t = x => nb(esc(x), lang)
    return `${head(F.title, F.intro, lang)}
${F.blocks.map((b, i) => `  <section class="feature${i % 2 ? ' alt' : ''}">
    <div class="wrap wide-wrap split${i % 2 ? ' flip' : ''}">
      <div class="split-text">
        <h2>${t(b.title)}</h2>
        <dl>${b.items.map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${t(v)}</dd></div>`).join('')}</dl>
        ${btn(b.link, 'btn-link', lang, here)}
      </div>
      ${shot(A, lang, ...b.shot, { eager: !i })}
    </div>
  </section>`).join('\n')}
  <section>
    <div class="wrap wide-wrap">
      <div class="section-head"><h2>${t(F.more.title)}</h2></div>
      <ul class="around">${F.more.items.map(([k, v, href]) => `<li><h3>${href ? `<a href="${here}${href}">${t(k)}</a>` : t(k)}</h3><p>${t(v)}</p></li>`).join('')}</ul>
    </div>
  </section>`
  },

  how: lang => ({ A, here }) => {
    const W = content[lang].how, t = x => nb(esc(x), lang)
    return `${head(W.title, W.intro, lang)}
  <section class="page-body">
    <ol class="steps">
${W.steps.map((s, i) => `      <li class="wrap wide-wrap split">
        <div class="split-text">
          <p class="step-num" aria-hidden="true">${i + 1}</p>
          <h2>${t(s.title)}</h2>
          <p>${t(s.text)}</p>
          ${btn(s.link, 'btn-link', lang, here)}
        </div>
        ${shot(A, lang, s.shot, s.alt, { eager: !i })}
      </li>`).join('\n')}
    </ol>
  </section>
  <section class="alt cta">
    <div class="wrap">
      <h2>${t(W.end.title)}</h2>
      <p class="lead center">${t(W.end.text)}</p>
      <div class="actions">${btn(W.end.b, 'btn-primary', lang, here)}</div>
    </div>
  </section>`
  },

  docs: lang => ({ here }) => {
    const D = content[lang].docs, t = x => nb(esc(x), lang)
    const item = (href, [title, text]) => `<li><a href="${here}${href}"><b>${t(title)}</b><span>${t(text)}</span></a></li>`
    return `${head(D.title, D.intro, lang, '')}
  <section class="page-body">
    <div class="wrap">
${D.groups.map(([g, slugs], i) => `      <h2 class="group-title">${t(g)}</h2>
      <ul class="doc-list">${slugs.map(s => item(`docs/${s}.html`, D.pages[s])).join('')}${i ? item(fileOf('limits'), [content[lang].ui.pages.limits, D.limits]) : ''}</ul>`).join('\n')}
    </div>
  </section>`
  },

  about: lang => ({ here }) => {
    const B = content[lang].about
    return `${head(B.title, '', lang, 'narrow')}
  <section class="page-body">
    <div class="wrap narrow">
${B.ps.map(p => `      <p class="prose-p">${nb(esc(p), lang)}</p>`).join('\n')}
      <p class="after">${B.links.map(l => btn(l, 'btn-link', lang, here)).join(' ')}</p>
    </div>
  </section>`
  },

  limits: lang => ({ here }) => {
    const L = content[lang].limits
    return `${head(L.title, L.intro, lang, 'narrow')}
  <section class="page-body">
    <div class="wrap narrow">
${L.groups.map(([g, items]) => `      <h2 class="group-title">${nb(esc(g), lang)}</h2>
      <ul class="checklist">${items.map(x => `<li>${nb(x, lang)}</li>`).join('')}</ul>`).join('\n')}
      <p class="after">${btn(L.link, 'btn-link', lang, here)}</p>
    </div>
  </section>`
  },

  blog: lang => ({ here }) => {
    const G = content[lang].blog
    return `${head(G.title, G.intro + (BLOG_DRAFT ? ' ' + G.introDraft : ''), lang, 'narrow')}
  <section class="page-body">
    <div class="wrap narrow">
      <ul class="post-list">
${articles.filter(a => a.lang === lang).map(a => `        <li><a href="${here}blog/${a.slug}.html">${BLOG_DRAFT ? `<span class="badge">${esc(G.draft)}</span>` : ''}<b>${nb(esc(articleTitle(a)), lang)}</b><span>${esc(a.pillar)}</span></a></li>`).join('\n')}
      </ul>
    </div>
  </section>`
  },
}

// ---------------------------------------------------------------- documentation pages (guide.mjs)
function docPage(page, lang) {
  const D = content[lang].docs, U = content[lang].ui, t = x => nb(esc(x), lang), title = D.pages[page.slug][0], file = `docs/${page.slug}.html`
  const { html, toc } = guidePage(page, lang), i = DOC_PAGES.indexOf(page), order = D.groups.flatMap(g => g[1])
  const at = order.indexOf(page.slug), near = [order[at - 1], order[at + 1]]
  if (order.length !== DOC_PAGES.length || i < 0) throw new Error('content.docs.groups and DOC_PAGES differ')
  const nav = here => D.groups.map(([g, slugs]) => `<p>${t(g)}</p><ul>${slugs.map(s => `<li><a href="${here}docs/${s}.html"${s === page.slug ? ' aria-current="page"' : ''}>${t(D.pages[s][0])}</a></li>`).join('')}</ul>`).join('')
  return layout({ lang, file, otherFile: file, title: `${title} | ${D.suffix}`, desc: D.descs[page.slug], current: 'docs',
    body: ({ A, here }) => `  <div class="wrap wide-wrap doc">
    <aside class="doc-side"><nav aria-label="${esc(U.docNav)}">${nav(here)}</nav></aside>
    <article>
      <details class="doc-menu"><summary>${t(U.docNav)}</summary><nav aria-label="${esc(U.docNav)}">${nav(here)}</nav></details>
      <h1>${t(title)}</h1>
      ${toc.length > 1 ? `<nav class="toc" aria-label="${esc(U.onPage)}"><p>${t(U.onPage)}</p><ul>${toc.map(([id, x]) => `<li><a href="#${id}">${x.replace(/<\/?(a|code|em|strong)[^>]*>/g, '')}</a></li>`).join('')}</ul></nav>` : ''}
      ${page.shot ? shot(A, lang, page.shot, shotAlt(lang, page.shot), { eager: true }) : ''}
      <div class="prose">
        ${html}
      </div>
      <nav class="near" aria-label="${esc(U.prev)} / ${esc(U.next)}">${near.map((s, k) => s ? `<a class="${k ? 'next' : 'prev'}" href="${here}docs/${s}.html"><span>${t(k ? U.next : U.prev)}</span><b>${t(D.pages[s][0])}</b></a>` : '').join('')}</nav>
    </article>
  </div>` })
}
// Alternative text of a capture: the one already written for the home or the features page
function shotAlt(lang, name) {
  const C = content[lang]
  const all = [C.home.heroShot, C.home.decide.shot, C.home.workshop.shot, ...C.home.stages.items.map(s => [s[3], s[4]]), ...C.features.blocks.map(b => b.shot)]
  return all.find(([n]) => n === name)[1]
}

const articleMd = a => readFileSync(path.join(SRC, a.source), 'utf8')
const articleTitle = a => articleMd(a).match(/^# (.+)$/m)[1]
function articlePage(a) {
  const lang = a.lang, G = content[lang].blog
  const md = articleMd(a), title = articleTitle(a)
  const minutes = Math.max(1, Math.round(md.split(/\s+/).length / 220))
  const desc = md.replace(/<!--[\s\S]*?-->/g, '').split('\n').find(l => l && !/^[#`|-]/.test(l)).replace(/^(.{0,150}[.!?])\s.*$/, '$1')
  return layout({ lang, file: `blog/${a.slug}.html`, otherFile: a.pair ? `blog/${a.pair}.html` : 'blog/index.html', title: a.title || `${title} | OntoForge`, desc, current: 'blog', ogType: 'article',
    body: ({ A, here }) => `  <article class="post">
    <div class="wrap narrow">
      <p class="post-meta">${BLOG_DRAFT ? `<span class="badge">${esc(G.draft)}</span> ` : ''}${esc(a.pillar)}</p>
      <h1>${nb(esc(title), lang)}</h1>
      <p class="post-meta">${esc(G.by)} · ${minutes} ${esc(G.read)}</p>
      ${a.shot ? shot(A, lang, ...a.shot, { eager: true }) : ''}
      <div class="prose">
        ${renderArticle(md, lang)}
      </div>
      <aside class="post-foot">
        <h2 class="h3">${esc(G.further)}</h2>
        <p>${btn(a.docLink || G.docLink, 'btn-link', lang, here)}</p>
        <p><a href="${here}blog/index.html">${esc(G.back)}</a></p>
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
  for (const dir of ['', 'fr']) rmSync(path.join(SITE, dir, 'docs'), { recursive: true, force: true })
}

let n = 0
const write = (file, html) => { assertPublic(html, file); const out = path.join(TARGET, file); mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, html); n++ }
for (const lang of LANGS) {
  for (const p of PAGES) {
    const M = content[lang].meta[p.key]
    const html = layout({ lang, file: p.file, otherFile: p.file, title: M.title, desc: M.desc, current: p.key === 'home' ? null : p.key, body: bodies[p.key](lang) })
    write(prefix(lang) + p.file, html)
  }
  for (const p of DOC_PAGES) write(`${prefix(lang)}docs/${p.slug}.html`, docPage(p, lang))
}
for (const a of articles) write(`${prefix(a.lang)}blog/${a.slug}.html`, articlePage(a))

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
  for (const p of DOC_PAGES) urls.push(LANGS.map(l => [l, `docs/${p.slug}.html`]))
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
if (argv.includes('--show-cuts')) for (const [where, text] of cuts) console.log(`${where}: ${text}`)
