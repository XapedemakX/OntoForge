// Modules fournis par scripts/studio.mjs (types de frontend/src/screens/queries/embed.tsx, vérifiés par le test « studio »).
declare module '@ontoforge/studio' {
  export type StudioMode = 'search' | 'guided' | 'free' | 'akinator'
  export interface EmbedApi { openText(text: string): void; openGuided(tree: unknown): void; openSparql(sparql: string): void; setMode(mode: StudioMode): void }
  export interface EmbedProps {
    pid: string; version: string; lang: 'fr' | 'en'; modes: readonly StudioMode[]
    sources: { id: string; label: string }[]; defaultSource: string
    prefixes: Record<string, string>; initialFree: string; translates: boolean
    live?: { live: boolean; delay: number }
    translate?: (key: string, params?: Record<string, string | number>) => string | undefined
    library: { editable: boolean } | null
    onApi: (api: EmbedApi | null) => void; onMode?: (from: StudioMode, to: StudioMode) => void; onSource?: (id: string) => void
  }
  export function EmbeddedStudio(p: EmbedProps): import('react').ReactElement
}
declare module 'qgi:krakie' { const posters: Record<string, string>; export default posters }
declare module 'qgi:css' { const css: string; export default css }
declare module 'qgi:icons' { const base64: string; export default base64 }
