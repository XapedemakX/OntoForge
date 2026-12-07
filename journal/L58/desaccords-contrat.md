# L58 : désaccords signalés enregistrés sur le serveur, contrat pour les écrans

Auteur : devback (branche `integration/L58-L59`). Destinataire : l'agent des écrans. Origine : revue scout, bloquant B1
(`journal/L58/revue-scout.md`) et points M4 et M5 du carnet. Détail : CONTRACTS.md §22.1 (« Désaccords signalés ») et §23
(`.krk`). Routes sous `/api/projects/{pid}/workshop`.

Ce qui change pour l'écran Désaccords : les signalements du BA ne vivent plus dans `sessionStorage` mais dans
`GET …/workshop` → `disagreements`. Tout membre les voit, ils survivent à la fermeture de l'onglet et au changement de
scribe, ils partent dans le `.krk` et dans le compte rendu. Les désaccords repérés par Krakie (même nom, synonyme) restent
calculés côté écran comme aujourd'hui ; « Signaler » écrit désormais sur le serveur.

## Modèle

```
Disagreement = {
  id,                                   // "d-xxxxxxxx"
  session_id,                           // séance où il a été entendu
  kind: "same_word" | "two_words",
  term_id,                              // le mot (same_word) ou le premier mot (two_words)
  other_term_id: string | null,         // second mot (two_words seulement)
  term_text, other_term_text,           // libellés au moment du signalement (lisibles même si un terme disparaît plus tard)
  definition,                           // same_word : l'autre définition entendue (obligatoire, 1 000) ; two_words : ""
  reason,                               // motif court, facultatif, 200 caractères
  said_by,                              // prénom ou rôle de qui l'a soulevé, facultatif, 80 (mêmes contrôles que les prénoms)
  status: "open" | "resolved",
  outcome: null | "keep_both" | "merge" | "open_point",
  open_point_id: string | null,         // issue « point ouvert » : le point créé
  resolved_at, resolved_by,             // compte posé par le serveur
  created_at, updated_at, created_by    // created_by : compte posé par le serveur (jamais envoyé par l'écran)
}
```

## Routes

| Méthode | Chemin | Qui | Corps | Réponse |
|---|---|---|---|---|
| GET | `/disagreements` | tout membre | — | `{disagreements: [Disagreement]}` (aussi dans `GET …/workshop` → `disagreements`) |
| POST | `/disagreements` | éditeur + scribe | `{session_id, kind, term_id, other_term_id?, definition?, reason?, said_by?}` | `Disagreement` (201) |
| PUT | `/disagreements/{id}` | éditeur + scribe | `{reason?, definition?, said_by?, status?, outcome?}` | `Disagreement` |
| DELETE | `/disagreements/{id}` | éditeur + scribe | — | `{deleted: id}` |
| POST | `/glossary/{term_id}/disagreement` | éditeur + scribe (existant) | champs existants + `disagreement_id?` | réponse existante + `disagreement` (l'objet mis à jour, ou `null`) |

- Trancher un désaccord signalé : appeler la route existante `…/glossary/{term_id}/disagreement` avec
  `disagreement_id` ; le serveur le passe `resolved` avec l'`outcome` choisi (et `open_point_id` pour un point ouvert).
  `kind`, `term_id` et `other_term_id` doivent correspondre au signalement (422 `disagreement_mismatch` sinon).
- `PUT` : `status: "resolved"` exige `outcome` ; `status: "open"` rouvre (efface l'issue). On ne change ni le type ni les
  termes d'un signalement : le supprimer et en signaler un autre.

Contrôles et erreurs :
- terme inconnu : 404 `term_not_found` ; séance inconnue : 404 `session_not_found` ;
- `two_words` sans second mot, ou le même mot deux fois : 422 `bad_value` (`other_term_id`) ; `same_word` avec un second
  mot : 422 `bad_value` ; `same_word` sans autre définition : 422 `required` (`definition`) ;
- déjà signalé et encore ouvert (même type, même paire dans n'importe quel ordre) : 409 `duplicate_disagreement` (`id`) ;
- textes : 422 `too_long`, `bad_chars`, `bad_first_name` (`said_by`) ; champ inconnu (`created_by`, `status` à la
  création…) : 422 `unknown_field` ;
- 300 désaccords au plus par projet (422 `limit_reached`) ;
- inconnu : 404 `disagreement_not_found`.

Cascade : un terme supprimé emporte les désaccords **ouverts** qui le citent (événement `disagreement.deleted` avec
`cascade: true`) ; un désaccord résolu reste, sa référence au terme passe à `null` et ses libellés `term_text` /
`other_term_text` restent. Fusion « un seul sens » : les références au mot fondu sont redirigées vers le mot gardé ; un
désaccord ouvert qui ne relie plus qu'un mot à lui-même est supprimé (cascade).

## Événements

| Type | Données |
|---|---|
| `disagreement.added` | `{id, session_id, kind, term_id, other_term_id, status, outcome}` |
| `disagreement.updated` | idem |
| `disagreement.deleted` | `{id}` ; cascade : `{id, cascade: true}` |

Ni motif, ni prénom, ni autre définition dans les événements : l'écran relit `GET …/workshop` ou `GET …/disagreements`.

## « Demander au groupe » (M4)

`PUT …/sessions/{sid}` accepte deux nouvelles formes de `focus` :
- `{kind: "disagreement", id}` : un désaccord signalé ;
- `{kind: "term", id, other_id}` : deux mots repérés par Krakie, sans signalement enregistré.

La réponse (`Session.focus`) les renvoie telles quelles. La vue projetée (`…/sessions/{sid}/projection` → `focus`)
expose alors `terms: [{id, term, definition}]` (les deux mots et leurs définitions ; un seul pour `same_word`) et, pour
`same_word`, `other_definition` (la définition concurrente) ; `text` vaut « A / B ». Un focus simple sur un terme garde la
forme d'avant. 422 `focus_not_found` si un des deux termes ou le désaccord n'existe pas.

## Responsable d'un point ouvert (M5)

Vérifié : le serveur n'impose ni ne devine aucun responsable (`owner` vide par défaut, à la création d'un point ouvert
comme dans l'issue « point ouvert » d'un désaccord). Le pré-remplissage vu sur la capture vient de l'écran : laisser le
champ vide et proposer les participants.
