# Journal des versions de QGI {#qgi-changelog}

Versions du paquet `@qgi/core` (nom À CONFIRMER, D-L72-01) et des contrats (`contract_version`). Règle de version : [ARCHITECTURE.md](ARCHITECTURE.md#versions). Journal d'OntoForge : `docs/guide/CHANGELOG.md`.

## Contrats 0.3.0 et @qgi/core (L75, déc. 2026) {#core-l75}

- Vocabulaire : `individuals` (individus d'une classe chargés à la demande : `items`, `total`, `complete`, `looked_up`) ; analyse : `individual_requests`, `individual_choices`, notes `individual_resolved` et `ambiguous_individual` ; arbre : `as_values` (rendu `VALUES`) ; événements `qgi-individuals-loaded` et `qgi-individual-ambiguous` ; constantes `individuals` (seuil 20 000, `LIMIT` de préfixe 20) ; adaptateur `VocabularyProvider.individuals`.
- Cœur : `Vocabulary.withIndividuals`, `individualKey`, `parse(…, { picks })` ; fixtures `individuals.automaint.json` (22 cas) rejouées au caractère près, propriété TS / Python étendue.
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
