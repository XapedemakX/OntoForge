// Phrase ouverte en recherche guidée (conversion d'OntoForge : frontend/src/screens/queries/model.ts), sur un vrai moteur : mêmes éléments trouvés, et les colonnes des classes liées restent.
import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { studioPlugin } from '../../ui/scripts/studio.mjs'
import oxigraph from 'oxigraph'
import { Vocabulary, parse, toSparql } from '@qgi/core'

const here = dirname(fileURLToPath(import.meta.url))
const QGI = join(here, '..', '..', '..')
const samples = join(QGI, '..', 'samples', 'automaint')
let guided
let store
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qgi-guided-'))
  const outfile = join(dir, 'guided.mjs')
  await build({ entryPoints: [join(QGI, '..', 'frontend', 'src', 'screens', 'queries', 'model.ts')], bundle: true, format: 'esm', outfile, logLevel: 'silent', absWorkingDir: QGI, nodePaths: [join(QGI, 'node_modules')], loader: { '.json': 'json' }, plugins: [studioPlugin()] })
  guided = await import(pathToFileURL(outfile).href)
  rmSync(dir, { recursive: true, force: true })
  store = new oxigraph.Store()
  for (const f of ['automaint.ttl', 'automaint-demo-data.ttl']) store.load(readFileSync(join(samples, f), 'utf8'), { format: 'text/turtle' })
})
const rows = (q) => JSON.parse(store.query(q, { results_format: 'json' })).results.bindings
const set = (rs, v) => [...new Set(rs.map((r) => r[v]?.value))].sort()

test('toutes les phrases des fixtures : mêmes éléments, mêmes colonnes', () => {
  const cases = JSON.parse(readFileSync(join(QGI, 'fixtures', 'free-sentences.automaint.json'), 'utf8')).cases
  let n = 0
  let linked = 0
  for (const c of cases) {
    const V = new Vocabulary(JSON.parse(readFileSync(join(QGI, 'fixtures', 'vocabulary.automaint.json'), 'utf8')))
    const a = parse(c.text, V, { lang: c.lang })
    if (!a.tree || a.tree_logic) continue
    const d = guided.fromGuided(a.tree, (iri) => V.label(iri))
    assert.ok(d, c.id)
    const tree = { ...guided.toGuided(d), limit: 5000 }
    const before = rows(toSparql({ ...a.tree, limit: 5000 }, V))
    const after = rows(toSparql(tree, V))
    for (const s of tree.select.filter((x) => !x.property_iri && !x.label)) {
      assert.deepEqual(set(after, s.var), set(before, s.var), `${c.id} : ${c.text} (?${s.var})`)
      if (s.var !== a.tree.root.var) linked += 1
    }
    n += 1
  }
  assert.ok(n >= 40 && linked >= 20, `${n} phrases, ${linked} colonnes liées`)
})
