/**
 * L84 : « résultats gardés » de la barre libre (comportement L68, R6, de frontend/src/screens/queries/SearchBar.tsx) : une
 * phrase en partie non comprise (`widened`), sans arbre, ou dont l'exécution ne donne aucune ligne ne remplace pas les derniers
 * résultats valides ; ils restent affichés, avec une note.
 */
export interface Good<A, R> { text: string; an: A; result: R }
export type KeptReason = 'nomatch' | 'empty'

/** Raison de garder `good` à la place de l'analyse courante, ou null. */
export function keptReason(
  good: { text: string } | null,
  an: { text: string; tree: unknown; widened: boolean } | null,
  run: { ran: boolean; busy: boolean; rows: number | null; forText: string | null },
): KeptReason | null {
  if (!good || !an || an.text === good.text) return null
  if (!an.tree || an.widened) return 'nomatch'
  if (run.ran && !run.busy && run.forText === an.text && run.rows === 0) return 'empty'
  return null
}

/** Vrai si un résultat mérite d'être gardé (arbre compris en entier et au moins une ligne). */
export function isGood(an: { tree: unknown; widened: boolean }, rows: number): boolean {
  return !!an.tree && !an.widened && rows > 0
}
