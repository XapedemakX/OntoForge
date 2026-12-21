/**
 * Individus chargés à la demande (L75, D-L75-01) côté composant : l'analyse du cœur (`parse`) indique dans
 * `individual_requests` les classes dont des individus lèveraient un repli sur une expression régulière ; le chargeur les
 * demande à l'adaptateur `VocabularyProvider.individuals` (classe entière sous le seuil, recherche par préfixe au-delà), les
 * garde pour la session de l'élément et rend le vocabulaire enrichi (`Vocabulary.withIndividuals`). La relance de l'analyse
 * (une seule) est faite par l'appelant. Référence : backend/ontoforge/api/queries.py::_parse.
 */
import { CONSTANTS, validIri, type Analysis, type VocabItem, type Vocabulary } from '@qgi/core'

/** Forme `individuals` de vocabulary.schema.json (type non exporté par le cœur : déduit de `withIndividuals`). */
export type IndividualSet = Parameters<Vocabulary['withIndividuals']>[0][string]
import type { VocabularyProvider } from './adapters.js'
import { safeText } from './results.js'

const C = (CONSTANTS as unknown as { individuals: unknown }).individuals as { prefix_limit: number; max_label_chars: number; max_classes_per_analysis: number; max_terms_per_class: number; max_complete_ceiling: number }
const MAX_IRI = 500

export interface LoadReport { class: string; count: number; total: number | null; complete: boolean; cached: boolean }

type Item = { iri: string; labels: Record<string, string> }

function clean(items: unknown, cap: number): Item[] {
  const out: Item[] = []
  const seen = new Set<string>()
  for (const x of Array.isArray(items) ? items : []) {
    if (out.length >= cap) break
    const o = x as { iri?: unknown; label?: unknown }
    if (typeof o?.iri !== 'string' || o.iri.length > MAX_IRI || !validIri(o.iri) || o.iri.startsWith('_:') || seen.has(o.iri)) continue
    const label = typeof o.label === 'string' ? safeText(o.label, C.max_label_chars).trim() : ''
    seen.add(o.iri)
    out.push({ iri: o.iri, labels: label ? { '': label } : {} })
  }
  return out
}

export class IndividualLoader {
  private readonly sets = new Map<string, IndividualSet>()
  private refreshNext = false

  constructor(private readonly provider: VocabularyProvider | null) {}

  get available(): boolean {
    return typeof this.provider?.individuals === 'function'
  }

  /** Jette ce qui est gardé ; le prochain chargement demande `refresh` à l'hôte. */
  clear(): void {
    this.sets.clear()
    this.refreshNext = true
  }

  /** Vocabulaire enrichi des ensembles chargés (le vocabulaire d'origine n'est pas modifié). */
  apply(vocab: Vocabulary): Vocabulary {
    return this.sets.size ? vocab.withIndividuals(Object.fromEntries(this.sets)) : vocab
  }

  /** Entrées d'autocomplétion des individus chargés (libellés en texte). */
  items(): VocabItem[] {
    const out: VocabItem[] = []
    for (const [cls, set] of this.sets) {
      for (const it of set.items.slice(0, 2000)) {
        const label = Object.values(it.labels)[0]
        if (label) out.push({ kind: 'value', iri: it.iri, label, terms: [label], of: [cls] })
      }
    }
    return out
  }

  /** Charge ce que demande `analysis` ; vrai dans `changed` si un ensemble a changé (l'appelant relance l'analyse une fois). */
  async load(analysis: Analysis, signal?: AbortSignal): Promise<{ changed: boolean; reports: LoadReport[] }> {
    const reports: LoadReport[] = []
    let changed = false
    const p = this.provider
    if (!p?.individuals) return { changed, reports }
    const refresh = this.refreshNext
    this.refreshNext = false
    for (const req of (analysis.individual_requests ?? []).slice(0, C.max_classes_per_analysis)) {
      const cls = req.class
      if (!validIri(cls)) continue
      const terms = req.terms.slice(0, C.max_terms_per_class)
      let set = this.sets.get(cls)
      if (set?.complete) {
        reports.push({ class: cls, count: set.items.length, total: set.total, complete: true, cached: true })
        continue
      }
      if (!set) {
        const r = await p.individuals({ classIri: cls, refresh, signal })
        const items = clean(r?.items, C.max_complete_ceiling)
        const complete = Boolean(r?.complete)
        set = { items: complete ? items : [], total: Number.isInteger(r?.total) && r.total >= 0 ? r.total : items.length, complete, looked_up: [] }
        this.sets.set(cls, set)
        changed = true
      }
      if (!set.complete) {
        const looked = new Set(set.looked_up ?? [])
        for (const term of terms) {
          if (looked.has(term)) continue
          looked.add(term)
          const r = await p.individuals({ classIri: cls, q: term, limit: C.prefix_limit, signal })
          const known: Set<string> = new Set(set.items.map((i: { iri: string }) => i.iri))
          const more: Item[] = clean(r?.items, C.prefix_limit).filter((i) => !known.has(i.iri))
          set = { ...set, items: [...set.items, ...more], looked_up: [...looked] }
          changed = true
        }
        this.sets.set(cls, set)
      }
      reports.push({ class: cls, count: set.items.length, total: set.total, complete: set.complete, cached: !changed })
    }
    return { changed, reports }
  }
}
