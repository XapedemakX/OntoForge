// Séance (L60, journal/L60/contrat.md §1 à §3) : pause et reprise, clôture avec résumé, réouverture, instantanés (liste et
// consultation en lecture seule), déroulé souple (modèles, activer, réordonner au glisser ou au clavier, durées, libellés,
// trois phases personnalisées au plus) et réglage « cycle de vie des concepts ». La pause de la SÉANCE (tout le monde arrête
// d'écrire) est distincte de la pause du MINUTEUR de phase (l'horloge seule) : libellés et icônes différents.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n'
import { Icon, useToast } from '../../kit'
import { errText, useAsk, useDialog, type AskOpts } from './common'
import { useBusy, useWorkshopFetch } from './live'
import { agendaBody, agendaMinutes, agendaProblem, AGENDA_LIMITS, AGENDA_TEMPLATES, defaultAgenda, fmtDay, markerIds, moveItem, phaseName, type AgendaPhase, type AgendaTemplate, type SessionStatus } from './logic'
import { NeLegend, Wall } from './Board'
import { StatusChip } from './common'
import { inflight } from './requests'
import * as vp from './viewPatches'
import { wapi, type AttachReply, type Session, type Snapshot, type SnapshotMeta, type WorkshopView } from './wapi'

export type { ActOpts } from './Board'
export type Act = import('./Board').Act
const sKey = (id: string, f: string) => 'session:' + id + ':' + f
type Ask = (o: AskOpts) => Promise<string | null>

/** Garde commune au bouton de la barre et au bandeau (revue L60, DF-L60-04) : un double clic sur « Reprendre » ou « Rouvrir » ne
 *  part qu'une fois ; le second appel répondrait `session_bad_transition` et afficherait une erreur après le message de succès. */
export const sessionGuard = inflight()
export const resumeSession = (act: Act, pid: string, session: Session, ok: string) => sessionGuard.run('resume:' + session.id, () => act(() => wapi.resume(pid, session.id), ok, { patch: vp.setSessionFields(session.id, { status: 'live' }), key: sKey(session.id, 'status'), last: false }))
export const reopenSession = (act: Act, pid: string, session: Session, ok: string) => sessionGuard.run('reopen:' + session.id, () => act(() => wapi.reopen(pid, session.id), ok))

export const statusOf = (s: Pick<Session, 'status'> | null | undefined): SessionStatus => s?.status ?? 'live'
/** Déroulé de la séance : celui du serveur, sinon les six phases (séance d'avant L60). */
export const agendaOf = (s: Session): AgendaPhase[] => (s.agenda?.length ? s.agenda : defaultAgenda(s.timer))

/** Libellé d'une phase dans la langue de l'écran (renommée, personnalisée ou par défaut). */
export function usePhaseLabel(session: Session | undefined) {
  const { t } = useI18n()
  const agenda = session ? agendaOf(session) : null
  return (id: string, long = false) => phaseName(id, agenda, b => t((long ? 'ws.phaseLong.' : 'ws.phase.') + b), t('ws.phaseRemoved'))
}

// ---- boutons de la barre de séance ------------------------------------------------------------------------------------------
export function SessionButtons({ pid, session, view, holds, act, ask, openDrawer }: {
  pid: string; session: Session; view: WorkshopView; holds: boolean; act: Act; ask: Ask; openDrawer: (tab?: DrawerTab) => void
}) {
  const { t } = useI18n()
  const toast = useToast()
  const st = statusOf(session)
  const [closing, setClosing] = useState(false)
  const pause = async () => {
    const msg = await ask({ message: t('ses.pauseQ'), input: true, allowEmpty: true, max: 200, placeholder: t('ses.pauseMsgPh'), ok: t('ses.pause') })
    if (msg === null) return
    await act(() => wapi.pause(pid, session.id, msg.trim() || undefined), t('ses.paused'), { patch: vp.setSessionFields(session.id, { status: 'paused', pause_message: msg.trim() }), key: sKey(session.id, 'status'), last: false })
  }
  const snap = async () => {
    const label = await ask({ message: t('ses.snapQ'), input: true, allowEmpty: true, max: 120, placeholder: t('ses.snapPh'), ok: t('ses.snapTake') })
    if (label === null) return
    await act(() => wapi.takeSnapshot(pid, session.id, label.trim() || undefined), t('ses.snapDone'))
  }
  return (
    <div className="ses-btns" role="group" aria-label={t('ses.group')} data-testid="ses-buttons">
      {holds && st === 'live' && <button className="btn sm" type="button" onClick={() => void pause()} data-testid="ses-pause" title={t('ses.pauseTitle')}><Icon name="circle-pause" />{t('ses.pause')}</button>}
      {holds && st === 'paused' && <button className="btn sm primary" type="button" onClick={() => void resumeSession(act, pid, session, t('ses.resumed'))} data-testid="ses-resume"><Icon name="circle-play" />{t('ses.resume')}</button>}
      {holds && st === 'closed' && <button className="btn sm primary" type="button" onClick={() => void ask({ message: t('ses.reopenQ'), ok: t('ses.reopen') }).then(v => { if (v) void reopenSession(act, pid, session, t('ses.reopened')) })} data-testid="ses-reopen"><Icon name="lock-open" />{t('ses.reopen')}</button>}
      {holds && <button className="btn sm" type="button" onClick={() => void snap()} data-testid="ses-snap" title={t('ses.snapTitle')}><Icon name="camera" /><span className="lbl">{t('ses.snap')}</span></button>}
      {holds && st !== 'closed' && <button className="btn sm" type="button" onClick={() => setClosing(true)} data-testid="ses-close"><Icon name="flag-checkered" /><span className="lbl">{t('ses.close')}</span></button>}
      <button className="btn sm" type="button" onClick={() => openDrawer()} data-testid="ses-open" title={t('ses.drawerTitle')}><Icon name="sliders" /><span className="lbl">{t('ses.settings')}</span></button>
      {closing && createPortal(<CloseDialog view={view} session={session} done={async label => {
        setClosing(false)
        if (label === null) return
        let res: { dropped: string[] } | null = null
        const ok = await act(async () => { res = await wapi.close(pid, session.id, label || undefined) })
        if (ok) toast(t('ses.closedToast') + ((res as { dropped: string[] } | null)?.dropped?.length ? ' ' + t('ses.closedDropped', { n: (res as unknown as { dropped: string[] }).dropped.length }) : ''), { ms: 7000 })
      }} />, document.querySelector('.ws') ?? document.body)}
    </div>
  )
}

/** Clôture : confirmation avec le résumé de la séance (phases, termes, post-it, désaccords, points ouverts), libellé facultatif. */
function CloseDialog({ view, session, done }: { view: WorkshopView; session: Session; done: (label: string | null) => void }) {
  const { t } = useI18n()
  const ref = useRef<HTMLFormElement>(null)
  const [label, setLabel] = useState('')
  useDialog(ref, () => done(null))
  const here = (o: { origin?: { session_id: string | null } }) => o.origin?.session_id === session.id
  const order = session.timer.order ?? agendaOf(session).filter(a => a.enabled).map(a => a.id ?? '')
  const idx = Math.max(0, order.indexOf(session.phase))
  const terms = view.glossary.filter(here)
  const rows: [string, string | number][] = [
    [t('ses.sum.phase'), t('ses.sum.phaseOf', { n: idx + 1, of: order.length })],
    [t('ses.sum.terms'), terms.length],
    [t('ses.sum.validated'), terms.filter(x => x.status === 'validated').length],
    [t('ses.sum.questions'), view.questions.filter(here).length],
    [t('ses.sum.rules'), view.rules.filter(here).length],
    [t('ses.sum.openPoints'), view.open_points.filter(p => p.status === 'open' && here(p)).length],   // DF-L60-12 : compté sur la séance, comme les termes et les questions
    [t('ses.sum.disagreements'), (view.disagreements ?? []).filter(d => d.session_id === session.id && d.status === 'open').length],
  ]
  return (
    <div className="ws-ask-back" onMouseDown={e => { if (e.target === e.currentTarget) done(null) }}>
      <form className="ws-ask ses-close" role="dialog" aria-modal="true" aria-labelledby="ses-c-h" ref={ref} data-testid="ses-close-dialog"
        onSubmit={e => { e.preventDefault(); done(label.trim()) }}>
        <h2 id="ses-c-h"><Icon name="flag-checkered" />{t('ses.closeTitle', { title: session.title })}</h2>
        <dl className="ses-sum" data-testid="ses-close-summary">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className="muted">{t('ses.closeExplain')}</p>
        <label className="f"><span>{t('ses.closeLabel')}</span><input type="text" value={label} maxLength={120} placeholder={t('ses.closeLabelPh')} onChange={e => setLabel(e.target.value)} data-testid="ses-close-label" /></label>
        <div className="acts">
          <button type="button" className="btn" onClick={() => done(null)}>{t('common.cancel')}</button>
          <button type="submit" className="btn danger" data-testid="ses-close-ok"><Icon name="flag-checkered" />{t('ses.closeOk')}</button>
        </div>
      </form>
    </div>
  )
}

// ---- bandeaux d'état --------------------------------------------------------------------------------------------------------
/** Bandeau d'état de la séance (pause, clôture), différent pour le BA et pour le participant. */
export function StatusBanner({ session, ba, holds, onResume, onReopen }: { session: Session; ba: boolean; holds: boolean; onResume: () => void; onReopen: () => void }) {
  const { t, lang } = useI18n()
  const st = statusOf(session)
  if (st === 'live') return null
  if (st === 'paused') return (
    <div className="ses-banner paused" role="status" data-testid="ses-banner-paused">
      <Icon name="circle-pause" /><div className="grow"><b>{t('ses.bannerPaused')}</b>
        <span>{ba ? t('ses.bannerPausedBa') : (session.pause_message || t('ses.bannerPausedP'))}</span></div>
      {ba && holds && <button className="btn sm primary" type="button" onClick={onResume}><Icon name="circle-play" />{t('ses.resume')}</button>}
    </div>)
  const at = session.closed_at ? fmtDay(session.closed_at.slice(0, 10), lang) : ''
  return (
    <div className="ses-banner closed" role="status" data-testid="ses-banner-closed">
      <Icon name="lock" /><div className="grow"><b>{at ? t('ses.bannerClosedAt', { at }) : t('ses.bannerClosed')}</b>
        <span>{ba ? t('ses.bannerClosedBa') : t('ses.bannerClosedP')}</span></div>
      {ba && holds && <button className="btn sm" type="button" onClick={onReopen}><Icon name="lock-open" />{t('ses.reopen')}</button>}
    </div>)
}
/** Raison d'écriture impossible pour un participant (séance en pause ou close), ou null. */
export function frozenReason(session: Session, holds: boolean, t: (k: string, p?: Record<string, string | number>) => string): string | null {
  const st = statusOf(session)
  if (st === 'closed') return t('ses.frozenClosed')
  if (st === 'paused' && !holds) return session.pause_message ? t('ses.frozenPausedMsg', { message: session.pause_message }) : t('ses.frozenPaused')
  return null
}

// ---- tiroir de la séance ----------------------------------------------------------------------------------------------------
export type DrawerTab = 'agenda' | 'options' | 'snapshots'
export function SessionDrawer({ pid, view, session, holds, phone, act, ask, rev, tab0 = 'agenda', close, take, canTake = false }: {
  pid: string; view: WorkshopView; session: Session; holds: boolean; phone: boolean; act: Act; ask: Ask; rev: number; tab0?: DrawerTab; close: () => void; take: () => void
  canTake?: boolean   // L63 : « Prendre la main » seulement pour un éditeur au poste du BA (ni lecteur, ni poste participant, ni jeton de place)
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  const [tab, setTab] = useState<DrawerTab>(tab0)
  useDialog(ref, close)
  const st = statusOf(session)
  const canEdit = holds && st !== 'closed'
  const tabs: DrawerTab[] = phone ? ['agenda'] : ['agenda', 'options', 'snapshots']
  return (
    <>
      <div className="kk-backdrop" onClick={close} />
      <div className="kk-drawer ses-drawer" role="dialog" aria-modal="true" aria-labelledby="ses-d-h" ref={ref} data-testid="ses-drawer">
        <div className="dh"><Icon name="sliders" /><div className="grow"><h2 id="ses-d-h">{t('ses.drawerTitle')}</h2><small className="muted">{session.title}</small></div>
          <button type="button" className="btn ghost iconly" aria-label={t('common.close')} onClick={close}><Icon name="xmark" /></button></div>
        {tabs.length > 1 && <div className="ses-tabs" role="tablist" aria-label={t('ses.drawerTitle')}>
          {tabs.map(k => <button key={k} type="button" role="tab" id={'ses-tab-' + k} aria-selected={tab === k} aria-controls={'ses-pane-' + k} onClick={() => setTab(k)}
            onKeyDown={e => { const i = tabs.indexOf(k); if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setTab(n); document.getElementById('ses-tab-' + n)?.focus() } }}
            tabIndex={tab === k ? 0 : -1} data-testid={'ses-tab-' + k}>{t('ses.tab.' + k)}</button>)}
        </div>}
        <div className="ses-db" role={tabs.length > 1 ? 'tabpanel' : undefined} id={'ses-pane-' + tab} aria-labelledby={tabs.length > 1 ? 'ses-tab-' + tab : undefined}>
          {!holds && st !== 'closed' && !(view.scribe?.you) && (canTake
            ? <div className="notice soon" role="status"><Icon name="pen" /><span className="grow">{t('ses.needPen')}</span>
              <button className="btn sm primary" type="button" onClick={take} data-testid="ses-take">{view.scribe?.active ? t('ws.takeOver') : t('ws.take')}</button></div>
            : <div className="notice soon" role="status" data-testid="ses-needpen-ro"><Icon name="eye" /><span className="grow">{t('ses.readOnlyHint')}</span></div>)}
          {st === 'closed' && <div className="notice soon" role="status"><Icon name="lock" />{t('ses.closedRo')}</div>}
          {tab === 'agenda' && (phone ? <AgendaRead pid={pid} session={session} holds={canEdit} act={act} />
            : <AgendaEditor pid={pid} view={view} session={session} canEdit={canEdit} act={act} ask={ask} />)}
          {tab === 'options' && <Options pid={pid} view={view} session={session} canEdit={canEdit} act={act} ask={ask} />}
          {tab === 'snapshots' && <Snapshots pid={pid} session={session} holds={holds} act={act} ask={ask} rev={rev} />}
        </div>
        <div className="df"><button type="button" className="btn" onClick={close}>{t('common.close')}</button></div>
      </div>
    </>
  )
}

// ---- options de la séance : cycle de vie des concepts ------------------------------------------------------------------------
function Options({ pid, view, session, canEdit, act, ask }: { pid: string; view: WorkshopView; session: Session; canEdit: boolean; act: Act; ask: Ask }) {
  const { t } = useI18n()
  const busy = useBusy()
  const on = !!session.lifecycle_enabled
  const strict = session.strict_scope !== false   // L63 : « projection stricte » active par défaut (D-L63-01)
  const orph = view.orphans
  const attach = async () => {
    const n = orph?.count ?? 0
    if (!(await ask({ message: t('ses.opt.attachQ', { n, title: session.title }), ok: t('ses.opt.attach') }))) return
    await act(() => wapi.attachOrphans(pid, session.id), t('ses.opt.attached', { n }),
      { patch: vp.attachOrphans(session.id), key: sKey(session.id, 'attach'), last: false, reconcile: (r: AttachReply) => vp.attachOrphans(session.id, r) })
  }
  return (
    <>
    <section className="ses-scope" aria-labelledby="ses-s-h" data-testid="ses-scope">
      <h3 id="ses-s-h"><Icon name="filter" />{t('ses.opt.scopeH')}</h3>
      <div className="kk-cap"><span><b id="ses-scope-l">{t('ses.opt.scope')}</b><small>{t('ses.opt.scopeWhy')}</small></span>
        <button type="button" className="ws-tog" role="switch" aria-checked={strict} aria-labelledby="ses-scope-l" disabled={!canEdit} data-testid="ses-strict"
          aria-busy={busy.has(sKey(session.id, 'strict_scope')) || undefined}
          onClick={() => void act(() => wapi.updateSession(pid, session.id, { strict_scope: !strict }), t(strict ? 'ses.opt.scopeOffDone' : 'ses.opt.scopeOnDone'), { patch: vp.setSessionFields(session.id, { strict_scope: !strict }), key: sKey(session.id, 'strict_scope') })} /></div>
      <p className="muted ses-hint">{strict ? t('ses.opt.scopeOnSub') : t('ses.opt.scopeOffSub')}{!canEdit && ' ' + t('ses.opt.scopeRo')}</p>
      {strict && !!orph && orph.count > 0 && <div className="notice soon ses-orph" role="status" data-testid="ses-orphans"><Icon name="eye-slash" />
        <span className="grow">{t(orph.count === 1 ? 'ses.opt.orphansOne' : 'ses.opt.orphans', { n: orph.count })}<small className="muted"> {t('ses.opt.orphansDetail', { a: orph.no_session, b: orph.deleted_session })}</small></span>
        <button type="button" className="btn sm" disabled={!canEdit} onClick={() => void attach()} data-testid="ses-attach">{t('ses.opt.attach')}</button></div>}
    </section>
    <section className="ses-opts" aria-labelledby="ses-o-h">
      <h3 id="ses-o-h"><Icon name="arrows-spin" />{t('ses.opt.lcH')}</h3>
      <div className="kk-cap"><span><b id="ses-lc-l">{t('ses.opt.lc')}</b><small>{t('ses.opt.lcWhy')}</small></span>
        <button type="button" className="ws-tog" role="switch" aria-checked={on} aria-labelledby="ses-lc-l" disabled={!canEdit} data-testid="ses-lifecycle"
          aria-busy={busy.has(sKey(session.id, 'lifecycle_enabled')) || undefined}
          onClick={() => void act(() => wapi.updateSession(pid, session.id, { lifecycle_enabled: !on }), t(on ? 'ses.opt.lcOffDone' : 'ses.opt.lcOnDone'), { patch: vp.setSessionFields(session.id, { lifecycle_enabled: !on }), key: sKey(session.id, 'lifecycle_enabled') })} /></div>
      <p className="muted ses-hint">{on ? t('ses.opt.lcOnSub') : t('ses.opt.lcOffSub')}</p>
    </section>
    </>
  )
}

// ---- déroulé : lecture et changement de phase (téléphone) --------------------------------------------------------------------
function AgendaRead({ pid, session, holds, act }: { pid: string; session: Session; holds: boolean; act: Act }) {
  const { t } = useI18n()
  const label = usePhaseLabel(session)
  const list = agendaOf(session)
  return (
    <section aria-labelledby="ses-ar-h" data-testid="ses-agenda-read">
      <h3 id="ses-ar-h"><Icon name="list-ol" />{t('ses.ag.title')}</h3>
      <p className="notice soon ses-phone" role="note" data-testid="ses-agenda-phone"><Icon name="tablet-screen-button" />{t('ses.ag.phone')}</p>
      <ol className="ses-ar">
        {list.map(a => { const id = a.id ?? ''; const cur = id === session.phase
          return <li key={id} className={(a.enabled ? '' : 'off') + (cur ? ' cur' : '')}>
            <span className="grow"><b>{label(id, true)}</b><small>{a.enabled ? t('ses.ag.min', { n: a.planned_min }) : t('ses.ag.disabled')}</small></span>
            {cur ? <span className="ses-cur">{t('ses.ag.current')}</span>
              : a.enabled && <button type="button" className="btn sm" disabled={!holds} onClick={() => void act(() => wapi.updateSession(pid, session.id, { phase: id }), undefined, { patch: vp.setPhase(session.id, id), key: sKey(session.id, 'phase') })} data-testid={'ses-go-' + id}>{t('ses.ag.go')}</button>}
          </li> })}
      </ol>
    </section>
  )
}

// ---- déroulé : éditeur (tablette, ordinateur) ---------------------------------------------------------------------------------
function AgendaEditor({ pid, view, session, canEdit, act, ask }: { pid: string; view: WorkshopView; session: Session; canEdit: boolean; act: Act; ask: Ask }) {
  const { t } = useI18n()
  const server = useMemo(() => agendaOf(session), [session])
  const [list, setList] = useState<AgendaPhase[]>(server)
  const [dirty, setDirty] = useState(false)
  const [base, setBase] = useState(server)
  if (server !== base && !dirty) { setBase(server); setList(server) }   // changé par le serveur, rien en cours de saisie
  const lim = { ...AGENDA_LIMITS, ...((view.limits as { agenda?: Partial<typeof AGENDA_LIMITS> }).agenda ?? {}) }
  const nCustom = list.filter(a => a.builtin === null).length
  const problem = agendaProblem(list, session.phase, lim)
  const [live, setLive] = useState('')   // annonce des déplacements (lecteur d'écran)
  const edit = (i: number, patch: Partial<AgendaPhase>) => { setList(l => l.map((a, j) => (j === i ? { ...a, ...patch } : a))); setDirty(true) }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length || from === to) return
    setList(l => moveItem(l, from, to)); setDirty(true)
    setLive(t('ses.ag.moved', { name: nameOf(list[from]), n: to + 1, of: list.length }))
  }
  const nameOf = (a: AgendaPhase) => a.label.trim() || (a.builtin ? t('ws.phaseLong.' + a.builtin) : t('ses.ag.newPhase'))
  const save = async () => { if (problem) return; if (await act(() => wapi.updateSession(pid, session.id, { agenda: agendaBody(list) }), t('ses.ag.saved'))) setDirty(false) }
  const template = async (id: AgendaTemplate) => {
    const v = await ask({ message: t('ses.ag.tplQ', { name: t('ses.tpl.' + id) }), ok: t('ses.ag.tplApply') })
    if (!v) return
    if (await act(() => wapi.updateSession(pid, session.id, { agenda_template: id }), t('ses.ag.tplDone', { name: t('ses.tpl.' + id) }))) setDirty(false)
  }
  const add = () => { setList(l => [...l, { builtin: null, label: '', enabled: true, planned_min: 15, instruction: '', tmp: 'new-' + Date.now().toString(36) + l.length }]); setDirty(true) }
  // glisser au pointeur (souris, doigt, stylet) sur la poignée ; la ligne visée est lue sous le pointeur, une fois par image
  const rows = useRef<(HTMLLIElement | null)[]>([])
  const [drag, setDrag] = useState<number | null>(null)
  const raf = useRef<number | null>(null)
  const stopDrag = useRef<(() => void) | null>(null)
  // DF-L60-09 : si le tiroir se ferme en plein glisser (Échap), les écouteurs de la fenêtre sont retirés
  useEffect(() => () => { if (raf.current !== null) cancelAnimationFrame(raf.current); stopDrag.current?.() }, [])
  // écoute sur la fenêtre pendant le glisser (souris, doigt, stylet) : ne dépend ni de la capture du pointeur ni du rendu
  const dragRef = useRef<number | null>(null)
  const listRef = useRef(list); listRef.current = list
  const onDown = (i: number) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (!canEdit || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.preventDefault()
    dragRef.current = i; setDrag(i)
    const move = (ev: PointerEvent) => {
      const y = ev.clientY
      if (raf.current !== null) return
      raf.current = requestAnimationFrame(() => {
        raf.current = null
        const from = dragRef.current; if (from === null) return
        const to = rows.current.findIndex(r => { if (!r) return false; const b = r.getBoundingClientRect(); return y >= b.top && y <= b.bottom })
        if (to >= 0 && to !== from) { setList(l => moveItem(l, from, to)); setDirty(true); dragRef.current = to; setDrag(to) }
      })
    }
    const up = () => {
      stopDrag.current = null
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up)
      const at = dragRef.current; dragRef.current = null; setDrag(null)
      if (at !== null) { const a = listRef.current[at]; if (a) setLive(t('ses.ag.moved', { name: nameOf(a), n: at + 1, of: listRef.current.length })) }
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
    stopDrag.current = up
  }
  const onKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault(); const to = i + (e.key === 'ArrowUp' ? -1 : 1); move(i, to)
      requestAnimationFrame(() => rows.current[to]?.querySelector<HTMLButtonElement>('.ses-grip')?.focus())
    }
  }
  const tpls = (view.agenda_templates?.length ? view.agenda_templates.map(x => x.id) : [...AGENDA_TEMPLATES]) as AgendaTemplate[]
  const total = agendaMinutes(list)
  return (
    <div className="ses-ag" data-testid="ses-agenda">
      <section aria-labelledby="ses-tpl-h">
        <h3 id="ses-tpl-h"><Icon name="layer-group" />{t('ses.ag.tplH')}</h3>
        <div className="ses-tpls">{tpls.map(id => <button key={id} type="button" className="ses-tpl" disabled={!canEdit} onClick={() => void template(id)} data-testid={'ses-tpl-' + id}>
          <b>{t('ses.tpl.' + id)}</b><span>{t('ses.tplSub.' + id)}</span></button>)}</div>
      </section>
      <section aria-labelledby="ses-ag-h">
        <h3 id="ses-ag-h"><Icon name="list-ol" />{t('ses.ag.title')}<span className="grow" /><span className="ses-total">{t('ses.ag.total', { n: total })}</span></h3>
        <p className="muted ses-hint" id="ses-ag-help">{t('ses.ag.help')}</p>
        <ol className={'ses-rows' + (drag !== null ? ' dragging' : '')} data-testid="ses-rows">
          {list.map((a, i) => { const id = a.id ?? a.tmp ?? 'new-' + i; const cur = a.id === session.phase; const nm = nameOf(a)
            return <li key={id} ref={el => { rows.current[i] = el }} className={'ses-row' + (a.enabled ? '' : ' off') + (drag === i ? ' drag' : '') + (a.builtin ? '' : ' custom')} data-testid="ses-row" data-phase={a.id ?? ''}>
              <button type="button" className="ses-grip" disabled={!canEdit} aria-label={t('ses.ag.moveLabel', { name: nm, n: i + 1, of: list.length })} aria-describedby="ses-ag-help"
                onPointerDown={onDown(i)} onKeyDown={onKey(i)} data-testid="ses-grip"><Icon name="grip-vertical" /></button>
              <span className="n" aria-hidden="true">{i + 1}</span>
              <div className="ses-main">
                <div className="ses-line">
                  <input type="text" className="ses-name" value={a.label} maxLength={lim.label} disabled={!canEdit} placeholder={a.builtin ? t('ws.phaseLong.' + a.builtin) : t('ses.ag.namePh')}
                    aria-label={t('ses.ag.nameLabel', { n: i + 1 })} required={!a.builtin} onChange={e => edit(i, { label: e.target.value })} data-testid="ses-name" />
                  <label className="ses-min"><input type="number" inputMode="numeric" min={1} max={lim.planned_min_max} value={Number.isFinite(a.planned_min) ? a.planned_min : ''} disabled={!canEdit}
                    aria-label={t('ses.ag.minLabel', { name: nm })} onChange={e => edit(i, { planned_min: e.target.value === '' ? NaN : Math.round(Number(e.target.value)) })} data-testid="ses-min" /><span>{t('ses.ag.minUnit')}</span></label>
                  <span className="ses-sw"><button type="button" className="ws-tog" role="switch" aria-checked={a.enabled} disabled={!canEdit || (cur && a.enabled)} aria-label={t('ses.ag.enabledLabel', { name: nm })}
                    title={cur ? t('ses.ag.curLocked') : undefined} onClick={() => edit(i, { enabled: !a.enabled })} data-testid="ses-enabled" /></span>
                  {cur && <span className="ses-cur">{t('ses.ag.current')}</span>}
                  {!a.builtin && <button type="button" className="btn ghost sm iconly danger" disabled={!canEdit || cur} aria-label={t('ses.ag.remove', { name: nm })} title={t('ses.ag.remove', { name: nm })}
                    onClick={() => { setList(l => l.filter((_, j) => j !== i)); setDirty(true) }} data-testid="ses-remove"><Icon name="trash" /></button>}
                </div>
                {!a.builtin && <label className="f ses-instr"><span>{t('ses.ag.instr')}</span><textarea rows={2} value={a.instruction} maxLength={lim.instruction} disabled={!canEdit}
                  placeholder={t('ses.ag.instrPh')} onChange={e => edit(i, { instruction: e.target.value })} data-testid="ses-instr" /></label>}
              </div>
            </li> })}
        </ol>
        <span className="sr" aria-live="polite">{live}</span>
        <button type="button" className="btn sm" disabled={!canEdit || nCustom >= lim.custom} onClick={add} data-testid="ses-add"><Icon name="plus" />{t('ses.ag.add', { n: nCustom, max: lim.custom })}</button>
      </section>
      <div className="ses-foot">
        {problem && dirty && <span className="ses-prob" role="status" data-testid="ses-problem"><Icon name="triangle-exclamation" />{t('ses.prob.' + problem, { max: lim.planned_min_max, n: lim.custom })}</span>}
        <span className="grow" />
        <button type="button" className="btn" disabled={!dirty} onClick={() => { setList(server); setDirty(false) }}>{t('ses.ag.reset')}</button>
        <button type="button" className="btn primary" disabled={!canEdit || !dirty || !!problem} onClick={() => void save()} data-testid="ses-save"><Icon name="check" />{t('ses.ag.save')}</button>
      </div>
    </div>
  )
}

// ---- instantanés ------------------------------------------------------------------------------------------------------------
function Snapshots({ pid, session, holds, act, ask, rev }: { pid: string; session: Session; holds: boolean; act: Act; ask: Ask; rev: number }) {
  const { t, lang } = useI18n()
  const toast = useToast()
  const { data, err, reload } = useWorkshopFetch(() => wapi.snapshots(pid, session.id), pid + '/' + session.id, rev)
  const [open, setOpen] = useState<Snapshot | null>(null)
  const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }
  const take = async () => {
    const label = await ask({ message: t('ses.snapQ'), input: true, allowEmpty: true, max: 120, placeholder: t('ses.snapPh'), ok: t('ses.snapTake') })
    if (label === null) return
    if (await act(() => wapi.takeSnapshot(pid, session.id, label.trim() || undefined), t('ses.snapDone'))) void reload()
  }
  const view = async (s: SnapshotMeta) => { try { setOpen(await wapi.snapshot(pid, session.id, s.id)) } catch (e) { toast(errText(e), { ms: 6000 }) } }
  const list = data?.snapshots ?? []
  return (
    <section aria-labelledby="ses-s-h" data-testid="ses-snapshots">
      <h3 id="ses-s-h"><Icon name="camera" />{t('ses.snaps')}<span className="grow" />
        {holds && <button type="button" className="btn sm" onClick={() => void take()} data-testid="ses-snap-take"><Icon name="camera" />{t('ses.snapTakeLong')}</button>}</h3>
      <p className="muted ses-hint">{t('ses.snapsHelp', { n: data?.limits?.per_session ?? 20 })}</p>
      {err && <p className="notice warn" role="status">{err} <button className="btn sm" type="button" onClick={() => void reload()}>{t('ws.retry')}</button></p>}
      {!data && !err && <p className="muted">{t('common.loading')}</p>}
      <ul className="ses-snaps">
        {[...list].sort((a, b) => b.taken_at.localeCompare(a.taken_at)).map(s => (
          <li key={s.id} data-testid="ses-snap-item">
            <Icon name={s.kind === 'closing' ? 'flag-checkered' : 'camera'} />
            <span className="grow"><b>{s.label || (s.kind === 'closing' ? t('ses.snapClosing') : t('ses.snapUntitled'))}</b>
              <small>{when(s.taken_at)} · {t('ses.snapCounts', { notes: s.counts.notes, terms: s.counts.terms, rules: s.counts.rules })}</small></span>
            <button type="button" className="btn sm" onClick={() => void view(s)} data-testid="ses-snap-open"><Icon name="eye" />{t('ses.snapOpen')}</button>
            {holds && s.kind !== 'closing' && <button type="button" className="btn ghost sm iconly danger" aria-label={t('ses.snapDelete', { name: s.label || when(s.taken_at) })}
              onClick={() => void ask({ message: t('ses.snapDeleteQ'), ok: t('common.delete'), danger: true }).then(v => { if (v) void act(() => wapi.deleteSnapshot(pid, session.id, s.id)).then(() => reload()) })}><Icon name="trash" /></button>}
          </li>))}
        {data && !list.length && <li className="muted">{t('ses.snapsEmpty')}</li>}
      </ul>
      {open && <SnapshotView snap={open} close={() => setOpen(null)} when={when} />}
    </section>
  )
}

/** Consultation d'un instantané, en lecture seule : mur, glossaire, fiches de règle, désaccords. Aucun prénom. */
function SnapshotView({ snap, close, when }: { snap: Snapshot; close: () => void; when: (iso: string) => string }) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  useDialog(ref, close)
  const c = snap.content
  const phaseKey = Object.keys(c.dots ?? {}).find(k => k === c.session?.phase) ?? Object.keys(c.dots ?? {})[0]
  const tallies = phaseKey ? c.dots[phaseKey] ?? {} : {}
  const open = (c.disagreements ?? []).filter(d => d.status === 'open')
  const marks = markerIds(open.flatMap(d => [d.term_id, d.other_term_id].filter((x): x is string => !!x).map(id => ({ kind: 'term' as const, id }))))
  return (
    <div className="ws-ask-back ses-snapback" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
      <div className="ses-snapview" role="dialog" aria-modal="true" aria-labelledby="ses-sv-h" ref={ref} data-testid="ses-snap-view">
        <div className="dh"><Icon name={snap.kind === 'closing' ? 'flag-checkered' : 'camera'} />
          <div className="grow"><h2 id="ses-sv-h">{snap.label || (snap.kind === 'closing' ? t('ses.snapClosing') : t('ses.snapUntitled'))}</h2>
            <small className="muted">{when(snap.taken_at)} · <span className="ses-ro"><Icon name="lock" />{t('ses.snapRo')}</span></small></div>
          <button type="button" className="btn ghost iconly" aria-label={t('common.close')} onClick={close}><Icon name="xmark" /></button></div>
        <div className="ses-svb">
          <section aria-labelledby="ses-sv-w"><h3 id="ses-sv-w">{t('wb.wall')} <span className="ws-count">{c.notes?.length ?? 0}</span></h3>
            <div className="ses-svwall"><Wall notes={c.notes ?? []} groups={c.groups ?? []} links={c.links ?? []} tallies={tallies} showAuthors={false} projected /></div></section>
          <section aria-labelledby="ses-sv-g"><h3 id="ses-sv-g">{t('ws.glossary')} <span className="ws-count">{c.glossary?.length ?? 0}</span>{marks.term.size > 0 && <NeLegend />}</h3>
            <ul className="ses-svlist">{(c.glossary ?? []).map(x => <li key={x.id}><b>{marks.term.has(x.id) && <span className="ws-ne inline" aria-hidden="true">≠</span>}{x.term}</b><StatusChip s={x.status} /><small>{x.definition || t('ws.noDef')}</small></li>)}
              {!c.glossary?.length && <li className="muted">{t('ws.glossaryEmpty')}</li>}</ul></section>
          <section aria-labelledby="ses-sv-r"><h3 id="ses-sv-r">{t('ses.snapRules')} <span className="ws-count">{c.rules?.length ?? 0}</span></h3>
            <ul className="ses-svlist">{(c.rules ?? []).map(r => <li key={r.id}><b>{r.code || '·'}</b><small>{r.text}</small></li>)}
              {!c.rules?.length && <li className="muted">{t('ses.snapNoRules')}</li>}</ul></section>
          <section aria-labelledby="ses-sv-d"><h3 id="ses-sv-d">{t('ses.snapDis')} <span className="ws-count">{open.length}</span></h3>
            <ul className="ses-svlist">{open.map(d => <li key={d.id}><b><span className="ws-ne inline" aria-hidden="true">≠</span>{d.other_term_text ? d.term_text + ' / ' + d.other_term_text : d.term_text}</b></li>)}
              {!open.length && <li className="muted">{t('ses.snapNoDis')}</li>}</ul></section>
        </div>
        <div className="df"><button type="button" className="btn" onClick={close}>{t('common.close')}</button></div>
      </div>
    </div>
  )
}

export { useAsk }
