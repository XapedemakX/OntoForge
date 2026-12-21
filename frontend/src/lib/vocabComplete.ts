// L65 : autocomplétion de vocabulaire (barre de recherche des requêtes, saisie de l'assistant). Logique pure, testée par node --test.

export type VocabKind = 'class' | 'relation' | 'attribute' | 'value' | 'term'
export interface VocabItem { kind: VocabKind; iri?: string | null; value?: string; label: string; terms: string[]; property?: string; of?: string[]
  /** L97 : classe : ancêtres ; relation, attribut : domaine et portée effectifs (liste d'unions, toutes requises), absents si indéterminés */
  up?: string[]; dom?: string[][]; rng?: string[][]
  /** L75 : rang forcé (plus petit = plus haut) à score égal : les individus de la classe attendue passent avant les classes et les attributs */
  pri?: number }
export interface Suggestion { item: VocabItem; match: string; score: number }

const SPECIAL: Record<string, string> = { 'œ': 'oe', 'Œ': 'OE', 'æ': 'ae', 'Æ': 'AE', 'ß': 'ss', 'ø': 'o', 'Ø': 'O', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ð': 'd', 'Ð': 'D', 'þ': 'th', 'Þ': 'TH', '’': "'" }

/** Clé de comparaison : même repli que le serveur (accents, ligatures), minuscules. */
export function fold(s: string): string {
  let out = ''
  for (const ch of s) out += SPECIAL[ch] ?? ch
  return out.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

const WORD = /[\p{L}\p{N}_-]/u

/** Mot en cours sous le curseur (lettres, chiffres, tiret) : début, fin, texte. */
export function currentWord(text: string, caret: number): { start: number; end: number; word: string } {
  let s = Math.max(0, Math.min(caret, text.length)), e = s
  while (s > 0 && WORD.test(text[s - 1])) s--
  while (e < text.length && WORD.test(text[e])) e++
  return { start: s, end: e, word: text.slice(s, caret) }
}

const PRIO: Record<VocabKind, number> = { class: 0, attribute: 1, relation: 2, value: 3, term: 4 }

/** Mots vides fr/en : pas de suggestion sur eux (« je cherche les… », « i'm looking for… »). */
export const STOP = new Set(("a au aux avec ce ces d de des du en et je j la le les l me moi mes mon ou par pour que qui sur un une y " +
  "cherche recherche veux voudrais montre trouve affiche donne liste tous toutes " +
  "i im m me my the of and or in on by for with without to at from is are all any some show find give list get want need looking look search").split(' '))

/** Distance d'édition avec transposition (OSA), arrêt au-delà de `cap`. */
export function osa(a: string, b: string, cap = 2): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1
  let prev2: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1)
    }
    if (Math.min(...cur) > cap) return cap + 1
    prev2 = prev; prev = cur
  }
  return prev[b.length]
}
/** Fautes admises selon la longueur : aucune sous 4 lettres, une jusqu'à 6, deux au-delà (comme le serveur). */
export const tolerance = (w: string) => (w.length < 4 ? 0 : w.length < 7 ? 1 : 2)
const plural = (w: string) => (w.length > 3 && /[sx]$/.test(w) ? w.slice(0, -1) : w)

/** Score d'un terme pour le mot tapé : 0 début du terme, 1 début d'un mot du terme, 2 pluriel ou petite faute ; -1 sinon. */
function scoreTerm(term: string, w: string): number {
  const f = fold(term)
  if (f.startsWith(w)) return 0
  const words = f.split(/[^a-z0-9]+/).filter(Boolean)
  if (words.some(x => x.startsWith(w))) return 1
  const wp = plural(w), tol = tolerance(wp)
  if (tol === 0) return -1
  for (const x of words) {
    if (x.startsWith(wp)) return 2
    if (osa(wp, plural(x), tol) <= tol) return 2                                   // mot entier avec une faute (« vehicules » → vehicle)
    if (x.length > wp.length && osa(wp, x.slice(0, wp.length), tol) <= tol) return 2  // début de mot avec une faute (« vehc » → vehicle)
  }
  return -1
}

// ---- L97 : classement selon les classes déjà écrites ------------------------------------------------------------------------------

/** Ce que dit la phrase avant le mot en cours : classes citées (avec leurs ancêtres), portée attendue juste après une relation,
 * attribut dont une valeur est attendue. Null si rien n'est reconnu : le classement reste celui du texte seul. */
export interface VocabContext { classes: Set<string>[]; expect: string[][] | null; property: string | null; up: Map<string, Set<string>> }

const MAX_WORDS = 6
const keyOf = (s: string): string[] => fold(s).split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 && /[sx]$/.test(w) ? w.slice(0, -1) : w))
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

/** Suggestions pour `word` (dès `minLen` lettres, mots vides exclus) ; `max` au plus, sans doublon de libellé. `context` (L97) : ce qui
 * convient aux classes déjà écrites passe devant, une correspondance par faute de frappe reste derrière. */
export function rank(items: VocabItem[], word: string, max = 8, minLen = 1, context: VocabContext | null = null): Suggestion[] {
  const w = fold(word.trim())
  if (w.length < minLen || STOP.has(w)) return []
  const out: Suggestion[] = []
  for (const item of items) {
    let best: Suggestion | null = null
    for (const term of item.terms) {
      const score = scoreTerm(term, w)
      if (score >= 0 && (!best || score < best.score)) best = { item, match: term, score }
    }
    if (best) out.push(best)
  }
  const fit = new Map(out.map(s => [s, contextFit(s.item, context)]))
  const typo = (s: Suggestion) => (s.score === 2 ? 1 : 0)
  // moins de trois lettres : un début de mot interne (« a pour modèle » pour « p ») est du bruit, il ne passe pas devant un début de terme
  const inner = (s: Suggestion) => (w.length < 3 ? s.score : 0)
  out.sort((a, b) => typo(a) - typo(b) || inner(a) - inner(b) || fit.get(a)! - fit.get(b)! || a.score - b.score || (a.item.pri ?? PRIO[a.item.kind]) - (b.item.pri ?? PRIO[b.item.kind]) || a.item.label.length - b.item.label.length || a.item.label.localeCompare(b.item.label))
  const seen = new Set<string>(); const res: Suggestion[] = []
  for (const s of out) { const k = s.item.kind + '|' + fold(s.item.label); if (seen.has(k)) continue; seen.add(k); res.push(s); if (res.length >= max) break }
  return res
}

/** Propositions « essayez : » pour des mots non reconnus (suggestions proches) ; sinon les premières classes. */
export function tryInstead(items: VocabItem[], words: string[], max = 6): { word: string | null; item: VocabItem }[] {
  const out: { word: string | null; item: VocabItem }[] = []
  const seen = new Set<string>()
  for (const w of words) for (const s of rank(items, w, 3, 2)) {
    if (s.score === 0 && fold(s.item.label) === fold(w)) continue
    const k = s.item.kind + s.item.label; if (seen.has(k)) continue; seen.add(k); out.push({ word: w, item: s.item })
  }
  if (out.length === 0) for (const it of items.filter(i => i.kind === 'class').slice(0, max)) out.push({ word: null, item: it })
  return out.slice(0, max)
}

/** Remplace la première occurrence du mot `word` (mot entier) par `by`. */
export function replaceWord(text: string, word: string, by: string): string {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc}(?=$|[^\\p{L}\\p{N}])`, 'u')
  return re.test(text) ? text.replace(re, `$1${by}`) : `${text.trimEnd()} ${by}`
}

/** Remplace le mot en cours par `insert` (suivi d'une espace) ; renvoie le texte et la nouvelle position du curseur. */
export function applySuggestion(text: string, caret: number, insert: string): { text: string; caret: number } {
  const { start, end } = currentWord(text, caret)
  const after = text.slice(end)
  const sep = after.startsWith(' ') ? '' : ' '
  const next = text.slice(0, start) + insert + sep + after
  return { text: next, caret: start + insert.length + 1 }
}

/** Navigation clavier dans la liste : -1 = aucune option active. */
export function moveActive(active: number, n: number, key: string): number {
  if (n === 0) return -1
  if (key === 'ArrowDown') return active < n - 1 ? active + 1 : 0
  if (key === 'ArrowUp') return active > 0 ? active - 1 : n - 1
  if (key === 'Home') return 0
  if (key === 'End') return n - 1
  return active
}

// ---- préférences locales (navigateur) ----------------------------------------------------------

export const DELAY_MIN = 100, DELAY_MAX = 1500, DELAY_STEP = 50, DELAY_DEFAULT = 300

/** Délai borné et arrondi au pas (valeur illisible : défaut). */
export function clampDelay(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return DELAY_DEFAULT
  const r = Math.round(n / DELAY_STEP) * DELAY_STEP
  return Math.min(DELAY_MAX, Math.max(DELAY_MIN, r))
}

export interface LivePrefs { live: boolean; delay: number }
type Store = Pick<Storage, 'getItem' | 'setItem'>
const LIVE_KEY = 'ontoforge.search.live'
const ASSIST_KEY = 'ontoforge.assistant.vocab'

const safeStore = (s?: Store | null): Store | null => { try { return s ?? (typeof localStorage !== 'undefined' ? localStorage : null) } catch { return null } }

/** Résultats en direct : désactivés tant que l'utilisateur ne les a pas cochés (D-L65-01) ; délai borné. */
export function loadLivePrefs(s?: Store | null): LivePrefs {
  const out: LivePrefs = { live: false, delay: DELAY_DEFAULT }
  try {
    const raw = safeStore(s)?.getItem(LIVE_KEY)
    if (raw) { const o = JSON.parse(raw); out.live = o?.live === true; out.delay = clampDelay(o?.delay) }
  } catch { /* valeur illisible : défauts */ }
  return out
}
export function saveLivePrefs(p: LivePrefs, s?: Store | null): void {
  try { safeStore(s)?.setItem(LIVE_KEY, JSON.stringify({ live: p.live === true, delay: clampDelay(p.delay) })) } catch { /* stockage indisponible */ }
}

/** Suggestions de vocabulaire dans la saisie de l'assistant : désactivées par défaut (D-L65-01). */
export function loadAssistVocab(s?: Store | null): boolean {
  try { return safeStore(s)?.getItem(ASSIST_KEY) === '1' } catch { return false }
}
export function saveAssistVocab(on: boolean, s?: Store | null): void {
  try { safeStore(s)?.setItem(ASSIST_KEY, on ? '1' : '0') } catch { /* stockage indisponible */ }
}

// ---- L75 : individus de la classe attendue, chargés à la demande ---------------------------------------------------------------

export interface IndividualToken { start: number; end: number; role: string; use: string | null; iri: string | null }
export interface IndividualStep { property_iri: string; to_class_iri?: string | null; inverse?: boolean }

/**
 * Classe dont un individu est attendu au mot qui commence en `wordStart` : la classe de la dernière étape (portée de la relation tapée
 * juste avant, mots outils sautés) ou la classe citée juste avant (« brand Toyota »). Null sans contexte : pas de chargement.
 * Pur : lit seulement les jetons et l'arbre de la dernière analyse.
 */
export function expectedIndividualClass(tokens: IndividualToken[], steps: IndividualStep[] | undefined, wordStart: number): string | null {
  let prev: IndividualToken | null = null
  for (const t of tokens) {
    if (t.end > wordStart) break
    if (t.role === 'stop' || t.role === 'operator') continue
    prev = t
  }
  if (!prev || !prev.iri) return null
  if (prev.role === 'class') return prev.iri
  if (prev.role === 'relation') {
    const s = (steps ?? []).find(x => x.property_iri === prev!.iri)
    return s?.to_class_iri ?? null
  }
  return null
}

export interface IndividualChoice { text: string; key: string; class: string; candidates: { iri: string; label: string }[] }

/** Suggestions de la classe attendue : kind « value », rang forcé, `of` = la classe ; libellés non fiables (affichés comme texte). */
export function individualItems(list: { iri: string; label: string }[], cls: string): VocabItem[] {
  return list.filter(x => typeof x.iri === 'string' && typeof x.label === 'string' && x.label.trim())
    .map(x => ({ kind: 'value' as const, iri: x.iri, label: x.label, terms: [x.label], of: [cls], pri: -1 }))
}

/** Clé de cache de session des listes d'individus : projet, source, classe, début de mot (repli accents et casse). */
export const individualCacheKey = (pid: string, source: string, cls: string, q: string) => [pid, source, cls, fold(q.trim())].join('\u0001')

/** Dernier mot de `iri` pour distinguer deux individus de même libellé dans le choix d'ambiguïté (affiché, jamais interprété). */
export function iriTail(iri: string): string {
  const m = /[^/#:]+$/.exec(iri)
  return (m ? m[0] : iri).slice(0, 60)
}
