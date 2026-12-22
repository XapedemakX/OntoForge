/**
 * Chargement de la table de la « Devinette » par un exécuteur en lecture seule. Port de backend/ontoforge/queries/akinator_load.py
 * (mêmes requêtes, mêmes bornes). Les requêtes ne contiennent que des IRI validées et des entiers ; les lignes reçues sont des
 * données non fiables (IRI validées, libellés nettoyés, nombres bornés).
 */
import { QgiError } from './errors.js'
import type { Executor, Row, RunResult, SignalLike } from './executor.js'
import { GUESS_MAX_CANDIDATES, GUESS_MAX_VALUES_PER_CELL, GuessError, GuessTable, type GuessCand } from './guess.js'
import { cleanLabel, countFromRows, countQuery, goodIri, labelProps, parseLabelRows, scopeClasses, terms, typing, valuesOf } from './individuals.js'
import { cmpStr, unique } from './py.js'
import { RDF, localName } from './text.js'
import type { Vocabulary } from './vocabulary.js'

const RDF_TYPE = RDF + 'type'
export const GUESS_PAGE_ROWS = 5000
/** individus par page au départ (divisé par deux si la page dépasse le plafond de lignes) */
export const GUESS_START_PAGE = 300
export const GUESS_MIN_PAGE = 25
export const GUESS_MAX_ROWS = 200_000
export const GUESS_DEADLINE_MS = 25_000
const MAX_ATTRS = 12
const MAX_RELS = 8
const MAX_TARGETS = 3000
const LABEL_CHUNK = 150
const MIN_LABEL_CHUNK = 20

export interface GuessFeatures { attrs: string[]; kinds: Record<string, string>; rels: string[]; subs: string[] }

/** Attributs, genres, relations sortantes et sous-classes de la classe, d'après le vocabulaire (bornés). */
export function guessFeatures(v: Vocabulary, cls: string): GuessFeatures {
  const nav = v.navigation.get(cls)
  const attrs = unique(nav?.attributes ?? []).slice(0, MAX_ATTRS)
  const kinds: Record<string, string> = Object.create(null)
  for (const a of attrs) kinds[a] = nav?.attribute_kinds?.[a] || v.attributes.get(a)?.value_kind || 'other'
  const rels = unique((nav?.outgoing ?? []).filter((e) => !e.inverse).map((e) => e.property)).slice(0, MAX_RELS)
  return { attrs, kinds, rels, subs: scopeClasses(v, cls).slice(1) }
}

export function guessPageQuery(v: Vocabulary, cls: string, props: readonly string[], offset: number, size: number): string {
  const t = terms(v)
  const n = Math.max(1, Math.min(Math.trunc(size), GUESS_START_PAGE))
  const off = Math.max(0, Math.trunc(offset))
  const vals = props.map((p) => t.iri(p)).join(' ')
  const body = `SELECT ?s ?p ?o WHERE { { SELECT DISTINCT ?s WHERE { ${typing(t, scopeClasses(v, cls))} } ORDER BY ?s ` +
    `LIMIT ${n} OFFSET ${off} } VALUES ?p { ${vals} } ?s ?p ?o . FILTER(isIRI(?o) || isLiteral(?o)) }`
  return t.header() + body + '\n'
}

export function guessLabelsQuery(v: Vocabulary, iris: readonly string[], props: readonly string[]): string {
  const t = terms(v)
  const body = `SELECT ?s ?p ?l WHERE { ${valuesOf(t, 's', iris)} ${valuesOf(t, 'p', props)} ?s ?p ?l . FILTER(isLiteral(?l)) }`
  return t.header() + body + '\n'
}

export interface GuessLoadOptions {
  /** langue des libellés et des messages d'erreur (défaut : celle du vocabulaire) */
  lang?: string
  signal?: SignalLike
  onProgress?: (p: { loaded: number; total: number }) => void
  /** délai d'une requête */
  timeoutMs?: number
  /** délai total du chargement */
  deadlineMs?: number
  now?: () => number
}

const MSG: Record<string, [string, string]> = {
  too_heavy: ['Chargement trop lourd pour la source (mémoire ou temps de calcul plafonnés) : choisissez une classe plus petite ou réessayez.',
    'Loading is too heavy for the source (memory or CPU time capped): pick a smaller class or try again.'],
  count: ['Comptage des individus illisible.', 'Could not read the individual count.'],
  deadline: ['Chargement trop long : choisissez une classe plus petite.', 'Loading took too long: pick a smaller class.'],
  wide: ['Les individus ont trop de valeurs : choisissez une classe plus petite.', 'Individuals have too many values: pick a smaller class.'],
  rows: ['Trop de valeurs à examiner : choisissez une classe plus petite.', 'Too many values to examine: pick a smaller class.'],
}

/** Équivalent du `CappedError` de la référence : la source a plafonné (délai, taille). */
function capped(e: unknown): boolean {
  const c = (e as { code?: unknown } | null)?.code
  return c === 'timeout' || c === 'too-large'
}

/** Table des individus de `cls` (sous-classes comprises). Lève `GuessError` (classe trop grande, source trop lourde) ou l'erreur
 * de l'exécuteur ; l'annulation (`signal`) propage sa raison. */
export async function buildGuessTable(vocab: Vocabulary, cls: string, executor: Executor, opts: GuessLoadOptions = {}): Promise<GuessTable> {
  const v = opts.lang ? vocab.withLang(opts.lang) : vocab
  const en = v.lang === 'en' ? 1 : 0
  const fail = (key: string, reason: 'too_heavy' | 'source', code: 'timeout' | 'too-large' | 'internal' = 'too-large') =>
    new GuessError(MSG[key][en], reason, code)
  const now = opts.now ?? (() => Date.now())
  const check = () => {
    if (opts.signal?.aborted) throw opts.signal.reason ?? new QgiError('internal', 'Chargement annulé.')
  }
  const execute = async (q: string, limit: number): Promise<RunResult> => {
    check()
    const res = await executor.run(q, { limit, timeoutMs: opts.timeoutMs, signal: opts.signal })
    check()
    return res
  }
  let cnt: RunResult
  try {
    cnt = await execute(countQuery(v, cls), 1)
  } catch (e) {
    if (!opts.signal?.aborted && capped(e)) throw fail('too_heavy', 'too_heavy')
    throw e
  }
  const total = countFromRows(cnt.rows)
  if (total === null) throw fail('count', 'source', 'internal')
  if (total > GUESS_MAX_CANDIDATES) {
    throw new GuessError(en ? `Class too large (${total} individuals; at most ${GUESS_MAX_CANDIDATES}).`
      : `Classe trop grande (${total} individus ; au plus ${GUESS_MAX_CANDIDATES}).`, 'too_many', 'too-large')
  }
  const { attrs, kinds, rels, subs } = guessFeatures(v, cls)
  const lprops = labelProps(v, cls)
  const props = unique([...lprops, ...attrs, ...rels, RDF_TYPE])
  const inScope = new Set(subs)
  const isAttr = new Set(attrs)
  const isRel = new Set(rels)
  const isLabel = new Set(lprops)
  const by = new Map<string, GuessCand>()
  const labelRows: Row[] = []
  const t0 = now()
  const deadline = opts.deadlineMs ?? GUESS_DEADLINE_MS
  let off = 0
  let size = GUESS_START_PAGE
  let nrows = 0
  opts.onProgress?.({ loaded: 0, total })
  while (off < total) {
    if (now() - t0 > deadline) throw fail('deadline', 'too_heavy', 'timeout')
    let res: RunResult
    try {
      res = await execute(guessPageQuery(v, cls, props, off, size), GUESS_PAGE_ROWS)
    } catch (e) { // paquet plus petit, puis arrêt propre
      if (opts.signal?.aborted || !capped(e)) throw e
      if (size <= GUESS_MIN_PAGE) throw fail('too_heavy', 'too_heavy')
      size = Math.floor(size / 2)
      continue
    }
    if (res.truncated) {
      if (size <= GUESS_MIN_PAGE) throw fail('wide', 'too_heavy')
      size = Math.floor(size / 2)
      continue
    }
    nrows += res.rows.length
    if (nrows > GUESS_MAX_ROWS) throw fail('rows', 'too_heavy')
    for (const r of res.rows) {
      const s = r.s
      const p = r.p?.value
      const o = r.o
      const iri = s?.value
      if (s?.type !== 'uri' || !goodIri(iri) || typeof p !== 'string') continue
      let c = by.get(iri)
      if (!c) by.set(iri, (c = { iri, label: '', attrs: Object.create(null), rels: Object.create(null), types: [] }))
      if (isLabel.has(p)) {
        if (o?.type === 'literal') labelRows.push({ s, p: r.p, l: o })
      } else if (p === RDF_TYPE) {
        if (o?.type === 'uri' && inScope.has(o.value) && !c.types.includes(o.value)) c.types.push(o.value)
      } else if (isRel.has(p) && !isAttr.has(p)) {
        const tv = o?.value
        if (o?.type === 'uri' && goodIri(tv)) {
          const cell = (c.rels[p] ??= [])
          if (cell.length < GUESS_MAX_VALUES_PER_CELL && !cell.includes(tv)) cell.push(tv)
        }
      } else if (isAttr.has(p) && o?.type === 'literal') {
        const txt = cleanLabel(o.value)
        const cell = (c.attrs[p] ??= [])
        if (txt && cell.length < GUESS_MAX_VALUES_PER_CELL && !cell.includes(txt)) cell.push(txt)
      }
    }
    off += size
    opts.onProgress?.({ loaded: Math.min(off, total), total })
  }
  const names = new Map(parseLabelRows(labelRows).map((it) => [it.iri, v.itemLabel(it)]))
  for (const [iri, c] of by) c.label = names.get(iri) || localName(iri)
  const cands = [...by.values()]
    .map((c) => ({ c, k: c.label.toLowerCase() }))
    .sort((a, b) => cmpStr(a.k, b.k) || cmpStr(a.c.iri, b.c.iri))
    .slice(0, GUESS_MAX_CANDIDATES)
    .map((x) => x.c)
  // libellés : propriétés, classes, cibles des relations
  const labels: Record<string, string> = Object.create(null)
  for (const p of [...attrs, ...rels]) labels[p] = v.label(p)
  for (const c of [cls, ...subs]) labels[c] = v.label(c)
  const targets = unique(cands.flatMap((c) => Object.values(c.rels).flat())).slice(0, MAX_TARGETS)
  if (targets.length) {
    let tprops = [...lprops]
    for (const r of rels) {
      for (const e of v.navigation.get(cls)?.outgoing ?? []) {
        if (e.property !== r) continue
        for (const tc of (e.targets ?? []).slice(0, 3)) tprops.push(...labelProps(v, tc).filter((x) => !tprops.includes(x)))
      }
    }
    tprops = tprops.slice(0, 12)
    let i = 0
    let chunk = LABEL_CHUNK
    while (i < targets.length) {
      if (now() - t0 > deadline) break // libellés des cibles : facultatifs (le nom local reste affiché), jamais une erreur
      let res: RunResult
      try {
        res = await execute(guessLabelsQuery(v, targets.slice(i, i + chunk), tprops), GUESS_PAGE_ROWS)
      } catch (e) {
        if (opts.signal?.aborted || !capped(e)) throw e
        if (chunk <= MIN_LABEL_CHUNK) break
        chunk = Math.floor(chunk / 2)
        continue
      }
      for (const it of parseLabelRows(res.rows)) labels[it.iri] = v.itemLabel(it)
      i += chunk
    }
  }
  return new GuessTable(cands, kinds, labels)
}
