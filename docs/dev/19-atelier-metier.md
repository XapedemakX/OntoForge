# 19. Atelier métier (Data Therapy) : modèle, scribe unique, promotion, flux en direct, mur, exports, .krk {#atelier-metier}

Backend de l'atelier métier guidé (lot L56). Le chapitre explique où sont rangés les séances, le glossaire, les questions de compétence, les points ouverts et les règles ; comment un seul scribe écrit pendant que tout le monde lit ; comment un terme devient un élément OWL sans écrire d'OWL hors du moteur d'opérations ; comment les écrans restent à jour en direct ; comment les participants proposent et votent sans toucher au modèle. Les écrans (L57) sont décrits dans la section « Écrans (L57) ». Le déroulé souple, le cycle de vie optionnel, la pause, la clôture, les instantanés et les demandes des participants (L60 et L61) sont au [chapitre 20](20-atelier-seance-demandes.md), leurs écrans au [chapitre 21](21-atelier-ecrans-seance-demandes.md).

Sources lues (L56 puis L58 et L59) : `backend/ontoforge/workshop/model.py`, `backend/ontoforge/workshop/service.py`, `backend/ontoforge/workshop/events.py`, `backend/ontoforge/workshop/inbox.py`, `backend/ontoforge/workshop/messages.py`, `backend/ontoforge/api/workshop.py`, `backend/ontoforge/editing/ops.py`, `backend/ontoforge/collab/routes.py`, `backend/ontoforge/api/projects.py`, `backend/tests/test_l56_workshop.py`, `docs/CONTRACTS.md` §21.

## Rôle {#role}

Un business analyst mène un atelier Data Therapy en six phases (cadrage, quatre phases du framework, restitution ; exploration `docs/explorations/atelier-metier.md`, décisions D-L58-03 et D-L58-04). Les sections « Data Therapy », « Écrans de L58 », « Exports » et « Archive .krk » décrivent L58 et L59 ; le reste du chapitre décrit L56 et L57. Pendant la séance, il manipule des termes, des questions et des phrases ; OntoForge garde l'origine de chaque élément et ne crée d'OWL qu'à la demande explicite (« promouvoir »). La sortie est un projet OntoForge ordinaire : l'architecte enchaîne conformité, analyse et génération comme d'habitude.

## Fichiers et responsabilités {#fichiers}

| Fichier | Responsabilité |
|---|---|
| `backend/ontoforge/workshop/model.py` | modèles pydantic : `WorkshopState`, `Session`, `GlossaryTerm`, `CompetencyQuestion`, `OpenPoint`, `BusinessRule`, `Origin`, `Promotion` ; liste `PHASES` et durées prévues `PHASE_MINUTES` |
| `backend/ontoforge/workshop/service.py` | contrôle des entrées (`clean`), création et mise à jour des éléments, bail du scribe (`claim`, `require_scribe`, `release`), minuteur (`timer_view`), promotion (`promote`), couverture (`coverage`), vues (`workshop_view`, `projection`) |
| `backend/ontoforge/workshop/events.py` | bus d'événements en mémoire, flux Server-Sent Events (`stream`) et sondage court (`poll`), limites de connexions |
| `backend/ontoforge/workshop/inbox.py` | file des contributions des participants (`contribute`, `withdraw`, `decide`, `tallies`) dans un fichier annexe |
| `backend/ontoforge/workshop/messages.py` | messages d'erreur fr / en par code stable (`MESSAGES`), libellés des phases |
| `backend/ontoforge/api/workshop.py` | routes `/api/projects/{pid}/workshop/…`, publication des événements après chaque écriture réussie |
| `backend/ontoforge/editing/ops.py` | opération `add_enum_value` (`_op_add_enum_value`), seule opération ajoutée par L56 |
| `backend/ontoforge/collab/routes.py` | classement des routes : lecture, écriture, et le niveau nouveau `contribute` (`C`) |
| `backend/ontoforge/core/project.py` | champ `Project.workshop`, facultatif |

## Stockage {#stockage}

| Donnée | Où | Pourquoi |
|---|---|---|
| séances, glossaire, questions, points ouverts, règles | `project.json`, champ `workshop` | c'est le contenu du projet : versionné par `rev`, au journal d'activité, sauvegardé avec le reste |
| bail du scribe | `workshop-seat.json` (annexe) | un `PUT` du projet ne peut pas s'attribuer la main ; le jeton n'est jamais en clair (condensat SHA-256) |
| contributions des participants | `workshop-inbox.json` (annexe) | un lecteur y écrit sans jamais modifier `project.json` |
| événements | mémoire du processus | flux en direct ; perdus au redémarrage (les clients reçoivent `reset` et rechargent) |

Rétrocompatibilité : `Project.workshop` vaut `None` pour un projet d'avant L56. Lire un tel projet (projet, atelier, couverture) ne réécrit rien sur disque ; `backend/ontoforge/api/projects.py::put_project` remet l'atelier existant dans le corps reçu, pour qu'un client qui ne connaît pas ce champ ne l'efface pas.

## Flux d'une écriture {#flux}

```mermaid
sequenceDiagram
  participant F as Poste du scribe
  participant G as CollabMiddleware (L40)
  participant A as api/workshop.py
  participant S as workshop/service.py
  participant B as workshop/events.py
  participant V as Vue projetée, postes
  F->>G: POST …/workshop/glossary (If-Match, X-Workshop-Seat)
  G->>G: rôle (écriture), If-Match, verrou du projet
  G->>A: requête
  A->>S: require_scribe(pid, seat)
  alt pas la main
    S-->>F: 409 scribe_required / scribe_busy / scribe_lost
  else
    A->>S: create_term(...) (contrôles des textes)
    A->>A: store.save(p)
    A->>B: publish(term.added), publish(coverage.changed)
    A-->>F: 201 terme
    B-->>V: event: term.added (SSE, moins d'une demi-seconde)
  end
```

## Un seul scribe {#scribe}

`backend/ontoforge/workshop/service.py::claim` délivre un jeton aléatoire (`secrets.token_urlsafe`) ; seul son condensat est écrit. Chaque écriture d'atelier passe par `backend/ontoforge/workshop/service.py::require_scribe` : même compte et même jeton, sinon 409. Le jeton par onglet distingue deux personnes sur le même compte, et le mode local, où tout le monde est « local ». Le bail se renouvelle par les écritures, au plus une fois par palier de `service.renew_seconds()` (1/30 du délai d'inactivité, 30 s par défaut, L62) ; inactif depuis `ONTOFORGE_WORKSHOP_SCRIBE_IDLE_S` secondes (900), un autre éditeur peut le prendre ; actif, seul le propriétaire le reprend (`force: true`). Ce contrôle s'ajoute à ceux du partage : le lecteur reçoit 403, et `If-Match` reste exigé sur un projet partagé (428 sinon).

## Promotion d'un terme {#promotion}

Langues (RDF 1.1 Concepts §3.3) : le terme, sa définition et ses synonymes gardent la langue de l'atelier (`WORKSHOP_LANG`, `fr`) ; `lang` n'étiquette qu'un `label` fourni explicitement, posé en plus du terme (`lang: en` sans `label` : 422 `promotion_needs`). Les synonymes deviennent des `skos:altLabel` @fr, sans doublon ni valeur égale au libellé ; pour un `link`, le terme lui-même s'ajoute s'il diffère des libellés existants. Le terme reste en `skos:altLabel` quand un `label` français différent est fourni. La définition d'une valeur d'énumération va en `skos:scopeNote` de la propriété porteuse. Un `label` donné pour un `link` est ignoré (l'élément existant garde ses libellés) : la réponse l'indique par l'avertissement `link_label_ignored`.

`backend/ontoforge/workshop/service.py::promote` traduit la demande en opérations et les confie à `apply_ops` : création (`add_class`, `add_datatype_property`, `add_object_property`, `add_enum_value`, ou rien pour `link`), puis `set_annotations` pour `dcterms:source`, `skos:definition` et `vs:term_status`. Tout ou rien : un nom déjà pris, une classe inconnue ou une valeur hors de la forme lexicale de la portée refusent toute la promotion (422 `promotion_refused`, messages du moteur). L'entrée va au journal annuler / rétablir ; annuler ne touche pas l'atelier, et `promotion_state` passe à `undone`.

`dcterms:source` est un littéral lisible suivi d'une référence stable entre crochets (`[ontoforge:workshop/<séance>/term/<terme>]`). Une valeur d'énumération est un littéral de `DataOneOf` : elle ne peut pas porter d'annotation, la source va donc sur la propriété qui porte la liste, avec la mention « valeur « … » ».

`backend/ontoforge/editing/ops.py::_op_add_enum_value` reprend la forme de l'import L48 : `range_expr` = `DataRange(base, one_of)`, base `xsd:*` seulement (refus de `rdf:langString` et des datatypes personnalisés), littéral simple pour `xsd:string`, doublon refusé. Fermer la portée ouverte d'une propriété qui existait avant le lot d'opérations donne un avertissement (le sens change : toute autre valeur devient hors modèle) ; un individu qui porte déjà une valeur hors de la liste fait refuser l'opération (le profil DL, syntaxique, ne verrait pas l'incohérence).

## Couverture des questions {#couverture}

`backend/ontoforge/workshop/service.py::coverage` appelle `backend/ontoforge/assistant/docdraft.py::coverage` (L25) sur les questions persistantes et le modèle courant : une question est couverte si un de ses mots significatifs correspond à un nom ou un libellé. Les mots vides sont comparés après la même normalisation que les mots (`STOP_Q` contient aussi leurs formes `nkey` : « mois » ne couvre plus rien). Trois ajouts : `level` (`full` : un mot de classe ou de relation, hors mots génériques comme « nom », « type », « date », et aucun terme du glossaire cité encore à promouvoir ; `partial` : seulement des mots d'attribut, de valeur de liste ou génériques, ou un terme encore à promouvoir ; `none`), `glossary_hints` (termes non promus cités par la question : « promouvez-le pour la couvrir » ; `suggest` propose « relier » quand le terme porte déjà le libellé d'un élément du modèle, sans abaisser `level`) et `unused_terms` (termes promus qu'aucune question ne cite, hors valeurs de liste). La règle reste lexicale : une question peut être déclarée couverte par un mot commun.

## Flux en direct {#flux-direct}

`backend/ontoforge/workshop/events.py::publish` numérote les événements par projet ; l'identifiant `<époque>-<n>` change d'époque à chaque démarrage. `backend/ontoforge/workshop/events.py::since` renvoie les événements après un identifiant, ou `reset` si l'identifiant vient d'un autre démarrage, du futur, ou d'avant les 500 derniers événements. `backend/ontoforge/workshop/events.py::stream` envoie `retry: 2000`, les événements en retard, puis se réveille toutes les 0,25 s ; un battement `tick` (15 s) porte l'heure du serveur et revérifie l'accès ; le flux s'arrête par `bye` après 240 s. Le navigateur (EventSource) se reconnecte seul avec `Last-Event-ID`.

Première connexion : EventSource ne sait pas poser d'en-tête, le client passe donc `?after=<last_event_id>` (lu dans `GET …/workshop` ou dans la projection). À la reconnexion, `Last-Event-ID` l'emporte sur `after`. EventSource n'envoie que le cookie de session (même origine) ; tout statut autre que 200 le ferme pour de bon : le client passe alors au sondage court. Places : 4 flux par compte (`ONTOFORGE_WORKSHOP_STREAMS_PER_ACCOUNT`), 30 par projet, 60 au total ; une route appelée sans contexte d'accès est refusée (403), et la suppression d'un projet vide son tampon d'événements.

Une requête sans `Accept: text/event-stream` (ou avec `poll=1`) reçoit la même information en JSON : c'est le repli en sondage court (2 s conseillées), utilisé aussi quand la limite de flux est atteinte (429 `too_many_streams` avec `poll_ms`).

**Derrière Cloud Run.** Les réponses en flux sont prises en charge, et Cloud Run annonce les Server-Sent Events consommés par EventSource. Le délai de requête vaut 300 s par défaut (jusqu'à 3 600 s) ; le service de démonstration le règle à 300 s (`deploy/cloudrun/README.md`), d'où la durée de flux de 240 s suivie d'une reconnexion. Une reconnexion n'arrive pas forcément sur la même instance : le bus étant en mémoire, il faut une seule instance (`--max-instances 1`, déjà exigé pour la présence et les verrous). Un flux ouvert compte comme une requête active : il occupe une place de concurrence et garde l'instance allumée pendant la séance. Avec 60 flux sur les 80 requêtes simultanées par défaut d'une instance, il faut régler `--concurrency` à 120 au moins (posé depuis L58 par `deploy-demo.ps1`, `deploy-demo.sh` et le déclencheur ; effet `À VÉRIFIER` sur la démo), ou abaisser `ONTOFORGE_WORKSHOP_STREAMS_TOTAL`. Contre une mise en mémoire tampon par un mandataire, la réponse porte `X-Accel-Buffering: no` et `Cache-Control: no-store`, et aucune compression ne s'applique aux routes `/api` (`GZipMiddleware` n'enveloppe que les fichiers statiques). `À CONFIRMER` par une recette sur la démo en ligne : le passage des événements sans retard à travers le frontal de Google.

## Contributions des participants {#contributions}

`backend/ontoforge/workshop/inbox.py::contribute` accepte des propositions de terme ou de question, des votes +1 et des réactions (`agree`, `disagree`, `unclear`, `important`) de tout membre du projet, lecteur compris, par le niveau `contribute` de `backend/ontoforge/collab/routes.py` : le garde le traite comme une lecture (pas de verrou, pas d'`If-Match`, pas de version), et la route n'écrit que `workshop-inbox.json`. `backend/ontoforge/workshop/inbox.py::decide` (scribe seulement) crée le terme ou la question acceptés par le service habituel, avec le prénom du contributeur en origine. Limites : 30 contributions par minute et par compte (`auth.limiter.allow`), 300 propositions en attente par projet, 50 par auteur, 3 000 entrées tous types confondus (votes et réactions compris ; les propositions traitées les plus anciennes partent d'abord) ; les votes et réactions d'un terme ou d'une question supprimés sont purgés. Retirer une contribution ne renouvelle pas le bail du scribe (lecture seule, `holds_pen`).

L'accès sans compte (lien d'invitation pour un navigateur de bureau, QR code en option, jeton de séance à durée limitée et révocable, prénom seulement) est conçu dans `docs/CONTRACTS.md` §21 mais n'est pas codé. `secu` l'a validé sur conception sous dix conditions (aucune exemption dans les gardes existants, couche à liste fermée de routes, secret dans le fragment puis en en-tête, deux secrets, durée absolue, admission par le scribe…) : c'est un lot à venir (D-L56-01).

## Librairies {#librairies}

| Librairie | Version | Usage ici |
|---|---|---|
| FastAPI | 0.133.0 | routes, `Header`, `Body` libre (contrôles faits par le service pour des messages et des codes stables) |
| Starlette | 1.3.1 | `StreamingResponse` pour le flux SSE |
| pydantic | 2.10.3 | modèles de l'atelier dans `Project` |

Aucune dépendance ajoutée (D-L21-02).

## Écrans (L57) {#ecrans}

Code : `frontend/src/screens/workshop/`. Écran `atelier` du registre (`frontend/src/shell/registry.tsx`, étape Concevoir) ; la vue projetée est une page hors du shell, servie par `frontend/src/App.tsx` sur `#/projection/<projet>/<séance>`. Tests : `frontend/tests/workshop_logic.test.mjs` ; recette à deux navigateurs : `tools/recette/l57_atelier.mjs`.

| Fichier | Responsabilité |
|---|---|
| `frontend/src/screens/workshop/logic.ts` | logique pure, chargée par `node --test` : minuteur (`clockOffset`, `remainingNow`, `fmtClock`), décisions du flux (`onStreamError`, `byeAction`, `streamUrl`, `scribeNeedsReload`, `batcher`), siège (`shouldRenewSeat`), table code → clé i18n (`ERROR_CODES`, `errorKey`, `errorParams`), propositions de Krakie (`glossaryHints`), bandeau (`tickerLine`), coupe des libellés (`wrapLabel`) |
| `frontend/src/screens/workshop/wapi.ts` | client de l'API sur `request()` de `lib/http.ts`, types du §21, `WorkshopError` traduit par code, siège par onglet dans `sessionStorage` (`of.ws.seat.<projet>`) envoyé en `X-Workshop-Seat` |
| `frontend/src/screens/workshop/live.ts` | `useLive` : un flux par écran, EventSource puis sondage, écart d'horloge ; `useNow` |
| `frontend/src/screens/workshop/Workshop.tsx` | écran d'entrée : rôle (éditeur → poste du BA, lecteur → participant), séance, barre, phases, siège et son renouvellement, `act()` (écriture, erreurs, rechargement) |
| `frontend/src/screens/workshop/BaDesk.tsx` | poste du BA : glossaire, fiche, promotion, questions, points ouverts, règles, propositions, Krakie |
| `frontend/src/screens/workshop/Participant.tsx` | vue participant : réactions, +1 à bascule, proposer, suivi de ses propositions |
| `frontend/src/screens/workshop/Wrapup.tsx` | restitution : synthèse et aperçu du compte rendu (export en L59) |
| `frontend/src/screens/workshop/Projection.tsx` | vue projetée : carte (dagre), terme à l'écran, questions, propositions en attente, bandeau |
| `frontend/src/screens/workshop/common.tsx`, `workshop.css` | petits composants (statut, couverture, minuteur, `useFresh`), styles des quatre vues |

Le direct suit les 14 points de `journal/L56/review-devfront-it1.md` :
- première connexion `?after=<last_event_id>`, puis `Last-Event-ID` du navigateur ; un écouteur par type (le champ `event:` est le type) ;
- `onerror` avec `readyState === CLOSED` (tout statut non 200 : 401, 404, 429) → sondage `?poll=1` par `request()` toutes les `poll_ms`, nouvel essai de flux toutes les 3 min ; 403 ou 404 en sondage → « accès retiré » ;
- `reset` → tout recharger ; `bye` avec `access_lost` → fermer et le dire ; `max_duration` → reconnexion native ;
- rechargements regroupés (400 ms, `batcher`) ; le scribe ne recharge que ce qui vient des autres (contributions, votes, main reprise, `reset`), car il est seul à écrire le contenu ; participant et vue projetée rechargent tout ;
- minuteur recalculé à chaque rendu depuis `remaining_s`, `server_time` et l'écart d'horloge, jamais cumulé ;
- siège renouvelé seulement après 10 minutes sans écriture, après un rechargement silencieux du projet (`X-OntoForge-Load`), pour ne pas ouvrir la fenêtre de conflit ;
- l'atelier se charge avec `X-OntoForge-Load` (version connue, sinon 428 sur un projet partagé) ; après une promotion, l'écran recharge le projet du shell (`setP`) : un `PUT` ultérieur du projet ne ramène pas l'ancienne ontologie ; en quittant l'écran, l'événement `RELOAD` recharge le projet.

Ajouts d'API faits en L57 pour les écrans (D-L57-01, CONTRACTS §21) : `votes[…].names` (prénoms des votants, seulement pour l'onglet qui tient la saisie, SEC-L57-01) dans `GET …/workshop` et `GET …/inbox` ; `counter_example` des termes, `about` des règles ; totaux seuls dans la projection et dans `votes.changed` ; `pending` (texte des propositions en attente, sans auteur), `map` (choses et liens nés de l'atelier, identifiants opaques, sans IRI) et `focus.votes` / `focus.reactions` dans la projection ; `mine_votes` et `my_proposals` dans `GET …/inbox`.

Correction it1 (revues scout, devfront, secu) :
- consignes par phase (`ws.guide.<phase>.goal|ask|out|short`, contenu statique fr/en) : bandeau repliable sous le fil des phases (`PhaseGuide`, `Workshop.tsx`), version courte sous le nom de la phase sur la vue projetée ;
- panneaux par phase dans `BaDesk.tsx` : `FramingPanel` (objectif, périmètre, hors périmètre). `ExamplesPanel` et `PriorityPanel` ont été retirés en L58 (D-L58-09) ; les phases ne sont plus celles de L57 ;
- reprise : `useResilientLoad` (`live.ts`) réessaie le premier chargement après 2 s, 5 s puis toutes les 10 s, avec « Réessayer » (`LoadState`), et signale un rechargement en échec après un succès (bandeau « données peut-être périmées ») ; la pastille du direct passe à « Connexion… » pendant une coupure réseau (`readyState === CONNECTING`) ; un sondage terminé après le démontage n'appelle plus rien ;
- bandeau de la vue projetée : `pushTicker` (regroupe les votes, pas de doublon, trois lignes, aucune ligne coupée) ; contrôles dans l'en-tête, masqués en plein écran sauf au survol ;
- D-L57-04 : `Session.show_reactions` ; `visible_votes` et `reactions_public` (`service.py`) retirent les réactions pour un non-scribe tant que l'option est éteinte ; à l'écran, les compteurs de réactions du participant et de la projection n'apparaissent que si `reactions` est présent ;
- `useNow` seulement dans `Timer` (le reste de l'écran ne se redessine plus chaque seconde) ; écart d'horloge posé dès le chargement.

Le shell masque, sur l'écran `atelier` : le choix de cible (atelier neutre, D-L55-01), le bandeau « a modifié le projet » (le direct met à jour), la proposition de visite guidée et l'aquarium de l'assistant global (le poste du BA a son propre panneau Krakie).

## Data Therapy : déroulé, tableau blanc, passage au modèle (L58) {#data-therapy}

L58 renomme l'atelier « Data Therapy » (D-L58-03) et lui ajoute un mur à post-it, un déroulé en six phases, la fiche de règle, la matrice des sources, les désaccords, Krakie participant, animateur et avec IA. Contrat : `docs/CONTRACTS.md` §22, §22.1 et §22.2 ; contrats pour les écrans : `journal/L58/rulecard-contrat.md`, `liens-contrat.md`, `desaccords-contrat.md`, `animateur-ia-contrat.md`. Tests : `backend/tests/test_l58_phases.py`, `test_l58_board.py`, `test_l58_handover.py`, `test_l58_links.py`, `test_l58_rulecard.py`, `test_l58_disagreements.py`, `test_l58_krakie.py`, `test_l58_tips.py`, `test_l58_krakie_ai.py`. Rétrocompatible : des champs ajoutés, sauf les identifiants de phase (migration ci-dessous). Aucun vocabulaire de domaine ni de client dans le code, les libellés ou les exemples.

| Fichier | Responsabilité |
|---|---|
| `backend/ontoforge/workshop/board.py` | tableau blanc : `Note`, `Group`, `Link`, `Dot`, `Board`, plafonds et débits, `input_problems` et `link_problems` (rejoués à l'import `.krk`), fichier annexe `workshop-board.json` |
| `backend/ontoforge/workshop/handover.py` | passage au modèle, toujours un geste du scribe : `group_to_term`, `link_to_relation`, `promote_candidate`, `note_to_item` ; provenance des post-it |
| `backend/ontoforge/workshop/rulecard.py` | fiche de règle : `completeness`, `data_gap`, export `card` / `cards`, brouillon SHACL / SPARQL `draft` |
| `backend/ontoforge/workshop/disagreements.py` | désaccords signalés : `create`, `update`, `delete`, `drop_term`, `redirect_term` |
| `backend/ontoforge/workshop/krakie.py` | rôles déterministes de Krakie (doublons, couverture, désaccords, temps, signaux d'alerte) |
| `backend/ontoforge/workshop/tips.py` | astuces de l'animateur : catalogue, déclencheurs, rythme (`propose`, `dismiss`) |
| `backend/ontoforge/workshop/krakie_ai.py` | rôles avec IA (`run`), données envoyées (`payload`), exclusion par classification (`withheld`) |

**Déroulé et migration.** `PHASES` (`backend/ontoforge/workshop/model.py`) : cadrage, 1 Discovery & Glossary, 2 Draft modeling, 3 Source-to-Concept mapping, 4 Business Rules Capture, restitution. Les validateurs de `Session` et d'`Origin` migrent à la lecture les anciennes phases L56 / L57 (`glossary` et `use_cases` → `discovery`, `entities` → `draft_modeling`, `examples` et `rules` → `rules_capture`) ; `prioritization` va en `discovery` (D-L58-05). Les minuteurs fusionnés additionnent le temps passé. Les anciens identifiants restent acceptés en entrée.

**Le mur.** Le tableau est un fichier annexe (jamais `project.json`) ; les éléments qui en naissent (termes, questions, points ouverts, règles) vivent dans l'atelier et gardent leur provenance (`sources [{kind, id, text, author, accepted_by}]`). Les post-it humains vont directement au mur ; ceux de Krakie vont au bac `pending` du scribe (D-L58-01). L'auteur est toujours posé par le serveur. Le passage au modèle réutilise le service de l'atelier, et seule la promotion écrit l'ontologie, par `apply_ops`. Tout membre, lecteur compris, peut poser des post-it, des gommettes et des liens (niveau `contribute`) et retoucher les siens ; grouper, accepter le bac, passer au modèle et toucher aux cartes d'autrui demandent l'éditeur qui tient la main. Quotas : 100 post-it et 50 liens par compte et par séance (le scribe et Krakie n'y sont pas soumis, SEC-L59-01).

**Fiche de règle.** `BusinessRule` porte la fiche (identifiant `BR-…`, domaine, BA, expert, résumé, énoncé, logique SI / ET SI / ALORS, sources, justification, impact, sévérité, classification, remarques, termes liés). Choix de Jerem (D-L58-06) : l'énoncé est l'ancien champ `text` ; `becomes` (inférence) se distingue des contrôles `must_*` ; quatre niveaux de classification par défaut, réglables ; « Data Gap » quand la source de la condition manque ou que la ligne de matrice liée n'a ni système ni pivot ; « tout est critique » à partir de 3 fiches notées, toutes critiques. Complétude et Data Gap sont calculés (`rulecard.py`), jamais stockés. Le brouillon SHACL / SPARQL n'est que du texte « à relire » : aucune route ne l'écrit dans le projet.

**Désaccords.** Deux sources : ceux que Krakie repère sans IA, et ceux que le BA signale. Un désaccord signalé est enregistré sur le serveur (`WorkshopState.disagreements`, dans `project.json`, donc dans le `.krk`) ; il survit à l'onglet et au changement de scribe. Trois issues (garder les deux termes, fusionner, ouvrir un point ouvert dont le responsable est laissé vide, car le serveur n'en devine aucun). La suppression ou la fusion d'un terme nettoie les désaccords qui le citent. « Demander au groupe » passe par `Session.focus` (`{kind: disagreement, id}` ou deux termes) et la vue projetée montre les deux mots et leurs définitions.

**Liens nommés (D-L58-10).** `Link` relie deux cartes quelconques (`source_kind` et `target_kind` : post-it ou groupe), avec un nom de 80 caractères au plus et un sens. Un lien enregistré avant L58 se charge en groupe ↔ groupe. Supprimer une carte retire ses liens (`link.deleted` avec `cascade`). `Board._sound_links` écarte, au chargement, les liens incohérents. Un lien sans nom bloque le passage en relation (`link_needs_label`) et déclenche le signal « flèche sans verbe ». Krakie ne trace aucun lien.

**Krakie participant, animateur, IA.** Identité réservée (compte `krakie` et prénom « Krakie » refusés). `Session.krakie {volume, facilitator}` : silencieux, discret (par défaut) ou actif ; Krakie propose, le scribe décide, rien n'est écrit dans le modèle. Sans IA, les rôles sont déterministes et `krakie.py` n'importe aucun fournisseur (un test échoue sinon).
- Astuces de l'animateur (`tips.py`, D-L58-07) : neuf astuces du framework, déclencheurs et seuils fixés par Jerem (180 s entre deux astuces, 15 min avant de reproposer la même, énoncé « trop long » à 30 mots, 5 règles après 5 min de phase 4). Rien sans l'option animateur ni en volume silencieux. Le rythme est en mémoire (une instance, comme le bus d'événements) : il repart de zéro au redémarrage et n'est pas dans le `.krk`. Les routes sont classées `contribute` au garde, pour ne pas verrouiller le projet pendant l'appel au modèle, et exigent chacune le rôle éditeur et la main du scribe.
- Rôles avec IA (`krakie_ai.py`, D-L58-08) : `definitions`, `what_if`, `notes`, `summary_draft`. Éteints par défaut (`settings.ai_enabled`) ; rien n'est résolu ni envoyé sans activation. Le BA décide de l'activation, et chaque changement est tracé au journal d'activité avec le compte (`ai_enabled`, `ai_disabled`, D-L59-01 provisoire). Données envoyées : textes métier plafonnés, jamais un compte, un prénom ou une IRI ; rien d'un niveau de classification exclu (`ai_excluded_levels`, par défaut confidentiel et restreint) ; plafond de 100 appels par jour et par projet (`ONTOFORGE_WORKSHOP_AI_PER_DAY`), 10 par minute, un à la fois. Défense contre l'injection : contenu encadré par `assistant.untrusted.fence`, consigne `guard`, réponse réduite à `text`, `nature` et `term_id` contrôlés. Sortie : post-it de Krakie au bac, signés « proposé par Krakie (IA) », jamais au mur ni dans le modèle. Le brouillon de synthèse arrive au bac en 5 post-it au plus ; une définition acceptée va au mur, la reporter dans le terme reste un geste du scribe. Seul le fournisseur `mock` a été exercé : rendu avec les fournisseurs réels À VÉRIFIER.

**Événements ajoutés.** `note.*`, `group.*`, `link.*`, `dots.changed`, `krakie.said`, `krakie.tip`, `krakie.tip_dismissed`, `krakie.ai_proposed`, `rule.*`, `data_source.*`, `disagreement.*`, `settings.changed` ; le bac de Krakie n'est jamais diffusé, et `contribution.added` ne porte plus le prénom (SEC-L59-06).

## Écrans de L58 {#ecrans-l58}

Code : `frontend/src/screens/workshop/`. `Board.tsx` (mur du BA et du participant, poignées de liens, liste sur téléphone), `Timeline.tsx` (frise), `Disagreements.tsx`, `Participants.tsx`, `Sources.tsx` (matrice), `RuleCards.tsx` (éditeur de fiche fidèle à la Rule Capture Sheet), `Krakie.tsx` (panneau, bandeau d'astuce `TipBanner`, bulles `KrakieStage`), `ExportBar.tsx` (exports). Tests : `frontend/tests/workshop_logic.test.mjs` ; recettes `tools/recette/l58_atelier.mjs` et `tools/recette/mobile_l58.mjs`.
- Les panneaux « Exemples » et « Priorités » du poste du BA sont retirés (D-L58-09) : la priorité reste un réglage de chaque question, l'exemple et le contre-exemple restent sur la fiche du terme.
- Le BA appelle `…/krakie/tips` toutes les 60 s (`TIP_POLL_MS`) et au changement de phase ; une astuce par réponse. Le bouton IA est masqué ou expliqué quand `settings.ai_enabled` est faux ; la signature « proposé par Krakie (IA) » s'affiche telle que reçue.
- Les saisies et confirmations passent par le dialogue de l'écran, plus par `prompt()` ni `confirm()`. Les désaccords signalés ne sont plus dans `sessionStorage`.
- Messages des codes `board_author_limit`, `ai_daily` et suivants : `ERROR_CODES` de `logic.ts`, `ws.err.<code>` fr et en.

Depuis L81, ces écrans affichent Krakie par le composant `frontend/src/krakie/Krakie.tsx::Krakie` avec un rôle de présence (chapitre [15](15-front.md#fichiers)) et non plus par des images. Depuis L90, les rôles avec IA acceptent aussi un fournisseur par code du projet (`provider_id` `custom:<projet>:<id>`, chapitre [22](22-fournisseur-llm-code.md)).

## Exports Word et PDF (L59) {#exports}

Code (fichiers nouveaux, sans toucher au service de l'atelier) : `backend/ontoforge/workshop/exports_content.py` (modèle neutre de document : `Doc`, `rule_sheet`, `session_report` ; textes fr / en), `exports_docx.py` (python-docx), `exports_pdf.py` (reportlab, police Vera embarquée), `exports_template.py` (gabarit et logo : `workshop-export-template.json` et `workshop-export-logo.png`), `backend/ontoforge/api/workshop_exports.py` (routes `GET …/workshop/exports/rules[/{id}]`, `/sessions/{sid}/report`, `GET|PUT /template`, `GET|POST|DELETE /template/logo`). Tests : `backend/tests/test_l59_exports.py`, `test_l59_export_render_limits.py`, `test_l59_secu_exports.py`. Captures du rendu : `journal/L59/`.
- Une seule description du document (`Doc`), deux rendus : le contenu ne dépend pas du format. Tout texte saisi reste du texte brut de bout en bout (pas de champ, de lien ni de macro interprétés).
- Les « décisions » du compte rendu sont déduites des données du projet (D-L58-09) : points résolus, arbitrages concept ou attribut, éléments portés au modèle.
- Le PDF est écrit par reportlab (pas de LibreOffice dans l'image, par économie de mémoire sur Cloud Run) avec une police sans idéogrammes ; le logo est toujours ré-encodé en PNG, un SVG étant d'abord nettoyé (liste d'éléments autorisés, 64 niveaux d'imbrication au plus) puis rastérisé une fois (svglib et pypdfium2).
- Rendu sous sémaphore d'instance (`ONTOFORGE_EXPORT_RENDERS`, 2 ; au-delà, 503 avec `Retry-After`) et cache en mémoire par projet, document, format, langue et révision ; 12 exports par minute et par compte.

## Archive de projet `.krk` (L59) {#krk}

Code : `backend/ontoforge/projects/krk.py` (format, inventaire, lecture sûre `read_archive`, validation `validate`, écriture `import_archive`), `backend/ontoforge/api/krk.py` (routes `GET /api/projects/{pid}/export.krk`, `POST /api/projects/import-krk`), `localstore/store.py` (`export_data`, `restore_data`), `frontend/src/screens/projects/KrkActions.tsx`. Tests : `backend/tests/test_l59_krk.py`, `test_l59_secu_krk.py`, `frontend/tests/krk_ui.test.mjs`. Décision D-L59K-01 (validée par Jerem le 06/12) : contrat §23.
- Zip à liste blanche exacte de chemins, version de format entière, manifeste avec SHA-256 et taille de chaque fichier. L'import est hostile par défaut : lecture par blocs, plafonds (`ONTOFORGE_KRK_*`), ratio de compression, chemins, liens symboliques, doublons ; aucun chemin de l'archive n'écrit sur le disque.
- Chaque fichier est validé par les modèles pydantic puis réécrit à partir des objets validés. Les bornes de saisie du mur, de la file et de l'atelier sont rejouées (`board.input_problems`, `inbox.input_problems`).
- L'import crée toujours un nouveau projet, propriété de l'importeur, tout ou rien ; l'IA de l'atelier repart éteinte (`krk_ai_reset`).
- Un test de complétude échoue si un champ de `Project` ou un fichier du dossier d'un projet n'est pas inventorié (`PROJECT_FIELDS`, `PROJECT_DIR_FILES`) : un nouveau fichier annexe impose de l'ajouter à l'archive ou de justifier son exclusion.
- Exclus : partage, journal d'activité, main du scribe, comptes, réglages et secrets, fichiers recalculés, rythme des astuces (mémoire).
- Les jeux du triplestore local passent en N-Triples et sont rechargés selon les plafonds de l'instance d'arrivée ; sur Cloud Run, qui purge les bases inactives, l'export ne contient que les jeux encore chargés.

## Réactivité : mises à jour optimistes (L62) {#reactivite}

**Constat** (Jerem, production) : 1 à 2 s entre un clic et son effet, alors que les autres écrans répondent aussitôt. Les autres écrans font une écriture qui renvoie le résultat (`setP(r.project)`). L'atelier, lui, enchaînait : écriture, puis `act()` qui attendait `reload()` (deux lectures : `GET …/workshop` et `GET …/inbox`), puis le changement de `rev` qui relançait la lecture du tableau (`GET …/board`), puis, 400 ms plus tard, l'événement du direct qui relançait tout. Soit trois allers-retours en série après l'écriture ; avec 1,5 s de latence serveur, l'effet arrivait après plus de 4 s.

**Principe** : l'écran affiche *lecture du serveur + gestes en cours d'enregistrement*. Un geste ajoute un correctif pur à une liste ; la réponse le confirme ; un refus le retire (retour arrière sans relecture).

```mermaid
sequenceDiagram
  participant U as Geste (lâcher, clic)
  participant O as Overlay (correctifs)
  participant Q as Outbox (file par objet)
  participant S as Serveur
  U->>O: add(clé, correctif) : l'écran change (< 100 ms)
  U->>Q: push(clé, écriture, dernier-mot-gagne)
  Q->>S: PUT (1 seule si plusieurs gestes en attente)
  alt succès
    S-->>Q: 200
    Q->>O: settle (le correctif reste jusqu'à une lecture démarrée après)
    S-->>U: événement du direct : le tableau seul est relu (boardRev)
  else refus ou réseau perdu
    S-->>Q: 4xx / 0
    Q->>O: drop (retour arrière), toast + role=alert, relecture
  end
```

Fichiers (`frontend/src/screens/workshop/`) :

- `optimistic.ts` : `Overlay` (correctifs ; un correctif réussi survit tant qu'aucune lecture démarrée après lui n'est arrivée : une lecture partie avant ne fait pas « revenir en arrière » l'objet ; filet de 15 s) et `Outbox` (une file par objet ; `last: true` fusionne les écritures en attente, la promesse remplacée est rejetée par `Superseded`).
- `boardPatches.ts`, `viewPatches.ts` : correctifs purs, **absolus** (« mettre x, y », jamais « décaler de »), donc idempotents.
- `boardWrites.ts` : `useBoardWrites` (correctif + file + réconciliation), identifiants provisoires (`bindId`, `stableId`, `rid`), `alertSink` (annonce `role="alert"`).
- `live.ts` : `useWorkshopFetch` renvoie l'instant de départ de la lecture (`at`), `useOverlay`, `BusyCtx` (clés en cours → `aria-busy`).
- `Workshop.tsx` : `act(fn, ok, { patch, key, last })` ; sans `patch`, l'écriture attend une relecture de l'atelier (un aller-retour, atelier et file en parallèle) ; avec `patch`, l'effet est déjà à l'écran et la relecture part en arrière-plan, fusionnée avec l'événement du direct ; `boardRev` : les événements `note.*`, `group.*`, `link.*`, `dots.changed` relancent la lecture du tableau seul (sauf s'ils portent `term_id` ou `result` : le glossaire change aussi, `boardOnlyEvent` dans `logic.ts`).

Écho : si le serveur envoie `X-Workshop-Event-Id` (contrat `journal/L62/perf-contrat.md`), `wapi.ts` le retient et `Workshop.tsx` ignore les événements du tableau de rang inférieur ou égal (`isEchoOf`) : le geste est déjà à l'écran ; la relecture de confirmation (1,2 s, `CONFIRM_MS`) rattrape ce qu'un autre aurait écrit entre-temps. Sans l'en-tête, comportement inchangé.

Règles de conception :

1. Un correctif est une fonction pure, absolue et idempotente de la donnée de lecture : il peut être appliqué une fois de trop sans effet.
2. Un objet créé par un geste porte un identifiant provisoire (`…-tmp-…`) ; ses boutons restent inactifs ou ordonnés derrière sa création (même clé de file) ; à la réponse, `reconcile` pose l'objet définitif et `stableId` garde la clé React (pas de remontage, la saisie en cours d'un nom de trait n'est pas perdue).
3. Valeur absolue plutôt que bascule : un interrupteur envoie `show_reactions: on`, jamais « inverser ».
4. Le fetch global d'`AuthGate` sérialise déjà les écritures d'un projet : l'ordre inter-objets est garanti ; `Outbox` ajoute l'ordre et la fusion par objet.
5. Refus : correctif retiré, `toast` traduit (code stable), annonce `role="alert"` (`data-testid="ws-alert"`), relecture ; la saisie d'un post-it, d'une question ou d'un point ouvert est rendue au champ.
6. Réduction des animations : l'« enregistrement en cours » n'est qu'un contour pointillé (aucune animation) ; l'arrivée d'un post-it (`wb-stick`) est limitée à 0,22 s et coupée si `prefers-reduced-motion: reduce`.

Limites connues : conflit `If-Match` (409 `conflict`) sur une écriture de séance : l'écran revient en arrière et le dialogue global de collab (`Banners.tsx`) propose de relire ; pas de rejeu silencieux (les écritures d'atelier ne sont pas dans `REPLAYABLE`, `À CONFIRMER` avec devback). Les écritures de glossaire en grand (promotion, désaccords, fiches de règle) gardent le chemin non optimiste (une écriture, une relecture) : ils ne sont pas encore instantanés.

Comment ajouter un geste optimiste : (1) écrire le correctif pur dans `boardPatches.ts` ou `viewPatches.ts` (+ test dans `tests/workshop_optimistic.test.mjs`) ; (2) tableau : `write('note:'+id, patch, () => wapi…, last)` ; séance ou listes : `act(() => wapi…, ok, { patch, key })` ; (3) pour un objet créé : `reconcile` et `bindId` ; (4) ajouter `aria-busy` via `useBusy()` ou la prop `saving` ; (5) étendre `tools/recette/l62_reactivite.mjs`.

## Écritures lourdes et reprise de la main (L63) {#l63-ecritures}

- **Même mécanique que L62, étendue.** `act(fn, ok, { patch, key, last, reconcile })` (`Workshop.tsx`) applique un correctif sur la vue (`viewPatches.ts`), envoie dans la file de l'objet (`key`), et sur succès remplace le correctif provisoire par la réponse du serveur (`reconcile`, identifiant définitif via `bindId`). Les écrans à lecture propre (matrice des sources) utilisent `useOverlay` + `useBoardWrites` (désormais générique). Un objet créé garde son identifiant provisoire pour le rendu (`stableId`) : pas de remontage, la saisie reste.
- **Désaccords** : `applyDisagreement` (fusion, distinction, point ouvert, signalement tranché) puis `reconcileDisagreement` avec la réponse.
- **Participants** : liste complète renvoyée ; un nouveau venu part avec l'identifiant vide, son identifiant définitif est lié à la réponse.
- **Projection stricte** : `session.strict_scope` (défaut vrai), `view.orphans`, `POST …/sessions/{sid}/attach-orphans` (`wapi.attachOrphans`), `vp.attachOrphans`. Événement `items.attached`.
- **Prendre la main** (`take` dans `Workshop.tsx`) : confirmation si la main est active chez un autre, projet relu avant la reprise forcée (`If-Match`), un second essai sur conflit ; `scribe.taken_over` annoncé par `role="status"` et, pour l'ancien scribe, `role="alert"`. Codes `force_too_soon`, `precondition_required`, `conflict` ; refus sans code (403, 409, 422, 429) : message générique `ws.err.status.<n>`.
- **Piège** : un nouveau participant dont l'ajout est refusé alors qu'une écriture suivante est déjà en file est renvoyé par cette écriture (cas limite connu).

## Portée d'une règle (L64c) {#portee-regle}

Rôle : dire où une règle de la fiche pourra s'exécuter une fois transposée (SRC-06). Fichiers : `workshop/model.py` (`RuleScope`, `extra="forbid"`), `workshop/rulecard.py` (`suggest_scope` lit les clauses et les sources, `scope_view` ajoute raisons traduites et lieu d'exécution, `scope_status` alimente `completeness.scope`), `workshop/service.py` (`_scope`, mise à jour partielle par axe), `workshop/exports_content.py` (`_scope_blocks`, `scope_text`), écran `screens/workshop/RuleCards.tsx` (`ScopeSection`) et `logic.ts` (`scopeIn`, `scopeShown`).

```mermaid
flowchart LR
  F[Fiche : clauses et sources] --> S[suggest_scope]
  H[Choix humain : scope.nature, scope.context] --> V[scope_view]
  S --> V
  V --> E[Écran : suggestion, raisons, exécution conseillée]
  V --> J[RuleCard JSON]
  H --> W[Word / PDF, instantanés, .krk]
```

La suggestion n'est jamais stockée : elle change avec la fiche. L'écran envoie `scope` dans le diff de la fiche ; le correctif optimiste (`vp.setRuleFields`) l'applique aussitôt et la suggestion revient du contrôle `rules/validate` (500 ms). Pièges : la portée n'entre pas dans `REQUIRED` (D-L64-02, sinon les fiches complètes redeviendraient des brouillons) ; la fiche Word / PDF doit tenir sur une page (test `test_rule_sheet_docx_and_pdf_open_with_the_sheet_structure`), d'où un seul tableau de deux lignes, les raisons restant dans le JSON ; sur téléphone (≤ 700 px) le poste du BA n'existe pas, la recette vérifie la lecture à 744 px. Pour ajouter une raison : un code dans `suggest_scope`, son texte fr/en dans `messages.SCOPE_REASONS`, un cas dans `tests/test_l64_rule_scope.py`.

## Décisions {#decisions}

- D-L55-01 : un seul scribe, atelier neutre vis-à-vis de la cible, assistant facultatif.
- D-L56-01 : atelier dans `Project`, bail du scribe par compte et par onglet, promotion par `apply_ops` avec `add_enum_value`, Server-Sent Events avec repli en sondage, file de contributions derrière le partage, accès sans compte en attente.
- D-L57-01 : votes anonymes sur l'écran projeté (totaux), prénoms visibles pour le BA ; propositions en attente projetées, marquées « en attente » ; libellés « métier (technique) ».
- D-L57-02 : Krakie deviendra une participante de l'atelier, collègue virtuelle (L58). L57 garde le terrain libre : auteur générique des propositions (`isKrakie`, `authorName` de `logic.ts`, `Avatar` et `ParticipantsStrip` de `common.tsx`), champs facultatifs `Participant.kind` et `Contribution.agent` côté front, aucun comportement codé.
- D-L57-04 : les totaux de réactions ne vont qu'au scribe, sauf si le BA active l'option de séance `show_reactions` (éteinte par défaut, interrupteur « Réactions pour tous ») ; les +1 restent publics.
- D-L58-01, D-L58-03, D-L58-04 : mur à post-it (humains au mur, Krakie au bac), nom Data Therapy, déroulé en six phases, fiche de règle.
- D-L58-05 à D-L58-10 : priorisation en phase 1 ; fiche de règle générique ; astuces de l'animateur (seuils) ; IA au bac ; compte rendu déduit des données et panneaux retirés ; liens nommés.
- D-L59K-01 (validée) : format `.krk` ; D-L59-01 (provisoire) : activation de l'IA par un éditeur, tracée.
- D-L64-02 (à confirmer) : portée d'une règle sur la fiche, deux axes, suggestion calculée, hors complétude, connecteur inchangé.

## Pièges et limites {#pieges}

- Le bus d'événements est en mémoire : une seule instance ; un redémarrage donne `reset` à tous les écrans.
- Les modifications faites hors de l'atelier (éditeur, `/ops`) ne publient pas `coverage.changed`.
- Le bail du scribe est relu à chaque écriture depuis le disque : correct sur une instance, pas fait pour plusieurs.
- Supprimer une séance garde les éléments qu'elle a produits (leur origine garde l'identifiant).
- Les votes visant un terme supprimé restent dans la file, sans effet.
- Les textes (termes, définitions, prénoms, rôles) sont renvoyés tels quels et peuvent contenir `<`, `"` ou des balises. L57 : rendu en texte seulement, jamais `dangerouslySetInnerHTML`, une recette avec un terme `<img onerror>`. L59 : échappement dans le document Word et dans tout rendu HTML.
- Krakie sans IA n'appelle aucun modèle ; avec IA (L58), le réglage est par projet (`settings.ai_enabled`, côté serveur) et l'appel est borné (100 par jour et par projet).
- Le rythme des astuces de l'animateur et le plafond quotidien de l'IA sont en mémoire : justes sur une instance, remis à zéro au redémarrage, absents du `.krk` (`journal/L58/defauts.md`).
- Exports : le PDF n'a pas d'idéogrammes ni d'emoji (police Vera) et le logo SVG est rastérisé ; limites listées dans `docs/guide/limites.md`.
- Un test d'attaque par lot de revue (`test_l59_secu_*.py`) garde les correctifs SEC-L59 ; ne pas retirer ces tests en refondant l'atelier.

## Comment ajouter… {#comment-ajouter}

- **un champ à un élément** : le modèle dans `backend/ontoforge/workshop/model.py` (avec une valeur par défaut, pour la rétrocompatibilité), sa longueur dans `TEXT` et son contrôle dans la fonction `_apply_…` de `backend/ontoforge/workshop/service.py`, un test.
- **un type d'événement** : l'ajouter à `TYPES` de `backend/ontoforge/workshop/events.py`, le publier dans `backend/ontoforge/api/workshop.py` après l'écriture réussie, avec des données métier seulement, et le décrire au §21 de `docs/CONTRACTS.md`.
- **un message d'erreur** : une entrée fr / en dans `backend/ontoforge/workshop/messages.py::MESSAGES` (mêmes paramètres ; le test de parité le vérifie).
- **un genre de promotion** : une branche dans `promote`, et si besoin une opération validée dans `backend/ontoforge/editing/ops.py` (jamais d'écriture directe de l'ontologie).
- **un appel d'API d'atelier côté front** : une fonction dans `frontend/src/screens/workshop/wapi.ts` sur `call()` (jamais `fetch` direct), le type de la réponse, et pour un nouveau code d'erreur son entrée dans `ERROR_CODES` de `logic.ts` et la clé `ws.err.<code>` en fr et en en (le test `workshop_logic.test.mjs` compare avec `messages.py`).
