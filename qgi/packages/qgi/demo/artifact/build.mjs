// Assemble le portail autonome (une page et ses fichiers, sans serveur) dans le dossier donné : node demo/artifact/build.mjs <dossier>
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const samples = join(root, '..', '..', '..', 'samples', 'automaint')
const ox = dirname(createRequire(import.meta.url).resolve('oxigraph/package.json'))
if (!process.argv[2]) { console.error('Usage : node demo/artifact/build.mjs <dossier>'); process.exit(1) }
const out = resolve(process.argv[2])
mkdirSync(out, { recursive: true })
for (const f of ['index.html', 'app.js']) copyFileSync(join(here, f), join(out, f))
for (const f of ['questions.js', 'qgi-theme.css']) copyFileSync(join(here, '..', 'portal', f), join(out, f))
copyFileSync(join(root, 'dist', 'qgi.js'), join(out, 'qgi.js'))
copyFileSync(join(ox, 'web.js'), join(out, 'oxigraph.js'))
// le thème peut aussi être imposé par la page qui l'affiche (data-theme sur la racine)
const css = readFileSync(join(here, '..', 'portal', 'portal.css'), 'utf8')
const dark = /@media \(prefers-color-scheme: dark\) \{\s*:root \{([\s\S]*?)\}\s*\}/.exec(css)
writeFileSync(join(out, 'portal.css'), css.replace(dark[0], `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {${dark[1]}}\n}\n:root[data-theme="dark"] { color-scheme: dark;${dark[1]}}\n:root[data-theme="light"] { color-scheme: light; }`))
// en texte : servi partout, quel que soit le type accepté par l'hébergeur
writeFileSync(join(out, 'oxigraph.wasm.txt'), readFileSync(join(ox, 'web_bg.wasm')).toString('base64'))
for (const f of ['automaint', 'automaint-demo-data']) copyFileSync(join(samples, f + '.ttl'), join(out, f + '.txt'))
console.log(out)
