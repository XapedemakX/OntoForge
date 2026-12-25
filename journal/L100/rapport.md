# L100 : rapport

## Livré

- Route `POST /query/object` et module `queries/objects.py`.
- Panneau `ObjectPanel.tsx`, ouvert depuis six endroits de l'écran Requêtes.
- Guide, doc technique, contrat et API en français et en anglais (contrat en français seulement, comme avant).

## Corrigé au passage

- Entrée tapée pendant l'attente après la frappe n'exécutait pas la requête : l'analyse différée annulait l'exécution. Trouvé par la recette.
- La liste de suggestions restait ouverte sur les résultats après Entrée.

## Mesuré

Fiche d'un véhicule de la démonstration, triplestore local : environ 0,25 s.

## Non vérifié

- Une base externe réelle (GraphDB, Fuseki, Virtuoso) et un objet à plus de quelques centaines de liens.
- Firefox, Safari, un vrai téléphone.
- Le graphe n'est pas utilisable au clavier ; le tableau donne les mêmes objets.

## Dans QGI (0.2.0)

- `objects.ts` : mêmes requêtes et même lecture que Python, comparées par `objects.test.ts`.
- Le panneau reste dans le cadre du composant au-dessus de 720 px de large, plein écran en dessous.
- Le message d'une base en échec n'est pas repris : seul le message du composant s'affiche.
