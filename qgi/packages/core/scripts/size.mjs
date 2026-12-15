// Taille des points d'entrée du paquet, empaquetés et minifiés par esbuild (dépendance de développement), puis compressés gzip.
// Usage : npm run build && npm run size (dans qgi/packages/core).
import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const rows = []
for (const entry of ['index', 'schema']) {
  const r = await build({ entryPoints: [join(root, 'dist', entry + '.js')], bundle: true, minify: true, format: 'esm',
    platform: 'neutral', write: false, legalComments: 'none' })
  const code = r.outputFiles[0].contents
  rows.push({ entry: entry === 'index' ? '@qgi/core' : '@qgi/core/schema', minified: code.length, gzip: gzipSync(code, { level: 9 }).length })
}
for (const r of rows) console.log(`${r.entry.padEnd(18)} minifié ${(r.minified / 1024).toFixed(1)} Kio, gzip ${(r.gzip / 1024).toFixed(1)} Kio`)
