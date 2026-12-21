// Individus à la demande (L75) dans le composant : mêmes SPARQL que les fixtures après chargement et relance unique de l'analyse.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from '@qgi/core'
import { IndividualLoader } from '../src/individuals.js'
import type { VocabularyProvider } from '../src/adapters.js'
import { AM, readJson, vocab } from './helpers.js'

const cases = readJson('fixtures/individuals.automaint.json').cases as any[]
const byId = (id: string) => cases.find((c) => c.id === id)

/** Fournisseur qui sert l'ensemble d'un cas : classe entière si `complete`, recherche par préfixe sinon. */
function provider(set: Record<string, { items: { iri: string; labels: Record<string, string> }[]; total: number; complete: boolean }>, calls: any[] = []): VocabularyProvider {
  return {
    load: async () => ({}),
    individuals: async (o) => {
      calls.push(o)
      const s = set[o.classIri]
      if (!s) return { items: [], total: 0, complete: true, truncated: false }
      const items = s.items.map((i) => ({ iri: i.iri, label: i.labels[''] ?? Object.values(i.labels)[0] }))
      if (!o.q) return { items: s.complete ? items : [], total: s.total, complete: s.complete, truncated: false }
      return { items: items.filter((i) => i.label.toLowerCase().startsWith(o.q!.toLowerCase())).slice(0, o.limit ?? 20), total: s.total, complete: false, truncated: false }
    },
  }
}

async function run(id: string, calls: any[] = []) {
  const c = byId(id)
  const V = vocab(c.lang)
  const loader = new IndividualLoader(provider(c.individuals, calls))
  const opts = { lang: c.lang, picks: c.picks ?? undefined }
  let a = parse(c.text, loader.apply(V), opts)
  const r = await loader.load(a)
  if (r.changed) a = parse(c.text, loader.apply(V), opts)
  return { c, a, r, loader }
}

test('complete class: renault or toyota become VALUES, as in the fixture', async () => {
  const { c, a, r } = await run('l75-resolved-two')
  assert.equal(a.sparql, c.sparql)
  assert.match(a.sparql!, /VALUES \?brand \{ am:brand_renault am:brand_toyota \}/)
  assert.deepEqual(r.reports.map((x) => [x.class, x.complete]), [[AM + 'Brand', true]])
})

test('second analysis reuses the session set (no new call)', async () => {
  const calls: any[] = []
  const { c, loader } = await run('l75-resolved-two', calls)
  const a = parse(c.text, loader.apply(vocab(c.lang)), { lang: c.lang })
  const r = await loader.load(a)
  assert.equal(calls.length, 1)
  assert.equal(r.changed, false)
  loader.clear()
  await loader.load(parse(c.text, vocab(c.lang), { lang: c.lang }))
  assert.equal(calls.length, 2)
  assert.equal(calls[1].refresh, true)
})

test('over the threshold: prefix search per word, same SPARQL as the fixture', async () => {
  const calls: any[] = []
  const { c, a } = await run('l75-over-threshold-found', calls)
  assert.equal(a.sparql, c.sparql)
  assert.ok(calls.some((x) => x.q === 'renault') && calls.every((x) => !x.q || x.limit === 20))
})

test('ambiguous label: never guessed, choices offered, a pick resolves it', async () => {
  for (const id of ['l75-ambiguous', 'l75-ambiguous-picked']) {
    const { c, a } = await run(id)
    assert.equal(a.sparql, c.sparql, id)
    assert.equal(a.individual_choices.length, c.individual_choices.length, id)
  }
})

test('hostile items from the host are dropped or neutralised', async () => {
  const bad: VocabularyProvider = {
    load: async () => ({}),
    individuals: async () => ({
      items: [
        { iri: 'javascript:alert(1)>', label: 'x' }, { iri: '_:b0', label: 'b' }, { iri: AM + 'brand_renault', label: 'Renault\u202e\u0000' },
        { iri: AM + 'brand_renault', label: 'dup' }, { iri: 'x'.repeat(600), label: 'long' }, 42, null,
      ] as never,
      total: 3, complete: true, truncated: false,
    }),
  }
  const V = vocab('en')
  const loader = new IndividualLoader(bad)
  await loader.load(parse('vehicle model made by renault', V, { lang: 'en' }))
  const items = loader.items()
  assert.deepEqual(items.map((i) => i.iri), [AM + 'brand_renault'])
  assert.equal(items[0].label, 'Renault\uFFFD\uFFFD')
  const a = parse('vehicle model made by renault', loader.apply(V), { lang: 'en' })
  assert.match(a.sparql!, /VALUES \?brand \{ am:brand_renault \}/)
})

test('no provider: nothing loaded, the analysis keeps its text fallback', async () => {
  const loader = new IndividualLoader(null)
  assert.equal(loader.available, false)
  const a = parse('vehicle model made by renault', vocab('en'), { lang: 'en' })
  assert.deepEqual(await loader.load(a), { changed: false, reports: [] })
})
