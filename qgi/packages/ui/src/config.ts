/**
 * Configuration de <qgi-view> : attribut `config` (texte JSON) ou propriété `.config` (objet), validée contre
 * qgi/contracts/config.schema.json par le validateur du cœur (@qgi/core/schema, sans évaluation dynamique), puis complétée
 * des valeurs par défaut du schéma. Une configuration invalide n'est jamais appliquée en partie.
 */
import { CONTRACT_VERSION } from '@qgi/core'
import { validateConfig } from '@qgi/core/schema'

export type Mode = 'search' | 'guided' | 'free' | 'guess'
export const MODES: readonly Mode[] = ['search', 'guided', 'free', 'guess']
/** Taille maximale de l'attribut `config` (texte JSON). */
export const MAX_CONFIG_CHARS = 256 * 1024

export interface ConfigIssue { path: string; message: string }

export interface ResolvedConfig {
  contract_version: string
  modes: Mode[]
  live: { enabled: boolean; delay_ms: number; user_adjustable: boolean }
  limits: {
    rows: number; live_rows: number; timeout_s: number; live_timeout_s: number; max_text: number; max_tokens: number
    max_vocabulary: number; translate_debounce_ms: number
  }
  outputs: ('tree' | 'sparql')[]
  /** L84 : sorties de l'hôte (adaptateur `translator`), dans l'ordre de la configuration */
  host_outputs: { id: string; labels: Record<string, string>; syntax: 'cypher' | 'csharp' | 'graphql' | 'text' }[]
  /** L84 : bibliothèque (adaptateur `store`) */
  library: { enabled: boolean; editable: boolean; competency: boolean }
  languages: { ui: string; labels: string; available: string[] }
  theme: { scheme: 'light' | 'dark' | 'auto'; density: 'comfortable' | 'compact'; tokens: Record<string, string> }
  providers: { vocabulary: string; executor: string; translator: string | null; store: string | null; assistant: string | null; i18n: string | null }
  /** nom de ressource (résolu par l'adaptateur `store.predefined`) ou document en ligne ; absent = aucune requête prédéfinie */
  predefined_queries: string | Record<string, unknown> | null
  /** sous-ensemble transmis à `EndpointRegistry` du cœur ; la politique (liste blanche) vient de l'hôte (adaptateur
   * `endpointPolicy`, 0.4.0, SEC-L83-01), jamais de la configuration */
  endpoints: { endpoints?: unknown[]; default_endpoint?: string } | null
}

export interface ConfigResult { config: ResolvedConfig | null; issues: ConfigIssue[] }

function isObj(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x)
}

/** Lit et valide une configuration. `undefined`, `null` ou une chaîne vide donnent la configuration par défaut. */
export function readConfig(input: unknown): ConfigResult {
  let doc: unknown = input
  if (input === undefined || input === null || (typeof input === 'string' && !input.trim())) {
    doc = { contract_version: CONTRACT_VERSION }
  } else if (typeof input === 'string') {
    if (input.length > MAX_CONFIG_CHARS) return { config: null, issues: [{ path: '', message: 'too-large' }] }
    try {
      doc = JSON.parse(input)
    } catch {
      return { config: null, issues: [{ path: '', message: 'invalid-json' }] }
    }
  } else if (isObj(input)) {
    // copie détachée : la configuration appliquée ne change pas si l'hôte modifie son objet ensuite
    try {
      const text = JSON.stringify(input)
      if (text.length > MAX_CONFIG_CHARS) return { config: null, issues: [{ path: '', message: 'too-large' }] }
      doc = JSON.parse(text)
    } catch {
      return { config: null, issues: [{ path: '', message: 'invalid-json' }] }
    }
  }
  if (!isObj(doc)) return { config: null, issues: [{ path: '', message: 'object-expected' }] }
  // 0.4.0 (SEC-L83-01) : message explicite pour une configuration antérieure qui porte encore sa liste blanche
  if (Object.prototype.hasOwnProperty.call(doc, 'endpoint_policy')) return { config: null, issues: [{ path: '/endpoint_policy', message: 'host-policy-only' }] }
  const errors = validateConfig(doc)
  if (errors.length) return { config: null, issues: errors.slice(0, 20).map((e) => ({ path: e.path, message: e.message })) }
  return { config: withDefaults(doc), issues: [] }
}

function withDefaults(d: Record<string, any>): ResolvedConfig {
  const live = d.live ?? {}
  const lim = d.limits ?? {}
  const lang = d.languages ?? {}
  const theme = d.theme ?? {}
  const prov = d.providers ?? {}
  const hasEndpoints = d.endpoints !== undefined || d.default_endpoint !== undefined
  return {
    contract_version: d.contract_version,
    modes: d.modes ?? ['search', 'guided', 'free'],
    live: { enabled: live.enabled ?? false, delay_ms: live.delay_ms ?? 300, user_adjustable: live.user_adjustable ?? true },
    limits: {
      rows: lim.rows ?? 100, live_rows: lim.live_rows ?? 200, timeout_s: lim.timeout_s ?? 30, live_timeout_s: lim.live_timeout_s ?? 3,
      max_text: lim.max_text ?? 300, max_tokens: lim.max_tokens ?? 40, max_vocabulary: lim.max_vocabulary ?? 4000,
      translate_debounce_ms: lim.translate_debounce_ms ?? 300,
    },
    outputs: d.outputs ?? ['tree', 'sparql'],
    host_outputs: (d.host_outputs ?? []).map((h: any) => ({ id: h.id, labels: { ...(h.labels ?? {}) }, syntax: h.syntax ?? 'text' })),
    library: { enabled: d.library?.enabled ?? true, editable: d.library?.editable ?? true, competency: d.library?.competency ?? false },
    languages: { ui: lang.ui ?? 'fr', labels: lang.labels ?? 'fr', available: lang.available ?? ['fr', 'en'] },
    theme: { scheme: theme.scheme ?? 'auto', density: theme.density ?? 'comfortable', tokens: { ...(theme.tokens ?? {}) } },
    providers: {
      vocabulary: prov.vocabulary ?? 'default', executor: prov.executor ?? 'default', translator: prov.translator ?? null,
      store: prov.store ?? null, assistant: prov.assistant ?? null, i18n: prov.i18n ?? null,
    },
    predefined_queries: d.predefined_queries ?? null,
    endpoints: hasEndpoints
      ? { endpoints: d.endpoints, default_endpoint: d.default_endpoint }
      : null,
  }
}
