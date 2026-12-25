// Sécurité du cœur : aucune évaluation dynamique, aucun accès réseau, aucune dépendance d'exécution ; bornes (texte, jetons,
// profondeur, nombre de nœuds, valeurs, taille du vocabulaire) ; temps borné de l'analyse sur des phrases pathologiques, y compris
// avec un vocabulaire de 4 000 classes ; échappement des littéraux et validation des IRI.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { GuidedError, QgiError, Terms, Vocabulary, parse, toSparql, validateTree } from '../dist/index.js'
import { CORE, readJson, vocab } from './helpers.js'

const dist = (f: string) => readFileSync(join(CORE, 'dist', f), 'utf8')
const jsFiles = () => readdirSync(join(CORE, 'dist'), { recursive: true }).map(String).filter((f) => f.endsWith('.js'))

describe('code livré', () => {
  test('aucune évaluation dynamique ni accès réseau ; RegExp dynamique seulement pour les motifs des schémas embarqués', () => {
    for (const f of jsFiles()) {
      const s = dist(f)
      assert.doesNotMatch(s, /\beval\s*\(|new\s+Function\s*\(|\bFunction\s*\(/, f)
      assert.doesNotMatch(s, /XMLHttpRequest|WebSocket|\brequire\s*\(|\bimport\s*\(/, f)
      // réseau : seulement l'exécuteur SPARQL (fetch injectable) ; système de fichiers : seulement @qgi/core/node
      // direct.js transmet l'option `fetch` de l'hôte à l'exécuteur, sans jamais l'appeler ni lire celle de la page
      if (f === 'direct.js') assert.doesNotMatch(s, /\bfetch\s*\(|globalThis/, f)
      else if (f !== 'executor.js') assert.doesNotMatch(s, /\bfetch\b/, f)
      if (f !== 'node.js') assert.doesNotMatch(s, /node:/, f)
      assert.doesNotMatch(s, /(?<!this\.)\bdocument\.|\bwindow\.|localStorage/, f)
      if (f !== 'schema.js') assert.doesNotMatch(s, /new\s+RegExp\s*\(/, f)
    }
  })
  test('le point d’entrée principal n’importe ni Node ni le validateur de schémas', () => {
    const idx = dist('index.js')
    assert.doesNotMatch(idx, /node\.js|schema\.js/)
  })
  test('aucune dépendance d’exécution', () => {
    const pkg = JSON.parse(readFileSync(join(CORE, 'package.json'), 'utf8'))
    assert.equal(pkg.dependencies, undefined)
    assert.equal(pkg.type, 'module')
    assert.ok(pkg.exports['.'].import && pkg.exports['.'].types && pkg.exports['./schema'].import)
  })
})

describe('bornes de l’analyse', () => {
  test('texte tronqué à 300 points de code, 40 jetons au plus', () => {
    const a = parse('vehicles a b '.repeat(2000), vocab)
    assert.ok(a.tokens.length <= 40)
    assert.ok(a.tokens.every((t) => t.end <= 300))
    assert.ok(a.notes.some((n) => n.code === 'sentence_truncated'))
    const b = parse('😀'.repeat(400) + ' vehicles', vocab)
    assert.equal(b.tokens.length, 0, 'au-delà de 300 points de code, rien n’est lu')
  })
  test('positions UTF-16 distinctes des points de code au-delà du plan de base', () => {
    const a = parse('😀 vehicles 𝔸 "Ren"', vocab)
    const v = a.tokens.find((t) => t.text === 'vehicles')
    assert.ok(v)
    assert.equal(v.start, 2)
    assert.equal(v.start_utf16, 3)
    assert.equal(v.end_utf16 - v.start_utf16, 8)
  })
})

function bigVocabulary(n: number) {
  const words = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliett', 'kilo', 'lima']
  const ns = 'urn:qgi:test:'
  const classes = Array.from({ length: n }, (_, i) => ({
    iri: `${ns}C${i}`, labels: { fr: `${words[i % 12]} ${words[(i * 7) % 12]} ${i}`, en: `${words[(i * 5) % 12]}${i}` },
    parents: i ? [`${ns}C${Math.floor(i / 2)}`] : [],
  }))
  const relations = Array.from({ length: Math.min(n, 4000) }, (_, i) => ({
    iri: `${ns}r${i}`, labels: { fr: `lie ${words[i % 12]} ${i}` }, domain: [`${ns}C${i}`], range: [`${ns}C${(i + 1) % n}`],
  }))
  const navigation = Object.fromEntries(classes.map((c, i) => [c.iri, {
    outgoing: [{ property: `${ns}r${i}`, inverse: false, targets: [`${ns}C${(i + 1) % n}`], targets_restricted: true }],
    incoming: [], attributes: [],
  }]))
  return new Vocabulary({ contract_version: '0.2.0', source: { name: 'synthétique' }, languages: ['fr', 'en'], prefixes: { t: ns },
    classes, relations, attributes: [], values: [], navigation })
}

describe('temps borné (phrases pathologiques)', () => {
  const big = bigVocabulary(4000)
  const PATHOLOGICAL = [
    'a'.repeat(300), '"'.repeat(300), '«'.repeat(299) + '»', '« '.repeat(150), '"'.repeat(150) + 'x'.repeat(150),
    Array.from({ length: 60 }, (_, i) => 'vehicule'.slice(0, 4 + (i % 4)) + 'zq'[i % 2]).join(' '),
    Array.from({ length: 60 }, (_, i) => String(i)).join(' entre '), 'plus de '.repeat(40), ', '.repeat(150), 'ou '.repeat(100),
    'alpha bravo charlie delta echo foxtrot golf hotel india juliett kilo lima '.repeat(5),
    'alpah brvao chralie detla ehco foxtort glof hoetl indai julitet klio lmia '.repeat(5),
    '\\u'.repeat(150), 'é́'.repeat(150), '😀'.repeat(300), 'ﷺ '.repeat(100),
  ]
  for (const [name, v, budget] of [['automaint', vocab, 500], ['4 000 classes', big, 3000]] as const) {
    test(`${name} : chaque phrase en moins de ${budget} ms`, () => {
      parse('warm up', v)
      let worst = 0
      for (const s of PATHOLOGICAL) {
        const t0 = performance.now()
        parse(s, v)
        worst = Math.max(worst, performance.now() - t0)
      }
      assert.ok(worst < budget, `pire cas ${worst.toFixed(0)} ms`)
    })
  }
})

describe('bornes de l’arbre et du vocabulaire', () => {
  const root = { root: { var: 'x', class_iri: 'urn:x:C' } }
  test('profondeur, nombre de nœuds, valeurs, limite', () => {
    let c: any = { type: 'group', items: [{ type: 'filter', filter: { var: '_', kind: 'equals', value: 'a' } }] }
    for (let k = 0; k < 3; k++) c = { type: 'group', items: [c] }
    assert.throws(() => validateTree({ ...root, logic: { x: c } }), /Imbrication trop profonde/)
    const many = { type: 'group', items: Array.from({ length: 41 }, () => ({ type: 'filter', filter: { var: '_', kind: 'equals', value: 'a' } })) }
    assert.throws(() => validateTree({ ...root, logic: { x: many } }), /Trop de critères/)
    const long = { type: 'group', items: [{ type: 'filter', filter: { var: '_', kind: 'equals', value: 'a'.repeat(201) } }] }
    assert.throws(() => validateTree({ ...root, logic: { x: long } }), /Valeur trop longue/)
    assert.throws(() => validateTree({ ...root, limit: 10001 }), /limit/)
    assert.throws(() => validateTree({ ...root, offset: -1 }), /offset/)
  })
  test('imbrication extrême : erreur, pas de débordement de pile', () => {
    let c: any = { type: 'group', items: [] }
    for (let k = 0; k < 100_000; k++) c = { type: 'group', items: [c] }
    assert.throws(() => toSparql({ ...root, logic: { x: c } }), GuidedError)
  })
  test('vocabulaire : nombre d’entrées et taille bornés', () => {
    const classes = Array.from({ length: 4001 }, (_, i) => ({ iri: `urn:c${i}`, labels: {} }))
    assert.throws(() => new Vocabulary({ classes }), (e: any) => e instanceof QgiError && e.code === 'too-large')
    assert.throws(() => Vocabulary.fromJSON('{}'.padEnd(100, ' '), 'fr', { maxBytes: 10 }), /octets/)
    assert.throws(() => new Vocabulary({ classes: [{ labels: {} }] }), (e: any) => e.code === 'invalid-vocabulary')
  })
})

describe('échappement et IRI', () => {
  test('littéraux : guillemets, antislash, retours à la ligne, caractères de contrôle', () => {
    assert.equal(Terms.string('a"b\\c\nd\re\tf\x00g\x1f'), '"a\\"b\\\\c\\nd\\re\\tf\\u0000g\\u001f"')
  })
  test('IRI dangereuses refusées, y compris un « \\n » final (fin de chaîne stricte)', () => {
    for (const iri of ['http://a> } DROP ALL', 'urn:a b', 'urn:x\n', 'urn:"x"', 'urn:{x}', 'urn:a\\u0020']) {
      assert.throws(() => toSparql({ root: { var: 'x', class_iri: iri } }), GuidedError, JSON.stringify(iri))
    }
    assert.throws(() => toSparql({ root: { var: 'x\n' } }), /Nom de variable invalide/)
  })
  test('valeur saisie jamais recopiée telle quelle dans un motif', () => {
    const a = parse('model made by a.*(b|c)', vocab)
    assert.ok(a.sparql)
    assert.doesNotMatch(a.sparql, /\.\*\(b\|c\)/)
  })
  test('fixtures : aucune IRI hors exemple', () => {
    const v = readJson('fixtures/vocabulary.automaint.json')
    assert.ok(v.classes.every((c: any) => c.iri.startsWith('https://w3id.org/ontoforge/automaint#')))
  })
})
