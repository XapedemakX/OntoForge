// Écran « Atelier » (L57) : choisit la vue selon le rôle (éditeur → poste du BA, lecteur → participant), tient le direct,
// le siège du scribe, la séance courante et le fil des phases. La vue projetée est une page à part (Projection.tsx).
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { api } from '../../api'
import type { ScreenProps } from '../../shell/types'
import { useI18n } from '../../i18n'
import { Icon, useToast } from '../../kit'
import { useReadOnly } from '../../collab/readonly'
import { RELOAD } from '../../collab/Banners'
import { BaDesk } from './BaDesk'
import { Participant } from './Participant'
import { Wrapup } from './Wrapup'
import { errText, LiveBadge, LoadState, ParticipantsStrip, Timer, useFresh } from './common'
import { useLive, useResilientLoad } from './live'
import { batcher, clockOffset, PHASES, scribeNeedsReload, shouldRenewSeat, type LiveEvent } from './logic'
import { lastWriteAt, seat, wapi, WorkshopError, type InboxView, type Session, type WorkshopView } from './wapi'
import './workshop.css'

const sidKey = (pid: string) => 'of.ws.sid.' + pid
const aiKey = (pid: string) => 'of.ws.ai.' + pid
const store = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* indisponible */ } },
}

export function Workshop({ p, setP }: ScreenProps) {
  const pid = p.id
  const { t } = useI18n()
  const toast = useToast()
  const ro = useReadOnly()
  const [mode, setMode] = useState<'ba' | 'participant'>(ro ? 'participant' : 'ba')
  useEffect(() => { if (ro) setMode('participant') }, [ro])
  const [view, setView] = useState<WorkshopView | null>(null)
  const [inbox, setInbox] = useState<InboxView | null>(null)
  const [sid, setSid] = useState<string | null>(() => store.get(sidKey(pid)))
  const [selected, setSelected] = useState<string | null>(null)
  const [ai, setAi] = useState(() => store.get(aiKey(pid)) === '1')
  const fresh = useFresh()
  const [lastErr, setLastErr] = useState<string | null>(null)

  /** Chargement de l'atelier et de la file ; lève en cas d'échec (reprise par useResilientLoad). */
  const loadAll = useCallback(async () => {
    try {
      const [v, b] = await Promise.all([wapi.get(pid), wapi.inbox(pid)])
      setView(v); setInbox(b); setLastErr(null)
    } catch (e) { setLastErr(errText(e)); throw e }
  }, [pid])
  const res = useResilientLoad(loadAll, pid)
  const resReload = res.reload
  const reload = useCallback(async () => { await resReload() }, [resReload])
  // en quittant l'atelier, le shell recharge le projet (les promotions ont changé l'ontologie)
  useEffect(() => () => { dispatchEvent(new Event(RELOAD)) }, [])

  const holds = !!view?.scribe?.you
  const holdsRef = useRef(holds); holdsRef.current = holds
  const batch = useMemo(() => batcher(() => { void reload() }, 400), [reload])
  useEffect(() => () => batch.cancel(), [batch])
  const onEvent = useCallback((e: LiveEvent) => {
    const d = (e.data ?? {}) as { id?: string; target?: { id?: string } }
    if (e.type === 'contribution.added' || e.type === 'term.added' || e.type === 'question.added') fresh.mark(d.id)
    if (e.type === 'votes.changed') fresh.mark(d.target?.id)
    if (mode === 'participant' || scribeNeedsReload(e.type, holdsRef.current)) batch.push()
  }, [batch, fresh, mode])
  const live = useLive(pid, view ? view.last_event_id : undefined, onEvent)
  // écart d'horloge dès le chargement (sinon minuteur faux jusqu'au premier battement du flux)
  const st0 = view?.sessions[0]?.timer?.server_time
  useEffect(() => { if (st0) live.setOffset(clockOffset(st0, Date.now())) }, [st0])   // eslint-disable-line react-hooks/exhaustive-deps

  // siège : renouvelé seulement après une longue inactivité d'écriture (point 4) ; version relue en silence avant
  useEffect(() => {
    if (!holds) return
    const h = setInterval(async () => {
      if (!shouldRenewSeat(lastWriteAt(), Date.now(), view?.scribe?.idle_seconds ?? 900)) return
      try { await api.loadProject(pid); await wapi.claim(pid) } catch (e) { if (e instanceof WorkshopError && e.code === 'scribe_busy') void reload() }
    }, 60_000)
    return () => clearInterval(h)
  }, [holds, pid, reload, view?.scribe?.idle_seconds])

  /** Écriture d'atelier : erreurs traduites par code ; main perdue → rechargement ; succès → rechargement de l'état. */
  const act = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast(ok); await reload(); return true } catch (e) {
      toast(errText(e), { ms: 6000 })
      if (e instanceof WorkshopError && (e.code === 'scribe_lost' || e.code === 'scribe_required' || e.code === 'scribe_busy')) { if (e.code === 'scribe_lost') seat.set(pid, null); void reload() }
      return false
    }
  }, [pid, reload, toast])
  const refreshProject = useCallback(async () => { try { setP(await api.loadProject(pid)) } catch { /* l'atelier reste utilisable */ } }, [pid, setP])

  const take = async (force = false) => {
    try { const r = await wapi.claim(pid, force); if (r.took_from) toast(t('ws.tookFrom', { who: r.took_from })); await reload() }
    catch (e) { toast(errText(e), { ms: 7000 }) }
  }
  const release = async () => { try { await wapi.release(pid); await reload() } catch (e) { toast(errText(e)) } }

  if (!view) return <div className="page"><LoadState failing={res.failing} nextAt={res.nextAt} message={lastErr} retry={() => void res.retryNow()} /></div>

  const sessions = [...view.sessions].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const session: Session | undefined = sessions.find(s => s.id === sid) ?? sessions[0]
  const pickSession = (id: string) => { setSid(id); store.set(sidKey(pid), id) }

  if (!session) return <Setup pid={pid} holds={holds} ro={ro} scribeLogin={view.scribe?.active ? view.scribe.login : null} take={take} act={act} onCreated={pickSession} />

  const phaseIdx = PHASES.indexOf(session.phase)
  const projUrl = `#/projection/${encodeURIComponent(pid)}/${encodeURIComponent(session.id)}`
  const setPhase = (ph: string) => act(() => wapi.updateSession(pid, session.id, { phase: ph }))
  const timer = (a: 'start' | 'pause' | 'reset') => act(() => wapi.updateSession(pid, session.id, { timer: a }))
  const participants = session.participants.length
  const viewSwitch = !ro && <div className="seg ws-viewsw" role="group" aria-label={t('ws.viewAs')}>
    <button type="button" aria-pressed={mode === 'ba'} onClick={() => setMode('ba')}>{t('ws.asBa')}</button>
    <button type="button" aria-pressed={mode === 'participant'} onClick={() => setMode('participant')}>{t('ws.asParticipant')}</button>
  </div>

  return (
    <div className="ws collab-keep" data-testid="ws-screen" data-mode={mode}>
      <header className="ws-bar">
        <div className="sess">
          <small>{p.name} · {t('ws.mode')}</small>
          {sessions.length > 1
            ? <select value={session.id} onChange={e => pickSession(e.target.value)} aria-label={t('ws.session')}>{sessions.map(s => <option key={s.id} value={s.id}>{s.title}{s.date ? ' · ' + s.date : ''}</option>)}</select>
            : <b title={session.title}>{session.title}{session.date ? ' · ' + session.date : ''}</b>}
        </div>
        <LiveBadge mode={live.mode} extra={participants ? t('ws.nParticipants', { n: participants }) : undefined} />
        <ParticipantsStrip people={session.participants} />
        <span className="grow" />
        <Timer timer={session.timer} phase={session.phase} offset={live.offset} sub={t('ws.phaseSub', { n: phaseIdx + 1, min: session.timer.phases[session.phase]?.planned_min ?? 0 })} />
        {mode === 'ba' && holds && <>
          {session.timer.running
            ? <button className="btn sm" type="button" onClick={() => void timer('pause')} data-testid="ws-pause"><Icon name="pause" />{t('ws.pause')}</button>
            : <button className="btn sm" type="button" onClick={() => void timer('start')} data-testid="ws-start"><Icon name="play" />{t('ws.start')}</button>}
          <button className="btn sm" type="button" aria-label={t('ws.resetTimer')} title={t('ws.resetTimer')} onClick={() => void timer('reset')}><Icon name="rotate-left" /></button>
        </>}
        {mode === 'ba' && (holds
          ? <>
            <span className="ws-seat" role="status" data-testid="ws-seat"><Icon name="pen" />{t('ws.youHold')}</span>
            <button className="btn sm" type="button" onClick={() => { if (confirm(t('ws.releaseQ'))) void release() }} title={t('ws.releaseTitle')} data-testid="ws-release">{t('ws.release')}</button>
          </>
          : !ro && <>
            {view.scribe?.active && <span className="ws-seat other" title={t('ws.heldBy', { who: view.scribe.login })}><Icon name="pen" />{t('ws.heldBy', { who: view.scribe.login })}</span>}
            <button className="btn sm primary" type="button" onClick={() => void take(!!view.scribe?.active)} data-testid="ws-take"><Icon name="pen" />{view.scribe?.active ? t('ws.takeOver') : t('ws.take')}</button>
          </>)}
        <a className="btn sm primary" href={projUrl} target="_blank" rel="noopener" data-testid="ws-open-projection"><Icon name="display" />{t('ws.openProjection')}</a>
        {mode === 'participant' && !ro && viewSwitch}
      </header>
      {mode === 'ba' && <nav className="ws-phases" aria-label={t('ws.phases')}>
        {PHASES.map((ph, i) => (
          <button key={ph} type="button" className={i < phaseIdx ? 'done' : undefined} aria-current={ph === session.phase ? 'step' : undefined} disabled={!holds}
            onClick={() => { if (ph !== session.phase) void setPhase(ph) }} data-testid={'ws-phase-' + ph}>
            <span className="n">{i < phaseIdx ? <Icon name="check" /> : i + 1}</span>{t('ws.phase.' + ph)}</button>))}
        <span className="grow" />
        <label className="ws-aisw" title={t('ws.aiTitle')}>
          <span>{t('ws.ai')}</span><button type="button" className="ws-tog" role="switch" aria-checked={ai} aria-label={t('ws.aiTitle')} data-testid="ws-ai"
            onClick={() => { const v = !ai; setAi(v); store.set(aiKey(pid), v ? '1' : null) }} /></label>
        <label className="ws-aisw" title={t('ws.showReactionsTitle')}>
          <span>{t('ws.showReactions')}</span><button type="button" className="ws-tog" role="switch" aria-checked={!!session.show_reactions} aria-label={t('ws.showReactionsTitle')} disabled={!holds} data-testid="ws-show-reactions"
            onClick={() => void act(() => wapi.updateSession(pid, session.id, { show_reactions: !session.show_reactions }))} /></label>
        {viewSwitch}
      </nav>}
      {mode === 'ba' && <PhaseGuide phase={session.phase} planned={session.timer.phases[session.phase]?.planned_min ?? 0} />}
      {mode === 'ba' && !holds && !ro && <div className="notice soon" style={{ margin: '10px 12px 0' }} role="status"><Icon name="circle-info" />{view.scribe?.active ? t('ws.watching', { who: view.scribe.login }) : t('ws.takeHint')}</div>}
      {res.failing && <div className="notice warn" style={{ margin: '10px 12px 0' }} role="status" data-testid="ws-stale"><Icon name="triangle-exclamation" /><span className="grow">{t('ws.stale')}</span><button className="btn sm" type="button" onClick={() => void res.retryNow()}>{t('ws.retry')}</button></div>}
      {live.mode === 'stopped' && <div className="notice error" style={{ margin: '10px 12px 0' }} role="alert">{t('ws.accessLost')}</div>}
      {mode === 'ba' && session.phase === 'wrap_up'
        ? <Wrapup pid={pid} p={p} view={view} session={session} />
        : mode === 'ba'
          ? <BaDesk pid={pid} p={p} view={view} inbox={inbox} session={session} scribe={holds} ai={ai} act={act} reload={reload} refreshProject={refreshProject} fresh={fresh} selected={selected ?? (session.focus?.kind === 'term' ? session.focus.id : null)} setSelected={setSelected} />
          : <Participant pid={pid} view={view} inbox={inbox} session={session} reload={reload} fresh={fresh} />}
    </div>
  )
}

/** Première séance : titre, date, objectif, participants (prénom et rôle seulement). */
function Setup({ pid, holds, ro, scribeLogin, take, act, onCreated }: { pid: string; holds: boolean; ro: boolean; scribeLogin: string | null; take: (force?: boolean) => Promise<void>; act: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>; onCreated: (id: string) => void }) {
  const { t } = useI18n()
  const [title, setTitle] = useState(''), [date, setDate] = useState(() => new Date().toISOString().slice(0, 10)), [objective, setObjective] = useState(''), [people, setPeople] = useState('')
  if (ro) return <div className="ws-setup"><div className="empty"><b>{t('ws.noSession')}</b>{t('ws.noSessionReader')}</div></div>
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const participants = people.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [first_name, ...role] = l.split(/\s+[-–—,:]\s+|,\s*/); return { first_name: first_name.trim(), role: role.join(' ').trim() } })
    await act(async () => { const s = await wapi.createSession(pid, { title: title.trim(), date: date || null, objective: objective.trim(), participants } as never); onCreated(s.id) })
  }
  return (
    <form className="ws-setup ws" onSubmit={submit} data-testid="ws-setup">
      <h1 style={{ fontSize: 20 }}>{t('ws.setupTitle')}</h1>
      <p className="muted" style={{ margin: 0 }}>{t('ws.setupIntro')}</p>
      {!holds && <div className="notice soon"><Icon name="pen" /><span className="grow">{scribeLogin ? t('ws.heldBy', { who: scribeLogin }) : t('ws.takeHint')}</span>
        <button className="btn sm primary" type="button" onClick={() => void take(!!scribeLogin)} data-testid="ws-take">{scribeLogin ? t('ws.takeOver') : t('ws.take')}</button></div>}
      <label className="f"><span>{t('ws.s.title')}</span><input type="text" value={title} onChange={e => setTitle(e.target.value)} required maxLength={200} data-testid="ws-s-title" /></label>
      <label className="f"><span>{t('ws.s.date')}</span><input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="f"><span>{t('ws.s.objective')}</span><textarea value={objective} onChange={e => setObjective(e.target.value)} rows={2} maxLength={1000} /></label>
      <label className="f"><span>{t('ws.s.people')}</span><textarea value={people} onChange={e => setPeople(e.target.value)} rows={4} placeholder={t('ws.s.peoplePh')} /></label>
      <small className="muted">{t('ws.s.privacy')}</small>
      <div><button className="btn primary" type="submit" disabled={!holds || !title.trim()} data-testid="ws-s-create"><Icon name="play" />{t('ws.s.create')}</button></div>
    </form>
  )
}

/** Consigne de la phase (revue scout it1) : objectif, question à poser au groupe, ce qu'on doit avoir en sortant ; repliable. */
function PhaseGuide({ phase, planned }: { phase: string; planned: number }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(() => store.get('of.ws.guide') !== '0')
  const toggle = () => { const v = !open; setOpen(v); store.set('of.ws.guide', v ? null : '0') }
  if (!open) return <div className="ws-guide closed"><span className="grow muted">{t('ws.guide.' + phase + '.short')}</span><button type="button" className="btn sm ghost" aria-expanded={false} onClick={toggle}>{t('ws.guide.show')}</button></div>
  return (
    <section className="ws-guide" aria-label={t('ws.guide.label')} data-testid="ws-guide">
      <div><b>{t('ws.guide.goalH', { min: planned })}</b>{t('ws.guide.' + phase + '.goal')}</div>
      <div><b>{t('ws.guide.askH')}</b>{t('ws.guide.' + phase + '.ask')}</div>
      <div><b>{t('ws.guide.outH')}</b>{t('ws.guide.' + phase + '.out')}</div>
      <button type="button" className="btn sm ghost" aria-expanded={true} onClick={toggle}>{t('ws.guide.hide')}</button>
    </section>
  )
}
