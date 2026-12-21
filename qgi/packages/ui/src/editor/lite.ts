// Build léger (dist/qgi-view-lite.js) : pas de CodeMirror, la vue retombe sur une zone de texte (scripts/build.mjs remplace
// editor/sparql.ts par ce fichier).
import type { MountSparqlEditor } from './types.js'

export const EDITOR_KIND: 'codemirror' | 'textarea' = 'textarea'
export const mountSparqlEditor: MountSparqlEditor | null = null
