// L74 : requêtes prédéfinies de la configuration d'instance (logique pure, testée par tests/l74_predefined.test.mjs).
// Le serveur revalide tout (types, bornes, liste blanche des endpoints) ; ces contrôles évitent seulement un aller-retour inutile.

export type ParamType = 'text' | 'number' | 'date' | 'choice' | 'vocabulary_value'
export interface Choice { value: string | number; label: string }
export interface PParam {
  name: string; type: ParamType; label: string; description?: string | null; required: boolean
  default?: string | number | boolean | null; datatype?: string | null
  constraints: { min_length?: number; max_length?: number; min?: number | string; max?: number | string; integer?: boolean; choices?: Choice[]; vocabulary?: { kind: string } }
}
export interface PQuery { id: string; label: string; description?: string | null; group?: string | null; tags: string[]; order: number; kind: 'tree' | 'sparql'; auto_run: boolean; endpoint?: string | null; pinned_endpoint: boolean; parameters: PParam[] }
export interface PEndpoint { id: string; label: string; kind: 'host' | 'sparql-http' }
export interface PList { configured: boolean; queries: PQuery[]; endpoints: PEndpoint[]; default_endpoint: string | null; limits?: { rows: number; timeout_s: number }; admin?: { warnings: number } }

export type ErrCode = 'required' | 'number' | 'integer' | 'range' | 'length' | 'date' | 'choice'

/** Groupes dans l'ordre de la configuration (sans groupe en premier), requêtes triées par `order` puis libellé. */
export function groupQueries(qs: PQuery[]): { group: string; items: PQuery[] }[] {
  const out: { group: string; items: PQuery[] }[] = []
  for (const q of [...qs].sort((a, b) => (a.order - b.order) || a.label.localeCompare(b.label))) {
    const g = q.group ?? ''
    let box = out.find(x => x.group === g)
    if (!box) { box = { group: g, items: [] }; out.push(box) }
    box.items.push(q)
  }
  return out.sort((a, b) => (a.group === '' ? -1 : b.group === '' ? 1 : 0))
}

/** Valeurs initiales du formulaire : défauts de la configuration, sous forme de texte saisissable. */
export function initialValues(ps: PParam[]): Record<string, string> {
  return Object.fromEntries(ps.map(p => [p.name, p.default === null || p.default === undefined ? '' : String(p.default)]))
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

/** Contrôle d'un champ ; null = valide. Valeur vide d'un champ facultatif : valide. */
export function check(p: PParam, raw: string): ErrCode | null {
  const v = raw.trim() === '' && p.type !== 'text' ? '' : raw
  const c = p.constraints ?? {}
  if (v === '') return p.required ? 'required' : null
  if (p.type === 'text') {
    if (v.length < (c.min_length ?? 0) || v.length > Math.min(c.max_length ?? 200, 200)) return 'length'
    return null
  }
  if (p.type === 'number') {
    if (!/^-?\d+(\.\d+)?$/.test(v.trim())) return 'number'
    const n = Number(v)
    if (!Number.isFinite(n)) return 'number'
    if (c.integer && !Number.isInteger(n)) return 'integer'
    if ((c.min !== undefined && n < Number(c.min)) || (c.max !== undefined && n > Number(c.max))) return 'range'
    return null
  }
  if (p.type === 'date') {
    const s = v.trim()
    if (!(DATE.test(s) || (p.datatype?.endsWith('#dateTime') && DATETIME.test(s)))) return 'date'
    if (Number.isNaN(Date.parse(s.length === 10 ? s + 'T00:00:00Z' : s))) return 'date'
    if ((c.min !== undefined && s < String(c.min)) || (c.max !== undefined && s > String(c.max))) return 'range'
    return null
  }
  // choice, vocabulary_value : liste fermée quand elle est connue
  const choices = c.choices ?? []
  if (choices.length && !choices.some(ch => String(ch.value) === v)) return 'choice'
  return null
}

export function checkAll(ps: PParam[], vals: Record<string, string>): Record<string, ErrCode> {
  const out: Record<string, ErrCode> = {}
  for (const p of ps) { const e = check(p, vals[p.name] ?? ''); if (e) out[p.name] = e }
  return out
}

/** Valeurs envoyées au serveur : nombres convertis, choix numériques rendus à leur type, champs facultatifs vides omis. */
export function toPayload(ps: PParam[], vals: Record<string, string>): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const p of ps) {
    const raw = vals[p.name] ?? ''
    if (raw.trim() === '' && p.type !== 'text') continue
    if (raw === '' && !p.required) continue
    if (p.type === 'number') out[p.name] = Number(raw)
    else if (p.type === 'choice') { const ch = (p.constraints.choices ?? []).find(x => String(x.value) === raw); out[p.name] = ch ? ch.value : raw }
    else if (p.type === 'date') out[p.name] = raw.trim()
    else out[p.name] = raw
  }
  return out
}

/** Peut-on lancer à l'ouverture ? Seulement si la configuration le demande et que tous les champs sont valides. */
export function canAutoRun(q: PQuery, vals: Record<string, string>): boolean {
  return q.auto_run && Object.keys(checkAll(q.parameters, vals)).length === 0
}

/** Endpoint utilisé : celui imposé par la requête, sinon le choix de l'écran s'il existe, sinon celui par défaut. */
export function endpointFor(q: PQuery | null, chosen: string | null, list: PList): string | null {
  if (q?.pinned_endpoint && q.endpoint) return q.endpoint
  if (chosen && list.endpoints.some(e => e.id === chosen)) return chosen
  return list.default_endpoint
}
