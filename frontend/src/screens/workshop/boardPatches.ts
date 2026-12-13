// Correctifs optimistes du tableau (L62) : fonctions pures `BoardView -> BoardView`, absolues (« mettre x,y », jamais « décaler de »)
// donc idempotentes : appliquées une fois de trop (relecture arrivée entre-temps) elles ne changent rien.
import type { BoardResult, BoardView, Group, Link, MyDot, Nature, Note } from './wapi'
import type { CardEnd } from './logic'

type B = BoardView
const mapNote = (b: B, id: string, f: (n: Note) => Note): B => (b.notes.some(n => n.id === id) ? { ...b, notes: b.notes.map(n => (n.id === id ? f(n) : n)) } : b)

export const moveNote = (id: string, x: number, y: number, group_id?: string | null) => (b: B): B => mapNote(b, id, n => ({ ...n, x, y, ...(group_id !== undefined ? { group_id } : {}) }))
export const setNoteGroup = (id: string, group_id: string | null) => (b: B): B => mapNote(b, id, n => ({ ...n, group_id }))
export const setNoteNature = (id: string, nature: Nature) => (b: B): B => mapNote(b, id, n => ({ ...n, nature }))
/** Ajoute un post-it (ou le remplace s'il est déjà là : la réponse du serveur porte le vrai identifiant). */
export const upsertNote = (note: Note) => (b: B): B => (b.notes.some(n => n.id === note.id) ? { ...b, notes: b.notes.map(n => (n.id === note.id ? note : n)) } : { ...b, notes: [...b.notes, note] })
export const removeNote = (id: string) => (b: B): B => ({ ...b, notes: b.notes.filter(n => n.id !== id), pending: b.pending.filter(n => n.id !== id), links: b.links.filter(l => l.source !== id && l.target !== id) })

export const moveGroup = (id: string, x: number, y: number) => (b: B): B => ({ ...b, groups: b.groups.map(g => (g.id === id ? { ...g, x, y } : g)) })
export const renameGroup = (id: string, name: string) => (b: B): B => ({ ...b, groups: b.groups.map(g => (g.id === id ? { ...g, name } : g)) })
export const upsertGroup = (group: Group, noteIds: string[] = []) => (b: B): B => ({
  ...b, groups: b.groups.some(g => g.id === group.id) ? b.groups.map(g => (g.id === group.id ? group : g)) : [...b.groups, group],
  notes: noteIds.length ? b.notes.map(n => (noteIds.includes(n.id) ? { ...n, group_id: group.id } : n)) : b.notes,
})
export const removeGroup = (id: string) => (b: B): B => ({ ...b, groups: b.groups.filter(g => g.id !== id), notes: b.notes.map(n => (n.group_id === id ? { ...n, group_id: null } : n)), links: b.links.filter(l => l.source !== id && l.target !== id) })

export const upsertLink = (link: Link) => (b: B): B => ({ ...b, links: b.links.some(l => l.id === link.id) ? b.links.map(l => (l.id === link.id ? link : l)) : [...b.links, link] })
export const labelLink = (id: string, label: string) => (b: B): B => ({ ...b, links: b.links.map(l => (l.id === id ? { ...l, label } : l)) })
/** Extrémités d'un lien (absolues : idempotent, sûr si la relecture a déjà le nouveau sens). */
export const setLinkEnds = (id: string, source: string, target: string, source_kind?: Link['source_kind'], target_kind?: Link['target_kind']) => (b: B): B => ({
  ...b, links: b.links.map(l => (l.id !== id ? l : { ...l, source, target, source_kind, target_kind })),
})
export const removeLink = (id: string) => (b: B): B => ({ ...b, links: b.links.filter(l => l.id !== id) })
export const newLink = (id: string, session_id: string, s: CardEnd, t: CardEnd, by: string | null): Link => ({ id, session_id, source: s.id, target: t.id, label: '', result: null, source_kind: s.kind, target_kind: t.kind, created_by: by })

/** Gommette posée (identifiant provisoire ou réel) ou retirée : décompte de la carte, « mes gommettes », reste à poser. */
export const addDot = (dot: MyDot) => (b: B): B => {
  if (b.dots.mine.some(d => d.id === dot.id || (d.target.id === dot.target.id && d.phase === dot.phase))) return b
  const tallies = { ...b.dots.tallies, [dot.target.id]: (b.dots.tallies[dot.target.id] ?? 0) + 1 }
  return { ...b, dots: { ...b.dots, tallies, mine: [...b.dots.mine, dot], used: b.dots.used + 1, remaining: Math.max(0, b.dots.remaining - 1) } }
}
export const removeDot = (targetId: string, phase: string) => (b: B): B => {
  const m = b.dots.mine.find(d => d.target.id === targetId && d.phase === phase); if (!m) return b
  const tallies = { ...b.dots.tallies, [targetId]: Math.max(0, (b.dots.tallies[targetId] ?? 1) - 1) }
  return { ...b, dots: { ...b.dots, tallies, mine: b.dots.mine.filter(d => d.id !== m.id), used: Math.max(0, b.dots.used - 1), remaining: b.dots.remaining + 1 } }
}

/** Post-it de Krakie accepté (au mur, à la place donnée) ou refusé (sort du bac). */
export const acceptPending = (n: Note, x: number, y: number) => (b: B): B => ({ ...b, pending: b.pending.filter(p => p.id !== n.id), notes: b.notes.some(z => z.id === n.id) ? b.notes : [...b.notes, { ...n, status: 'wall', x, y }] })
export const dropPending = (id: string) => (b: B): B => ({ ...b, pending: b.pending.filter(p => p.id !== id) })

/** Promotion en terme (L63) : le groupe ou le trait montre tout de suite « dans le glossaire » ; la réponse du serveur donne l'identifiant définitif. */
export const setGroupResult = (id: string, result: BoardResult | null) => (b: B): B => ({ ...b, groups: b.groups.map(g => (g.id === id ? { ...g, result } : g)) })
export const setLinkResult = (id: string, result: BoardResult | null) => (b: B): B => ({ ...b, links: b.links.map(l => (l.id === id ? { ...l, result } : l)) })
