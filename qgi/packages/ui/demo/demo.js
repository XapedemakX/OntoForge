// Page hôte de démonstration : enregistre des adaptateurs de démonstration (vocabulaire automaint, individus, exécuteur simulé,
// requêtes prédéfinies), pose la configuration du composant et journalise les événements qgi-*. Aucun appel réseau hors de
// cette origine ; tout texte reçu est écrit par textContent.
// ?bundle=lite (sans CodeMirror) ou ?bundle=split (éditeur en fichier séparé) : variantes de build mesurées en L84
const BUNDLES = { full: '../qgi-view.js', lite: '../qgi-view-lite.js', split: '../split/qgi-view.js' }
const { registerAdapters, EVENT_TYPES } = await import((() => { const b = new URLSearchParams(location.search).get('bundle'); return b !== null && Object.hasOwn(BUNDLES, b) ? BUNDLES[b] : BUNDLES.full })())

const $ = (id) => document.getElementById(id)
// élément créé après l'enregistrement des adaptateurs et la pose de la configuration (pas d'état d'erreur transitoire)
const view = document.createElement('qgi-view')
view.id = 'view'
const params = new URLSearchParams(location.search)
const state = {
  lang: params.get('lang') === 'en' ? 'en' : 'fr',
  scheme: ['light', 'dark', 'auto'].includes(params.get('scheme')) ? params.get('scheme') : 'auto',
  scenario: ['default', 'ambiguous', 'hostile'].includes(params.get('scenario')) ? params.get('scenario') : 'default',
}
const json = (p) => fetch(p).then((r) => { if (!r.ok) throw new Error(p); return r.json() })
const [vocabulary, individuals, results, predefined, hostOutputs] = await Promise.all([
  json('./data/vocabulary.json'), json('./data/individuals.json'), json('./data/results.json'), json('./data/predefined.json'),
  json('./data/hostoutputs.json'),
])
// bibliothèque de démonstration : en mémoire (jamais de résultat ni de secret), entrées d'exemple tirées des fixtures (build)
const seed = await json('./data/library.json')
const seedLibrary = () => structuredClone(seed)
let library = seedLibrary()
const sleep = (ms, signal) => new Promise((res, rej) => {
  const h = setTimeout(res, ms)
  signal?.addEventListener('abort', () => { clearTimeout(h); rej(new DOMException('aborted', 'AbortError')) }, { once: true })
})
const key = (q) => q.replace(/\bLIMIT\s+\d+/gi, '').replace(/\s+/g, ' ').trim()
const HOSTILE = '<img src=x onerror="window.__qgiPwned=1">'

function hostileVocabulary(doc) {
  const d = structuredClone(doc)
  const brand = d.classes.find((c) => c.iri.endsWith('#Brand'))
  brand.labels = { en: HOSTILE + 'Brand', fr: HOSTILE + 'Marque' }
  const attr = d.attributes.find((a) => a.iri.endsWith('#brandName'))
  if (attr) attr.labels = { en: '"><svg onload="window.__qgiPwned=2">brand name', fr: '"><svg onload="window.__qgiPwned=2">nom de marque' }
  return d
}

function simulate(query, limit) {
  const hit = results[key(query)]
  const head = /SELECT\s+(?:DISTINCT\s+)?((?:\?\w+\s*)+)/i.exec(query)
  const columns = hit ? hit.columns : head ? head[1].trim().split(/\s+/).map((v) => v.slice(1)) : []
  const values = hit ? hit.first_column_values : []
  const rows = values.slice(0, limit).map((v) => ({ [columns[0]]: /^https?:/.test(v) ? { type: 'uri', value: v } : { type: 'literal', value: v } }))
  if (state.scenario === 'hostile' && columns.length) {
    rows.unshift({ [columns[0]]: { type: 'uri', value: 'javascript:window.__qgiPwned=3' } }, { [columns[0]]: { type: 'literal', value: '<b onclick="window.__qgiPwned=4">gras</b> =HYPERLINK("x")', 'xml:lang': 'fr' } })
  }
  return { columns, rows, truncated: hit ? hit.truncated || values.length > limit : false, total: hit ? hit.rows : 0, elapsed_ms: 12 }
}

function translate({ sparql }, { output, signal }) {
  return sleep(30, signal).then(() => {
    const hit = hostOutputs[key(sparql)]?.[output]
    if (state.scenario === 'hostile') return { id: output, text: '<img src=x onerror="window.__qgiPwned=5">MATCH (n) RETURN n', notes: ['<svg onload="window.__qgiPwned=6">'], lossy: true }
    return hit ? { id: output, ...hit, supported: hit.text !== null } : { id: output, text: null, notes: [], supported: false }
  })
}

function values({ propertyIri, q, signal }) {
  return sleep(30, signal).then(() => {
    const lits = (vocabulary.values ?? []).filter((v) => v.property === propertyIri && typeof v.value === 'string')
    const all = lits.length ? lits.map((v) => v.value) : propertyIri.endsWith('#brandName') ? ['Renault', 'Toyota', 'Peugeot', 'Dacia', 'Hyundai', 'Citroën', 'Fiat'] : []
    const list = state.scenario === 'hostile' ? ['<img src=x onerror="window.__qgiPwned=7">', ...all] : all
    const found = list.filter((v) => !q || v.toLowerCase().includes(q.toLowerCase()))
    return { values: found.slice(0, 20).map((v) => ({ value: v, label: v, is_iri: false })), truncated: found.length > 20 }
  })
}

function register() {
  const set = individuals[state.scenario] ?? individuals.default
  const vocab = state.scenario === 'hostile' ? hostileVocabulary(vocabulary) : vocabulary
  registerAdapters('demo', {
    vocabulary: {
      load: async () => vocab,
      individuals: async ({ classIri, q, limit, signal }) => {
        await sleep(40, signal)
        const s = set[classIri]
        if (!s) return { items: [], total: 0, complete: true, truncated: false }
        const items = s.items.map((i) => ({ iri: i.iri, label: i.labels[state.lang] || i.labels[''] || Object.values(i.labels)[0] }))
        const found = q ? items.filter((i) => i.label.toLowerCase().startsWith(q.toLowerCase())) : items
        return { items: found.slice(0, limit ?? 20000), total: items.length, complete: !q, truncated: false }
      },
      values,
    },
    translator: { outputs: () => ['cypher', 'curiosity'], translate },
    executor: { kind: 'sparql', run: async (query, opts = {}) => { await sleep(60, opts.signal); return simulate(query, opts.limit ?? 100) } },
    store: {
      writable: true,
      predefined: async () => ({ document: predefined, source: 'automaint' }),
      list: async () => {
        await sleep(20)
        return state.scenario === 'hostile'
          ? [...library, { id: 'x1', name: '<img src=x onerror="window.__qgiPwned=8">piège', sparql: 'SELECT * WHERE { ?s ?p ?o }' }, { id: '../bad', name: 'id refusé', sparql: 'ASK {}' }, { id: 'x2', name: 'arbre invalide', tree: { root: { var: 'bad var' } } }]
          : library
      },
      get: async (id) => library.find((q) => q.id === id),
      save: async (q) => {
        const now = new Date().toISOString()
        const id = q.id ?? 'q' + Date.now().toString(36)
        const item = { ...q, id, updated_at: now }
        library = [item, ...library.filter((x) => x.id !== id)]
        return item
      },
      remove: async (id) => { library = library.filter((x) => x.id !== id) },
    },
  })
}

function config() {
  const cfg = {
    contract_version: '0.4.0',
    modes: ['search', 'guided', 'free'],
    live: { enabled: true, delay_ms: 300, user_adjustable: true },
    languages: { ui: state.lang, labels: state.lang, available: ['fr', 'en'] },
    theme: { scheme: state.scheme },
    predefined_queries: 'automaint',
    endpoints: [
      { id: 'demo-store', labels: { fr: 'Démonstration (simulée)', en: 'Demo (simulated)' }, kind: 'host', provider: 'demo' },
      { id: 'project-store', labels: { fr: 'Projet (simulé)', en: 'Project (simulated)' }, kind: 'host', provider: 'demo' },
    ],
    default_endpoint: 'demo-store',
    host_outputs: [
      { id: 'cypher', labels: { fr: 'Cypher (Neo4j)', en: 'Cypher (Neo4j)' }, syntax: 'cypher' },
      { id: 'curiosity', labels: { fr: 'Curiosity (C#)', en: 'Curiosity (C#)' }, syntax: 'csharp' },
    ],
    providers: { vocabulary: 'demo', executor: 'demo', store: 'demo', translator: 'demo' },
  }
  // jetons conformes au schéma mais refusés par le filtre du composant (url(), variable hors liste) : aucune requête ne doit partir
  if (state.scenario === 'hostile') cfg.theme.tokens = { '--qgi-bg': 'url(https://example.invalid/pixel.png)', '--qgi-not-a-token': 'red', '--qgi-accent': '#7c3aed' }
  return cfg
}

function apply() {
  document.documentElement.lang = state.lang
  document.documentElement.dataset.pageScheme = state.scheme
  $('lang').value = state.lang
  $('scheme').value = state.scheme
  $('scenario').value = state.scenario
  view.config = config()
}

window.__qgiEvents = []
for (const type of EVENT_TYPES) {
  document.addEventListener(type, (e) => {
    window.__qgiEvents.push({ type, detail: e.detail, composed: e.composed, bubbles: e.bubbles })
    const li = document.createElement('li')
    li.textContent = `${type} ${JSON.stringify(e.detail).slice(0, 180)}`
    $('log').prepend(li)
    while ($('log').children.length > 60) $('log').lastChild.remove()
  })
}
$('controls').addEventListener('change', (e) => {
  state[e.target.name] = e.target.value
  const u = new URL(location.href)
  u.searchParams.set(e.target.name, e.target.value)
  history.replaceState(null, '', u)
  if (e.target.name === 'scenario') register()
  apply()
})
register()
apply()
$('main').append(view)
window.__qgiDemoReady = true
