// Cycle de vie d'un terme promu (L60, D-L60-01, journal/L60/contrat.md §1) : états ordonnés et transitions nommées, visibles
// seulement quand la séance a l'option « Cycle de vie des concepts ». Un terme promu en classe sans cycle de vie porte le
// signal « entité fantôme » du framework. Réordonner : boutons haut et bas (clavier et doigt).
import { useState } from 'react'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import { useAsk } from './common'
import { isPhantom, lifecycleBody, lifecycleForEdit, lifecycleProblem, moveItem, type Lifecycle } from './logic'
import { wapi, type Session, type Term } from './wapi'

type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>

/** Pastille « entité fantôme » (liste du glossaire). */
export function PhantomChip() {
  const { t } = useI18n()
  return <span className="ws-phantom" title={t('lc.phantomHelp')} data-testid="ws-phantom"><Icon name="ghost" />{t('lc.phantom')}</span>
}

export function LifecyclePanel({ pid, session, x, scribe, act }: { pid: string; session: Session; x: Term; scribe: boolean; act: Act }) {
  const { t } = useI18n()
  const [askNode, ask] = useAsk()
  const [ed, setEd] = useState<Lifecycle | null>(null)
  const lc = x.lifecycle ?? null
  const phantom = isPhantom(x)
  const start = () => setEd(lc ? lifecycleForEdit(lc) : { states: [{ label: '' }, { label: '' }], transitions: [] })
  const problem = ed ? lifecycleProblem(ed) : null
  const save = async () => { if (!ed || problem) return; if (await act(() => wapi.setLifecycle(pid, x.id, lifecycleBody(ed, session.id)), t('lc.saved'))) setEd(null) }
  const setState = (i: number, label: string) => setEd(e => {
    if (!e) return e
    const old = e.states[i].label
    // une transition qui désignait l'ancien libellé suit le renommage
    return { states: e.states.map((s, j) => (j === i ? { ...s, label } : s)), transitions: e.transitions.map(tr => ({ ...tr, source: tr.source === old ? label : tr.source, target: tr.target === old ? label : tr.target })) }
  })
  const labels = ed ? ed.states.map(s => s.label.trim()).filter(Boolean) : []
  return (
    <section className="card ws-lc" aria-labelledby="ws-lc-h" data-testid="ws-lifecycle">
      {askNode}
      <div className="hd"><h2 id="ws-lc-h"><Icon name="arrows-spin" />{t('lc.title')}</h2><span className="grow" />
        {!ed && lc && <button type="button" className="btn sm" disabled={!scribe} onClick={start} data-testid="lc-edit"><Icon name="pen" />{t('lc.edit')}</button>}</div>
      <div className="bd">
        {!ed && phantom && <div className="ws-lc-phantom" role="note" data-testid="lc-phantom">
          <Icon name="ghost" /><div className="grow"><b>{t('lc.phantom')}</b><span>{t('lc.phantomBody')}</span></div>
          <button type="button" className="btn sm primary" disabled={!scribe} onClick={start} data-testid="lc-start"><Icon name="plus" />{t('lc.start')}</button></div>}
        {!ed && !lc && !phantom && <p className="muted">{t('lc.none')} <button type="button" className="btn sm" disabled={!scribe} onClick={start} data-testid="lc-start"><Icon name="plus" />{t('lc.start')}</button></p>}
        {!ed && lc && <>
          <ol className="ws-lc-states" aria-label={t('lc.states')} data-testid="lc-states">{lc.states.map((s, i) => <li key={s.id ?? i}><span className="n">{i + 1}</span>{s.label}</li>)}</ol>
          {lc.transitions.length > 0 ? <ul className="ws-lc-trs" aria-label={t('lc.transitions')}>{lc.transitions.map((tr, i) => {
            const a = lc.states.find(s => s.id === tr.source)?.label ?? tr.source, b = lc.states.find(s => s.id === tr.target)?.label ?? tr.target
            return <li key={tr.id ?? i}><b>{tr.name}</b><span>{a}</span><Icon name="arrow-right-long" /><span>{b}</span></li> })}</ul>
            : <p className="muted">{t('lc.noTransitions')}</p>}
        </>}
        {ed && <div className="ws-lc-ed" data-testid="lc-editor">
          <h3>{t('lc.states')} <small className="muted">{t('lc.statesSub')}</small></h3>
          <ol className="ws-lc-erows">{ed.states.map((s, i) => (
            <li key={i}><span className="n" aria-hidden="true">{i + 1}</span>
              <input type="text" value={s.label} maxLength={60} placeholder={t('lc.statePh')} aria-label={t('lc.stateLabel', { n: i + 1 })} onChange={e => setState(i, e.target.value)} data-testid="lc-state" />
              <button type="button" className="btn ghost sm iconly" disabled={i === 0} aria-label={t('lc.up', { name: s.label || i + 1 })} onClick={() => setEd(e => e && { ...e, states: moveItem(e.states, i, i - 1) })}><Icon name="arrow-up" /></button>
              <button type="button" className="btn ghost sm iconly" disabled={i === ed.states.length - 1} aria-label={t('lc.down', { name: s.label || i + 1 })} onClick={() => setEd(e => e && { ...e, states: moveItem(e.states, i, i + 1) })}><Icon name="arrow-down" /></button>
              <button type="button" className="btn ghost sm iconly danger" disabled={ed.states.length <= 1} aria-label={t('lc.removeState', { name: s.label || i + 1 })}
                onClick={() => setEd(e => e && { states: e.states.filter((_, j) => j !== i), transitions: e.transitions.filter(tr => tr.source !== s.label && tr.target !== s.label) })}><Icon name="xmark" /></button>
            </li>))}</ol>
          <button type="button" className="btn sm" disabled={ed.states.length >= 12} onClick={() => setEd(e => e && { ...e, states: [...e.states, { label: '' }] })} data-testid="lc-add-state"><Icon name="plus" />{t('lc.addState')}</button>
          <h3>{t('lc.transitions')} <small className="muted">{t('lc.transitionsSub')}</small></h3>
          <ul className="ws-lc-etrs">{ed.transitions.map((tr, i) => (
            <li key={i}>
              <input type="text" value={tr.name} maxLength={60} placeholder={t('lc.trPh')} aria-label={t('lc.trName', { n: i + 1 })} onChange={e => setEd(x => x && { ...x, transitions: x.transitions.map((o, j) => (j === i ? { ...o, name: e.target.value } : o)) })} data-testid="lc-tr-name" />
              <select value={tr.source} aria-label={t('lc.trFrom', { n: i + 1 })} onChange={e => setEd(x => x && { ...x, transitions: x.transitions.map((o, j) => (j === i ? { ...o, source: e.target.value } : o)) })} data-testid="lc-tr-from">
                <option value="">{t('lc.from')}</option>{labels.map(l => <option key={l} value={l}>{l}</option>)}</select>
              <Icon name="arrow-right-long" />
              <select value={tr.target} aria-label={t('lc.trTo', { n: i + 1 })} onChange={e => setEd(x => x && { ...x, transitions: x.transitions.map((o, j) => (j === i ? { ...o, target: e.target.value } : o)) })} data-testid="lc-tr-to">
                <option value="">{t('lc.to')}</option>{labels.map(l => <option key={l} value={l}>{l}</option>)}</select>
              <button type="button" className="btn ghost sm iconly danger" aria-label={t('lc.removeTr', { name: tr.name || i + 1 })} onClick={() => setEd(x => x && { ...x, transitions: x.transitions.filter((_, j) => j !== i) })}><Icon name="xmark" /></button>
            </li>))}
            {!ed.transitions.length && <li className="muted">{t('lc.noTransitions')}</li>}</ul>
          <button type="button" className="btn sm" disabled={ed.transitions.length >= 30 || labels.length < 1} onClick={() => setEd(e => e && { ...e, transitions: [...e.transitions, { name: '', source: labels[0] ?? '', target: labels[1] ?? labels[0] ?? '' }] })} data-testid="lc-add-tr"><Icon name="plus" />{t('lc.addTr')}</button>
          <div className="ws-lc-foot">
            {problem && <span className="ses-prob" role="status" data-testid="lc-problem"><Icon name="triangle-exclamation" />{t('lc.prob.' + problem)}</span>}
            <span className="grow" />
            {lc && <button type="button" className="btn ghost danger sm" onClick={() => void ask({ message: t('lc.deleteQ', { term: x.term }), ok: t('lc.delete'), danger: true }).then(v => { if (v) void act(() => wapi.deleteLifecycle(pid, x.id, session.id), t('lc.deleted')).then(ok => { if (ok) setEd(null) }) })} data-testid="lc-delete">{t('lc.delete')}</button>}
            <button type="button" className="btn sm" onClick={() => setEd(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn sm primary" disabled={!!problem || !scribe} onClick={() => void save()} data-testid="lc-save"><Icon name="check" />{t('lc.save')}</button>
          </div>
        </div>}
      </div>
    </section>
  )
}
