// Mises à jour optimistes de l'atelier (L62) : l'interface applique l'effet d'un geste tout de suite, l'écriture part derrière,
// la réponse du serveur réconcilie, une erreur retire simplement le correctif (retour arrière sans relecture).
// Deux briques pures, testées sans navigateur (tests/workshop_optimistic.test.mjs) :
//  - `Overlay` : liste de correctifs appliqués par-dessus la donnée du serveur ; un correctif réussi reste jusqu'à ce qu'une
//    lecture démarrée APRÈS son succès soit arrivée (sinon une lecture partie avant ferait revenir l'objet en arrière : clignotement) ;
//  - `Outbox` : une file par objet (ordre préservé), les écritures « dernier mot gagne » en attente sont fusionnées (déplacement
//    répété, interrupteur cliqué deux fois : une seule requête part, avec la dernière valeur), jamais de double envoi.

export interface Patch<T> { id: number; key: string; apply: (d: T) => T; settledAt: number | null }
export const SETTLED_TTL_MS = 15_000   // filet : un correctif réussi ne reste jamais plus longtemps, même sans nouvelle lecture

export class Overlay<T> {
  private list: Patch<T>[] = []
  private n = 0
  private subs = new Set<() => void>()
  version = 0
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  private bump() { this.version++; this.subs.forEach(f => f()) }
  add(key: string, apply: (d: T) => T): number { const id = ++this.n; this.list.push({ id, key, apply, settledAt: null }); this.bump(); return id }
  /** Succès : le correctif reste jusqu'à la prochaine lecture démarrée après `now`. */
  settle(id: number, now: number) { const p = this.list.find(x => x.id === id); if (p) { p.settledAt = now; this.bump() } }
  /** Échec ou remplacement : retour arrière. */
  drop(id: number) { const k = this.list.length; this.list = this.list.filter(x => x.id !== id); if (this.list.length !== k) this.bump() }
  /** Correctifs encore utiles pour une donnée lue à `fetchedAt` (début de la requête). */
  live(fetchedAt: number, now: number): Patch<T>[] { return this.list.filter(p => p.settledAt === null || (p.settledAt >= fetchedAt && now - p.settledAt < SETTLED_TTL_MS)) }
  /** Clés encore en cours d'enregistrement (écriture non terminée). */
  pendingKeys(): Set<string> { return new Set(this.list.filter(p => p.settledAt === null).map(p => p.key)) }
  gc(fetchedAt: number, now: number) { const k = this.list.length; this.list = this.list.filter(p => p.settledAt === null || (p.settledAt >= fetchedAt && now - p.settledAt < SETTLED_TTL_MS)); if (this.list.length !== k) this.bump() }
  view(data: T, fetchedAt: number, now: number): T { return this.live(fetchedAt, now).reduce((d, p) => p.apply(d), data) }
}

export class Superseded extends Error { constructor() { super('superseded') } }

interface Job { run: () => Promise<unknown>; res: (v: unknown) => void; rej: (e: unknown) => void }
export class Outbox {
  private chains = new Map<string, { running: boolean; next: Job | null; queue: Job[] }>()
  /** Met `run` dans la file de `key`. `last: true` : une écriture en attente (pas encore partie) du même objet est remplacée
   *  (sa promesse est rejetée par `Superseded`) ; sinon les écritures partent dans l'ordre. */
  push<R>(key: string, run: () => Promise<R>, last = false): Promise<R> {
    let c = this.chains.get(key)
    if (!c) { c = { running: false, next: null, queue: [] }; this.chains.set(key, c) }
    return new Promise<R>((res, rej) => {
      const job: Job = { run, res: res as (v: unknown) => void, rej }
      if (last) { if (c!.next) c!.next.rej(new Superseded()); c!.next = job } else c!.queue.push(job)
      void this.pump(key)
    })
  }
  busy(key: string) { const c = this.chains.get(key); return !!c && (c.running || !!c.next || c.queue.length > 0) }
  private async pump(key: string) {
    const c = this.chains.get(key)!
    if (c.running) return
    c.running = true
    for (;;) {
      const job = c.queue.shift() ?? c.next
      if (!job) break
      if (job === c.next) c.next = null
      try { job.res(await job.run()) } catch (e) { job.rej(e) }
    }
    c.running = false
    this.chains.delete(key)
  }
}
