/**
 * Fiche d'un objet (L100) : tout ce que la source interrogée dit d'une ressource, en quatre ou cinq requêtes de lecture. Référence
 * Python : backend/ontoforge/queries/objects.py (mêmes requêtes au caractère près, même lecture). L'IRI est validée puis écrite par
 * `Terms` ; les lignes reçues sont des données non fiables : IRI revalidées, textes nettoyés et bornés.
 */
import { QgiError } from './errors.js'
import type { Row, Term } from './executor.js'
import { SKOS_ALT, SKOS_PREF, cleanLabel, cleanLang, goodIri, isNameish, terms } from './individuals.js'
import { cmpTuple, cpSlice, pyRstrip, pyStrip, sortedStr } from './py.js'
import { OWL, RDF, RDFS } from './text.js'
import type { Terms } from './tree.js'
import type { Iri, Vocabulary } from './vocabulary.js'

export const OBJECT_FACTS_LIMIT = 400
export const OBJECT_GROUPS_LIMIT = 40
export const OBJECT_ITEMS_PER_GROUP = 6
export const OBJECT_PAGE = 30
const MAX_OFFSET = 10_000
const MAX_VALUE = 2000
const TYPE = RDF + 'type'
/** Prédicats usuels, absents des ontologies métier : libellé fr / en. */
const STANDARD = new Map<string, readonly [string, string]>([
  [RDFS + 'label', ['Libellé', 'Label']], [RDFS + 'comment', ['Description', 'Description']],
  [RDFS + 'seeAlso', ['Voir aussi', 'See also']], [RDFS + 'isDefinedBy', ['Défini par', 'Defined by']],
  [SKOS_PREF, ['Libellé préféré', 'Preferred label']], [SKOS_ALT, ['Autre libellé', 'Alternative label']],
  [OWL + 'sameAs', ['Identique à', 'Same as']],
])

export type ObjectDirection = 'out' | 'in'
export interface ObjectType { iri: Iri; label: string; known: boolean }
export interface ObjectValue { value: string; lang: string | null; datatype: string | null }
export interface ObjectAttribute { iri: Iri; label: string; known: boolean; values: ObjectValue[] }
export interface ObjectRef { iri: Iri; label: string; type: { iri: Iri; label: string } | null }
export interface ObjectLinks { direction: ObjectDirection; iri: Iri; label: string; known: boolean; count: number; anonymous: number; items: ObjectRef[] }
export interface ObjectCard {
  iri: Iri; label: string; types: ObjectType[]; attributes: ObjectAttribute[]; facts_truncated: boolean
  links: ObjectLinks[]; links_truncated: boolean; links_error: string | null; found: boolean
}
export interface ObjectPageResult { iri: Iri; property: Iri; direction: ObjectDirection; offset: number; next: number | null; items: ObjectRef[] }
export type ObjectExecute = (sparql: string, limit: number) => Promise<{ rows: Row[]; truncated: boolean }>

/** IRI acceptée pour un objet : valide, bornée, absolue. */
export const objectIri = (x: unknown): x is Iri => goodIri(x) && x.includes(':')

// ---------------------------------------------------------------------------------------------------------- requêtes

function factsQuery(v: Vocabulary, iri: Iri): string {
  const t = terms(v)
  const body = `SELECT DISTINCT ?p ?v WHERE { ${t.iri(iri)} ?p ?v . FILTER(isLiteral(?v) || ?p = ${t.iri(TYPE)}) } ORDER BY ?p ?v`
  return t.header() + body + '\n'
}

function countsQuery(v: Vocabulary, iri: Iri): string {
  const t = terms(v)
  const o = t.iri(iri)
  const body = `SELECT ?d ?p ?b (COUNT(DISTINCT ?x) AS ?n) WHERE { { ${o} ?p ?x . FILTER(!isLiteral(?x)) BIND("out" AS ?d) } UNION ` +
    `{ ?x ?p ${o} . BIND("in" AS ?d) } FILTER(?p != ${t.iri(TYPE)}) BIND(isBlank(?x) AS ?b) } GROUP BY ?d ?p ?b ORDER BY ?d ?p ?b`
  return t.header() + body + '\n'
}

/** Relation inverse déclarée par l'ontologie, dans un sens ou dans l'autre. */
function inverseOf(v: Vocabulary, prop: Iri): Iri | null {
  let q = v.relations.get(prop)?.inverse_of || null
  if (!q) for (const [i, e] of v.relations) if (e.inverse_of === prop) { q = i; break }
  return q && q !== prop && objectIri(q) ? q : null
}

/** Motif d'un lien ; un lien entrant déjà enregistré dans l'autre sens est montré parmi les sortants, donc écarté ici. */
function link(v: Vocabulary, t: Terms, iri: Iri, prop: Iri, direction: ObjectDirection): string {
  if (direction !== 'in') return `${t.iri(iri)} ${t.iri(prop)} ?x .`
  const q = inverseOf(v, prop)
  return `?x ${t.iri(prop)} ${t.iri(iri)} .` + (q ? ` FILTER NOT EXISTS { ${t.iri(iri)} ${t.iri(q)} ?x }` : '')
}

function recountQuery(v: Vocabulary, iri: Iri, props: readonly Iri[]): string {
  const t = terms(v)
  const parts = props.map((p, k) => `{ { SELECT (COUNT(DISTINCT ?x) AS ?n) WHERE { ${link(v, t, iri, p, 'in')} FILTER(isIRI(?x)) } } BIND(${k} AS ?k) }`)
  return t.header() + 'SELECT ?k ?n WHERE { ' + parts.join(' UNION ') + ' } ORDER BY ?k\n'
}

function itemsQuery(v: Vocabulary, iri: Iri, groups: readonly ObjectLinks[]): string {
  const t = terms(v)
  const parts = groups.map((g, k) => `{ { SELECT DISTINCT ?x WHERE { ${link(v, t, iri, g.iri, g.direction)} FILTER(isIRI(?x)) } ` +
    `ORDER BY ?x LIMIT ${OBJECT_ITEMS_PER_GROUP} } BIND(${k} AS ?k) }`)
  return t.header() + 'SELECT ?k ?x WHERE { ' + parts.join(' UNION ') + ' } ORDER BY ?k ?x\n'
}

function pageQuery(v: Vocabulary, iri: Iri, prop: Iri, direction: ObjectDirection, offset: number): string {
  const t = terms(v)
  const body = `SELECT DISTINCT ?x WHERE { ${link(v, t, iri, prop, direction)} FILTER(isIRI(?x)) } ORDER BY ?x LIMIT ${OBJECT_PAGE + 1} OFFSET ${offset}`
  return t.header() + body + '\n'
}

/** Prédicats qui portent un nom : rdfs:label, skos:prefLabel, puis les attributs textuels « nom » du vocabulaire. */
const nameProps = (v: Vocabulary): Iri[] => v.cached('objects.names', () =>
  [...new Set([RDFS + 'label', SKOS_PREF, ...[...v.attributes].filter(([a, e]) => e.value_kind === 'text' && isNameish(a)).map(([a]) => a)])].slice(0, 12))

function namesQuery(v: Vocabulary, iris: readonly Iri[]): string {
  const t = terms(v)
  const props = [...nameProps(v), TYPE].map((p) => t.iri(p)).join(' ')
  return t.header() + `SELECT ?s ?p ?v WHERE { VALUES ?s { ${iris.map((i) => t.iri(i)).join(' ')} } VALUES ?p { ${props} } ?s ?p ?v } ORDER BY ?s ?p ?v\n`
}

// ---------------------------------------------------------------------------------------------------------- lecture

const uri = (c: Term | undefined): Iri | null => (c?.type === 'uri' && objectIri(c.value) ? c.value : null)
const LINES = /\r\n|[\n\r\x0b\x0c\x1c-\x1e\x85\u2028\u2029]/
const CTRL = /[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g
const FORMAT = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g
const text = (s: unknown): string => (typeof s !== 'string' ? ''
  : cpSlice(pyStrip(cpSlice(s, 0, MAX_VALUE * 2).split(LINES).map((x) => pyRstrip(x.replace(FORMAT, '').replace(CTRL, ' '))).join('\n')), 0, MAX_VALUE))
type Names = Map<Iri, Map<string, string>>
const pick = (m: Map<string, string>, lang: string): string => m.get(lang) || m.get('en') || m.get('') || [...m.values()][0] || ''
const digits = (c: Term | undefined): number | null => (typeof c?.value === 'string' && /^\d{1,15}$/.test(c.value) ? Number(c.value) : null)

/** Types utiles, les plus précis : owl:, rdf: et rdfs: seulement s'il n'y a rien d'autre. */
function shownTypes(v: Vocabulary, types: readonly Iri[]): ObjectType[] {
  const ts = [...new Set(types)]
  const own = ts.filter((x) => ![OWL, RDFS, RDF].some((m) => x.startsWith(m)))
  const business = own.length ? own : ts
  const all = business.filter((x) => v.classes.has(x))
  const known = all.filter((x) => !all.some((y) => x !== y && v.ancestors(y).includes(x)))
    .map((x, i) => ({ x, k: [v.label(x), i] })).sort((a, b) => cmpTuple(a.k, b.k)).map((e) => e.x)
  return [...known, ...sortedStr(business.filter((x) => !v.classes.has(x)))].map((x) => ({ iri: x, label: v.label(x), known: v.classes.has(x) }))
}

function bestName(v: Vocabulary, names: Names | undefined, iri: Iri): string {
  for (const p of nameProps(v)) { const m = names?.get(p); if (m?.size) return pick(m, v.lang) }
  return v.label(iri)
}

function propView(v: Vocabulary, p: Iri): { iri: Iri; label: string; known: boolean } {
  const std = STANDARD.get(p)
  if (std && !v.entity(p)) return { iri: p, label: std[v.lang === 'en' ? 1 : 0], known: true }
  return { iri: p, label: v.label(p), known: v.relations.has(p) || v.attributes.has(p) }
}
const order = (e: { iri: Iri; label: string; known: boolean }): (string | boolean)[] => [!e.known, !STANDARD.has(e.iri), e.label.toLowerCase(), e.iri]
const addName = (names: Names, p: Iri, lang: string, label: string): void => {
  const m = names.get(p) ?? new Map<string, string>()
  if (!m.has(lang)) m.set(lang, label)
  names.set(p, m)
}

function readFacts(v: Vocabulary, iri: Iri, rows: readonly Row[]): Pick<ObjectCard, 'label' | 'types' | 'attributes'> {
  const types: Iri[] = []
  const attrs = new Map<Iri, ObjectAttribute>()
  const names: Names = new Map()
  for (const r of rows) {
    const p = uri(r.p)
    if (!p) continue
    if (p === TYPE) { const c = uri(r.v); if (c) types.push(c); continue }
    const value = text(r.v?.value)
    if (!r.v || r.v.type === 'uri' || !value) continue
    const lang = cleanLang(r.v['xml:lang'])
    let a = attrs.get(p)
    if (!a) attrs.set(p, (a = { ...propView(v, p), values: [] }))
    a.values.push({ value, lang: lang || null, datatype: objectIri(r.v.datatype) ? r.v.datatype : null })
    addName(names, p, lang, cleanLabel(value))
  }
  return { label: bestName(v, names, iri), types: shownTypes(v, types), attributes: [...attrs.values()].sort((a, b) => cmpTuple(order(a), order(b))) }
}

function readCounts(v: Vocabulary, rows: readonly Row[]): ObjectLinks[] {
  const by = new Map<string, ObjectLinks>()
  for (const r of rows) {
    const p = uri(r.p), d = r.d?.value, n = digits(r.n)
    if (!p || (d !== 'out' && d !== 'in') || !n) continue
    const key = d + ' ' + p
    let g = by.get(key)
    if (!g) by.set(key, (g = { direction: d, ...propView(v, p), count: 0, anonymous: 0, items: [] }))
    g[r.b?.value === 'true' || r.b?.value === '1' ? 'anonymous' : 'count'] += n
  }
  return [...by.values()].sort((a, b) => cmpTuple([a.direction === 'in', ...order(a)], [b.direction === 'in', ...order(b)]))
}

async function named(v: Vocabulary, iris: readonly Iri[], execute: ObjectExecute): Promise<Map<Iri, ObjectRef>> {
  const uniq = [...new Set(iris)]
  const out = new Map<Iri, ObjectRef>()
  if (!uniq.length) return out
  const names = new Map<Iri, Names>()
  const types = new Map<Iri, Iri[]>()
  for (const r of (await execute(namesQuery(v, uniq), Math.min(5000, 20 * uniq.length))).rows) {
    const s = uri(r.s), p = uri(r.p)
    if (!s || !p) continue
    if (p === TYPE) { const c = uri(r.v); if (c) types.set(s, [...(types.get(s) ?? []), c]); continue }
    const label = r.v && r.v.type !== 'uri' ? cleanLabel(r.v.value) : ''
    if (!label) continue
    if (!names.has(s)) names.set(s, new Map())
    addName(names.get(s)!, p, cleanLang(r.v['xml:lang']), label)
  }
  for (const i of uniq) {
    const t = shownTypes(v, types.get(i) ?? [])[0]
    out.set(i, { iri: i, label: bestName(v, names.get(i), i), type: t ? { iri: t.iri, label: t.label } : null })
  }
  return out
}

/** Recompte les liens entrants déjà montrés par leur relation inverse ; un groupe vidé disparaît. */
async function withoutMirrors(v: Vocabulary, iri: Iri, groups: ObjectLinks[], execute: ObjectExecute): Promise<ObjectLinks[]> {
  const outs = new Set(groups.filter((g) => g.direction === 'out' && g.count).map((g) => g.iri))
  const mirrors = groups.filter((g) => g.direction === 'in' && g.count && outs.has(inverseOf(v, g.iri) ?? '')).slice(0, OBJECT_GROUPS_LIMIT)
  if (!mirrors.length) return groups
  for (const r of (await execute(recountQuery(v, iri, mirrors.map((g) => g.iri)), OBJECT_GROUPS_LIMIT)).rows) {
    const k = digits(r.k), n = digits(r.n)
    if (k !== null && n !== null && k < mirrors.length) mirrors[k].count = Math.min(n, mirrors[k].count)
  }
  return groups.filter((g) => g.count || g.anonymous)
}

// ---------------------------------------------------------------------------------------------------------- entrées

/** Fiche complète. Si la lecture des liens échoue (objet très relié, délai), les attributs restent : `onLinksError` rend le message
 *  à afficher, ou relance l'erreur (annulation). */
export async function objectCard(v: Vocabulary, iri: string, execute: ObjectExecute, onLinksError: (e: unknown) => string): Promise<ObjectCard> {
  if (!objectIri(iri)) throw new QgiError('invalid-query', 'iri')
  const f = await execute(factsQuery(v, iri), OBJECT_FACTS_LIMIT)
  const out: ObjectCard = { iri, ...readFacts(v, iri, f.rows), facts_truncated: f.truncated, links: [], links_truncated: false, links_error: null, found: false }
  try {
    const c = await execute(countsQuery(v, iri), 500)
    let groups = await withoutMirrors(v, iri, readCounts(v, c.rows), execute)
    out.links_truncated = c.truncated || groups.length > OBJECT_GROUPS_LIMIT
    groups = groups.slice(0, OBJECT_GROUPS_LIMIT)
    const ask = groups.filter((g) => g.count)
    if (ask.length) {
      const found: [number, Iri][] = []
      for (const r of (await execute(itemsQuery(v, iri, ask), OBJECT_GROUPS_LIMIT * OBJECT_ITEMS_PER_GROUP)).rows) {
        const x = uri(r.x), k = digits(r.k)
        if (x && k !== null && k < ask.length) found.push([k, x])
      }
      const names = await named(v, found.map(([, x]) => x), execute)
      for (const [k, x] of found) ask[k].items.push(names.get(x)!)
    }
    out.links = groups
  } catch (e) {
    out.links_error = onLinksError(e)
  }
  out.found = !!(out.attributes.length || out.types.length || out.links.length)
  return out
}

/** La suite d'une relation, `OBJECT_PAGE` objets à la fois. */
export async function objectPage(v: Vocabulary, iri: string, prop: string, direction: ObjectDirection, offset: number, execute: ObjectExecute): Promise<ObjectPageResult> {
  if (!objectIri(iri) || !objectIri(prop) || (direction !== 'out' && direction !== 'in')) throw new QgiError('invalid-query', 'iri')
  const off = Math.max(0, Math.min(Math.trunc(offset) || 0, MAX_OFFSET))
  const { rows } = await execute(pageQuery(v, iri, prop, direction, off), OBJECT_PAGE + 1)
  const iris = rows.slice(0, OBJECT_PAGE).map((r) => uri(r.x)).filter((x): x is Iri => x !== null)
  const names = await named(v, iris, execute)
  return { iri, property: prop, direction, offset: off, next: rows.length > OBJECT_PAGE ? off + OBJECT_PAGE : null, items: iris.map((i) => names.get(i)!) }
}
