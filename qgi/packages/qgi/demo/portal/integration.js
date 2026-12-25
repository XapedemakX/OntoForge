// Dans un projet : import { mountQgi } from 'qgi'
// Ici, le serveur de démonstration sert le paquet construit sous /vendor/.
import { mountQgi } from '/vendor/qgi.js'

export function installerQgi(cible) {
  return mountQgi(cible, {
    endpoint: '/sparql',          // l’adresse SPARQL de l’hôte (ou « /relay »)
    lang: 'fr',
    theme: { scheme: 'auto' },    // suit le réglage clair ou sombre de l’appareil
    modes: ['search', 'guided', 'free', 'guess'],
  })
}
