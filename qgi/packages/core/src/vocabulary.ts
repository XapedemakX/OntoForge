/**
 * Vocabulaire QGI : vue indexée et en lecture seule d'un document conforme à qgi/contracts/vocabulary.schema.json.
 * Référence Python : backend/ontoforge/queries/vocabulary.py::Vocabulary (mêmes règles, mêmes résultats).
 * L'ordre des listes du document est conservé : il départage certains choix (premier domaine, premier type d'un individu).
 */
import { ANALYSIS, OWL, RDFS, localName } from './text.js'
import { QgiError } from './errors.js'
import { pyStrip, sortedBy, sortedStr } from './py.js'
import { toAscii } from './text.js'

export type Iri = string
export type ValueKind = 'text' | 'number' | 'date' | 'boolean' | 'other'

export interface Effective { declared: boolean; approximate: boolean; all_of: Iri[]; any_of: Iri[][] }
export interface Entity { iri: Iri; labels: Record<string, string>; alt_labels?: Record<string, string[]> }
export interface ClassEntity extends Entity { parents?: Iri[]; known_individuals?: number }
export interface RelationEntity extends Entity {
  domain?: Iri[]; range?: Iri[]; inverse_of?: Iri | null; effective_domain?: Effective; effective_range?: Effective
}
export interface AttributeEntity extends Entity {
  domain?: Iri[]; datatype?: Iri | null; value_kind: ValueKind; filter_kinds: string[]; functional?: boolean; ranges?: Iri[]
  effective_domain?: Effective
}
export interface IndividualValue extends Entity { kind: 'individual'; types: Iri[] }
export interface LiteralValue { kind: 'literal'; value: string; property: Iri; lang?: string | null; source?: string }
export interface Edge { property: Iri; inverse: boolean; targets: Iri[]; targets_restricted?: boolean }
export interface Navigation {
  outgoing: Edge[]; incoming: Edge[]; attributes: Iri[]; subclasses?: Iri[]; attribute_kinds?: Record<Iri, ValueKind>
}
/** L75 : individus d'une classe chargés à la demande (forme `individual_set` du contrat). */
export interface IndividualItem { iri: Iri; labels: Record<string, string>; alt_labels?: Record<string, string[]> }
export interface IndividualSet { items: IndividualItem[]; total: number; complete: boolean; looked_up?: string[] }
interface IndividualIndex { src: IndividualSet; keys: Map<string, Iri[]>; items: Map<Iri, IndividualItem> }

/** Clé de rapprochement d'un mot tapé et d'un libellé d'individu (référence : `vocabulary.individual_key`) : NFC, ASCII, minuscules,
 *  suites de lettres et de chiffres séparées par une espace. Vide : jamais rapproché d'un individu. */
export function individualKey(text: string): string {
  return (toAscii(text.normalize('NFC')).toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')
}

export interface VocabularyDocument {
  contract_version: string
  source: { name: string; iri?: string | null; version?: string | null }
  languages: string[]
  prefixes: Record<string, Iri>
  classes: ClassEntity[]
  relations: RelationEntity[]
  attributes: AttributeEntity[]
  values: (IndividualValue | LiteralValue)[]
  datatypes?: Iri[]
  navigation: Record<Iri, Navigation>
  individuals?: Record<Iri, IndividualSet>
}

export interface TargetClasses {
  property: Iri; inverse: boolean; restricted: boolean; targets: { iri: Iri; label: string; direct: boolean }[]
}
export interface ClassEdge {
  iri: Iri; label: string; inverse: boolean; targets: { iri: Iri; direct: boolean }[]; targets_restricted: boolean
}
export interface DataProperty { iri: Iri; label: string; value_kind: string; synthetic?: boolean }
export interface ClassView { class: Iri; outgoing: ClassEdge[]; incoming: ClassEdge[]; data_properties: DataProperty[] }

/** Bornes de chargement (défense en profondeur ; le schéma borne aussi chaque liste à 4 000 entrées). */
export interface VocabularyLimits { maxBytes: number; maxEntries: number }
export const DEFAULT_VOCABULARY_LIMITS: VocabularyLimits = { maxBytes: 8 * 1024 * 1024, maxEntries: ANALYSIS.max_vocabulary }

const UNDECLARED: Effective = Object.freeze({ declared: false, approximate: false, all_of: [], any_of: [] }) as Effective

interface Shared {
  prefixes: Map<string, string>
  classes: Map<Iri, ClassEntity>
  relations: Map<Iri, RelationEntity>
  attributes: Map<Iri, AttributeEntity>
  individuals: Map<Iri, IndividualValue>
  literals: LiteralValue[]
  navigation: Map<Iri, Navigation>
  datatypes: Set<Iri>
  children: Map<Iri, Iri[]>
  desc: Map<Iri, Set<Iri>>
  /** caches par langue (index de l'analyse, vues de classes) */
  cache: Map<string, unknown>
}

function isObj(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x)
}

function list<T>(doc: Record<string, unknown>, key: string, max: number): T[] {
  const v = doc[key]
  if (v === undefined) return []
  if (!Array.isArray(v)) throw new QgiError('invalid-vocabulary', `${key} : liste attendue`)
  if (v.length > max) throw new QgiError('too-large', `${key} : ${v.length} entrées (au plus ${max})`)
  return v as T[]
}

function checkEntity(e: unknown, where: string): void {
  if (!isObj(e) || typeof e.iri !== 'string' || !e.iri) throw new QgiError('invalid-vocabulary', `${where} : entité sans IRI`)
}

/** Vue indexée d'un vocabulaire, pour une langue de libellés. */
export class Vocabulary {
  readonly doc: VocabularyDocument
  readonly lang: string
  private readonly s: Shared
  /** L75 : individus chargés par classe et leurs index (partagés entre langues d'une même vue) */
  readonly loaded: Record<Iri, IndividualSet>
  private readonly ikeys: Map<Iri, IndividualIndex>

  /**
   * Charge un document de vocabulaire. Contrôles légers de forme et de taille (le schéma complet est vérifié par
   * `validateVocabulary` de `@qgi/core/schema`, facultatif) ; aucun champ n'est réordonné.
   */
  constructor(doc: VocabularyDocument | Record<string, unknown>, lang = 'fr', limits: Partial<VocabularyLimits> = {}, shared?: Shared, ikeys?: Map<Iri, IndividualIndex>) {
    if (!isObj(doc)) throw new QgiError('invalid-vocabulary', 'document de vocabulaire : objet attendu')
    this.doc = doc as unknown as VocabularyDocument
    this.lang = lang
    this.s = shared ?? Vocabulary.build(doc, { ...DEFAULT_VOCABULARY_LIMITS, ...limits })
    const ind = (doc as Record<string, unknown>).individuals
    this.loaded = isObj(ind) ? (ind as Record<Iri, IndividualSet>) : {}
    this.ikeys = ikeys ?? new Map()
  }

  /** Lit un vocabulaire depuis un texte JSON, taille bornée (`maxBytes`, 8 Mio par défaut). */
  static fromJSON(text: string, lang = 'fr', limits: Partial<VocabularyLimits> = {}): Vocabulary {
    const lim = { ...DEFAULT_VOCABULARY_LIMITS, ...limits }
    if (text.length > lim.maxBytes) throw new QgiError('too-large', `vocabulaire de plus de ${lim.maxBytes} octets`)
    let doc: unknown
    try {
      doc = JSON.parse(text)
    } catch {
      throw new QgiError('invalid-vocabulary', 'vocabulaire : JSON illisible')
    }
    return new Vocabulary(doc as Record<string, unknown>, lang, lim)
  }

  private static build(doc: Record<string, unknown>, lim: VocabularyLimits): Shared {
    const max = lim.maxEntries
    const classes = new Map<Iri, ClassEntity>()
    for (const c of list<ClassEntity>(doc, 'classes', max)) {
      checkEntity(c, 'classes')
      classes.set(c.iri, c)
    }
    const children = new Map<Iri, Iri[]>()
    for (const [iri, c] of classes) {
      for (const p of c.parents ?? []) {
        const ch = children.get(p)
        if (ch) ch.push(iri)
        else children.set(p, [iri])
      }
    }
    const relations = new Map<Iri, RelationEntity>()
    for (const r of list<RelationEntity>(doc, 'relations', max)) {
      checkEntity(r, 'relations')
      relations.set(r.iri, r)
    }
    const attributes = new Map<Iri, AttributeEntity>()
    for (const a of list<AttributeEntity>(doc, 'attributes', max)) {
      checkEntity(a, 'attributes')
      attributes.set(a.iri, a)
    }
    const individuals = new Map<Iri, IndividualValue>()
    const literals: LiteralValue[] = []
    for (const v of list<IndividualValue | LiteralValue>(doc, 'values', max)) {
      if (!isObj(v)) throw new QgiError('invalid-vocabulary', 'values : objet attendu')
      if (v.kind === 'individual') {
        checkEntity(v, 'values')
        individuals.set((v as IndividualValue).iri, v as IndividualValue)
      } else if (v.kind === 'literal') literals.push(v as LiteralValue)
    }
    const prefixes = new Map<string, string>()
    if (isObj(doc.prefixes)) for (const [k, v] of Object.entries(doc.prefixes)) prefixes.set(k, v as string)
    const navigation = new Map<Iri, Navigation>()
    if (isObj(doc.navigation)) {
      const entries = Object.entries(doc.navigation)
      if (entries.length > max) throw new QgiError('too-large', `navigation : ${entries.length} classes (au plus ${max})`)
      for (const [k, v] of entries) navigation.set(k, v as Navigation)
    }
    return {
      prefixes, classes, relations, attributes, individuals, literals, navigation,
      datatypes: new Set(list<string>(doc, 'datatypes', max)), children, desc: new Map(), cache: new Map(),
    }
  }

  /** Même vocabulaire (index partagés), autre langue de libellés. */
  withLang(lang: string): Vocabulary {
    return lang === this.lang ? this : new Vocabulary(this.doc, lang, {}, this.s, this.ikeys)
  }

  // ---------------------------------------------------------------------------------------------- individus chargés (L75)

  /** Même vocabulaire (index partagés) enrichi des individus `loaded` (clé = IRI de classe). Ne modifie pas ce vocabulaire. */
  withIndividuals(loaded: Record<Iri, IndividualSet>): Vocabulary {
    const merged = { ...(this.doc.individuals ?? {}), ...loaded }
    return new Vocabulary({ ...this.doc, individuals: merged }, this.lang, {}, this.s, new Map(this.ikeys))
  }

  loadedSet(cls: Iri): IndividualSet | undefined {
    return Object.prototype.hasOwnProperty.call(this.loaded, cls) ? this.loaded[cls] : undefined
  }

  individualIndex(cls: Iri): IndividualIndex {
    const entry = Object.prototype.hasOwnProperty.call(this.loaded, cls) ? this.loaded[cls] : undefined
    if (entry === undefined) return { src: { items: [], total: 0, complete: false }, keys: new Map(), items: new Map() }
    const hit = this.ikeys.get(cls)
    if (hit && hit.src === entry) return hit
    const keys = new Map<string, Iri[]>()
    const items = new Map<Iri, IndividualItem>()
    for (const it of entry.items) {
      items.set(it.iri, it)
      for (const t of Vocabulary.terms(it, false)) {
        const k = individualKey(t)
        if (!k) continue
        const l = keys.get(k)
        if (!l) keys.set(k, [it.iri])
        else if (!l.includes(it.iri)) l.push(it.iri)
      }
    }
    const out = { src: entry, keys, items }
    this.ikeys.set(cls, out)
    return out
  }

  /** Individus chargés de `cls` dont un libellé a la même clé que `text` : [{iri, label}]. */
  individualCandidates(cls: Iri, text: string): { iri: Iri; label: string }[] {
    const k = individualKey(text)
    if (!k) return []
    const ix = this.individualIndex(cls)
    return (ix.keys.get(k) ?? []).map((i) => ({ iri: i, label: this.itemLabel(ix.items.get(i) as IndividualItem) }))
  }

  itemLabel(e: IndividualItem): string {
    const labels = e.labels ?? {}
    return labels[this.lang] || labels.en || labels[''] || Object.values(labels)[0] || localName(e.iri)
  }

  get prefixes(): Map<string, string> { return this.s.prefixes }
  get classes(): Map<Iri, ClassEntity> { return this.s.classes }
  get relations(): Map<Iri, RelationEntity> { return this.s.relations }
  get attributes(): Map<Iri, AttributeEntity> { return this.s.attributes }
  get individuals(): Map<Iri, IndividualValue> { return this.s.individuals }
  get literals(): LiteralValue[] { return this.s.literals }
  get navigation(): Map<Iri, Navigation> { return this.s.navigation }
  get datatypes(): Set<Iri> { return this.s.datatypes }

  /** Cache interne par clé (index de l'analyse par langue). */
  cached<T>(key: string, make: () => T): T {
    const k = key + '\u0000' + this.lang
    if (!this.s.cache.has(k)) this.s.cache.set(k, make())
    return this.s.cache.get(k) as T
  }

  // ---------------------------------------------------------------------------------------------- libellés

  entity(iri: Iri): Entity | undefined {
    return this.classes.get(iri) ?? this.relations.get(iri) ?? this.attributes.get(iri) ?? this.individuals.get(iri)
  }

  /** Libellé dans `lang`, sinon en, sinon sans langue, sinon le premier ; sinon le nom local. */
  label(iri: Iri): string {
    for (const coll of [this.classes, this.relations, this.attributes, this.individuals] as Map<Iri, Entity>[]) {
      const e = coll.get(iri)
      const labels = e ? e.labels : undefined
      if (labels && Object.keys(labels).length) {
        return labels[this.lang] || labels.en || labels[''] || Object.values(labels)[0]
      }
    }
    return localName(iri)
  }

  /** Termes de recherche d'une entité : libellés (toutes langues), nom local, libellés alternatifs ; sans doublon ni vide. */
  static terms(e: Entity, withLocal = true): string[] {
    const ts = [...Object.values(e.labels ?? {}), ...(withLocal ? [localName(e.iri)] : [])]
    for (const xs of Object.values(e.alt_labels ?? {})) ts.push(...xs)
    return Array.from(new Set(ts.filter((t) => t && pyStrip(t) !== '')))
  }

  // ---------------------------------------------------------------------------------------------- hiérarchie

  ancestors(c: Iri): Iri[] {
    const seen: Iri[] = []
    const stack = [...(this.classes.get(c)?.parents ?? [])]
    while (stack.length) {
      const p = stack.pop() as Iri
      if (seen.includes(p) || p === OWL + 'Thing') continue
      seen.push(p)
      const pc = this.classes.get(p)
      if (pc) stack.push(...(pc.parents ?? []))
    }
    return seen
  }

  up(c: Iri): Set<Iri> {
    return this.classes.has(c) ? new Set([c, ...this.ancestors(c)]) : new Set([c])
  }

  down(c: Iri): Set<Iri> {
    let d = this.s.desc.get(c)
    if (!d) {
      const out: Iri[] = []
      const stack = [...(this.s.children.get(c) ?? [])]
      while (stack.length) {
        const x = stack.pop() as Iri
        if (!out.includes(x)) {
          out.push(x)
          stack.push(...(this.s.children.get(x) ?? []))
        }
      }
      d = new Set([c, ...out])
      this.s.desc.set(c, d)
    }
    return d
  }

  // ---------------------------------------------------------------------------------------------- domaines et portées effectifs

  effective(p: Iri, side: 'domain' | 'range'): Effective {
    const e = (this.relations.get(p) ?? this.attributes.get(p)) as (RelationEntity & AttributeEntity) | undefined
    if (!e) return UNDECLARED
    const eff = side === 'domain' ? e.effective_domain : e.effective_range
    if (eff === undefined || eff === null) {
      const own = [...((side === 'domain' ? e.domain : e.range) ?? [])]
      return { declared: own.length > 0, approximate: false, all_of: own, any_of: [] }
    }
    return eff
  }

  /** true / false si le domaine (out) ou la portée (in) effectifs sont déclarés ; null sinon (indéterminé). */
  applies(p: Iri, c: Iri, direction: 'out' | 'in' = 'out'): boolean | null {
    const eff = this.effective(p, direction === 'out' ? 'domain' : 'range')
    if (!eff.declared) return null
    if (eff.approximate) return true
    const up = this.up(c)
    return eff.all_of.every((x) => up.has(x)) && eff.any_of.every((u) => u.some((x) => up.has(x)))
  }

  private ends(p: Iri, side: 'domain' | 'range'): [Iri[], boolean] {
    const eff = this.effective(p, side)
    if (!eff.declared || eff.approximate) return [[], false]
    const sets: Set<Iri>[] = [...eff.all_of.map((x) => this.down(x))]
    for (const us of eff.any_of) {
      const u = new Set<Iri>()
      for (const x of us) for (const y of this.down(x)) u.add(y)
      sets.push(u)
    }
    if (!sets.length) return [[], true]
    const inter = [...sets[0]].filter((x) => sets.every((s) => s.has(x)))
    return [sortedStr(inter), true]
  }

  isDirect(p: Iri, c: Iri, inverse: boolean): boolean {
    const eff = this.effective(p, inverse ? 'domain' : 'range')
    return eff.all_of.includes(c) || eff.any_of.some((u) => u.includes(c))
  }

  private edge(c: Iri | null, p: Iri, inverse: boolean): Edge | undefined {
    const nav = c ? this.navigation.get(c) : undefined
    if (!nav) return undefined
    return (inverse ? nav.incoming : nav.outgoing)?.find((e) => e.property === p && e.inverse === inverse)
  }

  /** Classes de l'autre extrémité de `p` depuis `fromClass`. */
  targetClasses(p: Iri, fromClass: Iri | null, inverse = false): TargetClasses {
    const edge = this.edge(fromClass, p, inverse)
    let cands: Iri[]
    let restricted: boolean
    if (edge) {
      cands = [...edge.targets]
      restricted = Boolean(edge.targets_restricted)
    } else {
      ;[cands, restricted] = this.ends(p, inverse ? 'domain' : 'range')
      if (!restricted) cands = sortedStr(this.classes.keys())
    }
    return { property: p, inverse, restricted, targets: cands.map((x) => ({ iri: x, label: this.label(x), direct: this.isDirect(p, x, inverse) })) }
  }

  // ---------------------------------------------------------------------------------------------- navigation d'une classe

  /** Relations sortantes et entrantes, attributs filtrables (avec leur type de valeur pour cette classe) et libellé
   * synthétique, triés par (libellé en minuscules, IRI). Erreur `unknown-class` si la classe ou sa navigation manque
   * (comportement de la référence, `KeyError`). */
  forClass(c: Iri): ClassView {
    return this.cached('for_class\u0000' + c, () => this.computeForClass(c))
  }

  private computeForClass(c: Iri): ClassView {
    const nav = this.classes.has(c) ? this.navigation.get(c) : undefined
    if (!nav) throw new QgiError('unknown-class', `classe absente du vocabulaire ou de sa navigation : ${c}`)
    const edges = (es: Edge[]): ClassEdge[] => es.map((e) => ({
      iri: e.property, label: this.label(e.property), inverse: e.inverse,
      targets: e.targets.map((t) => ({ iri: t, direct: this.isDirect(e.property, t, e.inverse) })),
      targets_restricted: Boolean(e.targets_restricted),
    }))
    const kinds = nav.attribute_kinds ?? {}
    const datas: DataProperty[] = (nav.attributes ?? []).map((a) => ({
      iri: a, label: this.label(a), value_kind: kinds[a] || (this.attributes.get(a)?.value_kind ?? 'other'),
    }))
    datas.push({ iri: RDFS + 'label', label: this.lang === 'fr' ? 'libellé' : 'label', value_kind: 'text', synthetic: true })
    const key = (e: { label: string; iri: Iri }) => [e.label.toLowerCase(), e.iri]
    return {
      class: c,
      outgoing: sortedBy(edges(nav.outgoing ?? []), key),
      incoming: sortedBy(edges(nav.incoming ?? []), key),
      data_properties: sortedBy(datas, key),
    }
  }

  // ---------------------------------------------------------------------------------------------- attributs

  attributeRanges(p: Iri): Iri[] {
    const a = this.attributes.get(p)
    if (a?.ranges && a.ranges.length) return [...a.ranges]
    return a?.datatype ? [a.datatype] : []
  }

  attributeKind(p: Iri): string {
    return this.attributes.get(p)?.value_kind ?? 'other'
  }

  /** Domaine déclaré d'une relation ou d'un attribut (`["domain"]` de la référence : erreur si le champ manque). */
  declaredDomain(p: Iri, kind: 'relation' | 'attribute'): Iri[] {
    const e = kind === 'relation' ? this.relations.get(p) : this.attributes.get(p)
    if (!e || !Array.isArray(e.domain)) throw new QgiError('invalid-vocabulary', `domaine absent : ${p}`)
    return e.domain
  }
}

