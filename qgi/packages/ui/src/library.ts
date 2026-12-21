/**
 * L84 : bibliothèque des requêtes enregistrées (adaptateur `QueryStore` : list / get / save / remove, adapters.md section
 * QueryStore ; `config.library`). Les entrées viennent de l'hôte : relues et bornées ici ; un arbre n'est ouvert qu'après
 * `validateTree` du cœur, un SPARQL n'est exécuté qu'après le contrôle de lecture seule du cœur (`Runner.run`).
 */
import { safeText } from './results.js'
import { validateTree, type QueryTree } from '@qgi/core'
import { clip } from './events.js'

export const MAX_SAVED = 500
export const MAX_NAME = 200
export const MAX_DESCRIPTION = 1000
export const MAX_SPARQL = 100000

export interface Saved { id: string; name: string; description: string; tree: QueryTree | null; sparql: string | null; updated: string | null }

const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/

/** Une entrée relue, ou null si elle est inutilisable (sans id, sans nom, ni arbre valide ni SPARQL). */
export function readSaved(x: unknown): Saved | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  if (typeof o.id !== 'string' || !ID.test(o.id) || typeof o.name !== 'string' || !o.name.trim()) return null
  let tree: QueryTree | null = null
  if (o.tree !== undefined && o.tree !== null) {
    try { tree = validateTree(o.tree) } catch { tree = null }
  }
  const sparql = typeof o.sparql === 'string' && o.sparql.trim() ? clip(o.sparql, MAX_SPARQL) : null
  if (!tree && !sparql) return null
  const updated = typeof o.updated_at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(o.updated_at) ? o.updated_at.slice(0, 10) : null
  return { id: o.id, name: safeText(clip(o.name.trim(), MAX_NAME)) /* SEC-L84-02 */, description: typeof o.description === 'string' ? safeText(clip(o.description, MAX_DESCRIPTION)) : '', tree, sparql, updated }
}

/** Liste relue : entrées valides, ids uniques, au plus MAX_SAVED ; `skipped` = entrées écartées. */
export function readLibrary(raw: unknown): { items: Saved[]; skipped: number } {
  const arr = Array.isArray(raw) ? raw : []
  const items: Saved[] = []
  const seen = new Set<string>()
  let skipped = 0
  for (const x of arr.slice(0, MAX_SAVED)) {
    const s = readSaved(x)
    if (!s || seen.has(s.id)) { skipped += 1; continue }
    seen.add(s.id)
    items.push(s)
  }
  return { items, skipped: skipped + Math.max(0, arr.length - MAX_SAVED) }
}

/** Corps de `save` : nom borné, arbre OU SPARQL (le champ s'appelle `tree` dans le contrat ; OntoForge le renomme `guided`). */
export function saveBody(name: string, q: { tree: unknown; sparql: string | null }, id?: string): { id?: string; name: string; tree: unknown; sparql: string | null } {
  const n = clip(name.trim(), MAX_NAME)
  return { ...(id ? { id } : {}), name: n, tree: q.tree ?? null, sparql: q.sparql === null ? null : clip(q.sparql, MAX_SPARQL) }
}
