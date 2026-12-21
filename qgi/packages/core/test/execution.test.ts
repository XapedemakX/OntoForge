// Test d'exécution : le SPARQL produit par le cœur TypeScript pour les fixtures (phrases libres, arbres ET / OU reconstruits,
// arbres guidés, requêtes prédéfinies liées) est analysé (SELECT, lecture seule) puis exécuté par la référence (Oxigraph, données
// de démonstration automaint) et donne les comptes attendus des fixtures. Saute si Python ou le backend ne sont pas installés.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { bindPredefined, parse, stepsToLogic, toSparql } from '../dist/index.js'
import { QGI, python, readJson, stopPython, vocab } from './helpers.js'

test('SPARQL du cœur TS exécuté : comptes des fixtures', { timeout: 600_000 }, async (t) => {
  const py = await python()
  await stopPython()
  if (!py) return t.skip('référence Python indisponible')
  const out: { id: string; sparql: string; counts: unknown }[] = []
  for (const c of readJson('fixtures/free-sentences.automaint.json').cases) {
    const a = parse(c.text, vocab, { lang: c.lang })
    if (a.sparql && c.counts) out.push({ id: c.id, sparql: a.sparql, counts: c.counts })
    if (a.tree_logic && c.tree_logic_counts) out.push({ id: c.id + '/logic', sparql: toSparql(a.tree_logic, vocab), counts: c.tree_logic_counts })
    // L84 : forme logic de la recherche guidée (stepsToLogic) : mêmes valeurs distinctes de la racine, racine seule en colonne
    for (const [src, counts, tag] of [[a.tree_logic, c.tree_logic_counts, 'logic'], [a.tree, c.counts, 'tree']] as const) {
      const r = src && counts && src.steps.length ? stepsToLogic(src) : null
      if (!r || !r.tree.distinct || r.tree.select.length) continue
      out.push({ id: `${c.id}/guided-${tag}`, sparql: toSparql(r.tree, vocab), counts: {
        rows: counts.distinct_first_column, distinct_first_column: counts.distinct_first_column, first_column_values: counts.first_column_values,
        truncated: false, columns: [r.tree.root.var] } })
    }
  }
  for (const c of readJson('fixtures/guided-trees.automaint.json').cases) out.push({ id: c.id, sparql: toSparql(c.tree, vocab), counts: c.counts })
  const pq = readJson('fixtures/predefined-queries.automaint.json')
  const ex = readJson(pq.source)
  const entries: Record<string, any> = { ...Object.fromEntries(ex.queries.map((x: any) => [x.id, x])), ...pq.extra_entries }
  for (const c of pq.cases) if (c.counts) out.push({ id: c.id, sparql: bindPredefined(entries[c.query], c.values, vocab), counts: c.counts })
  const dir = mkdtempSync(join(tmpdir(), 'qgi-l72-'))
  try {
    const file = join(dir, 'ts-sparql.json')
    writeFileSync(file, JSON.stringify(out))
    const r = spawnSync(process.env.QGI_PYTHON || 'python3', [join(QGI, 'tools', 'check_ts_sparql.py'), file], { encoding: 'utf8', timeout: 600_000 })
    const last = (r.stdout || '').trim().split('\n').pop() || '{}'
    const res = JSON.parse(last)
    assert.equal(res.cases, out.length, r.stderr.slice(-1000))
    assert.deepEqual(res.mismatches, [])
    assert.ok(out.length >= 100, `${out.length} requêtes exécutées`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
