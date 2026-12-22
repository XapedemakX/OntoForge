// Thème : liste fermée de variables --qgi-*, filtre des valeurs (aucune requête sortante, aucune sortie de la déclaration).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TOKENS, safeTokenValue, safeTokens } from '../src/theme.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { UI, readJson } from './helpers.js'

test('every public token matches the schema pattern and replaces an OntoForge variable, in light and dark', () => {
  const pat = new RegExp(readJson('contracts/config.schema.json').properties.theme.properties.tokens.propertyNames.pattern)
  const tokens = readFileSync(join(UI, '..', '..', '..', 'frontend', 'src', 'design', 'tokens.css'), 'utf8')
  const js = readFileSync(join(UI, 'dist', 'qgi-view.js'), 'utf8')
  for (const [k, d] of Object.entries(TOKENS)) {
    assert.ok(pat.test(k), k)
    assert.ok(tokens.includes(d.of + ':'), `${k} -> ${d.of}`)
    assert.ok(js.includes(`${d.of}: var(${k},`) || js.includes(`${d.of}:var(${k},`), k)
  }
  assert.ok(js.includes(':host([data-scheme="dark"])') || js.includes(':host([data-scheme=dark])'))
})

test('hostile token values and unknown names are ignored', () => {
  const { accepted, rejected } = safeTokens({
    '--qgi-accent': '#7c3aed', '--qgi-radius': '4px',
    '--qgi-bg': 'url(https://example.invalid/p.png)', '--qgi-surface': 'image-set("x.png" 1x)', '--qgi-ink': 'red;}:host{display:none',
    '--qgi-muted': 'expression(alert(1))', '--qgi-border': '\\75 rl(x)', '--qgi-info': 'red !important', '--qgi-ok': '@import "x"',
    '--qgi-warn': 'x'.repeat(201), '--qgi-danger': '', '--qgi-unknown': 'red', 'color': 'red', '--qgi-ok-2': 'env(safe-area-inset-top)',
  })
  assert.deepEqual(accepted, { '--qgi-accent': '#7c3aed', '--qgi-radius': '4px' })
  assert.equal(rejected.length, 12)
})
