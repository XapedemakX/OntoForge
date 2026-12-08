# 21. Atelier, écrans : réglages de séance, déroulé, cycle de vie, demandes des participants {#atelier-ecrans-seance}

Partie front des lots L60 et L61, à lire après le chapitre 15 (front) et le chapitre 19 (écrans de L57 et L58). Le serveur correspondant est décrit au chapitre 20. Code : `frontend/src/screens/workshop/`. Tests : `frontend/tests/workshop_logic.test.mjs` et `frontend/tests/workshop_requests.test.mjs` ; recettes : `tools/recette/l57_atelier.mjs`, `tools/recette/l58_atelier.mjs`, `tools/recette/mobile_l58.mjs`.

## Rôle {#role}

Trois ensembles d'écrans, tous branchés dans `frontend/src/screens/workshop/Workshop.tsx` : les réglages et l'état de la séance (bouton « Séance », bandeaux de pause et de clôture), le cycle de vie des termes et les marqueurs ≠, et les demandes des participants (bouton « Demander… » côté participant, pastille et volet côté scribe, bandeau sur la vue projetée). Aucune règle métier n'y est recopiée : l'écran affiche ce que le serveur calcule et traduit ses codes d'erreur.

## Fichiers et responsabilités {#fichiers}

| Fichier | Responsabilité |
|---|---|
| `frontend/src/screens/workshop/Session.tsx` | `SessionButtons` (pause, reprise, clôture, instantané), `StatusBanner`, `frozenReason`, `SessionDrawer` (onglets Déroulé, Options, Instantanés), `AgendaRead` (téléphone), `AgendaEditor` (tablette, ordinateur), `Snapshots`, `SnapshotView` |
| `frontend/src/screens/workshop/Lifecycle.tsx` | `LifecyclePanel` (volet de la fiche d'un terme promu), `PhantomChip` (signal « entité fantôme ») |
| `frontend/src/screens/workshop/Requests.tsx` | `AskButton` (participant), `RequestsBadge` et `RequestsDesk` (scribe), `useRequests`, `useDeskNotice`, `RequestsBand` (vue projetée) |
| `frontend/src/screens/workshop/requests.ts` | logique pure des demandes : types, `sortForDesk`, `summaryParts`, `topicOptions`, `stepOf` |
| `frontend/src/screens/workshop/requests.css` | styles du panneau, du volet et du bandeau |
| `frontend/src/screens/workshop/logic.ts` | logique pure ajoutée : déroulé (`defaultAgenda`, `activeOrder`, `phaseName`, `moveItem`, `agendaProblem`, `agendaBody`), cycle de vie (`isPhantom`, `lifecycleProblem`, `lifecycleBody`), marqueurs (`markerIds`), « passeport ou tampon » (`passportView`, `guideOutKey`), codes d'erreur (`ERROR_CODES`), événements (`EVENT_TYPES`) |
| `frontend/src/screens/workshop/wapi.ts` | client : `wapi.setLifecycle`, `wapi.pause`, `wapi.close`, `wapi.snapshots`, `wapi.requests`… ; types `Session`, `Projection`, `SnapshotMeta` |

## Séance : bandeaux, réglages, instantanés {#seance}

`Workshop.tsx` charge la séance, puis place `SessionButtons` dans la barre, `StatusBanner` sous elle et `SessionDrawer` quand le tiroir est ouvert. Le bandeau n'a pas le même texte pour le BA et pour le participant. Un participant pendant une pause voit le message de pause du scribe s'il en a écrit un.

`frozenReason` donne la raison pour laquelle un participant ne peut pas écrire (pause ou clôture) : les champs de saisie du mur, des liens et des propositions se grisent avec cette phrase, au lieu de laisser envoyer puis d'afficher une erreur. Le serveur reste la garde (409 `session_paused`, `session_closed`) ; l'écran n'est qu'une courtoisie.

Deux pauses, deux libellés, deux icônes (D-L60-08) : « Mettre la séance en pause » et « Reprendre la séance » pour la séance ; « Pause du minuteur » et « Lancer le minuteur » pour l'horloge de la phase. Pendant une pause de séance, les boutons du minuteur sont masqués.

La clôture passe par `CloseDialog` (confirmation avec résumé, libellé facultatif de l'instantané). Le résumé n'est pas dans la barre, mais dans le dialogue, pour que la barre reste lisible sur tablette.

Les instantanés (`Snapshots`, `SnapshotView`) se listent à partir de `wapi.snapshots` et s'ouvrent en lecture seule ; l'instantané de clôture n'a pas de bouton de suppression.

## Déroulé {#deroule}

`SessionDrawer` n'ouvre que l'onglet Déroulé sur téléphone (`phone` est vrai) et y affiche `AgendaRead` : la liste, la durée, la phase en cours et « Passer à cette phase » (réservé au scribe). L'éditeur (`AgendaEditor`) est trop dense pour un petit écran : l'écran le dit (`ses.ag.phone`) et renvoie à la tablette ou à l'ordinateur (D-L60-08).

L'éditeur travaille sur une copie locale de l'agenda et ne l'envoie qu'à « Enregistrer le déroulé » (`PUT /sessions/{sid}` avec `agenda`). Avant l'envoi, `agendaProblem` reprend les contrôles du serveur (phase intégrée manquante, plus de trois personnalisées, aucune phase active, phase en cours désactivée) pour afficher une phrase claire sans aller-retour ; `agendaBody` retire les champs d'affichage. Les phases personnalisées nouvelles portent un identifiant provisoire (`tmp`) que le serveur remplace par `x-<8 hex>`.

Réordonner : `moveItem` déplace un élément ; le glisser est géré à la main (`dragRef` dans `AgendaEditor`) pour fonctionner au doigt, à la souris et au stylet sans bibliothèque : les écouteurs `pointermove`, `pointerup` et `pointercancel` sont posés sur la fenêtre pendant le glisser, si bien que le geste ne dépend ni de la capture du pointeur ni du rendu. La poignée répond aussi aux flèches haut et bas au clavier, et l'écran annonce la nouvelle position aux lecteurs d'écran.

Le fil des phases, « Phase n sur N », les minuteurs, la vue projetée et la vue participant lisent `agenda` et `timer.order` : n'écrivez plus de liste de phases en dur. Utilisez `activeOrder`, `phaseName` et `builtinOf`.

## Cycle de vie et marqueur ≠ {#cycle-de-vie}

L'option se règle dans l'onglet Options. Éteinte, l'écran masque tout (onglet Frise, volet Cycle de vie, signal « entité fantôme » dans la liste des signaux de Krakie, questions « passeport ou tampon » de la fiche d'un terme) : les décisions se prennent à partir de `session.lifecycle_enabled`, pas de la présence d'un champ, parce que le serveur peut garder un cycle saisi mais masqué. `passportView(g, lifecycle)` et `guideOutKey(phase, lifecycle)` portent cette règle pour la fiche du terme et pour la sortie attendue de la découverte.

`LifecyclePanel` édite les états (`lifecycleForEdit`, `lifecycleProblem`, `lifecycleBody`) ; il n'est montré que pour un terme promu et actif (`BaDesk.tsx`). `isPhantom` n'a de sens que si l'option est allumée.

Le marqueur ≠ vient de `disagreement_markers` du serveur : `markerIds` en tire deux ensembles (termes, cartes du mur) que `Board.tsx`, `Participant.tsx` et `Projection.tsx` testent pour afficher le signe, avec une légende. Les écrans écoutent `markers.changed` (dans `EVENT_TYPES`) et relisent leur vue.

## Demandes des participants {#demandes}

**Participant.** `AskButton` est un bouton flottant (en bas à gauche ; Krakie garde la droite, au-dessus de la barre d'onglets sur téléphone) qui ouvre un panneau : trois choix (`REQUEST_KINDS`), un sujet (`topicOptions` : sujet en cours d'abord, puis termes, groupes et post-it du mur, règles, « Sujet libre ») et un mot de `REQUEST_TEXT_MAX` (120) caractères. `stepOf` et `stepChanges` donnent l'avancement affiché (Envoyée, Prise en compte, Traitée, « Vous avez la parole », Écartée). Pendant une pause de séance, le choix « Une pause » devient « La reprise » (demande avec `resume`) ; séance close, le bouton affiche « Demandes fermées ».

L'écran déduit `participant_id` du prénom que le participant a déjà donné au mur ou dans ses propositions, s'il correspond à un seul participant de la séance (sans casse ni accents) ; il n'ajoute pas de liste de prénoms à choisir (moins de friction, `journal/L61/echanges.md`).

**Scribe.** `RequestsBadge` (nombre de demandes actives, `activeTotal`) ouvre `RequestsDesk`. `sortForDesk` ordonne : pause ou reprise, parole en cours, clarifications, puis mains levées par `rank` (jamais par `created_at`, qui n'a que la seconde), les terminées ensuite. `useDeskNotice` annonce une nouvelle demande sans son. « Mettre la séance en pause » appelle `POST /requests/{id}/pause-session`, classée écriture : le `fetch` global pose `If-Match`.

**Vue projetée.** `RequestsBand` n'affiche que `summaryParts(counts)`, la parole en cours (libellé de sa cible) et, si `requests.tip` est présent, « une clarification attend depuis N min ». Aucun prénom, aucun compte, aucun texte (D-L61-07). Le type `QueueItem` de `requests.ts` porte encore `text` parce qu'il sert aussi à la liste du scribe : le serveur ne l'envoie pas sur la vue projetée, et `RequestsBand` ne le lit pas. Ne l'utilisez pas là.

## Textes et erreurs {#i18n}

Les clés sont dans `frontend/src/i18n/fr.json` et `en.json` (préfixes `ses.` pour la séance, `rq.` pour les demandes, `ws.err.<code>` pour les codes du serveur) ; le test de parité i18n échoue si une clé manque dans une langue. Chaque code du serveur ajouté en L60 et L61 doit être dans `ERROR_CODES` (`logic.ts`) et dans les deux fichiers. Le pluriel passe par des clés `_one` et `_other` (`rq.sum.<k>`).

## Pièges et limites {#pieges}

- Décider avec `session.status`, pas avec un état local : une pause venue d'un autre onglet arrive par `session.paused` et il faut relire la séance, sinon le compte à rebours reste faux.
- Un participant lecteur peut demander (niveau `contribute`) : ne cachez pas le bouton « Demander… » derrière le droit d'écriture.
- Les bornes des demandes viennent de `limits` (`GET /requests`) ; ne les recopiez pas dans l'écran (`REQUEST_TEXT_MAX` est la seule constante locale, pour le compteur).
- L'éditeur de déroulé ne tient pas sur téléphone ; ne tentez pas de l'y faire entrer, ajoutez un contrôle de lecture à `AgendaRead` si besoin.
- Les captures du guide (`docs/guide/img/`) sont produites par les recettes : après un changement visible, rejouez-les et mettez à jour `docs/guide/img/sizes.json`.

## Comment ajouter… {#comment-ajouter}

- **Un onglet du tiroir de séance** : ajouter la clé dans `DrawerTab` et dans `tabs` de `SessionDrawer` (en le masquant sur téléphone s'il est dense), la clé `ses.tab.<nom>`, une capture.
- **Un type de demande** : l'ajouter à `RequestKind` et `REQUEST_KINDS` dans `requests.ts`, l'icône dans `KIND_ICON`, les clés `rq.*` en fr et en, le poids dans `sortForDesk`, un test dans `frontend/tests/workshop_requests.test.mjs`.
- **Un code d'erreur** : `ERROR_CODES` dans `logic.ts`, puis `ws.err.<code>` en fr et en.
