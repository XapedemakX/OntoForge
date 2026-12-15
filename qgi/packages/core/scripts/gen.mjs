// Copie les contrats partagés (qgi/contracts/constants.json et *.schema.json) dans src/generated/, à l'identique (JSON
// réécrit sans perte). Une seule source : qgi/contracts. `--check` : code 1 si un fichier généré est périmé (aucune écriture).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const contracts = join(here, '..', '..', '..', 'contracts')
const out = join(here, '..', 'src', 'generated')
const SCHEMAS = ['vocabulary', 'query-tree', 'analysis', 'predefined-queries', 'config', 'events']

const header = (src) => `// FICHIER GÉNÉRÉ par scripts/gen.mjs depuis qgi/contracts/${src} : ne pas modifier à la main.\n`
const read = (f) => JSON.parse(readFileSync(join(contracts, f), 'utf8'))

const files = {
  'constants.ts': header('constants.json') + `export const CONSTANTS = ${JSON.stringify(read('constants.json'), null, 1)} as const\n`,
  'schemas.ts': header('*.schema.json') + 'export const SCHEMAS: Record<string, unknown> = {\n' +
    SCHEMAS.map((n) => ` ${JSON.stringify(n)}: ${JSON.stringify(read(n + '.schema.json'))},\n`).join('') + '}\n',
}

const check = process.argv.includes('--check')
const stale = []
for (const [name, text] of Object.entries(files)) {
  const p = join(out, name)
  if (existsSync(p) && readFileSync(p, 'utf8') === text) continue
  stale.push(name)
  if (!check) { mkdirSync(out, { recursive: true }); writeFileSync(p, text) }
}
if (check && stale.length) {
  console.error(`Fichiers générés périmés : ${stale.join(', ')} ; lancer « npm run gen » dans qgi/packages/core.`)
  process.exit(1)
}
if (!check) console.log(stale.length ? `Régénérés : ${stale.join(', ')}` : 'Fichiers générés à jour.')
