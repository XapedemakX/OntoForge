// L90 : fournisseurs LLM par code (lots/L90.md). Logique pure de l'écran (sans React ni réseau), testée par tests/l90_custom_llm.test.mjs.

export interface CustomProvider {
  id: string; provider_id: string; name: string; kind: 'custom_code'; model: string; extra: Record<string, string | number | boolean>
  code: string; sha256: string; env: string[]; env_present: Record<string, boolean>; shared: boolean; enabled: boolean
  approved: boolean; approval: { sha256: string; config?: string; by: string; at: string } | null; approval_stale: boolean; timeout_s: number; configured: boolean
  /** L94 (SEC-L93-02) : adresses trouvées dans les textes du code et les réglages ; hôte en forme ASCII (punycode). */
  addresses?: Address[]
  /** L93 (SEC-L90-10) : empreinte de la configuration approuvée (code, variables, réglages, modèle, délai, portée) ; nombre de lignes du code. */
  fingerprint: string; code_lines: number
  created_by: string; created_at: string; updated_by: string; updated_at: string
  usage?: { calls: number; input_tokens: number; output_tokens: number; cost: number; currency: string; last_at?: string } | null
}
export interface Diagnostic { severity: 'error' | 'warning'; line: number | null; col?: number; message: string }
export interface CustomTest {
  ok: boolean; executed: boolean; draft: boolean; approved: boolean; sha256: string; message: string; latency_ms: number
  diagnostics: Diagnostic[]; sample?: string; stream?: { chunks: number; chars: number }; limits?: { context_limit: number | null; output_limit: number | null }
  usage?: { input_tokens: number; output_tokens: number; cost: number; currency: string } | null; env_present?: Record<string, boolean>
}
export interface Template { code: string; env: string[]; extra: Record<string, string>; model: string }
export interface PackagesView {
  requirements: string[]; uploads: { name: string; sha256: string; size: number; by: string; at: string }[]
  installed: { name: string; version: string }[]; last: { at: string; by: string; how: string; items: string[]; ok: boolean; output: string; files?: PkFile[] } | null
  busy: boolean; upload_max: number; ok?: boolean; output?: string
}
export interface Address { url: string; host: string; ascii_host: string; non_ascii: boolean; line?: number; setting?: string }
/** Ligne d'adresse pour la confirmation : hôte ASCII d'abord (un homoglyphe y devient « xn-- »), puis l'origine (ligne ou réglage). */
export const addressText = (a: Address) => `${a.ascii_host || a.host || '?'}${a.line ? ` (l. ${a.line})` : a.setting ? ` (${a.setting})` : ''}`

export type Status = 'pending' | 'stale' | 'approved' | 'active'

/** Le drapeau n'est allumé côté client que sur une réponse { enabled: true } (erreur, autre forme : éteint). */
export const featureFrom = (j: unknown): boolean => !!j && typeof j === 'object' && (j as { enabled?: unknown }).enabled === true
/** L93 (SEC-L90-01) : raison d'un refus malgré le drapeau (« noauth » : instance sans authentification), sinon chaîne vide. */
export const blockedFrom = (j: unknown): string => {
  const b = !!j && typeof j === 'object' ? (j as { blocked?: unknown }).blocked : undefined
  return typeof b === 'string' && /^[a-z_]{1,20}$/.test(b) ? b : ''
}

/** L93 (SEC-L90-05) : l'approbation n'est proposée que sur le code enregistré, affiché, sans erreur de diagnostic, après confirmation. */
export const canApprove = (p: Pick<CustomProvider, 'approved'> | undefined, dirty: boolean, diags: Diagnostic[]) =>
  !!p && !p.approved && !dirty && !diags.some(d => d.severity === 'error')

/** État affiché : à approuver (jamais approuvé), approbation périmée (code modifié), approuvé mais éteint, actif. */
export function statusOf(p: Pick<CustomProvider, 'approved' | 'approval_stale' | 'enabled'>): Status {
  if (!p.approved) return p.approval_stale ? 'stale' : 'pending'
  return p.enabled ? 'active' : 'approved'
}

/** Noms de variables d'environnement saisis séparés par virgules, espaces ou retours à la ligne ; doublons retirés, ordre gardé. */
export function parseEnv(text: string): string[] {
  const out: string[] = []
  for (const n of text.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean)) if (!out.includes(n)) out.push(n)
  return out
}
export const ENV_RE = /^[A-Z][A-Z0-9_]{1,63}$/
/** Même règle que le serveur (model.py::CustomCodeConfig._env_ok) : ONTOFORGE_*, et (L93, SEC-L90-06) PIP_*, PYTHON*, *_PROXY refusés. */
export const badEnv = (names: string[]) => names.filter(n => !ENV_RE.test(n) || /^(ONTOFORGE_|PIP_|PYTHON)/.test(n) || n.endsWith('_PROXY') || n === 'PROXY')

/** Réglages non secrets : lignes « clé = valeur » ; nombres et booléens reconnus. */
export function parseExtra(text: string): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const line of text.split('\n')) {
    const i = line.indexOf('='); if (i < 1) continue
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim(); if (!k) continue
    out[k] = v === 'true' ? true : v === 'false' ? false : v !== '' && !isNaN(Number(v)) ? Number(v) : v
  }
  return out
}
export const extraText = (x: Record<string, unknown>) => Object.entries(x ?? {}).map(([k, v]) => `${k} = ${v}`).join('\n')

/** Empreinte courte affichée (12 premiers caractères) ; l'empreinte complète reste dans l'infobulle et l'approbation. */
export const shortSha = (s: string) => (s || '').slice(0, 12)

/** Erreurs à poser dans l'éditeur (lignes connues seulement). */
export const editorErrors = (d: Diagnostic[] | undefined) => (d ?? []).filter(x => x.severity === 'error' && typeof x.line === 'number' && x.line > 0)
  .map(x => ({ line: x.line as number, message: x.message }))

/** Une ligne de liste de packages refusée d'avance (même règle que le serveur, en plus simple) : URL, option, chemin. */
export const badRequirement = (line: string) => {
  const x = line.trim(); if (!x || x.startsWith('#')) return false
  return /^-|:\/\/|[\\/@;]|\s{2,}/.test(x)
}

/** L90 : fichier installé d'après le rapport de pip ; ``hash_from_index`` vrai = empreinte donnée par l'index et vérifiée par pip. */
export interface PkFile { name: string; version: string; file: string; sha256: string | null; hash_from_index: boolean }
