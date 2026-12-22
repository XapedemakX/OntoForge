/** Bundle léger : remplace l'éditeur CodeMirror d'OntoForge (frontend/src/CodeEditor.tsx) par une zone de texte. */
export function CodeEditor({ value, onChange, filename = '', readOnly = false }: { value: string; onChange?: (v: string) => void; filename?: string; readOnly?: boolean }) {
  return readOnly
    ? <pre className="qgi-plain mono" tabIndex={0}>{value}</pre>
    : <textarea className="qgi-plain" aria-label={filename} spellCheck={false} value={value} onChange={(e) => onChange?.(e.target.value)} />
}
