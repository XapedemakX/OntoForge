# L56 : rapport du pilote (devback)

Lot : atelier métier, modèle et API (`lots/L56.md`, y compris l'« Ajout du 28/11 : interactif et vivant »). Branche `lot/L56-atelier-api`, rien n'a été poussé.

## Ce qui est fait
1. **Modèle** (`backend/ontoforge/workshop/model.py`, `Project.workshop`) : séances (titre, objectif, périmètre, hors périmètre, date, phase parmi 8, minuteur par phase, participants par prénom et rôle, élément en discussion), glossaire (terme, définition, synonymes, exemple, « pas à confondre avec », statut entendu → défini → validé, origine, lien vers l'élément promu), questions de compétence (réponse d'exemple, priorité, cas d'usage, couverture calculée), points ouverts (propriétaire, statut, résolution), règles en texte libre (catégorie facultative).
2. **Promotion** (`workshop/service.py::promote`) en classe, attribut, relation, valeur d'énumération ou lien vers un élément existant, uniquement par `editing/ops.py::apply_ops` ; `dcterms:source` (séance, phase, terme, référence stable), `skos:definition`, `vs:term_status`. Une seule opération ajoutée, `add_enum_value`.
3. **Couverture** (`workshop/service.py::coverage`) : `assistant/docdraft.py::coverage` (L25) réutilisée telle quelle, plus les termes à promouvoir (`glossary_hints`) et les termes promus qui ne servent aucune question (`unused_terms`).
4. **API** (`api/workshop.py`) : CRUD des séances, du glossaire, des questions, des points ouverts et des règles, promotion, couverture, vue projetée. Droits du partage L40, plus un scribe unique (409 `scribe_required` / `scribe_busy` / `scribe_lost`, message clair) ; lecture libre pour tout membre.
5. **Ajout du 28/11** : flux d'événements de séance (SSE, `workshop/events.py`) avec reprise par `Last-Event-ID`, repli en sondage court, limites ; minuteur côté serveur diffusé (`phase.changed`, `timer.changed`, `tick.server_time`) ; file de contributions des participants (`workshop/inbox.py` : propositions, votes +1, réactions ; acceptées ou rejetées par le scribe ; jamais dans le modèle).
6. **Contrat** : `docs/CONTRACTS.md` §21, décision D-L56-01 dans `journal/decisions.md`, messages fr / en (`workshop/messages.py`).
7. **Tests** : `backend/tests/test_l56_workshop.py` (37 tests) : modèle, rétrocompatibilité, entrées hostiles, scribe, droits, 409, promotion (OWL 2 DL, `dcterms:source`), annuler puis repromouvoir, couverture comparée à L25, vue projetée sans IRI, flux SSE et sondage, limite de flux, perte d'accès, file de contributions, parité i18n, **parcours de bout en bout sur automaint** (20 termes, 8 questions, 10 promotions, couverture 3 / 3 des indispensables, 3 points ouverts, OWL 2 DL avant et après aller-retour Turtle, `dcterms:source` sur 100 % des éléments promus, analyse Curiosity et Neo4j sans erreur).
8. **Doc** : chapitre `docs/dev/19-atelier-metier.md` et `.en.md`, sommaires du manuel, `docs/guide/CHANGELOG.md` et `.en.md`, `lots/L56.md` (ajout du 28/11), `journal/L56/echanges.md` (demandes de relecture à `secu` et `devfront`).

Autocontrôle : suite backend complète verte (1798 tests ; 1808 après le correctif it1, voir `fix-it1.md`), test de bout en bout vert, tests du manuel verts. Aucune dépendance ajoutée ni mise à jour (D-L21-02). Secrets de test assemblés à l'exécution. Pas de nom de client.

## Choix de modèle et d'API, et leurs raisons
- **Atelier dans `Project`, facultatif** : le contrat demande « dans le projet » ; un ancien `project.json` se charge à l'identique (testé, lecture sans réécriture). Le `PUT` du projet garde l'atelier existant : un front d'avant L56 ne peut pas l'effacer.
- **Glossaire, questions, points ouverts et règles au niveau du projet**, avec l'origine sur chaque élément : un atelier réel se tient en plusieurs séances (2 × 2 h à distance).
- **Bail du scribe dans un fichier annexe, par compte et par onglet** (jeton `X-Workshop-Seat`, condensat seul sur disque) : le partage ne distingue pas deux onglets du même compte, ni les personnes en mode local. Inactif 15 min, il se reprend ; le propriétaire peut forcer.
- **`add_enum_value`** : aucune opération existante ne pose une valeur d'énumération (et `add_individual` est prévu en L60). Elle suit la forme de L48 (`DataOneOf` sur une propriété de données à portée `xsd:*`). La source d'une valeur va sur la propriété porteuse, parce qu'un littéral ne s'annote pas.
- **Annuler une promotion** ne réécrit pas l'atelier : `promotion_state` est calculé (`active` / `undone`). Ainsi les saisies faites après la promotion ne sont pas perdues.
- **Mises à jour partielles en PUT** : le client réseau du front et la table CORS ne connaissent pas PATCH.
- **Contrôles faits à la main plutôt que par pydantic** : codes stables et messages traduits (`bad_chars`, `too_long`, `unknown_field`…).
- **SSE plutôt que WebSocket** : aucune dépendance, passe par les mandataires HTTP, reconnexion native ; flux de 240 s, sous les 300 s de délai de requête de Cloud Run. Bus en mémoire : une seule instance, comme pour la présence et les verrous.
- **Niveau `contribute`** : un lecteur écrit dans la file (fichier annexe) sans jamais modifier `project.json` ; le test « aucune route de lecture ne modifie le dossier » reste vrai.
- **Accès sans compte non activé** : il faudrait ouvrir une porte sans authentification dans les deux gardes. Il est conçu (§21, `echanges.md`) et attend `secu`. D'ici là, les experts participent avec un compte lecteur depuis leur navigateur de bureau.

## Ce que L57 doit savoir pour les écrans
- Charger `GET …/workshop` (tout, avec `scribe`, `last_event_id`, `votes`, `phases`, `limits`) ; vue projetée : `GET …/workshop/sessions/{sid}/projection` (aucune IRI ; le test le vérifie).
- Poste du BA : `POST …/workshop/scribe` → garder `seat` **par onglet** (sessionStorage, pas localStorage), l'envoyer en `X-Workshop-Seat` sur chaque écriture, avec `If-Match` comme d'habitude. Traiter 409 `scribe_busy` (afficher `scribe`, proposer « Reprendre la main » au propriétaire), `scribe_lost` (recharger), `scribe_required`. Renouveler le bail par `POST /scribe` avec le jeton (battement de quelques minutes) si le scribe ne saisit rien.
- Direct : `new EventSource(…/workshop/events)` ; partir de `last_event_id` (passer `?after=` à la première connexion, car EventSource n'envoie `Last-Event-ID` qu'en reconnexion) ; `reset` = tout recharger ; `bye` = reconnexion normale ; 429 `too_many_streams` ou échec d'EventSource → `GET …/events?poll=1&after=` toutes les `poll_ms` (2 s). Les données des événements sont brèves : recharger l'élément ou la projection au besoin.
- Minuteur : `timer.phases[phase]` (`planned_min`, `elapsed_s`, `remaining_s`), `running`, `started_at`, `server_time` ; décompte côté client corrigé par l'écart avec `server_time` (aussi dans chaque `tick`).
- Actions : `PUT /sessions/{sid}` avec `phase`, `timer: start|pause|reset`, `focus: {kind, id}`, `phase_minutes`.
- Promotion : `POST …/glossary/{id}/promote {kind, name?, parent?, domain?, range?, property?, iri?}` ; réponse `{term, iri, warnings, can_undo}`. `promotion_state: undone` → reproposer la promotion.
- Participants (comptes lecteurs) : `POST …/workshop/inbox` (proposition, vote, réaction), `DELETE …/inbox/{id}` pour retirer ; le scribe voit `GET …/inbox` (`pending`, `tallies`) et décide par `…/accept` (corrections possibles) ou `…/reject {reason}`.
- Textes rendus tels quels : toujours échapper (un test garde un terme `<script>` intact).

## Limites
- Couverture lexicale (règle L25) : un mot commun peut suffire à déclarer une question couverte.
- Les modifications faites hors de l'atelier (éditeur, `/ops`) ne publient pas `coverage.changed`.
- Bus d'événements en mémoire, une instance ; le passage sans retard à travers le frontal de Cloud Run est `À CONFIRMER` par une recette sur la démo.
- Synonymes non exportés en `skos:altLabel` (hors de la liste `practices.WRITABLE`) ; les règles ne sont pas traduites en SHACL (prévu).
- Accès participant sans compte : **lot à venir**, hors L56. `secu` l'a validé sur conception sous dix conditions (CONTRACTS §21) ; il reste la question Q2 à Jerem et une relecture `secu` sur le code.
- `X-Workshop-Seat` absent de `hardening.CORS_HEADERS` : comme `If-Match`, les écritures d'un autre domaine ne sont pas prises en charge.
- Fichiers modifiés hors du périmètre strict du lot, pour le câblage : `core/project.py`, `api/projects.py` (`put_project`), `api/__init__.py`, `collab/routes.py`, `editing/ops.py`, `tests/test_collab.py` (paramètres `sid` et `item_id`), `tests/test_dev_docs.py` (19 chapitres). À valider par le lead.

## Relectures attendues
`w3c` (promotion vers OWL, `dcterms:source`, `add_enum_value`), `query` (couverture), `secu` (entrées, scribe, file de contributions, flux, accès sans compte : voir `echanges.md`), `devfront` (contrat pour L57), puis documentaliste et humaniseur.

## Correctif it1 (29/11)
Détail point par point : `fix-it1.md`. En bref :
- promotion : langues justes (terme, définition et synonymes en `@fr`, `lang` réservé à un `label` fourni) ;
- synonymes en `skos:altLabel` et définition d'une valeur de liste en `skos:scopeNote` ;
- avertissement quand `add_enum_value` ferme une portée ouverte, refus si un fait existant contredit la liste ;
- mots vides normalisés et niveau de couverture `full`, `partial`, `none` ;
- sécurité : plafond de 4 flux par compte, plafond de la file pour tout type d'entrée et purge des votes d'un élément supprimé, échec fermé du flux sans contexte, purge des événements à la suppression d'un projet, retrait sans renouvellement du bail ;
- doc : `--concurrency` 120 au moins sur Cloud Run (À VÉRIFIER).

Pour L57, en plus de ce qui précède : afficher `warnings` après une promotion (fermeture d'une liste) ; afficher `level` (`partial` en orange) plutôt que le seul `covered` ; suivre les règles de `review-devfront-it1.md` (siège en `sessionStorage`, chargement avec `X-OntoForge-Load`, `addEventListener` par type, repli en sondage sur `CLOSED`, traduction par `code`) ; ne jamais rendre un texte d'atelier en HTML.

## Finitions (it2)
- Le terme reste en `skos:altLabel` @fr quand le libellé français diffère.
- Un `label` donné pour un `link` produit un avertissement.
- `GENERIC` est normalisé avec `nkey`.
- Un terme qui nomme déjà un élément du modèle donne l'indice `suggest: {kind: "link", iri}` et compte pour la couverture. L57 peut proposer « Relier » à la place de « Promouvoir ».
- 1810 tests verts.
