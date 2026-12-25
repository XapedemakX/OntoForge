/**
 * Initialisation depuis un endpoint SPARQL : lit le schéma déclaré (OWL, RDFS) ET l'usage réel des données, puis produit un
 * vocabulaire conforme à vocabulary.schema.json. C'est ce qui permet de déployer QGI avec une seule adresse.
 *
 * Principes
 * - Chaque requête est bornée (LIMIT, délai) et facultative : si une étape échoue, l'initialisation continue avec ce qu'elle a et
 *   le dit dans `report.warnings`. Seuls la connexion et l'absence totale de classe sont bloquantes.
 * - Une déclaration l'emporte sur l'observation. Sans domaine ni portée déclarés, on observe un échantillon d'individus par classe ;
 *   ce qui est observé n'est présenté comme une RÈGLE (domaine effectif) que si TOUS les individus de toutes les classes ont été lus.
 *   Sinon c'est seulement une piste de navigation : une relation rare n'est jamais déclarée impossible à cause de l'échantillon.
 * - Les réponses de la source sont non fiables : IRI validées, libellés nettoyés et bornés, aucun texte reçu n'entre dans une requête.
 * Pas de raisonneur : super-propriétés, inverses et unions simples seulement, comme l'export d'OntoForge.
 */
import { QgiError } from './errors.js'
import type { Executor, Row, SignalLike } from './executor.js'
import { SKOS_ALT, SKOS_PREF, cleanLabel, goodIri, isNameish, parseLabelRows } from './individuals.js'
import { CONTRACT_VERSION } from './parse.js'
import { sortedStr } from './py.js'
import { OWL, RDF, RDFS, SKOS, XSD, localName } from './text.js'
import { KINDS } from './tree.js'
import type { AttributeEntity, ClassEntity, Edge, Effective, IndividualValue, LiteralValue, Navigation, RelationEntity, ValueKind, VocabularyDocument } from './vocabulary.js'

export type InitStep = 'connect' | 'classes' | 'properties' | 'usage' | 'labels' | 'values' | 'build'
export const INIT_STEPS: readonly InitStep[] = ['connect', 'classes', 'properties', 'usage', 'labels', 'values', 'build']
export interface InitProgress { step: InitStep; done: number; total: number }
export type InitWarningCode =
  | 'step-failed' | 'classes-truncated' | 'properties-truncated' | 'usage-partial' | 'counts-missing' | 'no-instances' | 'no-declared-schema'
  | 'time-budget' | 'labels-missing'
export interface InitWarning { code: InitWarningCode; step: InitStep; detail?: string | number }

export interface IntrospectOptions {
  /** nom affiché de la source */
  name?: string
  /** classes gardées au plus (les plus peuplées d'abord) */
  maxClasses?: number
  maxProperties?: number
  /** individus lus par classe pour observer l'usage */
  sample?: number
  /** classes échantillonnées au plus */
  sampleClasses?: number
  /** attributs textuels dont on cherche une petite liste de valeurs (« diesel », « essence ») */
  valueAttributes?: number
  maxValues?: number
  /** une classe d'au plus ce nombre d'individus est une liste de référence (énergies, marques, statuts) : ses individus sont lus d'avance */
  listSize?: number
  /** requêtes en parallèle */
  concurrency?: number
  /** délai d'une requête, et budget total au-delà duquel les étapes facultatives sont sautées */
  timeoutMs?: number
  budgetMs?: number
  /** IRI de classes ou d'espaces de noms à ignorer (préfixe) */
  exclude?: string[]
  signal?: SignalLike
  onProgress?: (p: InitProgress) => void
  now?: () => number
}

export interface InitReport {
  classes: number; relations: number; attributes: number; values: number
  /** individus typés de la source, si comptés */
  instances: number | null
  sampled_classes: number
  /** tous les individus ont été lus : domaines et portées observés sont complets */
  exhaustive: boolean
  requests: number; duration_ms: number; latency_ms: number
  warnings: InitWarning[]
}

const SYSTEM = [RDF, RDFS, OWL, XSD, 'http://www.w3.org/ns/shacl#', 'http://www.openlinksw.com/schemas/', 'http://www.w3.org/ns/sparql-service-description#', 'http://www.ontotext.com/', 'http://jena.apache.org/', 'http://jena.hpl.hp.com/']
/** Propriétés de libellé et d'annotation, gérées à part. */
const ANNOTATIONS = new Set([SKOS_PREF, SKOS_ALT, SKOS + 'hiddenLabel', SKOS + 'definition', SKOS + 'note', SKOS + 'inScheme'])
const WELL_KNOWN: Record<string, string> = {
  'http://xmlns.com/foaf/0.1/': 'foaf', 'http://purl.org/dc/terms/': 'dcterms', 'http://purl.org/dc/elements/1.1/': 'dc', 'http://schema.org/': 'schema',
  'https://schema.org/': 'schema', [SKOS]: 'skos', 'http://www.w3.org/ns/prov#': 'prov', 'http://www.w3.org/ns/org#': 'org', 'http://www.w3.org/ns/dcat#': 'dcat',
  'http://www.w3.org/2006/time#': 'time', 'http://www.w3.org/2003/01/geo/wgs84_pos#': 'geo', 'http://www.opengis.net/ont/geosparql#': 'geosparql',
  'http://dbpedia.org/ontology/': 'dbo', 'http://dbpedia.org/property/': 'dbp', 'http://www.wikidata.org/prop/direct/': 'wdt', 'http://www.wikidata.org/entity/': 'wd',
  'http://www.w3.org/ns/sosa/': 'sosa', 'http://www.w3.org/ns/ssn/': 'ssn', 'http://www.w3.org/2006/vcard/ns#': 'vcard',
}
const NUMERIC = new Set(['integer', 'int', 'long', 'short', 'byte', 'decimal', 'float', 'double', 'nonNegativeInteger', 'positiveInteger', 'negativeInteger', 'nonPositiveInteger', 'unsignedInt', 'unsignedLong'].map((x) => XSD + x))
const TEXT = new Set([...['string', 'normalizedString', 'token', 'anyURI', 'language'].map((x) => XSD + x), RDF + 'langString', RDFS + 'Literal'])
const DATE = new Set(['date', 'dateTime', 'dateTimeStamp', 'gYear', 'gYearMonth', 'time'].map((x) => XSD + x))
const BNODE = 'urn:qgi:bnode'
const IRI_MARK = 'urn:qgi:iri'

export function valueKind(dt: string | null): ValueKind {
  if (dt === null || TEXT.has(dt)) return 'text'
  return NUMERIC.has(dt) ? 'number' : DATE.has(dt) ? 'date' : dt === XSD + 'boolean' ? 'boolean' : 'other'
}

const PX = `PREFIX rdf: <${RDF}>\nPREFIX rdfs: <${RDFS}>\nPREFIX owl: <${OWL}>\n`
/** Requêtes du schéma (constantes : aucun texte venu de la source). Exportées pour les tests et la documentation. */
export const INIT_QUERIES = {
  connect: 'ASK { ?s ?p ?o }',
  namedGraphs: 'ASK { GRAPH ?g { ?s ?p ?o } }',
  declaredClasses: (n: number, off = 0) => PX + `SELECT DISTINCT ?c WHERE { VALUES ?t { owl:Class rdfs:Class } ?c a ?t . FILTER(isIRI(?c)) } ORDER BY ?c LIMIT ${n} OFFSET ${off}`,
  usedClasses: (n: number) => `SELECT ?c (COUNT(?s) AS ?n) WHERE { ?s a ?c . FILTER(isIRI(?c)) } GROUP BY ?c ORDER BY DESC(?n) ?c LIMIT ${n}`,
  usedClassesPlain: (n: number) => `SELECT DISTINCT ?c WHERE { ?s a ?c . FILTER(isIRI(?c)) } LIMIT ${n}`,
  parents: (n: number, off = 0) => PX + `SELECT DISTINCT ?c ?x WHERE { ?c rdfs:subClassOf ?x . FILTER(isIRI(?c) && isIRI(?x) && ?c != ?x) } ORDER BY ?c ?x LIMIT ${n} OFFSET ${off}`,
  declaredProperties: (n: number, off = 0) => PX + 'SELECT DISTINCT ?p ?t WHERE { VALUES ?t { owl:ObjectProperty owl:DatatypeProperty owl:FunctionalProperty owl:AnnotationProperty owl:TransitiveProperty owl:SymmetricProperty owl:InverseFunctionalProperty rdf:Property } '
    + `?p a ?t . FILTER(isIRI(?p)) } ORDER BY ?p ?t LIMIT ${n} OFFSET ${off}`,
  links: (n: number, off = 0) => PX + `SELECT DISTINCT ?p ?l ?x WHERE { VALUES ?l { rdfs:domain rdfs:range rdfs:subPropertyOf owl:inverseOf } ?p ?l ?x . FILTER(isIRI(?p) && isIRI(?x)) } ORDER BY ?p ?l ?x LIMIT ${n} OFFSET ${off}`,
  unions: (n: number) => PX + `SELECT DISTINCT ?p ?l ?d ?x WHERE { VALUES ?l { rdfs:domain rdfs:range } ?p ?l ?d . ?d owl:unionOf/rdf:rest*/rdf:first ?x . FILTER(isIRI(?p) && isIRI(?x)) } LIMIT ${n}`,
  expressions: (n: number) => PX + `SELECT DISTINCT ?p ?l WHERE { VALUES ?l { rdfs:domain rdfs:range } ?p ?l ?d . FILTER(isIRI(?p) && isBlank(?d)) FILTER NOT EXISTS { ?d owl:unionOf ?u } } LIMIT ${n}`,
  usage: (cls: string, sample: number, n: number) => `SELECT ?p ?k ?tc (COUNT(*) AS ?n) WHERE { { SELECT DISTINCT ?s WHERE { ?s a <${cls}> } LIMIT ${sample} } ?s ?p ?o . OPTIONAL { ?o a ?tc . FILTER(isIRI(?tc)) } `
    + `BIND(IF(isLiteral(?o), DATATYPE(?o), IF(isIRI(?o), <${IRI_MARK}>, <${BNODE}>)) AS ?k) } GROUP BY ?p ?k ?tc LIMIT ${n}`,
  labels: (iris: readonly string[], n: number) => `SELECT ?s ?p ?l WHERE { VALUES ?s { ${iris.map((i) => `<${i}>`).join(' ')} } VALUES ?p { <${RDFS}label> <${SKOS_PREF}> <${SKOS_ALT}> } ?s ?p ?l . FILTER(isLiteral(?l)) } LIMIT ${n}`,
  members: (cls: string, props: readonly string[], n: number) => `SELECT ?s ?p ?l WHERE { ?s a <${cls}> . FILTER(isIRI(?s)) OPTIONAL { VALUES ?p { ${props.map((i) => `<${i}>`).join(' ')} } ?s ?p ?l . FILTER(isLiteral(?l)) } } LIMIT ${n}`,
  values: (prop: string, n: number) => `SELECT DISTINCT ?v WHERE { ?s <${prop}> ?v . FILTER(isLiteral(?v)) } LIMIT ${n}`,
}

interface Prop {
  iri: string; types: Set<string>; domain: Set<string>; range: Set<string>; supers: Set<string>; inverse: string | null
  unions: { domain: string[][]; range: string[][] }; expr: { domain: boolean; range: boolean }
  /** observé : classe source -> classes cibles ; genres de valeur -> nombre */
  seen: Map<string, Set<string>>; kinds: Map<string, number>
}

const iriOf = (r: Row, k: string): string | null => (r[k]?.type === 'uri' && goodIri(r[k].value) ? r[k].value : null)
const isSystem = (iri: string, extra: readonly string[]): boolean => SYSTEM.some((s) => iri.startsWith(s)) || extra.some((s) => iri.startsWith(s))

/** Lit la source et rend un vocabulaire prêt à l'emploi avec son rapport. */
export async function introspect(ex: Executor, o: IntrospectOptions = {}): Promise<{ vocabulary: VocabularyDocument; report: InitReport }> {
  const now = o.now ?? (() => Date.now())
  const t0 = now()
  const maxClasses = clamp(o.maxClasses, 500, 1, 4000)
  const maxProps = clamp(o.maxProperties, 1000, 1, 4000)
  const sample = clamp(o.sample, 200, 1, 5000)
  const sampleClasses = clamp(o.sampleClasses, 80, 0, 1000)
  const conc = clamp(o.concurrency, 4, 1, 16)
  const timeoutMs = clamp(o.timeoutMs, 15_000, 500, 300_000)
  const budget = clamp(o.budgetMs, 60_000, 1000, 3_600_000)
  const exclude = (o.exclude ?? []).filter((x) => typeof x === 'string' && x)
  const maxValues = clamp(o.maxValues, 20, 1, 50)
  const ROWS = 5000
  const warnings: InitWarning[] = []
  const warn = (code: InitWarningCode, step: InitStep, detail?: string | number) => {
    if (!warnings.some((w) => w.code === code && w.step === step)) warnings.push(detail === undefined ? { code, step } : { code, step, detail })
  }
  let requests = 0
  const progress = (step: InitStep, done: number, total: number) => o.onProgress?.({ step, done, total })
  const run = async (q: string, limit = ROWS) => {
    if (o.signal?.aborted) throw o.signal.reason ?? new QgiError('internal', 'Initialisation annulée.')
    requests++
    return ex.run(q, { limit, timeoutMs, signal: o.signal })
  }
  const late = () => now() - t0 > budget
  /** Étape facultative : null et un avertissement en cas d'échec. */
  const soft = async (step: InitStep, q: string, limit = ROWS) => {
    if (late()) { warn('time-budget', step); return null }
    try { return await run(q, limit) } catch (e) {
      if (o.signal?.aborted) throw e
      warn('step-failed', step, e instanceof QgiError ? e.code : 'internal')
      return null
    }
  }
  /** Toutes les pages d'une requête triée, dans la limite de `max` lignes. Une source peut plafonner ses réponses en silence :
   * on continue tant qu'une page n'est pas vide. */
  const paged = async (step: InitStep, q: (n: number, off: number) => string, max: number) => {
    const rows: Row[] = []
    for (let off = 0; off < max;) {
      const r = await soft(step, q(Math.min(ROWS, max - off), off))
      if (!r) return { rows, complete: false }
      rows.push(...r.rows)
      if (!r.rows.length) return { rows, complete: true }
      off += r.rows.length
    }
    return { rows, complete: false }
  }

  // --- connexion : bloquante
  progress('connect', 0, 1)
  const t1 = now()
  const ok = await run(INIT_QUERIES.connect)
  const latency = now() - t1
  if (ok.boolean === false) {
    const g = await soft('connect', INIT_QUERIES.namedGraphs)
    throw new QgiError('invalid-vocabulary', g?.boolean
      ? 'La source répond, mais son graphe par défaut est vide : les données sont dans des graphes nommés. Activer l’union des graphes par défaut côté serveur.'
      : 'La source répond, mais elle est vide.')
  }
  progress('connect', 1, 1)

  // --- classes déclarées et utilisées
  progress('classes', 0, 3)
  const declared = new Set<string>()
  const dc = await paged('classes', INIT_QUERIES.declaredClasses, maxClasses * 2 + 50)
  for (const r of dc.rows) { const c = iriOf(r, 'c'); if (c && !isSystem(c, exclude)) declared.add(c) }
  progress('classes', 1, 3)
  const counts = new Map<string, number>()
  let used: string[] = []
  let counted = false
  let used0 = await soft('classes', INIT_QUERIES.usedClasses(maxClasses + 50))
  if (used0) counted = true
  else {
    warn('counts-missing', 'classes')
    used0 = await soft('classes', INIT_QUERIES.usedClassesPlain(maxClasses + 50))
  }
  for (const r of used0?.rows ?? []) {
    const c = iriOf(r, 'c')
    if (!c || isSystem(c, exclude)) continue
    used.push(c)
    const n = Number(r.n?.value)
    if (counted && Number.isInteger(n) && n >= 0) counts.set(c, n)
  }
  progress('classes', 2, 3)
  const parents = new Map<string, Set<string>>()
  for (const r of (await paged('classes', INIT_QUERIES.parents, 20_000)).rows) {
    const c = iriOf(r, 'c')
    const x = iriOf(r, 'x')
    if (c && x && c !== x && !isSystem(c, exclude)) add(parents, c, x)
  }
  let classIris = [...used, ...sortedStr([...declared, ...parents.keys()].filter((c) => !counts.has(c) && !used.includes(c)))]
  classIris = [...new Set(classIris)]
  if (!classIris.length) throw new QgiError('invalid-vocabulary', 'Aucune classe trouvée : ni classe déclarée (owl:Class, rdfs:Class), ni individu typé (rdf:type).')
  if (classIris.length > maxClasses || used0?.truncated) warn('classes-truncated', 'classes', classIris.length)
  classIris = classIris.slice(0, maxClasses)
  const classes = new Set(classIris)
  used = used.filter((c) => classes.has(c))
  if (!declared.size) warn('no-declared-schema', 'classes')
  if (!used.length) warn('no-instances', 'classes')
  progress('classes', 3, 3)

  // --- propriétés déclarées
  progress('properties', 0, 4)
  const props = new Map<string, Prop>()
  const prop = (iri: string): Prop => {
    let p = props.get(iri)
    if (!p) props.set(iri, (p = { iri, types: new Set(), domain: new Set(), range: new Set(), supers: new Set(), inverse: null, unions: { domain: [], range: [] }, expr: { domain: false, range: false }, seen: new Map(), kinds: new Map() }))
    return p
  }
  const usable = (p: string | null): p is string => p !== null && !isSystem(p, exclude) && !ANNOTATIONS.has(p)
  for (const r of (await paged('properties', INIT_QUERIES.declaredProperties, maxProps * 3)).rows) {
    const p = iriOf(r, 'p')
    const t = iriOf(r, 't')
    if (usable(p) && t) prop(p).types.add(t)
  }
  progress('properties', 1, 4)
  for (const r of (await paged('properties', INIT_QUERIES.links, 20_000)).rows) {
    const p = iriOf(r, 'p')
    const l = iriOf(r, 'l')
    const x = iriOf(r, 'x')
    if (!usable(p) || !l || !x) continue
    if (l === RDFS + 'domain') { if (x !== OWL + 'Thing' && x !== RDFS + 'Resource') prop(p).domain.add(x) }
    else if (l === RDFS + 'range') { if (x !== OWL + 'Thing' && x !== RDFS + 'Resource') prop(p).range.add(x) }
    else if (l === RDFS + 'subPropertyOf') { if (x !== p && usable(x)) prop(p).supers.add(x) }
    else if (l === OWL + 'inverseOf' && usable(x) && x !== p) prop(p).inverse ??= x
  }
  progress('properties', 2, 4)
  const un = await soft('properties', INIT_QUERIES.unions(ROWS))
  const groups = new Map<string, { p: string; side: 'domain' | 'range'; xs: string[] }>()
  for (const r of un?.rows ?? []) {
    const p = iriOf(r, 'p')
    const x = iriOf(r, 'x')
    if (!usable(p) || !x || !r.d) continue
    const side = r.l?.value === RDFS + 'domain' ? 'domain' as const : 'range' as const
    const k = [p, side, r.d.value].join(' ')
    const g = groups.get(k) ?? { p, side, xs: [] }
    if (!g.xs.includes(x)) g.xs.push(x)
    groups.set(k, g)
  }
  for (const g of groups.values()) prop(g.p).unions[g.side].push(sortedStr(g.xs))
  progress('properties', 3, 4)
  const exq = await soft('properties', INIT_QUERIES.expressions(ROWS))
  for (const r of exq?.rows ?? []) {
    const p = iriOf(r, 'p')
    if (usable(p)) prop(p).expr[r.l?.value === RDFS + 'domain' ? 'domain' : 'range'] = true
  }
  progress('properties', 4, 4)

  // --- usage réel : un échantillon d'individus par classe
  const toSample = used.slice(0, sampleClasses)
  let sampled = 0
  let exhaustive = used.length > 0 && counted && toSample.length === used.length && !used0?.truncated
  progress('usage', 0, toSample.length)
  await pool(toSample, conc, async (c) => {
    const r = await soft('usage', INIT_QUERIES.usage(c, sample, ROWS))
    if (!r || r.truncated || (counts.get(c) ?? Infinity) > sample) exhaustive = false
    for (const row of r?.rows ?? []) {
      const p = iriOf(row, 'p')
      if (!usable(p)) continue
      const e = prop(p)
      const n = Number(row.n?.value) || 1
      const k = row.k?.value ?? ''
      e.kinds.set(k, (e.kinds.get(k) ?? 0) + n)
      const tg = e.seen.get(c) ?? new Set<string>()
      const tc = iriOf(row, 'tc')
      if (tc && classes.has(tc)) tg.add(tc)
      e.seen.set(c, tg)
    }
    if (r) sampled++
    progress('usage', sampled, toSample.length)
  })
  if (used.length && !exhaustive) warn('usage-partial', 'usage', `${sampled}/${used.length}`)

  // --- relation ou attribut ?
  const relations: Prop[] = []
  const attributes: Prop[] = []
  for (const p of [...props.values()].sort((a, b) => (a.iri < b.iri ? -1 : a.iri > b.iri ? 1 : 0))) {
    const obj = (p.kinds.get(IRI_MARK) ?? 0) + (p.kinds.get(BNODE) ?? 0)
    let lit = 0
    for (const [k, n] of p.kinds) if (k !== IRI_MARK && k !== BNODE) lit += n
    const isObj = ['ObjectProperty', 'TransitiveProperty', 'SymmetricProperty', 'InverseFunctionalProperty'].some((t) => p.types.has(OWL + t))
    if (isObj && !p.types.has(OWL + 'DatatypeProperty')) relations.push(p)
    else if (p.types.has(OWL + 'DatatypeProperty')) attributes.push(p)
    else if (p.types.has(OWL + 'AnnotationProperty') && obj + lit === 0) continue
    else if (obj + lit > 0) (obj > lit ? relations : attributes).push(p)
    else if ([...p.range].some((x) => classes.has(x))) relations.push(p)
    else if ([...p.range].some((x) => valueKind(x) !== 'other')) attributes.push(p)
    else if (p.inverse) relations.push(p)
    else attributes.push(p)
  }
  if (relations.length > maxProps || attributes.length > maxProps) warn('properties-truncated', 'properties', relations.length + attributes.length)
  relations.splice(maxProps)
  attributes.splice(maxProps)

  // --- libellés
  const all = [...classIris, ...relations.map((p) => p.iri), ...attributes.map((p) => p.iri)]
  const chunks: string[][] = []
  for (let i = 0; i < all.length; i += 80) chunks.push(all.slice(i, i + 80))
  const labels = new Map<string, { labels: Record<string, string>; alt_labels?: Record<string, string[]> }>()
  let done = 0
  progress('labels', 0, chunks.length)
  await pool(chunks, conc, async (chunk) => {
    const r = await soft('labels', INIT_QUERIES.labels(chunk, ROWS))
    for (const it of parseLabelRows(r?.rows ?? [])) labels.set(it.iri, it)
    progress('labels', ++done, chunks.length)
  })
  const unnamed = classIris.filter((c) => !labels.has(c)).length
  if (unnamed) warn('labels-missing', 'labels', unnamed)

  // --- petites listes de valeurs (couleur, énergie, statut…)
  const values: LiteralValue[] = []
  const datatype = (p: Prop): string | null => {
    const dts = [...p.range].filter((x) => !classes.has(x))
    if (dts.length) return sortedStr(dts)[0]
    let best: [string, number] | null = null
    for (const [k, n] of p.kinds) if (k && k !== IRI_MARK && k !== BNODE && goodIri(k) && (!best || n > best[1])) best = [k, n]
    return best ? best[0] : null
  }
  const picks = attributes.filter((p) => p.seen.size > 0 && valueKind(datatype(p)) === 'text' && !isNameish(p.iri)).slice(0, clamp(o.valueAttributes, 40, 0, 400))
  done = 0
  const listSize = clamp(o.listSize, 50, 0, 500)
  const lists = used.filter((c) => (counts.get(c) ?? Infinity) <= listSize).slice(0, 200)
  const steps = picks.length + lists.length
  progress('values', 0, steps)
  const found = new Map<string, LiteralValue[]>()
  await pool(picks, conc, async (p) => {
    const r = await soft('values', INIT_QUERIES.values(p.iri, maxValues + 1), maxValues + 1)
    if (r && !r.truncated && r.rows.length <= maxValues) {
      const xs: LiteralValue[] = []
      for (const row of r.rows) {
        const v = row.v?.value
        // valeur courte et inchangée par le nettoyage : elle servira telle quelle dans un filtre d'égalité
        if (typeof v === 'string' && v && v.length <= 80 && cleanLabel(v) === v) xs.push({ kind: 'literal', value: v, property: p.iri, lang: row.v['xml:lang'] ?? null, source: 'observed' })
      }
      found.set(p.iri, xs.sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0)))
    }
    progress('values', ++done, steps)
  })
  for (const p of picks) values.push(...(found.get(p.iri) ?? []))
  const members = new Map<string, IndividualValue>()
  await pool(lists, conc, async (c) => {
    const named = [RDFS + 'label', SKOS_PREF, SKOS_ALT, ...attributes.filter((p) => p.seen.has(c) && isNameish(p.iri) && valueKind(datatype(p)) === 'text').map((p) => p.iri)].slice(0, 8)
    const r = await soft('values', INIT_QUERIES.members(c, named, ROWS))
    const byIri = new Map(parseLabelRows(r?.rows ?? []).map((i) => [i.iri, i]))
    for (const row of r?.rows ?? []) {
      const s = iriOf(row, 's')
      if (!s || isSystem(s, exclude)) continue
      const it = members.get(s)
      if (!it) members.set(s, { kind: 'individual', labels: {}, ...byIri.get(s), iri: s, types: [c] })
      else if (!it.types.includes(c) && it.types.length < 20) it.types = sortedStr([...it.types, c])
    }
    progress('values', ++done, steps)
  })

  // --- assemblage
  progress('build', 0, 1)
  const vocabulary = assemble({ name: (o.name ?? 'sparql').slice(0, 200) || 'sparql', classIris, parents, counts, relations, attributes, props, labels, values: [...[...members.values()].sort((a, b) => (a.iri < b.iri ? -1 : 1)), ...values].slice(0, 4000), datatype, exhaustive, noData: used.length === 0 })
  progress('build', 1, 1)
  let instances: number | null = null
  if (counted) { instances = 0; for (const n of counts.values()) instances += n }
  return {
    vocabulary,
    report: {
      classes: classIris.length, relations: relations.length, attributes: attributes.length, values: vocabulary.values.length, instances, sampled_classes: sampled,
      exhaustive, requests, duration_ms: now() - t0, latency_ms: latency, warnings,
    },
  }
}

function clamp(v: number | undefined, d: number, lo: number, hi: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.trunc(v))) : d
}
function add(m: Map<string, Set<string>>, k: string, v: string): void {
  const s = m.get(k)
  if (s) s.add(v)
  else m.set(k, new Set([v]))
}
async function pool<T>(xs: readonly T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (i < xs.length) await fn(xs[i++]) }))
}

interface Parts {
  name: string; classIris: string[]; parents: Map<string, Set<string>>; counts: Map<string, number>; relations: Prop[]; attributes: Prop[]; props: Map<string, Prop>
  labels: Map<string, { labels: Record<string, string>; alt_labels?: Record<string, string[]> }>; values: (IndividualValue | LiteralValue)[]; datatype: (p: Prop) => string | null
  exhaustive: boolean; noData: boolean
}

/** Domaines effectifs et navigation : mêmes règles que `Suggester` (builder.py), plus l'observation quand rien n'est déclaré. */
function assemble(x: Parts): VocabularyDocument {
  const classes = new Set(x.classIris)
  const closure = (next: (c: string) => Iterable<string>) => {
    const memo = new Map<string, Set<string>>()
    return (c: string): Set<string> => {
      let s = memo.get(c)
      if (!s) {
        s = new Set([c])
        const stack = [c]
        while (stack.length) for (const y of next(stack.pop()!)) if (!s.has(y) && y !== OWL + 'Thing') { s.add(y); stack.push(y) }
        memo.set(c, s)
      }
      return s
    }
  }
  const children = new Map<string, Set<string>>()
  for (const [c, ps] of x.parents) if (classes.has(c)) for (const p of ps) add(children, p, c)
  const up = closure((c) => (classes.has(c) ? x.parents.get(c) ?? [] : []))
  const down = closure((c) => children.get(c) ?? [])

  const inverses = new Map<string, string>()
  for (const p of x.relations) if (p.inverse) { inverses.set(p.iri, p.inverse); if (!inverses.has(p.inverse)) inverses.set(p.inverse, p.iri) }
  const superProps = closure((p) => x.props.get(p)?.supers ?? [])
  const isRel = new Set(x.relations.map((p) => p.iri))
  const classy = (xs: Iterable<string>) => sortedStr([...xs].filter((c) => classes.has(c)))
  const own = (p: Prop, side: 'domain' | 'range') => ({ all: classy(p[side]), any: p.unions[side].map(classy).filter((u) => u.length), expr: p.expr[side] })

  const effective = (p: Prop, side: 'domain' | 'range'): Effective => {
    const all: string[] = []
    const any: string[][] = []
    let approximate = false
    let declared = false
    for (const q of superProps(p.iri)) {
      const e = x.props.get(q)
      if (!e) continue
      let o = own(e, side)
      if (!o.all.length && !o.any.length && !o.expr && isRel.has(q)) {
        const inv = x.props.get(inverses.get(q) ?? '')
        if (inv) o = { ...own(inv, side === 'domain' ? 'range' : 'domain'), expr: false }
      }
      for (const c of o.all) if (!all.includes(c)) all.push(c)
      any.push(...o.any)
      approximate ||= o.expr
      declared ||= o.all.length > 0 || o.any.length > 0 || o.expr
    }
    if (!declared && x.exhaustive) {
      const seen = side === 'domain' ? classy(p.seen.keys()) : classy([...p.seen.values()].flatMap((s) => [...s]))
      if (seen.length) return { declared: true, approximate: false, all_of: [], any_of: [seen] }
    }
    return { declared, approximate, all_of: all, any_of: any }
  }
  const effs = new Map<string, { domain: Effective; range: Effective }>()
  for (const p of [...x.relations, ...x.attributes]) effs.set(p.iri, { domain: effective(p, 'domain'), range: effective(p, 'range') })

  const applies = (e: Effective, c: string): boolean | null => {
    if (!e.declared) return null
    if (e.approximate) return true
    const u = up(c)
    return e.all_of.every((y) => u.has(y)) && e.any_of.every((xs) => xs.some((y) => u.has(y)))
  }
  const ends = (e: Effective): string[] | null => {
    if (!e.declared || e.approximate) return null
    const sets = [...e.all_of.map((c) => down(c)), ...e.any_of.map((u) => new Set(u.flatMap((c) => [...down(c)])))]
    return sets.length ? sortedStr([...sets[0]].filter((c) => classes.has(c) && sets.every((s) => s.has(c)))) : []
  }
  /** observé dans la classe, une de ses sous-classes ou une de ses super-classes */
  const near = (keys: Iterable<string>, c: string): string[] => { const u = up(c); const d = down(c); return [...keys].filter((k) => u.has(k) || d.has(k)) }
  const free = x.noData && classes.size <= 100 // schéma sans données : une relation sans domaine est proposée partout, comme OntoForge

  const navigation: Record<string, Navigation> = {}
  const everyClass = sortedStr(classes)
  const relEnds = x.relations.map((p) => {
    const e = effs.get(p.iri)!
    return { p, e, to: ends(e.range), from: ends(e.domain), seenTo: classy([...p.seen.values()].flatMap((s) => [...s])) }
  })
  for (const c of x.classIris) {
    const outgoing: Edge[] = []
    const incoming: Edge[] = []
    for (const { p, e, to, from, seenTo } of relEnds) {
      const okOut = applies(e.domain, c)
      const seenHere = okOut === null ? near(p.seen.keys(), c) : []
      if (okOut === true || (okOut === null && (seenHere.length > 0 || free))) {
        const observed = classy((okOut === null ? seenHere : [...p.seen.keys()]).flatMap((k) => [...(p.seen.get(k) ?? [])]))
        const targets = to ?? (observed.length ? observed : seenTo)
        if (targets.length || to || free) outgoing.push({ property: p.iri, inverse: false, targets: to ?? (targets.length ? targets : everyClass), targets_restricted: to !== null })
      }
      const okIn = applies(e.range, c)
      if (okIn === true || (okIn === null && near(seenTo, c).length > 0)) {
        const src = from ?? classy(p.seen.keys())
        if (src.length || from) incoming.push({ property: p.iri, inverse: true, targets: src, targets_restricted: from !== null })
      }
    }
    const attrs = x.attributes.filter((p) => {
      const a = applies(effs.get(p.iri)!.domain, c)
      return a === true || (a === null && (near(p.seen.keys(), c).length > 0 || free))
    })
    navigation[c] = {
      outgoing, incoming, attributes: attrs.map((p) => p.iri), attribute_kinds: Object.fromEntries(attrs.map((p) => [p.iri, valueKind(x.datatype(p))])),
      subclasses: sortedStr([...down(c)].filter((y) => y !== c && classes.has(y))),
    }
  }

  const ent = (iri: string) => { const l = x.labels.get(iri); return { iri, labels: l?.labels ?? {}, ...(l?.alt_labels ? { alt_labels: l.alt_labels } : {}) } }
  const known = (c: string): number | undefined => {
    let best: number | undefined
    for (const y of down(c)) { const n = x.counts.get(y); if (n !== undefined && (best === undefined || n > best)) best = n }
    return best
  }
  const classDocs: ClassEntity[] = x.classIris.map((c) => {
    const n = known(c)
    return { ...ent(c), parents: sortedStr([...(x.parents.get(c) ?? [])].filter((p) => p !== OWL + 'Thing')), ...(n !== undefined ? { known_individuals: n } : {}) }
  })
  const relDocs: RelationEntity[] = x.relations.map((p) => ({
    ...ent(p.iri), domain: classy(p.domain), range: classy(p.range), inverse_of: p.inverse, effective_domain: effs.get(p.iri)!.domain, effective_range: effs.get(p.iri)!.range,
  }))
  const attrDocs: AttributeEntity[] = x.attributes.map((p) => {
    const dt = x.datatype(p)
    const kind = valueKind(dt)
    const ranges = sortedStr([...p.range].filter((y) => !classes.has(y)))
    return {
      ...ent(p.iri), domain: classy(p.domain), datatype: dt, value_kind: kind, filter_kinds: KINDS[kind], functional: p.types.has(OWL + 'FunctionalProperty'),
      ...(ranges.length > 1 ? { ranges } : {}), effective_domain: effs.get(p.iri)!.domain,
    }
  })
  const langs = new Set<string>()
  for (const l of x.labels.values()) for (const k of Object.keys(l.labels)) if (k) langs.add(k)
  return {
    contract_version: CONTRACT_VERSION, source: { name: x.name, iri: null, version: null }, languages: langs.size ? sortedStr(langs) : [''],
    prefixes: prefixesFor([...x.classIris, ...x.relations.map((p) => p.iri), ...x.attributes.map((p) => p.iri)]),
    classes: classDocs, relations: relDocs, attributes: attrDocs, values: x.values, navigation,
  }
}

/** Préfixes lisibles pour les espaces de noms rencontrés, les plus utilisés d'abord. */
export function prefixesFor(iris: readonly string[]): Record<string, string> {
  const n = new Map<string, number>()
  for (const i of iris) {
    const ns = i.slice(0, i.length - localName(i).length)
    if (/[#/:]$/.test(ns)) n.set(ns, (n.get(ns) ?? 0) + 1)
  }
  const out: Record<string, string> = {}
  const taken = new Set(['rdf', 'rdfs', 'xsd', 'owl', 'skos', 'sh'])
  for (const [ns] of [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 60)) {
    const parts = ns.split(/[/#:]+/).filter((s) => /^[A-Za-z][A-Za-z0-9_-]*$/.test(s) && !/^(https?|www|ontology|ontologies|schema|vocab|ns|id|def|resource|terms)$/i.test(s))
    const base = WELL_KNOWN[ns] ?? ((parts[parts.length - 1] ?? 'ns').toLowerCase().slice(0, 14).replace(/[-_]+$/, ''))
    if (WELL_KNOWN[ns] === 'skos') { out.skos = ns; continue }
    let k = base
    for (let i = 2; taken.has(k); i++) k = base + i
    taken.add(k)
    out[k] = ns
  }
  return out
}
