// Écran « Atelier » (L57) : choisit la vue selon le rôle (éditeur → poste du BA, lecteur → participant), tient le direct,
// le siège du scribe, la séance courante et le fil des phases. La vue projetée est une page à part (Projection.tsx).
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { api } from '../../api'
import type { ScreenProps } from '../../shell/types'
import { useI18n } from '../../i18n'
import { Icon, useToast } from '../../kit'
import { useReadOnly } from '../../collab/readonly'
import { useAuth } from '../../auth/AuthGate'
import { useMobile } from '../../shell/sidePref'
import { RELOAD } from '../../collab/Banners'
import { BaDesk, BaSide } from './BaDesk'
import { BaBoard, ParticipantBoard } from './Board'
import { TimelineView } from './Timeline'
import { RuleCards } from './RuleCards'
import { SourceMatrix } from './Sources'
import { Disagreements } from './Disagreements'
import { Participant } from './Participant'
import { Wrapup } from './Wrapup'
import { KrakieMate, TipBanner } from './Krakie'
import { errText, useAsk, LiveBadge, LoadState, ParticipantsStrip, Timer, useFresh } from './common'
import { BusyCtx, useLive, useOverlay, useResilientLoad } from './live'
import { alertSink, outbox, stableId } from './boardWrites'
import { Superseded } from './optimistic'
import * as vp from './viewPatches'
import type { ActOpts } from './Board'
import { activeOrder, batcher, boardOnlyEvent, pushBubbles, type KrakieBubble, builtinOf, isEchoOf, guideOutKey, phaseName, clockOffset, disagreements, normPhase, remainingNow, scribeNeedsReload, shouldRenewSeat, type LiveEvent, type Phase } from './logic'
import { agendaOf, frozenReason, reopenSession, resumeSession, SessionButtons, SessionDrawer, StatusBanner, statusOf, type DrawerTab } from './Session'
import { AskButton, RequestsBadge, RequestsDesk, useDeskNotice, useRequests } from './Requests'
import { lastEventMark, lastWriteAt, seat, wapi, WorkshopError, type InboxView, type Session, type WorkshopView } from './wapi'
import './workshop.css'

const sidKey = (pid: string) => 'of.ws.sid.' + pid
/** Vues du poste du BA (L58) et vue par défaut de chaque phase Data Therapy. */
type DeskView = 'board' | 'timeline' | 'glossary' | 'disagreements' | 'sources' | 'rules'
const DESK_VIEWS: DeskView[] = ['board', 'timeline', 'glossary', 'disagreements', 'sources', 'rules']
const VIEW_ICON: Record<DeskView, string> = { board: 'note-sticky', timeline: 'timeline', glossary: 'book', disagreements: 'not-equal', sources: 'database', rules: 'scale-balanced' }
const DEFAULT_VIEW: Record<Phase, DeskView> = { framing: 'glossary', discovery: 'board', draft_modeling: 'board', source_mapping: 'sources', rules_capture: 'rules', wrap_up: 'glossary' }
const store = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* indisponible */ } },
}

export function Workshop({ p, setP }: ScreenProps) {
  const pid = p.id
  const { t } = useI18n()
  const toast = useToast()
  const ro = useReadOnly()
  const [askNode, ask] = useAsk()
  const phone = useMobile()   // L58 : sur téléphone, tout le monde participe ; le poste du BA est sur tablette ou ordinateur
  const [mode, setMode] = useState<'ba' | 'participant'>(ro || phone ? 'participant' : 'ba')
  useEffect(() => { if (ro || phone) setMode('participant') }, [ro, phone])
  const [viewBase, setView] = useState<WorkshopView | null>(null)   // lecture du serveur ; `view` = lecture + gestes en cours d'enregistrement (L62)
  const [viewAt, setViewAt] = useState(0)
  const { data: view, ov: vov, pending: vbusy } = useOverlay<WorkshopView>(viewBase, viewAt)
  const tRef = useRef(t); tRef.current = t
  const toastRef = useRef(toast); toastRef.current = toast
  const [alertMsg, setAlertMsg] = useState('')
  const [announce, setAnnounce] = useState('')   // L63 : annonces polies (région `role="status"`) : main reprise par quelqu'un d'autre
  const { user } = useAuth()
  const userRef = useRef(user); userRef.current = user
  useEffect(() => { alertSink.fn = setAlertMsg; return () => { alertSink.fn = null } }, [])
  const [inbox, setInbox] = useState<InboxView | null>(null)
  const [sid, setSid] = useState<string | null>(() => store.get(sidKey(pid)))
  const [selected, setSelected] = useState<string | null>(null)
  const fresh = useFresh()
  const [lastErr, setLastErr] = useState<string | null>(null)
  const [rev, setRev] = useState(0)   // L58 : change à chaque rechargement ; le tableau et la frise se rechargent avec
  const [deskView, setDeskView] = useState<DeskView | null>(null)   // null : vue par défaut de la phase
  const [pView, setPView] = useState<'board' | 'glossary'>('board')
  const [drawer, setDrawer] = useState<DrawerTab | null>(null)   // L60 : tiroir de la séance (déroulé, options, instantanés)
  const [boardRev, setBoardRev] = useState(0)   // L62 : événements du tableau (post-it, gommettes, traits) : seul le tableau est relu, pas tout l'atelier
  const [reqRev, setReqRev] = useState(0)   // L61 : demandes des participants, relues à chaque événement `request.*`
  const [deskOpen, setDeskOpen] = useState(false)
  // L62 : bulles de Krakie (événement `krakie.said`, diffusé par le serveur en mode actif seulement) montrées au mur du participant
  const [bubbles, setBubbles] = useState<{ sid: string | null; list: KrakieBubble[] }>({ sid: null, list: [] })
  const bubbleSeq = useRef(0)

  /** Chargement de l'atelier et de la file ; lève en cas d'échec (reprise par useResilientLoad). */
  const loadAll = useCallback(async () => {
    try {
      const at = Date.now()
      const [v, b] = await Promise.all([wapi.get(pid), wapi.inbox(pid)])
      setView(v); setViewAt(at); setInbox(b); setLastErr(null); setRev(r => r + 1)
    } catch (e) { setLastErr(errText(e)); throw e }
  }, [pid])
  const res = useResilientLoad(loadAll, pid)
  const resReload = res.reload
  const reload = useCallback(async () => { await resReload() }, [resReload])
  // en quittant l'atelier, le shell recharge le projet (les promotions ont changé l'ontologie)
  useEffect(() => () => { dispatchEvent(new Event(RELOAD)) }, [])

  const holds = !!view?.scribe?.you
  const ai = !!view?.settings?.ai_enabled   // L58 : réglage par projet côté serveur (tiroir de Krakie)
  const holdsRef = useRef(holds); holdsRef.current = holds
  const batch = useMemo(() => batcher(() => { void reload() }, 400), [reload])
  useEffect(() => () => batch.cancel(), [batch])
  // DF-L60-05 : une rafale d'événements `request.*` (toute la salle) ne relit la liste qu'une fois par fenêtre de 300 ms
  const reqBatch = useMemo(() => batcher(() => setReqRev(n => n + 1), 300), [])
  useEffect(() => () => reqBatch.cancel(), [reqBatch])
  const boardBatch = useMemo(() => batcher(() => setBoardRev(n => n + 1), 150), [])
  useEffect(() => () => boardBatch.cancel(), [boardBatch])
  const onEvent = useCallback((e: LiveEvent) => {
    const d = (e.data ?? {}) as { id?: string; target?: { id?: string } }
    if (e.type === 'contribution.added' || e.type === 'term.added' || e.type === 'question.added') fresh.mark(d.id)
    if (e.type === 'votes.changed') fresh.mark(d.target?.id)
    if (e.type === 'scribe.taken_over') {   // L63 : la main a été reprise ; l'ancien scribe le sait tout de suite, les autres postes l'entendent (lecteur d'écran compris)
      const d = (e.data ?? {}) as { login?: string; previous?: string }
      if (d.login && d.login !== userRef.current) {
        const lost = !!d.previous && d.previous === userRef.current
        const m = lost ? tRef.current('ws.lostMain', { who: d.login }) : tRef.current('ws.mainTaken', { who: d.login })
        if (lost) { seat.set(pid, null); setAlertMsg(m + ' '); toastRef.current(m, { ms: 9000 }) } else setAnnounce(m + ' ')
      }
      batch.push(); return
    }
    if (e.type.startsWith('request.')) { reqBatch.push(); return }
    if (e.type === 'krakie.said') {
      const said = ((e.data ?? {}) as { bubbles?: unknown }).bubbles
      const s = e.session_id ?? null
      setBubbles(b => ({ sid: s, list: pushBubbles(b.sid === s ? b.list : [], said, Date.now(), () => ++bubbleSeq.current) }))
      return
    }
    if (boardOnlyEvent(e.type, e.data)) { if (!isEchoOf(e.id, lastEventMark())) boardBatch.push(); return }   // l'écho de notre propre geste est déjà à l'écran   // L62 : le tableau se relit seul (une requête), sans relire l'atelier entier
    if (mode === 'participant' || scribeNeedsReload(e.type, holdsRef.current)) batch.push()
  }, [batch, boardBatch, reqBatch, fresh, mode])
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

  /** Écriture d'atelier : erreurs traduites par code ; main perdue → rechargement.
   *  Sans `opts.patch` : comme avant L62, succès → relecture de l'atelier ; le tableau n'est plus relu à la suite (il suit les événements du tableau).
   *  Avec `opts.patch` (L62) : l'effet est visible tout de suite ; la réponse du serveur confirme, un refus retire l'effet et dit pourquoi. */
  const act = useCallback(async (fn: () => Promise<unknown>, ok?: string, opts?: ActOpts) => {
    const pid_ = opts?.key ?? ''
    const id = opts?.patch ? vov.add(pid_ || 'act', opts.patch) : null
    try {
      const r = opts?.key ? await outbox.push(opts.key, fn, opts.last ?? true) : await fn()
      if (id !== null) {
        const now = Date.now(), real = opts?.reconcile?.(r)   // L63 : la réponse du serveur remplace l'objet provisoire (identifiant définitif) sans clignoter
        vov.settle(id, now)
        if (real) { const id2 = vov.add((opts?.key ?? 'act') + ':real', real); vov.settle(id2, now); vov.drop(id) }
      }
      if (ok) toast(ok)
      if (id === null) await reload()   // écriture non optimiste : l'écran attend la relecture (un seul aller-retour : atelier et file en parallèle)
      else batch.push()                // geste optimiste : déjà à l'écran ; relecture groupée, fusionnée avec l'événement du direct
      return true
    } catch (e) {
      if (id !== null) vov.drop(id)   // retour arrière : l'interrupteur, la phase ou la liste reviennent à l'état connu du serveur
      if (e instanceof Superseded) return true
      const m = errText(e)
      toast(m, { ms: 6000 }); setAlertMsg(m + ' ')
      if (e instanceof WorkshopError && (e.code === 'scribe_lost' || e.code === 'scribe_required' || e.code === 'scribe_busy')) { if (e.code === 'scribe_lost') seat.set(pid, null) }
      void reload()
      return false
    }
  }, [pid, reload, toast, batch, vov])
  const refreshProject = useCallback(async () => { try { setP(await api.loadProject(pid)) } catch { /* l'atelier reste utilisable */ } }, [pid, setP])

  /** « Prendre la main » (L63, D-L63-02). Main libre ou inactive : on la prend. Main active chez un autre : confirmation explicite (qui la perd, ce que cela change), puis reprise forcée
   *  (éditeur ou propriétaire seulement ; le serveur répond 403 sinon). Le refus est dit en clair, la reprise est annoncée (alerte lecteur d'écran, message, poste de l'ancien scribe par le direct). */
  const taking = useRef(false)
  const take = async () => {
    if (taking.current) return
    taking.current = true
    try {
      const other = view?.scribe?.active && !view.scribe.you ? view.scribe.login : null
      if (other) {
        const ok = await ask({ message: t('ws.takeQ', { who: other }), ok: t('ws.takeOver') })
        if (!ok) return
      }
      const go = async (force: boolean) => { await api.loadProject(pid); return wapi.claim(pid, force) }   // la reprise forcée exige la version à jour du projet (If-Match)
      let r
      try { r = await go(!!other) }
      catch (e) {
        if (e instanceof WorkshopError && e.code === 'scribe_busy' && !other) {   // quelqu'un a pris la main entre-temps : on redemande, avec confirmation
          const who = (e.body as { login?: string } | null)?.login ?? ''
          if (!(await ask({ message: t('ws.takeQ', { who }), ok: t('ws.takeOver') }))) { await reload(); return }
          r = await go(true)
        } else if (e instanceof WorkshopError && e.status === 409 && (e.code === 'conflict' || e.code === 'version_conflict' || e.code === 'stale_version')) r = await go(!!other)   // projet modifié entre-temps : une relecture, un second essai
        else throw e
      }
      const msg = r.took_from ? t('ws.tookFrom', { who: r.took_from }) : t('ws.tookFree')
      toast(msg, { ms: 6000 }); setAlertMsg(msg + ' ')
      await reload()
    } catch (e) {
      const m = e instanceof WorkshopError && e.status === 403 ? t('ws.takeDenied') : errText(e)
      toast(m, { ms: 8000 }); setAlertMsg(m + ' ')
      void reload()
    } finally { taking.current = false }
  }
  const release = async () => { try { await wapi.release(pid); await reload() } catch (e) { toast(errText(e)) } }

  // L61 : séance courante connue avant tout retour anticipé (les crochets des demandes en dépendent)
  const curSid = view ? ([...view.sessions].sort((a, b) => b.created_at.localeCompare(a.created_at)).find(s => s.id === sid) ?? [...view.sessions].sort((a, b) => b.created_at.localeCompare(a.created_at))[0])?.id ?? null : null
  const rq = useRequests(pid, curSid, rev + reqRev)
  const reloadRq = rq.reload
  const pulse = useDeskNotice(mode === 'ba' ? rq.data : null, deskOpen)
  // L62 : une pause, une reprise ou une clôture efface les bulles de Krakie d'avant
  const curStatus = view?.sessions.find(s => s.id === curSid)?.status ?? 'live'
  useEffect(() => { setBubbles({ sid: null, list: [] }) }, [curStatus, curSid])
  const closeDesk = useCallback(() => setDeskOpen(false), [])

  if (!view) return <div className="page"><LoadState failing={res.failing} nextAt={res.nextAt} message={lastErr} retry={() => void res.retryNow()} /></div>

  const selTerm = view.glossary.find(g => g.id === selected || stableId(g.id) === selected)?.id ?? selected   // L63 : un terme créé garde sa sélection quand son identifiant définitif arrive
  const sessions = [...view.sessions].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const session: Session | undefined = sessions.find(s => s.id === sid) ?? sessions[0]
  const pickSession = (id: string) => { setSid(id); store.set(sidKey(pid), id) }

  if (!session) return <Setup pid={pid} holds={holds} ro={ro} scribeLogin={view.scribe?.active ? view.scribe.login : null} take={() => void take()} act={act} onCreated={pickSession} />

  // L60 : déroulé souple (phases actives dans l'ordre de la séance), statut, cycle de vie optionnel
  const phases = activeOrder(session)
  const curPhase = normPhase(session.phase)
  const phaseIdx = Math.max(0, phases.indexOf(curPhase))
  const curBuiltin = builtinOf(curPhase, agendaOf(session))
  const custom = agendaOf(session).find(a => a.id === curPhase && a.builtin === null)
  const status = statusOf(session)
  const canWrite = holds && status !== 'closed'   // séance close : lecture seule pour tous, scribe compris
  const lifecycle = !!session.lifecycle_enabled
  const deskViews = DESK_VIEWS.filter(v => v !== 'timeline' || lifecycle)
  const dv0: DeskView = deskView ?? (curBuiltin ? DEFAULT_VIEW[curBuiltin] : 'board')
  const dv: DeskView = deskViews.includes(dv0) ? dv0 : 'board'
  const frozen = frozenReason(session, holds && mode === 'ba', t)
  const phaseLabel = (id: string, long = false) => phaseName(id, agendaOf(session), b => t((long ? 'ws.phaseLong.' : 'ws.phase.') + b), t('ws.phaseRemoved'))
  const projUrl = `#/projection/${encodeURIComponent(pid)}/${encodeURIComponent(session.id)}`
  const setPhase = async (ph: string) => { setDeskView(null); await act(() => wapi.updateSession(pid, session.id, { phase: ph }), undefined, { patch: vp.setPhase(session.id, ph), key: 'session:' + session.id + ':phase' }) }
  const resume = () => void resumeSession(act, pid, session, t('ses.resumed'))
  const reopen = () => void ask({ message: t('ses.reopenQ'), ok: t('ses.reopen') }).then(v => { if (v) void reopenSession(act, pid, session, t('ses.reopened')) })
  const timer = (a: 'start' | 'pause' | 'reset') => act(() => wapi.updateSession(pid, session.id, { timer: a }), undefined,
    { patch: vp.setTimer(session.id, a, live.offset, Date.now(), remainingNow(session.timer, session.phase, live.offset, Date.now())), key: 'session:' + session.id + ':timer', last: false })
  const participants = session.participants.length
  const nDis = disagreements(view.glossary, view.open_points).filter(d => !d.point).length
  const viewSwitch = !ro && !phone && <div className="seg ws-viewsw" role="group" aria-label={t('ws.viewAs')}>
    <button type="button" aria-pressed={mode === 'ba'} onClick={() => setMode('ba')}>{t('ws.asBa')}</button>
    <button type="button" aria-pressed={mode === 'participant'} onClick={() => setMode('participant')}>{t('ws.asParticipant')}</button>
  </div>

  return (
    <BusyCtx.Provider value={vbusy}>
    <div className="ws collab-keep" data-testid="ws-screen" data-mode={mode}>
      {askNode}
      <div className="sr" role="alert" aria-atomic="true" data-testid="ws-alert">{alertMsg}</div>
      <div className="sr" role="status" aria-live="polite" aria-atomic="true" data-testid="ws-announce">{announce}</div>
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
        <Timer timer={session.timer} phase={session.phase} offset={live.offset} sub={t('ws.phaseSub', { n: phaseIdx + 1, of: phases.length, min: session.timer.phases[session.phase]?.planned_min ?? 0 })} />
        {/* minuteur de la phase (l'horloge seule) : distinct de la pause de la séance (SessionButtons) */}
        {mode === 'ba' && holds && status === 'live' && <span className="ws-timerbtns" role="group" aria-label={t('ws.timerGroup')}>
          {session.timer.running
            ? <button className="btn sm" type="button" onClick={() => void timer('pause')} data-testid="ws-pause" title={t('ws.pauseTitle')}><Icon name="stopwatch" />{t('ws.pause')}</button>
            : <button className="btn sm" type="button" onClick={() => void timer('start')} data-testid="ws-start" title={t('ws.startTitle')}><Icon name="stopwatch" />{t('ws.start')}</button>}
          <button className="btn sm" type="button" aria-label={t('ws.resetTimer')} title={t('ws.resetTimer')} onClick={() => void timer('reset')}><Icon name="rotate-left" /></button>
        </span>}
        {mode === 'ba' && !ro && <RequestsBadge counts={rq.data?.counts} open={deskOpen} onToggle={() => setDeskOpen(v => !v)} pulse={pulse} />}
        {mode === 'ba' && !ro && <SessionButtons pid={pid} session={session} view={view} holds={holds} act={act} ask={ask} openDrawer={tab => setDrawer(tab ?? 'agenda')} />}
        {mode === 'participant' && phone && !ro && <button className="btn sm" type="button" onClick={() => setDrawer('agenda')} data-testid="ses-open-phone"><Icon name="list-ol" />{t('ses.ag.short')}</button>}
        {mode === 'ba' && (holds
          ? <>
            <span className="ws-seat" role="status" data-testid="ws-seat"><Icon name="pen" />{t('ws.youHold')}</span>
            <button className="btn sm" type="button" onClick={() => void ask({ message: t('ws.releaseQ'), ok: t('ws.release') }).then(v => { if (v) void release() })} title={t('ws.releaseTitle')} data-testid="ws-release">{t('ws.release')}</button>
          </>
          : !ro && <>
            {view.scribe?.active && <span className="ws-seat other" title={t('ws.heldBy', { who: view.scribe.login })}><Icon name="pen" />{t('ws.heldBy', { who: view.scribe.login })}</span>}
            <button className="btn sm primary" type="button" onClick={() => void take()} data-testid="ws-take"><Icon name="pen" />{view.scribe?.active ? t('ws.takeOver') : t('ws.take')}</button>
          </>)}
        <a className="btn sm primary" href={projUrl} target="_blank" rel="noopener" data-testid="ws-open-projection"><Icon name="display" />{t('ws.openProjection')}</a>
        {mode === 'participant' && !ro && viewSwitch}
      </header>
      {phone && !ro && <DeskHint />}
      <StatusBanner session={session} ba={mode === 'ba'} holds={holds} onResume={resume} onReopen={reopen} />
      {drawer && <SessionDrawer pid={pid} view={view} session={session} holds={holds} phone={phone} act={act} ask={ask} rev={rev} tab0={drawer} close={() => setDrawer(null)} take={() => void take()} canTake={mode === 'ba' && !ro} />}
      {mode === 'ba' && deskOpen && <RequestsDesk pid={pid} session={session} data={rq.data} err={rq.err} retry={() => void reloadRq()} holds={holds} act={async (fn, ok) => { const r = await act(fn, ok); await reloadRq(); return r }} close={closeDesk} />}
      {mode === 'participant' && <AskButton pid={pid} view={view} session={session} data={rq.data} reload={reloadRq} />}
      {mode === 'ba' && <nav className="ws-phases" aria-label={t('ws.phases')}>
        {phases.map((ph, i) => (
          <button key={ph} type="button" className={i < phaseIdx ? 'done' : undefined} aria-current={ph === curPhase ? 'step' : undefined} disabled={!canWrite}
            title={phaseLabel(ph, true)} onClick={() => { if (ph !== curPhase) void setPhase(ph) }} data-testid={'ws-phase-' + ph}>
            <span className="n">{i < phaseIdx ? <Icon name="check" /> : i + 1}</span>{phaseLabel(ph)}</button>))}
        {!ro && <button type="button" className="ws-agenda-edit" onClick={() => setDrawer('agenda')} aria-label={t('ses.ag.edit')} title={t('ses.ag.edit')} data-testid="ws-agenda-edit"><Icon name="pen-to-square" /></button>}
        <span className="grow" />
        <label className="ws-aisw" title={t('ws.showReactionsTitle')}>
          <span>{t('ws.showReactions')}</span><button type="button" className="ws-tog" role="switch" aria-busy={vbusy.has('session:' + session.id + ':show_reactions') || undefined} aria-checked={!!session.show_reactions} aria-label={t('ws.showReactionsTitle')} disabled={!canWrite} data-testid="ws-show-reactions"
            onClick={() => { const on = !session.show_reactions; void act(() => wapi.updateSession(pid, session.id, { show_reactions: on }), undefined, { patch: vp.setSessionFields(session.id, { show_reactions: on }), key: 'session:' + session.id + ':show_reactions' }) }} /></label>
        {viewSwitch}
        {curBuiltin !== 'wrap_up' && <div className="ws-views" role="group" aria-label={t('ws.deskViews')}>
          {deskViews.map(v => <button key={v} type="button" aria-pressed={dv === v} onClick={() => setDeskView(v)} title={t('ws.view.' + v)} aria-label={t('ws.view.' + v)} data-testid={'ws-view-' + v}><Icon name={VIEW_ICON[v]} /><span className="lbl">{t('ws.view.' + v)}</span>{v === 'disagreements' && nDis > 0 && <span className="ws-count hot" aria-label={t('dz.nOpen', { n: nDis })}>{nDis}</span>}</button>)}
        </div>}
      </nav>}
      {mode === 'ba' && <PhaseGuide phase={curBuiltin} lifecycle={lifecycle} custom={custom ? { name: phaseLabel(curPhase, true), instruction: custom.instruction } : null} planned={session.timer.phases[session.phase]?.planned_min ?? 0} />}
      {mode === 'ba' && status !== 'closed' && <TipBanner pid={pid} session={session} scribe={canWrite} />}
      {mode === 'ba' && status === 'live' && session.timer.break?.due && session.timer.break.applicable !== false && <div className="notice soon ws-break" role="status" data-testid="ws-break"><Icon name="mug-hot" />{t('ws.breakDue', { min: session.timer.break.minutes, every: session.timer.break.every_min })}</div>}
      {mode === 'ba' && !holds && !ro && status !== 'closed' && <div className="notice soon" style={{ margin: '10px 12px 0' }} role="status"><Icon name="circle-info" />{view.scribe?.active ? t('ws.watching', { who: view.scribe.login }) : t('ws.takeHint')}</div>}
      {res.failing && <div className="notice warn" style={{ margin: '10px 12px 0' }} role="status" data-testid="ws-stale"><Icon name="triangle-exclamation" /><span className="grow">{t('ws.stale')}</span><button className="btn sm" type="button" onClick={() => void res.retryNow()}>{t('ws.retry')}</button></div>}
      {live.mode === 'stopped' && <div className="notice error" style={{ margin: '10px 12px 0' }} role="alert">{t('ws.accessLost')}</div>}
      {mode === 'ba' && curBuiltin === 'wrap_up'
        ? <Wrapup pid={pid} p={p} view={view} session={session} />
        : mode === 'ba' && dv === 'board'
          ? <BaBoard pid={pid} view={view} session={session} rev={rev + boardRev} scribe={canWrite} act={act}
            aside={<BaSide pid={pid} p={p} view={view} inbox={inbox} session={session} scribe={canWrite} ai={ai} act={act} reload={reload} refreshProject={refreshProject} fresh={fresh} selected={selTerm} setSelected={id => { setSelected(id); setDeskView('glossary') }} />} />
        : mode === 'ba' && dv === 'sources'
          ? <SourceMatrix pid={pid} session={session} rev={rev} scribe={canWrite} act={act} glossary={view.glossary} />
        : mode === 'ba' && dv === 'disagreements'
          ? <Disagreements pid={pid} view={view} session={session} scribe={canWrite} act={act} />
        : mode === 'ba' && dv === 'rules'
          ? <RuleCards pid={pid} view={view} session={session} scribe={canWrite} act={act} />
        : mode === 'ba' && dv === 'timeline'
          ? <TimelineView pid={pid} session={session} rev={rev + boardRev} scribe={canWrite} act={act}
            aside={<BaSide pid={pid} p={p} view={view} inbox={inbox} session={session} scribe={canWrite} ai={ai} act={act} reload={reload} refreshProject={refreshProject} fresh={fresh} selected={selTerm} setSelected={id => { setSelected(id); setDeskView('glossary') }} />} />
        : mode === 'ba'
          ? <BaDesk pid={pid} p={p} view={view} inbox={inbox} session={session} scribe={canWrite} ai={ai} act={act} reload={reload} refreshProject={refreshProject} fresh={fresh} selected={selTerm ?? (session.focus?.kind === 'term' ? session.focus.id : null)} setSelected={setSelected} />
          : <>
            {/* cadre pour le participant (revue scout U4) : la phase, la question posée au groupe, la durée prévue */}
            <section className="ws-pframe" aria-label={t('ws.pframe.label')} data-testid="ws-pframe">
              <b>{t('ws.pj.phaseOf', { n: phaseIdx + 1, of: phases.length })} · {phaseLabel(curPhase, true)}</b>
              <span className="muted">{t('ws.guide.goalH', { min: session.timer.phases[session.phase]?.planned_min ?? 0 })}</span>
              <p>{curBuiltin ? t('ws.guide.' + curBuiltin + '.ask') : custom?.instruction}</p>
            </section>
            <div className="ws-pviews"><div className="ws-views" role="group" aria-label={t('ws.deskViews')}>
              <button type="button" aria-pressed={pView === 'board'} onClick={() => setPView('board')} data-testid="ws-pview-board"><Icon name="note-sticky" />{t('ws.view.board')}</button>
              <button type="button" aria-pressed={pView === 'glossary'} onClick={() => setPView('glossary')} data-testid="ws-pview-glossary"><Icon name="book" />{t('ws.view.glossaryQ')}</button>
            </div></div>
            {pView === 'board' ? <ParticipantBoard pid={pid} session={session} rev={rev + boardRev} reload={reload} frozen={frozen}
              krakie={<KrakieMate session={session} bubbles={!bubbles.sid || bubbles.sid === session.id ? bubbles.list : []} ai={ai} />} />
              : <Participant pid={pid} view={view} inbox={inbox} session={session} reload={reload} fresh={fresh} frozen={frozen} phaseLabel={phaseLabel(curPhase)} />}
          </>}
    </div>
    </BusyCtx.Provider>
  )
}

/** Première séance : titre, date, objectif, participants (prénom et rôle seulement). */
function Setup({ pid, holds, ro, scribeLogin, take, act, onCreated }: { pid: string; holds: boolean; ro: boolean; scribeLogin: string | null; take: () => void; act: (fn: () => Promise<unknown>, ok?: string) => Promise<boolean>; onCreated: (id: string) => void }) {
  const { t } = useI18n()
  const [title, setTitle] = useState(''), [date, setDate] = useState(() => new Date().toISOString().slice(0, 10)), [objective, setObjective] = useState(''), [people, setPeople] = useState('')
  const nPeople = people.split('\n').filter(l => l.trim()).length
  if (ro) return <div className="ws-setup"><div className="empty"><b>{t('ws.noSession')}</b>{t('ws.noSessionReader')}</div></div>
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const participants = people.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [first_name, ...role] = l.split(/\s+[-–—,:]\s+|,\s*/); return { first_name: first_name.trim(), role: role.join(' ').trim() } })
    await act(async () => { const s = await wapi.createSession(pid, { title: title.trim(), date: date || null, objective: objective.trim(), participants }); onCreated(s.id) })
  }
  return (
    <form className="ws-setup ws" onSubmit={submit} data-testid="ws-setup">
      <h1 style={{ fontSize: 20 }}>{t('ws.setupTitle')}</h1>
      <p className="muted" style={{ margin: 0 }}>{t('ws.setupIntro')}</p>
      {!holds && <div className="notice soon"><Icon name="pen" /><span className="grow">{scribeLogin ? t('ws.heldBy', { who: scribeLogin }) : t('ws.takeHint')}</span>
        <button className="btn sm primary" type="button" onClick={() => take()} data-testid="ws-take">{scribeLogin ? t('ws.takeOver') : t('ws.take')}</button></div>}
      <label className="f"><span>{t('ws.s.title')}</span><input type="text" value={title} onChange={e => setTitle(e.target.value)} required maxLength={200} data-testid="ws-s-title" /></label>
      <label className="f"><span>{t('ws.s.date')}</span><input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="f"><span>{t('ws.s.objective')}</span><textarea value={objective} onChange={e => setObjective(e.target.value)} rows={2} maxLength={1000} /></label>
      <label className="f"><span>{t('ws.s.people')}</span><textarea value={people} onChange={e => setPeople(e.target.value)} rows={4} placeholder={t('ws.s.peoplePh')} /></label>
      {nPeople > 6 && <div className="notice soon" role="status" data-testid="ws-s-over"><Icon name="circle-info" />{t('pa.over', { n: nPeople, max: 6 })} {t('pa.soft')}</div>}
      <small className="muted">{t('pa.setupRoles')}</small>
      <small className="muted">{t('ws.s.privacy')}</small>
      <div><button className="btn primary" type="submit" disabled={!holds || !title.trim()} data-testid="ws-s-create"><Icon name="play" />{t('ws.s.create')}</button></div>
    </form>
  )
}

/** Téléphone (L58) : l'éditeur participe comme les autres ; le poste du BA est annoncé sur tablette ou ordinateur. Masquable. */
function DeskHint() {
  const { t } = useI18n()
  const [gone, setGone] = useState(() => { try { return sessionStorage.getItem('of.ws.deskhint') === '1' } catch { return false } })
  if (gone) return null
  return (
    <div className="ws-deskhint" role="note" data-testid="ws-desk-hint">
      <Icon name="tablet-screen-button" /><span className="grow">{t('ws.deskHint')}</span>
      <button type="button" className="btn ghost iconly" aria-label={t('common.close')} onClick={() => { try { sessionStorage.setItem('of.ws.deskhint', '1') } catch { /* indisponible */ } setGone(true) }}><Icon name="xmark" /></button>
    </div>
  )
}

/** Consigne de la phase (revue scout it1) : objectif, question à poser au groupe, ce qu'on doit avoir en sortant ; repliable. */
function PhaseGuide({ phase, planned, custom, lifecycle }: { phase: string | null; planned: number; custom?: { name: string; instruction: string } | null; lifecycle: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(() => store.get('of.ws.guide') !== '0')
  const toggle = () => { const v = !open; setOpen(v); store.set('of.ws.guide', v ? null : '0') }
  // L60 : phase personnalisée du déroulé : sa consigne tient lieu de guide
  if (!phase) return (
    <section className="ws-guide custom" aria-label={t('ws.guide.label')} data-testid="ws-guide">
      <div><b>{t('ws.guide.goalH', { min: planned })}</b>{custom?.name}</div>
      <div><b>{t('ses.ag.instr')}</b>{custom?.instruction || t('ses.ag.noInstr')}</div>
    </section>)
  if (!open) return <div className="ws-guide closed"><span className="grow muted">{t('ws.guide.' + phase + '.short')}</span><button type="button" className="btn sm ghost" aria-expanded={false} onClick={toggle}>{t('ws.guide.show')}</button></div>
  return (
    <section className="ws-guide" aria-label={t('ws.guide.label')} data-testid="ws-guide">
      <div><b>{t('ws.guide.goalH', { min: planned })}</b>{t('ws.guide.' + phase + '.goal')}</div>
      <div><b>{t('ws.guide.askH')}</b>{t('ws.guide.' + phase + '.ask')}</div>
      <div><b>{t('ws.guide.outH')}</b>{t(guideOutKey(phase, lifecycle))}</div>
      <button type="button" className="btn sm ghost" aria-expanded={true} onClick={toggle}>{t('ws.guide.hide')}</button>
    </section>
  )
}
