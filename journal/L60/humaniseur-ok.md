# Passe humaniseur L60-L61 (branche `revue/humaniseur-L60-L61`)

Périmètre : ce qui a été écrit depuis `43f3fa2` (`git diff 43f3fa2..main --stat -- docs journal lots`). Passe faite selon `skills/humanizer/SKILL.md`. Aucun code, bloc de code, identifiant, code d'erreur, route, chemin ni nombre n'a changé : le contrôle avant/après sur les codes en ligne, les nombres et les liens est identique pour tous les fichiers modifiés.

## Fichiers relus

- `docs/dev/20-atelier-seance-demandes.md` et `.en.md`, `docs/dev/21-atelier-ecrans-seance-demandes.md` et `.en.md`
- `docs/guide/limites.md` et `.en.md` (section « Séance souple, pauses et demandes : limites »)
- `docs/guide/CHANGELOG.md` et `.en.md` (entrées L60 et L61)
- `docs/guide/glossaire.md` et `.en.md`, `docs/guide/api.md` et `.en.md`
- `docs/guide/utilisateur.md` et `.en.md` (atelier, déroulé, demandes, téléphone et tablette)
- `journal/L60/revue-devfront.md`, `journal/L60/revue-secu.md`, `journal/L60/echanges.md`, `journal/L61/echanges.md`

Lus sans modification de fond : `journal/L60/contrat.md`, `journal/L61/contrat.md` (contrats d'interface entre agents, en tableaux), `docs/CONTRACTS.md`, `lots/L60.md`, `lots/L61.md`, `journal/decisions.md`. Aucune mention de client ni vocabulaire de domaine trouvés dans le périmètre.

## Nature des corrections

- Chapitres 20 et 21 : introduction qui décrivait le chapitre remplacée par l'énoncé du contenu ; deux contrastes « pas X mais Y » et un « ne la confondez pas » reformulés à l'affirmatif ; « courtoisie » remplacé par un verbe direct ; plusieurs phrases de plus de 25 mots coupées (lecture des instantanés, marqueur ≠, glisser du déroulé, désaccords).
- Étiquettes en gras retirées des puces (chapitres 20 et 21, limites, deux revues). Les étiquettes en gras en tête de paragraphe des sections « Demandes des participants » (chapitres 20 et 21) restent : c'est la forme du chapitre 19.
- `revue-secu.md` : balise de gras mal fermée dans l'en-tête réparée (verdict initial mis en gras seul).
- Parité fr/en tenue phrase pour phrase ; mêmes ancres, mêmes niveaux de titres.

## Laissé tel quel

- Guide utilisateur, CHANGELOG, glossaire, api : déjà directs. Les étiquettes en gras des puces y suivent la forme des entrées plus anciennes du même document ; elles ne sont pas retirées pour ne pas casser l'unité du fichier. Les tableaux (glossaire, api, échanges, constats) ne sont pas touchés.
- Le titre « Atelier Data Therapy — … » de `api` garde son tiret long (titre).
- Aucune phrase au sens douteux.

## Contrôles

`cd backend && python3 -m pytest -q tests/test_dev_docs.py tests/test_docs_bilingual.py` : 233 passed.
