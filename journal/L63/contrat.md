# L63 : contrat serveur ↔ écrans (projection stricte, « Prendre la main », écritures instantanées)

Auteur : devback (branche `lot/L63-serveur`). Destinataire : l'agent écrans (branche `lot/L63-ecrans`). Décisions de Jerem du 13/12.
Tout ce qui suit est **additif** : les corps déjà décrits dans `docs/CONTRACTS.md` §21 et §22 ne perdent aucun champ.
Les codes d'erreur sont stables ; le message (`detail`) est traduit côté serveur.

## 1. Projection stricte par séance (D-L63-01)

### Champ de séance

| Champ | Type | Défaut | Où on le lit | Où on l'écrit |
|---|---|---|---|---|
| `strict_scope` | booléen | `true` (séances nouvelles **et** séances existantes, à la lecture) | `GET …/workshop` → `sessions[i].strict_scope` ; réponse de `PUT …/sessions/{sid}` et des routes qui renvoient la séance ; `GET …/sessions/{sid}/projection` → `strict_scope` (racine) | `POST …/sessions` et `PUT …/sessions/{sid}` avec `{strict_scope: true|false}` : scribe (éditeur ou propriétaire tenant la main), comme les autres options de séance ; pas réservé au propriétaire |

Effet de `strict_scope: true` : la vue projetée (`glossary`, `questions`, `open_points`, `rules`, `counts`, `map`, `pending`, marqueurs ≠ de termes) et le compte rendu de séance (portée « séance ») ne montrent que les éléments dont `origin.session_id` est **cette** séance. `strict_scope: false` : comportement L62 (éléments sans séance d'origine visibles dans toutes les séances).
`GET …/workshop` (vue du scribe) reste la vue du projet entier, sans filtre.

Erreurs de `PUT …/sessions/{sid}` : `422 bad_type` (`field: strict_scope`) si ce n'est pas un booléen ; `409 session_closed` (séance close, comme les autres options).
Événement : `session.updated` porte en plus `strict_scope` (booléen). Journal d'activité : action `workshop_scope` (séance, nouvelle valeur).

### Compteur des éléments orphelins (avertissement « N éléments sans séance d'origine sont masqués »)

`GET …/workshop` → `orphans` (racine) :

```json
{"count": 12, "glossary": 7, "questions": 3, "open_points": 1, "rules": 1, "no_session": 10, "deleted_session": 2}
```

Orphelin = terme, question, point ouvert ou règle dont `origin.session_id` est vide (`no_session`) ou désigne une séance supprimée (`deleted_session`). Une séance stricte les masque tous ; une séance non stricte masque seulement `deleted_session` (comme L62). Avertissement suggéré : si la séance courante est stricte et `orphans.count > 0`.
Les sources de données (matrice), les désaccords et les propositions de la file ne sont pas comptés. Une proposition faite sans séance n'apparaît plus dans `pending` d'une projection stricte.

### Rattacher des orphelins à une séance

`POST …/workshop/sessions/{sid}/attach-orphans` — niveau `write` au garde (If-Match, verrou), main du scribe exigée (`X-Workshop-Seat`), comme toute écriture du glossaire.

Corps (facultatif) : `{}` ou absent = tous les orphelins ; `{"ids": ["t-…", "q-…"]}` = seulement ceux-là (au plus 4 000 identifiants, chaînes de 40 caractères au plus). Un identifiant inconnu ou qui n'est pas orphelin est ignoré et listé dans `skipped`.

Réponse 200 :

```json
{"session_id": "s-…", "count": 9,
 "attached": {"glossary": ["t-…"], "questions": [], "open_points": [], "rules": []},
 "skipped": [], "orphans": {"count": 3, "glossary": 0, "…": 0}}
```

Effet : `origin.session_id` de chaque élément devient `sid` ; `origin.phase` est gardée si elle existe dans le déroulé de la séance, sinon vidée ; auteur et date d'origine inchangés.
Erreurs : `404 session_not_found` ; `409 session_closed` ; `409 scribe_required|scribe_busy|scribe_lost` ; `422 bad_type` (`ids` pas une liste de chaînes) ; `422 too_many` (`field: ids`, `max: 4000`) ; `422 unknown_field`.
Événement : `items.attached {session_id, count, kinds: {glossary, questions, open_points, rules}}` (nombres seulement), séance `sid`. Journal d'activité : `workshop_attach` (séance, nombre).
Front : appliquer la réponse (déplacer les identifiants de `attached` dans la séance, remplacer `orphans`) sans relire la vue.

### `.krk` et compte rendu

`.krk` : `strict_scope` voyage dans `project.json` (modèle `Session` validé) ; à l'import, la valeur du fichier est reprise telle quelle ; une valeur non booléenne fait refuser l'archive (422 du `.krk`, comme tout champ invalide) ; absent = `true`.
Compte rendu (PDF, DOCX, Markdown) : ligne « Portée de la projection : stricte (éléments de la séance seulement) | élargie (avec les éléments sans séance) » dans le cadrage ; la sélection « séance » suit le réglage.

## 2. « Prendre la main » (D-L63-02)

`POST …/workshop/scribe` avec `{"force": true}` :

| Appelant | Main libre ou inactive | Main tenue et active par un autre |
|---|---|---|
| propriétaire | 200 | 200 (reprise forcée) |
| **éditeur** (nouveau) | 200 | 200 (reprise forcée) |
| lecteur (participant), jeton de place prêté | 403 `read_only` (garde) | 403 `read_only` |
| non-membre | 404 | 404 |

- Sans `force` (ou `force: false`) sur une main active d'un autre : `409 scribe_busy`, avec en plus `can_force: true|false` (vrai pour un éditeur ou le propriétaire) pour n'afficher le bouton qu'à ceux qui peuvent. **L'écran doit demander confirmation** avant d'envoyer `force: true`.
- `force` doit être un booléen : sinon `422 bad_type`.
- If-Match : la route est une écriture au garde ; pour une reprise forcée, l'en-tête `If-Match` est **exigé** dès que l'authentification est active : absent → `428 precondition_required` ; version dépassée → `409 conflict` (rien n'est pris : l'écran relit et redemande). Les écritures d'un même projet sont sérialisées : la reprise ne s'intercale jamais au milieu d'une écriture du scribe en cours.
- Débit : au plus une reprise forcée par projet toutes les 10 s, et 5 par compte sur 10 min → `429 force_too_soon` (`seconds`), en-tête `Retry-After`. Variables : `ONTOFORGE_WORKSHOP_FORCE_COOLDOWN_S` (10), `ONTOFORGE_WORKSHOP_FORCE_PER_WINDOW` (5), fenêtre 600 s.
- Réponse 200 : `{seat, scribe, renewed: false, took_from: "<login>", forced: true}` (`forced: false` pour une prise normale).
- Événements : `scribe.changed {login, active: true}` (inchangé), puis **`scribe.taken_over {login, previous, at}`** (comptes, jamais de prénom de participant). L'ancien scribe reçoit l'événement et voit `409 scribe_lost` à sa prochaine écriture. **La vue projetée n'affiche pas cet événement** (ni compte ni prénom à l'écran projeté).
- Journal d'activité : `scribe_forced` (compte de l'auteur, `previous`).

## 3. Écritures instantanées du glossaire (D-L63-03)

Routes : `POST …/glossary/{id}/promote`, `POST …/board/groups/{id}/to-term`, `POST …/glossary/{id}/disagreement` (résolution), `POST|PUT|DELETE …/disagreements[/{id}]`, `POST …/rules/{id}/terms`, `DELETE …/rules/{id}/terms/{term_id}`, `POST …/glossary/{id}/promote-candidate`, `POST …/board/links/{id}/to-relation`.

- **Corps : inchangés** (déjà des deltas : l'élément écrit, `{deleted}`, ou l'objet de résultat décrit en §21-22). **Révision : l'en-tête `ETag`** (version après l'écriture, à reprendre dans `If-Match`) ; `X-Workshop-Event-Id` comme en L62. Le front applique la réponse sans relire `GET …/workshop`.
- Seul ajout de corps : les réponses de `POST|PUT|DELETE …/disagreements[/{id}]` et de la résolution portent `markers` (liste des marqueurs ≠ du projet, même forme que `GET …/workshop` → `disagreement_markers`), pour mettre à jour les ≠ sans relire.
- Objectif serveur : < 150 ms par écriture à 50 ms de latence disque simulée ; **atteint nulle part** : 200 à 215 ms (promotion 254) en mode par défaut, 150 à 165 ms (promotion 204) en mode `direct`. Mesures et raisons : `journal/L63/perf.md`. Le front doit donc garder l'affichage optimiste (L62).
