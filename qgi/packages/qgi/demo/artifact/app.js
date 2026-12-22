// Portail autonome : le vrai composant QGI, branché sur un vrai moteur SPARQL (Oxigraph) qui tourne dans la page.
import { listerQuestions } from './questions.js'

const $ = (id) => document.getElementById(id)
const PREFIXES = 'PREFIX am: <https://w3id.org/ontoforge/automaint#>\nPREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n'
const ENDPOINT = 'https://atelier-nord.example/sparql' // adresse fictive : « fetch » ci-dessous répond à sa place, rien ne sort de la page
const DELAI = 40
let store = null

const etape = (texte, part) => { $('load-text').textContent = texte; $('load-bar').value = part }

async function lireOctets(noms) {
  const parties = []
  let recu = 0
  for (const nom of noms) {
    const r = await fetch(nom)
    if (!r.ok) throw new Error(`${nom} : ${r.status}`)
    let texte = ''
    const lecteur = r.body.pipeThrough(new TextDecoderStream()).getReader()
    for (;;) {
      const { value, done } = await lecteur.read()
      if (done) break
      texte += value
      recu += value.length
      etape(`Chargement de la base… ${(recu / 1048576).toFixed(1).replace('.', ',')} Mo`, Math.min(95, (recu / 6100000) * 95))
    }
    parties.push(texte)
  }
  return parties
}

/** Réponses du protocole SPARQL, calculées sur place. */
async function fetchLocal(_url, init) {
  await new Promise((ok) => setTimeout(ok, DELAI))
  if (init?.signal?.aborted) throw new DOMException('Annulé', 'AbortError')
  const entetes = (type) => ({ get: (k) => (k.toLowerCase() === 'content-type' ? type : null) })
  try {
    const query = new URLSearchParams(init.body).get('query')
    const graphe = /^\s*(?:(?:PREFIX|BASE)[^\n]*\n\s*)*(?:CONSTRUCT|DESCRIBE)\b/i.test(query)
    const type = graphe ? 'application/n-triples' : 'application/sparql-results+json'
    const texte = store.query(query, { results_format: type })
    return { status: 200, headers: entetes(type), text: async () => texte }
  } catch {
    return { status: 400, headers: entetes('text/plain'), text: async () => 'Requête refusée' }
  }
}
const lire = (q) => JSON.parse(store.query(PREFIXES + q, { results_format: 'json' })).results.bindings

function aller(vue) {
  const v = vue === 'vehicules' ? 'vehicules' : 'explorer'
  $('vue-explorer').hidden = v !== 'explorer'
  $('vue-vehicules').hidden = v !== 'vehicules'
  for (const b of document.querySelectorAll('[data-go]')) b.dataset.go === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')
  $('titre').textContent = v === 'explorer' ? 'Explorer les données' : 'Véhicules'
  $('intro').textContent = v === 'explorer' ? 'Posez une question sur les véhicules, les ordres de réparation et les garages.' : 'Ouvrez le volet pour interroger les données sans quitter la liste.'
}
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => { location.hash = b.dataset.go; aller(b.dataset.go) })
addEventListener('hashchange', () => aller(location.hash.slice(1)))
aller(location.hash.slice(1))

// le thème de la visionneuse (data-theme) l'emporte sur celui de l'appareil
const theme = () => ({ dark: 'dark', light: 'light' })[document.documentElement.dataset.theme] ?? 'auto'

try {
  const [{ mountQgi }, ox, [b64, schema, donnees]] = await Promise.all([import('./qgi.js'), import('./oxigraph.js'), lireOctets(['oxigraph.wasm.txt', 'automaint.txt', 'automaint-demo-data.txt'])])
  etape('Démarrage du moteur SPARQL…', 97)
  await new Promise((ok) => setTimeout(ok, 30))
  const brut = atob(b64.trim())
  const octets = new Uint8Array(brut.length)
  for (let i = 0; i < brut.length; i++) octets[i] = brut.charCodeAt(i)
  await ox.default({ module_or_path: octets })
  store = new ox.Store()
  for (const ttl of [schema, donnees]) store.load(ttl, { format: 'text/turtle' })

  const compter = (c) => lire(`SELECT (COUNT(DISTINCT ?x) AS ?n) WHERE { ?x a/rdfs:subClassOf* am:${c} }`)[0].n.value
  $('figures').replaceChildren(...[['Vehicle', 'véhicules'], ['RepairOrder', 'ordres de réparation'], ['Garage', 'garages']].map(([c, nom]) => {
    const bloc = document.createElement('div')
    bloc.append(Object.assign(document.createElement('dt'), { textContent: nom }), Object.assign(document.createElement('dd'), { textContent: compter(c) }))
    return bloc
  }))
  const jour = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
  $('vehicles').replaceChildren(...lire('SELECT DISTINCT ?v ?nom ?date WHERE { ?v a/rdfs:subClassOf* am:Vehicle ; rdfs:label ?nom . OPTIONAL { ?v am:firstRegistrationDate ?date } } ORDER BY ?nom').map((l) => {
    const tr = document.createElement('tr')
    for (const t of [l.nom.value, l.date ? jour.format(new Date(l.date.value)) : '']) tr.append(Object.assign(document.createElement('td'), { textContent: t }))
    return tr
  }))

  const monter = (cible, setup) => mountQgi(cible, { endpoint: ENDPOINT, fetch: fetchLocal, lang: 'fr', modes: ['search', 'guided', 'free', 'guess'], theme: { scheme: theme() }, setup })
  $('load').remove()
  let page = monter('#qgi')
  let tiroir = null
  const ouvrir = (zone) => (text) => {
    const vue = $(zone).querySelector('qgi-view')
    if (!vue) return
    if (zone === 'qgi' && matchMedia('(max-width: 760px)').matches) vue.addEventListener('qgi-results', () => vue.scrollIntoView({ block: 'start' }), { once: true })
    vue.open({ text }) // retenu par le composant s'il n'a pas fini de s'initialiser
  }
  listerQuestions($('examples'), ouvrir('qgi'))
  listerQuestions($('examples-drawer'), ouvrir('qgi-drawer'))

  const pret = () => page.then(() => { $('replay').disabled = false; $('open-drawer').disabled = false }, () => { $('replay').disabled = false })
  pret()
  $('replay').addEventListener('click', async () => {
    $('replay').disabled = true
    const h = await page.catch(() => null)
    if (h) await h.refresh().catch(() => {})
    $('qgi').scrollIntoView({ block: 'nearest' })
    $('replay').disabled = false
  })
  $('open-drawer').addEventListener('click', async () => {
    $('drawer').showModal()
    // le volet reprend l'initialisation de la page : aucune nouvelle lecture
    tiroir ??= monter('#qgi-drawer', (await page).setup)
    await tiroir.catch(() => {})
  })
  $('close-drawer').addEventListener('click', () => $('drawer').close())
  $('drawer').addEventListener('click', (e) => { if (e.target === $('drawer')) $('drawer').close() })

  // changement de thème pendant la visite
  new MutationObserver(() => { for (const v of document.querySelectorAll('qgi-view')) v.config = { ...v.config, theme: { scheme: theme() } } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
} catch (e) {
  console.error(e)
  if ($('load')) {
    $('load-bar').remove()
    $('load-text').textContent = 'La démonstration n’a pas pu démarrer dans ce navigateur : ' + (e?.message ?? e)
  }
}
