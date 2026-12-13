// Désaccords (L58, maquette 4-desaccords.html, CONTRACTS §22.1) : même mot avec deux définitions, ou deux mots pour la même
// chose. Les deux définitions côte à côte, où le mot apparaît, ce qui en dépend, puis trois issues : deux choses, un seul
// sens, ou ne pas trancher (point ouvert avec un responsable et une échéance). Écriture : POST …/glossary/{id}/disagreement.
// Repérage : glossaire (règle de Krakie, sans IA) et signalements du BA, enregistrés sur le serveur (journal/L58/desaccords-contrat.md).
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useI18n } from '../../i18n'
import { Icon } from '../../kit'
import { Avatar, modalOpen, useAsk } from './common'
import { DISAGREEMENT_OUTCOMES, disagreementBody, disagreements, fmtDay, reportedToManual, type Disagreement, type DisagreementOutcome } from './logic'
import { bindId, rid, stableId } from './boardWrites'
import * as vp from './viewPatches'
import { wapi, type ReportedDisagreement, type Session, type Term, type WorkshopView } from './wapi'
import type { Act } from './Board'

const OUTCOME_ICON: Record<DisagreementOutcome, string> = { keep_both: 'code-branch', merge: 'equals', open_point: 'flag' }

export function Disagreements({ pid, view, session, scribe, act }: { pid: string; view: WorkshopView; session: Session; scribe: boolean; act: Act }) {
  const { t, lang } = useI18n()
  const manual = useMemo(() => reportedToManual(view.disagreements), [view.disagreements])
  const list = useMemo(() => disagreements(view.glossary, view.open_points, manual), [view.glossary, view.open_points, manual])
  const [cur, setCur] = useState<string | null>(null)     // choisi explicitement (sur téléphone : ouvre le détail)
  const [adding, setAdding] = useState(false)
  const shown = list.find(x => x.key === cur || stableId(x.key) === cur) ?? list[0] ?? null
  const terms = new Map(view.glossary.map(x => [x.id, x]))
  const openPoints = view.open_points.filter(o => o.status === 'open')
  const done = () => setCur(null)   // tranché : le serveur passe le signalement « résolu »
  const report = async (m: { kind: 'same_word' | 'two_words'; aId: string; bId: string | null; definition?: string; author?: string }) => {
    // L63 : le signalement est dans la liste tout de suite (identifiant provisoire, puis définitif sans remontage) ; refus : il disparaît et la saisie reste ouverte
    const tmp = vp.newTmpId('dz'), at = new Date().toISOString()
    const tmpD: ReportedDisagreement = { id: tmp, session_id: session.id, kind: m.kind, term_id: m.aId, other_term_id: m.bId, term_text: terms.get(m.aId)?.term ?? '', other_term_text: m.bId ? terms.get(m.bId)?.term ?? '' : '',
      definition: m.definition ?? '', reason: '', said_by: m.author ?? '', status: 'open', outcome: null, open_point_id: null, created_at: at, updated_at: at }
    setAdding(false); setCur(tmp)
    const ok = await act(async () => { const r = await wapi.reportDisagreement(pid, { session_id: session.id, kind: m.kind, term_id: m.aId, other_term_id: m.bId, definition: m.definition, said_by: m.author }); bindId(tmp, r.id); return r },
      t('dz.reported'), { patch: vp.upsertReported(tmpD), key: 'disagreement:' + tmp, last: false, reconcile: (r: ReportedDisagreement) => vp.upsertReported(r) })
    if (!ok) { setAdding(true); setCur(null) }
  }
  return (
    <div className="ws-work-board dz-work" data-open={cur && shown ? '1' : '0'} data-testid="dz-view">
      <section className="card dz-list" aria-labelledby="dz-l-h">
        <div className="hd"><h2 id="dz-l-h">{t('dz.title')}</h2><span className={'ws-count' + (list.length ? ' hot' : '')}>{list.length}</span><span className="grow" />
          <button type="button" className="btn sm" aria-expanded={adding} onClick={() => setAdding(a => !a)} data-testid="dz-report"><Icon name="plus" />{t('dz.report')}</button></div>
        {adding && <Report terms={view.glossary} onCancel={() => setAdding(false)} disabled={!scribe} onAdd={m => void report(m)} />}
        <ul className="dz-items" aria-label={t('dz.title')}>
          {list.map(d => {
            const a = terms.get(d.aId), b = d.bId ? terms.get(d.bId) : null
            return (
              <li key={d.key}>
                <button type="button" aria-current={shown?.key === d.key ? 'true' : undefined} onClick={() => setCur(d.key)} data-testid="dz-item">
                  <span className="ty"><Icon name={d.kind === 'same_word' ? 'not-equal' : 'equals'} />{t('dz.kind.' + d.kind)}</span>
                  <span className="ti">{d.kind === 'same_word' ? t('dz.quote', { w: a?.term ?? '?' }) : t('dz.pair', { a: a?.term ?? '?', b: b?.term ?? '?' })}</span>
                  <span className="ft">
                    {d.why === 'manual' ? <span>{t('dz.reportedByBa')}</span> : <><Avatar who={{ kind: 'krakie' }} size={16} /><span className="kb calc"><Icon name="calculator" />{t('kk.noAi')}</span><span>{t('dz.why.' + d.why)}</span></>}
                    {d.point && <span className="po"><Icon name="flag" />{t('dz.hasPoint')}</span>}
                  </span>
                </button>
              </li>)
          })}
          {!list.length && <li className="muted dz-empty">{t('dz.empty')}</li>}
        </ul>
        <p className="muted dz-foot"><Icon name="circle-info" />{t('dz.foot')}</p>
      </section>
      <section className="card dz-det" aria-live="polite" data-testid="dz-detail">
        {shown ? <Detail key={stableId(shown.key)} d={shown} pid={pid} view={view} session={session} scribe={scribe} act={act} onBack={() => setCur(null)} onDone={done} />
          : <div className="bd muted" style={{ padding: 16 }}>{t('dz.none')}</div>}
      </section>
      <section className="card dz-points" aria-labelledby="dz-p-h" data-testid="dz-points">
        <div className="hd"><h2 id="dz-p-h">{t('dz.points')}</h2><span className="ws-count">{openPoints.length}</span></div>
        <p className="muted dz-sub">{t('dz.pointsSub')}</p>
        <ul className="dz-pos">
          {openPoints.map(o => (
            <li key={o.id} data-testid="dz-point">
              <div className="h">{o.owner ? <><Avatar who={{ name: o.owner }} size={18} /><b>{o.owner}</b></> : <span className="muted">{t('dz.noOwner')}</span>}<span className="grow" />{o.due && <span><Icon name="calendar" />{fmtDay(o.due, lang)}</span>}</div>
              <p>{o.text}</p>
              {!!o.related_terms?.length && <div className="src"><Icon name="route" />{t('dz.fromDisagreement', { terms: o.related_terms.map(i => terms.get(i)?.term).filter(Boolean).join(', ') })}</div>}
            </li>))}
          {!openPoints.length && <li className="muted dz-empty">{t('dz.noPoints')}</li>}
        </ul>
      </section>
    </div>
  )
}

/** Signaler un désaccord : même mot avec une autre définition, ou deux mots du glossaire pour la même chose. */
function Report({ terms, onAdd, onCancel, disabled }: { terms: Term[]; onAdd: (m: { kind: 'same_word' | 'two_words'; aId: string; bId: string | null; definition?: string; author?: string }) => void; onCancel: () => void; disabled: boolean }) {
  const { t } = useI18n()
  const [kind, setKind] = useState<'same_word' | 'two_words'>('same_word')
  const [a, setA] = useState(terms[0]?.id ?? ''), [b, setB] = useState(''), [def, setDef] = useState(''), [who, setWho] = useState('')
  const ok = !!a && (kind === 'same_word' ? !!def.trim() : !!b && b !== a)
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (!ok) return
    onAdd({ kind, aId: a, bId: kind === 'two_words' ? b : null, definition: kind === 'same_word' ? def.trim() : undefined, author: who.trim() || undefined })
  }
  return (
    <form className="dz-report" onSubmit={submit} data-testid="dz-report-form">
      <div className="seg" role="radiogroup" aria-label={t('dz.reportKind')}>
        {(['same_word', 'two_words'] as const).map(k => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} data-testid={'dz-r-' + k}>{t('dz.kind.' + k)}</button>)}
      </div>
      <label className="f"><span>{kind === 'same_word' ? t('dz.r.word') : t('dz.r.first')}</span>
        <select value={a} onChange={e => setA(e.target.value)} data-testid="dz-r-a">{terms.map(x => <option key={x.id} value={x.id}>{x.term}</option>)}</select></label>
      {kind === 'same_word' ? <>
        <label className="f"><span>{t('dz.r.otherDef')}</span><textarea rows={2} value={def} onChange={e => setDef(e.target.value)} maxLength={1000} data-testid="dz-r-def" /></label>
        <label className="f"><span>{t('dz.r.who')}</span><input type="text" value={who} onChange={e => setWho(e.target.value)} maxLength={80} autoComplete="off" data-testid="dz-r-who" /></label>
      </> : <label className="f"><span>{t('dz.r.second')}</span>
        <select value={b} onChange={e => setB(e.target.value)} data-testid="dz-r-b"><option value="">{t('ws.choose')}</option>{terms.filter(x => x.id !== a).map(x => <option key={x.id} value={x.id}>{x.term}</option>)}</select></label>}
      <div className="row"><span className="grow" /><button type="button" className="btn sm ghost" onClick={onCancel}>{t('common.cancel')}</button>
        <button type="submit" className="btn sm primary" disabled={!ok || disabled} data-testid="dz-r-add">{t('dz.r.add')}</button></div>
    </form>
  )
}

function Detail({ d, pid, view, session, scribe, act, onBack, onDone }: { d: Disagreement; pid: string; view: WorkshopView; session: Session; scribe: boolean; act: Act; onBack: () => void; onDone: (d: Disagreement) => void }) {
  const { t, lang } = useI18n()
  const [askNode, ask] = useAsk()
  const a = view.glossary.find(x => x.id === d.aId)!
  const b = d.bId ? view.glossary.find(x => x.id === d.bId) ?? null : null
  const [pick, setPick] = useState<DisagreementOutcome | null>(null)
  const [keep, setKeep] = useState<'a' | 'b'>(() => (b?.promoted && b.promotion_state === 'active' ? 'b' : 'a'))
  const [defPick, setDefPick] = useState<'a' | 'b'>('a')
  const [definition, setDefinition] = useState(a.definition)
  const [newTerm, setNewTerm] = useState(''), [newDef, setNewDef] = useState(d.definition ?? '')
  const [owner, setOwner] = useState(''), [due, setDue] = useState('')
  const people = session.participants.filter(p => p.kind !== 'krakie').map(p => p.first_name)
  const rules = view.rules.filter(r => (r.related_terms ?? []).some(i => i === a.id || i === b?.id))
  const sources = [...(a.sources ?? []), ...(b?.sources ?? [])].slice(0, 8)
  // « Demander au groupe » (M4) : le désaccord signalé, ou les deux mots, avec leurs définitions sur l'écran projeté
  const focus = d.reported ? { kind: 'disagreement' as const, id: d.reported } : { kind: 'term' as const, id: a.id, ...(b ? { other_id: b.id } : {}) }
  const onScreen = !!session.focus && session.focus.kind === focus.kind && session.focus.id === focus.id && (session.focus.other_id ?? null) === (('other_id' in focus ? focus.other_id : null) ?? null)
  const lost = d.kind === 'two_words' && pick === 'merge' && b ? (keep === 'a' ? b : a) : null
  const lostPromoted = !!lost?.promoted && lost.promotion_state === 'active'
  const ready = !!pick && scribe && !lostPromoted && (
    pick === 'open_point' || (d.kind === 'two_words') ||
    (pick === 'keep_both' ? !!newTerm.trim() && !!newDef.trim() : !!definition.trim()))
  const apply = async () => {
    if (!pick) return
    const { termId, body } = disagreementBody(d, pick, {
      keep, session_id: session.id, owner, due,
      definition: d.kind === 'same_word' ? (pick === 'keep_both' ? newDef : pick === 'merge' ? definition : d.definition) : undefined,
      term: newTerm,
    })
    // L63 : l'issue se voit tout de suite (signalement tranché, termes fusionnés ou distingués, point ouvert listé) ; refus : tout revient, le choix reste affiché
    const tmpId = vp.newTmpId(pick === 'open_point' ? 'o' : 't')
    const effect = vp.applyDisagreement({ kind: d.kind, outcome: pick, termId, body, reported: d.reported ?? null, tmpId })
    const ok = await act(() => wapi.disagreement(pid, rid(termId), body.disagreement_id ? { ...body, disagreement_id: rid(String(body.disagreement_id)) } : body), t('dz.done.' + pick), { patch: effect, key: 'disagreement:' + (d.reported ?? d.key), last: false, reconcile: (r: vp.DisagreementReply) => vp.reconcileDisagreement(r) })
    if (ok) onDone(d)
  }
  const choose = (o: DisagreementOutcome) => {
    setPick(o)
    if (o === 'merge' && d.kind === 'same_word') setDefinition(defPick === 'a' ? a.definition : d.definition ?? '')
  }
  // touches 1, 2, 3 : les trois issues (hors champ de saisie)
  useEffect(() => {
    if (!scribe) return
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || modalOpen() || (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return
      const o = DISAGREEMENT_OUTCOMES[Number(e.key) - 1]
      if (o) { e.preventDefault(); choose(o) }
    }
    addEventListener('keydown', h); return () => removeEventListener('keydown', h)
  })
  return (
    <div className="dz-detail">
      {askNode}
      <div className="dz-top">
        <button type="button" className="btn ghost sm dz-back" onClick={onBack} data-testid="dz-back"><Icon name="arrow-left" />{t('dz.back')}</button>
        <span className="mark" aria-hidden="true"><Icon name={d.kind === 'same_word' ? 'not-equal' : 'equals'} /></span>
        <div className="grow" style={{ minWidth: 0 }}>
          <h1>{d.kind === 'same_word' ? t('dz.titleSame', { w: a.term }) : t('dz.titleTwo', { a: a.term, b: b?.term ?? '?' })}</h1>
          <div className="why">{d.why === 'manual' ? t('dz.reportedByBa') : <><span className="kb calc"><Icon name="calculator" />{t('kk.noAi')}</span>{t('dz.whyLong.' + d.why)}</>}</div>
        </div>
      </div>
      <div className="dz-vs">
        <DefCard word={a.term} def={a.definition} by={a.origin.author} votes={view.votes[a.id]?.votes ?? 0} nature="thing" />
        <span className="mid" aria-hidden="true"><Icon name={d.kind === 'same_word' ? 'not-equal' : 'equals'} /></span>
        {d.kind === 'same_word'
          ? <DefCard word={a.term} def={d.definition ?? ''} by={d.author ?? ''} nature="event" />
          : b && <DefCard word={b.term} def={b.definition} by={b.origin.author} votes={view.votes[b.id]?.votes ?? 0} nature="thing" />}
      </div>
      {d.reason && <p className="dz-impact"><Icon name="quote-left" />{d.reason}</p>}
      {(!a.definition || (b && !b.definition)) && <div className="dz-nodef" role="status" data-testid="dz-nodef">
        <p><Icon name="pen" />{t('dz.noDefFirst')}</p>
        {[a, b].filter((x): x is Term => !!x && !x.definition).map(x => <DefWrite key={x.id} term={x} disabled={!scribe} max={view.limits.text?.definition ?? 1000}
          onSave={v => act(() => wapi.update(pid, 'glossary', x.id, { definition: v }), t('dz.defSaved', { w: x.term }), { patch: vp.setTermFields(x.id, { definition: v }), key: 'term:' + x.id + ':definition' })} />)}
      </div>}
      {(sources.length > 0 || rules.length > 0) && <div className="dz-where"><span className="muted">{t('dz.seen')}</span>
        {sources.map((s, i) => <span key={s.id + i} className="chip"><Icon name={s.kind === 'note' ? 'note-sticky' : s.kind === 'group' ? 'object-group' : 'arrow-right-long'} />{s.text}{s.author ? ' · ' + s.author : ''}</span>)}
        {rules.map(r => <span key={r.id} className="chip"><Icon name="scale-balanced" />{r.code || t('dz.rule')}</span>)}
      </div>}
      {rules.length > 0 && <p className="dz-impact"><Icon name="triangle-exclamation" />{t('dz.impactRules', { n: rules.length })}</p>}
      {d.point && <p className="dz-impact"><Icon name="flag" />{t('dz.pointOpen', { owner: d.point.owner || t('dz.noOwner'), due: d.point.due || t('dz.noDue') })}</p>}
      <div className="dz-choices" role="group" aria-label={t('dz.decide')}>
        {DISAGREEMENT_OUTCOMES.map((o, i) => (
          <button key={o} type="button" className="choice" aria-pressed={pick === o} onClick={() => choose(o)} disabled={!scribe} data-testid={'dz-c-' + o}>
            <b><Icon name={OUTCOME_ICON[o]} />{t(`dz.c.${d.kind}.${o}`)}<span className="kbd" aria-hidden="true">{i + 1}</span></b>
            <span>{t(`dz.c.${d.kind}.${o}.sub`)}</span>
          </button>))}
      </div>
      <div className="dz-act">
        {!scribe && <span className="muted dz-hint"><Icon name="pen" />{t('dz.takeHint')}</span>}
        {pick === 'merge' && d.kind === 'two_words' && b && <fieldset className="dz-radio"><legend>{t('dz.keepTerm')}</legend>
          {(['a', 'b'] as const).map(k => <label key={k}><input type="radio" name="dz-keep" checked={keep === k} onChange={() => setKeep(k)} data-testid={'dz-keep-' + k} />{(k === 'a' ? a : b).term}</label>)}
          {lostPromoted && <span className="dz-warn" role="alert"><Icon name="triangle-exclamation" />{t('ws.err.merge_promoted', { term: lost!.term })}</span>}
        </fieldset>}
        {pick === 'merge' && d.kind === 'same_word' && <fieldset className="dz-radio wide"><legend>{t('dz.keepDef')}</legend>
          {(['a', 'b'] as const).map(k => <label key={k}><input type="radio" name="dz-def" checked={defPick === k} onChange={() => { setDefPick(k); setDefinition(k === 'a' ? a.definition : d.definition ?? '') }} data-testid={'dz-def-' + k} />{k === 'a' ? (a.definition || t('ws.noDef')) : d.definition}</label>)}
          <label className="f"><span>{t('dz.defFinal')}</span><textarea rows={2} value={definition} onChange={e => setDefinition(e.target.value)} maxLength={view.limits.text?.definition ?? 1000} data-testid="dz-definition" /></label>
        </fieldset>}
        {pick === 'keep_both' && d.kind === 'same_word' && <div className="dz-fields">
          <label className="f"><span>{t('dz.newTerm')}</span><input type="text" value={newTerm} onChange={e => setNewTerm(e.target.value)} placeholder={t('dz.newTermPh', { w: a.term })} maxLength={view.limits.text?.term ?? 120} autoComplete="off" data-testid="dz-new-term" /></label>
          <label className="f"><span>{t('dz.newDef')}</span><textarea rows={2} value={newDef} onChange={e => setNewDef(e.target.value)} maxLength={view.limits.text?.definition ?? 1000} data-testid="dz-new-def" /></label>
        </div>}
        {pick === 'open_point' && <div className="dz-fields row2">
          <label className="f"><span>{t('dz.owner')}</span><input type="text" list="dz-people" value={owner} onChange={e => setOwner(e.target.value)} maxLength={80} autoComplete="off" data-testid="dz-owner" />
            <datalist id="dz-people">{people.map(n => <option key={n} value={n} />)}</datalist></label>
          <label className="f"><span>{t('dz.due')}{due && <b className="dz-dueread"> · {fmtDay(due, lang)}</b>}</span><input type="date" lang={lang} value={due} onChange={e => setDue(e.target.value)} data-testid="dz-due" /></label>
        </div>}
        {pick && pick !== 'open_point' && <span className="muted dz-note">{t(`dz.note.${d.kind}.${pick}`)}</span>}
        <div className="dz-btns">
          <button type="button" className={'btn' + (onScreen ? ' primary' : '')} disabled={!scribe} aria-pressed={onScreen}
            onClick={() => void act(() => wapi.updateSession(pid, session.id, { focus: onScreen ? null : focus }))} data-testid="dz-project"><Icon name="display" />{onScreen ? t('ws.onScreen') : t('dz.askGroup')}</button>
          {d.reported && <button type="button" className="btn ghost danger" disabled={!scribe} onClick={() => void ask({ message: t('dz.removeQ'), ok: t('dz.remove'), danger: true }).then(v => { if (v) void act(() => wapi.deleteDisagreement(pid, rid(d.reported!)), t('dz.removed'), { patch: vp.removeReported(d.reported!), key: 'disagreement:' + d.reported, last: false }).then(ok => { if (ok) onDone(d) }) })} data-testid="dz-remove"><Icon name="trash" />{t('dz.remove')}</button>}
          <button type="button" className="btn primary" disabled={!ready} onClick={() => void apply()} data-testid="dz-apply">
            <Icon name={pick ? OUTCOME_ICON[pick] : 'check'} />{pick === 'open_point' ? t('dz.openPoint') : t('common.apply')}</button>
        </div>
      </div>
    </div>
  )
}

function DefCard({ word, def, by, votes, nature }: { word: string; def: string; by: string; votes?: number; nature: 'thing' | 'event' }) {
  const { t } = useI18n()
  return (
    <div className={'dz-def n-' + nature}>
      <span className="w">{word}</span>
      <span className="d">{def || t('ws.noDef')}</span>
      <span className="by">{by ? <>{by === 'krakie' ? t('ws.krakie') : by} · {t('dz.wrote')}</> : t('dz.byUnknown')}</span>
      {votes !== undefined && <span className="sup"><Icon name="thumbs-up" />{t('ws.votesN', { n: votes })}</span>}
    </div>
  )
}

/** Définition manquante (revue scout M6) : sans les deux définitions, rien à trancher ; on l'écrit ici. */
function DefWrite({ term, disabled, max, onSave }: { term: Term; disabled: boolean; max: number; onSave: (v: string) => Promise<boolean> }) {
  const { t } = useI18n()
  const [v, setV] = useState('')
  return (
    <form className="dz-defwrite" onSubmit={e => { e.preventDefault(); if (v.trim()) void onSave(v.trim()).then(ok => { if (ok) setV('') }) }}>
      <label className="f"><span>{t('dz.defOf', { w: term.term })}</span><textarea rows={2} value={v} maxLength={max} disabled={disabled} onChange={e => setV(e.target.value)} data-testid="dz-defwrite" /></label>
      <button type="submit" className="btn sm" disabled={disabled || !v.trim()}><Icon name="check" />{t('common.save')}</button>
    </form>
  )
}
