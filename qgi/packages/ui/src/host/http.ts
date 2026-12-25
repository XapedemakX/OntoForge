/**
 * Remplace frontend/src/lib/http.ts dans le composant : même signature, aucun appel réseau. `/api/projects/<pid>/…` est servi par
 * l'instance `pid` (backend.ts) ; toute autre adresse est refusée.
 */
import { HostError, instance } from './backend.js'

export interface Failure { ok: false; status: number; message: string; code?: string; body: unknown }
export type Outcome = { ok: true; res: Pick<Response, 'ok' | 'status' | 'json' | 'text'> } | Failure

export async function request(url: string, init?: RequestInit): Promise<Outcome> {
  const m = /^\/api\/projects\/([^/?]+)(\/[^?]*)(?:\?(.*))?$/.exec(url)
  const host = m && instance(decodeURIComponent(m[1]))
  if (!m || !host) return { ok: false, status: 404, message: '', body: undefined }
  try {
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    const v = await host.handle(init?.method ?? 'GET', m[2], new URLSearchParams(m[3] ?? ''), body, init?.signal ?? undefined)
    return { ok: true, res: { ok: true, status: 200, json: async () => v, text: async () => JSON.stringify(v) } }
  } catch (e) {
    const he = e instanceof HostError ? e : new HostError(0, '')
    return { ok: false, status: he.status, message: he.message, code: he.code, body: undefined }
  }
}
export async function jsonOrEmpty(res: { json(): Promise<unknown> }): Promise<unknown> { return res.json().catch(() => ({})) }
