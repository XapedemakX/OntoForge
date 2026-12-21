/**
 * Repli des textes, racinisation, distance d'édition, motifs insensibles aux accents.
 * Références Python : backend/ontoforge/core/names.py::to_ascii, backend/ontoforge/queries/search.py (fold, stem, osa,
 * tolerance, accent_regex, any_of, _split_words, _key), backend/ontoforge/core/iris.py::local_name.
 */
import { CONSTANTS } from './generated/constants.js'
import { cps, cpLen, isAlnum, isAlpha, isDecimal, isSpace, isUpper, isWordLetter } from './py.js'

export const XSD = 'http://www.w3.org/2001/XMLSchema#'
export const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#'
export const RDFS = 'http://www.w3.org/2000/01/rdf-schema#'
export const OWL = 'http://www.w3.org/2002/07/owl#'
export const SKOS = 'http://www.w3.org/2004/02/skos/core#'

/** Nom local d'une IRI : après le dernier « # », sinon « / », sinon « : » (premier séparateur dont la fin n'est pas vide). */
export function localName(iri: string): string {
  for (const sep of ['#', '/', ':']) {
    const at = iri.lastIndexOf(sep)
    if (at >= 0) {
      const tail = iri.slice(at + sep.length)
      if (tail) return tail
    }
  }
  return iri
}

/** Union fr + en d'une liste de mots des constantes partagées (`words` de constants.py). */
function words(lists: Readonly<Record<string, readonly string[]>>): Set<string> {
  const out = new Set<string>()
  for (const ws of Object.values(lists)) for (const w of ws) out.add(w)
  return out
}

/** Mots vides fr / en (qgi/contracts/constants.json). */
export const STOP: ReadonlySet<string> = words(CONSTANTS.stop_words)
export const NEG: ReadonlySet<string> = words(CONSTANTS.negation)
export const AND_AS_OR: ReadonlySet<string> = words(CONSTANTS.conjunction_read_as_or)
export const TYPO = CONSTANTS.typo
export const ANALYSIS = CONSTANTS.analysis
export const LOGIC_BOUNDS = CONSTANTS.logic_bounds

// --------------------------------------------------------------------------------------------- translittération

const SPECIAL: Record<string, string> = {
  'œ': 'oe', 'Œ': 'Oe', 'æ': 'ae', 'Æ': 'Ae', 'ß': 'ss', 'ẞ': 'Ss', 'ø': 'o', 'Ø': 'O',
  'đ': 'd', 'Đ': 'D', 'ð': 'd', 'Ð': 'D', 'þ': 'th', 'Þ': 'Th', 'ł': 'l', 'Ł': 'L',
  'ı': 'i', 'ħ': 'h', 'Ħ': 'H', 'ŋ': 'ng', 'Ŋ': 'Ng', 'ĸ': 'q', 'ſ': 's', 'ŀ': 'l', 'Ŀ': 'L',
  '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '’': "'", '‘': "'",
}
const ASCII_ONLY = /^[\x00-\x7f]*$/
const NON_ASCII = /[^\x00-\x7f]/g

/** Translittération ASCII : ligatures et lettres spéciales, puis NFKD, puis tout caractère non ASCII retiré. */
export function toAscii(text: string): string {
  if (!text) return ''
  if (ASCII_ONLY.test(text)) return text
  const a = cps(text)
  let s = ''
  for (let i = 0; i < a.length; i++) {
    let rep = SPECIAL[a[i]]
    if (rep === undefined) {
      s += a[i]
      continue
    }
    const nxt = i + 1 < a.length ? a[i + 1] : ''
    if (rep.length > 1 && isUpper(rep[0]) && isUpper(nxt)) rep = rep.toUpperCase()
    s += rep
  }
  return s.normalize('NFKD').replace(NON_ASCII, '')
}

/** Clé de comparaison : translittération ASCII, minuscules. */
export function fold(s: string): string {
  return toAscii(s).toLowerCase()
}

// --------------------------------------------------------------------------------------------- racinisation

const PARTICIPLES = new Set(`made built produced manufactured created fabricated constructed
fabrique fabriquee fabriques fabriquees produit produite produits produites construit construite construits construites
cree creee crees creees concu concue concus concues realise realisee realises realisees`.split(/\s+/))

/** Racinisation minimale, sans lexique de domaine (participes courants unifiés, pluriel retiré). */
export function stem(word: string): string {
  let w = fold(word)
  if (PARTICIPLES.has(w)) return 'made'
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3)
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y'
  else if (w.length > 4 && w.endsWith('ed') && !w.endsWith('eed')) w = w.slice(0, -2)
  if (w.length > 3 && (w.endsWith('s') || w.endsWith('x'))) w = w.slice(0, -1)
  return PARTICIPLES.has(w) ? 'made' : w
}

const CAMEL_DIGIT = /([a-z0-9])([A-Z])/g
const CAMEL = /([a-z])([A-Z])/g

/** `re.findall(r"[^\W\d_]+|\d+", …)` après séparation des mots collés (« brandName » → « brand Name »). */
export function splitWords(text: string): string[] {
  const s = cps(text.replace(CAMEL_DIGIT, '$1 $2'))
  const out: string[] = []
  let i = 0
  while (i < s.length) {
    if (isWordLetter(s[i])) {
      let j = i + 1
      while (j < s.length && isWordLetter(s[j])) j++
      out.push(s.slice(i, j).join(''))
      i = j
    } else if (isDecimal(s[i])) {
      let j = i + 1
      while (j < s.length && isDecimal(s[j])) j++
      out.push(s.slice(i, j).join(''))
      i = j
    } else i++
  }
  return out
}

/** Clé d'index d'un terme : mots racinisés, mots vides retirés. */
export function termKey(term: string): string[] {
  return splitWords(term).filter((w) => !STOP.has(fold(w))).map(stem)
}

/** `re.split(r"[^a-z0-9]+", s)` sans les morceaux vides. */
export function asciiWords(s: string): string[] {
  return s.split(/[^a-z0-9]+/).filter(Boolean)
}

/** Libellé découpé aux majuscules collées (`re.sub(r"([a-z])([A-Z])", r"\1 \2", lab)`). */
export function splitCamel(s: string): string {
  return s.replace(CAMEL, '$1 $2')
}

// --------------------------------------------------------------------------------------------- distance d'édition

/** Distance d'édition avec transposition de deux lettres voisines (OSA), arrêt dès que `cap` est dépassé. Une seule fonction
 * pour toute la bibliothèque ; le plafond est toujours passé explicitement (constants.json : `typo.edit_distance_cap` = 3
 * pour classer des homonymes, `tolerance(mot)` ≤ 2 pour la tolérance aux fautes). */
export function osa(a: string, b: string, cap: number): number {
  const x = cps(a)
  const y = cps(b)
  if (Math.abs(x.length - y.length) > cap) return cap + 1
  let prev2: number[] = []
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= y.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) v = Math.min(v, prev2[j - 2] + 1)
      cur[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > cap) return cap + 1
    prev2 = prev
    prev = cur
  }
  return prev[y.length]
}

/** Fautes admises selon la longueur du mot (`typo.max_typos_by_length`). */
export function tolerance(word: string): number {
  const n = cpLen(word)
  const rules = TYPO.max_typos_by_length
  for (let i = rules.length - 1; i >= 0; i--) if (n >= rules[i].min_length) return rules[i].max_typos
  return 0
}

// --------------------------------------------------------------------------------------------- motifs insensibles aux accents

const ACC: Record<string, string> = { a: 'aàâäáã', e: 'eéèêë', i: 'iîïíì', o: 'oôöóòõ', u: 'uùûüú', c: 'cç', n: 'nñ', y: 'yÿý' }
const COMB = '[̀-ͯ]*'
const LIG: Record<string, string> = { oe: 'œ', ae: 'æ', ss: 'ß' }
const SP = '\\s+'

function cls(ch: string): string {
  if (ACC[ch] !== undefined) return '[' + ACC[ch] + ']' + COMB
  return ch + (isAlpha(ch) ? COMB : '')
}

/**
 * Motif XPath (drapeau « i ») insensible aux accents et à la casse. Seules les lettres et chiffres ASCII (après translittération)
 * et les lettres non latines passent ; tout autre caractère devient « . » : aucun métacaractère de l'utilisateur ne passe.
 * Vide si rien de cherchable.
 */
export function accentRegex(text: string): string {
  const units: string[] = []
  for (const ch of cps(text.normalize('NFC'))) {
    const a = fold(ch)
    if (a) {
      for (const c of a) units.push(isAlnum(c) ? c : isSpace(c) ? ' ' : '.')
    } else if (isAlpha(ch)) units.push('\x00' + ch)
    else if (isSpace(ch)) units.push(' ')
    else units.push('.')
  }
  const out: string[] = []
  let k = 0
  while (k < units.length) {
    const u = units[k]
    const pair = u + (k + 1 < units.length ? units[k + 1] : '')
    if (LIG[pair] !== undefined) {
      out.push('(' + LIG[pair] + '|' + cls(units[k]) + cls(units[k + 1]) + ')')
      k += 2
      continue
    }
    if (u.startsWith('\x00')) out.push(u.slice(1))
    else if (u === ' ') {
      if (out.length && out[out.length - 1] !== SEP_SPACE) out.push(SEP_SPACE)
    } else if (u === '.') out.push(SEP_ANY)
    else out.push(cls(u))
    k++
  }
  while (out.length && (out[out.length - 1] === SEP_SPACE || out[out.length - 1] === SEP_ANY)) out.pop()
  while (out.length && (out[0] === SEP_SPACE || out[0] === SEP_ANY)) out.shift()
  if (!out.length) return ''
  const foreign = Array.from(new Set(units.filter((u) => u.startsWith('\x00')).map((u) => u.slice(1)))).join('')
  return mergeSeparators(out, foreign)
}

// L89 (SEC-L87-01) : marqueurs internes des séparateurs (jamais émis tels quels)
const SEP_SPACE = '\x01'
const SEP_ANY = '\x02'
const NOT_WORD = '0-9A-Za-z\u00c0-\u024f\u0300-\u036f'

/** Une suite de séparateurs devient UN SEUL élément (`search._merge_separators`, D-L89-01) : que des espaces `\s+`, que des « . » répétés,
 *  sinon une classe de non-lettres `{n,}` qui ne recouvre jamais l'élément suivant (jamais `\s+.\s+`). */
function mergeSeparators(out: string[], foreign: string): string {
  let res = ''
  let i = 0
  while (i < out.length) {
    if (out[i] !== SEP_SPACE && out[i] !== SEP_ANY) { res += out[i]; i++; continue }
    let j = i
    while (j < out.length && (out[j] === SEP_SPACE || out[j] === SEP_ANY)) j++
    const run = out.slice(i, j)
    if (run.every((x) => x === SEP_SPACE)) res += SP
    else if (run.every((x) => x === SEP_ANY)) res += '.'.repeat(run.length)
    else res += '[^' + NOT_WORD + foreign + ']{' + run.length + ',}'
    i = j
  }
  return res
}

/** Motif « l'une des valeurs » : alternance de motifs `accentRegex` dédoublonnés. */
export function anyOf(texts: readonly string[]): string {
  const pats = Array.from(new Set(texts.map(accentRegex).filter(Boolean)))
  return pats.length === 1 ? pats[0] : '(' + pats.join('|') + ')'
}
