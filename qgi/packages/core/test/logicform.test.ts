// L84 : réécriture d'un arbre à étapes (barre libre) en forme `logic` (recherche guidée) et propositions de l'éditeur SPARQL.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { SPARQL_KEYWORDS, parse, sparqlHints, stepsToLogic, toSparql, validateTree } from '../dist/index.js'
import { readJson, vocab } from './helpers.js'

const AM = 'https://w3id.org/ontoforge/automaint#'
const free = readJson('fixtures/free-sentences.automaint.json').cases as any[]
const base = (extra: Record<string, unknown>) => ({ root: { var: 'v', class_iri: AM + 'VehicleModel' }, ...extra })
const step = (from: string, prop: string, to: string, cls: string, o: Record<string, unknown> = {}) =>
  ({ from_var: from, property_iri: AM + prop, inverse: false, to_var: to, to_class_iri: AM + cls, ...o })

describe('stepsToLogic', () => {
  test('toutes les phrases des fixtures avec un arbre se convertissent (tree_logic, sinon tree)', () => {
    let n = 0
    for (const c of free) {
      const a = parse(c.text, vocab, { lang: c.lang })
      if (!a.tree) continue
      const r = stepsToLogic(a.tree_logic) ?? stepsToLogic(a.tree)
      assert.ok(r, c.id)
      assert.equal(r.tree.steps.length, 0)
      assert.equal(r.tree.filters.length, 0)
      assert.deepEqual(Object.keys(r.tree.logic).filter((k) => k !== r.tree.root.var), [])
      validateTree(r.tree)
      assert.match(toSparql(r.tree, vocab), /SELECT/)
      n += 1
    }
    assert.ok(n >= 60, `${n} arbres`)
  })

  test('arbre déjà en forme logic (fixtures L69) : rendu tel quel, même SPARQL', () => {
    for (const c of readJson('fixtures/guided-trees.automaint.json').cases) {
      const r = stepsToLogic(c.tree)
      assert.ok(r)
      assert.equal(toSparql(r.tree, vocab), c.sparql, c.id)
      assert.deepEqual(r.dropped, { columns: 0, order: 0, optional: 0 })
    }
  })

  test('étape niée : condition liée niée ; étape facultative : retirée et comptée', () => {
    const r = stepsToLogic(base({
      steps: [step('v', 'madeBy', 'b', 'Brand', { negated: true }), step('v', 'madeBy', 'o', 'Brand', { optional: true })],
      filters: [{ var: 'o', kind: 'equals', property_iri: AM + 'brandName', value: 'X' }],
    }))!
    const g = r.tree.logic.v
    assert.equal(g.items.length, 1)
    assert.equal(g.items[0].type, 'related')
    assert.equal(g.items[0].negate, true)
    assert.equal(r.dropped.optional, 1)
    assert.equal(r.dropped.columns, 1) // ?o (sélection vide = toutes les variables non niées)
  })

  test('chaîne sans critère intermédiaire : un seul chemin de deux relations', () => {
    const r = stepsToLogic(base({
      steps: [step('v', 'madeBy', 'b', 'Brand'), step('b', 'basedIn', 'c', 'Country')],
      filters: [{ var: 'c', kind: 'equals', property_iri: AM + 'countryName', value: 'France' }],
    }))!
    assert.ok(r) // la fonction ne lit pas le vocabulaire
    const rel = r.tree.logic.v.items[0]
    assert.equal(rel.type, 'related')
    assert.equal(rel.path.length, 2)
    assert.equal(rel.where!.items[0].type, 'filter')
  })

  test('colonnes et tri sur une classe liée retirés ; arbre invalide : null', () => {
    const r = stepsToLogic(base({
      steps: [step('v', 'madeBy', 'b', 'Brand')], select: [{ var: 'v' }, { var: 'b' }], order_by: [{ var: 'b', desc: true }],
    }))!
    assert.deepEqual(r.tree.select.map((s) => s.var), ['v'])
    assert.equal(r.tree.order_by.length, 0)
    assert.deepEqual(r.dropped, { columns: 1, order: 1, optional: 0 })
    assert.equal(stepsToLogic({ root: { var: 'bad var' } }), null)
    assert.equal(stepsToLogic(null), null)
  })

  test('VALUES (individus L75) devient IN dans une expression', () => {
    const r = stepsToLogic(base({
      steps: [step('v', 'madeBy', 'b', 'Brand')],
      filters: [{ var: 'b', kind: 'in_values', property_iri: null, values: [AM + 'brand_renault'], is_iri: true, as_values: true }],
    }))!
    const f = r.tree.logic.v.items[0].where!.items[0].filter!
    assert.equal(f.as_values, false)
    assert.match(toSparql(r.tree, vocab), /EXISTS/)
  })
})

describe('sparqlHints', () => {
  const hints = sparqlHints(vocab, { lang: 'fr' })
  test('déclarations PREFIX, entités en noms préfixés du cœur, mots-clés en lecture seule', () => {
    assert.ok(hints.some((h) => h.type === 'namespace' && h.label === `PREFIX am: <${AM}>`))
    const brand = hints.find((h) => h.label === 'am:Brand')
    assert.equal(brand?.type, 'class')
    assert.equal(brand?.detail, 'Marque')
    assert.ok(hints.some((h) => h.type === 'property' && h.label === 'am:madeBy'))
    assert.deepEqual(hints.filter((h) => h.type === 'keyword').map((h) => h.label), [...SPARQL_KEYWORDS])
    assert.ok(!SPARQL_KEYWORDS.some((k) => /INSERT|DELETE|LOAD|CLEAR|DROP|CREATE/.test(k)))
    assert.equal(new Set(hints.map((h) => h.label)).size, hints.length)
  })
  test('borne sur le nombre d’entités', () => {
    const few = sparqlHints(vocab, { max: 3 })
    assert.equal(few.filter((h) => h.type === 'class' || h.type === 'property').length, 3)
  })
})
