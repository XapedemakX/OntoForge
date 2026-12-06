// Client de l'API d'atelier (L56, CONTRACTS §21), bâti sur `request()` de lib/http.ts : jamais de `fetch` direct (le `fetch`
// global d'AuthGate ajoute le jeton CSRF et `If-Match`). Pas de PATCH : `PUT` partiel. Le siège du scribe est gardé par onglet
// (`sessionStorage`, jamais `localStorage`) et envoyé en `X-Workshop-Seat` sur chaque écriture d'atelier et sur `GET …/workshop`.
import { request, jsonOrEmpty, type Failure } from '../../lib/http'
import { tr } from '../../i18n'
import { errorKey, errorParams, seatKey, streamUrl, type Clause, type LiveEvent, type Level, type Phase, type PromoKind, type Reaction, type TermStatus, type TimerView } from './logic'

export interface Participant { id: string; first_name: string; role: string; kind?: 'human' | 'krakie' }   // kind : L58 (Krakie participante, D-L57-02)
export interface Focus { kind: 'term' | 'question' | 'open_point' | 'rule'; id: string }
export interface Session {
  id: string; title: string; objective: string; scope: string; out_of_scope: string; date: string | null; phase: Phase
  phase_started_at: string | null; participants: Participant[]; focus: Focus | null; timer: TimerView; created_at: string; updated_at: string
  show_reactions?: boolean   // D-L57-04 : réactions visibles de tous (sinon scribe seul)
  dots_per_person?: number   // L58 : gommettes par personne et par phase (3 par défaut)
  krakie?: KrakieSettings    // L58 : volume et rôle animateur de Krakie (D-L57-03)
}
export type KrakieVolume = 'silent' | 'discreet' | 'active'
export interface KrakieSettings { volume: KrakieVolume; facilitator: boolean }
export interface Origin { session_id: string | null; phase: Phase | null; author: string; at: string | null }
export interface Promotion { kind: PromoKind; iri: string; value?: string | null; at: string; by?: string | null }
export interface Term {
  id: string; term: string; definition: string; synonyms: string[]; example: string; counter_example?: string; not_confused_with: string; status: TermStatus
  origin: Origin; promoted: Promotion | null; promotion_state: 'active' | 'undone' | null; created_at: string; updated_at: string
  sources?: SourceRef[]   // L58 : post-it, groupes ou traits d'origine
  granularity?: Granularity | null   // L58 : test « passeport ou tampon »
  candidate?: { kind: 'relation'; domain_term: string; range_term: string } | null   // L58 : relation candidate née d'un trait
}
export interface Granularity { lifecycle: boolean | null; independent_links: boolean | null; decision: 'concept' | 'attribute' | null; attribute_of: string | null }
export interface SourceRef { kind: 'note' | 'group' | 'link'; id: string; text: string; author: string; accepted_by?: string | null }
export interface GlossaryHint { id: string; term: string; suggest?: { kind: 'link'; iri: string } }
export interface Question {
  id: string; text: string; sample_answer: string; priority: 'must' | 'should' | 'later'; use_case: string; origin: Origin
  covered: boolean; level: Level; terms: string[]; glossary_hints: GlossaryHint[]
}
export interface OpenPoint { id: string; text: string; owner: string; status: 'open' | 'resolved' | 'dropped'; resolution: string; origin: Origin }
export interface Rule {
  id: string; text: string; category: string | null; about?: { kind: 'term' | 'question'; id: string } | null; origin: Origin
  // L58 : fiche de règle (Rule Capture Sheet), contrat journal/L58/rulecard-contrat.md
  code?: string; domain?: string; business_analyst?: string; domain_expert?: string; abstract?: string
  logic?: { condition: Clause | null; and_conditions: Clause[]; action: Clause | null }
  because?: string; condition_source?: string; condition_source_id?: string | null; action_source?: string; action_source_id?: string | null
  impact?: string; severity?: 'low' | 'medium' | 'critical' | null; classification?: string | null; remarks?: string; related_terms?: string[]
  sources?: SourceRef[]; completeness?: Completeness; data_gap?: boolean
}
export interface Completeness { status: 'complete' | 'incomplete' | string; missing: string[]; filled: number; total: number }
export interface DataSourceRow { id: string; concept: string; term_id?: string | null; system: string; pivot_id: string; owner: string; classification?: string | null }
export interface Scribe { login: string; since: string | null; last_at: string | null; active: boolean; you: boolean; idle_seconds: number }
export type Names = { votes: string[] } & Record<Reaction, string[]>
export interface Tally { votes: number; reactions?: Record<Reaction, number>; names?: Names }   // reactions : absent pour un non-scribe si l'option est éteinte (D-L57-04)
export interface WorkshopView {
  sessions: Session[]; glossary: Term[]; questions: Question[]; open_points: OpenPoint[]; rules: Rule[]; scribe: Scribe | null
  last_event_id: string | null; votes: Record<string, Tally>; phases: { id: Phase; label: string; planned_min: number }[]
  limits: Record<string, unknown> & { text: Record<string, number> }
  name?: string; settings?: { ai_enabled: boolean; classification_levels?: { id: string; label: string }[] }   // L58 : « Data Therapy », réglages par projet
  data_sources?: DataSourceRow[]   // L58 : matrice des sources
}

// ---- tableau blanc (L58, CONTRACTS §22) ------------------------------------------------------------------------------------
export type Nature = 'thing' | 'event' | 'rule' | 'question' | 'irritant'
export const NATURES: Nature[] = ['thing', 'event', 'rule', 'question', 'irritant']
export interface BoardResult { kind: 'term' | 'question' | 'open_point' | 'rule'; id: string; at: string; by?: string | null }
export interface Note {
  id: string; session_id: string; phase: string; nature: Nature; text: string; x: number; y: number; group_id: string | null
  status: 'wall' | 'pending' | 'rejected'; author: { kind: 'human' | 'krakie'; login?: string | null; name: string }
  result: BoardResult | null; created_at: string; updated_at: string
}
export interface Group { id: string; session_id: string; phase: string; name: string; x: number; y: number; result: BoardResult | null }
export interface Link { id: string; session_id: string; source: string; target: string; label: string; result: BoardResult | null }
export interface MyDot { id: string; target: { kind: 'note' | 'group'; id: string }; phase: string }
export interface BoardView {
  session_id: string; phase: string; notes: Note[]; pending: Note[]; groups: Group[]; links: Link[]
  dots: { tallies: Record<string, number>; tallies_all: Record<string, number>; mine: MyDot[]; per_person: number; used: number; remaining: number }
  natures: Nature[]; limits: Record<string, number>
}
export interface Timeline {
  session_id: string
  events: { order: number; id: string; text: string; group_id: string | null; things: { id: string; text: string; in_glossary: boolean }[] }[]
  missing_from_glossary: { id: string; text: string }[]
}
export interface KrakieFinding { code: string; role: string; signal?: string | null; message: string; targets: { kind: string; id: string }[]; note?: { text: string; nature: string } | null }
export interface KrakieOpinion {
  session_id: string; volume: KrakieVolume; facilitator: boolean; findings: KrakieFinding[]; proposed: Note[]; bubbles: string[]
  ai: { enabled: boolean; used: boolean; reason?: string }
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
  board?: { notes: Note[]; groups: Group[]; links: Link[]; dots: Record<string, number> }   // L58 : mur projeté (sans prénom humain)
  krakie?: KrakieSettings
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

type Seg = 'glossary' | 'questions' | 'open-points' | 'rules' | 'data-sources'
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
  create: <T>(pid: string, seg: Seg, body: Record<string, unknown>) => call<T>(pid, 'POST', '/' + seg, body),
  update: <T>(pid: string, seg: Seg, id: string, body: Record<string, unknown>) => call<T>(pid, 'PUT', `/${seg}/${encodeURIComponent(id)}`, body),
  remove: (pid: string, seg: Seg, id: string) => call<{ deleted: string }>(pid, 'DELETE', `/${seg}/${encodeURIComponent(id)}`),
  promote: (pid: string, tid: string, body: Record<string, unknown>) =>
    call<{ term: Term; iri: string; warnings: string[]; can_undo: boolean }>(pid, 'POST', `/glossary/${encodeURIComponent(tid)}/promote`, body),
  contribute: (pid: string, body: Record<string, unknown>) => call<Contribution>(pid, 'POST', '/inbox', body),
  withdraw: (pid: string, id: string) => call<{ deleted: string }>(pid, 'DELETE', `/inbox/${encodeURIComponent(id)}`),
  accept: (pid: string, id: string, body: Record<string, unknown> = {}) => call<{ contribution: Contribution; created: Term | Question | null }>(pid, 'POST', `/inbox/${encodeURIComponent(id)}/accept`, body),
  reject: (pid: string, id: string, reason = '') => call<{ contribution: Contribution }>(pid, 'POST', `/inbox/${encodeURIComponent(id)}/reject`, reason ? { reason } : {}),
  // ---- tableau blanc (L58) ----
  board: (pid: string, sid: string) => call<BoardView>(pid, 'GET', `/board?session_id=${encodeURIComponent(sid)}`),
  timeline: (pid: string, sid: string) => call<Timeline>(pid, 'GET', `/board/timeline?session_id=${encodeURIComponent(sid)}`),
  addNote: (pid: string, body: { session_id: string; nature: Nature; text: string; x?: number; y?: number; name?: string; group_id?: string | null }) => call<Note>(pid, 'POST', '/board/notes', body),
  updateNote: (pid: string, id: string, body: Partial<Pick<Note, 'nature' | 'text' | 'x' | 'y' | 'group_id' | 'phase'>>) => call<Note>(pid, 'PUT', `/board/notes/${encodeURIComponent(id)}`, body),
  deleteNote: (pid: string, id: string) => call<{ deleted: string }>(pid, 'DELETE', `/board/notes/${encodeURIComponent(id)}`),
  acceptNote: (pid: string, id: string, body: Record<string, unknown> = {}) => call<Note>(pid, 'POST', `/board/notes/${encodeURIComponent(id)}/accept`, body),
  rejectNote: (pid: string, id: string) => call<Note>(pid, 'POST', `/board/notes/${encodeURIComponent(id)}/reject`, {}),
  addGroup: (pid: string, body: { session_id: string; name: string; x?: number; y?: number; note_ids?: string[] }) => call<Group>(pid, 'POST', '/board/groups', body),
  updateGroup: (pid: string, id: string, body: { name?: string; x?: number; y?: number }) => call<Group>(pid, 'PUT', `/board/groups/${encodeURIComponent(id)}`, body),
  deleteGroup: (pid: string, id: string) => call<{ deleted: string }>(pid, 'DELETE', `/board/groups/${encodeURIComponent(id)}`),
  addLink: (pid: string, body: { session_id: string; source: string; target: string; label?: string }) => call<Link>(pid, 'POST', '/board/links', body),
  updateLink: (pid: string, id: string, body: { label: string }) => call<Link>(pid, 'PUT', `/board/links/${encodeURIComponent(id)}`, body),
  deleteLink: (pid: string, id: string) => call<{ deleted: string }>(pid, 'DELETE', `/board/links/${encodeURIComponent(id)}`),
  addDot: (pid: string, body: { session_id: string; target: { kind: 'note' | 'group'; id: string } }) => call<{ id: string }>(pid, 'POST', '/board/dots', body),
  deleteDot: (pid: string, id: string) => call<{ deleted: string }>(pid, 'DELETE', `/board/dots/${encodeURIComponent(id)}`),
  groupToTerm: (pid: string, id: string, body: Record<string, unknown> = {}) => call<{ term: Term; group: Group }>(pid, 'POST', `/board/groups/${encodeURIComponent(id)}/to-term`, body),
  linkToRelation: (pid: string, id: string, body: Record<string, unknown> = {}) => call<{ term: Term; link: Link; promotion: unknown }>(pid, 'POST', `/board/links/${encodeURIComponent(id)}/to-relation`, body),
  promoteCandidate: (pid: string, tid: string, body: Record<string, unknown> = {}) => call<{ term: Term }>(pid, 'POST', `/glossary/${encodeURIComponent(tid)}/promote-candidate`, body),
  noteToItem: (pid: string, id: string, as?: 'term' | 'question' | 'open_point' | 'rule') => call<{ kind: string; item: { id: string } }>(pid, 'POST', `/board/notes/${encodeURIComponent(id)}/to-item`, as ? { as } : {}),
  krakieOpinion: (pid: string, sid: string, propose = true) => call<KrakieOpinion>(pid, 'POST', '/krakie/opinion', { session_id: sid, propose }),
  sourceMatrix: (pid: string) => call<Record<string, unknown>>(pid, 'GET', '/data-sources/matrix'),
  validateRule: (pid: string, body: Record<string, unknown>, ruleId?: string) => call<{ completeness: Completeness; data_gap: boolean }>(pid, 'POST', '/rules/validate' + (ruleId ? '?rule_id=' + encodeURIComponent(ruleId) : ''), body),
  linkRuleTerm: (pid: string, rid: string, termId: string) => call<Rule>(pid, 'POST', `/rules/${encodeURIComponent(rid)}/terms`, { term_id: termId }),
  unlinkRuleTerm: (pid: string, rid: string, termId: string) => call<Rule>(pid, 'DELETE', `/rules/${encodeURIComponent(rid)}/terms/${encodeURIComponent(termId)}`),
  ruleCard: (pid: string, rid: string) => call<Record<string, unknown>>(pid, 'GET', `/rules/${encodeURIComponent(rid)}/rulecard`),
  ruleCards: (pid: string) => call<Record<string, unknown>>(pid, 'GET', '/rules/rulecards'),
  ruleDraft: (pid: string, rid: string) => call<Record<string, unknown>>(pid, 'GET', `/rules/${encodeURIComponent(rid)}/draft`),
  settings: (pid: string, body: { ai_enabled: boolean }) => call<{ ai_enabled: boolean }>(pid, 'PUT', '/settings', body),
}
