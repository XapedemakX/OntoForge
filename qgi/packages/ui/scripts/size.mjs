// Poids des bundles livrés (dist/qgi-view.js, complet ; dist/qgi-view-lite.js, sans CodeMirror) : minifié, gzip et brotli. Usage : npm run build && npm run size.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
const k = (n) => (n / 1024).toFixed(1) + ' Kio'
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const split = readdirSync(join(dist, 'split')).filter((f) => f.endsWith('.js')).map((f) => 'split/' + f)
for (const name of ['qgi-view.js', 'qgi-view-lite.js', ...split]) {
  const b = readFileSync(join(dist, name))
  console.log(`@qgi/ui dist/${name} : minifié ${k(b.length)}, gzip ${k(gzipSync(b, { level: 9 }).length)}, brotli ${k(brotliCompressSync(b).length)}`)
}
