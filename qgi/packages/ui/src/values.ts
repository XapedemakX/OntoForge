/**
 * L84 : valeurs proposées par l'adaptateur `VocabularyProvider.values` (adapters.md) pour un critère de la recherche guidée.
 * Réponse de l'hôte relue et bornée (20 valeurs, textes coupés) ; affichée en texte seulement.
 */
import { safeText } from './results.js'
import { clip } from './events.js'

export const MAX_VALUES = 20
export interface Proposed { value: string; label: string; isIri: boolean }

export function readValues(raw: unknown): { values: Proposed[]; truncated: boolean } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const arr = Array.isArray(o.values) ? o.values : []
  const out: Proposed[] = []
  const seen = new Set<string>()
  for (const x of arr) {
    if (out.length >= MAX_VALUES) break
    if (!x || typeof x !== 'object') continue
    const v = x as Record<string, unknown>
    if (typeof v.value !== 'string' || !v.value || v.value.length > 2000 || seen.has(v.value)) continue
    seen.add(v.value)
    out.push({ value: v.value, label: safeText(clip(typeof v.label === 'string' && v.label ? v.label : v.value, 200)) /* SEC-L84-02 */, isIri: v.is_iri === true })
  }
  return { values: out, truncated: o.truncated === true || arr.length > MAX_VALUES }
}
