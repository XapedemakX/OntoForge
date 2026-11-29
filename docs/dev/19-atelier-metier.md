# 19. Atelier métier : modèle, scribe unique, promotion, flux en direct {#atelier-metier}

Backend de l'atelier métier guidé (lot L56). Le chapitre explique où sont rangés les séances, le glossaire, les questions de compétence, les points ouverts et les règles ; comment un seul scribe écrit pendant que tout le monde lit ; comment un terme devient un élément OWL sans écrire d'OWL hors du moteur d'opérations ; comment les écrans restent à jour en direct ; comment les participants proposent et votent sans toucher au modèle. Les écrans (L57) sont décrits dans la section « Écrans ».

Sources lues : `backend/ontoforge/workshop/model.py`, `backend/ontoforge/workshop/service.py`, `backend/ontoforge/workshop/events.py`, `backend/ontoforge/workshop/inbox.py`, `backend/ontoforge/workshop/messages.py`, `backend/ontoforge/api/workshop.py`, `backend/ontoforge/editing/ops.py`, `backend/ontoforge/collab/routes.py`, `backend/ontoforge/api/projects.py`, `backend/tests/test_l56_workshop.py`, `docs/CONTRACTS.md` §21.

## Rôle {#role}

Un business analyst mène un atelier en huit phases (exploration `docs/explorations/atelier-metier.md`). Pendant la séance, il manipule des termes, des questions et des phrases ; OntoForge garde l'origine de chaque élément et ne crée d'OWL qu'à la demande explicite (« promouvoir »). La sortie est un projet OntoForge ordinaire : l'architecte enchaîne conformité, analyse et génération comme d'habitude.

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

`backend/ontoforge/workshop/service.py::claim` délivre un jeton aléatoire (`secrets.token_urlsafe`) ; seul son condensat est écrit. Chaque écriture d'atelier passe par `backend/ontoforge/workshop/service.py::require_scribe` : même compte et même jeton, sinon 409. Le jeton par onglet distingue deux personnes sur le même compte, et le mode local, où tout le monde est « local ». Le bail se renouvelle à chaque écriture ; inactif depuis `ONTOFORGE_WORKSHOP_SCRIBE_IDLE_S` secondes (900), un autre éditeur peut le prendre ; actif, seul le propriétaire le reprend (`force: true`). Ce contrôle s'ajoute à ceux du partage : le lecteur reçoit 403, et `If-Match` reste exigé sur un projet partagé (428 sinon).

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

**Derrière Cloud Run.** Les réponses en flux sont prises en charge, et Cloud Run annonce les Server-Sent Events consommés par EventSource. Le délai de requête vaut 300 s par défaut (jusqu'à 3 600 s) ; le service de démonstration le règle à 300 s (`deploy/cloudrun/README.md`), d'où la durée de flux de 240 s suivie d'une reconnexion. Une reconnexion n'arrive pas forcément sur la même instance : le bus étant en mémoire, il faut une seule instance (`--max-instances 1`, déjà exigé pour la présence et les verrous). Un flux ouvert compte comme une requête active : il occupe une place de concurrence et garde l'instance allumée pendant la séance. Avec 60 flux sur les 80 requêtes simultanées par défaut d'une instance, il faut régler `--concurrency` à 120 au moins (`À VÉRIFIER` sur la démo ; les scripts et `deploy/cloudrun/env.yaml` ne sont pas modifiés par L56), ou abaisser `ONTOFORGE_WORKSHOP_STREAMS_TOTAL`. Contre une mise en mémoire tampon par un mandataire, la réponse porte `X-Accel-Buffering: no` et `Cache-Control: no-store`, et aucune compression ne s'applique aux routes `/api` (`GZipMiddleware` n'enveloppe que les fichiers statiques). `À CONFIRMER` par une recette sur la démo en ligne : le passage des événements sans retard à travers le frontal de Google.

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
- panneaux par phase dans `BaDesk.tsx` : `FramingPanel` (objectif, périmètre, hors périmètre), `ExamplesPanel` (exemple et contre-exemple par terme), onglet Règles ouvert en phase 6 avec « porte sur », `PriorityPanel` (tri indispensables puis votes, liste des indispensables) ;
- reprise : `useResilientLoad` (`live.ts`) réessaie le premier chargement après 2 s, 5 s puis toutes les 10 s, avec « Réessayer » (`LoadState`), et signale un rechargement en échec après un succès (bandeau « données peut-être périmées ») ; la pastille du direct passe à « Connexion… » pendant une coupure réseau (`readyState === CONNECTING`) ; un sondage terminé après le démontage n'appelle plus rien ;
- bandeau de la vue projetée : `pushTicker` (regroupe les votes, pas de doublon, trois lignes, aucune ligne coupée) ; contrôles dans l'en-tête, masqués en plein écran sauf au survol ;
- D-L57-04 : `Session.show_reactions` ; `visible_votes` et `reactions_public` (`service.py`) retirent les réactions pour un non-scribe tant que l'option est éteinte ; à l'écran, les compteurs de réactions du participant et de la projection n'apparaissent que si `reactions` est présent ;
- `useNow` seulement dans `Timer` (le reste de l'écran ne se redessine plus chaque seconde) ; écart d'horloge posé dès le chargement.

Le shell masque, sur l'écran `atelier` : le choix de cible (atelier neutre, D-L55-01), le bandeau « a modifié le projet » (le direct met à jour), la proposition de visite guidée et l'aquarium de l'assistant global (le poste du BA a son propre panneau Krakie).

## Décisions {#decisions}

- D-L55-01 : un seul scribe, atelier neutre vis-à-vis de la cible, assistant facultatif.
- D-L56-01 : atelier dans `Project`, bail du scribe par compte et par onglet, promotion par `apply_ops` avec `add_enum_value`, Server-Sent Events avec repli en sondage, file de contributions derrière le partage, accès sans compte en attente.
- D-L57-01 : votes anonymes sur l'écran projeté (totaux), prénoms visibles pour le BA ; propositions en attente projetées, marquées « en attente » ; libellés « métier (technique) ».
- D-L57-02 : Krakie deviendra une participante de l'atelier, collègue virtuelle (L58). L57 garde le terrain libre : auteur générique des propositions (`isKrakie`, `authorName` de `logic.ts`, `Avatar` et `ParticipantsStrip` de `common.tsx`), champs facultatifs `Participant.kind` et `Contribution.agent` côté front, aucun comportement codé.
- D-L57-04 : les totaux de réactions ne vont qu'au scribe, sauf si le BA active l'option de séance `show_reactions` (éteinte par défaut, interrupteur « Réactions pour tous ») ; les +1 restent publics.

## Pièges et limites {#pieges}

- Le bus d'événements est en mémoire : une seule instance ; un redémarrage donne `reset` à tous les écrans.
- Les modifications faites hors de l'atelier (éditeur, `/ops`) ne publient pas `coverage.changed`.
- Le bail du scribe est relu à chaque écriture depuis le disque : correct sur une instance, pas fait pour plusieurs.
- Supprimer une séance garde les éléments qu'elle a produits (leur origine garde l'identifiant).
- Les votes visant un terme supprimé restent dans la file, sans effet.
- Les textes (termes, définitions, prénoms, rôles) sont renvoyés tels quels et peuvent contenir `<`, `"` ou des balises. L57 : rendu en texte seulement, jamais `dangerouslySetInnerHTML`, une recette avec un terme `<img onerror>`. L59 : échappement dans le document Word et dans tout rendu HTML.
- Krakie en atelier (L57) n'appelle aucun modèle : propositions déterministes du poste du BA, activées par un interrupteur gardé dans le navigateur (`of.ws.ai.<projet>`), pas encore un réglage du projet (L58).

## Comment ajouter… {#comment-ajouter}

- **un champ à un élément** : le modèle dans `backend/ontoforge/workshop/model.py` (avec une valeur par défaut, pour la rétrocompatibilité), sa longueur dans `TEXT` et son contrôle dans la fonction `_apply_…` de `backend/ontoforge/workshop/service.py`, un test.
- **un type d'événement** : l'ajouter à `TYPES` de `backend/ontoforge/workshop/events.py`, le publier dans `backend/ontoforge/api/workshop.py` après l'écriture réussie, avec des données métier seulement, et le décrire au §21 de `docs/CONTRACTS.md`.
- **un message d'erreur** : une entrée fr / en dans `backend/ontoforge/workshop/messages.py::MESSAGES` (mêmes paramètres ; le test de parité le vérifie).
- **un genre de promotion** : une branche dans `promote`, et si besoin une opération validée dans `backend/ontoforge/editing/ops.py` (jamais d'écriture directe de l'ontologie).
- **un appel d'API d'atelier côté front** : une fonction dans `frontend/src/screens/workshop/wapi.ts` sur `call()` (jamais `fetch` direct), le type de la réponse, et pour un nouveau code d'erreur son entrée dans `ERROR_CODES` de `logic.ts` et la clé `ws.err.<code>` en fr et en en (le test `workshop_logic.test.mjs` compare avec `messages.py`).
