/**
 * Compatibilité avec la référence Python (backend/ontoforge/queries) : les sorties du cœur doivent être identiques au caractère
 * près. Python indexe les chaînes en points de code, trie par point de code, et ses classes `\w`, `\d`, `\s` et `str.isspace`
 * sont Unicode ; JavaScript indexe en unités UTF-16 et ses classes sont ASCII. Ce module isole ces différences.
 *
 * Aucune expression régulière n'est construite à partir d'une entrée : seules des expressions littérales, fixes, sont utilisées.
 */

/** Points de code d'une chaîne (chaque élément est un caractère Unicode complet, paire de substitution comprise). */
export function cps(s: string): string[] {
  return Array.from(s)
}

/** Longueur en points de code (`len` de Python). */
export function cpLen(s: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) i++
    }
    n++
  }
  return n
}

/** `s[start:end]` de Python (points de code, bornes positives). */
export function cpSlice(s: string, start: number, end?: number): string {
  if (start === 0 && end === undefined) return s
  return cps(s).slice(start, end).join('')
}

/** Comparaison par point de code (`sorted` de Python sur des chaînes). */
export function cmpStr(a: string, b: string): number {
  if (a === b) return 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    let x = a.charCodeAt(i)
    let y = b.charCodeAt(i)
    if (x !== y) {
      // les unités de substitution (D800-DFFF) représentent des points de code > FFFF : elles passent après E000-FFFF
      if (x >= 0xd800 && y >= 0xd800) {
        x = x >= 0xe000 ? x - 0x800 : x + 0x2000
        y = y >= 0xe000 ? y - 0x800 : y + 0x2000
      }
      return x < y ? -1 : 1
    }
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0
}

/** Comparaison de tuples à la Python (nombres, booléens, chaînes). */
export function cmpTuple(a: readonly (number | string | boolean)[], b: readonly (number | string | boolean)[]): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    const x = a[i]
    const y = b[i]
    if (typeof x === 'string' && typeof y === 'string') {
      const c = cmpStr(x, y)
      if (c) return c
    } else {
      const nx = Number(x)
      const ny = Number(y)
      if (nx !== ny) return nx < ny ? -1 : 1
    }
  }
  return a.length - b.length
}

/** Tri stable avec clé (`sorted(xs, key=…)` de Python). */
export function sortedBy<T>(xs: readonly T[], key: (x: T) => (number | string | boolean)[]): T[] {
  const keyed = xs.map((x, i) => ({ x, k: key(x), i }))
  keyed.sort((p, q) => cmpTuple(p.k, q.k) || p.i - q.i)
  return keyed.map((p) => p.x)
}

/** Chaînes triées par point de code. */
export function sortedStr(xs: Iterable<string>): string[] {
  return Array.from(xs).sort(cmpStr)
}

// --------------------------------------------------------------------------------------------- classes de caractères

const RE_L = /^\p{L}$/u
const RE_ND = /^\p{Nd}$/u
const RE_N = /^\p{N}$/u
const RE_UPPER = /^\p{Uppercase}$/u

/** `str.isalpha` d'un caractère (catégories L*). */
export function isAlpha(ch: string): boolean {
  return ch.length > 0 && RE_L.test(ch)
}

/** `\d` de `re` / `str.isdecimal` d'un caractère (catégorie Nd). */
export function isDecimal(ch: string): boolean {
  return ch.length > 0 && RE_ND.test(ch)
}

/** `\w` de `re` (Unicode) : `str.isalnum` ou « _ ». */
export function isWordChar(ch: string): boolean {
  return ch === '_' || (ch.length > 0 && (RE_L.test(ch) || RE_N.test(ch)))
}

/** `str.isalnum` d'un caractère. */
export function isAlnum(ch: string): boolean {
  return ch.length > 0 && (RE_L.test(ch) || RE_N.test(ch))
}

/** Lettre au sens de `[^\W\d_]` de `re` : caractère de mot, ni chiffre décimal, ni « _ ». */
export function isWordLetter(ch: string): boolean {
  return ch !== '_' && isWordChar(ch) && !isDecimal(ch)
}

const PY_SPACE = new Set([
  '\t', '\n', '\x0b', '\x0c', '\r', '\x1c', '\x1d', '\x1e', '\x1f', ' ', '\x85', '\xa0', ' ',
  ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ',
  ' ', ' ', ' ', ' ', '　',
])

/** `str.isspace` d'un caractère (et `\s` de `re`). */
export function isSpace(ch: string): boolean {
  return PY_SPACE.has(ch)
}

/** `str.isupper` d'un caractère. */
export function isUpper(ch: string): boolean {
  return ch.length > 0 && RE_UPPER.test(ch)
}

/** `str.strip()` de Python (espaces Unicode au sens de `isspace`). */
export function pyStrip(s: string): string {
  const a = cps(s)
  let i = 0
  let j = a.length
  while (i < j && isSpace(a[i])) i++
  while (j > i && isSpace(a[j - 1])) j--
  return i === 0 && j === a.length ? s : a.slice(i, j).join('')
}

/** `str.rstrip()` de Python. */
export function pyRstrip(s: string): string {
  const a = cps(s)
  let j = a.length
  while (j > 0 && isSpace(a[j - 1])) j--
  return j === a.length ? s : a.slice(0, j).join('')
}

/** Valeur d'un chiffre décimal Unicode (les caractères Nd sont codés par suites contiguës de 0 à 9). */
export function digitValue(ch: string): number {
  const cp = ch.codePointAt(0) as number
  let start = cp
  while (start > 0 && RE_ND.test(String.fromCodePoint(start - 1))) start--
  return (cp - start) % 10
}

/** Chiffres décimaux Unicode ramenés en ASCII (int() et float() de Python les acceptent). */
export function asciiDigits(s: string): string {
  if (/^[\x00-\x7f]*$/.test(s)) return s
  let out = ''
  for (const ch of s) out += isDecimal(ch) && ch > '\x7f' ? String(digitValue(ch)) : ch
  return out
}

// --------------------------------------------------------------------------------------------- nombres

const PY_INT = /^[+-]?[0-9](?:_?[0-9])*$/
const PY_FLOAT = /^[+-]?(?:(?:[0-9](?:_?[0-9])*)(?:\.(?:[0-9](?:_?[0-9])*)?)?|\.[0-9](?:_?[0-9])*)(?:[eE][+-]?[0-9](?:_?[0-9])*)?$/
const PY_SPECIAL = /^[+-]?(?:inf|infinity|nan)$/i

/** `int(s)` de Python : entier exact, ou null si `s` n'est pas un entier lisible. */
export function pyInt(s: string): bigint | null {
  const t = asciiDigits(pyStrip(s))
  if (!PY_INT.test(t)) return null
  return BigInt(t.replace(/_/g, ''))
}

/** `float(s)` de Python : nombre (fini ou non), ou null si illisible. */
export function pyFloat(s: string): number | null {
  const t = asciiDigits(pyStrip(s))
  if (PY_SPECIAL.test(t)) return t.toLowerCase().includes('nan') ? NaN : t.startsWith('-') ? -Infinity : Infinity
  if (!PY_FLOAT.test(t)) return null
  return Number(t.replace(/_/g, ''))
}

/** `repr(float)` de Python (plus courte écriture exacte ; notation scientifique si l'exposant est < -4 ou >= 16). */
export function reprFloat(x: number): string {
  if (Number.isNaN(x)) return 'nan'
  if (x === Infinity) return 'inf'
  if (x === -Infinity) return '-inf'
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0'
  const sign = x < 0 ? '-' : ''
  const [mant, expS] = Math.abs(x).toExponential().split('e')
  const digits = mant.replace('.', '')
  const e = Number(expS)
  if (e < -4 || e >= 16) {
    const m = digits.length > 1 ? digits[0] + '.' + digits.slice(1) : digits
    const ee = Math.abs(e)
    return `${sign}${m}e${e < 0 ? '-' : '+'}${ee < 10 ? '0' + ee : ee}`
  }
  if (e < 0) return `${sign}0.${'0'.repeat(-e - 1)}${digits}`
  const intPart = digits.length > e + 1 ? digits.slice(0, e + 1) : digits + '0'.repeat(e + 1 - digits.length)
  const frac = digits.length > e + 1 ? digits.slice(e + 1) : '0'
  return `${sign}${intPart}.${frac}`
}

/** Un nombre JSON est un `int` Python s'il est entier et exactement représentable ; sinon un `float`. Limite connue : « 1.0 »
 * en JSON est un float pour Python et un entier ici (JSON.parse ne distingue pas). */
export function isPyInt(x: unknown): x is number | bigint {
  return typeof x === 'bigint' || (typeof x === 'number' && Number.isSafeInteger(x))
}

/** `repr` d'un nombre (int ou float) de Python. */
export function reprNumber(x: number | bigint): string {
  if (typeof x === 'bigint') return x.toString()
  return isPyInt(x) ? String(x) : reprFloat(x)
}

// --------------------------------------------------------------------------------------------- str() et repr()

/** `repr(str)` de Python (guillemets simples sauf si la chaîne en contient et pas de doubles). */
export function reprStr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'"
  let out = q
  for (const ch of s) {
    const c = ch.codePointAt(0) as number
    if (ch === q || ch === '\\') out += '\\' + ch
    else if (ch === '\n') out += '\\n'
    else if (ch === '\r') out += '\\r'
    else if (ch === '\t') out += '\\t'
    else if (c < 0x20 || c === 0x7f) out += '\\x' + c.toString(16).padStart(2, '0')
    else if (c >= 0x80 && c < 0xa0) out += '\\x' + c.toString(16).padStart(2, '0')
    else out += ch
  }
  return out + q
}

/** `repr` d'une valeur JSON (pour les messages d'erreur). */
export function pyRepr(v: unknown): string {
  if (typeof v === 'string') return reprStr(v)
  if (Array.isArray(v)) return '[' + v.map(pyRepr).join(', ') + ']'
  if (v !== null && typeof v === 'object') {
    return '{' + Object.entries(v as Record<string, unknown>).map(([k, x]) => `${reprStr(k)}: ${pyRepr(x)}`).join(', ') + '}'
  }
  return pyStr(v)
}

/** `str()` de Python sur une valeur JSON. */
export function pyStr(v: unknown): string {
  if (typeof v === 'string') return v
  if (v === null || v === undefined) return 'None'
  if (v === true) return 'True'
  if (v === false) return 'False'
  if (typeof v === 'number' || typeof v === 'bigint') return reprNumber(v)
  return pyRepr(v)
}

/** Égalité de valeurs JSON à la Python (`==`) : 1 == 1.0 ; listes et objets comparés en profondeur. */
export function pyEq(a: unknown, b: unknown): boolean {
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    // True == 1 en Python ; les appelants qui doivent l'exclure le font eux-mêmes
    const na = typeof a === 'boolean' ? Number(a) : a
    const nb = typeof b === 'boolean' ? Number(b) : b
    return na === nb
  }
  if (typeof a === 'number' || typeof a === 'bigint') {
    return (typeof b === 'number' || typeof b === 'bigint') && Number(a) === Number(b)
  }
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => pyEq(x, b[i]))
  if (a !== null && typeof a === 'object') {
    if (b === null || typeof b !== 'object' || Array.isArray(b)) return false
    const ka = Object.keys(a)
    const kb = Object.keys(b as object)
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k)
      && pyEq((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  }
  return a === b
}

/** `dict.fromkeys(xs)` : dédoublonnage dans l'ordre. */
export function unique<T>(xs: Iterable<T>): T[] {
  return Array.from(new Set(xs))
}
