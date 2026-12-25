# Notes de version

## 0.2.0 (non publiée)

- Cliquer sur un objet ouvre ses détails : attributs, liens et objets qui pointent vers lui. Depuis le tableau, les cartes, le graphe, la phrase, la recherche guidée et la Devinette. Rien à configurer.
- Navigation d'un objet à l'autre avec retour ; « Chercher à partir de cet objet » si l'onglet `guided` est actif.
- `qgi/core` : `objectCard` et `objectPage`.
- Corrigé : Entrée tapée juste après la phrase n'exécutait pas toujours la requête.

Aucun changement à faire dans l'application hôte.

## 0.1.0 (non publiée)

Première version installable.

- Le composant est l'écran Requêtes d'OntoForge, même code et même comportement.
- `mountQgi` : une adresse SPARQL suffit, avec écran d'initialisation et causes d'échec expliquées.
- Devinette (`guess`), sans serveur OntoForge.
- `qgi init` : initialisation préparée à l'avance.
- `qgi/relay` : relais en lecture seule pour les bases protégées.
- `qgi/core` : le moteur sans interface.
- Types TypeScript inclus, aucune dépendance d'exécution.
- Exemples HTML, React, Vue et Express ; portail de démonstration.
