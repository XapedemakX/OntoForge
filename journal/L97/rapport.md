# L97 : rapport

Autocomplétion selon les classes, relation répétée, nettoyage. Session principale, sur la base de l'audit de nettoyage (devback, lecture seule).

## Fait

- Autocomplétion : `search.vocab` et `vocabItems` donnent `up`, `dom`, `rng` ; `vocabContext` et `contextFit` classent (front et QGI, même code, 3 000 phrases comparées sans écart). Recette `tools/recette/l97_autocompletion.mjs` : 7/7.
- Relation répétée : plus de lien à rebours depuis une valeur. Contrôle de 2 500 phrases tirées au hasard, résultat attendu calculé à part : 2 303 justes, 197 fausses mais signalées, 0 fausse sans signalement (56 avant).
- Backend : 10 fonctions et 10 constantes sans appelant, 69 imports inutiles.
- Front : `NlBox.tsx`, `ComingSoon.tsx`, 14 exports, 38 textes par langue, une dizaine de variables et propriétés jamais lues, 49 règles CSS.
- `.gitignore`, `.dockerignore`, `.gcloudignore` : `graphify-out/`, `dist/`, `qgi/`, `site/`, `skills/`, sorties de build locales. Aucun Dockerfile ne copie ces dossiers.
- 76 captures `journal/L54/site/apercu-it1` à `it3b` supprimées (67,8 Mo dans la copie de travail). Quelques comptes rendus de L54 les citent encore par groupe ; elles restent dans l'historique Git.
- `tools/docs/captures-list.mjs` réécrit pour la barre de recherche ; `optimize.py` ne recompresse plus que les images reprises (il dégradait tout le guide à chaque passage).

## Gardé malgré l'audit

- `langFor`, `languageFor`, `NOTE_PROPS` : utilisés dans leur propre fichier.
- `collab/routes.py::is_settings_write` : touche aux droits.
- Route `/query/nl` : plus d'appel depuis le front, mais contrat public et code partagé avec l'assistant.

## Restes

- Phrase « Model brand renault made by renault or bosch » : « renault » n'est pas lu après « brand » suivi d'une autre relation ; signalé sous la barre.
- « dont » n'est pas un mot vide : « véhicules dont le carburant est Diesel » donne le bon résultat avec une note inutile.
- Images Docker et Cloud Run non construites ici.
