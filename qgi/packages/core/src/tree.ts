/**
 * Arbre de requête (qgi/contracts/query-tree.schema.json) : normalisation (valeurs par défaut), validation structurelle et bornes,
 * abaissement des groupes « ET », rendu SPARQL 1.1. Référence Python : backend/ontoforge/queries/guided.py (mêmes messages,
 * même SPARQL au caractère près).
 *
 * Sécurité : IRI validées (IRIREF), étiquettes de langue validées, littéraux échappés (ECHAR et \uXXXX pour les caractères de
 * contrôle), nombres normalisés, motifs de repli d'accents construits caractère par caractère (aucun métacaractère saisi ne passe).
 * Écart volontaire avec la référence : les expressions `^…$` de Python acceptent un « \n » final (VAR_RE, IRIREF, LANGTAG,
 * PREFIX_NAME) ; ici la fin de chaîne est stricte, comme les motifs des schémas JSON (journal/L72/defauts.md).
 */
import { GuidedError } from './errors.js'
import {
  cpLen, cpSlice, isWordChar, pyFloat, pyInt, pyStr, pyStrip, reprFloat, reprNumber, reprStr, sortedStr,
} from './py.js'
import { LOGIC_BOUNDS, OWL, RDF, RDFS, XSD, accentRegex, localName } from './text.js'
import type { Vocabulary } from './vocabulary.js'

export type Json = string | number | boolean | null | bigint | Json[] | { [k: string]: Json }
export type FilterKind = 'text_contains' | 'equals' | 'regex' | 'lang' | 'number_range' | 'date_range' | 'in_values'
export const FILTER_KINDS: readonly FilterKind[] = ['text_contains', 'equals', 'regex', 'lang', 'number_range', 'date_range', 'in_values']

export interface Root { var: string; class_iri: string | null }
export interface Step {
  from_var: string; property_iri: string; inverse: boolean; to_var: string; to_class_iri: string | null; optional: boolean; negated: boolean
}
export interface Filter {
  var: string; kind: FilterKind; property_iri: string | null; value: Json; value2: Json; values: Json[]; lang: string | null
  datatype: string | null; is_iri: boolean; case_insensitive: boolean; negate: boolean; as_values: boolean; fold: boolean
}
export interface PathHop { property_iri: string; inverse: boolean; to_class_iri: string | null }
export interface Cond {
  type: 'group' | 'filter' | 'related'; ops: ('and' | 'or')[]; items: Cond[]; negate: boolean; filter: Filter | null
  path: PathHop[]; where: Cond | null
}
export interface SelectItem { var: string; property_iri: string | null; label: boolean }
export interface OrderItem { var: string; property_iri: string | null; desc: boolean }
/** Arbre complet (toutes les valeurs par défaut appliquées), champs dans l'ordre de la référence. */
export interface QueryTree {
  root: Root; steps: Step[]; filters: Filter[]; select: SelectItem[]; order_by: OrderItem[]; limit: number | null
  offset: number | null; distinct: boolean; subclasses: boolean; label_lang: string | null; logic: Record<string, Cond>
}

export const MAX_LIMIT = LOGIC_BOUNDS.max_limit
export const MAX_LOGIC_DEPTH = LOGIC_BOUNDS.max_logic_depth
export const MAX_LOGIC_NODES = LOGIC_BOUNDS.max_logic_nodes
export const MAX_PATH_HOPS = LOGIC_BOUNDS.max_path_hops
const HEX = /^[0-9a-fA-F]$/
const u4 = (ch: string): string => '\\u' + (ch.codePointAt(0) as number).toString(16).padStart(4, '0')
export const MAX_LOGIC_VALUE = LOGIC_BOUNDS.max_logic_value_chars
export const MAX_LOGIC_VALUES = LOGIC_BOUNDS.max_logic_values
/** Garde de profondeur de la lecture d'un arbre (avant la validation, qui borne à 3 niveaux) : pas de débordement de pile. */
const MAX_NESTING = 200

const RDF_TYPE = RDF + 'type'

// --------------------------------------------------------------------------------------------- motifs (fin stricte)

const VAR_RE = /^[A-Za-z_][A-Za-z0-9_]{0,30}$/
const LANGTAG = /^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*$/
const LOCAL_PART = /^[A-Za-z_][A-Za-z0-9_-]*$/
// IRIREF de SPARQL : ni caractère de contrôle ou espace, ni <>"{}|^`\
const IRI_FORBIDDEN = /[\x00-\x20<>"{}|^`\\]/

export function isVar(v: unknown): v is string {
  return typeof v === 'string' && VAR_RE.test(v)
}

export function validIri(i: unknown): i is string {
  return typeof i === 'string' && i.length > 0 && !IRI_FORBIDDEN.test(i)
}

export function isLangTag(s: string): boolean {
  return LANGTAG.test(s)
}

function isPrefixName(k: string): boolean {
  if (k === '') return true
  const a = Array.from(k)
  if (!/^[A-Za-z]$/.test(a[0])) return false
  return a.slice(1).every((c) => c === '-' || isWordChar(c))
}

const OWL2_DATATYPES = new Set([
  ...['string', 'normalizedString', 'token', 'language', 'Name', 'NCName', 'NMTOKEN', 'boolean', 'decimal', 'integer',
    'nonNegativeInteger', 'nonPositiveInteger', 'positiveInteger', 'negativeInteger', 'long', 'int', 'short', 'byte',
    'unsignedLong', 'unsignedInt', 'unsignedShort', 'unsignedByte', 'double', 'float', 'date', 'dateTime', 'dateTimeStamp', 'time',
    'gYear', 'gYearMonth', 'gMonth', 'gMonthDay', 'gDay', 'duration', 'dayTimeDuration', 'yearMonthDuration', 'anyURI', 'hexBinary',
    'base64Binary'].map((n) => XSD + n),
  RDF + 'langString', RDF + 'PlainLiteral', RDF + 'XMLLiteral', RDFS + 'Literal', OWL + 'real', OWL + 'rational',
])
export const NUMERIC = new Set(['integer', 'int', 'long', 'short', 'byte', 'decimal', 'float', 'double', 'nonNegativeInteger',
  'positiveInteger', 'negativeInteger', 'nonPositiveInteger', 'unsignedInt', 'unsignedLong'].map((n) => XSD + n))
const TEXT = new Set([...['string', 'normalizedString', 'token', 'anyURI', 'language'].map((n) => XSD + n), RDF + 'langString', RDFS + 'Literal'])

/** Types de filtre proposés par type de valeur (référence : `guided.KINDS`). */
export const KINDS: Record<string, FilterKind[]> = {
  text: ['text_contains', 'equals', 'regex', 'lang', 'in_values'],
  number: ['equals', 'number_range', 'in_values'],
  date: ['date_range', 'equals'],
  boolean: ['equals'],
  other: ['equals', 'in_values'],
}

// --------------------------------------------------------------------------------------------- lecture (valeurs par défaut)

function isObj(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x)
}
function fail(path: string, what: string): never {
  throw new GuidedError(`${path} : ${what}`)
}
function reqStr(o: Record<string, unknown>, k: string, path: string): string {
  const v = o[k]
  if (typeof v !== 'string') fail(`${path}/${k}`, 'texte attendu')
  return v
}
function optStr(o: Record<string, unknown>, k: string, path: string): string | null {
  const v = o[k]
  if (v === undefined || v === null) return null
  if (typeof v !== 'string') fail(`${path}/${k}`, 'texte attendu')
  return v
}
function bool(o: Record<string, unknown>, k: string, dflt: boolean, path: string): boolean {
  const v = o[k]
  if (v === undefined) return dflt
  if (typeof v !== 'boolean') fail(`${path}/${k}`, 'booléen attendu')
  return v
}
function arr(o: Record<string, unknown>, k: string, path: string): unknown[] {
  const v = o[k]
  if (v === undefined) return []
  if (!Array.isArray(v)) fail(`${path}/${k}`, 'liste attendue')
  return v
}
function obj(v: unknown, path: string): Record<string, unknown> {
  if (!isObj(v)) fail(path, 'objet attendu')
  return v
}
function optInt(o: Record<string, unknown>, k: string, dflt: number | null, path: string): number | null {
  const v = o[k]
  if (v === undefined) return dflt
  if (v === null) return null
  if (typeof v === 'bigint' && v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(v)
  if (typeof v !== 'number' || !Number.isInteger(v)) fail(`${path}/${k}`, 'entier attendu')
  return v
}
function json(v: unknown): Json {
  return (v === undefined ? null : v) as Json
}

export function readFilter(v: unknown, path: string): Filter {
  const o = obj(v, path)
  const kind = reqStr(o, 'kind', path)
  if (!(FILTER_KINDS as readonly string[]).includes(kind)) fail(`${path}/kind`, `type de filtre inconnu « ${kind} »`)
  return {
    var: reqStr(o, 'var', path), kind: kind as FilterKind, property_iri: optStr(o, 'property_iri', path),
    value: json(o.value), value2: json(o.value2), values: arr(o, 'values', path).map(json), lang: optStr(o, 'lang', path),
    datatype: optStr(o, 'datatype', path), is_iri: bool(o, 'is_iri', false, path),
    case_insensitive: bool(o, 'case_insensitive', true, path), negate: bool(o, 'negate', false, path), as_values: bool(o, 'as_values', false, path), fold: bool(o, 'fold', false, path),
  }
}

function readCond(v: unknown, path: string, nesting: number): Cond {
  if (nesting > MAX_NESTING) throw new GuidedError(`Imbrication trop profonde (au plus ${MAX_LOGIC_DEPTH} niveaux).`)
  const o = obj(v, path)
  const type = o.type === undefined ? 'group' : o.type
  if (type !== 'group' && type !== 'filter' && type !== 'related') fail(`${path}/type`, 'group, filter ou related attendu')
  const ops = arr(o, 'ops', path).map((x, i) => {
    if (x !== 'and' && x !== 'or') fail(`${path}/ops/${i}`, 'and ou or attendu')
    return x
  })
  return {
    type, ops, items: arr(o, 'items', path).map((x, i) => readCond(x, `${path}/items/${i}`, nesting + 1)),
    negate: bool(o, 'negate', false, path),
    filter: o.filter === undefined || o.filter === null ? null : readFilter(o.filter, `${path}/filter`),
    path: arr(o, 'path', path).map((x, i) => {
      const h = obj(x, `${path}/path/${i}`)
      return { property_iri: reqStr(h, 'property_iri', `${path}/path/${i}`), inverse: bool(h, 'inverse', false, `${path}/path/${i}`),
        to_class_iri: optStr(h, 'to_class_iri', `${path}/path/${i}`) }
    }),
    where: o.where === undefined || o.where === null ? null : readCond(o.where, `${path}/where`, nesting + 1),
  }
}

/**
 * Lit un arbre de requête (document JSON) et applique les valeurs par défaut du contrat ; les champs inconnus (dont
 * `contract_version`) sont ignorés, comme la référence. Lève GuidedError sur un type invalide ou une borne de `limit` / `offset`.
 */
export function readTree(input: unknown): QueryTree {
  const o = obj(input, '')
  const r = obj(o.root, '/root')
  const limit = optInt(o, 'limit', 100, '')
  if (limit !== null && !(limit >= 1 && limit <= MAX_LIMIT)) throw new GuidedError(`limit doit être compris entre 1 et ${MAX_LIMIT}`)
  const offset = optInt(o, 'offset', null, '')
  if (offset !== null && offset < 0) throw new GuidedError('offset doit être positif ou nul')
  const logic: Record<string, Cond> = {}
  if (o.logic !== undefined) {
    const lo = obj(o.logic, '/logic')
    for (const [k, v] of Object.entries(lo)) logic[k] = readCond(v, `/logic/${k}`, 0)
  }
  return {
    root: { var: reqStr(r, 'var', '/root'), class_iri: optStr(r, 'class_iri', '/root') },
    steps: arr(o, 'steps', '').map((x, i) => {
      const p = `/steps/${i}`
      const s = obj(x, p)
      return { from_var: reqStr(s, 'from_var', p), property_iri: reqStr(s, 'property_iri', p), inverse: bool(s, 'inverse', false, p),
        to_var: reqStr(s, 'to_var', p), to_class_iri: optStr(s, 'to_class_iri', p), optional: bool(s, 'optional', false, p),
        negated: bool(s, 'negated', false, p) }
    }),
    filters: arr(o, 'filters', '').map((x, i) => readFilter(x, `/filters/${i}`)),
    select: arr(o, 'select', '').map((x, i) => {
      const p = `/select/${i}`
      const s = obj(x, p)
      return { var: reqStr(s, 'var', p), property_iri: optStr(s, 'property_iri', p), label: bool(s, 'label', false, p) }
    }),
    order_by: arr(o, 'order_by', '').map((x, i) => {
      const p = `/order_by/${i}`
      const s = obj(x, p)
      return { var: reqStr(s, 'var', p), property_iri: optStr(s, 'property_iri', p), desc: bool(s, 'desc', false, p) }
    }),
    limit, offset, distinct: bool(o, 'distinct', true, ''), subclasses: bool(o, 'subclasses', false, ''),
    label_lang: optStr(o, 'label_lang', ''), logic,
  }
}

// --------------------------------------------------------------------------------------------- validation

export function allVars(q: QueryTree): string[] {
  return [q.root.var, ...q.steps.map((s) => s.to_var)]
}

/** Lève GuidedError si la structure est invalide (variables, négations, arbre logique et ses bornes). */
export function validateStructure(q: QueryTree): void {
  const seen: string[] = []
  for (const v of allVars(q)) {
    if (!isVar(v)) throw new GuidedError(`Nom de variable invalide « ${v} » (lettres, chiffres, _ ; 31 caractères maximum).`)
    if (seen.includes(v)) throw new GuidedError(`Variable « ${v} » déclarée deux fois.`)
    seen.push(v)
  }
  const known = new Set([q.root.var])
  const negated = new Set<string>()
  q.steps.forEach((s, k) => {
    const i = k + 1
    if (!known.has(s.from_var)) throw new GuidedError(`Étape ${i} : la variable de départ « ${s.from_var} » n'est pas encore définie.`)
    if (negated.has(s.from_var)) throw new GuidedError(`Étape ${i} : « ${s.from_var} » est une variable niée, elle ne peut pas servir de départ.`)
    known.add(s.to_var)
    if (s.negated) negated.add(s.to_var)
  })
  for (const f of q.filters) {
    if (!known.has(f.var)) throw new GuidedError(`Filtre sur une variable inconnue « ${f.var} ».`)
    if (negated.has(f.var)) throw new GuidedError(`Filtre sur la variable niée « ${f.var} ».`)
  }
  checkLogic(q, known, negated)
  for (const it of [...q.select, ...q.order_by]) {
    if (!known.has(it.var)) throw new GuidedError(`Variable inconnue « ${it.var} » dans la sélection ou le tri.`)
    if (negated.has(it.var)) throw new GuidedError(`La variable niée « ${it.var} » ne peut pas être sélectionnée.`)
  }
}

function checkLogic(q: QueryTree, known: Set<string>, negated: Set<string>): void {
  let count = 0
  const walk = (c: Cond, depth: number): void => {
    count += 1
    if (count > MAX_LOGIC_NODES) throw new GuidedError(`Trop de critères combinés (au plus ${MAX_LOGIC_NODES}).`)
    if (c.type === 'group' && depth > MAX_LOGIC_DEPTH) throw new GuidedError(`Imbrication trop profonde (au plus ${MAX_LOGIC_DEPTH} niveaux).`)
    if (c.type === 'group') {
      if (c.ops.length > Math.max(c.items.length - 1, 0)) throw new GuidedError("Groupe : plus d'opérateurs que de jointures.")
      for (const it of c.items) walk(it, it.type === 'group' ? depth + 1 : depth)
    } else if (c.type === 'filter') {
      const f = c.filter
      if (f === null) throw new GuidedError('Critère vide.')
      const vals = [f.value, f.value2, ...f.values]
      if (f.values.length > MAX_LOGIC_VALUES) throw new GuidedError(`Trop de valeurs dans un critère (au plus ${MAX_LOGIC_VALUES}).`)
      if (vals.some((v) => typeof v === 'string' && cpLen(v) > MAX_LOGIC_VALUE)) {
        throw new GuidedError(`Valeur trop longue (au plus ${MAX_LOGIC_VALUE} caractères).`)
      }
    } else {
      if (!(c.path.length >= 1 && c.path.length <= MAX_PATH_HOPS)) {
        throw new GuidedError(`Condition sur une classe liée : chemin de 1 à ${MAX_PATH_HOPS} relations.`)
      }
      if (c.where !== null) {
        if (c.where.type !== 'group') throw new GuidedError('Condition sur une classe liée : un groupe est attendu.')
        walk(c.where, depth + 1)
      }
    }
  }
  for (const [v, g] of Object.entries(q.logic)) {
    if (!known.has(v)) throw new GuidedError(`Conditions sur une variable inconnue « ${v} ».`)
    if (negated.has(v)) throw new GuidedError(`Conditions sur la variable niée « ${v} ».`)
    if (g.type !== 'group') throw new GuidedError("Les conditions d'une variable forment un groupe.")
    walk(g, 1)
  }
}

/** Lit puis valide un arbre (forme du contrat) ; renvoie l'arbre complet. */
export function validateTree(input: unknown): QueryTree {
  const q = readTree(input)
  validateStructure(q)
  return q
}

/** Un groupe purement « ET » de critères non niés en tant que groupe redevient des `filters` linéaires ; groupes vides retirés. */
export function lowerLogic(q: QueryTree): QueryTree {
  const keys = Object.keys(q.logic)
  if (!keys.length) return q
  const filters = [...q.filters]
  const logic: Record<string, Cond> = {}
  for (const v of keys) {
    const g = q.logic[v]
    if (!g.items.length) continue
    const flat = !g.negate && g.ops.every((o) => o === 'and') && g.items.every((i) => i.type === 'filter' && i.filter)
    if (flat) {
      for (const i of g.items) {
        const f = { ...(i.filter as Filter), var: v }
        filters.push({ ...f, negate: f.negate !== i.negate })
      }
    } else logic[v] = g
  }
  return { ...q, filters, logic }
}

// --------------------------------------------------------------------------------------------- termes SPARQL

/** Compactage des IRI en noms préfixés et échappement strict des littéraux. */
export class Terms {
  readonly prefixes: Map<string, string>
  readonly used = new Set<string>()

  constructor(prefixes: Map<string, string> | Record<string, string>) {
    const src = prefixes instanceof Map ? prefixes : new Map(Object.entries(prefixes))
    this.prefixes = new Map([...src].filter(([k, v]) => v && isPrefixName(k) && validIri(v)))
  }

  iri(i: unknown): string {
    if (!validIri(i)) throw new GuidedError(`IRI invalide ou dangereuse : ${reprStr(cpSlice(pyStr(i), 0, 60))}.`)
    let best: [string, string] | null = null
    for (const [p, ns] of this.prefixes) {
      if (i.startsWith(ns) && LOCAL_PART.test(i.slice(ns.length))
        && (best === null || cpLen(ns) > cpLen(this.prefixes.get(best[0]) as string))) best = [p, i.slice(ns.length)]
    }
    if (best === null) return `<${i}>`
    this.used.add(best[0])
    return `${best[0]}:${best[1]}`
  }

  /** Littéral chaîne SPARQL (`_Terms.string`). L89 (SEC-L87-02, D-L89-02) : un « u » / « U » qui suit un antislash est écrit `\u0075` /
   *  `\u0055`, de même que les chiffres hexadécimaux qui le suivent et ceux qui suivent un échappement de contrôle (rdflib avale
   *  jusqu'à 8 chiffres derrière `\uXXXX`). Autres contrôles en `\uXXXX`. Jena : À VÉRIFIER. */
  static string(s: string): string {
    const cs = Array.from(s)
    let out = '"'
    let pending = false
    for (let i = 0; i < cs.length; i++) {
      const ch = cs[i]
      if (pending && HEX.test(ch)) { out += u4(ch); continue }
      pending = false
      if (ch === '\\') {
        out += '\\\\'
        if (i + 1 < cs.length && (cs[i + 1] === 'u' || cs[i + 1] === 'U')) {
          out += u4(cs[i + 1])
          i++
          pending = true
        }
      } else if (ch === '"') out += '\\"'
      else if (ch === '\n') out += '\\n'
      else if (ch === '\r') out += '\\r'
      else if (ch === '\t') out += '\\t'
      else if ((ch.codePointAt(0) as number) < 0x20) { out += u4(ch); pending = true }
      else out += ch
    }
    return out + '"'
  }

  literal(v: Json | undefined, lang: string | null = null, datatype: string | null = null): string {
    if (typeof v === 'boolean') return v ? 'true' : 'false'
    if ((typeof v === 'number' || typeof v === 'bigint') && !datatype) {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new GuidedError('Valeur numérique non finie.')
      return reprNumber(v)
    }
    const s = pyStr(v)
    if (datatype) return `${Terms.string(s)}^^${this.iri(datatype)}`
    if (lang) {
      if (!LANGTAG.test(lang)) throw new GuidedError(`Étiquette de langue invalide « ${cpSlice(lang, 0, 20)} ».`)
      return `${Terms.string(s)}@${lang}`
    }
    return Terms.string(s)
  }

  header(): string {
    return sortedStr(this.used).map((p) => `PREFIX ${p}: <${this.prefixes.get(p)}>\n`).join('')
  }
}

/** Nombre SPARQL normalisé (référence : `guided._num`). */
export function num(v: Json | undefined): string {
  if (typeof v === 'boolean') throw new GuidedError('Une valeur numérique est attendue.')
  if (typeof v === 'bigint') return v.toString()
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new GuidedError('Valeur numérique non finie.')
    return reprNumber(v)
  }
  const s = pyStrip(pyStr(v)).replace(/,/g, '.')
  const i = pyInt(s)
  if (i !== null) return i.toString()
  const f = pyFloat(s)
  if (f !== null && Number.isFinite(f)) return reprFloat(f)
  throw new GuidedError(`Valeur numérique invalide « ${pyStr(v)} ».`)
}

function safe(name: string): string {
  return cpSlice(name.replace(/[^A-Za-z0-9_]/gu, '_'), 0, 24) || 'p'
}

class Names {
  readonly taken: Set<string>
  private readonly props = new Map<string, string>()
  constructor(taken: string[]) {
    this.taken = new Set(taken)
  }
  prop(v: string, prop: string, suffix: string | null = null): string {
    const key = JSON.stringify([v, prop])
    let out = this.props.get(key)
    if (out === undefined) {
      const base = `${v}_${safe(suffix || localName(prop))}`
      let cand = base
      let i = 2
      while (this.taken.has(cand)) cand = `${base}${i++}`
      this.taken.add(cand)
      this.props.set(key, cand)
      out = cand
    }
    return out
  }
}

/** rdf, rdfs, xsd, owl ; puis les préfixes du vocabulaire (et skos) ; puis `extra`. */
export function defaultPrefixes(vocab: Vocabulary | null, extra?: Map<string, string> | Record<string, string> | null): Map<string, string> {
  const px = new Map<string, string>([['rdf', RDF], ['rdfs', RDFS], ['xsd', XSD], ['owl', OWL]])
  if (vocab) {
    for (const [k, v] of vocab.prefixes) px.set(k, v)
    if (!px.has('skos')) px.set('skos', 'http://www.w3.org/2004/02/skos/core#')
  }
  if (extra) for (const [k, v] of extra instanceof Map ? extra : Object.entries(extra)) px.set(k, v)
  return px
}

class Group {
  req: string[] = []
  flt: string[] = []
  kids: string[] = []
  opt: Group[] = []
  render(ind = '  '): string[] {
    const out = [...this.req, ...this.flt].map((x) => ind + x)
    for (const k of this.kids) out.push(ind + k)
    for (const g of this.opt) {
      out.push(ind + 'OPTIONAL {')
      out.push(...g.render(ind + '  '))
      out.push(ind + '}')
    }
    return out
  }
}

// --------------------------------------------------------------------------------------------- rendu SPARQL

/**
 * SPARQL 1.1 (SELECT) d'un arbre. Accepte un arbre complet ou un document du contrat (valeurs par défaut appliquées).
 * `vocab` : préfixes, types de valeur des attributs, datatypes déclarés ; null = règles par défaut. Lève GuidedError.
 */
/** D'où vient une colonne du SPARQL produit : variable de l'arbre, attribut ou libellé (sert à titrer les résultats). */
export interface ColumnInfo { var: string; property_iri: string | null; label: boolean }

export function toSparql(input: QueryTree | unknown, vocab: Vocabulary | null = null,
  prefixes?: Map<string, string> | Record<string, string> | null, columns?: Map<string, ColumnInfo>): string {
  let q = readTree(input)
  validateStructure(q)
  q = lowerLogic(q)
  const onto = vocab
  const t = new Terms(defaultPrefixes(onto, prefixes))
  const names = new Names(allVars(q))
  const negated = new Set(q.steps.filter((s) => s.negated).map((s) => s.to_var))
  const root = new Group()
  const home = new Map<string, Group>([[q.root.var, root]])
  const rdfType = t.iri(RDF_TYPE)
  const subOf = t.iri(RDFS + 'subClassOf')
  const rdfsLabel = t.iri(RDFS + 'label')
  const typing = (v: string, cls: string | null): string[] => {
    if (!cls) return []
    return [q.subclasses ? `?${v} ${rdfType}/${subOf}* ${t.iri(cls)} .` : `?${v} a ${t.iri(cls)} .`]
  }
  root.req.push(...typing(q.root.var, q.root.class_iri))
  for (const s of q.steps) {
    const [a, b] = s.inverse ? ['?' + s.to_var, '?' + s.from_var] : ['?' + s.from_var, '?' + s.to_var]
    const tr = [`${a} ${t.iri(s.property_iri)} ${b} .`, ...typing(s.to_var, s.to_class_iri)]
    const g = home.get(s.from_var) as Group
    if (s.negated) {
      g.flt.push('FILTER NOT EXISTS { ' + tr.join(' ') + ' }')
      home.set(s.to_var, g)
    } else if (s.optional) {
      const sub = new Group()
      sub.req.push(...tr)
      g.opt.push(sub)
      home.set(s.to_var, sub)
    } else {
      g.req.push(...tr)
      home.set(s.to_var, g)
    }
  }
  const posProps = new Set(q.filters.filter((f) => f.property_iri && !f.negate).map((f) => JSON.stringify([f.var, f.property_iri])))
  q.filters.forEach((f, i) => {
    const g = home.get(f.var) as Group
    if (f.property_iri && f.negate) {
      const x = '?' + names.prop(f.var, f.property_iri + `#neg${i}`, localName(f.property_iri) + '_n')
      const inner = filterLine({ ...f, negate: false }, x, t, onto)
      g.flt.push(`FILTER NOT EXISTS { ?${f.var} ${t.iri(f.property_iri)} ${x} . ${inner} }`)
    } else if (f.property_iri) {
      const v = names.prop(f.var, f.property_iri)
      const line = `?${f.var} ${t.iri(f.property_iri)} ?${v} .`
      if (!g.req.includes(line)) g.req.push(line)
      g.flt.push(filterLine(f, '?' + v, t, onto))
    } else if (f.kind === 'in_values' && f.as_values && f.is_iri && !f.negate && f.values.length) {
      g.req.push(`VALUES ?${f.var} { ${f.values.map((x) => t.iri(String(x))).join(' ')} }`)   // L75 : IRI validées par `Terms.iri`
    } else g.flt.push(filterLine(f, '?' + f.var, t, onto))
  })
  const lg = new Logic(t, names, onto, q.subclasses)
  for (const [v, cond] of Object.entries(q.logic)) {
    const expr = lg.expr(cond, v)
    if (expr !== null) (home.get(v) as Group).flt.push(`FILTER(${expr})`)
  }
  let cols: string[] = []
  const labelVar = new Map<string, string>()
  const items = q.select.length ? q.select : allVars(q).filter((v) => !negated.has(v)).map((v) => ({ var: v, property_iri: null, label: false }))
  for (const it of items) {
    const g = home.get(it.var) as Group
    if (it.property_iri) {
      const v = names.prop(it.var, it.property_iri)
      if (!posProps.has(JSON.stringify([it.var, it.property_iri]))) {
        const line = `?${it.var} ${t.iri(it.property_iri)} ?${v}`
        // référence : `line in o.req` compare une ligne sans « . » à des lignes qui en ont un (toujours faux)
        if (!g.opt.some((o) => o.req.includes(line))) {
          const sub = new Group()
          sub.req.push(line + ' .')
          g.opt.push(sub)
        }
      }
      cols.push(v)
      columns?.set(v, { var: it.var, property_iri: it.property_iri, label: false })
    } else {
      cols.push(it.var)
      columns?.set(it.var, { var: it.var, property_iri: null, label: false })
    }
    if (it.label) {
      let lv = labelVar.get(it.var)
      if (lv === undefined) {
        lv = names.prop(it.var, 'label', 'label')
        labelVar.set(it.var, lv)
        const sub = new Group()
        sub.req.push(`?${it.var} ${rdfsLabel} ?${lv} .`)
        if (q.label_lang) sub.flt.push(`FILTER(LANG(?${lv}) = "" || LANGMATCHES(LANG(?${lv}), ${Terms.string(q.label_lang)}))`)
        g.opt.push(sub)
      }
      cols.push(lv)
      columns?.set(lv, { var: it.var, property_iri: null, label: true })
    }
  }
  cols = Array.from(new Set(cols))
  const order: string[] = []
  for (const o of q.order_by) {
    const v = o.property_iri ? names.prop(o.var, o.property_iri) : o.var
    if (o.property_iri && !posProps.has(JSON.stringify([o.var, o.property_iri])) && !cols.includes(v)) {
      const sub = new Group()
      sub.req.push(`?${o.var} ${t.iri(o.property_iri)} ?${v} .`)
      ;(home.get(o.var) as Group).opt.push(sub)
    }
    order.push(o.desc ? `DESC(?${v})` : `?${v}`)
  }
  const lines = [`SELECT ${q.distinct ? 'DISTINCT ' : ''}${cols.map((c) => '?' + c).join(' ')}`, 'WHERE {']
  lines.push(...root.render())
  lines.push('}')
  if (order.length) lines.push('ORDER BY ' + order.join(' '))
  if (q.limit) lines.push(`LIMIT ${q.limit}`)
  if (q.offset) lines.push(`OFFSET ${q.offset}`)
  return t.header() + (t.used.size ? '\n' : '') + lines.join('\n') + '\n'
}

class Logic {
  private n = 0
  constructor(private readonly t: Terms, private readonly names: Names, private readonly onto: Vocabulary | null,
    private readonly sub: boolean) {}

  fresh(base: string): string {
    for (;;) {
      this.n += 1
      const b = cpSlice(safe(base), 0, 16)
      const cand = `${b.slice(0, 1).toLowerCase()}${b.slice(1)}_${this.n}`
      if (!this.names.taken.has(cand)) {
        this.names.taken.add(cand)
        return cand
      }
    }
  }

  typing(v: string, cls: string | null): string {
    if (!cls) return ''
    const t = this.t
    return this.sub ? ` ?${v} ${t.iri(RDF_TYPE)}/${t.iri(RDFS + 'subClassOf')}* ${t.iri(cls)} .` : ` ?${v} a ${t.iri(cls)} .`
  }

  expr(c: Cond, subj: string): string | null {
    if (c.type === 'group') {
      const parts = c.items.map((it, k) => [this.expr(it, subj), k > 0 && k <= c.ops.length ? c.ops[k - 1] : 'and'] as const)
      const runs: string[][] = []
      for (const [e, op] of parts) {
        if (e === null) continue
        if (!runs.length || op === 'or') runs.push([e])
        else runs[runs.length - 1].push(e)
      }
      if (!runs.length) return null
      const ands = runs.map((r) => (r.length === 1 ? r[0] : '(' + r.join(' && ') + ')'))
      const body = ands.length === 1 ? ands[0] : '(' + ands.join(' || ') + ')'
      if (c.negate) return body.startsWith('(') ? `!${body}` : `!(${body})`
      return body
    }
    if (c.type === 'filter') {
      const f0 = c.filter as Filter
      const neg = f0.negate !== c.negate
      const f = { ...f0, var: subj, negate: false }
      if (f.property_iri) {
        const x = this.fresh(localName(f.property_iri))
        const inner = filterExpr(f, '?' + x, this.t, this.onto)
        return `${neg ? 'NOT ' : ''}EXISTS { ?${subj} ${this.t.iri(f.property_iri)} ?${x} . FILTER(${inner}) }`
      }
      const inner = filterExpr(f, '?' + subj, this.t, this.onto)
      return neg ? `!${inner}` : inner
    }
    let prev = subj
    let pat = ''
    for (const h of c.path) {
      const nxt = this.fresh(localName(h.to_class_iri || h.property_iri))
      const [a, b] = h.inverse ? [nxt, prev] : [prev, nxt]
      pat += ` ?${a} ${this.t.iri(h.property_iri)} ?${b} .` + this.typing(nxt, h.to_class_iri)
      prev = nxt
    }
    const sub = c.where !== null ? this.expr(c.where, prev) : null
    const flt = sub ? ` FILTER(${sub})` : ''
    return `${c.negate ? 'NOT ' : ''}EXISTS {${pat}${flt} }`
  }
}

function filterLine(f: Filter, v: string, t: Terms, onto: Vocabulary | null): string {
  return `FILTER(${filterExpr(f, v, t, onto)})`
}

function folded(f: Filter, v: string, t: Terms, onto: Vocabulary | null): string | null {
  if (!f.fold || (f.kind !== 'text_contains' && f.kind !== 'equals') || typeof f.value !== 'string' || !f.value) return null
  if (f.is_iri || f.datatype || f.lang || (onto !== null && !textish(f, [f.value], onto))) return null
  let pat = accentRegex(f.value)
  if (!pat) throw new GuidedError(`Rien de cherchable dans « ${cpSlice(f.value, 0, 30)} ».`)
  if (f.kind === 'equals') pat = `^${pat}$`
  return `REGEX(STR(${v}), ${Terms.string(pat)}, "i")`
}

const isNoneOrEmpty = (x: Json): boolean => x === null || x === ''
const truthy = (x: Json): boolean => !(x === null || x === false || x === 0 || x === '' || (Array.isArray(x) && !x.length)
  || (typeof x === 'object' && x !== null && !Array.isArray(x) && !Object.keys(x).length) || x === BigInt(0))

/** Expression SPARQL d'un critère (sans FILTER). */
export function filterExpr(f: Filter, v: string, t: Terms, onto: Vocabulary | null): string {
  const wrap = (e: string) => `${f.negate ? '!' : ''}(${e})`
  const fo = folded(f, v, t, onto)
  if (fo !== null) return wrap(fo)
  switch (f.kind) {
    case 'text_contains': {
      if (isNoneOrEmpty(f.value)) throw new GuidedError('Filtre « contient » : valeur manquante.')
      const s = pyStr(f.value)
      return wrap(f.case_insensitive ? `CONTAINS(LCASE(STR(${v})), ${Terms.string(s.toLowerCase())})` : `CONTAINS(STR(${v}), ${Terms.string(s)})`)
    }
    case 'regex':
      if (!truthy(f.value)) throw new GuidedError('Filtre « regex » : motif manquant.')
      return wrap(`REGEX(STR(${v}), ${Terms.string(pyStr(f.value))}${f.case_insensitive ? ', "i"' : ''})`)
    case 'lang': {
      if (!f.lang && !truthy(f.value)) throw new GuidedError('Filtre « langue » : code de langue manquant.')
      const rng = f.lang ? f.lang : pyStr(f.value)
      if (rng !== '*' && !LANGTAG.test(rng)) throw new GuidedError(`Étiquette de langue invalide « ${cpSlice(rng, 0, 20)} ».`)
      return wrap(`LANGMATCHES(LANG(${v}), ${Terms.string(rng)})`)
    }
    case 'equals':
      if (f.value === null) throw new GuidedError('Filtre « égal à » : valeur manquante.')
      if (textish(f, [f.value], onto)) return wrap(`STR(${v}) = ${Terms.string(pyStr(f.value))}`)
      return wrap(`${v} = ${value(f, f.value, t, onto)}`)
    case 'in_values':
      if (!f.values.length) throw new GuidedError('Filtre « parmi » : liste de valeurs vide.')
      if (textish(f, f.values, onto)) return wrap(`STR(${v}) IN (${f.values.map((x) => Terms.string(pyStr(x))).join(', ')})`)
      return wrap(`${v} IN (${f.values.map((x) => value(f, x, t, onto)).join(', ')})`)
    case 'number_range': {
      const parts: string[] = []
      if (!isNoneOrEmpty(f.value)) parts.push(`${v} >= ${num(f.value)}`)
      if (!isNoneOrEmpty(f.value2)) parts.push(`${v} <= ${num(f.value2)}`)
      if (!parts.length) throw new GuidedError('Filtre « intervalle numérique » : borne manquante.')
      return wrap(parts.join(' && '))
    }
    case 'date_range': {
      const parts: string[] = []
      const dt = f.datatype || dateDatatype(f, onto)
      if (!OWL2_DATATYPES.has(dt) && !(onto !== null && onto.datatypes.has(dt))) {
        throw new GuidedError(`Datatype inconnu « ${cpSlice(dt, 0, 60)} ».`)
      }
      for (const [val, op, end] of [[f.value, '>=', false], [f.value2, '<=', true]] as const) {
        if (isNoneOrEmpty(val)) continue
        const sval = pyStrip(pyStr(val))
        if (end && dt === XSD + 'dateTime' && /^\p{Nd}{4}-\p{Nd}{2}-\p{Nd}{2}$/u.test(sval)) {
          const nxt = nextDay(sval)
          if (nxt === null) throw new GuidedError(`Date invalide « ${cpSlice(sval, 0, 20)} ».`)
          parts.push(`${v} < ${t.literal(nxt + 'T00:00:00', null, dt)}`)
          continue
        }
        parts.push(`${v} ${op} ${t.literal(dateValue(sval, dt, end), null, dt)}`)
      }
      if (!parts.length) throw new GuidedError('Filtre « intervalle de dates » : borne manquante.')
      return wrap(parts.join(' && '))
    }
    default:
      throw new GuidedError(`Type de filtre inconnu « ${String((f as Filter).kind)} ».`)
  }
}

/** Lendemain d'une date ISO AAAA-MM-JJ (chiffres ASCII, date existante), ou null. Référence : date.fromisoformat + 1 jour ;
 * le 9999-12-31 lève OverflowError non rattrapée côté Python (journal/L72/defauts.md) : ici « Date invalide ». */
export function nextDay(s: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (!validDate(y, mo, d)) return null
  const dt = new Date(Date.UTC(2000, mo - 1, d))
  dt.setUTCFullYear(y)
  dt.setUTCDate(dt.getUTCDate() + 1)
  const ny = dt.getUTCFullYear()
  if (ny > 9999) return null
  return `${String(ny).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

export function validDate(y: number, m: number, d: number): boolean {
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1) return false
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
  return d <= days
}

export function textish(f: Filter, vals: Json[], onto: Vocabulary | null): boolean {
  if (f.is_iri || f.datatype || f.lang || !vals.every((x) => typeof x === 'string')) return false
  if (onto !== null && f.property_iri !== null && onto.attributes.has(f.property_iri)) {
    const r = onto.attributeRanges(f.property_iri)
    return !r.length || TEXT.has(r[0])
  }
  return f.property_iri === null || f.property_iri === RDFS + 'label'
}

function dateDatatype(f: Filter, onto: Vocabulary | null): string {
  if (onto !== null && f.property_iri !== null && onto.attributes.has(f.property_iri)) {
    for (const r of onto.attributeRanges(f.property_iri)) {
      if (r === XSD + 'dateTimeStamp') return XSD + 'dateTime'
      if ([XSD + 'date', XSD + 'dateTime', XSD + 'gYear', XSD + 'gYearMonth', XSD + 'time'].includes(r)) return r
    }
  }
  return XSD + 'dateTime'
}

function dateValue(s0: string, dt: string, end: boolean): string {
  let s = pyStrip(s0)
  if (dt === XSD + 'gYear') return cpSlice(s, 0, 4)
  if (dt === XSD + 'gYearMonth') return cpSlice(s, 0, 7)
  if (dt === XSD + 'date') return cpSlice(s, 0, 10)
  if (dt === XSD + 'time') return s.includes('T') ? s.slice(s.indexOf('T') + 1) : end ? '23:59:59' : '00:00:00'
  if (dt === XSD + 'dateTime' && !s.includes('T')) s += end ? 'T23:59:59' : 'T00:00:00'
  return s
}

function value(f: Filter, x: Json, t: Terms, onto: Vocabulary | null): string {
  if (f.is_iri) return t.iri(pyStr(x))
  const dt = f.datatype
  if (dt === null && onto !== null && f.property_iri !== null && onto.attributes.has(f.property_iri)) {
    const r = onto.attributeRanges(f.property_iri)
    if (r.length && (NUMERIC.has(r[0]) || r[0] === XSD + 'boolean')) {
      return NUMERIC.has(r[0]) ? num(x) : ['true', '1'].includes(pyStr(x).toLowerCase()) ? 'true' : 'false'
    }
  }
  if ((typeof x === 'number' || typeof x === 'boolean' || typeof x === 'bigint') && !dt) return t.literal(x)
  return t.literal(x, f.lang, dt)
}

/** Requête SPARQL libre proposée par défaut : la première classe du vocabulaire, sinon une requête neutre. */
export function defaultFreeSparql(v: Vocabulary | null, limit = 10): string {
  const first = v ? v.classes.keys().next().value : undefined
  if (first === undefined) return `SELECT ?s ?p ?o WHERE {\n  ?s ?p ?o .\n} LIMIT ${limit}\n`
  const t = new Terms(defaultPrefixes(v))
  const cls = t.iri(first)
  return t.header() + `SELECT ?s ?p ?o WHERE {\n  ?s a ${cls} .\n  ?s ?p ?o .\n} LIMIT ${limit}\n`
}

