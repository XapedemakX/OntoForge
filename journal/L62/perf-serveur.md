# L62 : latence serveur de l'atelier (mesures, cause, correctifs, reste à faire)

Auteur : devback. Branche `fix/L62-latence-serveur` (depuis `main` d268e1b : le commit dde251b cité dans la commande n'existe pas dans le dépôt local). Retour de Jerem : 1 à 2 s par clic dans l'atelier en production (Cloud Run, bucket monté par FUSE), les autres écrans instantanés.

## Méthode

- Banc `backend/tests/perf_workshop.py` (rejouable : `cd backend && python -m tests.perf_workshop 50 5`) : application complète avec authentification (comme en production), `settings.json` présent dans le dossier de données (comme en production), projet automaint avec une séance de 300 post-it, 30 groupes, 40 liens, 120 gommettes, 200 termes, 100 règles, 60 questions, 80 sources, 30 points ouverts, 4 séances, 3 instantanés, 21 demandes, 30 contributions.
- Disque FUSE simulé (`FuseLatency`) sur le seul dossier de données : 50 ms par ouverture de fichier, fsync, renommage, suppression ; 2 ms par `stat` ; aucune lecture cachée. Le banc compte aussi les appels par type et peut tracer les fichiers ouverts.
- Médiane de 3 à 5 répétitions après un appel d'échauffement, machine de développement (2 cœurs). Les scénarios « POST+DELETE » mesurent les deux appels ensemble.
- Profils `cProfile` des routes, et comparaison avec deux routes témoins hors atelier (`POST /ops` de l'éditeur, `GET /projects/{pid}`).

## Cause principale

**`localize.ui_lang()` relisait tout `settings.json` à chaque appel** (ouverture du fichier sur le bucket, analyse JSON, déchiffrement des clés d'API, validation Pydantic) quand le compte n'a pas de langue propre (comptes déclarés par variable d'environnement). Le code de l'atelier l'appelle des dizaines de fois par requête (`workshop.service.lang()` pour chaque message, libellé de phase, astuce, vue de séance) : **45 ouvertures de `settings.json` pour un seul `GET …/workshop`**, 12 pour un interrupteur de séance. Les autres écrans n'appellent presque jamais `ui_lang()`, d'où « seul l'atelier est lent ». Comme le front relit `GET …/workshop` + `GET …/inbox` puis `GET …/board` après chaque geste, un clic coûtait l'écriture + 2,9 s de relecture dans le banc.

Causes secondaires, propres au chemin d'écriture de l'atelier :

1. bail du scribe (`workshop-seat.json`) réécrit à chaque écriture (`service.require_scribe`), plus une relecture du fichier par `holds_pen` ;
2. `store.save` réécrivait quatre fichiers à chaque clic (`project.json`, `decisions.json`, `onto.ttl`, `shapes.ttl`), dont une sérialisation Turtle de l'ontologie alors que l'atelier ne la touche pas ;
3. `collab.json` relu jusqu'à 8 fois par requête (garde, `load_project`, `role_for`, `If-Match`, ETag) ; `project.json` analysé en entier (540 ko dans le banc) par chaque lecture, y compris pour un simple post-it ;
4. journal d'activité : relecture puis réécriture complète de `activity.jsonl`, et toutes ces E/S du garde faites **sur la boucle d'événements** (bloquant les flux SSE et les autres requêtes) ;
5. calcul de couverture des questions : extraction et normalisation des mots refaites des milliers de fois par vue (60 ms CPU par `GET …/workshop` sur le banc).

## Mesures (médianes, ms, latence disque simulée 50 ms)

| Route | Avant | Après | Après, mode `direct` | Après, sans latence (CPU) |
|---|---:|---:|---:|---:|
| PUT board/notes (déplacer un post-it) | 526 | 188 | 143 | 7 |
| POST + DELETE board/notes | 1 036 | 381 | 281 | 13 |
| PUT board/groups (déplacer un groupe) | 1 083 | 208 | 172 | 19 |
| POST + DELETE board/links | 1 009 | 372 | 277 | 14 |
| POST + DELETE board/dots | 1 134 | 382 | 287 | 18 |
| PUT sessions (interrupteur) | 2 371 | 233 | 167 | 32 |
| PUT sessions (minuteur) | 2 360 | 226 | 169 | 20 |
| PUT glossary/{id} | 1 772 | 225 | 203 | 29 |
| PUT settings (IA) | 1 831 | 220 | 165 | 20 |
| POST requests + dismiss | 1 299 | 371 | 272 | 6 |
| **GET …/workshop** | **2 859** | **30** | 29 | 10 |
| GET …/board | 375 | 23 | 25 | 6 |
| GET …/inbox | 359 | 20 | 19 | 2 |
| GET …/requests | 359 | 25 | 19 | 2 |
| GET …/sessions/{sid}/projection | 1 387 | 38 | 32 | 12 |
| témoin : POST /ops (éditeur) | 1 781 | 561 | 443 | 54 |
| témoin : GET /projects/{pid} | 253 | 31 | 43 | 15 |

Appels disque par requête (avant → après) : `GET …/workshop` 53 ouvertures → 0 ; `GET …/board` 6 → 0 ; déplacer un post-it 7 ouvertures, 1 fsync, 1 renommage → 1, 1, 1 ; interrupteur de séance 18 ouvertures, 7 fsync, 7 renommages → 3, 3, 3 (project.json, collab.json, activity.jsonl, écrits en parallèle).

Geste complet vu du front (écriture, puis relecture workshop + inbox en parallèle, puis board) : interrupteur de séance environ 5,6 s → 0,3 s dans le banc ; déplacement de post-it environ 3,8 s → 0,25 s.

Cible de la commande : lectures sous 100 ms, atteinte. Écritures sous 150 ms avec 50 ms de latence : atteinte pour un post-it **seulement en mode `direct`** (143 ms) ; en mode par défaut, une écriture atomique coûte à elle seule trois allers-retours (création du temporaire, fsync, renommage), soit 150 ms dans ce modèle, d'où 188 à 233 ms. Je n'ai pas activé le mode `direct` par défaut (voir « Reste à faire »).

## Correctifs (fichiers)

- `backend/ontoforge/settings/store.py::languages` et `backend/ontoforge/localize/__init__.py` : langues globales en cache, vidé à chaque `save`, revalidé par signature au plus une fois par seconde (modification hors serveur).
- `backend/ontoforge/fsutil.py` : cache de lecture par signature avec écriture traversante (`read_text`, `read_bytes`, `exists`) ; `stat` mémorisé pendant la requête ; écritures regroupées `deferred_write`, **vidées en parallèle avant l'envoi de la réponse** (`flush_parallel`, appelé par le garde ; une erreur d'écriture fait échouer la requête, aucune réponse réussie sans données sur le disque) ; hors requête, écriture immédiate ; `signature` stable ; option `ONTOFORGE_FS_WRITE_MODE=direct` (gcsfuse seulement) ; coupure `ONTOFORGE_WRITE_BEHIND=0`.
- `backend/ontoforge/collab/middleware.py` : contrôle d'accès, version, journal et vidage des écritures hors de la boucle d'événements (`anyio.to_thread.run_sync`) ; en-tête `X-Workshop-Event-Id` ; vidage aussi dans les autres branches et en cas d'exception.
- `backend/ontoforge/collab/access.py` : `read` par le cache, `_write` et `log` en écriture regroupée (journal lu depuis le cache), `signature` par `fsutil.signature`.
- `backend/ontoforge/projects/store.py` : `get`, `read_file` par le cache ; `save` en écriture regroupée (création : immédiate) et fichiers dérivés réécrits seulement si leur empreinte change ; `get_shared` (instance partagée en lecture seule) ; annexes `workshop-*.json` en écriture regroupée ; `remove_dir` (abandon des écritures en attente à la suppression).
- `backend/ontoforge/api/_common.py::load_shared` et `backend/ontoforge/api/workshop.py` : routes de lecture et de contribution de l'atelier sur l'instance partagée (aucune ne modifie le projet ; les écritures gardent `load_project(pid, "write")`).
- `backend/ontoforge/workshop/service.py::require_scribe` : bail réécrit seulement s'il a plus de `renew_seconds()` (1/30 du délai d'inactivité, 30 s par défaut) ; mots significatifs mémorisés (`_sig_words`) ; `assistant/docdraft.py::_words` et `assistant/docheur.py::nkey` mémorisés (fonctions pures).
- `backend/ontoforge/workshop/snapshots.py`, `backend/ontoforge/api/workshop_exports.py`, `backend/ontoforge/projects/krk.py` : signatures et lectures d'annexes par `fsutil` (écritures en attente comprises).

Garanties conservées : verrou d'écriture par projet (le vidage a lieu pendant qu'il est tenu), `If-Match` et `rev` (version augmentée quand `project.json` est écrit, test `test_every_write_is_on_disk_before_the_response`), bornes et droits inchangés, aucun prénom ajouté aux événements ni aux en-têtes. Corps de réponse inchangés ; seul ajout : `X-Workshop-Event-Id` (CONTRACTS §21, `journal/L62/perf-contrat.md`).

## Tests

- `backend/tests/test_l62_perf.py` (20 tests) : cache et écritures extérieures, écriture regroupée lue aussitôt puis sur le disque, signature stable, abandon à la suppression, erreur d'écriture remontée ; données sur le disque avant la réponse (lecture directe des fichiers), ETag égal à `rev` du disque, en-tête d'événement, bail renouvelé par paliers, fichiers dérivés intacts, langue suivie après `save` ; performance par **nombre d'appels disque** (déterministe : aucune ouverture pour les lectures en régime établi, une écriture par fichier changé, jamais `settings.json`, `onto.ttl`, `shapes.ttl`, `decisions.json`), puis une borne de temps large à 30 ms de latence.
- Suite complète `cd backend && pytest -q` : 2 197 réussis, 22 ignorés, 2 échecs tolérés (`test_l40_02_no_read_route_modifies_the_project_folder`, `test_layout_automaint`), les mêmes que sur `main`.

## Reste à faire

- **Mode `direct` en production** : il ferait passer une écriture de 3 à 2 allers-retours. À activer (`ONTOFORGE_FS_WRITE_MODE=direct` dans `deploy/cloudrun/env.yaml`) seulement après vérification dans la doc gcsfuse que l'objet n'est publié qu'au fsync ou à la fermeture (À VÉRIFIER) ; jamais sur un disque local.
- Le modèle de latence est une hypothèse (50 ms par opération, 2 ms par `stat`) : mesurer en production avec les journaux de requêtes de Cloud Run avant/après déploiement.
- Front : relire trois vues après chaque geste reste coûteux en allers-retours réseau ; le contrat des mises à jour optimistes est dans `journal/L62/perf-contrat.md` (autre agent).
- `auth/accounts.py` fait encore 3 `stat` de `accounts.json` par requête (cache par signature déjà en place ; négligeable si gcsfuse cache les métadonnées).
- `GET …/workshop` recalcule la couverture à chaque appel (10 ms CPU sur le banc après mémorisation) : un cache par signature du projet serait possible si le CPU de Cloud Run (1 vCPU) le rend visible.
- Une modification d'un fichier faite à la main sur le bucket pendant qu'une requête écrit le même fichier est écrasée (comme avant) ; un fichier remplacé hors serveur par un contenu de même taille à la même nanoseconde ne serait pas relu.
