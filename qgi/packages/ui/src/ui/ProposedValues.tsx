// L84 : valeurs proposées par l'adaptateur `VocabularyProvider.values` (facultatif) sous un critère de la recherche guidée :
// demandées après une pause de frappe, annulées à la frappe suivante, affichées en puces (texte seulement, 20 au plus).
import { useEffect, useState } from 'react'
import { safeText } from '../results.js'
import { readValues, type Proposed } from '../values.js'
import { useQgi } from './context.js'

export function ProposedValues({ classIri, propertyIri, q, onPick }: { classIri: string; propertyIri: string; q: string; onPick: (value: string) => void }) {
  const { t, provider } = useQgi()
  const [vals, setVals] = useState<{ values: Proposed[]; truncated: boolean } | null>(null)
  const can = !!provider?.values
  useEffect(() => {
    if (!can) return
    const c = new AbortController()
    const h = window.setTimeout(() => {
      Promise.resolve().then(() => provider!.values!({ classIri, propertyIri, q: q.slice(0, 200), signal: c.signal }))
        .then((r) => { if (!c.signal.aborted) setVals(readValues(r)) })
        .catch(() => { if (!c.signal.aborted) setVals(null) })
    }, 250)
    return () => { window.clearTimeout(h); c.abort() }
  }, [can, classIri, propertyIri, q]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!can || !vals || !vals.values.length) return null
  const shown = vals.values.filter((v) => v.value !== q)
  if (!shown.length) return null
  return (
    <span className="qgi-proposed" role="group" aria-label={t('qgi.values.title')} data-testid="qgi-values">
      <span className="qgi-muted qgi-small">{t('qgi.values.title')}</span>
      {shown.map((v) => (
        <button type="button" key={v.value} className="qgi-chip" title={v.isIri ? safeText(v.value, 300) : undefined} onClick={() => onPick(v.value)}>{v.label}</button>
      ))}
      {vals.truncated && <span className="qgi-muted qgi-small">{t('qgi.values.more')}</span>}
    </span>
  )
}
