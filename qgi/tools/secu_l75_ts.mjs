// L75 revue de sécurité : exécute le cœur TypeScript sur des individus hostiles (entrée JSON sur stdin, sortie JSON) ; comparé à la
// référence Python par backend/tests/test_l75_secu_attack.py. Usage : node tools/secu_l75_ts.mjs < entrees.json (depuis qgi/).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const QGI = join(dirname(fileURLToPath(import.meta.url)), '..')
const core = await import(pathToFileURL(join(QGI, 'packages/core/dist/index.js')).href)
const inputs = JSON.parse(readFileSync(0, 'utf8'))
const out = inputs.map((x) => {
  if (x.tree_values) {
    const t = new core.Terms({ am: 'https://w3id.org/ontoforge/automaint#' })
    const refused = []
    for (const v of x.tree_values) { try { t.iri(v) } catch (e) { if (e instanceof core.GuidedError) refused.push(v); else throw e } }
    return { refused }
  }
  try {
    const a = core.parse(x.text, new core.Vocabulary(x.doc, x.lang), { lang: x.lang, msgLang: x.lang, picks: x.picks })
    return { sparql: a.sparql, notes: a.notes.map((n) => n.code), choices: a.individual_choices.map((c) => [c.key, c.candidates.map((y) => y.iri)]) }
  } catch (e) { return { error: String(e && e.message || e).slice(0, 40) } }
})
process.stdout.write(JSON.stringify(out))
