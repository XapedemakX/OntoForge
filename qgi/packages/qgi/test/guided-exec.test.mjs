// Phrase ouverte en recherche guidée, sur un vrai moteur : mêmes éléments trouvés, et les colonnes des classes liées restent.
import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import oxigraph from 'oxigraph'
import { Vocabulary, parse, stepsToLogic, toSparql } from '@qgi/core'

const here = dirname(fileURLToPath(import.meta.url))
const QGI = join(here, '..', '..', '..')
const samples = join(QGI, '..', 'samples', 'automaint')
let guided
let store
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qgi-guided-'))
  const outfile = join(dir, 'guided.mjs')
  await build({ entryPoints: [join(QGI, 'packages', 'ui', 'src', 'guided.ts')], bundle: true, format: 'esm', outfile, logLevel: 'silent', absWorkingDir: QGI })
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
    const lf = stepsToLogic(a.tree)
    const d = guided.fromTree(lf.tree, V, lf)
    assert.ok(d, c.id)
    const tree = { ...guided.toTree(d), limit: 5000 }
    const before = rows(toSparql({ ...a.tree, limit: 5000 }, V))
    const after = rows(toSparql(tree, V))
    for (const s of tree.select.filter((x) => !x.property_iri && !x.label)) {
      assert.deepEqual(set(after, s.var), set(before, s.var), `${c.id} : ${c.text} (?${s.var})`)
      if (s.var !== d.rootVar) linked += 1
    }
    n += 1
  }
  assert.ok(n >= 40 && linked >= 20, `${n} phrases, ${linked} colonnes liées`)
})
