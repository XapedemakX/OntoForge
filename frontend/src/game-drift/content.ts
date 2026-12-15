/** Vocabulaire et règles de transposition de « Krakie's Graph Drift ». */
export type DriftTarget = 'curiosity' | 'neo4j'
export type GateTarget = DriftTarget | 'any'
export type EntityKind = 'gate' | 'node' | 'edge' | 'blank' | 'cycle' | 'shacl_bad' | 'shacl' | 'inf' | 'forge'

export interface GateSpec {
  target: GateTarget
  label: string
}

export const CURIOSITY_GATES: GateSpec[] = [
  { target: 'curiosity', label: 'C# DEC' },
  { target: 'curiosity', label: 'UID EDGE' },
  { target: 'curiosity', label: 'CS GRAPH' },
]

export const NEO4J_GATES: GateSpec[] = [
  { target: 'neo4j', label: 'CYPHER' },
  { target: 'neo4j', label: ':LABEL' },
  { target: 'neo4j', label: 'FLOAT' },
]

export const ANY_GATES: GateSpec[] = [
  { target: 'any', label: 'OWL 2' },
  { target: 'any', label: 'RDF' },
  { target: 'any', label: 'SHACL OK' },
]

export const GRAPH_NODES = [
  'Car', 'Mechanic', 'Engine', 'Order', 'Garage', 'Owner', 'Truck', 'Part', 'Tire', 'Sensor',
]

export const GRAPH_EDGES = [
  'fixes', 'hasPart', 'owns', 'worksAt', 'books', 'subOf', 'usedIn', 'checks',
]

export const TRAP_NODES = [
  'Thing', 'Blank', 'Union', 'Disjoint', 'Inverse',
]

export function nextTarget(target: DriftTarget): DriftTarget {
  return target === 'curiosity' ? 'neo4j' : 'curiosity'
}

/** Vrai si la porte est franchissable sans perte (cible alignée, porte universelle, ou surchauffe raisonneur). */
export function gateMatches(gateTarget: GateTarget, active: DriftTarget, overdrive: boolean): boolean {
  return overdrive || gateTarget === 'any' || gateTarget === active
}

export function computeScore(base: number, mult: number, turbo: boolean): number {
  return Math.round(base * mult * (turbo ? 1.5 : 1))
}

export function levelForDistance(meters: number): number {
  return 1 + Math.floor(Math.max(0, meters) / 250)
}

/** Vague « Trap Ontology » tous les 250 m (dans les 65 derniers mètres de chaque palier à partir de 185 m). */
export function isTrapWave(meters: number): boolean {
  if (meters < 185) return false
  const mod = meters % 250
  return mod >= 185
}

export const DRIFT_OPEN_EVENT = 'ontoforge:drift'
export const DRIFT_CODE = 'ArrowUp,ArrowRight,ArrowDown,ArrowLeft,ArrowUp,ArrowRight,ArrowDown,ArrowLeft'
export const DRIFT_WORDS = ['bolide', 'drift'] as const

/** Évalue une touche pressée pour les déclencheurs passifs de Graph Drift. */
export function advanceDriftTrigger(
  state: { seq: string[]; typed: string },
  key: string,
): { seq: string[]; typed: string; matched: boolean } {
  if (key === 'Shift' || key === 'CapsLock') return { ...state, matched: false }
  const k = key.length === 1 ? key.toLowerCase() : key
  const seq = [...state.seq, k].slice(-8)
  const typed = k.length === 1 ? (state.typed + k).slice(-6) : ''
  const matched = seq.join() === DRIFT_CODE || DRIFT_WORDS.some(w => typed.endsWith(w))
  return matched ? { seq: [], typed: '', matched: true } : { seq, typed, matched: false }
}
