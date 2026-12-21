/**
 * Événements de <qgi-view> (qgi/contracts/events.schema.json) : CustomEvent `qgi-*`, `bubbles` et `composed` (traversent le
 * Shadow DOM). Les constructeurs ci-dessous bornent chaque champ au contrat : jamais de ligne de résultat, de secret ni de
 * texte brut d'un hôte distant (le message d'erreur est celui, localisé, du composant).
 */
import { CONTRACT_VERSION } from '@qgi/core'
import type { Mode } from './config.js'

export const EVENT_TYPES = [
  'qgi-ready', 'qgi-mode-change', 'qgi-query-change', 'qgi-run-start', 'qgi-results', 'qgi-error', 'qgi-save',
  'qgi-open-request', 'qgi-vocabulary-loaded', 'qgi-individuals-loaded', 'qgi-individual-ambiguous',
] as const
export type QgiEventType = (typeof EVENT_TYPES)[number]

export const ERROR_CODES = ['invalid-query', 'read-only', 'timeout', 'rate-limited', 'unreachable', 'not-configured', 'too-large', 'internal'] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

/** Tronque à `n` points de code (les `maxLength` des schémas JSON comptent en points de code). */
export function clip(s: string, n: number): string {
  if (s.length <= n) return s
  const a = Array.from(s)
  return a.length <= n ? s : a.slice(0, n).join('')
}

export const detail = {
  ready: (modes: readonly Mode[], version: string) => ({ modes: [...modes], version: clip(version, 64) }),
  modeChange: (from: Mode, to: Mode) => ({ from, to }),
  queryChange: (q: { mode: Mode; text?: string | null; tree?: object | null; sparql?: string | null; unmatched?: string[] }) => {
    const d: Record<string, unknown> = { mode: q.mode }
    if (q.text !== undefined) d.text = q.text === null ? null : clip(q.text, 300)
    if (q.tree !== undefined) d.tree = q.tree
    if (q.sparql !== undefined) d.sparql = q.sparql === null ? null : clip(q.sparql, 100000)
    if (q.unmatched !== undefined) d.unmatched = q.unmatched.slice(0, 40).map((u) => clip(String(u), 300))
    return d
  },
  runStart: (runId: string, live: boolean) => ({ run_id: clip(runId, 64), live }),
  results: (runId: string, r: { columns: string[]; rows: unknown[]; truncated: boolean; total?: number | null; elapsed_ms?: number | null }) => ({
    run_id: clip(runId, 64),
    columns: r.columns.map((c) => clip(String(c), 200)),
    row_count: r.rows.length,
    total: typeof r.total === 'number' && Number.isInteger(r.total) && r.total >= 0 ? r.total : null,
    truncated: Boolean(r.truncated),
    elapsed_ms: typeof r.elapsed_ms === 'number' && Number.isFinite(r.elapsed_ms) ? r.elapsed_ms : null,
  }),
  error: (runId: string | null, code: string, message: string, status: number | null = null) => ({
    run_id: runId === null ? null : clip(runId, 64),
    code: (ERROR_CODES as readonly string[]).includes(code) ? code : 'internal',
    status: typeof status === 'number' && Number.isInteger(status) ? status : null,
    message: clip(message, 500),
  }),
  /** L84 : requête enregistrée dans la bibliothèque (après la réponse de `QueryStore.save`). */
  save: (id: string | null, name: string, tree: object | null, sparql: string | null) => ({
    id: id === null ? null : clip(id, 200), name: clip(name, 200) || '?', tree, sparql: sparql === null ? null : clip(sparql, 100000),
  }),
  vocabularyLoaded: (v: { source: string | null; classes: number; relations: number; attributes: number; values: number; truncated: boolean }) => ({
    source: v.source === null ? null : clip(v.source, 200), classes: v.classes, relations: v.relations, attributes: v.attributes,
    values: v.values, truncated: v.truncated,
  }),
  individualsLoaded: (cls: string, count: number, total: number | null, complete: boolean, cached: boolean) => ({
    class: clip(cls, 500), count, total: total !== null && Number.isInteger(total) && total >= 0 ? total : null, complete, cached,
  }),
  individualAmbiguous: (text: string, cls: string, candidates: number) => ({ text: clip(text, 300), class: clip(cls, 500), candidates: Math.max(2, candidates) }),
}

/** Enveloppe de events.schema.json (pour la validation et pour un hôte qui journalise). */
export function envelope(type: QgiEventType, d: object): { contract_version: string; type: QgiEventType; detail: object } {
  return { contract_version: CONTRACT_VERSION, type, detail: d }
}

/** Émet `type` sur `target` (l'élément hôte), avec `bubbles` et `composed`. */
export function emit(target: EventTarget, type: QgiEventType, d: object): void {
  target.dispatchEvent(new CustomEvent(type, { detail: d, bubbles: true, composed: true }))
}
