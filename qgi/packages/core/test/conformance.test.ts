// Critère d'acceptation de L72 : le cœur TypeScript rejoue TOUTES les fixtures de qgi/fixtures, à l'identique de la référence
// Python (backend/ontoforge/queries) : jetons (positions UTF-16 comprises), notes (code + paramètres, et texte français), termes
// non reconnus, élargissement, arbre, arbre ET / OU, SPARQL au caractère près ; arbres guidés ; requête libre par défaut ;
// requêtes prédéfinies d'exemple (liaison et contrôles de chargement).
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  bindPredefined, checkPredefined, defaultFreeSparql, parse, toSparql, validateTree, type PredefinedDocument, type PredefinedQuery,
} from '../dist/index.js'
import { validateAnalysis, validateQueryTree } from '../dist/schema.js'
import { canon, readJson, vocab } from './helpers.js'

const free = readJson('fixtures/free-sentences.automaint.json')
const guided = readJson('fixtures/guided-trees.automaint.json')
const predefined = readJson('fixtures/predefined-queries.automaint.json')
const individuals = readJson('fixtures/individuals.automaint.json')
const manifest = readJson('fixtures/manifest.json')

test('le manifeste annonce les fichiers rejoués ici', () => {
  assert.equal(manifest.files['free-sentences.automaint.json'].cases, free.cases.length)
  assert.equal(manifest.files['guided-trees.automaint.json'].cases, guided.cases.length)
  assert.equal(manifest.files['predefined-queries.automaint.json'].cases, predefined.cases.length)
  assert.equal(manifest.files['individuals.automaint.json'].cases, individuals.cases.length)
  assert.equal(free.cases.length, 73)
  assert.equal(guided.cases.length, 17)
})

describe('phrases libres (73)', () => {
  for (const c of free.cases) {
    test(`${c.id} ${JSON.stringify(c.text)}`, () => {
      const a = parse(c.text, vocab, { lang: c.lang })
      assert.equal(canon(a.tokens), canon(c.analysis.tokens), 'jetons (positions UTF-16 comprises)')
      assert.equal(canon(a.notes.map((n) => [n.code, n.params])), canon(c.analysis.notes.map((n: any) => [n.code, n.params])), 'notes : code et paramètres')
      assert.deepEqual(a.notes.map((n) => n.text), c.analysis.notes.map((n: any) => n.text), 'notes : texte français dérivé du code')
      assert.deepEqual(a.unmatched, c.analysis.unmatched)
      assert.equal(a.widened, c.analysis.widened)
      assert.equal(canon(a.tree), canon(c.tree), 'arbre')
      assert.equal(canon(a.tree_logic), canon(c.tree_logic), 'arbre ET / OU')
      assert.equal(a.sparql, c.sparql, 'SPARQL au caractère près')
      assert.deepEqual(validateAnalysis(a), [], 'analyse conforme à analysis.schema.json')
      if (a.tree) assert.equal(toSparql(a.tree, vocab), c.sparql, 'l’arbre seul redonne le même SPARQL')
      if (a.tree_logic) assert.deepEqual(validateQueryTree({ ...a.tree_logic, contract_version: '0.2.0' }), [])
    })
  }
  test('requête SPARQL libre par défaut', () => {
    assert.equal(defaultFreeSparql(vocab), free.default_free_query)
    assert.equal(defaultFreeSparql(null), 'SELECT ?s ?p ?o WHERE {\n  ?s ?p ?o .\n} LIMIT 10\n')
  })
})

describe('individus chargés à la demande (L75)', () => {
  for (const c of individuals.cases) {
    test(`${c.id} ${JSON.stringify(c.text)}`, () => {
      const v = Object.keys(c.individuals).length ? vocab.withIndividuals(c.individuals) : vocab
      const a = parse(c.text, v, { lang: c.lang, picks: c.picks ?? undefined })
      assert.equal(canon(a.tokens), canon(c.analysis.tokens), 'jetons')
      assert.equal(canon(a.notes.map((n) => [n.code, n.params])), canon(c.analysis.notes.map((n: any) => [n.code, n.params])), 'notes')
      assert.deepEqual(a.notes.map((n) => n.text), c.analysis.notes.map((n: any) => n.text))
      assert.deepEqual(a.unmatched, c.analysis.unmatched)
      assert.equal(a.widened, c.analysis.widened)
      assert.equal(canon(a.tree), canon(c.tree), 'arbre')
      assert.equal(canon(a.tree_logic), canon(c.tree_logic), 'arbre ET / OU')
      assert.equal(a.sparql, c.sparql, 'SPARQL au caractère près')
      assert.equal(canon(a.individual_requests), canon(c.individual_requests), 'individus à charger')
      assert.equal(canon(a.individual_choices), canon(c.individual_choices), 'ambiguïtés')
      if (!a.notes.some((n) => n.code === 'analysis_error')) assert.deepEqual(validateAnalysis(a), [], 'analyse conforme à analysis.schema.json')
    })
  }
  test('le vocabulaire de départ n’est pas modifié par withIndividuals', () => {
    const before = JSON.stringify(vocab.doc)
    vocab.withIndividuals({ x: { items: [], total: 0, complete: true } })
    assert.equal(JSON.stringify(vocab.doc), before)
    assert.deepEqual(vocab.loaded, {})
  })
})

describe('arbres guidés (17)', () => {
  for (const c of guided.cases) {
    test(c.id, () => {
      validateTree(c.tree)
      assert.deepEqual(validateQueryTree({ ...c.tree, contract_version: '0.2.0' }), [])
      assert.equal(toSparql(c.tree, vocab), c.sparql)
      assert.equal(toSparql({ ...c.tree, contract_version: '0.2.0' }, vocab), c.sparql, 'contract_version accepté et ignoré')
    })
  }
})

describe('requêtes prédéfinies d’exemple', () => {
  const example = readJson<PredefinedDocument>(predefined.source)
  const entries: Record<string, PredefinedQuery> = { ...Object.fromEntries(example.queries.map((q) => [q.id, q])), ...predefined.extra_entries }
  for (const c of predefined.cases) {
    test(`${c.id} ${c.query} ${JSON.stringify(c.values)}`, () => {
      if (c.error === null) assert.equal(bindPredefined(entries[c.query], c.values, vocab), c.sparql)
      else {
        assert.throws(() => bindPredefined(entries[c.query], c.values, vocab), (e: any) => {
          assert.equal(e.name, 'PredefinedError')
          assert.equal(e.path, c.error.path)
          assert.equal(e.detail, c.error.message)
          return true
        })
      }
    })
  }
  for (const c of predefined.checks) {
    test(`contrôles de chargement ${c.id}`, () => {
      const doc = typeof c.document === 'string' ? readJson(c.document) : c.document
      const got = checkPredefined(doc, vocab, new Set(c.endpoints)).map((e) => ({ path: e.path, message: e.detail }))
      assert.equal(canon(got), canon(c.errors))
    })
  }
})
