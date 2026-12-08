// Demandes des participants (L61, journal/L61/contrat.md) : pause, clarification, main levée. Logique pure (testée par
// tests/workshop_requests.test.mjs) : types de l'API, ordre du volet du scribe, résumé sans prénom pour la projection,
// texte court sur une ligne, choix du sujet, étapes affichées au participant.
// Vocabulaire : « demander la parole » (main levée) ≠ « pause de la séance » (le scribe arrête tout le monde)
// ≠ « pause du minuteur » (l'horloge de la phase seule). Une demande de pause n'arrête rien toute seule.

export type RequestKind = 'pause' | 'clarification' | 'raise_hand'
export type RequestStatus = 'open' | 'acknowledged' | 'done' | 'dismissed'
export type TargetKind = 'term' | 'note' | 'group' | 'rule'
export const REQUEST_KINDS: RequestKind[] = ['pause', 'clarification', 'raise_hand']
export const REQUEST_TEXT_MAX = 120

export interface RequestTarget { kind: TargetKind; id: string; label: string }
export interface RequestView {
  id: string; session_id: string; kind: RequestKind; resume: boolean; target: RequestTarget | null; text: string; phase: string
  status: RequestStatus; cancelled: boolean; floor: boolean; author?: { login: string | null; participant_id: string | null }
  created_at: string; updated_at?: string; acknowledged_at?: string | null; floor_at?: string | null; closed_at?: string | null; handled_by?: string | null
  rank: number | null; name: string
}
export interface RequestCounts { pause: number; resume: number; clarification: number; raise_hand: number; open: number }
export interface QueueItem { rank: number; id: string; status: RequestStatus; floor: boolean; target: { kind: TargetKind; label: string } | null; text: string; created_at: string }
export interface RequestsList {
  session_id: string; scribe: boolean; requests: RequestView[]; queue: QueueItem[]; counts: RequestCounts
  mine: Record<RequestKind, string | null>; limits?: Record<string, number>; kinds?: RequestKind[]; target_kinds?: TargetKind[]
}
export interface ProjectionRequests { counts: RequestCounts; queue: QueueItem[]; floor: QueueItem | null; tip: { id: string; waiting_s: number } | null }

export const EMPTY_COUNTS: RequestCounts = { pause: 0, resume: 0, clarification: 0, raise_hand: 0, open: 0 }
export const isActive = (r: Pick<RequestView, 'status'>) => r.status === 'open' || r.status === 'acknowledged'

/** Nombre de demandes actives (pastille du scribe) : somme des types, `open` du serveur en secours. */
export function activeTotal(c: RequestCounts | null | undefined): number {
  if (!c) return 0
  const sum = (c.pause ?? 0) + (c.resume ?? 0) + (c.clarification ?? 0) + (c.raise_hand ?? 0)
  return sum || (c.open ?? 0)
}

/** Rang d'urgence d'une demande active dans le volet : pause (ou reprise) d'abord, puis la parole en cours, les clarifications,
 *  enfin les mains levées dans l'ordre de la file. */
function weight(r: RequestView): number {
  if (r.kind === 'pause') return 0
  if (r.floor) return 1
  if (r.kind === 'clarification') return 2
  return 3
}
/** Ordre du volet « Demandes » : actives (par urgence puis arrivée), puis terminées (les plus récentes d'abord). */
export function sortForDesk(list: RequestView[]): RequestView[] {
  const act = list.filter(isActive), end = list.filter(r => !isActive(r))
  act.sort((a, b) => weight(a) - weight(b) || (a.kind === 'raise_hand' && b.kind === 'raise_hand' ? (a.rank ?? 999) - (b.rank ?? 999) : 0)
    || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  end.sort((a, b) => (b.closed_at ?? b.updated_at ?? b.created_at).localeCompare(a.closed_at ?? a.updated_at ?? a.created_at))
  return [...act, ...end]
}
export type KindFilter = 'all' | RequestKind
export const filterKind = (list: RequestView[], f: KindFilter) => (f === 'all' ? list : list.filter(r => r.kind === f))

/** Morceaux du résumé sans prénom (projection, pastille) : seulement les nombres non nuls, mains levées d'abord.
 *  Chaque morceau est une clé i18n au pluriel (`rq.sum.<k>_one` / `_other`) et un nombre. */
export function summaryParts(c: RequestCounts | null | undefined): { key: string; n: number }[] {
  if (!c) return []
  const out: { key: string; n: number }[] = []
  const push = (k: string, n: number) => { if (n > 0) out.push({ key: 'rq.sum.' + k + (n === 1 ? '_one' : '_other'), n }) }
  push('raise_hand', c.raise_hand); push('pause', c.pause); push('resume', c.resume); push('clarification', c.clarification)
  return out
}

/** Texte de la demande : une seule ligne, espaces resserrés, caractères de contrôle et marques bidi retirés, borné. */
export function cleanText(s: string, max = REQUEST_TEXT_MAX): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]+/g, ' ').replace(/\s+/g, ' ').trimStart().slice(0, max)
}

export interface TopicOption { value: string; kind: TargetKind | 'free'; id: string | null; label: string; current?: boolean }
export const FREE_TOPIC = 'free'
/** Choix du sujet : le sujet en cours d'abord (terme ou fiche affichés par le scribe), puis les termes, groupes, post-it du mur
 *  et fiches de règles ; « sujet libre » en dernier. Libellés tronqués à 80 caractères, doublons retirés. */
export function topicOptions(o: {
  focus?: { kind: string; id: string } | null
  terms?: { id: string; term: string }[]; groups?: { id: string; name: string }[]; notes?: { id: string; text: string; status?: string }[]
  rules?: { id: string; text: string; code?: string }[]
}): TopicOption[] {
  const cut = (s: string) => (s.length > 80 ? s.slice(0, 79) + '…' : s)
  const all: TopicOption[] = [
    ...(o.terms ?? []).map(x => ({ value: 'term:' + x.id, kind: 'term' as const, id: x.id, label: cut(x.term) })),
    ...(o.groups ?? []).map(x => ({ value: 'group:' + x.id, kind: 'group' as const, id: x.id, label: cut(x.name) })),
    ...(o.notes ?? []).filter(x => !x.status || x.status === 'wall').map(x => ({ value: 'note:' + x.id, kind: 'note' as const, id: x.id, label: cut(x.text) })),
    ...(o.rules ?? []).map(x => ({ value: 'rule:' + x.id, kind: 'rule' as const, id: x.id, label: cut(x.code ? x.code + ' · ' + x.text : x.text) })),
  ]
  const f = o.focus && (o.focus.kind === 'term' || o.focus.kind === 'rule') ? all.find(x => x.kind === o.focus!.kind && x.id === o.focus!.id) : undefined
  const rest = all.filter(x => x !== f)
  return [...(f ? [{ ...f, value: 'cur:' + f.value, current: true }] : []), ...rest, { value: FREE_TOPIC, kind: 'free', id: null, label: '' }]
}
/** Valeur du choix → cible de l'API (null pour « sujet libre »). */
export function parseTopic(value: string): { kind: TargetKind; id: string } | null {
  const v = value.startsWith('cur:') ? value.slice(4) : value
  const i = v.indexOf(':')
  if (i < 0) return null
  const kind = v.slice(0, i) as TargetKind, id = v.slice(i + 1)
  return ['term', 'note', 'group', 'rule'].includes(kind) && id ? { kind, id } : null
}
/** La demande peut partir : une clarification veut un sujet ou un texte (422 `request_subject_required` sinon). */
export function canSend(kind: RequestKind | null, topic: string, text: string): boolean {
  if (!kind) return false
  if (kind === 'clarification') return topic !== FREE_TOPIC || text.trim().length > 0
  return true
}

/** Étape affichée au participant : envoyée → prise en compte → traitée ; « écartée » ou « annulée » à part. */
export type Step = 'sent' | 'seen' | 'floor' | 'done' | 'dismissed' | 'cancelled'
export function stepOf(r: Pick<RequestView, 'status' | 'floor' | 'cancelled'>): Step {
  if (r.status === 'dismissed') return r.cancelled ? 'cancelled' : 'dismissed'
  if (r.status === 'done') return 'done'
  if (r.floor) return 'floor'
  return r.status === 'acknowledged' ? 'seen' : 'sent'
}
/** Changements à annoncer au participant (confirmation douce) entre deux lectures de ses demandes. */
export function stepChanges(prev: Map<string, Step> | null, list: RequestView[]): { id: string; kind: RequestKind; step: Step }[] {
  if (!prev) return []
  const out: { id: string; kind: RequestKind; step: Step }[] = []
  for (const r of list) {
    const s = stepOf(r), p = prev.get(r.id)
    if (p && p !== s && s !== 'cancelled') out.push({ id: r.id, kind: r.kind, step: s })
  }
  return out
}
/** Demandes nouvelles (notification discrète du scribe) : identifiants actifs absents de la lecture précédente. */
export function newActive(prev: Set<string> | null, list: RequestView[]): RequestView[] {
  if (!prev) return []
  return list.filter(r => isActive(r) && !prev.has(r.id))
}

/** Actions proposées au scribe pour une demande (l'ordre est celui des boutons). */
export type DeskAction = 'pause_session' | 'resume_session' | 'give_floor' | 'acknowledge' | 'done' | 'dismiss'
export function deskActions(r: RequestView, sessionStatus: 'live' | 'paused' | 'closed'): DeskAction[] {
  if (!isActive(r) || sessionStatus === 'closed') return []
  const a: DeskAction[] = []
  if (r.kind === 'pause') a.push(r.resume ? (sessionStatus === 'paused' ? 'resume_session' : 'done') : (sessionStatus === 'live' ? 'pause_session' : 'done'))
  if (r.kind === 'raise_hand' && !r.floor) a.push('give_floor')
  if (r.status === 'open') a.push('acknowledge')
  if (!a.includes('done')) a.push('done')
  a.push('dismiss')
  return a
}

/** « il y a 3 min » : minutes écoulées depuis `at` (0 = à l'instant). */
export function minutesAgo(at: string, now: number): number {
  const t = Date.parse(at)
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((now - t) / 60_000))
}
/** Participant de la séance dont le prénom correspond au prénom saisi (sans casse ni accents), pour `participant_id`. */
export function matchParticipant(name: string, people: { id: string; first_name: string; kind?: string }[]): string | null {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
  const n = norm(name)
  if (!n) return null
  const hits = people.filter(p => p.kind !== 'krakie' && norm(p.first_name) === n)
  return hits.length === 1 ? hits[0].id : null
}

/** Garde « une action à la fois » par clé (revue L60, DF-L60-04) : un double clic sur « Donner la parole » ou « Annuler » ne
 *  part qu'une fois (le second appel serveur répondrait `request_bad_transition` et afficherait une erreur à tort). */
export function inflight() {
  const busy = new Set<string>()
  return {
    has: (key: string) => busy.has(key),
    /** Lance `fn` sauf si une action de même clé est en cours ; renvoie `undefined` quand l'appel est ignoré. */
    async run<T>(key: string, fn: () => Promise<T>): Promise<T | undefined> {
      if (busy.has(key)) return undefined
      busy.add(key)
      try { return await fn() } finally { busy.delete(key) }
    },
  }
}
