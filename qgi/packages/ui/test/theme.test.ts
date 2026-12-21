// Thème : liste fermée de variables --qgi-*, filtre des valeurs (aucune requête sortante, aucune sortie de la déclaration).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TOKENS, safeTokenValue, safeTokens, themeCss } from '../src/theme.js'
import { readJson } from './helpers.js'

test('every public token matches the schema pattern and has light and dark values', () => {
  const pat = new RegExp(readJson('contracts/config.schema.json').properties.theme.properties.tokens.propertyNames.pattern)
  const css = themeCss()
  for (const [k, d] of Object.entries(TOKENS)) {
    assert.ok(pat.test(k), k)
    if (d.light) assert.ok(css.includes(`${k}:${d.light};`), k)
    if (d.dark) assert.ok(css.includes(`${k}:${d.dark};`), k)
    assert.ok(d.light === '' || safeTokenValue(d.light), k)
  }
  assert.ok(css.includes(':host([data-scheme="dark"])') && css.includes('prefers-color-scheme: dark'))
})

test('hostile token values and unknown names are ignored', () => {
  const { accepted, rejected } = safeTokens({
    '--qgi-accent': '#7c3aed', '--qgi-radius': '4px',
    '--qgi-bg': 'url(https://example.invalid/p.png)', '--qgi-surface': 'image-set("x.png" 1x)', '--qgi-ink': 'red;}:host{display:none',
    '--qgi-muted': 'expression(alert(1))', '--qgi-border': '\\75 rl(x)', '--qgi-focus': 'red !important', '--qgi-ok': '@import "x"',
    '--qgi-warn': 'x'.repeat(201), '--qgi-danger': '', '--qgi-unknown': 'red', 'color': 'red', '--qgi-ok-2': 'env(safe-area-inset-top)',
  })
  assert.deepEqual(accepted, { '--qgi-accent': '#7c3aed', '--qgi-radius': '4px' })
  assert.equal(rejected.length, 12)
})
