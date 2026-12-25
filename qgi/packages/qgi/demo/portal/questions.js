// Questions d'exemple : de vraies phrases, vérifiées sur les données AutoMaint.
export const QUESTIONS = [
  'véhicules fabriqués par Renault',
  'je cherche les véhicules avec un moteur diesel',
  'ordres de réparation sur véhicules fabriqués par Toyota',
  'quels modèles sont fabriqués par Renault ?',
  'ordres de réparation ouverts en 2025',
]

/** Un bouton par question ; « auClic » reçoit la phrase. */
export function listerQuestions(liste, auClic) {
  return QUESTIONS.map((text) => {
    const bouton = document.createElement('button')
    bouton.type = 'button'
    bouton.textContent = text
    bouton.addEventListener('click', () => auClic(text))
    const li = document.createElement('li')
    li.append(bouton)
    liste.append(li)
    return bouton
  })
}
