/**
 * Requêtes prédéfinies (qgi/contracts/predefined-queries.schema.json) : contrôles hors schéma (`check`) et liaison typée des
 * paramètres (`bind`). Référence Python : backend/ontoforge/queries/predefined.py (mêmes chemins d'erreur, mêmes messages, même
 * SPARQL). Jamais de concaténation du texte saisi : arbre -> la valeur typée remplace la valeur pointée (pointeur JSON) puis le
 * rendu SPARQL l'échappe ; SPARQL libre -> clause VALUES insérée en tête du groupe WHERE, termes sérialisés ici.
 */
import { GuidedError, PredefinedError } from './errors.js'
import { cmpStr, cpLen, isWordChar, pyEq, pyFloat, pyInt, pyRstrip, pyStr } from './py.js'
import { XSD } from './text.js'
import { type Json, Terms, num, toSparql, validDate, validIri } from './tree.js'
import type { Vocabulary } from './vocabulary.js'

export const MAX_FILE_BYTES = 256 * 1024
export const MAX_TEXT_VALUE = 200
const VAR_RE = /^[A-Za-z_][A-Za-z0-9_]{0,30}$/

type Obj = Record<string, unknown>
export interface Parameter {
  name: string; type: 'text' | 'number' | 'date' | 'choice' | 'vocabulary_value'; labels: Record<string, string>
  descriptions?: Record<string, string>; required?: boolean; default?: Json; datatype?: string
  constraints?: {
    min_length?: number; max_length?: number; min?: number | string; max?: number | string; integer?: boolean
    choices?: { value: string | number; labels?: Record<string, string> }[]
    vocabulary?: { kind: 'class' | 'individual' | 'literal'; class?: string; property?: string }
  }
  binds?: string[]
}
export interface PredefinedQuery {
  id: string; labels: Record<string, string>; descriptions?: Record<string, string>; group?: string; tags?: string[]; order?: number
  tree?: Obj; sparql?: string; parameters?: Parameter[]; endpoint?: string; auto_run?: boolean; read_only?: true
}
export interface PredefinedDocument { contract_version: string; queries: PredefinedQuery[] }

// --------------------------------------------------------------------------------------------- pointeurs JSON

/** Erreur « de type » de la référence (TypeError Python) quand un pointeur traverse une valeur qui n'est pas un conteneur. */
class PointerError extends Error {}

function pyIndex(t: string, len: number): number {
  const i = pyInt(t)
  if (i === null) throw new PointerError('index')
  let n = Number(i)
  if (n < 0) n += len
  if (n < 0 || n >= len) throw new PointerError('index')
  return n
}

/** (conteneur, clé) visés par un pointeur RFC 6901, avec la sémantique de la référence (index négatifs de Python compris). */
export function resolvePointer(doc: unknown, pointer: string): [unknown, string | number] {
  const parts = pointer.split('/').slice(1).map((t) => t.replace(/~1/g, '/').replace(/~0/g, '~'))
  if (!parts.length) throw new PointerError('vide')
  let cur: unknown = doc
  for (const t of parts.slice(0, -1)) {
    if (Array.isArray(cur)) cur = cur[pyIndex(t, cur.length)]
    else if (cur !== null && typeof cur === 'object') {
      if (!Object.prototype.hasOwnProperty.call(cur, t)) throw new PointerError('clé')
      cur = (cur as Obj)[t]
    } else throw new PointerError('type')
  }
  const last = parts[parts.length - 1]
  if (Array.isArray(cur)) return [cur, pyIndex(last, cur.length)]
  if (typeof cur === 'string') {
    // référence : `last in "texte"` teste une sous-chaîne (journal/L72/defauts.md) ; l'affectation lèverait ensuite TypeError
    if (!cur.includes(last)) throw new PointerError('clé')
    return [cur, last]
  }
  if (cur === null || typeof cur !== 'object') throw new PointerError('type')
  if (!Object.prototype.hasOwnProperty.call(cur, last)) throw new PointerError('clé')
  return [cur, last]
}

// --------------------------------------------------------------------------------------------- valeurs typées

const DATE = /^\p{Nd}{4}-\p{Nd}{2}-\p{Nd}{2}\n?$/u
const DATETIME = /^\p{Nd}{4}-\p{Nd}{2}-\p{Nd}{2}T\p{Nd}{2}:\p{Nd}{2}:\p{Nd}{2}\n?$/u

/** `datetime.fromisoformat` limité aux deux formes admises (chiffres ASCII, date et heure existantes). */
function isoValid(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?$/.exec(s)
  if (!m) return false
  if (!validDate(Number(m[1]), Number(m[2]), Number(m[3]))) return false
  return m[4] === undefined || (Number(m[4]) < 24 && Number(m[5]) < 60 && Number(m[6]) < 60)
}

function floatOf(v: unknown): number {
  if (typeof v === 'number') return v
  const f = pyFloat(pyStr(v))
  if (f === null) throw new Error(`could not convert string to float: ${pyStr(v)}`)
  return f
}

/** Valeur typée et contrôlée d'un paramètre (texte, nombre, date, choix, valeur du vocabulaire). */
export function coerce(param: Parameter, value: unknown, vocab: Vocabulary | null, path: string): Json {
  const t = param.type
  const c = param.constraints ?? {}
  if (t === 'text') {
    if (typeof value !== 'string') throw new PredefinedError(path, 'texte attendu')
    const n = cpLen(value)
    if (n > Math.min(c.max_length ?? MAX_TEXT_VALUE, MAX_TEXT_VALUE) || n < (c.min_length ?? 0)) {
      throw new PredefinedError(path, 'longueur hors bornes')
    }
    return value
  }
  if (t === 'number') {
    if (typeof value === 'boolean') throw new PredefinedError(path, 'nombre attendu')
    let n: number
    try {
      n = floatOf(num(value as Json))
    } catch (e) {
      if (e instanceof GuidedError) throw new PredefinedError(path, 'nombre attendu')
      throw e
    }
    const isInt = Number.isInteger(n)
    if (c.integer && !isInt) throw new PredefinedError(path, 'entier attendu')
    if ((c.min !== undefined && n < floatOf(c.min)) || (c.max !== undefined && n > floatOf(c.max))) {
      throw new PredefinedError(path, 'valeur hors bornes')
    }
    return isInt ? BigInt(n) : n
  }
  if (t === 'date') {
    let s = pyStr(value)
    const dt = param.datatype ?? XSD + 'date'
    const ok = dt === XSD + 'date' ? DATE.test(s) : DATETIME.test(s) || DATE.test(s)
    if (!ok) throw new PredefinedError(path, 'date ISO attendue (AAAA-MM-JJ)')
    if (!isoValid(s)) throw new PredefinedError(path, 'date invalide')
    if (dt === XSD + 'dateTime' && !s.includes('T')) s += 'T00:00:00'
    if ((c.min !== undefined && cmpStr(s, pyStr(c.min)) < 0) || (c.max !== undefined && cmpStr(s, pyStr(c.max)) > 0)) {
      throw new PredefinedError(path, 'date hors bornes')
    }
    return s
  }
  if (t === 'choice') {
    const allowed = (c.choices ?? []).map((ch) => ch.value)
    if (!allowed.some((x) => pyEq(value, x)) || typeof value === 'boolean') throw new PredefinedError(path, 'valeur hors de la liste')
    return value as Json
  }
  if (t === 'vocabulary_value') {
    const spec = c.vocabulary ?? ({} as NonNullable<typeof c.vocabulary>)
    const kind = spec.kind
    if (typeof value !== 'string') throw new PredefinedError(path, 'valeur du vocabulaire attendue')
    if (kind === 'literal') {
      if (vocab !== null && !vocab.literals.some((x) => x.value === value && (!spec.property || x.property === spec.property))) {
        throw new PredefinedError(path, 'valeur inconnue du vocabulaire')
      }
      return value
    }
    if (!validIri(value)) throw new PredefinedError(path, 'IRI invalide')
    if (vocab !== null) {
      if (kind === 'class' && !vocab.classes.has(value)) throw new PredefinedError(path, 'classe inconnue du vocabulaire')
      if (kind === 'individual') {
        const ind = vocab.individuals.get(value)
        if (ind === undefined || (spec.class && !(ind.types ?? []).some((x) => vocab.up(x).has(spec.class as string)))) {
          throw new PredefinedError(path, 'individu inconnu du vocabulaire')
        }
      }
    }
    return value
  }
  throw new PredefinedError(path, `type inconnu « ${pyStr(t)} »`)
}

/** Terme SPARQL d'une valeur typée (sérialisé ici, jamais recopié tel quel). */
function term(param: Parameter, v: Json): string {
  if (v === null) return 'UNDEF'
  const t = param.type
  const terms = new Terms(new Map())
  if (t === 'number' || (t === 'choice' && (typeof v === 'number' || typeof v === 'bigint'))) return num(v)
  if (t === 'date') return terms.literal(v, null, param.datatype ?? XSD + 'date')
  const kind = param.constraints?.vocabulary?.kind
  if (t === 'vocabulary_value' && (kind === 'class' || kind === 'individual')) return terms.iri(v)
  return Terms.string(pyStr(v))
}

// --------------------------------------------------------------------------------------------- liaison

function clone<T>(x: T): T {
  if (Array.isArray(x)) return x.map(clone) as T
  if (x !== null && typeof x === 'object') {
    const o: Obj = {}
    for (const [k, v] of Object.entries(x as Obj)) o[k] = clone(v)
    return o as T
  }
  return x
}

/** SPARQL de l'entrée `entry` avec les valeurs `values` (nom -> valeur ; absente = valeur par défaut). */
export function bind(entry: PredefinedQuery, values: Record<string, unknown> | null, vocab: Vocabulary | null, path = ''): string {
  const vals = values ?? {}
  const params = entry.parameters ?? []
  const names = new Set(params.map((p) => p.name))
  const unknown = Object.keys(vals).filter((k) => !names.has(k)).sort(cmpStr)
  if (unknown.length) throw new PredefinedError(path + '/parameters', `paramètre inconnu : ${unknown[0]}`)
  const bound: [Parameter, Json][] = []
  params.forEach((p, i) => {
    const ppath = `${path}/parameters/${i}`
    const raw = Object.prototype.hasOwnProperty.call(vals, p.name) ? vals[p.name] : p.default
    if (raw === null || raw === undefined) {
      if (p.required ?? true) throw new PredefinedError(ppath, `valeur requise pour « ${p.name} »`)
      bound.push([p, null])
      return
    }
    bound.push([p, coerce(p, raw, vocab, ppath)])
  })
  if (Object.prototype.hasOwnProperty.call(entry, 'tree')) {
    const tree = clone(entry.tree)
    bound.forEach(([p, v], i) => {
      if (v === null) throw new PredefinedError(`${path}/parameters/${i}`, "un paramètre d'arbre sans valeur n'est pas pris en charge")
      for (const ptr of p.binds ?? []) {
        let cont: unknown
        let key: string | number
        try {
          ;[cont, key] = resolvePointer(tree, ptr)
        } catch (e) {
          if (e instanceof PointerError) throw new PredefinedError(`${path}/parameters/${i}/binds`, `pointeur absent de l'arbre : ${ptr}`)
          throw e
        }
        if (typeof cont === 'string') throw new TypeError("'str' object does not support item assignment")
        ;(cont as Obj)[key as string] = v
      }
    })
    try {
      return toSparql(tree, vocab, vocab !== null ? vocab.prefixes : null)
    } catch (e) {
      if (e instanceof GuidedError) throw new PredefinedError(path + '/tree', Array.from(e.message).slice(0, 300).join(''))
      throw e
    }
  }
  const sparql = pyRstrip(entry.sparql ?? '')
  if (!bound.length) return sparql + '\n'
  const at = whereBrace(sparql)
  if (at === null) throw new PredefinedError(path + '/sparql', 'groupe WHERE introuvable')
  const head = bound.map(([p]) => '?' + p.name).join(' ')
  const row = bound.map(([p, v]) => term(p, v)).join(' ')
  return `${sparql.slice(0, at + 1)}\n  VALUES (${head}) { (${row}) }${sparql.slice(at + 1)}\n`
}

/** Position de l'accolade ouvrante du groupe WHERE : la première « { » hors chaîne, IRI et commentaire. */
export function whereBrace(sparql: string): number | null {
  const n = sparql.length
  let i = 0
  while (i < n) {
    const ch = sparql[i]
    if (ch === '#') {
      const j = sparql.indexOf('\n', i)
      i = j < 0 ? n : j + 1
      continue
    }
    if (ch === '<') {
      const j = sparql.indexOf('>', i + 1)
      if (j > 0 && !/[ \t\n{}]/.test(sparql.slice(i + 1, j))) {
        i = j + 1
        continue
      }
    }
    if (ch === '"' || ch === "'") {
      const long = sparql.startsWith(ch.repeat(3), i)
      const q = long ? ch.repeat(3) : ch
      let j = i + q.length
      while (j < n && !sparql.startsWith(q, j)) j += sparql[j] === '\\' ? 2 : 1
      i = j + q.length
      continue
    }
    if (ch === '{') return i
    i += 1
  }
  return null
}

// --------------------------------------------------------------------------------------------- contrôles de chargement

/** `re.search(r"[?$]" + re.escape(name) + r"\b", sparql)` avec la frontière de mot Unicode de Python. */
function mentionsVar(sparql: string, name: string): boolean {
  const s = Array.from(sparql)
  const w = Array.from(name)
  for (let i = 0; i + w.length < s.length + 1; i++) {
    if (s[i] !== '?' && s[i] !== '$') continue
    let ok = true
    for (let k = 0; k < w.length && ok; k++) ok = s[i + 1 + k] === w[k]
    if (!ok) continue
    const end = i + 1 + w.length
    const before = isWordChar(s[end - 1])
    const after = end < s.length && isWordChar(s[end])
    if (before !== after) return true
  }
  return false
}

/**
 * Contrôles hors schéma, à faire APRÈS la validation par predefined-queries.schema.json (`loadPredefined` de
 * `@qgi/core/schema` enchaîne les deux). Liste vide = document accepté. Comme la référence, la liaison d'essai d'une entrée
 * n'est tentée que si aucune erreur n'a été relevée jusque-là.
 */
export function check(doc: PredefinedDocument, vocab: Vocabulary | null = null, endpoints: Set<string> | null = null): PredefinedError[] {
  const errs: PredefinedError[] = []
  const seen = new Set<string>()
  ;(doc.queries ?? []).forEach((e, qi) => {
    const qp = `/queries/${qi}`
    if (seen.has(e.id)) errs.push(new PredefinedError(qp + '/id', `identifiant en double « ${e.id} »`))
    seen.add(e.id)
    if (endpoints !== null && e.endpoint && !endpoints.has(e.endpoint)) {
      errs.push(new PredefinedError(qp + '/endpoint', `endpoint inconnu « ${e.endpoint} »`))
    }
    const names = new Set<string>()
    ;(e.parameters ?? []).forEach((p, pi) => {
      const pp = `${qp}/parameters/${pi}`
      if (names.has(p.name)) errs.push(new PredefinedError(pp + '/name', `paramètre en double « ${p.name} »`))
      names.add(p.name)
      if (!VAR_RE.test(p.name)) errs.push(new PredefinedError(pp + '/name', 'nom invalide'))
      if (Object.prototype.hasOwnProperty.call(e, 'sparql')) {
        if (p.binds && p.binds.length) errs.push(new PredefinedError(pp + '/binds', 'binds réservé aux requêtes en arbre'))
        if (!mentionsVar(e.sparql as string, p.name)) errs.push(new PredefinedError(pp + '/name', `variable ?${p.name} absente du SPARQL`))
      } else if (!p.binds || !p.binds.length) {
        errs.push(new PredefinedError(pp + '/binds', 'binds requis pour une requête en arbre'))
      } else {
        p.binds.forEach((ptr, bi) => {
          try {
            resolvePointer(e.tree, ptr)
          } catch (x) {
            if (!(x instanceof PointerError)) throw x
            errs.push(new PredefinedError(`${pp}/binds/${bi}`, `pointeur absent de l'arbre : ${ptr}`))
          }
        })
      }
      if (p.default !== undefined && p.default !== null) {
        try {
          coerce(p, p.default, vocab, pp + '/default')
        } catch (x) {
          if (!(x instanceof PredefinedError)) throw x
          errs.push(x)
        }
      }
    })
    if (Object.prototype.hasOwnProperty.call(e, 'tree') && !errs.length) {
      try {
        if ((e.parameters ?? []).every((p) => p.default !== undefined && p.default !== null)) bind(e, null, vocab, qp)
      } catch (x) {
        if (!(x instanceof PredefinedError)) throw x
        errs.push(x)
      }
    }
  })
  return errs
}

