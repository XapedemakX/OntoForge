// Correctifs optimistes de la vue d'atelier (L62) : séance (phase, interrupteurs, minuteur, focus, pause) et listes (questions,
// points ouverts, termes). Fonctions pures, absolues, idempotentes (voir optimistic.ts).
import type { AttachReply, OpenPoint, Participant, Question, ReportedDisagreement, Rule, Session, SourceLine, SourceMatrixView, Term, WorkshopView } from './wapi'

type V = WorkshopView
export const patchSession = (sid: string, f: (s: Session) => Session) => (v: V): V => ({ ...v, sessions: v.sessions.map(s => (s.id === sid ? f(s) : s)) })
export const setSessionFields = (sid: string, fields: Partial<Session>) => patchSession(sid, s => ({ ...s, ...fields }))
export const setPhase = (sid: string, phase: string) => patchSession(sid, s => ({ ...s, phase: phase as Session['phase'], timer: { ...s.timer, phase: phase as Session['phase'] } }))

/** Minuteur : `offset` = écart d'horloge client/serveur (live.offset), `now` = Date.now(). Pause : le reste se fige à sa valeur du moment. */
export const setTimer = (sid: string, action: 'start' | 'pause' | 'reset', offset: number, now: number, remaining: number | null) => patchSession(sid, s => {
  const ph = s.timer.phases[s.phase]
  const phases = { ...s.timer.phases }
  if (ph && action === 'reset') phases[s.phase] = { ...ph, remaining_s: Math.round(ph.planned_min * 60), elapsed_s: 0 } as typeof ph
  if (ph && action === 'pause' && remaining !== null) phases[s.phase] = { ...ph, remaining_s: remaining, elapsed_s: Math.max(0, Math.round(ph.planned_min * 60) - remaining) } as typeof ph
  return { ...s, timer: { ...s.timer, phases, phase: s.phase, running: action === 'start', started_at: action === 'start' ? new Date(now + offset).toISOString() : s.timer.started_at,
    server_time: new Date(now + offset).toISOString() } }
})

export const setOpenPointStatus = (id: string, status: OpenPoint['status']) => (v: V): V => ({ ...v, open_points: v.open_points.map(o => (o.id === id ? { ...o, status } : o)) })
export const setQuestionPriority = (id: string, priority: Question['priority']) => (v: V): V => ({ ...v, questions: v.questions.map(q => (q.id === id ? { ...q, priority } : q)) })
export const setTermFields = (id: string, fields: Partial<Term>) => (v: V): V => ({ ...v, glossary: v.glossary.map(t => (t.id === id ? { ...t, ...fields } : t)) })
/** Ajout provisoire : ignoré si la lecture du serveur (partie avant la réponse) contient déjà le même texte (pas de doublon passager). */
export const upsertOpenPoint = (o: OpenPoint) => (v: V): V => ({ ...v, open_points: v.open_points.some(x => x.id === o.id || (o.id.includes('-tmp-') && x.text === o.text)) ? v.open_points : [...v.open_points, o] })
export const upsertQuestion = (q: Question) => (v: V): V => ({ ...v, questions: v.questions.some(x => x.id === q.id || (q.id.includes('-tmp-') && x.text === q.text)) ? v.questions : [...v.questions, q] })
export const setFocus = (sid: string, focus: Session['focus']) => patchSession(sid, s => ({ ...s, focus }))

// ---- L63 : écritures lourdes (glossaire, désaccords, fiches de règle, participants) ----------------------------------------
const TMP = '-tmp-'
export const newTmpId = (p: string) => p + TMP + Math.random().toString(36).slice(2, 9)
const isTmpId = (id: string) => id.includes(TMP)
const NOW = () => new Date().toISOString()

/** Terme provisoire (statut « entendu » ou candidat né d'un groupe) : même forme que la réponse du serveur, sans champ inventé. */
export const tmpTerm = (id: string, term: string, sessionId: string | null, extra: Partial<Term> = {}): Term => ({
  id, term, definition: '', synonyms: [], example: '', not_confused_with: '', status: 'heard', promoted: null, promotion_state: null,
  origin: { session_id: sessionId, phase: null, author: '', at: null }, created_at: NOW(), updated_at: NOW(), ...extra })
/** Ajoute le terme, ou le remplace (même identifiant) ; un provisoire est ignoré si la lecture du serveur porte déjà ce mot (pas de doublon passager). */
export const upsertTerm = (x: Term) => (v: V): V => ({ ...v, glossary: v.glossary.some(g => g.id === x.id || (isTmpId(x.id) && g.term === x.term && !isTmpId(g.id))) ? v.glossary.map(g => (g.id === x.id ? x : g)) : [...v.glossary, x] })
export const removeTerm = (id: string) => (v: V): V => ({ ...v, glossary: v.glossary.filter(g => g.id !== id) })
export const setQuestionFields = (id: string, fields: Partial<Question>) => (v: V): V => ({ ...v, questions: v.questions.map(q => (q.id === id ? { ...q, ...fields } : q)) })

export const tmpRule = (id: string, fields: Partial<Rule>, sessionId: string | null): Rule => ({ id, text: '', category: null, origin: { session_id: sessionId, phase: null, author: '', at: null }, related_terms: [], ...fields })
export const upsertRule = (r: Rule) => (v: V): V => ({ ...v, rules: v.rules.some(x => x.id === r.id) ? v.rules.map(x => (x.id === r.id ? r : x)) : [...v.rules, r] })
/** Champs d'une fiche (texte, clauses, sévérité, classification…) : valeurs absolues, la complétude reste celle du serveur jusqu'à sa réponse. */
export const setRuleFields = (id: string, fields: Partial<Rule>) => (v: V): V => ({ ...v, rules: v.rules.map(r => (r.id === id ? { ...r, ...fields } : r)) })
export const removeRule = (id: string) => (v: V): V => ({ ...v, rules: v.rules.filter(r => r.id !== id) })
export const setRuleTerms = (id: string, terms: string[]) => (v: V): V => ({ ...v, rules: v.rules.map(r => (r.id === id ? { ...r, related_terms: terms } : r)) })

export const upsertReported = (d: ReportedDisagreement) => (v: V): V => {
  const list = v.disagreements ?? []
  return { ...v, disagreements: list.some(x => x.id === d.id) ? list.map(x => (x.id === d.id ? d : x)) : [...list, d] }
}
export const removeReported = (id: string) => (v: V): V => ({ ...v, disagreements: (v.disagreements ?? []).filter(d => d.id !== id) })

/** Issue d'un désaccord, vue tout de suite : le signalement passe « tranché » ; deux mots fusionnés → un seul terme (l'autre devient synonyme) ;
 *  deux choses distinctes → « à ne pas confondre » posé des deux côtés ; point ouvert → il apparaît dans la liste ; même mot en deux sens → nouveau terme. */
export interface DisagreementEffect { kind: 'same_word' | 'two_words'; outcome: 'keep_both' | 'merge' | 'open_point'; termId: string; body: Record<string, unknown>; reported?: string | null; tmpId: string }
export const applyDisagreement = (e: DisagreementEffect) => (v: V): V => {
  const other = typeof e.body.other_term_id === 'string' ? e.body.other_term_id : null
  let glossary = v.glossary, open_points = v.open_points
  const a = glossary.find(g => g.id === e.termId), b = other ? glossary.find(g => g.id === other) : undefined
  if (e.kind === 'two_words' && a && b) {
    if (e.outcome === 'merge') {
      glossary = glossary.filter(g => g.id !== b.id).map(g => (g.id === a.id ? { ...g, synonyms: g.synonyms.includes(b.term) ? g.synonyms : [...g.synonyms, b.term], definition: (e.body.definition as string | undefined) || g.definition } : g))
    } else if (e.outcome === 'keep_both') {
      const add = (x: Term, y: Term): Term => ({ ...x, not_confused_with: x.not_confused_with.toLowerCase().includes(y.term.toLowerCase()) ? x.not_confused_with : [x.not_confused_with, y.term].filter(Boolean).join(', ') })
      glossary = glossary.map(g => (g.id === a.id ? add(g, b) : g.id === b.id ? add(g, a) : g))
    }
  }
  if (e.kind === 'same_word' && a) {
    if (e.outcome === 'merge' && typeof e.body.definition === 'string') glossary = glossary.map(g => (g.id === a.id ? { ...g, definition: e.body.definition as string } : g))
    if (e.outcome === 'keep_both' && typeof e.body.term === 'string' && e.body.term) glossary = [...glossary, tmpTerm(e.tmpId, e.body.term, (e.body.session_id as string | undefined) ?? null, { definition: String(e.body.definition ?? '') })]
  }
  if (e.outcome === 'open_point') {
    const text = typeof e.body.text === 'string' && e.body.text ? e.body.text : (a ? a.term + (b ? ' / ' + b.term : '') : '')
    if (!open_points.some(o => o.id === e.tmpId)) open_points = [...open_points, { id: e.tmpId, text, owner: String(e.body.owner ?? ''), status: 'open', resolution: '', due: (e.body.due as string | undefined) ?? null, related_terms: [e.termId, ...(other ? [other] : [])],
      origin: { session_id: (e.body.session_id as string | undefined) ?? null, phase: null, author: '', at: null } }]
  }
  const disagreements = e.reported ? (v.disagreements ?? []).map(d => (d.id === e.reported ? { ...d, status: 'resolved' as const, outcome: e.outcome } : d)) : v.disagreements
  return { ...v, glossary, open_points, disagreements }
}

/** Participants de la séance (liste complète envoyée au serveur) : prénom, rôle libre, rôle du cadre. Les nouveaux ont un identifiant provisoire. */
export const setParticipants = (sid: string, list: Participant[]) => patchSession(sid, s => ({ ...s, participants: [...list, ...s.participants.filter(p => p.kind === 'krakie')] }))

/** Réponse du serveur à une issue de désaccord : termes à jour, terme retiré, terme créé, point ouvert créé (remplacent les provisoires). */
export interface DisagreementReply { term: Term; other: Term | null; created: Term | null; deleted: string | null; open_point: OpenPoint | null }
export const reconcileDisagreement = (r: DisagreementReply) => (v: V): V => {
  let glossary = v.glossary.map(g => (g.id === r.term.id ? r.term : r.other && g.id === r.other.id ? r.other : g))
  if (r.deleted) glossary = glossary.filter(g => g.id !== r.deleted)
  if (r.created && !glossary.some(g => g.id === r.created!.id)) glossary = [...glossary, r.created]
  const open_points = r.open_point && !v.open_points.some(o => o.id === r.open_point!.id) ? [...v.open_points, r.open_point] : v.open_points
  return { ...v, glossary, open_points }
}

// ---- matrice des sources (lecture propre à l'écran : SourceMatrixView) ---------------------------------------------------------
type M = SourceMatrixView
const GAP_KEYS = ['system', 'pivot_id', 'owner', 'classification'] as const
const mapLines = (m: M, f: (l: SourceLine) => SourceLine | null): M => ({
  ...m, rows: m.rows.map(r => ({ ...r, sources: r.sources.flatMap(l => { const x = f(l); return x ? [x] : [] }) })),
  unlinked: m.unlinked.flatMap(l => { const x = f(l); return x ? [x] : [] }),
})
/** Une cellule (système, pivot, responsable, classification) : valeur absolue, colonne vide recalculée. */
export const setSourceField = (id: string, k: typeof GAP_KEYS[number], value: string | null) => (m: M): M => mapLines(m, l => {
  if (l.id !== id) return l
  const gaps = value ? l.gaps.filter(g => g !== k) : l.gaps.includes(k) ? l.gaps : [...l.gaps, k]
  return { ...l, [k]: value ?? (k === 'classification' ? null : ''), gaps }
})
export const removeSource = (id: string) => (m: M): M => mapLines(m, l => (l.id === id ? null : l))
export const upsertSource = (line: SourceLine) => (m: M): M => {
  const has = [...m.rows.flatMap(r => r.sources), ...m.unlinked].some(l => l.id === line.id)
  if (has) return mapLines(m, l => (l.id === line.id ? line : l))
  if (line.term_id && m.rows.some(r => r.term_id === line.term_id)) return { ...m, rows: m.rows.map(r => (r.term_id === line.term_id ? { ...r, sources: [...r.sources, line] } : r)) }
  return { ...m, unlinked: [...m.unlinked, line] }
}
export const tmpSource = (id: string, concept: string, termId: string | null): SourceLine => ({ id, concept, term_id: termId, system: '', pivot_id: '', owner: '', classification: null, gaps: [...GAP_KEYS] })

/** Rattachement des orphelins (L63) : tout élément sans séance (ou d'une séance supprimée) passe dans `sid` ; avec la réponse, seuls les identifiés par le serveur bougent
 *  et le compteur est celui du serveur. Absolu et idempotent. */
export const attachOrphans = (sid: string, reply?: AttachReply) => (v: V): V => {
  const known = new Set(v.sessions.map(s => s.id))
  const ids = reply ? new Set([...reply.attached.glossary, ...reply.attached.questions, ...reply.attached.open_points, ...reply.attached.rules]) : null
  const move = <T extends { id: string; origin: { session_id: string | null; phase: unknown } }>(o: T): T =>
    (ids ? ids.has(o.id) : (!o.origin.session_id || !known.has(o.origin.session_id))) ? { ...o, origin: { ...o.origin, session_id: sid } } : o
  const zero = { count: 0, glossary: 0, questions: 0, open_points: 0, rules: 0, no_session: 0, deleted_session: 0 }
  return { ...v, glossary: v.glossary.map(move), questions: v.questions.map(move), open_points: v.open_points.map(move), rules: v.rules.map(move), orphans: reply ? reply.orphans : zero }
}
