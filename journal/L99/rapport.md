# L99 : rapport

## Livré

- `qgi-0.1.0.tgz` : `npm install`, une adresse SPARQL, aucun autre paquet à installer.
- Le composant embarque l'écran Requêtes d'OntoForge. L'interface écrite à part en L83, L84 et au début de L99 est supprimée, avec ses recettes.
- `embed.tsx` et `Studio.tsx` portent le corps de l'écran, commun aux deux. `host/backend.ts` répond aux appels dans la page.
- Notice d'essai en français et en anglais, exemples HTML, React, Vue et Express.

## Corrigé dans OntoForge au passage

- Entre 700 et 900 px de large, le constructeur de la recherche guidée était masqué.
- « Limite de lignes » affichait 10 quand la phrase en demandait 200.
- Les valeurs déjà cochées se perdaient plus bas dans la liste ; elles sont en tête.
- Sur téléphone, les boutons d'un arbre profond sortaient du cadre.
- La liste de suggestions restait ouverte sur les résultats après Entrée.
- L'export CSV neutralise les valeurs qui commencent comme une formule.

## Vérifié

| Contrôle | Résultat |
|---|---|
| Cœur, composant, paquet | 355, 96 et 34 tests réussis |
| Frontend d'OntoForge | 210 tests réussis, construction réussie |
| Recettes L67, L76, L77, L95, L97 | réussies |
| Recettes L68 et L69 | échecs identiques avant ce lot : elles attendent le OU d'avant L95 |
| Application Vite + React vierge, base protégée par mot de passe, relais Express | initialisation, question et résultats, en développement et en production |
| Même parcours guidé dans OntoForge et dans le portail | même arbre, 15 lignes des deux côtés |

## Non vérifié

Firefox, Safari, téléphone réel, Node 20, base de production, Vue (exemple non exécuté dans cet essai).

## Reste à faire

- Adapter ou retirer les recettes L68 et L69.
- Licence du paquet et disponibilité du nom, avant toute mise en registre.
