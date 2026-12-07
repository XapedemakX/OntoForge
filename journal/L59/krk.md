# L59 : archive de projet .krk (branche `lot/L59-krk`)

Mission : exporter un projet COMPLET dans une archive `.krk` (Krakie) et le réimporter ailleurs ; rien d'utile ne doit manquer après un aller-retour. Contrat : `docs/CONTRACTS.md` §23. Code : `backend/ontoforge/projects/krk.py`, `api/krk.py`, `localstore/store.py` (`export_data`, `restore_data`), `collab/routes.py` ; front `frontend/src/screens/projects/KrkActions.tsx`.

## Décision D-L59K-01 (prise dans le lot, validée par Jerem le 06/12 à 23 h 27)

Numérotée « K » pour ne pas heurter les décisions du lot L59 exports mené en parallèle ; reportée dans `journal/decisions.md` à l'intégration L58-L59 (07/12), toujours À CONFIRMER par Jerem (Q-DOC-15).

1. Format zip à liste blanche exacte de chemins, version de format entière (1), manifeste avec empreinte SHA-256 et taille de chaque fichier, `exporter` sans compte ni nom de personne.
2. L'import crée toujours un nouveau projet (identifiant d'origine gardé s'il est libre), propriété de l'importeur ; horodatages d'origine conservés ; tout ou rien.
3. Chaque fichier est validé par les modèles pydantic existants (ou par un modèle strict ajouté dans `krk.py` quand il n'y en avait pas : file de contributions, versions publiées, journal d'opérations, texte source de l'éditeur, triplestore) puis réécrit à partir des objets validés.
4. « L'export respecte les droits » : lecture suffit ; un lecteur reçoit ce que l'API lui montre (pas de bac de Krakie ni de post-it rejetés, pas de file de contributions, gommettes d'autrui pseudonymisées).
5. Jeux du triplestore local exportés en N-Triples ; leur rechargement suit les plafonds de l'instance d'arrivée ; s'ils ne passent pas, l'import est refusé (`krk_local_data`) et l'écran propose de réimporter sans eux, plutôt qu'une perte silencieuse. L'inférence est recalculée ; son échec n'est qu'un avertissement.
6. Champs d'attribution (`created_by`, logins des auteurs de post-it, de votes, de gommettes, `by` des versions) conservés comme texte : ils ne donnent aucun droit sur le projet importé, les droits venant de `collab.json`, exclu.

## Inventaire (lu dans le code le 06/12)

- `core/project.py::Project` : 19 champs, tous exportés (`krk.PROJECT_FIELDS`).
- Dossier projet (`projects/store.py`, `editing/files.py`, `editing/history.py`, `projects/generations.py`, `projects/releases.py`, `queries/saved.py`, `workshop/board.py`, `workshop/inbox.py`, `workshop/service.py`, `collab/access.py`, `localstore/store.py`, `api/projects.py`) : voir `krk.PROJECT_DIR_FILES`. Exclus : `collab.json`, `activity.jsonl`, `workshop-seat.json` ; dérivés : `decisions.json`, `onto.ttl`, `shapes.ttl`.
- Hors dossier projet et exclus : `accounts.json`, `settings.json` et `.secret` (instance), fichiers générés, tampon d'événements de l'atelier (mémoire).

## Tests

- `backend/tests/test_l59_krk.py` : 27 tests. Aller-retour d'un projet automaint rempli (atelier avec séances, minuteurs, focus, glossaire, questions, points ouverts, fiche de règle, matrice des sources, réglages ; tableau avec post-it, groupes, trait, gommette, bac de Krakie ; propositions, vote, réaction ; journal annuler / rétablir ; génération ; deux versions dont une annulée ; requête sauvegardée ; texte source commenté ; jeu de données local avec inférence RDFS ; vue, versions de cible, notes de décision) comparé champ à champ, ordre compris. Garde-fous : champ du modèle non inventorié, fichier inconnu dans le dossier d'un projet rempli, constante `FILE = "x.json"` non inventoriée. Hostiles : zip slip (7 formes), fichier inconnu, lien symbolique, doublon, bombe (ratio, total, par fichier), taille d'en-tête mensongère, nombre de fichiers, archive trop grosse, empreinte falsifiée, contenu modifié, manifeste absent ou illisible, format inconnu, version future, version invalide, fichier non déclaré, pas un zip, chaque modèle (requêtes, journal, texte source, données d'exemple, versions, file, tableau, triplestore, caractère bidi dans l'atelier, projet invalide), échec des jeux locaux annulé en entier, migration de format, débit. Droits : projet d'autrui 404, lecteur (portée réduite), importeur propriétaire, original inchangé, sans session 401.
- `frontend/tests/krk_ui.test.mjs` : clés fr/en, composants branchés, client API commun, reprise sans jeux locaux.

## Intégration L58-L59 (07/12)

Le garde-fou `test_annex_file_constants_are_covered` a signalé les deux fichiers annexes du lot exports (`workshop/exports_template.py`) : `workshop-export-template.json` et `workshop-export-logo.png`. Ils entrent dans l'archive (`workshop/export-template.json`, `workshop/export-logo.png`, avec l'option atelier). Import : réglages repassés par `exports_template.update_settings`, logo par `sanitize_logo` (décodé, borné à 512 Kio, ré-encodé en PNG : l'aller-retour compare l'image pixel à pixel). L'aller-retour couvre aussi un lien nommé post-it → post-it (`source_kind`/`target_kind`) et les réglages Krakie de séance (volume actif, astuces de l'animateur) avec l'IA activée.

## Limites connues

- Le contenu brut des fichiers importés à l'origine n'est pas conservé par OntoForge (seul le modèle et les noms) : il ne peut pas être dans l'archive.
- Sur Cloud Run, le triplestore local est éphémère (purge des bases inactives) : un export ne contient que les jeux encore chargés au moment de l'export.
- Le texte source de l'éditeur est vérifié comme Turtle valide, mais pas comme équivalent au modèle : il n'est servi que si son empreinte canonique correspond au projet (règle existante de `editing/files.py::served`).
- Pas de recette Playwright dans ce lot (interface minimale : deux boutons).
- Rôle de l'agent : la consigne « devback » du système interdit de modifier le code applicatif ; la mission du lot demandait l'inverse et a été suivie, ce qui est signalé ici.

## Réalisé / reste (clôture, 07/12)

Réalisé : archive complète et aller-retour champ à champ (27 tests), import hostile par défaut, gabarit des exports et logo dans l'archive, liens nommés, désaccords et réglages de Krakie couverts ; correctifs SEC-L59-05, 09 et 10 (IA remise à zéro à l'import, plafonds de 2 Mo pour le tableau et la file, bornes de saisie rejouées) ; guide fr/en, API, limites, CHANGELOG.
Reste : pas de recette Playwright (interface minimale) ; les astuces et le plafond d'IA, en mémoire, ne voyagent pas ; sur Cloud Run, les jeux locaux purgés ne peuvent pas être exportés.
