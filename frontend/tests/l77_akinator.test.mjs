// L77 : prototype « Devinette ». Aides pures du fil de réponses, touches, parité i18n fr/en, isolement du prototype (drapeau, autres onglets
// inchangés), accessibilité (cibles tactiles, prefers-reduced-motion), aucun rendu HTML brut des textes venus du serveur.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { change, keyAnswer, MAX_ANSWERS, pop, push, qRef, rewindBefore } from '../src/screens/queries/akinator/logic.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
const A = (v, a = 'yes') => ({ q: { k: 'eq', p: 'urn:p', v }, a })

test('fil des réponses : ajout, retour, modification, retour avant un rang', () => {
  let xs = push(push(push([], A('a')), A('b', 'no')), A('c', 'unknown'))
  assert.equal(xs.length, 3)
  assert.deepEqual(pop(xs).map(x => x.q.v), ['a', 'b'])
  assert.deepEqual(pop([]), [])
  assert.equal(change(xs, 1, 'yes')[1].a, 'yes'); assert.equal(xs[1].a, 'no')   // pas de mutation
  assert.equal(change(xs, 1, 'yes')[2].q.v, 'c')   // les suivantes sont gardées
  assert.equal(change(xs, 9, 'yes'), xs)
  assert.deepEqual(rewindBefore(xs, 1).map(x => x.q.v), ['a'])
  assert.equal(rewindBefore(xs, -1), xs)
})
test('fil des réponses : borné', () => {
  let xs = []; for (let i = 0; i < MAX_ANSWERS + 5; i++) xs = push(xs, A(String(i)))
  assert.equal(xs.length, MAX_ANSWERS)
})
test('touches : o / y oui, n non, ? ou s « je ne sais pas », le reste ignoré', () => {
  assert.equal(keyAnswer('o'), 'yes'); assert.equal(keyAnswer('Y'), 'yes'); assert.equal(keyAnswer('n'), 'no')
  assert.equal(keyAnswer('?'), 'unknown'); assert.equal(keyAnswer('s'), 'unknown')
  for (const k of ['Enter', ' ', 'Tab', 'a', '1']) assert.equal(keyAnswer(k), null)
})
test('qRef ne garde que k, p, v (le texte venu du serveur n\'est jamais renvoyé)', () => {
  assert.deepEqual(qRef({ k: 'rel', p: 'p', v: 'v', text: 'x', yes: 3 }), { k: 'rel', p: 'p', v: 'v' })
})
test('i18n : toutes les clés ak.* et l\'onglet existent en fr et en, avec les mêmes paramètres', () => {
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  const keys = Object.keys(fr).filter(k => k.startsWith('ak.') || k === 'q.mode.akinator')
  assert.ok(keys.length >= 30)
  const params = s => (s.match(/\{\w+\}/g) ?? []).sort().join()
  for (const k of keys) { assert.ok(en[k], 'en manquant : ' + k); assert.equal(params(en[k]), params(fr[k]), k) }
  assert.deepEqual(Object.keys(en).filter(k => k.startsWith('ak.')).sort(), Object.keys(fr).filter(k => k.startsWith('ak.')).sort())
  const used = [...src('screens/queries/akinator/Akinator.tsx').matchAll(/t\('(ak\.[\w.]+)'/g)].map(m => m[1])
  for (const k of used) assert.ok(fr[k], 'clé utilisée mais absente : ' + k)
  for (const a of ['yes', 'no', 'unknown']) assert.ok(fr['ak.' + a])
})
test('isolement : onglet derrière le drapeau serveur, autres onglets et qapi.ts inchangés', () => {
  const idx = src('screens/queries/index.tsx')
  assert.match(idx, /akOn \? \[\['akinator'/); assert.match(idx, /akTab && akOn/)
  const api = src('screens/queries/akinator/api.ts')
  assert.match(api, /\/api\/features\/akinator/)
  assert.match(api, /j\?\.enabled === true/, 'seul { enabled: true } allume')
  assert.match(api, /catch\(\(\) => false\)/, 'erreur (réseau, 401, 404) : onglet absent')
  assert.match(api, /useState\(\(\) => flagValue \?\? false\)/, 'valeur déjà lue reprise au montage : pas d\'onglet qui apparaît après coup')
  assert.doesNotMatch(src('screens/queries/qapi.ts'), /akinator/i)
  assert.match(idx, /\['search', t\('q.mode.search'\)\], \['guided', t\('q.mode.guided'\)\], \['free', t\('q.mode.free'\)\]/)
})
test('accessibilité : boutons de réponse >= 56 px, focus visible, mouvement réduit, texte serveur jamais en HTML brut', () => {
  const css = src('screens/queries/akinator/akinator.css'), tsx = src('screens/queries/akinator/Akinator.tsx')
  assert.match(css, /\.ak-btn \{[^}]*min-height: 56px/); assert.match(css, /\.ak-btn:focus-visible/)
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.ak-btn \{ transition: none/)
  assert.doesNotMatch(tsx, /dangerouslySetInnerHTML|innerHTML/)
  assert.match(tsx, /aria-live="polite"/); assert.match(tsx, /role="group"/); assert.match(tsx, /aria-pressed=\{x\.a === a\}/)
})

test('Krakie est l\'interlocuteur : bulle = texte (aria-live), image décorative, poses selon l\'état, textes fr / en', () => {
  const tsx = src('screens/queries/akinator/Akinator.tsx'), css = src('screens/queries/akinator/akinator.css')
  assert.match(tsx, /className="ak-bubble" aria-live="polite"/)
  assert.doesNotMatch(tsx, /<Krakie[^>]*title=/)   // sans title : le composant pose aria-hidden (image décorative)
  for (const p of ['accueil', 'reflechit', 'loupe', 'trophee', 'inquiete']) assert.match(tsx, new RegExp(`'${p}'`))
  assert.match(css, /\.ak-bubble::before/); assert.match(css, /prefers-reduced-motion: reduce/)
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  for (const k of ['ak.hello', 'ak.thinking', 'ak.found.one', 'ak.none']) { assert.ok(fr[k] && en[k], k); assert.notEqual(fr[k], en[k]) }
  assert.match(fr['ak.hello'], /Krakie/); assert.match(en['ak.hello'], /Krakie/)
})
