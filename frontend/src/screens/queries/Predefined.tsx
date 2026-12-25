import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button, Icon } from '../../kit'
import { useT } from '../../i18n'
import { qapi, type RunResult } from './qapi'
import { Results } from './Results'
import { ObjectScope, type ObjectTrail } from './ObjectPanel'
import { canAutoRun, checkAll, endpointFor, groupQueries, initialValues, toPayload, type PList, type PParam, type PQuery } from './predefined'

/** L74 : requêtes prédéfinies de la configuration d'instance. Rien n'est rendu sans configuration (écran inchangé). */
export function Predefined({ nav, pid, lang, version, admin }: { /** L100 : fiche des objets, lue dans la source nommée */ nav: ObjectTrail; pid: string; lang: string; version?: string; admin: boolean }) {
  const t = useT()
  const [list, setList] = useState<PList | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [qid, setQid] = useState('')
  const [vals, setVals] = useState<Record<string, string>>({})
  const [touched, setTouched] = useState(false)
  const [ep, setEp] = useState<string | null>(null)
  const [res, setRes] = useState<RunResult | null>(null); const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false); const [ranOnce, setRanOnce] = useState(false)
  const [reloading, setReloading] = useState(false)

  useEffect(() => { qapi.predefined(pid, lang).then(setList).catch(() => setList(null)) }, [pid, lang, version, reloadKey])
  const q = useMemo(() => list?.queries.find(x => x.id === qid) ?? null, [list, qid])
  const errors = useMemo(() => (q ? checkAll(q.parameters, vals) : {}), [q, vals])
  const groups = useMemo(() => groupQueries(list?.queries ?? []), [list])

  const exec = async (query: PQuery, values: Record<string, string>) => {
    if (!list) return
    setBusy(true); setErr(null); setRanOnce(true)
    try { setRes(await qapi.runPredefined(pid, query.id, { values: toPayload(query.parameters, values), endpoint: endpointFor(query, ep, list) })) }
    catch (e) { setRes(null); setErr((e as Error).message) } finally { setBusy(false) }
  }
  const choose = (id: string) => {
    setQid(id); setRes(null); setErr(null); setRanOnce(false); setTouched(false)
    const nq = list?.queries.find(x => x.id === id)
    const v = nq ? initialValues(nq.parameters) : {}
    setVals(v)
    if (nq && canAutoRun(nq, v)) void exec(nq, v)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault(); setTouched(true)
    if (q && Object.keys(errors).length === 0) void exec(q, vals)
  }
  const reload = async () => {
    setReloading(true)
    try { await qapi.reloadQueryConfig(); setReloadKey(k => k + 1) }
    catch (e) { setErr((e as Error).message) } finally { setReloading(false) }
  }

  if (!list || !list.configured || list.queries.length === 0) {
    return admin && list?.admin?.warnings ? <Warn n={list.admin.warnings} onReload={() => void reload()} busy={reloading} /> : null
  }
  const usedEp = endpointFor(q, ep, list)
  const many = list.endpoints.length > 1
  return (
    <section className="qpre" data-testid="qp" aria-labelledby="qp-title">
      <div className="qpre-hd">
        <h2 id="qp-title"><Icon name="list-check" /> {t('qp.title')}</h2>
        <span className="grow" />
        {many && (
          <label className="qpre-ep"><span>{t('qp.endpoint')}</span>
            <select data-testid="qp-endpoint" value={usedEp ?? ''} disabled={!!q?.pinned_endpoint} onChange={e => setEp(e.target.value)}
              title={q?.pinned_endpoint ? t('qp.pinned') : undefined}>
              {list.endpoints.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select></label>)}
      </div>
      {admin && list.admin?.warnings ? <Warn n={list.admin.warnings} onReload={() => void reload()} busy={reloading} /> : null}
      <label className="f qpre-pick"><span>{t('qp.pick')}</span>
        <select data-testid="qp-select" value={qid} onChange={e => choose(e.target.value)}>
          <option value="">{t('qp.pick.ph')}</option>
          {groups.map(g => g.group
            ? <optgroup key={g.group} label={g.group}>{g.items.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>
            : g.items.map(x => <option key={x.id} value={x.id}>{x.label}</option>))}
        </select></label>
      {q && <form className="qpre-form" onSubmit={submit} noValidate data-testid="qp-form">
        {q.description && <p className="muted qpre-desc">{q.description}</p>}
        {q.parameters.map(p => <Field key={p.name} p={p} value={vals[p.name] ?? ''} error={touched ? errors[p.name] : undefined}
          onChange={v => setVals(x => ({ ...x, [p.name]: v }))} />)}
        <div className="qpre-run">
          {q.pinned_endpoint && many && <span className="muted tiny"><Icon name="thumbtack" /> {t('qp.pinned')}</span>}
          <span className="grow" />
          <Button variant="primary" type="submit" icon="play" data-testid="qp-run" disabled={busy}>{t('q.run')}</Button>
        </div>
      </form>}
      {q && (ranOnce || busy) && <ObjectScope nav={nav} source={{ config_endpoint: res?.endpoint_id }}><Results res={res} busy={busy} error={err} ranOnce={ranOnce} /></ObjectScope>}
    </section>
  )
}

function Warn({ n, onReload, busy }: { n: number; onReload: () => void; busy: boolean }) {
  const t = useT()
  return (
    <div className="notice warn qpre-warn" role="status" data-testid="qp-warnings"><div>
      <b><Icon name="triangle-exclamation" /> {t('qp.warn', { n })}</b>
      <div className="row"><span className="muted">{t('qp.warn.hint')}</span>
        <Button size="sm" icon="rotate" disabled={busy} data-testid="qp-reload" onClick={onReload}>{t('qp.reload')}</Button></div>
    </div></div>
  )
}

function Field({ p, value, error, onChange }: { p: PParam; value: string; error?: string; onChange: (v: string) => void }) {
  const t = useT()
  const id = 'qp-' + p.name
  const c = p.constraints ?? {}
  const describe = [p.description ? id + '-d' : '', error ? id + '-e' : ''].filter(Boolean).join(' ') || undefined
  const common = { id, 'aria-invalid': !!error || undefined, 'aria-describedby': describe, 'data-testid': 'qp-param-' + p.name, required: p.required }
  let input
  if (p.type === 'choice' || (p.type === 'vocabulary_value' && (c.choices?.length ?? 0) > 0)) {
    input = <select {...common} value={value} onChange={e => onChange(e.target.value)}>
      {(!p.required || value === '') && <option value="">{t('qp.none')}</option>}
      {(c.choices ?? []).map(ch => <option key={String(ch.value)} value={String(ch.value)}>{ch.label}</option>)}
    </select>
  } else if (p.type === 'number') {
    input = <input {...common} type="number" inputMode="decimal" value={value} min={c.min as number | undefined} max={c.max as number | undefined}
      step={c.integer ? 1 : 'any'} onChange={e => onChange(e.target.value)} />
  } else if (p.type === 'date') {
    const dt = p.datatype?.endsWith('#dateTime')
    input = <input {...common} type="date" value={dt ? value.slice(0, 10) : value} min={c.min ? String(c.min).slice(0, 10) : undefined}
      max={c.max ? String(c.max).slice(0, 10) : undefined} onChange={e => onChange(e.target.value)} />
  } else {
    input = <input {...common} type="text" value={value} maxLength={Math.min(c.max_length ?? 200, 200)} autoComplete="off" onChange={e => onChange(e.target.value)} />
  }
  return (
    <div className={'f qpre-f' + (error ? ' bad' : '')}>
      <label htmlFor={id}>{p.label}{p.required && <span aria-hidden="true"> *</span>}</label>
      {input}
      {p.description && <small id={id + '-d'} className="muted">{p.description}</small>}
      {error && <small id={id + '-e'} className="qpre-err" role="alert">{t('qp.err.' + error, { min: String(c.min ?? c.min_length ?? ''), max: String(c.max ?? c.max_length ?? '') })}</small>}
    </div>
  )
}
