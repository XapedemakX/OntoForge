/**
 * Registre des requêtes prédéfinies (exigence de Jerem, L72 : partie du cœur). Chargement d'un document conforme à
 * predefined-queries.schema.json, contrôles hors schéma (`check`), liste filtrée (groupe, étiquette, langue), libellés
 * multilingues, formulaire de paramètres décrit en données (l'interface le rend), liaison typée et exécution par `id`.
 *
 * Validation : le cœur fait les contrôles de `check` et une vérification de forme légère ; la validation complète par le schéma
 * est passée en option (`validate`) pour garder le cœur petit : `loadPredefinedRegistry` de `@qgi/core/schema` l'enchaîne.
 * Un fichier fautif ne donne aucune requête. YAML : converti en JSON par l'hôte (chargeur facultatif `@qgi/core/node`).
 */
import type { EndpointRegistry } from './endpoints.js'
import { QgiError } from './errors.js'
import type { Executor, RunOptions, RunResult } from './executor.js'
import { pickLabel } from './labels.js'
import { MAX_FILE_BYTES, bind, check, type Parameter, type PredefinedDocument, type PredefinedQuery } from './predefined.js'
import { cmpStr, cpLen } from './py.js'
import { XSD } from './text.js'
import type { Vocabulary } from './vocabulary.js'

export interface LoadIssue { path: string; message: string }
export interface RegistryOptions {
  vocab?: Vocabulary | null
  /** endpoints connus (registre ou ensemble d'identifiants) : un `endpoint` inconnu est une erreur de chargement */
  endpoints?: EndpointRegistry | Set<string> | null
  maxBytes?: number
  /** validation complète par le schéma (ex. `(d) => validate('predefined-queries', d)` de `@qgi/core/schema`) */
  validate?: (doc: unknown) => { path: string; message: string }[]
}
export interface QuerySummary {
  id: string; label: string; description: string | null; group: string | null; tags: string[]; order: number
  kind: 'tree' | 'sparql'; endpoint: string | null; auto_run: boolean; parameters: number; ready: boolean
}
export type FieldInput = 'text' | 'number' | 'date' | 'datetime' | 'select' | 'vocabulary'
export interface FormField {
  name: string; type: Parameter['type']; input: FieldInput; label: string; description: string | null; required: boolean
  default: string | number | boolean | null; min?: number | string; max?: number | string; step?: number
  minLength?: number; maxLength?: number; options?: { value: string | number; label: string }[]
  vocabulary?: { kind: 'class' | 'individual' | 'literal'; class?: string; property?: string }
}
export interface QueryForm { id: string; label: string; description: string | null; fields: FormField[] }
export const MAX_OPTIONS = 200

function utf8Length(s: string): number {
  let n = 0
  for (const ch of s) {
    const c = ch.codePointAt(0) as number
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4
  }
  return n
}

function shape(doc: unknown): LoadIssue[] {
  const d = doc as Record<string, unknown>
  if (d === null || typeof d !== 'object' || Array.isArray(d)) return [{ path: '', message: 'objet attendu' }]
  if (!Array.isArray(d.queries)) return [{ path: '/queries', message: 'liste attendue' }]
  if (d.queries.length > 200) return [{ path: '/queries', message: 'au plus 200 requêtes' }]
  const out: LoadIssue[] = []
  d.queries.forEach((q: any, i: number) => {
    const p = `/queries/${i}`
    if (q === null || typeof q !== 'object' || typeof q.id !== 'string' || !q.labels || typeof q.labels !== 'object') {
      out.push({ path: p, message: 'requête : id et libellés requis' })
    } else if (('tree' in q) === ('sparql' in q)) out.push({ path: p, message: 'un arbre OU du SPARQL' })
    else if (q.read_only !== undefined && q.read_only !== true) out.push({ path: p + '/read_only', message: 'lecture seule imposée' })
    else if (q.parameters !== undefined && (!Array.isArray(q.parameters) || q.parameters.length > 10)) out.push({ path: p + '/parameters', message: 'au plus 10 paramètres' })
  })
  return out
}

export class PredefinedRegistry {
  readonly document: PredefinedDocument
  private readonly byId: Map<string, PredefinedQuery>
  private readonly vocab: Vocabulary | null
  private readonly endpoints: EndpointRegistry | null

  private constructor(doc: PredefinedDocument, vocab: Vocabulary | null, endpoints: EndpointRegistry | null) {
    this.document = doc
    this.byId = new Map(doc.queries.map((q) => [q.id, q]))
    this.vocab = vocab
    this.endpoints = endpoints
  }

  /** Charge un document (objet ou texte JSON). `registry` est null dès qu'une erreur est relevée (chemins JSON dans `issues`). */
  static from(input: unknown, opts: RegistryOptions = {}): { registry: PredefinedRegistry | null; issues: LoadIssue[] } {
    const max = opts.maxBytes ?? MAX_FILE_BYTES
    let doc = input
    if (typeof input === 'string') {
      if (utf8Length(input) > max) return { registry: null, issues: [{ path: '', message: `fichier de plus de ${max} octets` }] }
      try {
        doc = JSON.parse(input)
      } catch {
        return { registry: null, issues: [{ path: '', message: 'JSON illisible' }] }
      }
    } else if (utf8Length(JSON.stringify(input) ?? '') > max) {
      return { registry: null, issues: [{ path: '', message: `document de plus de ${max} octets` }] }
    }
    const first = opts.validate ? opts.validate(doc) : shape(doc)
    if (first.length) return { registry: null, issues: first }
    const eps = opts.endpoints
    const epReg = eps && !(eps instanceof Set) ? eps : null
    const ids = eps instanceof Set ? eps : epReg ? epReg.ids() : null
    const errs = check(doc as PredefinedDocument, opts.vocab ?? null, ids)
    if (errs.length) return { registry: null, issues: errs.map((e) => ({ path: e.path, message: e.detail })) }
    return { registry: new PredefinedRegistry(doc as PredefinedDocument, opts.vocab ?? null, epReg), issues: [] }
  }

  private entry(id: string): PredefinedQuery {
    const q = this.byId.get(id)
    if (!q) throw new QgiError('not-configured', `Requête prédéfinie inconnue « ${String(id).slice(0, 64)} ».`)
    return q
  }

  /** Requêtes, triées par `order` puis libellé ; filtres facultatifs par groupe, étiquette ou langue disponible. */
  list(opts: { lang?: string; group?: string; tag?: string; requireLang?: boolean } = {}): QuerySummary[] {
    const lang = opts.lang ?? 'fr'
    const base = lang.split('-')[0]
    const out = this.document.queries
      .filter((q) => opts.group === undefined || q.group === opts.group)
      .filter((q) => opts.tag === undefined || (q.tags ?? []).includes(opts.tag))
      .filter((q) => !opts.requireLang || q.labels[lang] !== undefined || q.labels[base] !== undefined)
      .map((q) => ({
        id: q.id, label: pickLabel(q.labels, lang, q.id), description: q.descriptions ? pickLabel(q.descriptions, lang) || null : null,
        group: q.group ?? null, tags: [...(q.tags ?? [])], order: q.order ?? 0, kind: (q.tree ? 'tree' : 'sparql') as 'tree' | 'sparql',
        endpoint: q.endpoint ?? null, auto_run: q.auto_run === true, parameters: (q.parameters ?? []).length,
        ready: (q.parameters ?? []).every((p) => (p.default !== undefined && p.default !== null) || p.required === false),
      }))
    return out.sort((a, b) => a.order - b.order || cmpStr(a.label, b.label))
  }

  /** Groupes et étiquettes présents (pour des filtres d'interface). */
  facets(): { groups: string[]; tags: string[] } {
    const groups = new Set<string>()
    const tags = new Set<string>()
    for (const q of this.document.queries) {
      if (q.group) groups.add(q.group)
      for (const t of q.tags ?? []) tags.add(t)
    }
    return { groups: [...groups].sort(cmpStr), tags: [...tags].sort(cmpStr) }
  }

  /** Requêtes à exécuter à l'ouverture : `auto_run` et aucun paramètre obligatoire sans valeur par défaut. */
  autoRun(): string[] {
    return this.list().filter((q) => q.auto_run && q.ready).map((q) => q.id)
  }

  /** Formulaire des paramètres de `id`, décrit en données ; les valeurs proposées viennent du vocabulaire (200 au plus). */
  form(id: string, lang = 'fr'): QueryForm {
    const q = this.entry(id)
    const fields = (q.parameters ?? []).map((p) => this.field(p, lang))
    return { id: q.id, label: pickLabel(q.labels, lang, q.id), description: q.descriptions ? pickLabel(q.descriptions, lang) || null : null, fields }
  }

  private field(p: Parameter, lang: string): FormField {
    const c = p.constraints ?? {}
    const f: FormField = {
      name: p.name, type: p.type, input: 'text', label: pickLabel(p.labels, lang, p.name),
      description: p.descriptions ? pickLabel(p.descriptions, lang) || null : null, required: p.required ?? true,
      default: (p.default as string | number | boolean | null | undefined) ?? null,
    }
    if (p.type === 'text') {
      f.minLength = c.min_length ?? 0
      f.maxLength = Math.min(c.max_length ?? 200, 200)
    } else if (p.type === 'number') {
      f.input = 'number'
      if (c.min !== undefined) f.min = c.min
      if (c.max !== undefined) f.max = c.max
      if (c.integer) f.step = 1
    } else if (p.type === 'date') {
      f.input = p.datatype === XSD + 'dateTime' ? 'datetime' : 'date'
      if (c.min !== undefined) f.min = c.min
      if (c.max !== undefined) f.max = c.max
    } else if (p.type === 'choice') {
      f.input = 'select'
      f.options = (c.choices ?? []).map((ch) => ({ value: ch.value, label: ch.labels ? pickLabel(ch.labels, lang, String(ch.value)) : String(ch.value) }))
    } else if (p.type === 'vocabulary_value') {
      f.input = 'vocabulary'
      const spec = c.vocabulary
      if (spec) {
        f.vocabulary = { ...spec }
        const v = this.vocab?.withLang(lang)
        if (v) {
          let opts: { value: string; label: string }[] = []
          if (spec.kind === 'class') opts = [...v.classes.keys()].map((iri) => ({ value: iri, label: v.label(iri) }))
          else if (spec.kind === 'individual') {
            opts = [...v.individuals.values()].filter((i) => !spec.class || (i.types ?? []).some((t) => v.up(t).has(spec.class as string)))
              .map((i) => ({ value: i.iri, label: v.label(i.iri) }))
          } else {
            opts = v.literals.filter((l) => !spec.property || l.property === spec.property).map((l) => ({ value: l.value, label: l.value }))
          }
          f.options = opts.sort((a, b) => cmpStr(a.label, b.label)).slice(0, MAX_OPTIONS)
        }
      }
    }
    return f
  }

  /** SPARQL de `id` avec les valeurs (nom -> valeur ; absente = défaut), liaison typée par le cœur. */
  bind(id: string, values: Record<string, unknown> | null = null): string {
    const i = this.document.queries.findIndex((q) => q.id === id)
    return bind(this.entry(id), values, this.vocab, `/queries/${i}`)
  }

  /** Lie puis exécute `id` sur son endpoint (`endpoint` de l'entrée, sinon l'endpoint par défaut du registre d'endpoints). */
  async run(id: string, values: Record<string, unknown> | null, executor: Executor | { run(q: string, o?: RunOptions): Promise<RunResult> },
    opts: Omit<RunOptions, 'endpointId' | 'endpoint'> = {}): Promise<RunResult & { sparql: string; query: string }> {
    const q = this.entry(id)
    const sparql = this.bind(id, values)
    const endpointId = q.endpoint ?? null
    if (endpointId !== null && this.endpoints && !this.endpoints.has(endpointId)) {
      throw new QgiError('not-configured', `Endpoint inconnu « ${endpointId} ».`)
    }
    const r = await executor.run(sparql, { ...opts, endpointId })
    return { ...r, sparql, query: q.id }
  }
}

