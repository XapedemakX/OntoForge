// L78 : export OGS (logique pure, parité i18n, câblage).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { safeFilename, groupWarnings, ogsBadgeClass, formatBytes, ogsMime } from '../src/screens/exports/ogs.ts'

const src = p => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8')

test('nom de fichier : jamais de chemin ni de caractère spécial, extension selon le format', () => {
  assert.equal(safeFilename('auto.ogs.yaml', 'yaml'), 'auto.ogs.yaml')
  assert.equal(safeFilename('auto.ogs.yaml', 'json'), 'auto.ogs.json')
  assert.equal(safeFilename('../../etc/passwd', 'yaml'), 'etc-passwd.ogs.yaml')
  assert.equal(safeFilename('', 'json'), 'model.ogs.json')
  assert.ok(safeFilename('x'.repeat(500), 'yaml').length <= 110)
  assert.doesNotMatch(safeFilename('a b"<>|:*?\\n', 'yaml'), /[ "<>|:*?\\]/)
})
test('avertissements : pertes, approximations, informations, genre inconnu replié en information', () => {
  const g = groupWarnings([{ code: 'a', kind: 'info', message: '' }, { code: 'b', kind: 'loss', message: '' }, { code: 'c', kind: 'zzz', message: '' }, { code: 'd', kind: 'approx', message: '' }])
  assert.deepEqual(g.map(x => x.kind), ['loss', 'approx', 'info'])
  assert.equal(g[2].items.length, 2)
  assert.deepEqual(groupWarnings([]), [])
  assert.equal(ogsBadgeClass('loss'), 'lost'); assert.equal(ogsBadgeClass('approx'), 'review')
})
test('taille et type MIME', () => {
  assert.equal(formatBytes(10), '10 o'); assert.equal(formatBytes(2048), '2.0 Ko')
  assert.equal(ogsMime('json'), 'application/json')
})
test('clés i18n ex.ogs.* : même ensemble en fr et en, aucune vide', () => {
  const keys = l => { const j = JSON.parse(src(`i18n/${l}.json`)); return Object.entries(j).filter(([k]) => k.startsWith('ex.ogs.')) }
  const fr = keys('fr'), en = keys('en')
  assert.deepEqual(fr.map(x => x[0]).sort(), en.map(x => x[0]).sort())
  assert.ok(fr.length >= 15 && [...fr, ...en].every(([, v]) => String(v).trim()))
})
test('câblage : panneau OGS seulement pour la cible neo4j, route en lecture seule', () => {
  assert.match(src('screens/Exports.tsx'), /target === 'neo4j' && <OgsPanel/)
  assert.match(src('api.ts'), /generate\/neo4j\/ogs\?format=/)
  assert.doesNotMatch(src('screens/exports/OgsPanel.tsx'), /dangerouslySetInnerHTML/)
})
