/**
 * Contrôles lexicaux d'une requête SPARQL avant tout appel réseau : forme (lecture seule) et plafond du LIMIT de niveau supérieur.
 * Références Python : backend/ontoforge/queries/endpoint.py (query_form, force_limit, _top_level). La référence analyse la requête
 * avec rdflib ; le cœur n'embarque pas d'analyseur SPARQL : il lit les jetons hors chaînes, IRI et commentaires, refuse tout mot
 * clé de mise à jour où qu'il soit (même après un SELECT : « SELECT … ; DROP ALL ») et n'accepte que SELECT, ASK, CONSTRUCT ou
 * DESCRIBE après le prologue (BASE, PREFIX). Le serveur de l'hôte revalide (défense en profondeur).
 */
import { QgiError } from './errors.js'

export type QueryForm = 'SELECT' | 'ASK' | 'CONSTRUCT' | 'DESCRIBE'
const FORMS = new Set(['SELECT', 'ASK', 'CONSTRUCT', 'DESCRIBE'])
/** Mots clés de SPARQL 1.1 Update (§3) ; « WITH » n'existe qu'en mise à jour. */
const UPDATE = new Set(['INSERT', 'DELETE', 'LOAD', 'CLEAR', 'CREATE', 'DROP', 'COPY', 'MOVE', 'ADD', 'WITH'])
export const MAX_QUERY_CHARS = 100_000

interface Scan { words: { w: string; at: number; depth: number }[]; mask: string }

/** Parcours lexical : mots nus (hors variables, noms préfixés, chaînes, IRI, commentaires) avec leur profondeur d'accolades, et
 * copie de la requête où tout ce qui n'est pas au niveau 0 est blanchi. */
function scan(q: string): Scan {
  const words: Scan['words'] = []
  const mask: string[] = new Array(q.length).fill(' ')
  let depth = 0
  let i = 0
  const n = q.length
  while (i < n) {
    const c = q[i]
    if (c === '#') {
      while (i < n && q[i] !== '\n' && q[i] !== '\r') i++
      continue
    }
    if (c === '"' || c === "'") {
      const long = q.startsWith(c.repeat(3), i)
      const quote = long ? c.repeat(3) : c
      let j = i + quote.length
      while (j < n && !q.startsWith(quote, j)) {
        if (!long && (q[j] === '\n' || q[j] === '\r')) break
        j += q[j] === '\\' ? 2 : 1
      }
      i = Math.min(n, j + quote.length)
      continue
    }
    if (c === '<') {
      // IRI : pas d'espace ni de caractère interdit avant « > » ; sinon opérateur de comparaison
      let j = i + 1
      while (j < n && !/[\s<>"{}|^`\\]/.test(q[j])) j++
      if (j < n && q[j] === '>') {
        i = j + 1
        continue
      }
    }
    if (c === '{') depth++
    if (c === '}') depth = Math.max(0, depth - 1)
    if (depth === 0 && c !== '{' && c !== '}') mask[i] = c
    if ((c === '?' || c === '$') && i + 1 < n && /[A-Za-z0-9_·À-￿]/.test(q[i + 1])) {
      let j = i + 1
      while (j < n && /[A-Za-z0-9_·À-￿]/.test(q[j])) j++
      for (let k = i; k < j; k++) if (depth === 0) mask[k] = q[k]
      i = j
      continue
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1
      while (j < n && /[A-Za-z0-9_.\-·À-￿]/.test(q[j])) j++
      while (j > i + 1 && q[j - 1] === '.') j--
      const prev = i > 0 ? q[i - 1] : ''
      const isPname = q[j] === ':' || prev === ':' || /[A-Za-z0-9_\-]/.test(prev)
      if (!isPname) words.push({ w: q.slice(i, j).toUpperCase(), at: i, depth })
      for (let k = i; k < j; k++) if (depth === 0) mask[k] = q[k]
      i = j
      continue
    }
    i++
  }
  return { words, mask: mask.join('') }
}

/** Forme de la requête ; lève QgiError `read-only` pour une mise à jour, `invalid-query` pour un texte qui n'est pas une requête. */
export function queryForm(sparql: string): QueryForm {
  if (typeof sparql !== 'string' || !sparql.trim()) throw new QgiError('invalid-query', 'Requête vide.')
  if (sparql.length > MAX_QUERY_CHARS) throw new QgiError('too-large', `Requête de plus de ${MAX_QUERY_CHARS} caractères.`)
  const { words } = scan(sparql)
  if (words.some((x) => UPDATE.has(x.w))) {
    throw new QgiError('read-only', 'Requête refusée : seules les requêtes en lecture (SELECT, ASK, CONSTRUCT, DESCRIBE) sont autorisées.')
  }
  const first = words.find((x) => x.w !== 'PREFIX' && x.w !== 'BASE')
  if (!first || !FORMS.has(first.w)) throw new QgiError('invalid-query', 'Requête SPARQL non reconnue (SELECT, ASK, CONSTRUCT ou DESCRIBE attendu).')
  return first.w as QueryForm
}

/** Plafonne le LIMIT de niveau supérieur à `n` (l'ajoute s'il manque) ; renvoie la requête et le LIMIT d'origine. */
export function forceLimit(sparql: string, n: number): [string, number | null] {
  const { mask } = scan(sparql)
  const re = /\bLIMIT\s+(\d+)/gi
  let m: RegExpExecArray | null
  let last: RegExpExecArray | null = null
  while ((m = re.exec(mask)) !== null) last = m
  if (last) {
    const user = Number(last[1])
    if (user <= n) return [sparql, user]
    const at = last.index + last[0].length - last[1].length
    return [sparql.slice(0, at) + String(n) + sparql.slice(at + last[1].length), user]
  }
  return [sparql.replace(/\s+$/, '').replace(/;+$/, '') + `\nLIMIT ${n}\n`, null]
}
