// Devinette : cas de backend/tests/test_l77_akinator.py, chargement borné, attaques, et parité avec la référence Python
// (qgi/tools/py_ref.py, graine fixe ; sauté si Python est absent).
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  GuessError, GuessTable, GUESS_FEW, GUESS_MAX_ANSWERS, GUESS_MAX_CANDIDATES, GUESS_STUCK_LIST, QgiError, Vocabulary,
  buildGuessTable, guessFeatures, guessStep as step, guessToGuided as toGuided, maskCount, maskHas, normalizeQ, toSparql,
  type Executor, type GuessAnswer, type GuessCand, type GuessQ, type GuessReply, type Row, type RunResult,
} from '../dist/index.js'
import { VOCAB_DOC, canon, python, stopPython, vocab } from './helpers.js'

after(stopPython)

const NS = 'https://example.org/t#'
const BRAND = NS + 'madeBy', COLOR = NS + 'color', POWER = NS + 'power', DAY = NS + 'since', FLAG = NS + 'flag', KIND = NS + 'Sub'
const AM = 'https://w3id.org/ontoforge/automaint#'
const EVIL = '"} ; DROP ALL ; # <x> {{ ?s ?p ?o } \\ \n'

const cand = (i: number, o: Partial<GuessCand> = {}): GuessCand => ({ iri: `${NS}c${i}`, label: `C${i}`, attrs: {}, rels: {}, types: [], ...o })
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const table = (cands: GuessCand[], kinds: Record<string, string> = {}, labels?: Record<string, string>) =>
  new GuessTable(cands, kinds, labels ?? { [BRAND]: 'made by', [COLOR]: 'color', [POWER]: 'power', [DAY]: 'since' })
const q = (k: GuessQ['k'], p: string | null = null, v: string | null = null): GuessQ => ({ k, p, v })
const ans = (question: GuessQ, a: GuessReply): GuessAnswer => ({ q: question, a })

function solve(t: GuessTable, target: number, cap = 40) {
  const answers: GuessAnswer[] = []
  for (let i = 0; i < cap; i++) {
    const out = step(t, answers)
    if (out.state !== 'question') return { answers, out }
    const x = q(out.question!.k, out.question!.p, out.question!.v)
    answers.push(ans(x, maskHas(t.mask(x), target) ? 'yes' : 'no'))
  }
  throw new Error('no convergence')
}

// ---- choix de la question ---------------------------------------------------------------------------------------------------

test('picks the most balanced question', () => {
  const cs = range(8).map((i) => cand(i, { rels: { [BRAND]: [NS + (i < 4 ? 'A' : 'B')] }, attrs: { [COLOR]: [i ? 'red' : 'blue'] } }))
  const out = step(table(cs), [])
  assert.equal(out.state, 'question')
  assert.deepEqual([out.question!.k, out.question!.yes], ['rel', 4])
})

test('deterministic and never repeats', () => {
  const t = table(range(32).map((i) => cand(i, { attrs: { [COLOR]: [`c${i % 4}`], [POWER]: [String(i)] } })), { [COLOR]: 'text', [POWER]: 'number' })
  const a = solve(t, 5).answers
  assert.deepEqual(a, solve(t, 5).answers)
  assert.equal(new Set(a.map((x) => JSON.stringify(x.q))).size, a.length)
})

for (const bits of [4, 6, 8]) {
  test(`converges in log2 plus margin on a balanced set of 2^${bits}`, () => {
    const n = 2 ** bits
    const cs = range(n).map((i) => cand(i, { attrs: Object.fromEntries(range(bits).map((b) => [`${NS}b${b}`, [(i >> b) & 1 ? '1' : '0']])) }))
    const t = table(cs, Object.fromEntries(range(bits).map((b) => [`${NS}b${b}`, 'text'])))
    for (const target of [0, n - 1, Math.floor(n / 3)]) {
      const { answers, out } = solve(t, target)
      assert.ok(out.remaining <= GUESS_FEW && ['found', 'few'].includes(out.state))
      assert.ok(answers.length <= bits + 2)
    }
  })
}

test('numbers use a threshold cut', () => {
  const x = step(table(range(10).map((i) => cand(i, { attrs: { [POWER]: [String(50 + 10 * i)] } })), { [POWER]: 'number' }), []).question!
  assert.deepEqual([x.k, x.yes, x.v], ['num', 5, '100'])
  assert.ok(x.text.includes('supérieure ou égale à 100'))
})

test('dates use a threshold cut and year only values', () => {
  const cs = range(10).map((i) => cand(i, { attrs: { [DAY]: [`${2000 + i}`, `${2000 + i}-06-01T10:00:00`].slice(0, 1 + (i % 2)) } }))
  const x = step(table(cs, { [DAY]: 'date' }), []).question!
  assert.equal(x.k, 'date')
  assert.equal(x.v!.split('-').length, 3)
})

test('subclass question and missing values', () => {
  const sub = step(table(range(10).map((i) => cand(i, { types: i < 5 ? [KIND] : [] })), {}, { [KIND]: 'Electric' }), []).question!
  assert.ok(sub.k === 'type' && sub.text.includes('Electric'))
  const t = table(range(10).map((i) => cand(i, { attrs: (i < 6 ? { [COLOR]: ['red'] } : {}) as Record<string, string[]> })), { [COLOR]: 'text' })
  assert.equal(maskCount(t.remaining([ans(q('eq', COLOR, 'red'), 'no')]).r), 4) // valeur manquante : « non » à une égalité
  assert.ok(['eq', 'has'].includes(step(t, []).question!.k))
})

test('a multi valued attribute means any value', () => {
  const t = table([cand(0, { attrs: { [COLOR]: ['red', 'blue'] } }), cand(1, { attrs: { [COLOR]: ['blue'] } }), cand(2), cand(3)], { [COLOR]: 'text' })
  assert.deepEqual([...t.mask(q('eq', COLOR, 'red'))], [1])
  assert.deepEqual([...t.mask(q('eq', COLOR, 'blue'))], [3])
})

test('singleton questions are not asked on large sets', () => {
  const cs = range(40).map((i) => cand(i, { attrs: { [COLOR]: [`id${i}`] } }))
  const out = step(table(cs, { [COLOR]: 'text' }), [])
  assert.deepEqual([out.state, out.candidates.length], ['stuck', GUESS_STUCK_LIST])
  assert.equal(step(table(cs.slice(0, 8), { [COLOR]: 'text' }), []).state, 'question')
})

// ---- je ne sais pas, retour, aucun candidat ---------------------------------------------------------------------------------

const colored = () => table(range(32).map((i) => cand(i, { attrs: { [COLOR]: [`c${i % 4}`], [POWER]: [String(i)] } })), { [COLOR]: 'text', [POWER]: 'number' })

test('unknown skips without filtering and is not asked again', () => {
  const t = colored()
  const first = step(t, []).question!
  const out = step(t, [ans(q(first.k, first.p, first.v), 'unknown')])
  assert.equal(out.remaining, 32)
  assert.notDeepEqual([out.question!.k, out.question!.p, out.question!.v], [first.k, first.p, first.v])
})

test('going back restores the previous state', () => {
  const t = colored()
  const { answers } = solve(t, 7)
  const before = step(t, answers.slice(0, 2))
  const again = step(t, answers.slice(0, 3))
  assert.deepEqual(step(t, answers.slice(0, 2)), before)
  assert.ok(again.remaining <= before.remaining)
})

test('no candidate left reports the conflicting answer', () => {
  const t = table(range(8).map((i) => cand(i, { attrs: { [COLOR]: [i < 4 ? 'red' : 'blue'], [POWER]: [String(i)] } })), { [COLOR]: 'text', [POWER]: 'number' })
  const out = step(t, [ans(q('eq', COLOR, 'red'), 'yes'), ans(q('eq', COLOR, 'blue'), 'yes')])
  assert.deepEqual([out.state, out.remaining, out.conflict, out.question], ['none', 0, 1, null])
  assert.equal(step(t, [ans(q('eq', COLOR, 'red'), 'yes')]).state, 'question')
})

test('empty table, single candidate, too many answers', () => {
  assert.equal(step(table([]), []).state, 'none')
  const out = step(table([cand(0, { attrs: { [COLOR]: ['x'] } })], { [COLOR]: 'text' }), [])
  assert.equal(out.state, 'found')
  assert.deepEqual(out.candidates[0].props[0].values, ['x'])
  assert.throws(() => step(table([cand(0)]), Array(GUESS_MAX_ANSWERS + 1).fill(ans(q('has', COLOR), 'yes'))), GuessError)
})

test('off table questions do not grow the shared table', () => {
  const t = table(range(10).map((i) => cand(i, { attrs: { [POWER]: [String(i)] } })), { [POWER]: 'number' })
  t.questions()
  const n = t.cachedMasks
  for (const x of range(50)) t.mask(q('num', POWER, String(x + 0.5)))
  assert.equal(t.cachedMasks, n)
})

test('5000 candidates stay fluid', () => {
  const cs = range(5000).map((i) => cand(i, {
    attrs: { [COLOR]: [`c${i % 900}`], [POWER]: [String(i % 1300)], [DAY]: [String(1900 + (i % 120))] },
    rels: { [BRAND]: [`${NS}b${i % 700}`] },
  }))
  const t = table(cs, { [COLOR]: 'text', [POWER]: 'number', [DAY]: 'date' })
  const t0 = Date.now()
  t.questions()
  const built = Date.now() - t0
  const { answers } = solve(t, 4321)
  const total = Date.now() - t0
  assert.ok(answers.length > 3)
  assert.ok(built < 3000 && total - built < 3000, `build ${built} ms, game ${total - built} ms`)
})

// ---- injections et validation -----------------------------------------------------------------------------------------------

test('normalizeQ rejects bad IRIs and kinds', () => {
  for (const x of [q('rel', NS + 'p>', NS + 'x'), q('rel', NS + 'p', '<http://x>'), q('rel', 'javascript:alert(1) x', NS + 'x'),
    q('num', NS + 'p', 'abc'), q('num', NS + 'p', 'nan'), q('date', NS + 'p', 'hier'), q('type', null, 'not an iri'),
    { k: 'zzz', p: NS + 'p', v: '1' }, q('eq', NS + 'p', 'x'.repeat(301)), q('eq', NS + 'p', null), q('has')]) {
    assert.throws(() => normalizeQ(x), GuessError, JSON.stringify(x))
  }
  assert.throws(() => normalizeQ(q('has', NS + 'unknown'), null, new Set([COLOR])), GuessError)
  assert.deepEqual(normalizeQ(q('num', COLOR, '100.0')), q('num', COLOR, '100'))
  assert.deepEqual(normalizeQ(q('num', COLOR, ' 1,5 ')), q('num', COLOR, '1.5'))
  assert.deepEqual(normalizeQ(q('num', COLOR, '1e16')), q('num', COLOR, '1e+16'))
  assert.deepEqual(normalizeQ(q('date', COLOR, '2020')), q('date', COLOR, '2020-01-01'))
})

test('hostile values never reach SPARQL unescaped', () => {
  const t = table([cand(0, { attrs: { [COLOR]: [EVIL] } }), cand(1)], { [COLOR]: 'text' })
  const voc = new Vocabulary({ prefixes: { t: NS }, classes: [{ iri: NS + 'K', labels: {}, parents: [] }] })
  const s = toSparql(toGuided(NS + 'K', [ans(q('eq', COLOR, EVIL), 'yes')], t, false).guided, voc)
  assert.ok(s.includes('\\"} ; DROP ALL') && !s.includes('\n; DROP'))
  for (const bad of [q('rel', COLOR, NS + 'x> } DROP'), q('eq', NS + 'p> } DROP', 'x'), q('has', NS + 'p x')]) {
    assert.throws(() => toSparql(toGuided(NS + 'K', [ans(bad, 'yes')], t, false).guided, voc), QgiError)
  }
})

test('hostile labels stay data, and keys such as __proto__ do not pollute', () => {
  const t = table(range(6).map((i) => cand(i, { attrs: { [COLOR]: [i % 2 ? EVIL : 'ok'] } })), { [COLOR]: 'text' }, { [COLOR]: EVIL })
  const out = step(t, [])
  assert.ok(out.state === 'question' && out.question!.text.includes(EVIL))
  const p = table(range(4).map((i) => cand(i, { attrs: JSON.parse(`{"__proto__":["${i % 2}"],"constructor":["x${i % 2}"]}`) })))
  assert.equal(step(p, [ans(q('eq', '__proto__', '1'), 'yes')]).remaining, 2)
  assert.equal(step(p, [ans(q('has', 'toString'), 'yes')]).state, 'none')
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  // des gabarits {p} dans un libellé ne sont pas réinterprétés
  assert.equal(step(table(range(8).map((i) => cand(i, { rels: { [BRAND]: [NS + (i % 2)] } })), {}, { [BRAND]: '{t}', [NS + '0']: '{p}' }), []).question!.text,
    'Via « {t} », est-il lié à « {p} » ?')
})

test('toGuided marks inexpressible answers', () => {
  const t = table([cand(0), cand(1)], { [COLOR]: 'text' })
  const { guided, skipped } = toGuided(NS + 'K', [ans(q('has', COLOR), 'yes'), ans(q('type', null, KIND), 'no'), ans(q('eq', COLOR, 'x'), 'unknown'),
    ans(q('rel', BRAND, NS + 'A'), 'no'), ans(q('num', POWER, '5'), 'yes')], t, true)
  const items = (guided as any).logic.x.items
  assert.deepEqual(skipped, [0, 1])
  assert.ok(items.length === 2 && items[0].negate === true && guided.subclasses === true)
})

// ---- chargement, bornes ------------------------------------------------------------------------------------------------------

const U = (value: string) => ({ type: 'uri' as const, value })
const L = (value: string, lang?: string) => (lang ? { type: 'literal' as const, value, 'xml:lang': lang } : { type: 'literal' as const, value })
const result = (rows: Row[], truncated = false): RunResult => ({ form: 'SELECT', columns: [], rows, truncated, boolean: null, graph: null, elapsed_ms: 1, endpoint: 't' })
const exec = (f: (sparql: string, limit: number) => RunResult | Promise<RunResult>): Executor => ({ kind: 'sparql', run: async (s, o) => f(s, o?.limit ?? 0) })
const count = (n: number) => result([{ n: L(String(n)) }])
const fails = async (p: Promise<unknown>, reason: string) => {
  await assert.rejects(p, (e: unknown) => e instanceof GuessError && e.reason === reason, reason)
}

test('too many candidates is a clear error', async () => {
  await fails(buildGuessTable(vocab, AM + 'VehicleModel', exec(() => count(GUESS_MAX_CANDIDATES + 1))), 'too_many')
  await fails(buildGuessTable(vocab, AM + 'VehicleModel', exec(() => result([{ n: L('many') }]))), 'source')
})

test('hostile rows are ignored and nothing received is copied into a query', async () => {
  const calls: string[] = []
  const t = await buildGuessTable(vocab, AM + 'VehicleModel', exec((s) => {
    calls.push(s)
    if (s.includes('COUNT')) return count(2)
    return result([{ s: U(AM + 'ok'), p: U(AM + 'modelYear'), o: L('A\x00B' + 'x'.repeat(500)) },
      { s: U('http://x/a b'), p: U(AM + 'modelName'), o: L('bad iri subject') },
      { s: U(AM + 'ok'), p: U(AM + 'madeBy'), o: U('http://x/<evil>') },
      { s: U(AM + 'ok'), p: U(AM + 'madeBy'), o: U(AM + 'brand_x') },
      { s: { type: 'bnode', value: 'b1' }, p: U(AM + 'modelName'), o: L('anon') },
      { s: U(AM + 'ok'), p: U('http://other/p'), o: L('not asked') }])
  }))
  assert.equal(t.n, 1)
  assert.deepEqual({ ...t.cands[0].rels }, { [AM + 'madeBy']: [AM + 'brand_x'] })
  const year = t.cands[0].attrs[AM + 'modelYear'][0]
  assert.ok(year.length <= 200 && !year.includes('\x00'))
  assert.ok(!calls.some((c) => c.includes('evil') || c.includes('bad iri')))
})

test('truncated or capped pages are halved, then a clean stop', async () => {
  const sizes: number[] = []
  const page = (s: string) => Number(/LIMIT (\d+) OFFSET/.exec(s)![1])
  const run = (f: (n: number) => RunResult) => buildGuessTable(vocab, AM + 'VehicleModel', exec((s) => {
    if (s.includes('COUNT')) return count(100)
    sizes.push(page(s))
    return f(page(s))
  }))
  await run((n) => result([], n > 40))
  assert.deepEqual(sizes, [300, 150, 75, 37, 37, 37])
  sizes.length = 0
  await fails(run(() => result([], true)), 'too_heavy')
  assert.deepEqual(sizes, [300, 150, 75, 37, 18])
  await fails(run(() => { throw new QgiError('timeout', 'x') }), 'too_heavy')
  await fails(run(() => { throw new QgiError('too-large', 'x') }), 'too_heavy')
  await assert.rejects(run(() => { throw new QgiError('unreachable', 'x') }), (e: unknown) => (e as QgiError).code === 'unreachable')
})

test('total deadline, row bound, cancellation and progress', async () => {
  let clock = 0
  const slow = exec((s) => { clock += 10_000; return s.includes('COUNT') ? count(5000) : result([]) })
  await fails(buildGuessTable(vocab, AM + 'VehicleModel', slow, { now: () => clock }), 'too_heavy')
  const many = Array.from({ length: 20000 }, () => ({ s: U(AM + 'a'), p: U(AM + 'modelName'), o: L('n') }))
  await fails(buildGuessTable(vocab, AM + 'VehicleModel', exec((s) => (s.includes('COUNT') ? count(5000) : result(many))), { now: () => 0 }), 'too_heavy')
  const c = new AbortController()
  let calls = 0
  await assert.rejects(buildGuessTable(vocab, AM + 'VehicleModel', exec(() => { calls++; c.abort(new Error('stop')); return count(10) }), { signal: c.signal }), /stop/)
  assert.equal(calls, 1)
  const seen: string[] = []
  await buildGuessTable(vocab, AM + 'VehicleModel', exec((s) => (s.includes('COUNT') ? count(400) : result([]))), { onProgress: (p) => seen.push(`${p.loaded}/${p.total}`) })
  assert.deepEqual(seen, ['0/400', '300/400', '400/400'])
})

// ---- parité avec Python ------------------------------------------------------------------------------------------------------

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
type R = () => number
const int = (r: R, n: number) => Math.floor(r() * n)
const pick = <T>(r: R, xs: readonly T[]) => xs[int(r, xs.length)]

const TEXTS = ['rouge', 'bleu', 'Vert', 'é', 'Zed', 'abc', 'a\u00a0b', "l'x", 'a"b\'c', '\uff21', '\u{1d400}', '\u2009', 'x'.repeat(130), EVIL]
const NUMS = ['0', '-0', '1', '1,5', '2.50', '100', '1000000', '1e16', '123456789012345678', '1e-7', '0.1', 'abc', 'nan', 'inf', '1_000', ' 7 ', '٣', '']
const DATES = ['2020', '2020-02-03', '1999-12-31T23:59:59', '2020-13-01', 'hier', '0001-01-01', '2021-06-15+02:00']
const BOOLS = ['true', 'false', '1', '0', 'TRUE', ' True ', 'oui']
const NAMES = ['made by', 'fabriqué par', 'color', 'Modèle à', 'BUILT IN', 'bâton', 'à', 'parpar', 'couleur ', 'x_de', 'éde']

function randomTable(r: R, game: number) {
  const big = game % 40 === 0 // au-delà de GUESS_MAX_DISTINCT : élagage des valeurs et des seuils
  if (game % 13 === 5) { // identifiants uniques : aucune question utile (état `stuck`)
    return { cands: range(20).map((i) => cand(i, { attrs: { [COLOR]: [`id${i}`] } })), kinds: { [COLOR]: 'text' } as Record<string, string>, labels: { [COLOR]: 'id' } as Record<string, string> }
  }
  const n = big ? 450 + int(r, 200) : pick(r, [0, 1, 2, 3, 4, 7, 12, 13, 14, 20, 33, 64, 65])
  const nb = 2 + int(r, 6)
  const cands: GuessCand[] = []
  for (let i = 0; i < n; i++) {
    const attrs: Record<string, string[]> = {}
    const rels: Record<string, string[]> = {}
    if (r() < 0.85) attrs[COLOR] = [big ? (r() < 0.5 ? `v${int(r, 500)}` : pick(r, TEXTS) + int(r, 300)) : pick(r, TEXTS.slice(0, nb + 3))]
    if (r() < 0.3) attrs[COLOR] = [...(attrs[COLOR] ?? []), pick(r, TEXTS)]
    if (r() < 0.8) attrs[POWER] = [big ? String(int(r, 900) / 4) : r() < 0.5 ? String(int(r, 8)) : pick(r, NUMS)]
    if (r() < 0.6) attrs[DAY] = [big ? `${1000 + int(r, 700)}` : r() < 0.5 ? `20${10 + int(r, 6)}-0${1 + int(r, 9)}-11` : pick(r, DATES)]
    if (r() < 0.5) attrs[FLAG] = [pick(r, BOOLS)]
    if (r() < 0.7) rels[BRAND] = [...new Set([`${NS}b${int(r, big ? 600 : nb)}`, ...(r() < 0.2 ? [`${NS}b${int(r, nb)}`] : [])])]
    if (r() < 0.1) rels[NS + 'near'] = []
    cands.push(cand(i, { label: pick(r, TEXTS) + i, attrs, rels, types: r() < 0.3 ? [KIND] : r() < 0.2 ? [KIND + '2', KIND] : [] }))
  }
  const labels: Record<string, string> = { [BRAND]: pick(r, NAMES), [COLOR]: pick(r, NAMES), [POWER]: pick(r, NAMES), [KIND]: 'Sous' }
  if (r() < 0.5) labels[`${NS}b0`] = pick(r, TEXTS)
  return { cands, kinds: { [COLOR]: 'text', [POWER]: 'number', [DAY]: 'date', [FLAG]: 'boolean' } as Record<string, string>, labels }
}

test('parity with Python on seeded games', async (t) => {
  const py = await python()
  if (!py) return t.skip('Python or the OntoForge backend is not installed')
  const r = rng(77)
  const games = 240
  let steps = 0
  const states = new Set<string>()
  for (let g = 0; g < games; g++) {
    const data = randomTable(r, g)
    const tab = new GuessTable(data.cands, data.kinds, data.labels)
    assert.deepEqual(await py.call({ op: 'guess_table', ...data }), { ok: true })
    const lang = r() < 0.5 ? 'fr' : 'en'
    const answers: GuessAnswer[] = []
    const target = tab.n ? int(r, tab.n) : 0
    for (let turn = 0; turn < 14; turn++) {
      const mine = step(tab, answers, lang)
      const eq = toGuided(NS + 'K', answers, tab, g % 2 === 0)
      const ref: any = await py.call({ op: 'guess_step', answers, lang, cls: NS + 'K', has_subclasses: g % 2 === 0 })
      assert.equal(canon({ step: mine, guided: eq.guided, skipped: eq.skipped }), canon(ref), `game ${g}, turn ${turn}`)
      steps++
      states.add(mine.state)
      if (mine.state === 'question') {
        const x = q(mine.question!.k, mine.question!.p, mine.question!.v)
        const u = r()
        const truth: GuessReply = tab.n && maskHas(tab.mask(x), target) ? 'yes' : 'no'
        answers.push(ans(x, u < 0.15 ? 'unknown' : u < 0.25 ? (truth === 'yes' ? 'no' : 'yes') : truth))
      } else if (answers.length && r() < 0.5) { // changement d'une réponse, ou question hors table (balayage)
        if (r() < 0.5) {
          const i = int(r, answers.length)
          answers[i] = ans(answers[i].q, pick(r, ['yes', 'no', 'unknown'] as const))
        } else {
          answers.push(ans(pick(r, [q('num', POWER, String(int(r, 9) + 0.5)), q('date', DAY, '2012-01-01'), q('eq', FLAG, 'true'),
            q('rel', BRAND, `${NS}b1`), q('eq', COLOR, 'absent'), q('has', NS + 'near'), q('type', null, KIND)]), pick(r, ['yes', 'no'] as const)))
        }
      } else break
    }
  }
  assert.ok(steps > 500, `${steps} steps`)
  assert.deepEqual([...states].sort(), ['few', 'found', 'none', 'question', 'stuck'])
})

test('parity with Python on table loading (same queries, same table)', async (t) => {
  const py = await python()
  if (!py) return t.skip('Python or the OntoForge backend is not installed')
  const r = rng(99)
  for (let g = 0; g < 60; g++) {
    const cls = AM + pick(r, ['VehicleModel', 'Vehicle', 'Part', 'Brand'])
    const lang = r() < 0.5 ? 'fr' : 'en'
    const f = guessFeatures(vocab, cls)
    const n = pick(r, [0, 1, 5, 30, 320, 700])
    const props = [...f.attrs, ...f.rels, 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', 'http://www.w3.org/2000/01/rdf-schema#label']
    const data: Row[][] = range(n).map((i) => range(int(r, 7)).map(() => {
      const p = pick(r, props)
      const o = p.endsWith('#type') ? U(pick(r, [cls, ...f.subs, AM + 'Other'])) : f.rels.includes(p) && r() < 0.9
        ? U(pick(r, [AM + 'brand_1', AM + 'brand_2', AM + 'x' + int(r, 400), 'http://x/a b', 'urn:z:é']))
        : L(pick(r, [...TEXTS, ...NUMS, ...DATES, '\u202eabc\u200b', 'İ', 'ΟΔΟΣ', '  ']), pick(r, [undefined, 'fr', 'en', 'bad lang']))
      return { s: U(`${AM}i${String(i).padStart(3, '0')}`), p: U(p), o } as Row
    }))
    const script: { rows?: Row[]; truncated?: boolean; capped?: boolean }[] = []
    const queries: string[] = []
    const ex = exec((s) => {
      queries.push(s)
      let resp: (typeof script)[number]
      if (s.includes('COUNT(')) resp = { rows: [{ n: L(String(n)) }] }
      else if (s.startsWith('SELECT ?s ?p ?o') || s.includes('\nSELECT ?s ?p ?o')) {
        const [, size, off] = /LIMIT (\d+) OFFSET (\d+)/.exec(s)!
        resp = r() < 0.15 && Number(size) > 40 ? (r() < 0.5 ? { capped: true } : { rows: [], truncated: true })
          : { rows: data.slice(Number(off), Number(off) + Number(size)).flat() }
      } else {
        resp = r() < 0.1 ? { capped: true } : { rows: [AM + 'brand_1', AM + 'x7', 'urn:z:é'].map((i) => ({ s: U(i), p: U('http://www.w3.org/2000/01/rdf-schema#label'), l: L('Nom ' + i.slice(-3), lang) })) }
      }
      script.push(resp)
      if (resp.capped) throw new QgiError('timeout', 'x')
      return result(resp.rows ?? [], resp.truncated)
    })
    let mine: GuessTable | null = null
    let error: GuessError | null = null
    try {
      mine = await buildGuessTable(new Vocabulary(VOCAB_DOC), cls, ex, { lang, now: () => 0 })
    } catch (e) {
      error = e as GuessError
    }
    const ref: any = await py.call({ op: 'guess_load', cls, lang, responses: script })
    assert.ok(!ref.fatal, ref.fatal)
    assert.deepEqual(queries, ref.queries, `load ${g}: queries`)
    if (error) assert.deepEqual([error.message, error.reason], [ref.error, ref.code], `load ${g}`)
    else assert.equal(canon({ cands: mine!.cands, kinds: Object.fromEntries(mine!.kinds), labels: Object.fromEntries(mine!.labels) }),
      canon({ cands: ref.cands, kinds: ref.kinds, labels: ref.labels }), `load ${g}: table`)
  }
})
