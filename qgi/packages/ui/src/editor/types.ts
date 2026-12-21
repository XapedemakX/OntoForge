// Contrat interne de l'éditeur SPARQL libre : la vue React ne dépend que de ces types, pas de CodeMirror (repli léger possible).
import type { SparqlHint } from '@qgi/core'

export interface SparqlEditorOptions {
  value: string
  /** propositions du cœur (`sparqlHints`) ; lues à chaque frappe, l'éditeur n'est pas recréé */
  hints: SparqlHint[]
  /** nom accessible et description de la zone d'édition */
  label: string
  describedBy?: string
  testId?: string
  maxLength: number
  onChange?: (value: string) => void
  /** Ctrl+Entrée ou Cmd+Entrée */
  onRun?: () => void
}
export interface SparqlEditorHandle { setValue(v: string): void; setHints(h: SparqlHint[]): void; focus(): void; destroy(): void }
export type MountSparqlEditor = (parent: HTMLElement, o: SparqlEditorOptions) => SparqlEditorHandle
