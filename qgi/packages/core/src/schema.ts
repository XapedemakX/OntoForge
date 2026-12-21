/**
 * Point d'entrée `@qgi/core/schema` : validation des documents par les schémas JSON des contrats (qgi/contracts/*.schema.json,
 * embarqués à la compilation). Séparé du cœur pour que l'analyse reste petite : un hôte qui valide côté serveur n'en a pas besoin.
 *
 * Validateur interprété du sous-ensemble de JSON Schema 2020-12 employé par les contrats : type, enum, const, pattern, minLength,
 * maxLength, minimum, maximum, multipleOf, items, minItems, maxItems, uniqueItems, properties, required, additionalProperties,
 * propertyNames, minProperties, maxProperties, allOf, anyOf, oneOf, not, if / then / else, $ref ($defs et autres schémas par
 * $id), unevaluatedProperties (annotations des sous-schémas valides). Pas d'ajv : ajv compile ses validateurs par `new Function`,
 * interdit par une politique de sécurité de contenu stricte ; ici aucune évaluation dynamique. Les expressions régulières sont
 * celles des schémas embarqués (jamais une entrée) ; mot-clé inconnu ignoré.
 * Différence connue avec la référence (jsonschema, Python) : `\w`, `\d` et `$` suivent ici ECMA-262 (ce que prévoit JSON Schema),
 * là-bas les règles de Python (classes Unicode, « \n » final toléré par `$`).
 */
import { SCHEMAS } from './generated/schemas.js'
import { PredefinedError } from './errors.js'
import { cpLen } from './py.js'
import { type PredefinedDocument, check, MAX_FILE_BYTES } from './predefined.js'
import type { Vocabulary } from './vocabulary.js'
import { PredefinedRegistry, type RegistryOptions, type LoadIssue } from './registry.js'
import { EndpointRegistry, type ConfigIssue, type EndpointPolicy } from './endpoints.js'

export type SchemaKind = 'vocabulary' | 'query-tree' | 'analysis' | 'predefined-queries' | 'config' | 'events'
export interface SchemaError { path: string; keyword: string; message: string }
export interface ValidateOptions { maxErrors?: number; maxDepth?: number }

type Schema = boolean | Record<string, unknown>
const REGISTRY = new Map<string, Record<string, unknown>>()
for (const s of Object.values(SCHEMAS)) {
  const o = s as Record<string, unknown>
  REGISTRY.set(o.$id as string, o)
}
const KIND_ID: Record<SchemaKind, string> = {
  vocabulary: 'urn:qgi:contracts:vocabulary', 'query-tree': 'urn:qgi:contracts:query-tree', analysis: 'urn:qgi:contracts:analysis',
  'predefined-queries': 'urn:qgi:contracts:predefined-queries', config: 'urn:qgi:contracts:config', events: 'urn:qgi:contracts:events',
}
const PATTERNS = new Map<string, RegExp>()
function pattern(p: string): RegExp {
  let r = PATTERNS.get(p)
  if (!r) {
    r = new RegExp(p, 'u')
    PATTERNS.set(p, r)
  }
  return r
}

class TooDeep extends Error {}

/** Taille en octets UTF-8 (sans TextEncoder, absent de certains environnements). */
export function utf8Length(s: string): number {
  let n = 0
  for (const ch of s) {
    const c = ch.codePointAt(0) as number
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4
  }
  return n
}

interface Ctx { errors: SchemaError[]; max: number; maxDepth: number }
interface Res { ok: boolean; evaluated: Set<string> }

function typeOf(x: unknown): string {
  if (x === null) return 'null'
  if (Array.isArray(x)) return 'array'
  if (typeof x === 'bigint') return 'integer'
  if (typeof x === 'number') return Number.isInteger(x) ? 'integer' : 'number'
  return typeof x
}
function hasType(x: unknown, t: string): boolean {
  const k = typeOf(x)
  return k === t || (t === 'number' && k === 'integer')
}

/** Égalité JSON (1 == 1.0 ; un booléen n'est pas un nombre). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' || typeof a === 'bigint') return (typeof b === 'number' || typeof b === 'bigint') && Number(a) === Number(b)
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]))
  if (a !== null && typeof a === 'object') {
    if (b === null || typeof b !== 'object' || Array.isArray(b)) return false
    const ka = Object.keys(a)
    return ka.length === Object.keys(b).length
      && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && jsonEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  }
  return a === b
}

function resolve(ref: string, base: string): [Schema, string] {
  const hash = ref.indexOf('#')
  const docId = hash < 0 ? ref : ref.slice(0, hash)
  const frag = hash < 0 ? '' : ref.slice(hash + 1)
  const id = docId || base
  const root = REGISTRY.get(id)
  if (!root) throw new Error(`schéma inconnu : ${id}`)
  let cur: unknown = root
  for (const raw of frag.split('/').slice(1)) {
    const k = decodeURIComponent(raw).replace(/~1/g, '/').replace(/~0/g, '~')
    cur = (cur as Record<string, unknown>)[k]
    if (cur === undefined) throw new Error(`référence introuvable : ${ref}`)
  }
  return [cur as Schema, id]
}

const esc = (k: string) => k.replace(/~/g, '~0').replace(/\//g, '~1')

function err(ctx: Ctx | null, path: string, keyword: string, message: string): void {
  if (ctx && ctx.errors.length < ctx.max) ctx.errors.push({ path, keyword, message })
}

function v(schema: Schema, x: unknown, path: string, base: string, ctx: Ctx | null, depth: number, maxDepth: number): Res {
  if (depth > maxDepth) throw new TooDeep()
  const evaluated = new Set<string>()
  if (schema === true) return { ok: true, evaluated }
  if (schema === false) {
    err(ctx, path, 'false', 'aucune valeur permise')
    return { ok: false, evaluated }
  }
  const s = schema
  let ok = true
  const fail = (kw: string, msg: string) => {
    ok = false
    err(ctx, path, kw, msg)
  }
  const sub = (sc: Schema, inst: unknown, p: string, report: boolean, b = base): Res => v(sc, inst, p, b, report ? ctx : null, depth + 1, maxDepth)
  const merge = (r: Res) => r.evaluated.forEach((k) => evaluated.add(k))

  if (typeof s.$ref === 'string') {
    const [target, b] = resolve(s.$ref, base)
    const r = sub(target, x, path, true, b)
    if (r.ok) merge(r)
    else ok = false
  }
  if (s.type !== undefined) {
    const ts = Array.isArray(s.type) ? (s.type as string[]) : [s.type as string]
    if (!ts.some((t) => hasType(x, t))) fail('type', `type attendu : ${ts.join(' ou ')}`)
  }
  if (Array.isArray(s.enum) && !s.enum.some((e) => jsonEqual(e, x))) fail('enum', 'valeur hors de la liste permise')
  if ('const' in s && !jsonEqual(s.const, x)) fail('const', `valeur attendue : ${JSON.stringify(s.const)}`)
  if (typeof x === 'string') {
    if (typeof s.minLength === 'number' && cpLen(x) < s.minLength) fail('minLength', `au moins ${s.minLength} caractères`)
    if (typeof s.maxLength === 'number' && cpLen(x) > s.maxLength) fail('maxLength', `au plus ${s.maxLength} caractères`)
    if (typeof s.pattern === 'string' && !pattern(s.pattern).test(x)) fail('pattern', 'forme non permise')
  }
  if (typeof x === 'number' || typeof x === 'bigint') {
    const n = Number(x)
    if (typeof s.minimum === 'number' && n < s.minimum) fail('minimum', `au moins ${s.minimum}`)
    if (typeof s.maximum === 'number' && n > s.maximum) fail('maximum', `au plus ${s.maximum}`)
    if (typeof s.multipleOf === 'number' && !Number.isInteger(n / s.multipleOf)) fail('multipleOf', `multiple de ${s.multipleOf} attendu`)
  }
  if (Array.isArray(x)) {
    if (typeof s.minItems === 'number' && x.length < s.minItems) fail('minItems', `au moins ${s.minItems} éléments`)
    if (typeof s.maxItems === 'number' && x.length > s.maxItems) fail('maxItems', `au plus ${s.maxItems} éléments`)
    if (s.uniqueItems === true) {
      for (let i = 0; i < x.length && ok !== null; i++) {
        if (x.slice(0, i).some((y) => jsonEqual(y, x[i]))) {
          fail('uniqueItems', 'éléments en double')
          break
        }
      }
    }
    if (s.items !== undefined) {
      x.forEach((it, i) => {
        if (!sub(s.items as Schema, it, `${path}/${i}`, true).ok) ok = false
      })
    }
  }
  if (x !== null && typeof x === 'object' && !Array.isArray(x)) {
    const o = x as Record<string, unknown>
    const keys = Object.keys(o)
    if (Array.isArray(s.required)) {
      for (const k of s.required as string[]) if (!Object.prototype.hasOwnProperty.call(o, k)) fail('required', `champ requis : ${k}`)
    }
    if (typeof s.minProperties === 'number' && keys.length < s.minProperties) fail('minProperties', `au moins ${s.minProperties} champs`)
    if (typeof s.maxProperties === 'number' && keys.length > s.maxProperties) fail('maxProperties', `au plus ${s.maxProperties} champs`)
    const props = (s.properties ?? {}) as Record<string, Schema>
    for (const k of keys) {
      if (Object.prototype.hasOwnProperty.call(props, k)) {
        evaluated.add(k)
        if (!sub(props[k], o[k], `${path}/${esc(k)}`, true).ok) ok = false
      }
    }
    if (s.additionalProperties !== undefined) {
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(props, k)) continue
        evaluated.add(k)
        if (s.additionalProperties === false) fail('additionalProperties', `champ non permis : ${k}`)
        else if (!sub(s.additionalProperties as Schema, o[k], `${path}/${esc(k)}`, true).ok) ok = false
      }
    }
    if (s.propertyNames !== undefined) {
      for (const k of keys) if (!sub(s.propertyNames as Schema, k, `${path}/${esc(k)}`, true).ok) ok = false
    }
  }
  if (Array.isArray(s.allOf)) {
    for (const sc of s.allOf as Schema[]) {
      const r = sub(sc, x, path, true)
      if (r.ok) merge(r)
      else ok = false
    }
  }
  if (Array.isArray(s.anyOf)) {
    const rs = (s.anyOf as Schema[]).map((sc) => sub(sc, x, path, false))
    if (rs.some((r) => r.ok)) rs.filter((r) => r.ok).forEach(merge)
    else fail('anyOf', 'aucune des formes permises')
  }
  if (Array.isArray(s.oneOf)) {
    const rs = (s.oneOf as Schema[]).map((sc) => sub(sc, x, path, false))
    const good = rs.filter((r) => r.ok)
    if (good.length === 1) merge(good[0])
    else fail('oneOf', good.length ? 'plusieurs formes correspondent' : 'aucune des formes permises')
  }
  if (s.not !== undefined && sub(s.not as Schema, x, path, false).ok) fail('not', 'forme interdite')
  if (s.if !== undefined) {
    const r = sub(s.if as Schema, x, path, false)
    if (r.ok) {
      merge(r)
      if (s.then !== undefined) {
        const t = sub(s.then as Schema, x, path, true)
        if (t.ok) merge(t)
        else ok = false
      }
    } else if (s.else !== undefined) {
      const e = sub(s.else as Schema, x, path, true)
      if (e.ok) merge(e)
      else ok = false
    }
  }
  if (s.unevaluatedProperties !== undefined && x !== null && typeof x === 'object' && !Array.isArray(x)) {
    for (const k of Object.keys(x)) {
      if (evaluated.has(k)) continue
      if (s.unevaluatedProperties === false) fail('unevaluatedProperties', `champ non permis : ${k}`)
      else if (!sub(s.unevaluatedProperties as Schema, (x as Record<string, unknown>)[k], `${path}/${esc(k)}`, true).ok) ok = false
      evaluated.add(k)
    }
  }
  return { ok, evaluated }
}

/** Valide `doc` par le schéma du contrat `kind` (ou par une partie : `ref` = « #/$defs/guided »). Liste vide = valide. */
export function validate(kind: SchemaKind, doc: unknown, opts: ValidateOptions & { ref?: string } = {}): SchemaError[] {
  const ctx: Ctx = { errors: [], max: opts.maxErrors ?? 50, maxDepth: opts.maxDepth ?? 128 }
  const id = KIND_ID[kind]
  const [schema, base] = opts.ref ? resolve(id + opts.ref, id) : [REGISTRY.get(id) as Schema, id]
  try {
    const r = v(schema, doc, '', base, ctx, 0, ctx.maxDepth)
    if (!r.ok && !ctx.errors.length) ctx.errors.push({ path: '', keyword: 'schema', message: 'document non conforme' })
  } catch (e) {
    if (!(e instanceof TooDeep)) throw e
    return [{ path: '', keyword: 'depth', message: `document trop imbriqué (au plus ${ctx.maxDepth} niveaux)` }]
  }
  return ctx.errors
}

export const validateVocabulary = (doc: unknown): SchemaError[] => validate('vocabulary', doc)
export const validateQueryTree = (doc: unknown): SchemaError[] => validate('query-tree', doc)
export const validateConfig = (doc: unknown): SchemaError[] => validate('config', doc)
export const validateAnalysis = (doc: unknown): SchemaError[] => validate('analysis', doc)
export const validateEvent = (doc: unknown): SchemaError[] => validate('events', doc)

export interface LoadPredefinedOptions { vocab?: Vocabulary | null; endpoints?: Set<string> | null; maxBytes?: number }
export interface LoadedPredefined { document: PredefinedDocument | null; errors: { path: string; message: string }[] }

/**
 * Chargement strict d'un fichier de requêtes prédéfinies (JSON ; un YAML est converti en JSON par l'hôte) : taille (256 Kio),
 * schéma, puis contrôles hors schéma (`check`). Un fichier fautif ne donne aucune requête : `document` vaut null.
 */
export function loadPredefined(input: string | unknown, opts: LoadPredefinedOptions = {}): LoadedPredefined {
  const maxBytes = opts.maxBytes ?? MAX_FILE_BYTES
  let doc: unknown = input
  if (typeof input === 'string') {
    if (utf8Length(input) > maxBytes) return { document: null, errors: [{ path: '', message: `fichier de plus de ${maxBytes} octets` }] }
    try {
      doc = JSON.parse(input)
    } catch {
      return { document: null, errors: [{ path: '', message: 'JSON illisible' }] }
    }
  } else if (utf8Length(JSON.stringify(input) ?? '') > maxBytes) {
    return { document: null, errors: [{ path: '', message: `document de plus de ${maxBytes} octets` }] }
  }
  const se = validate('predefined-queries', doc)
  if (se.length) return { document: null, errors: se.map((e) => ({ path: e.path, message: e.message })) }
  const errs = check(doc as PredefinedDocument, opts.vocab ?? null, opts.endpoints ?? null)
  if (errs.length) return { document: null, errors: errs.map((e: PredefinedError) => ({ path: e.path, message: e.detail })) }
  return { document: doc as PredefinedDocument, errors: [] }
}

/** Registre de requêtes prédéfinies chargé strictement : taille, schéma complet, puis contrôles hors schéma. */
export function loadPredefinedRegistry(input: unknown, opts: Omit<RegistryOptions, 'validate'> = {}): { registry: PredefinedRegistry | null; issues: LoadIssue[] } {
  return PredefinedRegistry.from(input, { ...opts, validate: (d) => validate('predefined-queries', d).map((e) => ({ path: e.path, message: e.message })) })
}

/** Registre d'endpoints d'une configuration validée par config.schema.json puis par le registre (liste blanche, défaut connu). */
export function loadEndpointRegistry(config: unknown, opts: { allowUserUrls?: boolean; policy?: EndpointPolicy | null } = {}): { registry: EndpointRegistry | null; issues: ConfigIssue[] } {
  const se = validate('config', config)
  if (se.length) return { registry: null, issues: se.map((e) => ({ path: e.path, message: e.message })) }
  return EndpointRegistry.from(config, opts)
}
