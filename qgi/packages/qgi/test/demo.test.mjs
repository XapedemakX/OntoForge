// Serveur de démonstration : vrai SPARQL 1.1 en lecture seule, relais, fichiers servis sous une CSP stricte.
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { after, before, test } from 'node:test'
import { startDemo } from '../demo/server.mjs'

let demo
before(async () => { demo = await startDemo({ timeoutMs: 1500 }) })
after(() => demo.close())

const post = (path, query, headers = {}) => fetch(demo.url + path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams({ query }) })
const count = 'SELECT (COUNT(DISTINCT ?v) AS ?n) WHERE { ?v a/<http://www.w3.org/2000/01/rdf-schema#subClassOf>* <https://w3id.org/ontoforge/automaint#Vehicle> }'

test('requête sur les données AutoMaint, directe et par le relais', async () => {
  for (const path of ['/sparql', '/relay']) {
    const r = await post(path, count)
    assert.equal(r.status, 200)
    assert.equal((await r.json()).results.bindings[0].n.value, '40')
  }
  const graph = await fetch(demo.url + '/sparql?query=' + encodeURIComponent('CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o } LIMIT 1'), { headers: { accept: 'application/n-triples' } })
  assert.match(await graph.text(), / \.\n$/)
})

test('mise à jour, SERVICE, corps géant et autre méthode refusés', async () => {
  for (const path of ['/sparql', '/relay']) {
    assert.equal((await post(path, 'DROP ALL')).status, 403)
    assert.equal((await post(path, 'SELECT * { SERVICE <http://x.invalid/> { ?s ?p ?o } }')).status, 403)
    assert.equal((await fetch(demo.url + path, { method: 'DELETE' })).status, 405)
  }
  const big = await post('/sparql', 'ASK {}' + ' '.repeat(400_000)).catch(() => null)
  assert.ok(big === null || big.status === 413)
  assert.equal((await (await post('/sparql', count)).json()).results.bindings[0].n.value, '40')
})

test('requête trop longue abandonnée, le serveur répond ensuite', async () => {
  const slow = await post('/sparql', 'SELECT (COUNT(*) AS ?n) WHERE { ?a ?b ?c . ?d ?e ?f . ?g ?h ?i }')
  assert.equal(slow.status, 503)
  assert.equal((await post('/sparql', count)).status, 200)
})

test('pages servies sous CSP stricte, sans sortie du dossier, hôte étranger refusé', async () => {
  const page = await fetch(demo.url + '/')
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/)
  assert.doesNotMatch(page.headers.get('content-security-policy'), /unsafe/)
  for (const path of ['/..%2fserver.mjs', '/vendor/..%2fpackage.json', '/server.mjs', '/%']) assert.equal((await fetch(demo.url + path)).status, 404, path)
  const status = await new Promise((done) => request(demo.url + '/sparql?query=ASK%7B%7D', { headers: { host: 'pirate.invalid' } }, (r) => done(r.statusCode)).end())
  assert.equal(status, 421)
})
