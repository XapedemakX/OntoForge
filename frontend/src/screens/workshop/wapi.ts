// Client de l'API d'atelier (L56, CONTRACTS §21), bâti sur `request()` de lib/http.ts : jamais de `fetch` direct (le `fetch`
// global d'AuthGate ajoute le jeton CSRF et `If-Match`). Pas de PATCH : `PUT` partiel. Le siège du scribe est gardé par onglet
// (`sessionStorage`, jamais `localStorage`) et envoyé en `X-Workshop-Seat` sur chaque écriture d'atelier et sur `GET …/workshop`.
import { request, jsonOrEmpty, type Failure } from '../../lib/http'
import { tr } from '../../i18n'
import { errorKey, errorParams, seatKey, streamUrl, type LiveEvent, type Level, type Phase, type PromoKind, type Reaction, type TermStatus, type TimerView } from './logic'

export interface Participant { id: string; first_name: string; role: string; kind?: 'human' | 'krakie' }   // kind : L58 (Krakie participante, D-L57-02)
export interface Focus { kind: 'term' | 'question' | 'open_point' | 'rule'; id: string }
export interface Session {
  id: string; title: string; objective: string; scope: string; out_of_scope: string; date: string | null; phase: Phase
  phase_started_at: string | null; participants: Participant[]; focus: Focus | null; timer: TimerView; created_at: string; updated_at: string
  show_reactions?: boolean   // D-L57-04 : réactions visibles de tous (sinon scribe seul)
}
export interface Origin { session_id: string | null; phase: Phase | null; author: string; at: string | null }
export interface Promotion { kind: PromoKind; iri: string; value?: string | null; at: string; by?: string | null }
export interface Term {
  id: string; term: string; definition: string; synonyms: string[]; example: string; counter_example?: string; not_confused_with: string; status: TermStatus
  origin: Origin; promoted: Promotion | null; promotion_state: 'active' | 'undone' | null; created_at: string; updated_at: string
}
export interface GlossaryHint { id: string; term: string; suggest?: { kind: 'link'; iri: string } }
export interface Question {
  id: string; text: string; sample_answer: string; priority: 'must' | 'should' | 'later'; use_case: string; origin: Origin
  covered: boolean; level: Level; terms: string[]; glossary_hints: GlossaryHint[]
}
export interface OpenPoint { id: string; text: string; owner: string; status: 'open' | 'resolved' | 'dropped'; resolution: string; origin: Origin }
export interface Rule { id: string; text: string; category: string | null; about?: { kind: 'term' | 'question'; id: string } | null; origin: Origin }
export interface Scribe { login: string; since: string | null; last_at: string | null; active: boolean; you: boolean; idle_seconds: number }
export type Names = { votes: string[] } & Record<Reaction, string[]>
export interface Tally { votes: number; reactions?: Record<Reaction, number>; names?: Names }   // reactions : absent pour un non-scribe si l'option est éteinte (D-L57-04)
export interface WorkshopView {
  sessions: Session[]; glossary: Term[]; questions: Question[]; open_points: OpenPoint[]; rules: Rule[]; scribe: Scribe | null
  last_event_id: string | null; votes: Record<string, Tally>; phases: { id: Phase; label: string; planned_min: number }[]
  limits: Record<string, unknown> & { text: Record<string, number> }
}
export interface Contribution {
  id: string; kind: 'term' | 'question' | 'vote' | 'reaction'; session_id: string | null; author: string; name: string; created_at: string
  agent?: 'krakie'   // L58 : proposition signée Krakie (même file, même décision du scribe)
  text?: string; detail?: string; status: 'pending' | 'accepted' | 'rejected' | 'counted'; target?: { kind: 'term' | 'question'; id: string }
  reaction?: Reaction; decided_at?: string; decided_by?: string; reason?: string; result_id?: string | null
}
export interface MyVote { id: string; kind: 'vote' | 'reaction'; target: { kind: 'term' | 'question'; id: string }; reaction?: Reaction }
export interface InboxView { pending: Contribution[]; decided: Contribution[]; tallies: Record<string, Tally>; mine: string[]; mine_votes: MyVote[]; my_proposals: Contribution[] }
export interface Coverage {
  questions: { id: string; text: string; priority: string; covered: boolean; level: Level; terms: string[]; glossary_hints: GlossaryHint[] }[]
  summary: { total: number; covered: number; full: number; must_total: number; must_covered: number; must_full: number; must_ratio: number | null }
  unused_terms: { id: string; term: string }[]
}
export interface MapNode { id: string; label: string; status: TermStatus | 'model'; focus: boolean }
export interface MapEdge { id: string; from: string; to: string; label: string; status: TermStatus | 'model' }
export interface Projection {
  title: string; objective: string; date: string | null
  phase: { id: Phase; label: string; index: number; count: number; running: boolean } & { planned_min: number; elapsed_s: number; remaining_s: number }
  participants: { first_name: string; role: string }[]
  focus: { kind: Focus['kind']; id: string; text: string; definition?: string; votes?: number; reactions?: Record<Reaction, number> } | null
  glossary: { id: string; term: string; definition: string; synonyms: string[]; status: TermStatus; votes: number }[]
  questions: { id: string; text: string; priority: 'must' | 'should' | 'later'; covered: boolean; level: Level; votes: number }[]
  open_points: { id: string; text: string; owner: string }[]; rules: { id: string; text: string }[]
  map: { nodes: MapNode[]; edges: MapEdge[] }; pending: { id: string; kind: 'term' | 'question'; text: string }[]
  last_event_id: string | null; server_time: string
  counts: { terms: number; validated: number; questions: number; open_points: number; rules: number }
}
export interface PollResult { events: LiveEvent[]; reset: boolean; last_id: string | null; server_time: string; poll_ms: number }

/** Erreur de l'API d'atelier : code stable, corps (paramètres du message) et message traduit par code. */
export class WorkshopError extends Error {
  status: number; code?: string; body: unknown
  constructor(f: Failure) {
    const key = errorKey(f.code)
    super(key ? tr(key, errorParams(f.body)) : f.message)
    this.status = f.status; this.code = f.code; this.body = f.body
  }
}

// ---- siège (un par onglet et par projet) ------------------------------------------------------------------------------------
export const seat = {
  get: (pid: string): string | null => { try { return sessionStorage.getItem(seatKey(pid)) } catch { return null } },
  set: (pid: string, v: string | null) => { try { if (v) sessionStorage.setItem(seatKey(pid), v); else sessionStorage.removeItem(seatKey(pid)) } catch { /* stockage indisponible */ } },
}
let lastWrite = Date.now()
export const lastWriteAt = () => lastWrite

const base = (pid: string) => `/api/projects/${encodeURIComponent(pid)}/workshop`
async function call<T>(pid: string, method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const headers: Record<string, string> = { ...extra }
  const s = seat.get(pid)
  if (s) headers['X-Workshop-Seat'] = s
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const o = await request(base(pid) + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  if (!o.ok) throw new WorkshopError(o)
  if (method !== 'GET') lastWrite = Date.now()
  return (await jsonOrEmpty(o.res)) as T
}

export const wapi = {
  /** Chargement de l'atelier : `X-OntoForge-Load` fixe la version connue du projet (sinon 428 sur un projet partagé, point 2). */
  get: (pid: string) => call<WorkshopView>(pid, 'GET', '', undefined, { 'X-OntoForge-Load': '1' }),
  coverage: (pid: string) => call<Coverage>(pid, 'GET', '/coverage'),
  projection: (pid: string, sid: string) => call<Projection>(pid, 'GET', `/sessions/${encodeURIComponent(sid)}/projection`),
  inbox: (pid: string) => call<InboxView>(pid, 'GET', '/inbox'),
  poll: async (pid: string, after: string | null): Promise<PollResult> => {
    const o = await request(streamUrl(pid, after, true))
    if (!o.ok) throw new WorkshopError(o)
    return (await jsonOrEmpty(o.res)) as PollResult
  },
  claim: async (pid: string, force = false) => {
    const r = await call<{ seat: string; scribe: Scribe; renewed: boolean; took_from?: string | null }>(pid, 'POST', '/scribe', { force })
    seat.set(pid, r.seat); return r
  },
  release: async (pid: string) => { const r = await call<{ scribe: null }>(pid, 'DELETE', '/scribe'); seat.set(pid, null); return r },
  createSession: (pid: string, body: Partial<Session> & { title: string }) => call<Session>(pid, 'POST', '/sessions', body),
  updateSession: (pid: string, sid: string, body: Record<string, unknown>) => call<Session>(pid, 'PUT', `/sessions/${encodeURIComponent(sid)}`, body),
  create: <T>(pid: string, seg: 'glossary' | 'questions' | 'open-points' | 'rules', body: Record<string, unknown>) => call<T>(pid, 'POST', '/' + seg, body),
  update: <T>(pid: string, seg: 'glossary' | 'questions' | 'open-points' | 'rules', id: string, body: Record<string, unknown>) => call<T>(pid, 'PUT', `/${seg}/${encodeURIComponent(id)}`, body),
  remove: (pid: string, seg: 'glossary' | 'questions' | 'open-points' | 'rules', id: string) => call<{ deleted: string }>(pid, 'DELETE', `/${seg}/${encodeURIComponent(id)}`),
  promote: (pid: string, tid: string, body: Record<string, unknown>) =>
    call<{ term: Term; iri: string; warnings: string[]; can_undo: boolean }>(pid, 'POST', `/glossary/${encodeURIComponent(tid)}/promote`, body),
  contribute: (pid: string, body: Record<string, unknown>) => call<Contribution>(pid, 'POST', '/inbox', body),
  withdraw: (pid: string, id: string) => call<{ deleted: string }>(pid, 'DELETE', `/inbox/${encodeURIComponent(id)}`),
  accept: (pid: string, id: string, body: Record<string, unknown> = {}) => call<{ contribution: Contribution; created: Term | Question | null }>(pid, 'POST', `/inbox/${encodeURIComponent(id)}/accept`, body),
  reject: (pid: string, id: string, reason = '') => call<{ contribution: Contribution }>(pid, 'POST', `/inbox/${encodeURIComponent(id)}/reject`, reason ? { reason } : {}),
}
