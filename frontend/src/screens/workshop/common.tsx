// Petits composants partagés des écrans d'atelier. Tout texte saisi passe par React (texte échappé) : jamais de HTML injecté.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useT } from '../../i18n'
import { Icon, Krakie } from '../../kit'
import { authorName, elapsedRatio, fmtClock, isKrakie, remainingNow, type AuthorLike, type Level, type PromoKind, type TermStatus, type TimerView } from './logic'
import { useNow, type LiveMode } from './live'
import { WorkshopError } from './wapi'

export const KIND_ICON: Record<PromoKind, string> = { class: 'cube', attribute: 'tag', relation: 'arrow-right-long', enum_value: 'list', link: 'link' }

export function StatusChip({ s }: { s: TermStatus }) { const t = useT(); return <span className={'ws-st ' + s} title={t('ws.statusHelp.' + s)}>{t('ws.status.' + s)}</span> }   // infobulle : revue scout U1
export function Cov({ level, short = false, long = false }: { level: Level; short?: boolean; long?: boolean }) {
  const t = useT()
  const word = t((long ? 'ws.covLong.' : 'ws.cov.') + level)
  return <span className={'ws-cov ' + level}><span className="dot" aria-hidden="true" />{short ? <span className="sr">{word}</span> : word}</span>
}
export function Prio({ p }: { p: 'must' | 'should' | 'later' }) { const t = useT(); return <span className={'ws-prio ' + p}>{t('ws.prio.' + p)}</span> }
export function KindTag({ kind }: { kind: PromoKind }) { const t = useT(); return <span className="ws-kind"><Icon name={KIND_ICON[kind]} />{t('ws.kindShort.' + kind)}</span> }

export function LiveBadge({ mode, extra }: { mode: LiveMode; extra?: string }) {
  const t = useT()
  return <span className={'ws-live ' + mode} role="status" title={t('ws.live.' + mode + 'Title')}>{t('ws.live.' + mode)}{extra ? ' · ' + extra : ''}</span>
}

/** Minuteur : anneau + mm:ss, recalculé à chaque rendu depuis la vue du serveur et l'écart d'horloge (aucun cumul). */
export function Timer({ timer, phase, offset, className = 'ws-timer', sub }: { timer: TimerView | null | undefined; phase: string; offset: number; className?: string; sub?: string }) {
  const t = useT()
  const now = useNow(1000)   // seul le minuteur se redessine chaque seconde
  const rem = remainingNow(timer, phase, offset, now)
  const planned = timer?.phases?.[phase]?.planned_min ?? 0
  const r = 12, C = 2 * Math.PI * r
  const late = rem !== null && rem < 0
  const label = late ? t('ws.timer.late', { t: fmtClock(rem) }) : t('ws.timer.left', { t: fmtClock(rem) })
  return (
    <div className={className + (late ? ' late' : '')} role="timer" aria-label={label + (timer?.running ? '' : ' · ' + t('ws.timer.paused'))}>
      <svg viewBox="0 0 30 30" aria-hidden="true"><circle className="bgc" cx="15" cy="15" r={r} /><circle className="fg" cx="15" cy="15" r={r} strokeDasharray={C} strokeDashoffset={C * elapsedRatio(rem, planned)} /></svg>
      <div><div className="clock">{fmtClock(rem)}</div>{sub && <small>{sub}{timer && !timer.running ? ' · ' + t('ws.timer.paused') : ''}</small>}</div>
    </div>
  )
}

/** Message d'erreur lisible : traduit par code (WorkshopError), sinon le message tel quel. */
export function errText(e: unknown): string { return e instanceof WorkshopError || e instanceof Error ? e.message : String(e) }

/** Éléments arrivés depuis peu (cadre ambre quelques secondes) : marquer à l'arrivée d'un événement venu d'un autre. */
export function useFresh(ms = 6000) {
  const [ids, setIds] = useState<Set<string>>(() => new Set())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => () => { timers.current.forEach(clearTimeout) }, [])
  const mark = useCallback((id: string | undefined | null) => {
    if (!id) return
    setIds(s => new Set(s).add(id))
    const old = timers.current.get(id); if (old) clearTimeout(old)
    timers.current.set(id, setTimeout(() => { setIds(s => { const n = new Set(s); n.delete(id); return n }); timers.current.delete(id) }, ms))
  }, [ms])
  return { has: (id: string) => ids.has(id), mark }
}

/** Compteur qui « saute » quand sa valeur change (désactivé par prefers-reduced-motion en CSS). */
export function Bump({ v }: { v: number | string }) {
  const [k, setK] = useState(0)
  const prev = useRef(v)
  useEffect(() => { if (prev.current !== v) { prev.current = v; setK(x => x + 1) } }, [v])
  return <b key={k} className={k ? 'ws-bump' : undefined}>{v}</b>
}

/** Initiale d'un prénom pour la pastille (texte seul). */
export const initial = (s: string) => (s.trim()[0] ?? '?').toUpperCase()

/** Avatar d'un auteur ou d'un participant : initiale pour un humain, Krakie pour la collègue virtuelle (D-L57-02). */
export { authorName, isKrakie }
/** L81 : `presence` « note » (défaut) = post-it et messages, Krakie toujours affichée et non comptée ; « decor » = listes de
 *  participants, soumises à la règle « une seule Krakie » (repli robot). */
export function Avatar({ who, size = 22, presence = 'note' }: { who: AuthorLike; size?: number; presence?: 'note' | 'decor' }) {
  const t = useT()
  const label = isKrakie(who) ? t('ws.krakie') : (who.first_name || who.name || who.author || '?')
  if (isKrakie(who)) return <Krakie pose="accueil" size={size} float={false} animated={false} presence={presence} offIcon={presence === 'decor' ? 'robot' : undefined} className="ws-av krakie" hint={t('ws.krakie') + ' · ' + t('ws.krakieRole')} />
  return <span className="ws-av" aria-hidden="true" style={{ width: size, height: size }} title={label}>{initial(label)}</span>
}
/** Liste des participants d'une séance (humains et, à partir de L58, Krakie). */
export function ParticipantsStrip({ people }: { people: AuthorLike[] }) {
  const t = useT()
  if (!people.length) return null
  return <span className="ws-people" aria-label={t('ws.nParticipants', { n: people.length })}>{people.slice(0, 8).map((p, i) => <Avatar key={i} who={p} size={22} presence="decor" />)}{people.length > 8 && <span className="ws-count">+{people.length - 8}</span>}</span>
}

/** Premier chargement en cours ou en échec : message, prochain essai, bouton « Réessayer » (revue devfront it1). */
export function LoadState({ failing, nextAt, message, retry }: { failing: boolean; nextAt: number | null; message: string | null; retry: () => void }) {
  const t = useT()
  const now = useNow(1000)
  if (!failing) return <div className="muted" role="status">{t('common.loading')}</div>
  const s = nextAt ? Math.max(0, Math.ceil((nextAt - now) / 1000)) : 0
  return (
    <div className="notice error" role="alert" data-testid="ws-load-error">
      <Icon name="plug-circle-exclamation" />
      <span className="grow">{t('ws.loadFailed')}{message ? ' (' + message + ')' : ''} · {t('ws.retryIn', { s })}</span>
      <button className="btn sm" type="button" onClick={retry} data-testid="ws-retry">{t('ws.retry')}</button>
    </div>
  )
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
/** Dialogue modal (L58, revue devfront C4 et M7) : focus sur le premier élément, piège à focus (Tab reste dedans), Échap ferme,
 *  focus rendu à l'élément d'origine à la fermeture. `onClose` peut changer à chaque rendu : l'effet ne se rejoue pas. */
const DIALOGS: HTMLElement[] = []   // L60 : dialogues empilés (question posée au-dessus du tiroir de la séance) : seul le dernier réagit
export function useDialog(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose); close.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const el = ref.current
    if (el) DIALOGS.push(el)
    el?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (!el || DIALOGS[DIALOGS.length - 1] !== el) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); return }
      if (e.key !== 'Tab') return
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.offsetParent !== null || x === document.activeElement)
      if (!items.length) { e.preventDefault(); return }
      const first = items[0], last = items[items.length - 1]
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus() }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('keydown', onKey, true); const i = el ? DIALOGS.lastIndexOf(el) : -1; if (i >= 0) DIALOGS.splice(i, 1); prev?.focus?.() }
  }, [ref])
}
/** Un dialogue modal est ouvert : les raccourcis à une touche de l'écran se taisent (WCAG 2.1.4). */
export const modalOpen = () => !!document.querySelector('[aria-modal="true"]')
/** État d'une vue chargée par `useWorkshopFetch` : chargement, erreur avec « Réessayer », ou bandeau « peut-être périmé ». */
export function FetchNote({ err, has, retry }: { err: string | null; has: boolean; retry: () => void }) {
  const t = useT()
  if (has && !err) return null
  if (has) return <div className="notice warn ws-fetchnote" role="status" data-testid="ws-view-stale"><Icon name="triangle-exclamation" /><span className="grow">{t('ws.stale')} {err}</span><button className="btn sm" type="button" onClick={retry}>{t('ws.retry')}</button></div>
  return <div className="card ws-fetchnote" role="status" style={{ padding: 16 }} data-testid="ws-view-loading">{err
    ? <><Icon name="triangle-exclamation" /> <span>{err}</span> <button className="btn sm" type="button" onClick={retry} data-testid="ws-view-retry">{t('ws.retry')}</button></>
    : <span className="muted">{t('common.loading')}</span>}</div>
}

/** Question à l'utilisateur dans l'écran (revue devfront M8) : remplace prompt() et confirm() natifs, qui figent le direct,
 *  ne suivent ni le thème ni la langue, et peuvent être bloqués par le navigateur. `ask` rend le texte saisi, « ok » pour une
 *  confirmation, ou null (Annuler, Échap). L'élément `node` est à rendre par le composant qui pose la question. */
export interface AskOpts { message: string; input?: boolean; value?: string; max?: number; ok?: string; danger?: boolean; placeholder?: string; allowEmpty?: boolean }
export function useAsk() {
  const [st, setSt] = useState<(AskOpts & { resolve: (v: string | null) => void }) | null>(null)
  const ask = useCallback((o: AskOpts) => new Promise<string | null>(resolve => setSt({ ...o, resolve })), [])
  const node = st ? <AskDialog o={st} done={v => { st.resolve(v); setSt(null) }} /> : null
  return [node, ask] as const
}
function AskDialog({ o, done }: { o: AskOpts; done: (v: string | null) => void }) {
  const t = useT()
  const ref = useRef<HTMLFormElement>(null)
  const [v, setV] = useState(o.value ?? '')
  useDialog(ref, () => done(null))
  return (
    <div className="ws-ask-back" onMouseDown={e => { if (e.target === e.currentTarget) done(null) }}>
      <form className="ws-ask" role="dialog" aria-modal="true" aria-labelledby="ws-ask-msg" ref={ref} data-testid="ws-ask"
        onSubmit={e => { e.preventDefault(); if (o.input) { if (v.trim() || o.allowEmpty) done(v) } else done('ok') }}>
        <p id="ws-ask-msg">{o.message}</p>
        {o.input && <input type="text" value={v} maxLength={o.max} placeholder={o.placeholder} aria-labelledby="ws-ask-msg" onChange={e => setV(e.target.value)} autoComplete="off" data-testid="ws-ask-input" />}
        <div className="acts">
          <button type="button" className="btn" onClick={() => done(null)} data-testid="ws-ask-cancel">{t('common.cancel')}</button>
          <button type="submit" className={'btn ' + (o.danger ? 'danger' : 'primary')} disabled={!!o.input && !o.allowEmpty && !v.trim()} data-testid="ws-ask-ok">{o.ok ?? t('common.ok')}</button>
        </div>
      </form>
    </div>
  )
}
