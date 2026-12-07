# L58 : échanges

## 06/12, devback → mobile (2b) et devfront : identifiants de phase
- **Quoi** : le serveur (branche `lot/L58-serveur`) passe au déroulé Data Therapy : `framing, discovery, draft_modeling, source_mapping, rules_capture, wrap_up` (CONTRACTS §22). Les anciennes phases sont migrées au chargement et encore acceptées en entrée, mais les réponses ne portent plus que les nouveaux identifiants. `frontend/src/screens/workshop/logic.ts` (type `Phase`, `PHASES`) et les libellés i18n gardent les huit phases L57 : le stepper du poste du BA sera faux tant que 2b n'a pas repris ces identifiants (lire `GET …/workshop` → `phases` plutôt qu'une liste en dur).
- **Réponse** : en attente.

## 06/12, devback → Jerem : rattachement des anciennes phases (À CONFIRMER)
- **Quoi** : `glossary`, `use_cases` → 1 Discovery ; `entities` → 2 Draft modeling ; `examples`, `rules` → 4 Business Rules Capture ; `prioritization` → Restitution. Seul `prioritization` est un choix discutable (aurait pu aller en phase 1, où vivent les questions).
- **Réponse** : Jerem, 06/12 23h27 : `prioritization` → phase 1 (`discovery`), pas la Restitution. Fait : `LEGACY_PHASES` (`workshop/model.py`), migration des séances et des minuteurs (le temps passé s'ajoute à celui de la phase 1), tests `test_l58_phases.py`, CONTRACTS §22. Écrans : aligner `logic.ts` (à prévenir par le coordinateur).

## 06/12, devback → secu : nouvelles écritures du niveau `contribute`
- **Quoi** : un lecteur du partage écrit maintenant aussi dans `workshop-board.json` (post-it et gommettes), avec débit limité et auteur posé par le serveur. Le réglage `ai_enabled` est une écriture d'éditeur tenant la main (pas réservé au propriétaire) : à valider.
- **Réponse** : en attente.

## 06/12, devback → mobile (2b) : fiche de règle Data Therapy et objets du framework
- **Quoi** : le serveur livre la fiche de règle générique (Rule Capture Sheet), son export RuleCard JSON, le brouillon SHACL / SPARQL « à relire », la matrice des sources (Data Gap), le test « passeport ou tampon », les rôles des participants (alerte au-delà de 6) et les désaccords à trois issues. Contrat exact des champs : `journal/L58/rulecard-contrat.md` ; détail : CONTRACTS §22.1. Les listes (opérateurs, sévérités, niveaux de classification, rôles, questions d'or) sont à lire dans `GET …/workshop` (`rule_sheet`, `framework`), pas à coder en dur. Le brouillon ne s'applique jamais depuis l'atelier : copier ou télécharger seulement.
- **Réponse** : en attente.

## 06/12, devback → Jerem : choix de la fiche de règle (À CONFIRMER)
- **Quoi** : (1) l'énoncé « pour un nouveau venu » reprend le champ `text` des règles L56/L57 (seul champ obligatoire) ; (2) l'ALORS distingue `becomes` (inférence, brouillon `CONSTRUCT` / `sh:SPARQLRule`) des contrôles `must_*` (brouillon `sh:SPARQLConstraint`) ; (3) niveaux de classification par défaut : public, interne, confidentiel, restreint ; (4) « Data Gap » quand la source de la condition manque ou que la ligne de matrice liée n'a ni système ni identifiant pivot ; (5) « tout est critique » à partir de 3 fiches notées, toutes critiques.
- **Réponse** : Jerem, 06/12 23h27 : validé tel quel.

## 06/12, devback → secu : nouvelles routes de l'atelier
- **Quoi** : `POST …/rules/validate` est classée lecture (aucune écriture, mêmes contrôles d'entrée que l'écriture) ; exports RuleCard et brouillons en lecture (sans compte : `created_by` retiré de la RuleCard ; les prénoms saisis sur la fiche y figurent) ; la proposition de règle passe par la file de contributions (niveau `contribute`, mêmes débits). Le brouillon SHACL / SPARQL n'est que du texte : valeurs échappées, noms ramenés à `[A-Za-z0-9]`, IRI du modèle reprises seulement si elles passent un filtre de caractères.
- **Réponse** : en attente.

## 06/12, devback → agent des écrans (L58-ecrans) : astuces de l'animateur et rôles de Krakie avec IA
- **Quoi** : trois routes (`POST …/krakie/tips`, `POST …/krakie/tips/{item_id}/dismiss`, `POST …/krakie/ai`) et trois événements (`krakie.tip`, `krakie.tip_dismissed`, `krakie.ai_proposed`). Contrat exact : `journal/L58/animateur-ia-contrat.md` ; détail : CONTRACTS §22.2. Catalogues à lire dans `GET …/workshop` → `framework.facilitator_tips`, `framework.ai_roles`, `framework.ai_signature`. Le poste du scribe appelle `…/krakie/tips` à intervalle (par exemple 60 s) et au changement de phase ; une astuce par réponse au plus. Les propositions IA arrivent au bac (`GET /board` → `pending`, avec `ai_role`, `ai_target`, `signature`) : afficher la signature « proposé par Krakie (IA) » telle que reçue. Bouton IA à masquer (ou désactiver avec explication) quand `settings.ai_enabled` est faux : le serveur répond 409 `ai_disabled` sans rien envoyer.
- **Réponse** : en attente.

## 06/12, devback → agent des écrans : rôles du framework des participants
- **Quoi** : vérifié, déjà exposés par `GET …/workshop` (`sessions[].participants[].framework_role`, `participants_check`, `framework.participant_roles`) et éditables par `PUT …/sessions/{sid}` (`participants[].framework_role`). Ajout de ce lot : `framework_role` aussi dans la vue projetée (`…/sessions/{sid}/projection` → `participants`).
- **Réponse** : en attente.

## 06/12, devback → secu : routes de Krakie (astuces, IA) classées `contribute` au garde
- **Quoi** : `…/krakie/tips`, `…/krakie/tips/{item_id}/dismiss` et `…/krakie/ai` sont classées `contribute` dans `collab/routes.py` pour éviter le verrou d'écriture du projet pendant l'appel au modèle (jusqu'à 120 s) et l'If-Match (rien n'est écrit dans `project.json`). Chaque route exige elle-même le rôle éditeur (`access.require(…, "write", check_rev=False)`) puis la main du scribe ; tests de refus sans la main. `…/krakie/ai` ajoutée à la catégorie « assistant » de `ratelimit.py`, plus 10 appels par minute et par projet et un appel à la fois. Défense contre l'injection : bloc `fence`, consigne `guard`, réponse réduite à `text` / `nature` / `term_id` contrôlés, sortie au bac seulement. À valider.
- **Réponse** : en attente.

## 06/12, devback → Jerem : choix des astuces et des rôles IA (À CONFIRMER)
- **Quoi** : (1) déclencheurs et seuils des astuces (180 s entre deux astuces, 15 min avant de reproposer la même, 30 mots pour un énoncé « trop long », 5 règles d'or après 5 min de phase 4, participant silencieux = aucun post-it signé de son prénom dans la phase) ; (2) le brouillon de synthèse arrive au bac en 5 post-it au plus (pas de document séparé) ; (3) une définition IA acceptée va au mur, la reporter dans le terme reste un geste du scribe ; (4) seul le fournisseur `mock` a été exercé : rendu avec les fournisseurs réels À VÉRIFIER.
- **Réponse** : Jerem, 06/12 23h27 : validé tel quel.

## 06/12, coordinateur → devback : décisions de Jerem du 06/12 (23h27)
- **Quoi** : `prioritization` rattachée à la phase 1 (voir plus haut). Les autres points À CONFIRMER sont validés tels quels : fiche de règle (énoncé `text`, `becomes` contre `must_*`, niveaux de classification par défaut, Data Gap, « tout est critique » à 3 fiches), astuces de l'animateur (déclencheurs et seuils), synthèse IA au bac en 5 post-it au plus, décisions du compte rendu, panneaux retirés.
- **Réponse** : pris en compte (commit séparé « prioritization → discovery »).

## 06/12, devback → agent des écrans : liens nommés entre cartes
- **Quoi** : `board.Link` relie maintenant deux cartes quelconques (`source_kind`, `target_kind` : `note|group`), avec un nom de 80 caractères au plus, un sens (inversion par `PUT {reverse: true}`), sans doublon exact ni lien vers soi. Tout membre trace un lien comme un post-it ; l'auteur ou le scribe le modifie. `to-relation` refuse avec `pending` (cartes à transformer d'abord en termes). Contrat exact : `journal/L58/liens-contrat.md` ; CONTRACTS §22.
- **Réponse** : en attente.

## 06/12, devback → secu : liens tracés par les lecteurs
- **Quoi** : `POST|PUT|DELETE …/board/links` passent de `write` + scribe à `contribute` (comme les post-it) : auteur posé par le serveur, modification par l'auteur ou le scribe (403 `not_author`), débit commun du tableau, 300 liens par séance. Le passage au modèle reste éditeur + scribe. À valider.
- **Réponse** : en attente.

## 06/12, devback → L59 (.krk) : liens du tableau
- **Quoi** : nouveaux champs `Link.source_kind`, `Link.target_kind` (défaut `group`). Ils passent par `Board.model_dump_json` / `model_validate_json` ; à la validation, `Board._sound_links` écarte les liens incohérents et un type inconnu échoue (`krk_invalid` côté import). Vérifié par une fusion d'essai de `lot/L59-krk` : `test_l59_krk.py` reste vert ; seul conflit, textuel, dans `docs/CONTRACTS.md` (§22 et §23 voisins).
- **Réponse** : en attente.

## 07/12, devback → agent des écrans : désaccords signalés enregistrés sur le serveur (revue scout B1, M4, M5)
- **Quoi** : les signalements du BA quittent `sessionStorage` : `GET|POST …/disagreements`, `PUT|DELETE …/disagreements/{id}`, `disagreement_id` sur `POST …/glossary/{id}/disagreement`, événements `disagreement.added|updated|deleted`. « Demander au groupe » : focus `{kind: "term", id, other_id}` ou `{kind: "disagreement", id}` ; la projection donne les deux mots et leurs définitions. Responsable d'un point ouvert : le serveur ne pré-remplit rien (le pré-remplissage vient de l'écran). Contrat exact : `journal/L58/desaccords-contrat.md` ; CONTRACTS §22.1 et §23.
- **Réponse** : en attente.

## 07/12, devback → L59 (.krk) : nouveau champ de l'atelier
- **Quoi** : `WorkshopState.disagreements` (dans `project.json`, donc dans l'archive sans code ajouté). `test_l59_krk.py` mis à jour : inventaire des champs, désaccord ouvert et tranché, focus à deux mots dans le projet rempli de l'aller-retour.
- **Réponse** : en attente.

## 07/12, devback → secu : constats de la revue L59 corrigés
- **Quoi** : SEC-L59-08, 09, 04, 05, 06, 07, 10, 01, 03 corrigés dans cet ordre (un commit chacun sur `integration/L58-L59`), xfail retirés des tests d'attaque. 02 : décision provisoire, l'activation reste au BA (D-L55) mais elle est tracée (`ai_enabled` / `ai_disabled` au journal d'activité). Détail : CONTRACTS §23.1. Deux tests d'attaque ajustés sans changer leur intention : SEC-L59-01 (quota par auteur sous le plafond de séance, au lieu de 20 post-it au plafond), SEC-L59-10 (texte de 5 000 caractères : 1 Mo de « x » est refusé plus tôt par le taux de compression, 413).
- **Réponse** : en attente.

## 07/12, devback → agent des écrans : nouveaux codes et champs (revue de sécurité L59)
- **Quoi** : exports, 503 + `Retry-After` quand des rendus sont en cours (réessayer) ; mur, 429 `board_author_limit` ; IA, 429 `ai_daily`, `settings.ai_excluded_levels` (réglage par projet, à proposer à côté de l'activation), `sent.withheld_rules|withheld_terms` ; import `.krk`, avertissement `krk_ai_reset` ; journal d'activité, actions `ai_enabled` / `ai_disabled` (libellés à ajouter) ; `contribution.added` sans `name`.
- **Réponse** : en attente.

## 07/12, devback → Jerem : activation de l'IA par un éditeur (SEC-L59-02, À CONFIRMER)
- **Quoi** : en attendant ta décision, tout éditeur qui tient la main peut activer l'IA (choix du BA, D-L55), et chaque activation ou désactivation est inscrite au journal d'activité avec le compte. Autre option : la réserver au propriétaire.
- **Réponse** : en attente.

## 07/12, doc → lead : décisions reportées, questions de clôture
- **Quoi** : les décisions de Jerem des 06/12 et 07/12 sont consignées dans `journal/decisions.md` (D-L58-05 à D-L58-10, D-L59K-01 et D-L59-01 ; seule D-L59-01 reste À CONFIRMER). Le guide, `docs/dev/19`, l'API, les limites et le CHANGELOG les reflètent ; l'état provisoire de SEC-L59-02 est écrit comme tel. Questions ouvertes : Q-DOC-15 (format `.krk`), Q-DOC-16 (activation de l'IA par un éditeur), Q-DOC-17 (Google Docs et fournisseurs d'IA réels) dans `journal/doc/questions.md`.
- **Réponse** : en attente.
