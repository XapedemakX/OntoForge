// L78 : logique pure de l'export OGS (Neo4j Ontology Graph Specification) : types, noms, regroupement des avertissements.
export type OgsFormat = 'yaml' | 'json'
export type OgsKind = 'loss' | 'approx' | 'info'
export interface OgsWarning { code: string; kind: OgsKind; subject?: string; message: string; findings?: string[] }
export interface OgsResult {
  format: OgsFormat; filename: string; spec_version: string; content: string; warnings: OgsWarning[]
  stats: { nodes: number; relationships: number; constraints: number; indexes: number; bytes: number }
}

export const OGS_FORMATS: OgsFormat[] = ['yaml', 'json']
export const ogsMime = (f: OgsFormat) => (f === 'json' ? 'application/json' : 'application/yaml')

/** Nom de fichier sûr : le nom reçu du serveur est borné à `[A-Za-z0-9._-]`, jamais de chemin. */
export function safeFilename(name: string, fmt: OgsFormat): string {
  const base = String(name || '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '').slice(0, 96)
  const want = `.ogs.${fmt}`
  return base ? (base.endsWith(want) ? base : base.replace(/\.ogs\.(yaml|json)$/, '') + want) : `model${want}`
}

const ORDER: OgsKind[] = ['loss', 'approx', 'info']
/** Avertissements regroupés par gravité : pertes d'abord, puis approximations, puis informations. */
export function groupWarnings(ws: OgsWarning[]): { kind: OgsKind; items: OgsWarning[] }[] {
  const known = (k: string): OgsKind => (ORDER as string[]).includes(k) ? (k as OgsKind) : 'info'
  return ORDER.map(kind => ({ kind, items: ws.filter(w => known(w.kind) === kind) })).filter(g => g.items.length > 0)
}

export const ogsBadgeClass = (k: OgsKind) => (k === 'loss' ? 'lost' : k === 'approx' ? 'review' : '')
export const formatBytes = (n: number) => (n < 1024 ? `${n} o` : n < 1048576 ? `${(n / 1024).toFixed(1)} Ko` : `${(n / 1048576).toFixed(1)} Mo`)
