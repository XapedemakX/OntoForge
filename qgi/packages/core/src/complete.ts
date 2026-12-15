/**
 * Autocomplétion pure : entrées du vocabulaire (référence : backend/ontoforge/queries/search.py::vocab) et suggestions sur le mot
 * en cours (port de frontend/src/lib/vocabComplete.ts::rank, aligné sur le serveur). Différences voulues avec l'écran actuel
 * (journal/L71/ecarts-ui-serveur.md, D-L72-01 À CONFIRMER) :
 * - repli des textes : celui du serveur (`fold` : translittération ASCII), pas le NFD de l'écran ;
 * - mots vides : la liste unique de qgi/contracts/constants.json (sans « mes » / « mon », propres à l'écran) ;
 * - distance d'édition : la fonction `osa` unique, plafond passé explicitement (`tolerance(mot)`, 2 au plus) ;
 * - départage final par point de code (déterministe), pas par `localeCompare` (dépend de la langue du navigateur).
 */
import { cpLen, cmpStr, cps, sortedBy } from './py.js'
import { ANALYSIS, STOP, asciiWords, fold, osa, tolerance } from './text.js'
import { Vocabulary } from './vocabulary.js'

export type VocabKind = 'class' | 'relation' | 'attribute' | 'value' | 'term'
export interface VocabItem {
  kind: VocabKind; iri?: string | null; value?: string; label: string; terms: string[]; property?: string; of?: string[]
}
export interface Suggestion { item: VocabItem; match: string; score: number }

const ORDER: Record<string, number> = { class: 0, attribute: 1, relation: 2, value: 3 }
const PRIO: Record<VocabKind, number> = { class: 0, attribute: 1, relation: 2, value: 3, term: 4 }

/** Entrées d'autocomplétion : classes, attributs, relations, valeurs connues (individus, valeurs littérales), triées. */
export function vocabItems(v: Vocabulary, lang?: string, max: number = ANALYSIS.max_vocabulary): { items: VocabItem[]; truncated: boolean } {
  const sg = lang ? v.withLang(lang) : v
  const items: VocabItem[] = []
  for (const [kind, coll] of [['class', sg.classes], ['relation', sg.relations], ['attribute', sg.attributes]] as const) {
    for (const [iri, e] of coll) items.push({ kind, iri, label: sg.label(iri), terms: Vocabulary.terms(e) })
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

export interface SuggestOptions { max?: number; minLen?: number }

/** Suggestions pour `word` (dès `minLen` lettres, mots vides exclus), sans doublon de libellé. */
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
  out.sort((a, b) => a.score - b.score || PRIO[a.item.kind] - PRIO[b.item.kind]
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
