// Build de @qgi/ui : bundle ESM unique dist/qgi-view.js (React 18, CodeMirror 6 et @qgi/core empaquetés, minifié, mode
// production), bundle léger dist/qgi-view-lite.js (même composant, SPARQL libre en zone de texte, sans CodeMirror), avis de
// licence des dépendances dans dist/*.LEGAL.txt, puis page de démonstration autonome dans dist/demo/ (données tirées des
// fixtures qgi/fixtures, exécuteur et traducteur simulés). Usage : npm run build (dans qgi/packages/ui).
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, stepsToLogic, toSparql, Vocabulary } from '@qgi/core'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const qgi = join(root, '..', '..')
const dist = join(root, 'dist')
rmSync(join(dist, 'demo'), { recursive: true, force: true })
for (const f of ['qgi-view.js', 'qgi-view-lite.js']) rmSync(join(dist, f), { force: true })
mkdirSync(join(dist, 'demo', 'data'), { recursive: true })

const common = {
  entryPoints: [join(root, 'src', 'index.ts')], bundle: true, minify: true, format: 'esm',
  platform: 'browser', target: ['es2020'], legalComments: 'external', charset: 'utf8', sourcemap: false,
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning',
}
await build({ ...common, outfile: join(dist, 'qgi-view.js') })
// bundle léger : editor/sparql.ts remplacé par editor/lite.ts (aucun module CodeMirror n'est importé)
const lite = {
  name: 'qgi-lite-editor',
  setup(b) { b.onResolve({ filter: /[\\/]editor[\\/]sparql\.js$|^\.\.\/editor\/sparql\.js$/ }, () => ({ path: join(root, 'src', 'editor', 'lite.ts') })) },
}
await build({ ...common, outfile: join(dist, 'qgi-view-lite.js'), plugins: [lite] })
// variante découpée (mesure et option, D-L84-01) : dist/split/qgi-view.js + un fichier CodeMirror chargé au premier SPARQL libre
rmSync(join(dist, 'split'), { recursive: true, force: true })
await build({ ...common, outdir: join(dist, 'split'), splitting: true, entryNames: 'qgi-view', chunkNames: 'qgi-view-editor-[hash]' })
// esbuild nomme le fichier d'avis d'après la sortie : qgi-view.js.LEGAL.txt
const fx = (f) => JSON.parse(readFileSync(join(qgi, 'fixtures', f), 'utf8'))

// --- données de la démonstration ---------------------------------------------------------------------------------------------
copyFileSync(join(qgi, 'fixtures', 'vocabulary.automaint.json'), join(dist, 'demo', 'data', 'vocabulary.json'))
copyFileSync(join(qgi, 'contracts', 'examples', 'predefined-queries.example.json'), join(dist, 'demo', 'data', 'predefined.json'))
const individuals = fx('individuals.automaint.json').cases
const pickSet = (id) => individuals.find((c) => c.id === id).individuals
writeFileSync(join(dist, 'demo', 'data', 'individuals.json'), JSON.stringify({
  default: pickSet('l75-resolved-two'), ambiguous: pickSet('l75-ambiguous'), hostile: pickSet('l75-hostile-label-quote'),
}))
// résultats simulés : requête (sans LIMIT, espaces réduits) -> colonnes, valeurs de la première colonne, comptes
const key = (q) => q.replace(/\bLIMIT\s+\d+/gi, '').replace(/\s+/g, ' ').trim()
const results = {}
const add = (sparql, counts) => { if (sparql && counts && !results[key(sparql)]) results[key(sparql)] = counts }
for (const c of fx('free-sentences.automaint.json').cases) {
  add(c.sparql, c.counts)
  if (c.tree_logic && c.tree_logic_counts) add(toSparql(c.tree_logic), c.tree_logic_counts)
}
for (const c of fx('guided-trees.automaint.json').cases) add(c.sparql, c.counts)
// L84 : phrase ouverte dans la recherche guidée (stepsToLogic du cœur) : mêmes valeurs distinctes de la racine, racine seule
const demoVocab = new Vocabulary(fx('vocabulary.automaint.json'))
for (const c of fx('free-sentences.automaint.json').cases) {
  const a = parse(c.text, demoVocab, { lang: c.lang })
  for (const [src, counts] of [[a.tree_logic, c.tree_logic_counts], [a.tree, c.counts]]) {
    const lf = src && counts ? stepsToLogic(src) : null
    if (lf) add(toSparql(lf.tree, demoVocab), { ...counts, columns: [lf.tree.root.var], rows: counts.distinct_first_column })
  }
}
for (const c of individuals) add(c.sparql, c.counts)
for (const c of fx('predefined-queries.automaint.json').cases) add(c.sparql, c.counts)
writeFileSync(join(dist, 'demo', 'data', 'results.json'), JSON.stringify(results))
// sorties de l'hôte simulées (référence de l'adaptateur translate : host_outputs des fixtures) : requête -> Cypher Neo4j, Curiosity
const hostOut = {}
const addOut = (sparql, ho) => {
  const tr = ho?.translations
  if (!sparql || !tr || hostOut[key(sparql)]) return
  hostOut[key(sparql)] = {
    cypher: { text: tr.neo4j?.cypher ?? null, notes: tr.neo4j?.notes ?? [], lossy: !!tr.neo4j?.lossy },
    curiosity: { text: tr.curiosity?.query_api ?? null, notes: tr.curiosity?.notes ?? [], lossy: tr.curiosity?.query_api_status !== 'exact' },
  }
}
for (const c of fx('free-sentences.automaint.json').cases) addOut(c.sparql, c.host_outputs)
for (const c of fx('guided-trees.automaint.json').cases) addOut(c.sparql, c.host_outputs)
writeFileSync(join(dist, 'demo', 'data', 'hostoutputs.json'), JSON.stringify(hostOut))
// bibliothèque d'exemple : un arbre guidé L69 et une requête SPARQL des fixtures (résultats simulés connus)
const g = fx('guided-trees.automaint.json').cases.find((c) => c.id === 'l69-A_or_B')
const f = fx('free-sentences.automaint.json').cases.find((c) => c.sparql && c.counts?.rows > 0)
writeFileSync(join(dist, 'demo', 'data', 'library.json'), JSON.stringify([
  { id: 'demo-guided', name: 'Recherche guidée L69 (A ou B)', description: g.id, tree: g.tree, updated_at: '2026-12-20T09:00:00Z' },
  { id: 'demo-sparql', name: 'SPARQL : ' + f.text, sparql: f.sparql, updated_at: '2026-12-19T09:00:00Z' },
]))
for (const f of ['index.html', 'demo.js', 'demo.css']) copyFileSync(join(root, 'demo', f), join(dist, 'demo', f))

const kio = (f) => (readFileSync(join(dist, f)).length / 1024).toFixed(1) + ' Kio'
console.log(`dist/qgi-view.js ${kio('qgi-view.js')}, dist/qgi-view-lite.js ${kio('qgi-view-lite.js')}, dist/split/qgi-view.js ${kio('split/qgi-view.js')} ; démo : ${Object.keys(results).length} requêtes simulées, ${Object.keys(hostOut).length} traductions`)
