# L58 : échanges

## 06/12, devback → mobile (2b) et devfront : identifiants de phase
- **Quoi** : le serveur (branche `lot/L58-serveur`) passe au déroulé Data Therapy : `framing, discovery, draft_modeling, source_mapping, rules_capture, wrap_up` (CONTRACTS §22). Les anciennes phases sont migrées au chargement et encore acceptées en entrée, mais les réponses ne portent plus que les nouveaux identifiants. `frontend/src/screens/workshop/logic.ts` (type `Phase`, `PHASES`) et les libellés i18n gardent les huit phases L57 : le stepper du poste du BA sera faux tant que 2b n'a pas repris ces identifiants (lire `GET …/workshop` → `phases` plutôt qu'une liste en dur).
- **Réponse** : en attente.

## 06/12, devback → Jerem : rattachement des anciennes phases (À CONFIRMER)
- **Quoi** : `glossary`, `use_cases` → 1 Discovery ; `entities` → 2 Draft modeling ; `examples`, `rules` → 4 Business Rules Capture ; `prioritization` → Restitution. Seul `prioritization` est un choix discutable (aurait pu aller en phase 1, où vivent les questions).
- **Réponse** : en attente.

## 06/12, devback → secu : nouvelles écritures du niveau `contribute`
- **Quoi** : un lecteur du partage écrit maintenant aussi dans `workshop-board.json` (post-it et gommettes), avec débit limité et auteur posé par le serveur. Le réglage `ai_enabled` est une écriture d'éditeur tenant la main (pas réservé au propriétaire) : à valider.
- **Réponse** : en attente.

## 06/12, devback → mobile (2b) : fiche de règle Data Therapy et objets du framework
- **Quoi** : le serveur livre la fiche de règle générique (Rule Capture Sheet), son export RuleCard JSON, le brouillon SHACL / SPARQL « à relire », la matrice des sources (Data Gap), le test « passeport ou tampon », les rôles des participants (alerte au-delà de 6) et les désaccords à trois issues. Contrat exact des champs : `journal/L58/rulecard-contrat.md` ; détail : CONTRACTS §22.1. Les listes (opérateurs, sévérités, niveaux de classification, rôles, questions d'or) sont à lire dans `GET …/workshop` (`rule_sheet`, `framework`), pas à coder en dur. Le brouillon ne s'applique jamais depuis l'atelier : copier ou télécharger seulement.
- **Réponse** : en attente.

## 06/12, devback → Jerem : choix de la fiche de règle (À CONFIRMER)
- **Quoi** : (1) l'énoncé « pour un nouveau venu » reprend le champ `text` des règles L56/L57 (seul champ obligatoire) ; (2) l'ALORS distingue `becomes` (inférence, brouillon `CONSTRUCT` / `sh:SPARQLRule`) des contrôles `must_*` (brouillon `sh:SPARQLConstraint`) ; (3) niveaux de classification par défaut : public, interne, confidentiel, restreint ; (4) « Data Gap » quand la source de la condition manque ou que la ligne de matrice liée n'a ni système ni identifiant pivot ; (5) « tout est critique » à partir de 3 fiches notées, toutes critiques.
- **Réponse** : en attente.

## 06/12, devback → secu : nouvelles routes de l'atelier
- **Quoi** : `POST …/rules/validate` est classée lecture (aucune écriture, mêmes contrôles d'entrée que l'écriture) ; exports RuleCard et brouillons en lecture (sans compte : `created_by` retiré de la RuleCard ; les prénoms saisis sur la fiche y figurent) ; la proposition de règle passe par la file de contributions (niveau `contribute`, mêmes débits). Le brouillon SHACL / SPARQL n'est que du texte : valeurs échappées, noms ramenés à `[A-Za-z0-9]`, IRI du modèle reprises seulement si elles passent un filtre de caractères.
- **Réponse** : en attente.
