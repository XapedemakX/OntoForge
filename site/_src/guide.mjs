// Public documentation pages, rendered at build time from docs/guide/*.md (read-only: the guide is never modified).
// The guide is written for people who run the application; the site only shows what a visitor needs. So:
//   1. only the sections listed in DOC_PAGES are published (an allow list, by heading id);
//   2. internal references (work packages, decisions, file paths, server variables, HTTP codes) are removed from the text:
//      the parenthesis that holds one goes, otherwise the whole sentence goes;
//   3. assertPublic() stops the build if one is left in any page.
// `node site/_src/build.mjs --show-cuts` prints everything removed: read it after each change of the guide.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const GUIDE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/guide')
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Typography: French no-break spaces before ? ! : ; » and after «; "À VÉRIFIER" stays on one line in both languages.
export const nb = (s, lang) => {
  s = String(s).replace(/À VÉRIFIER/g, 'À&nbsp;VÉRIFIER')
  return lang === 'fr' ? s.replace(/ ([?!:;»])/g, '&nbsp;$1').replace(/« /g, '«&nbsp;') : s
}

// ---------------------------------------------------------------- pages: slug, source, sections, product capture
// `lead: true`: the first section has the same subject as the page, its heading is not repeated.
export const DOC_PAGES = [
  { slug: 'getting-started', source: 'utilisateur', shot: 'ontologie',
    sections: ['le-parcours-en-un-coup-d-oeil', 'projets', 'import-schema', 'archive-krk', 'partager-un-projet', 'tableau-de-bord'] },
  { slug: 'data-therapy', source: 'utilisateur', shot: 'workshop-ba', lead: true,
    sections: ['conduire-un-atelier-metier', 'data-therapy-ecrans', 'seance-deroule-pause', 'demandes-participants', 'portee-regle', 'exporter-fiche-et-compte-rendu'] },
  { slug: 'ontology-editor', source: 'utilisateur', shot: 'ontologie', lead: true,
    sections: ['ontologie-l-editeur-graphique', 'lire-le-graphe-legende-et-notation-vowl', 'vue-liste', 'editeur-de-fichiers'] },
  { slug: 'business-map', source: 'utilisateur', shot: 'carte-metier', lead: true, sections: ['carte-metier'] },
  { slug: 'checks', source: 'utilisateur', shot: 'conformite',
    sections: ['conformite-owl', 'bonnes-pratiques-fiche-versions', 'controles-de-conception', 'raisonner-avec-hermit', 'shacl'] },
  { slug: 'decisions', source: 'utilisateur', shot: 'analyse',
    sections: ['analyse-arbitrage', 'constats-sans-choix', 'arbitrer-par-branche', 'dossier-de-justification', 'modele-cible'] },
  { slug: 'exports', source: 'utilisateur', shot: 'exports', lead: true, sections: ['exports', 'export-ogs', 'versions-des-normes-et-des-cibles'] },
  { slug: 'queries', source: 'utilisateur', shot: 'requete', lead: true,
    sections: ['requetes-requetage-interactif', 'requetes-recherche-libre', 'requetes-devinette'] },
  { slug: 'krakie', source: 'utilisateur', lead: true, sections: ['assistant-plein-ecran', 'amorcer-depuis-un-document', 'krakie-l-assistant-global'] },
  { slug: 'mobile', source: 'utilisateur', lead: true,
    sections: ['sur-telephone-et-tablette', 'telephone-onglets', 'telephone-atelier', 'telephone-fiches-graphe', 'telephone-modifier', 'telephone-arbitrer', 'telephone-krakie', 'telephone-panneaux'] },
  { slug: 'rules', source: 'regles', skip: ['les-66-regles-de-transposition-expliquees'] },
  { slug: 'glossary', source: 'glossaire', skip: ['equipe-d-agents'] },
]

// ---------------------------------------------------------------- what must never be published
const INTERNAL = [
  /ONTOFORGE_\w+/, /ANTHROPIC_API_KEY/, /docker/i, /github/i, /localhost|127\.0\.0\.1/i, /\bJerem\b/i,
  /\b(journal|lots|docs|samples|tests?|tools|backend|frontend|deploy|mapping|skills)\/[\w*]/, /\b[\w-]+\.(py|mjs|sh|ps1)\b/,
  /\bD-L?\d+(-\d+)?\b/, /\bQ-(DOC-)?\d+\b/, /\bSEC-\w/, /\bL\d{2,3}[a-z]?\b/, /CONTRACTS|(contrat|contract) §/,
  /\b(GET|POST|PUT|DELETE) \/\w/, /\/api\//, /\b(api|limites|regles|contribuer|architecture|utilisateur|glossaire|pc|README)(\.en)?\.md\b/,
  /\b(accounts|settings|standards|decisions|project)\.json\b|\.env\b/, /\.secret\b/, /ontoforge\.tour/,
]
// true of a given installation or of the way the project is run, not of the product
const NOT_FOR_VISITORS = [
  /(instance|d[ée]mo) en ligne|online (instance|demo)/i, /administrateur|administrator/i, /environnement de construction|build environment/i, /variables? d'environnement|environment variable/i,
  /(r[ée]pond(re)?|r[ée]ponse|refus|refused|returns?|answers?|response)\s+`?[45]\d\d\b/i, /parse_ontology|parse_shapes|dry_run|scope=(session|project)|owlready2/, /`?\bmock\b/i,
  /\bl'API\b|\bthe API\b/, /Capture ancienne|Old screenshot/i, /visite guidée|guided tour/i, /\/query\//, /automaint-data\.ttl/, /usage local\b|\blocal use\b/i, /lien de démo|demo link/i, /[`*]trap([`*.]|\/)/,
]
// a link that will work on the site counts for its text only
const hidden = raw => { const s = raw.replace(/\[([^\]]*)\]\(([^)\s]*)\)/g, (m, t, h) => linkTarget(h) ? t : m); return isInternal(s) }
const isInternal = s => INTERNAL.some(r => r.test(s)) || NOT_FOR_VISITORS.some(r => r.test(s))
/** Throws when a generated page still holds an internal reference. */
export function assertPublic(html, file) {
  const text = html.replace(/neo4j\.com\/docs\/|docs\/[a-z-]+\.html|data:[^"]+/g, '')
  for (const r of INTERNAL) { const m = text.match(r); if (m) throw new Error(`${file}: internal reference left in the page: "${text.slice(Math.max(0, m.index - 80), m.index + 60)}"`) }
}

// Editorial fixes that no general rule can make, applied to the source of both languages.
const FIXES = [
  // introduced a guide picture that is not published
  [/(pour les clés\)|for keys\)) ?:/g, '$1.'],
  [/ ?; (contenu non relu|content not reread|content not re-read|not reread)/g, ''], [/\| SRC-\d+ \|/g, '| · |'],
  [/La Vue liste \(L17\) remplace l'ancien écran arbre \+ formulaire\. /g, ''], [/The List view \(L17\) replaces the old tree \+ form screen\. /g, ''],
  [/ \(fichier `LICENSE` du dépôt de la spécification\)| \(`LICENSE` file of the specification repository\)/g, ''], [/Le connecteur Curiosity lit désormais/g, 'Le connecteur Curiosity lit'], [/The Curiosity connector now reads/g, 'The Curiosity connector reads'],
  [/^## meta \{/gm, { fr: '## Métadonnées (M) {', en: '## Metadata (M) {' }], [/^## (Général|General) \(G\) \{#general-g-2\}/gm, { fr: '## Général (G, outillage) {#general-g-2}', en: '## General (G, tooling) {#general-g-2}' }],
  [/Avant L64, les lettres/g, "Sans l'option, les lettres"], [/Depuis L64, elles/g, "Avec l'option, elles"], [/Before L64, accented/g, 'With the option off, accented'], [/Since L64 they/g, 'With the option on, they'],
  [/ du lot A(?= )/g, ''], [/ of lot A(?= )/g, ''], [/ \(projet créé avant L64\)| \(project created before L64\)/g, ''],
  [/ Voir aussi « Fournisseur par code »\.| See also "Code provider"\./g, ''], [/ \(API\)/g, ''],
  [/ \(framework de Jerem\)| \(Jerem's framework\)/g, ''],
  [/\[`regles\.md`\]\(regles\.md\)/g, '[les 66 règles](regles.md)'], [/\[`regles\.en\.md`\]\(regles\.en\.md\)/g, '[the 66 rules](regles.en.md)'],
  [/ \*\((Must it\. 1|Must, iteration 1)\)\*/g, ''], [/ \((outillage|tooling), L64\)/g, ' ($1)'], [/ \(`trap`\)/g, ''],
  [/^## (Itération|Iteration) 2 /gm, '## Application '], [/ \(oracle `must_not`\)| \(`must_not` oracle\)/g, ''],
]
// Glossary rows about running a server or about the project's own tests
const GLOSSARY_SKIP = /^\| \*\*(Fournisseur par code|Code provider|Version PC|PC version|Clé maître|Master key|Compte géré|Configuration-managed|Administrat|Mot de passe provisoire|Temporary password|Oracle|`X00`|Version du projet|Project version)/

// ---------------------------------------------------------------- text cleaning
export const cuts = []
const upper = s => s.replace(/^((?:[*_«"“(]|\s)*)(\p{Ll})/u, (_, a, b) => a + b.toUpperCase())
const RESTORE = /\u0001(\d+)\u0001/g

/** Cleans one run of text (paragraph, list item, table cell). Returns '' when nothing is left worth showing. */
function clean(text, where) {
  const kept = []
  const hold = s => `\u0001${kept.push(s) - 1}\u0001`
  const show = s => { while (/\u0001\d+\u0001/.test(s)) s = s.replace(RESTORE, (_, i) => kept[i]); return s }
  let s = text.replace(/`[^`]+`/g, hold).replace(/\[[^\]]*\]\([^)\s]*\)/g, hold)
  s = s.replace(/(?:Depuis|Since) L\d+\w?,? (\S)/g, (_, c) => c.toUpperCase()).replace(/,? (?:depuis|since) L\d+\w?,?/g, '').replace(/\bL\d{2}\w? ?: (\S)/g, (_, c) => c.toUpperCase())
  for (let before; before !== s;) {
    before = s
    s = s.replace(/\s?\(([^()]*)\)/g, (m, inner) => { const t = show(inner); return hidden(t) || /^\W*[45]\d\d\b/.test(t) || [...t.matchAll(/\]\(([^)\s]*)\)/g)].some(l => !linkTarget(l[1])) ? (cuts.push([where, m.trim()]), '') : (m[0] === ' ' ? ' ' : '') + hold(m.trimStart()) })
  }
  // sentences: never cut inside bold text
  const parts = []
  let cur = ''
  for (const bit of s.split(/(?<=[.!?](?:\*\*)?)\s+(?=\S)/)) {
    cur = cur ? cur + ' ' + bit : bit
    if ((cur.match(/\*\*/g) || []).length % 2 === 0) { parts.push(cur); cur = '' }
  }
  if (cur) parts.push(cur)
  const good = parts.filter(p => { const t = show(p); if (!hidden(t)) return true; cuts.push([where, t]); return false })
  let out = show(good.join(' ')).replace(/\s+([,.])(?=\s|$)/g, '$1').trim()
  if (good.length < parts.length) {
    out = upper(out)
    if (/^(\*\*[^*]+\*\*|[^.:]{1,60} ?:)$/.test(out)) return ''        // only the label of the item is left
  }
  return out
}

// ---------------------------------------------------------------- Markdown → HTML (the subset the guide uses)
const LINKS = {}   // heading id → page slug, filled below
const FILES = { 'regles.md': 'rules', 'glossaire.md': 'glossary', 'limites.md': '../limits' }
export const cleanId = id => id.replace(/-must-it-1$|-outillage-l64$/, '')
function linkTarget(href, page) {
  if (/^(https:|\.\.\/)/.test(href)) return href
  const [file, hash = ''] = href.replace('.en.md', '.md').split('#')
  if (file && file !== 'utilisateur.md') return FILES[file] ? FILES[file] + '.html' + (hash && file !== 'limites.md' ? '#' + cleanId(hash) : '') : null
  if (page === 'rules' || page === 'glossary') { if (!file) return '#' + cleanId(hash) }
  const to = LINKS[hash]
  return !to ? null : (to === page ? '' : to + '.html') + '#' + cleanId(hash)
}
function inline(s, lang, page) {
  const kept = [], hold = h => `\u0001${kept.push(h) - 1}\u0001`
  s = s.replace(/`([^`]+)`/g, (_, c) => hold(`<code>${esc(c)}</code>`))
  s = s.replace(/\[([^\]]*)\]\(([^)\s]*)\)/g, (_, t, h) => { const to = linkTarget(h, page), label = nb(esc(t), lang); return hold(to ? `<a href="${esc(to)}"${/^https:/.test(to) ? ' rel="noopener noreferrer"' : ''}>${label}</a>` : label) })
  s = nb(esc(s), lang).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(«])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>').replace(/\s*\u0002/g, '<br>')
  while (/\u0001\d+\u0001/.test(s)) s = s.replace(RESTORE, (_, i) => kept[i])
  return s
}
const ITEM = /^(\s*)(-|\d+\.) (.*)$/, FENCE = /^\s*```/
function blocks(lines, ctx) {
  const out = [], { lang, page, where } = ctx
  const run = t => { const c = ctx.raw ? t : clean(t, where); return c && inline(c, lang, page) }
  let i = 0
  while (i < lines.length) {
    const l = lines[i]
    if (!l.trim() || /^\s*!\[.*\)\s*$/.test(l) || /^---+$/.test(l) || /^\s*<!--/.test(l)) { i++; continue }
    if (FENCE.test(l)) {
      const buf = []; i++
      while (i < lines.length && !FENCE.test(lines[i])) buf.push(lines[i++])
      i++; out.push(`<pre tabindex="0"><code>${esc(buf.join('\n'))}</code></pre>`); continue
    }
    const h = ctx.raw && l.match(/^(#{2,3}) (.*)$/)
    if (h) { out.push(`<h${h[1].length}>${inline(h[2], lang, page)}</h${h[1].length}>`); i++; continue }
    if (/^\s*>/.test(l)) { const buf = []; while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*> ?/, '')); const q = run(buf.join(' ')); if (q) out.push(`<blockquote><p>${q}</p></blockquote>`); continue }
    const it = l.match(ITEM)
    if (it) {
      const indent = it[1].length, ordered = /\d/.test(it[2]), items = [], deeper = ' '.repeat(indent + 2)
      while (i < lines.length) {
        const m = lines[i].match(ITEM)
        if (!m || m[1].length !== indent || /\d/.test(m[2]) !== ordered) break
        const own = [m[3]], rest = []; i++
        while (i < lines.length && (lines[i].startsWith(deeper) || (!lines[i].trim() && lines[i + 1]?.startsWith(deeper)))) rest.push(lines[i++])
        while (rest.length && rest[0].trim() && !ITEM.test(rest[0]) && !/^\s*(```|!\[)/.test(rest[0])) own.push(rest.shift().trim())
        const pad = Math.min(...rest.filter(r => r.trim()).map(r => r.search(/\S/)), 99)
        const head = run(own.join(' ')), sub = blocks(rest.map(r => r.slice(pad)), ctx).join('')
        if (head) items.push(`<li>${head}${sub}</li>`)
      }
      if (items.length) out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`)
      continue
    }
    if (/^\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++])
      const cells = r => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'))
      const body = rows.slice(2).filter(r => !GLOSSARY_SKIP.test(r)).map(r => cells(r).map(run)).filter(r => r[0] && (r.length < 2 || r.slice(1).some(Boolean)))
      out.push(`<div class="table-wrap" tabindex="0" role="region" aria-label="${lang === 'fr' ? 'Tableau' : 'Table'}"><table${cells(rows[0]).length > 4 ? ' class="wide"' : ''}><thead><tr>${cells(rows[0]).map(c => `<th scope="col">${inline(c, lang, page)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)
      continue
    }
    const buf = []
    while (i < lines.length && lines[i].trim() && !/^\s*(```|!\[|>)|^\||^#{2,3} /.test(lines[i]) && !(buf.length && ITEM.test(lines[i]))) {
      // rule sheets: "Rationale" and "Other options" keep their own line
      buf.push((/^ {2}(Raison|Autres options|Rationale|Other options)/.test(lines[i]) ? '\u0002' : '') + lines[i++].trim())
    }
    const p = run(buf.join(' ').replace(/^\*\*(Curiosity|Neo4j)\*\* [—-] (?:Recommandation|Recommendation) (`[^`]+`) [—-] ([^:]+?) ?: /, (_, t, id, name) => `**${t}** · ${id}, ${name}${lang === 'fr' ? ' :' : ':'} `).replace(/^(\*\*[^*]+\*\*) — /, '$1 · '))
    if (p) out.push(`<p>${p}</p>`)
  }
  return out
}
/** Articles are written for the site: rendered as they are, without cuts. */
export const renderArticle = (md, lang) => blocks(md.replace(/<!--[\s\S]*?-->\n?/g, '').replace(/^# .*$/m, '').split('\n'), { lang, page: null, raw: true }).join('\n        ')

// ---------------------------------------------------------------- guide file → sections → page
const cache = {}
function sectionsOf(source, lang) {
  return cache[source + lang] ??= (() => {
    let md = readFileSync(path.join(GUIDE, `${source}${lang === 'en' ? '.en' : ''}.md`), 'utf8')
    for (const [a, b] of FIXES) md = md.replace(a, b[lang] ?? b)
    const list = []; let fence = false
    for (const line of md.split('\n')) {
      if (FENCE.test(line)) fence = !fence
      const h = !fence && line.match(/^(#{1,4}) (.*?)\s*\{#([^}]+)\}\s*$/)
      if (h) list.push({ level: h[1].length, id: cleanId(h[3]), title: h[2].replace(/^\d+(bis)?\. /, '').replace(/ — /, ' · '), lines: [] })
      else list.at(-1)?.lines.push(line)
    }
    return list
  })()
}
for (const p of DOC_PAGES) for (const s of p.sections || []) LINKS[s] = p.slug

export function guidePage(page, lang) {
  const all = sectionsOf(page.source, lang)
  const secs = page.sections ? page.sections.map(id => all.find(s => s.id === id) || (() => { throw new Error(`docs/guide/${page.source} (${lang}): section #${id} not found`) })())
    : all.filter(s => s.level > 1 && !page.skip.includes(s.id))
  const shift = Math.min(...(page.lead && secs.length > 1 ? secs.slice(1) : secs).map(s => s.level)) - 2
  const ruleId = {}
  if (page.slug === 'rules') for (const s of secs) { const m = s.title.match(/^([A-Z]\d{2}) · /); if (m) ruleId[m[1]] = s.id }
  const toc = [], html = []; let last = 1   // no jump in the heading levels
  for (const s of secs) {
    const where = `${lang}/${page.slug}#${s.id}`
    const lines = s.lines.filter(l => !/^- \*\*(Exemple (dans )?trap|Example in trap|Trap example)\*\*/.test(l))
    let body = blocks(lines, { lang, page: page.slug, where })
    if (s.id === 'index') body = body.map(b => b.replace(/<td><strong>([A-Z]\d{2})<\/strong>/g, (m, id) => ruleId[id] ? `<td><a href="#${ruleId[id]}"><strong>${id}</strong></a>` : m))
    if (page.lead && s === secs[0]) html.push(`<div id="${s.id}">`, ...body, '</div>')
    else {
      const n = Math.min(s.level - shift, last + 1), title = inline(s.title, lang, page.slug)
      last = n; if (n === 2) toc.push([s.id, title])
      html.push(`<h${n} id="${s.id}">${title}</h${n}>`, ...body)
    }
  }
  return { html: html.join('\n        '), toc }
}
