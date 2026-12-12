// Direct de l'atelier (L57, review devfront it1 points 5 à 7) : un seul flux par onglet, partagé par les composants de l'écran.
// EventSource (cookie de session, même origine) avec `?after=` à la première connexion, puis reconnexion native avec Last-Event-ID.
// Tout statut non 200 ferme EventSource pour de bon : on passe alors au sondage court par `request()` (le 401 y déclenche
// « ontoforge:auth-required », le 404 donne un message), avec un nouvel essai de flux toutes les 3 minutes.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Overlay } from './optimistic'
import { byeAction, clockOffset, EVENT_TYPES, onStreamError, retryDelay, streamUrl, type LiveEvent } from './logic'
import { wapi, WorkshopError } from './wapi'

export type LiveMode = 'connecting' | 'live' | 'poll' | 'stopped'
const RETRY_STREAM_MS = 180_000

/** S'abonne au flux de l'atelier. `onEvent` reçoit chaque événement (y compris `reset` : tout recharger). */
export function useLive(pid: string | null, after: string | null | undefined, onEvent: (e: LiveEvent) => void) {
  const [mode, setMode] = useState<LiveMode>('connecting')
  const [offset, setOffset] = useState(0)
  const [stopReason, setStopReason] = useState<string | null>(null)
  const cb = useRef(onEvent); cb.current = onEvent
  const started = after !== undefined   // on attend de connaître last_event_id (null = aucun événement encore)

  useEffect(() => {
    if (!pid || !started) return
    let es: EventSource | null = null
    let pollTimer: ReturnType<typeof setTimeout> | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let last: string | null = after ?? null
    let dead = false
    const deliver = (e: LiveEvent) => {
      if (e.id) last = e.id
      const st = (e.data as { server_time?: string } | undefined)?.server_time ?? (e.type === 'tick' ? e.at : undefined)
      if (st) setOffset(clockOffset(st, Date.now()))
      cb.current(e)
    }
    const closeStream = () => { if (es) { es.close(); es = null } }
    const stop = (reason: string) => { dead = true; closeStream(); setMode('stopped'); setStopReason(reason) }
    const poll = async () => {
      if (dead) return
      let wait = 2000
      try {
        const r = await wapi.poll(pid, last)
        if (dead) return   // écran démonté pendant la requête
        if (r.server_time) setOffset(clockOffset(r.server_time, Date.now()))
        setMode('poll')
        if (r.reset) { last = r.last_id; cb.current({ type: 'reset' }) }
        for (const e of r.events) deliver(e)
        if (r.last_id) last = r.last_id
        wait = r.poll_ms || 2000
      } catch (e) {
        if (dead) return
        if (e instanceof WorkshopError && (e.status === 404 || e.status === 403)) { stop('access_lost'); return }
        wait = 5000
      }
      if (!dead && !es) pollTimer = setTimeout(poll, wait)
    }
    const toPoll = () => {
      closeStream(); setMode('poll')
      if (!pollTimer) void poll()
      if (!retryTimer) retryTimer = setTimeout(() => { retryTimer = null; if (!dead) { if (pollTimer) { clearTimeout(pollTimer); pollTimer = null } open() } }, RETRY_STREAM_MS)
    }
    const open = () => {
      if (typeof EventSource === 'undefined') { toPoll(); return }
      es = new EventSource(streamUrl(pid, last))
      es.onopen = () => setMode('live')
      // coupure réseau : EventSource se reconnecte seul (CONNECTING) ; la pastille le montre au lieu de rester « en direct »
      es.onerror = () => { if (!es) return; if (onStreamError(es.readyState) === 'poll') toPoll(); else setMode('connecting') }
      for (const type of EVENT_TYPES) {
        es.addEventListener(type, (m: MessageEvent) => {
          let data: Record<string, unknown> = {}
          try { data = JSON.parse(m.data || '{}') } catch { /* corps vide */ }
          const ev: LiveEvent = typeof data === 'object' && data && 'type' in data ? (data as unknown as LiveEvent) : { type, data }
          if (type === 'bye') { if (byeAction((ev.data as { reason?: string } | undefined)?.reason ?? (data as { reason?: string }).reason) === 'stop') stop('access_lost'); return }
          if (type === 'tick') { const st = (data as { server_time?: string }).server_time ?? ev.at; if (st) setOffset(clockOffset(st, Date.now())); return }
          if (type === 'reset') { if (m.lastEventId) last = m.lastEventId; cb.current({ type: 'reset' }); return }
          if (m.lastEventId) ev.id = m.lastEventId
          deliver({ ...ev, type })
        })
      }
    }
    open()
    return () => { dead = true; closeStream(); if (pollTimer) clearTimeout(pollTimer); if (retryTimer) clearTimeout(retryTimer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, started])
  return { mode, offset, setOffset, stopReason }
}

/** Heure locale rafraîchie toutes les `ms` (minuteur affiché). */
export function useNow(ms = 1000): number {
  const [n, setN] = useState(() => Date.now())
  useEffect(() => { const h = setInterval(() => setN(Date.now()), ms); return () => clearInterval(h) }, [ms])
  return n
}

/** Premier chargement avec reprise (revue devfront it1) : en cas d'échec, nouvel essai après 2 s, 5 s, puis toutes les 10 s, tant que
 *  l'écran est monté ; `retryNow` relance tout de suite (bouton « Réessayer »). Après un premier succès, un échec de rechargement
 *  est signalé par `stale` (données peut-être périmées) et réessayé de même. */
export function useResilientLoad(load: () => Promise<void>, key: string) {
  const [attempt, setAttempt] = useState(0)
  const [failing, setFailing] = useState(false)
  const [nextAt, setNextAt] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const alive = useRef(true)
  const loadRef = useRef(load); loadRef.current = load
  const run = useRef<(n: number) => Promise<boolean>>(async () => false)
  run.current = async (n: number) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    try { await loadRef.current(); if (!alive.current) return true; setFailing(false); setAttempt(0); setNextAt(null); return true } catch {
      if (!alive.current) return false
      const wait = retryDelay(n)
      setFailing(true); setAttempt(n + 1); setNextAt(Date.now() + wait)
      timer.current = setTimeout(() => { void run.current(n + 1) }, wait)
      return false
    }
  }
  useEffect(() => { alive.current = true; void run.current(0); return () => { alive.current = false; if (timer.current) clearTimeout(timer.current) } }, [key])
  const retryNow = useCallback(() => run.current(0), [])
  return { failing, attempt, nextAt, retryNow, reload: retryNow }
}

/** Chargement d'une vue de l'atelier (tableau, frise, matrice ; revue devfront C5) : relancé à chaque `rev` ; une réponse qui
 *  n'est plus la dernière demandée est ignorée ; la donnée d'une autre clé (autre séance) n'est jamais rendue ; l'erreur est
 *  gardée pour l'afficher avec « Réessayer » (premier chargement) ou un bandeau « peut-être périmé » (rechargement). */
export function useWorkshopFetch<T>(load: () => Promise<T>, key: string, rev: number) {
  const [state, setState] = useState<{ key: string; data: T | null; err: string | null; at: number }>({ key, data: null, err: null, at: 0 })
  const seq = useRef(0)
  const loadRef = useRef(load); loadRef.current = load
  const keyRef = useRef(key); keyRef.current = key
  const reload = useCallback(async () => {
    const n = ++seq.current, k = keyRef.current, at = Date.now()   // `at` : début de la requête (L62, le correctif optimiste en dépend)
    try { const data = await loadRef.current(); if (n === seq.current) setState({ key: k, data, err: null, at }) }
    catch (e) { if (n === seq.current) setState(s => ({ key: k, data: s.key === k ? s.data : null, err: e instanceof Error ? e.message : String(e), at: s.key === k ? s.at : 0 })) }
  }, [])
  useEffect(() => { void reload() }, [key, rev, reload])
  const mine = state.key === key
  return { data: mine ? state.data : null, err: mine ? state.err : null, at: mine ? state.at : 0, reload }
}

/** Donnée du serveur + correctifs optimistes en cours (L62). `data` est ce qu'on affiche ; `ov` reçoit les correctifs. */
export function useOverlay<T>(base: T | null, at: number) {
  const ov = useRef<Overlay<T>>(null as unknown as Overlay<T>)
  if (!ov.current) ov.current = new Overlay<T>()
  const v = useSyncExternalStore(ov.current.subscribe, () => ov.current.version)
  const data = useMemo(() => (base === null ? null : ov.current.view(base, at, Date.now())), [base, at, v])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { ov.current.gc(at, Date.now()) }, [base, at])
  const pending = useMemo(() => ov.current.pendingKeys(), [v])   // eslint-disable-line react-hooks/exhaustive-deps
  return { data, ov: ov.current, pending }
}

/** Clés des écritures en cours (`session:ID:champ`) : les interrupteurs et boutons en déduisent `aria-busy` (L62). */
export const BusyCtx = createContext<Set<string>>(new Set())
export const useBusy = () => useContext(BusyCtx)
