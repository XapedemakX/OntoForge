# L58 : liens nommés entre cartes du tableau, contrat pour les écrans

Auteur : devback (branche `lot/L58-serveur`). Destinataire : l'agent des écrans. Détail : CONTRACTS.md §22 (« Liens entre
cartes »). Routes sous `/api/projects/{pid}/workshop`.

## Modèle

```
Link = {
  id, session_id,
  source, source_kind: "note" | "group",   // extrémité de départ (le lien a un sens : source → target)
  target, target_kind: "note" | "group",   // extrémité d'arrivée
  label,                                   // nom du lien (verbe), 80 caractères au plus en saisie ; "" = flèche sans verbe
  result,                                  // ce qu'il est devenu (relation candidate), sinon null
  created_at, updated_at, created_by       // created_by : compte posé par le serveur
}
```

Migration : un lien enregistré avant ce changement n'a pas `source_kind` ni `target_kind` ; il se charge avec `"group"`
des deux côtés (rien à faire côté écran, mais lire désormais les deux champs). Un libellé ancien de 81 à 120 caractères
reste lisible ; seule une nouvelle saisie est limitée à 80.

## Routes

| Méthode | Chemin | Qui | Corps | Réponse |
|---|---|---|---|---|
| POST | `/board/links` | tout membre (niveau contribute, comme un post-it) | `{session_id, source, target, label?}` | `Link` (201) |
| PUT | `/board/links/{id}` | auteur du lien ou scribe | `{label?, reverse?: true}` | `Link` |
| DELETE | `/board/links/{id}` | auteur du lien ou scribe | — | `{deleted: id}` |
| POST | `/board/links/{id}/to-relation` | éditeur + scribe (inchangé) | inchangé | inchangé, plus le refus détaillé ci-dessous |

`source` et `target` : soit un objet `{kind: "note" | "group", id}`, soit (compatibilité) une chaîne, lue comme un
identifiant de groupe. `reverse: true` inverse le sens du lien.

Contrôles et erreurs :
- extrémité inconnue : 404 `note_not_found` / `group_not_found` ; d'une autre séance : 422 `board_other_session` ;
- post-it hors du mur (bac de Krakie, rejeté) : 409 `note_not_on_wall` ;
- un élément vers lui-même : 422 `link_same_group` (deux fois le même groupe) ou `link_self` (deux fois le même post-it) ;
- doublon exact (mêmes extrémités, même sens, même nom sans casse) : 409 `duplicate_link` (aussi pour `reverse`) ;
- nom : 422 `too_long` (80), `bad_chars` ; champ inconnu (`author`, `created_by`…) : 422 `unknown_field` ;
- limites : 600 liens par projet, 300 par séance (422 `board_limit`) ; débit commun du tableau (30 créations, 240
  modifications par minute et par compte, 429 `board_rate`) ;
- modifier ou supprimer le lien d'un autre sans tenir la main : 403 `not_author`.

Krakie ne crée jamais de lien (aucun chemin serveur ; ses propositions restent des post-it au bac).

Effacement en cascade : supprimer un post-it ou un groupe supprime les liens qui le touchent (et la suppression d'une
séance, tout son tableau). Un post-it regroupé garde ses liens.

## Passage au modèle (`to-relation`)

Toujours le scribe, toujours `apply_ops` pour la promotion. Une extrémité « devient terme » si son groupe ou son post-it
a déjà été transformé en terme du glossaire (`result.kind = "term"`, terme encore présent).
- les deux extrémités sont des termes : relation candidate, comme aujourd'hui (groupe ↔ groupe, post-it ↔ post-it,
  post-it ↔ groupe) ;
- sinon : 409 `link_ends_not_terms` avec `pending: [{kind, id, text}]`, les extrémités à transformer d'abord en termes
  (`…/board/groups/{id}/to-term` ou `…/board/notes/{id}/to-item` avec `as: "term"`) ; le lien reste au mur ;
- lien sans nom : 422 `link_needs_label` (signal « flèche sans verbe », aussi remonté par Krakie : `arrow_without_verb`,
  et par l'astuce `sentence_test`).

## Événements

| Type | Données |
|---|---|
| `link.added` | `{id, source, source_kind, target, target_kind, label}` |
| `link.updated` | `{id, source, source_kind, target, target_kind, label}` ; après `to-relation` : `{id, term_id}` (inchangé) |
| `link.deleted` | `{id}` ; effacement en cascade : `{id, cascade: true}`, publié après `note.deleted` ou `group.deleted` |

Vue projetée : `board.links [{id, source, source_kind, target, target_kind, label}]`.
