// Test de propriété : phrases perturbées (fautes, accents, émojis, séparateurs, ligatures, chiffres non ASCII, espaces Unicode,
// guillemets, phrases trop longues), arbres modifiés, liaisons et contrôles de requêtes prédéfinies : le cœur TypeScript et la
// référence Python (qgi/tools/py_ref.py) doivent donner la même chose. Échantillon fixe (graine) ; écarts connus et documentés
// (journal/L72/defauts.md) : caractère attribué après la version Unicode de Python, fin de chaîne stricte des IRI.
// Échantillon plus large : `node tools/compare_ts_py.mjs --n 4000` depuis qgi/.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { compareTool, python, stopPython, vocab } from './helpers.js'

after(stopPython)

const N = Number(process.env.QGI_PROPERTY_N || 400)

test(`phrases perturbées : TS = Python (${N} phrases, graine 72)`, async (t) => {
  const py = await python()
  if (!py) return t.skip('référence Python indisponible')
  const tool = await compareTool()
  const diffs = (await tool.compareSentences(py, tool.sentences(N, 72), vocab)).filter((d: any) => !d.expected)
  assert.deepEqual(diffs.slice(0, 3), [])
})

test(`phrases avec individus chargés, choix et seuils : TS = Python (${Math.ceil(N / 2)} phrases)`, async (t) => {
  const py = await python()
  if (!py) return t.skip('référence Python indisponible')
  const tool = await compareTool()
  const diffs = (await tool.compareSentences(py, tool.individualSentences(Math.ceil(N / 2), 75), vocab)).filter((d: any) => !d.expected)
  assert.deepEqual(diffs.slice(0, 3), [])
})

test('arbres modifiés : même SPARQL ou erreur des deux côtés', async (t) => {
  const py = await python()
  if (!py) return t.skip('référence Python indisponible')
  const tool = await compareTool()
  assert.deepEqual((await tool.compareTrees(py, Math.ceil(N / 2), 73, vocab)).slice(0, 3), [])
})

test('requêtes prédéfinies : liaisons et contrôles identiques', async (t) => {
  const py = await python()
  if (!py) return t.skip('référence Python indisponible')
  const tool = await compareTool()
  assert.deepEqual((await tool.compareBind(py, vocab)).filter((d: any) => !d.expected), [])
  assert.deepEqual((await tool.compareCheck(py, Math.ceil(N / 2), 74, vocab)).slice(0, 3), [])
})
