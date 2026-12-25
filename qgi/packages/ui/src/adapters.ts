/**
 * Registre des adaptateurs de l'hôte (qgi/contracts/adapters.md, section Enregistrement). `config.providers` ne contient que des
 * NOMS de ce registre : jamais d'URL ni de secret dans un attribut HTML. Un élément monté se recharge quand un jeu d'adaptateurs
 * qu'il utilise est (ré)enregistré.
 */
import type { InitProgress, AuthProvider, EndpointPolicy, Executor, VocabularyDocument } from '@qgi/core'

export type Lang = string
export type Iri = string

export interface VocabularyProvider {
  /** `onProgress` : avancement affiché par l'écran d'initialisation (facultatif) */
  load(opts: { lang: Lang; signal?: AbortSignal; onProgress?: (p: InitProgress) => void }): Promise<VocabularyDocument | Record<string, unknown>>
  values?(opts: { classIri?: Iri; propertyIri?: Iri; q: string; signal?: AbortSignal }):
    Promise<{ values: { value: string; label: string; is_iri: boolean; lang?: string }[]; truncated: boolean }>
  version?(): string
  individuals?(opts: { classIri: Iri; q?: string; limit?: number; refresh?: boolean; signal?: AbortSignal }):
    Promise<{ items: { iri: Iri; label: string }[]; total: number; complete: boolean; truncated: boolean }>
}

/** Requête enregistrée (adapters.md, section QueryStore) ; tout champ venu de l'hôte est relu par `library.ts` avant affichage. */
export interface SavedQuery { id: string; name: string; description?: string; tree?: unknown; sparql?: string | null; created_at?: string; updated_at?: string }

export interface QueryStore {
  readonly writable?: boolean
  list?(signal?: AbortSignal): Promise<unknown[]>
  get?(id: string): Promise<unknown>
  save?(q: Omit<SavedQuery, 'id'> & { id?: string }): Promise<unknown>
  remove?(id: string): Promise<void>
  predefined?(ref: string, signal?: AbortSignal): Promise<{ document: unknown; source: string }>
}

/** Sortie de l'hôte (adapters.md, section Translator) : affichée telle quelle, en texte. */
export interface HostOutput { id: string; text: string | null; notes: string[]; lossy?: boolean; supported?: boolean }
export interface Translator {
  outputs(): string[]
  translate(input: { tree?: unknown; sparql: string }, opts: { output: string; signal?: AbortSignal }): Promise<HostOutput>
}

export interface I18nAdapter {
  lang?: Lang
  t(key: string, params?: Record<string, string | number>): string
}

/** Jeu d'adaptateurs enregistré sous un nom. `auth` sert à l'exécuteur du cœur pour un endpoint qui porte un `auth_ref` ; il DOIT
 * contrôler `ctx.origin` contre sa propre liste avant de rendre un en-tête (adapters.md, section Politique d'endpoints).
 * `endpointPolicy` (0.4.0, SEC-L83-01) : liste blanche des hôtes des endpoints `sparql-http` ; lue dans le jeu nommé par
 * `config.providers.executor` (le même que `auth`). Absente : aucun endpoint `sparql-http`, seuls les endpoints `host`. */
export interface AdapterBundle {
  vocabulary?: VocabularyProvider
  executor?: Executor
  store?: QueryStore
  translator?: Translator
  i18n?: I18nAdapter
  auth?: AuthProvider
  endpointPolicy?: EndpointPolicy
}
export type AdapterKind = keyof AdapterBundle

const NAME = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/
const REGISTRY = new Map<string, Readonly<AdapterBundle>>()
/** Notifie les éléments montés (`detail` = nom du jeu). */
export const adapterEvents: EventTarget = new EventTarget()

const fn = (o: unknown, k: string): boolean => typeof (o as Record<string, unknown>)[k] === 'function'

function check(b: AdapterBundle): string | null {
  if (b.vocabulary !== undefined && !fn(b.vocabulary, 'load')) return 'vocabulary.load'
  if (b.executor !== undefined && !fn(b.executor, 'run')) return 'executor.run'
  if (b.i18n !== undefined && !fn(b.i18n, 't')) return 'i18n.t'
  if (b.auth !== undefined && typeof b.auth !== 'function') return 'auth'
  if (b.store !== undefined && (b.store === null || typeof b.store !== 'object')) return 'store'
  if (b.store) for (const k of ['list', 'get', 'save', 'remove', 'predefined']) {
    if ((b.store as Record<string, unknown>)[k] !== undefined && !fn(b.store, k)) return 'store.' + k
  }
  if (b.translator !== undefined && (!fn(b.translator, 'outputs') || !fn(b.translator, 'translate'))) return 'translator'
  if (b.endpointPolicy !== undefined) {
    const p = b.endpointPolicy as unknown as Record<string, unknown>
    if (p === null || typeof p !== 'object' || Array.isArray(p)) return 'endpointPolicy'
    if (Object.keys(p).some((k) => !['allowed_hosts', 'user_urls', 'deny_private_networks'].includes(k))) return 'endpointPolicy'
    if (p.allowed_hosts !== undefined && !(Array.isArray(p.allowed_hosts) && p.allowed_hosts.every((h) => typeof h === 'string'))) return 'endpointPolicy.allowed_hosts'
  }
  return null
}

/** Copie figée de la politique (l'hôte qui modifie son objet après l'enregistrement ne change pas la liste appliquée). */
function freezePolicy(p: EndpointPolicy): EndpointPolicy {
  const out: EndpointPolicy = {}
  if (p.allowed_hosts !== undefined) out.allowed_hosts = Object.freeze([...p.allowed_hosts]) as string[]
  if (p.user_urls !== undefined) out.user_urls = p.user_urls
  if (p.deny_private_networks !== undefined) out.deny_private_networks = p.deny_private_networks
  return Object.freeze(out)
}

/** Enregistre (ou remplace) un jeu d'adaptateurs. Lève une `TypeError` si le nom ou la forme est invalide. */
export function registerAdapters(name: string, bundle: AdapterBundle): void {
  if (typeof name !== 'string' || !NAME.test(name)) throw new TypeError('qgi: invalid adapter name')
  if (bundle === null || typeof bundle !== 'object') throw new TypeError('qgi: adapter bundle expected')
  const bad = check(bundle)
  if (bad) throw new TypeError(`qgi: invalid adapter (${bad})`)
  const copy: AdapterBundle = {}
  for (const k of ['vocabulary', 'executor', 'store', 'translator', 'i18n', 'auth'] as const) if (bundle[k] !== undefined) (copy as Record<string, unknown>)[k] = bundle[k]
  if (bundle.endpointPolicy !== undefined) copy.endpointPolicy = freezePolicy(bundle.endpointPolicy)
  REGISTRY.set(name, Object.freeze(copy))
  adapterEvents.dispatchEvent(new CustomEvent('change', { detail: name }))
}

export function unregisterAdapters(name: string): void {
  if (REGISTRY.delete(name)) adapterEvents.dispatchEvent(new CustomEvent('change', { detail: name }))
}

/** Adaptateur `kind` du jeu `name` ; null si le nom est nul, inconnu, ou si le jeu n'a pas cet adaptateur. */
export function getAdapter<K extends AdapterKind>(kind: K, name: string | null | undefined): NonNullable<AdapterBundle[K]> | null {
  if (!name) return null
  return (REGISTRY.get(name)?.[kind] ?? null) as NonNullable<AdapterBundle[K]> | null
}

/** Exécuteurs enregistrés, par nom de jeu (endpoints `kind: host` : `provider` = nom du jeu). */
export function registeredExecutors(): Record<string, Executor> {
  const out: Record<string, Executor> = {}
  for (const [n, b] of REGISTRY) if (b.executor) out[n] = b.executor
  return out
}

export function registeredNames(): string[] {
  return [...REGISTRY.keys()]
}
