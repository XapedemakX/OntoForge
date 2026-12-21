/**
 * Contrôles lexicaux d'une requête SPARQL avant tout appel réseau : forme (lecture seule) et plafond du LIMIT de niveau supérieur.
 * Références Python : backend/ontoforge/queries/endpoint.py (query_form, force_limit, _top_level). La référence analyse la requête
 * avec rdflib ; le cœur n'embarque pas d'analyseur SPARQL : il lit les jetons hors chaînes, IRI et commentaires, refuse tout mot
 * clé de mise à jour où qu'il soit (même après un SELECT : « SELECT … ; DROP ALL ») et n'accepte que SELECT, ASK, CONSTRUCT ou
 * DESCRIBE après le prologue (BASE, PREFIX). Le serveur de l'hôte revalide (défense en profondeur).
 *
 * SEC-L83-03 (L84) : refuse aussi `SERVICE` (et `SERVICE SILENT`), `FROM` et `FROM NAMED` (le texte part tel quel vers un endpoint
 * direct : une requête fédérée ou un jeu de données désigné par IRI ferait appeler une URL arbitraire par le serveur de l'endpoint),
 * et les échappements `\u` / `\U` hors chaîne (SPARQL 1.1 §19.2 : ils sont décodés avant l'analyse, « \u0049NSERT » vaut INSERT) ;
 * dans une chaîne, seuls ceux qui produiraient un délimiteur (guillemet, chevron, accolade, barre oblique inverse, fin de ligne)
 * sont refusés. Le backend d'OntoForge refuse `SERVICE` de la même façon (403, `localstore/runner.py::guard`) ; il accepte `FROM`
 * sur son triplestore local, qui n'a pas d'accès réseau : écart voulu, le cœur ne sait pas où part la requête.
 */
import { QgiError } from './errors.js'

export type QueryForm = 'SELECT' | 'ASK' | 'CONSTRUCT' | 'DESCRIBE'
const FORMS = new Set(['SELECT', 'ASK', 'CONSTRUCT', 'DESCRIBE'])
/** Mots clés de SPARQL 1.1 Update (§3) ; « WITH » n'existe qu'en mise à jour. */
const UPDATE = new Set(['INSERT', 'DELETE', 'LOAD', 'CLEAR', 'CREATE', 'DROP', 'COPY', 'MOVE', 'ADD', 'WITH'])
export const MAX_QUERY_CHARS = 100_000

interface Scan { words: { w: string; at: number; depth: number }[]; mask: string; badEscape: boolean }
/** Caractères qu'un échappement `\u` d'une chaîne ne doit jamais produire (sortie de la chaîne ou d'une IRI, fin de ligne). */
const DELIMITERS = new Set(['"', "'", '<', '>', '{', '}', '\\', '\n', '\r'])
const isEscape = (q: string, i: number): boolean => q[i] === '\\' && (q[i + 1] === 'u' || q[i + 1] === 'U')
/** Caractère produit par l'échappement `\u` (4 chiffres) ou `\U` (8) qui commence en `i`, ou null s'il est mal formé. */
function escaped(q: string, i: number): string | null {
  const len = q[i + 1] === 'u' ? 4 : 8
  const hex = q.slice(i + 2, i + 2 + len)
  if (hex.length !== len || !/^[0-9A-Fa-f]+$/.test(hex)) return null
  const cp = parseInt(hex, 16)
  return cp <= 0x10ffff ? String.fromCodePoint(cp) : null
}

/** Parcours lexical : mots nus (hors variables, noms préfixés, chaînes, IRI, commentaires) avec leur profondeur d'accolades, et
 * copie de la requête où tout ce qui n'est pas au niveau 0 est blanchi. */
function scan(q: string): Scan {
  const words: Scan['words'] = []
  const mask: string[] = new Array(q.length).fill(' ')
  let badEscape = false
  let depth = 0
  let i = 0
  const n = q.length
  while (i < n) {
    const c = q[i]
    if (c === '#') {
      // un \u000A dans un commentaire, décodé avant l'analyse, terminerait le commentaire : refusé comme hors chaîne
      while (i < n && q[i] !== '\n' && q[i] !== '\r') { if (isEscape(q, i)) badEscape = true; i++ }
      continue
    }
    if (c === '"' || c === "'") {
      const long = q.startsWith(c.repeat(3), i)
      const quote = long ? c.repeat(3) : c
      let j = i + quote.length
      while (j < n && !q.startsWith(quote, j)) {
        if (!long && (q[j] === '\n' || q[j] === '\r')) break
        if (isEscape(q, j)) {
          const ch = escaped(q, j)
          if (ch === null || DELIMITERS.has(ch)) badEscape = true
        }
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
    if (isEscape(q, i)) badEscape = true // hors chaîne (une IRI qui contient « \ » n'est pas lue comme IRI : même refus)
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
      // SEC-L84-01 : pas de « . » dans un mot nu (« true.SERVICE » est « true », « . », « SERVICE ») ; le point d'un nom préfixé
      // (« ex:a.b ») est lu après « : » et un mot qui suit un point est de toute façon examiné (faux positif accepté).
      while (j < n && /[A-Za-z0-9_\-·À-￿]/.test(q[j])) j++
      const prev = i > 0 ? q[i - 1] : ''
      const isPname = q[j] === ':' || prev === ':' || /[A-Za-z0-9_\-]/.test(prev)
      if (!isPname) words.push({ w: q.slice(i, j).toUpperCase(), at: i, depth })
      for (let k = i; k < j; k++) if (depth === 0) mask[k] = q[k]
      i = j
      continue
    }
    i++
  }
  return { words, mask: mask.join(''), badEscape }
}

/** Forme de la requête ; lève QgiError `read-only` pour une mise à jour, `invalid-query` pour un texte qui n'est pas une requête. */
export function queryForm(sparql: string): QueryForm {
  if (typeof sparql !== 'string' || !sparql.trim()) throw new QgiError('invalid-query', 'Requête vide.')
  if (sparql.length > MAX_QUERY_CHARS) throw new QgiError('too-large', `Requête de plus de ${MAX_QUERY_CHARS} caractères.`)
  const { words, badEscape } = scan(sparql)
  if (badEscape) {
    throw new QgiError('invalid-query', 'Requête refusée : échappement \\u ou \\U hors chaîne, ou produisant un délimiteur dans une chaîne.')
  }
  if (words.some((x) => UPDATE.has(x.w))) {
    throw new QgiError('read-only', 'Requête refusée : seules les requêtes en lecture (SELECT, ASK, CONSTRUCT, DESCRIBE) sont autorisées.')
  }
  if (words.some((x) => x.w === 'SERVICE')) {
    throw new QgiError('read-only', "Requête refusée : SERVICE (requête fédérée) n'est pas autorisé.")
  }
  if (words.some((x) => x.w === 'FROM')) {
    throw new QgiError('read-only', 'Requête refusée : FROM et FROM NAMED (jeu de données désigné par IRI) ne sont pas autorisés.')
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
