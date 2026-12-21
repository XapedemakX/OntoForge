/**
 * Requêtes prédéfinies (config.predefined_queries) : liste groupée, formulaire de paramètres décrit par le cœur
 * (`PredefinedRegistry.form`), liaison typée et exécution par `id` (`PredefinedRegistry.run`) : jamais de concaténation du texte saisi.
 */
import { useMemo, useState } from 'react'
import type { FormField } from '@qgi/core'
import { useQgi } from './context.js'
import { Icon } from './icons.js'
import { Results } from './Results.js'
import { useRun } from './useRun.js'

export function Predefined() {
  const { t, predefined, uiLang, runner, endpointId, uid } = useQgi()
  const run = useRun()
  const [id, setId] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const list = useMemo(() => predefined?.list({ lang: uiLang }) ?? [], [predefined, uiLang])
  const groups = useMemo(() => {
    const m = new Map<string, typeof list>()
    for (const q of list) { const g = q.group ?? ''; m.set(g, [...(m.get(g) ?? []), q]) }
    return [...m]
  }, [list])
  const form = useMemo(() => (predefined && id ? predefined.form(id, uiLang) : null), [predefined, id, uiLang])
  if (!predefined || !list.length) return null

  const exec = (qid: string, vals: Record<string, string>, fields: FormField[]) => {
    const typed: Record<string, unknown> = {}
    for (const f of fields) {
      const v = vals[f.name]
      if (v === undefined || v === '') continue
      typed[f.name] = f.input === 'number' ? Number(v) : f.type === 'choice' && typeof f.options?.[0]?.value === 'number' ? Number(v) : v
    }
    void run.run(null, false, (signal, limit, timeoutMs) => predefined.run(qid, typed, runner.asExecutor(endpointId), { limit, timeoutMs, signal }))
  }
  const choose = (qid: string) => {
    setId(qid)
    const f = predefined.form(qid, uiLang)
    const init: Record<string, string> = {}
    for (const x of f.fields) if (x.default !== null && x.default !== undefined) init[x.name] = String(x.default)
    setValues(init)
    run.reset()
    const s = list.find((q) => q.id === qid)
    if (s?.auto_run && s.ready) exec(qid, init, f.fields)
  }
  const listId = `${uid}-pq`
  return (
    <details className="qgi-fold qgi-predefined" data-testid="qgi-predefined">
      <summary><Icon name="chevronRight" /><Icon name="list" /><span>{t('qgi.pq.title')}</span><span className="qgi-muted qgi-small">{t('qgi.pq.count', { n: list.length })}</span></summary>
      <div className="qgi-fold-body">
        <div className="qgi-pq-list" role="list" aria-labelledby={listId}>
          <span id={listId} className="qgi-sr">{t('qgi.pq.title')}</span>
          {groups.map(([g, qs]) => (
            <div key={g} role="listitem" className="qgi-pq-group">
              {g && <h4>{g}</h4>}
              <div className="qgi-chips">{qs.map((q) => (
                <button type="button" key={q.id} className="qgi-chip" aria-pressed={id === q.id} title={q.description ?? undefined} onClick={() => choose(q.id)} data-testid="qgi-pq">{q.label}</button>
              ))}</div>
            </div>
          ))}
        </div>
        {form && (
          <form className="qgi-pq-form" onSubmit={(e) => { e.preventDefault(); exec(form.id, values, form.fields) }} data-testid="qgi-pq-form">
            <p className="qgi-lead">{form.label}</p>
            {form.description && <p className="qgi-muted">{form.description}</p>}
            {form.fields.map((f) => <Field key={f.name} f={f} value={values[f.name] ?? ''} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} />)}
            <button type="submit" className="qgi-btn qgi-primary" disabled={run.busy} data-testid="qgi-pq-run"><Icon name="play" /><span>{t('qgi.pq.run', { name: form.label })}</span></button>
          </form>
        )}
        {id && <Results state={run} />}
      </div>
    </details>
  )
}

function Field({ f, value, onChange }: { f: FormField; value: string; onChange: (v: string) => void }) {
  const { uid } = useQgi()
  const id = `${uid}-pq-${f.name}`
  const common = { id, required: f.required, value, 'aria-describedby': f.description ? id + '-d' : undefined }
  let input
  if ((f.input === 'select' || f.input === 'vocabulary') && f.options && f.options.length) {
    input = <select {...common} onChange={(e) => onChange(e.target.value)}><option value="">…</option>{f.options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}</select>
  } else if (f.input === 'number') {
    input = <input type="number" {...common} min={f.min as number | undefined} max={f.max as number | undefined} step={f.step ?? 'any'} onChange={(e) => onChange(e.target.value)} />
  } else if (f.input === 'date' || f.input === 'datetime') {
    // xsd:dateTime accepte aussi une date seule côté cœur ; datetime-local omettrait les secondes (refusées par la liaison)
    input = <input type="date" {...common} min={(f.min as string | undefined)?.slice(0, 10)} max={(f.max as string | undefined)?.slice(0, 10)} onChange={(e) => onChange(e.target.value)} />
  } else {
    input = <input type="text" {...common} minLength={f.minLength} maxLength={f.maxLength ?? 200} onChange={(e) => onChange(e.target.value)} />
  }
  return (
    <div className="qgi-field">
      <label htmlFor={id}>{f.label}{f.required ? ' *' : ''}</label>
      {input}
      {f.description && <span id={id + '-d'} className="qgi-muted qgi-small">{f.description}</span>}
    </div>
  )
}
