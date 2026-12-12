// Écritures optimistes du tableau (L62) : correctif local immédiat, envoi dans la file de l'objet, réconciliation, retour arrière.
import { useCallback, useEffect, useRef } from 'react'
import { Outbox, Superseded, type Overlay } from './optimistic'
import { WorkshopError, type BoardView } from './wapi'

/** File unique de l'atelier : les écritures d'un même objet partent dans l'ordre ; le fetch global d'AuthGate sérialise déjà le projet. */
export const outbox = new Outbox()
/** Délai après lequel, faute d'événement du direct, le tableau est relu une fois pour confirmer l'écriture (filet). */
export const CONFIRM_MS = 1200
/** Identifiants provisoires (objets créés par un geste dont la réponse n'est pas encore arrivée) → identifiants définitifs. */
export const realIds = new Map<string, string>()
const tmpOf = new Map<string, string>()
export function bindId(tmp: string, real: string) { realIds.set(tmp, real); tmpOf.set(real, tmp) }
/** Identifiant de rendu stable : celui du geste (provisoire) même après l'arrivée de l'identifiant définitif (pas de remontage, la saisie reste). */
export const stableId = (id: string) => tmpOf.get(id) ?? id
export const isTmp = (id: string) => id.includes('-tmp-')
/** Identifiant à envoyer au serveur ; un objet encore provisoire dont la création a échoué ne part pas (écriture ignorée sans bruit). */
export function rid(id: string): string { const r = realIds.get(id) ?? id; if (isTmp(r)) throw new Superseded(); return r }
/** Annonce d'erreur lisible par les lecteurs d'écran (région `role="alert"` tenue par Workshop.tsx). */
export const alertSink: { fn: ((m: string) => void) | null } = { fn: null }

/** Une erreur d'écriture d'atelier est-elle un refus (le serveur a répondu) plutôt qu'une perte de réseau ? */
export const isRefusal = (e: unknown) => e instanceof WorkshopError && e.status > 0

export function useBoardWrites(ov: Overlay<BoardView>, at: number, load: () => Promise<void>, onError: (e: unknown) => Promise<unknown>) {
  const atRef = useRef(at); atRef.current = at
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => { const t = timers.current; return () => { t.forEach(clearTimeout) } }, [])
  /** `key` : objet visé (`note:ID`) ; `last` : une écriture en attente du même objet est remplacée (position, valeur absolue). */
  return useCallback(async <R,>(key: string, apply: (b: BoardView) => BoardView, send: () => Promise<R>, last = true, reconcile?: (r: R) => ((b: BoardView) => BoardView) | null): Promise<R | null> => {
    const id = ov.add(key, apply)
    try {
      const r = await outbox.push(key, send, last)
      const now = Date.now(); ov.settle(id, now)
      const real = reconcile?.(r)   // identifiant définitif (post-it, trait, gommette créés) : remplace l'objet provisoire sans clignoter
      if (real) { const id2 = ov.add(key + ':real', real); ov.settle(id2, now); ov.drop(id) }
      const h = setTimeout(() => { timers.current.delete(h); if (atRef.current < now) void load() }, CONFIRM_MS); timers.current.add(h)
      return r
    } catch (e) {
      ov.drop(id)   // retour arrière : la saisie n'a rien perdu, l'objet revient où le serveur le connaît
      if (e instanceof Superseded) return null
      await onError(e)
      return null
    }
  }, [ov, load, onError])
}
