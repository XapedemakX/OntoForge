// Le paquet tel qu'un autre projet le reçoit : `npm pack`, installation dans un projet vide, types stricts, import en Node, bundler.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const req = createRequire(import.meta.url)
let app
let files
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: app, encoding: 'utf8', ...opts })
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}\n${r.stdout}\n${r.stderr}`)
  return r.stdout
}

before(() => {
  assert.ok(existsSync(join(root, 'dist', 'qgi.js')), 'npm run build')
  app = mkdtempSync(join(tmpdir(), 'qgi-pack-'))
  const [info] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', app], { cwd: root }))
  files = info.files.map((f) => f.path)
  writeFileSync(join(app, 'package.json'), '{"name":"host","private":true,"type":"module"}')
  run('npm', ['install', '--offline', '--no-audit', '--no-fund', '--ignore-scripts', './' + info.filename])
})
after(() => { if (app) rmSync(app, { recursive: true, force: true }) })

test('une seule dépendance installée : qgi', () => {
  assert.deepEqual(readdirSync(join(app, 'node_modules')).filter((f) => !f.startsWith('.')), ['qgi'])
})

test('contenu : ni source, ni test, ni donnée, ni chemin de la machine', () => {
  for (const f of files) assert.match(f, /^(dist\/|docs\/|examples\/|package\.json$|README(\.en)?\.md$|CHANGELOG(\.en)?\.md$|LICENSE)/, f)
  const dir = join(app, 'node_modules', 'qgi')
  for (const f of files.filter((x) => /\.(js|ts|md|json|html|vue|mjs|jsx|tsx)$/.test(x))) assert.doesNotMatch(readFileSync(join(dir, f), 'utf8'), /\/home\/|\/tmp\/claude|from ['"]@qgi\//, f)
  assert.ok(statSync(join(dir, 'dist', 'cli.js')).size > 1000)
})

test('déclarations TypeScript : projet strict, sans skipLibCheck ni @types/react', () => {
  writeFileSync(join(app, 'main.ts'), `
import { mountQgi, InitError, type QgiHandle, type Setup } from 'qgi'
import { parse, Vocabulary, introspect } from 'qgi/core'
export async function go(): Promise<QgiHandle> {
  const h = await mountQgi('#q', { endpoint: '/sparql', lang: 'fr', modes: ['search', 'free'], headers: async () => ({ Authorization: 'x' }), init: { sample: 100 } })
  const s: Setup = h.setup
  h.element.open({ text: 'a' })
  parse('x', new Vocabulary(s.vocabulary), { lang: 'fr' })
  return h
}
export const bad = (e: unknown): string => (e instanceof InitError ? e.initCode : typeof introspect)
// @ts-expect-error adresse obligatoire
void mountQgi('#q', {})
`)
  writeFileSync(join(app, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', lib: ['ES2022', 'DOM', 'DOM.Iterable'], types: [] }, files: ['main.ts'] }))
  run(process.execPath, [req.resolve('typescript/bin/tsc'), '-p', '.'])
})

test('import en Node (rendu serveur) : aucun accès au navigateur au chargement', () => {
  const out = run(process.execPath, ['--input-type=module', '-e', "const a = await import('qgi'); const b = await import('qgi/core'); const c = await import('qgi/relay'); console.log(typeof a.mountQgi, typeof b.introspect, typeof c.createRelay)"])
  assert.equal(out.trim(), 'function function function')
})

test('bundler : un projet esbuild se construit', async () => {
  writeFileSync(join(app, 'app.js'), "import { mountQgi } from 'qgi'\nmountQgi('#q', { endpoint: '/sparql' })\n")
  const { build } = await import('esbuild')
  const r = await build({ entryPoints: [join(app, 'app.js')], bundle: true, write: false, format: 'esm', minify: true, logLevel: 'silent' })
  assert.ok(r.outputFiles[0].text.includes('qgi-view'))
})

test('commande qgi : aide, erreur claire sans adresse', () => {
  const bin = join(app, 'node_modules', '.bin', 'qgi')
  assert.match(run(bin, ['--help']), /qgi init/)
  const r = spawnSync(bin, ['init'], { encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.doesNotMatch(r.stderr, /\n\s+at /)
})
