# 20. Atelier : déroulé souple, cycle de vie, pause et clôture, instantanés, demandes des participants {#atelier-seance}

Suite du chapitre 19 pour les lots L60 et L61 (décembre 2026). Le chapitre explique comment une séance reçoit un déroulé modifiable, un statut (en cours, en pause, close), un cycle de vie optionnel sur les termes promus, des instantanés immuables et un panneau de demandes des participants ; et pourquoi chacune de ces pièces vit là où elle vit. Les écrans correspondants sont au chapitre 21. Les contrats d'interface complets sont dans `docs/CONTRACTS.md` §22.3 (L60) et §22.4 (L61) ; ce chapitre ne les recopie pas.

Sources lues : `backend/ontoforge/workshop/model.py`, `backend/ontoforge/workshop/service.py`, `backend/ontoforge/workshop/snapshots.py`, `backend/ontoforge/workshop/requests.py`, `backend/ontoforge/workshop/tips.py`, `backend/ontoforge/workshop/disagreements.py`, `backend/ontoforge/api/workshop.py`, `backend/ontoforge/projects/krk.py`, `backend/tests/test_l60_workshop.py`, `backend/tests/test_l61_requests.py`, `journal/L60/contrat.md`, `journal/L61/contrat.md`.

## Rôle {#role}

L60 répond à trois besoins de Jerem : tous les concepts n'ont pas de cycle de vie (donc une option par séance), tous les ateliers ne suivent pas les six phases (donc un déroulé par séance), et un atelier doit pouvoir s'interrompre, se clore et se relire (donc un statut et des instantanés). L61 ajoute la voix des participants : demander une pause, une clarification ou la parole sans couper la parole à quelqu'un. Rien de tout cela n'écrit dans l'ontologie : l'état vit dans la séance (`project.json`) ou dans deux fichiers annexes.

## Fichiers et responsabilités {#fichiers}

| Fichier | Responsabilité |
|---|---|
| `backend/ontoforge/workshop/model.py` | `AgendaPhase`, `AGENDA_TEMPLATES`, `default_agenda`, `Lifecycle` ; champs ajoutés à `Session` (`agenda`, `lifecycle_enabled`, `status`, `pause_message`, `closed_at`…) et à `GlossaryTerm` (`lifecycle`) ; migration d'une séance sans déroulé |
| `backend/ontoforge/workshop/service.py` | `check_writable` (garde de statut), `phase_label`, validation et écriture du déroulé, `timer_view`, `set_lifecycle`, `clear_lifecycle`, `lifecycle_problems`, `agenda_problems`, `ai_rights`, `projection` (clés `agenda`, `requests`, `disagreement_markers`) |
| `backend/ontoforge/workshop/snapshots.py` | transitions de statut (`pause`, `resume`, `close`, `reopen`), instantanés (`build`, `take`, `delete`), fichier annexe `workshop-snapshots.json`, limites, `problems` pour l'import |
| `backend/ontoforge/workshop/requests.py` | `ParticipantRequest`, `RequestStore`, création et actions (`create`, `act`), file des mains levées (`queue_of`), vues (`request_view`, `projection`, `listing`), fichier annexe `workshop-requests.json`, `reader_bytes` pour l'export d'un lecteur |
| `backend/ontoforge/workshop/disagreements.py` | `markers` : marqueurs ≠ des désaccords ouverts |
| `backend/ontoforge/workshop/tips.py` | astuce `clarification_waiting`, catalogue sans l'astuce « passeport » quand le cycle de vie est éteint (`tip_ids`) |
| `backend/ontoforge/workshop/exports_content.py` | compte rendu : déroulé selon l'agenda, section 10 (instantanés), section 11 (demandes) |
| `backend/ontoforge/api/workshop.py` | routes des sessions (`pause`, `resume`, `close`, `reopen`), des instantanés, des cycles de vie, des demandes ; `put_settings` (droits de l'IA) |
| `backend/ontoforge/projects/krk.py` | `workshop/snapshots.json` et `workshop/requests.json` dans l'archive, bornes rejouées à l'import |

## Statut de séance et garde d'écriture {#statut}

`Session.status` vaut `live`, `paused` ou `closed`. Les quatre transitions (`pause`, `resume`, `close`, `reopen`) sont dans `backend/ontoforge/workshop/snapshots.py` (table `TRANSITIONS`, contrôle `_check`) ; une transition interdite répond 409 `session_bad_transition`. Elles exigent le rôle éditeur et la main du scribe.

La garde est une seule fonction, `backend/ontoforge/workshop/service.py::check_writable` : séance close, 409 `session_closed` pour tout le monde ; séance en pause, 409 `session_paused` pour tout le monde sauf le scribe. Elle est appelée avant chaque écriture qui porte un `session_id` (post-it, liens, gommettes, propositions, votes, réactions, désaccords, éléments créés avec une origine, suppression de la séance). Pour ajouter une écriture à l'atelier, appelez-la : l'oublier laisse un participant écrire pendant une pause. Sans `session_id`, la boîte des contributions passe par `inbox._check_session_state` (séance d'origine de la cible, sinon refus si une séance est en pause ou toutes closes, SEC-L60-01) ; la modification et la suppression d'un désaccord contrôlent la séance du désaccord (`disagreements._check_session`, SEC-L60-09).

La pause arrête l'horloge de la phase (`paused_running` retient si elle tournait, pour la relancer à la reprise) ; la pause suggérée du minuteur ne s'applique ni en pause ni après la clôture (`timer_view`). Ne la confondez pas avec « pause du minuteur », qui n'arrête que l'horloge de la phase et ne bloque aucune écriture.

La clôture (`snapshots.close`) arrête l'horloge, passe le statut à `closed` et construit l'instantané `closing` (voir plus bas) ; tout ou rien : si l'instantané ne peut pas être stocké (trop gros, limites), l'état de la séance est restauré et rien n'est écrit. La réouverture remet `live` sans effacer l'instantané.

## Déroulé souple {#deroule}

Avant L60, les six phases étaient une constante. Désormais `Session.agenda` est une liste ordonnée d'`AgendaPhase` : les six phases intégrées (`builtin` renseigné, identifiant = nom de la phase) et jusqu'à trois phases personnalisées (`x-<8 hex>`, libellé et consigne). Trois modèles de départ sont dans `AGENDA_TEMPLATES` (`full`, `concept_mapping`, `express`).

- **Migration.** Le validateur de `Session` donne à une séance sans `agenda` les six phases actives, avec les durées de ses minuteurs (`default_agenda`). Un projet de L59 se charge sans perte : minuteurs, temps passé et phase en cours restent.
- **Validation.** `service._agenda` refuse une phase intégrée manquante ou en double, plus de trois personnalisées, un libellé vide, un déroulé sans phase active, et la désactivation de la phase en cours (409 `agenda_current_phase`). `Session.phase` accepte n'importe quelle entrée active de l'agenda (409 `phase_disabled` sinon).
- **Navigation libre.** Aucune phase n'en bloque une autre ; « phase n sur N » se calcule sur les phases actives (`timer_view`).
- **Ce qui suit le déroulé.** Minuteurs, astuces (dans une phase personnalisée, seules les astuces dont `phases` contient `custom` sortent), vue projetée (`phase.label`, `phase.instruction`, `agenda`), compte rendu, instantanés. Un élément né d'une phase retirée reste lisible (« Phase retirée »).

## Cycle de vie optionnel {#cycle-de-vie}

`Session.lifecycle_enabled` est faux par défaut. Un terme promu peut alors porter `GlossaryTerm.lifecycle` (états ordonnés, 12 au plus, transitions nommées, 30 au plus) par `PUT /glossary/{id}/lifecycle` (`set_lifecycle`), retiré par `DELETE` (`clear_lifecycle`). Le principe de conception est « éteint, rien n'est exposé, rien n'est perdu » : le cycle saisi reste dans `project.json`, mais n'est ni envoyé (`lifecycle` absent de `GET …/workshop` et de la vue projetée si aucune séance n'a l'option), ni compté, ni signalé.

Ce que l'option commande, côté serveur :
- le signal Krakie « entité fantôme » : terme promu en classe (ou relié à une classe) sans cycle de vie (D-L60-07) ; attribut, relation et valeur de liste ne sont pas visés ;
- la frise d'événements (`GET /board/timeline` répond `enabled: false`, listes vides) ;
- les questions « passeport ou tampon » (D-L60-06) : `framework.granularity_questions` vide, réponses `granularity.lifecycle` et `independent_links` masquées dans les termes, astuce `passport` retirée du catalogue (`tips.tip_ids`) ;
- une colonne « Cycle de vie » du compte rendu.

## Instantanés {#instantanes}

Un instantané est une photo sérialisée de la séance (`Snapshot.content` : séance, post-it au mur, groupes, liens, gommettes, glossaire, règles, désaccords, minuteur, demandes). `snapshots.build` retire tout compte et tout prénom (`_public_note`). Ils vivent dans `workshop-snapshots.json`, jamais dans `project.json`, supprimés avec la séance (`purge_session`).

Limites (`LIMITS` et `max_bytes`) : 20 par séance, 100 par projet, 1 Mio chacun (`ONTOFORGE_WORKSHOP_SNAPSHOT_KB`), 8 Mio en tout (`ONTOFORGE_WORKSHOP_SNAPSHOTS_TOTAL_MB`), 10 créations par minute et par compte. Lecture (SEC-L60-05) : la liste vient de `snapshots._index`, métadonnées tenues en cache selon la date et la taille du fichier (lu et validé une fois par révision, 64 projets au plus en mémoire) ; le détail (`get`) ne valide que l'instantané demandé ; liste et détail : 60 lectures par minute, par compte et par projet (429 `snapshot_read_rate`). À la clôture, si la limite par séance est atteinte, le plus ancien instantané manuel est retiré et listé dans `dropped` ; l'instantané de clôture n'est jamais supprimable (409 `snapshot_protected`).

Les routes d'instantanés sont classées `contribute` au garde de l'API (pas de verrou d'écriture du projet, pas d'`If-Match`) : la lecture est ouverte à tout membre, et la création ou la suppression exigent elles-mêmes le rôle éditeur et la main du scribe.

## Droits de l'IA {#ia-proprietaire}

`PUT …/settings` (`backend/ontoforge/api/workshop.py::put_settings`) réserve `ai_enabled` et `ai_excluded_levels` au propriétaire du projet (`service.ai_rights`), sans exiger la main du scribe ; un autre éditeur reçoit 403 `ai_owner_only`. `classification_levels` reste réglé par le scribe. Sans authentification activée, `ai_rights` répond vrai (il n'y a pas de propriétaire à distinguer). Chaque changement d'`ai_enabled` est tracé au journal d'activité. `GET …/workshop` renvoie `settings_rights {ai}` pour que l'écran grise l'interrupteur sans essayer.

## Marqueur ≠ {#marqueur}

`disagreements.markers` renvoie, pour chaque désaccord ouvert, un marqueur par terme et par carte du mur concernés (identifiants et libellés, jamais de prénom, de motif ni de compte). Il est calculé à la lecture (vue projetée, `GET /board`, `GET …/workshop`) et annoncé par l'événement `markers.changed {count, ids, truncated}` (`disagreements.markers_event` : 50 identifiants `kind:id` au plus, aucun libellé, SEC-L60-07 ; l'écran relit la vue) à chaque création, mise à jour, résolution ou suppression d'un désaccord (`_markers_changed` dans l'API).

## Demandes des participants {#demandes}

**Stockage.** `workshop-requests.json`, comme le tableau blanc : un lecteur doit pouvoir demander sans toucher au modèle ni prendre le verrou d'écriture du projet, donc rien dans `project.json`. Les routes sont au niveau `contribute` ; les actions du scribe (`acknowledge`, `done`, `dismiss`, `give-floor`) exigent le rôle éditeur et la main, et `pause-session` est une écriture (`If-Match`).

**Auteur.** Toujours posé par le serveur (le compte). `participant_id` est facultatif et pointe vers `Session.participants` : c'est lui qui permet au scribe, et à lui seul, de lire le prénom (`name` de `GET /requests`). Il est lié dans la séance au premier compte qui l'emploie ; revendiqué par un autre compte, il est ignoré (`requests._may_claim`, SEC-L60-04).

**File.** Une main levée active reçoit un rang d'arrivée `seq` posé par le serveur (`created_at` n'a que la seconde) ; `queue_of` trie les mains levées actives par `seq` et `rank` se calcule à la lecture. Donner la parole passe la main levée précédente qui l'avait à `done`.

**Pause.** Une demande de pause n'arrête rien (D-L61-03) : `POST /requests/{id}/pause-session` met la séance en pause et passe la demande à `done`. Faite pendant une pause, la demande porte `resume: true` et le même geste reprend la séance. Pause permise pour demander ; séance close, 409 `session_closed` (D-L61-04).

**Ce qui sort, et ce qui ne sort pas.** La vue projetée (`requests.projection`) ne porte que les compteurs, la file (rang, statut, parole, sujet en libellé), la parole en cours et l'astuce d'attente : ni compte, ni `participant_id`, ni prénom, ni texte libre (D-L61-07). Le texte n'est dans `queue_item` que pour le scribe ; `projection` le retire explicitement. Les événements `request.created` et `request.updated` n'ont ni texte ni prénom. Le test `test_no_first_name_or_account_on_projection_events_or_for_others` (`backend/tests/test_l61_requests.py`) parcourt la vue projetée et les événements à la recherche d'un compte ou d'un prénom : gardez-le vert quand vous ajoutez un champ.

**Astuce d'attente.** Au bout de `CLARIFICATION_WAIT_S` (180 s) sans réponse à une clarification, `tips.py` propose `clarification_waiting` (priorité la plus haute, toutes phases) et la vue projetée expose `requests.tip`, calculé sans passer par le réglage de Krakie.

**Bornes** (`requests.LIMITS`, D-L61-02, `À CONFIRMER` par Jerem) : une active par type, par compte et par séance ; dix actives par séance ; six créations par minute et par compte ; 60 actions du scribe par minute ; texte d'une ligne de 120 caractères ; 300 demandes gardées par séance (`_prune` retire d'abord les plus anciennes terminées).

## Archive .krk, exports, compte rendu {#krk-exports}

- `.krk` : deux fichiers de plus dans la liste blanche (`workshop/snapshots.json`, `workshop/requests.json`), validés par leurs modèles, bornes rejouées (`snapshots.problems`, `requests.problems`). Un lecteur reçoit les instantanés, ses demandes en clair et celles des autres sous pseudonyme (`requests.reader_bytes`) ; un éditeur qui ne tient pas la main aussi (`api/krk.py`, `export_archive(requests_full=…)`, SEC-L60-03) ; un fichier de demandes vide est omis, illisible donne 409 `krk_requests_unreadable`. `service.agenda_problems` rejoue aussi la phase courante, les minuteurs (64 au plus), les participants et `ai_excluded_levels` (SEC-L60-06). Un test échoue si un nouveau fichier annexe n'est pas inventorié : `backend/tests/test_l59_krk.py`.
- Compte rendu : le déroulé suit l'agenda, plus les sections « 10. Instantanés » et « 11. Demandes des participants » (jamais de prénom ni de compte).
- Cache des exports Word et PDF : sa signature suit maintenant les deux fichiers annexes (`backend/ontoforge/api/workshop_exports.py`) ; avant L61 un nouvel instantané ne le renouvelait pas.

## Décisions {#decisions}

D-L60-01 à D-L60-08 et D-L58-05 (cycle de vie optionnel, déroulé souple, pause et clôture, IA du propriétaire, marqueur ≠, questions « passeport ou tampon » masquées, entité fantôme, libellés des deux pauses) ; D-L61-01 à D-L61-07 (demandes en fichier annexe, bornes, une demande de pause n'arrête rien, demandes permises en pause, astuce d'attente, instantanés et archive sans nom, texte jamais sur la projection). Le texte est dans `journal/decisions.md`.

## Pièges et limites {#pieges}

- Oublier `check_writable` sur une nouvelle écriture : le test de pause ne le voit que si une route est couverte.
- L'événement `session.paused` porte le minuteur ; un écran qui ne relit pas la séance garde un compte à rebours faux.
- Les astuces dépendent de la phase : une phase personnalisée n'en reçoit que trois (`brain_break`, `naive_question`, `clarification_waiting`).
- Les bornes des demandes sont provisoires (D-L61-02) ; ne les gravez pas dans un écran, lisez `limits` de `GET /requests`.
- Le rythme des astuces et le limiteur de demandes sont en mémoire : une seule instance (même contrainte que le flux en direct, chapitre 19).
- Ne mettez jamais un texte de demande dans un événement : le flux est lu par la vue projetée.

## Comment ajouter… {#comment-ajouter}

- **Une écriture de séance** : appeler `check_writable` avec le statut de la séance et le rôle de scribe ; ajouter un test dans `backend/tests/test_l60_workshop.py` (pause et clôture).
- **Un modèle de déroulé** : une entrée dans `AGENDA_TEMPLATES`, son libellé dans `backend/ontoforge/workshop/messages.py` (`AGENDA_TEMPLATE_LABELS`), la clé i18n côté écran, un test.
- **Un type de demande** : `KINDS` dans `requests.py`, le modèle, les messages, la vue projetée (sans texte), l'événement, l'instantané, l'archive et le compte rendu ; puis le chapitre 21.
- **Un fichier annexe d'atelier** : l'ajouter à l'inventaire de `backend/ontoforge/projects/krk.py`, à la purge de la séance et à la signature du cache des exports.
