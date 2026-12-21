/**
 * Recherche guidée : édition PURE d'un brouillon qui se traduit directement en arbre `query-tree` (forme `logic[var]` de
 * L69 : critères reliés par ET / OU à chaque jointure, ET prioritaire sur OU, groupes entre parenthèses, NON par élément,
 * conditions sur une classe liée). Aucune règle de requête ici : validation, bornes et SPARQL viennent du cœur
 * (`validateTree`, `toSparql`), les types de filtre par type de valeur de `KINDS`, la navigation de `Vocabulary.forClass`, les
 * variables de `varFor`. Les identifiants `id` ne servent qu'à l'interface (clés React) et ne passent pas dans l'arbre.
 */
import { KINDS, MAX_LOGIC_DEPTH, MAX_LOGIC_NODES, MAX_PATH_HOPS, MAX_LOGIC_VALUE, MAX_LOGIC_VALUES, varFor, type FilterKind, type Vocabulary } from '@qgi/core'

export type Op = 'and' | 'or'
export interface FilterNode {
  kind: 'filter'; id: string; negate: boolean
  /** attribut filtré ; null = l'entité elle-même (« est l'un de » sur des IRI) */
  prop: string | null; valueKind: string; fkind: FilterKind; value: string; value2: string
  /** casse et accents ignorés (texte « contient » / « égal à ») ; casse ignorée (motif) ; valeurs IRI */
  fold: boolean; ci: boolean; isIri: boolean
}
export interface Hop { property_iri: string; inverse: boolean; to_class_iri: string | null }
export interface RelatedNode { kind: 'related'; id: string; negate: boolean; path: Hop[]; ops: Op[]; items: Node[] }
export interface GroupNode { kind: 'group'; id: string; negate: boolean; ops: Op[]; items: Node[] }
export type Node = FilterNode | RelatedNode | GroupNode
export interface Column { var: string; property_iri: string | null; label: boolean }
export interface Draft {
  rootVar: string; rootClass: string; ops: Op[]; items: Node[]; columns: Column[]
  order: { var: string; property_iri: string | null; desc: boolean } | null; limit: number; subclasses: boolean
}
/** Conteneur où agir : la racine (`null`), un groupe ou une condition liée (`id`). */
export type Box = string | null

export const LIMITS = [10, 50, 100, 500, 1000, 5000] as const
let seq = 0
const uid = (): string => `n${(++seq).toString(36)}`

export function newDraft(vocab: Vocabulary, classIri: string, limit = 100): Draft {
  const v = varFor(classIri, new Set()) // nom local de l'IRI : variable stable, indépendante de la langue des libellés
  return {
    rootVar: v, rootClass: classIri, ops: [], items: [], columns: [{ var: v, property_iri: null, label: false }, { var: v, property_iri: null, label: true }],
    order: null, limit, subclasses: false,
  }
}

// ------------------------------------------------------------------------------------------------- parcours

const isBox = (n: Node): n is RelatedNode | GroupNode => n.kind !== 'filter'

/** Nœuds logiques comptés comme le cœur (groupe racine, groupes, critères, conditions liées et leur groupe `where`). */
export function countNodes(d: Draft): number {
  const count = (n: Node): number => (n.kind === 'filter' ? 1 : n.kind === 'group' ? 1 + n.items.reduce((s, x) => s + count(x), 0)
    : 1 + (n.items.length ? 1 + n.items.reduce((s, x) => s + count(x), 0) : 0))
  return 1 + d.items.reduce((s, x) => s + count(x), 0)
}
export const canAdd = (d: Draft, extra = 1): boolean => countNodes(d) + extra <= MAX_LOGIC_NODES

export interface Found { node: RelatedNode | GroupNode | null; depth: number; subject: string | null }
/** Conteneur `box`, sa profondeur (racine = 1, comme le cœur) et sa classe sujet (null si le chemin ne la donne pas). */
export function locate(d: Draft, box: Box): Found | null {
  if (box === null) return { node: null, depth: 1, subject: d.rootClass }
  const walk = (items: Node[], depth: number, subject: string | null): Found | null => {
    for (const n of items) {
      if (!isBox(n)) continue
      const dd = depth + 1
      const subj = n.kind === 'related' ? n.path[n.path.length - 1]?.to_class_iri ?? null : subject
      if (n.id === box) return { node: n, depth: dd, subject: subj }
      const r = walk(n.items, dd, subj)
      if (r) return r
    }
    return null
  }
  return walk(d.items, 1, d.rootClass)
}

export const subjectClass = (d: Draft, box: Box): string | null => locate(d, box)?.subject ?? null
/** Un groupe ou une condition liée peut encore être ajouté dans `box` (profondeur du cœur : MAX_LOGIC_DEPTH). */
export const canNest = (d: Draft, box: Box): boolean => (locate(d, box)?.depth ?? MAX_LOGIC_DEPTH) < MAX_LOGIC_DEPTH

function mapBox(d: Draft, box: Box, f: (ops: Op[], items: Node[]) => [Op[], Node[]]): Draft {
  if (box === null) {
    const [ops, items] = f(d.ops, d.items)
    return { ...d, ops, items }
  }
  const walk = (items: Node[]): Node[] => items.map((n) => {
    if (!isBox(n)) return n
    if (n.id === box) { const [ops, its] = f(n.ops, n.items); return { ...n, ops, items: its } }
    return { ...n, items: walk(n.items) }
  })
  return { ...d, items: walk(d.items) }
}

function mapNode(d: Draft, id: string, f: (n: Node) => Node): Draft {
  const walk = (items: Node[]): Node[] => items.map((n) => {
    const m = n.id === id ? f(n) : n
    return isBox(m) ? { ...m, items: walk(m.items) } : m
  })
  return { ...d, items: walk(d.items) }
}

// ------------------------------------------------------------------------------------------------- édition

function newFilter(prop: string | null, valueKind: string): FilterNode {
  const kinds = prop === null ? (['in_values'] as FilterKind[]) : KINDS[valueKind] ?? KINDS.other
  return { kind: 'filter', id: uid(), negate: false, prop, valueKind, fkind: kinds[0], value: '', value2: '', fold: valueKind === 'text', ci: true, isIri: prop === null }
}

/** Types de filtre proposés pour un type de valeur (`KINDS` du cœur). */
export const filterKinds = (valueKind: string): FilterKind[] => [...(KINDS[valueKind] ?? KINDS.other)]

const append = (n: Node, join: Op) => (ops: Op[], items: Node[]): [Op[], Node[]] => [items.length ? [...ops, join] : ops, [...items, n]]

/** Ajoute un critère sur l'attribut `prop` (null : l'entité elle-même) dans `box`, relié au précédent par `join`. */
export function addFilter(d: Draft, box: Box, prop: string | null, valueKind: string, join: Op = 'and'): Draft {
  if (!canAdd(d) || !locate(d, box)) return d
  return mapBox(d, box, append(newFilter(prop, valueKind), join))
}

/** Ajoute une condition liée (« il existe un … lié par `hop` ») dans `box`. */
export function addRelated(d: Draft, box: Box, hop: Hop, join: Op = 'and'): Draft {
  if (!canAdd(d) || !canNest(d, box)) return d
  return mapBox(d, box, append({ kind: 'related', id: uid(), negate: false, path: [hop], ops: [], items: [] }, join))
}

/** Ajoute un groupe vide (parenthèses) dans `box`. */
export function addGroup(d: Draft, box: Box, join: Op = 'and'): Draft {
  if (!canAdd(d) || !canNest(d, box)) return d
  return mapBox(d, box, append({ kind: 'group', id: uid(), negate: false, ops: [], items: [] }, join))
}

/** Allonge le chemin d'une condition liée (3 relations au plus) ; ses critères sont retirés (la classe sujet change). */
export function extendPath(d: Draft, id: string, hop: Hop): Draft {
  return mapNode(d, id, (n) => (n.kind === 'related' && n.path.length < MAX_PATH_HOPS ? { ...n, path: [...n.path, hop], ops: [], items: [] } : n))
}

export function popHop(d: Draft, id: string): Draft {
  return mapNode(d, id, (n) => (n.kind === 'related' && n.path.length > 1 ? { ...n, path: n.path.slice(0, -1), ops: [], items: [] } : n))
}

/** Bascule ET / OU de la jointure `i` (entre l'élément i-1 et i) de `box`. */
export function toggleOp(d: Draft, box: Box, i: number): Draft {
  return mapBox(d, box, (ops, items) => [ops.map((o, k) => (k === i - 1 ? (o === 'and' ? 'or' : 'and') : o)), items])
}

/** Retire l'élément `id` de `box` ; la jointure qui le précédait (ou la suivante pour le premier) disparaît avec lui. */
export function remove(d: Draft, box: Box, id: string): Draft {
  return mapBox(d, box, (ops, items) => {
    const i = items.findIndex((x) => x.id === id)
    if (i < 0) return [ops, items]
    const o = [...ops]
    o.splice(i === 0 ? 0 : i - 1, 1)
    return [o, items.filter((_, k) => k !== i)]
  })
}

/** Déplace l'élément `id` d'un rang (`delta` = -1 ou +1) ; les jointures restent à leur place. */
export function move(d: Draft, box: Box, id: string, delta: number): Draft {
  return mapBox(d, box, (ops, items) => {
    const i = items.findIndex((x) => x.id === id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= items.length) return [ops, items]
    const a = [...items]
    ;[a[i], a[j]] = [a[j], a[i]]
    return [ops, a]
  })
}

/** Regroupe l'élément `i` de `box` avec le suivant (parenthèses), si la profondeur le permet. */
export function groupWithNext(d: Draft, box: Box, i: number): Draft {
  if (!canAdd(d) || !canNest(d, box)) return d
  return mapBox(d, box, (ops, items) => {
    if (i < 0 || i + 1 >= items.length) return [ops, items]
    const g: GroupNode = { kind: 'group', id: uid(), negate: false, ops: [ops[i] ?? 'and'], items: [items[i], items[i + 1]] }
    const o = [...ops]
    o.splice(i, 1)
    return [o, [...items.slice(0, i), g, ...items.slice(i + 2)]]
  })
}

/** Défait le groupe `id` de `box` : ses éléments reprennent sa place, reliés par ses propres jointures. */
export function ungroup(d: Draft, box: Box, id: string): Draft {
  return mapBox(d, box, (ops, items) => {
    const i = items.findIndex((x) => x.id === id)
    const g = items[i]
    if (i < 0 || g.kind !== 'group') return [ops, items]
    if (!g.items.length) { const o = [...ops]; o.splice(i === 0 ? 0 : i - 1, 1); return [o, items.filter((_, k) => k !== i)] }
    return [[...ops.slice(0, i), ...g.ops, ...ops.slice(i)], [...items.slice(0, i), ...g.items, ...items.slice(i + 1)]]
  })
}

/** Modifie un élément (où qu'il soit). */
export function patch(d: Draft, id: string, p: Partial<FilterNode> | Partial<RelatedNode> | Partial<GroupNode>): Draft {
  return mapNode(d, id, (n) => ({ ...n, ...p }) as Node)
}

/** Colonne affichée ou retirée ; le tri sur une colonne retirée est abandonné. */
export function toggleColumn(d: Draft, c: Column): Draft {
  const same = (x: Column) => x.var === c.var && x.property_iri === c.property_iri && x.label === c.label
  const columns = d.columns.some(same) ? d.columns.filter((x) => !same(x)) : [...d.columns, c]
  const order = d.order && columns.some((x) => x.var === d.order!.var && x.property_iri === d.order!.property_iri && !x.label) ? d.order : null
  return { ...d, columns, order }
}

export function moveColumn(d: Draft, i: number, delta: number): Draft {
  const j = i + delta
  if (i < 0 || j < 0 || i >= d.columns.length || j >= d.columns.length) return d
  const a = [...d.columns]
  ;[a[i], a[j]] = [a[j], a[i]]
  return { ...d, columns: a }
}

// ------------------------------------------------------------------------------------------------- vers l'arbre du contrat

const lines = (s: string): string[] => s.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, MAX_LOGIC_VALUES).map((x) => x.slice(0, MAX_LOGIC_VALUE))

/** Un critère sans valeur n'entre pas dans la requête (il reste affiché, en pointillés). */
export function isActive(f: FilterNode): boolean {
  if (f.fkind === 'number_range' || f.fkind === 'date_range') return f.value.trim() !== '' || f.value2.trim() !== ''
  if (f.fkind === 'in_values') return lines(f.value).length > 0
  return f.value.trim() !== ''
}

function scalar(f: FilterNode, s: string): string | number | boolean | null {
  const t = s.trim().slice(0, MAX_LOGIC_VALUE)
  if (t === '') return null
  if (f.valueKind === 'number') {
    const n = Number(t)
    return Number.isFinite(n) ? n : t // un texte non numérique est refusé par le cœur
  }
  if (f.valueKind === 'boolean') return t === 'true' ? true : t === 'false' ? false : t
  return t
}

function filterTree(f: FilterNode): Record<string, unknown> {
  const base: Record<string, unknown> = { var: '_', kind: f.fkind, property_iri: f.prop }
  switch (f.fkind) {
    case 'text_contains':
    case 'equals':
      if (f.fold) base.fold = true
      if (!f.ci) base.case_insensitive = false
      base.value = scalar(f, f.value)
      break
    case 'regex':
      if (!f.ci) base.case_insensitive = false
      base.value = f.value.slice(0, MAX_LOGIC_VALUE)
      break
    case 'lang':
      base.value = f.value.trim().slice(0, 35)
      break
    case 'number_range':
    case 'date_range':
      base.value = scalar(f, f.value)
      base.value2 = scalar(f, f.value2)
      break
    case 'in_values':
      if (f.isIri) base.is_iri = true
      base.values = lines(f.value).map((x) => (f.isIri ? x : scalar(f, x)))
      break
  }
  return { type: 'filter', negate: f.negate, filter: base }
}

/** Jointures gardées autour des éléments retirés : celle qui précède l'élément gardé suivant. */
function keptOps(ops: Op[], keep: boolean[]): Op[] {
  const out: Op[] = []
  let first = true
  keep.forEach((k, i) => {
    if (!k) return
    if (!first) out.push(ops[i - 1] ?? 'and')
    first = false
  })
  return out
}

/** Groupe du contrat pour `items` (éléments inactifs et groupes vides retirés) ; null s'il ne reste rien. */
function groupTree(ops: Op[], items: Node[], negate: boolean): Record<string, unknown> | null {
  const conv = items.map(nodeTree)
  const keep = conv.map((x) => x !== null)
  const kept = conv.filter((x): x is Record<string, unknown> => x !== null)
  if (!kept.length) return null
  return { type: 'group', ops: keptOps(ops, keep), items: kept, negate }
}

function nodeTree(n: Node): Record<string, unknown> | null {
  if (n.kind === 'filter') return isActive(n) ? filterTree(n) : null
  if (n.kind === 'group') return groupTree(n.ops, n.items, n.negate)
  return { type: 'related', negate: n.negate, path: n.path.map((h) => ({ ...h })), where: groupTree(n.ops, n.items, false) }
}

/** Arbre de requête (entrée de `validateTree` / `toSparql`) : critères actifs seulement, jointures recalculées. */
export function toTree(d: Draft, labelLang: string | null = null): Record<string, unknown> {
  const v = d.rootVar
  const select = (d.columns.length ? d.columns : [{ var: v, property_iri: null, label: false }]).map((c) => ({ ...c }))
  const tree: Record<string, unknown> = { root: { var: v, class_iri: d.rootClass }, select, limit: d.limit, distinct: true, subclasses: d.subclasses }
  const g = groupTree(d.ops, d.items, false)
  if (g) tree.logic = { [v]: g }
  if (d.order) tree.order_by = [{ ...d.order }]
  if (labelLang) tree.label_lang = labelLang
  return tree
}

// ------------------------------------------------------------------------------------------------- depuis un arbre

/**
 * Brouillon tiré d'un arbre, si l'arbre a la forme que l'éditeur sait afficher (racine et `logic` de la racine, colonnes de la
 * racine, critères sans datatype ni langue imposés) ; sinon null (l'hôte peut l'ouvrir en SPARQL libre).
 */
export function fromTree(t: any, vocab: Vocabulary): Draft | null {
  if (!t || typeof t !== 'object' || !t.root?.class_iri || typeof t.root.var !== 'string') return null
  if ((t.steps ?? []).length || (t.filters ?? []).length) return null
  const v: string = t.root.var
  if (!vocab.classes.has(t.root.class_iri)) return null
  const logic = t.logic ?? {}
  if (Object.keys(logic).some((k) => k !== v)) return null
  const filter = (c: any): FilterNode | null => {
    const f = c.filter
    if (!f || f.datatype || f.lang || f.as_values) return null
    if ((f.property_iri === null || f.property_iri === undefined) && (f.kind !== 'in_values' || !f.is_iri)) return null
    const valueKind = f.property_iri ? vocab.attributeKind(f.property_iri) : 'other'
    const str = (x: unknown) => (x === null || x === undefined ? '' : String(x))
    return {
      kind: 'filter', id: uid(), negate: Boolean(c.negate), prop: f.property_iri ?? null, valueKind, fkind: f.kind,
      value: f.kind === 'in_values' ? (f.values ?? []).map(String).join('\n') : str(f.value), value2: str(f.value2),
      fold: Boolean(f.fold), ci: f.case_insensitive !== false, isIri: Boolean(f.is_iri),
    }
  }
  const node = (c: any): Node | null => {
    if (c?.type === 'filter') return filter(c)
    if (c?.type === 'group') {
      const items = (c.items ?? []).map(node)
      return items.some((x: Node | null) => x === null) ? null : { kind: 'group', id: uid(), negate: Boolean(c.negate), ops: [...(c.ops ?? [])], items }
    }
    if (c?.type === 'related') {
      const w = c.where
      if (w && (w.type !== 'group' || w.negate)) return null
      const items = (w?.items ?? []).map(node)
      if (items.some((x: Node | null) => x === null) || !Array.isArray(c.path) || !c.path.length) return null
      return {
        kind: 'related', id: uid(), negate: Boolean(c.negate), ops: [...(w?.ops ?? [])], items,
        path: c.path.map((h: any) => ({ property_iri: h.property_iri, inverse: Boolean(h.inverse), to_class_iri: h.to_class_iri ?? null })),
      }
    }
    return null
  }
  const g = logic[v]
  let items: Node[] = []
  if (g) {
    if (g.type !== 'group' || g.negate) return null
    const its = (g.items ?? []).map(node)
    if (its.some((x: Node | null) => x === null)) return null
    items = its as Node[]
  }
  const columns: Column[] = (t.select ?? []).map((s: any) => ({ var: s.var, property_iri: s.property_iri ?? null, label: Boolean(s.label) }))
  if (columns.some((c) => c.var !== v)) return null
  const ob = (t.order_by ?? [])[0]
  return {
    rootVar: v, rootClass: t.root.class_iri, ops: g ? [...(g.ops ?? [])] : [], items, columns,
    order: ob && ob.var === v ? { var: v, property_iri: ob.property_iri ?? null, desc: Boolean(ob.desc) } : null,
    limit: typeof t.limit === 'number' ? t.limit : 100, subclasses: Boolean(t.subclasses),
  }
}
