// Atelier métier (L57) : logique pure, sans React ni réseau. Chargée telle quelle par `node --test`
// (frontend/tests/workshop_logic.test.mjs) : uniquement des types effaçables, pas d'enum ni de JSX.

export type Phase = 'framing' | 'glossary' | 'use_cases' | 'entities' | 'examples' | 'rules' | 'prioritization' | 'wrap_up'
export const PHASES: Phase[] = ['framing', 'glossary', 'use_cases', 'entities', 'examples', 'rules', 'prioritization', 'wrap_up']
export type TermStatus = 'heard' | 'defined' | 'validated'
export type Level = 'full' | 'partial' | 'none'
export type PromoKind = 'class' | 'attribute' | 'relation' | 'enum_value' | 'link'
export const PROMO_KINDS: PromoKind[] = ['class', 'attribute', 'relation', 'enum_value', 'link']
export const REACTIONS = ['agree', 'disagree', 'unclear', 'important'] as const
export type Reaction = typeof REACTIONS[number]

export interface TimerPhase { planned_min: number; elapsed_s: number; remaining_s: number }
export interface TimerView { phase: Phase; index: number; count: number; running: boolean; started_at: string | null; server_time: string; phases: Record<string, TimerPhase> }

// ---- erreurs : traduites par code stable (review devfront it1, point 10), `detail` en secours --------------------------------
/** Codes de `backend/ontoforge/workshop/messages.py` (et deux codes du partage utiles à l'atelier). Clé i18n : `ws.err.<code>`. */
export const ERROR_CODES = [
  'scribe_required', 'scribe_busy', 'scribe_lost', 'not_scribe', 'session_not_found', 'term_not_found', 'question_not_found',
  'open_point_not_found', 'rule_not_found', 'focus_not_found', 'required', 'too_long', 'too_many', 'bad_chars', 'bad_type', 'bad_value',
  'unknown_field', 'bad_body', 'bad_date', 'bad_first_name', 'limit_reached', 'duplicate_term', 'already_promoted', 'promotion_needs',
  'promotion_bad_name', 'promotion_refused', 'contribution_rate', 'contribution_queue_full', 'contribution_not_found',
  'contribution_decided', 'target_not_found', 'already_voted', 'not_author', 'too_many_streams', 'access_context_missing',
  'link_label_ignored', 'unknown_entity', 'read_only',
] as const
const KNOWN = new Set<string>(ERROR_CODES)
/** Clé i18n d'un code d'erreur, ou null (le message `detail` du serveur sert alors de secours). */
export function errorKey(code: string | undefined | null): string | null { return code && KNOWN.has(code) ? 'ws.err.' + code : null }
/** Paramètres d'un message d'erreur lus dans le corps de la réponse (`login`, `since`, `field`, `max`…) : textes et nombres seulement. */
export function errorParams(body: unknown): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  if (body && typeof body === 'object') for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (k === 'detail' || k === 'code') continue
    if (typeof v === 'string' || typeof v === 'number') out[k] = typeof v === 'string' ? v.slice(0, 300) : v
  }
  return out
}

// ---- minuteur tenu par le serveur (point 7) ---------------------------------------------------------------------------------
/** Écart d'horloge : heure du serveur moins heure locale, en ms. */
export function clockOffset(serverTime: string | null | undefined, localNow: number): number {
  const s = serverTime ? Date.parse(serverTime) : NaN
  return Number.isNaN(s) ? 0 : s - localNow
}
/** Secondes restantes de la phase, à l'instant `localNow`, d'après la vue du serveur (`remaining_s` valait à `server_time`).
 *  Négatif = dépassement. Aucun cumul : recalculé à chaque rendu. */
export function remainingNow(t: TimerView | null | undefined, phase: string, offsetMs: number, localNow: number): number | null {
  const ph = t?.phases?.[phase]
  if (!t || !ph) return null
  if (!t.running || t.phase !== phase) return ph.remaining_s
  const at = Date.parse(t.server_time)
  if (Number.isNaN(at)) return ph.remaining_s
  return ph.remaining_s - Math.floor((localNow + offsetMs - at) / 1000)
}
/** « mm:ss », ou « +mm:ss » en dépassement ; « h:mm:ss » au-delà d'une heure. */
export function fmtClock(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return '--:--'
  const a = Math.abs(Math.trunc(s)), h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), r = a % 60
  const body = (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(r).padStart(2, '0')
  return (s < 0 ? '+' : '') + body
}
/** Part écoulée (0 à 1) pour l'anneau du minuteur. */
export function elapsedRatio(remaining: number | null, plannedMin: number): number {
  if (remaining === null || plannedMin <= 0) return 0
  return Math.min(1, Math.max(0, 1 - remaining / (plannedMin * 60)))
}

// ---- flux en direct (points 5, 6) -------------------------------------------------------------------------------------------
/** Types d'événements écoutés (le champ `event:` est le type : `onmessage` ne reçoit rien). */
export const EVENT_TYPES = [
  'session.created', 'session.updated', 'session.deleted', 'phase.changed', 'timer.changed', 'focus.changed',
  'term.added', 'term.updated', 'term.deleted', 'term.promoted', 'question.added', 'question.updated', 'question.deleted',
  'coverage.changed', 'open_point.added', 'open_point.updated', 'open_point.deleted', 'rule.added', 'rule.updated', 'rule.deleted',
  'scribe.changed', 'contribution.added', 'contribution.decided', 'contribution.withdrawn', 'votes.changed', 'tick', 'reset', 'bye',
] as const
export type LiveEvent = { id?: string; type: string; at?: string; session_id?: string | null; data?: Record<string, unknown> }

/** Erreur d'EventSource : `CLOSED` (2) = refus définitif (statut non 200 : 401, 404, 429…) → sondage ; sinon le navigateur se reconnecte seul. */
export function onStreamError(readyState: number): 'poll' | 'wait' { return readyState === 2 ? 'poll' : 'wait' }
/** `bye` : `max_duration` → laisser EventSource se reconnecter ; `access_lost` → fermer et le dire. */
export function byeAction(reason: unknown): 'reconnect' | 'stop' { return reason === 'access_lost' ? 'stop' : 'reconnect' }
/** URL du flux : première connexion avec `?after=` (EventSource ne pose pas d'en-tête) ; ensuite `Last-Event-ID` l'emporte côté serveur. */
export function streamUrl(pid: string, after: string | null | undefined, poll = false): string {
  const q = new URLSearchParams()
  if (poll) q.set('poll', '1')
  if (after) q.set('after', after)
  const s = q.toString()
  return `/api/projects/${encodeURIComponent(pid)}/workshop/events${s ? '?' + s : ''}`
}
/** Événements qui obligent le poste du scribe à recharger : seul le scribe écrit le contenu de l'atelier, il n'a donc à
 *  recharger que ce qui vient des autres (contributions, votes, main reprise) ; s'il ne tient pas la main, tout. */
export function scribeNeedsReload(type: string, holdsPen: boolean): boolean {
  if (type === 'tick' || type === 'bye') return false
  if (!holdsPen) return true
  return type.startsWith('contribution.') || type === 'votes.changed' || type === 'scribe.changed' || type === 'reset'
}
/** Regroupe des demandes de rechargement : une seule exécution par fenêtre de `ms` (300 à 500 ms, point 6). */
type Timers = { set: (f: () => void, ms: number) => unknown; clear: (h: unknown) => void }
// fonctions enveloppées : appeler `setTimeout` comme méthode d'un objet lève « Illegal invocation » dans le navigateur
const DEFAULT_TIMERS: Timers = { set: (f, ms) => setTimeout(f, ms), clear: h => clearTimeout(h as ReturnType<typeof setTimeout>) }
export function batcher(fn: () => void, ms = 400, timers: Timers = DEFAULT_TIMERS) {
  let h: unknown = null
  return {
    push() { if (h === null) h = timers.set(() => { h = null; fn() }, ms) },
    cancel() { if (h !== null) { timers.clear(h); h = null } },
  }
}

// ---- siège du scribe (points 1, 4) ------------------------------------------------------------------------------------------
export const seatKey = (pid: string) => 'of.ws.seat.' + pid
/** Renouveler le bail seulement après une longue inactivité d'écriture (chaque écriture le renouvelle déjà) : 10 min sur 15. */
export function shouldRenewSeat(lastWriteAt: number, localNow: number, idleS = 900): boolean {
  return localNow - lastWriteAt >= Math.max(60, idleS - 300) * 1000
}

// ---- glossaire et couverture ------------------------------------------------------------------------------------------------
export function norm(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/s\b/g, '')
}
export interface TermLite { id: string; term: string; definition?: string; synonyms?: string[]; status?: TermStatus; kind?: PromoKind }
export type Hint = { kind: 'duplicate'; a: string; b: string; aId: string; bId: string } | { kind: 'circular'; term: string; id: string } | { kind: 'undefined'; term: string; id: string }
/** Propositions déterministes de Krakie sur le glossaire (aucun LLM) : doublons probables (accents, pluriels, synonymes),
 *  définitions circulaires, termes encore sans définition. Le scribe décide ; rien n'est appliqué ici. */
export function glossaryHints(terms: TermLite[], max = 6): Hint[] {
  const out: Hint[] = []
  const seen = new Map<string, TermLite>()
  for (const t of terms) {
    for (const v of [t.term, ...(t.synonyms ?? [])]) {
      const k = norm(v)
      if (!k) continue
      const o = seen.get(k)
      if (o && o.id !== t.id && !out.some(h => h.kind === 'duplicate' && ((h.aId === o.id && h.bId === t.id) || (h.aId === t.id && h.bId === o.id)))) {
        out.push({ kind: 'duplicate', a: o.term, b: t.term, aId: o.id, bId: t.id })
      } else if (!o) seen.set(k, t)
    }
  }
  for (const t of terms) {
    const d = norm(t.definition ?? ''), k = norm(t.term)
    if (d && k && (' ' + d + ' ').includes(' ' + k + ' ')) out.push({ kind: 'circular', term: t.term, id: t.id })
  }
  // un lien (relation) se comprend par sa phrase : pas de définition exigée
  for (const t of terms) if (!(t.definition ?? '').trim() && t.status !== 'heard' && t.kind !== 'relation' && t.kind !== 'enum_value') out.push({ kind: 'undefined', term: t.term, id: t.id })
  return out.slice(0, max)
}
/** Compte par statut. */
export function statusCounts(terms: { status: TermStatus }[]): Record<TermStatus, number> {
  const c: Record<TermStatus, number> = { heard: 0, defined: 0, validated: 0 }
  for (const t of terms) c[t.status] = (c[t.status] ?? 0) + 1
  return c
}
/** Compte par niveau de couverture. */
export function levelCounts(qs: { level: Level }[]): Record<Level, number> {
  const c: Record<Level, number> = { full: 0, partial: 0, none: 0 }
  for (const q of qs) c[q.level] = (c[q.level] ?? 0) + 1
  return c
}

// ---- carte : coupe un libellé en lignes courtes (rendu SVG, texte seul) -----------------------------------------------------
export function wrapLabel(text: string, max = 16, lines = 3): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const out: string[] = []
  let cur = ''
  for (const w of words) {
    if (!cur) cur = w
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w
    else { out.push(cur); cur = w }
  }
  if (cur) out.push(cur)
  if (out.length > lines) { const keep = out.slice(0, lines); keep[lines - 1] = keep[lines - 1].replace(/.{0,1}$/, '…'); return keep }
  return out
}

// ---- bandeau d'événements de la vue projetée : texte seul, vocabulaire métier ------------------------------------------------
/** Ligne lisible d'un événement pour le bandeau (clé i18n + paramètres), ou null s'il ne se montre pas. Les votes restent anonymes. */
export function tickerLine(e: LiveEvent): { key: string; params: Record<string, string> } | null {
  const d = (e.data ?? {}) as Record<string, unknown>
  const s = (k: string) => (typeof d[k] === 'string' ? (d[k] as string).slice(0, 120) : '')
  switch (e.type) {
    case 'term.added': return { key: 'ws.tick.termAdded', params: { term: s('term') } }
    case 'term.promoted': return { key: 'ws.tick.promoted', params: { term: s('term') } }
    case 'term.updated': return s('status') === 'validated' ? { key: 'ws.tick.validated', params: { term: s('term') } } : null
    case 'question.added': return { key: 'ws.tick.questionAdded', params: { text: s('text') } }
    case 'contribution.added': return { key: d.kind === 'question' ? 'ws.tick.proposedQ' : 'ws.tick.proposedT', params: { text: s('text') } }
    case 'votes.changed': return { key: 'ws.tick.vote', params: {} }   // anonyme ; regroupé par pushTicker
    case 'open_point.added': return { key: 'ws.tick.openPoint', params: { text: s('text') } }
    case 'phase.changed': return { key: 'ws.tick.phase', params: { phase: s('phase') } }
    default: return null
  }
}

// ---- auteurs : humain ou Krakie, collègue virtuelle (D-L57-02 ; son comportement arrive en L58) ---------------------------
export interface AuthorLike { name?: string; author?: string; agent?: string; kind?: string; first_name?: string }
/** Krakie est reconnue par un identifiant réservé côté serveur (`agent`, `author` ou `kind` = « krakie »), jamais par le prénom
 *  saisi : un participant qui tape « Krakie » reste un humain. */
export const isKrakie = (a: AuthorLike) => a.agent === 'krakie' || a.author === 'krakie' || a.kind === 'krakie'
/** Nom affiché : « Krakie » pour la collègue virtuelle, sinon le prénom donné, sinon l'identifiant du compte. */
export function authorName(a: AuthorLike, krakie = 'Krakie'): string { return isKrakie(a) ? krakie : (a.first_name || a.name || a.author || '?') }

// ---- reprise du chargement (revue devfront it1) ----------------------------------------------------------------------------
/** Attente avant le n-ième nouvel essai du premier chargement (0, 1, 2…) : 2 s, 5 s, puis toutes les 10 s. */
export function retryDelay(attempt: number): number { return [2000, 5000][attempt] ?? 10000 }

// ---- bandeau de la vue projetée : regroupé, sans doublon, trois lignes (revue scout it1) ------------------------------------
export interface TickerItem { key: string; params: Record<string, string>; n: number; id: number }
/** Ajoute une ligne au bandeau : une ligne identique remonte en tête au lieu de se répéter ; les votes se regroupent
 *  (« 3 nouveaux votes ») ; « Dans le modèle : X » remplace « Nouveau terme : X » ; on garde les `max` plus récentes. */
export function pushTicker(list: TickerItem[], line: { key: string; params: Record<string, string> }, id: number, max = 3): TickerItem[] {
  const same = (a: { key: string; params: Record<string, string> }) => a.key === line.key && JSON.stringify(a.params) === JSON.stringify(line.params)
  let rest = list
  let n = 1
  const prev = list.find(same)
  if (prev) { n = line.key === 'ws.tick.vote' ? prev.n + 1 : prev.n; rest = list.filter(x => x !== prev) }
  if (line.key === 'ws.tick.promoted' || line.key === 'ws.tick.validated') rest = rest.filter(x => !(x.key === 'ws.tick.termAdded' && x.params.term === line.params.term))
  return [{ ...line, n, id }, ...rest].slice(0, max)
}
