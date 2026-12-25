// Ce que le portail affiche de lui-même : les effectifs lus dans la base et le code des fichiers de la page.
const AM = 'PREFIX am: <https://w3id.org/ontoforge/automaint#>\nPREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n'

export async function lire(query) {
  const reponse = await fetch('/sparql', { method: 'POST', headers: { accept: 'application/sparql-results+json' }, body: new URLSearchParams({ query: AM + query }) })
  if (!reponse.ok) throw new Error('sparql ' + reponse.status)
  return (await reponse.json()).results.bindings
}

async function effectifs() {
  const zone = document.getElementById('figures')
  const compter = async (classe) => (await lire(`SELECT (COUNT(DISTINCT ?x) AS ?n) WHERE { ?x a/rdfs:subClassOf* am:${classe} }`))[0].n.value
  const lignes = [['Vehicle', 'véhicules'], ['RepairOrder', 'ordres de réparation'], ['Garage', 'garages']]
  const valeurs = await Promise.all(lignes.map(([classe]) => compter(classe)))
  lignes.forEach(([, libelle], i) => {
    const bloc = document.createElement('div')
    const dt = document.createElement('dt')
    const dd = document.createElement('dd')
    dt.textContent = libelle
    dd.textContent = valeurs[i]
    bloc.append(dt, dd)
    zone.append(bloc)
  })
}

async function code() {
  for (const bloc of document.querySelectorAll('[data-source]')) {
    const reponse = await fetch(bloc.dataset.source)
    bloc.textContent = reponse.ok ? (await reponse.text()).trim() : 'Fichier indisponible.'
  }
}

effectifs().catch(() => undefined)
code().catch(() => undefined)

/** Le composant affiche lui-même la cause d'un échec et « Réessayer » ; ce message ne sert que s'il n'a pas pu s'afficher. */
export function echec(cible, erreur) {
  console.error(erreur)
  if (cible.querySelector('qgi-view')) return
  const p = document.createElement('p')
  p.className = 'failure'
  p.setAttribute('role', 'alert')
  p.textContent = 'La recherche n’a pas pu démarrer. Rechargez la page ou prévenez l’équipe informatique.'
  cible.append(p)
}
