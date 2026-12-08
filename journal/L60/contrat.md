# L60 : contrat serveur ↔ écrans (cycle de vie, déroulé, pause et clôture, instantanés, IA du propriétaire, marqueur ≠)

Auteur : devback (branche `lot/L60-serveur`). Destinataire : l'agent des écrans (branche `lot/L60-ecrans`). Décisions de
Jerem du 07/12 (D-L60-01 à D-L60-05, voir `journal/decisions.md` à la clôture). Routes sous `/api/projects/{pid}/workshop`.
Toutes les écritures gardent les règles habituelles : rôle du partage, `If-Match`, main du scribe (`X-Workshop-Seat`)
sauf mention contraire. Rétrocompatible : champs ajoutés ; un projet enregistré avant L60 se charge sans perte.

Ce document fait foi pour les écrans. S'il diverge du code, le code de la branche `lot/L60-serveur` gagne et l'écart va dans
`journal/L60/echanges.md`.

---

## 1. Cycle de vie optionnel (D-L60-01)

### Réglage par séance

`Session.lifecycle_enabled: bool` (faux par défaut). `PUT /sessions/{sid} {lifecycle_enabled: true|false}` (scribe).
Événement `session.updated {id, title, lifecycle_enabled}`.

Rien n'est perdu à la bascule : les cycles de vie déjà saisis restent dans le projet, seulement masqués.

### Modèle

```
GlossaryTerm.lifecycle = null | {
  states:      [{id, label}],                    // ordonnés ; 1 à 12 ; label 60 car. au plus, unique sans casse
  transitions: [{id, name, source, target}],     // 0 à 30 ; name 60 car. ; source / target = id d'état
  updated_at, updated_by
}
```

### Routes

| Méthode | Chemin | Qui | Corps | Réponse |
|---|---|---|---|---|
| PUT | `/glossary/{tid}/lifecycle` | écriture + scribe | `{session_id, states: [{id?, label}], transitions: [{id?, name, source, target}]}` | terme (vue habituelle, avec `lifecycle`) |
| DELETE | `/glossary/{tid}/lifecycle?session_id=` | écriture + scribe | — | terme (`lifecycle: null`) |

- Remplacement complet (états puis transitions). `id` d'état facultatif : sans `id`, le serveur en donne un (`st-xxxxxxxx`) ;
  un `id` inconnu du cycle actuel est refusé (422 `bad_value`). `source` et `target` d'une transition : `id` d'un état
  OU son `label` (comparaison sans casse) : l'écran peut créer états et transitions dans le même appel.
- Refus : 409 `lifecycle_disabled` (option éteinte sur la séance `session_id`), 409 `term_not_promoted` (terme jamais promu
  ou promotion annulée), 404 `term_not_found` / `session_not_found`, 422 `required` (`states` vide, `label`, `name`),
  `too_long`, `bad_chars`, `too_many` (12 états, 30 transitions), `duplicate_state` (deux libellés identiques),
  `bad_value` (`source` / `target` introuvable, transition d'un état vers lui-même acceptée), `unknown_field`,
  409 `session_closed` (séance close).
- Événement `term.lifecycle_changed {id, term, states, transitions}` (nombres d'états et de transitions seulement).

### Exposition (option éteinte = rien de visible)

- `GET /workshop` : chaque terme porte `lifecycle` **seulement si au moins une séance du projet a l'option active** ;
  sinon la clé est absente. `sessions[].lifecycle_enabled` est toujours présent (c'est l'interrupteur).
- Vue projetée de la séance S (`GET /sessions/{sid}/projection`) : `glossary[].lifecycle {states: [label], transitions: [{name, source, target}]}`
  (libellés seulement) seulement si S a l'option ; sinon clé absente.
- Frise d'événements `GET /board/timeline?session_id=` : `{session_id, enabled, events, missing_from_glossary}`.
  Option éteinte : `enabled: false`, listes vides (les post-it « événement » restent au mur et dans le tableau, rien
  n'est supprimé). Option active : `enabled: true` et le contenu habituel.
- Krakie, signal `phantom_entity` (entité fantôme du framework : un concept qui ne change jamais, sans cycle de vie) :
  **un terme promu en classe (ou relié à une classe existante) sans cycle de vie**, une remarque par terme,
  `targets [{kind: "term", id}]`. Seulement si l'option est active sur la séance demandée ; plus jamais sur un groupe vide.
- Astuces (D-L60-06, remplace la reformulation initiale) : l'astuce `passport` n'existe qu'option allumée ; éteinte, elle est
  absente de `framework.facilitator_tips` (une séance au moins avec l'option) et jamais proposée par `POST /krakie/tips`.
- Compte rendu : colonne « Cycle de vie » du glossaire (états dans l'ordre) seulement si la séance a l'option.
- Questions d'or « passeport ou tampon » (D-L60-06) : option éteinte, `framework.granularity_questions` vide,
  `granularity.lifecycle`, `granularity.independent_links` absents des termes et `granularity_suggestion` à `null` (décision et
  passeport d'un tampon gardés, réponses conservées) ; écrans : questions et suggestion retirées de la fiche du terme
  (« Concept ou attribut ? »), sortie attendue de la découverte sans le test. Allumée : inchangé.

---

## 2. Déroulé souple par séance (D-L60-02)

### Modèle

```
Session.agenda = [AgendaPhase]          // ordonné ; l'ordre de la liste est l'ordre du déroulé
AgendaPhase = {
  id,                                   // phase intégrée : son identifiant (framing, discovery, draft_modeling,
                                        //   source_mapping, rules_capture, wrap_up) ; personnalisée : "x-<8 hex>"
  builtin: "framing" | … | null,        // null = phase personnalisée
  label: "",                            // vide = libellé par défaut d'une phase intégrée ; obligatoire pour une personnalisée (80)
  enabled: true,
  planned_min: 1…480,
  instruction: ""                       // consigne d'une phase personnalisée (500), vide pour une intégrée
}
Session.phase                           // id d'une entrée de l'agenda (plus seulement les 6 identifiants)
```

Migration : une séance enregistrée sans `agenda` se charge avec les 6 phases dans l'ordre habituel, toutes actives, durées
prises dans ses minuteurs (sinon les durées par défaut). Une séance créée sans précision a le modèle « Atelier complet ».

### Écriture (`PUT /sessions/{sid}` ou `POST /sessions`)

- `agenda: [...]` : remplacement complet et ordonné. Les 6 phases intégrées restent toujours présentes (on les désactive,
  on ne les retire pas : 422 `agenda_builtin_missing`, `agenda_duplicate`) ; 3 phases personnalisées au plus
  (422 `agenda_too_many_custom`) ; au moins une phase active (422 `agenda_empty`) ; la phase en cours doit rester active et
  présente (409 `agenda_current_phase` : changer de phase d'abord) ; `id` personnalisé inconnu : 422 `bad_value`
  (une nouvelle phase n'a pas d'`id`, le serveur le donne) ; `planned_min` 1…480 ; `label`, `instruction` : contrôles de texte
  habituels. Retirer une phase personnalisée ne supprime rien : les objets créés dedans gardent leur `phase` et restent visibles
  (libellé « Phase retirée » dans le compte rendu).
- `agenda_template: "full" | "concept_mapping" | "express"` : remet l'agenda au modèle (phases personnalisées retirées).
  Si la phase en cours devient inactive, la séance passe à la première phase active du modèle (`phase.changed`).
  `full` = Atelier complet (6 phases, 15/45/30/30/45/20 min) ; `concept_mapping` = Cartographie des concepts (cadrage 15,
  découverte 45, modélisation 30, restitution 20 ; sources et règles désactivées) ; `express` = Express (cadrage 5,
  découverte 25, modélisation 20, restitution 10 ; sources et règles désactivées).
- `phase_minutes {id: minutes}` accepte aussi les phases personnalisées (met à jour l'agenda et le minuteur).
- `phase` : toute phase **active** de l'agenda, dans n'importe quel ordre (navigation libre, jamais bloquante) ;
  phase inactive : 409 `phase_disabled` ; inconnue : 422 `bad_value`. Anciens identifiants L56/L57 toujours acceptés.
- Événement `session.updated {id, title, agenda: true}` quand l'agenda change (relire `GET /workshop` ou la séance renvoyée).

### Lecture

- `GET /workshop` → `agenda_templates [{id, label, phases [{builtin, enabled, planned_min}]}]`, `phases` (catalogue des 6
  phases intégrées, inchangé), `limits.agenda {custom: 3, planned_min_max: 480, label: 80, instruction: 500}`.
- `timer` (dans chaque séance et les événements) :
  `{phase, index, count, order: [ids actifs dans l'ordre], running, started_at, server_time, phases {id: {planned_min, elapsed_s,
  remaining_s, enabled, label, builtin, position}}, break, status}` — `index` = rang de la phase en cours parmi les phases
  actives (« Phase n sur N » avec `count` = nombre de phases actives), `position` = rang de chaque phase active (null si inactive),
  `label` résolu dans la langue de l'interface.
- `break` : `{every_min: 45, minutes: 5, worked_s, next_at_s, due, applicable}` ; `applicable` faux si la durée prévue des
  phases actives ne dépasse pas 45 min ; `due` toujours faux si non applicable ou séance en pause / close.
- Vue projetée : `phase {id, label, index, count, running, instruction, …}` et `agenda [{id, label, enabled, planned_min, builtin}]`.
- Astuces : chaque astuce se rattache aux phases intégrées comme avant ; dans une phase personnalisée, seules `brain_break` et
  `naive_question` peuvent sortir. Une phase désactivée n'est jamais en cours, donc ses astuces ne sortent pas.
- `.krk` et compte rendu : l'agenda est dans `project.json` (validé à l'import, bornes rejouées) ; la section « Déroulé » du
  compte rendu suit l'agenda (ordre, libellé, « désactivée », consigne des phases personnalisées).

---

## 3. Pause, clôture, reprise, instantanés (D-L58-05, D-L60-03)

### Modèle

```
Session.status: "live" | "paused" | "closed"     // "live" par défaut
Session.status_changed_at, Session.status_changed_by      // compte posé par le serveur
Session.pause_message: ""                       // message affiché pendant la pause (200), vide = message par défaut
Session.closed_at, Session.closed_by, Session.reopened_at
```

### Routes (pause, reprise, clôture, réouverture : écriture + scribe, classées `write` ; instantanés manuels : classés `contribute` au garde, rôle éditeur ou propriétaire et main du scribe vérifiés dans la route, car seul un fichier annexe est écrit)

| Méthode | Chemin | Transition | Corps | Réponse |
|---|---|---|---|---|
| POST | `/sessions/{sid}/pause` | live → paused | `{message?}` | séance |
| POST | `/sessions/{sid}/resume` | paused → live | — | séance |
| POST | `/sessions/{sid}/close` | live, paused → closed | `{label?}` | `{session, snapshot, dropped}` |
| POST | `/sessions/{sid}/reopen` | closed → live | — | séance |
| GET | `/sessions/{sid}/snapshots` | lecture (tout membre) | — | `{snapshots: [SnapshotMeta], limits}` |
| POST | `/sessions/{sid}/snapshots` | éditeur + scribe (tout statut) | `{label?}` | `SnapshotMeta` (201) |
| GET | `/sessions/{sid}/snapshots/{item_id}` | lecture (tout membre) | — | `Snapshot` |
| DELETE | `/sessions/{sid}/snapshots/{item_id}` | éditeur + scribe | — | `{deleted}` ; instantané de clôture : 409 `snapshot_protected` |

Mauvaise transition : 409 `session_bad_transition {current, action}`. La séance renvoyée et `GET /workshop` portent `status`,
`pause_message`, `status_changed_at`… ; `GET /board` et la vue projetée portent `status` et `pause_message`.

### Effets

- **Pause** : minuteurs figés (horloge arrêtée ; elle repart à la reprise si elle tournait), `timer.status = "paused"`,
  `break.due = false` ; `timer: start` refusé (409 `session_paused`). Le scribe garde la main : il écrit, change de phase,
  prend des instantanés. Les participants (sans la main) ne peuvent plus écrire sur cette séance : post-it, liens, gommettes,
  propositions, votes et réactions qui portent son `session_id` → 409 `session_paused` (message clair, avec le message de pause
  s'il y en a un, paramètre `message`).
- **Clôture** : séance en lecture seule pour tous, scribe compris : tableau de la séance, réglages de la séance, Krakie,
  désaccords et éléments créés avec `origin.session_id` = cette séance → 409 `session_closed`. Horloge arrêtée. Instantané
  immuable `kind: "closing"` enregistré. Restitution : le compte rendu (`GET /sessions/{sid}/report`) reste disponible.
  Suppression d'une séance close : 409 `session_closed` (rouvrir d'abord).
- **Réouverture** : par le scribe ; `status: live`, `reopened_at` ; les instantanés restent.
- Les éléments du projet (glossaire, règles…) restent modifiables depuis une autre séance ; seul ce qui naît dans la séance
  close est refusé.

### Instantané

```
SnapshotMeta = {id, session_id, kind: "manual" | "closing", label, taken_at, taken_by, session_status, size,
                counts {notes, groups, links, dots, terms, rules, disagreements}}
Snapshot = SnapshotMeta + {content: {
  session,                // la séance au moment de l'instantané (agenda, participants, focus…)
  notes, groups, links,   // mur de la séance (post-it au mur seulement ; auteur {kind, name} : « Krakie » ou vide, jamais de prénom ni de compte)
  dots,                   // totaux {phase: {target_id: n}} (aucun votant)
  glossary, rules,        // glossaire et fiches du moment (sans created_by)
  disagreements,          // désaccords de la séance et désaccords encore ouverts (sans said_by, created_by, resolved_by)
  timer                   // timer_view au moment de l'instantané
}}
```

Limites : 20 instantanés par séance (manuel au-delà : 409 `snapshot_limit` ; à la clôture, le plus ancien manuel de la
séance est retiré et listé dans `dropped`), 100 par projet, 1 Mio par instantané (`ONTOFORGE_WORKSHOP_SNAPSHOT_KB`) et 8 Mio
pour tous les instantanés du projet (`ONTOFORGE_WORKSHOP_SNAPSHOTS_TOTAL_MB`) : 413 `snapshot_too_big` ; 10 par minute et par
compte (429 `snapshot_rate`). `limits` de la liste : `{per_session, total, per_minute, max_kb, total_kb, used_kb}`. Fichier annexe
`workshop-snapshots.json` (jamais `project.json`) ; supprimer une séance supprime ses instantanés.

### Événements (types ajoutés)

`session.paused {id, status, message, timer}`, `session.resumed {id, status, timer}`, `session.closed {id, status, snapshot_id}`,
`session.reopened {id, status}`, `snapshot.created {id, session_id, kind, label, taken_at, counts}`,
`snapshot.deleted {id, session_id}`. Ni compte ni prénom.

### `.krk` et compte rendu

- `.krk` : `workshop/snapshots.json` (option « atelier ») ; validé par le modèle `Snapshot` à l'import, bornes rejouées
  (nombres, tailles, textes, bornes du mur), séance inconnue refusée ; exporté aussi pour un lecteur (il peut déjà lire
  les instantanés).
- Compte rendu : statut de la séance (en cours, en pause, close le…) en tête, section « 10. Instantanés » (type, libellé,
  date, nombres).

---

## 4. Activation de l'IA réservée au propriétaire (D-L60-04)

`PUT /settings` :
- `ai_enabled`, `ai_excluded_levels` : **propriétaire du projet seulement** (la main du scribe n'est pas exigée pour ces deux
  champs) ; autre rôle : 403 `ai_owner_only` (« Seul le propriétaire du projet peut activer ou régler l'IA. ») ; lecteur :
  403 `read_only` comme avant (garde).
- `classification_levels` : éditeur ou propriétaire + main du scribe, inchangé (409 `scribe_required`).
- Corps mixte : les deux contrôles s'appliquent.
- Trace au journal d'activité : `ai_enabled` / `ai_disabled` (compte), `ai_excluded_levels` (détail : niveaux).
- `GET /workshop` → `settings_rights {ai: bool}` : vrai si le compte courant peut régler l'IA (pour griser l'interrupteur).

---

## 5. Marqueur ≠ (D-L60-05)

Un désaccord **ouvert** expose un marqueur par terme et par carte du mur concernés ; il disparaît à la résolution
(ou à la suppression du désaccord).

```
DisagreementMarker = {kind: "term" | "note" | "group", id, label, disagreement_ids: [id], session_id}
```
- Terme : `term_id` et `other_term_id` du désaccord (libellé courant, sinon libellé gardé au signalement), `session_id: null`.
- Carte du mur : post-it ou groupe de la séance dont le résultat est l'un de ces termes, ou cité dans la provenance
  (`sources`) du terme ; libellé = texte du post-it ou nom du groupe.
- Jamais de prénom, de motif ni de compte.

Exposé dans : vue projetée (`disagreement_markers`, cartes de la séance), vue du tableau d'un participant
`GET /board?session_id=` (`disagreement_markers`), `GET /workshop` (`disagreement_markers`, termes seulement).
Événement `markers.changed {count, ids, truncated}` (SEC-L60-07, à la place de `{markers}` : identifiants `kind:id` de tous les marqueurs du projet, 50 au plus, sans libellé ; l'écran relit la vue) après chaque
création, mise à jour, résolution ou suppression de désaccord.

---

## Codes d'erreur ajoutés

`lifecycle_disabled`, `term_not_promoted`, `duplicate_state`, `agenda_builtin_missing`, `agenda_duplicate`,
`agenda_too_many_custom`, `agenda_empty`, `agenda_current_phase`, `phase_disabled`, `session_paused`, `session_closed`,
`session_bad_transition`, `snapshot_limit`, `snapshot_too_big`, `snapshot_rate`, `snapshot_protected`,
`snapshot_not_found`, `ai_owner_only`. Messages en français et en anglais (`workshop/messages.py`).
