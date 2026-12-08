// Demandes des participants (L61, journal/L61/contrat.md) : un participant demande une PAUSE, une CLARIFICATION ou LÈVE LA MAIN
// pour demander la parole ; le scribe les voit dans un volet et les traite ; la projection n'en montre que les nombres.
// Vocabulaire distinct : « Demander la parole » ≠ « Pause de la séance » (geste du scribe) ≠ « Pause du minuteur » (l'horloge).
// Une demande de pause n'arrête rien d'elle-même : seul le scribe met la séance en pause, en un geste depuis la demande.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useI18n } from '../../i18n'
import { Icon, useToast } from '../../kit'
import { errText, useDialog } from './common'
import { useNow, useWorkshopFetch } from './live'
import {
  activeTotal, canSend, cleanText, deskActions, filterKind, FREE_TOPIC, inflight, isActive, matchParticipant, minutesAgo, newActive, parseTopic,
  REQUEST_KINDS, REQUEST_TEXT_MAX, sortForDesk, stepChanges, stepOf, summaryParts, topicOptions,
  type DeskAction, type KindFilter, type ProjectionRequests, type RequestCounts, type RequestKind, type RequestsList, type RequestView, type Step,
} from './requests'
import { statusOf, type Act } from './Session'
import { wapi, type BoardView, type Session, type WorkshopView } from './wapi'
import './requests.css'

export const KIND_ICON: Record<RequestKind, string> = { pause: 'mug-hot', clarification: 'circle-question', raise_hand: 'hand' }
const NAME_KEY = 'of.ws.name'
const readName = () => { try { return localStorage.getItem(NAME_KEY) ?? '' } catch { return '' } }

/** Demandes de la séance (`GET /requests`), relues à chaque `rev` (rechargement de l'atelier ou événement `request.*`). */
export function useRequests(pid: string, sid: string | null, rev: number) {
  return useWorkshopFetch<RequestsList | null>(() => (sid ? wapi.requests(pid, sid) : Promise.resolve(null)), pid + '/' + (sid ?? ''), rev)
}

/** Libellé d'un type pour une demande précise (une pause demandée pendant une pause est une demande de reprise). */
const kindKey = (r: Pick<RequestView, 'kind' | 'resume'>) => 'rq.kind.' + (r.kind === 'pause' && r.resume ? 'resume' : r.kind)

// ---- participant : bouton flottant « Demander… » et petit panneau ---------------------------------------------------------
export function AskButton({ pid, view, session, data, reload }: {
  pid: string; view: WorkshopView; session: Session; data: RequestsList | null; reload: () => Promise<void>
}) {
  const { t } = useI18n()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const st = statusOf(session)
  // un membre ne reçoit que ses demandes ; le scribe reçoit tout : ses demandes actives sont alors celles de `mine`
  const mine = useMemo(() => {
    const list = data?.requests ?? []
    if (!data?.scribe) return list
    const ids = new Set(Object.values(data.mine ?? {}).filter(Boolean))
    return list.filter(r => ids.has(r.id))
  }, [data])
  const active = mine.filter(isActive)
  // confirmation douce : une de mes demandes change d'étape (prise en compte, parole donnée, traitée, écartée)
  const prev = useRef<Map<string, Step> | null>(null)
  useEffect(() => {
    const list = data?.requests ?? []
    for (const c of stepChanges(prev.current, list)) toast(t('rq.toast.' + c.step, { kind: t('rq.kind.' + c.kind) }), { ms: 5000 })
    if (data) prev.current = new Map(list.map(r => [r.id, stepOf(r)]))
  }, [data, t, toast])
  const floor = active.some(r => r.floor)
  const label = st === 'closed' ? t('rq.fabClosed') : floor ? t('rq.fabFloor') : active.length ? t('rq.fabActive', { n: active.length }) : t('rq.fab')
  return (
    <>
      <button type="button" className={'rq-fab' + (active.length ? ' on' : '') + (floor ? ' floor' : '') + (st === 'closed' ? ' off' : '')} onClick={() => setOpen(true)}
        aria-haspopup="dialog" aria-expanded={open} aria-describedby={st === 'closed' ? 'rq-fab-why' : undefined} data-testid="rq-fab">
        <Icon name={floor ? 'microphone' : 'hand'} /><span>{label}</span>
        {active.length > 0 && !floor && <span className="rq-dot" aria-hidden="true">{active.length}</span>}
      </button>
      {st === 'closed' && <span id="rq-fab-why" className="sr">{t('rq.closedWhy')}</span>}
      {open && <AskPanel pid={pid} view={view} session={session} data={data} mine={mine} reload={reload} close={() => setOpen(false)} />}
    </>
  )
}

function AskPanel({ pid, view, session, data, mine, reload, close }: {
  pid: string; view: WorkshopView; session: Session; data: RequestsList | null; mine: RequestView[]; reload: () => Promise<void>; close: () => void
}) {
  const { t } = useI18n()
  const toast = useToast()
  const ref = useRef<HTMLDivElement>(null)
  useDialog(ref, close)
  const st = statusOf(session)
  const closed = st === 'closed'
  const max = data?.limits?.text ?? REQUEST_TEXT_MAX
  const [kind, setKind] = useState<RequestKind | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  // sujet : le sujet en cours par défaut ; post-it et groupes du mur lus à l'ouverture du panneau
  const [board, setBoard] = useState<BoardView | null>(null)
  useEffect(() => { let on = true; wapi.board(pid, session.id).then(b => { if (on) setBoard(b) }).catch(() => { /* sujets du mur indisponibles */ }); return () => { on = false } }, [pid, session.id])
  const options = useMemo(() => topicOptions({ focus: session.focus, terms: view.glossary, groups: board?.groups, notes: board?.notes, rules: view.rules.map(r => ({ id: r.id, text: r.text, code: r.code })) }), [session.focus, view.glossary, view.rules, board])
  const [topic, setTopic] = useState<string | null>(null)
  const topicV = topic ?? options[0]?.value ?? FREE_TOPIC
  const activeOf = (k: RequestKind) => mine.find(r => r.kind === k && isActive(r))
  const ok = !closed && canSend(kind, topicV, text) && !(kind && activeOf(kind))
  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!ok || !kind) return
    setBusy(true)
    try {
      await wapi.askRequest(pid, {
        session_id: session.id, kind, text: cleanText(text, max).trim() || undefined,
        target: kind === 'pause' ? null : parseTopic(topicV), participant_id: matchParticipant(readName(), session.participants),
      })
      toast(t('rq.sent', { kind: t('rq.kind.' + (kind === 'pause' && st === 'paused' ? 'resume' : kind)) }), { ms: 4000 })
      setKind(null); setText(''); await reload()
    } catch (err) { toast(errText(err), { ms: 6000 }) } finally { setBusy(false) }
  }
  // DF-L60-04 : un double toucher sur « Annuler » n'envoie qu'un seul appel
  const guard = useRef(inflight()).current
  const [cancelling, setCancelling] = useState<string | null>(null)
  const cancel = async (r: RequestView) => {
    await guard.run('cancel:' + r.id, async () => {
      setCancelling(r.id)
      try { await wapi.cancelRequest(pid, r.id); toast(t('rq.cancelled')); await reload() } catch (err) { toast(errText(err), { ms: 6000 }) } finally { setCancelling(null) }
    })
  }
  const recent = mine.filter(r => !isActive(r) && !r.cancelled).slice(0, 2)
  const groups: [string, typeof options][] = [
    ['cur', options.filter(o => o.current)], ['term', options.filter(o => o.kind === 'term' && !o.current)], ['group', options.filter(o => o.kind === 'group')],
    ['note', options.filter(o => o.kind === 'note')], ['rule', options.filter(o => o.kind === 'rule' && !o.current)],
  ]
  return (
    <>
      <div className="rq-back" onClick={close} />
      <div className="rq-panel" role="dialog" aria-modal="true" aria-labelledby="rq-h" ref={ref} data-testid="rq-panel">
        <div className="rq-hd"><h2 id="rq-h"><Icon name="hand" />{t('rq.title')}</h2>
          <button type="button" className="btn ghost iconly" aria-label={t('common.close')} onClick={close} data-testid="rq-close"><Icon name="xmark" /></button></div>
        {closed && <p className="notice soon" role="status" data-testid="rq-closed"><Icon name="lock" />{t('rq.closedWhy')}</p>}
        {st === 'paused' && <p className="rq-note" role="status"><Icon name="circle-pause" />{t('rq.pausedHint')}</p>}
        {mine.filter(isActive).length > 0 && <ul className="rq-mine" aria-label={t('rq.mine')} data-testid="rq-mine">
          {mine.filter(isActive).map(r => <MyRequest key={r.id} r={r} onCancel={() => void cancel(r)} disabled={closed || cancelling === r.id} />)}
        </ul>}
        <form className="rq-form" onSubmit={send} data-testid="rq-form">
          <fieldset disabled={closed || busy}>
            <legend className="sr">{t('rq.choose')}</legend>
            <div className="rq-kinds" role="radiogroup" aria-label={t('rq.choose')}>
              {REQUEST_KINDS.map(k => {
                const a = activeOf(k)
                const lbl = k === 'pause' && st === 'paused' ? 'resume' : k
                return <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={!!a} className={'rq-kind ' + k}
                  onClick={() => setKind(kind === k ? null : k)} data-testid={'rq-kind-' + k}
                  onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); const list = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])]; const i = list.indexOf(e.currentTarget); const n = list[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]; n?.focus(); n?.click() } }}>
                  <Icon name={KIND_ICON[k]} /><b>{t('rq.choice.' + lbl)}</b><small>{a ? t('rq.already') : t('rq.choiceHint.' + lbl)}</small></button>
              })}
            </div>
            {kind && kind !== 'pause' && <label className="f rq-topic"><span>{t('rq.topic')}</span>
              <select value={topicV} onChange={e => setTopic(e.target.value)} data-testid="rq-topic">
                {groups.map(([g, list]) => list.length > 0 && <optgroup key={g} label={t('rq.topicGroup.' + g)}>{list.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)}
                <option value={FREE_TOPIC}>{t('rq.topicFree')}</option>
              </select></label>}
            {kind && <label className="f rq-text"><span>{kind === 'clarification' && topicV === FREE_TOPIC ? t('rq.textNeeded') : t('rq.text')}</span>
              <input type="text" value={text} maxLength={max} onChange={e => setText(cleanText(e.target.value, max))} enterKeyHint="send" autoComplete="off"
                placeholder={t('rq.textPh.' + kind)} aria-describedby="rq-cnt" data-testid="rq-text" />
              <small id="rq-cnt" className="rq-cnt" aria-live="polite">{t('rq.count', { n: text.length, max })}</small></label>}
            {kind && <div className="rq-acts">
              <button type="submit" className="btn primary" disabled={!ok} data-testid="rq-send"><Icon name="paper-plane" />{t('rq.send')}</button>
              <small className="muted">{t('rq.privacy')}</small></div>}
          </fieldset>
        </form>
        {recent.length > 0 && <section className="rq-recent" aria-labelledby="rq-rec-h"><h3 id="rq-rec-h">{t('rq.recent')}</h3>
          <ul className="rq-mine done">{recent.map(r => <MyRequest key={r.id} r={r} />)}</ul></section>}
      </div>
    </>
  )
}

/** Une de mes demandes : type, sujet, étapes (envoyée → prise en compte → traitée), annulation. */
function MyRequest({ r, onCancel, disabled }: { r: RequestView; onCancel?: () => void; disabled?: boolean }) {
  const { t } = useI18n()
  const s = stepOf(r)
  const steps: Step[] = ['sent', 'seen', 'done']
  const at = s === 'floor' ? 1 : s === 'dismissed' ? 2 : steps.indexOf(s)
  return (
    <li className={'rq-my st-' + s} data-step={s} data-testid="rq-my">
      <Icon name={KIND_ICON[r.kind]} />
      <div className="grow">
        <b>{t(kindKey(r))}{r.target ? ' · ' + r.target.label : ''}</b>
        {r.text && <span className="muted">{t('rq.quote', { text: r.text })}</span>}
        <ol className="rq-steps" aria-label={t('rq.stepsLabel')}>
          {steps.map((k, i) => <li key={k} className={i < at ? 'd' : i === at ? 'c' : ''} aria-current={i === at ? 'step' : undefined}>{i === at && (s === 'floor' || s === 'dismissed') ? t('rq.step.' + s) : t('rq.step.' + k)}</li>)}
        </ol>
      </div>
      {onCancel && isActive(r) && <button type="button" className="btn sm ghost" onClick={onCancel} disabled={disabled} data-testid="rq-cancel">{t('rq.cancel')}</button>}
    </li>
  )
}

// ---- poste du scribe : pastille et volet « Demandes » ------------------------------------------------------------------------
export function RequestsBadge({ counts, open, onToggle, pulse }: { counts: RequestCounts | null | undefined; open: boolean; onToggle: () => void; pulse: boolean }) {
  const { t } = useI18n()
  const n = activeTotal(counts)
  const parts = summaryParts(counts).map(p => t(p.key, { n: p.n })).join(' · ')
  return (
    <button type="button" className={'btn sm rq-badge' + (n ? ' has' : '') + (pulse ? ' pulse' : '')} aria-expanded={open} aria-controls="rq-desk" onClick={onToggle}
      title={parts || t('rq.none')} aria-label={n ? t('rq.badgeN', { n, detail: parts }) : t('rq.badge0')} data-testid="rq-badge">
      <Icon name="hand" /><span className="lbl">{t('rq.desk')}</span>{n > 0 && <span className="ws-count hot" data-testid="rq-badge-n">{n}</span>}
    </button>
  )
}

const ACTION_ICON: Record<DeskAction, string> = { pause_session: 'circle-pause', resume_session: 'circle-play', give_floor: 'microphone', acknowledge: 'eye', done: 'check', dismiss: 'xmark' }
export function RequestsDesk({ pid, session, data, err = null, retry, holds, act, close }: {
  pid: string; session: Session; data: RequestsList | null; err?: string | null; retry?: () => void; holds: boolean; act: Act; close: () => void
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLElement>(null)
  const now = useNow(30_000)
  const [f, setF] = useState<KindFilter>('all')
  const [showDone, setShowDone] = useState(false)
  const st = statusOf(session)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('h2')?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) { e.preventDefault(); close() } }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [close])
  const all = sortForDesk(data?.requests ?? [])
  const list = filterKind(all, f)
  const act0 = list.filter(isActive), done = list.filter(r => !isActive(r))
  const n = (k: KindFilter) => filterKind(all, k).filter(isActive).length
  // DF-L60-04 : une action à la fois par demande (double clic en séance), boutons grisés pendant l'appel
  const guard = useRef(inflight()).current
  const [busy, setBusy] = useState<string | null>(null)
  const run = (r: RequestView, a: DeskAction) => guard.run(r.id, async () => {
    setBusy(r.id)
    try {
      if (a === 'pause_session' || a === 'resume_session') return await act(() => wapi.requestPauseSession(pid, r.id), t(a === 'pause_session' ? 'ses.paused' : 'ses.resumed'))
      const path = a === 'give_floor' ? 'give-floor' : a
      return await act(() => wapi.requestAction(pid, r.id, path), a === 'give_floor' ? t('rq.floorGiven') : undefined)
    } finally { setBusy(null) }
  })
  return (
    <aside className="rq-desk" id="rq-desk" ref={ref} aria-labelledby="rq-d-h" data-testid="rq-desk">
      <div className="rq-hd"><h2 id="rq-d-h" tabIndex={-1}><Icon name="hand" />{t('rq.desk')}</h2>
        <button type="button" className="btn ghost iconly" aria-label={t('common.close')} onClick={close} data-testid="rq-desk-close"><Icon name="xmark" /></button></div>
      <p className="rq-sub muted">{t('rq.deskSub')}</p>
      {!holds && st !== 'closed' && <p className="notice soon" role="status"><Icon name="pen" />{t('rq.needPen')}</p>}
      {st === 'closed' && <p className="notice soon" role="status"><Icon name="lock" />{t('rq.deskClosed')}</p>}
      <div className="seg rq-filter" role="group" aria-label={t('rq.filter')}>
        {(['all', ...REQUEST_KINDS] as KindFilter[]).map(k => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)} data-testid={'rq-f-' + k}>
<span>{t('rq.f.' + k)}</span>{n(k) > 0 && <span className="ws-count">{n(k)}</span>}</button>)}
      </div>
      {/* DF-L60-03 : « il y a N min » change toutes les 30 s ; la région ne lit que les ajouts (nouvelle demande), pas l'horloge */}
      {err && <p className="notice warn" role="status" data-testid="rq-err">{err}{' '}<button className="btn sm" type="button" onClick={retry}>{t('ws.retry')}</button></p>}
      {!data && !err && <p className="muted rq-empty" role="status">{t('common.loading')}</p>}
      <ol className="rq-list" aria-live="polite" aria-relevant="additions" aria-atomic="false" data-testid="rq-list">
        {act0.map(r => <DeskItem key={r.id} r={r} now={now} busy={busy === r.id} actions={holds ? deskActions(r, st) : []} run={a => void run(r, a)} />)}
        {data && !act0.length && <li className="rq-empty muted">{t(f === 'all' ? 'rq.none' : 'rq.noneKind')}</li>}
      </ol>
      {done.length > 0 && <div className="rq-done">
        <button type="button" className="btn sm ghost" aria-expanded={showDone} onClick={() => setShowDone(v => !v)} data-testid="rq-show-done">
          <Icon name={showDone ? 'chevron-down' : 'chevron-right'} />{t('rq.handled', { n: done.length })}</button>
        {showDone && <ol className="rq-list">{done.slice(0, 30).map(r => <DeskItem key={r.id} r={r} now={now} busy={false} actions={[]} run={() => {}} />)}</ol>}
      </div>}
    </aside>
  )
}

function DeskItem({ r, now, busy, actions, run }: { r: RequestView; now: number; busy: boolean; actions: DeskAction[]; run: (a: DeskAction) => void }) {
  const { t } = useI18n()
  const m = minutesAgo(r.created_at, now)
  return (
    <li className={'rq-item k-' + r.kind + (r.floor ? ' floor' : '') + ' s-' + r.status} data-testid="rq-item" data-kind={r.kind} data-status={r.status}>
      <div className="rq-top">
        <span className={'rq-k ' + r.kind}><Icon name={KIND_ICON[r.kind]} />{t(kindKey(r))}{r.kind === 'raise_hand' && r.rank ? <span className="rk">{t('rq.rank', { n: r.rank })}</span> : null}</span>
        {r.floor && <span className="rq-floor"><Icon name="microphone" />{t('rq.hasFloor')}</span>}
        <span className="grow" />
        <span className="rq-when muted">{m ? t('rq.ago', { n: m }) : t('rq.now')}</span>
      </div>
      <div className="rq-what">
        {r.name && <b className="rq-who">{r.name}</b>}
        {r.target && <span className="rq-tg">{t('rq.target', { kind: t('rq.tk.' + r.target.kind), label: r.target.label })}</span>}
        {r.text && <span className="rq-tx">{r.text}</span>}
        {!r.target && !r.text && r.kind !== 'pause' && <span className="muted">{t('rq.noSubject')}</span>}
      </div>
      <div className="rq-st"><span className={'rq-chip ' + r.status}>{t('rq.status.' + (r.cancelled ? 'cancelled' : r.status))}</span></div>
      {actions.length > 0 && <div className="rq-btns" role="group" aria-busy={busy || undefined} aria-label={t('rq.actionsFor', { kind: t(kindKey(r)) })}>
        {actions.map(a => <button key={a} type="button" className={'btn sm' + (a === 'pause_session' || a === 'resume_session' || a === 'give_floor' ? ' primary' : a === 'dismiss' ? ' ghost' : '')}
          disabled={busy} onClick={() => run(a)} data-testid={'rq-a-' + a}><Icon name={ACTION_ICON[a]} />{t('rq.a.' + a)}</button>)}
      </div>}
    </li>
  )
}

/** Notification discrète du scribe : petit message (sans son) et pastille qui pulse à l'arrivée d'une demande, volet fermé. */
export function useDeskNotice(data: RequestsList | null, open: boolean) {
  const { t } = useI18n()
  const toast = useToast()
  const seen = useRef<Set<string> | null>(null)
  const [pulse, setPulse] = useState(false)
  useEffect(() => {
    const list = data?.requests ?? []
    const fresh = newActive(seen.current, list)
    if (fresh.length && !open) {
      toast(fresh.length === 1 ? t('rq.newOne', { kind: t(kindKey(fresh[0])) }) : t('rq.newMany', { n: fresh.length }), { ms: 4000 })
      setPulse(true)
    }
    if (data) seen.current = new Set(list.filter(isActive).map(r => r.id))
  }, [data, open, t, toast])
  useEffect(() => { if (!pulse) return; const h = setTimeout(() => setPulse(false), 6000); return () => clearTimeout(h) }, [pulse])
  useEffect(() => { if (open) setPulse(false) }, [open])
  return pulse
}

// ---- projection : bandeau sobre, sans prénom -----------------------------------------------------------------------------------
export function RequestsBand({ req }: { req: ProjectionRequests | null | undefined }) {
  const { t } = useI18n()
  const parts = summaryParts(req?.counts)
  const fl = req?.floor
  const tip = req?.tip
  if (!parts.length && !fl) return null
  return (
    <div className="wsp-reqs" role="status" aria-live="polite" data-testid="wsp-requests">
      <Icon name="hand" /><span>{parts.map(p => t(p.key, { n: p.n })).join(' · ')}</span>
      {fl && <span className="fl" data-testid="wsp-floor"><Icon name="microphone" />{fl.target ? t('rq.pj.floorOn', { what: fl.target.label }) : t('rq.pj.floor')}</span>}
      {tip && tip.id === 'clarification_waiting' && <span className="tip">{t('rq.pj.waiting', { n: Math.max(3, Math.floor(tip.waiting_s / 60)) })}</span>}
    </div>
  )
}
