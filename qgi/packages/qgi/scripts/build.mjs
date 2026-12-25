// Assemble le paquet npm `qgi` à partir des espaces de travail : composant, cœur sans interface, relais et commande, chacun en un
// seul fichier sans dépendance, avec leurs déclarations TypeScript. Prérequis : cœur et composant construits (npm run build à la racine).
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const ui = join(root, '..', 'ui')
const core = join(root, '..', 'core')
const dist = join(root, 'dist')
rmSync(dist, { recursive: true, force: true })
mkdirSync(join(dist, 'types'), { recursive: true })

for (const [from, to] of [['qgi-view.js', 'qgi.js'], ['qgi-view-lite.js', 'qgi-lite.js']]) {
  copyFileSync(join(ui, 'dist', from), join(dist, to))
  copyFileSync(join(ui, 'dist', from + '.LEGAL.txt'), join(dist, to + '.LEGAL.txt'))
}
const common = { bundle: true, format: 'esm', target: ['es2022'], charset: 'utf8', legalComments: 'none', logLevel: 'warning' }
await build({ ...common, entryPoints: [join(core, 'dist', 'index.js')], outfile: join(dist, 'core.js'), platform: 'neutral' })
if (existsSync(join(root, 'relay', 'relay.mjs'))) {
  await build({ ...common, entryPoints: [join(root, 'relay', 'relay.mjs')], outfile: join(dist, 'relay.js'), platform: 'node' })
  copyFileSync(join(root, 'relay', 'relay.d.ts'), join(dist, 'types', 'relay.d.ts'))
}
await build({ ...common, entryPoints: [join(root, 'bin', 'qgi.mjs')], outfile: join(dist, 'cli.js'), platform: 'node' })
chmodSync(join(dist, 'cli.js'), 0o755)

// --- déclarations : seulement celles qu'on atteint depuis les entrées, chemins `@qgi/core` rendus relatifs
const tmp = join(dist, '.types')
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
const r = spawnSync(process.execPath, [tsc, '-p', join(ui, 'tsconfig.json'), '--emitDeclarationOnly', '--declaration', '--outDir', join(tmp, 'ui')], { stdio: 'inherit' })
if (r.status !== 0) process.exit(r.status ?? 1)
cpSync(join(core, 'dist'), join(tmp, 'core'), { recursive: true, filter: (f) => !/\.js$/.test(f) })
const seen = new Set()
const visit = (file) => {
  if (seen.has(file)) return
  seen.add(file)
  const at = join(tmp, file)
  const text = readFileSync(at, 'utf8').replace(/(['"])@qgi\/core(\/schema)?\1/g, (_m, q, sub) => {
    const to = relative(dirname(at), join(tmp, 'core', sub ? 'schema.js' : 'index.js')).replaceAll('\\', '/')
    return q + (to.startsWith('.') ? to : './' + to) + q
  })
  const out = join(dist, 'types', file)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, text)
  for (const m of text.matchAll(/(?:from\s+|import\()(['"])([^'"]+)\1/g)) {
    if (!m[2].startsWith('.')) throw new Error(`${file} : type externe « ${m[2]} » dans les déclarations publiques`)
    visit(relative(tmp, join(dirname(at), m[2].replace(/\.js$/, '.d.ts'))))
  }
}
visit(join('ui', 'index.d.ts'))
visit(join('core', 'index.d.ts'))
rmSync(tmp, { recursive: true, force: true })
console.log('paquet qgi :', readdirSync(dist).filter((f) => f.endsWith('.js')).map((f) => `${f} ${(readFileSync(join(dist, f)).length / 1024).toFixed(0)} Kio`).join(', '), `; ${seen.size} déclarations`)
