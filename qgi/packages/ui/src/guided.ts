/**
 * Recherche guidée : édition PURE d'un brouillon qui se traduit directement en arbre `query-tree` (forme `logic[var]` de
 * L69 : critères reliés par ET / OU à chaque jointure, ET prioritaire sur OU, groupes entre parenthèses, NON par élément,
 * conditions sur une classe liée). Aucune règle de requête ici : validation, bornes et SPARQL viennent du cœur
 * (`validateTree`, `toSparql`), les types de filtre par type de valeur de `KINDS`, la navigation de `Vocabulary.forClass`, les
 * variables de `varFor`. Les identifiants `id` ne servent qu'à l'interface (clés React) et ne passent pas dans l'arbre.
 */
import { KINDS, MAX_LOGIC_DEPTH, MAX_LOGIC_NODES, MAX_PATH_HOPS, MAX_LOGIC_VALUE, MAX_LOGIC_VALUES, varFor, type FilterKind, type LogicForm, type Vocabulary } from '@qgi/core'

export type Op = 'and' | 'or'
export interface FilterNode {
  kind: 'filter'; id: string; negate: boolean
  /** attribut filtré ; null = l'entité elle-même (« est l'un de » sur des IRI) */
  prop: string | null; valueKind: string; fkind: FilterKind; value: string; value2: string
  /** casse et accents ignorés (texte « contient » / « égal à ») ; casse ignorée (motif) ; valeurs IRI */
  fold: boolean; ci: boolean; isIri: boolean
}
export interface Hop { property_iri: string; inverse: boolean; to_class_iri: string | null }
export interface RelatedNode { kind: 'related'; id: string; negate: boolean; path: Hop[]; ops: Op[]; items: Node[]
  /** variable de chaque saut : permet d'afficher des colonnes de ces classes */
  vars: string[] }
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
    rootVar: v, rootClass: classIri, ops: [], items: [],
    columns: [{ var: v, property_iri: null, label: false }, { var: v, property_iri: null, label: true }, ...identifying(vocab, classIri).map((p) => ({ var: v, property_iri: p, label: false }))],
    order: null, limit, subclasses: false,
  }
}

const ID_NAME = /(?:number|num|numero|code|ref|reference|plate|serial|identifier|name|nom|title|titre)$/i
const ID_DATE = /^(?:open|start|begin|creat|first|issue|debut|ouv|date)/i

/** Attributs qui font reconnaître un élément sans libellé : un numéro, code ou nom, puis une date (au plus un de chaque). */
export function identifying(vocab: Vocabulary, classIri: string): string[] {
  let props: { iri: string; value_kind: string; synthetic?: boolean }[]
  try { props = vocab.forClass(classIri).data_properties.filter((p) => !p.synthetic) } catch { return [] }
  const local = (iri: string) => iri.replace(/^.*[#/]/, '')
  const name = props.find((p) => (p.value_kind === 'text' || p.value_kind === 'number') && ID_NAME.test(local(p.iri)))
  const dates = props.filter((p) => p.value_kind === 'date')
  const date = dates.find((p) => ID_DATE.test(local(p.iri))) ?? dates[0]
  return [name, date].flatMap((p) => (p ? [p.iri] : []))
}

// ------------------------------------------------------------------------------------------------- parcours

function varsOf(items: Node[], out: Set<string>): Set<string> {
  for (const n of items) if (n.kind !== 'filter') { if (n.kind === 'related') n.vars.forEach((v) => out.add(v)); varsOf(n.items, out) }
  return out
}
const nextVar = (d: Draft, h: Hop): string => varFor(h.to_class_iri ?? h.property_iri, varsOf(d.items, new Set([d.rootVar])))

const allAnd = (ops: Op[]): boolean => ops.every((o) => o === 'and')
/**
 * Classes liées dont on peut afficher des colonnes : conditions non niées, reliées par ET jusqu'à la racine. Sous un OU ou un NON,
 * l'élément lié peut ne pas exister : il reste un simple critère.
 */
export function linkedClasses(d: Draft): { var: string; class_iri: string }[] {
  const out: { var: string; class_iri: string }[] = []
  const walk = (ops: Op[], items: Node[]) => {
    if (!allAnd(ops)) return
    for (const n of items) {
      if (n.kind !== 'related' || n.negate) continue
      n.path.forEach((h, i) => { if (h.to_class_iri && n.vars[i]) out.push({ var: n.vars[i], class_iri: h.to_class_iri }) })
      walk(n.ops, n.items)
    }
  }
  walk(d.ops, d.items)
  return out
}

/** Retire les colonnes et le tri d'une classe qui n'est plus dans la requête. */
function prune(d: Draft): Draft {
  const known = varsOf(d.items, new Set([d.rootVar]))
  const columns = d.columns.filter((c) => known.has(c.var))
  return { ...d, columns, order: d.order && known.has(d.order.var) ? d.order : null }
}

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
  return mapBox(d, box, append({ kind: 'related', id: uid(), negate: false, path: [hop], vars: [nextVar(d, hop)], ops: [], items: [] }, join))
}

/** Ajoute un groupe vide (parenthèses) dans `box`. */
export function addGroup(d: Draft, box: Box, join: Op = 'and'): Draft {
  if (!canAdd(d) || !canNest(d, box)) return d
  return mapBox(d, box, append({ kind: 'group', id: uid(), negate: false, ops: [], items: [] }, join))
}

/** Allonge le chemin d'une condition liée (3 relations au plus) ; ses critères sont retirés (la classe sujet change). */
export function extendPath(d: Draft, id: string, hop: Hop): Draft {
  return prune(mapNode(d, id, (n) => (n.kind === 'related' && n.path.length < MAX_PATH_HOPS ? { ...n, path: [...n.path, hop], vars: [...n.vars, nextVar(d, hop)], ops: [], items: [] } : n)))
}

export function popHop(d: Draft, id: string): Draft {
  return prune(mapNode(d, id, (n) => (n.kind === 'related' && n.path.length > 1 ? { ...n, path: n.path.slice(0, -1), vars: n.vars.slice(0, -1), ops: [], items: [] } : n)))
}

/** Bascule ET / OU de la jointure `i` (entre l'élément i-1 et i) de `box`. */
export function toggleOp(d: Draft, box: Box, i: number): Draft {
  return mapBox(d, box, (ops, items) => [ops.map((o, k) => (k === i - 1 ? (o === 'and' ? 'or' : 'and') : o)), items])
}

/** Retire l'élément `id` de `box` ; la jointure qui le précédait (ou la suivante pour le premier) disparaît avec lui. */
export function remove(d: Draft, box: Box, id: string): Draft {
  return prune(mapBox(d, box, (ops, items) => {
    const i = items.findIndex((x) => x.id === id)
    if (i < 0) return [ops, items]
    const o = [...ops]
    o.splice(i === 0 ? 0 : i - 1, 1)
    return [o, items.filter((_, k) => k !== i)]
  }))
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
  const usable = new Set([v, ...linkedClasses(d).map((x) => x.var)])
  const shown = d.columns.filter((c) => usable.has(c.var))
  const order = d.order && usable.has(d.order.var) ? d.order : null
  const select = (shown.length ? shown : [{ var: v, property_iri: null, label: false }]).map((c) => ({ ...c }))
  const tree: Record<string, unknown> = { root: { var: v, class_iri: d.rootClass }, select, limit: d.limit, distinct: true, subclasses: d.subclasses }
  // une condition liée dont une colonne est affichée devient une jointure (la ligne montre l'élément qui remplit le critère) ; les
  // autres restent des EXISTS, qui ne multiplient pas les lignes
  const needed = new Set([...select.map((c) => c.var), ...(order ? [order.var] : [])].filter((x) => x !== v))
  const steps: Record<string, unknown>[] = []
  const logic: Record<string, unknown> = {}
  const touches = (n: RelatedNode): boolean => n.vars.some((x) => needed.has(x)) || (allAnd(n.ops) && n.items.some((x) => x.kind === 'related' && !x.negate && touches(x)))
  const emit = (from: string, ops: Op[], items: Node[]) => {
    const join = needed.size && allAnd(ops) ? items.filter((n): n is RelatedNode => n.kind === 'related' && !n.negate && touches(n)) : []
    const rest = join.length ? items.filter((n) => !join.includes(n as RelatedNode)) : items
    const g = groupTree(join.length ? rest.slice(1).map(() => 'and' as const) : ops, rest, false)
    if (g) logic[from] = g
    for (const n of join) {
      let at = from
      n.path.forEach((h, i) => { steps.push({ from_var: at, to_var: n.vars[i], ...h }); at = n.vars[i] })
      emit(at, n.ops, n.items)
    }
  }
  emit(v, d.ops, d.items)
  if (steps.length) tree.steps = steps
  if (Object.keys(logic).length) tree.logic = logic
  if (order) tree.order_by = [{ ...order }]
  if (labelLang) tree.label_lang = labelLang
  return tree
}

// ------------------------------------------------------------------------------------------------- depuis un arbre

/**
 * Brouillon tiré d'un arbre, si l'arbre a la forme que l'éditeur sait afficher (racine et `logic` de la racine, colonnes de la
 * racine, critères sans datatype ni langue imposés) ; sinon null (l'hôte peut l'ouvrir en SPARQL libre).
 */
export function fromTree(t: any, vocab: Vocabulary, linked?: Pick<LogicForm, 'vars' | 'select'>): Draft | null {
  if (!t || typeof t !== 'object' || !t.root?.class_iri || typeof t.root.var !== 'string') return null
  if ((t.steps ?? []).length || (t.filters ?? []).length) return null
  const v: string = t.root.var
  if (!vocab.classes.has(t.root.class_iri)) return null
  const logic = t.logic ?? {}
  if (Object.keys(logic).some((k) => k !== v)) return null
  const taken = new Set<string>([v, ...(linked ? [...linked.vars.values()].flat() : [])])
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
        kind: 'related', id: uid(), vars: [...(linked?.vars.get(c) ?? c.path.map((h: any) => { const x = varFor(h.to_class_iri ?? h.property_iri, taken); taken.add(x); return x }))], negate: Boolean(c.negate), ops: [...(w?.ops ?? [])], items,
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
  const known = varsOf(items, new Set([v]))
  const columns: Column[] = (linked?.select ?? t.select ?? []).map((s: any) => ({ var: s.var, property_iri: s.property_iri ?? null, label: Boolean(s.label) })).filter((c: Column) => !linked || known.has(c.var))
  if (columns.some((c) => !known.has(c.var) || (!linked && c.var !== v))) return null
  const ob = (t.order_by ?? [])[0]
  return {
    rootVar: v, rootClass: t.root.class_iri, ops: g ? [...(g.ops ?? [])] : [], items, columns,
    order: ob && ob.var === v ? { var: v, property_iri: ob.property_iri ?? null, desc: Boolean(ob.desc) } : null,
    limit: typeof t.limit === 'number' ? t.limit : 100, subclasses: Boolean(t.subclasses),
  }
}
