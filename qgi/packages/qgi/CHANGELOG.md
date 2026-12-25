# Notes de version

## 0.2.1 (non publiée)

- Sécurité : le contrôle « lecture seule » du relais et du composant laissait passer certaines écritures de `SERVICE` et `FROM`. Remplacez la 0.2.0 dès que possible, surtout si vous utilisez le relais.
- Requêtes libres : un nom échappé (`ex:a\-b`) est refusé, écrivez l'IRI complète ; une chaîne non fermée aussi.

Aucun changement à faire dans l'application hôte.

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
