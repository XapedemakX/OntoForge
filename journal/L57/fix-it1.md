# L57 : réponse à la relecture it1 (scout KO, devfront KO, secu OK)

Pilote : `mobile`. Branche `lot/L57-maquettes`. Le lot n'est pas élargi : tableau blanc et Krakie collègue restent pour L58.

## Bloquants scout

| # | Constat | Correction | Preuve |
|---|---|---|---|
| 1 | Aucune consigne par phase | Bandeau repliable « Consigne de la phase » sous le fil des phases : objectif et durée prévue, question à poser au groupe, ce qu'on doit avoir en sortant ; version courte sous le nom de la phase sur la vue projetée ; textes statiques fr/en (`ws.guide.<phase>.*`), sans LLM | test front « consignes par phase » (4 textes × 8 phases × 2 langues, version projetée de 70 caractères au plus) ; recette : consigne visible sur le poste du BA et sur la projection |
| 2 | L'écran ne change pas avec la phase | Cadrage : `FramingPanel`, où l'objectif, le périmètre et le hors périmètre se corrigent en séance. Exemples : `ExamplesPanel`, un exemple et un contre-exemple par terme (nouveau champ `counter_example`). Règles : onglet Règles ouvert en phase 6, chaque règle « porte sur » un terme ou une question (nouveau champ `about`). Priorités : `PriorityPanel`, questions triées (indispensables, puis votes) et liste des indispensables. Les autres phases sont inchangées. | backend `test_counter_example_and_rule_about` ; recette : périmètre enregistré, exemple et contre-exemple enregistrés, règle liée au terme, liste des indispensables ; captures `06-phase-exemples-clair`, `07-phase-priorites-clair` |
| 3 | Bandeau projeté illisible, contrôles minuscules | `pushTicker` : votes regroupés (« 3 nouveaux votes »), pas de doublon, « Dans le modèle : X » remplace « Nouveau terme : X », trois lignes au plus ; un événement qui ne tient pas passe à une ligne masquée au lieu d'être coupé ; texte en 1 rem. Les contrôles quittent le bandeau pour l'en-tête (16 px au moins), et sont masqués en plein écran sauf au survol | test front « bandeau projeté » ; recette : contrôles hors du bandeau ; captures `02-*` |
| 4 | « INDISP. » | « Indispensable » / « Must have » partout (poste, projection, restitution, participant) | test front : aucune valeur `ws.*` avec « INDISP » ou « indisp. » ; recette : aucun « INDISP. » sur le poste du BA |
| 5 | Captures du guide avec la chaîne d'attaque | Le texte hostile passe sur un projet à part (« Essai sécurité ») ; le projet des captures n'a que des données métier (« Facture » écartée « hors du périmètre de cet atelier »). Nouvelle capture `02-vue-projetee-attente-1920-clair` avec trois propositions en attente. Captures du guide fr/en régénérées | recette : contrôles hostiles toujours là (scribe, projection, titre) ; captures relues |

## Bloquant devfront

| Constat | Correction | Preuve |
|---|---|---|
| Pas de reprise si le premier chargement échoue | `useResilientLoad` (`live.ts`) : nouvel essai après 2 s, 5 s, puis toutes les 10 s, tant que l'écran est monté ; message et bouton « Réessayer » (`LoadState`). Le flux démarre au premier succès. Vaut pour le poste du BA, la vue participant et la vue projetée | test front `retryDelay` ; recette : première requête de projection coupée, puis message et « Réessayer », puis reprise seule |
| Rechargement en échec silencieux | Bandeau « données peut-être périmées » (`ws-stale`, `wsp-stale`, role=status), nouvel essai automatique, disparition au retour du serveur | recette : projection bloquée puis bandeau, débloquée puis bandeau retiré |
| (non-bloquant demandé) Badge vert pendant une coupure | `onerror` avec `CONNECTING` : la pastille passe à « Connexion… », puis à « En direct » à la réouverture | test front statique |

Non-bloquants devfront traités en passant :
- un sondage terminé après le démontage n'appelle plus rien ;
- l'écart d'horloge est posé dès le chargement du poste et du participant ;
- `useNow` est cantonné au `Timer` (le reste de l'écran ne se redessine plus chaque seconde) ;
- le `if` vide est retiré ;
- une route `#/projection` mal encodée ne casse plus l'application (`try/catch`).

Laissés pour plus tard :
- `act()` recharge encore après une écriture du scribe ;
- `prompt()` et `confirm()` natifs ;
- disposition dagre recalculée à chaque rechargement ;
- pluriels.

## secu (OK, constats à faire)

| Id | Correction | Test |
|---|---|---|
| SEC-L57-01 | `names` n'est joint à `GET …/workshop` et à `GET …/inbox` que si l'appelant tient la saisie (`holds_pen`, lecture du bail sans renouvellement). Le guide dit que seul le scribe voit les prénoms | `test_voter_names_only_for_the_scribe` |
| SEC-L57-02 | `krakie` et `agent` sont réservés dans `accounts.RESERVED` et refusés dans `ONTOFORGE_AUTH_USERS` | `test_krakie_login_reserved` |
| SEC-L57-03 | Le prénom « Krakie » (toute casse) est refusé pour un participant ou un contributeur (`bad_first_name`). Le nom affiché d'un vote au scribe est « prénom (compte) » : le compte appelant figure toujours | `test_krakie_first_name_reserved`, `test_vote_names_carry_the_calling_account` |
| SEC-L57-04 | Le libellé de repli de la carte est le nom local s'il est lisible, sinon « élément sans libellé » | `test_concept_map_never_shows_a_quasi_iri` |

## Non-bloquants scout

- Le jargon « questions de compétence » devient « Questions auxquelles le modèle doit répondre ». L'onglet s'appelle « Questions », avec le terme technique en infobulle, et le guide dit « (les questions de compétence de l'architecte) ».
- `promotion_refused` et `already_promoted` sont réécrits côté écran, sans OWL ni IRI ; un test le vérifie.
- Guide : `dcterms:source` passe dans un paragraphe « Pour l'architecte ». Le guide rappelle aussi de créer les comptes lecteurs avant le jour J.
- « Vous tenez la saisie » est un état, et « Rendre la main » un bouton séparé, avec confirmation.
- Participant : la pastille « Lecture seule » devient « Vous participez » sur l'écran atelier.
- Restitution : les sélecteurs Word / PDF / Google Docs et Gabarit / Logo sont désactivés, avec la mention « disponible en L59 ».
- « caract. » devient « caractéristique ». La couverture s'écrit en phrase longue sur le poste (« le modèle sait y répondre »).
- Non traités, hors lot ou à arbitrer :
  - colonnes de la maquette C (réponse d'exemple, périmètre POC) ;
  - cardinalités sur la carte ;
  - auteur et heure de la maquette A ;
  - « réactions pas d'accord » à confirmer avec Jerem.

## Vérifications

- Suite backend : 1 821 passés.
- `npm test` : 43 passés ; `tsc` et build OK.
- Recette `l57_atelier` : tout est OK, deux fois de suite. Une exécution lancée en même temps que la suite backend a dépassé un délai d'attente : charge de la machine, ça ne s'est pas reproduit seul.
- Recette `l40_partage` : verte. Ses captures, qui ne différaient que par des détails sans rapport, ont été restaurées.
- Captures régénérées : `journal/L57/screens/` et guide fr/en.

## Finitions (après scout it2, OK)

- **D-L57-04, réactions** : nouvelle option de séance `show_reactions`, éteinte par défaut, interrupteur « Réactions pour tous » à droite des phases.
  - Option éteinte : le serveur n'envoie les totaux de réactions qu'à l'onglet qui tient la saisie (`GET …/workshop`, `GET …/inbox`), et la projection n'a pas `focus.reactions`. Les +1 restent publics, et l'événement `votes.changed` ne porte que le total des +1.
  - Côté écran : le participant réagit sans voir de total (« seul le scribe voit les totaux »), et la projection n'affiche les réactions que si l'option est allumée.
  - Preuves : test `test_reaction_totals_scribe_only_unless_session_option` ; recette (pas de total chez le participant ni à l'écran, puis totaux visibles une fois l'option allumée).
- **Non-bloquants de scout it2** :
  - Phase 7 : sous le panneau des priorités, l'onglet ouvert est « Points ouverts » (on y nomme les responsables), et non plus « Questions », ce qui supprime le doublon.
  - Phase 5 : les champs Exemple et Contre-exemple deviennent des zones de deux lignes (Entrée valide, Maj+Entrée va à la ligne).
  - Projection : la consigne courte passe à 1 rem (18 px à 1440) et ne répète plus le nom de la phase.
  - Krakie : sans proposition, le panneau tient en une ligne (« rien à signaler pour le moment »).
  - « premier périmètre » devient « notre première version ».
- **Captures** : `08-phase-cadrage-clair`, `09-phase-regles-clair` ajoutées ; toutes les captures de `journal/L57/screens/` et du guide sont régénérées.
- **Vérifications** : suite backend 1 822 passés, `npm test` 43, build OK, recette `l57_atelier` verte. Contrat §21, guide fr/en, CHANGELOG fr/en et `docs/dev/19` fr/en sont à jour.
