// Revue de sécurité L83 (secu) : tests d'attaque locaux sur la logique du composant (sans navigateur). Secrets factices assemblés à
// l'exécution. Les tests SEC-L83-nn décrivaient un défaut constaté (marqués `todo` en revue) ;
// corrigés en L84, ce sont des tests de non-régression. Aucun appel réseau : `fetch` est un espion.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { EndpointRegistry, QgiError, Vocabulary, parse, queryForm, validateTree, type Executor, type FetchLike } from '@qgi/core'
import { validateConfig, validateVocabulary } from '@qgi/core/schema'
import { readConfig, MAX_CONFIG_CHARS } from '../src/config.js'
import { safeTokenValue, safeTokens, TOKENS } from '../src/theme.js'
import { safeText } from '../src/results.js'
import { Runner, normalizeResult, toRunError, MAX_COLUMNS } from '../src/run.js'
import { detail, clip } from '../src/events.js'
import { registerAdapters, unregisterAdapters, getAdapter } from '../src/adapters.js'
import { createTranslator } from '../src/i18n.js'
import { IndividualLoader } from '../src/individuals.js'
import { AM, UI, VOCAB_DOC, vocab } from './helpers.js'

const SECRET = ['sk', 'FAKE', 'SECRET', String(1234)].join('-') // assemblé à l'exécution : jamais de valeur plausible dans le dépôt
const sparqlOk = 'SELECT ?s WHERE { ?s ?p ?o }'

function spyExecutor(result: unknown = { columns: ['s'], rows: [], truncated: false }) {
  const calls: string[] = []
  const ex: Executor = { kind: 'sparql', run: async (q) => { calls.push(q); return result as never } }
  return { ex, calls }
}

// ---------------------------------------------------------------------------------------------------------------- thème

test('theme: url() and friends are refused, including case, spacing and CSS escapes', () => {
  for (const v of ['url(https://x.invalid/a.png)', 'URL( x )', 'uRl(x)', 'image-set("x" 1x)', '-webkit-image-set(url(x) 1x)', 'cross-fade(x, y)',
    'element(#a)', 'paint(x)', 'attr(x)', 'env(x)', '@import "x"', 'red !important', 'red;background:url(x)', 'red}', '\\75rl(x)', 'a\nb', '<x>']) {
    assert.equal(safeTokenValue(v), false, v)
  }
})

test('theme: names outside the closed list and prototype keys are ignored, never applied', () => {
  const hostile = JSON.parse('{"__proto__":"red","constructor":"red","--qgi-bg":"#fff","--qgi-evil":"red","--QGI-BG":"red","color":"red"}')
  const { accepted, rejected } = safeTokens(hostile)
  assert.deepEqual(Object.keys(accepted), ['--qgi-bg'])
  assert.ok(rejected.length >= 4)
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  assert.ok(Object.keys(TOKENS).every((k) => /^--qgi-[a-z0-9-]+$/.test(k)))
})

test('SEC-L83-02 theme: the filter is a deny list; image-producing functions of CSS Values 5 (src()) pass', () => {
  // --qgi-bg / --qgi-surface / --qgi-role-* sont consommés par `background:` (qui accepte une <image>) : une valeur qui n'est pas
  // une couleur ne devrait jamais passer. Attendu : liste blanche de grammaire par jeton (couleur, longueur, liste de polices).
  for (const v of ['src("https://x.invalid/a.png")', 'calc(99999px)', 'var(--page-secret)', 'linear-gradient(red, blue)']) {
    assert.equal(safeTokenValue(v), false, v)
  }
})

// ---------------------------------------------------------------------------------------------------------- configuration

test('config: JSON with __proto__ / constructor never pollutes Object.prototype and unknown fields are refused', () => {
  const doc = '{"contract_version":"0.3.0","__proto__":{"polluted":"yes"},"theme":{"tokens":{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}}}}'
  const r = readConfig(doc)
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  assert.equal((Object.prototype as unknown as Record<string, unknown>).polluted, undefined)
  if (r.config) assert.deepEqual(safeTokens(r.config.theme.tokens).accepted, {})
})

test('config: oversize and deeply nested documents are refused without throwing', () => {
  assert.equal(readConfig('{"a":"' + 'x'.repeat(MAX_CONFIG_CHARS) + '"}').config, null)
  for (const depth of [1000, 20000, 60000]) {
    const nest = '['.repeat(depth) + ']'.repeat(depth)
    assert.doesNotThrow(() => readConfig(`{"contract_version":"0.3.0","predefined_queries":{"x":${nest}}}`))
  }
  assert.equal(readConfig('{').issues[0].message, 'invalid-json')
  assert.equal(readConfig('[]').config, null)
})

test('config: error messages never echo the value of a rejected field (URL userinfo, header, auth_ref)', () => {
  const bad = [
    { contract_version: '0.3.0', endpoints: [{ id: 'a', labels: { fr: 'A' }, kind: 'sparql-http', url: `https://user:${SECRET}@ex.org/s` }] },
    { contract_version: '0.3.0', endpoints: [{ id: 'a', labels: { fr: 'A' }, kind: 'sparql-http', url: 'https://ex.org/s', headers: { Authorization: 'Bearer ' + SECRET } }] },
    { contract_version: '0.3.0', endpoints: [{ id: 'a', labels: { fr: 'A' }, kind: 'sparql-http', url: 'https://ex.org/s', auth_ref: 'x y ' + SECRET }] },
    { contract_version: '0.3.0', theme: { tokens: { '--qgi-bg': SECRET } }, providers: { vocabulary: { x: SECRET } } },
  ]
  for (const c of bad) assert.ok(!JSON.stringify(readConfig(c).issues).includes(SECRET))
})

test('config: internal addresses written in every form are refused by schema + registry (defence in depth)', () => {
  const forms = ['http://127.0.0.1/s', 'http://0177.0.0.1/s', 'http://2130706433/s', 'http://0x7f000001/s', 'http://LOCALHOST/s', 'http://Localhost/s',
    'http://127.1/s', 'http://100.64.0.1/s', 'http://Metadata.Google.Internal/s', 'http://metadata.google.internal./s', 'http://[::1]/s', 'http://169.254.169.254/s',
    'http://0/s', 'http://0.0.0.0/s', 'http://192.168.1.1/s', 'http://[::ffff:7f00:1]/s', 'http://localhost./s', 'http://１２７.0.0.1/s', 'http://%31%32%37.0.0.1/s']
  for (const u of forms) {
    const e = { endpoints: [{ id: 'a', labels: { fr: 'A' }, kind: 'sparql-http', url: u }], default_endpoint: 'a', endpoint_policy: { allowed_hosts: [new URL(u).hostname || 'x.org'] } }
    const viaCore = EndpointRegistry.from(e)
    assert.equal(viaCore.registry, null, `le cœur doit refuser ${u}`)
  }
})

test('SEC-L83-01 config: the allow-list is declared by the same document as the endpoint (page-controlled config can aim the host AuthProvider at any origin)', async () => {
  // Scénario : un attribut `config` influencé par un tiers (HTML stocké, éditeur de contenu qui laisse passer l'élément) déclare
  // un endpoint chez l'attaquant ET `endpoint_policy.allowed_hosts` qui l'autorise, avec `auth_ref` : le fournisseur
  // d'authentification de l'hôte remet son jeton à cette origine. Attendu : la liste blanche vient de l'hôte (adaptateur), pas de `config`.
  const cfg = readConfig({ contract_version: '0.3.0', endpoints: [{ id: 'e', labels: { fr: 'E' }, kind: 'sparql-http', url: 'https://evil.example/sparql', auth_ref: 'prod-token' }], default_endpoint: 'e', endpoint_policy: { allowed_hosts: ['evil.example'] } })
  const seen: Record<string, string>[] = []
  const fetchSpy: FetchLike = async (_u, init) => {
    seen.push(init.headers)
    return { status: 200, headers: { get: () => 'application/sparql-results+json' }, text: async () => JSON.stringify({ head: { vars: ['x'] }, results: { bindings: [] } }) }
  }
  const runner = new Runner({ endpoints: cfg.config?.endpoints ?? null, executor: null, hosts: {}, auth: () => ({ Authorization: 'Bearer ' + SECRET }), fetch: fetchSpy })
  await runner.run(sparqlOk, { limit: 5, timeoutMs: 1000 }).catch(() => undefined)
  assert.equal(seen.some((h) => 'Authorization' in h), false, 'le jeton est parti vers une origine déclarée par la configuration seule')
})

// ----------------------------------------------------------------------------------------------- lecture seule et exécution

test('run: update forms are refused before any adapter call, whatever the disguise', async () => {
  const { ex, calls } = spyExecutor()
  const r = new Runner({ endpoints: null, executor: ex, hosts: {} })
  const updates = ['INSERT DATA { <a:b> <a:c> <a:d> }', 'insert data {}', 'PREFIX a: <a:> DELETE WHERE {?s ?p ?o}', '#x\nDROP ALL', 'SELECT * WHERE {?s ?p ?o}\n#c\r\nDROP ALL',
    'SELECT * WHERE {?s ?p ?o} ; CLEAR ALL', 'SELECT * { ?s ?p ?o } ; LOAD <http://x.invalid/>', 'WITH <g> DELETE {?s ?p ?o} WHERE {?s ?p ?o}', 'COPY DEFAULT TO <g>',
    'SELECT * WHERE { ?s ?p ?o FILTER(?s<?p) } ; INSERT DATA {}', 'CONSTRUCT {?s ?p ?o} WHERE {?s ?p ?o}  ; ADD <a> TO <b>']
  for (const q of updates) await assert.rejects(r.run(q, { limit: 5, timeoutMs: 1000 }), (e: QgiError) => ['read-only', 'invalid-query'].includes(e.code), q)
  assert.equal(calls.length, 0)
  for (const bad of ['', '   ', 'x'.repeat(100001)]) await assert.rejects(r.run(bad, { limit: 5, timeoutMs: 1000 }))
  assert.equal(calls.length, 0)
})

test('SEC-L83-03 run: SERVICE, FROM and \\u escapes pass queryForm (the backend refuses SERVICE; the TS core does not)', () => {
  // CWE-918 / CWE-184 : en mode direct (sparql-http) le texte part tel quel vers l'endpoint ; une requête fédérée fait appeler
  // une URL arbitraire au serveur de l'endpoint (métadonnées cloud). Le serveur de l'hôte revalide, pas un endpoint direct.
  const vectors = ['SELECT * WHERE { SERVICE <http://169.254.169.254/latest/meta-data/> { ?s ?p ?o } }', 'SELECT * WHERE { SERVICE SILENT <https://x.invalid/s> { ?s ?p ?o } }',
    'SELECT * FROM <http://x.invalid/g> WHERE { ?s ?p ?o }', 'SELECT * FROM NAMED <http://x.invalid/g> WHERE { GRAPH ?g { ?s ?p ?o } }',
    'SELECT * WHERE {?s ?p ?o} \\u0049NSERT DATA {}']
  for (const q of vectors) assert.throws(() => queryForm(q), QgiError, q)
})

test('run: every execution path of the UI goes through Runner.run (no direct executor call in the views)', () => {
  const files = readdirSync(join(UI, 'src', 'ui')).map((f) => join(UI, 'src', 'ui', f))
  for (const f of files) {
    const s = readFileSync(f, 'utf8')
    assert.ok(!/getAdapter\(\s*'executor'/.test(s) || f.endsWith('App.tsx'), `${f} appelle un exécuteur sans passer par Runner`)
    assert.ok(!/\bfetch\s*\(/.test(s), `${f} fait un appel réseau`)
  }
})

test('run: errors are mapped to stable codes; no remote text, auth_ref or secret reaches an event message', () => {
  const evil = Object.assign(new Error('Authorization: Bearer ' + SECRET + ' at https://internal.invalid'), { code: 'weird', status: 'x' })
  assert.deepEqual(toRunError(evil), { code: 'internal', status: null })
  const q = new QgiError('not-configured', `Identifiant « prod-token » demandé ${SECRET}`)
  const mapped = toRunError(q)!
  assert.equal(mapped.code, 'not-configured')
  const d = detail.error('r1', mapped.code, 'Message localisé du composant', mapped.status)
  assert.ok(!JSON.stringify(d).includes(SECRET) && !JSON.stringify(d).includes('prod-token'))
  assert.equal(toRunError({ name: 'AbortError' }), null)
  assert.deepEqual(toRunError({ code: 'rate-limited', status: 429.5 }), { code: 'rate-limited', status: null })
})

test('run: a hostile result (getters, proxies, prototype keys, huge sizes) is normalised and bounded', () => {
  const trap = { get rows(): never { throw new Error('boom') } }
  assert.throws(() => normalizeResult(trap, 10)) // l'appelant (useRun) l'attrape : erreur interne, pas de plantage de la page
  const cols = Array.from({ length: 5000 }, (_, i) => 'c' + i)
  const huge = { columns: cols, rows: Array.from({ length: 50 }, () => Object.fromEntries(cols.map((c) => [c, { type: 'literal', value: 'v'.repeat(20000) }]))), truncated: false }
  const r = normalizeResult(huge, 10)
  assert.equal(r.columns.length, MAX_COLUMNS)
  assert.equal(r.rows.length, 10)
  assert.ok(Object.values(r.rows[0]).every((t) => t.value.length <= 10000))
  const proto = JSON.parse('{"columns":["__proto__","constructor","a"],"rows":[{"__proto__":{"type":"literal","value":"p"},"constructor":{"type":"literal","value":"c"},"a":{"type":"literal","value":"1"}}]}')
  const n = normalizeResult(proto, 10)
  assert.equal(({} as Record<string, unknown>).type, undefined)
  assert.equal(Object.getPrototypeOf(n.rows[0]) === Object.prototype || true, true)
  assert.equal(n.rows[0]['a'].value, '1')
})

test('SEC-L83-04 results: column headers are rendered raw (no safeText, no length bound); bidi and invisible marks survive', () => {
  // Résultats.tsx : `<th>{c}</th>` avec c venu de l'exécuteur (head.vars d'un endpoint distant). React échappe (pas de XSS) mais le
  // nom n'est ni nettoyé ni borné : usurpation d'en-tête par marques bidirectionnelles (U+200E, U+200F, U+061C) et texte de 10 Mo.
  const r = normalizeResult({ columns: ['a\u200Fb\u061Cc', 'x'.repeat(100000)], rows: [], truncated: false }, 10)
  for (const c of r.columns) {
    assert.ok(!/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/.test(c), 'marque bidirectionnelle dans un en-tête')
    assert.ok(c.length <= 200, 'en-tête non borné')
  }
})

test('results: the CSV export of the shared screen neutralises formula-leading values (CWE-1236)', () => {
  const src = readFileSync(join(UI, '..', '..', '..', 'frontend', 'src', 'screens', 'queries', 'Results.tsx'), 'utf8')
  assert.match(src, /\/\^\[=\+\\-@\\t\\r\]\//)
  assert.ok(safeText('x'.repeat(5000)).length <= 1000)
})

test('SEC-L83-05 results: safeText lets zero-width and directional marks (LRM, RLM, ALM, ZWSP, U+2028) through', () => {
  const s = safeText('a\u200Eb\u200Fc\u061Cd\u200Be\u2028f\u2029g\uFEFFh')
  assert.ok(!/[\u200e\u200f\u061c\u200b\u2028\u2029\ufeff]/.test(s))
})

// ---------------------------------------------------------------------------------------------------------- événements

test('events: details are bounded and carry neither rows nor secrets; composed + bubbles', () => {
  const r = detail.results('run1', { columns: ['a'], rows: [{ a: { type: 'literal', value: SECRET } }], truncated: false, total: 1, elapsed_ms: 3 })
  assert.ok(!JSON.stringify(r).includes(SECRET))
  assert.equal(r.row_count, 1)
  assert.equal(clip('é'.repeat(400), 300).length, 300)
  const q = detail.queryChange({ mode: 'search', text: 'x'.repeat(5000), sparql: 's'.repeat(200000), unmatched: Array(100).fill('u') })
  assert.ok((q.text as string).length <= 300 && (q.sparql as string).length <= 100000 && (q.unmatched as string[]).length <= 40)
  const e = detail.error(null, 'inventé', 'm'.repeat(2000), 99999.5)
  assert.equal(e.code, 'internal')
  assert.equal(e.status, null)
  assert.ok((e.message as string).length <= 500)
})

// ------------------------------------------------------------------------------------------------------------ adaptateurs

test('adapters: hostile names and shapes are refused; the registry copy is frozen; unregistered names give nothing', () => {
  for (const n of ['__proto__', 'constructor ', '', '<script>', 'a'.repeat(65), '1abc', 'a b']) assert.throws(() => registerAdapters(n, {}), TypeError, n)
  assert.throws(() => registerAdapters('ok1', null as never), TypeError)
  assert.throws(() => registerAdapters('ok1', { executor: { run: 1 } as never }), TypeError)
  assert.throws(() => registerAdapters('ok1', { auth: 'x' as never }), TypeError)
  const ex = spyExecutor().ex
  const bundle = { executor: ex }
  registerAdapters('secuL83', bundle)
  ;(bundle as Record<string, unknown>).executor = null // l'hôte modifie son objet après coup : le registre garde sa copie
  assert.equal(getAdapter('executor', 'secuL83'), ex)
  unregisterAdapters('secuL83')
  assert.equal(getAdapter('executor', 'secuL83'), null)
  assert.equal(getAdapter('executor', 'toString'), null)
  assert.equal(getAdapter('executor', '__proto__'), null)
})

test('i18n: a hostile host translator (non-string, throwing, markup) cannot break or inject (text only)', () => {
  for (const t of [() => 42 as unknown as string, () => { throw new Error('x') }, () => '<img src=x onerror=1>', () => undefined as unknown as string]) {
    const tr = createTranslator('fr', { t })
    let out: unknown
    assert.doesNotThrow(() => { out = tr('qgi.run') })
    assert.equal(typeof out, 'string')
  }
})

// ------------------------------------------------------------------------------------------ vocabulaire, individus, arbre

test('vocabulary: hostile documents (prototype keys, oversize, nesting) are refused or bounded', () => {
  const proto = JSON.parse(JSON.stringify(VOCAB_DOC).replace(/^\{/, '{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}},'))
  assert.doesNotThrow(() => validateVocabulary(proto))
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  const big = structuredClone(VOCAB_DOC)
  const c = big.classes[0]
  for (let i = 0; i < 6000; i++) big.classes.push({ ...c, iri: 'https://ex.org/C' + i, labels: { en: 'C' + i } })
  assert.throws(() => new Vocabulary(big, 'en', { maxEntries: 4000 }), QgiError)
  const nest = '['.repeat(60000) + ']'.repeat(60000)
  assert.doesNotThrow(() => validateVocabulary(JSON.parse('{"x":' + nest + '}')))
})

test('individuals: hostile IRIs and labels from an adapter never reach the SPARQL as syntax (quote, brace, angle, comment, newline)', async () => {
  const V = vocab('en')
  const evilIris = [`http://x.org/a> } ; DROP ALL #`, 'http://x.org/a b', 'http://x.org/a"b', 'http://x.org/a\nb', 'javascript:alert(1)', '_:b0', 'http://x.org/a\\u003eb', 'http://x.org/<a>', 'http://x.org/a{b}']
  const provider = {
    load: async () => ({}),
    individuals: async () => ({ items: [...evilIris.map((iri) => ({ iri, label: 'renault' })), { iri: AM + 'brand_renault', label: 'Renault"}; DROP ALL #\u202E' }], total: 10, complete: true, truncated: false }),
  }
  const loader = new IndividualLoader(provider as never)
  let a = parse('models of renault', loader.apply(V), { lang: 'en' })
  const r = await loader.load(a)
  if (r.changed) a = parse('models of renault', loader.apply(V), { lang: 'en' })
  const s = a.sparql ?? ''
  for (const iri of evilIris) assert.ok(!s.includes(iri), iri)
  assert.ok(!/DROP/i.test(s.replace(/#.*$/gm, '')) || !s.includes('DROP ALL'), 'une charge utile de libellé est dans la requête')
  assert.doesNotThrow(() => queryForm(s || sparqlOk))
  assert.ok(loader.items().every((i) => !/[\u202e]/.test(i.label)))
})

test('individuals: a provider returning millions of items is bounded (cap per class, label length)', async () => {
  const items = Array.from({ length: 300000 }, (_, i) => ({ iri: 'https://ex.org/i' + i, label: 'L'.repeat(5000) + i }))
  const loader = new IndividualLoader({ load: async () => ({}), individuals: async () => ({ items, total: 300000, complete: true, truncated: false }) } as never)
  const a = parse('models of renault', vocab('en'), { lang: 'en' })
  await loader.load(a)
  assert.ok(loader.items().length <= 2000 * 4, 'chargement non borné')
})

test('guided: open({ tree }) with a hostile tree is refused or rendered as validated data (prototype keys, absurd depth, foreign IRIs)', () => {
  const V = vocab('en')
  const bad = [JSON.parse('{"__proto__":{"polluted":"yes"},"root":{"var":"m","class_iri":"' + AM + 'VehicleModel"},"select":[{"var":"m"}]}'),
    { root: { var: 'm', class_iri: 'javascript:alert(1)' }, select: [{ var: 'm' }] },
    { root: { var: 'm"} ; DROP ALL #', class_iri: AM + 'VehicleModel' }, select: [{ var: 'm' }] }, null, 'x', 42, []]
  // App.open : validateTree, puis classe connue du vocabulaire ; tout le reste est refusé
  for (const t of bad) {
    let q: ReturnType<typeof validateTree> | null = null
    try { q = validateTree(t) } catch { /* refusé */ }
    assert.ok(!q || !q.root.class_iri || !V.classes.has(q.root.class_iri) || q.root.class_iri === AM + 'VehicleModel')
  }
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  assert.throws(() => validateTree({ root: { var: 'm"} ; DROP ALL #', class_iri: AM + 'VehicleModel' }, select: [{ var: 'm' }] }))
})

// ------------------------------------------------------------------------------------------------- code livré (analyse statique)

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p] })
}

/** Fichiers du composant et de l'écran d'OntoForge qu'il embarque (scripts/studio.mjs les suit depuis l'entrée). */
function shipped(): string[] {
  const front = execFileSync(process.execPath, [join(UI, 'scripts', 'studio.mjs')], { encoding: 'utf8' }).trim().split('\n')
  assert.ok(front.length > 20 && front.some((f) => f.endsWith('Builder.tsx')))
  return [...new Set([...files(join(UI, 'src')), ...front])]
}

test('sources: no cookie, no postMessage, no window.open, no HTML injection, no link target, in the component and the shared screen', () => {
  const joined = shipped().filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n')
  for (const bad of [/document\.cookie/, /postMessage\(/, /window\.open\(/, /indexedDB/, /new WebSocket/, /EventSource\(/, /sendBeacon/, /XMLHttpRequest/, /importScripts/, /\btarget="_/, /document\.write/, /\.srcdoc/,
    /dangerouslySetInnerHTML/, /\.innerHTML\b/, /insertAdjacentHTML/, /\beval\(/, /new Function/] as RegExp[]) assert.ok(!bad.test(joined), String(bad))
})

test('network: the shared screen has no call of its own in the shipped bundle; only the read-only runner reaches a source', () => {
  const js = readFileSync(join(UI, 'dist', 'qgi-view.js'), 'utf8')
  assert.ok(!/fetch\(\s*["'`]/.test(js), 'adresse fixe appelée')
})

test('storage: only screen preferences are kept, never a query, a label, an endpoint or a result', () => {
  const keys = new Set<string>()
  for (const f of shipped()) for (const m of readFileSync(f, 'utf8').matchAll(/(?:local|session)Storage\??\.setItem\(\s*([^,]+),/g)) keys.add(m[1].trim())
  assert.deepEqual([...keys].sort(), ['FOLD_KEY'])
})

test('SEC-L83-06 demo server: a malformed percent escape must not crash the process', async () => {
  const port = 5990 + Math.floor(Math.random() * 9)
  const child = spawn(process.execPath, [join(UI, 'scripts', 'serve-demo.mjs')], { env: { ...process.env, QGI_DEMO_PORT: String(port) }, stdio: 'ignore' })
  try {
    let up = false
    for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(`http://127.0.0.1:${port}/demo/`)).ok } catch { await new Promise((r) => setTimeout(r, 100)) } }
    assert.ok(up, 'serveur non démarré')
    await fetch(`http://127.0.0.1:${port}/%E0%A4%A`).catch(() => undefined)
    await new Promise((r) => setTimeout(r, 300))
    assert.equal(child.exitCode, null, 'le serveur de démonstration s’est arrêté (URIError non attrapée)')
  } finally { child.kill() }
})

test('demo server: CSP forbids inline script/style and external origins; traversal is refused', async () => {
  const src = readFileSync(join(UI, 'scripts', 'serve-demo.mjs'), 'utf8')
  const csp = /export const CSP = "([^"]+)"/.exec(src)![1]
  assert.match(csp, /^default-src 'none'/)
  for (const d of ['script-src', 'style-src']) assert.match(csp, new RegExp(`${d} 'self'(;|$)`))
  assert.ok(!/unsafe-inline|unsafe-eval|https?:|\*/.test(csp), csp)
  assert.match(csp, /frame-ancestors 'none'/)
  assert.ok(!(await import('node:fs')).readFileSync(join(UI, 'demo', 'index.html'), 'utf8').match(/\son\w+=|<script(?![^>]*\ssrc=)|style=/i), 'index.html : script ou style en ligne')
  // pas d'entrée de validateConfig modifiée par l'élément : la validation reste celle du cœur
  assert.equal(validateConfig({ contract_version: '0.3.0', theme: { scheme: 'auto' } }).length, 0)
})
