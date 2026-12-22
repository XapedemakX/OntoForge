// Adresses des images de Krakie. À part de Krakie.tsx : le composant QGI (qgi/packages/ui) les remplace par des images embarquées.
import type { Pose } from './Krakie'

export type Manifest = Partial<Record<Pose, number[]>>
let manifestPromise: Promise<Manifest> | null = null
export function loadManifest(): Promise<Manifest> {
  if (!manifestPromise) {
    manifestPromise = fetch('/krakie/anim/manifest.json')
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : {}))
      .catch(() => ({}))
  }
  return manifestPromise
}
export const frameUrl = (pose: Pose, n: number) => `/krakie/anim/${pose}-${n}.svg`
export const posterUrl = (pose: Pose) => `/krakie/${pose}.svg`
