import { lazy, Suspense, useEffect, useState } from 'react'
import { ToastHost } from './ui'
import { I18nProvider } from './i18n'
import { Shell } from './shell/Shell'
import { GameLauncher } from './game/Launcher'
import { DriftLauncher } from './game-drift/Launcher'
import { AuthGate } from './auth/AuthGate'
import { KrakiePresenceProvider } from './krakie/Presence'
export type { ScreenProps } from './shell/types'

// L57 : la vue projetée de l'atelier est une page à part, hors du shell (second écran) : #/projection/<projet>/<séance>
const Projection = lazy(() => import('./screens/workshop/Projection').then(m => ({ default: m.Projection })))
const projectionRoute = () => {
  const m = location.hash.match(/^#\/projection\/([^/]+)\/([^/?#]+)/)
  if (!m) return null
  try { return { pid: decodeURIComponent(m[1]), sid: decodeURIComponent(m[2]) } } catch { return null }   // adresse mal formée : écran normal
}

function Root() {
  const [proj, setProj] = useState(projectionRoute)
  useEffect(() => { const f = () => setProj(projectionRoute()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  if (proj) return <Suspense fallback={null}><Projection key={proj.pid + '/' + proj.sid} pid={proj.pid} sid={proj.sid} /></Suspense>
  return <><Shell /><GameLauncher /><DriftLauncher /></>
}
export function App() { return <I18nProvider><AuthGate><KrakiePresenceProvider><ToastHost><Root /></ToastHost></KrakiePresenceProvider></AuthGate></I18nProvider> }
