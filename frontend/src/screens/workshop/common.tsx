// Petits composants partagés des écrans d'atelier. Tout texte saisi passe par React (texte échappé) : jamais de HTML injecté.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { Icon } from '../../kit'
import { authorName, elapsedRatio, fmtClock, isKrakie, remainingNow, type AuthorLike, type Level, type PromoKind, type TermStatus, type TimerView } from './logic'
import { useNow, type LiveMode } from './live'
import { WorkshopError } from './wapi'

export const KIND_ICON: Record<PromoKind, string> = { class: 'cube', attribute: 'tag', relation: 'arrow-right-long', enum_value: 'list', link: 'link' }

export function StatusChip({ s }: { s: TermStatus }) { const t = useT(); return <span className={'ws-st ' + s}>{t('ws.status.' + s)}</span> }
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
export function Avatar({ who, size = 22 }: { who: AuthorLike; size?: number }) {
  const t = useT()
  const label = isKrakie(who) ? t('ws.krakie') : (who.first_name || who.name || who.author || '?')
  if (isKrakie(who)) return <img className="ws-av krakie" src="/krakie/accueil.svg" alt="" width={size} height={size} title={t('ws.krakie') + ' · ' + t('ws.krakieRole')} />
  return <span className="ws-av" aria-hidden="true" style={{ width: size, height: size }} title={label}>{initial(label)}</span>
}
/** Liste des participants d'une séance (humains et, à partir de L58, Krakie). */
export function ParticipantsStrip({ people }: { people: AuthorLike[] }) {
  const t = useT()
  if (!people.length) return null
  return <span className="ws-people" aria-label={t('ws.nParticipants', { n: people.length })}>{people.slice(0, 8).map((p, i) => <Avatar key={i} who={p} size={22} />)}{people.length > 8 && <span className="ws-count">+{people.length - 8}</span>}</span>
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
