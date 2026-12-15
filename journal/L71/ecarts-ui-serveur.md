# L71 : écarts entre l'écran et le serveur (constantes de la recherche)

Source des valeurs serveur : `qgi/contracts/constants.json` (copie du paquet : `backend/ontoforge/queries/qgi_constants.json`). Source écran : `frontend/src/lib/vocabComplete.ts` (autocomplétion de la barre libre) et `frontend/src/screens/queries/logic.ts` (phrase guidée). Le front n'est **pas** modifié en L71 ; l'alignement sera décidé au lot du cœur TypeScript (L72, `qgi-core` 1). Test qui fige cette liste : `backend/tests/test_l71_vocabulary_reference.py::test_screen_constants_and_known_gaps` (un nouvel écart le casse).

| Constante | Écran | Serveur (constants.json) | Effet visible | Proposition pour L72 |
|---|---|---|---|---|
| Plafond de la distance d'édition (`osa`, paramètre `cap` par défaut) | 2 | 3 (`typo.edit_distance_cap`) | aucun pour la tolérance aux fautes (plafonnée à 2 des deux côtés par `tolerance`) ; le serveur utilise 3 pour classer les homonymes de relations (`search._surface_rank`) | une seule fonction `osa` dans le cœur, plafond passé explicitement |
| Fautes admises par longueur de mot (`tolerance`) | 0 sous 4 lettres, 1 jusqu'à 6, 2 au-delà | identique (`typo.max_typos_by_length`) | aucun | lire les constantes |
| Mots vides présents à l'écran seulement | mes, mon | absents | l'écran ne propose rien sur « mes » / « mon » ; le serveur les analyse (mots inconnus, résultat signalé « plus large ») | à ajouter au serveur ou à retirer de l'écran : décision de Jerem |
| Mots vides présents au serveur seulement | 96 mots | voir la liste | l'écran propose des complétions sur ces mots (« plus », « avant », « which »…) que le serveur ignore | l'écran lira `constants.json` (une seule liste) |
| Bornes de la phrase guidée (profondeur, critères, pas de chemin) | 3, 40, 3 (`logic.ts`) | 3, 40, 3 (`logic_bounds`) | aucun | lire les constantes |
| Séparateurs de disjonction | sans objet (l'écran ne découpe pas les valeurs) | « ou », « or », `,` `/` `;` `\|` ; « et » / « and » lus comme « l'une ou l'autre » entre deux valeurs | aucun | le cœur les lit dans `constants.json` |

Mots vides du serveur absents de l'écran (96 mots) :

afficher, affichez, after, aimerais, also, apres, avant, avoir, ayant, before, besoin, between, can, cette, ceux, chercher, could, dans, depuis, display, donner, donnez, each, elle, entre, est, ete, etre, eu, got, had, has, have, here, il, ils, jusqu, just, let, lets, like, lister, merci, moins, montrer, montrez, n, ne, needs, nous, only, ont, pas, peux, please, plus, pouvez, qu, quel, quelle, quelles, quels, quoi, recherches, s, sans, se, searching, seek, shows, since, sont, stp, svp, tell, there, thing, things, tout, trouver, trouvez, us, voir, voudrait, vous, wanna, was, we, were, what, which, who, whose, would, ya, you
