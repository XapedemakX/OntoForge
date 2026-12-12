// Correctifs optimistes de la vue d'atelier (L62) : séance (phase, interrupteurs, minuteur, focus, pause) et listes (questions,
// points ouverts, termes). Fonctions pures, absolues, idempotentes (voir optimistic.ts).
import type { OpenPoint, Question, Session, Term, WorkshopView } from './wapi'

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
