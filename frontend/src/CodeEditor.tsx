import { useEffect, useRef } from 'react'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightSpecialChars } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { setDiagnostics, lintGutter } from '@codemirror/lint'
import { json } from '@codemirror/lang-json'
import { cypher } from '@codemirror/legacy-modes/mode/cypher'
import { sparql } from '@codemirror/legacy-modes/mode/sparql'
import { turtle } from '@codemirror/legacy-modes/mode/turtle'
import { javascript } from '@codemirror/legacy-modes/mode/javascript'
import { yaml } from '@codemirror/legacy-modes/mode/yaml'
import { python } from '@codemirror/legacy-modes/mode/python'
import { tags as t } from '@lezer/highlight'
import { autocompletion, completionKeymap, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import type { SparqlOption } from './lib/sparqlComplete'
// ---------- CodeMirror ----------
const hl = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: 'var(--accent)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: 'var(--auto)' },
  { tag: [t.number, t.bool, t.atom], color: 'var(--review)' },
  { tag: [t.comment], color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [t.variableName, t.propertyName, t.typeName, t.className], color: 'var(--info)' },
  { tag: [t.meta, t.labelName, t.definition(t.variableName)], color: 'var(--lost)' },
])
const baseTheme = EditorView.theme({
  '&': { color: 'var(--ink)', backgroundColor: 'var(--code-bg)', height: '100%' },
  '.cm-gutters': { backgroundColor: 'var(--panel2)', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'transparent' }, '.cm-activeLineGutter': { backgroundColor: 'var(--accent-soft)' },
  '.cm-cursor': { borderLeftColor: 'var(--ink)' }, '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--accent-soft) !important' },
  '.cm-content': { caretColor: 'var(--ink)' },
})
// L93 (SEC-L90-05) : caractères invisibles, de contrôle et bidirectionnels rendus visibles (pastille) dans tous les éditeurs ;
// en plus de la liste par défaut de CodeMirror : marques bidi restantes et espaces Unicode autres que l'espace et les insécables.
export const SPECIAL_CHARS = /[\u202a-\u202c\u2068\u2000-\u200a\u205f\u3000\u180e\u2060-\u2064\u2800\u3164\uffa0\u115f\u1160\u17b4\u17b5]/   // L94 (SEC-L93-02) : blancs Lo / So
export function langFor(name: string): Extension[] {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'json') return [json()]
  if (ext === 'cypher' || ext === 'cql') return [StreamLanguage.define(cypher)]
  if (ext === 'rq' || ext === 'sparql') return [StreamLanguage.define(sparql)]
  if (ext === 'ttl' || ext === 'turtle') return [StreamLanguage.define(turtle)]
  if (ext === 'js' || ext === 'ts' || ext === 'cs') return [StreamLanguage.define(javascript)]
  if (ext === 'yaml' || ext === 'yml') return [StreamLanguage.define(yaml)]
  if (ext === 'py') return [StreamLanguage.define(python)]   // L90 : code des fournisseurs LLM par code
  return []
}

export function CodeEditor({ value, onChange, filename = '', readOnly = false, errors, minHeight, completions }: {
  value: string; onChange?: (v: string) => void; filename?: string; readOnly?: boolean
  errors?: { line: number; message: string }[]; minHeight?: number
  /** L67 : propositions d'autocomplétion (éditeur SPARQL libre) ; lues à chaque frappe, l'éditeur n'est pas recréé. */
  completions?: SparqlOption[]
}) {
  const host = useRef<HTMLDivElement>(null)
  const comp = useRef(completions); comp.current = completions
  const source = (ctx: CompletionContext): CompletionResult | null => {
    const list = comp.current; if (!list?.length) return null
    const w = ctx.matchBefore(/[\w:<#\/.-]*/)
    if (!w || (w.from === w.to && !ctx.explicit)) return null
    return { from: w.from, options: list.map(o => ({ label: o.label, type: o.type, detail: o.detail })), validFor: /^[\w:<#\/.-]*$/ }
  }
  const view = useRef<EditorView | null>(null)
  const cb = useRef(onChange); cb.current = onChange
  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [lineNumbers(), highlightSpecialChars({ addSpecialChars: SPECIAL_CHARS }), history(), keymap.of([...(completions ? completionKeymap : []), ...defaultKeymap, ...historyKeymap]), ...(completions && !readOnly ? [autocompletion({ override: [source], activateOnTyping: true })] : []), highlightActiveLine(), lintGutter(),
          syntaxHighlighting(hl), baseTheme, EditorView.lineWrapping, ...langFor(filename),
          EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly),
          EditorView.updateListener.of(u => { if (u.docChanged) cb.current?.(u.state.doc.toString()) })],
      }),
    })
    view.current = v
    return () => v.destroy()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filename, readOnly])
  useEffect(() => {
    const v = view.current; if (!v) return
    if (v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])
  useEffect(() => {
    const v = view.current; if (!v) return
    const doc = v.state.doc
    v.dispatch(setDiagnostics(v.state, (errors ?? []).filter(e => e.line >= 1 && e.line <= doc.lines).map(e => {
      const l = doc.line(e.line); return { from: l.from, to: Math.max(l.to, l.from + 1 > doc.length ? l.from : l.from + 1), severity: 'error' as const, message: e.message }
    })))
  }, [errors, value])
  return <div ref={host} style={{ minHeight, display: 'flex', flex: 1, minWidth: 0 }} className="cmhost" />
}
