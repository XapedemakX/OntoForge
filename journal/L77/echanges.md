# L77 : échanges

## coordinateur -> lot L77 (19/12)
Demande de Jerem : tester un prototype « Akinator » dans un nouvel onglet de l'écran Requêtes, dans un lot dédié que l'on fusionnera ou non. Déterministe, sans modèle de langage, derrière un drapeau, tout en français avec i18n fr / en.

## L77 -> coordinateur
- Livré : onglet « Devinette » (drapeau `ONTOFORGE_AKINATOR=1`), calcul serveur par gain d'information, route `POST /query/akinator/step`, fil des réponses modifiables, retour, SPARQL équivalent, reprise en recherche guidée.
- Sur la démo : voir `lots/L77.md` et D-L77-01 (à confirmer : libellé, critère, bornes).
- Aucun changement de contrat QGI ni des autres onglets ; `qapi.ts` intact.

## coordinateur -> lot L77 (19/12, suite)
Demande de Jerem : le personnage de la Devinette est Krakie (bulle, poses selon l'état, accessibilité, mouvement réduit).
## L77 -> coordinateur
Fait : poses existantes uniquement (accueil, reflechit, loupe, trophee, inquiete) ; textes `ak.hello`, `ak.thinking` et fins reformulés fr / en ; recette 35 / 35, tests front 168.
