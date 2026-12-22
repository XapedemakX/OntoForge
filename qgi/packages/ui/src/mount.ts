/**
 * Déploiement en une ligne : `mountQgi('#zone', { endpoint })`. Le composant s'affiche tout de suite, lit la source (écran
 * d'initialisation), se configure, puis devient utilisable. `setup` évite cette lecture quand elle a été faite d'avance.
 *
 * L'adresse vient du CODE de l'hôte. L'attribut HTML `endpoint` existe aussi (`<qgi-view endpoint="/sparql">`), mais il n'accepte que
 * l'origine de la page : un attribut peut venir d'un contenu mal filtré et ne doit pas pouvoir envoyer les questions ailleurs.
 */
import { CONTRACT_VERSION, QgiError, createSetup, openEndpoint, readSetup, sparqlVocabulary, type Executor, type FetchLike, type InitProgress, type IntrospectOptions, type Setup } from '@qgi/core'
import { registerAdapters, unregisterAdapters, type AdapterBundle } from './adapters.js'
import { MODES, type Mode } from './config.js'

export interface MountOptions {
  /** adresse SPARQL : URL complète, ou chemin sur le même site (« /sparql ») */
  endpoint: string
  /** langue de l'interface et des libellés ; par défaut celle de la page */
  lang?: string
  /** en-têtes de chaque appel (jeton de courte durée) ; tout ce qui est ici est visible de l'utilisateur de la page */
  headers?: () => Promise<Record<string, string> | null> | Record<string, string> | null
  /** initialisation déjà faite (commande `qgi init`, ou `qgi.setup` d'une session précédente) */
  setup?: unknown
  modes?: Mode[]
  theme?: { scheme?: 'light' | 'dark' | 'auto'; density?: 'comfortable' | 'compact'; tokens?: Record<string, string> }
  /** résultats pendant la frappe ; par défaut selon la rapidité de la source */
  live?: boolean
  /** réglages de la lecture de la source */
  init?: Omit<IntrospectOptions, 'signal' | 'onProgress'>
  /** adaptateurs en plus (bibliothèque, traduction) et configuration fine (config.schema.json) */
  adapters?: Omit<AdapterBundle, 'vocabulary' | 'executor'>
  config?: Record<string, unknown>
  onProgress?: (p: InitProgress) => void
  method?: 'GET' | 'POST'
  timeoutMs?: number
  /** autorise localhost quand la page elle-même n'est pas locale */
  allowLocal?: boolean
  fetch?: FetchLike
}

export interface QgiHandle {
  readonly element: HTMLElement & { open(req: { text?: string; tree?: unknown; sparql?: string; mode?: string }): boolean }
  /** initialisation utilisée : à enregistrer en JSON pour la réutiliser */
  readonly setup: Setup
  /** relit la source et recharge le composant */
  refresh(): Promise<Setup>
  destroy(): void
}

/** Causes d'échec affichées par l'écran d'initialisation. */
export type InitErrorCode = 'endpoint' | 'cors' | 'denied' | 'timeout' | 'empty' | 'origin' | 'setup' | 'failed'
export class InitError extends Error {
  constructor(readonly initCode: InitErrorCode, message: string, override readonly cause?: unknown) { super(message); this.name = 'InitError' }
}

function toInitError(e: unknown): InitError {
  if (e instanceof InitError) return e
  if (e instanceof QgiError) {
    if (e.status === 401 || e.status === 403) return new InitError('denied', e.message, e)
    if (e.code === 'not-configured') return new InitError('endpoint', e.message, e)
    if (e.code === 'timeout') return new InitError('timeout', e.message, e)
    if (e.code === 'invalid-vocabulary') return new InitError('empty', e.message, e)
    if (e.code === 'invalid-document') return new InitError('setup', e.message, e)
    if (e.code === 'unreachable') return new InitError('cors', e.message, e)
    return new InitError('failed', e.message, e)
  }
  return new InitError('failed', e instanceof Error ? e.message : 'init', e)
}

let counter = 0
interface Host extends HTMLElement { config: unknown; open(req: object): boolean }

/** Branche un élément `<qgi-view>` existant sur une source. `sameOriginOnly` : règle de l'attribut `endpoint`. */
export function attachEndpoint(el: Host, o: MountOptions, sameOriginOnly = false): { name: string; ready: Promise<Setup>; reload: () => Promise<Setup> } {
  const name = `mount-${++counter}`
  const pageLang = (el.closest('[lang]')?.getAttribute('lang') || document.documentElement.lang || navigator.language || 'en').slice(0, 2).toLowerCase()
  const lang = o.lang ?? pageLang
  let current: Setup | null = null
  let settle: { ok: (s: Setup) => void; ko: (e: unknown) => void }
  const arm = () => new Promise<Setup>((ok, ko) => { settle = { ok, ko } })
  let ready = arm()

  let ex: Executor | null = null
  let failed: InitError | null = null
  try {
    const opened = openEndpoint({ url: o.endpoint, pageUrl: location.href, allowLocal: o.allowLocal, headers: o.headers, method: o.method, timeoutMs: o.timeoutMs, fetch: o.fetch })
    if (sameOriginOnly && opened.origin !== location.origin.toLowerCase()) throw new InitError('origin', 'L’attribut « endpoint » n’accepte que le site de la page ; pour une autre adresse : mountQgi().')
    ex = opened
    if (o.setup !== undefined) current = readSetup(o.setup)
  } catch (e) { failed = toInitError(e) }

  const configFor = (s: Setup | null) => ({
    ...(o.config ?? {}), contract_version: CONTRACT_VERSION, providers: { ...((o.config?.providers as object) ?? {}), vocabulary: name, executor: name },
    modes: (o.modes ?? ['search', 'guided', 'guess', 'free']).filter((m) => (MODES as readonly string[]).includes(m)),
    languages: { ui: lang === 'fr' ? 'fr' : 'en', labels: lang },
    live: { ...((o.config?.live as object) ?? {}), enabled: o.live ?? s?.config.live?.enabled ?? true },
    ...(o.theme ? { theme: o.theme } : {}),
  })

  const provider = {
    individuals: undefined as unknown, values: undefined as unknown,
    async load(q: { lang: string; signal?: AbortSignal; onProgress?: (p: InitProgress) => void }) {
      try {
        if (failed) throw failed
        if (!current) {
          current = await createSetup(ex!, {
            ...(o.init ?? {}), lang, name: o.init?.name ?? 'sparql', signal: q.signal, onProgress: (p) => { q.onProgress?.(p); o.onProgress?.(p) },
          })
        }
        const v = sparqlVocabulary(ex!, current.vocabulary)
        await v.load({ lang: q.lang })
        provider.individuals = v.individuals.bind(v)
        provider.values = v.values.bind(v)
        settle.ok(current)
        return current.vocabulary
      } catch (e) {
        if (q.signal?.aborted) throw e
        const ie = toInitError(e)
        settle.ko(ie)
        throw ie
      }
    },
    summary: () => (current ? { ...current.report, created_at: current.created_at } : null),
    /** bouton « Relire la source » du composant */
    reread: () => { void reload().catch(() => undefined) },
  }
  registerAdapters(name, { ...(o.adapters ?? {}), vocabulary: provider as never, executor: ex ?? undefined })
  const apply = () => { el.config = configFor(current) }
  /** source lente découverte pendant la lecture : la configuration est réappliquée (le vocabulaire est déjà là, sans nouvelle lecture) */
  const settleLive = (s: Setup) => { if (o.live === undefined && !s.config.live.enabled) apply(); return s }
  const reload = async (): Promise<Setup> => {
    if (failed) throw failed
    current = null
    ready = arm()
    apply()
    return settleLive(await ready)
  }
  apply()
  return { name, ready: ready.then(settleLive), reload }
}

/**
 * Affiche QGI dans `target` (sélecteur ou élément) et rend la main quand il est prêt. En cas d'échec la promesse est rejetée
 * (`InitError`, `initCode`) et le composant reste affiché avec la cause et un bouton « Réessayer ».
 */
export async function mountQgi(target: string | Element, options: MountOptions): Promise<QgiHandle> {
  const box = typeof target === 'string' ? document.querySelector(target) : target
  if (!box) throw new InitError('failed', `mountQgi : « ${String(target)} » introuvable dans la page.`)
  const el = document.createElement('qgi-view') as Host
  const a = attachEndpoint(el, options)
  box.append(el)
  let setup = await a.ready
  return {
    element: el as unknown as QgiHandle['element'],
    get setup() { return setup },
    async refresh() { setup = await a.reload(); return setup },
    destroy() { el.remove(); unregisterAdapters(a.name) },
  }
}
