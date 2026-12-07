// L59 : export et import .krk depuis l'écran Projets (CONTRACTS §23). Garde-fous sur les sources et les traductions.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = f => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
const fr = JSON.parse(src('i18n/fr.json')), en = JSON.parse(src('i18n/en.json'))
const KEYS = ['krk.export', 'krk.export.hint', 'krk.export.what', 'krk.import', 'krk.import.workshop', 'krk.import.hint', 'krk.import.what',
  'krk.import.warn', 'krk.import.noLocal']

test('les libellés .krk existent en français et en anglais, avec les mêmes espaces réservés', () => {
  for (const k of KEYS) {
    assert.ok(fr[k]?.trim() && en[k]?.trim(), k)
    assert.deepEqual([...fr[k].matchAll(/\{(\w+)\}/g)].map(m => m[1]), [...en[k].matchAll(/\{(\w+)\}/g)].map(m => m[1]), k)
  }
  assert.equal(fr['krk.export'], 'Exporter (.krk)')
  assert.equal(fr['krk.import'], 'Importer un projet (.krk)')
})

test("l'écran Projets propose l'import et chaque carte l'export ; aucun texte en dur", () => {
  const p = src('screens/Projects.tsx'), c = src('screens/projects/KrkActions.tsx')
  assert.match(p, /<KrkImport onDone=/)
  assert.match(p, /<KrkExportButton id=\{pr\.id\} \/>/)
  for (const k of KEYS) assert.ok(c.includes(`'${k}'`), `clé ${k} inutilisée`)
})

test("l'import passe par le client API commun, crée un nouveau projet et propose de réessayer sans les jeux locaux", () => {
  const a = src('api.ts'), c = src('screens/projects/KrkActions.tsx')
  assert.match(a, /'POST', '\/projects\/import-krk'/)
  assert.match(a, /\/export\.krk\?workshop=/)
  assert.match(c, /e\.code === 'krk_local_data'/)
  assert.doesNotMatch(c, /\bfetch\(/)
  assert.match(c, /<ErrorView error=\{err\}/)
})
