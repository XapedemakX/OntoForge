/**
 * L84 : « Aller à la recherche guidée » depuis la barre libre. L'analyse d'une phrase (`parse`) rend un arbre à étapes
 * (`steps` + `filters`, jointures) ; la recherche guidée du composant édite la forme `logic[racine]` de L69 (critères ET / OU,
 * conditions sur une classe liée en `EXISTS`). Cette fonction réécrit le premier dans la seconde, sans toucher au vocabulaire.
 *
 * Même ensemble de valeurs distinctes de la racine (vérifié en exécution sur les fixtures, test `logicform` du cœur), avec trois
 * différences assumées et comptées dans `dropped` :
 * - colonnes et tri sur une classe liée : retirés (la recherche guidée ne montre que des colonnes de la racine) ;
 * - étapes facultatives (`optional`) et leur sous-arbre : retirées (elles n'ajoutent que des colonnes, jamais de contrainte) ;
 * - plusieurs critères sur le même attribut d'une même variable : en `logic`, chacun porte sur une valeur quelconque de
 *   l'attribut (`EXISTS` séparés), en étapes sur la même valeur ; identique pour un attribut à une seule valeur.
 * Renvoie null si l'arbre est invalide ou si la forme `logic` dépasse les bornes (profondeur, nombre de critères, chemin).
 */
import { MAX_PATH_HOPS, validateTree, type Cond, type Filter, type PathHop, type QueryTree, type Step } from './tree.js'

export interface LogicForm {
  tree: QueryTree
  /** colonnes et tris retirés (variables autres que la racine), étapes facultatives retirées */
  dropped: { columns: number; order: number; optional: number }
  /** variable de chaque saut des conditions liées, et colonnes demandées (toutes variables) : l'éditeur peut les garder affichées */
  vars: ReadonlyMap<Cond, readonly string[]>
  select: QueryTree['select']
}

const group = (items: Cond[], negate = false): Cond => ({
  type: 'group', ops: items.slice(1).map(() => 'and' as const), items, negate, filter: null, path: [], where: null,
})
// VALUES (as_values) n'a pas d'équivalent dans une expression : même ensemble par IN
const filterCond = (f: Filter): Cond => ({ type: 'filter', ops: [], items: [], negate: false, filter: { ...f, as_values: false }, path: [], where: null })
const hop = (s: Step): PathHop => ({ property_iri: s.property_iri, inverse: s.inverse, to_class_iri: s.to_class_iri })

/** Réécrit `steps` / `filters` / `logic` en `logic[racine]` seul ; null si impossible. Un arbre déjà sans étape ni filtre est rendu tel quel. */
export function stepsToLogic(input: unknown): LogicForm | null {
  let q: QueryTree
  try {
    q = validateTree(input)
  } catch {
    return null
  }
  const root = q.root.var
  if (!q.steps.length && !q.filters.length && Object.keys(q.logic).every((v) => v === root)) {
    return { tree: q, dropped: { columns: 0, order: 0, optional: 0 }, vars: new Map(), select: q.select }
  }
  const vars = new Map<Cond, readonly string[]>()
  const named = (c: Cond, v: string[]): Cond => { vars.set(c, v); return c }
  const kids = new Map<string, Step[]>()
  for (const s of q.steps) kids.set(s.from_var, [...(kids.get(s.from_var) ?? []), s])
  const dropped = new Set<string>()
  const drop = (v: string): void => {
    dropped.add(v)
    for (const c of kids.get(v) ?? []) drop(c.to_var)
  }
  let optional = 0
  for (const s of q.steps) {
    if (s.optional && !dropped.has(s.to_var)) {
      optional += 1
      drop(s.to_var)
    }
  }
  const live = (v: string): Step[] => (kids.get(v) ?? []).filter((s) => !dropped.has(s.to_var))
  const own = (v: string): Cond[] => {
    const out: Cond[] = q.filters.filter((f) => f.var === v).map(filterCond)
    const g = q.logic[v]
    if (g && g.items.length) {
      if (!g.negate && g.ops.every((o) => o === 'and')) out.push(...g.items)
      else out.push(g)
    }
    return out
  }
  const conds = (v: string): Cond[] => [...own(v), ...live(v).map(related)]
  // un seul groupe non nié (ET / OU de L69) : gardé tel quel, sans niveau de plus
  const whereOf = (items: Cond[]): Cond => (items.length === 1 && items[0].type === 'group' && !items[0].negate ? items[0] : group(items))
  function related(s: Step): Cond {
    const path = [hop(s)]
    if (s.negated) return named({ type: 'related', ops: [], items: [], negate: true, filter: null, path, where: null }, [s.to_var])
    let v = s.to_var
    const names = [v]
    // chaîne sans critère intermédiaire : un seul chemin (moins de niveaux d'imbrication)
    for (;;) {
      const next = live(v)
      if (path.length >= MAX_PATH_HOPS || own(v).length || next.length !== 1 || next[0].negated) break
      path.push(hop(next[0]))
      v = next[0].to_var
      names.push(v)
    }
    const items = conds(v)
    return named({ type: 'related', ops: [], items: [], negate: false, filter: null, path, where: items.length ? whereOf(items) : null }, names)
  }
  const items = conds(root)
  const select = q.select.filter((x) => x.var === root)
  const order = q.order_by.filter((x) => x.var === root)
  const out: QueryTree = {
    ...q, steps: [], filters: [], logic: items.length ? { [root]: whereOf(items) } : {}, select, order_by: order,
  }
  try {
    validateTree(out)
  } catch {
    return null
  }
  // sélection vide = toutes les variables : celles des classes liées disparaissent
  const allBefore = q.select.length ? q.select.length : 1 + q.steps.filter((s) => !s.negated).length
  const allAfter = select.length ? select.length : 1
  const all = q.select.length ? q.select : [q.root.var, ...q.steps.filter((s) => !s.negated).map((s) => s.to_var)].map((v) => ({ var: v, property_iri: null, label: false }))
  return { tree: out, vars, select: all, dropped: { columns: allBefore - allAfter, order: q.order_by.length - order.length, optional } }
}
