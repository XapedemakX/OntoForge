# L61 : contrat serveur ↔ écrans (demandes des participants : pause, clarification, main levée)

Auteur : devback (branche `lot/L61-demandes-serveur`). Destinataire : l'agent des écrans (branche `lot/L61-demandes-ecrans`).
Décisions D-L61-01 à D-L61-06 (`journal/decisions.md` à la clôture). Routes sous `/api/projects/{pid}/workshop`.
Rétrocompatible : rien ne change pour un projet sans demande (fichier annexe absent = aucune demande).

Ce document fait foi pour les écrans. S'il diverge du code, le code de la branche `lot/L61-demandes-serveur` gagne et l'écart
va dans `journal/L61/echanges.md`.

---

## 1. Modèle

Stocké dans le fichier annexe `workshop-requests.json` (jamais `project.json`, comme le tableau blanc : un participant en
lecture seule peut demander sans toucher au modèle ; D-L61-01). Chaque demande appartient à une séance (`session_id`).

```
ParticipantRequest = {
  id: "rq-<8 hex>",
  session_id,
  kind: "pause" | "clarification" | "raise_hand",
  resume: bool,              // posé par le serveur : demande « pause » faite pendant une pause = demande de REPRISE
  target: null | {kind: "term" | "note" | "group" | "rule", id, label},
                             // label = libellé au moment de la demande (80 car.), rafraîchi à la lecture si l'objet existe encore
  text: "",                  // 120 car. au plus, une ligne, contrôles de texte habituels (pas de caractère de contrôle ni bidi)
  phase,                     // phase de la séance au moment de la demande
  seq,                       // rang d'arrivée dans le projet (posé par le serveur ; départage deux demandes de la même seconde)
  status: "open" | "acknowledged" | "done" | "dismissed",
  cancelled: bool,           // vrai si l'auteur a annulé (statut dismissed)
  floor: bool,               // la parole est donnée à cette main levée (une seule à la fois par séance)
  author: {login, participant_id},   // posé par le serveur (login = compte) ; participant_id facultatif (voir création)
  created_at, updated_at, acknowledged_at, floor_at, closed_at, handled_by   // handled_by = compte du scribe
}
```

- **Active** = `open` ou `acknowledged`. `done` et `dismissed` sont terminales.
- **File des mains levées** : demandes `raise_hand` actives de la séance, par ordre d'arrivée (`seq`, puis `created_at`) ;
  `rank` = 1, 2, 3… calculé à la lecture (jamais stocké).
- Cible : `term` (glossaire), `rule` (fiche de règle), `note` (post-it AU MUR de la séance), `group` (groupe de la séance).
  « Sujet libre » = pas de cible, avec `text`.
- `pause` : pas de cible (422 `bad_value` field `target`). `clarification` : cible OU texte obligatoire
  (422 `request_subject_required`). `raise_hand` : cible et texte facultatifs.

## 2. Routes

| Méthode | Chemin | Qui (classement au garde) | Corps | Réponse |
|---|---|---|---|---|
| POST | `/requests` | tout membre, lecteur compris (`contribute`) | `{session_id, kind, target?: {kind, id}, text?, participant_id?}` | `RequestView` (201) |
| DELETE | `/requests/{rid}` | l'auteur seulement (`contribute`) : annulation | — | `RequestView` (statut `dismissed`, `cancelled: true`) |
| GET | `/requests?session_id=` | tout membre (`read`) | — | `RequestsList` (contenu selon le rôle, voir §3) |
| POST | `/requests/{rid}/acknowledge` | éditeur/propriétaire + main du scribe (`contribute`, vérifié dans la route) | — | `RequestView` |
| POST | `/requests/{rid}/done` | idem | — | `RequestView` |
| POST | `/requests/{rid}/dismiss` | idem | — | `RequestView` |
| POST | `/requests/{rid}/give-floor` | idem | — | `RequestView` ; la main levée qui avait la parole passe `done` |
| POST | `/requests/{rid}/pause-session` | écriture + scribe (`write`, `If-Match` comme la pause de séance) | `{message?}` | `{request, session}` |

En-tête `X-Workshop-Seat` : sert à reconnaître le scribe (comme pour le tableau blanc) ; les routes participants n'exigent
pas la main. Auteur toujours posé par le serveur (compte de la session HTTP) : un client ne signe jamais pour un autre.

### Transitions

| Action | Depuis | Vers | Remarque |
|---|---|---|---|
| acknowledge | open | acknowledged | |
| done | open, acknowledged | done | `floor` repasse à faux |
| dismiss | open, acknowledged | dismissed | |
| give-floor | open, acknowledged (`raise_hand` seulement) | acknowledged + `floor: true` | une seule parole par séance |
| pause-session | open, acknowledged (`pause` seulement) | done | met la séance en pause (ou la REPREND si `resume: true`) en un geste |
| annulation (DELETE) | open, acknowledged | dismissed + `cancelled` | auteur seulement |

Mauvaise transition : 409 `request_bad_transition {current, action}`. Une demande de pause **n'arrête rien toute seule** :
seul le geste `pause-session` du scribe change le statut de la séance (D-L61-03).

### Limites (D-L61-02)

- 1 demande active par type, par compte et par séance : 409 `request_already_open {kind}`.
- 10 demandes actives par séance : 409 `request_limit {max: 10}`.
- Débit : 6 créations par minute et par compte (429 `request_rate {max}`), 60 actions du scribe par minute (429 `request_rate`).
- Conservation : 300 demandes par séance ; au-delà, les plus anciennes terminées sont retirées.
- `participant_id` : identifiant d'un participant de la séance (`Session.participants[].id`), sinon 422 `bad_value`.
- Statut de séance : `live` et `paused` acceptent création, annulation et actions du scribe (en pause, les participants doivent
  pouvoir demander la reprise ou une clarification ; D-L61-04) ; `closed` : 409 `session_closed` pour tous.

### Erreurs

`request_not_found` (404), `request_target_not_found` (404 : cible absente, post-it pas au mur ou d'une autre séance),
`request_subject_required` (422), `request_already_open` (409), `request_limit` (409), `request_rate` (429),
`request_bad_transition` (409), `request_not_author` (403), `session_closed` (409), `session_not_found` (404), plus les codes
habituels (`bad_value`, `bad_type`, `too_long`, `bad_chars`, `unknown_field`, `required`). Messages en français et en anglais.

## 3. Vues

```
RequestView = ParticipantRequest + {rank: int | null, name: ""}
RequestsList = {
  session_id,
  scribe: bool,
  requests: [RequestView],   // scribe : toutes les demandes de la séance (actives d'abord, puis terminées récentes, 100 au plus)
                             // autre membre : SES demandes seulement
  queue: [QueueItem],        // file des mains levées (forme de la vue projetée, plus `text` pour le scribe ; sans compte ni prénom)
  counts: Counts,
  mine: {pause: id|null, clarification: id|null, raise_hand: id|null},   // demandes actives du compte courant
  limits: {active_per_session: 10, active_per_author_kind: 1, per_minute: 6, text: 120, kept_per_session: 300},
  kinds: ["pause", "clarification", "raise_hand"], target_kinds: ["term", "note", "group", "rule"]
}
```
- `name` : prénom du participant (`participant_id` résolu) **pour le scribe seulement** ; vide pour les autres.
  `author.login` : visible du scribe et de l'auteur ; les autres membres ne reçoivent jamais la demande d'autrui.

### Vue projetée (`GET /sessions/{sid}/projection`, clé ajoutée `requests`)

```
requests: {
  counts: Counts,
  queue: [QueueItem],
  floor: QueueItem | null,          // la main levée qui a la parole
  tip: {id: "clarification_waiting", waiting_s} | null   // seulement si l'astuce s'applique (voir §5)
}
Counts = {pause: n, resume: n, clarification: n, raise_hand: n, open: n}   // demandes actives ; pause = hors reprise
QueueItem = {rank, id, status, floor, target: {kind, label} | null, created_at}   // `text` en plus pour le scribe (GET /requests), jamais sur la projection (D-L61-07)
```
Jamais de compte, de `participant_id`, de prénom ni de texte libre dans `requests` de la vue projetée (« 3 mains levées », cible en libellé).

## 4. Événements (flux de l'atelier, avec `session_id`)

- `request.created {id, kind, resume, status, target: {kind, label} | null, rank, counts}`
- `request.updated {id, kind, status, floor, cancelled, rank, counts}` (prise en compte, traitée, écartée, parole, annulation,
  et la main levée qui perd la parole)
Ni compte, ni `participant_id`, ni prénom, ni texte (le texte se relit par `GET /requests`, réservé au scribe pour les demandes d'autrui).
`pause-session` publie en plus `session.paused` ou `session.resumed` (forme L60 inchangée).

## 5. Astuce de l'animateur (D-L61-05)

Nouvelle astuce déterministe `clarification_waiting` (déclencheur `clarification_open`) : une demande de clarification reste
active depuis plus de 3 minutes (180 s). Proposée par `POST /krakie/tips` (option animateur active, Krakie non silencieux),
toutes phases y compris personnalisées, priorité la plus haute ; cible `{kind: "request", id}`. Aussi signalée dans la vue
projetée (`requests.tip`) quel que soit le réglage de Krakie (calcul pur, aucune écriture).

## 6. Instantanés, `.krk`, compte rendu (D-L61-06)

- Instantané : `content.requests` (demandes de la séance, `author: {login: null, participant_id: null}`), `counts.requests`.
  Un instantané L60 sans `requests` se charge (liste vide).
- `.krk` : `workshop/requests.json` (option « atelier ») ; modèle `RequestStore` validé, bornes rejouées (texte, cible,
  séance connue, actives par séance et par compte, conservation). Lecteur : ses demandes en clair ; celles d'autrui
  avec `author.login` remplacé par un pseudonyme stable et `participant_id` vidé.
- Compte rendu (`GET /sessions/{sid}/report`, Word, PDF) : section « Demandes des participants » (nombres par type et par statut,
  liste : type, cible en libellé, texte, statut, heure ; jamais de prénom ni de compte).
- Supprimer une séance supprime ses demandes.
