// Exécution d'une requête depuis une vue : annulation de l'appel précédent, événements qgi-run-start / qgi-results / qgi-error.
import { useCallback, useEffect, useRef, useState } from 'react'
import { normalizeResult, toRunError, type Result } from '../run.js'
import { detail } from '../events.js'
import { useQgi } from './context.js'

export interface RunState { busy: boolean; result: Result | null; error: { code: string; message: string } | null; ran: boolean }
const IDLE: RunState = { busy: false, result: null, error: null, ran: false }
let counter = 0

export function useRun() {
  const { runner, emit, cfg, t, endpointId } = useQgi()
  const [state, setState] = useState<RunState>(IDLE)
  const ctl = useRef<AbortController | null>(null)
  useEffect(() => () => ctl.current?.abort(), [])

  /** Exécute `job` (ou, à défaut, `sparql` sur l'endpoint courant) ; `live` = résultats en direct (bornes du direct). */
  const run = useCallback(async (sparql: string | null, live: boolean, job?: (signal: AbortSignal, limit: number, timeoutMs: number) => Promise<unknown>): Promise<Result | null> => {
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    const runId = `r${Date.now().toString(36)}${(++counter).toString(36)}`
    const limit = live ? cfg.limits.live_rows : cfg.limits.rows
    const timeoutMs = Math.round((live ? cfg.limits.live_timeout_s : cfg.limits.timeout_s) * 1000)
    setState((s) => ({ ...s, busy: true, error: null, ran: true }))
    emit('qgi-run-start', detail.runStart(runId, live))
    try {
      const raw = job ? await job(c.signal, limit, timeoutMs) : await runner.run(sparql ?? '', { endpointId, limit, timeoutMs, signal: c.signal })
      if (c.signal.aborted) return null
      const r = normalizeResult(raw, limit, endpointId)
      setState({ busy: false, result: r, error: null, ran: true })
      emit('qgi-results', detail.results(runId, r))
      return r
    } catch (e) {
      if (c.signal.aborted) return null
      const err = toRunError(e)
      if (!err) return null
      const message = t(`qgi.err.${err.code}`)
      setState({ busy: false, result: null, error: { code: err.code, message }, ran: true })
      emit('qgi-error', detail.error(runId, err.code, message, err.status))
      return null
    }
  }, [runner, emit, cfg, t, endpointId])

  const reset = useCallback(() => { ctl.current?.abort(); setState(IDLE) }, [])
  return { ...state, run, reset }
}
