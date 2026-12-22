// Recherche guidée : l'édition pure produit des arbres que le cœur valide ; aller-retour avec les arbres des fixtures L69,
// SPARQL identique au caractère près (le SPARQL vient du cœur, l'interface ne fait que déplacer des nœuds).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_LOGIC_NODES, toSparql, validateTree } from '@qgi/core'
import {
  addFilter, addGroup, addRelated, canAdd, canNest, countNodes, extendPath, fromTree, groupWithNext, isActive, linkedClasses, move, newDraft, patch, popHop,
  remove, subjectClass, toTree, toggleColumn, toggleOp, ungroup, type Draft, type FilterNode, type GroupNode, type RelatedNode,
} from '../src/guided.js'
import { AM, readJson, vocab } from './helpers.js'

const V = vocab('en')
const sparqlOf = (d: Draft) => toSparql(validateTree(toTree(d)), V)

import { columnTitles } from '../src/results.js'

test('round trip on the L69 guided fixtures: same SPARQL as the fixture, character for character', () => {
  const cases = readJson('fixtures/guided-trees.automaint.json').cases as { id: string; tree: any; sparql: string }[]
  let done = 0
  const skipped: string[] = []
  for (const c of cases) {
    const d = fromTree(c.tree, V)
    if (!d) { skipped.push(c.id); continue }
    assert.equal(sparqlOf(d), c.sparql, c.id)
    done++
  }
  assert.deepEqual(skipped, [], 'arbres non repris')
  assert.equal(done, cases.length)
})

test('editing: AND / OR joins, NOT, removal keeps joins consistent, inactive criteria are left out', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  assert.match(d.rootVar, /^[a-z][A-Za-z0-9]*$/)
  d = addFilter(d, null, AM + 'modelYear', 'number')
  d = addFilter(d, null, AM + 'modelName', 'text', 'or')
  assert.deepEqual(d.ops, ['or'])
  const [a, b] = d.items as FilterNode[]
  assert.equal(a.fkind, 'equals')
  assert.equal(b.fkind, 'text_contains')
  assert.ok(!isActive(a) && !isActive(b))
  assert.equal(toTree(d).logic, undefined) // aucun critère actif
  d = patch(d, a.id, { fkind: 'number_range', value: '2020' })
  d = patch(d, b.id, { value: 'Clio' })
  let s = sparqlOf(d)
  assert.match(s, /\|\|/)
  d = toggleOp(d, null, 1)
  assert.deepEqual(d.ops, ['and'])
  s = sparqlOf(d)
  assert.ok(!s.includes('||'), s) // ET : le cœur abaisse le groupe en FILTER successifs
  d = patch(d, a.id, { negate: true })
  assert.match(sparqlOf(d), /FILTER NOT EXISTS/)
  d = move(d, null, b.id, -1)
  assert.equal(d.items[0].id, b.id)
  d = remove(d, null, b.id)
  assert.deepEqual(d.ops, [])
  assert.equal(d.items.length, 1)
})

test('a criterion without value between two active ones keeps the right join', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  d = addFilter(d, null, AM + 'modelName', 'text')
  d = addFilter(d, null, AM + 'modelName', 'text', 'and')
  d = addFilter(d, null, AM + 'modelName', 'text', 'or')
  const [x, , z] = d.items as FilterNode[]
  d = patch(patch(d, x.id, { value: 'a' }), z.id, { value: 'b' })
  const g = (toTree(d).logic as any)[d.rootVar]
  assert.equal(g.items.length, 2)
  assert.deepEqual(g.ops, ['or'])
})

test('linked conditions: path of 1 to 3 relations, criteria on the arrival class, bounds of the core', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  d = addRelated(d, null, { property_iri: AM + 'madeBy', inverse: false, to_class_iri: AM + 'Brand' })
  const r = d.items[0] as RelatedNode
  d = addFilter(d, r.id, AM + 'brandName', 'text')
  d = patch(d, (d.items[0] as RelatedNode).items[0].id, { value: 'Renault' })
  const s = sparqlOf(d)
  assert.ok(s.includes(`EXISTS { ?${d.rootVar} am:madeBy ?brand_1 .`), s)
  assert.ok(countNodes(d) === 4)
  d = extendPath(d, r.id, { property_iri: AM + 'madeBy', inverse: true, to_class_iri: AM + 'VehicleModel' })
  assert.equal((d.items[0] as RelatedNode).path.length, 2)
  assert.equal((d.items[0] as RelatedNode).items.length, 0) // la classe sujet a changé
  d = extendPath(d, r.id, { property_iri: AM + 'madeBy', inverse: false, to_class_iri: AM + 'Brand' })
  d = extendPath(d, r.id, { property_iri: AM + 'madeBy', inverse: true, to_class_iri: AM + 'VehicleModel' })
  assert.equal((d.items[0] as RelatedNode).path.length, 3) // MAX_PATH_HOPS
  validateTree(toTree(d))
  d = popHop(d, r.id)
  assert.equal((d.items[0] as RelatedNode).path.length, 2)
  let big = newDraft(V, AM + 'VehicleModel')
  while (canAdd(big)) big = addFilter(big, null, AM + 'modelName', 'text')
  assert.equal(countNodes(big), MAX_LOGIC_NODES)
  assert.equal(addFilter(big, null, AM + 'modelName', 'text'), big)
})

test('groups (parentheses): group with next, ungroup, depth bound of the core', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  for (const v of ['a', 'b', 'c']) {
    d = addFilter(d, null, AM + 'modelName', 'text', 'or')
    d = patch(d, d.items[d.items.length - 1].id, { value: v })
  }
  d = toggleOp(d, null, 2) // a OU b ET c
  d = groupWithNext(d, null, 0) // (a OU b) ET c
  assert.equal(d.items.length, 2)
  assert.equal(d.items[0].kind, 'group')
  assert.deepEqual(d.ops, ['and'])
  assert.match(sparqlOf(d), /\(\(EXISTS .*\|\| EXISTS .*\) && EXISTS /s)
  const g = d.items[0] as GroupNode
  assert.equal(canNest(d, g.id), true) // profondeur 2
  d = addGroup(d, g.id)
  const inner = (d.items[0] as GroupNode).items[2] as GroupNode
  assert.equal(canNest(d, inner.id), false) // profondeur 3 = MAX_LOGIC_DEPTH
  assert.equal(addGroup(d, inner.id), d)
  d = ungroup(d, null, g.id)
  assert.equal(d.items.length, 4)
  assert.deepEqual(d.ops, ['or', 'and', 'and'])
  validateTree(toTree(d))
})

test('entity filter (« is one of ») on IRIs', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  d = addFilter(d, null, null, 'other')
  d = patch(d, d.items[0].id, { value: AM + 'model_clio\n' + AM + 'model_c3' })
  assert.match(sparqlOf(d), /IN \(am:model_clio, am:model_c3\)/)
  assert.equal(subjectClass(d, null), AM + 'VehicleModel')
})

test('columns, order and limit go to select / order_by / limit', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  assert.ok(d.columns.some((c) => c.property_iri === AM + 'modelName'), 'le nom du modèle est affiché par défaut')
  d = { ...d, order: { var: d.rootVar, property_iri: AM + 'modelName', desc: true }, limit: 50, subclasses: true }
  const t = validateTree(toTree(d))
  assert.equal(t.select.length, 3)
  assert.deepEqual(t.order_by, [{ var: d.rootVar, property_iri: AM + 'modelName', desc: true }])
  assert.equal(t.limit, 50)
  assert.match(toSparql(t, V), /ORDER BY DESC\(/)
  d = toggleColumn(d, { var: d.rootVar, property_iri: AM + 'modelName', label: false })
  assert.equal(d.order, null) // tri abandonné avec sa colonne
})

test('columns of a linked class: a join only when shown, hidden again under NOT or OR, dropped with the condition', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  d = addRelated(d, null, { property_iri: AM + 'madeBy', inverse: false, to_class_iri: AM + 'Brand' })
  const r = d.items[0] as RelatedNode
  assert.equal(toTree(d).steps, undefined)
  assert.match(sparqlOf(d), /EXISTS/)
  assert.deepEqual(linkedClasses(d), [{ var: r.vars[0], class_iri: AM + 'Brand' }])
  d = toggleColumn(d, { var: r.vars[0], property_iri: null, label: false })
  assert.equal((toTree(d).steps as unknown[]).length, 1)
  assert.doesNotMatch(sparqlOf(d), /EXISTS/)
  assert.match(sparqlOf(d), new RegExp(`SELECT .*\\?${r.vars[0]}\\b`))
  const not = patch(d, r.id, { negate: true })
  assert.equal(toTree(not).steps, undefined)
  assert.match(sparqlOf(not), /NOT EXISTS/)
  const or = toggleOp(addFilter(d, null, AM + 'modelName', 'text'), null, 1)
  assert.deepEqual(linkedClasses(or), [])
  assert.ok(remove(d, null, r.id).columns.every((c) => c.var === d.rootVar))
})

test('result titles: class and attribute labels, linked class named, raw names without a tree', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  d = addRelated(d, null, { property_iri: AM + 'madeBy', inverse: false, to_class_iri: AM + 'Brand' })
  const b = (d.items[0] as RelatedNode).vars[0]
  d = toggleColumn(toggleColumn(d, { var: b, property_iri: null, label: false }), { var: b, property_iri: null, label: true })
  const { titles, labels } = columnTitles(validateTree(toTree(d)), V.withLang('fr'), 'libellé')
  assert.equal(titles.get(d.rootVar), 'Modèle de véhicule')
  assert.equal(titles.get(b), 'Marque')
  assert.ok([...titles.values()].includes('Marque · libellé'))
  assert.equal(labels.size, 2)
  assert.equal(columnTitles(null, V, 'x').titles.size, 0)
})

test('hostile values never break out of a literal (escaping is the core’s)', () => {
  let d = newDraft(V, AM + 'VehicleModel')
  d = addFilter(d, null, AM + 'modelName', 'text')
  d = patch(d, d.items[0].id, { fkind: 'equals', fold: false, value: '"} ; DROP ALL ; #\n<script>' })
  const s = sparqlOf(d)
  assert.ok(!/DROP ALL ;/.test(s.replace(/"(?:[^"\\]|\\.)*"/g, '""')), s)
  d = patch(d, d.items[0].id, { fkind: 'in_values', value: 'a\n"b"\n' + 'c'.repeat(500) })
  assert.ok(sparqlOf(d).includes('\\"b\\"'))
})

test('trees the editor cannot show are refused (opened elsewhere)', () => {
  assert.equal(fromTree(null, V), null)
  assert.equal(fromTree({ root: { var: 'x', class_iri: AM + 'Nope' } }, V), null)
  assert.equal(fromTree({ root: { var: 'm', class_iri: AM + 'VehicleModel' }, steps: [{}] }, V), null)
  assert.equal(fromTree({ root: { var: 'm', class_iri: AM + 'VehicleModel' }, logic: { other: { type: 'group' } } }, V), null)
})
