import { lazy, Suspense, useEffect, useState } from 'react'
import { advanceDriftTrigger, DRIFT_OPEN_EVENT } from './content'

// Le mini-jeu vit dans son propre chunk : rien n'est chargé tant qu'un déclencheur n'a pas été activé.
const Overlay = lazy(() => import('./DriftOverlay'))

export { DRIFT_OPEN_EVENT, DRIFT_CODE, DRIFT_WORDS, advanceDriftTrigger } from './content'

const editable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/**
 * Écoute passive (jamais de preventDefault, aucun focus pris) des déclencheurs du second easter egg :
 * mots « bolide » ou « drift » tapés hors champ de saisie, séquence 360° (↑ → ↓ ← ×2),
 * ou événement « ontoforge:drift » (5 clics sur le logo avec Shift).
 */
export function DriftLauncher() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const f = () => setOpen(true)
    addEventListener(DRIFT_OPEN_EVENT, f)
    return () => removeEventListener(DRIFT_OPEN_EVENT, f)
  }, [])
  useEffect(() => {
    if (open) return
    let state = { seq: [] as string[], typed: '' }
    const on = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      if (editable(e.target)) { state = { seq: [], typed: '' }; return }
      const next = advanceDriftTrigger(state, e.key)
      state = { seq: next.seq, typed: next.typed }
      if (next.matched) setOpen(true)
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [open])
  return open ? <Suspense fallback={null}><Overlay onClose={() => setOpen(false)} /></Suspense> : null
}
