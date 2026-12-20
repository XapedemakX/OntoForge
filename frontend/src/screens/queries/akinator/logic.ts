// L77 : prototype « Devinette ». Aides pures (testées sans navigateur) : fil des réponses, touches, bornes.
export type Ans = 'yes' | 'no' | 'unknown'
export interface QRef { k: 'rel' | 'eq' | 'num' | 'date' | 'type' | 'has'; p: string | null; v: string | null }
export interface AnswerIn { q: QRef; a: Ans }
export const MAX_ANSWERS = 60

/** Ajoute une réponse (au plus MAX_ANSWERS). */
export const push = (xs: AnswerIn[], x: AnswerIn): AnswerIn[] => (xs.length >= MAX_ANSWERS ? xs : [...xs, x])
/** « Retour » : annule la dernière réponse. */
export const pop = (xs: AnswerIn[]): AnswerIn[] => xs.slice(0, -1)
/** Change la réponse d'un rang ; les suivantes sont gardées (le serveur dit si plus aucun candidat ne reste). */
export const change = (xs: AnswerIn[], i: number, a: Ans): AnswerIn[] => (i < 0 || i >= xs.length ? xs : xs.map((x, j) => (j === i ? { ...x, a } : x)))
/** Revient avant la réponse de rang `i` (la supprime ainsi que les suivantes). */
export const rewindBefore = (xs: AnswerIn[], i: number): AnswerIn[] => (i < 0 ? xs : xs.slice(0, i))
/** Touches : o / y = oui, n = non, ? / espace exclu : « je ne sais pas » = ? ou s. */
export function keyAnswer(key: string): Ans | null {
  const k = key.toLowerCase()
  if (k === 'o' || k === 'y') return 'yes'
  if (k === 'n') return 'no'
  if (k === '?' || k === 's') return 'unknown'
  return null
}
export const qRef = (q: { k: QRef['k']; p: string | null; v: string | null }): QRef => ({ k: q.k, p: q.p, v: q.v })
