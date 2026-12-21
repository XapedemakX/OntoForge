// L69 : critères combinés de la phrase guidée (src/screens/queries/logic.ts) : jointures ET / OU, priorité ET > OU, groupes,
// NON, conditions liées, conversion vers la requête du serveur et retour, phrase lisible ; câblage clavier et annonces.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  MAX_DEPTH, addTo, boxText, boxToG, condFromG, groupWithNext, isFlat, isGroup, moveAt, newGroup, newRel, opAt, removeAt, stateText,
  toggleOp, ungroupAt, mapBox, mapCond, parentBox, boxDepth, stateCount, logicClasses,
} from '../src/screens/queries/logic.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
let n = 0
const leaf = (prop, value, o = {}) => ({ id: 'f' + n++, prop: 'urn:' + prop, propLabel: prop, valueKind: 'text', kind: 'text_contains', value, value2: '', lang: '', negate: false, caseInsensitive: true, fold: true, ...o })
const num = (prop, lo) => leaf(prop, String(lo), { valueKind: 'number', kind: 'number_range' })
const W = { and: 'et', or: 'ou', not: 'non', whose: 'dont', contains: 'contient', equals: '=', matches: '~', lang: 'en', between: 'entre', to: 'et', atLeast: '≥', atMost: '≤', oneOf: "est l'un de", is: 'est', yes: 'oui', no: 'non', noneOf: 'aucun lien', then: '→', lead: 'Je cherche', who: 'qui', maybe: 'et éventuellement', without: 'sans' }

test('ET par défaut à chaque ajout, bascule ET ↔ OU sur une jointure', () => {
  let b = { ops: [], items: [] }
  b = addTo(addTo(addTo(b, leaf('a', '1')), leaf('b', '2')), leaf('c', '3'))
  assert.deepEqual(b.ops, ['and', 'and'])
  b = toggleOp(b, 2)
  assert.deepEqual(b.ops, ['and', 'or'])
  assert.equal(opAt(b.ops, 2), 'or')
  assert.equal(opAt([], 1), 'and')
})

test('retirer, déplacer, grouper, dégrouper gardent des jointures cohérentes', () => {
  const [a, b2, c] = [leaf('a', '1'), leaf('b', '2'), leaf('c', '3')]
  const b = { ops: ['or', 'and'], items: [a, b2, c] }
  assert.deepEqual(removeAt(b, 0), { ops: ['and'], items: [b2, c] })
  assert.deepEqual(removeAt(b, 2), { ops: ['or'], items: [a, b2] })
  assert.deepEqual(moveAt(b, 0, 1).items.map(x => x.value), ['2', '1', '3'])
  assert.deepEqual(moveAt(b, 0, -1), b)
  const g = groupWithNext(b, 0)            // (A ou B) et C
  assert.equal(g.items.length, 2) ; assert.ok(isGroup(g.items[0])) ; assert.deepEqual(g.items[0].ops, ['or']) ; assert.deepEqual(g.ops, ['and'])
  assert.deepEqual(ungroupAt(g, 0), b)     // aller-retour exact
})

test('priorité ET > OU : parenthèses explicites dans la phrase et dans la requête', () => {
  const b = { ops: ['and', 'or'], items: [leaf('marque', 'Renault'), num('année', 2022), leaf('marque', 'Toyota')] }
  assert.equal(boxText(b, W, 'Modèle'), '(marque contient « Renault » et année ≥ 2022) ou marque contient « Toyota »')
  const g = boxToG(b, 'm')
  assert.deepEqual(g.ops, ['and', 'or'])
  assert.equal(g.items[0].filter.fold, true)
  const inner = { ops: ['or'], items: [leaf('marque', 'Renault'), leaf('marque', 'Toyota')] }
  const grp = { ...newGroup(inner.items, inner.ops) }
  assert.equal(boxText({ ops: ['and'], items: [grp, num('cylindrée', 1500)] }, W, 'Modèle'), '(marque contient « Renault » ou marque contient « Toyota ») et cylindrée ≥ 1500')
})

test('critères incomplets ignorés, jointures recalées ; groupe tout ET = filtres linéaires', () => {
  const b = { ops: ['or', 'and'], items: [leaf('a', ''), leaf('b', 'x'), leaf('c', 'y')] }
  const g = boxToG(b, 'v')
  assert.equal(g.items.length, 2) ; assert.deepEqual(g.ops, ['and'])
  assert.ok(isFlat(g))
  assert.ok(!isFlat(boxToG({ ops: ['or'], items: [leaf('a', '1'), leaf('b', '2')] }, 'v')))
  assert.equal(boxToG({ ops: [], items: [leaf('a', '')] }, 'v'), null)
  assert.equal(boxToG({ ops: [], items: [newGroup()] }, 'v'), null)    // groupe vide : rien n'est envoyé
})

test('NON et condition liée : requête du serveur, puis retour à l\'identique', () => {
  const rel = newRel({ prop: 'urn:madeBy', propLabel: 'fabriqué par', inverse: false, classIri: 'urn:Brand', label: 'Marque' })
  rel.where = newGroup([leaf('nom', 'Renault'), leaf('nom', 'Toyota')], ['or'])
  const neg = { ...newGroup([leaf('nom', 'X'), leaf('nom', 'Y')], ['or']), negate: true }
  const g = boxToG({ ops: ['and'], items: [rel, neg] }, 'm')
  assert.equal(g.items[0].type, 'related')
  assert.deepEqual(g.items[0].path, [{ property_iri: 'urn:madeBy', inverse: false, to_class_iri: 'urn:Brand' }])
  assert.deepEqual(g.items[0].where.ops, ['or'])
  assert.equal(g.items[1].negate, true)
  const labelOf = i => i.replace('urn:', '')
  const mk = f => ({ id: 'x', prop: f.property_iri, propLabel: labelOf(f.property_iri ?? ''), valueKind: 'text', kind: f.kind, value: f.value ?? '', value2: '', lang: '', negate: !!f.negate, caseInsensitive: true, fold: !!f.fold })
  const back = condFromG(g, labelOf, mk)
  assert.deepEqual(boxToG(back, 'm'), g)
})

test('phrase lisible de toute la requête, conditions liées comprises', () => {
  const rel = newRel({ prop: 'urn:ofModel', propLabel: 'de modèle', inverse: false, classIri: 'urn:M', label: 'Modèle' })
  rel.path.push({ prop: 'urn:madeBy', propLabel: 'fabriqué par', inverse: false, classIri: 'urn:B', label: 'Marque' })
  rel.where = newGroup([leaf('nom', 'Renault')])
  const s = { root: { id: 'r', varName: 'v', classIri: 'urn:V', label: 'Véhicule', filters: [rel], ops: [], children: [] }, cols: null, order: null, limit: 100, subclasses: false }
  assert.equal(stateText(s, W), 'Je cherche Véhicule dont de modèle Modèle → fabriqué par Marque (nom contient « Renault »)')
  assert.deepEqual(logicClasses(s), ['urn:M', 'urn:B'])
  assert.equal(stateCount(s), 3)
})

test('édition par identifiant : conteneur parent, profondeur bornée, remplacement', () => {
  const g = newGroup([leaf('a', '1')])
  const s = { root: { id: 'r', varName: 'v', classIri: 'urn:V', label: 'V', filters: [g], ops: [], children: [] }, cols: null, order: null, limit: 100, subclasses: false }
  assert.equal(parentBox(s, g.items[0].id), g.id)
  assert.equal(boxDepth(s, 'r'), 1) ; assert.equal(boxDepth(s, g.id), 2) ; assert.equal(MAX_DEPTH, 3)
  const s2 = mapBox(s, g.id, b => addTo(b, leaf('b', '2')))
  assert.equal(s2.root.filters[0].items.length, 2)
  const s3 = mapCond(s2, g.id, c => ({ ...c, negate: true }))
  assert.equal(s3.root.filters[0].negate, true)
  const s4 = mapCond(s3, g.id, () => null)
  assert.deepEqual(s4.root.filters, [])
})

test('clavier et annonces : bascule ET/OU, ajout, retrait, déplacement annoncés ; parité i18n des clés L69', () => {
  const b = src('screens/queries/Builder.tsx')
  assert.match(b, /aria-live="polite" role="status" data-testid="q-live"/)
  assert.match(b, /className=\{`qop \$\{op\}`\} data-testid="q-op" aria-label=\{t\('q\.lg\.op\.aria'/)
  for (const k of ['q.lg.op.done', 'q.lg.added', 'q.lg.removed', 'q.lg.moved', 'q.lg.groupAdded', 'q.lg.relAdded', 'q.lg.negOn', 'q.lg.grouped']) assert.match(b, new RegExp(`announce\\([^\\n]*t\\('${k.replace(/\./g, '\\.')}'`))
  for (const l of ['arrow-up', 'arrow-down']) assert.match(b, new RegExp(`icon="${l}" label=\\{t\\(`))
  assert.doesNotMatch(b, /onMouseDown|draggable/)                         // pas d'action réservée à la souris
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  const keys = [...b.matchAll(/t\('(q\.lg\.[\w.]+)'/g)].map(m => m[1])
  assert.ok(keys.length > 30)
  for (const k of keys) { assert.ok(fr[k], 'fr ' + k) ; assert.ok(en[k], 'en ' + k) }
})

test('reprise d\'une phrase libre : l\'arbre ET/OU est préféré ; anciennes requêtes rechargées sans arbre', () => {
  assert.match(src('screens/queries/SearchBar.tsx'), /onGuided\(\(a\.guided_tree \?\? a\.guided\) as Guided\)/)   // L86 : via toGuidedFrom(view | analyse à jour)
  const m = src('screens/queries/model.ts')
  assert.match(m, /if \(isFlat\(g\)\) for \(const it of g\.items \?\? \[\]\) filters\.push\(it\.filter!\)/)
  assert.match(m, /\.\.\.\(Object\.keys\(logic\)\.length \? \{ logic \} : \{\}\)/)            // pas de clé `logic` pour une requête linéaire
})
