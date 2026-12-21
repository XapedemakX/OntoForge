/**
 * L84 : sorties de l'hôte (`config.host_outputs`, adaptateur `translator`, adapters.md section Translator). Le composant ne
 * traduit pas : il affiche ce que l'hôte rend, en texte, borné. Une sortie n'est montrée que si elle est déclarée dans la
 * configuration ET par l'adaptateur (`outputs()`).
 */
import { pickLabel } from '@qgi/core'
import type { HostOutput, Translator } from './adapters.js'
import { clip } from './events.js'
import { safeText } from './results.js'

export const MAX_OUTPUT_TEXT = 200000
export const MAX_NOTES = 50
export const MAX_NOTE = 500

export interface ShownOutput { id: string; label: string; syntax: string }

export function shownOutputs(cfg: { id: string; labels: Record<string, string>; syntax: string }[], tr: Translator | null, lang: string): ShownOutput[] {
  if (!tr || !cfg.length) return []
  let ids: string[] = []
  try {
    const o = tr.outputs()
    ids = Array.isArray(o) ? o.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
  return cfg.filter((h) => ids.includes(h.id)).map((h) => ({ id: h.id, label: safeText(clip(pickLabel(h.labels, lang) || h.id, 100)), syntax: h.syntax }))
}

/** Forme sûre d'une sortie rendue par l'hôte (donnée non fiable). */
export function safeOutput(raw: unknown, id: string): HostOutput {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const notes = (Array.isArray(o.notes) ? o.notes : []).filter((n): n is string => typeof n === 'string').slice(0, MAX_NOTES).map((n) => safeText(clip(n, MAX_NOTE), MAX_NOTE)) /* SEC-L84-02 */
  return {
    id, text: typeof o.text === 'string' ? clip(o.text, MAX_OUTPUT_TEXT) : null, notes,
    lossy: o.lossy === true, supported: o.supported !== false && typeof o.text === 'string',
  }
}
