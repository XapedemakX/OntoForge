// L81 (« Krakie unique », D-L81-01 confirmé le 20/12) : gestionnaire de présence de Krakie (contexte React).
// Drapeau serveur ONTOFORGE_KRAKIE_UNIQUE (GET /api/features/krakie-unique), actif par défaut depuis L85 (=0 le coupe). Allumé, une seule
// Krakie est visible ; les autres se replient en icône sobre (même boîte). Éteint, aucune réclamation, chaque Krakie s'affiche comme avant.
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { fetchAkinatorFlag } from '../screens/queries/akinator/api'
import { createPresenceStore, flagFrom, isExempt, type PresenceRole, type PresenceStore } from './presenceRule'

interface Ctx { enabled: boolean; store: PresenceStore }
const PresenceCtx = createContext<Ctx>({ enabled: false, store: createPresenceStore() })

let flagPromise: Promise<boolean> | null = null
/** Un seul appel par chargement de page ; toute erreur (réseau, 401, 404) vaut « éteint ». */
export function fetchKrakieUnique(): Promise<boolean> {
  flagPromise ??= fetch('/api/features/krakie-unique', { credentials: 'same-origin' })
    .then(r => (r.ok ? r.json().then(flagFrom) : false)).catch(() => false)
  return flagPromise
}

/**
 * Attend le drapeau (au plus 800 ms) avant de rendre les enfants, pour qu'aucune Krakie n'apparaisse puis ne disparaisse au démarrage.
 * Au-delà, on suppose la valeur par défaut du serveur (allumé, L85) ; la réponse, si elle arrive, l'emporte.
 * Placé sous la porte d'authentification : la requête part avec la session ouverte. Le drapeau de la Devinette part en même temps
 * (même attente), pour que son onglet soit connu quand l'écran Requêtes s'affiche.
 */
export function KrakiePresenceProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [store] = useState(createPresenceStore)
  useEffect(() => {
    let live = true
    const cap = setTimeout(() => { if (live) setEnabled(e => e ?? true) }, 800)
    void Promise.all([fetchKrakieUnique(), fetchAkinatorFlag()]).then(([v]) => { if (live) setEnabled(v) })
    return () => { live = false; clearTimeout(cap) }
  }, [])
  useEffect(() => {
    if (enabled == null) return
    document.documentElement.dataset.krakieUnique = enabled ? '1' : '0'   // repère pour la recette et le CSS
  }, [enabled])
  if (enabled == null) return <div className="auth-boot" aria-busy="true" />
  return <PresenceCtx.Provider value={{ enabled, store }}>{children}</PresenceCtx.Provider>
}

/** Règle « Krakie unique » sans drapeau serveur (composant QGI posé dans une autre application). */
export function KrakieUnique({ children }: { children: ReactNode }) {
  const [store] = useState(createPresenceStore)
  const v = useMemo(() => ({ enabled: true, store }), [store])
  return <PresenceCtx.Provider value={v}>{children}</PresenceCtx.Provider>
}

export const useKrakieUniqueEnabled = (): boolean => useContext(PresenceCtx).enabled

/**
 * Réclame une présence pour `role` tant que `active` est vrai. Renvoie true si Krakie peut s'afficher ici.
 * Drapeau éteint ou rôle exempté (« note » : post-it et messages de l'atelier) : toujours true. La décision est prise avant la première peinture (useLayoutEffect +
 * useSyncExternalStore) : pas d'image qui apparaît puis disparaît.
 */
export function useKrakiePresence(role: PresenceRole, active = true): boolean {
  const { enabled, store } = useContext(PresenceCtx)
  const id = useId()
  const managed = enabled && active && !isExempt(role)
  const roleRef = useRef(role)
  roleRef.current = role
  useLayoutEffect(() => {
    if (!managed) return
    store.claim(id, roleRef.current)
    return () => store.release(id)
  }, [managed, id, store])
  useLayoutEffect(() => { if (managed) store.claim(id, role) }, [managed, role, id, store])   // changement de rôle : ancienneté gardée
  const win = useSyncExternalStore(store.subscribe, () => store.winner() === id, () => true)
  return managed ? win : true
}
