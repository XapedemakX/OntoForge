// Matrice des sources (L58, phase 3 « Source-to-Concept mapping ») : pour chaque concept, système source, identifiant pivot,
// responsable de la donnée et classification ; colonnes vides signalées ; règles sans source vérifiable en « Data Gap ».
// Données : GET …/data-sources/matrix ; écriture : POST / PUT / DELETE …/data-sources (scribe).
import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import { errText } from './common'
import type { Act } from './Board'
import { wapi, type Session } from './wapi'

interface Line { id: string; concept: string; term_id?: string | null; system: string; pivot_id: string; owner: string; classification?: string | null; gaps: string[] }
interface Matrix {
  rows: { term_id: string; concept: string; sources: Line[]; covered: boolean; missing_pivot: boolean }[]
  unlinked: Line[]; data_gaps: { id: string; rule_id: string; text: string }[]
  classification_levels: { id: string; label: string }[]; counts: { concepts: number; covered: number; data_gaps: number }
}
const COLS = ['system', 'pivot_id', 'owner'] as const

export function SourceMatrix({ pid, session, rev, scribe, act, aside }: { pid: string; session: Session; rev: number; scribe: boolean; act: Act; aside?: React.ReactNode }) {
  const { t } = useI18n()
  const [m, setM] = useState<Matrix | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    try { setM(await wapi.sourceMatrix(pid) as unknown as Matrix); setErr(null) } catch (e) { setErr(errText(e)) }
  }, [pid])
  useEffect(() => { void load() }, [load, rev])
  if (!m) return <div className="ws-work-board"><div className="card muted" style={{ padding: 16 }} role="status">{err ?? t('common.loading')}</div></div>
  const level = (id?: string | null) => { const l = m.classification_levels.find(x => x.id === id); return l ? (l.label || t('rc.level.' + l.id)) : '' }
  const save = (l: Line, k: string, v: string | null) => { if ((l as unknown as Record<string, unknown>)[k] !== v) void act(() => wapi.update(pid, 'data-sources', l.id, { [k]: v })) }
  const add = (concept: string, termId: string | null) => act(() => wapi.create(pid, 'data-sources', { concept, term_id: termId, origin: { session_id: session.id } }))
  const cells = (l: Line) => [
      ...COLS.map(k => <td key={k} className={l.gaps.includes(k) ? 'gap' : ''}><Cell value={l[k]} label={t('sm.col.' + k)} disabled={!scribe} onSave={v => save(l, k, v)} testid={'sm-' + k} /></td>),
      <td key="c" className={l.gaps.includes('classification') ? 'gap' : ''}>
        <select value={l.classification ?? ''} disabled={!scribe} aria-label={t('sm.col.classification')} onChange={e => save(l, 'classification', e.target.value || null)} data-testid="sm-class">
          <option value="">{t('ws.choose')}</option>{m.classification_levels.map(x => <option key={x.id} value={x.id}>{x.label || t('rc.level.' + x.id)}</option>)}</select>
        <span className="sr">{level(l.classification)}</span></td>,
      <td key="x"><button type="button" className="btn ghost sm iconly" disabled={!scribe} aria-label={t('sm.delete')} title={t('sm.delete')} onClick={() => void act(() => wapi.remove(pid, 'data-sources', l.id))}><Icon name="trash" /></button></td>,
  ]
  return (
    <div className="ws-work-board">
      <section className="card sm-card" aria-labelledby="sm-h" data-testid="sm-view">
        <div className="wb-tools"><h2 id="sm-h">{t('sm.title')}</h2><span className="muted" style={{ fontSize: 12 }}>{t('sm.sub')}</span><span className="grow" />
          <span className="muted" style={{ fontSize: 12 }}>{t('sm.counts', { c: m.counts.covered, n: m.counts.concepts })}</span></div>
        <div className="sm-scroll">
          <table className="sm-table">
            <thead><tr><th>{t('sm.col.concept')}</th>{COLS.map(k => <th key={k}>{t('sm.col.' + k)}</th>)}<th>{t('sm.col.classification')}</th><th><span className="sr">{t('sm.actions')}</span></th></tr></thead>
            {m.rows.map(r => (
              <tbody key={r.term_id} className={r.covered ? 'ok' : 'todo'} data-testid="sm-row">
                {(r.sources.length ? r.sources : [null]).map((l, i) => l ? (
                  <tr key={l.id} data-testid="sm-line">{i === 0 && <th rowSpan={r.sources.length + 1} scope="rowgroup" className="concept"><b>{r.concept}</b>
                    {r.covered ? <small className="ok"><Icon name="circle-check" />{t('sm.covered')}</small> : <small className="todo"><Icon name="circle-half-stroke" />{t('sm.todo')}</small>}
                    {r.missing_pivot && <small className="todo">{t('sm.noPivot')}</small>}</th>}
                    {cells(l)}</tr>
                ) : (
                  <tr key="none"><th rowSpan={2} scope="rowgroup" className="concept"><b>{r.concept}</b><small className="todo"><Icon name="circle-half-stroke" />{t('sm.noSource')}</small></th>
                    <td colSpan={5} className="muted sm-none">{t('sm.noSourceHint')}</td></tr>))}
                <tr className="sm-addrow"><td colSpan={5}><button type="button" className="btn sm ghost" disabled={!scribe} onClick={() => void add(r.concept, r.term_id)} data-testid="sm-add"><Icon name="plus" />{t('sm.addSource')}</button></td></tr>
              </tbody>))}
            {m.unlinked.length > 0 && <tbody><tr><th colSpan={6} className="sm-sub">{t('sm.unlinked')}</th></tr>{m.unlinked.map(l => <tr key={l.id} data-testid="sm-line"><th className="concept"><b>{l.concept}</b></th>{cells(l)}</tr>)}</tbody>}
          </table>
          {!m.rows.length && <p className="muted sm-empty">{t('sm.empty')}</p>}
        </div>
      </section>
      <div className="ws-col wb-side">
        <section className="card" aria-labelledby="sm-g-h" data-testid="sm-gaps">
          <div className="hd"><h2 id="sm-g-h">{t('rc.gap')}</h2><span className={'ws-count' + (m.data_gaps.length ? ' hot' : '')}>{m.data_gaps.length}</span></div>
          <div className="bd"><p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>{t('sm.gapHelp')}</p>
            <ul className="sm-gaplist">{m.data_gaps.map(g => <li key={g.id}><b>{g.rule_id}</b> {g.text}</li>)}{!m.data_gaps.length && <li className="muted">{t('sm.noGap')}</li>}</ul></div>
        </section>
        {aside}
      </div>
    </div>
  )
}

function Cell({ value, label, disabled, onSave, testid }: { value: string; label: string; disabled: boolean; onSave: (v: string) => void; testid: string }) {
  const [v, setV] = useState(value), [base, setBase] = useState(value)
  if (value !== base) { setBase(value); setV(value) }
  return <input type="text" value={v} aria-label={label} disabled={disabled} maxLength={200} onChange={e => setV(e.target.value)}
    onBlur={() => { if (v.trim() !== value) onSave(v.trim()) }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} data-testid={testid} />
}
