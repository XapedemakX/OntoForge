// L86 : libellés des individus déjà vus (reconnus par la recherche libre, listés par « est l'un de »), pour que la phrase de la recherche
// guidée écrive « Citroën » et non « brand_citroen ». Mémoire de la page seulement, bornée ; les libellés viennent du graphe (données non
// fiables) : toujours affichés comme du texte.
import { useSyncExternalStore } from 'react'

const MAX = 2000
const labels = new Map<string, string>()
const subs = new Set<() => void>()
let version = 0

export function rememberValueLabels(pairs: Iterable<readonly [string, string | null | undefined]>): void {
  let changed = false
  for (const [iri, label] of pairs) {
    if (typeof iri !== 'string' || typeof label !== 'string' || !label.trim() || labels.get(iri) === label) continue
    if (labels.size >= MAX) labels.clear()
    labels.set(iri, label.slice(0, 200)); changed = true
  }
  if (changed) { version += 1; subs.forEach(f => f()) }
}

export const valueLabel = (iri: string): string | undefined => labels.get(iri)

/** L88 : libellé d'une valeur cochée absente de la liste proposée (reconnue par la recherche libre) : le libellé de l'individu s'il est
 *  connu (« Renault »), sinon `fallback` (fin de l'IRI, `brand_renault`) comme avant. */
export const checklistLabel = (iri: string, fallback: string): string => labels.get(iri) ?? fallback

/** Relit la phrase quand de nouveaux libellés arrivent. */
export function useValueLabelsVersion(): number {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => version)
}
