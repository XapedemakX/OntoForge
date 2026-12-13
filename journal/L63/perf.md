# L63 : écritures lourdes du glossaire (mesures, correctifs, mode `direct`)

Auteur : devback, branche `lot/L63-serveur`. Banc : `cd backend && python -m tests.perf_workshop 50 5` (méthode de `journal/L62/perf-serveur.md` : 50 ms par ouverture, fsync, renommage ; 2 ms par `stat`). Nouveaux scénarios « (seule) » : chaque route chronométrée seule, préparation hors chrono ; filtre par fragment de nom en troisième argument (`python -m tests.perf_workshop 50 5 seule`). Les compteurs d'E/S de ces scénarios incluent la préparation.

## Mesures (médianes, ms, 50 ms de latence simulée)

| Route | Avant | Après | Avant, `direct` | Après, `direct` | CPU seul (après) |
|---|---:|---:|---:|---:|---:|
| POST glossary/{id}/promote | 576 | 254 | 214 | 204 | 65 |
| POST board/groups/{id}/to-term | 234 | 217 | 187 | 180 | 34 |
| POST disagreements | 223 | 209 | 174 | 159 | 26 |
| PUT disagreements/{id} | 224 | 208 | 175 | 163 | 26 |
| DELETE disagreements/{id} | 226 | 208 | 174 | 160 | 28 |
| POST glossary/{id}/disagreement (résolution) | 227 | 212 | 176 | 166 | 34 |
| POST rules/{id}/terms | 217 | 201 | 168 | 153 | 23 |
| DELETE rules/{id}/terms/{tid} | 216 | 202 | 169 | 154 | 24 |
| témoin : POST /ops (éditeur) | 561 (L62) | 246 | | | |
| PUT board/notes (déplacer) | 188 (L62) | 183 | 143 (L62) | 134 | |

Lectures inchangées (20 à 35 ms).

**Objectif < 150 ms : non atteint.** Ce qui reste, par écriture : trois fichiers écrits en parallèle (`project.json`, `collab.json`, `activity.jsonl`), chacun trois allers-retours en mode par défaut (temporaire, fsync, renommage : 150 ms, plancher du modèle) ou deux en mode `direct` (100 ms) ; plus l'analyse de `project.json` (environ 26 ms pour 540 ko) et une dizaine de `stat`. En mode `direct`, les écritures simples sont à 150-165 ms, la promotion à 200 ms (opérations d'ontologie, historique, `onto.ttl`).

## Correctifs

1. `projects/store.py::_side_write` : `decisions.json`, `onto.ttl`, `shapes.ttl` en écriture regroupée (avant : synchrones, l'une après l'autre, chacune 150 ms dans le banc) ; `ops-history.json` ajouté à `DEFERRED_RE`. Effet surtout sur la promotion (576 → 254) et toute opération d'ontologie (`POST /ops` 561 → 246). Toujours sur le disque avant la réponse (vidage parallèle du garde L62). Différence : un échec d'écriture d'un fichier dérivé fait maintenant échouer la requête (avant : seulement journalisé).
2. `projects/store.py::_side_changed` : plus de `stat` quand la signature mémorisée est la même (fichier écrit par ce processus).
3. `fsutil.py` : un `stat` mémorisé pendant la requête ne tombe que si CE fichier a été écrit (`_wrote_at`) ; avant, toute écriture les invalidait tous. `forget` purge aussi la mémoire de la requête. `deferred_write` teste le dossier par `stat` mémorisé (`_is_dir`) ; le vidage ne refait plus `is_dir` (l'absence du dossier est rattrapée par `FileNotFoundError`).
4. Réponses des désaccords (création, modification, suppression, résolution) : `markers` ajouté (contrat §3), calculé une fois.

Essayé puis retiré : copie profonde de l'instance partagée au lieu d'analyser `project.json` pour une écriture (13 ms au lieu de 26) ; perdant, car chaque écriture change la signature et oblige à analyser de nouveau avant de copier (+17 ms mesurés).

## Mode `ONTOFORGE_FS_WRITE_MODE=direct` sur Cloud Run (étude, non activé)

Ce que dit la documentation :
- Cloud Storage FUSE garde un fichier nouveau ou modifié dans un fichier temporaire local « jusqu'à sa fermeture ou sa synchronisation », puis l'envoie (page « Cloud Storage FUSE », docs.cloud.google.com/storage/docs/gcs-fuse).
- Depuis gcsfuse 3.0, les écritures en flux (*streaming writes*) sont actives par défaut : les données partent au fil de l'écriture, `fsync` ne finalise pas l'objet, « seuls les objets finalisés sont visibles », la donnée n'est garantie sur Cloud Storage qu'après la fermeture ; une lecture du même fichier pendant l'écriture finalise l'objet (docs/semantics.md du dépôt gcsfuse, lu par une copie miroir : À VÉRIFIER sur le dépôt officiel et pour la version de gcsfuse de Cloud Run).
- Le renommage d'un dossier n'est pas atomique sur un bucket plat (atomique avec l'espace de noms hiérarchique) ; la doc ne décrit pas le renommage d'un fichier (copie puis suppression probable sur bucket plat : À VÉRIFIER).
- Cloud Storage : lecture après écriture fortement cohérente, y compris pour le remplacement d'un objet ; atomicité garantie pour la plupart des opérations sur un objet ; un envoi n'est visible qu'une fois terminé (docs.cloud.google.com/storage/docs/consistency).

Conclusion :
- Sur le bucket, une écriture en place (ouvrir, écrire, fermer) publie un objet entier à la fermeture : un lecteur voit l'ancien objet ou le nouveau, jamais un morceau, **à une exception près** : une lecture du même fichier pendant l'écriture en flux le finalise avec un contenu partiel. Dans OntoForge, les écritures d'un projet passent sous le verrou du projet et les lectures du même processus passent par le cache de `fsutil` (contenu en attente compris) ; mais une lecture par signature changée (autre requête, autre instance Cloud Run) pendant l'écriture reste possible. Risque faible mais réel : **ne pas activer sans** monter le bucket avec `--enable-streaming-writes=false` (écritures préparées en local, publiées à la fermeture ou au fsync) ; Cloud Run permet-il ces options de montage (`mount-options`) : À VÉRIFIER.
- Le mode par défaut (temporaire + renommage) n'est pas plus sûr sur un bucket plat si le renommage d'un fichier y est une copie suivie d'une suppression (À VÉRIFIER) : il coûte un aller-retour de plus pour une garantie qui vient en réalité de l'objet Cloud Storage.
- Gain mesuré : environ 45 ms par écriture (une écriture simple de 205 à 160 ms).
- Décision : non activé (`deploy/cloudrun/env.yaml` inchangé). À trancher par Jerem après vérification des deux points À VÉRIFIER et un essai sur le service réel (journaux de requêtes Cloud Run avant/après). Jamais sur un disque local.

## Pour passer sous 150 ms (reste à faire, non fait)

- Ne plus analyser `project.json` à chaque écriture : garder l'instance écrite comme instance partagée après `save` (exige qu'aucune route ne modifie le projet après l'avoir sauvegardé : à auditer).
- Journal d'activité et version (`collab.json`) : un seul fichier par écriture au lieu de deux (changement de format, migration).
- Mode `direct` (ci-dessus).
