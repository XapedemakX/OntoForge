import { useRef, useState } from 'react'
import { Krakie } from '../krakie/Krakie'
import { useKrakieUniqueEnabled } from '../krakie/Presence'

/**
 * Logo OntoForge : tête de Krakie (sprite d'accueil recadré, animé seulement au survol / focus) + wordmark en IBM Plex Sans 600,
 * « Onto » en encre claire, « Forge » en couleur pieuvre.
 * variant : « full » (barre latérale), « mark » (Krakie seul : barre repliée, en-tête mobile).
 * L81 (drapeau ONTOFORGE_KRAKIE_UNIQUE allumé, choix de Jerem le 20/12) : le logo ne montre plus Krakie. « full » garde le
 * mot-symbole seul ; « mark » montre le monogramme « OF » dans la même boîte que la tête de Krakie (mise en page inchangée).
 */
export function Logo({ variant = 'full', className = '' }: { variant?: 'full' | 'mark'; className?: string }) {
  const [hot, setHot] = useState(false)
  const unique = useKrakieUniqueEnabled()
  const clicks = useRef<number[]>([])
  // easter eggs : 5 clics rapprochés sur le logo (Shift+5 clics pour le bolide)
  const onClick = (e: React.MouseEvent) => {
    const n = Date.now()
    clicks.current = [...clicks.current.filter(t => n - t < 2500), n]
    if (clicks.current.length >= 5) {
      clicks.current = []
      dispatchEvent(new Event(e.shiftKey ? 'ontoforge:drift' : 'ontoforge:game'))
    }
  }
  return (
    <a className={`logo ${variant} ${unique ? 'no-krakie' : ''} ${className}`} href="#/" onClick={onClick} aria-label="OntoForge" onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)}
      onFocus={() => setHot(true)} onBlur={() => setHot(false)}>
      {!unique && <span className="logo-mark" aria-hidden="true"><Krakie pose="accueil" size={48} float={false} animated={hot} presence="decor" /></span>}
      {unique && variant === 'mark' && <span className="logo-mark logo-mono" aria-hidden="true"><span className="o">O</span><span className="f">F</span></span>}
      {unique && variant === 'full' && <span className="logo-mark logo-strut" aria-hidden="true" />}{/* même ligne de base que la tête : la barre ne bouge pas */}
      {variant === 'full' && <span className="logo-word"><span className="o">Onto</span><span className="f">Forge</span></span>}
    </a>
  )
}
