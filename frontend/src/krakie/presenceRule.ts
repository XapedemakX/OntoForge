// L81 (prototype « Krakie unique », D-L81-01 confirmé le 20/12) : règle de présence, sans React (testée par node:test).
// Une seule Krakie visible à la fois : chaque endroit qui veut l'afficher « réclame » une présence avec un rôle ;
// la réclamation de rang le plus haut gagne, à rang égal la plus ancienne garde sa place (pas de vol, donc pas de clignotement).
// Exception (choix de Jerem, 20/12) : Krakie reste sur les post-it et messages de l'atelier (signature, avatar d'auteur).
// Ce rôle « note » ne réclame rien et s'affiche toujours : il ne compte pas dans la règle. Le logo n'affiche plus Krakie
// quand le drapeau est allumé (mot-symbole seul) : il n'y a plus de cas « hors règle » pour la marque.

export type PresenceRole = 'modal' | 'dialog' | 'status' | 'guide' | 'empty' | 'launcher' | 'decor' | 'note'

/** Rangs : visite guidée, jeux > dialogue avec Krakie > retour d'état > guide contextuel > état vide > bouton d'accès > décor. */
export const ROLE_RANK: Record<Exclude<PresenceRole, 'note'>, number> = {
  modal: 60, dialog: 50, status: 40, guide: 30, empty: 20, launcher: 10, decor: 0,
}

export interface Claim { id: string; role: PresenceRole; seq: number }

/** Rôles exemptés : affichés toujours, jamais comptés (post-it et messages de l'atelier). */
export const EXEMPT_ROLES: readonly PresenceRole[] = ['note']
export const isExempt = (role: PresenceRole): boolean => EXEMPT_ROLES.includes(role)
export const rankOf = (role: PresenceRole): number => (isExempt(role) ? Infinity : ROLE_RANK[role as Exclude<PresenceRole, 'note'>] ?? 0)

/** Réclamation gagnante : rang le plus haut, puis la plus ancienne (seq le plus petit). null si aucune. */
export function pickWinner(claims: Iterable<Claim>): Claim | null {
  let best: Claim | null = null
  for (const c of claims) {
    if (isExempt(c.role)) continue
    if (!best || rankOf(c.role) > rankOf(best.role) || (rankOf(c.role) === rankOf(best.role) && c.seq < best.seq)) best = c
  }
  return best
}

export interface PresenceStore {
  /** Ajoute ou met à jour une réclamation ; un changement de rôle garde l'ancienneté. */
  claim(id: string, role: PresenceRole): void
  release(id: string): void
  winner(): string | null
  subscribe(fn: () => void): () => void
  /** Nombre de réclamations en cours (recette, tests). */
  size(): number
}

export function createPresenceStore(): PresenceStore {
  const claims = new Map<string, Claim>()
  const subs = new Set<() => void>()
  let seq = 0
  let win: string | null = null
  const recompute = () => {
    const w = pickWinner(claims.values())?.id ?? null
    if (w !== win) { win = w; subs.forEach(f => f()) }
  }
  return {
    claim(id, role) {
      if (isExempt(role)) { if (claims.delete(id)) recompute(); return }
      const cur = claims.get(id)
      if (cur && cur.role === role) return
      claims.set(id, { id, role, seq: cur ? cur.seq : ++seq })
      recompute()
    },
    release(id) { if (claims.delete(id)) recompute() },
    winner: () => win,
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn) } },
    size: () => claims.size,
  }
}

/** Icône sobre (Font Awesome, style solid) qui remplace une Krakie refusée, selon sa pose : même boîte, même sens. */
const POSE_ICON: Record<string, string> = {
  accueil: 'comment', reflechit: 'hourglass-half', lit: 'book-open', loupe: 'magnifying-glass', graphe: 'diagram-project',
  contente: 'circle-check', inquiete: 'triangle-exclamation', forge: 'hammer', trophee: 'trophy', bolide: 'flag-checkered',
}
export const fallbackIcon = (pose: string): string => POSE_ICON[pose] ?? 'comment'

/** Taille de l'icône de repli : environ 45 % de la boîte, bornée entre 14 et 40 px (lisible, jamais envahissante). */
export const fallbackIconPx = (size: number): number => Math.max(14, Math.min(40, Math.round(size * 0.45)))

/** Lecture du drapeau serveur (`GET /api/features/krakie-unique`) : tout ce qui n'est pas `{ enabled: true }` vaut éteint. */
export const flagFrom = (j: unknown): boolean => !!j && typeof j === 'object' && (j as { enabled?: unknown }).enabled === true
