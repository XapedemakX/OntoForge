/**
 * L84 : aperçu en graphe des résultats, sans dépendance : nœuds = valeurs IRI distinctes, en colonnes (une par variable du
 * résultat, dans l'ordre des colonnes) ; arêtes = deux IRI de colonnes voisines sur une même ligne. Disposition en couches,
 * déterministe, calculée ici (aucune simulation, aucune animation). Borné : MAX_NODES nœuds, MAX_EDGES arêtes.
 */
import type { Row } from '@qgi/core'

export const MAX_NODES = 60
export const MAX_EDGES = 150

export interface GNode { key: string; iri: string; column: string; col: number; x: number; y: number }
export interface GEdge { from: string; to: string }
export interface Graph { nodes: GNode[]; edges: GEdge[]; columns: string[]; width: number; height: number; truncated: boolean }

const COL_W = 220
const ROW_H = 56
const PAD = 24

export function buildGraph(columns: string[], rows: Row[], max = MAX_NODES): Graph | null {
  const cols = columns.filter((c) => rows.some((r) => r[c]?.type === 'uri'))
  if (!cols.length) return null
  const perCol = new Map<string, string[]>(cols.map((c) => [c, []]))
  const index = new Map<string, GNode>()
  let truncated = false
  const keyOf = (c: string, iri: string) => c + '\u0000' + iri
  const add = (c: string, iri: string): GNode | null => {
    const k = keyOf(c, iri)
    const hit = index.get(k)
    if (hit) return hit
    if (index.size >= max) { truncated = true; return null }
    const list = perCol.get(c) as string[]
    const n: GNode = { key: k, iri, column: c, col: cols.indexOf(c), x: 0, y: 0 }
    list.push(k)
    index.set(k, n)
    return n
  }
  const edges: GEdge[] = []
  const seenE = new Set<string>()
  for (const r of rows) {
    let prev: GNode | null = null
    for (const c of cols) {
      const t = r[c]
      const n = t?.type === 'uri' ? add(c, t.value) : null
      if (n && prev) {
        const ek = prev.key + '\u0001' + n.key
        if (!seenE.has(ek)) {
          if (edges.length >= MAX_EDGES) truncated = true
          else { seenE.add(ek); edges.push({ from: prev.key, to: n.key }) }
        }
      }
      if (n) prev = n
    }
  }
  let tallest = 0
  for (const c of cols) {
    const list = perCol.get(c) as string[]
    tallest = Math.max(tallest, list.length)
    list.forEach((k, i) => { const n = index.get(k) as GNode; n.x = PAD + n.col * COL_W; n.y = PAD + i * ROW_H })
  }
  return {
    nodes: [...index.values()], edges, columns: cols, width: PAD * 2 + Math.max(0, cols.length - 1) * COL_W + 160,
    height: PAD * 2 + Math.max(0, tallest - 1) * ROW_H + 24, truncated,
  }
}
