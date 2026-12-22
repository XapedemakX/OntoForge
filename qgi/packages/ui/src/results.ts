/**
 * Texte des cellules du tableau de résultats. Tout est rendu comme TEXTE (jamais de HTML, jamais de lien : une IRI de résultat
 * peut valoir `javascript:…`). Les caractères de contrôle sont remplacés, la longueur est bornée.
 */
import { toSparql, type ColumnInfo, type Term, type Vocabulary } from '@qgi/core'

export const MAX_CELL = 1000
// SEC-L83-05 : aussi les marques invisibles et directionnelles (LRM, RLM, ALM, ZWSP, séparateurs de ligne et de paragraphe Unicode,
// BOM, joints et opérateurs invisibles). ZWJ et ZWNJ (U+200C, U+200D) restent : ils servent à l'écriture (emoji composés, persan).
// SEC-L84-02 : aussi les caractères de remplissage ou invisibles (U+00AD, U+034F, U+115F-1160, U+17B4-17B5, U+180B-180F, U+2065,
// U+206A-206F, U+2800, U+3164, U+FE00-FE0F, U+FFA0, U+FFF0-FFFB) et les étiquettes Unicode (U+E0000-E0FFF : « ASCII smuggling »).
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb\u{e0000}-\u{e0fff}]/gu
const LOCAL = /^[A-Za-z_][A-Za-z0-9_.-]*$/

/** Texte sûr à afficher : contrôles, marques invisibles et bidirectionnelles remplacés, `max` caractères au plus. */
export function safeText(s: string, max = MAX_CELL): string {
  const t = s.replace(CONTROL, '\uFFFD')
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

/** IRI abrégée par l'espace de noms le plus long qui la préfixe (« am:brand_renault ») ; sinon l'IRI entière entre chevrons. */
export function compactIri(iri: string, prefixes: ReadonlyMap<string, string>): string {
  let best: [string, string] | null = null
  for (const [p, ns] of prefixes) {
    if (ns && iri.startsWith(ns) && LOCAL.test(iri.slice(ns.length)) && (!best || ns.length > best[1].length)) best = [p, ns]
  }
  return best ? `${best[0]}:${iri.slice(best[1].length)}` : `<${iri}>`
}

export interface CellView { text: string; title: string | null; kind: 'uri' | 'literal' | 'bnode' | 'empty' }

/** Texte d'une cellule : IRI abrégée (avec le libellé du vocabulaire s'il est connu), littéral (et sa langue), nœud anonyme. */
export function cellView(t: Term | undefined, prefixes: ReadonlyMap<string, string>, label?: (iri: string) => string | null): CellView {
  if (!t) return { text: '', title: null, kind: 'empty' }
  if (t.type === 'uri') {
    const short = compactIri(t.value, prefixes)
    const l = label ? label(t.value) : null
    return { text: safeText(l ? `${l} (${short})` : short), title: safeText(t.value), kind: 'uri' }
  }
  if (t.type === 'bnode') return { text: safeText('_:' + t.value), title: null, kind: 'bnode' }
  const lang = t['xml:lang']
  return { text: safeText(lang ? `${t.value} @${lang}` : t.value), title: t.datatype ? safeText(compactIri(t.datatype, prefixes)) : null, kind: 'literal' }
}

/** Texte tabulé d'un résultat (copie dans le presse-papiers), valeurs brutes nettoyées ; une valeur qui commence par = + - @
 * est préfixée d'une apostrophe (pas de formule exécutée à son collage dans un tableur, CWE-1236). */
export function toTsv(columns: string[], rows: Record<string, Term>[], titles?: ReadonlyMap<string, string>): string {
  const cell = (s: string) => { const v = safeText(s, MAX_CELL).replace(/[\t\r\n]/g, ' '); return /^[=+\-@]/.test(v) ? "'" + v : v }
  return [columns.map((c) => cell(titles?.get(c) ?? c)).join('\t'), ...rows.map((r) => columns.map((c) => cell(r[c]?.value ?? '')).join('\t'))].join('\n')
}

export interface ColumnTitles { titles: Map<string, string>; labels: Set<string> }

/** Titres lisibles des colonnes d'un arbre : « Véhicule », « numéro d'ordre », « Marque · libellé ». Vide pour du SPARQL libre. */
export function columnTitles(tree: unknown, vocab: Vocabulary, labelWord: string): ColumnTitles {
  const titles = new Map<string, string>()
  const labels = new Set<string>()
  if (!tree || typeof tree !== 'object') return { titles, labels }
  const info = new Map<string, ColumnInfo>()
  try { toSparql(tree, vocab, undefined, info) } catch { return { titles, labels } }
  const t = tree as { root?: { var?: string; class_iri?: string }; steps?: { to_var: string; to_class_iri?: string | null }[] }
  const cls = new Map<string, string | null | undefined>([[t.root?.var ?? '', t.root?.class_iri], ...(t.steps ?? []).map((s) => [s.to_var, s.to_class_iri] as const)])
  const many = new Map<string, number>()
  for (const [name, c] of info) {
    const iri = cls.get(c.var)
    const base = iri ? vocab.label(iri) : c.var
    const own = c.label ? labelWord : c.property_iri ? vocab.label(c.property_iri) : null
    if (c.label) labels.add(name)
    // l'attribut d'une classe liée dit de quelle classe il s'agit
    const title = safeText(own === null ? base : c.var === t.root?.var ? own : `${base} · ${own}`, 200)
    const n = (many.get(title) ?? 0) + 1
    many.set(title, n)
    titles.set(name, n > 1 ? `${title} (${n})` : title)
  }
  return { titles, labels }
}
