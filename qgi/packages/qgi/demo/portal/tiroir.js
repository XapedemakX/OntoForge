// Page « Véhicules » : le composant dans un tiroir latéral, monté à la première ouverture.
import { echec, lire } from './common.js'
import { installerQgi } from './integration.js'
import { listerQuestions } from './questions.js'

const tiroir = document.getElementById('drawer')
const cible = document.getElementById('qgi')
let pret = null

function monter() {
  if (pret) return
  pret = installerQgi(cible)
  pret.catch((erreur) => echec(cible, erreur))
}

document.getElementById('open-drawer').addEventListener('click', () => {
  tiroir.showModal()
  monter()
})
document.getElementById('close-drawer').addEventListener('click', () => tiroir.close())
tiroir.addEventListener('click', (e) => { if (e.target === tiroir) tiroir.close() }) // clic hors du tiroir

// l'élément retient la demande s'il n'a pas fini de s'initialiser
listerQuestions(document.getElementById('examples'), (text) => cible.querySelector('qgi-view')?.open({ text }))

lire('SELECT DISTINCT ?v ?nom ?date WHERE { ?v a/rdfs:subClassOf* am:Vehicle ; rdfs:label ?nom . OPTIONAL { ?v am:firstRegistrationDate ?date } } ORDER BY ?nom')
  .then((lignes) => {
    const format = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
    document.getElementById('vehicles').replaceChildren(...lignes.map((l) => {
      const tr = document.createElement('tr')
      for (const texte of [l.nom.value, l.date ? format.format(new Date(l.date.value)) : '']) tr.append(Object.assign(document.createElement('td'), { textContent: texte }))
      return tr
    }))
  })
  .catch(() => { document.querySelector('#vehicles td').textContent = 'Liste indisponible.' })
