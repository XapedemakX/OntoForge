// L74 : requêtes prédéfinies (src/screens/queries/predefined.ts) : groupes, contrôles des paramètres typés, valeurs envoyées,
// exécution automatique, endpoint utilisé ; câblage de l'écran (rien sans configuration, libellés, clavier) et parité i18n des clés.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canAutoRun, check, checkAll, endpointFor, groupQueries, initialValues, toPayload } from '../src/screens/queries/predefined.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
const P = (o) => ({ name: 'x', type: 'text', label: 'X', required: true, constraints: {}, ...o })
const Q = (o) => ({ id: 'q', label: 'Q', tags: [], order: 0, kind: 'tree', auto_run: false, pinned_endpoint: false, parameters: [], ...o })

test('groupes : sans groupe en premier, ordre puis libellé', () => {
  const g = groupQueries([Q({ id: 'b', label: 'B', group: 'g1', order: 2 }), Q({ id: 'a', label: 'A', group: 'g1', order: 1 }), Q({ id: 'z', label: 'Z' }), Q({ id: 'c', label: 'C', group: 'g2' })])
  assert.deepEqual(g.map(x => [x.group, x.items.map(i => i.id)]), [['', ['z']], ['g2', ['c']], ['g1', ['a', 'b']]].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : 0)))
  assert.equal(g[0].group, '')
})

test('contrôles : texte, nombre, entier, bornes, date, choix', () => {
  assert.equal(check(P({}), ''), 'required')
  assert.equal(check(P({ required: false }), ''), null)
  assert.equal(check(P({ constraints: { min_length: 2, max_length: 4 } }), 'a'), 'length')
  assert.equal(check(P({ constraints: { max_length: 4 } }), 'abcde'), 'length')
  assert.equal(check(P({}), 'x'.repeat(201)), 'length')
  const n = P({ type: 'number', constraints: { min: 0, max: 10, integer: true } })
  for (const [v, e] of [['5', null], ['abc', 'number'], ['1e3', 'number'], ['2.5', 'integer'], ['11', 'range'], ['-1', 'range'], ['12; DROP', 'number']]) assert.equal(check(n, v), e, v)
  const d = P({ type: 'date', constraints: { min: '2000-01-01' } })
  for (const [v, e] of [['2025-01-01', null], ['1999-12-31', 'range'], ['demain', 'date'], ["2025-01-01'; DROP", 'date'], ['2025-13-45', 'date']]) assert.equal(check(d, v), e, v)
  const c = P({ type: 'choice', constraints: { choices: [{ value: 1, label: 'Un' }, { value: 'b', label: 'B' }] } })
  assert.equal(check(c, '1'), null); assert.equal(check(c, 'z'), 'choice')
  assert.equal(check(P({ type: 'vocabulary_value', constraints: { choices: [] } }), 'urn:x'), null)   // liste inconnue : le serveur tranche
})

test('valeurs envoyées : types rendus, facultatifs vides omis', () => {
  const ps = [P({ name: 'n', type: 'number' }), P({ name: 'c', type: 'choice', constraints: { choices: [{ value: 2, label: 'Deux' }] } }),
    P({ name: 'o', type: 'date', required: false }), P({ name: 't' })]
  assert.deepEqual(toPayload(ps, { n: '3.5', c: '2', o: '', t: 'Renault' }), { n: 3.5, c: 2, t: 'Renault' })
  assert.deepEqual(initialValues([P({ name: 'a', default: 'Renault' }), P({ name: 'b', default: null }), P({ name: 'c', type: 'number', default: 3 })]), { a: 'Renault', b: '', c: '3' })
  assert.deepEqual(Object.keys(checkAll(ps, { n: 'x', c: '9', o: '', t: '' })).sort(), ['c', 'n', 't'])
})

test('exécution automatique et endpoint utilisé', () => {
  const q = Q({ auto_run: true, parameters: [P({ name: 'a' })] })
  assert.equal(canAutoRun(q, { a: '' }), false); assert.equal(canAutoRun(q, { a: 'v' }), true)
  const list = { configured: true, queries: [], endpoints: [{ id: 'e1', label: 'E1', kind: 'host' }, { id: 'e2', label: 'E2', kind: 'sparql-http' }], default_endpoint: 'e1' }
  assert.equal(endpointFor(Q({}), null, list), 'e1')
  assert.equal(endpointFor(Q({}), 'e2', list), 'e2')
  assert.equal(endpointFor(Q({}), 'http://169.254.169.254', list), 'e1')    // hors liste : jamais envoyé
  assert.equal(endpointFor(Q({ pinned_endpoint: true, endpoint: 'e1' }), 'e2', list), 'e1')
})

test('écran : rien sans configuration, sélecteur groupé, sélecteur d\'endpoint seulement s\'il y en a plusieurs, champs étiquetés', () => {
  const s = src('screens/queries/Predefined.tsx')
  assert.match(s, /if \(!list \|\| !list\.configured \|\| list\.queries\.length === 0\)/)
  assert.match(s, /<optgroup/)
  assert.match(s, /const many = list\.endpoints\.length > 1/)
  assert.match(s, /\{many && \(/)
  assert.match(s, /htmlFor=\{id\}/)
  assert.match(s, /aria-invalid/)
  assert.match(s, /role="alert"/)
  assert.doesNotMatch(s, /url|secret|auth_ref/i)
  assert.match(src('screens/queries/index.tsx'), /<Predefined nav=\{st\.nav\} pid=\{p\.id\}/)
})

test('i18n : clés qp.* et adm.q.* présentes en fr et en', () => {
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  const keys = Object.keys(fr).filter(k => k.startsWith('qp.') || k.startsWith('adm.q.'))
  assert.ok(keys.length >= 30)
  for (const k of keys) assert.ok(en[k], k)
  const used = [...src('screens/queries/Predefined.tsx').matchAll(/t\('(qp\.[a-z.]+[a-z])'/g)].map(m => m[1])
  for (const k of used) assert.ok(fr[k] && en[k], k)
  for (const e of ['required', 'number', 'integer', 'range', 'length', 'date', 'choice']) assert.ok(fr['qp.err.' + e] && en['qp.err.' + e])
})
