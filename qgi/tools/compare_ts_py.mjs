// QGI (L72) : comparaison du cœur TypeScript (qgi/packages/core/dist) et de la référence Python (qgi/tools/py_ref.py) sur des
// entrées générées : phrases perturbées (fautes, accents, émojis, séparateurs, ligatures, chiffres non ASCII, espaces Unicode,
// guillemets, phrases trop longues), arbres modifiés, liaisons de requêtes prédéfinies, contrôles de chargement, prédicats Unicode.
// Déterministe (graine). La référence fait foi : tout écart est listé.
//
// Usage (depuis qgi/, après `npm run build`) :
//   node tools/compare_ts_py.mjs [--n 600] [--seed 72] [--unicode] [--json]
// Code de sortie 1 s'il y a un écart non attendu. Python : variable QGI_PYTHON, sinon python3 (backend d'OntoForge installé).
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const QGI = join(dirname(fileURLToPath(import.meta.url)), '..')
const core = await import(pathToFileURL(join(QGI, 'packages/core/dist/index.js')).href)
const read = (p) => JSON.parse(readFileSync(join(QGI, p), 'utf8'))

// ------------------------------------------------------------------------------------------ référence Python

/** Processus Python de référence ; `call(req)` renvoie la réponse JSON. null si Python ou le backend manquent. */
export async function startPython() {
  const py = process.env.QGI_PYTHON || 'python3'
  let proc
  try {
    proc = spawn(py, [join(QGI, 'tools/py_ref.py')], { stdio: ['pipe', 'pipe', 'pipe'] })
  } catch {
    return null
  }
  const waiting = []
  let dead = false
  let stderr = ''
  proc.stderr.on('data', (d) => { stderr += d })
  proc.on('error', () => { dead = true; while (waiting.length) waiting.shift()(null) })
  proc.on('exit', () => { dead = true; while (waiting.length) waiting.shift()(null) })
  createInterface({ input: proc.stdout }).on('line', (line) => { const w = waiting.shift(); if (w) w(JSON.parse(line)) })
  const call = (req) => new Promise((resolve) => {
    if (dead) return resolve(null)
    waiting.push(resolve)
    proc.stdin.write(JSON.stringify(req) + '\n')
  })
  const pong = await call({ op: 'ping' })
  if (!pong || !pong.ok) {
    proc.kill()
    return null
  }
  return { call, stop: () => { proc.stdin.end(); proc.kill() }, stderr: () => stderr }
}

// ------------------------------------------------------------------------------------------ générateur

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const EMOJI = ['😀', '🚗', '👍🏽', '👨‍👩‍👧', '🇫🇷', '❤️', '🔧', '𝔸', '𐐷']
const SEPS = [', ', ' / ', ' ; ', ' | ', ' ou ', ' or ', ' et ', ' and ', ',', '/']
const SPACES = [' ', '\t', ' ', '　', '\x1c', '​', '  ']
const EXTRA = ['plus de', 'au moins', 'entre', 'et', '>=', '<', '=', 'sans', 'without', 'avant', 'after', 'en', '2021', '1,5', '٣٠٠',
  '１２', '"Renault"', '« Toyota »', '"', '«', '\\u0041', 'œuvre', 'Straße', 'ﬁat', '日本', 'Ελλάδα', 'Citroën', 'CITROËN', 'é',
  'mes', 'mon', 'qqq', 'x'.repeat(40), '.*', '(a|b)', '}', '#', '?', "l'", 'n\'a', '-', '_', '½', 'Ⅻ', '²']
const ACCENT = { a: 'àâä', e: 'éèêë', i: 'îï', o: 'ôö', u: 'ùûü', c: 'ç', n: 'ñ', y: 'ÿ' }

function perturb(r, base) {
  const pick = (xs) => xs[Math.floor(r() * xs.length)]
  let s = Array.from(base)
  const ops = 1 + Math.floor(r() * 4)
  for (let k = 0; k < ops; k++) {
    const op = Math.floor(r() * 14)
    const i = Math.floor(r() * (s.length + 1))
    if (op === 0 && s.length > 2) { const j = Math.min(i, s.length - 2); [s[j], s[j + 1]] = [s[j + 1], s[j]] } // transposition
    else if (op === 1 && s.length) s.splice(Math.min(i, s.length - 1), 1)                                       // suppression
    else if (op === 2 && s.length) s.splice(i, 0, s[Math.min(i, s.length - 1)])                                // doublement
    else if (op === 3) { const j = Math.min(i, s.length - 1); const ch = (s[j] || '').toLowerCase(); if (ACCENT[ch]) s[j] = pick(Array.from(ACCENT[ch])) }
    else if (op === 4) s = Array.from(s.join('').normalize('NFD').replace(/[̀-ͯ]/g, ''))             // sans accents
    else if (op === 5) s.splice(i, 0, ' ', pick(EMOJI), ' ')
    else if (op === 6) s = Array.from(s.join('').replace(/ (or|ou|,|and|et) /, pick(SEPS)))
    else if (op === 7) s = Array.from(r() < 0.5 ? s.join('').toUpperCase() : s.join('').normalize('NFD'))
    else if (op === 8) s = Array.from(s.join('').replace(/oe/g, 'œ').replace(/ae/g, 'æ').replace(/ss/g, 'ß').replace(/fi/g, 'ﬁ'))
    else if (op === 9) s.splice(i, 0, ' ', ...Array.from(pick(EXTRA)), ' ')
    else if (op === 10) s = Array.from(s.join('').replace(/ /g, () => (r() < 0.3 ? pick(SPACES) : ' ')))
    else if (op === 11) s.splice(i, 0, String.fromCodePoint(Math.floor(r() * 0x2fff) + 0x20))
    else if (op === 12) s = Array.from((s.join('') + ' ').repeat(2 + Math.floor(r() * 8)))                    // trop long
    else if (op === 13) s.splice(i, 0, pick(['"', '«', '»', "'", '\\']))
  }
  return s.join('')
}

export function sentences(n, seed) {
  const r = rng(seed)
  const base = read('fixtures/free-sentences.automaint.json').cases.map((c) => [c.text, c.lang])
  const out = []
  for (let k = 0; k < n; k++) {
    const [t, lang] = base[Math.floor(r() * base.length)]
    out.push([perturb(r, t), r() < 0.5 ? lang : lang === 'en' ? 'fr' : 'en'])
  }
  return out
}

/** L75 : phrases perturbées des cas d'individus, avec leurs ensembles chargés et leurs choix (l'ensemble `Brand` réel compris). */
export function individualSentences(n, seed) {
  const r = rng(seed)
  const base = read('fixtures/individuals.automaint.json').cases
  const out = []
  for (let k = 0; k < n; k++) {
    const c = base[Math.floor(r() * base.length)]
    out.push([r() < 0.4 ? c.text : perturb(r, c.text), c.lang, c.individuals, c.picks])
  }
  return out
}

/** L96 : négations (place, langue, valeurs connues ou non, critères de nombre), mot classe / individu, libellés entiers. */
export function negationSentences(n, seed) {
  const r = rng(seed)
  const pick = (xs) => xs[Math.floor(r() * xs.length)]
  const items = ['renault', 'toyota', 'engine'].map((k) => ({ iri: `https://w3id.org/ontoforge/automaint#brand_${k}`, labels: { en: k[0].toUpperCase() + k.slice(1) } }))
  const set = (complete) => ({ 'https://w3id.org/ontoforge/automaint#Brand': { items, total: complete ? 3 : 25000, complete } })
  const NEGS = ['not', 'without', 'sans', 'pas', 'non', 'which is not', 'qui ne sont pas', "qui n'ont pas de", 'not the', '']
  const SUBJ = ['Model', 'Vehicle', 'vehicle without vehicle model', 'modèles', 'Part', 'Repair order', 'Brand', 'customer', '']
  const PRED = ['made by', 'brand', 'marque', 'fabriqués par', 'part of', 'has engine', 'assigned to', 'mileage', 'vehicle model', 'mileage value more than', 'registration number']
  const VAL = ['renault', 'renault or toyota', 'renault or zorglub', 'zorglub or blurp', 'engine', 'renault or engine', '"renault"', '= "AB 1"', '1000', 'vehicle', 'brand', 'engine works', '']
  const out = []
  for (let k = 0; k < n; k++) {
    let t = [pick(SUBJ), pick(NEGS), pick(PRED), r() < 0.2 ? pick(NEGS) : '', pick(VAL), r() < 0.25 ? `${pick(NEGS)} ${pick(PRED)} ${pick(VAL)}` : ''].filter(Boolean).join(' ')
    if (r() < 0.15) t = perturb(r, t)
    out.push([t, r() < 0.5 ? 'en' : 'fr', r() < 0.15 ? undefined : set(r() < 0.8), undefined])
  }
  return out
}

// ------------------------------------------------------------------------------------------ comparaisons

const canon = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? Number(v)
  : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v))

function tsParse(vocab, text, lang, individuals, picks) {
  try {
    const v = individuals && Object.keys(individuals).length ? vocab.withIndividuals(individuals) : vocab
    const a = core.parse(text, v, { lang, picks: picks || undefined })
    return { tokens: a.tokens, unmatched: a.unmatched, notes: a.notes, widened: a.widened, tree: a.tree, tree_logic: a.tree_logic, sparql: a.sparql,
      individual_requests: a.individual_requests, individual_choices: a.individual_choices }
  } catch (e) {
    return { throw: e.code || e.name }
  }
}

let UNIDATA = null
async function unidata(py) {
  if (UNIDATA === null) UNIDATA = (await py.call({ op: 'unicode_version' })).version
  return UNIDATA
}

function firstDiff(a, b) {
  for (const k of Object.keys(b)) if (canon(a[k]) !== canon(b[k])) return k
  return null
}

/** Compare l'analyse de `items` ([texte, langue]) ; renvoie la liste des écarts. */
export async function compareSentences(py, items, vocab) {
  const diffs = []
  for (const [text, lang, individuals, picks] of items) {
    const p = await py.call({ op: 'parse', text, lang, individuals, picks })
    const t = tsParse(vocab, text, lang, individuals, picks)
    if (p && p.fatal) {
      if (!t.throw) diffs.push({ kind: 'parse', text, lang, field: 'python-crash', py: p.fatal })
      continue
    }
    const k = t.throw ? 'ts-throw' : firstDiff(t, p)
    if (!k) continue
    // écart connu : caractère attribué par Unicode après la version de Python (Node suit une version plus récente)
    const un = await py.call({ op: 'unassigned', text })
    diffs.push({ kind: 'parse', text, lang, field: k, ts: t[k] ?? t.throw, py: p[k],
      expected: un.cps.length ? 'version Unicode (Python ' + (await unidata(py)) + ', Node ' + process.versions.unicode + ')' : undefined })
  }
  return diffs
}

function mutateTree(r, tree) {
  const t = JSON.parse(JSON.stringify(tree))
  const pick = (xs) => xs[Math.floor(r() * xs.length)]
  const vals = ['Ren"ault', 'a\nb', 'é', '', '  ', 'x'.repeat(201), 12, 1.5, -0, 1e21, true, null, '2025-02-29', '2024-02-29', '9999-12-31',
    '2025', '1_000', '٣٠', '12,5', 'nan', '1e400', '<urn:x>', 'http://ex.org/a b', '\x00']
  const visit = (o) => {
    if (Array.isArray(o)) { o.forEach(visit); return }
    if (!o || typeof o !== 'object') return
    for (const k of Object.keys(o)) {
      if (['value', 'value2'].includes(k) && r() < 0.5) o[k] = pick(vals)
      else if (k === 'negate' && r() < 0.3) o[k] = !o[k]
      else if (k === 'fold' && r() < 0.3) o[k] = !o[k]
      else if (k === 'kind' && r() < 0.15) o[k] = pick(['text_contains', 'equals', 'regex', 'lang', 'number_range', 'date_range', 'in_values'])
      else if (k === 'datatype' && r() < 0.1) o[k] = pick([null, 'http://www.w3.org/2001/XMLSchema#date', 'urn:bad', 'http://www.w3.org/2001/XMLSchema#gYear'])
      else visit(o[k])
    }
  }
  visit(t)
  if (r() < 0.1) t.limit = pick([0, 1, 10000, 10001, null])
  if (r() < 0.1) t.offset = pick([0, 5, -1, null])
  if (r() < 0.1) t.distinct = false
  if (r() < 0.1) t.subclasses = true
  if (r() < 0.1) t.label_lang = pick(['fr', 'en-GB', null])
  if (r() < 0.1) t.select = [{ var: t.root.var, label: true }]
  return t
}

export async function compareTrees(py, n, seed, vocab) {
  const r = rng(seed)
  const trees = [...read('fixtures/guided-trees.automaint.json').cases.map((c) => c.tree),
    ...read('fixtures/free-sentences.automaint.json').cases.flatMap((c) => [c.tree, c.tree_logic]).filter(Boolean)]
  const diffs = []
  for (let k = 0; k < n; k++) {
    const tree = mutateTree(r, trees[Math.floor(r() * trees.length)])
    const p = await py.call({ op: 'sparql', tree })
    let t
    try { t = { sparql: core.toSparql(tree, vocab, vocab.prefixes) } } catch (e) { t = { error: e.message, guided: e.name === 'GuidedError' } }
    // la référence rend une erreur de validation pydantic (texte non reproductible) : comparer seulement « erreur des deux côtés »
    const same = p.sparql !== undefined ? t.sparql === p.sparql : t.error !== undefined && (!p.guided || t.error === p.error)
    if (!same) diffs.push({ kind: 'tree', tree, ts: t, py: p })
  }
  return diffs
}

const AM = 'https://w3id.org/ontoforge/automaint#'
export async function compareBind(py, vocab) {
  const ex = read('contracts/examples/predefined-queries.example.json')
  const sparqlEntry = { id: 's', labels: { fr: 'S' }, sparql: 'SELECT ?x WHERE { ?x ?p ?v . FILTER(STR(?v) = ?t) }',
    parameters: [{ name: 't', type: 'text', labels: { fr: 'T' } }] }
  const numEntry = { id: 'n', labels: { fr: 'N' }, sparql: 'SELECT ?x WHERE { ?x ?p ?n FILTER(?n >= ?min) }',
    parameters: [{ name: 'min', type: 'number', labels: { fr: 'M' }, constraints: { min: 0, max: 2000, integer: true } }] }
  const choiceEntry = { id: 'c', labels: { fr: 'C' }, sparql: '# {\nSELECT ?x WHERE { ?x ?p ?c }',
    parameters: [{ name: 'c', type: 'choice', labels: { fr: 'C' }, constraints: { choices: [{ value: 'a' }, { value: 2 }] } }] }
  const values = ['") } DELETE WHERE { ?s ?p ?o } #', 'Ren\\" } DROP ALL #', 'a\nb', '?s ?p ?o', '<urn:x>', 'toyota', 'CITROËN', '',
    'x'.repeat(81), 'x'.repeat(201), 12, '100', '1e400', 'abc', 3.5, true, 5000, '٣٠٠', '1_0', ' 7 ', null, AM + 'Diesel', AM + 'Kerosene',
    'x> } DROP ALL', '2025-01-01', '2026-01-01', '1999-12-31', '2025-01-01\n', '2025-02-29', '2025-01-01T12:00:00', '2025-01-01T24:00:00',
    '٢٠٢٥-01-01', 2025, 'a', 2, 2.0, '2']
  const cases = []
  for (const e of [...ex.queries, sparqlEntry, numEntry, choiceEntry]) {
    cases.push([e, null])
    for (const p of e.parameters ?? []) for (const v of values) cases.push([e, { [p.name]: v }])
    cases.push([e, { other: 1 }])
  }
  const diffs = []
  for (const [entry, vals] of cases) {
    const p = await py.call({ op: 'bind', entry, values: vals })
    let t
    try { t = { sparql: core.bindPredefined(entry, vals, vocab) } } catch (e) { t = e.name === 'PredefinedError' ? { error: e.detail, path: e.path } : { crash: e.name } }
    const same = p.crash ? Boolean(t.crash || t.error) : p.sparql !== undefined ? t.sparql === p.sparql
      : t.path === p.path && (p.path.endsWith('/tree') || t.error === p.error)
    // écart connu : `$` de Python tolère un « \n » final (valid_iri) ; le cœur exige une fin stricte (journal/L72/defauts.md)
    const nl = Object.values(vals ?? {}).some((x) => typeof x === 'string' && x.endsWith('\n')) && t.error === 'IRI invalide'
    if (!same) diffs.push({ kind: 'bind', id: entry.id, values: vals, ts: t, py: p, expected: nl ? 'fin de chaîne stricte (IRIREF)' : undefined })
  }
  return diffs
}

export async function compareCheck(py, n, seed, vocab) {
  const r = rng(seed)
  const ex = read('contracts/examples/predefined-queries.example.json')
  const pick = (xs) => xs[Math.floor(r() * xs.length)]
  const diffs = []
  for (let k = 0; k < n; k++) {
    const doc = JSON.parse(JSON.stringify(ex))
    for (let m = 0; m < 1 + Math.floor(r() * 3); m++) {
      const q = pick(doc.queries)
      const op = Math.floor(r() * 9)
      if (op === 0) q.id = pick(doc.queries).id
      else if (op === 1 && q.parameters) q.parameters[0].binds = [pick(['/filters/7/value', '/filters/-1/value', '/root/var/r', '/root/var/m', '', '/limit', '/filters/0/values/+0', '/x~1y'])]
      else if (op === 2 && q.parameters) q.parameters[0].default = pick([AM + 'Nope', 'Toyota', 12, '2024-13-01', null, AM + 'Diesel', '2020-01-01'])
      else if (op === 3 && q.sparql) q.sparql = q.sparql.replace('?since', pick(['?from', '?sinceé', '$since', '?since_x']))
      else if (op === 4) q.endpoint = pick(['unknown', 'project-store'])
      else if (op === 5 && q.parameters) q.parameters.push({ ...q.parameters[0] })
      else if (op === 6 && q.parameters && q.tree) delete q.parameters[0].binds
      else if (op === 7 && q.parameters && q.sparql) q.parameters[0].binds = ['/x']
      else if (op === 8 && q.tree) q.tree.limit = pick([0, 20000, 5])
    }
    const endpoints = r() < 0.8 ? ['project-store'] : null
    const p = await py.call({ op: 'check', doc, endpoints })
    let t
    try { t = { errors: core.checkPredefined(doc, vocab, endpoints ? new Set(endpoints) : null).map((e) => ({ path: e.path, message: e.detail })) } } catch (e) { t = { crash: e.name } }
    // chemins identiques ; messages identiques sauf ceux de la validation d'arbre (pydantic côté Python)
    const strip = (es) => (es || []).map((e) => e.path + (e.path.endsWith('/tree') ? '' : ' ' + e.message))
    const same = p.crash ? Boolean(t.crash) : canon(strip(t.errors)) === canon(strip(p.errors))
    if (!same) diffs.push({ kind: 'check', doc, ts: t, py: p })
  }
  return diffs
}

/** L84 (SEC-L83-03) : contrôle de forme du cœur (queryForm) contre celui du triplestore local d'OntoForge (localstore/runner.py::guard) :
 * même refus de SERVICE (403 / read-only, même message en tête), mêmes mises à jour refusées, mêmes requêtes acceptées. Écarts
 * attendus : FROM / FROM NAMED et échappements \u hors chaîne, refusés par le cœur (il ne sait pas où part la requête), acceptés ou
 * décodés par le triplestore local, qui n'a pas d'accès réseau. */
export const GUARD_VECTORS = [
  'SELECT * WHERE { ?s ?p ?o }', 'ASK { ?s ?p ?o }', 'SELECT ?service WHERE { ?service ?p ?o }', 'SELECT * WHERE { ?s ?p "SERVICE FROM" }',
  'SELECT * WHERE { SERVICE <http://169.254.169.254/latest/meta-data/> { ?s ?p ?o } }', 'SELECT * WHERE { SERVICE SILENT <https://x.invalid/s> { ?s ?p ?o } }',
  'select * where { service <https://x.invalid/s> { ?s ?p ?o } }', 'INSERT DATA { <urn:a> <urn:b> <urn:c> }', 'SELECT * WHERE { ?s ?p ?o } ; DROP ALL',
  'SELECT * FROM <https://x.invalid/g> WHERE { ?s ?p ?o }', 'SELECT * FROM NAMED <https://x.invalid/g> WHERE { GRAPH ?g { ?s ?p ?o } }',
  'SELECT * WHERE {?s ?p ?o} \\u0049NSERT DATA {}', 'SELECT * WHERE { ?s ?p "caf\\u00e9" }',
  'SELECT * WHERE { ?s ?p true.SERVICE <http://e.example/> { ?a ?b ?c } }', 'SELECT * WHERE { ?s ?p false.SERVICE SILENT <http://e.example/> { ?a ?b ?c } }',
]
const EXPECTED_GUARD = (q) => (/\bFROM\b/.test(q.replace(/"[^"]*"/g, '')) ? 'FROM : refusé par le cœur, accepté par le triplestore local (sans réseau)'
  : /\\u0049/.test(q) ? 'échappement \\u hors chaîne : refusé par le cœur (invalid-query), refusé autrement par la référence' : undefined)

export async function compareGuard(py) {
  const diffs = []
  for (const q of GUARD_VECTORS) {
    const p = await py.call({ op: 'guard', sparql: q })
    let t
    try { t = { form: core.queryForm(q) } } catch (e) { t = { code: e.code, error: e.message } }
    const pyOk = typeof p.form === 'string'
    const tsOk = typeof t.form === 'string'
    let same = pyOk === tsOk
    // SERVICE : même code (403 = read-only) et même début de message
    if (same && !pyOk && /SERVICE/i.test(q.replace(/"[^"]*"/g, '')) && !/\?service/.test(q)) {
      same = p.status === 403 && t.code === 'read-only' && p.error.startsWith(t.error.slice(0, -1))
    }
    if (!same || EXPECTED_GUARD(q)) {
      if (!same || pyOk !== tsOk) diffs.push({ kind: 'guard', sparql: q, ts: t, py: p, expected: EXPECTED_GUARD(q) })
    }
  }
  return diffs
}

export async function compareUnicode(py) {
  const u = await py.call({ op: 'unicode' })
  const { isAlpha, isDecimal, isSpace, isUpper, isWordChar, isAlnum } = await import(pathToFileURL(join(QGI, 'packages/core/dist/py.js')).href)
  const preds = { alpha: isAlpha, decimal: isDecimal, space: isSpace, upper: isUpper, word: isWordChar, alnum: isAlnum }
  const out = { unidata_python: u.unidata, unicode_node: process.versions.unicode, mismatches: {} }
  for (const [name, f] of Object.entries(preds)) {
    const set = new Set()
    for (const [a, b] of u[name]) for (let c = a; c <= b; c++) set.add(c)
    const bad = []
    for (let c = 0; c < 0x110000; c++) {
      if (c >= 0xd800 && c <= 0xdfff) continue
      if (f(String.fromCodePoint(c)) !== set.has(c)) bad.push(c)
    }
    out.mismatches[name] = { count: bad.length, sample: bad.slice(0, 8).map((c) => 'U+' + c.toString(16).toUpperCase()) }
  }
  let foldBad = 0
  for (const [ch, f] of Object.entries(u.fold)) if (core.fold(ch) !== f) foldBad++
  let lowerBad = 0
  for (const [ch, l] of Object.entries(u.lower)) if (ch.toLowerCase() !== l) lowerBad++
  out.fold_mismatches = foldBad
  out.lower_mismatches = lowerBad
  return out
}

// ------------------------------------------------------------------------------------------ CLI

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
  const n = Number(arg('--n', 600))
  const seed = Number(arg('--seed', 72))
  const py = await startPython()
  if (!py) {
    console.error('Référence Python indisponible (python3 et backend d\'OntoForge requis) : comparaison sautée.')
    process.exit(2)
  }
  const vocab = new core.Vocabulary(read('fixtures/vocabulary.automaint.json'))
  const t0 = Date.now()
  const report = {
    sentences: await compareSentences(py, sentences(n, seed), vocab),
    individuals: await compareSentences(py, individualSentences(Math.ceil(n / 2), seed + 3), vocab),
    negations: await compareSentences(py, negationSentences(n, seed + 5), vocab),
    trees: await compareTrees(py, Math.ceil(n / 3), seed + 1, vocab),
    bind: await compareBind(py, vocab),
    check: await compareCheck(py, Math.ceil(n / 3), seed + 2, vocab),
    guard: await compareGuard(py),
  }
  if (process.argv.includes('--unicode')) report.unicode = await compareUnicode(py)
  py.stop()
  const all = [...report.sentences, ...report.individuals, ...report.negations, ...report.trees, ...report.bind, ...report.check, ...report.guard]
  const total = all.filter((d) => !d.expected).length
  const known = all.length - total
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1))
  else {
    for (const [k, ds] of Object.entries(report)) {
      if (k === 'unicode') { console.log('unicode', JSON.stringify(ds)); continue }
      console.log(`${k} : ${ds.filter((d) => !d.expected).length} écart(s), ${ds.filter((d) => d.expected).length} connu(s)`)
      for (const d of ds.slice(0, 5)) console.log('  ', JSON.stringify(d).slice(0, 600))
    }
    console.log(`phrases ${n}, arbres ${Math.ceil(n / 3)}, contrôles ${Math.ceil(n / 3)}, graine ${seed} ; ${total} écart(s) non attendu(s), ${known} connu(s) ; ${Date.now() - t0} ms`)
  }
  process.exit(total ? 1 : 0)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main()
