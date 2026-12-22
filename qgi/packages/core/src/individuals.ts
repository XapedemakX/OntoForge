/**
 * Individus d'une classe lus dans un endpoint : requêtes bornées et lecture des lignes. Référence Python :
 * backend/ontoforge/queries/individuals.py (count_query, page_query, prefix_query, parse_rows). Seules des IRI validées et des
 * motifs de lettres (`accentRegex`) entrent dans le SPARQL ; les lignes reçues sont des données non fiables.
 */
import { CONSTANTS } from './generated/constants.js'
import type { Row } from './executor.js'
import { cpSlice, pyStrip, sortedStr } from './py.js'
import { Terms, defaultPrefixes, validIri } from './tree.js'
import { RDFS, SKOS, accentRegex, localName } from './text.js'
import { individualKey, type IndividualItem, type Vocabulary } from './vocabulary.js'

export const IND = CONSTANTS.individuals
export const SKOS_PREF = SKOS + 'prefLabel'
export const SKOS_ALT = SKOS + 'altLabel'
const MAX_IRI = 500
const NAMEISH = /(display|name|label|title|designation|nom|libelle)/i
const CTRL = /[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g
const FORMAT = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g
const BAD_IRI = /[\x7f-\x9f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/
const LANG = /^([A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*)?$/

export const isNameish = (iri: string): boolean => NAMEISH.test(localName(iri))
/** IRI reçue d'une source : forme valide, bornée, sans caractère invisible. */
export const goodIri = (x: unknown): x is string => typeof x === 'string' && x.length <= MAX_IRI && validIri(x) && !BAD_IRI.test(x)
export const cleanLang = (x: unknown): string => (typeof x === 'string' && LANG.test(x) ? x : '')

export function cleanLabel(s: unknown): string {
  if (typeof s !== 'string') return ''
  return cpSlice(pyStrip(s.replace(FORMAT, '').replace(CTRL, ' ')), 0, IND.max_label_chars)
}

/** La classe puis ses sous-classes triées, bornées. */
export function scopeClasses(v: Vocabulary, cls: string): string[] {
  const rest = v.classes.has(cls) ? sortedStr([...v.down(cls)].filter((x) => x !== cls)) : []
  return [cls, ...rest].slice(0, IND.max_scope_classes)
}

/** Propriétés qui portent le libellé d'un individu de la classe. */
export function labelProps(v: Vocabulary, cls: string): string[] {
  const out = [RDFS + 'label', SKOS_PREF, SKOS_ALT]
  const nav = v.navigation.get(cls)
  for (const a of nav?.attributes ?? []) {
    const kind = nav?.attribute_kinds?.[a] || v.attributes.get(a)?.value_kind || 'other'
    if (kind === 'text' && isNameish(a) && !out.includes(a)) out.push(a)
  }
  return out.slice(0, 8)
}

export const terms = (v: Vocabulary): Terms => new Terms(defaultPrefixes(v))
export const valuesOf = (t: Terms, name: string, iris: readonly string[]): string => `VALUES ?${name} { ${iris.map((i) => t.iri(i)).join(' ')} }`
export const typing = (t: Terms, classes: readonly string[]): string => `${valuesOf(t, 'c', classes)} ?s a ?c . FILTER(isIRI(?s))`

export function countQuery(v: Vocabulary, cls: string): string {
  const t = terms(v)
  const body = `SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE { ${typing(t, scopeClasses(v, cls))} }`
  return t.header() + body + '\n'
}

export function pageQuery(v: Vocabulary, cls: string, offset: number, size: number): string {
  const t = terms(v)
  const n = Math.max(1, Math.min(Math.trunc(size), IND.page_individuals))
  const off = Math.max(0, Math.trunc(offset))
  const body = `SELECT ?s ?p ?l WHERE { { SELECT DISTINCT ?s WHERE { ${typing(t, scopeClasses(v, cls))} } ORDER BY ?s ` +
    `LIMIT ${n} OFFSET ${off} } ${valuesOf(t, 'p', labelProps(v, cls))} ?s ?p ?l . FILTER(isLiteral(?l)) }`
  return t.header() + body + '\n'
}

export function prefixPattern(term: string): string {
  const pats = individualKey(term).split(' ').filter(Boolean).map(accentRegex)
  return pats.length && pats.every(Boolean) ? '^' + pats.join('[^A-Za-z0-9]+') : ''
}

export function prefixQuery(v: Vocabulary, cls: string, term: string, limit: number = IND.prefix_limit): string | null {
  const pat = prefixPattern(term)
  if (!pat) return null
  const t = terms(v)
  const n = Math.max(1, Math.min(Math.trunc(limit), IND.prefix_limit))
  const props = labelProps(v, cls)
  const body = `SELECT ?s ?p ?l WHERE { { SELECT ?s (MIN(STRLEN(STR(?m))) AS ?len) WHERE { ${typing(t, scopeClasses(v, cls))} ` +
    `${valuesOf(t, 'q', props)} ?s ?q ?m . FILTER(isLiteral(?m)) FILTER(REGEX(STR(?m), ${Terms.string(pat)}, "i")) } ` +
    `GROUP BY ?s ORDER BY ?len ?s LIMIT ${n} } ${valuesOf(t, 'p', props)} ?s ?p ?l . FILTER(isLiteral(?l)) }`
  return t.header() + body + '\n'
}

/** Lignes (s, p, l) -> individus {iri, labels, alt_labels?}, dans l'ordre de première apparition. */
export function parseLabelRows(rows: readonly Row[], limit: number = IND.max_complete_ceiling): IndividualItem[] {
  const by = new Map<string, { iri: string; labels: Record<string, string>; alt: Record<string, string[]>; n: number }>()
  for (const r of rows) {
    const iri = r.s?.value
    if (r.s?.type !== 'uri' || !goodIri(iri)) continue
    const text = cleanLabel(r.l?.value)
    if (!text) continue
    const lang = cleanLang(r.l?.['xml:lang'])
    let it = by.get(iri)
    if (!it) {
      if (by.size >= limit) continue
      by.set(iri, (it = { iri, labels: {}, alt: {}, n: 0 }))
    }
    if (it.n >= IND.max_labels_per_individual) continue
    it.n++
    if (r.p?.value !== SKOS_ALT && it.labels[lang] === undefined) it.labels[lang] = text
    else {
      const l = (it.alt[lang] ??= [])
      if (!l.includes(text) && text !== it.labels[lang]) l.push(text)
    }
  }
  return [...by.values()].map(({ iri, labels, alt }) => {
    if (!Object.keys(labels).length && Object.keys(alt).length) {
      const [lg, vals] = Object.entries(alt)[0]
      labels[lg] = vals.shift()!
    }
    const kept = Object.fromEntries(Object.entries(alt).filter(([, x]) => x.length))
    return Object.keys(kept).length ? { iri, labels, alt_labels: kept } : { iri, labels }
  })
}

export function countFromRows(rows: readonly Row[]): number | null {
  const s = rows[0]?.n?.value
  return typeof s === 'string' && /^\s*\+?\d+\s*$/.test(s) ? Number(s) : null
}
