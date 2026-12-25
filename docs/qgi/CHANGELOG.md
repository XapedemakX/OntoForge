# Journal des versions de QGI {#qgi-changelog}

Versions des paquets `@qgi/core` et `@qgi/ui` (noms À CONFIRMER, D-L72-01, D-L83-01) et des contrats (`contract_version`). Règle de version : [ARCHITECTURE.md](ARCHITECTURE.md#versions). Journal d'OntoForge : `docs/guide/CHANGELOG.md`.

## Paquets 0.2.1 (L101, déc. 2026) {#l101}

Sécurité (SEC-L101-01) : `queryForm` découpe la requête comme les analyseurs les plus permissifs, qui n'exigent pas de séparateur autour d'un mot clé. Échappement hors chaîne, chaîne non fermée et IRI ambiguë refusés (`invalid-query`). Contrats inchangés.

## @qgi/ui et qgi (L99, déc. 2026) {#l99}

Le composant est désormais l'écran Requêtes d'OntoForge lui-même (D-L99-04) : `frontend/src/screens/queries/embed.tsx` est embarqué, et `src/host/backend.ts` répond à ses appels dans la page. L'interface séparée de L83 et L84 disparaît, avec ses recettes. Nouveau paquet installable `qgi` : `mountQgi`, initialisation depuis une adresse SPARQL, Devinette, relais, commande `qgi init`. Variables de thème retirées : `--qgi-focus` et `--qgi-role-*`.

## @qgi/core et @qgi/ui (L97, déc. 2026) {#core-l97}

`complete.ts` : `vocabItems` ajoute `up` (ancêtres d'une classe), `dom` et `rng` (domaine et portée effectifs) ; `vocabContext(items, avant)` lit les classes déjà écrites, `contextFit` note chaque entrée et `suggest` accepte `context`. Sans `context`, l'ordre ne change pas. `<qgi-view>` : seuil gzip du bundle léger et du bundle découpé porté de 135 à 138 Kio (D-L97-02). `parse.ts` : une relation suivie d'une valeur repart de la classe qui la porte, plus jamais à rebours depuis une valeur déjà citée.

## @qgi/core et @qgi/ui (L96, déc. 2026) {#core-l96}

Parité avec la référence Python (D-L96-01 à 03). Constantes : `negation` gagne « pas », « non » et « not ». `parse.ts` : `negBefore` / `negBetween` trouvent la négation, `nestNegations` range un pas nié et ses critères dans une condition liée niée (`related`, `negate`), `valuesByRange` lit un mot classe / individu selon la portée de la relation, `fullLabels` préfère la relation dont le libellé est écrit en entier. Contrats inchangés. `compare_ts_py.mjs` : nouvelle famille `negations`, 0 écart non attendu. D-L84-01 confirmée : `@qgi/ui` livre par défaut le fichier complet `dist/qgi-view.js` (déjà le cas, aucun changement de build).

## @qgi/core et @qgi/ui (L95, déc. 2026) {#core-l95}

Parité avec la référence Python (D-L95-01, D-L95-02) : `logicTree` (`parse.ts`) garde un `in_values` de plusieurs individus connus en UN critère du groupe de la variable (`as_values` faux), au lieu d'un OU de critères à une valeur ; `extendLabels` (`parse.ts`, après l'analyse) donne aux mots vides qui continuent un libellé (« made BY ») le rôle de l'entité. `@qgi/ui` : `reading.ts::readingSpans`, la lecture de la phrase (`SearchMode.tsx`) surligne un libellé de plusieurs mots d'un seul tenant. Fixtures régénérées (`free-sentences`, `individuals`), `compare_ts_py.mjs` : 0 écart non attendu. Contrats inchangés (jetons et arbre ont la même forme).

## @qgi/core (L89, déc. 2026) {#core-l89}

Parité avec la référence Python après les correctifs SEC-L87-01, SEC-L87-02 et SEC-L87-04 : `accentRegex` (`text.ts`) fusionne chaque suite de séparateurs en un élément ; `Terms.string` (`tree.ts`) écrit « u » / « U » derrière un antislash (et les chiffres hexadécimaux suivants) en `\u00XX` ; `textFilter` et la valeur entre guillemets (`parse.ts`) bornent les valeurs à `MAX_LOGIC_VALUE` (note `result_widened`, « égal à » refusé) ; `nameProp` départage à distance égale par l'ordre de l'IRI. Fixtures régénérées, `compare_ts_py.mjs` : 0 écart non attendu. Contrats inchangés (aucun nouveau code de note).

## @qgi/core (L88, déc. 2026) {#core-l88}

`nameProp` (`parse.ts`) et `paths._name_prop` (Python) départagent les attributs au nom évocateur par la distance entre la classe et le domaine déclaré de l'attribut (propre à la classe d'abord, puis hérité), et non plus par l'ordre des libellés, donc de la langue. À distance égale, ordre d'avant. Fixtures `free-sentences.automaint.json` régénérées (`brandName` au lieu de `displayName` pour les marques en français) ; `compare_ts_py.mjs` : 0 écart non attendu. Contrats inchangés.

## Contrats 0.4.0, @qgi/ui (L84, déc. 2026) {#ui-l84}

Compléments du composant et corrections des deux revues de L83 (sécurité, constats SEC-L83-01 à 06 ; mobile : `journal/L83/revue-mobile.md`). Composant toujours sur sa branche, non publié ; OntoForge inchangé hors route `GET …/query/qgi-config`.

- Contrats 0.4.0 (SEC-L83-01) : la politique d'endpoints vient de l'hôte (adaptateur `endpointPolicy`, lu dans le jeu de l'exécuteur) ; `endpoint_policy` quitte la configuration du composant pour `$defs/endpoint_policy` ; une configuration qui la porte est refusée (`/endpoint_policy`) ; l'`AuthProvider` doit contrôler `ctx.origin`. `EndpointRegistry.from(…, { policy })` dans le cœur. `GET …/query/qgi-config` ne renvoie plus `endpoint_policy`. Fixtures régénérées (0.4.0, contenu inchangé).
- Cœur : `queryForm` refuse `SERVICE`, `SERVICE SILENT`, `FROM`, `FROM NAMED` et les échappements `\u` / `\U` hors chaîne (SEC-L83-03) ; `stepsToLogic`, `sparqlHints` ; contrôle `guard` dans `qgi/tools/compare_ts_py.mjs` (écart voulu : `FROM`, accepté par le triplestore local d'OntoForge).
- Composant : éditeur SPARQL CodeMirror 6, résultats gardés pendant la frappe, « Aller à la recherche guidée », bibliothèque (`store`), sorties de l'hôte (`translator`), valeurs proposées, aperçu en graphe ; builds complet, léger et découpé (choix À CONFIRMER, D-L84-01).
- Sécurité : jetons de thème en liste blanche par grammaire (SEC-L83-02), en-têtes de colonnes nettoyés et bornés (SEC-L83-04), marques invisibles et bidirectionnelles filtrées (SEC-L83-05), serveur de démonstration robuste aux échappements mal formés (SEC-L83-06) ; tests d'attaque de la revue actifs.
- Téléphone : rien ne dépasse à 320 px, résultats en cartes, suggestions au-dessus du clavier, focus conservé dans la recherche guidée, homonymes distingués, bordure des champs à 3:1 (`--qgi-border-strong`), éditeur à 16 px, réglages repliés, barre d'exécution collante, rôle des mots en texte, onglets courts, « Réessayer ».
- Seconde revue de sécurité (SEC-L84-01 à 03) : `queryForm` ne laisse plus un mot nu suivi d'un point cacher `SERVICE` ou `FROM` (requêtes ajoutées aux tests et au contrôle `guard`) ; `safeText` borne désormais aussi les IRI et libellés du graphe, les valeurs proposées, les noms de la bibliothèque et les notes des sorties de l'hôte, et son filtre couvre les marques invisibles restantes (ZWNJ et ZWJ gardés) ; le cœur refuse `auth_ref` hors `https:` ; documentation : intégrité du fragment de l'éditeur du bundle découpé, schéma de `ctx.origin` ; `?bundle=` de la démo par `Object.hasOwn`.
- Tests : cœur 290, composant 106 ; recette `tools/recette/l84_qgi_view.mjs` (37 contrôles).

## @qgi/ui 0.1.0 : composant web `<qgi-view>` (L83, déc. 2026) {#ui-0-1-0}

Première version du composant, non publiée (paquet privé dans `qgi/packages/ui`, nom À CONFIRMER, D-L83-01). Contrats inchangés (0.3.0) ; cœur inchangé.

- Élément `<qgi-view>` : Shadow DOM ouvert, React 18 empaqueté (`dist/qgi-view.js`), feuille de style construite, configuration par attribut JSON ou propriété validée par `config.schema.json`, adaptateurs enregistrés par nom (`registerAdapters`), événements `qgi-*` (`bubbles`, `composed`), méthode `open({ text | tree | sparql })`.
- Barre libre (autocomplétion au clavier, lecture de la phrase, « essayez : », notes), résultats en tableau en direct ou à la demande, individus à la demande (L75) avec choix d'un individu ambigu.
- Recherche guidée : ET / OU à chaque jointure, groupes, NON, conditions sur une classe liée, « est l'un de », colonnes repliables mémorisées, tri, limite ; les 17 arbres L69 rouverts redonnent le même SPARQL au caractère près.
- SPARQL libre réduit (zone de texte, lecture seule), requêtes prédéfinies (liste groupée, formulaire), endpoints nommés.
- Thème `--qgi-*` (liste fermée, valeurs filtrées) clair / sombre / auto, icônes SVG propres, i18n fr / en, cibles de 44 px, mouvement réduit.
- Page de démonstration autonome (exécuteur simulé à partir des fixtures), 47 tests, recette Playwright `tools/recette/l83_qgi_view.mjs`.
- OntoForge n'est pas migré : son écran Requêtes est inchangé.

## L87 : valeurs mixtes (déc. 2026) {#l87}

- Contrats toujours en 0.3.0, **sans changement de schéma** : le cœur (`parse.ts`) range les valeurs mixtes (connues + inconnues) dans `tree.logic[var]` : un groupe OU de critères simples (`in_values` sur les IRI connues, `text_contains` + `fold` par mot inconnu). Le contrat n'autorise pas ce mélange dans un même filtre ; un groupe de deux sortes de critères le représente sans le modifier. `logicTree` reprend le groupe existant. Fixtures `individuals` régénérées (1 cas change, 5 ajoutés), `compare_ts_py.mjs` : 0 écart.
## L86 : affichage d'une valeur de texte unique (déc. 2026) {#l86}

- Contrats toujours en 0.3.0 : le cœur (`parse.ts`) range une SEULE valeur de texte en critère `text_contains` / `equals` avec `fold` et le texte tapé (au lieu d'un `regex` portant le motif d'accents) ; le SPARQL produit est identique octet pour octet. Fixtures `free-sentences` et `individuals` régénérées (33 filtres changent de forme), `compare_ts_py.mjs` : 0 écart.

## Documentation et écran, sans changement de contrat (L76 à L82, déc. 2026) {#l76-l82}

- Contrats toujours en 0.3.0, `@qgi/core` toujours en 0.1.0 : aucun changement de comportement, de contrat ni de fixture.
- L76 : ET / OU du plus haut niveau et colonnes repliables dans l'écran Requêtes d'OntoForge (`frontend/src/screens/queries/Builder.tsx`) ; L77 : onglet Devinette (backend et écran d'OntoForge, pas extrait dans QGI, piste) ; L78 sans lien avec QGI.
- L82 : documentation remise à jour (version de contrat 0.3.0, fixture `individuals.automaint.json`, état d'avancement dans `docs/qgi/ARCHITECTURE.md`, statuts des paquets `ui` et `server`, ordre d'extraction, tailles et nombre de tests du cœur : 277). Le lot L83 (`<qgi-view>`) est en cours.

## Hôte OntoForge : requêtes prédéfinies et endpoints nommés (L74, déc. 2026) {#hote-l74}

- Fichier de configuration d'instance, endpoints nommés en liste blanche, SSRF strict, routes `/query/predefined*` et `GET /query/qgi-config`, contrat HTTP du proxy d'exécution `qgi/contracts/host-proxy.md`, exemple `qgi/contracts/examples/ontoforge-instance.automaint.yaml`.
- Contrats inchangés (0.2.0 à ce moment) : le contrat HTTP du proxy est un document, pas un schéma versionné.

## Contrats 0.3.0 et @qgi/core (L75, déc. 2026) {#core-l75}

- Vocabulaire : `individuals` (individus d'une classe chargés à la demande : `items`, `total`, `complete`, `looked_up`) ; analyse : `individual_requests`, `individual_choices`, notes `individual_resolved` et `ambiguous_individual` ; arbre : `as_values` (rendu `VALUES`) ; événements `qgi-individuals-loaded` et `qgi-individual-ambiguous` ; constantes `individuals` (seuil 20 000, `LIMIT` de préfixe 20) ; adaptateur `VocabularyProvider.individuals`.
- Cœur : `Vocabulary.withIndividuals`, `parse(…, { picks })` (`individualKey` existe dans `vocabulary.ts` mais n'est pas réexporté par le point d'entrée `@qgi/core`) ; fixtures `individuals.automaint.json` (22 cas) rejouées au caractère près, propriété TS / Python étendue.
- Changement compatible (champs facultatifs, mineure) : un document 0.2.0 reste accepté.

## @qgi/core 0.1.0 (L72, déc. 2026) {#core-0-1-0}

Première version du cœur TypeScript, non publiée (paquet privé dans `qgi/packages/core`).

- Vocabulaire (`Vocabulary`) : lecture d'un document conforme à `vocabulary.schema.json`, ordre des listes conservé, domaines et portées effectifs à trois états (vrai, faux, indéterminé), bornes de taille.
- Analyse de la phrase libre (`parse`) : jetons avec positions en points de code et UTF-16, notes à codes, arbre, arbre ET / OU, SPARQL ; mêmes résultats que la référence Python sur les 73 phrases des fixtures et sur des milliers de phrases perturbées.
- Arbre de requête et SPARQL (`toSparql`, `validateTree`) : ET / OU / NON, conditions liées, bornes, échappement, IRI validées ; 17 arbres des fixtures identiques au caractère près.
- Autocomplétion pure (`vocabItems`, `suggest`, `tryInstead`, `currentWord`, `applySuggestion`), alignée sur les constantes du serveur.
- Requêtes prédéfinies (`checkPredefined`, `bindPredefined`) : contrôles à chemin d'erreur, liaison typée (pointeurs JSON dans un arbre, clause `VALUES` en tête du groupe WHERE).
- Point d'entrée `@qgi/core/schema` : validation par les schémas des contrats, sans évaluation dynamique ; chargement strict des requêtes prédéfinies.
- Requêtes prédéfinies et endpoints dans le cœur (exigence de Jerem) : registre des requêtes (liste filtrée, formulaire de paramètres en données, exécution par `id`), registre des endpoints (liste blanche, option d'administration), exécuteur SPARQL 1.1 Protocol par `fetch` injectable (lecture seule, délai, LIMIT, taille bornée, redirections revalidées, authentification fournie par l'hôte, erreurs à codes stables) ; lecture de fichiers JSON ou YAML sous Node (`@qgi/core/node`).
- Taille : 31,4 Kio gzip (cœur), 27,3 Kio gzip (schémas).

## Contrats 0.2.0 (L71, déc. 2026) {#contrats-0-2-0}

- Vocabulaire étendu (domaines et portées effectifs, types par classe, datatypes), notes à codes, positions UTF-16, requêtes prédéfinies, endpoints configurables, traductions rangées dans les sorties de l'hôte.
- L72 ajoute le fichier de fixtures `qgi/fixtures/predefined-queries.automaint.json`, sans changer le contrat.

## Contrats 0.1.0 (L70, déc. 2026) {#contrats-0-1-0}

- Premiers contrats (arbre de requête, vocabulaire, configuration, événements, adaptateurs) et jeu de tests communs sur l'exemple automaint.
