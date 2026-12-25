// L84 (SEC-L83-03) : refus de SERVICE, FROM / FROM NAMED et des échappements \u / \U hors chaîne par queryForm, sans faux positif
// sur les requêtes des fixtures (SPARQL de la référence Python) ni sur une variable, un nom préfixé ou une chaîne qui contient ces mots.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QgiError, queryForm } from '../dist/index.js'
import { readJson } from './helpers.js'

const refused = (q: string, code: string) => assert.throws(() => queryForm(q), (e: unknown) => e instanceof QgiError && e.code === code, q)

test('SERVICE, SERVICE SILENT, FROM, FROM NAMED refusés (read-only, comme le 403 du backend pour SERVICE)', () => {
  for (const q of ['SELECT * WHERE { SERVICE <https://x.invalid/s> { ?s ?p ?o } }', 'select * where { service silent <https://x.invalid/s> { ?s ?p ?o } }',
    'SELECT * WHERE { ?s ?p ?o OPTIONAL { SERVICE ?ep { ?s ?q ?r } } }', 'SELECT * FROM <https://x.invalid/g> WHERE { ?s ?p ?o }',
    'SELECT * FROM NAMED <https://x.invalid/g> WHERE { GRAPH ?g { ?s ?p ?o } }', 'ASK FROM <https://x.invalid/g> { ?s ?p ?o }',
    'CONSTRUCT { ?s ?p ?o } FROM <https://x.invalid/g> WHERE { ?s ?p ?o }']) refused(q, 'read-only')
})

test('échappements \\u et \\U hors chaîne, dans un commentaire, dans une IRI ou produisant un délimiteur dans une chaîne : refusés', () => {
  for (const q of ['SELECT * WHERE {?s ?p ?o} \\u0049NSERT DATA {}', 'SELECT * WHERE { ?s ?p ?o } # \\u000A DROP ALL', 'SELECT * WHERE { ?s <a:b\\u003e ?o }',
    'SELECT * WHERE { ?s ?p "a\\u0022 } ; DROP ALL #" }', 'SELECT * WHERE { ?s ?p "a\\U0000007D" }', 'SELECT * WHERE { ?s ?p "a\\u00" }',
    'SELECT * WHERE { ?s ?p ?o } \\U00000049']) refused(q, 'invalid-query')
})

test('pas de faux positif : variables, noms préfixés, chaînes, échappements de contrôle dans une chaîne', () => {
  for (const q of ['SELECT ?service ?from WHERE { ?service am:from ?from }', 'PREFIX service: <https://x.org/> SELECT * WHERE { ?s service:from ?o }',
    'SELECT * WHERE { ?s ?p "SERVICE FROM NAMED" }', 'SELECT * WHERE { ?s ?p "caf\\u00e9" . ?s ?q "a\\u0007b" }', 'SELECT * WHERE { ?s am:serviceDate ?d }']) {
    assert.doesNotThrow(() => queryForm(q), q)
  }
  let n = 0
  for (const f of ['free-sentences.automaint.json', 'guided-trees.automaint.json', 'individuals.automaint.json', 'predefined-queries.automaint.json']) {
    for (const c of readJson(`fixtures/${f}`).cases as { sparql?: string | null }[]) {
      if (typeof c.sparql === 'string' && c.sparql.trim()) { assert.doesNotThrow(() => queryForm(c.sparql as string), c.sparql); n++ }
    }
  }
  assert.ok(n > 100, String(n))
})

test('SEC-L84-01 : un mot nu suivi d\'un point ne cache pas SERVICE ni FROM', () => {
  for (const q of ['SELECT * WHERE { ?s ?p true.SERVICE <http://e.example/> { ?a ?b ?c } }', 'SELECT * WHERE { ?s ?p false.SERVICE SILENT <http://e.example/> { ?a ?b ?c } }',
    'SELECT * WHERE { ?s ?p true.service <http://e.example/> { ?a ?b ?c } }', 'SELECT * WHERE { ?s ?p 1.SERVICE <http://e.example/> { ?a ?b ?c } }',
    'SELECT * WHERE { ?s ?p ?o.SERVICE <http://e.example/> { ?a ?b ?c } }', 'SELECT * WHERE { ?s ?p true.FROM <http://e.example/> }']) refused(q, 'read-only')
  for (const q of ['SELECT * WHERE { ?s ?p true }', 'SELECT * WHERE { ?s ex:a.b ?o }']) assert.doesNotThrow(() => queryForm(q), q)
})

const X = '<http://e.example/>'
const G = '{ ?a ?b ?c }'
test('SEC-L101-01 : mot clé collé à un nombre, à un mot ou à un nom préfixé', () => {
  for (const q of [`SELECT * { ?s ?p 1SERVICE ${X} ${G} }`, `SELECT * { ?s ?p trueSERVICE ${X} ${G} }`, `SELECT * { ?s ?p trueSERVICE:x ${G} }`, `SELECT * { SERVICE:x ${G} }`,
    `SELECT * { SERVICEex:a.b # note\n ${G} }`, `SELECT * { SERVICESILENT${X} ${G} }`, `SELECT * FROM:g ${G}`, `SELECT * FROMex:g ${G}`, `SELECT * FROMNAMED${X} ${G}`]) refused(q, 'read-only')
})

test('SEC-L101-01 : échappement d\'un nom préfixé, chaîne non fermée et IRI d\'apparence ne cachent plus la suite', () => {
  for (const q of [`SELECT * { ?s ?p ex:a\\' . SERVICE ${X} ${G} }`, `SELECT * { ?s ?p ex:a\\# . SERVICE ${X} ${G}\n }`, `DESCRIBE ex:a\\# FROM ${X}\n`,
    `SELECT * { VALUES ?x { """x" } SERVICE ${X} ${G} }`, `SELECT * { ?s ?p ?o FILTER(?o<1)SERVICE:x#>\n${G} }`]) refused(q, 'invalid-query')
})

test('SEC-L101-01 : pas de faux positif', () => {
  for (const q of ['SELECT * { ?s <http://e/service> ?o . ?s ex:from-x ex:1service }', 'PREFIX service: <http://s/> PREFIX from: <http://f/> SELECT * { ?s a service:Thing. { ?s from:x 1.5e3 } UNION { ?s service:y ?o } }',
    `SELECT * { ?s ?p 'it\\'s from SERVICE' ; ?q """a"b""" # from\n }`, 'SELECT * { ?s ?p ?o FILTER(?o<5&&?o>1) }', 'SELECT * { ?s ex:caf\u00e9 ?o }']) assert.doesNotThrow(() => queryForm(q), q)
})
