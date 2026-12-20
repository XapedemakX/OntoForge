import { request } from './lib/http'
// Client API typé unique d'OntoForge. Les types reflètent backend/ontoforge/core/*.py.

export type LangText = Record<string, string>
export type Characteristic = 'functional' | 'inverseFunctional' | 'transitive' | 'symmetric' | 'asymmetric' | 'reflexive' | 'irreflexive'
export type RestrictionKind = 'some' | 'only' | 'min' | 'max' | 'exactly' | 'value' | 'self'
export type Target = 'curiosity' | 'neo4j'

export interface LiteralValue { value: string; datatype?: string | null; lang?: string | null }
export interface Annotation { property: string; value: string; is_iri: boolean; datatype?: string | null; lang?: string | null }
export interface ClassExpr {
  op: string; iri?: string | null; args: ClassExpr[]; individuals: string[]; property?: string | null
  inverse: boolean; n?: number | null; filler?: ClassExpr | null; data_range?: string | null; value?: LiteralValue | string | null
}
export interface Restriction {
  property: string; inverse: boolean; kind: RestrictionKind; n?: number | null
  filler?: string | null; filler_expr?: ClassExpr | null; value?: LiteralValue | string | null
}
export interface Entity { iri: string; labels: LangText; comments: LangText; annotations: Annotation[]; deprecated: boolean }
export interface OntClass extends Entity {
  sub_class_of: string[]; restrictions: Restriction[]; super_expressions: ClassExpr[]; equivalent_to: ClassExpr[]
  disjoint_with: string[]; disjoint_union_of: string[][]; has_keys: string[][]; one_of?: string[] | null
}
export interface ObjectProperty extends Entity {
  domain: string[]; range: string[]; domain_union: string[]; range_union: string[]
  domain_expr?: ClassExpr | null; range_expr?: ClassExpr | null; inverse_of?: string | null
  sub_property_of: string[]; equivalent_to: string[]; disjoint_with: string[]; chains: string[][]
  characteristics: Characteristic[]
}
export interface DatatypeProperty extends Entity {
  domain: string[]; domain_union: string[]; domain_expr?: ClassExpr | null; range: string[]; range_expr?: unknown
  functional: boolean; sub_property_of: string[]; equivalent_to: string[]; disjoint_with: string[]
}
export interface Fact { property: string; value: string; is_iri: boolean; datatype?: string | null; lang?: string | null; negative: boolean }
export interface Individual extends Entity { types: string[]; facts: Fact[]; same_as: string[]; different_from: string[] }
export interface OntologyMeta extends Entity { version_iri?: string | null; imports: string[]; prefixes: Record<string, string> }
export interface UnmappedAxiom { description: string; triples: [string, string, string][]; subject?: string | null }
export interface OntoModel {
  meta: OntologyMeta
  classes: Record<string, OntClass>
  object_properties: Record<string, ObjectProperty>
  datatype_properties: Record<string, DatatypeProperty>
  annotation_properties: Record<string, Entity>
  datatypes: Record<string, Entity>
  individuals: Record<string, Individual>
  all_different: string[][]
  unmapped: UnmappedAxiom[]
}

// SHACL
export interface ShPath { kind: string; iri?: string | null; args: ShPath[] }
export interface ShConstraints {
  class?: string[]; datatype?: string | null; node_kind?: string | null; node?: string[]; in?: unknown[]
  has_value?: unknown[]; pattern?: string | null; min_length?: number | null; max_length?: number | null
  min_inclusive?: string | null; max_inclusive?: string | null; min_exclusive?: string | null; max_exclusive?: string | null
  and?: string[]; or?: string[]; xone?: string[]; not?: string[]; sparql?: string[]
  severity: 'Violation' | 'Warning' | 'Info'; messages: Record<string, string>; deactivated: boolean
  [k: string]: unknown
}
export interface PropertyShape extends ShConstraints {
  id: string; path: ShPath; names: Record<string, string>; min_count?: number | null; max_count?: number | null
  unique_lang: boolean; qualified: { shape: string; min_count?: number | null; max_count?: number | null }[]
}
export interface NodeShape extends ShConstraints {
  id: string
  targets: { target_class: string[]; target_node: string[]; target_subjects_of: string[]; target_objects_of: string[] }
  properties: PropertyShape[]; closed: boolean; ignored_properties: string[]; labels: Record<string, string>
}
export interface ShapesModel { shapes: Record<string, NodeShape>; property_shapes: Record<string, PropertyShape>; prefixes: Record<string, string>; warnings: string[] }
export interface ShaclResult { focus: string; path?: string | null; severity: string; constraint: string; message: string; value?: string | null; shape?: string | null }
export interface ShaclReport { conforms: boolean; results: ShaclResult[] }

// Property graph
export interface PGProperty {
  name: string; type: string; is_list: boolean; required: boolean; unique: boolean; indexed: boolean
  source?: string | null; description?: string | null; enum: string[]; default?: unknown; pattern?: string | null
  lang?: string | null; note?: string | null
}
export interface NodeType {
  name: string; labels: string[]; source: string[]; key: string[]; properties: PGProperty[]
  description?: string | null; icon?: string | null; abstract: boolean; discriminator?: string | null; discriminator_values: string[]; reference_values?: string[]; reference_of?: string | null
}
export interface EdgeType {
  name: string; from: string; to: string; reverse?: string | null; source?: string | null; description?: string | null
  properties: PGProperty[]; cardinality: { out: string; in: string }; directed: boolean; symmetric: boolean
  derived: boolean; note?: string | null
}
export interface PGValidation {
  id: string; kind: string; node_type?: string | null; edge_type?: string | null; property?: string | null
  params: Record<string, unknown>; description: string; source?: string | null; severity: string
}
export interface Materialization {
  id: string; kind: string; edge_type?: string | null; chain: string[]; parent?: string | null; node_type?: string | null
  definition?: string | null; description: string; source?: string | null
}
export interface Option { id: string; label: string; impact: string; recommended_for: Target[] }
export type FindingSeverity = 'auto' | 'review' | 'lost' | 'info'
export interface Finding {
  id: string; rule: string; severity: FindingSeverity; title: string; detail: string; subject: string
  related: string[]; options: Option[]; recommended?: string | null; chosen?: string | null; rationale?: string | null
  auto_reason?: string | null; root?: string | null   // L47 : motif du reclassement « auto » ; racine de hiérarchie (règles d'héritage)
}
export interface DecisionNote { option: string; reason: string; by: string; at: string; via: 'manual' | 'recommended' | 'rule' | 'branch' }
export interface PGModel {
  target: Target
  meta: { name: string; iri?: string | null; generated_at?: string | null; ontoforge_version: string }
  node_types: Record<string, NodeType>
  edge_types: EdgeType[]
  validations: PGValidation[]
  materializations: Materialization[]
  findings: Finding[]
  decisions: Record<string, string>
  decision_notes?: Record<string, DecisionNote>
}

export interface Project {
  id: string; name: string; description: string; created_at: string; updated_at: string; target: Target
  onto: OntoModel; shapes: ShapesModel; decisions: Record<string, Record<string, string>>
  source_files: string[]; notes?: string | null
  target_versions?: Partial<Record<VersionKey, string>>
  mapping_options?: MappingOptions   // L64 : absent ou ascii_names faux = projet antérieur (noms inchangés, constat N03)
}
export interface MappingOptions { ascii_names: boolean; name_lang?: string | null }
export type VersionKey = 'neo4j' | 'cypher' | 'curiosity_library' | 'shacl' | 'sparql' | 'rdf'
export type Support = 'recommended' | 'supported' | 'obsolete' | 'end_of_support' | 'unknown'
export interface VersionChoice { id: string; label: string; support: Support; maturity?: string | null; note: string }
export interface VersionRow { key: VersionKey; family: string; value: string; pinned: boolean; source: 'project' | 'default'; support: Support; status: string; maturity?: string | null; note: string; choices: VersionChoice[] }
export interface VersionGap { key: VersionKey; family: string; value: string; kind: string; severity: 'info' | 'warning' | 'error'; message: string; recommendation: { key: VersionKey; value: string; message: string } | null }
export interface VersionCheck { updated: string; versions: Record<VersionKey, string>; explicit: Partial<Record<VersionKey, string>>; gaps: VersionGap[]; ok: boolean; needs_attention: boolean; recommended: Partial<Record<VersionKey, string>> }
export interface ProjectVersions { versions: Record<VersionKey, string>; explicit: Partial<Record<VersionKey, string>>; defaults: Record<VersionKey, string>; rows: VersionRow[]; standards_updated: string }
export interface ShaclFeature { id: string; since: string; maturity: string; implemented: boolean; label: string }
export interface StandardsRef {
  updated: string; lang: string; legend: Record<string, string>
  w3c: { shacl: { features: ShaclFeature[] } }
  libraries: { note: string; items: { id: string; used: string; latest: string | null; support: Support }[] }
}
export type Role = 'reader' | 'editor'
export interface AccessView { owner: string | null; members: { login: string; role: Role }[]; rev: number; last_actor: string | null; last_at: string | null; role: 'owner' | Role | null; me: string; sharing_available: boolean; admin: boolean }
export interface PresenceView { present: { user: string; role: 'owner' | Role; me: boolean }[]; rev: number; last_actor: string | null; last_at: string | null; role: 'owner' | Role | null; me: string; auth: boolean }
export interface ActivityEntry { at: string; user: string; action: string; detail?: { login?: string; role?: string; as_admin?: boolean } }
export interface ProjectSummary {
  owner?: string | null; role?: 'owner' | Role; shared?: boolean; via_admin?: boolean
  id: string; name: string; description: string; created_at: string; updated_at: string; source_files: string[]; target: Target
  stats: { classes: number; object_properties: number; datatype_properties: number; individuals: number; shapes: number }
}
export interface GenerationRecord { target: Target; perimeter: string | null; at: string; files: string[]; findings_summary: { auto: number; review: number; lost: number; pending: number }; project_updated_at: string }
export interface Perimeter { id: string; name: string; description?: string; classes: string[]; properties: string[]; include_descendants: boolean }
export interface PublicSettings { language?: { ui?: string; labels?: string; assistant?: string }; sparql_endpoint?: { url?: string } | null; sparql_endpoints?: { id: string; name?: string; url: string; active?: boolean }[]; active_sparql_endpoint?: string | null; defaults?: { target?: Target } }
export interface Sample { name: string; title: string; files: unknown }
export interface ConformanceIssue { level: 'error' | 'warning' | 'info'; code: string; message: string; subject?: string | null; spec_ref?: string | null }
export interface EntityCardInfo { iri: string; kind: 'class' | 'objectProperty' | 'datatypeProperty'; criteria: Record<string, boolean>; missing: string[]; score: number; deprecated: boolean; replaced_by: string[]; status: string | null }
export interface Completeness { score: number; entities: Record<string, EntityCardInfo>; header: { criteria: Record<string, boolean>; missing: string[]; score: number }; criteria: Record<string, { ok: number; of: number }>; deprecated: string[] }
export interface ConformanceReport { profiles: Record<string, boolean>; issues: ConformanceIssue[]; completeness?: Completeness | null }
export type ReleaseLevel = 'major' | 'minor' | 'patch'
export interface ReleaseChange { level: ReleaseLevel; change: string; collection: string; iri: string | null; field?: string; replaced_by?: string[] }
export interface ReleasePreview { previous: string | null; current: string | null; proposed: string; level: ReleaseLevel | null; unchanged?: boolean; counts: Record<ReleaseLevel, number>; changes: ReleaseChange[]; truncated: boolean; version_iri: string | null; note: string }
export interface ReleaseRecord { version: string; at: string; by: string | null; previous: string | null; proposed: string; level: ReleaseLevel; counts: Record<ReleaseLevel, number>; version_iri: string; changes?: ReleaseChange[]; note?: string; downgraded?: boolean }
export interface OntologyHeader { iri: string; version_iri: string | null; imports: string[]; title: Record<string, string>; description: Record<string, string>; version_info: string | null; created: string | null; modified: string | null; creators: string[]; contributors: string[]; references: string[]; subjects: { value: string; lang: string }[]; sources: string[]; license: string | null; prior_version: string | null }
export interface MetadataView { header: OntologyHeader; card: { criteria: Record<string, boolean>; missing: string[]; score: number }; fields: Record<string, { property: string; iri: boolean; multi: boolean; by_lang: boolean }> }
export interface ReasonResult {
  reasoner: string; version: string; status: 'ok' | 'timeout' | 'error'; consistent: boolean | null; duration_ms: number; timeout_s: number; max_memory_mb: number
  dl: { conformant: boolean; violations: string[] }; warnings: string[]; error: string | null
  explanation: null | { justification: boolean; source: string; note: string; individuals: string[]; classes: string[]; items: { individual: string; classes: string[]; kind: string; message: string }[] }
  unsatisfiable: string[]
  hierarchy: { new_subclass: { sub: string; sup: string }[]; new_equivalent: string[][]; counts: Record<string, number> }
  reclassified: { individual: string; declared: string[]; inferred: string[] }[]
}
export interface TranslationResult { cypher?: string | null; curiosity?: string | null; graphql?: string | null; notes: string[]; lossy: boolean }
export interface CompetencyQuestion { question: string; sparql: string; cypher?: string; curiosity?: string }
export interface GenerateResult { files: Record<string, string>; missing?: string[] }
export interface AssistantStatus { provider: string; model: string; configured: boolean }
export interface DraftResult { proposal: OntoModel; explanation: string; warnings: string[] }

export interface QueryConfigStatus {
  present: boolean; source: string | null; loaded_at: string; queries: number; query_ids: string[]; default_endpoint: string | null; env: string
  endpoints: { id: string; label: string; kind: string; host: string | null; provider: string | null; auth_ref: string | null; auth_resolved: boolean | null; max_rows: number; timeout_s: number }[]
  warnings: { path: string; line: number | null; message: string; file: string }[]
  limits: { rows: number; timeout_s: number; response_bytes: number }
}
export interface AdminAccount { login: string; source: 'config' | 'interface'; managed: boolean; admin: boolean; active: boolean; must_change: boolean; created_at: string | null; last_login: string | null; lang: 'fr' | 'en' | null; projects?: number; pw_override?: boolean; cfg_changed?: boolean }
export interface AuditEntry { at: string; actor: string; action: string; target: string; detail?: Record<string, unknown> }

export class ApiError extends Error {
  status: number
  code?: string   // code stable du serveur (ex. last_admin, transfer_required)
  constructor(status: number, message: string) { super(message); this.status = status }
}

const BASE = '/api'

async function req<T>(method: string, path: string, body?: unknown, form?: FormData, text = false, extra?: Record<string, string>): Promise<T> {
  const init: RequestInit = { method }
  if (form) init.body = form
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers = { 'Content-Type': 'application/json' } }
  if (extra) init.headers = { ...(init.headers as Record<string, string> | undefined), ...extra }
  const o = await request(BASE + path, init)
  if (!o.ok) { const err = new ApiError(o.status, o.message); err.code = o.code; throw err }
  const r = o.res
  return (text ? await r.text() : await r.json()) as T
}

export interface SchemaOptions { singularize: boolean; required_from_sample: boolean; dialect: string; exclude: string[]; choices: Record<string, string> }
export interface SchemaClass { iri: string; key: string; name: string; source: string; kind: string; parents: string[]; keys: string[][]; assumed_key: boolean
  props: { name: string; source: string; type: string; required: boolean; many: boolean; enum: string[] | null; facets: Record<string, string> | null; degraded: string | null }[]
  rels: { name: string; source: string; target: string; required: boolean; many: boolean }[] }
export interface SchemaPreview { kind: 'sql' | 'csv' | 'json-schema'; dialect: string | null; files: string[]; digest: string; base_iri: string
  summary: Record<string, number>; classes: SchemaClass[]; conflicts: string[]
  decisions: { id: string; type: string; subject: string; options: string[]; default: string; chosen: string; message: string }[]
  notices: { code: string; level: 'info' | 'review' | 'warning'; subject: string | null; message: string }[]
  ignored: { category: string; count: number; examples: string[]; message: string }[]
  conformance: { profiles: Record<string, boolean>; errors: { code: string; message: string }[] }; options: SchemaOptions }
function schemaForm(files: File[], opts: SchemaOptions, base?: string, digest?: string): FormData {
  const f = new FormData()
  files.forEach(x => f.append('files', x))
  f.append('options', JSON.stringify(opts))
  if (base) f.append('base_iri', base)
  if (digest) f.append('expect_digest', digest)
  return f
}

const p = (id: string) => `/projects/${encodeURIComponent(id)}`

export const api = {
  health: () => req<{ status: string; version: string }>('GET', '/health'),
  // Carte métier (L36b) : un seul document par projet et par source (ontologie ou modèle cible)
  businessMap: (id: string, source: string) => req<unknown>('GET', p(id) + `/business-map?source=${source}`),
  putBusinessMap: (id: string, source: string, m: unknown) => req<unknown>('PUT', p(id) + `/business-map?source=${source}`, m),
  // sans `apply` le serveur ne retient rien (aperçu) ; avec `apply: true` la réponse porte `map`
  bmSuggestZones: (id: string, source: string, strategy: string, apply = false) => req<unknown>('POST', p(id) + `/business-map/suggest-zones?source=${source}`, { strategy, apply }),
  bmSuggestFrames: (id: string, source: string, apply = false) => req<unknown>('POST', p(id) + `/business-map/suggest-frames?source=${source}`, { apply }),
  bmLayout: (id: string, source: string) => req<unknown>('POST', p(id) + `/business-map/layout?source=${source}`, { apply: true }),
  samples: () => req<Sample[]>('GET', '/samples'),
  listProjects: () => req<ProjectSummary[]>('GET', '/projects'),
  createProject: (b: { name: string; description?: string; sample?: string }) => req<Project>('POST', '/projects', b),
  /** Charge le projet et fixe la version (ETag) sur laquelle les écritures suivantes s'appuient (L40) : à utiliser quand la réponse remplace l'état affiché. */
  getProject: (id: string) => req<Project>('GET', p(id), undefined, undefined, false, { 'X-OntoForge-Load': '1' }),
  loadProject: (id: string) => req<Project>('GET', p(id), undefined, undefined, false, { 'X-OntoForge-Load': '1' }),
  /** Lecture sans effet sur la version connue (affichage seul, par exemple la date de dernière modification). */
  peekProject: (id: string) => req<Project>('GET', p(id)),
  access: (id: string) => req<AccessView>('GET', p(id) + '/access'),
  share: (id: string, login: string, role: Role) => req<AccessView>('POST', p(id) + '/access/members', { login, role }),
  unshare: (id: string, login: string) => req<AccessView>('DELETE', p(id) + `/access/members/${encodeURIComponent(login)}`),
  transfer: (id: string, login: string) => req<AccessView>('POST', p(id) + '/access/transfer', { login }),
  presence: (id: string) => req<PresenceView>('POST', p(id) + '/presence'),
  activity: (id: string) => req<ActivityEntry[]>('GET', p(id) + '/activity'),
  putProject: (pr: Project) => req<Project>('PUT', p(pr.id), pr),
  deleteProject: (id: string) => req<Project>('DELETE', p(id)),
  importFile: (id: string, file: File, kind: 'ontology' | 'shapes' | 'auto' = 'auto') => {
    const f = new FormData(); f.append('file', file); f.append('kind', kind)
    return req<{ project: Project; warnings: string[]; kind?: string }>('POST', p(id) + '/import', undefined, f)
  },
  /** L48 : import déterministe SQL / CSV / JSON Schema. Aperçu sans effet (avec ou sans projet), puis application. */
  schemaPreview: (files: File[], opts: SchemaOptions, base?: string, id?: string) =>
    req<SchemaPreview>('POST', id ? p(id) + '/import/schema/preview' : '/import/schema/preview', undefined, schemaForm(files, opts, base)),
  schemaApply: (id: string, files: File[], opts: SchemaOptions, base: string, digest: string) =>
    req<{ project: Project; merged: { added: Record<string, number>; skipped_count: number }; digest: string }>('POST', p(id) + '/import/schema/apply', undefined, schemaForm(files, opts, base, digest)),
  putOnto: (id: string, o: OntoModel) => req<Project>('PUT', p(id) + '/onto', o),
  putShapes: (id: string, s: ShapesModel) => req<Project>('PUT', p(id) + '/shapes', s),
  putMappingOptions: (id: string, o: Partial<MappingOptions>) => req<Project>('PUT', p(id) + '/mapping-options', o),   // L64
  dsl: (id: string, text: string, merge: boolean) => req<{ project: Project; errors: { line: number; message: string }[] }>('POST', p(id) + '/dsl', { text, merge }),
  exportOntology: (id: string, format: string) => req<string>('GET', p(id) + `/export/ontology?format=${format}`, undefined, undefined, true),
  exportShapes: (id: string) => req<string>('GET', p(id) + '/export/shapes?format=turtle', undefined, undefined, true),
  reason: (id: string, timeout?: number) => req<ReasonResult>('POST', p(id) + '/reason', { reasoner: 'hermit', ...(timeout ? { timeout } : {}) }),
  conformance: (id: string) => req<ConformanceReport>('GET', p(id) + '/conformance'),
  metadata: (id: string) => req<MetadataView>('GET', p(id) + '/metadata'),
  releases: (id: string) => req<{ releases: ReleaseRecord[] }>('GET', p(id) + '/releases'),
  releasePreview: (id: string) => req<ReleasePreview>('GET', p(id) + '/releases/preview'),
  release: (id: string, version: string) => req<ReleaseRecord>('GET', p(id) + '/releases/' + encodeURIComponent(version)),
  createRelease: (id: string, body: { version?: string; note?: string }) => req<{ release: ReleaseRecord; project: Project }>('POST', p(id) + '/releases', body),
  shaclGenerate: (id: string, merge: boolean) => req<{ project: Project; notes: string[] }>('POST', p(id) + '/shacl/generate', { merge }),
  shaclGenerateDry: (id: string) => req<{ generated: ShapesModel; notes: string[] }>('POST', p(id) + '/shacl/generate', { merge: false, dry_run: true }),
  shaclValidate: (id: string, file: File) => { const f = new FormData(); f.append('file', file); return req<ShaclReport>('POST', p(id) + '/shacl/validate', undefined, f) },
  analyze: (id: string, t: Target) => req<PGModel>('POST', p(id) + `/analyze?target=${t}`),
  /** Sans `opts` : ancien format plat (choix sans raison). Avec `opts` (L47) : `{decisions, reason, via}` ; la raison tient en une ligne. */
  decide: (id: string, t: Target, d: Record<string, string | null>, opts?: { reason?: string; via?: 'manual' | 'recommended' | 'rule' | 'branch' }) =>
    req<PGModel>('PUT', p(id) + `/decisions/${t}`, opts ? { decisions: d, ...opts } : d),
  decideBranch: (id: string, t: Target, b: { root: string; rule?: string; option?: string; reason?: string; overwrite?: boolean }) =>
    req<{ model: PGModel; applied: string[]; skipped: string[] }>('POST', p(id) + `/decisions/${t}/branch`, b),
  justification: (id: string, t: Target, format: 'html' | 'md') => req<string>('GET', p(id) + `/justification/${t}?format=${format}`, undefined, undefined, true),
  acceptRecommended: (id: string, t: Target, includeLost = false) => req<PGModel>('POST', p(id) + `/decisions/${t}/accept-recommended${includeLost ? '?include_lost=true' : ''}`),
  generate: (id: string, t: Target) => req<GenerateResult>('GET', p(id) + `/generate/${t}`),
  /** L78 : export Neo4j Ontology Graph Specification (lecture seule : ni projet ni historique de génération). */
  ogs: (id: string, format: 'yaml' | 'json') => req<import('./screens/exports/ogs').OgsResult>('GET', p(id) + `/generate/neo4j/ogs?format=${format}`),
  generations: (id: string) => req<GenerationRecord[]>('GET', p(id) + '/generations'),
  /** L42 : générer est une écriture (historique) : le zip se télécharge par fetch, qui porte le jeton CSRF et la version ; plus de lien direct. */
  zip: async (id: string, t: Target): Promise<Blob> => {
    const o = await request(BASE + p(id) + `/generate/${t}/zip`)
    if (!o.ok) throw new ApiError(o.status, o.message)
    const r = o.res
    return r.blob()
  },
  /** L59 : archive complète du projet (.krk) ; l'export respecte les droits du compte (CONTRACTS §23). */
  exportKrk: async (id: string, workshop = true) => {
    const o = await request(BASE + p(id) + `/export.krk?workshop=${workshop}`)
    if (!o.ok) { const err = new ApiError(o.status, o.message); err.code = o.code; throw err }
    const b = await o.res.blob()
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${id}.krk`; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  },
  /** L59 : crée toujours un NOUVEAU projet depuis une archive .krk (jamais d'écrasement). */
  importKrk: (file: File, opts: { workshop?: boolean; localData?: boolean } = {}) => {
    const f = new FormData(); f.append('file', file)
    f.append('workshop', String(opts.workshop ?? true)); f.append('local_data', String(opts.localData ?? true))
    return req<{ project: ProjectSummary; warnings: { code: string; message: string }[]; source: { format_version: number; ontoforge_version: string; created_at: string; original_id: string } }>('POST', '/projects/import-krk', undefined, f)
  },
  downloadZip: async (id: string, t: Target) => {
    const b = await api.zip(id, t)
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${id}-${t}.zip`; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  },
  // Compte courant et administration des comptes (L42)
  changePassword: (current: string, next: string) => req<{ ok: boolean; csrf: string; must_change: boolean }>('POST', '/auth/password', { current, new: next }),
  setAccountLang: (lang: 'fr' | 'en') => req<{ lang: string }>('PUT', '/auth/preferences', { lang }),
  adminAccounts: () => req<{ accounts: AdminAccount[]; min_password: number }>('GET', '/admin/accounts'),
  adminCreate: (b: { login: string; password?: string; admin: boolean }) => req<{ account: AdminAccount; provisional_password: string | null }>('POST', '/admin/accounts', b),
  adminReset: (login: string, password?: string) => req<{ account: AdminAccount; provisional_password: string | null }>('POST', `/admin/accounts/${encodeURIComponent(login)}/reset-password`, password ? { password } : {}),
  adminRevert: (login: string) => req<{ account: AdminAccount }>('POST', `/admin/accounts/${encodeURIComponent(login)}/revert-password`),
  adminActive: (login: string, on: boolean) => req<{ account: AdminAccount }>('POST', `/admin/accounts/${encodeURIComponent(login)}/${on ? 'enable' : 'disable'}`),
  adminSetAdmin: (login: string, admin: boolean) => req<{ account: AdminAccount }>('POST', `/admin/accounts/${encodeURIComponent(login)}/admin`, { admin }),
  adminDelete: (login: string, transferTo?: string) => req<{ ok: boolean; projects_moved: number }>('DELETE', `/admin/accounts/${encodeURIComponent(login)}${transferTo ? '?transfer_to=' + encodeURIComponent(transferTo) : ''}`),
  adminAudit: () => req<{ entries: AuditEntry[] }>('GET', '/admin/audit'),
  // L74 : configuration d'instance du requêtage (requêtes prédéfinies, endpoints nommés)
  adminQueryConfig: () => req<QueryConfigStatus>('GET', '/admin/query-config'),
  adminQueryConfigReload: () => req<QueryConfigStatus>('POST', '/admin/query-config/reload'),
  translate: (id: string, t: Target, sparql: string) => req<TranslationResult>('POST', p(id) + `/queries/translate?target=${t}`, { sparql }),
  competency: (id: string, t: Target) => req<CompetencyQuestion[]>('GET', p(id) + `/queries/competency?target=${t}`),
  settings: () => req<PublicSettings>('GET', '/settings'),
  standards: () => req<StandardsRef>('GET', '/standards'),
  versions: (id: string) => req<ProjectVersions>('GET', p(id) + '/versions'),
  putVersions: (id: string, patch: Partial<Record<VersionKey, string | null>>) => req<ProjectVersions>('PUT', p(id) + '/versions', patch),
  versionsCheck: (id: string) => req<VersionCheck>('GET', p(id) + '/versions/check'),
  perimeters: (id: string) => req<Perimeter[]>('GET', p(id) + '/perimeters'),
  setActivePerimeter: (id: string, pid: string | null) => req<{ active_perimeter: string | null }>('PUT', p(id) + '/perimeters/active', { id: pid }),
  assistantStatus: () => req<AssistantStatus>('GET', '/assistant/status'),
  assistantDraft: (text: string, kind: 'text' | 'csv' | 'sql', base_iri?: string) => req<DraftResult>('POST', '/assistant/draft', { text, kind, base_iri: base_iri || null }),
  assistantExplain: (project_id: string, target: Target, finding_id: string) => req<{ text: string }>('POST', '/assistant/explain', { project_id, target, finding_id }),
}

// ---- utilitaires IRI ----
export function localName(iri: string): string {
  for (const s of ['#', '/', ':']) if (iri.includes(s)) { const t = iri.slice(iri.lastIndexOf(s) + 1); if (t) return t }
  return iri
}
/** Compacte une IRI en CURIE avec les préfixes de l'ontologie ; sinon nom local. */
export function curie(iri: string, prefixes: Record<string, string> = {}): string {
  let best = ''; let bp = ''
  for (const [k, v] of Object.entries(prefixes)) if (v && iri.startsWith(v) && v.length > best.length) { best = v; bp = k }
  if (best) return (bp ? bp + ':' : ':') + iri.slice(best.length)
  return localName(iri)
}
export function labelOf(e: { iri: string; labels: LangText } | undefined, iri: string, lang = 'fr'): string {
  const l = e?.labels
  return (l && (l[lang] || l.en || l[''] || Object.values(l)[0])) || localName(iri)
}
