/**
 * Autocomplétion pure : entrées du vocabulaire (référence : backend/ontoforge/queries/search.py::vocab) et suggestions sur le mot
 * en cours (port de frontend/src/lib/vocabComplete.ts::rank, aligné sur le serveur). Différences voulues avec l'écran actuel
 * (journal/L71/ecarts-ui-serveur.md, D-L72-01 À CONFIRMER) :
 * - repli des textes : celui du serveur (`fold` : translittération ASCII), pas le NFD de l'écran ;
 * - mots vides : la liste unique de qgi/contracts/constants.json (sans « mes » / « mon », propres à l'écran) ;
 * - distance d'édition : la fonction `osa` unique, plafond passé explicitement (`tolerance(mot)`, 2 au plus) ;
 * - départage final par point de code (déterministe), pas par `localeCompare` (dépend de la langue du navigateur).
 */
import { cpLen, cmpStr, cps, sortedBy, sortedStr } from './py.js'
import { ANALYSIS, STOP, asciiWords, fold, osa, tolerance } from './text.js'
import { Vocabulary } from './vocabulary.js'

export type VocabKind = 'class' | 'relation' | 'attribute' | 'value' | 'term'
export interface VocabItem {
  kind: VocabKind; iri?: string | null; value?: string; label: string; terms: string[]; property?: string; of?: string[]
  /** L97 : classe : ancêtres ; relation, attribut : domaine et portée effectifs (liste d'unions, toutes requises), absents si indéterminés */
  up?: string[]; dom?: string[][]; rng?: string[][]
}
export interface Suggestion { item: VocabItem; match: string; score: number }

const ORDER: Record<string, number> = { class: 0, attribute: 1, relation: 2, value: 3 }
const PRIO: Record<VocabKind, number> = { class: 0, attribute: 1, relation: 2, value: 3, term: 4 }

/** Domaine ou portée effectifs en liste d'unions ; undefined si non déclarés ou approchés. */
function endsSpec(v: Vocabulary, p: string, side: 'domain' | 'range'): string[][] | undefined {
  const eff = v.effective(p, side)
  return !eff.declared || eff.approximate ? undefined : [...eff.all_of.map((x) => [x]), ...eff.any_of.map((u) => [...u])]
}

/** Entrées d'autocomplétion : classes, attributs, relations, valeurs connues (individus, valeurs littérales), triées. */
export function vocabItems(v: Vocabulary, lang?: string, max: number = ANALYSIS.max_vocabulary): { items: VocabItem[]; truncated: boolean } {
  const sg = lang ? v.withLang(lang) : v
  const items: VocabItem[] = []
  for (const [kind, coll] of [['class', sg.classes], ['relation', sg.relations], ['attribute', sg.attributes]] as const) {
    for (const [iri, e] of coll) {
      const item: VocabItem = { kind, iri, label: sg.label(iri), terms: Vocabulary.terms(e) }
      if (kind === 'class') item.up = sortedStr([...sg.up(iri)].filter((x) => x !== iri))
      else {
        const dom = endsSpec(sg, iri, 'domain')
        const rng = kind === 'relation' ? endsSpec(sg, iri, 'range') : undefined
        if (dom) item.dom = dom
        if (rng) item.rng = rng
      }
      items.push(item)
    }
  }
  for (const [iri, ind] of sg.individuals) {
    items.push({ kind: 'value', iri, label: sg.label(iri), terms: Vocabulary.terms(ind), of: (ind.types ?? []).slice(0, 3) })
  }
  for (const lit of sg.literals) items.push({ kind: 'value', value: lit.value, label: lit.value, terms: [lit.value], property: lit.property })
  const sorted = sortedBy(items, (x) => [ORDER[x.kind], fold(x.label)])
  return { items: sorted.slice(0, max), truncated: sorted.length > max }
}

const isWordUnit = (ch: string): boolean => /^[\p{L}\p{N}_-]$/u.test(ch)

/** Mot en cours sous le curseur (lettres, chiffres, « _ », « - ») ; positions en unités UTF-16 (champ de saisie du DOM). */
export function currentWord(text: string, caret: number): { start: number; end: number; word: string } {
  let s = Math.max(0, Math.min(caret, text.length))
  let e = s
  while (s > 0) {
    const ch = charBefore(text, s)
    if (!isWordUnit(ch)) break
    s -= ch.length
  }
  while (e < text.length) {
    const ch = String.fromCodePoint(text.codePointAt(e) as number)
    if (!isWordUnit(ch)) break
    e += ch.length
  }
  return { start: s, end: e, word: text.slice(s, Math.max(s, Math.min(caret, text.length))) }
}

function charBefore(text: string, i: number): string {
  const lo = text.charCodeAt(i - 1)
  if (i >= 2 && lo >= 0xdc00 && lo <= 0xdfff) {
    const hi = text.charCodeAt(i - 2)
    if (hi >= 0xd800 && hi <= 0xdbff) return text.slice(i - 2, i)
  }
  return text[i - 1]
}

const plural = (w: string): string => (cpLen(w) > 3 && /[sx]$/.test(w) ? w.slice(0, -1) : w)

/** Score d'un terme : 0 début du terme, 1 début d'un mot du terme, 2 pluriel ou petite faute ; -1 sinon. */
function scoreTerm(term: string, w: string): number {
  const f = fold(term)
  if (f.startsWith(w)) return 0
  const ws = asciiWords(f)
  if (ws.some((x) => x.startsWith(w))) return 1
  const wp = plural(w)
  const tol = tolerance(wp)
  if (tol === 0) return -1
  const wpl = cpLen(wp)
  for (const x of ws) {
    if (x.startsWith(wp)) return 2
    if (osa(wp, plural(x), tol) <= tol) return 2
    if (cpLen(x) > wpl && osa(wp, cps(x).slice(0, wpl).join(''), tol) <= tol) return 2
  }
  return -1
}

// ---- L97 : classement selon les classes déjà écrites ------------------------------------------------------------------------------

/** Ce que dit la phrase avant le mot en cours : classes citées (avec leurs ancêtres), portée attendue juste après une relation,
 * attribut dont une valeur est attendue. Null si rien n'est reconnu : le classement reste celui du texte seul. */
export interface VocabContext { classes: Set<string>[]; expect: string[][] | null; property: string | null; up: Map<string, Set<string>> }

const MAX_WORDS = 6
const keyOf = (s: string): string[] => asciiWords(fold(s)).map((w) => (w.length > 3 && /[sx]$/.test(w) ? w.slice(0, -1) : w))
/** `words` : mot d'un nom de classe -> cette classe, ou null si plusieurs classes le portent (« model » pour « Vehicle model »). */
interface VocabIndex { terms: Map<string, VocabItem[]>; words: Map<string, VocabItem | null>; up: Map<string, Set<string>> }
const indexes = new WeakMap<readonly VocabItem[], VocabIndex>()

function indexOf(items: readonly VocabItem[]): VocabIndex {
  const known = indexes.get(items)
  if (known) return known
  const ix: VocabIndex = { terms: new Map(), words: new Map(), up: new Map() }
  for (const it of items) {
    if (it.kind === 'class' && it.iri) ix.up.set(it.iri, new Set([it.iri, ...(it.up ?? [])]))
    for (const term of it.terms) {
      const k = keyOf(term)
      if (!k.length || k.length > MAX_WORDS) continue
      if (it.kind === 'class') for (const w of k) if (w.length > 3 && !STOP.has(w)) ix.words.set(w, (ix.words.get(w) ?? it) === it && ix.words.get(w) !== null ? it : null)
      const key = k.join(' ')
      const at = ix.terms.get(key)
      if (at) at.push(it)
      else ix.terms.set(key, [it])
    }
  }
  indexes.set(items, ix)
  return ix
}

const holds = (spec: readonly (readonly string[])[], up: ReadonlySet<string>): boolean => spec.every((u) => u.some((x) => up.has(x)))

/** Lit les mots écrits avant le mot en cours (plus longue expression d'abord, comme l'analyse de la phrase). */
export function vocabContext(items: readonly VocabItem[], before: string): VocabContext | null {
  const words = keyOf(before)
  if (!words.length || !items.length) return null
  const ix = indexOf(items)
  const upOf = (c: string): Set<string> => ix.up.get(c) ?? new Set([c])
  const ctx: VocabContext = { classes: [], expect: null, property: null, up: ix.up }
  let found = false
  for (let i = 0; i < words.length;) {
    let hits: VocabItem[] | undefined
    let n = Math.min(MAX_WORDS, words.length - i)
    for (; n > 0; n--) {
      hits = n === 1 && STOP.has(words[i]) ? undefined : ix.terms.get(words.slice(i, i + n).join(' '))
      if (hits) break
    }
    const partial = hits ? null : ix.words.get(words[i])
    if (partial) { hits = [partial]; n = 1 }
    if (!hits) {
      if (!STOP.has(words[i])) { ctx.expect = null; ctx.property = null }   // valeur inconnue : la relation a reçu sa valeur
      i++
      continue
    }
    const it = hits.reduce((a, b) => (PRIO[b.kind] < PRIO[a.kind] ? b : a))
    i += n
    ctx.expect = null
    ctx.property = null
    if (it.kind === 'class' && it.iri) ctx.classes.push(upOf(it.iri))
    else if (it.kind === 'relation') {
      ctx.expect = it.rng?.length ? it.rng : null
      for (const u of it.rng ?? []) for (const c of u) ctx.classes.push(upOf(c))
    } else if (it.kind === 'attribute') ctx.property = it.iri ?? null
    else if (it.kind === 'value') for (const c of it.of ?? []) ctx.classes.push(upOf(c))
    else continue
    found = true
  }
  return found ? ctx : null
}

/** 0 : convient à ce qui est déjà écrit ; 1 : possible ou indéterminé ; 2 : ne s'applique à aucune classe citée. */
export function contextFit(item: VocabItem, ctx: VocabContext | null | undefined): 0 | 1 | 2 {
  if (!ctx) return 0
  const upOf = (c: string): Set<string> => ctx.up.get(c) ?? new Set([c])
  if (item.kind === 'relation' || item.kind === 'attribute') {
    if (!item.dom || !ctx.classes.length) return 1
    if (ctx.classes.some((c) => holds(item.dom as string[][], c))) return ctx.expect || ctx.property ? 1 : 0
    if (item.rng && ctx.classes.some((c) => holds(item.rng as string[][], c))) return 1                      // relation prise à rebours
    return item.dom.some((u) => u.some((d) => ctx.classes.some((c) => upOf(d).has([...c][0])))) ? 1 : 2      // propre à une sous-classe
  }
  if (ctx.property) return item.kind === 'value' && item.property === ctx.property ? 0 : 1
  if (item.kind === 'class' && item.iri) return ctx.expect && holds(ctx.expect, upOf(item.iri)) ? 0 : 1
  if (item.kind === 'value' && item.of?.length) {
    const ups = item.of.map(upOf)
    if (ctx.expect) return ups.some((u) => holds(ctx.expect as string[][], u)) ? 0 : 1
    return ups.some((u) => ctx.classes.some((c) => u.has([...c][0]))) ? 0 : 1
  }
  return 1
}

export interface SuggestOptions { max?: number; minLen?: number; context?: VocabContext | null }

/** Suggestions pour `word` (dès `minLen` lettres, mots vides exclus), sans doublon de libellé ; `context` (L97) : ce qui convient aux
 * classes déjà écrites passe devant, une correspondance par faute de frappe reste derrière. */
export function suggest(items: readonly VocabItem[], word: string, opts: SuggestOptions = {}): Suggestion[] {
  const max = opts.max ?? 8
  const w = fold(word.trim()).slice(0, ANALYSIS.max_text)
  if (w.length < (opts.minLen ?? 1) || STOP.has(w)) return []
  const out: Suggestion[] = []
  for (const item of items) {
    let best: Suggestion | null = null
    for (const term of item.terms) {
      const score = scoreTerm(term, w)
      if (score >= 0 && (!best || score < best.score)) best = { item, match: term, score }
    }
    if (best) out.push(best)
  }
  const fit = new Map(out.map((s) => [s, contextFit(s.item, opts.context)]))
  const typo = (s: Suggestion): number => (s.score === 2 ? 1 : 0)
  // moins de trois lettres : un début de mot interne (« a pour modèle » pour « p ») est du bruit, il ne passe pas devant un début de terme
  const inner = (s: Suggestion): number => (w.length < 3 ? s.score : 0)
  out.sort((a, b) => typo(a) - typo(b) || inner(a) - inner(b) || (fit.get(a) as number) - (fit.get(b) as number) || a.score - b.score || PRIO[a.item.kind] - PRIO[b.item.kind]
    || cpLen(a.item.label) - cpLen(b.item.label) || cmpStr(a.item.label, b.item.label))
  const seen = new Set<string>()
  const res: Suggestion[] = []
  for (const s of out) {
    const k = s.item.kind + '|' + fold(s.item.label)
    if (seen.has(k)) continue
    seen.add(k)
    res.push(s)
    if (res.length >= max) break
  }
  return res
}

/** Propositions « essayez : » pour des mots non reconnus ; à défaut, les premières classes. */
export function tryInstead(items: readonly VocabItem[], words: readonly string[], max = 6): { word: string | null; item: VocabItem }[] {
  const out: { word: string | null; item: VocabItem }[] = []
  const seen = new Set<string>()
  for (const w of words) {
    for (const s of suggest(items, w, { max: 3, minLen: 2 })) {
      if (s.score === 0 && fold(s.item.label) === fold(w)) continue
      const k = s.item.kind + s.item.label
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ word: w, item: s.item })
    }
  }
  if (!out.length) for (const it of items.filter((i) => i.kind === 'class').slice(0, max)) out.push({ word: null, item: it })
  return out.slice(0, max)
}

/** Remplace le mot en cours par `insert` (suivi d'une espace) ; nouveau texte et position du curseur (UTF-16). */
export function applySuggestion(text: string, caret: number, insert: string): { text: string; caret: number } {
  const { start, end } = currentWord(text, caret)
  const after = text.slice(end)
  const sep = after.startsWith(' ') ? '' : ' '
  return { text: text.slice(0, start) + insert + sep + after, caret: start + insert.length + 1 }
}
