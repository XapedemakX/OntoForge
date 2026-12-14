// L65 : autocomplétion de vocabulaire (barre de recherche des requêtes, saisie de l'assistant). Logique pure, testée par node --test.

export type VocabKind = 'class' | 'relation' | 'attribute' | 'value' | 'term'
export interface VocabItem { kind: VocabKind; iri?: string | null; value?: string; label: string; terms: string[]; property?: string; of?: string[] }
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

/** Suggestions pour `word` : début d'un terme (score 0) ou début d'un mot d'un terme (score 1) ; `max` au plus, sans doublon de libellé. */
export function rank(items: VocabItem[], word: string, max = 8, minLen = 2): Suggestion[] {
  const w = fold(word.trim())
  if (w.length < minLen) return []
  const out: Suggestion[] = []
  for (const item of items) {
    let best: Suggestion | null = null
    for (const term of item.terms) {
      const f = fold(term)
      const score = f.startsWith(w) ? 0 : f.split(/[^a-z0-9]+/).some(x => x.startsWith(w)) ? 1 : -1
      if (score >= 0 && (!best || score < best.score)) best = { item, match: term, score }
    }
    if (best) out.push(best)
  }
  out.sort((a, b) => a.score - b.score || PRIO[a.item.kind] - PRIO[b.item.kind] || a.item.label.length - b.item.label.length || a.item.label.localeCompare(b.item.label))
  const seen = new Set<string>(); const res: Suggestion[] = []
  for (const s of out) { const k = s.item.kind + '|' + fold(s.item.label); if (seen.has(k)) continue; seen.add(k); res.push(s); if (res.length >= max) break }
  return res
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
