// L69 : critères combinés de la phrase guidée (ET / OU à chaque jointure, groupes imbriqués, NON, condition sur une classe liée).
// Fonctions pures (testées par tests/l69_guided_logic.test.mjs) ; le rendu est dans Builder.tsx, la traduction côté serveur
// (backend/ontoforge/queries/builder.py, classe Cond).
import type { GCond, GFilter, LogicOp } from './qapi'
import type { QFilter, QNode, QState } from './model'

export type { LogicOp }
/** D-L69-01 (À CONFIRMER par Jerem) : profondeur maximale (critères du nœud = 1, groupe ou classe liée = +1) et nombre de critères. */
export const MAX_DEPTH = 3
export const MAX_CONDS = 40
export const MAX_HOPS = 3

export interface QGroup { t: 'g'; id: string; ops: LogicOp[]; items: QCond[]; negate: boolean }
export interface QHop { prop: string; propLabel: string; inverse: boolean; classIri: string; label: string }
export interface QRel { t: 'r'; id: string; path: QHop[]; where: QGroup; negate: boolean }
export type QLeaf = QFilter & { t?: 'f' }
export type QCond = QLeaf | QGroup | QRel
/** Conteneur de critères : un nœud de la phrase (ses critères directs), un groupe, ou la condition d'une classe liée. */
export interface Box { ops: LogicOp[]; items: QCond[] }

export const isGroup = (c: QCond): c is QGroup => (c as QGroup).t === 'g'
export const isRel = (c: QCond): c is QRel => (c as QRel).t === 'r'
export const isLeaf = (c: QCond): c is QLeaf => !isGroup(c) && !isRel(c)
/** Opérateur de la jointure qui précède l'élément `i` (i ≥ 1) ; ET par défaut. */
export const opAt = (ops: LogicOp[] | undefined, i: number): LogicOp => (ops && ops[i - 1]) || 'and'

let seq = 0
const gid = () => `g${Date.now().toString(36)}${(seq++).toString(36)}`
export const newGroup = (items: QCond[] = [], ops: LogicOp[] = []): QGroup => ({ t: 'g', id: gid(), ops, items, negate: false })
export const newRel = (hop: QHop): QRel => ({ t: 'r', id: gid(), path: [hop], where: newGroup(), negate: false })

/* ---------- parcours et édition immuable ---------- */

/** Nombre total de critères, groupes et conditions liées sous une liste. */
export function countConds(items: QCond[]): number {
  let n = 0
  for (const c of items) { n++; if (isGroup(c)) n += countConds(c.items); else if (isRel(c)) n += 1 + countConds(c.where.items) }
  return n
}
export const stateCount = (s: QState): number => { let n = 0; const go = (x: QNode) => { n += countConds(x.filters); x.children.forEach(go) }; if (s.root) go(s.root); return n }

/** Profondeur du conteneur `id` (critères d'un nœud = 1) ; null s'il n'existe pas. */
export function boxDepth(s: QState, id: string): number | null {
  let found: number | null = null
  const inItems = (items: QCond[], d: number) => {
    for (const c of items) {
      if (found !== null) return
      if (isGroup(c)) { if (c.id === id) { found = d + 1; return } inItems(c.items, d + 1) }
      else if (isRel(c)) { if (c.id === id) { found = d + 1; return } inItems(c.where.items, d + 1) }
    }
  }
  const go = (n: QNode) => { if (found !== null) return; if (n.id === id) { found = 1; return } inItems(n.filters, 1); n.children.forEach(go) }
  if (s.root) go(s.root)
  return found
}

const mapBoxIn = (items: QCond[], id: string, f: (b: Box) => Box): QCond[] => items.map(c => {
  if (isGroup(c)) { if (c.id === id) { const b = f({ ops: c.ops, items: c.items }); return { ...c, ...b } } return { ...c, items: mapBoxIn(c.items, id, f) } }
  if (isRel(c)) {
    if (c.id === id) { const b = f({ ops: c.where.ops, items: c.where.items }); return { ...c, where: { ...c.where, ...b } } }
    return { ...c, where: { ...c.where, items: mapBoxIn(c.where.items, id, f) } }
  }
  return c
})
/** Modifie le conteneur `id` (nœud, groupe ou classe liée). */
export function mapBox(s: QState, id: string, f: (b: Box) => Box): QState {
  if (!s.root) return s
  const go = (n: QNode): QNode => {
    if (n.id === id) { const b = f({ ops: n.ops ?? [], items: n.filters }); return { ...n, ops: b.ops, filters: b.items, children: n.children.map(go) } }
    return { ...n, filters: mapBoxIn(n.filters, id, f), children: n.children.map(go) }
  }
  return { ...s, root: go(s.root) }
}
/** Conteneur qui contient directement l'élément `cid`. */
export function parentBox(s: QState, cid: string): string | null {
  let out: string | null = null
  const inItems = (owner: string, items: QCond[]) => {
    for (const c of items) {
      if (out) return
      if (c.id === cid) { out = owner; return }
      if (isGroup(c)) inItems(c.id, c.items); else if (isRel(c)) inItems(c.id, c.where.items)
    }
  }
  const go = (n: QNode) => { if (out) return; inItems(n.id, n.filters); n.children.forEach(go) }
  if (s.root) go(s.root)
  return out
}

/** Ajoute à la fin d'un conteneur, relié par ET (D-L69-01 : ET par défaut). */
export const addTo = (b: Box, c: QCond): Box => ({ ops: b.items.length ? [...fit(b), 'and'] : [], items: [...b.items, c] })
const fit = (b: Box): LogicOp[] => Array.from({ length: Math.max(b.items.length - 1, 0) }, (_, i) => opAt(b.ops, i + 1))
/** Retire l'élément `i` ; la jointure qui le précédait (ou la suivante s'il était premier) disparaît avec lui. */
export function removeAt(b: Box, i: number): Box {
  const ops = fit(b)
  if (b.items.length <= 1) return { ops: [], items: [] }
  ops.splice(i === 0 ? 0 : i - 1, 1)
  return { ops, items: b.items.filter((_, k) => k !== i) }
}
/** Bascule ET ↔ OU sur la jointure qui précède l'élément `i`. */
export const toggleOp = (b: Box, i: number): Box => { const ops = fit(b); ops[i - 1] = ops[i - 1] === 'or' ? 'and' : 'or'; return { ...b, ops } }
/** Déplace l'élément `i` d'un cran (les jointures restent à leur place). */
export function moveAt(b: Box, i: number, d: -1 | 1): Box {
  const j = i + d
  if (j < 0 || j >= b.items.length) return b
  const items = [...b.items];[items[i], items[j]] = [items[j], items[i]]
  return { ops: fit(b), items }
}
/** Met l'élément `i` et le suivant entre parenthèses (nouveau groupe, leur jointure passe dans le groupe). */
export function groupWithNext(b: Box, i: number): Box {
  if (i + 1 >= b.items.length) return b
  const ops = fit(b)
  const g = newGroup([b.items[i], b.items[i + 1]], [ops[i]])
  ops.splice(i, 1)
  return { ops, items: [...b.items.slice(0, i), g, ...b.items.slice(i + 2)] }
}
/** Retire les parenthèses d'un groupe non nié : ses éléments reviennent dans le conteneur avec leurs jointures. */
export function ungroupAt(b: Box, i: number): Box {
  const g = b.items[i]
  if (!g || !isGroup(g) || g.negate) return b
  const ops = fit(b)
  const inner = Array.from({ length: Math.max(g.items.length - 1, 0) }, (_, k) => opAt(g.ops, k + 1))
  const before = ops.slice(0, i), after = ops.slice(i)
  return { ops: [...before, ...inner, ...after].slice(0, b.items.length - 1 + g.items.length - 1), items: [...b.items.slice(0, i), ...g.items, ...b.items.slice(i + 1)] }
}
/** Remplace l'élément `id` où qu'il soit (null : le retire). */
export function mapCond(s: QState, id: string, f: (c: QCond) => QCond | null): QState {
  const owner = parentBox(s, id)
  if (!owner) return s
  return mapBox(s, owner, b => {
    const i = b.items.findIndex(c => c.id === id)
    const r = f(b.items[i])
    return r === null ? removeAt(b, i) : { ...b, items: b.items.map((c, k) => (k === i ? r : c)) }
  })
}

/* ---------- état d'édition <-> requête guidée ---------- */

/** Le critère est-il assez rempli pour partir au serveur ? */
export function isActiveLeaf(f: QFilter): boolean {
  if (f.kind === 'number_range' || f.kind === 'date_range') return f.value.trim() !== '' || f.value2.trim() !== ''
  return f.value.trim() !== ''
}

export function leafToG(f: QFilter, v: string): GFilter {
  const g: GFilter = { var: v, kind: f.kind, property_iri: f.prop, negate: f.negate }
  if (f.kind === 'number_range' || f.kind === 'date_range') { g.value = f.value || null; g.value2 = f.value2 || null }
  else if (f.kind === 'lang') g.lang = f.value.trim()
  else if (f.kind === 'in_values') { g.values = f.value.split('\n').map(x => x.trim()).filter(Boolean); if (f.prop === null) g.is_iri = true }
  else { g.value = f.value; if (f.kind !== 'equals' || f.valueKind === 'text') g.case_insensitive = f.caseInsensitive }
  if (f.kind === 'equals' && f.valueKind !== 'text') g.datatype = f.valueKind === 'number' ? 'http://www.w3.org/2001/XMLSchema#decimal' : f.valueKind === 'boolean' ? 'http://www.w3.org/2001/XMLSchema#boolean' : undefined
  if (f.fold && (f.kind === 'text_contains' || f.kind === 'equals') && f.valueKind === 'text') g.fold = true
  return g
}

/** Conteneur -> groupe du serveur ; critères incomplets et groupes vides ignorés (null si rien ne reste). */
export function boxToG(b: Box, v: string, negate = false): GCond | null {
  const kept: { op: LogicOp; c: GCond }[] = []
  b.items.forEach((c, i) => {
    const g = condToG(c, v)
    if (g) kept.push({ op: opAt(b.ops, i), c: g })
  })
  if (!kept.length) return null
  return { type: 'group', ops: kept.slice(1).map(k => k.op), items: kept.map(k => k.c), negate }
}
export function condToG(c: QCond, v: string): GCond | null {
  if (isGroup(c)) return boxToG(c, v, c.negate)
  if (isRel(c)) return { type: 'related', negate: c.negate, path: c.path.map(h => ({ property_iri: h.prop, inverse: h.inverse, to_class_iri: h.classIri || null })), where: boxToG(c.where, '_') }
  return isActiveLeaf(c) ? { type: 'filter', negate: false, filter: leafToG(c, v) } : null
}
/** Un groupe « ET » de critères simples reste une liste de filtres linéaires (même requête qu'avant L69). */
export function isFlat(g: GCond): boolean {
  return g.type === 'group' && !g.negate && (g.ops ?? []).every(o => o === 'and') && (g.items ?? []).every(i => i.type === 'filter')
}

/** Requête guidée du serveur -> éléments d'édition (libellés repris des suggestions déjà chargées). */
export function condFromG(c: GCond, labelOf: (iri: string) => string, mkLeaf: (f: GFilter) => QLeaf): QCond {
  if (c.type === 'filter' && c.filter) { const l = mkLeaf(c.filter); return c.negate ? { ...l, negate: !l.negate } : l }
  if (c.type === 'related') {
    const path = (c.path ?? []).map(h => ({ prop: h.property_iri, propLabel: labelOf(h.property_iri), inverse: !!h.inverse, classIri: h.to_class_iri ?? '', label: h.to_class_iri ? labelOf(h.to_class_iri) : '' }))
    const where = c.where ? (condFromG(c.where, labelOf, mkLeaf) as QGroup) : newGroup()
    return { t: 'r', id: gid(), path, where: isGroup(where) ? where : newGroup([where]), negate: !!c.negate }
  }
  return { t: 'g', id: gid(), ops: [...(c.ops ?? [])], items: (c.items ?? []).map(i => condFromG(i, labelOf, mkLeaf)), negate: !!c.negate }
}

/* ---------- phrase lisible (D-L69-01 : forme À CONFIRMER) ---------- */

export interface Words { and: string; or: string; not: string; whose: string; contains: string; equals: string; matches: string; lang: string; between: string; to: string; atLeast: string; atMost: string; oneOf: string; is: string; yes: string; no: string; noneOf: string; then: string; quote?: [string, string]; /** libellé à jour d'une propriété (suggestions chargées), sinon celui gardé dans l'état */ label?: (iri: string) => string | undefined; /** L86 : libellé d'un individu déjà vu (sinon la fin de l'IRI) */ valueLabel?: (iri: string) => string | undefined }

const fmt = (v: string) => (/^https?:|^urn:/.test(v) ? v.replace(/^.*[#/]/, '') : v)
export function leafText(f: QFilter, w: Words, subject: string): string {
  const p = f.prop ? w.label?.(f.prop) || f.propLabel || fmt(f.prop) : subject
  const list = () => f.value.split('\n').map(x => x.trim()).filter(Boolean).map(x => w.valueLabel?.(x) ?? fmt(x)).join(', ')
  const [qo, qc] = w.quote ?? ['« ', ' »']
  let s: string
  switch (f.kind) {
    case 'text_contains': s = `${p} ${w.contains} ${qo}${f.value}${qc}`; break
    case 'equals': s = f.valueKind === 'boolean' ? `${p} ${w.is} ${f.value === 'true' ? w.yes : w.no}` : `${p} = ${f.valueKind === 'text' ? `${qo}${f.value}${qc}` : f.value}`; break
    case 'regex': s = `${p} ${w.matches} ${f.value}`; break
    case 'lang': s = `${p} ${w.lang} ${f.value}`; break
    case 'in_values': s = `${p} ${w.oneOf} ${list()}`; break
    default: {
      const lo = f.value.trim(), hi = f.value2.trim()
      s = lo && hi ? `${p} ${w.between} ${lo} ${w.to} ${hi}` : lo ? `${p} ≥ ${lo}` : `${p} ≤ ${hi}`
    }
  }
  return f.negate ? `${w.not} (${s})` : s
}

/** Phrase d'un conteneur : ET prioritaire sur OU, rendu explicite par des parenthèses dès que les deux se mêlent. */
export function boxText(b: Box, w: Words, subject: string): string {
  const parts: { op: LogicOp; s: string }[] = []
  b.items.forEach((c, i) => { const s = condText(c, w, subject); if (s) parts.push({ op: opAt(b.ops, i), s }) })
  if (!parts.length) return ''
  const runs: string[][] = []
  parts.forEach((p, k) => { if (k === 0 || p.op === 'or') runs.push([p.s]); else runs[runs.length - 1].push(p.s) })
  const mixed = runs.length > 1 && runs.some(r => r.length > 1)
  return runs.map(r => (mixed && r.length > 1 ? `(${r.join(` ${w.and} `)})` : r.join(` ${w.and} `))).join(` ${w.or} `)
}
export function condText(c: QCond, w: Words, subject: string): string {
  if (isGroup(c)) {
    const inner = boxText(c, w, subject)
    if (!inner) return ''
    return c.negate ? `${w.not} (${inner})` : c.items.filter(x => !isLeaf(x) || isActiveLeaf(x)).length > 1 ? `(${inner})` : inner
  }
  if (isRel(c)) {
    const path = c.path.map(h => `${w.label?.(h.prop) || h.propLabel}${h.label ? ' ' + h.label : ''}`).join(` ${w.then} `)
    const end = c.path[c.path.length - 1]?.label || subject
    const inner = boxText(c.where, w, end)
    const s = `${path}${inner ? ` (${inner})` : ''}`
    return c.negate ? `${w.noneOf} ${s}` : s
  }
  return isActiveLeaf(c) ? leafText(c, w, subject) : ''
}

export interface SentenceWords extends Words { lead: string; who: string; maybe: string; without: string }
/** Phrase complète : classe de départ et ses critères, puis chaque lien de la phrase avec les siens (« ; » entre les lignes). */
export function stateText(s: QState, w: SentenceWords): string {
  if (!s.root) return ''
  const out: string[] = []
  const go = (n: QNode, top: boolean) => {
    const conds = boxText({ ops: n.ops ?? [], items: n.filters }, w, n.label)
    const head = top ? `${w.lead} ${n.label}` : `${n.edge!.negated ? w.without : n.edge!.optional ? w.maybe : w.who} ${w.label?.(n.edge!.prop) || n.edge!.propLabel} ${n.label}`
    out.push(conds ? `${head} ${w.whose} ${conds}` : head)
    n.children.forEach(c => go(c, false))
  }
  go(s.root, true)
  return out.join(' ; ')
}

/** Classes à charger pour les suggestions : celles des chemins des conditions liées. */
export function logicClasses(s: QState): string[] {
  const out: string[] = []
  const inItems = (items: QCond[]) => { for (const c of items) { if (isGroup(c)) inItems(c.items); else if (isRel(c)) { c.path.forEach(h => h.classIri && out.push(h.classIri)); inItems(c.where.items) } } }
  const go = (n: QNode) => { inItems(n.filters); n.children.forEach(go) }
  if (s.root) go(s.root)
  return out
}
