// L65 : autocomplétion de vocabulaire, préférences « résultats en direct » et délai, câblage des écrans.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  fold, currentWord, rank, applySuggestion, moveActive, clampDelay, loadLivePrefs, saveLivePrefs, loadAssistVocab, saveAssistVocab,
  DELAY_MIN, DELAY_MAX, DELAY_STEP, DELAY_DEFAULT,
} from '../src/lib/vocabComplete.ts'

const ITEMS = [
  { kind: 'class', iri: 'urn:Book', label: 'Livre', terms: ['Livre', 'Book'] },
  { kind: 'class', iri: 'urn:Work', label: 'Œuvre', terms: ['Œuvre', 'Work'] },
  { kind: 'attribute', iri: 'urn:pages', label: 'nombre de pages', terms: ['nombre de pages', 'pages'] },
  { kind: 'relation', iri: 'urn:by', label: 'écrit par', terms: ['écrit par', 'written by'] },
  { kind: 'value', iri: 'urn:Novel', label: 'Roman', terms: ['Roman'] },
  { kind: 'term', iri: null, label: 'Lecteur', terms: ['Lecteur', 'Liseur'] },
]
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m } }

test('repli des accents et ligatures, comme le serveur', () => {
  assert.equal(fold('Œuvre'), 'oeuvre')
  assert.equal(fold('Écrit PAR'), 'ecrit par')
  assert.equal(fold('Größe'), 'grosse')
})

test('mot sous le curseur', () => {
  assert.deepEqual(currentWord('les liv', 7), { start: 4, end: 7, word: 'liv' })
  assert.deepEqual(currentWord('les livres de', 6), { start: 4, end: 10, word: 'li' })
  assert.equal(currentWord('abc ', 4).word, '')
})

test('classement : début de terme, puis mot interne ; accents ignorés ; libellés multilingues', () => {
  assert.deepEqual(rank(ITEMS, 'li').map(s => s.item.label), ['Livre', 'Lecteur'])  // « Liseur », synonyme du glossaire
  assert.equal(rank(ITEMS, 'oeu')[0].item.label, 'Œuvre')
  assert.equal(rank(ITEMS, 'ecr')[0].item.label, 'écrit par')
  assert.equal(rank(ITEMS, 'book')[0].match, 'Book')
  assert.equal(rank(ITEMS, 'pag')[0].item.kind, 'attribute')   // « pages » : mot interne et terme
  assert.deepEqual(rank(ITEMS, 'l'), [])                       // 2 caractères au moins
  assert.equal(rank(ITEMS, 'o', 8, 1).length > 0, true)
  assert.equal(rank(ITEMS, 'r', 1, 1).length, 1)               // plafond
})

test('insertion du libellé à la place du mot en cours', () => {
  assert.deepEqual(applySuggestion('les liv', 7, 'Livre'), { text: 'les Livre ', caret: 10 })
  assert.deepEqual(applySuggestion('les liv de', 6, 'Livre'), { text: 'les Livre de', caret: 10 })
})

test('clavier : flèches circulaires, Début, Fin', () => {
  assert.equal(moveActive(-1, 3, 'ArrowDown'), 0)
  assert.equal(moveActive(2, 3, 'ArrowDown'), 0)
  assert.equal(moveActive(-1, 3, 'ArrowUp'), 2)
  assert.equal(moveActive(1, 3, 'Home'), 0)
  assert.equal(moveActive(0, 3, 'End'), 2)
  assert.equal(moveActive(0, 0, 'ArrowDown'), -1)
})

test('délai borné de 100 à 1500 ms, pas de 50, 300 par défaut', () => {
  assert.deepEqual([DELAY_MIN, DELAY_MAX, DELAY_STEP, DELAY_DEFAULT], [100, 1500, 50, 300])
  assert.equal(clampDelay(0), 100)
  assert.equal(clampDelay(99999), 1500)
  assert.equal(clampDelay(333), 350)
  assert.equal(clampDelay('420'), 400)
  assert.equal(clampDelay('abc'), 300)
  assert.equal(clampDelay(NaN), 300)
})

test('résultats en direct : désactivés par défaut, préférences locales bornées', () => {
  const s = mem()
  assert.deepEqual(loadLivePrefs(s), { live: false, delay: 300 })
  saveLivePrefs({ live: true, delay: 5000 }, s)
  assert.deepEqual(loadLivePrefs(s), { live: true, delay: 1500 })
  s.setItem('ontoforge.search.live', '{pas du json')
  assert.deepEqual(loadLivePrefs(s), { live: false, delay: 300 })
  s.setItem('ontoforge.search.live', JSON.stringify({ live: 'yes', delay: 20 }))
  assert.deepEqual(loadLivePrefs(s), { live: false, delay: 100 })
})

test('suggestions dans la saisie de l\'assistant : désactivées par défaut, réglage retenu', () => {
  const s = mem()
  assert.equal(loadAssistVocab(s), false)
  saveAssistVocab(true, s)
  assert.equal(loadAssistVocab(s), true)
  saveAssistVocab(false, s)
  assert.equal(loadAssistVocab(s), false)
})

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')

test('barre de recherche : case et curseur dans la page, curseur grisé hors direct, anti-rebond et annulation', () => {
  const s = src('screens/queries/SearchBar.tsx')
  assert.match(s, /type="checkbox" checked=\{prefs\.live\}/)
  assert.match(s, /type="range" min=\{DELAY_MIN\} max=\{DELAY_MAX\} step=\{DELAY_STEP\}/)
  assert.match(s, /disabled=\{!prefs\.live\}/)
  assert.match(s, /aria-valuetext=/)
  assert.match(s, /window\.setTimeout\([^]*prefs\.delay\)/)
  assert.match(s, /ctl\.current\?\.abort\(\)/)
  // le bouton « Aller à la recherche guidée » reprend la phrase analysée, sans appel à l'assistant
  assert.equal((s.match(/qapi\.nl\(/g) ?? []).length, 0)
  assert.match(s, /t\('qs\.goGuided'\)/)
})

test('saisie de l\'assistant : vocabulaire avec glossaire, aucun appel avant l\'envoi, pas de questions types ajoutées', () => {
  const s = src('assistant-global/AssistantDock.tsx')
  assert.match(s, /useVocab\(p\?\.id, lang, p\?\.updated_at, true, vocabOn\)/)
  assert.match(s, /if \(vocabOn && combo\.onKeyDown\(e\)\) return/)
  const c = src('lib/VocabCombo.tsx')
  assert.doesNotMatch(c, /aapi|runChat|fetch\(|request\(/)   // la liste est calculée localement
})

test('i18n : clés L65 présentes en fr et en', () => {
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  const keys = Object.keys(fr).filter(k => /^(qs|vc)\./.test(k) || k === 'ag.vocab')
  assert.ok(keys.length >= 30)
  for (const k of keys) assert.ok(en[k], k)
})
