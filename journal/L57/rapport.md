# L57 : atelier métier, écrans — rapport du pilote (mobile)

Branche `lot/L57-maquettes`, 29 nov. 2026. Contrat : `lots/L57.md`. Décision : D-L57-01. Rien n'est poussé.

## Livrables

| # | Livrable | État | Où |
|---|---|---|---|
| 1 | Poste du BA | fait | `frontend/src/screens/workshop/Workshop.tsx`, `BaDesk.tsx` |
| 2 | Vue projetée | fait | `frontend/src/screens/workshop/Projection.tsx`, route `#/projection/<projet>/<séance>` dans `frontend/src/App.tsx` |
| 3 | Vue participant (compte lecteur, niveau `contribute`) | fait | `frontend/src/screens/workshop/Participant.tsx` |
| 4 | Restitution (export désactivé, L59) | fait | `frontend/src/screens/workshop/Wrapup.tsx` |
| 5 | Direct (14 points de la revue devfront L56) | fait | `frontend/src/screens/workshop/live.ts`, `logic.ts`, `wapi.ts` ; détail au chapitre 19, section « Écrans » |
| 6 | Sécurité : texte échappé, aucune IRI projetée | fait | rendu React seulement ; test statique et recette avec `<img onerror>` |
| 7 | i18n fr/en, clair/sombre, accessibilité, mobile pas cassé | fait | 348 clés `ws.*` et `nav.atelier` ; `aria-live`, `role=timer`, `switch`, `listbox` ; `prefers-reduced-motion` |
| 8 | Tests et recette à deux navigateurs | fait | `frontend/tests/workshop_logic.test.mjs` (14 tests), `backend/tests/test_l57_workshop_screens.py` (5 tests), `tools/recette/l57_atelier.mjs` (45 contrôles) |
| 9 | Doc | fait | guide fr/en « Conduire un atelier métier » (`#conduire-un-atelier-metier`, 3 captures par langue), `docs/dev/19` fr/en section « Écrans », CHANGELOG fr/en, CONTRACTS §21, aide contextuelle (`help_map.json`, écran `workshop`) |

## Critères d'acceptation

- Suite backend : 1 815 passés (exécution complète). Puis les fichiers touchés depuis : docs, aide, atelier L56 et L57, soit 303 passés.
- `npm test` : 36 passés ; `tsc -b` et `npm run build` OK.
- Recette L57 : tout est OK. Un terme proposé par le participant arrive chez le BA et sur la vue projetée en 0,6 à 0,8 s en local. Il est accepté puis promu, et la couverture de la question passe de « en partie » à « couverte ».
- Recettes existantes rejouées : `l40_partage` vert (captures régénérées, commit à part : la barre latérale a une entrée de plus) ; `english_scan` : 5 textes suspects, tous antérieurs au lot (libellés de l'ontologie automaint et CHANGELOG), aucun sur l'atelier.
- Aucune dépendance ajoutée (dagre était déjà là).

## Choix et écarts

- **API** : quatre ajouts rétrocompatibles, nécessaires à D-L57-01 et au +1 à bascule :
  - `votes[…].names` (prénoms des votants) pour le poste du scribe ; totaux seuls sur la projection et dans les événements ;
  - `pending` et `map` dans la projection ;
  - `focus.votes` et `focus.reactions` ;
  - `mine_votes` et `my_proposals` dans la file.

  Documentés au §21. Les prénoms des votants sont lisibles par tout membre du projet via `GET …/workshop` : les membres sont dans la salle, et l'écran participant n'affiche que les totaux. À confirmer par `secu`.
- **Carte projetée** : elle montre ce qui est né de l'atelier (termes promus en classe ou reliés, et les deux bouts d'une relation promue), pas toute l'ontologie. Sur automaint, 24 classes rempliraient l'écran dès la première minute.
- **Krakie** : propositions déterministes seulement (doublons, définitions circulaires, termes sans définition). Elles sont activées par un interrupteur gardé dans le navigateur, pas encore par un réglage du projet. Le vrai « IA au choix du BA par projet » et les propositions par LLM relèvent de L58.
- **Shell** : sur l'écran atelier, le choix de cible est masqué (atelier neutre), ainsi que le bandeau « a modifié le projet », la proposition de visite guidée et l'aquarium de l'assistant global (retours de Jerem sur les captures it1).
- **Vue projetée** :
  - libellés des liens sur un fond plein au milieu du trait ;
  - contrôles (direct, thème, plein écran) plus contrastés, masqués en plein écran et visibles au survol ;
  - questions limitées à ce qui tient à l'écran, suivies de « + N autres questions ».
- **Poste du scribe** : il ne recharge que ce qui vient des autres (contributions, votes, main reprise, `reset`). Après une promotion, il recharge aussi le projet du shell, pour qu'un `PUT` ultérieur ne ramène pas l'ancienne ontologie.

## Krakie participante (D-L57-02) : ce que L58 devra brancher

L57 ne code aucun comportement de Krakie, mais ne fige rien :
- **Auteur générique** : une proposition s'affiche avec `Avatar` et `authorName` (`common.tsx`, `logic.ts`). Krakie est reconnue par un identifiant réservé (`agent`, `author` ou `kind` = « krakie »), jamais par le prénom saisi, et elle a son avatar. Ses propositions passent par la même file (`pending`) et le scribe les accepte ou les rejette avec les mêmes boutons.
- **Participants** : `ParticipantsStrip` (barre du poste du BA) affiche les avatars. `Participant.kind = 'krakie'` donne l'avatar de Krakie (champ facultatif côté front).
- **À faire en L58, côté serveur** : un moyen de déposer une contribution signée Krakie (par exemple un champ `agent: "krakie"` posé par le serveur seulement, jamais accepté d'un client humain) ; `kind` dans `Participant` ; les limites de débit propres à Krakie ; les événements `contribution.added` avec `agent` ; le réglage « IA » par projet, qui remplacera l'interrupteur local `of.ws.ai.<projet>`.
- **À faire en L58, côté écran** : brancher le panneau Krakie du poste du BA sur ces contributions (aujourd'hui, des indices déterministes) ; le tableau blanc à post-it ; décider si les propositions de Krakie en attente s'affichent sur la vue projetée avec son avatar (aujourd'hui, la projection ne montre aucun auteur).
- Les textes « jamais projeté » ont été retirés : le pied du panneau dit maintenant que rien n'est retenu sans le BA.

## Bug trouvé par la recette

`batcher` appelait `setTimeout` comme méthode d'un objet : « Illegal invocation » dans le navigateur, et les rechargements déclenchés par les événements ne partaient jamais. C'est corrigé (fonctions enveloppées) et un test le couvre (« batcher avec les minuteurs du navigateur »).

## Limites connues

- Accès sans compte (lien d'invitation) : hors lot. Les participants ont un compte lecteur.
- En HTTP/1.1 (docker compose local), chaque onglet ouvert garde une connexion sur les 6 permises par origine (point 13 de la revue). À vérifier lors de la démo.
- Sur téléphone, l'écran s'affiche en vue participant, empilée, avec l'invitation « plus confortable sur ordinateur ». Le téléphone n'était pas visé.
- Pas de lecture d'un seul élément : on recharge l'atelier entier (regroupé à 400 ms), ce qui convient au MVP.

## Captures

- Aperçus it1 (montrés à Jerem) : `journal/L57/apercu-it1-*.png`.
- Recette : `journal/L57/screens/` : 01 poste du BA (clair, sombre, avec Krakie), 02 vue projetée (1920 clair et sombre, 1440), 03 participant (clair, sombre), 04 restitution (clair, sombre), 05 anglais (poste du BA, vue projetée 1920 et 1440, participant).

## Relectures attendues

`devfront` (client, flux), `scout` (parcours BA), `secu` (échappement, prénoms des votants dans `GET …/workshop`, droits), `doc`, `humain`.

## Itération 2 (correction it1)

Réponse point par point : `journal/L57/fix-it1.md`.
- Ajouts : consignes par phase, panneaux de Cadrage, d'Exemples, de Règles et de Priorités, reprise du chargement et données périmées signalées, bandeau projeté regroupé, « Indispensable » en entier.
- Sécurité : SEC-L57-01 à 04 corrigés.
- Contrat §21 : `counter_example` des termes, `about` des règles, `names` réservé au scribe, prénom et identifiant « krakie » réservés.
- Vérifications : suite backend 1 821 passés, `npm test` 43 passés, recettes L57 et L40 vertes.
- Nouvelles captures : `02-vue-projetee-attente-1920-clair`, `06-phase-exemples-clair`, `07-phase-priorites-clair`.
