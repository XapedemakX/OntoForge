# Revue de sécurité L60-L61 (main b80cd24 : L60 cycle de vie, déroulé souple, pause, clôture, instantanés, IA du propriétaire ; L61 demandes des participants)

Revue du 08/12/2026, par l'agent secu, dans le worktree `/home/claude/wt/revsec60` (branche `revue/secu-L60-L61`). Code applicatif non modifié.
Base de comparaison : le commit `2901e68` demandé n'existe pas dans ce dépôt ; la revue porte sur `43f3fa2..main` (dernier commit avant
`6c0d164`, début de L60), soit 27 fichiers backend (+2 669 lignes) et 17 fichiers front. Aucun changement de dépendance, de Dockerfile,
de nginx ni de déploiement dans cet intervalle.
Reproductions : `backend/tests/test_l60_secu_attack.py` (19 tests passent, 12 `xfail(strict=True)` = constats ouverts ; un `xfail` qui passe
fait échouer la suite : retirer alors le marqueur, le test devient un test de non-régression). Aucun détail d'exploitation ici : voir les tests.

**Mise à jour du 08/12/2026 (branche `fix/secu-L60-L61`) : SEC-L60-01 à 09 corrigés, xfail retirés (tests de non-régression) ; SEC-L60-10 accepté par Jerem. Verdict initial :** OK sous réserve (pas de constat critique ni élevé ; 2 constats moyens à corriger avant d'ouvrir à des comptes nombreux : 01, 02 ; 05 si les projets sont gros).**
Le déploiement actuel (comptes créés par un administrateur) reste acceptable.

## Constats

| Id | Sujet | Gravité (CVSS 3.1 / CWE) | Verdict |
|---|---|---|---|
| SEC-L60-01 | Pause et clôture contournées : `inbox.contribute` ne contrôle le statut que si `session_id` est fourni (`workshop/inbox.py:120-123`) ; une proposition de terme ou de question, une réaction ou un vote sans `session_id` passent, lecteur compris, séance en pause ou close | moyen, 4.3 `AV:N/AC:L/PR:L/UI:N/S:U/C:N/I:L/A:N`, CWE-863 | corrigé (branche `fix/secu-L60-L61`) : sans `session_id`, séance d'origine de la cible, sinon refus si une séance est en pause ou toutes closes (`inbox._check_session_state`) |
| SEC-L60-02 | Élévation sur l'IA : `ai_excluded_levels` est réservé au propriétaire (D-L60-04), mais un éditeur qui tient la main le vide en retirant le niveau (inutilisé) par `classification_levels` (`workshop/service.py:942`, `api/workshop.py` `put_settings`). Tracé au journal sous le compte de l'éditeur, mais non refusé | moyen, 5.4 `AV:N/AC:L/PR:L/UI:N/S:U/C:L/I:L/A:N`, CWE-285 | corrigé : 403 `ai_owner_only` pour un non-propriétaire qui retirerait un niveau exclu (`api/workshop.py` `put_settings`) |
| SEC-L60-03 | .krk d'un éditeur ou propriétaire sans la main : `requests.json` complet (compte + `participant_id` de chaque demandeur, donc prénom via `project.json`) ; seul le lecteur est pseudonymisé (`projects/krk.py` `export_archive`, `requests.reader_bytes`). L'API (`GET /requests`) ne rend à un non-scribe que ses propres demandes | faible, 4.3 `AV:N/AC:L/PR:L/UI:N/S:U/C:L/I:N/A:N`, CWE-359 | corrigé : éditeur sans la main pseudonymisé comme un lecteur ; propriétaire et scribe en clair (`api/krk.py`, `export_archive(requests_full=…)`) |
| SEC-L60-04 | `participant_id` laissé au choix du demandeur : un compte peut se faire passer pour un autre participant nommé ; le scribe voit le prénom d'autrui sur sa demande (`workshop/requests.py` `create`) | faible, 3.1 `AV:N/AC:H/PR:L/UI:N/S:U/C:N/I:L/A:N`, CWE-290 | corrigé : `participant_id` lié au premier compte qui l'emploie dans la séance, ignoré sinon (`requests._may_claim`) |
| SEC-L60-05 | Instantanés : `GET …/snapshots` relit et valide DEUX fois tout `workshop-snapshots.json` (jusqu'à 8 Mio), sans cache ni débit, ouvert aux lecteurs. Mesuré (1 vCPU local) : 0,9 à 1,4 s par lecture à 8 Mio, 27 s pour 30 lectures ; `GET …/snapshots/{id}` 0,4 s ; création 0,8 s. Instance unique : tout le service ralentit (`workshop/snapshots.py` `listing`, `get`) | moyen, 4.3 `AV:N/AC:L/PR:L/UI:N/S:U/C:N/I:N/A:L`, CWE-400 | corrigé : index des métadonnées en cache (date, taille), une validation par révision, détail validé seul, 60 lectures par minute (429 `snapshot_read_rate`) |
| SEC-L60-06 | .krk : bornes de saisie non rejouées sur la séance : 2 000 participants (limite de saisie 30), 2 000 clés de minuteurs hors agenda, `phase` de 50 000 caractères, `phase` absente de l'agenda, `ai_excluded_levels` inconnu, sont acceptés (`workshop/service.py` `agenda_problems`). Borné par les plafonds de taille de l'archive (4 Mo décompressés) | faible, 3.1 `AV:N/AC:H/PR:L/UI:N/S:U/C:N/I:N/A:L`, CWE-20 | corrigé : phase courante, minuteurs (64, agenda ou phase personnalisée retirée), participants, `ai_excluded_levels` rejoués (`service.agenda_problems`) |
| SEC-L60-07 | SSE : `markers.changed` porte jusqu'à 300 marqueurs (65 Kio mesurés avec des libellés de 120 caractères ; environ 100 Kio avec des post-it de 200) à chaque écriture de désaccord, conservé 500 fois par projet (≈ 30 à 50 Mio) et diffusé à chaque flux ouvert (`api/workshop.py` `_markers_changed`, `workshop/disagreements.py` `markers`) | faible, 3.1 `AV:N/AC:H/PR:L/UI:N/S:U/C:N/I:N/A:L`, CWE-770 | corrigé : `markers.changed {count, ids (50), truncated}` sans libellé ; tampon de 500 événements donc borné à quelques centaines de Kio |
| SEC-L60-08 | L'export .krk d'un lecteur lève une exception non gérée (500) si `workshop-requests.json` est illisible (`requests.reader_bytes` utilise `model_validate_json` sans le repli de `load()`) | info, CWE-755 | corrigé : fichier vide = absent, illisible = 409 `krk_requests_unreadable` |
| SEC-L60-09 | « Séance close = lecture seule pour tous » n'est pas vrai de bout en bout : `disagreements.update` et `delete` ne contrôlent pas le statut (seule la création le fait) ; les astuces (`krakie/tips`) répondent aussi sur une séance close. Écriture réservée au scribe, aucune fuite | info, CWE-841 | corrigé : `disagreements.update` et `delete` contrôlent le statut (astuces non changées) |
| SEC-L60-10 | Les textes de TOUTES les demandes (clarification, pause) sont lisibles de tout membre par `GET …/snapshots/{id}`, le compte rendu Word/PDF (§11) et le .krk lecteur, sans auteur ; `GET /requests` ne les rend qu'au scribe et à l'auteur. Le cloisonnement de l'API est donc de pure forme | info, CWE-200 | accepté (décision de Jerem du 08/12/2026) : le texte des demandes reste lisible dans instantanés, compte rendu et .krk lecteur, sans auteur ; bornes D-L61-02 gardées |

### Correctifs minimaux proposés

- 01 : dans `inbox.contribute` et `withdraw`, sans `session_id`, appliquer le contrôle à la séance de la cible (terme ou question → séance d'origine) ou, à défaut, refuser (409) quand une séance du projet est en pause ou close ; le plus simple : exiger `session_id` dès que le projet a une séance.
- 02 : dans `put_settings`, refuser (`ai_owner_only`) toute `classification_levels` qui retirerait un niveau de `ai_excluded_levels` quand l'appelant n'est pas propriétaire ; ou ne pas élaguer `ai_excluded_levels` à la suppression d'un niveau (garder l'identifiant, sans effet tant que le niveau n'existe pas). Noter en doc : un éditeur peut aussi reclasser une fiche de règle vers un niveau non exclu (pouvoir d'édition normal, tracé).
- 03 : appliquer `reader_bytes` (alias stables, `participant_id` retiré) à tout export dont l'appelant n'est pas le propriétaire ; ou à tous, sauf pour qui tient la main.
- 04 : lier `participant_id` au compte à la première utilisation dans la séance (un second compte qui le revendique reçoit 409), ou l'ignorer et laisser le scribe associer la demande à un prénom.
- 05 : un seul `load` par lecture, cache par (mtime, taille) comme pour les exports, débit de lecture (par exemple 30/min par compte), et à terme un index léger (métadonnées) séparé des contenus.
- 06 : `agenda_problems` : `phase` ∈ identifiants de l'agenda et ≤ 40 caractères, clés de `timers` ⊂ agenda, participants ≤ `LIMITS["participants"]` ; `ai_excluded_levels` ⊂ `classification_levels` ; rejouer `_participants`.
- 07 : publier `markers.changed` sans les libellés (identifiants seulement, le front les a), ou limiter à 50 marqueurs et envoyer `{changed: true}` au-delà.
- 08 : `reader_bytes` : `try/except ValueError` et renvoyer `b""` (ou l'omission du fichier).
- 09/10 : décision de contrat (CONTRACTS §22.3 et §22.4).

### Correctifs appliqués : écarts au correctif proposé

- 01 : `session_id` n'est pas rendu obligatoire (écrans existants) ; la règle de repli est celle de la table.
- 03 : le propriétaire garde l'export en clair même sans la main (sauvegarde du projet) ; seul l'éditeur sans la main est pseudonymisé.
- 06 : minuteurs acceptés hors agenda pour une phase personnalisée retirée (`_sync_timers` les garde), au plus 64 : refuser strictement aurait rejeté des archives légitimes.
- 05 : nouveau code `snapshot_read_rate` non traduit côté écran (message du serveur affiché) ; à reprendre au prochain lot d'écrans.
- 09 : les astuces (`krakie/tips`) répondent encore sur une séance close (aucune écriture) : inchangé.

## Ce qui a été attaqué et tient (aucune faille)

- **Pause et clôture sur le mur** : post-it (création, modification, suppression), liens (création, renommage, suppression), gommettes (ajout, retrait), groupes, proposition avec `session_id` : 409 `session_paused` ou `session_closed` pour un lecteur ; en pause le scribe garde la main ; clôt, plus personne n'écrit (scribe compris : séance, groupes, post-it), jusqu'à la réouverture. Les minuteurs ne démarrent pas hors `live`. Les demandes restent possibles en pause (D-L61-04) et refusées en clôture. (Ouvert : 01.)
- **Droits** : pause, reprise, clôture, réouverture, instantané manuel, suppression d'instantané, accusé, traité, écarté, parole, pause depuis une demande, cycle de vie : lecteur 403, éditeur sans la main 409, étranger 404 ; le jeton de place du scribe prêté à un lecteur ne sert à rien (lié au compte). Rien n'a bougé après les tentatives. Annulation d'une demande : l'auteur seul (403 pour un autre lecteur, et pour le scribe).
- **IA du propriétaire** : `ai_enabled` et `ai_excluded_levels` : 403 `ai_owner_only` pour éditeur (même avec la main), lecteur, corps mixte avec `classification_levels` ; propriétaire sans la main : accepté, journal `ai_enabled` / `ai_excluded_levels` avec le compte. Le .krk remet `ai_enabled` à faux (`krk_ai_reset`). (Ouvert : 02.)
- **IDOR** : cible d'une demande (post-it, groupe) d'une AUTRE séance : 404 ; identifiant de demande ou d'instantané d'un autre projet : 404 ; instantané de la séance A lu ou supprimé par le chemin de la séance B : 404 ; non-membre d'un autre projet : 404 partout.
- **Fuites** : projection (compteurs, file, parole), flux d'événements (`request.*`, `session.*`, `snapshot.*`, `markers.changed`) : ni compte, ni `participant_id`, ni prénom, ni texte de demande, ni jeton de place. Instantané : auteurs de demandes et de post-it vidés, comptes de gommettes réduits à des totaux. Export lecteur : autres auteurs pseudonymisés (`participant-n`), compte du scribe retiré. Les prénoms de séance (participants) sont déjà lisibles de tout membre par `GET …/workshop` (cohérent, non nouveau). (Ouverts : 03, 10.)
- **XSS et injection** : libellés de phase, consignes, message de pause, libellé d'instantané, textes de demande, libellés d'états : les caractères de contrôle et bidirectionnels sont refusés, le reste est stocké comme littéral ; les accolades de gabarit (`{title}`, `{0}`, `%s`) ne sont pas reformatées (pas de 500 ni d'interpolation) ; Word sans champ ni lien ni macro (hors numéros de page), PDF sans `/JS`, `/URI`, `/Launch`, pièce jointe. Front : aucun `dangerouslySetInnerHTML`, `innerHTML` ni `href` sur donnée utilisateur ajoutés ; tout passe par le texte JSX.
- **Robustesse des entrées** : 14 formes de valeur hostile (listes, objets, entiers géants, chaînes de 5 000 caractères, `{title}`) sur toutes les nouvelles routes et leurs identifiants de chemin : aucun 5xx. Agenda : 3 phases personnalisées au plus, identifiant inventé refusé, phase intégrée jamais retirée, durée 1 à 480, phase courante toujours active.
- **Limites** : une demande active par type et par compte, dix par séance, 6 créations par minute, texte 120 sans saut de ligne ; instantanés 20 par séance, 100 au total, 1 Mio chacun, 8 Mio au total, 10 par minute ; la clôture libère de la place en retirant d'abord les instantanés manuels, jamais l'instantané de clôture (protégé, 409 `snapshot_protected`).
- **.krk** : instantanés et demandes revalidés (modèle, séance connue, auteur non nul dans un instantané, taille déclarée exacte, libellé, bidi, une seule main, identifiant en double, statut hors modèle, cible sur une pause, plafond par séance) ; un fichier d'instantanés gonflé (12 Mio d'espaces) et une imbrication de 100 000 crochets sont refusés (413 ou 422). Un fichier de 4 instantanés (3,5 Mio) accepté a coûté 30 Mio de pic Python (loin des 130 Mio de SEC-L59-09). Le .krk ne porte pas l'activation de l'IA.
- **Prompt de Krakie IA** : `payload` n'emporte ni libellé de phase, ni consigne, ni état de cycle de vie, ni texte de demande, ni message de pause, ni compte (seul `s.phase`, un identifiant intégré ou `x-<8 hex>` généré par le serveur, y figure) : pas de nouvelle surface d'injection de prompt.
- **Garde-fous** : pause, reprise, clôture, réouverture, cycle de vie, `PUT settings` et pause depuis une demande exigent `If-Match` (428 sinon) ; toutes les nouvelles routes sont dans la table `collab/routes.py` ; les routes `contribute` (instantané manuel, actions du scribe sur les demandes) réclament elles-mêmes le rôle éditeur et la main.
- **Aucun secret** nouveau dans les journaux ni les événements (journal d'activité : actions `ai_enabled`, `ai_disabled`, `ai_excluded_levels` avec compte et niveaux validés).

## Remarques (info)

- Pause depuis une demande (`pause_from_request`) : la séance est enregistrée avant la transition de la demande ; si l'auteur annule entre les deux, le scribe reçoit un 409 alors que la séance est en pause. Sans impact de sécurité.
- Une demande `resume` devenue périmée (séance déjà reprise puis remise en pause) reprend la séance au clic ; geste du scribe, sans impact.
- Les libellés de cible d'une demande restent affichés (texte du post-it à la création) après le retrait du post-it du mur : la projection peut ré-afficher un texte retiré. Faible.
- Un éditeur peut reclasser une fiche de règle vers un niveau non exclu : pouvoir d'édition normal, mais il contourne l'exclusion IA du propriétaire quand celle-ci est activée ; à documenter.
- Limiteurs, main du scribe, tampon d'événements : en mémoire, exacts avec `--max-instances 1` (inchangé).
- Hérité, non relu : `dangerouslySetInnerHTML` dans `BusinessMap.tsx`, `Legend.tsx`, `Analysis.tsx`, `analysis/Deck.tsx` (déjà noté en L58).

## Non vérifié

- Pas de test de charge réel sur Cloud Run (mesures locales à 1 vCPU) ; pas de test navigateur (Playwright) des nouveaux écrans : le rendu des libellés a été relu dans le diff, pas exécuté.
- Cohérence de l'interface sur `status` `paused` (boutons grisés) : hors périmètre sécurité.
- Pas de revue des dépendances (aucun changement dans l'intervalle ; décision D-L21-02).
