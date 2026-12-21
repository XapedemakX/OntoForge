// SPARQL libre : éditeur CodeMirror 6 (coloration, autocomplétion à partir de `sparqlHints` du cœur) ou zone de texte dans le
// bundle léger ; exécution en lecture seule (contrôle `queryForm` du cœur avant tout appel) ; sorties de l'hôte (L84).
import { useEffect, useMemo, useState } from 'react'
import { defaultFreeSparql, sparqlHints } from '@qgi/core'
import { detail } from '../events.js'
import { useQgi } from './context.js'
import { HostOutputs } from './HostOutputs.js'
import { Icon } from './icons.js'
import { Results } from './Results.js'
import { SparqlEditor } from './SparqlEditor.js'
import { useRun } from './useRun.js'

export const MAX_FREE_SPARQL = 100000

export function FreeMode({ sparql, setSparql }: { sparql: string | null; setSparql: (s: string) => void }) {
  const { t, vocab, labelsLang, emit, uid } = useQgi()
  const runner = useRun()
  const text = sparql ?? defaultFreeSparql(vocab)
  const hints = useMemo(() => sparqlHints(vocab, { lang: labelsLang }), [vocab, labelsLang])
  const [dirty, setDirty] = useState(0)
  const [debounced, setDebounced] = useState(text)
  useEffect(() => {
    const h = window.setTimeout(() => { emit('qgi-query-change', detail.queryChange({ mode: 'free', sparql: text })); setDebounced(text) }, 300)
    return () => window.clearTimeout(h)
  }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  const id = `${uid}-free`
  const run = () => { if (text.trim()) void runner.run(text, false) }
  return (
    <div className="qgi-free" data-testid="qgi-free">
      <label htmlFor={id} className="qgi-lead">{t('qgi.free.label')}</label>
      <p id={id + '-h'} className="qgi-muted qgi-small">{t('qgi.free.help')}</p>
      <SparqlEditor id={id} value={text} hints={hints} label={t('qgi.free.label')} describedBy={id + '-h'} maxLength={MAX_FREE_SPARQL}
        onChange={(v) => { setSparql(v); setDirty((x) => x + 1) }} onRun={run} />
      <div className="qgi-actions">
        <button type="button" className="qgi-btn qgi-primary" disabled={!text.trim() || runner.busy} onClick={run} data-testid="qgi-free-run"><Icon name="play" /><span>{t('qgi.run')}</span></button>
        <button type="button" className="qgi-btn qgi-ghost" onClick={() => { setSparql(defaultFreeSparql(vocab)); setDirty((x) => x + 1) }}><Icon name="refresh" /><span>{t('qgi.free.reset')}</span></button>
      </div>
      <HostOutputs tree={null} sparql={debounced.trim() ? debounced : null} />
      <Results state={runner} />
    </div>
  )
}
