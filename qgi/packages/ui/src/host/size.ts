/**
 * Remplace frontend/src/shell/sidePref.ts dans le composant : la mise en page « téléphone » dépend de la largeur du COMPOSANT, pas de
 * celle de la fenêtre (volet étroit sur un grand écran). Mêmes seuils : 700 px ici, et les `@media (max-width: N)` des feuilles
 * d'OntoForge deviennent des classes `lt<N>` posées sur la racine (scripts/studio.mjs).
 */
import { createContext, useContext, useEffect, useState } from 'react'

export const MOBILE_MAX = 700
const MobileCtx = createContext(false)
export const MobileProvider = MobileCtx.Provider
export const useMobile = (): boolean => useContext(MobileCtx)

/** Largeur de `ref` en pixels (0 avant la première mesure). */
export function useWidth(ref: { current: HTMLElement | null }): number {
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => setW(Math.round(el.getBoundingClientRect().width))
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return w
}
