#!/usr/bin/env node
// Commande `qgi init <adresse SPARQL>` : lit la source une fois et enregistre l'initialisation (JSON) à livrer avec l'application.
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { QgiError, createSetup, openEndpoint } from '@qgi/core'

const HELP = `Usage : qgi init <adresse SPARQL> [options]

Lit le schéma et un échantillon des données (lecture seule), puis écrit un fichier à passer à mountQgi({ setup }).

  -o, --out <fichier>    fichier écrit (qgi.setup.json par défaut)
  -l, --lang <code>      langue des libellés (fr par défaut)
  -n, --name <nom>       nom de la source
      --sample <n>       individus lus par classe (200)
      --max-classes <n>  classes gardées (500)
      --exclude <iri>    espace de noms à ignorer (répétable)
      --timeout <s>      délai d'une requête (30)
      --budget <s>       durée totale au-delà de laquelle les lectures facultatives sont sautées (300)
      --get              requêtes en GET
  -h, --help

Identifiant : mettre l'en-tête Authorization complet dans la variable d'environnement QGI_AUTHORIZATION (jamais en option : elle
resterait dans l'historique). Il n'est écrit nulle part.`

const STEP = { connect: 'Connexion', classes: 'Classes', properties: 'Relations et attributs', usage: 'Usage réel', labels: 'Libellés', values: 'Listes de valeurs', build: 'Configuration' }
const fail = (m) => { console.error('qgi : ' + m); process.exit(1) }

let a
try {
  a = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' }, lang: { type: 'string', short: 'l' }, name: { type: 'string', short: 'n' }, sample: { type: 'string' }, 'max-classes': { type: 'string' },
      exclude: { type: 'string', multiple: true }, timeout: { type: 'string' }, budget: { type: 'string' }, get: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  })
} catch (e) { fail(e.message + '\n\n' + HELP) }
const [command, url] = a.positionals
if (a.values.help || !command) { console.log(HELP); process.exit(0) }
if (command !== 'init' || !url) fail('commande attendue : qgi init <adresse SPARQL>\n\n' + HELP)
const int = (k, d) => {
  if (a.values[k] === undefined) return d
  const n = Number(a.values[k])
  if (!Number.isInteger(n) || n < 1) fail(`--${k} : nombre entier attendu`)
  return n
}

const token = process.env.QGI_AUTHORIZATION
const tty = process.stderr.isTTY
let last = ''
try {
  const ex = openEndpoint({ url, allowLocal: true, method: a.values.get ? 'GET' : 'POST', timeoutMs: int('timeout', 30) * 1000, headers: token ? () => ({ Authorization: token }) : undefined })
  const setup = await createSetup(ex, {
    lang: a.values.lang ?? 'fr', name: a.values.name ?? 'sparql', sample: int('sample', undefined), maxClasses: int('max-classes', undefined), exclude: a.values.exclude,
    timeoutMs: int('timeout', 30) * 1000, budgetMs: int('budget', 300) * 1000,
    onProgress: (p) => {
      if (tty) process.stderr.write(`\r\x1b[K${STEP[p.step]} ${p.total > 1 ? `${p.done}/${p.total}` : ''}`)
      else if (p.step !== last) console.error(STEP[p.step])
      last = p.step
    },
  })
  if (tty) process.stderr.write('\r\x1b[K')
  const out = a.values.out ?? 'qgi.setup.json'
  writeFileSync(out, JSON.stringify(setup))
  const r = setup.report
  console.log(`${out} : ${r.classes} classes, ${r.relations} relations, ${r.attributes} attributs, ${r.values} valeurs (${r.requests} requêtes, ${(r.duration_ms / 1000).toFixed(1)} s)`)
  for (const w of r.warnings) console.log(`  attention : ${w.code}${w.detail !== undefined ? ` (${w.detail})` : ''}, étape ${STEP[w.step].toLowerCase()}`)
} catch (e) {
  if (tty) process.stderr.write('\r\x1b[K')
  fail(e instanceof QgiError ? e.message : 'échec : ' + (e?.message ?? e))
}
