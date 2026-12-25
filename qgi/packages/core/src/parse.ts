/**
 * Analyse déterministe d'une phrase libre sur le seul vocabulaire : jetons annotés, notes à codes, arbre de requête, SPARQL.
 * Port ligne à ligne de backend/ontoforge/queries/search.py (parse, tokenize, _match, _loose, logic_tree…) et de
 * backend/ontoforge/queries/paths.py (_Graph, _shortest, _var_for, _name_prop). Ce que l'analyse ne comprend pas est signalé,
 * jamais deviné.
 *
 * Positions : le texte est tronqué à `analysis.max_text` points de code puis normalisé NFC ; `start` / `end` sont en points de
 * code (comme la référence), `start_utf16` / `end_utf16` en unités UTF-16 (chaînes JavaScript). Le découpage en jetons est un
 * automate écrit à la main (aucune expression régulière construite, aucun retour arrière) : temps linéaire.
 */
import { GuidedError, QgiError } from './errors.js'
import { CONSTANTS } from './generated/constants.js'
import { cmpStr, cmpTuple, cpLen, cpSlice, cps, isDecimal, isSpace, isWordLetter, pyFloat, pyInt, pyStrip, sortedBy, sortedStr } from './py.js'
import {
  AND_AS_OR, ANALYSIS, NEG, RDFS, STOP, TYPO, XSD, accentRegex, anyOf, asciiWords, fold, localName, osa, splitCamel, splitWords, stem,
  termKey, tolerance,
} from './text.js'
import { MAX_LOGIC_NODES, MAX_LOGIC_VALUE, type Cond, type Filter, type QueryTree, type SelectItem, type Step, textish, toSparql } from './tree.js'
import { Vocabulary, individualKey } from './vocabulary.js'

export const MAX_TEXT = ANALYSIS.max_text
export const MAX_TOKENS = ANALYSIS.max_tokens
export const MAX_NGRAM = ANALYSIS.max_ngram
export const MAX_VOCAB = ANALYSIS.max_vocabulary
export const LIVE_LIMIT = 200
export const CONTRACT_VERSION = '0.4.0'

// --------------------------------------------------------------------------------------------- types publics

export type TokenRole = 'class' | 'relation' | 'attribute' | 'value' | 'number' | 'operator' | 'text' | 'stop' | 'unknown' | ''
export type TokenUse = 'root' | 'step' | 'filter' | 'column' | 'unlinked' | null
export interface Token {
  start: number; end: number; start_utf16: number; end_utf16: number; text: string; role: TokenRole; use: TokenUse
  iri: string | null; label: string | null
}
export type NoteCode = 'no_class' | 'class_unlinked' | 'strict_bound_inclusive' | 'sentence_truncated' | 'property_unattached'
  | 'number_without_attribute' | 'and_read_as_or' | 'backslash_u_replaced' | 'ignored_characters' | 'result_widened'
  | 'value_not_searchable' | 'analysis_error' | 'individual_resolved' | 'ambiguous_individual'
export interface Note { code: NoteCode; params: Record<string, string | number | string[]>; text: string }
/** Résultat de l'analyse (forme de qgi/contracts/analysis.schema.json). */
export interface Analysis {
  contract_version: string; tokens: Token[]; unmatched: string[]; notes: Note[]; widened: boolean
  tree: QueryTree | null; tree_logic: QueryTree | null; sparql: string | null
  /** L75 : individus à charger pour lever un repli sur une expression régulière (classe attendue, mots tapés) */
  individual_requests: { class: string; terms: string[] }[]
  /** L75 : mots qui désignent plusieurs individus de la classe (jamais devinés) */
  individual_choices: { text: string; key: string; class: string; candidates: { iri: string; label: string }[] }[]
}
export interface ParseOptions {
  /** langue des libellés (défaut : celle du vocabulaire) */
  lang?: string
  /** langue des textes de notes : 'fr' (défaut) ou 'en' */
  msgLang?: string
  /** LIMIT de la requête produite (défaut 200, comme les résultats en direct) */
  limit?: number
  /** L75 : choix de l'utilisateur pour un mot ambigu (clé de repli du mot -> IRI de l'individu) */
  picks?: Record<string, string>
}

export const NOTE_CODES: Record<NoteCode, Record<string, string>> = {
  no_class: {}, class_unlinked: { label: 'string' }, strict_bound_inclusive: { label: 'string' },
  sentence_truncated: { max_tokens: 'integer' }, property_unattached: { label: 'string' },
  number_without_attribute: { number: 'string' }, and_read_as_or: {}, backslash_u_replaced: {},
  ignored_characters: { characters: 'string' }, result_widened: { terms: 'string[]' },
  value_not_searchable: { value: 'string' }, analysis_error: { message: 'string' },
  individual_resolved: { text: 'string', label: 'string' }, ambiguous_individual: { text: 'string', count: 'integer' },
}

const MSG: Record<'fr' | 'en', Record<NoteCode, string>> = {
  fr: {
    no_class: 'Pas encore de classe reconnue : tapez un nom de classe (ex. « livres »).',
    class_unlinked: 'Pas de chemin trouvé vers « {label} » : terme ignoré.',
    strict_bound_inclusive: '« {label} » : borne stricte traitée comme incluse (≥ ou ≤).',
    sentence_truncated: 'Phrase trop longue : seuls les {max_tokens} premiers mots sont analysés.',
    property_unattached: "« {label} » ne s'applique à aucune classe citée.",
    number_without_attribute: 'Nombre « {number} » sans attribut devant : ignoré.',
    and_read_as_or: "« et » entre deux valeurs compris comme « l'une ou l'autre ».",
    backslash_u_replaced: 'Antislash devant « u » remplacé par une espace (séquence non portable).',
    ignored_characters: 'Caractères non pris en compte : {characters}',
    result_widened: 'Non pris en compte : {terms}. Le résultat peut être plus large que la question.',
    value_not_searchable: 'Valeur « {value} » sans lettre ni chiffre cherchable : non prise en compte.',
    analysis_error: '{message}',
    individual_resolved: '« {text} » reconnu comme individu : {label}.',
    ambiguous_individual: '« {text} » désigne {count} individus de la classe : choisissez-en un (repli sur la recherche par texte).',
  },
  en: {
    no_class: 'No class recognised yet: type a class name (e.g. “books”).',
    class_unlinked: 'No path found to “{label}”: term ignored.',
    strict_bound_inclusive: '“{label}”: strict bound treated as inclusive (≥ or ≤).',
    sentence_truncated: 'Sentence too long: only the first {max_tokens} words are analysed.',
    property_unattached: '“{label}” does not apply to any class mentioned.',
    number_without_attribute: 'Number “{number}” without an attribute before it: ignored.',
    and_read_as_or: '“and” between two values read as “either one”.',
    backslash_u_replaced: 'Backslash before “u” replaced by a space (non-portable sequence).',
    ignored_characters: 'Characters not taken into account: {characters}',
    result_widened: 'Not taken into account: {terms}. The result may be wider than the question.',
    value_not_searchable: 'Value “{value}” has no searchable letter or digit: not taken into account.',
    analysis_error: '{message}',
    individual_resolved: '“{text}” recognised as an individual: {label}.',
    ambiguous_individual: '“{text}” matches {count} individuals of the class: pick one (falling back to text search).',
  },
}

/** Texte localisé d'une note, dérivé de son code (les listes sont jointes par « , »). */
export function noteText(code: NoteCode, params: Record<string, string | number | string[]>, lang = 'fr'): string {
  const tpl = MSG[lang === 'en' ? 'en' : 'fr'][code]
  return tpl.replace(/\{([a-z_]+)\}/g, (_, k: string) => {
    const v = params[k]
    return Array.isArray(v) ? v.join(', ') : String(v)
  })
}

// --------------------------------------------------------------------------------------------- index

type EntryKind = 'class' | 'relation' | 'attribute' | 'value' | 'literal'
interface Entry { kind: EntryKind; iri: string | null; label: string; prop: string | null; value: string | null; types: string[] }
interface IndexItem { k: string[]; es: Entry[] }
type Index = Map<string, IndexItem>
const PRIO: Record<EntryKind, number> = { class: 0, attribute: 1, relation: 2, value: 3, literal: 4 }
const KSEP = '\u0001'

function entry(kind: EntryKind, iri: string | null, label: string, extra: Partial<Entry> = {}): Entry {
  return { kind, iri, label, prop: null, value: null, types: [], ...extra }
}

function buildIndex(v: Vocabulary): Index {
  const idx: Index = new Map()
  const add = (term: string, e: Entry): void => {
    const k = termKey(term)
    if (k.length && k.length <= MAX_NGRAM) {
      const key = k.join(KSEP)
      const it = idx.get(key)
      if (it) it.es.push(e)
      else idx.set(key, { k, es: [e] })
    }
  }
  for (const [kind, coll] of [['class', v.classes], ['relation', v.relations], ['attribute', v.attributes]] as const) {
    for (const [iri, e] of coll) for (const t of Vocabulary.terms(e)) add(t, entry(kind, iri, v.label(iri)))
  }
  for (const [iri, ind] of v.individuals) {
    for (const t of Vocabulary.terms(ind)) add(t, entry('value', iri, v.label(iri), { types: [...(ind.types ?? [])] }))
  }
  for (const lit of v.literals) add(lit.value, entry('literal', null, lit.value, { prop: lit.property, value: lit.value }))
  for (const it of idx.values()) it.es = sortedBy(it.es, (e) => [PRIO[e.kind], e.iri || e.value || ''])
  return idx
}

// --------------------------------------------------------------------------------------------- jetons

type TokKind = 'word' | 'number' | 'op' | 'quoted' | 'sep'
interface Tok {
  start: number; end: number; text: string; kind: TokKind; key: string; role: TokenRole; iri: string | null; label: string | null
  use: TokenUse; entry: Entry | null; group: number; alts: Entry[]
}

function tok(start: number, end: number, text: string, kind: TokKind, key: string): Tok {
  return { start, end, text, kind, key, role: '', iri: null, label: null, use: null, entry: null, group: -1, alts: [] }
}

/**
 * Découpage en jetons, équivalent à l'expression de la référence (même ordre des alternatives, mêmes bornes) :
 * `"([^"]{0,200})"|«\s*([^»]{0,200}?)\s*»|(<=|>=|<|>|=)|(\d+(?:[.,]\d+)?)|([^\W\d_]+)|([,/;|])` (classes Unicode de Python).
 */
function tokenizeCps(a: string[]): Tok[] {
  const out: Tok[] = []
  const n = a.length
  const text = (s: number, e: number) => a.slice(s, e).join('')
  let i = 0
  while (i < n) {
    const c = a[i]
    if (c === '"') {
      let j = i + 1
      while (j < n && a[j] !== '"' && j - i - 1 < 200) j++
      if (j < n && a[j] === '"') {
        out.push(tok(i, j + 1, text(i, j + 1), 'quoted', pyStrip(text(i + 1, j))))
        i = j + 1
        continue
      }
    } else if (c === '«') {
      let j = i + 1
      while (j < n && a[j] !== '»') j++
      if (j < n) {
        let s = i + 1
        while (s < j && isSpace(a[s])) s++
        let e = j
        while (e > s && isSpace(a[e - 1])) e--
        if (e - s <= 200) {
          out.push(tok(i, j + 1, text(i, j + 1), 'quoted', pyStrip(text(s, e))))
          i = j + 1
          continue
        }
      }
    } else if (c === '<' || c === '>' || c === '=') {
      const two = c !== '=' && i + 1 < n && a[i + 1] === '='
      const sym = two ? c + '=' : c
      out.push(tok(i, i + sym.length, sym, 'op', sym))
      i += sym.length
      continue
    } else if (isDecimal(c)) {
      let j = i + 1
      while (j < n && isDecimal(a[j])) j++
      if (j + 1 < n && (a[j] === '.' || a[j] === ',') && isDecimal(a[j + 1])) {
        j += 2
        while (j < n && isDecimal(a[j])) j++
      }
      const t = text(i, j)
      out.push(tok(i, j, t, 'number', t.replace(/,/g, '.')))
      i = j
      continue
    } else if (isWordLetter(c)) {
      let j = i + 1
      while (j < n && isWordLetter(a[j])) j++
      const w = text(i, j)
      out.push(tok(i, j, w, 'word', fold(w)))
      i = j
      continue
    } else if (c === ',' || c === '/' || c === ';' || c === '|') {
      out.push(tok(i, i + 1, c, 'sep', c))
      i += 1
      continue
    }
    i += 1
  }
  return out
}

/** Jetons bruts d'un texte (points de code), sans annotation. */
export function tokenize(text: string): { start: number; end: number; text: string; kind: TokKind; key: string }[] {
  return tokenizeCps(cps(text)).map(({ start, end, text: t, kind, key }) => ({ start, end, text: t, kind, key }))
}

// --------------------------------------------------------------------------------------------- correspondances

function match(toks: Tok[], idx: Index, loose: Loose): [number[], Entry[]][] {
  const found: [number[], Entry[]][] = []
  const n = toks.length
  let i = 0
  while (i < n) {
    const t = toks[i]
    if (t.kind !== 'word' || STOP.has(t.key)) {
      i += 1
      continue
    }
    let best: [number[], Entry[]] | null = null
    const content: number[] = []
    let j = i
    while (j < n && content.length < MAX_NGRAM && toks[j].kind === 'word') {
      if (!STOP.has(toks[j].key)) {
        content.push(j)
        const cand = idx.get(content.map((x) => stem(toks[x].text)).join(KSEP))
        if (cand && cand.es.length) best = [range(i, j + 1), cand.es]
      }
      j += 1
    }
    if (best === null) {
      // L96 : « not » n'est jamais rapproché d'un libellé ; SEC-L96-04 : « over 1000 » est un opérateur, pas « covers »
      const e = NEG.has(t.key) || numberOp(toks, i) ? null : loose(stem(t.text), null)
      if (e !== null) best = [[i], [e]]
    } else if (!found.some(([, es]) => es[0].kind === 'class') && best[1].every((e) => e.kind !== 'class')
      && best[0].filter((x) => !STOP.has(toks[x].key)).length === 1) {
      const c = loose(stem(toks[best[0][best[0].length - 1]].text), 'class')
      if (c !== null) best = [best[0], [c, ...best[1]]]
    }
    if (best) {
      found.push(best)
      i = best[0][best[0].length - 1] + 1
    } else i += 1
  }
  return found
}

function range(a: number, b: number): number[] {
  const out: number[] = []
  for (let x = a; x < b; x++) out.push(x)
  return out
}

type Loose = (w: string, kind: EntryKind | null) => Entry | null

/** Repli pour un mot seul : mot d'un libellé composé, début de mot (4 lettres au moins), petite faute (tolérance). */
function looseIn(idx: Index): Loose {
  const memo = new Map<string, Entry | null>()
  return (w, kind) => {
    const mk = w + KSEP + (kind ?? '')
    if (memo.has(mk)) return memo.get(mk) as Entry | null
    const tol = tolerance(w)
    const wl = cpLen(w)
    let best: [(number | string)[], Entry] | null = null
    for (const { k, es } of idx.values()) {
      for (const kw of k) {
        let d: number | null
        if (kw === w) d = k.length > 1 ? 0 : -1
        else if (wl >= TYPO.prefix_min_length && kw.startsWith(w)) d = 1
        else if (tol) {
          const e = osa(w, kw, tol)
          d = e <= tol ? 1 + e : null
        } else d = null
        if (d === null || d < 0) continue
        for (const e of es) {
          if (kind && e.kind !== kind) continue
          const rank = [d, PRIO[e.kind], k.length, cpLen(e.label), e.iri || e.value || '']
          if (best === null || cmpTuple(rank, best[0]) < 0) best = [rank, e]
        }
      }
    }
    const r = best ? best[1] : null
    memo.set(mk, r)
    return r
  }
}

// --------------------------------------------------------------------------------------------- chemins (paths.py)

const NAMEISH = /(display|name|label|title|designation|nom|libelle)/i
const VAR_RE = /^[A-Za-z_][A-Za-z0-9_]{0,30}$/

class Graph {
  private readonly c = new Map<string, [string, string, boolean][]>()
  constructor(private readonly sg: Vocabulary) {}
  neighbours(cls: string): [string, string, boolean][] {
    let out = this.c.get(cls)
    if (!out) {
      const d = this.sg.forClass(cls)
      out = []
      for (const e of [...d.outgoing, ...d.incoming]) {
        if (!e.targets_restricted) continue
        for (const t of e.targets) if (t.direct) out.push([e.iri, t.iri, e.inverse])
      }
      this.c.set(cls, out)
    }
    return out
  }
}

/** Variable SPARQL tirée du nom local (`paths._var_for`) : lettres et chiffres ASCII, 20 au plus, première en minuscule. */
export function varFor(name: string, taken: Set<string>): string {
  let base = cpSlice(localName(name).replace(/[^A-Za-z0-9_]/gu, ''), 0, 20) || 'x'
  base = base[0].toLowerCase() + base.slice(1)
  if (!VAR_RE.test(base)) base = 'x'
  let cand = base
  let i = 2
  while (taken.has(cand)) cand = `${base}${i++}`
  taken.add(cand)
  return cand
}

/** Distance de `c` à chacune de ses classes (elle-même 0, parent direct 1, …) (`paths._depths`). */
function depths(sg: Vocabulary, c: string): Map<string, number> {
  const out = new Map<string, number>([[c, 0]])
  let frontier = [c]
  let d = 0
  while (frontier.length) {
    d += 1
    const nxt: string[] = []
    for (const x of frontier) {
      for (const p of sg.classes.get(x)?.parents ?? []) {
        if (!out.has(p)) { out.set(p, d); nxt.push(p) }
      }
    }
    frontier = nxt
  }
  return out
}

/** L88 : distance entre la classe et le domaine déclaré de l'attribut (`paths._domain_distance`). */
function domainDistance(sg: Vocabulary, dp: Map<string, number>, iri: string): number {
  const a = sg.attributes.get(iri)
  const dom = a?.domain?.length ? a.domain : a?.effective_domain?.all_of ?? []
  let best = 99
  for (const x of dom) { const k = dp.get(x); if (k !== undefined && k < best) best = k }
  return best
}

/** Attribut « nom » d'une classe (`paths._name_prop`). L88 : parmi les attributs au nom évocateur, le plus propre à la classe d'abord
 *  (`brandName` de Brand avant `displayName` hérité de Party), à distance égale l'ordre de l'IRI, point de code (L89, D-L89-05). */
export function nameProp(sg: Vocabulary, c: string, prefer: string | null = null): string {
  const props = sg.forClass(c).data_properties.filter((d) => d.value_kind === 'text')
  if (prefer && props.some((d) => d.iri === prefer)) return prefer
  const named = props.filter((d) => !d.synthetic && NAMEISH.test(localName(d.iri)))
  if (named.length) {
    const dp = depths(sg, c)
    let best = named[0]
    let bd = domainDistance(sg, dp, best.iri)
    for (const d of named.slice(1)) {
      const k = domainDistance(sg, dp, d.iri)
      if (k < bd || (k === bd && cmpStr(d.iri, best.iri) < 0)) { best = d; bd = k }   // L89 : égalité = plus petit IRI (point de code)
    }
    return best.iri
  }
  return props.find((d) => !d.synthetic)?.iri ?? RDFS + 'label'
}

type Hop = [string, string, boolean]

/** Parcours en largeur multi-sources (`paths._shortest`) : (classe de départ, [(propriété, classe atteinte, inverse)]) ou null. */
function shortest(g: Graph, sg: Vocabulary, sources: string[], target: string, maxLen = 4): [string, Hop[]] | null {
  const goal = sg.down(target)
  let frontier: [string, string, Hop[]][] = sources.map((s) => [s, s, []])
  const seen = new Set(sources)
  for (let step = 0; step < maxLen; step++) {
    const nxt: [string, string, Hop[]][] = []
    for (const [start, c, hops] of frontier) {
      for (const [prop, toC, inv] of sortedBy(g.neighbours(c), (e) => [e[2], e[0], e[1]])) {
        if (seen.has(toC)) continue
        seen.add(toC)
        const h2: Hop[] = [...hops, [prop, toC, inv]]
        if (goal.has(toC)) return [start, h2]
        nxt.push([start, toC, h2])
      }
    }
    frontier = nxt
  }
  return null
}

// --------------------------------------------------------------------------------------------- analyse

const OPS: Record<string, string> = {
  'plus de': 'gt', 'plus que': 'gt', 'superieur a': 'gt', 'superieure a': 'gt', 'more than': 'gt', 'greater than': 'gt',
  over: 'gt', above: 'gt',
  'au moins': 'ge', 'at least': 'ge', minimum: 'ge', min: 'ge',
  'moins de': 'lt', 'moins que': 'lt', 'inferieur a': 'lt', 'inferieure a': 'lt', 'less than': 'lt', under: 'lt', below: 'lt',
  'au plus': 'le', 'at most': 'le', maximum: 'le', max: 'le',
  'egal a': 'eq', 'egale a': 'eq', 'equal to': 'eq', equals: 'eq',
  entre: 'between', between: 'between',
  after: 'gt', apres: 'gt', since: 'ge', depuis: 'ge', before: 'lt', avant: 'lt',
  in: 'in', en: 'in', during: 'in', durant: 'in',
}
const SYM: Record<string, string> = { '>': 'gt', '>=': 'ge', '<': 'lt', '<=': 'le', '=': 'eq' }
const CONN_OR = new Set(['or', 'ou', ',', '/', ';', '|'])
const CONN_AND = new Set(['and', 'et'])
const isConn = (k: string) => CONN_OR.has(k) || CONN_AND.has(k)
const INTEGER_TYPES = new Set(['integer', 'int', 'long', 'short', 'byte', 'nonNegativeInteger', 'positiveInteger', 'negativeInteger',
  'nonPositiveInteger', 'unsignedInt', 'unsignedLong'].map((n) => XSD + n))
const IGNORABLE = new Set(Array.from('?!.,;:\'’"«»()-/|'))
const FOUR_DIGITS = /^\p{Nd}{4}$/u

/** Un opérateur suivi d'un nombre commence au jeton `k` (« over 1000 », « plus de 300 »). */
function numberOp(toks: Tok[], k: number): boolean {
  const [op, size] = numOp(toks, k)
  return op !== null && k + size < toks.length && toks[k + size].kind === 'number'
}

function numOp(toks: Tok[], k: number): [string | null, number] {
  if (k < toks.length && toks[k].kind === 'op') return [SYM[toks[k].key], 1]
  for (const size of [2, 1]) {
    const ws = toks.slice(k, k + size).filter((t) => t.kind === 'word').map((t) => t.key)
    if (ws.length === size) {
      const op = OPS[ws.join(' ')]
      if (op !== undefined && !ws.some((w) => w.includes(' '))) return [op, size]
    }
  }
  return [null, 0]
}

function filt(v: string, kind: Filter['kind'], extra: Partial<Filter> = {}): Filter {
  return { var: v, kind, property_iri: null, value: null, value2: null, values: [], lang: null, datatype: null, is_iri: false,
    case_insensitive: true, negate: false, as_values: false, fold: false, ...extra }
}

class State {
  tokens: Tok[] = []
  guided: QueryTree | null = null
  sparql: string | null = null
  unmatched: string[] = []
  notes: Note[] = []
  text: string[] = []
  widened = false
  mixed: Record<string, Cond> = {}   // L87 : variable -> groupe racine des valeurs mixtes
  alts: [Filter, string[], boolean][] = []
  wanted: { class: string; terms: string[] }[] = []
  choices: Analysis['individual_choices'] = []
  constructor(readonly msgLang: 'fr' | 'en') {}
  note(code: NoteCode, params: Record<string, string | number | string[]> = {}): void {
    this.notes.push({ code, params, text: noteText(code, params, this.msgLang) })
  }
}

/** Positions UTF-16 de chaque point de code, plus la fin. */
function utf16Offsets(a: string[]): number[] {
  const off = [0]
  for (const ch of a) off.push(off[off.length - 1] + ch.length)
  return off
}

function toAnalysis(a: State): Analysis {
  const off = utf16Offsets(a.text)
  return {
    contract_version: CONTRACT_VERSION,
    tokens: a.tokens.map((t) => ({ start: t.start, end: t.end, start_utf16: off[t.start], end_utf16: off[t.end], text: t.text,
      role: t.role, use: t.use, iri: t.iri, label: t.label })),
    unmatched: a.unmatched, notes: a.notes, widened: a.widened || a.unmatched.length > 0,
    tree: a.guided, tree_logic: logicTree(a.guided, a.alts), sparql: a.sparql,
    individual_requests: a.wanted, individual_choices: a.choices,
  }
}

/**
 * Analyse d'une phrase libre (référence : la route `/query/search/parse` d'OntoForge, `search.parse` puis `Analysis.to_json`).
 * Une IRI invalide dans le vocabulaire (GuidedError) donne une analyse sans requête et une note `analysis_error`, comme la route.
 */
export function parse(text: string, vocab: Vocabulary, opts: ParseOptions = {}): Analysis {
  const msgLang = opts.msgLang === 'en' ? 'en' : 'fr'
  try {
    return toAnalysis(run(text, vocab, opts.lang ?? vocab.lang, msgLang, opts.limit ?? LIVE_LIMIT, opts.picks))
  } catch (exc) {
    if (!(exc instanceof GuidedError)) throw exc
    const a = new State(msgLang)
    a.text = cps(cpSlice(text, 0, MAX_TEXT))
    a.tokens = tokenizeCps(a.text)
    a.note('analysis_error', { message: exc.message })
    return toAnalysis(a)
  }
}

function run(text0: string, vocab: Vocabulary, lang: string, msgLang: 'fr' | 'en', limit: number, picks?: Record<string, string>): State {
  const a = new State(msgLang)
  const sg = vocab.withLang(lang)
  const onto = sg
  let text = cpSlice(text0, 0, MAX_TEXT).normalize('NFC')
  if (/\\[uU]/.test(text)) {
    text = text.replace(/\\(?=[uU])/g, ' ')
    a.note('backslash_u_replaced')
  }
  const chars = cps(text)
  let toks = tokenizeCps(chars)
  a.text = chars
  const covered = new Set<string>()
  for (const t of toks) for (let x = t.start; x < t.end; x++) covered.add(chars[x])
  const ignored = chars.filter((ch) => !isSpace(ch) && !covered.has(ch) && !IGNORABLE.has(ch))
  if (ignored.length) {
    a.note('ignored_characters', { characters: Array.from(new Set(ignored)).slice(0, 12).join('') })
    a.widened = true
  }
  if (toks.length > MAX_TOKENS) {
    toks = toks.slice(0, MAX_TOKENS)
    a.note('sentence_truncated', { max_tokens: MAX_TOKENS })
  }
  a.tokens = toks
  const idx = sg.cached('qgi-index', () => buildIndex(sg))
  const loose = looseIn(idx)
  fullLabels(toks, match(toks, idx, loose), sg).forEach(([pos, alts], g) => {
    const e = alts[0]
    for (const p of pos) {
      const t = toks[p]
      t.role = e.kind === 'literal' ? 'value' : e.kind
      t.iri = e.iri
      t.label = e.label
      t.entry = e
      t.group = g
      t.alts = alts
    }
  })
  for (const t of toks) {
    if (!t.role) {
      t.role = t.kind === 'number' ? 'number' : t.kind === 'op' ? 'operator' : t.kind === 'quoted' ? 'text' : t.kind === 'sep' ? 'stop'
        : STOP.has(t.key) || NEG.has(t.key) ? 'stop' : 'unknown'
    }
  }
  valuesByRange(a, toks, sg)

  const heads: number[] = []
  const seenG = new Set<number>()
  toks.forEach((t, i) => {
    if (t.entry !== null && !seenG.has(t.group)) {
      seenG.add(t.group)
      heads.push(i)
    }
  })
  const mark = (g: number, use: TokenUse): void => {
    for (const t of toks) if (t.group === g) t.use = use
  }
  const lastOf = (g: number): number => {
    let m = -1
    toks.forEach((x, j) => { if (x.group === g) m = j })
    return m
  }

  const taken = new Set<string>()
  const placed: [string, string | null][] = []
  let steps: Step[] = []
  let filters: Filter[] = []
  let select: SelectItem[] = []
  const firstClass = heads.find((i) => (toks[i].entry as Entry).kind === 'class')
  let rootC: string | null = null
  if (firstClass !== undefined) {
    rootC = toks[firstClass].iri
    mark(toks[firstClass].group, 'root')
  } else {
    for (const i of heads) {
      let e = toks[i].entry as Entry
      if (e.kind === 'attribute') {
        const dom = onto.declaredDomain(e.iri as string, 'attribute').filter((d) => onto.classes.has(d))
        if (dom.length) {
          rootC = dom[0]
          break
        }
      }
      if (e.kind === 'value' && e.types.length) {
        rootC = e.types[0]
        break
      }
      if (e.kind === 'relation') {
        e = surfaceChoice(toks, i, toks[i].alts.filter((x) => x.kind === 'relation'), onto) ?? e
        toks[i].entry = e
        toks[i].iri = e.iri
        toks[i].label = e.label
        const dom = onto.declaredDomain(e.iri as string, 'relation').filter((d) => onto.classes.has(d))
        if (dom.length) {
          rootC = dom[0]
          break
        }
      }
    }
  }
  if (rootC === null) {
    a.note('no_class')
    extendLabels(toks, sg)
    finish(a, toks)
    return a
  }
  const root = { var: varFor(rootC, taken), class_iri: rootC as string | null }
  placed.push([root.var, rootC])
  const graph = new Graph(sg)
  /** SEC-L96-01 : `v` est dans une négation qui a déjà sa valeur (« not made by renault … »). La suite de la phrase porte sur ce qui
   *  est cherché, jamais sur l'intérieur de cette négation : un critère de plus y élargirait le résultat sans le dire. */
  const closed = (v: string): boolean => {
    let top: Step | null = null
    for (let s = steps.find((x) => x.to_var === v); s; s = steps.find((x) => x.to_var === (s as Step).from_var)) if (s.negated) top = s
    if (top === null) return false
    const inside = new Set<string>([top.to_var])
    for (const s of steps) if (inside.has(s.from_var)) inside.add(s.to_var)   // un pas part toujours d'une variable déjà placée
    return filters.some((f) => inside.has(f.var)) || Object.keys(a.mixed).some((x) => inside.has(x))
  }
  const openPlaced = (): [string, string | null][] => placed.filter(([v]) => !closed(v))
  const placedClasses = () => openPlaced().map(([, c]) => c).filter((c): c is string => Boolean(c))

  const varForClass = (c: string): string | null => {
    const here = openPlaced()
    for (let x = here.length - 1; x >= 0; x--) {
      const [v, cc] = here[x]
      if (cc && (cc === c || sg.down(c).has(cc) || sg.down(cc).has(c))) return v
    }
    return null
  }

  const attach = (c: string, neg = false): string | null => {
    const v = varForClass(c)
    if (v && !(neg && negatedVar(v))) return v   // « sans marque sans … » : une négation de plus part du dehors, jamais d'une autre négation
    const here = openPlaced().filter(([x]) => !(neg && negatedVar(x)))
    const from = here.map(([, cc]) => cc).filter((cc): cc is string => Boolean(cc))
    let path = shortest(graph, sg, from, c)
    if (path === null) {
      const ups = sortedStr([...sg.up(c)].filter((x) => x !== c))
      for (const sup of ups) {
        path = shortest(graph, sg, from, sup)
        if (path !== null) {
          const hops = path[1]
          const lastHop = hops[hops.length - 1]
          path = [path[0], [...hops.slice(0, -1), [lastHop[0], c, lastHop[2]]]]
          break
        }
      }
    }
    if (path === null) return null
    const [startC, hops] = path
    let cur = (here.find(([, cc]) => cc === startC) as [string, string | null])[0]
    hops.forEach(([prop, toC, inv], k) => {
      const nv = varFor(toC, taken)
      steps.push({ from_var: cur, property_iri: prop, inverse: inv, to_var: nv, to_class_iri: toC, optional: false,
        negated: neg && k === hops.length - 1 })
      placed.push([nv, toC])
      cur = nv
    })
    return cur
  }

  const placedClass = (v: string): string | null => placed.find(([vv]) => vv === v)?.[1] ?? null
  const varForProp = (p: string): string | null => {
    const here = openPlaced()
    for (let x = here.length - 1; x >= 0; x--) {
      const [v, c] = here[x]
      if (c && sg.applies(p, c, 'out') !== false) return v
    }
    return null
  }

  /** `v` est à l'intérieur d'une négation (pas nié, ou pas qui en part). */
  const negatedVar = (v: string | null): boolean => {
    for (let s = steps.find((x) => x.to_var === v); s; s = steps.find((x) => x.to_var === (s as Step).from_var)) if (s.negated) return true
    return false
  }
  const useNeg = (...xs: (number | null)[]): void => {
    for (const x of xs) {
      if (x !== null) {
        toks[x].role = 'operator'
        toks[x].use = 'filter'
      }
    }
  }
  /** L96 : les critères ajoutés depuis `n0` sont niés (« mileage not over 1000 », « registration not "AB" »). */
  const negateFrom = (n0: number, ...xs: (number | null)[]): void => {
    if (filters.length > n0) {
      for (const f of filters.slice(n0)) f.negate = true
      useNeg(...xs)
    }
  }

  const consumed = new Set<number>()
  let prevValueEnd = -1
  let k = 0
  while (k < heads.length) {
    const i = heads[k]
    const t = toks[i]
    let e = t.entry as Entry
    const g = t.group
    const last = lastOf(g)
    let ni = negBefore(toks, i)
    const n0 = filters.length
    if (e.kind === 'class') {
      const nSteps = steps.length
      const v = t.use === 'root' ? root.var : attach(e.iri as string, ni !== null)
      if (steps.length > nSteps) useNeg(ni)   // sinon la classe est déjà citée : la négation n'a rien nié ici
      const nxtI = last + 1
      if (v && nxtI < toks.length && (toks[nxtI].role === 'unknown' || toks[nxtI].kind === 'quoted')) {
        let [groups, connAnd, lastUsed] = valueGroups(toks, g, null, false)
        const nx = lastUsed + 1 + (lastUsed + 1 < toks.length && isConn(toks[lastUsed + 1].key) ? 1 : 0)
        const negNext = nx < toks.length && toks[nx].kind === 'word' && NEG.has(toks[nx].key)   // « sans marque renault sans … »
        if (groups.length && !(lastUsed + 1 >= toks.length || toks[lastUsed + 1].kind === 'sep' || negNext)) groups = []
        if (groups.length) {
          const texts = groups.map((gr) => groupValue(toks, gr)[1])
          if (!individualFilter(a, sg, filters, toks, groups, lastUsed, v, e.iri as string, texts, picks, nameProp(sg, e.iri as string))) {
            textFilter(a, filters, toks, groups, lastUsed, v, nameProp(sg, e.iri as string), texts, false, sg)
          }
          if (ni !== null && toks[ni].use === null) {   // classe déjà citée : c'est sa valeur qui est niée
            negateFrom(n0, ni)
            if (filters.length === n0 && a.mixed[v]) {   // SEC-L96-02 : valeurs connues et inconnues, en groupe OU
              a.mixed[v].items[a.mixed[v].items.length - 1].negate = true
              useNeg(ni)
            }
          }
          if (connAnd && groups.length > 1) a.note('and_read_as_or')
          while (k + 1 < heads.length && heads[k + 1] <= lastUsed) k += 1
        }
      }
      if (t.use === 'root') {
        k += 1
        continue
      }
      mark(g, v ? 'step' : 'unlinked')
      if (!v) {
        a.note('class_unlinked', { label: e.label })
        a.unmatched.push(t.text)
      }
    } else if (e.kind === 'relation') {
      const rels = surfaceRank(toks, i, t.alts.filter((x) => x.kind === 'relation'), onto)
      const sure = (alt: Entry): boolean => placed.some(([, c]) => Boolean(c)
        && (sg.applies(alt.iri as string, c as string, 'out') === true || sg.applies(alt.iri as string, c as string, 'in') === true))
      let pick: Entry | null = rels.find(sure) ?? null
      if (pick === null) {
        let bestLen: number | null = null
        for (const alt of rels) {
          const dom = onto.declaredDomain(alt.iri as string, 'relation').filter((d) => onto.classes.has(d))
          if (!dom.length) continue
          let nHops: number | null
          if (varForClass(dom[0])) nHops = 0
          else {
            const pth = shortest(graph, sg, placedClasses(), dom[0])
            nHops = pth ? pth[1].length : null
          }
          if (nHops !== null && (bestLen === null || nHops < bestLen)) {
            pick = alt
            bestLen = nHops
          }
        }
        if (pick !== null) attach(onto.declaredDomain(pick.iri as string, 'relation').filter((d) => onto.classes.has(d))[0])
      }
      if (pick === null) {
        pick = rels.find((alt) => placed.some(([, c]) => Boolean(c) && sg.applies(alt.iri as string, c as string, 'out') === null)) ?? null
      }
      if (pick === null) {
        pick = surfaceChoice(toks, i, rels, onto) ?? e
        const dom = onto.declaredDomain(pick.iri as string, 'relation').filter((d) => onto.classes.has(d))
        if (!(dom.length && attach(dom[0]))) {
          const cls = loose(stem(t.text), 'class')
          if (cls !== null && attach(cls.iri as string)) {
            t.role = 'class'
            t.iri = cls.iri
            t.label = cls.label
            t.entry = cls
            mark(g, 'step')
            k += 1
            continue
          }
        }
      }
      e = pick
      t.entry = e
      t.iri = e.iri
      t.label = e.label
      const nxt = k + 1 < heads.length ? heads[k + 1] : null
      const ne = nxt !== null ? toks[nxt].entry : null
      let targetC: string | null = ne && ne.kind === 'class' ? ne.iri : ne && ne.kind === 'value' && ne.types.length ? ne.types[0] : null
      let src: string | null = null
      let inv = false
      const [groups, connAnd, lastUsed] = valueGroups(toks, g)
      // L96 : « not made by X », « sans … X » ; « made by not X » se lit pareil. Deux négations s'annulent.
      const nj = groups.length ? negBetween(toks, last + 1, groups[0][0]) : null
      const relIri = e.iri as string
      let here = openPlaced()
      let carried = here.some(([, c]) => Boolean(c) && sg.applies(relIri, c as string, 'out') !== false)
      if (!carried && here.length < placed.length) {   // SEC-L96-01 : seule une négation fermée la porte : nouveau chemin depuis le dehors
        const dom = onto.declaredDomain(relIri, 'relation').filter((d) => onto.classes.has(d))
        carried = dom.length > 0 && attach(dom[0]) !== null
        here = openPlaced()
      }
      // L97 : « made by renault made by toyota » : la valeur est une cible, la relation repart de la classe qui la porte ; à rebours
      // seulement si la valeur est elle-même une source (« Brand made by clio » : clio est un modèle)
      const subject = groups.some((gr) => gr.some((x) => {
        const en = toks[x].entry
        return en !== null && en.kind === 'value' && en.types.some((ty) => sg.applies(relIri, ty, 'out') === true)
      }))
      const forward = groups.length > 0 && !subject
      for (let x = here.length - 1; x >= 0; x--) {
        const [v, c] = here[x]
        if (c && sg.applies(relIri, c, 'out') !== false) {
          src = v
          break
        }
        // avec une négation, pas de lien à rebours (« made by renault not made by toyota ») si une classe citée porte la relation
        if (c && sg.applies(relIri, c, 'in') === true && !(carried && (forward || ni !== null || nj !== null || negatedVar(v)))) {
          src = v
          inv = true
          break
        }
      }
      if (src === null) {
        mark(g, 'unlinked')
        a.unmatched.push(t.text)
        a.note('property_unattached', { label: e.label })
      } else {
        if (targetC === null) {
          const tg = sg.targetClasses(e.iri as string, placedClass(src), inv)
          const directs = tg.targets.filter((x) => x.direct).map((x) => x.iri)
          const direct = directs.length ? directs : tg.targets.map((x) => x.iri)
          targetC = tg.restricted && direct.length ? direct[0] : null
        }
        const nv = varFor(targetC || (e.iri as string), taken)
        steps.push({ from_var: src, property_iri: e.iri as string, inverse: inv, to_var: nv, to_class_iri: targetC, optional: false, negated: false })
        placed.push([nv, targetC])
        mark(g, 'step')
        if (ni !== null || nj !== null) {
          steps[steps.length - 1].negated = (ni === null) !== (nj === null)
          useNeg(ni, nj)
        }
        if (groups.length) {
          const vals = groups.map((gr) => groupValue(toks, gr))
          if (vals.every(([iri]) => iri)) {
            filters.push(filt(nv, 'in_values', { values: vals.map(([iri]) => iri as string), is_iri: true }))
            markValues(toks, groups, lastUsed)
          } else if (individualFilter(a, sg, filters, toks, groups, lastUsed, nv, targetC, vals.map(([, txt]) => txt), picks,
            targetC ? nameProp(sg, targetC) : RDFS + 'label')) {
            // L75 : valeurs reconnues comme individus de la portée (VALUES) ; L87 : mixte = connues exactes OU inconnues en texte
          } else {
            const prop = targetC ? nameProp(sg, targetC) : RDFS + 'label'
            textFilter(a, filters, toks, groups, lastUsed, nv, prop, vals.map(([, txt]) => txt), false, sg)
          }
          if (steps[steps.length - 1].negated && (vals.some(([, txt]) => cpLen(txt) > MAX_LOGIC_VALUE) || !(filters.length > n0 || a.mixed[nv]))) {
            // SEC-L96-03 : valeur incherchable ou tronquée. La nier exclurait bien plus que demandé : lien retiré, tout est signalé
            steps.pop()
            placed.pop()
            filters.splice(n0)
            delete a.mixed[nv]
            for (const x of [ni, nj, ...groups.flat()]) {
              if (x !== null) {
                toks[x].role = 'unknown'
                toks[x].use = null
              }
            }
            mark(g, 'unlinked')
            a.widened = true
          }
          if (connAnd && groups.length > 1) a.note('and_read_as_or')
          while (k + 1 < heads.length && heads[k + 1] <= lastUsed) k += 1
        } else if (ne !== null && ne.kind === 'class') {
          mark(toks[nxt as number].group, 'step')
          k += 1
        }
      }
    } else if (e.kind === 'attribute') {
      const p = e.iri as string
      let v = varForProp(p)
      if (v === null) {
        const dom = onto.declaredDomain(p, 'attribute').filter((d) => onto.classes.has(d))
        v = dom.length ? attach(dom[0]) : null
      }
      if (v === null) {
        mark(g, 'unlinked')
        a.unmatched.push(t.text)
        a.note('property_unattached', { label: e.label })
        k += 1
        continue
      }
      let j = last + 1
      let nk: number | null = null   // négation entre l'attribut et sa valeur (« mileage not over 1000 »)
      while (j < toks.length && toks[j].kind === 'word' && (STOP.has(toks[j].key) || NEG.has(toks[j].key)) && numOp(toks, j)[0] === null) {
        if (NEG.has(toks[j].key)) nk = j
        j += 1
      }
      let [op, size] = numOp(toks, j)
      const vk = sg.attributeKind(p)
      let nj = j + size
      let f: Filter | null = null
      let used = range(last + 1, nj)
      if (!(nj < toks.length && toks[nj].kind === 'number') && op === null) {
        let b = i - 1
        while (b >= 0 && toks[b].kind === 'word' && STOP.has(toks[b].key) && toks[b].use === null) b -= 1
        if (b >= 0 && toks[b].kind === 'number' && toks[b].use === null) {
          let broke = false
          for (const sizeB of [2, 1]) {
            const [ob, sb] = b - sizeB >= 0 ? numOp(toks, b - sizeB) : [null, 0]
            if (ob && sb === sizeB && ob !== 'between') {
              op = ob
              used = range(b - sizeB, b)
              broke = true
              break
            }
          }
          if (!broke) used = []
          used.push(...range(b + 1, i))
          nj = b
          if (ni === null) ni = negBefore(toks, Math.min(b, ...used))   // « not over 1000 mileage »
        }
      }
      if (nj < toks.length && toks[nj].kind === 'number' && toks[nj].use === null) {
        const n1 = toks[nj].key
        used.push(nj)
        if (op === 'between' && nj + 2 < toks.length && AND_AS_OR.has(toks[nj + 1].key) && toks[nj + 2].kind === 'number') {
          used.push(nj + 1, nj + 2)
          const [lo, hi] = sortedBy([n1, toks[nj + 2].key], (x) => [pyFloat(x) as number])
          f = rangeFilter(p, vk, lo, hi)
        } else if (vk === 'date' && FOUR_DIGITS.test(n1)) {
          const y = Number(pyInt(n1))
          const table: Record<string, [string | null, string | null]> = {
            gt: [`${y + 1}-01-01`, null], ge: [`${y}-01-01`, null], lt: [null, `${y - 1}-12-31`], le: [null, `${y}-12-31`],
          }
          const [lo, hi] = table[op ?? ''] ?? [`${y}-01-01`, `${y}-12-31`]
          f = filt('_', 'date_range', { property_iri: p, value: lo, value2: hi })
        } else {
          let lo: string | null = n1
          let hi: string | null = n1
          if (op === 'in') op = null
          if (op === 'gt' || op === 'ge') hi = null
          else if (op === 'lt' || op === 'le') lo = null
          if (op === 'gt' || op === 'lt') {
            if (vk === 'number' && isIntegerProp(onto, p) && !n1.includes('.')) {
              const n = pyInt(n1) as bigint
              ;[lo, hi] = op === 'gt' ? [(n + 1n).toString(), null] : [null, (n - 1n).toString()]
            } else a.note('strict_bound_inclusive', { label: e.label })
          }
          f = rangeFilter(p, vk, lo, hi)
        }
      } else if (nj < toks.length && toks[nj].kind === 'quoted' && toks[nj].key) {
        const [groups, connAnd, lastUsed] = valueGroups(toks, g, nj)
        textFilter(a, filters, toks, groups, lastUsed, v, p, groups.map((gr) => groupValue(toks, gr)[1]), op === 'eq', sg)
        if ((ni === null) !== (nk === null)) negateFrom(n0, ni, nk)
        if (connAnd && groups.length > 1) a.note('and_read_as_or')
        for (const x of used) {
          if (toks[x].role === 'stop' || toks[x].role === 'operator' || toks[x].role === 'unknown') {
            toks[x].role = 'operator'
            toks[x].use = 'filter'
          }
        }
        mark(g, 'filter')
        while (k + 1 < heads.length && heads[k + 1] <= lastUsed) k += 1
        k += 1
        continue
      } else if (nj < toks.length && toks[nj].entry !== null && (toks[nj].entry as Entry).kind === 'literal'
        && (toks[nj].entry as Entry).prop === p) {
        const lit = toks[nj].entry as Entry
        f = filt(v, 'equals', { property_iri: p, value: lit.value })
        mark(toks[nj].group, 'filter')
        while (k + 1 < heads.length && toks[heads[k + 1]].group === toks[nj].group) k += 1
      }
      if (f !== null) {
        f.var = v
        filters.push(f)
        if ((ni === null) !== (nk === null)) negateFrom(n0, ni, nk)
        mark(g, 'filter')
        for (const x of used) {
          if (toks[x].role === 'unknown') toks[x].role = 'operator'
          if (['number', 'operator', 'text', 'stop'].includes(toks[x].role)) {
            toks[x].use = 'filter'
            consumed.add(x)
          }
        }
      } else if (vk === 'text' && valueGroups(toks, g)[0].length) {
        const [groups, connAnd, lastUsed] = valueGroups(toks, g)
        textFilter(a, filters, toks, groups, lastUsed, v, p, groups.map((gr) => groupValue(toks, gr)[1]), false, sg)
        if ((ni === null) !== (nk === null)) negateFrom(n0, ni, nk)
        mark(g, 'filter')
        if (connAnd && groups.length > 1) a.note('and_read_as_or')
        while (k + 1 < heads.length && heads[k + 1] <= lastUsed) k += 1
      } else {
        select.push({ var: v, property_iri: p, label: false })
        mark(g, 'column')
      }
    } else if (e.kind === 'value' && e.iri) {
      const c = e.types.length ? e.types[0] : null
      const nSteps = steps.length
      const joined = prevValueEnd >= 0 && range(prevValueEnd + 1, i).some((x) => isConn(toks[x].key))
      let v: string | null = null
      if (c && joined) {   // « without diesel or electric » : la même négation, encore ouverte à ses autres valeurs
        const fits = (cc: string | null): boolean => Boolean(cc) && (cc === c || sg.down(c).has(cc as string) || sg.down(cc as string).has(c))
        v = [...filters].reverse().find((f) => f.kind === 'in_values' && f.is_iri && f.property_iri === null
          && placed.some(([vv, cc]) => vv === f.var && fits(cc)))?.var ?? null
      }
      v = v ?? (c ? attach(c, ni !== null) : null)
      if (v === null) {
        mark(g, 'unlinked')
        a.unmatched.push(t.text)
      } else {
        const wantNeg = ni !== null && !negatedVar(v)   // « without diesel » : la négation porte déjà sur le lien, la valeur reste positive
        if (ni !== null && (wantNeg || steps.length > nSteps)) useNeg(ni)
        const same = filters.find((f) => f.var === v && f.kind === 'in_values' && f.is_iri && f.property_iri === null
          && (f.negate === wantNeg || (f.negate && joined)))
        if (same !== undefined) {
          same.values.push(e.iri)
          if (i > 0 && range(prevValueEnd + 1, i).some((x) => CONN_AND.has(toks[x].key))) a.note('and_read_as_or')
          for (const x of range(prevValueEnd + 1, i)) {
            if (isConn(toks[x].key)) {
              toks[x].role = 'operator'
              toks[x].use = 'filter'
            }
          }
        } else filters.push(filt(v, 'in_values', { values: [e.iri], is_iri: true, negate: wantNeg }))
        prevValueEnd = lastOf(g)
        mark(g, 'filter')
      }
    } else if (e.kind === 'literal') {
      const pv = varForProp(e.prop as string)
      if (pv === null) {
        mark(g, 'unlinked')
        a.unmatched.push(t.text)
      } else {
        filters.push(filt(pv, 'equals', { property_iri: e.prop, value: e.value }))
        if (ni !== null) negateFrom(n0, ni)
        mark(g, 'filter')
      }
    }
    k += 1
  }

  toks.forEach((t, i) => {
    if (t.kind === 'quoted' && t.use === null && t.key) {
      const here = openPlaced()
      const [v, c] = here[here.length - 1][1] ? here[here.length - 1] : here[0]
      const prop = c ? nameProp(sg, c) : RDFS + 'label'
      const exact = i > 0 && toks[i - 1].kind === 'op' && toks[i - 1].key === '='
      const key = clipValue(a, t.key, exact)   // L89 : bornée dès l'analyse (SEC-L87-04)
      const pat = key === null ? '' : accentRegex(key)
      if (key === null) {
        // « égal à » d'une valeur trop longue : refusée, note déjà posée
      } else if (pat) {
        filters.push(textValueFilter(sg, v, prop, key, pat, exact))
        t.use = 'filter'
        const ni = negBefore(toks, exact ? i - 1 : i)
        if (ni !== null) negateFrom(filters.length - 1, ni)
        if (exact) toks[i - 1].use = 'filter'
      } else {
        a.note('value_not_searchable', { value: cpSlice(t.key, 0, 30) })
        a.widened = true
      }
    }
  })
  for (const t of toks) if (t.kind === 'number' && t.use === null) a.note('number_without_attribute', { number: t.text })
  const nested = nestNegations(steps, filters, a.mixed, a.alts)
  steps = nested.steps
  filters = nested.filters
  if (select.length) {
    const inner = new Set([...nested.inner, ...steps.filter((s) => s.negated).map((s) => s.to_var)])   // rien de nié ne peut être une colonne
    select = [...placed.filter(([v]) => !inner.has(v)).map(([v]) => ({ var: v, property_iri: null, label: false })),
      ...select.filter((s) => !inner.has(s.var))]
  }
  a.guided = { root: { var: root.var, class_iri: root.class_iri }, steps, filters, select, order_by: [], limit, offset: null,
    distinct: true, subclasses: false, label_lang: null, logic: a.mixed }
  if (!(limit >= 1 && limit <= 10000)) throw new QgiError('invalid-query', `limit doit être compris entre 1 et 10000`)
  a.sparql = toSparql(a.guided, sg, sg.prefixes)
  extendLabels(toks, sg)
  finish(a, toks)
  return a
}

const newCond = (extra: Partial<Cond>): Cond => ({ type: 'group', ops: [], items: [], negate: false, filter: null, path: [], where: null, ...extra })

/** L96 : mot de négation libre avant le jeton `i`, mots vides tolérés (« ne sont PAS fabriqués », « n'ont PAS de moteur »). */
function negBefore(toks: Tok[], i: number): number | null {
  for (let j = i - 1; j >= 0 && toks[j].kind === 'word' && toks[j].entry === null && toks[j].use === null; j--) {
    if (NEG.has(toks[j].key)) return j
    if (!STOP.has(toks[j].key) || isConn(toks[j].key)) return null
  }
  return null
}

function negBetween(toks: Tok[], start: number, end: number): number | null {
  for (let x = start; x < end; x++) if (toks[x].kind === 'word' && toks[x].entry === null && NEG.has(toks[x].key)) return x
  return null
}

/**
 * L96 : un pas nié dont l'extrémité porte des critères ou d'autres pas (« not made by renault ») devient une condition liée niée de
 * l'arbre logique (L69) : NOT EXISTS { le lien, ses critères }. Un pas nié sans critère reste linéaire.
 */
function nestNegations(steps: Step[], filters: Filter[], mixed: Record<string, Cond>, alts: [Filter, string[], boolean][]):
  { steps: Step[]; filters: Filter[]; inner: Set<string> } {
  const inner = new Set<string>()
  const ands = (n: number) => Array.from({ length: Math.max(n - 1, 0) }, () => 'and' as const)
  const cond = (s: Step): Cond => {
    inner.add(s.to_var)
    const items: Cond[] = []
    for (const f of filters) {
      if (f.var !== s.to_var) continue
      const src = alts.find(([x]) => x === f)
      if (src && src[1].length > 1) {
        items.push(newCond({ negate: f.negate, ops: src[1].slice(1).map(() => 'or' as const), items: src[1].map((tx) => newCond({ type: 'filter',
          filter: filt(f.var, src[2] ? 'equals' : 'text_contains', { property_iri: f.property_iri, value: tx, fold: true }) })) }))
      } else items.push(newCond({ type: 'filter', filter: { ...f, as_values: false } }))
    }
    if (Object.hasOwn(mixed, s.to_var)) {
      items.push(...mixed[s.to_var].items)
      delete mixed[s.to_var]
    }
    for (const c of steps) if (c.from_var === s.to_var) items.push(cond(c))
    let path = [{ property_iri: s.property_iri, inverse: s.inverse, to_class_iri: s.to_class_iri }]
    let where: Cond | null = null
    const only = items.length === 1 ? items[0] : null
    if (only && only.type === 'related' && !only.negate && only.path.length < CONSTANTS.logic_bounds.max_path_hops) {
      path = [...path, ...only.path]
      where = only.where
    } else if (only && only.type === 'group') where = only
    else if (items.length) where = newCond({ ops: ands(items.length), items })
    return newCond({ type: 'related', negate: s.negated, path, where })
  }
  const busy = new Set([...filters.map((f) => f.var), ...Object.keys(mixed), ...steps.map((s) => s.from_var)])
  for (const s of steps.filter((x) => x.negated && busy.has(x.to_var))) {
    if (inner.has(s.to_var)) continue
    const c = cond(s)
    if (!Object.hasOwn(mixed, s.from_var)) mixed[s.from_var] = newCond({})
    const grp = mixed[s.from_var]
    grp.items.push(c)
    grp.ops = ands(grp.items.length)
  }
  return { steps: steps.filter((s) => !inner.has(s.to_var)), filters: filters.filter((f) => !inner.has(f.var)), inner }
}

/**
 * L96 (D-L95-02, réponse de Jerem) : « part of » tapé en entier est la relation du graphe, pas la classe « Part » suivie d'un mot perdu,
 * si une classe déjà citée porte la relation et si la classe qui suit, s'il y en a une, est dans sa portée.
 */
function fullLabels(toks: Tok[], found: [number[], Entry[]][], v: Vocabulary): [number[], Entry[]][] {
  const out = found.slice()
  found.forEach(([pos, es], m) => {
    if (es[0].kind !== 'class') return
    const before = out.slice(0, m).filter(([, x]) => x[0].kind === 'class').map(([, x]) => x[0].iri as string)
    const nxt = m + 1 < found.length ? found[m + 1][1][0] : null
    for (const e of es) {
      if (e.kind !== 'relation' || !before.some((c) => v.applies(e.iri as string, c, 'out') === true)) continue
      const ent = v.entity(e.iri as string)
      if (!ent || !typedInFull(toks, pos, Vocabulary.terms(ent))) continue
      if (nxt && nxt.kind === 'class' && v.applies(e.iri as string, nxt.iri as string, 'in') === false) continue
      out[m] = [pos, [e, ...es.filter((x) => x !== e)]]
      break
    }
  })
  return out
}

/** Un des termes, mots vides compris, est écrit en entier autour des jetons `pos` (et compte plus de mots qu'eux). */
function typedInFull(toks: Tok[], pos: number[], terms: Iterable<string>): boolean {
  const run = pos.length
  for (const term of terms) {
    const sw = splitWords(term).map(stem)
    for (let p = 0; p <= sw.length - run; p++) {
      const lo = pos[0] - p
      if (sw.length > run && lo >= 0 && lo + sw.length <= toks.length && sw.every((w, q) => {
        const t = toks[lo + q]
        return t.kind === 'word' && stem(t.text) === w && (pos.includes(lo + q) || STOP.has(t.key))
      })) return true
    }
  }
  return false
}

/**
 * L96 (D-L86-01 B) : après une relation, un mot qui est à la fois une classe et un individu est lu selon la portée de la relation
 * (« made by engine » : la marque « Engine »). La classe reste choisie si elle est dans la portée ou si aucun individu n'a ce nom.
 */
function valuesByRange(a: State, toks: Tok[], v: Vocabulary): void {
  const lastIn = (g: number): number => toks.reduce((m, y, x) => (y.group === g ? x : m), -1)
  toks.forEach((t, i) => {
    if (t.entry === null || t.entry.kind !== 'relation' || (i > 0 && toks[i - 1].group === t.group)) return
    const rels = surfaceRank(toks, i, t.alts.filter((x) => x.kind === 'relation'), v)
    const tg = v.targetClasses((rels.length ? rels[0] : t.entry).iri as string, null)
    const directs = tg.targets.filter((x) => x.direct).map((x) => x.iri)
    const direct = directs.length ? directs : tg.targets.map((x) => x.iri)
    if (!tg.restricted || !direct.length) return
    let j = lastIn(t.group) + 1
    let first = true
    while (j < toks.length) {
      const x = toks[j]
      if (isConn(x.key) || (first && x.role === 'stop')) {
        j += 1
        continue
      }
      first = false
      if (x.role === 'unknown' || (x.entry !== null && x.entry.kind === 'value')) {
        j += 1
        continue
      }
      const c = x.iri as string
      if (x.entry === null || x.entry.kind !== 'class' || direct.some((d) => c === d || v.down(d).has(c) || v.down(c).has(d))) break
      let end = lastIn(x.group) + 1
      while (end < toks.length && toks[end].role === 'unknown') end += 1
      const known = x.alts.find((z) => z.kind === 'value' && z.iri && z.types.some((ty) => direct.some((d) => v.down(d).has(ty))))
      if (known) {
        const g = x.group
        for (const y of toks) {
          if (y.group === g) {
            y.role = 'value'
            y.iri = known.iri
            y.label = known.label
            y.entry = known
          }
        }
        j = end
        continue
      }
      const span = toks.slice(j, end)
      if (span.some((y) => STOP.has(y.key))) break
      const text = span.map((y) => y.text).join(' ')
      if (!v.individualCandidates(direct[0], text).length) {
        const entry = v.loadedSet(direct[0])
        const key = individualKey(text)
        if (key && (!entry || (!entry.complete && !(entry.looked_up ?? []).includes(key)))) want(a, direct[0], [text])
        break
      }
      for (const y of span) {
        y.role = 'unknown'
        y.iri = null
        y.label = null
        y.entry = null
        y.group = -1
        y.alts = []
      }
      j = end
    }
  })
}

function isIntegerProp(v: Vocabulary, p: string): boolean {
  const r = v.attributeRanges(p)
  return r.length > 0 && INTEGER_TYPES.has(r[0])
}

function valueGroups(toks: Tok[], g: number, start: number | null = null, skipStop = true): [number[][], boolean, number] {
  let j = start !== null ? start : Math.max(...toks.map((x, i) => (x.group === g ? i : -1))) + 1
  while (skipStop && j < toks.length && toks[j].kind === 'word' && toks[j].role === 'stop' && !isConn(toks[j].key)) j += 1
  const groups: number[][] = []
  let cur: number[] = []
  let usedAnd = false
  let last = j - 1
  while (j < toks.length) {
    const t = toks[j]
    if (t.kind === 'word' && t.role === 'unknown') cur.push(j)
    else if (t.kind === 'quoted' && !cur.length) {
      if (t.key) {
        groups.push([j])
        last = j
      }
      j += 1
      if (j < toks.length && isConn(toks[j].key)) {
        usedAnd = usedAnd || CONN_AND.has(toks[j].key)
        j += 1
        continue
      }
      break
    } else if (t.entry !== null && (t.entry.kind === 'value' || t.entry.kind === 'literal') && !cur.length) {
      const span = toks.map((x, i) => (x.group === t.group ? i : -1)).filter((i) => i >= 0)
      groups.push(span)
      last = span[span.length - 1]
      j = last + 1
      if (j < toks.length && isConn(toks[j].key)) {
        usedAnd = usedAnd || CONN_AND.has(toks[j].key)
        j += 1
        continue
      }
      break
    } else if (isConn(t.key) && cur.length) {
      groups.push(cur)
      last = cur[cur.length - 1]
      cur = []
      usedAnd = usedAnd || CONN_AND.has(t.key)
    } else break
    j += 1
  }
  if (cur.length) {
    groups.push(cur)
    last = cur[cur.length - 1]
  }
  return [groups, usedAnd, last]
}

function relationWords(onto: Vocabulary, e: Entry): string[] {
  const ent = (e.iri !== null ? onto.relations.get(e.iri) ?? onto.attributes.get(e.iri) : undefined)
  const labs = [...(ent ? Object.values(ent.labels) : []), localName(e.iri ?? '')]
  return labs.flatMap((lab) => asciiWords(fold(splitCamel(lab))))
}

/** Homonymes rangés par proximité du libellé au mot tapé (plafond explicite 3 : `typo.edit_distance_cap`). */
function surfaceRank(toks: Tok[], i: number, cands: Entry[], onto: Vocabulary): Entry[] {
  if (cands.length < 2) return cands
  const w = fold(toks[i].text)
  const cap = TYPO.edit_distance_cap
  const d = cands.map((e) => {
    const ws = relationWords(onto, e)
    return ws.length ? Math.min(...ws.map((x) => osa(w, x, cap))) : cap + 1
  })
  const best = Math.min(...d)
  return cands.filter((_, k) => d[k] === best)
}

function surfaceChoice(toks: Tok[], i: number, cands: Entry[], onto: Vocabulary): Entry | null {
  const w = fold(toks[i].text)
  for (const e of cands) {
    const ent = e.iri !== null ? onto.relations.get(e.iri) ?? onto.attributes.get(e.iri) : undefined
    const labels = e.iri ? [...(ent ? Object.values(ent.labels) : []), localName(e.iri)] : []
    if (labels.some((x) => fold(x).split(/[^a-z0-9]+/).includes(w))) return e
  }
  return null
}

/** L86 : filtre d'UNE valeur de texte ; voir `search._text_value_filter` (référence). Le texte tapé, avec le repli de casse et
 *  d'accents (`fold`), donne en SPARQL le même REGEX que l'ancien filtre `regex` ; propriété non textuelle : filtre `regex` d'avant. */
function textValueFilter(onto: Vocabulary | null, v: string, prop: string, text: string, pat: string, exact: boolean): Filter {
  const cand = filt(v, exact ? 'equals' : 'text_contains', { property_iri: prop, value: text, fold: true })
  if (onto !== null && textish(cand, [text], onto)) return cand
  return filt(v, 'regex', { property_iri: prop, value: exact ? `^${pat}$` : pat })
}

/** L89 (SEC-L87-04, D-L89-04) : voir `search._clip_value` (référence) : borne `MAX_LOGIC_VALUE` dès l'analyse ; « contient » tronqué avec note
 *  `result_widened`, « égal à » refusé (null). */
function clipValue(a: State, tx: string, exact: boolean): string | null {
  if (cpLen(tx) <= MAX_LOGIC_VALUE) return tx
  const terms = [cpSlice(tx, 0, 30)]
  if (!a.notes.some((n) => n.code === 'result_widened' && JSON.stringify((n.params as { terms?: string[] }).terms) === JSON.stringify(terms))) {
    a.note('result_widened', { terms })
  }
  a.widened = true
  return exact ? null : cpSlice(tx, 0, MAX_LOGIC_VALUE)
}

function textFilter(a: State, filters: Filter[], toks: Tok[], groups: number[][], last: number, v: string, prop: string,
  rawTexts: string[], exact = false, onto: Vocabulary | null = null): void {
  // L89 (SEC-L87-04, D-L89-04) : valeur bornée dès l'analyse (`search._clip_value`)
  const clipped = rawTexts.map((tx) => clipValue(a, tx, exact))
  groups.forEach((gr, x) => {
    if (clipped[x] === null) for (const y of gr) toks[y].role = 'unknown'
  })
  groups = groups.filter((_, x) => clipped[x] !== null)
  const texts = clipped.filter((c): c is string => c !== null)
  const keep: [number[], string][] = []
  groups.forEach((gr, x) => {
    if (accentRegex(texts[x])) keep.push([gr, texts[x]])
  })
  groups.forEach((gr, x) => {
    if (!accentRegex(texts[x])) {
      a.note('value_not_searchable', { value: cpSlice(texts[x], 0, 30) })
      a.widened = true
      for (const y of gr) toks[y].role = 'unknown'
    }
  })
  if (!keep.length) return
  let f: Filter
  if (keep.length === 1) {   // L86 : une seule valeur = « contient » / « égal à » lisible (texte tapé), même REGEX en SPARQL
    f = textValueFilter(onto, v, prop, keep[0][1], accentRegex(keep[0][1]), exact)
  } else {
    const pat = anyOf(keep.map(([, tx]) => tx))
    f = filt(v, 'regex', { property_iri: prop, value: exact ? `^${pat}$` : pat })
  }
  filters.push(f)
  a.alts.push([f, keep.map(([, tx]) => tx), exact])
  markValues(toks, keep.map(([gr]) => gr), last)
}

/** L75 : rapproche chaque valeur tapée des individus CHARGÉS de la classe attendue ; voir `search._individual_filter` (référence).
 *  L87 : valeurs mixtes (connues + inconnues d'un ensemble complet ou déjà cherché) : voir `mixedFilter`. */
function individualFilter(a: State, v: Vocabulary, filters: Filter[], toks: Tok[], groups: number[][], last: number, varName: string,
  cls: string | null, texts: string[], picks?: Record<string, string>, prop: string | null = null, allowMixed = true): boolean {
  if (!cls || !texts.length) return false
  const keys = texts.map((tx) => individualKey(tx))
  const entry = v.loadedSet(cls)
  const maxTerms = CONSTANTS.individuals.max_terms_per_class
  if (entry === undefined) {
    const terms = texts.filter((_, i) => keys[i]).slice(0, maxTerms)
    if (terms.length) want(a, cls, terms)
    return false
  }
  const picked: ({ iri: string; label: string } | null)[] = []
  let blocked = false
  texts.forEach((tx, i) => {
    const k = keys[i]
    let cands = k ? v.individualCandidates(cls, tx) : []
    const pk = picks !== undefined && Object.prototype.hasOwnProperty.call(picks, k) ? picks[k] : undefined
    if (cands.length > 1 && pk !== undefined) {
      const chosen = cands.filter((c) => c.iri === pk)
      if (chosen.length) cands = chosen
    }
    if (cands.length === 1) picked.push(cands[0])
    else {
      picked.push(null)
      if (cands.length > 1) {
        blocked = true
        a.choices.push({ text: cpSlice(tx, 0, 300), key: k, class: cls, candidates: cands.slice(0, 20) })
        a.note('ambiguous_individual', { text: cpSlice(tx, 0, 300), count: cands.length })
      } else if (k && !entry.complete && !(entry.looked_up ?? []).includes(k)) {
        blocked = true
        want(a, cls, [tx])
      }
    }
  })
  if (!picked.every((c) => c !== null)) {
    if (blocked || !allowMixed || !picked.some((c) => c !== null) || prop === null) return false
    return mixedFilter(a, v, filters, toks, groups, last, varName, prop, texts, picked)
  }
  const iris = Array.from(new Set(picked.map((c) => (c as { iri: string }).iri))).slice(0, CONSTANTS.individuals.max_resolved_values)
  filters.push(filt(varName, 'in_values', { values: iris, is_iri: true, as_values: true }))
  markValues(toks, groups, last)
  markResolved(a, toks, groups, picked, texts)
  return true
}

function markResolved(a: State, toks: Tok[], groups: number[][], picked: ({ iri: string; label: string } | null)[], texts: string[]): void {
  groups.forEach((gr, i) => {
    const c = picked[i]
    if (c === null) return
    for (const x of gr) {
      toks[x].role = 'value'
      toks[x].iri = c.iri
      toks[x].label = c.label
    }
    a.note('individual_resolved', { text: cpSlice(texts[i], 0, 300), label: cpSlice(c.label, 0, 300) })
  })
}

/** L87 : voir `search._mixed_filter` (référence) : groupe OU « l'un de (IRI connues) » + un « contient » par mot inconnu. */
function mixedFilter(a: State, v: Vocabulary, filters: Filter[], toks: Tok[], groups: number[][], last: number, varName: string,
  prop: string, texts: string[], picked: ({ iri: string; label: string } | null)[]): boolean {
  const unknown: [number[], string][] = []
  groups.forEach((gr, i) => {
    if (picked[i] === null) unknown.push([gr, texts[i]])
  })
  const maxNodes = MAX_LOGIC_NODES - 4
  if (unknown.length > Math.floor(maxNodes / 2) || unknown.some(([, tx]) => cpLen(tx) > MAX_LOGIC_VALUE)) return false
  const searchable = unknown.filter(([, tx]) => accentRegex(tx))
  for (const [gr, tx] of unknown) {
    if (!accentRegex(tx)) {
      a.note('value_not_searchable', { value: cpSlice(tx, 0, 30) })
      a.widened = true
      for (const x of gr) toks[x].role = 'unknown'
    }
  }
  const iris = Array.from(new Set(picked.filter((c) => c !== null).map((c) => (c as { iri: string }).iri))).slice(0, CONSTANTS.individuals.max_resolved_values)
  const known = groups.filter((_, i) => picked[i] !== null)
  if (!searchable.length) {
    filters.push(filt(varName, 'in_values', { values: iris, is_iri: true, as_values: true }))
    markValues(toks, known, last)
    markResolved(a, toks, groups, picked, texts)
    return true
  }
  const cond = (extra: Partial<Cond>): Cond => ({ type: 'group', ops: [], items: [], negate: false, filter: null, path: [], where: null, ...extra })
  const items = [cond({ type: 'filter', filter: filt(varName, 'in_values', { values: iris, is_iri: true }) }),
    ...searchable.map(([, tx]) => cond({ type: 'filter', filter: textValueFilter(v, varName, prop, tx, accentRegex(tx), false) }))]
  if (!(varName in a.mixed)) a.mixed[varName] = cond({ type: 'group' })
  const grp = a.mixed[varName]
  grp.items.push(cond({ type: 'group', ops: items.slice(1).map(() => 'or' as const), items }))
  grp.ops = grp.items.slice(1).map(() => 'and' as const)
  markValues(toks, [...known, ...searchable.map(([gr]) => gr)], last)
  markResolved(a, toks, groups, picked, texts)
  return true
}

function want(a: State, cls: string, terms: string[]): void {
  const max = CONSTANTS.individuals.max_terms_per_class
  const w = a.wanted.find((x) => x.class === cls)
  if (w) {
    w.terms = Array.from(new Set([...w.terms, ...terms])).slice(0, max)
    return
  }
  if (a.wanted.length < CONSTANTS.individuals.max_classes_per_analysis) a.wanted.push({ class: cls, terms: Array.from(new Set(terms)).slice(0, max) })
}

function groupValue(toks: Tok[], gr: number[]): [string | null, string] {
  const e = toks[gr[0]].entry
  if (e !== null && e.kind === 'value' && e.iri) return [e.iri, e.label]
  if (e !== null && e.kind === 'literal') return [null, e.value || toks[gr[0]].text]
  if (gr.length === 1 && toks[gr[0]].kind === 'quoted') return [null, toks[gr[0]].key]
  return [null, gr.map((x) => toks[x].text).join(' ')]
}

function markValues(toks: Tok[], groups: number[][], last: number): void {
  const first = groups[0][0]
  for (let x = first; x <= last; x++) {
    const t = toks[x]
    if (groups.some((gr) => gr.includes(x))) {
      if (t.role === 'unknown' || t.role === 'stop') t.role = 'text'
      t.use = 'filter'
    } else if (isConn(t.key)) {
      t.role = 'operator'
      t.use = 'filter'
    }
  }
}

function rangeFilter(p: string, vk: string, lo: string | null, hi: string | null): Filter {
  if (vk === 'date') {
    const lo2 = lo && FOUR_DIGITS.test(lo) ? `${lo}-01-01` : lo
    const hi2 = hi && FOUR_DIGITS.test(hi) ? `${hi}-12-31` : hi
    return filt('_', 'date_range', { property_iri: p, value: lo2, value2: hi2 })
  }
  return filt('_', 'number_range', { property_iri: p, value: lo, value2: hi })
}

/**
 * L95 (D-L95-02) : affichage seulement, après l'analyse. Les mots vides font partie du libellé d'une entité (« made BY », « fabriqué
 * PAR », « has model ») mais pas de sa clé d'index : la correspondance ne couvrait que « made ». Chaque suite de jetons d'une même
 * entité (même rôle, même IRI) est prolongée, à gauche et à droite, par les mots vides voisins encore libres qui continuent un de ses
 * termes, mot à mot (`stem`). La requête, les notes et les autres jetons ne changent pas.
 */
function extendLabels(toks: Tok[], v: Vocabulary): void {
  const n = toks.length
  const free = (t: Tok): boolean => t.kind === 'word' && t.role === 'stop' && t.use === null
  let i = 0
  while (i < n) {
    const t = toks[i]
    if (t.iri === null || !(t.role === 'class' || t.role === 'relation' || t.role === 'attribute' || t.role === 'value')) {
      i += 1
      continue
    }
    let e = i
    while (e + 1 < n && toks[e + 1].iri === t.iri && toks[e + 1].role === t.role) e += 1
    const run: string[] = []
    for (let x = i; x <= e; x++) run.push(stem(toks[x].text))
    const ent = v.entity(t.iri)
    const terms = Array.from(new Set([...(ent ? Vocabulary.terms(ent) : []), ...(t.label ? [t.label] : [])]))
    let best: [number, number] = [0, 0]
    for (const term of terms) {
      const sw = splitWords(term).map(stem)
      for (let p = 0; p <= sw.length - run.length; p++) {
        if (!run.every((r, q) => sw[p + q] === r)) continue
        let r = 0
        while (p + run.length + r < sw.length && e + 1 + r < n && free(toks[e + 1 + r]) && stem(toks[e + 1 + r].text) === sw[p + run.length + r]) r += 1
        let left = 0
        while (p - 1 - left >= 0 && i - 1 - left >= 0 && free(toks[i - 1 - left]) && stem(toks[i - 1 - left].text) === sw[p - 1 - left]) left += 1
        if (left + r > best[0] + best[1]) best = [left, r]
      }
    }
    const ext: number[] = []
    for (let x = i - best[0]; x < i; x++) ext.push(x)
    for (let x = e + 1; x < e + 1 + best[1]; x++) ext.push(x)
    for (const x of ext) {
      toks[x].role = t.role
      toks[x].iri = t.iri
      toks[x].label = t.label
      toks[x].use = t.use
      toks[x].group = t.group
    }
    i = e + 1 + best[1]
  }
}

function finish(a: State, toks: Tok[]): void {
  for (const t of toks) {
    if (t.kind === 'word' && NEG.has(t.key) && t.role === 'stop' && t.use === null) t.role = 'unknown'   // L96 : négation non appliquée, toujours dite
    if (t.role === 'unknown') a.unmatched.push(t.text)
    if (t.kind === 'number' && t.use === null) {
      t.role = 'unknown'
      a.widened = true
    }
  }
  a.unmatched = Array.from(new Set(a.unmatched))
  if (a.guided !== null && a.unmatched.length) {
    a.note('result_widened', { terms: a.unmatched.slice(0, 6) })
    a.widened = true
  }
}

/**
 * « Reprendre en phrase guidée » : un filtre « l'une des valeurs » en texte (REGEX en alternance) devient un groupe OU de critères
 * simples, avec le même repli de casse et d'accents. L95 (D-L95-01) : une liste d'individus connus reste UN critère « est l'un de »
 * (toutes les valeurs cochées), dans le groupe de la variable. Même ensemble de lignes ; null s'il n'y a ni OU ni liste d'individus.
 */
export function logicTree(g: QueryTree | null, alts: [Filter, string[], boolean][]): QueryTree | null {
  if (g === null) return null
  const logic: Record<string, Cond> = JSON.parse(JSON.stringify(g.logic ?? {}))   // L87 : valeurs mixtes déjà en groupe OU
  let keep: Filter[] = []
  const cond = (extra: Partial<Cond>): Cond => ({ type: 'group', ops: [], items: [], negate: false, filter: null, path: [], where: null, ...extra })
  for (const f of g.filters) {
    const src = alts.find(([x]) => x === f)
    let alt: Cond[] = []
    if (src && src[1].length > 1) {
      alt = src[1].map((tx) => cond({ type: 'filter', filter: filt(f.var, src[2] ? 'equals' : 'text_contains',
        { property_iri: f.property_iri, value: tx, fold: true }) }))
    } else if (f.kind === 'in_values' && f.is_iri && f.values.length > 1 && !f.negate) {
      // L95 (D-L95-01) : des valeurs connues d'une même variable restent UN critère « est l'un de » (toutes cochées), jamais un OU
      // de critères à une valeur ; le OU ne relie que des critères différents (connues OU texte, textes entre eux)
      if (!(f.var in logic)) logic[f.var] = cond({ type: 'group' })
      logic[f.var].items.push(cond({ type: 'filter', filter: { ...f, as_values: false } }))
      continue
    }
    if (!alt.length) {
      keep.push(f)
      continue
    }
    if (!(f.var in logic)) logic[f.var] = cond({ type: 'group' })
    logic[f.var].items.push(cond({ type: 'group', ops: alt.slice(1).map(() => 'or' as const), items: alt, negate: f.negate }))
  }
  if (!Object.keys(logic).length) return null
  const rest: Filter[] = []
  for (const f of keep) {
    if (f.var in logic) logic[f.var].items.push(cond({ type: 'filter', filter: f }))
    else rest.push(f)
  }
  keep = rest
  for (const grp of Object.values(logic)) {
    grp.ops = grp.items.slice(1).map(() => 'and' as const)
    if (grp.items.length === 1 && grp.items[0].type === 'group' && !grp.items[0].negate) {
      const inner = grp.items[0]
      grp.items = inner.items
      grp.ops = inner.ops
    }
  }
  return { ...g, filters: keep, logic }
}

// --------------------------------------------------------------------------------------------- requête libre par défaut

export { defaultFreeSparql } from './tree.js'
