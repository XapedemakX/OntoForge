/**
 * Fournisseur de vocabulaire branché sur un endpoint SPARQL : vocabulaire issu de l'initialisation, individus d'une classe et
 * valeurs d'un attribut lus à la demande. Forme : `VocabularyProvider` de qgi/contracts/adapters.md.
 */
import type { Executor, Row, SignalLike } from './executor.js'
import { QgiError } from './errors.js'
import { IND, cleanLabel, countFromRows, countQuery, pageQuery, parseLabelRows, prefixPattern, prefixQuery, scopeClasses, terms, typing } from './individuals.js'
import { Terms, validIri } from './tree.js'
import { Vocabulary, type VocabularyDocument } from './vocabulary.js'

export interface ProviderOptions {
  /** classe chargée en entier jusqu'à ce nombre d'individus ; au-delà, recherche par début de mot */
  maxComplete?: number
  timeoutMs?: number
}
export interface IndividualsAnswer { items: { iri: string; label: string }[]; total: number; complete: boolean; truncated: boolean }
export interface ValuesAnswer { values: { value: string; label: string; is_iri: boolean; lang?: string }[]; truncated: boolean }

const PAGE_ROWS = 5000
const MAX_VALUES = 50

export function sparqlVocabulary(ex: Executor, doc: VocabularyDocument, o: ProviderOptions = {}) {
  const maxComplete = Math.max(IND.max_complete_min, Math.min(o.maxComplete ?? 5000, IND.max_complete_ceiling))
  const views = new Map<string, Vocabulary>()
  let lang = 'fr'
  const view = () => { let v = views.get(lang); if (!v) views.set(lang, (v = new Vocabulary(doc, lang))); return v }
  const run = async (q: string, limit: number, signal?: SignalLike) => ex.run(q, { limit, timeoutMs: o.timeoutMs ?? 20_000, signal })
  const named = (v: Vocabulary, rows: readonly Row[], limit?: number) => parseLabelRows(rows, limit).map((i) => ({ iri: i.iri, label: v.itemLabel(i) }))

  return {
    async load(opts: { lang: string; signal?: SignalLike }): Promise<VocabularyDocument> {
      lang = opts.lang || lang
      return doc
    },
    async individuals(q: { classIri: string; q?: string; limit?: number; refresh?: boolean; signal?: SignalLike }): Promise<IndividualsAnswer> {
      const v = view()
      if (!v.classes.has(q.classIri)) throw new QgiError('unknown-class', 'Classe inconnue du vocabulaire.')
      if (q.q !== undefined) {
        const sparql = prefixQuery(v, q.classIri, q.q, q.limit)
        if (!sparql) return { items: [], total: 0, complete: false, truncated: false }
        const items = named(v, (await run(sparql, PAGE_ROWS, q.signal)).rows, IND.prefix_limit)
        return { items, total: items.length, complete: false, truncated: items.length >= IND.prefix_limit }
      }
      const total = countFromRows((await run(countQuery(v, q.classIri), 1, q.signal)).rows)
      if (total === null) throw new QgiError('internal', 'Comptage des individus illisible.')
      if (total > maxComplete) return { items: [], total, complete: false, truncated: true }
      const items = new Map<string, { iri: string; label: string }>()
      let complete = true
      let step: number = IND.page_individuals
      for (let off = 0; off < total;) {
        const r = await run(pageQuery(v, q.classIri, off, step), PAGE_ROWS, q.signal)
        if (r.truncated) {
          if (step <= 25) { complete = false; break }
          step = Math.floor(step / 2)
          continue
        }
        for (const it of named(v, r.rows)) if (!items.has(it.iri)) items.set(it.iri, it)
        off += step
      }
      return { items: [...items.values()], total, complete, truncated: !complete }
    },
    async values(q: { classIri?: string; propertyIri?: string; q: string; signal?: SignalLike }): Promise<ValuesAnswer> {
      const v = view()
      if (!q.propertyIri) {
        if (!q.classIri || !v.classes.has(q.classIri) || !q.q) return { values: [], truncated: false }
        const r = await this.individuals({ classIri: q.classIri, q: q.q, signal: q.signal })
        return { values: r.items.map((i) => ({ value: i.iri, label: i.label, is_iri: true })), truncated: r.truncated }
      }
      if (!validIri(q.propertyIri) || !v.attributes.has(q.propertyIri)) return { values: [], truncated: false }
      const t = terms(v)
      const scope = q.classIri && v.classes.has(q.classIri) ? typing(t, scopeClasses(v, q.classIri)) + ' ' : ''
      const pat = q.q ? prefixPattern(q.q) : ''
      const body = `SELECT DISTINCT ?v WHERE { ${scope}?s ${t.iri(q.propertyIri)} ?v . FILTER(isLiteral(?v)) ${pat ? `FILTER(REGEX(STR(?v), ${Terms.string(pat)}, "i")) ` : ''}} LIMIT ${MAX_VALUES + 1}`
      const r = await run(t.header() + body, MAX_VALUES + 1, q.signal)
      const out: ValuesAnswer['values'] = []
      for (const row of r.rows.slice(0, MAX_VALUES)) {
        const value = row.v?.value
        const label = cleanLabel(value)
        if (value && label) out.push({ value, label, is_iri: false, ...(row.v['xml:lang'] ? { lang: row.v['xml:lang'] } : {}) })
      }
      return { values: out, truncated: r.rows.length > MAX_VALUES }
    },
  }
}
