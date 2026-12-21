// Zone d'édition du SPARQL libre : CodeMirror 6 (editor/sparql.ts) chargé par import dynamique au premier affichage (bundle
// unique : module inliné, initialisé à ce moment ; build découpé : fichier séparé), zone de texte dans le bundle léger
// (editor/lite.ts), pendant le chargement, ou si l'éditeur ne peut pas être monté. Les rappels passent par des références.
import { useEffect, useRef, useState } from 'react'
import type { SparqlHint } from '@qgi/core'
import type { MountSparqlEditor, SparqlEditorHandle } from '../editor/types.js'

let loaded: Promise<MountSparqlEditor | null> | null = null
const loadEditor = (): Promise<MountSparqlEditor | null> =>
  (loaded ??= import('../editor/sparql.js').then((m) => m.mountSparqlEditor, () => null))

export function SparqlEditor({ id, value, onChange, onRun, hints, label, describedBy, maxLength }: {
  id: string; value: string; onChange: (v: string) => void; onRun: () => void; hints: SparqlHint[]; label: string; describedBy: string; maxLength: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const handle = useRef<SparqlEditorHandle | null>(null)
  const cb = useRef({ onChange, onRun })
  cb.current = { onChange, onRun }
  const latest = useRef({ value, hints })
  latest.current = { value, hints }
  const [mount, setMount] = useState<MountSparqlEditor | null | 'loading'>('loading')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    void loadEditor().then((m) => { if (live) setMount(() => m) }) // une fonction passée seule serait prise pour une mise à jour
    return () => { live = false }
  }, [])
  useEffect(() => {
    if (typeof mount !== 'function' || !host.current) return
    const hadFocus = host.current.getRootNode() instanceof ShadowRoot && (host.current.getRootNode() as ShadowRoot).activeElement?.id === id
    try {
      handle.current = mount(host.current, {
        value: latest.current.value, hints: latest.current.hints, label, describedBy, maxLength, testId: 'qgi-free-input',
        onChange: (v) => cb.current.onChange(v), onRun: () => cb.current.onRun(),
      })
      if (hadFocus) handle.current.focus()
    } catch {
      setFailed(true)
    }
    return () => { handle.current?.destroy(); handle.current = null }
  }, [mount]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { handle.current?.setValue(value) }, [value])
  useEffect(() => { handle.current?.setHints(hints) }, [hints])
  if (typeof mount !== 'function' || failed) {
    return <textarea id={id} className="qgi-code qgi-editor" value={value} rows={12} spellCheck={false} maxLength={maxLength} aria-describedby={describedBy}
      data-testid="qgi-free-input" data-editor={mount === 'loading' ? 'loading' : 'textarea'} onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun() } }} />
  }
  return <div ref={host} id={id} className="qgi-cm" data-editor="codemirror" />
}
