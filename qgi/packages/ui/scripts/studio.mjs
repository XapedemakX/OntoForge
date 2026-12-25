// Greffon esbuild : branche le composant sur le code de l'écran Requêtes d'OntoForge (frontend/src), sans copie.
// - `@ontoforge/studio` = frontend/src/screens/queries/embed.tsx ; quatre modules d'OntoForge sont remplacés (réseau, types d'API, largeur, images) ;
// - les paquets importés par frontend/src viennent de qgi/node_modules (un seul React), aux mêmes versions (test « studio ») ;
// - `qgi:css` = feuilles d'OntoForge réécrites pour un Shadow DOM ; `qgi:icons` = police d'icônes réduite ; `qgi:krakie` = images embarquées ;
// - les dictionnaires ne gardent que les clés employées.
import { build } from 'esbuild'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import subsetFont from 'subset-font'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
export const FRONT = resolve(root, '..', '..', '..', 'frontend')
const SRC = join(FRONT, 'src')
const host = (f) => join(root, 'src', 'host', f)
const require = createRequire(import.meta.url)
export const ENTRY = join(SRC, 'screens', 'queries', 'embed.tsx')
export const REPLACED = {
  [join(SRC, 'lib', 'http.ts')]: host('http.ts'), [join(SRC, 'api.ts')]: host('api.ts'),
  [join(SRC, 'shell', 'sidePref.ts')]: host('size.ts'), [join(SRC, 'krakie', 'assets.ts')]: host('krakie.ts'),
}
const SHEETS = ['design/tokens.css', 'styles.css', 'shell/kit.css', 'screens/queries/queries.css', 'lib/vocabCombo.css', 'screens/queries/akinator/akinator.css', 'shell/mobile.css']
/** feuilles générales : seules les règles dont toutes les classes sont employées par l'écran sont gardées */
const PURGED = new Set(['styles.css', 'shell/mobile.css'])
const POSES = ['accueil', 'reflechit', 'loupe', 'trophee', 'inquiete']

const isFront = (p) => p.startsWith(SRC)
function local(from, spec) {
  const base = resolve(dirname(from), spec)
  return [base, base + '.ts', base + '.tsx', join(base, 'index.ts'), join(base, 'index.tsx')].find((f) => existsSync(f) && /\.\w+$/.test(f))
}

// ------------------------------------------------------------------------------------------------ feuilles de style
/** Règles de premier niveau : [en-tête, corps] ; les commentaires sont retirés. */
function rules(css) {
  const out = []
  css = css.replace(/\/\*[\s\S]*?\*\//g, '')
  let depth = 0, start = 0, open = 0
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '"' || c === "'") { i = css.indexOf(c, i + 1); if (i < 0) break; continue }
    if (c === ';' && depth === 0) { start = i + 1; continue } // @import, @charset : ignorés
    if (c === '{' && depth++ === 0) open = i
    if (c === '}' && --depth === 0) { out.push([css.slice(start, open).trim().replace(/\s+/g, ' '), css.slice(open + 1, i).trim()]); start = i + 1 }
  }
  return out
}
const DERIVED = { '--accent-hover': 'color-mix(in srgb, var(--accent) 84%, var(--ink))', '--accent-soft': 'color-mix(in srgb, var(--accent) 16%, var(--panel))' }
const splitSelectors = (s) => s.split(/,(?![^(]*\))/).map((x) => x.trim())

function selector(s) {
  if (/^(html|#root|\.is-mobile body|html\.kb-open)\b/.test(s) && !/^html\.is-mobile /.test(s)) return null
  if (s === 'body') return null // repris dans host.css (police de la page hôte)
  return s.replace(/^:root:not\(\[data-theme="light"\]\)/, ':host([data-scheme="auto"]) .qgi-app').replace(/^:root\[data-theme="dark"\]/, ':host([data-scheme="dark"]) .qgi-app')
    .replace(/^:root/, '.qgi-app').replace(/^html\.is-mobile/, '.is-mobile')
}

function rewrite(css, { words = null, tokens = null, wrap = '' } = {}) {
  let out = ''
  for (const [head, body] of rules(css)) {
    const media = /^@media (.*)$/.exec(head)
    if (media) {
      // largeur de la fenêtre -> largeur du composant (classes lt<N> posées par App.tsx) ; les autres conditions restent
      for (const cond of splitSelectors(media[1])) {
        const w = /^\(max-width: (\d+)px\)$/.exec(cond)
        if (w) out += rewrite(body, { words, tokens, wrap: `:where(.lt${w[1]}) ` })
        else if (!/width/.test(cond)) { const inner = rewrite(body, { words, tokens, wrap }); if (inner) out += `@media ${cond}{${inner}}` }
      }
      continue
    }
    if (head.startsWith('@keyframes')) { out += `${head}{${body}}`; continue }
    if (head.startsWith('@')) continue
    const sels = splitSelectors(head).map(selector).filter((s) => s !== null)
      .filter((s) => !words || [...s.matchAll(/\.([A-Za-z][\w-]*)/g)].every((m) => m[1] === 'is-mobile' || m[1] === 'qgi-app' || /^cm-/.test(m[1]) || words.has(m[1])))
    if (!sels.length) continue
    // une couleur d'accent fournie seule suffit : survol et fond s'en déduisent
    const decl = tokens ? body.replace(/(--[\w-]+)\s*:\s*([^;]+)(;|$)/g, (m, k, v, e) => (tokens[k] ? `${k}: var(${tokens[k]}, ${DERIVED[k] ?? v.trim()})${e}` : m)) : body
    out += `${sels.map((s) => wrap + s).join(',')}{${decl}}`
  }
  return out
}

async function stylesheet(sources) {
  const words = new Set(sources.join('\n').match(/[A-Za-z][\w-]*/g))
  const { TOKENS } = await loadTheme()
  const tokens = Object.fromEntries(Object.entries(TOKENS).map(([name, d]) => [d.of, name]))
  let css = ''
  for (const f of SHEETS) css += rewrite(readFileSync(join(SRC, f), 'utf8'), { words: PURGED.has(f) ? words : null, tokens: f === 'design/tokens.css' ? tokens : null })
  css += iconRules(sources)
  css += readFileSync(host('host.css'), 'utf8')
  return (await build({ stdin: { contents: css, loader: 'css' }, write: false, minify: true, charset: 'utf8', target: ['es2020'] })).outputFiles[0].text
}
let theme
async function loadTheme() {
  theme ??= build({ entryPoints: [join(root, 'src', 'theme.ts')], bundle: true, write: false, format: 'esm' })
    .then((r) => import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')))
  return theme
}

// ------------------------------------------------------------------------------------------------ icônes, textes, images
const FA = dirname(require.resolve('@fortawesome/fontawesome-free/package.json'))
function icons(sources) {
  const all = new Map([...readFileSync(join(FA, 'css', 'fontawesome.css'), 'utf8').matchAll(/\.fa-([a-z0-9-]+)\s*\{\s*--fa:\s*"\\([0-9a-f]+|[^0-9a-f])";?/g)].map((m) => [m[1], /^[0-9a-f]+$/.test(m[2]) ? m[2] : m[2].charCodeAt(0).toString(16)]))
  if (all.size < 1000) throw new Error(`Font Awesome : ${all.size} icônes lues`)
  const used = new Set()
  for (const s of sources) for (const m of s.matchAll(/['"`](?:solid:|fa-)?([a-z0-9]+(?:-[a-z0-9]+)*)(?= |['"`])/g)) if (all.has(m[1])) used.add(m[1])
  return [...used].sort().map((n) => [n, all.get(n)])
}
const iconRules = (sources) => icons(sources).map(([n, c]) => `.fa-${n}{--fa:"\\${c}"}`).join('')
async function iconFont(sources) {
  const text = icons(sources).map(([, c]) => String.fromCodePoint(parseInt(c, 16))).join('')
  return (await subsetFont(readFileSync(join(FA, 'webfonts', 'fa-solid-900.woff2')), text, { targetFormat: 'woff2' })).toString('base64')
}

/** Clés employées : littéraux du code, et familles `'préfixe.' + variable`. */
export function pickMessages(dict, sources) {
  const lits = new Set(), families = new Set()
  for (const s of sources) {
    for (const m of s.matchAll(/['"`]([a-z][\w]*(?:\.[\w-]+)*\.?)['"`]/g)) (m[1].endsWith('.') ? families : lits).add(m[1])
    for (const m of s.matchAll(/`([a-z][\w]*(?:\.[\w-]+)*\.)\$\{/g)) families.add(m[1])
  }
  return Object.fromEntries(Object.entries(dict).filter(([k]) => lits.has(k) || [...families].some((f) => k.startsWith(f))))
}

/** Sources d'OntoForge réellement embarquées (suivies depuis l'entrée), hors remplacements. */
export function graph() {
  const seen = new Map()
  const visit = (f) => {
    if (seen.has(f) || !/\.tsx?$/.test(f)) return
    const text = readFileSync(f, 'utf8')
    seen.set(f, text)
    for (const m of text.matchAll(/^(?:import|export)\s+(?!type\b)[^'"]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/gm)) {
      const to = local(f, m[1] ?? m[2])
      if (to) visit(REPLACED[to] ?? to)
    }
  }
  visit(ENTRY)
  return seen
}

export function studioPlugin({ lite = false } = {}) {
  const files = graph()
  const extra = ['ui/App.tsx', 'ui/Init.tsx', 'ui/Icon.tsx'].map((f) => readFileSync(join(root, 'src', f), 'utf8'))
  const sources = [...files.values(), ...extra]
  return {
    name: 'ontoforge-studio',
    setup(b) {
      b.onResolve({ filter: /^@ontoforge\/studio$/ }, () => ({ path: ENTRY }))
      b.onResolve({ filter: /^qgi:/ }, (a) => ({ path: a.path, namespace: 'qgi' }))
      b.onResolve({ filter: /^\./ }, (a) => {
        if (!isFront(a.importer)) return undefined
        if (a.path.endsWith('.css')) return { path: a.path, namespace: 'qgi-empty' }
        const to = local(a.importer, a.path)
        if (lite && to === join(SRC, 'CodeEditor.tsx')) return { path: host('PlainEditor.tsx') }
        return to ? { path: REPLACED[to] ?? to } : undefined
      })
      b.onResolve({ filter: /^[^.]/ }, (a) => (isFront(a.importer) && !a.pluginData?.again && !/^(@ontoforge|qgi:)/.test(a.path)
        ? b.resolve(a.path, { resolveDir: root, kind: a.kind, pluginData: { again: true } }) : undefined))
      // les appels directs d'OntoForge à son serveur (session, réglages, options) n'existent pas hors d'OntoForge
      b.onLoad({ filter: /[\\/]frontend[\\/]src[\\/].*\.tsx?$/ }, (a) => {
        const text = readFileSync(a.path, 'utf8')
        return /(?<![.\w])fetch\(/.test(text) ? { contents: text.replace(/(?<![.\w])fetch\(/g, 'hors(') + "\nconst hors = (..._: unknown[]): Promise<Response> => Promise.reject(new Error('qgi'))\n", loader: a.path.endsWith('x') ? 'tsx' : 'ts' } : undefined
      })
      // aucune évaluation dynamique dans le fichier livré, même un repli jamais atteint (CSP sans unsafe-eval)
      b.onLoad({ filter: /[\\/]cytoscape[\\/]dist[\\/].*\.m?js$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replace(/Function\((['"])return this\1\)\(\)/g, 'globalThis'), loader: 'js' }))
      b.onLoad({ filter: /.*/, namespace: 'qgi-empty' }, () => ({ contents: '' }))
      b.onLoad({ filter: /[\\/]i18n[\\/](fr|en)\.json$/ }, (a) => ({ contents: JSON.stringify(pickMessages(JSON.parse(readFileSync(a.path, 'utf8')), sources)), loader: 'json' }))
      b.onLoad({ filter: /.*/, namespace: 'qgi' }, async (a) => {
        if (a.path === 'qgi:css') return { contents: await stylesheet(sources), loader: 'text' }
        if (a.path === 'qgi:icons') return { contents: await iconFont(sources), loader: 'text' }
        if (a.path !== 'qgi:krakie') return { errors: [{ text: 'module inconnu ' + a.path }] }
        const svg = (p) => readFileSync(join(FRONT, 'public', 'krakie', p + '.svg'), 'utf8').replace(/>\s+</g, '><').trim()
        return { contents: JSON.stringify(Object.fromEntries(POSES.map((p) => [p, 'data:image/svg+xml,' + encodeURIComponent(svg(p)).replace(/%(20|3D|2F|3A|2C|3B)/g, (m) => decodeURIComponent(m))]))), loader: 'json' }
      })
    },
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const f of graph().keys()) console.log(f)
