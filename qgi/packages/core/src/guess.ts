/**
 * « Devinette » : choix de la question fermée suivante parmi des candidats (individus d'une classe) × attributs. Port à
 * l'identique de backend/ontoforge/queries/akinator.py (module pur : ni réseau ni SPARQL ; la seule sortie vers une requête est
 * `toGuided`, rendue ensuite par `toSparql` qui valide les IRI et échappe les valeurs).
 *
 * Question : `rel` (relation vers un individu), `eq` (valeur), `num` / `date` (seuil « au moins »), `type` (sous-classe), `has`
 * (a une valeur). Chaque question est un masque de bits sur les candidats (Uint32Array). Choix : entropie binaire H(k/n) arrondie
 * à 9 décimales, départage par genre puis ordre alphabétique (points de code).
 */
import { QgiError, type QgiErrorCode } from './errors.js'
import { asciiDigits, cmpStr, cpLen, cpSlice, pyFloat, pyRstrip, pyStrip, reprFloat } from './py.js'
import { localName } from './text.js'
import { validIri } from './tree.js'

export const GUESS_MAX_CANDIDATES = 5000
/** « il en reste peu » : on les affiche avec leurs propriétés */
export const GUESS_FEW = 3
/** en dessous, une question qui isole un seul candidat est permise */
export const GUESS_LAST_RESORT = 12
export const GUESS_STUCK_LIST = 20
export const GUESS_MAX_ANSWERS = 60
export const GUESS_MAX_VALUE_CHARS = 300
export const GUESS_MAX_DISTINCT = 400
export const GUESS_MAX_VALUES_PER_CELL = 8

export type GuessKind = 'rel' | 'eq' | 'num' | 'date' | 'type' | 'has'
export type GuessReply = 'yes' | 'no' | 'unknown'
export interface GuessQ { k: GuessKind; p: string | null; v: string | null }
export interface GuessAnswer { q: GuessQ; a: GuessReply }
export interface GuessCand {
  iri: string; label: string; attrs: Record<string, string[]>; rels: Record<string, string[]>; types: string[]
}
export interface GuessQuestionView extends GuessQ { text: string; prop_label: string | null; value_label: string | null; yes?: number }
export interface GuessDescription { iri: string; label: string; props: { label: string; values: string[] }[]; types: string[] }
export type GuessStateName = 'question' | 'found' | 'few' | 'stuck' | 'none'
export interface GuessStep {
  total: number; remaining: number; answers: { q: GuessQuestionView; a: GuessReply; remaining: number }[]
  question: GuessQuestionView | null; candidates: GuessDescription[]; conflict: number | null; est_questions: number
  state: GuessStateName
}

/** Codes stables, identiques à la référence Python (`AkinatorError.code`). */
export type GuessErrorReason = 'invalid' | 'too_many' | 'too_heavy' | 'source'
export class GuessError extends QgiError {
  readonly reason: GuessErrorReason
  constructor(message: string, reason: GuessErrorReason = 'invalid', code: QgiErrorCode = 'invalid-query') {
    super(code, message)
    this.name = 'GuessError'
    this.reason = reason
  }
}

const KINDS: readonly string[] = ['rel', 'eq', 'num', 'date', 'type', 'has']
const RANK: Record<GuessKind, number> = { type: 0, rel: 1, num: 2, date: 2, eq: 3, has: 4 }
const DATE = /^(\p{Nd}{4})(?:-(\p{Nd}{2})-(\p{Nd}{2}))?/u

// ------------------------------------------------------------------------------------------ valeurs

function fmtNum(x: number): string {
  return Number.isInteger(x) && Math.abs(x) < 1e15 ? String(x) : reprFloat(x)
}

export function parseGuessNumber(s: unknown): number | null {
  if (typeof s !== 'string' && typeof s !== 'number') return null
  const x = pyFloat(String(s).replace(/,/g, '.'))
  return x !== null && Number.isFinite(x) ? x : null
}

/** Jour ISO « AAAA-MM-JJ » (une année seule devient le 1er janvier ; l'heure est ignorée) ; null si illisible. */
export function parseGuessDate(s: unknown): string | null {
  const m = DATE.exec(pyStrip(String(s)))
  if (!m) return null
  const y = m[1]
  const mo = m[2] ?? '01'
  const d = m[3] ?? '01'
  const nm = Number(asciiDigits(mo))
  const nd = Number(asciiDigits(d))
  if (!(nm >= 1 && nm <= 12 && nd >= 1 && nd <= 31)) return null
  return `${y}-${mo}-${d}`
}

const asBool = (s: string): string => (['true', '1'].includes(pyStrip(s).toLowerCase()) ? 'true' : 'false')

/** Question validée et mise en forme canonique ; lève `GuessError`. `classes` et `props` : IRI connues de l'ontologie (null :
 * seule la forme est vérifiée). Les valeurs ne sont jamais recopiées dans du SPARQL ici. */
export function normalizeQ(q: { k: string; p?: unknown; v?: unknown }, classes: ReadonlySet<string> | null = null,
  props: ReadonlySet<string> | null = null): GuessQ {
  if (!KINDS.includes(q.k)) throw new GuessError('Genre de question inconnu.')
  const k = q.k as GuessKind
  const v = q.v ?? null
  if (v !== null && (typeof v !== 'string' || cpLen(v) > GUESS_MAX_VALUE_CHARS)) throw new GuessError('Valeur de question trop longue.')
  const p = q.p ?? null
  if (k === 'type') {
    if (!v || p || !validIri(v) || (classes !== null && !classes.has(v as string))) throw new GuessError('Question de type : classe inconnue.')
    return { k: 'type', p: null, v: v as string }
  }
  if (!p || !validIri(p) || (props !== null && !props.has(p as string))) throw new GuessError('Propriété inconnue de la classe.')
  const prop = p as string
  if (k === 'has') return { k, p: prop, v: null }
  if (v === null || v === '') throw new GuessError('Valeur de question manquante.')
  const val = v as string
  if (k === 'rel') {
    if (!validIri(val)) throw new GuessError('Cible de relation invalide.')
    return { k, p: prop, v: val }
  }
  if (k === 'num') {
    const x = parseGuessNumber(val)
    if (x === null) throw new GuessError('Seuil numérique illisible.')
    return { k, p: prop, v: fmtNum(x) }
  }
  if (k === 'date') {
    const d = parseGuessDate(val)
    if (d === null) throw new GuessError('Date illisible.')
    return { k, p: prop, v: d }
  }
  return { k: 'eq', p: prop, v: val }
}

// ------------------------------------------------------------------------------------------ masques

export type Mask = Uint32Array
const words = (n: number): number => (n + 31) >>> 5

function maskOf(idx: readonly number[], n: number): Mask {
  const m = new Uint32Array(words(n))
  for (const i of idx) m[i >>> 5] |= 1 << (i & 31)
  return m
}

function popcount(x: number): number {
  x -= (x >>> 1) & 0x55555555
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}

export function maskCount(m: Mask): number {
  let c = 0
  for (let i = 0; i < m.length; i++) c += popcount(m[i])
  return c
}

export function maskHas(m: Mask, i: number): boolean {
  return ((m[i >>> 5] ?? 0) >>> (i & 31) & 1) === 1
}

function entropy(k: number, n: number): number {
  if (k <= 0 || k >= n) return 0
  const p = k / n
  return -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p))
}

// `repr` Python complet (isprintable) : sert seulement à départager les valeurs écartées au-delà de GUESS_MAX_DISTINCT
const UNPRINTABLE = /^[\p{C}\p{Z}]$/u
function pyReprText(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'"
  let out = q
  for (const ch of s) {
    const c = ch.codePointAt(0) as number
    if (ch === q || ch === '\\') out += '\\' + ch
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (ch !== ' ' && UNPRINTABLE.test(ch)) {
      out += c < 0x100 ? '\\x' + c.toString(16).padStart(2, '0')
        : c < 0x10000 ? '\\u' + c.toString(16).padStart(4, '0') : '\\U' + c.toString(16).padStart(8, '0')
    } else out += ch
  }
  return out + q
}

const qKey = (q: { k: string; p: string | null; v: string | null }): string => JSON.stringify([q.k, q.p ?? '', q.v ?? ''])
const own = <T>(o: Record<string, T> | undefined, k: string): T | undefined =>
  o !== undefined && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined

interface Entry { q: GuessQ; key: string; m: Mask }
interface Group { a: string; b?: string; idx: number[] }

/** Meilleures `GUESS_MAX_DISTINCT` valeurs (les mieux partagées), sinon toutes dans l'ordre de première apparition. */
function thin(items: Map<string, Group>, n: number): Group[] {
  const all = [...items.values()]
  if (all.length <= GUESS_MAX_DISTINCT) return all
  const keyed = all.map((g) => ({ g, s: -Math.min(g.idx.length, n - g.idx.length),
    t: g.b === undefined ? g.a : `(${pyReprText(g.a)}, ${pyReprText(g.b)})` }))
  keyed.sort((x, y) => x.s - y.s || cmpStr(x.t, y.t))
  return keyed.slice(0, GUESS_MAX_DISTINCT).map((x) => x.g)
}

function group(m: Map<string, Group>, i: number, a: string, b?: string): void {
  const k = b === undefined ? a : JSON.stringify([a, b])
  let g = m.get(k)
  if (!g) m.set(k, (g = { a, b, idx: [] }))
  g.idx.push(i)
}

// ------------------------------------------------------------------------------------------ table

/**
 * Candidats × attributs. `kinds` : genre (text|number|date|boolean|other) des attributs ; `labels` : libellés des propriétés,
 * cibles et classes. Les masques des questions sont construits une fois (`questions`) puis réutilisés à chaque pas.
 */
export class GuessTable {
  readonly n: number
  readonly cands: readonly GuessCand[]
  readonly kinds: ReadonlyMap<string, string>
  readonly labels: ReadonlyMap<string, string>
  private qs: Entry[] | null = null
  private by = new Map<string, Mask>()

  constructor(cands: GuessCand[], kinds: Record<string, string> = {}, labels: Record<string, string> = {}) {
    this.cands = cands
    this.kinds = new Map(Object.entries(kinds))
    this.labels = new Map(Object.entries(labels))
    this.n = cands.length
  }

  private vals(c: GuessCand, p: string): (string | number)[] {
    const kind = this.kinds.get(p) ?? 'other'
    const raw = own(c.attrs, p) ?? []
    if (kind === 'number') return raw.map(parseGuessNumber).filter((x): x is number => x !== null)
    if (kind === 'date') return raw.map(parseGuessDate).filter((x): x is string => x !== null)
    if (kind === 'boolean') return raw.map(asBool)
    return raw.map(String)
  }

  all(): Mask {
    const m = new Uint32Array(words(this.n)).fill(0xffffffff)
    if (this.n & 31) m[m.length - 1] = (2 ** (this.n & 31)) - 1
    return m
  }

  questions(): readonly Entry[] {
    if (this.qs) return this.qs
    const n = this.n
    const rel = new Map<string, Group>()
    const eq = new Map<string, Group>()
    const typ = new Map<string, Group>()
    const has = new Map<string, number[]>()
    const nums = new Map<string, [string | number, number][]>()
    const addHas = (p: string, i: number) => {
      const l = has.get(p)
      if (l) l.push(i)
      else has.set(p, [i])
    }
    this.cands.forEach((c, i) => {
      for (const [p, tg] of Object.entries(c.rels ?? {})) {
        if (tg.length) addHas(p, i)
        for (const t of new Set(tg)) group(rel, i, p, t)
      }
      for (const p of Object.keys(c.attrs ?? {})) {
        const vs = this.vals(c, p)
        if (!vs.length) continue
        addHas(p, i)
        const kind = this.kinds.get(p) ?? 'other'
        for (const v of new Set(vs)) {
          if (kind === 'number' || kind === 'date') {
            let l = nums.get(p)
            if (!l) nums.set(p, (l = []))
            l.push([v, i])
          } else group(eq, i, p, v as string)
        }
      }
      for (const t of new Set(c.types ?? [])) group(typ, i, t)
    })
    const qs: Entry[] = []
    const push = (q: GuessQ, m: Mask) => qs.push({ q, key: qKey(q), m })
    for (const g of thin(rel, n)) push({ k: 'rel', p: g.a, v: g.b as string }, maskOf(g.idx, n))
    for (const g of thin(eq, n)) push({ k: 'eq', p: g.a, v: g.b as string }, maskOf(g.idx, n))
    for (const g of thin(typ, n)) push({ k: 'type', p: null, v: g.a }, maskOf(g.idx, n))
    for (const [p, idx] of has) push({ k: 'has', p, v: null }, maskOf(idx, n))
    for (const [p, pairs] of nums) { // seuils « au moins v » pour chaque valeur distincte sauf la plus petite (= « a une valeur »)
      const kind = this.kinds.get(p) === 'number' ? 'num' : 'date'
      pairs.sort((a, b) => (typeof a[0] === 'number' ? (b[0] as number) - a[0] : cmpStr(b[0] as string, a[0])))
      const acc = new Uint32Array(words(n))
      let cuts: { v: string | number; end: number }[] = []
      for (let j = 0; j < pairs.length;) {
        const v = pairs[j][0]
        while (j < pairs.length && pairs[j][0] === v) j++
        cuts.push({ v, end: j })
      }
      cuts.pop()
      if (cuts.length > GUESS_MAX_DISTINCT) {
        const step = cuts.length / GUESS_MAX_DISTINCT
        cuts = Array.from({ length: GUESS_MAX_DISTINCT }, (_, x) => cuts[Math.trunc(x * step)])
      }
      let j = 0
      for (const { v, end } of cuts) {
        for (; j < end; j++) acc[pairs[j][1] >>> 5] |= 1 << (pairs[j][1] & 31)
        push({ k: kind, p, v: kind === 'num' ? fmtNum(v as number) : (v as string) }, acc.slice())
      }
    }
    this.qs = qs
    this.by = new Map(qs.map((e) => [e.key, e.m]))
    return qs
  }

  /** Masque des candidats qui répondent « oui » à `q` (question connue de la table, ou calculée par balayage, jamais mémorisée).
   * Le masque rendu ne doit pas être modifié. */
  mask(q: GuessQ): Mask {
    this.questions()
    const m = this.by.get(qKey(q))
    if (m) return m
    const idx: number[] = []
    this.cands.forEach((c, i) => { if (this.yes(c, q)) idx.push(i) })
    return maskOf(idx, this.n)
  }

  /** Nombre de masques mémorisés (tests). */
  get cachedMasks(): number { return this.by.size }

  private yes(c: GuessCand, q: GuessQ): boolean {
    if (q.k === 'type') return (c.types ?? []).includes(q.v as string)
    const p = q.p ?? ''
    if (q.k === 'rel') return (own(c.rels, p) ?? []).includes(q.v as string)
    if (q.k === 'has') return Boolean(own(c.rels, p)?.length || this.vals(c, p).length)
    const vs = this.vals(c, p)
    if (q.k === 'num') {
      const t = parseGuessNumber(q.v)
      return t !== null && vs.some((x) => (x as number) >= t)
    }
    if (q.k === 'date') return q.v !== null && vs.some((x) => cmpStr(x as string, q.v as string) >= 0)
    return vs.includes(q.v as string)
  }

  /** Masque restant, restants après chaque réponse, indice de la première réponse qui vide l'ensemble (ou null). */
  remaining(answers: readonly GuessAnswer[]): { r: Mask; counts: number[]; firstEmpty: number | null } {
    const r = this.all()
    const counts: number[] = []
    let firstEmpty: number | null = null
    let c = this.n
    answers.forEach((a, i) => {
      if ((a.a === 'yes' || a.a === 'no') && c) {
        const m = this.mask(a.q)
        for (let w = 0; w < r.length; w++) r[w] &= a.a === 'yes' ? m[w] : ~m[w]
        c = maskCount(r)
      }
      counts.push(c)
      if (c === 0 && firstEmpty === null) firstEmpty = i
    })
    return { r, counts, firstEmpty }
  }

  /** Meilleure question (gain d'information maximal) pour l'ensemble `r`, hors questions déjà posées ; null s'il n'y en a pas. */
  pick(r: Mask, asked: ReadonlySet<string>): { q: GuessQ; yes: number } | null {
    const n = maskCount(r)
    if (n < 2) return null
    const lo = n <= GUESS_LAST_RESORT ? 1 : 2
    let best: { h: number; e: Entry; k: number } | null = null
    for (const e of this.questions()) {
      let k = 0
      for (let w = 0; w < r.length; w++) k += popcount(e.m[w] & r[w])
      if (k < lo || n - k < lo || asked.has(e.key)) continue
      const h = Number(entropy(k, n).toFixed(9))
      if (best === null || h > best.h || (h === best.h && (RANK[e.q.k] - RANK[best.e.q.k]
        || cmpStr(e.q.p ?? '', best.e.q.p ?? '') || cmpStr(e.q.v ?? '', best.e.q.v ?? '')) < 0)) best = { h, e, k }
    }
    return best ? { q: best.e.q, yes: best.k } : null
  }

  /** Indices des premiers candidats de `r`, au plus `limit`. */
  members(r: Mask, limit: number): number[] {
    const out: number[] = []
    for (let i = 0; i < this.n && out.length < limit; i++) if (maskHas(r, i)) out.push(i)
    return out
  }

  label(iri: string | null | undefined): string {
    return this.labels.get(iri ?? '') || localName(iri ?? '')
  }

  describe(i: number): GuessDescription {
    const c = this.cands[i]
    const props: GuessDescription['props'] = []
    for (const [p, vs] of Object.entries(c.attrs ?? {}).slice(0, 12)) {
      if (vs.length) props.push({ label: this.label(p), values: vs.slice(0, 5).map((x) => cpSlice(String(x), 0, 120)) })
    }
    for (const [p, tg] of Object.entries(c.rels ?? {}).slice(0, 12)) {
      if (tg.length) props.push({ label: this.label(p), values: tg.slice(0, 5).map((t) => this.label(t)) })
    }
    return { iri: c.iri, label: c.label || localName(c.iri), props, types: (c.types ?? []).slice(0, 5).map((t) => this.label(t)) }
  }
}

export { qKey as guessKey }

// ------------------------------------------------------------------------------------------ textes

const TEXTS: Record<'fr' | 'en', Record<string, string>> = {
  fr: {
    type: 'Est-ce un élément de type « {c} » ?',
    rel: 'Est-il {p} « {t} » ?',
    rel2: 'Via « {p} », est-il lié à « {t} » ?',
    eq: 'Sa valeur « {p} » est-elle « {v} » ?',
    num: 'Sa valeur « {p} » est-elle supérieure ou égale à {v} ?',
    date: 'Sa valeur « {p} » est-elle postérieure ou égale au {v} ?',
    has: 'A-t-il une valeur pour « {p} » ?',
    true: 'vrai', false: 'faux',
  },
  en: {
    type: 'Is it of type “{c}”?',
    rel: 'Is it {p} “{t}”?',
    rel2: 'Through “{p}”, is it linked to “{t}”?',
    eq: 'Is its “{p}” equal to “{v}”?',
    num: 'Is its “{p}” greater than or equal to {v}?',
    date: 'Is its “{p}” on or after {v}?',
    has: 'Does it have a value for “{p}”?',
    true: 'true', false: 'false',
  },
}
const PASSIVE = /(?<![\p{L}\p{N}_])(?:par|de|du|des|à|au|aux|by|of|to|in|for|with|from|on)$/iu
// « est une instance de » : le verbe est déjà dans la question. « appartient à » n'est pas un participe : forme « Via … ».
const COPULA = /^(?:est|is)\s+/i
const PARTICIPLE = /^\S*(?:ée?s?|ed|made|part|built|held|sold|kept|driven|known|given|taken|written|sent)(?=\s)/i

/** Libellé de relation utilisable après « Est-il » / « Is it », ou null. */
function predicate(label: string): string | null {
  if (!PASSIVE.test(pyRstrip(label))) return null
  const bare = label.replace(COPULA, '')
  return bare !== label || PARTICIPLE.test(label) ? bare : null
}

const fill = (s: string, v: Record<string, string>): string => s.replace(/\{([cptv])\}/g, (_, k: string) => v[k])

export function guessQuestionText(q: GuessQ, t: GuessTable, lang = 'fr'): string {
  const m = TEXTS[lang === 'en' ? 'en' : 'fr']
  const p = q.p ? t.label(q.p) : ''
  if (q.k === 'type') return fill(m.type, { c: t.label(q.v) })
  if (q.k === 'rel') {
    const pred = predicate(p)
    return fill(pred === null ? m.rel2 : m.rel, { p: pred ?? p, t: t.label(q.v) })
  }
  if (q.k === 'eq') {
    const v = q.v ?? ''
    return fill(m.eq, { p, v: t.kinds.get(q.p ?? '') === 'boolean' && Object.prototype.hasOwnProperty.call(m, v) ? m[v] : v })
  }
  if (q.k === 'num' || q.k === 'date') return fill(m[q.k], { p, v: q.v ?? '' })
  return fill(m.has, { p })
}

export function guessQuestionView(q: GuessQ, t: GuessTable, lang = 'fr'): GuessQuestionView {
  return { k: q.k, p: q.p, v: q.v, text: guessQuestionText(q, t, lang), prop_label: q.p ? t.label(q.p) : null,
    value_label: q.k === 'rel' || q.k === 'type' ? t.label(q.v) : q.v }
}

// ------------------------------------------------------------------------------------------ pas

/**
 * Un pas : réponses -> état (`question` | `found` | `few` | `stuck` | `none`), question suivante, restants, fil des réponses.
 * `none` : `conflict` est l'indice de la réponse qui vide l'ensemble.
 */
export function step(t: GuessTable, answers: readonly GuessAnswer[], lang = 'fr'): GuessStep {
  if (answers.length > GUESS_MAX_ANSWERS) throw new GuessError('Trop de réponses.')
  const { r, counts, firstEmpty } = t.remaining(answers)
  const n = maskCount(r)
  const thread = answers.map((a, i) => ({ q: guessQuestionView(a.q, t, lang), a: a.a, remaining: counts[i] }))
  const out: GuessStep = { total: t.n, remaining: n, answers: thread, question: null, candidates: [], conflict: firstEmpty,
    est_questions: n > 1 ? Math.max(0, Math.ceil(Math.log2(n))) : 0, state: 'none' }
  if (n === 0) return out
  if (n <= GUESS_FEW) {
    out.state = n === 1 ? 'found' : 'few'
    out.candidates = t.members(r, GUESS_FEW).map((i) => t.describe(i))
    return out
  }
  const best = t.pick(r, new Set(answers.map((a) => qKey(a.q))))
  if (!best) {
    out.state = 'stuck'
    out.candidates = t.members(r, GUESS_STUCK_LIST).map((i) => t.describe(i))
    return out
  }
  out.state = 'question'
  out.question = { ...guessQuestionView(best.q, t, lang), yes: best.yes }
  return out
}

// ------------------------------------------------------------------------------------------ phrase guidée équivalente

/** Requête guidée (forme `logic`) équivalente aux réponses « oui » / « non » exprimables, et indices des réponses qui ne le sont
 * pas. « Je ne sais pas » n'ajoute rien. Les valeurs sont validées et échappées par `toSparql`. */
export function toGuided(cls: string, answers: readonly GuessAnswer[], t: GuessTable, hasSubclasses: boolean, rootVar = 'x'):
{ guided: Record<string, unknown>; skipped: number[] } {
  const items: Record<string, unknown>[] = []
  const skipped: number[] = []
  let rootCls = cls
  answers.forEach((a, i) => {
    if (a.a !== 'yes' && a.a !== 'no') return
    const neg = a.a === 'no'
    const q = a.q
    const filter = (kind: string) => ({ type: 'filter', negate: neg, filter: { var: rootVar, kind, property_iri: q.p, value: q.v } })
    const path = [{ property_iri: q.p, inverse: false }]
    if (q.k === 'type') {
      if (neg || rootCls !== cls) skipped.push(i)
      else rootCls = q.v || cls
    } else if (q.k === 'rel') {
      items.push({ type: 'related', negate: neg, path,
        where: { type: 'group', items: [{ type: 'filter', filter: { var: rootVar, kind: 'in_values', values: [q.v], is_iri: true } }] } })
    } else if (q.k === 'has') {
      if (t.kinds.has(q.p as string)) skipped.push(i)
      else items.push({ type: 'related', negate: neg, path })
    } else items.push(filter(q.k === 'eq' ? 'equals' : q.k === 'num' ? 'number_range' : 'date_range'))
  })
  const guided: Record<string, unknown> = { root: { var: rootVar, class_iri: rootCls }, steps: [], filters: [],
    select: [{ var: rootVar, label: true }], order_by: [], limit: 100, distinct: true, subclasses: hasSubclasses }
  if (items.length) guided.logic = { [rootVar]: { type: 'group', ops: Array(items.length - 1).fill('and'), items } }
  return { guided, skipped }
}
