// L67 : tolérance de l'autocomplétion, « essayez : », autocomplétion SPARQL, point d'entrée unique et source locale par défaut.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rank, osa, tolerance, tryInstead, replaceWord } from '../src/lib/vocabComplete.ts'
import { sparqlVocab } from '../src/lib/sparqlComplete.ts'

const I = [
  { kind: 'class', iri: 'urn:x#Vehicle', label: 'Véhicule', terms: ['Vehicle', 'Véhicule'] },
  { kind: 'class', iri: 'urn:x#Engine', label: 'Moteur', terms: ['Engine', 'Moteur'] },
  { kind: 'class', iri: 'urn:x#FuelType', label: 'Carburant', terms: ['Fuel type', 'Carburant'] },
  { kind: 'relation', iri: 'urn:x#usesFuel', label: 'utilise le carburant', terms: ['uses fuel', 'utilise le carburant'] },
  { kind: 'value', iri: 'urn:x#Diesel', label: 'Diesel', terms: ['Diesel'] },
]
const labels = (w, ...a) => rank(I, w, ...a).map(s => s.item.label)

test('dès une lettre, sur le mot en cours', () => {
  assert.deepEqual(labels('v'), ['Véhicule'])
  assert.deepEqual(labels('fu'), ['Carburant', 'utilise le carburant'])
})
test('pluriels, fautes de frappe, accents, toutes langues', () => {
  assert.equal(labels('vehicules')[0], 'Véhicule')   // pluriel français sur un terme anglais
  assert.equal(labels('vehicule')[0], 'Véhicule')
  assert.equal(labels('vehc')[0], 'Véhicule')        // début de mot avec une faute
  assert.equal(labels('vehicels')[0], 'Véhicule')    // lettres inversées
  assert.equal(labels('engin')[0], 'Moteur')
  assert.equal(labels('MOTEUR')[0], 'Moteur')
  assert.deepEqual(labels('zzz'), [])
})
test('mots vides fr/en : pas de proposition', () => {
  for (const w of ['les', 'je', 'for', 'with', 'the', 'looking', 'cherche']) assert.deepEqual(labels(w), [], w)
})
test('distance d\'édition et tolérance', () => {
  assert.equal(osa('vehicel', 'vehicle'), 1)
  assert.equal(osa('abc', 'abcdef', 2), 3)
  assert.deepEqual(['car', 'fuel', 'vehicule'].map(tolerance), [0, 1, 2])
})
test('« essayez : » propose des voisins, sinon des classes ; remplacement d\'un mot entier', () => {
  assert.equal(tryInstead(I, ['vehicul'])[0].item.label, 'Véhicule')
  const none = tryInstead(I, ['qqqq'])
  assert.ok(none.length > 0 && none.every(x => x.item.kind === 'class' && x.word === null))
  assert.equal(replaceWord('les vehicul diesel', 'vehicul', 'Véhicule'), 'les Véhicule diesel')
  assert.equal(replaceWord('vehiculaire vehicul', 'vehicul', 'Véhicule'), 'vehiculaire Véhicule')
  assert.equal(replaceWord('abc', 'zz', 'Moteur'), 'abc Moteur')
})
test('SPARQL libre : noms préfixés, PREFIX, mots-clés', () => {
  const o = sparqlVocab(I, { ex: 'urn:x#' }, 'urn:x')
  const l = o.map(x => x.label)
  assert.ok(l.includes('ex:Vehicle') && l.includes('ex:usesFuel') && l.includes('PREFIX ex: <urn:x#>') && l.includes('SELECT'))
  assert.ok(!l.includes('ex:Diesel'))   // valeurs : pas de nom préfixé proposé
  assert.equal(o.find(x => x.label === 'ex:Vehicle').type, 'class')
  assert.ok(sparqlVocab(I, {}, 'urn:x').some(x => x.label === ':Vehicle'))
})

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')
test('écran : recherche libre par défaut, triplestore local par défaut, plus de classe CSS partagée', () => {
  const s = src('screens/queries/index.tsx')
  const st = src('screens/queries/Studio.tsx')   // L99 : corps de l'écran, commun avec le composant QGI
  assert.match(s, /useMemo<StudioMode\[\]>\(\(\) => \['search', 'guided', 'free'/)
  assert.match(st, /: 'search'\)\)/)
  assert.match(s, /const fallbackLocal = !local && !using && !savedActive/)
  assert.match(st, /\{mode === 'search' && <SearchBar/)
  const b = src('screens/queries/SearchBar.tsx')
  assert.match(b, /className="qfind"/)
  assert.doesNotMatch(src('screens/queries/queries.css'), /\.qsearch \{ display: flex; flex-direction: column/)
  assert.match(b, /data-testid="qs-kept"/)   // résultats précédents conservés, indiqués
  assert.match(b, /data-testid="qs-nodata"/) // triplestore local vide : message et démo
  assert.match(src('screens/queries/Builder.tsx'), /data-testid="q-root-tosearch"/)
  assert.match(src('CodeEditor.tsx'), /autocompletion\(\{ override: \[source\]/)
})
test('i18n : clés L67 en fr et en', () => {
  const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
  for (const k of ['q.mode.search', 'q.root.tosearch', 'qs.source', 'qs.nomatch', 'qs.try', 'qs.nodata', 'qs.kept.nomatch', 'qs.kept.empty', 'qs.total']) {
    assert.ok(fr[k] && en[k], k)
  }
})
