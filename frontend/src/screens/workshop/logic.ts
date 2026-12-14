// Atelier métier (L57) : logique pure, sans React ni réseau. Chargée telle quelle par `node --test`
// (frontend/tests/workshop_logic.test.mjs) : uniquement des types effaçables, pas d'enum ni de JSX.

/** Déroulé Data Therapy (L58, D-L58-03, CONTRACTS §22) : cadrage, quatre phases du framework, restitution. Le serveur migre les
 *  anciennes phases L56/L57 ; l'ordre affiché vient de `GET …/workshop` → `phases` quand il est connu (`phaseOrder`). */
export type Phase = 'framing' | 'discovery' | 'draft_modeling' | 'source_mapping' | 'rules_capture' | 'wrap_up'
export const PHASES: Phase[] = ['framing', 'discovery', 'draft_modeling', 'source_mapping', 'rules_capture', 'wrap_up']
/** Anciennes phases (L56/L57) → phase Data Therapy : même rattachement que le serveur (`legacy_phases`), pour un vieux lien ou cache. */
export const LEGACY_PHASES: Record<string, Phase> = { glossary: 'discovery', use_cases: 'discovery', entities: 'draft_modeling', examples: 'rules_capture', rules: 'rules_capture', prioritization: 'discovery' }
/** Identifiant de phase connu, ancien identifiant rattaché, sinon le cadrage. */
export function normPhase(ph: string | null | undefined): Phase {
  if (ph && (PHASES as string[]).includes(ph)) return ph as Phase
  if (ph && isCustomPhase(ph)) return ph as Phase   // L60 : phase personnalisée du déroulé (« x-<8 hex> »), gardée telle quelle
  return (ph && LEGACY_PHASES[ph]) || 'framing'
}
/** Ordre des phases : celui du serveur s'il est fourni et valide, sinon la liste locale. */
export function phaseOrder(server?: { id: string }[] | null): Phase[] {
  const ids = (server ?? []).map(x => x.id).filter((x): x is Phase => (PHASES as string[]).includes(x))
  return ids.length ? ids : PHASES
}
export type TermStatus = 'heard' | 'defined' | 'validated'
export type Level = 'full' | 'partial' | 'none'
export type PromoKind = 'class' | 'attribute' | 'relation' | 'enum_value' | 'link'
export const PROMO_KINDS: PromoKind[] = ['class', 'attribute', 'relation', 'enum_value', 'link']
export const REACTIONS = ['agree', 'disagree', 'unclear', 'important'] as const
export type Reaction = typeof REACTIONS[number]

export interface TimerPhase { planned_min: number; elapsed_s: number; remaining_s: number; enabled?: boolean; label?: string; builtin?: Phase | null; position?: number | null }
export interface TimerBreak { every_min: number; minutes: number; worked_s: number; next_at_s: number; due: boolean; applicable?: boolean }
export interface TimerView {
  phase: Phase; index: number; count: number; running: boolean; started_at: string | null; server_time: string; phases: Record<string, TimerPhase>; break?: TimerBreak
  order?: string[]; status?: SessionStatus   // L60 : phases actives dans l'ordre du déroulé ; statut de la séance
}

// ---- erreurs : traduites par code stable (review devfront it1, point 10), `detail` en secours --------------------------------
/** Codes de `backend/ontoforge/workshop/messages.py` (et deux codes du partage utiles à l'atelier). Clé i18n : `ws.err.<code>`. */
export const ERROR_CODES = [
  'scribe_required', 'scribe_busy', 'scribe_lost', 'not_scribe', 'session_not_found', 'term_not_found', 'question_not_found',
  'open_point_not_found', 'rule_not_found', 'focus_not_found', 'required', 'too_long', 'too_many', 'bad_chars', 'bad_type', 'bad_value',
  'unknown_field', 'bad_body', 'bad_date', 'bad_first_name', 'limit_reached', 'duplicate_term', 'already_promoted', 'promotion_needs',
  'promotion_bad_name', 'promotion_refused', 'contribution_rate', 'contribution_queue_full', 'contribution_not_found',
  'contribution_decided', 'target_not_found', 'already_voted', 'not_author', 'too_many_streams', 'access_context_missing',
  'link_label_ignored', 'unknown_entity', 'read_only',
  // L58 : tableau blanc et passage au modèle (CONTRACTS §22)
  'board_rate', 'board_limit', 'board_other_session', 'note_not_found', 'group_not_found', 'link_not_found', 'dot_not_found',
  'note_decided', 'note_not_on_wall', 'link_same_group', 'duplicate_link', 'dots_exhausted', 'already_handed_over',
  'link_ends_not_terms', 'link_needs_label', 'not_a_candidate', 'candidate_ends_not_classes', 'link_self', 'board_author_limit', 'ai_daily', 'snapshot_read_rate',
  // L58 : fiche de règle et niveaux de classification
  'bad_rule_code', 'duplicate_rule_code', 'bad_level_id', 'duplicate_level', 'classification_in_use', 'data_source_not_found',
  'rule_logic_incomplete', 'merge_promoted',
  // L58 : astuces de l'animateur et rôles de Krakie avec IA (CONTRACTS §22.2)
  'disagreement_not_found', 'duplicate_disagreement', 'disagreement_mismatch',
  'tips_rate', 'tip_not_found', 'ai_disabled', 'ai_busy', 'ai_rate', 'ai_nothing_to_send', 'ai_provider_unavailable', 'ai_provider_error',
  // L60 : cycle de vie, déroulé, pause et clôture, instantanés, IA du propriétaire (journal/L60/contrat.md)
  'lifecycle_disabled', 'term_not_promoted', 'duplicate_state', 'agenda_builtin_missing', 'agenda_duplicate', 'agenda_too_many_custom',
  'agenda_empty', 'agenda_current_phase', 'phase_disabled', 'session_paused', 'session_closed', 'session_bad_transition',
  'snapshot_limit', 'snapshot_too_big', 'snapshot_rate', 'snapshot_protected', 'snapshot_not_found', 'ai_owner_only',
  // L61 : demandes des participants (journal/L61/contrat.md §2)
  'request_not_found', 'request_target_not_found', 'request_subject_required', 'request_already_open', 'request_limit', 'request_rate',
  'request_bad_transition', 'request_not_author',
  // L63 : reprise de la main, version du projet (journal/L63/contrat.md §2)
  'force_too_soon', 'precondition_required', 'conflict',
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
  'scribe.changed', 'contribution.added', 'contribution.decided', 'contribution.withdrawn', 'votes.changed',
  // L58 : tableau blanc, Krakie, réglages (CONTRACTS §22)
  'note.added', 'note.updated', 'note.deleted', 'note.pending', 'note.decided', 'group.added', 'group.updated', 'group.deleted',
  'link.added', 'link.updated', 'link.deleted', 'dots.changed', 'krakie.said', 'settings.changed',
  'data_source.added', 'data_source.updated', 'data_source.deleted',
  'krakie.tip', 'krakie.tip_dismissed', 'krakie.ai_proposed',   // L58 : astuces de l'animateur, rôles avec IA (CONTRACTS §22.2)
  'disagreement.added', 'disagreement.updated', 'disagreement.deleted',   // L58 : désaccords signalés enregistrés (B1)
  'session.paused', 'session.resumed', 'session.closed', 'session.reopened', 'snapshot.created', 'snapshot.deleted',   // L60
  'term.lifecycle_changed', 'markers.changed',
  'scribe.taken_over', 'items.attached',   // L63 : reprise de la main, éléments rattachés à une séance
  'request.created', 'request.updated',   // L61 : demandes des participants (ni compte, ni prénom, ni texte)
  'tick', 'reset', 'bye',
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
/** Événements qui obligent le poste du scribe à recharger : le scribe écrit l'essentiel du contenu de l'atelier, il n'a donc à
 *  recharger que ce qui vient des autres (contributions, votes, post-it, liens, main reprise) ; s'il ne tient pas la main, tout. */
export function scribeNeedsReload(type: string, holdsPen: boolean): boolean {
  if (type === 'tick' || type === 'bye') return false
  if (!holdsPen) return true
  // L58 : post-it, gommettes et liens des participants (tout membre trace un lien), post-it de Krakie au bac
  return type.startsWith('contribution.') || type === 'votes.changed' || type === 'scribe.changed' || type === 'scribe.taken_over' || type === 'items.attached' || type === 'reset'
    || type === 'note.added' || type === 'note.updated' || type === 'note.deleted' || type === 'note.pending' || type === 'dots.changed'
    || type.startsWith('link.')
}
/** L62 : événement du tableau seul (post-it, groupe, trait, gommette) : relire le tableau suffit. Un événement qui porte un terme ou un
 *  résultat (`term_id`, `result` : promotion en terme, relation, élément) change aussi le glossaire : relecture de tout l'atelier. */
export function boardOnlyEvent(type: string, data?: unknown): boolean {
  if (!(type.startsWith('note.') || type.startsWith('group.') || type.startsWith('link.') || type === 'dots.changed')) return false
  const d = (data ?? {}) as Record<string, unknown>
  return !('term_id' in d) && !('result' in d)
}
/** L62 (journal/L62/perf-contrat.md) : identifiant d'événement `<epoch>-<seq>` ; vrai si `id` n'est pas plus récent que `mark` (même `epoch`).
 *  Les événements d'une écriture sont publiés avant sa réponse, qui porte `X-Workshop-Event-Id` : ceux-là sont l'écho de notre geste. */
export function isEchoOf(id: string | undefined, mark: string | null): boolean {
  if (!id || !mark) return false
  const a = id.split('-'), b = mark.split('-')
  if (a.length !== 2 || b.length !== 2 || a[0] !== b[0]) return false
  const x = Number(a[1]), y = Number(b[1])
  return Number.isInteger(x) && Number.isInteger(y) && x <= y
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

// ---- fraîcheur de la vue projetée (L62) -------------------------------------------------------------------------------------
/** Âge maximal d'une lecture de la projection avant relecture automatique (filet : événements perdus, changement du modèle hors atelier). */
export const PROJECTION_MAX_AGE_MS = 30_000
/** Âge en secondes de la dernière lecture réussie (jamais négatif). */
export function ageSeconds(fetchedAt: number, now: number): number { return Math.max(0, Math.floor((now - fetchedAt) / 1000)) }
/** Faut-il relire maintenant ? Onglet visible seulement ; au-delà de l'âge maximal. */
export function projectionStale(fetchedAt: number, now: number, hidden: boolean, maxAge = PROJECTION_MAX_AGE_MS): boolean { return !hidden && now - fetchedAt >= maxAge }
/** Ne garder que la réponse de la dernière lecture demandée : une réponse plus ancienne arrivée après une plus récente est jetée. */
export function latestOnly() {
  let n = 0
  return { next: () => ++n, isLatest: (k: number) => k === n }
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

// ---- tableau blanc (L58) : géométrie pure du mur ----------------------------------------------------------------------------
/** Taille fixe d'un post-it et d'un cadre de groupe : la mise en page est la même chez tous (BA, participants, écran projeté). */
export const NOTE_W = 112, NOTE_H = 92, NOTE_GAP = 8, GROUP_PAD = 10, GROUP_HEAD = 36, GROUP_COLS = 3
export const NOTE_MAX = 200
export interface Rect { x: number; y: number; w: number; h: number }
/** Cadre d'un groupe de `n` post-it : trois colonnes (place pour le titre et ses boutons), une rangée vide au minimum (pour y déposer). */
export function groupSize(n: number): { w: number; h: number } {
  const cols = GROUP_COLS, rows = Math.max(1, Math.ceil(n / GROUP_COLS))
  return { w: GROUP_PAD * 2 + cols * NOTE_W + (cols - 1) * NOTE_GAP, h: GROUP_HEAD + GROUP_PAD + rows * NOTE_H + (rows - 1) * NOTE_GAP }
}
/** Position d'un post-it dans son groupe (ordre d'arrivée). */
export function slotInGroup(g: { x: number; y: number }, i: number): { x: number; y: number } {
  return { x: g.x + GROUP_PAD + (i % GROUP_COLS) * (NOTE_W + NOTE_GAP), y: g.y + GROUP_HEAD + Math.floor(i / GROUP_COLS) * (NOTE_H + NOTE_GAP) }
}
const overlaps = (a: Rect, b: Rect, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m
/** Premier emplacement libre (balayage par rangées, de gauche à droite) pour un rectangle `w` × `h` dans une largeur donnée. */
export function freeSpot(taken: Rect[], w: number, h: number, width = 1100, step = 24, margin = 12): { x: number; y: number } {
  for (let y = 16; y < 20000; y += step) for (let x = 16; x + w <= Math.max(width, w + 32); x += step) {
    const r = { x, y, w, h }
    if (!taken.some(t => overlaps(r, t, margin))) return { x, y }
  }
  return { x: 16, y: 16 }
}
/** Rectangle qui contient le point, en partant du dernier (le plus haut à l'écran). */
export function hitRect<T extends Rect>(rects: T[], x: number, y: number): T | null {
  for (let i = rects.length - 1; i >= 0; i--) { const r = rects[i]; if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r }
  return null
}
/** Mise en page du mur : cadres des groupes (taille selon leurs post-it), post-it placés (dans leur groupe ou libres),
 *  étendue totale. Coordonnées du serveur décalées pour que tout soit visible (elles peuvent être négatives). */
export interface LaidNote<N> { note: N; x: number; y: number; w: number; h: number; inGroup: boolean }
export interface LaidGroup<G> { group: G; x: number; y: number; w: number; h: number; count: number }
export function layoutBoard<N extends { id: string; x: number; y: number; group_id: string | null }, G extends { id: string; x: number; y: number }>(notes: N[], groups: G[]) {
  const members = new Map<string, N[]>()
  for (const n of notes) if (n.group_id && groups.some(g => g.id === n.group_id)) { const a = members.get(n.group_id) ?? []; a.push(n); members.set(n.group_id, a) }
  const xs = [...notes.map(n => n.x), ...groups.map(g => g.x)], ys = [...notes.map(n => n.y), ...groups.map(g => g.y)]
  const ox = xs.length ? Math.min(0, Math.min(...xs)) : 0, oy = ys.length ? Math.min(0, Math.min(...ys)) : 0
  const laidGroups: LaidGroup<G>[] = groups.map(g => { const s = groupSize((members.get(g.id) ?? []).length); return { group: g, x: g.x - ox, y: g.y - oy, w: s.w, h: s.h, count: (members.get(g.id) ?? []).length } })
  const laidNotes: LaidNote<N>[] = []
  for (const lg of laidGroups) (members.get(lg.group.id) ?? []).forEach((n, i) => { const p = slotInGroup(lg, i); laidNotes.push({ note: n, x: p.x, y: p.y, w: NOTE_W, h: NOTE_H, inGroup: true }) })
  for (const n of notes) if (!laidNotes.some(l => l.note.id === n.id)) laidNotes.push({ note: n, x: n.x - ox, y: n.y - oy, w: NOTE_W, h: NOTE_H, inGroup: false })
  const all: Rect[] = [...laidGroups, ...laidNotes]
  const width = Math.max(0, ...all.map(r => r.x + r.w)) + 24, height = Math.max(0, ...all.map(r => r.y + r.h)) + 24
  return { groups: laidGroups, notes: laidNotes, width, height, ox, oy }
}
// ---- liens nommés entre cartes (L58, journal/L58/liens-contrat.md) ------------------------------------------------------------
export type CardKind = 'note' | 'group'
export interface CardEnd { kind: CardKind; id: string }
/** Extrémités d'un lien : `source_kind` / `target_kind` absents (lien ancien) ou chaîne seule = groupe. */
export function linkEnds(l: { source: string | CardEnd; target: string | CardEnd; source_kind?: CardKind | null; target_kind?: CardKind | null }): { s: CardEnd; t: CardEnd } {
  const end = (v: string | CardEnd, k?: CardKind | null): CardEnd => (typeof v === 'string' ? { kind: k ?? 'group', id: v } : v)
  return { s: end(l.source, l.source_kind), t: end(l.target, l.target_kind) }
}
export const sameEnd = (a: CardEnd | null | undefined, b: CardEnd | null | undefined) => !!a && !!b && a.kind === b.kind && a.id === b.id
/** Point de sortie du rectangle `r` sur la droite qui va de son centre vers `to` (bord du cadre ; le centre si `to` est au centre). */
export function rectEdge(r: Rect, to: { x: number; y: number }): { x: number; y: number } {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = to.x - cx, dy = to.y - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const s = Math.min(dx ? r.w / 2 / Math.abs(dx) : Infinity, dy ? r.h / 2 / Math.abs(dy) : Infinity, 1)
  return { x: cx + dx * s, y: cy + dy * s }
}
const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
/** Trait d'un lien entre deux cartes : du bord de la source au bord de la cible, milieu (étiquette) et angle (flèche).
 *  Une carte contenue dans l'autre (post-it relié à son propre groupe) : trait du post-it vers le haut du cadre. */
export function linkGeom(a: Rect, b: Rect): { x1: number; y1: number; x2: number; y2: number; mx: number; my: number; angle: number } {
  let p1, p2
  if (inside(a, b) || inside(b, a)) {
    const [inner, outer] = inside(a, b) ? [a, b] : [b, a]
    const ip = { x: inner.x + inner.w / 2, y: inner.y }, op = { x: inner.x + inner.w / 2, y: outer.y }
    ;[p1, p2] = inner === a ? [ip, op] : [op, ip]
  } else {
    p1 = rectEdge(a, { x: b.x + b.w / 2, y: b.y + b.h / 2 }); p2 = rectEdge(b, { x: a.x + a.w / 2, y: a.y + a.h / 2 })
  }
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2, angle: Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI }
}
/** Carte sous le point : post-it d'abord (ils sont au-dessus des cadres), puis groupe. */
export function hitCard(notes: (Rect & { note: { id: string } })[], groups: (Rect & { group: { id: string } })[], x: number, y: number): CardEnd | null {
  const n = hitRect(notes, x, y); if (n) return { kind: 'note', id: n.note.id }
  const g = hitRect(groups, x, y); return g ? { kind: 'group', id: g.group.id } : null
}
/** Rectangle d'une carte dans la mise en page (avec, s'il y a lieu, la position en cours de glisser). */
export function cardRect(end: CardEnd, lay: { notes: (Rect & { note: { id: string; group_id?: string | null } })[]; groups: (Rect & { group: { id: string } })[] },
  drag?: { kind: CardKind; id: string; x: number; y: number } | null): Rect | null {
  if (end.kind === 'group') {
    const g = lay.groups.find(x => x.group.id === end.id); if (!g) return null
    return drag && drag.kind === 'group' && drag.id === end.id ? { ...g, x: drag.x, y: drag.y } : g
  }
  const n = lay.notes.find(x => x.note.id === end.id); if (!n) return null
  if (drag?.kind === 'note' && drag.id === end.id) return { ...n, x: drag.x, y: drag.y }
  if (drag?.kind === 'group' && n.note.group_id === drag.id) {
    const g = lay.groups.find(x => x.group.id === drag.id)
    if (g) return { ...n, x: n.x + drag.x - g.x, y: n.y + drag.y - g.y }
  }
  return n
}
export const LINK_LABEL_MAX = 80
/** Gommettes d'un compte sur une cible (pour en retirer une). */
export function myDotOn(mine: { id: string; target: { id: string }; phase: string }[], targetId: string, phase: string) {
  return mine.find(d => d.target.id === targetId && d.phase === phase) ?? null
}

// ---- fiche de règle (L58, Rule Capture Sheet, contrat journal/L58/rulecard-contrat.md) -------------------------------------
export const COND_OPS = ['equals', 'not_equals', 'contains', 'not_contains', 'in', 'not_in', 'greater_than', 'greater_or_equal', 'less_than', 'less_or_equal', 'is_empty', 'is_not_empty'] as const
export const ACTION_OPS = ['becomes', 'must_equal', 'must_not_equal', 'must_be_in', 'must_be_empty', 'must_not_be_empty'] as const
export const SEVERITIES = ['low', 'medium', 'critical'] as const
export interface Clause { entity: string; attribute: string; operator: string; value: string; values: string[]; term_id: string | null }
export const emptyClause = (): Clause => ({ entity: '', attribute: '', operator: '', value: '', values: [], term_id: null })
/** Ce qu'attend l'opérateur : une valeur, une liste de valeurs, ou rien. */
/** Méta de l'éditeur de fiche lue dans `GET …/workshop` (`rule_sheet`, `limits.text` ; revue devfront C6) : listes et longueurs
 *  du serveur, constantes locales en repli seulement. */
export interface RuleSheetServer {
  operators?: { condition?: string[]; action?: string[] }; no_value_operators?: string[]; list_operators?: string[]
  severities?: string[]; required?: string[]; limits?: { and_conditions?: number; clause_values?: number; related_terms?: number }
  scope?: { nature?: string[]; context?: string[] }   // L64 (SRC-06)
}

// ---- portée d'une règle (L64, SRC-06, D-L64-02) ------------------------------------------------------------------------------
// Deux axes choisis par une personne ; le serveur calcule une suggestion déterministe (jamais stockée) et le lieu d'exécution.
export type ScopeNature = 'structural' | 'business'
export type ScopeContext = 'batch' | 'loaded_graph'
export interface RuleScope { nature: ScopeNature | null; context: ScopeContext | null }
export const SCOPE_NATURES: readonly ScopeNature[] = ['structural', 'business']
export const SCOPE_CONTEXTS: readonly ScopeContext[] = ['batch', 'loaded_graph']
export const emptyScope = (): RuleScope => ({ nature: null, context: null })
/** Portée lue d'une fiche (ancienne fiche sans portée, valeur inconnue : rien de choisi). */
export function scopeIn(raw: unknown): RuleScope {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const n = SCOPE_NATURES.find(x => x === o.nature) ?? null, c = SCOPE_CONTEXTS.find(x => x === o.context) ?? null
  return { nature: n, context: c }
}
/** Valeurs affichées : le choix humain d'abord, sinon la suggestion du serveur (`fromSuggestion` liste les axes repris) ;
 *  lieu d'exécution conseillé déduit des données nécessaires (`batch` → connecteur, `loaded_graph` → requête après chargement). */
export function scopeShown(chosen: RuleScope, suggested?: Partial<RuleScope> | null) {
  const nature = chosen.nature ?? (suggested?.nature as ScopeNature | null | undefined) ?? null
  const context = chosen.context ?? (suggested?.context as ScopeContext | null | undefined) ?? null
  const fromSuggestion = (['nature', 'context'] as const).filter(k => chosen[k] === null && !!suggested?.[k])
  const runsIn = context === null ? null : context === 'batch' ? 'connector' as const : 'post_load_query' as const
  return { nature, context, fromSuggestion, runsIn }
}
export type SheetLen = 'code' | 'domain' | 'name' | 'abstract' | 'rule' | 'because' | 'impact' | 'remarks' | 'source_text' | 'entity' | 'attribute' | 'clause_value'
export interface SheetMeta { cond: string[]; action: string[]; severities: string[]; maxAnd: number; maxValues: number; len: Record<SheetLen, number>; arity: (op: string) => 'value' | 'values' | 'none' }
const LEN_DEFAULT: Record<SheetLen, number> = { code: 40, domain: 120, name: 80, abstract: 1000, rule: 1000, because: 1000, impact: 1000, remarks: 2000, source_text: 300, entity: 120, attribute: 120, clause_value: 200 }
export function sheetMeta(rs: RuleSheetServer | null | undefined, text?: Record<string, number> | null): SheetMeta {
  const list = (v: string[] | undefined, d: readonly string[]) => (Array.isArray(v) && v.length ? [...v] : [...d])
  const len = { ...LEN_DEFAULT }
  for (const k of Object.keys(len) as SheetLen[]) { const v = text?.[k]; if (typeof v === 'number' && v > 0) len[k] = v }
  const none = rs?.no_value_operators, many = rs?.list_operators
  return {
    cond: list(rs?.operators?.condition, COND_OPS), action: list(rs?.operators?.action, ACTION_OPS), severities: list(rs?.severities, SEVERITIES),
    maxAnd: rs?.limits?.and_conditions ?? 5, maxValues: rs?.limits?.clause_values ?? 50, len,
    arity: op => (Array.isArray(none) && Array.isArray(many) ? (many.includes(op) ? 'values' : none.includes(op) ? 'none' : 'value') : opArity(op)),
  }
}
export function opArity(op: string): 'value' | 'values' | 'none' {
  if (op === 'in' || op === 'not_in' || op === 'must_be_in') return 'values'
  if (op === 'is_empty' || op === 'is_not_empty' || op === 'must_be_empty' || op === 'must_not_be_empty') return 'none'
  return 'value'
}
/** Clause commencée (au moins un champ saisi) ; complète si entité, attribut, opérateur et valeur attendue sont là. */
export const clauseStarted = (c: Clause | null | undefined) => !!c && !!(c.entity.trim() || c.attribute.trim() || c.operator || c.value.trim() || c.values.length)
export function clauseComplete(c: Clause | null | undefined, arity: (op: string) => 'value' | 'values' | 'none' = opArity): boolean {
  if (!c || !c.entity.trim() || !c.attribute.trim() || !c.operator) return false
  const a = arity(c.operator)
  return a === 'none' ? true : a === 'values' ? c.values.some(v => v.trim()) : !!c.value.trim()
}
/** Clause envoyée au serveur : valeur ou liste selon l'opérateur ; `null` si rien n'est saisi. */
export function clauseOut(c: Clause | null | undefined, arity: (op: string) => 'value' | 'values' | 'none' = opArity): Clause | null {
  if (!clauseStarted(c)) return null
  const a = arity(c!.operator)
  return { entity: c!.entity.trim(), attribute: c!.attribute.trim(), operator: c!.operator, value: a === 'value' ? c!.value.trim() : '',
    values: a === 'values' ? c!.values.map(v => v.trim()).filter(Boolean) : [], term_id: c!.term_id || null }
}
/** Lecture d'une liste saisie « a ; b ; c » (point-virgule ou retour à la ligne : une valeur peut contenir une virgule). */
export const splitValues = (s: string) => s.split(/[;\n]/).map(x => x.trim()).filter(Boolean)
/** Phrase lisible d'une clause : « Véhicule . statut = immobilisé » (aperçu de la logique). */
export function clauseText(c: Clause | null | undefined, opWord: (op: string) => string, arity: (op: string) => 'value' | 'values' | 'none' = opArity): string {
  if (!clauseStarted(c)) return ''
  const a = arity(c!.operator)
  const v = a === 'values' ? '[' + c!.values.join(', ') + ']' : a === 'value' ? c!.value : ''
  return [`${c!.entity || '…'} . ${c!.attribute || '…'}`, c!.operator ? opWord(c!.operator) : '…', v].filter(Boolean).join(' ')
}
/** Champs modifiés d'une fiche (mise à jour partielle du serveur) ; la logique part en entier si une clause a changé. */
export function ruleDiff<T extends Record<string, unknown>>(base: T, form: T, keys: (keyof T)[]): Partial<T> {
  const out: Partial<T> = {}
  for (const k of keys) if (JSON.stringify(base[k] ?? null) !== JSON.stringify(form[k] ?? null)) out[k] = form[k]
  return out
}
/** Nom de fichier d'export : identifiant de la fiche, caractères sûrs seulement. */
export const cardFileName = (code: string) => 'rulecard-' + (code.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '') || 'regle') + '.json'

// ---- désaccords (L58, maquette 4, CONTRACTS §22.1) ---------------------------------------------------------------------------
export type DisagreementKind = 'same_word' | 'two_words'
export type DisagreementOutcome = 'keep_both' | 'merge' | 'open_point'
export const DISAGREEMENT_OUTCOMES: DisagreementOutcome[] = ['keep_both', 'merge', 'open_point']
export interface DisTerm { id: string; term: string; synonyms?: string[]; not_confused_with?: string }
export interface DisPoint { id: string; status: string; related_terms?: string[]; owner?: string; due?: string | null }
/** Désaccord signalé à la main par le BA (pas encore tranché, gardé dans l'onglet) : même mot avec une autre définition, ou deux mots. */
export interface ManualDisagreement { key: string; kind: DisagreementKind; aId: string; bId?: string | null; definition?: string; author?: string; reason?: string }
export interface Disagreement {
  key: string; kind: DisagreementKind; aId: string; bId: string | null
  /** deux fiches portent le même nom (doublon) ; deux mots repérés par un synonyme ; ou signalé à la main */
  why: 'same_name' | 'synonym' | 'manual'
  definition?: string; author?: string; reason?: string
  /** désaccord signalé enregistré sur le serveur (son identifiant), sinon repéré par Krakie */
  reported?: string
  /** point ouvert encore ouvert qui cite les termes en cause */
  point: DisPoint | null
}
const mentions = (field: string | undefined, name: string) => {
  const k = norm(name)
  return !!k && (field ?? '').split(/[;,\n]/).some(p => norm(p) === k)
}
/** Désaccords à trancher, calculés sur le glossaire (même règle que Krakie, sans IA) et les signalements du BA :
 *  deux fiches de même nom, ou un synonyme d'un terme qui est un autre terme. Une paire déjà tranchée « deux choses »
 *  (chacun « à ne pas confondre avec » l'autre) disparaît ; une fusion fait disparaître l'autre fiche, donc la paire. */
export function disagreements(terms: DisTerm[], points: DisPoint[], manual: ManualDisagreement[] = []): Disagreement[] {
  const byId = new Map(terms.map(t => [t.id, t]))
  const out: Disagreement[] = []
  const pairKey = (a: string, b: string) => [a, b].sort().join('|')
  const seen = new Set<string>()
  const pointFor = (ids: string[]) => points.find(p => p.status === 'open' && ids.every(i => (p.related_terms ?? []).includes(i))) ?? null
  const settled = (a: DisTerm, b: DisTerm) => mentions(a.not_confused_with, b.term) && mentions(b.not_confused_with, a.term)
  const push = (a: DisTerm, b: DisTerm, why: Disagreement['why'], m?: ManualDisagreement) => {
    const k = pairKey(a.id, b.id)
    if (m) {   // un signalement l'emporte sur le repérage de Krakie pour la même paire
      const i = out.findIndex(x => x.key === 'tw:' + k)
      if (i >= 0) out.splice(i, 1)
      else if (seen.has(k)) return
      seen.add(k)
      out.push({ key: m.key, kind: 'two_words', aId: a.id, bId: b.id, why, reason: m.reason, author: m.author, reported: m.key, point: pointFor([a.id, b.id]) })
      return
    }
    if (seen.has(k) || settled(a, b)) return
    seen.add(k)
    out.push({ key: 'tw:' + k, kind: 'two_words', aId: a.id, bId: b.id, why, point: pointFor([a.id, b.id]) })
  }
  const byName = new Map<string, DisTerm>()
  for (const t of terms) {
    const k = norm(t.term); if (!k) continue
    const o = byName.get(k)
    if (o) push(o, t, 'same_name'); else byName.set(k, t)
  }
  for (const t of terms) for (const s of t.synonyms ?? []) {
    const o = byName.get(norm(s))
    if (o && o.id !== t.id) push(t, o, 'synonym')
  }
  for (const m of manual) {
    const a = byId.get(m.aId); if (!a) continue
    if (m.kind === 'two_words') {
      const b = m.bId ? byId.get(m.bId) : undefined
      if (b && b.id !== a.id) push(a, b, 'manual', m)
      continue
    }
    if (!(m.definition ?? '').trim()) continue
    out.push({ key: m.key, kind: 'same_word', aId: a.id, bId: null, why: 'manual', definition: m.definition, author: m.author, reason: m.reason, reported: m.key, point: pointFor([a.id]) })
  }
  return out
}
/** Signalements ouverts du serveur → entrées de `disagreements` (termes encore présents). */
export function reportedToManual(list: { id: string; kind: DisagreementKind; term_id: string | null; other_term_id: string | null; definition: string; said_by: string; reason: string; status: string }[] | undefined): ManualDisagreement[] {
  return (list ?? []).filter(d => d.status === 'open' && d.term_id).map(d => ({ key: d.id, kind: d.kind, aId: d.term_id!, bId: d.other_term_id, definition: d.definition, author: d.said_by || undefined, reason: d.reason || undefined }))
}
/** Date AAAA-MM-JJ lisible dans la langue de l'écran (« 20 déc. 2026 », « 20 Dec 2026 ») ; telle quelle si elle n'est pas valide. */
export function fmtDay(iso: string | null | undefined, lang: string): string {
  if (!iso) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); if (!m) return iso
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
/** Corps de `POST …/glossary/{id}/disagreement` : seulement les champs utiles à l'issue choisie. */
export function disagreementBody(d: Pick<Disagreement, 'kind' | 'aId' | 'bId'> & { reported?: string }, outcome: DisagreementOutcome,
  o: { keep?: 'a' | 'b'; definition?: string; term?: string; owner?: string; due?: string; text?: string; session_id?: string | null } = {}): { termId: string; body: Record<string, unknown> } {
  const body: Record<string, unknown> = { kind: d.kind, outcome }
  if (o.session_id) body.session_id = o.session_id
  if (d.reported) body.disagreement_id = d.reported   // le serveur passe le signalement « tranché »
  let termId = d.aId
  if (d.kind === 'two_words') {
    // fusion : le terme gardé reçoit l'autre en synonyme ; le serveur attend le terme gardé dans le chemin
    if (outcome === 'merge' && o.keep === 'b' && d.bId) { termId = d.bId; body.other_term_id = d.aId } else body.other_term_id = d.bId
    if (outcome === 'merge' && (o.definition ?? '').trim()) body.definition = o.definition!.trim()
  } else {
    if (outcome === 'keep_both') { body.term = (o.term ?? '').trim(); body.definition = (o.definition ?? '').trim() }
    if (outcome === 'merge') body.definition = (o.definition ?? '').trim()
    if (outcome === 'open_point' && (o.definition ?? '').trim()) body.definition = o.definition!.trim()
  }
  if (outcome === 'open_point') {
    if ((o.owner ?? '').trim()) body.owner = o.owner!.trim()
    if (o.due) body.due = o.due
    if ((o.text ?? '').trim()) body.text = o.text!.trim()
  }
  return { termId, body }
}

// ---- L60 : déroulé souple (journal/L60/contrat.md §2) -----------------------------------------------------------------------
export type SessionStatus = 'live' | 'paused' | 'closed'
/** Entrée du déroulé d'une séance : phase intégrée (`builtin`) ou personnalisée (`builtin: null`, `id` « x-… »). */
export interface AgendaPhase { id?: string; builtin: Phase | null; label: string; enabled: boolean; planned_min: number; instruction: string; tmp?: string }   // tmp : clé d'écran d'une phase pas encore enregistrée
export const AGENDA_TEMPLATES = ['full', 'concept_mapping', 'express'] as const
export type AgendaTemplate = typeof AGENDA_TEMPLATES[number]
export interface AgendaLimits { custom: number; planned_min_max: number; label: number; instruction: number }
export const AGENDA_LIMITS: AgendaLimits = { custom: 3, planned_min_max: 480, label: 80, instruction: 500 }
export const isCustomPhase = (id: string | null | undefined) => !!id && /^x-[0-9a-f]{4,}$/i.test(id)
/** Déroulé par défaut (séance d'avant L60 sans `agenda`) : les six phases, actives, durées du minuteur. */
export function defaultAgenda(timer?: Pick<TimerView, 'phases'> | null): AgendaPhase[] {
  const dflt: Record<Phase, number> = { framing: 15, discovery: 45, draft_modeling: 30, source_mapping: 30, rules_capture: 45, wrap_up: 20 }
  return PHASES.map(p => ({ id: p, builtin: p, label: '', enabled: true, planned_min: timer?.phases?.[p]?.planned_min ?? dflt[p], instruction: '' }))
}
/** Identifiants des phases actives dans l'ordre : `timer.order` du serveur, sinon l'agenda, sinon les six phases. */
export function activeOrder(s: { agenda?: AgendaPhase[] | null; timer?: Pick<TimerView, 'order'> | null }): string[] {
  if (s.timer?.order?.length) return [...s.timer.order]
  if (s.agenda?.length) return s.agenda.filter(a => a.enabled).map(a => a.id ?? '').filter(Boolean)
  return [...PHASES]
}
/** Phase intégrée d'un identifiant de l'agenda (null pour une personnalisée). */
export function builtinOf(id: string, agenda?: AgendaPhase[] | null): Phase | null {
  const a = agenda?.find(x => x.id === id)
  if (a) return a.builtin
  if ((PHASES as string[]).includes(id)) return id as Phase
  return LEGACY_PHASES[id] ?? null
}
/** Libellé d'une phase : celui du déroulé (renommée ou personnalisée), sinon le libellé par défaut (`fallback(builtin)`). */
export function phaseName(id: string, agenda: AgendaPhase[] | null | undefined, fallback: (builtin: Phase) => string, removed = ''): string {
  const a = agenda?.find(x => x.id === id)
  if (a?.label.trim()) return a.label.trim()
  const b = builtinOf(id, agenda)
  return b ? fallback(b) : removed
}
/** Déplace l'élément `from` à la place `to` (copie). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return [...list]
  const out = [...list]; const [x] = out.splice(from, 1)
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x)
  return out
}
/** Contrôles du déroulé avant envoi (mêmes règles que le serveur) : clé i18n du premier problème, ou null. */
export function agendaProblem(list: AgendaPhase[], current: string | null, lim: AgendaLimits = AGENDA_LIMITS): string | null {
  if (!list.some(a => a.enabled)) return 'agenda_empty'
  if (list.filter(a => a.builtin === null).length > lim.custom) return 'agenda_too_many_custom'
  if (current && list.some(a => a.id === current && !a.enabled)) return 'agenda_current_phase'
  for (const a of list) {
    if (!Number.isInteger(a.planned_min) || a.planned_min < 1 || a.planned_min > lim.planned_min_max) return 'agenda_minutes'
    if (a.builtin === null && !a.label.trim()) return 'agenda_label'
  }
  return null
}
/** Corps `agenda` du `PUT …/sessions/{sid}` : une nouvelle phase n'a pas d'`id` ; textes rognés. */
export function agendaBody(list: AgendaPhase[]): AgendaPhase[] {
  return list.map(a => {
    const o: AgendaPhase = { builtin: a.builtin, label: a.label.trim(), enabled: a.enabled, planned_min: a.planned_min, instruction: a.builtin ? '' : a.instruction.trim() }
    if (a.id) o.id = a.id
    return o
  })
}
/** Durée totale des phases actives (minutes). */
export const agendaMinutes = (list: AgendaPhase[]) => list.filter(a => a.enabled).reduce((n, a) => n + (a.planned_min || 0), 0)

// ---- L60 : cycle de vie (contrat §1) ----------------------------------------------------------------------------------------
export interface LcState { id?: string; label: string }
export interface LcTransition { id?: string; name: string; source: string; target: string }
export interface Lifecycle { states: LcState[]; transitions: LcTransition[]; updated_at?: string | null; updated_by?: string | null }
/** Entité fantôme (signal du framework) : terme promu en classe (ou relié à une classe) sans cycle de vie. */
export function isPhantom(x: { promoted?: { kind: string } | null; promotion_state?: string | null; lifecycle?: Lifecycle | null }): boolean {
  return !!x.promoted && x.promotion_state === 'active' && (x.promoted.kind === 'class' || x.promoted.kind === 'link') && !(x.lifecycle?.states?.length)
}
/** Contrôles d'un cycle de vie avant envoi : clé du problème, ou null. Les transitions désignent leurs états par libellé. */
export function lifecycleProblem(lc: Lifecycle, maxStates = 12, maxTr = 30): string | null {
  const labels = lc.states.map(s => s.label.trim())
  if (!labels.length || labels.some(l => !l)) return 'lc_state_required'
  if (labels.length > maxStates || lc.transitions.length > maxTr) return 'too_many'
  const low = labels.map(l => l.toLowerCase())
  if (new Set(low).size !== low.length) return 'duplicate_state'
  for (const tr of lc.transitions) {
    if (!tr.name.trim()) return 'lc_transition_name'
    if (!low.includes(tr.source.trim().toLowerCase()) || !low.includes(tr.target.trim().toLowerCase())) return 'lc_transition_ends'
  }
  return null
}
/** Corps du `PUT …/glossary/{tid}/lifecycle` : états dans l'ordre, transitions par libellé d'état (le serveur accepte les deux). */
export function lifecycleBody(lc: Lifecycle, sessionId: string): { session_id: string; states: LcState[]; transitions: LcTransition[] } {
  return {
    session_id: sessionId,
    states: lc.states.map(s => (s.id ? { id: s.id, label: s.label.trim() } : { label: s.label.trim() })),
    transitions: lc.transitions.map(tr => ({ ...(tr.id ? { id: tr.id } : {}), name: tr.name.trim(), source: tr.source.trim(), target: tr.target.trim() })),
  }
}
/** Cycle de vie du serveur (transitions par identifiant d'état) → forme d'édition (transitions par libellé). */
export function lifecycleForEdit(lc: Lifecycle | null | undefined): Lifecycle {
  if (!lc) return { states: [], transitions: [] }
  const byId = new Map(lc.states.map(s => [s.id ?? '', s.label]))
  return { states: lc.states.map(s => ({ ...s })), transitions: lc.transitions.map(tr => ({ ...tr, source: byId.get(tr.source) ?? tr.source, target: byId.get(tr.target) ?? tr.target })) }
}

// ---- L60 : marqueur ≠ (contrat §5) ------------------------------------------------------------------------------------------
export interface DisagreementMarker { kind: 'term' | 'note' | 'group'; id: string; label?: string; disagreement_ids?: string[]; session_id?: string | null }
/** Identifiants marqués « ≠ » (désaccord ouvert), par genre. */
export function markerIds(list: DisagreementMarker[] | null | undefined): { term: Set<string>; card: Set<string> } {
  const term = new Set<string>(), card = new Set<string>()
  for (const m of list ?? []) (m.kind === 'term' ? term : card).add(m.id)
  return { term, card }
}

// ---- L60 (D-L60-06) : questions « passeport ou tampon » masquées option cycle de vie éteinte ----------------------------------
export const PASSPORT_QUESTIONS = ['lifecycle', 'independent_links'] as const
export type PassportQuestion = typeof PASSPORT_QUESTIONS[number]
/** Questions d'or à afficher et suggestion qui en découle ; option éteinte : aucune question, aucune suggestion (la décision reste). */
export function passportView(g: { lifecycle?: boolean | null; independent_links?: boolean | null } | null | undefined, lifecycle: boolean):
  { questions: readonly PassportQuestion[]; suggestion: 'concept' | 'attribute' | null } {
  if (!lifecycle) return { questions: [], suggestion: null }
  const v = g?.lifecycle ?? g?.independent_links ?? null
  return { questions: PASSPORT_QUESTIONS, suggestion: v === null ? null : v ? 'concept' : 'attribute' }
}
/** Clé i18n de la sortie attendue d'une phase : la découverte ne parle pas du test « passeport ou tampon » option éteinte. */
export function guideOutKey(phase: string, lifecycle: boolean): string {
  return 'ws.guide.' + phase + '.out' + (phase === 'discovery' && !lifecycle ? 'NoLc' : '')
}

// ---- L62 : Krakie sur le mur du participant ---------------------------------------------------------------------------------
export type KrakieBubble = { id: number; text: string; at: number }
export const BUBBLE_TTL_MS = 60_000
export const BUBBLE_MAX = 3
/** Ajoute les bulles d'un événement `krakie.said` (données non fiables : chaînes seulement, 300 caractères, 3 au plus). */
export function pushBubbles(list: KrakieBubble[], said: unknown, now: number, next: () => number): KrakieBubble[] {
  const fresh = Array.isArray(said) ? said.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, BUBBLE_MAX) : []
  if (!fresh.length) return list
  return [...list, ...fresh.map(text => ({ id: next(), text: text.slice(0, 300), at: now }))].slice(-BUBBLE_MAX)
}
/** État de Krakie montré au participant : la séance en pause ou close l'emporte sur le volume. */
export type MateState = 'silent' | 'discreet' | 'active' | 'paused' | 'closed'
export function mateState(volume: string | undefined, status: string | undefined): MateState {
  if (status === 'closed') return 'closed'
  if (status === 'paused') return 'paused'
  return volume === 'silent' || volume === 'active' ? volume : 'discreet'
}
/** Bulles visibles : en mode actif seulement, séance en cours, plus récentes que la durée de vie (une pause ou une clôture les
 *  efface : Workshop.tsx vide la liste à chaque changement de statut). */
export function visibleBubbles(list: KrakieBubble[], state: MateState, now: number): KrakieBubble[] {
  return state === 'active' ? list.filter(b => now - b.at < BUBBLE_TTL_MS) : []
}
