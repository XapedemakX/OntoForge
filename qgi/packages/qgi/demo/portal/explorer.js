// Page « Explorer les données » : le composant intégré dans la page.
import { echec } from './common.js'
import { installerQgi } from './integration.js'
import { listerQuestions } from './questions.js'

const cible = document.getElementById('qgi')
installerQgi(cible).catch((erreur) => echec(cible, erreur))

listerQuestions(document.getElementById('examples'), (text) => {
  // l'élément retient la demande s'il n'a pas fini de s'initialiser
  const vue = cible.querySelector('qgi-view')
  if (!vue) return
  // sur téléphone, amener la recherche en haut de l'écran une fois les résultats arrivés (la page est alors assez longue)
  if (matchMedia('(max-width: 760px)').matches) {
    vue.addEventListener('qgi-results', () => vue.scrollIntoView({ block: 'start' }), { once: true })
  }
  vue.open({ text })
})
