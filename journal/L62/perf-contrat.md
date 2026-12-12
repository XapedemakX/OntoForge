# L62 : ce que le serveur renvoie après chaque écriture de l'atelier (contrat pour les mises à jour optimistes du front)

Auteur : devback (lot L62, latence serveur). Destinataire : l'agent front (mises à jour optimistes). Source : `backend/ontoforge/api/workshop.py` et `backend/ontoforge/collab/middleware.py` de la branche `fix/L62-latence-serveur`.

## Ce qui ne change pas

- **Les corps de réponse restent ceux de `docs/CONTRACTS.md` §21 et §22.** Aucune route d'écriture de l'atelier ne renvoie la vue complète : chacune renvoie déjà l'élément écrit (le delta) ou `{deleted: id}`. Le front peut donc appliquer la réponse telle quelle, sans relire `GET …/workshop`.
- Codes d'erreur, en-têtes exigés (`X-Workshop-Seat`, `If-Match`, `X-CSRF-Token`), bornes et droits : inchangés.

## Ce qui s'ajoute (additif, rétrocompatible)

| En-tête de réponse | Routes | Valeur | Usage côté front |
|---|---|---|---|
| `X-Workshop-Event-Id` | toute réponse réussie (< 400) d'une route `/api/projects/{pid}/workshop…`, lecture comprise | identifiant du dernier événement publié pour le projet au moment de la réponse, même format que les événements SSE (`<epoch>-<seq>`) | les événements de **sa propre écriture** ont un `seq` inférieur ou égal : le front peut ne pas recharger pour ces événements-là (même type, même `id` d'élément) ; tout événement d'un `seq` supérieur vient d'ailleurs et se traite comme avant |
| `ETag` | inchangé : toute réponse réussie d'une route avec projet | version du projet (`collab.json`, `rev`) après l'écriture | à reprendre dans `If-Match` pour la prochaine écriture de niveau « write » (le front le fait déjà) |

Règle de comparaison : même `epoch` (partie avant le tiret) et `seq` (partie après) entier. `epoch` différent : redémarrage du serveur, tout recharger (comme `reset`).

## Réponse par écriture

Les noms d'événements sont ceux du flux (`GET …/workshop/events`) ; ils partent avant la réponse.

| Geste | Route | Corps de la réponse (delta) | Événements |
|---|---|---|---|
| Déplacer, réécrire, regrouper un post-it | `PUT /board/notes/{id}` | `Note` complète (`x`, `y`, `group_id`, `text`, `nature`, `phase`, `updated_at`…) | `note.updated` (post-it au mur seulement) |
| Poser un post-it | `POST /board/notes` (201) | `Note` | `note.added` |
| Retirer un post-it | `DELETE /board/notes/{id}` | `{deleted}` | `note.deleted`, puis `link.deleted {cascade: true}` par lien emporté ; les gommettes du post-it partent aussi (pas d'événement `dots.changed` : relire `GET /board` si les gommettes sont affichées) |
| Accepter, refuser un post-it de Krakie | `POST /board/notes/{id}/accept`, `…/reject` | `Note` | `note.decided` (+ `note.added` si accepté) |
| Créer, déplacer, renommer un groupe | `POST /board/groups` (201), `PUT /board/groups/{id}` | `Group` (à la création, les post-it de `note_ids` reçoivent `group_id` : à refléter côté front) | `group.added`, `group.updated` |
| Supprimer un groupe | `DELETE /board/groups/{id}` | `{deleted}` (ses post-it restent, dégroupés ; liens et gommettes du groupe partent) | `group.deleted`, `link.deleted {cascade: true}` |
| Tracer, renommer, inverser, effacer un lien | `POST /board/links` (201), `PUT /board/links/{id}`, `DELETE …` | `Link`, ou `{deleted}` | `link.added`, `link.updated`, `link.deleted` |
| Poser, retirer une gommette | `POST /board/dots` (201), `DELETE /board/dots/{id}` | `Dot`, ou `{deleted}` | `dots.changed {phase, tallies}` (totaux recalculés : la source de vérité pour les compteurs) |
| Interrupteurs, minuteur, phase, focus, options de séance | `PUT /sessions/{sid}` | séance complète avec `timer` et `participants_check` | `phase.changed`, `timer.changed`, `focus.changed`, `session.updated` selon ce qui a changé |
| Pause, reprise, réouverture | `POST /sessions/{sid}/pause`, `…/resume`, `…/reopen` | séance complète | `session.paused`, `session.resumed`, `session.reopened` |
| Clôture | `POST /sessions/{sid}/close` | `{session, snapshot, dropped}` | `snapshot.deleted`…, `snapshot.created`, `session.closed` |
| Instantané manuel | `POST /sessions/{sid}/snapshots` (201) | métadonnées de l'instantané | `snapshot.created` |
| Glossaire, questions, points ouverts, règles, sources | `POST`/`PUT /{glossary,questions,open-points,rules,data-sources}[/{id}]` | l'élément tel que la vue le montre (terme avec `promotion_state` ; question avec `covered`, `level`, `terms`, `glossary_hints` ; règle avec complétude et Data Gap) | `term.added`/`updated`, etc. ; `coverage.changed {summary}` après une question ou un terme |
| Supprimer un de ces éléments | `DELETE …/{id}` | `{deleted}` | `….deleted`, `disagreement.deleted {cascade}` et `markers.changed` si des désaccords partent |
| Réglages du projet (IA, niveaux) | `PUT /settings` | réglages complets | `settings.changed` |
| Demandes des participants | `POST /requests` (201), `DELETE /requests/{id}`, `POST /requests/{id}/{acknowledge,done,dismiss,give-floor}` | la demande vue par l'appelant (rang dans la file) | `request.created`, `request.updated` (y compris pour la main levée qui perd la parole) |
| Pause depuis une demande | `POST /requests/{id}/pause-session` | `{request, session}` | `session.paused` ou `session.resumed`, `request.updated` |
| Prendre, rendre la main | `POST /scribe`, `DELETE /scribe` | `{seat, scribe, renewed, took_from}` ; `{scribe: null}` | `scribe.changed` |

## Durées serveur à attendre (mesurées, voir `journal/L62/perf-serveur.md`)

Banc avec 50 ms de latence disque simulée par ouverture, fsync et renommage : lectures (`GET …/workshop`, `…/board`, `…/inbox`, `…/requests`, projection) entre 20 et 40 ms ; écritures d'atelier entre 190 et 235 ms (une écriture atomique coûte trois allers-retours disque), 145 à 205 ms si le mode `ONTOFORGE_FS_WRITE_MODE=direct` est activé sur le bucket. **Toute réponse réussie est envoyée après que ses données sont sur le disque** (écritures regroupées et vidées en parallèle avant la réponse) : le front n'a rien à attendre de plus, et une lecture suivante, par n'importe quel client, voit l'état écrit.

## Recommandation au front

Après une écriture réussie : appliquer le corps de la réponse à l'état local, puis ne pas relancer `GET …/workshop` + `GET …/inbox` + `GET …/board` en série pour un geste du tableau (déplacement, gommette, lien) ; garder le rechargement groupé (`batcher`) pour les événements des autres et pour les gestes qui touchent la vue d'ensemble (promotion, suppression avec cascade, changement de phase).
