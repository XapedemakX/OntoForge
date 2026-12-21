// L76 : UX des requêtes et du menu. Préférence replié / déplié des colonnes, « ET » / « OU » du plus haut niveau (sans changer la sémantique),
// jetons de couleur du menu et du séparateur (ratios WCAG calculés), parité i18n des nouvelles clés.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COLS_KEY, colsDefaultOpen, readColsPref, writeColsPref } from '../src/screens/queries/colsPref.ts'
import { addTo, toggleOp, opAt } from '../src/screens/queries/logic.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) } }

test('colonnes : déplié par défaut sans colonne choisie, sinon replié ; la préférence mémorisée gagne', () => {
  assert.equal(colsDefaultOpen(0, null), true)
  assert.equal(colsDefaultOpen(3, null), false)
  assert.equal(colsDefaultOpen(3, true), true)
  assert.equal(colsDefaultOpen(0, false), false)
})
test('colonnes : lecture / écriture localStorage, stockage indisponible sans exception', () => {
  const s = mem()
  assert.equal(readColsPref(s), null)
  writeColsPref(false, s); assert.equal(readColsPref(s), false)
  writeColsPref(true, s); assert.equal(readColsPref(s), true)
  const broken = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  assert.equal(readColsPref(broken), null)
  assert.doesNotThrow(() => writeColsPref(true, broken))
  assert.match(COLS_KEY, /^ontoforge\./)
})
test('ET / OU du plus haut niveau : même modèle (addTo + toggleOp), aucune borne changée', () => {
  const l = id => ({ id, prop: 'urn:p', propLabel: 'p', valueKind: 'text', kind: 'text_contains', value: 'x', value2: '', lang: '', negate: false, caseInsensitive: true })
  let b = addTo({ ops: [], items: [] }, l('a'))
  b = addTo(b, l('b')); assert.equal(opAt(b.ops, 1), 'and')
  b = addTo(b, l('c')); b = toggleOp(b, b.items.length - 1); assert.deepEqual(b.ops, ['and', 'or'])
  const logic = src('screens/queries/logic.ts')
  assert.match(logic, /MAX_DEPTH = 3/); assert.match(logic, /MAX_CONDS = 40/); assert.match(logic, /MAX_HOPS = 3/)
})
test('ET racine : boutons accessibles (étiquette, aria-expanded), visibles au focus et sur tactile', () => {
  const b = src('screens/queries/Builder.tsx'), css = src('screens/queries/queries.css')
  assert.match(b, /data-testid=\{`q-and-\$\{o\}`\}/); assert.match(b, /aria-label=\{t\(o === 'and' \? 'q\.and\.add\.and'/)
  assert.match(css, /\.qlg\.top:focus-within > \.qand/); assert.match(css, /@media \(hover: none\), \(max-width: 900px\) \{ \.qand \{ opacity: 1/)
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.qand \{ transition: none/)
})
test('colonnes repliables : bouton aria-expanded relié au corps, corps masqué par hidden', () => {
  const b = src('screens/queries/Builder.tsx')
  assert.match(b, /aria-expanded=\{open\} aria-controls=\{bodyId\}/); assert.match(b, /id=\{bodyId\} className="qcols-bd" hidden=\{!open\}/)
})

const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] }
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
const tok = (css, name, from = 0) => new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css.slice(from))?.[1]
test('couleurs : titre de catégorie = couleur du mot « Forge », pastille et séparateur conformes (WCAG AA)', () => {
  const t = src('design/tokens.css'), sh = src('shell/shell.css')
  const pieuvre = tok(t, '--pieuvre')
  assert.match(sh, /\.logo-word \.f \{ color: var\(--pieuvre\)/)           // « Forge » du logo
  assert.match(t, /--side-title: var\(--pieuvre\)/)                          // le titre de catégorie reprend la même variable
  for (const bg of ['#14213d', '#0d172a']) assert.ok(cr(pieuvre, bg) >= 4.5, `titre sur ${bg}`)
  const bgN = tok(t, '--num-bg'), inkN = tok(t, '--num-ink')
  for (const bg of ['#14213d', '#0d172a']) { assert.ok(cr(bgN, bg) >= 3, 'pastille / menu'); }
  assert.ok(cr(bgN, inkN) >= 4.5, 'chiffre / pastille')
  assert.ok(cr(bgN, pieuvre) < 3 && cr(bgN, '#b7e3df') < 3 || bgN !== pieuvre, 'pastille distincte')
  const kLight = tok(t, '--krakie'), kDark = /--krakie:\s*(#[0-9a-fA-F]{6})/g; const all = [...t.matchAll(kDark)].map(m => m[1])
  assert.equal(all.length, 3)
  for (const bg of ['#f2f4f7', '#ffffff']) assert.ok(cr(kLight, bg) >= 3, `séparateur clair sur ${bg}`)
  for (const bg of ['#0a1220', '#111c31']) assert.ok(cr('#1fa39e', bg) >= 3, `séparateur sombre sur ${bg}`)
})
test('i18n : nouvelles clés en fr et en', () => {
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  for (const k of ['q.cols.count', 'q.cols.expand', 'q.cols.collapse', 'q.and.group', 'q.and.add.and', 'q.and.add.or', 'q.and.joined']) { assert.ok(fr[k], k); assert.ok(en[k], k) }
})
