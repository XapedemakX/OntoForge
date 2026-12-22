/**
 * Icônes SVG embarquées, dessinées pour le composant (formes géométriques simples, aucune reprise d'un jeu d'icônes tiers).
 * Une police d'icônes posée sur le document ne traverse pas le Shadow DOM. Toujours décoratives (`aria-hidden`) : le sens est
 * porté par le texte ou l'étiquette accessible du bouton.
 */
import type { ReactElement } from 'react'

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const SHAPES: Record<string, ReactElement> = {
  search: <><circle cx="11" cy="11" r="6" {...P} /><line x1="15.5" y1="15.5" x2="20" y2="20" {...P} /></>,
  play: <polygon points="8,5 19,12 8,19" fill="currentColor" />,
  plus: <><line x1="12" y1="5" x2="12" y2="19" {...P} /><line x1="5" y1="12" x2="19" y2="12" {...P} /></>,
  close: <><line x1="6" y1="6" x2="18" y2="18" {...P} /><line x1="18" y1="6" x2="6" y2="18" {...P} /></>,
  chevronDown: <polyline points="6,9 12,15 18,9" {...P} />,
  chevronRight: <polyline points="9,6 15,12 9,18" {...P} />,
  arrowRight: <><line x1="4" y1="12" x2="19" y2="12" {...P} /><polyline points="13,6 19,12 13,18" {...P} /></>,
  arrowLeft: <><line x1="20" y1="12" x2="5" y2="12" {...P} /><polyline points="11,6 5,12 11,18" {...P} /></>,
  arrowUp: <><line x1="12" y1="19" x2="12" y2="5" {...P} /><polyline points="6,11 12,5 18,11" {...P} /></>,
  arrowDown: <><line x1="12" y1="5" x2="12" y2="19" {...P} /><polyline points="6,13 12,19 18,13" {...P} /></>,
  table: <><rect x="4" y="5" width="16" height="14" rx="1.5" {...P} /><line x1="4" y1="10" x2="20" y2="10" {...P} /><line x1="10" y1="10" x2="10" y2="19" {...P} /></>,
  code: <><polyline points="9,7 4,12 9,17" {...P} /><polyline points="15,7 20,12 15,17" {...P} /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="1.5" {...P} /><path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H15" {...P} /></>,
  check: <polyline points="5,12.5 10,17 19,7" {...P} />,
  alert: <><path d="M12 4 21 19H3Z" {...P} /><line x1="12" y1="10" x2="12" y2="13.5" {...P} /><circle cx="12" cy="16.5" r="0.6" fill="currentColor" stroke="currentColor" /></>,
  info: <><circle cx="12" cy="12" r="8" {...P} /><line x1="12" y1="11" x2="12" y2="16" {...P} /><circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="currentColor" /></>,
  refresh: <><path d="M19 12a7 7 0 1 1-2.05-4.95" {...P} /><polyline points="19,4 19,8 15,8" {...P} /></>,
  ban: <><circle cx="12" cy="12" r="8" {...P} /><line x1="6.5" y1="6.5" x2="17.5" y2="17.5" {...P} /></>,
  link: <><circle cx="7" cy="12" r="3" {...P} /><circle cx="17" cy="12" r="3" {...P} /><line x1="10" y1="12" x2="14" y2="12" {...P} /></>,
  list: <><line x1="9" y1="7" x2="20" y2="7" {...P} /><line x1="9" y1="12" x2="20" y2="12" {...P} /><line x1="9" y1="17" x2="20" y2="17" {...P} /><circle cx="5" cy="7" r="1" fill="currentColor" /><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="5" cy="17" r="1" fill="currentColor" /></>,
  square: <rect x="6" y="6" width="12" height="12" rx="2" {...P} />,
  tag: <><path d="M4 12V5h7l9 9-7 7Z" {...P} /><circle cx="8" cy="9" r="1" fill="currentColor" /></>,
  graph: <><circle cx="6" cy="7" r="2.5" {...P} /><circle cx="18" cy="7" r="2.5" {...P} /><circle cx="12" cy="18" r="2.5" {...P} /><line x1="8.3" y1="8.3" x2="10.8" y2="15.8" {...P} /><line x1="15.7" y1="8.3" x2="13.2" y2="15.8" {...P} /><line x1="8.5" y1="7" x2="15.5" y2="7" {...P} /></>,
  save: <><path d="M5 4h11l3 3v13H5Z" {...P} /><rect x="8" y="4" width="7" height="5" {...P} /><rect x="8" y="13" width="8" height="5" {...P} /></>,
  book: <><path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5Z" {...P} /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" {...P} /></>,
  pen: <><path d="M5 19l1-4L16 5l3 3L9 18Z" {...P} /><line x1="14" y1="7" x2="17" y2="10" {...P} /></>,
  trash: <><line x1="5" y1="7" x2="19" y2="7" {...P} /><path d="M7 7l1 13h8l1-13" {...P} /><path d="M10 7V4h4v3" {...P} /></>,
  clock: <><circle cx="12" cy="12" r="8" {...P} /><polyline points="12,7.5 12,12 15,14" {...P} /></>,
  route: <><circle cx="6" cy="18" r="2" {...P} /><circle cx="18" cy="6" r="2" {...P} /><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" {...P} /></>,
  question: <><circle cx="12" cy="12" r="8.5" {...P} /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.5 2.6c-.8.4-1.1 1-1.1 1.9" {...P} /><circle cx="12" cy="16.6" r="1" fill="currentColor" /></>,
  dot: <><circle cx="12" cy="12" r="7" {...P} /><circle cx="12" cy="12" r="2.5" fill="currentColor" /></>,
}

export type IconName = keyof typeof SHAPES

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="qgi-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {SHAPES[name]}
    </svg>
  )
}

export const ICON_NAMES = Object.keys(SHAPES)
