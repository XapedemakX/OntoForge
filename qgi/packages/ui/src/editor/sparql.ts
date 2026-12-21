/**
 * Éditeur SPARQL libre : CodeMirror 6 (coloration par le mode SPARQL de @codemirror/legacy-modes, autocomplétion à partir des
 * propositions du cœur `sparqlHints`). Compatible Shadow DOM (feuilles de CodeMirror adoptées par la racine d'ombre, aucune
 * dans le document) et CSP stricte (pas d'eval, pas d'attribut `style` posé par le HTML : CodeMirror passe par le CSSOM).
 * Tabulation : non capturée (Tab sort de l'éditeur, comme une zone de texte) ; Ctrl+Entrée exécute.
 */
import { EditorState, Compartment } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { autocompletion, completionKeymap, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { sparql } from '@codemirror/legacy-modes/mode/sparql'
import { tags as t } from '@lezer/highlight'
import type { SparqlHint } from '@qgi/core'
import type { MountSparqlEditor } from './types.js'

export const EDITOR_KIND: 'codemirror' | 'textarea' = 'codemirror'

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: 'var(--qgi-accent)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: 'var(--qgi-ok)' },
  { tag: [t.number, t.bool, t.atom], color: 'var(--qgi-warn)' },
  { tag: t.comment, color: 'var(--qgi-muted)', fontStyle: 'italic' },
  { tag: [t.variableName, t.propertyName, t.typeName, t.className], color: 'var(--qgi-focus)' },
  { tag: [t.meta, t.labelName, t.definition(t.variableName)], color: 'var(--qgi-danger)' },
])

const theme = EditorView.theme({
  '&': { color: 'var(--qgi-ink)', backgroundColor: 'var(--qgi-surface)', border: '1px solid var(--qgi-border-strong)', borderRadius: 'calc(var(--qgi-radius) - 2px)', minHeight: '12rem', fontSize: 'var(--qgi-cfs, .85rem)' },
  '&.cm-focused': { outline: '3px solid var(--qgi-focus)', outlineOffset: '1px' },
  '.cm-scroller': { fontFamily: 'var(--qgi-font-mono)', minHeight: '12rem', maxHeight: '60vh' },
  '.cm-content': { caretColor: 'var(--qgi-ink)', padding: '8px 0' },
  '.cm-gutters': { backgroundColor: 'var(--qgi-surface-2)', color: 'var(--qgi-muted)', border: 'none' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--qgi-ink)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--qgi-accent-soft)' },
  '.cm-placeholder': { color: 'var(--qgi-muted)' },
  '.cm-tooltip': { backgroundColor: 'var(--qgi-bg)', color: 'var(--qgi-ink)', border: '1px solid var(--qgi-border)', borderRadius: 'var(--qgi-radius)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--qgi-font-mono)', maxHeight: '16rem' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { display: 'flex', alignItems: 'center', minHeight: 'var(--qgi-target)', padding: '0 8px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--qgi-accent)', color: 'var(--qgi-accent-ink)' },
  '.cm-completionDetail': { color: 'inherit', opacity: '.8', marginLeft: '1em', fontStyle: 'normal', fontFamily: 'var(--qgi-font)' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700' },
})

const WORD = /[\w:<#/.-]*/

/** Chrome, quand la frappe remplace une sélection colorée, recopie le style du texte effacé dans un `<span style>` (refusé par
 * une CSP sans 'unsafe-inline', d'où une violation) : ce cas est appliqué par CodeMirror lui-même, sans édition native. */
const typedOverSelection = EditorView.domEventHandlers({
  beforeinput(e, view) {
    if (e.inputType !== 'insertText' || !e.data || view.composing) return false
    // plages visées par le navigateur (la sélection du DOM peut précéder celle de CodeMirror, au focus par exemple)
    let target: { from: number; to: number }[] = []
    try {
      target = (e.getTargetRanges?.() ?? []).filter((r) => !r.collapsed)
        .map((r) => ({ from: view.posAtDOM(r.startContainer, r.startOffset), to: view.posAtDOM(r.endContainer, r.endOffset) }))
        .map((r) => (r.from <= r.to ? r : { from: r.to, to: r.from }))
    } catch {
      target = []
    }
    // repli : sélection du DOM lue directement (Shadow DOM : root.getSelection de Chrome) quand ni getTargetRanges ni l'état de
    // CodeMirror (pas encore synchronisé après une sélection posée par script) ne la donnent
    if (!target.length && view.state.selection.ranges.every((r) => r.empty)) {
      try {
        const root = view.root as Document & { getSelection?: () => Selection | null }
        const sel = root.getSelection?.() ?? document.getSelection()
        if (sel && !sel.isCollapsed && sel.anchorNode && sel.focusNode && view.contentDOM.contains(sel.anchorNode) && view.contentDOM.contains(sel.focusNode)) {
          const a = view.posAtDOM(sel.anchorNode, sel.anchorOffset)
          const b = view.posAtDOM(sel.focusNode, sel.focusOffset)
          if (a !== b) target = [{ from: Math.min(a, b), to: Math.max(a, b) }]
        }
      } catch {
        target = []
      }
    }
    const data = e.data
    if (target.length) {
      e.preventDefault()
      view.dispatch({ changes: target.map((r) => ({ ...r, insert: data })), selection: { anchor: target[0].from + data.length }, scrollIntoView: true, userEvent: 'input.type' })
      return true
    }
    if (view.state.selection.ranges.every((r) => r.empty)) return false
    e.preventDefault()
    view.dispatch(view.state.update(view.state.replaceSelection(data), { scrollIntoView: true, userEvent: 'input.type' }))
    return true
  },
})

export const mountSparqlEditor: MountSparqlEditor | null = (parent, o) => {
  let hints: SparqlHint[] = o.hints
  const source = (ctx: CompletionContext): CompletionResult | null => {
    if (!hints.length) return null
    const w = ctx.matchBefore(WORD)
    if (!w || (w.from === w.to && !ctx.explicit)) return null
    return { from: w.from, options: hints.map((h) => ({ label: h.label, type: h.type, detail: h.detail })), validFor: /^[\w:<#/.-]*$/ }
  }
  const attrs = new Compartment()
  const contentAttrs = (): Record<string, string> => {
    const a: Record<string, string> = { 'aria-label': o.label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }
    if (o.describedBy) a['aria-describedby'] = o.describedBy
    if (o.testId) a['data-testid'] = o.testId
    return a
  }
  const run = keymap.of([{ key: 'Mod-Enter', preventDefault: true, run: () => { o.onRun?.(); return true } }])
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: o.value.slice(0, o.maxLength),
      extensions: [
        run, typedOverSelection, lineNumbers(), history(), keymap.of([...completionKeymap, ...defaultKeymap, ...historyKeymap]),
        autocompletion({ override: [source], activateOnTyping: true, icons: true }), StreamLanguage.define(sparql), syntaxHighlighting(highlight),
        theme, EditorView.lineWrapping, placeholder('SELECT …'), attrs.of(EditorView.contentAttributes.of(contentAttrs())),
        EditorState.changeFilter.of((tr) => tr.newDoc.length <= o.maxLength),
        EditorView.updateListener.of((u) => { if (u.docChanged) o.onChange?.(u.state.doc.toString()) }),
      ],
    }),
  })
  return {
    setValue(v) {
      const cur = view.state.doc.toString()
      if (cur !== v) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v.slice(0, o.maxLength) } })
    },
    setHints(h) { hints = h },
    focus() { view.focus() },
    destroy() { view.destroy() },
  }
}
