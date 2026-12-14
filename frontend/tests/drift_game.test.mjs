// Tests unitaires de l'easter egg « Krakie's Graph Drift » : règles de transposition, déclencheurs, parité i18n fr/en et intégration.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ANY_GATES,
  CURIOSITY_GATES,
  DRIFT_CODE,
  GRAPH_EDGES,
  GRAPH_NODES,
  NEO4J_GATES,
  advanceDriftTrigger,
  computeScore,
  gateMatches,
  isTrapWave,
  levelForDistance,
  nextTarget,
} from '../src/game-drift/content.ts'

const src = f => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')

test('règles de cible et portails de transposition', () => {
  assert.equal(nextTarget('curiosity'), 'neo4j')
  assert.equal(nextTarget('neo4j'), 'curiosity')

  assert.equal(gateMatches('curiosity', 'curiosity', false), true)
  assert.equal(gateMatches('curiosity', 'neo4j', false), false)
  assert.equal(gateMatches('neo4j', 'neo4j', false), true)
  assert.equal(gateMatches('neo4j', 'curiosity', false), false)
  assert.equal(gateMatches('any', 'curiosity', false), true)
  assert.equal(gateMatches('any', 'neo4j', false), true)
  assert.equal(gateMatches('curiosity', 'neo4j', true), true, 'overdrive accepte tous les portails')

  assert.ok(CURIOSITY_GATES.length >= 2 && NEO4J_GATES.length >= 2 && ANY_GATES.length >= 2)
  assert.ok(GRAPH_NODES.length >= 6 && GRAPH_EDGES.length >= 5)
})

test('score, niveaux et vagues Trap Ontology', () => {
  assert.equal(computeScore(40, 2, false), 80)
  assert.equal(computeScore(40, 2, true), 120)
  assert.equal(levelForDistance(0), 1)
  assert.equal(levelForDistance(249), 1)
  assert.equal(levelForDistance(250), 2)
  assert.equal(isTrapWave(120), false)
  assert.equal(isTrapWave(200), true)
  assert.equal(isTrapWave(260), false)
  assert.equal(isTrapWave(440), true)
})

test('déclencheurs : mots bolide / drift et code 360°', () => {
  const run = keys => {
    let st = { seq: [], typed: '' }, hit = false
    for (const k of keys) {
      const n = advanceDriftTrigger(st, k)
      st = { seq: n.seq, typed: n.typed }
      if (n.matched) hit = true
    }
    return hit
  }
  assert.equal(run([...'bolide']), true)
  assert.equal(run([...'DRIFT']), true)
  assert.equal(run(DRIFT_CODE.split(',')), true)
  assert.equal(run([...'krakie']), false)
  assert.equal(run(['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown']), false)
})

test('parité des chaînes fr/en de Graph Drift et câblage App / Logo', () => {
  const strings = src('game-drift/strings.ts')
  const frMatch = strings.match(/const fr: Record<string, string> = \{([\s\S]*?)\n\}/)
  const enMatch = strings.match(/const en: Record<string, string> = \{([\s\S]*?)\n\}/)
  assert.ok(frMatch && enMatch, 'blocs fr et en présents')
  const extract = block => {
    const out = {}
    for (const m of block.matchAll(/'(drift\.[^']+)'\s*:\s*(['"])((?:\\.|(?!\2).)*)\2/g)) out[m[1]] = m[3]
    return out
  }
  const fr = extract(frMatch[1]), en = extract(enMatch[1])
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort())
  const holders = s => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort()
  for (const k of Object.keys(fr)) {
    assert.ok(fr[k].trim() && en[k].trim(), k)
    assert.deepEqual(holders(fr[k]), holders(en[k]), k)
  }

  const app = src('App.tsx'), logo = src('shell/Logo.tsx')
  assert.match(app, /<DriftLauncher\s*\/>/)
  assert.match(logo, /ontoforge:drift/)
  assert.match(logo, /ontoforge:game/)
})
