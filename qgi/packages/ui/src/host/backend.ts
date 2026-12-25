/**
 * Les appels de l'écran Requêtes d'OntoForge, servis dans la page. L'écran (frontend/src/screens/queries) parle à
 * `/api/projects/<pid>/query/…` ; dans OntoForge c'est le serveur qui répond, ici c'est ce fichier, avec le vocabulaire lu à
 * l'initialisation, l'analyse de @qgi/core et l'exécuteur en lecture seule du composant (`Runner`). `pid` est la clé d'une instance
 * de <qgi-view>. Formes : backend/ontoforge/api/queries.py et api/akinator.py. Aucun autre appel réseau ne part de l'écran.
 */
import {
  GuessError, KINDS, QgiError, Vocabulary, buildGuessTable, guessStep, guessToGuided, localName, normalizeQ, objectCard, objectPage, parse, toSparql, validateTree, validIri,
  vocabItems, type Analysis, type GuessAnswer, type GuessTable, type PredefinedRegistry, type QueryTree, type Row,
} from '@qgi/core'
import type { QueryStore, Translator, VocabularyProvider } from '../adapters.js'
import type { ResolvedConfig } from '../config.js'
import { detail, type QgiEventType } from '../events.js'
import { safeOutput } from '../hostout.js'
import type { Translate } from '../i18n.js'
import { IndividualLoader } from '../individuals.js'
import { readLibrary, readSaved, saveBody, type Saved } from '../library.js'
import { safeText } from '../results.js'
import { toRunError, type Result, type Runner } from '../run.js'
import { readValues } from '../values.js'

export class HostError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); this.name = 'HostError' }
}

export interface BackendOptions {
  cfg: ResolvedConfig; vocab: Vocabulary; runner: Runner; provider: VocabularyProvider | null; predefined: PredefinedRegistry | null
  store: QueryStore | null; translator: Translator | null; t: Translate; emit: (type: QgiEventType, d: object) => void
}

type Json = Record<string, any>
/** Liste à cocher « est l'un de » : classe proposée en entier jusqu'à ce nombre d'individus (options.py : MAX_VALUES). */
const MAX_OPTIONS = 500
const MAX_GRAPH_NODES = 300
/** traductions connues de l'écran (panneau de code) */
export const OUTPUTS = ['cypher', 'curiosity', 'graphql'] as const
const HTTP: Record<string, number> = { 'invalid-query': 422, 'read-only': 403, timeout: 504, 'rate-limited': 429, unreachable: 502, 'not-configured': 409, 'too-large': 413 }

/** Requête de comptage de l'analyse (search.py::count_query) : la sélection produite, sans sa limite. */
const countOf = (sparql: string): string => {
  const lines = sparql.split('\n')
  return [...lines.filter((l) => l.startsWith('PREFIX ')), 'SELECT (COUNT(*) AS ?total) WHERE {',
    ...lines.filter((l) => !l.startsWith('PREFIX ') && !/^\s*(LIMIT|OFFSET)\s+\d+\s*$/.test(l)), '}', ''].join('\n')
}

type EdgeSpec = [source: string, target: string, property: string]
const edgesOf = (q: QueryTree | null): EdgeSpec[] => (q?.steps ?? []).filter((s) => !s.negated)
  .map((s) => (s.inverse ? [s.to_var, s.from_var, s.property_iri] : [s.from_var, s.to_var, s.property_iri]))

/** Aperçu en graphe (endpoint.py::graph_preview) : nœuds = IRI des colonnes ; arêtes = relations de l'arbre, ligne par ligne. */
export function graphPreview(columns: readonly string[], rows: readonly Row[], spec: readonly EdgeSpec[]) {
  const nodes = new Map<string, { id: string; column: string; label: string }>()
  const edges = new Map<string, { id: string; source: string; target: string; iri: string; label: string }>()
  for (const row of rows) {
    for (const c of columns) {
      const cell = row[c]
      if (cell?.type !== 'uri' || nodes.size >= MAX_GRAPH_NODES || nodes.has(cell.value)) continue
      nodes.set(cell.value, { id: cell.value, column: c, label: safeText(row[c + '_label']?.value ?? localName(cell.value), 200) })
    }
    for (const [a, b, p] of spec) {
      const [x, y] = [row[a]?.value, row[b]?.value]
      if (!x || !y || !nodes.has(x) || !nodes.has(y)) continue
      const id = `${x}|${p}|${y}`
      if (!edges.has(id)) edges.set(id, { id, source: x, target: y, iri: p, label: localName(p) })
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] }
}

export class Backend {
  private readonly o: BackendOptions
  private readonly loader: IndividualLoader
  private readonly known = new Map<string, Promise<{ iri: string; label: string }[]>>()
  private readonly tables = new Map<string, Promise<GuessTable>>()
  private saved: Saved[] = []
  private runs = 0

  constructor(o: BackendOptions) {
    this.o = o
    this.loader = new IndividualLoader(o.provider)
  }

  /** Répond à un appel de l'écran ; lève `HostError` (statut et message localisé), ou `AbortError` si l'appel est annulé. */
  async handle(method: string, path: string, query: URLSearchParams, body: Json, signal?: AbortSignal): Promise<unknown> {
    try {
      return await this.route(method, path, query, body, signal)
    } catch (e) {
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
      throw this.error(e)
    }
  }

  private route(method: string, path: string, q: URLSearchParams, b: Json, signal?: AbortSignal): unknown {
    switch (method + ' ' + path) {
      case 'GET /query/suggest': return q.get('class') ? this.classView(q.get('class')!) : this.roots()
      case 'POST /query/build': return this.build(b.guided)
      case 'POST /query/run': return this.run(b, signal)
      case 'GET /query/values': return this.values(q.get('class'), q.get('property'), q.get('q') ?? '', signal)
      case 'GET /query/options': return this.options(q.get('class'), q.get('property'), q.get('q') ?? '')
      case 'GET /query/search/vocab': return vocabItems(this.o.vocab, this.o.cfg.languages.labels, this.o.cfg.limits.max_vocabulary)
      case 'POST /query/search/parse': return this.analyse(b, signal).then((r) => r.out)
      case 'POST /query/search/live': return this.live(b, signal)
      case 'POST /query/individuals': return this.individuals(b, signal)
      case 'POST /query/object': return this.object(b, signal)
      case 'POST /query/akinator/step': return this.guess(b, signal)
      case 'GET /query/predefined': return this.predefined()
      case 'GET /queries/saved': return this.list()
      case 'POST /queries/saved': return this.save(b)
      case 'POST /queries/translate': return this.translate({ sparql: String(b.sparql ?? '') })
    }
    const pre = /^\/query\/predefined\/([^/]+)\/run$/.exec(path)
    if (pre && method === 'POST') return this.runPredefined(decodeURIComponent(pre[1]), b, signal)
    const one = /^\/queries\/saved\/([^/]+)$/.exec(path)
    if (one && method === 'PUT') return this.save(b, decodeURIComponent(one[1]))
    if (one && method === 'DELETE') return this.remove(decodeURIComponent(one[1]))
    throw new HostError(404, this.o.t('qgi.err.not-configured'), 'not-configured')
  }

  private error(e: unknown): HostError {
    if (e instanceof HostError) return e
    if (e instanceof GuessError && e.reason !== 'source') return new HostError(422, e.message, 'invalid-query') // phrase du cœur, sans texte distant
    const r = toRunError(e) ?? { code: 'internal' as const, status: null }
    // SEC-L83 : jamais le texte de la source, seulement le message du composant pour le code
    return new HostError(HTTP[r.code] ?? 500, this.o.t('qgi.err.' + r.code), r.code)
  }

  // ------------------------------------------------------------------------------------------------ exécution
  private async execute(sparql: string, limit: number, timeoutMs: number, endpointId: string | null, live: boolean, signal?: AbortSignal): Promise<Result> {
    const id = `r${++this.runs}`
    this.o.emit('qgi-run-start', detail.runStart(id, live))
    try {
      const r = await this.o.runner.run(sparql, { limit, timeoutMs, endpointId, signal })
      // textes affichés : contrôles et marques bidirectionnelles remplacés (SEC-L83-05)
      const rows = r.rows.map((row) => Object.fromEntries(Object.entries(row).map(([c, x]) => [c, { ...x, value: safeText(x.value, 10_000) }])))
      const out = { ...r, rows }
      if (!live) this.o.emit('qgi-results', detail.results(id, out))
      return out
    } catch (e) {
      if (!signal?.aborted) {
        const he = this.error(e)
        this.o.emit('qgi-error', detail.error(id, he.code ?? 'internal', he.message, he.status))
      }
      throw e
    }
  }

  private shape(r: Result, sparql: string, tree: QueryTree | null, endpointId: string | null) {
    return {
      columns: r.columns, rows: r.rows, truncated: r.truncated, boolean: r.boolean, sparql, endpoint_id: endpointId ?? 'main',
      elapsed_ms: Math.round(r.elapsed_ms ?? 0), graph: graphPreview(r.columns, r.rows, edgesOf(tree)),
    }
  }

  private endpoint(b: Json): string | null {
    return this.o.runner.registry ? (typeof b.endpoint_id === 'string' ? b.endpoint_id : this.o.runner.defaultEndpoint) : null
  }

  private async run(b: Json, signal?: AbortSignal) {
    const tree = b.guided ? validateTree(b.guided) : null
    const rows = this.o.cfg.limits.rows
    const limit = Math.max(1, tree ? Math.min(Number(b.limit) || rows, tree.limit || rows) : Number(b.limit) || rows)
    const sparql = tree ? toSparql(tree, this.loader.apply(this.o.vocab)) : String(b.sparql ?? '')
    const ep = this.endpoint(b)
    this.o.emit('qgi-query-change', detail.queryChange({ mode: tree ? 'guided' : 'free', tree, sparql }))
    return this.shape(await this.execute(sparql, limit, this.o.cfg.limits.timeout_s * 1000, ep, false, signal), sparql, tree, ep)
  }

  // ------------------------------------------------------------------------------------------------ vocabulaire
  private view(): Vocabulary { return this.o.vocab.withLang(this.o.cfg.languages.labels) }
  private count(v: Vocabulary, c: string): number { return v.classes.get(c)?.known_individuals ?? 0 }

  private roots() {
    const v = this.view()
    const classes = [...v.classes].map(([iri, c]) => ({ iri, label: v.label(iri), parents: c.parents ?? [], known: this.count(v, iri) }))
    return { classes: classes.sort((a, b) => a.label.localeCompare(b.label) || (a.iri < b.iri ? -1 : 1)) }
  }

  private classView(c: string) {
    const v = this.view()
    const cv = v.forClass(c)
    const ent = (iri: string) => ({ iri, label: v.label(iri) })
    const rel = (e: (typeof cv.outgoing)[number], direction: 'out' | 'in') => ({
      iri: e.iri, label: e.label, direction, inverse: direction === 'in', inherited_from: null, untyped: false, note: null, required: false, max_count: null,
      targets: e.targets.map((x) => ({ iri: x.iri, label: v.label(x.iri), direct: x.direct, known: this.count(v, x.iri) })), targets_restricted: e.targets_restricted,
    })
    return {
      class: c, label: v.label(c), ancestors: v.ancestors(c).map(ent), subclasses: [...v.down(c)].filter((x) => x !== c).sort().map(ent),
      outgoing: cv.outgoing.map((e) => rel(e, 'out')), incoming: cv.incoming.map((e) => rel(e, 'in')),
      data_properties: cv.data_properties.map((d) => ({ iri: d.iri, label: d.label, value_kind: d.value_kind, filter_kinds: KINDS[d.value_kind] ?? KINDS.other, required: false, max_count: null })),
    }
  }

  /** Individus d'une classe assez petite pour être cochée ; [] au-delà (la liste vient alors de `values`). Gardés pour la session. */
  private individualsOf(c: string): Promise<{ iri: string; label: string }[]> {
    let p = this.known.get(c)
    if (!p) {
      const read = this.o.provider?.individuals
      const n = this.count(this.o.vocab, c)
      p = !read || n > MAX_OPTIONS ? Promise.resolve([]) : read.call(this.o.provider, { classIri: c }).then((r) => (Array.isArray(r?.items) ? r.items : [])
        .filter((i) => validIri(i?.iri)).slice(0, MAX_OPTIONS).map((i) => ({ iri: i.iri, label: safeText(String(i.label || localName(i.iri)), 200) })))
      this.known.set(c, p)
      p.catch(() => this.known.delete(c))
    }
    return p
  }

  private async options(c: string | null, prop: string | null, text: string) {
    const v = this.view()
    if (!c || !v.classes.has(c)) throw new QgiError('unknown-class', 'class')
    let all: { value: string; label: string; is_iri: boolean }[] = []
    if (!prop) all = (await this.individualsOf(c)).map((i) => ({ value: i.iri, label: i.label, is_iri: true }))
    else {
      const seen = new Set<string>()
      for (const l of v.literals) if (l.property === prop && !seen.has(l.value)) { seen.add(l.value); all.push({ value: l.value, label: safeText(l.value, 200), is_iri: false }) }
    }
    const needle = text.trim().toLowerCase()
    if (needle) all = all.filter((x) => x.label.toLowerCase().includes(needle) || x.value.toLowerCase().includes(needle))
    all.sort((a, b) => a.label.localeCompare(b.label))
    return { kind: prop ? 'data' : 'class', known_count: all.length, enumerated: false, values: all.slice(0, MAX_OPTIONS), truncated: all.length > MAX_OPTIONS }
  }

  private async values(c: string | null, prop: string | null, text: string, signal?: AbortSignal) {
    const p = this.o.provider
    if (!c || !p?.values) return { values: [], truncated: false }
    if (!prop && !text && this.count(this.o.vocab, c) <= MAX_OPTIONS) return { values: [], truncated: false } // déjà rendus par `options`
    const r = readValues(await p.values({ classIri: c, propertyIri: prop ?? undefined, q: text, signal }))
    return { values: r.values.map((x) => ({ value: x.value, label: x.label, is_iri: x.isIri })), truncated: r.truncated }
  }

  // ------------------------------------------------------------------------------------------------ phrase
  private async analyse(b: Json, signal?: AbortSignal): Promise<{ a: Analysis; out: Json }> {
    const { cfg, vocab } = this.o
    if (b.refresh_individuals) { this.loader.clear(); this.known.clear() }
    const text = String(b.text ?? '').slice(0, cfg.limits.max_text)
    const opts = { lang: cfg.languages.labels, msgLang: cfg.languages.ui === 'fr' ? 'fr' : 'en', limit: cfg.limits.live_rows, picks: b.picks as Record<string, string> | undefined }
    let a = parse(text, this.loader.apply(vocab), opts)
    if (a.individual_requests.length && this.loader.available) {
      // une classe illisible n'empêche pas la réponse : le repli par texte s'applique (queries.py::_parse)
      const got = await this.loader.load(a, signal).catch((e) => { if (signal?.aborted) throw e; return null })
      for (const r of got?.reports ?? []) this.o.emit('qgi-individuals-loaded', detail.individualsLoaded(r.class, r.count, r.total, r.complete, r.cached))
      a = parse(text, this.loader.apply(vocab), opts)
    }
    for (const c of a.individual_choices) this.o.emit('qgi-individual-ambiguous', detail.individualAmbiguous(c.text, c.class, c.candidates.length))
    this.o.emit('qgi-query-change', detail.queryChange({ mode: 'search', text, tree: a.tree_logic ?? a.tree, sparql: a.sparql, unmatched: a.unmatched }))
    return {
      a, out: {
        tokens: a.tokens, guided: a.tree, guided_tree: a.tree_logic, sparql: a.sparql, unmatched: a.unmatched, widened: a.widened,
        notes: a.notes.map((n) => n.text), notes_detail: a.notes, individual_requests: a.individual_requests, individual_choices: a.individual_choices,
      },
    }
  }

  private async live(b: Json, signal?: AbortSignal) {
    const { a, out } = await this.analyse(b, signal)
    out.result = out.run_error = null
    if (!a.sparql) return out
    const { limits } = this.o.cfg
    const ep = this.endpoint(b)
    // Entrée et bouton : délai normal ; la frappe annule d'elle-même l'exécution précédente
    const ms = limits.timeout_s * 1000
    try {
      const r = await this.execute(a.sparql, limits.live_rows, ms, ep, false, signal)
      let total: number | null = r.rows.length
      // la requête porte déjà LIMIT : une réponse pleine peut en cacher d'autres
      if (r.truncated || r.rows.length >= limits.live_rows) {
        const c = await this.o.runner.run(countOf(a.sparql), { limit: 1, timeoutMs: ms, endpointId: ep, signal }).catch((e) => { if (signal?.aborted) throw e; return null })
        const n = Number(c?.rows[0]?.total?.value)
        total = c && Number.isInteger(n) ? n : null
      }
      out.result = { ...this.shape(r, a.sparql, a.tree, ep), total, truncated: total === null || total > r.rows.length }
    } catch (e) {
      if (signal?.aborted) throw e
      const he = this.error(e)
      out.run_error = { status: he.status, message: he.message }
    }
    return out
  }

  private async individuals(b: Json, signal?: AbortSignal) {
    const c = String(b.class ?? '')
    if (!this.o.vocab.classes.has(c)) throw new QgiError('unknown-class', 'class')
    const q = String(b.q ?? '').trim().slice(0, 200)
    const limit = Math.max(1, Math.min(Number(b.limit) || 20, 50))
    const term = { class: c, terms: q ? [q] : [] }
    if (this.loader.available) await this.loader.load({ individual_requests: [term] } as unknown as Analysis, signal)
    const v = this.loader.apply(this.o.vocab).withLang(this.o.cfg.languages.labels)
    const set = v.loadedSet(c)
    const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const needle = fold(q)
    const all = (set?.items ?? []).map((i) => ({ iri: i.iri, label: v.itemLabel(i) }))
    const items = all.filter((i) => !needle || fold(i.label).split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(needle)) || fold(i.label).startsWith(needle)).slice(0, limit)
    return { class: c, items, total: set?.total ?? items.length, loaded: all.length, complete: !!set?.complete, truncated: items.length >= limit, cached: false, threshold: 0 }
  }

  /** Fiche d'un objet (queries.py::object_card) : textes nettoyés par le cœur ; aucun évènement d'exécution, ce n'est pas la requête de l'utilisateur. */
  private async object(b: Json, signal?: AbortSignal) {
    const v = this.view()
    const iri = String(b.iri ?? '')
    const ep = this.endpoint(b)
    const run = (q: string, limit: number) => this.o.runner.run(q, { limit, timeoutMs: this.o.cfg.limits.timeout_s * 1000, endpointId: ep, signal })
    if (b.property) return objectPage(v, iri, String(b.property), b.direction === 'in' ? 'in' : 'out', Number(b.offset) || 0, run)
    const card = await objectCard(v, iri, run, (e) => { if (signal?.aborted) throw e; return this.error(e).message })
    return { ...card, endpoint_id: ep ?? 'main' }
  }

  // ------------------------------------------------------------------------------------------------ Devinette
  private async guess(b: Json, signal?: AbortSignal) {
    const v = this.view()
    const cls = String(b.class ?? '')
    if (!v.classes.has(cls)) throw new QgiError('unknown-class', 'class')
    const ui = this.o.cfg.languages.ui === 'fr' ? 'fr' : 'en'
    const ep = this.endpoint(b)
    const key = `${ep}|${cls}`
    if (b.refresh) this.tables.delete(key)
    const cached = this.tables.has(key)
    if (!cached) {
      // la lecture sert à toute la partie : elle n'est pas liée au signal d'un seul appel
      const p = buildGuessTable(v, cls, this.o.runner.asExecutor(ep), { lang: v.lang })
      this.tables.set(key, p)
      p.catch(() => this.tables.delete(key))
    }
    const table = await this.tables.get(key)!
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
    const nav = v.navigation.get(cls)
    const props = new Set([...(nav?.attributes ?? []), ...(nav?.outgoing ?? []).filter((e) => !e.inverse).map((e) => e.property)])
    const answers: GuessAnswer[] = (Array.isArray(b.answers) ? b.answers : []).map((x: Json) => {
      if (!['yes', 'no', 'unknown'].includes(x?.a)) throw new QgiError('invalid-query', 'answer')
      return { q: normalizeQ(x.q ?? {}, new Set(v.classes.keys()), props), a: x.a }
    })
    const step = guessStep(table, answers, ui)
    const g = guessToGuided(cls, answers, table, v.down(cls).size > 1)
    let guided: unknown = g.guided
    let sparql: string | null = null
    try { sparql = toSparql(guided, v) } catch { guided = null }
    return { ...step, class: cls, class_label: v.label(cls), cached, guided, sparql, inexpressible: g.skipped }
  }

  // ------------------------------------------------------------------------------------------------ requête en construction et traductions
  private async build(guided: unknown) {
    const tree = validateTree(guided)
    const sparql = toSparql(tree, this.loader.apply(this.o.vocab))
    this.o.emit('qgi-query-change', detail.queryChange({ mode: 'guided', tree, sparql }))
    return { sparql, supported: true, warnings: [], ...(await this.translate({ tree, sparql })) }
  }

  private async translate(input: { tree?: unknown; sparql: string }) {
    const out: Json = { cypher: null, curiosity: null, graphql: null, notes: [] as string[], lossy: false }
    const tr = this.o.translator
    if (!tr) return out
    const declared = tr.outputs()
    for (const id of OUTPUTS) {
      if (!Array.isArray(declared) || !declared.includes(id)) continue
      const r = safeOutput(await tr.translate(input, { output: id }).catch(() => null), id)
      out[id] = r.text
      for (const n of r.notes) if (!out.notes.includes(n)) out.notes.push(n)
      out.lossy ||= r.lossy === true
    }
    return out
  }

  // ------------------------------------------------------------------------------------------------ requêtes prêtes à l'emploi et bibliothèque
  private predefined() {
    const reg = this.o.predefined
    const lang = this.o.cfg.languages.ui
    const endpoints = this.o.runner.endpoints(lang).map((e) => ({ ...e, kind: 'sparql-http' }))
    if (!reg) return { configured: false, queries: [], endpoints, default_endpoint: null }
    const queries = reg.list({ lang }).map((q) => ({
      ...q, pinned_endpoint: q.endpoint !== null,
      parameters: reg.form(q.id, lang).fields.map((f) => ({
        name: f.name, type: f.type, label: f.label, description: f.description, required: f.required, default: f.default,
        datatype: f.input === 'datetime' ? 'http://www.w3.org/2001/XMLSchema#dateTime' : null,
        constraints: { min_length: f.minLength, max_length: f.maxLength, min: f.min, max: f.max, integer: f.step === 1, choices: f.options, vocabulary: f.vocabulary },
      })),
    }))
    return { configured: true, queries, endpoints, default_endpoint: this.o.runner.defaultEndpoint }
  }

  private async runPredefined(id: string, b: Json, signal?: AbortSignal) {
    const reg = this.o.predefined
    if (!reg) throw new QgiError('not-configured', 'predefined')
    const pinned = reg.list().find((q) => q.id === id)?.endpoint ?? null
    const ep = pinned ?? this.endpoint({ endpoint_id: b.endpoint ?? undefined })
    const { limits } = this.o.cfg
    const sparql = reg.bind(id, b.values ?? {})
    return { ...this.shape(await this.execute(sparql, limits.rows, limits.timeout_s * 1000, ep, false, signal), sparql, null, ep), predefined_id: id }
  }

  private static row(s: Saved) {
    return { id: s.id, name: s.name, description: s.description, guided: s.tree, sparql: s.sparql, created_at: s.updated ?? '', updated_at: s.updated ?? '' }
  }

  private async list() {
    this.saved = readLibrary(await this.o.store?.list?.()).items
    return this.saved.map(Backend.row)
  }

  private async save(b: Json, id?: string) {
    const { store, cfg } = this.o
    if (!store?.save || !cfg.library.editable || store.writable === false) throw new QgiError('not-configured', 'store')
    const body = saveBody(String(b.name ?? ''), { tree: b.guided ?? null, sparql: typeof b.sparql === 'string' ? b.sparql : null }, id)
    const r = (await store.save(body as Parameters<NonNullable<QueryStore['save']>>[0])) as Json | null
    const s = readSaved({ ...body, ...(r && typeof r === 'object' ? r : {}) })
    this.o.emit('qgi-save', detail.save(s?.id ?? null, body.name, (body.tree as object | null) ?? null, body.sparql))
    return s ? Backend.row(s) : { id: '', name: body.name, guided: null, sparql: null, created_at: '', updated_at: '' }
  }

  private async remove(id: string) {
    const { store, cfg } = this.o
    if (!store?.remove || !cfg.library.editable || !this.saved.some((s) => s.id === id)) throw new QgiError('not-configured', 'store')
    await store.remove(id)
    return { deleted: true }
  }
}

// ---------------------------------------------------------------------------------------------------- registre des instances
const INSTANCES = new Map<string, Backend>()
export function openInstance(pid: string, b: Backend): () => void {
  INSTANCES.set(pid, b)
  return () => { if (INSTANCES.get(pid) === b) INSTANCES.delete(pid) }
}
export const instance = (pid: string): Backend | undefined => INSTANCES.get(pid)
