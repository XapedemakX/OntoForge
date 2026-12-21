# L83 : plan du composant web `<qgi-view>` (devfront, 20/12)

Branche `lot/L83-qgi-view` (worktree `/home/claude/wt/L83`), depuis `main` local (e0f6ff4). Étape 7 de l'ordre d'extraction (`docs/qgi/COUPLAGE.md#ordre`), sans le montage dans OntoForge : l'écran Requêtes d'OntoForge n'est **pas** migré dans ce lot (décision séparée, D-L83-01).

Lu avant d'écrire : `docs/qgi/ARCHITECTURE.md` (composant, adaptateurs, périmètre, flux, sécurité, individus L75), `docs/qgi/COUPLAGE.md`, `qgi/contracts/config.schema.json`, `events.schema.json`, `adapters.md`, `host-proxy.md`, `qgi/packages/core/src/index.ts` (API publique), `lots/L70.md` à `lots/L76.md`, `journal/decisions.md` (D-L70-01, D-L72-01, D-L75-01, D-L76-01), `docs/TEAM.md`.

## Périmètre v1 {#perimetre}

Décision de Jerem du 15/12 (« Périmètre du composant », `docs/qgi/ARCHITECTURE.md#perimetre`) : barre libre en langage naturel, phrase guidée, éditeur SPARQL libre ; le composant produit un arbre et du SPARQL, il ne traduit pas.

| Fonction | v1 | Source du métier |
|---|---|---|
| Barre libre : autocomplétion (combobox ARIA), lecture de la phrase (rôle de chaque mot), mots non reconnus, « essayez : », notes | oui | `@qgi/core` : `vocabItems`, `suggest`, `currentWord`, `applySuggestion`, `tryInstead`, `parse` |
| Résultats en tableau (troncature, total, durée), en direct (désactivé par défaut, réglable) ou à la demande | oui | adaptateur `Executor` ou `SparqlHttpExecutor` du cœur |
| Recherche guidée : classe racine, critères ET / OU à chaque jointure (racine comprise), NON, conditions sur une classe liée (1 à 3 relations), colonnes repliables, tri, limite, sous-classes | oui | `@qgi/core` : `validateTree`, `toSparql`, `Vocabulary.forClass`, `targetClasses`, `KINDS`, `varFor` |
| Individus à la demande (L75) : chargement par classe, relance unique de l'analyse, choix d'un individu ambigu (`picks`) | oui | `VocabularyProvider.individuals`, `Vocabulary.withIndividuals`, `parse(…, { picks })` |
| Requêtes prédéfinies (liste groupée, formulaire de paramètres, exécution par `id`) | oui | `PredefinedRegistry` (`@qgi/core/schema` : `loadPredefinedRegistry`) |
| Endpoints nommés (choix de l'endpoint, liste blanche) | oui | `EndpointRegistry`, `SparqlHttpExecutor` (`loadEndpointRegistry`) |
| Éditeur SPARQL libre | réduit : zone de texte, exécution en lecture seule, sans coloration ni autocomplétion SPARQL | `queryForm` du cœur (lecture seule) |
| Devinette, bibliothèque, assistant, sorties de l'hôte (Cypher, Curiosity), aperçu en graphe, endpoint temporaire à secret, triplestore local | non | hôte ou lot ultérieur |

Écart signalé : la consigne du lot cite « barre libre + recherche guidée » ; la section « Périmètre du composant » ajoute l'éditeur SPARQL libre. Je livre un éditeur réduit (zone de texte) pour respecter la section sans alourdir le paquet de CodeMirror (environ 150 Kio minifiés).

## Ce qui est extrait, ce qui reste {#extraction}

Extraire ne veut pas dire copier : le code d'OntoForge reste en place et inchangé (aucune migration dans ce lot). Le composant réécrit l'interface sur l'API du cœur ; aucune règle métier n'est réimplémentée dans `qgi/packages/ui`.

| Source OntoForge | Dans `<qgi-view>` | Reste dans OntoForge |
|---|---|---|
| `frontend/src/screens/queries/SearchBar.tsx` | barre libre, lecture des mots, choix d'individus, « essayez : », résultats en direct (anti-rebond, annulation) ; l'analyse passe du serveur (`/query/search/live`) au cœur | Krakie, « charger la démo » (`qapi.storeLoad`), source locale par défaut, `data-tour` |
| `frontend/src/lib/VocabCombo.tsx`, `vocabCombo.css` | motif combobox ARIA réécrit (`src/ui/Combo.tsx`) ; icônes SVG à la place de Font Awesome | l'assistant global d'OntoForge garde son `VocabCombo` |
| `frontend/src/lib/vocabComplete.ts` | rien : `rank`, `fold`, `osa`, `currentWord`, `applySuggestion`, `tryInstead` sont dans `@qgi/core` (`complete.ts`, `text.ts`) ; préférences du direct (`loadLivePrefs`) remplacées par `config.live` | inchangé (les écarts L71 restent figés jusqu'à la migration) |
| `frontend/src/lib/sparqlComplete.ts` | non repris en v1 (pas d'autocomplétion SPARQL) | inchangé |
| `frontend/src/CodeEditor.tsx` | non repris : zone de texte en lecture seule pour le SPARQL produit, zone éditable pour le SPARQL libre | éditeur CodeMirror général d'OntoForge |
| `frontend/src/screens/queries/Builder.tsx`, `logic.ts`, `model.ts`, `colsPref.ts` | phrase guidée réécrite directement sur la forme `query-tree` (`logic[var]`, `select`, `order_by`) : opérations d'édition pures dans `src/guided.ts` (ajout, retrait, bascule ET / OU, NON, chemin), la validation et le SPARQL viennent de `validateTree` / `toSparql` | modèle `QState` d'OntoForge, appels `qapi.suggest` / `options` / `values` |
| `frontend/src/screens/queries/Results.tsx` | tableau seul (`src/results.ts` pour l'affichage des termes) | aperçu cytoscape, téléchargement |
| `frontend/src/screens/queries/Predefined.tsx`, `predefined.ts` | liste groupée et formulaire décrits par `PredefinedRegistry.form` | route `/query/predefined/{id}/run` (proxy) |
| `frontend/src/screens/queries/queries.css` | jetons `--qgi-*` (liste fermée), clair / sombre / auto | jetons de la charte OntoForge |
| `frontend/src/i18n/fr.json`, `en.json` (`q.*`, `qs.*`) | catalogue `qgi.*` fr / en livré avec le composant, extensible par l'adaptateur `I18n` | clés `q.*`, `qs.*` |

## Découpage {#decoupage}

| Fichier | Rôle | Testé par |
|---|---|---|
| `src/config.ts` | lecture de `config` (attribut JSON ou propriété), validation `validateConfig`, valeurs par défaut, contrôle de majeure | `test/config.test.ts` |
| `src/events.ts` | construction des `detail` (bornes : texte 300, message 500, jamais de ligne de résultat), émission `bubbles` + `composed` | `test/events.test.ts` (validés par `validateEvent`) |
| `src/adapters.ts` | registre `registerAdapters(nom, { vocabulary, executor, store, i18n, auth })`, contrôle de forme | `test/adapters.test.ts` |
| `src/i18n.ts` | catalogues fr / en (`qgi.*`), paramètres en texte, repli | `test/i18n.test.ts` (parité, paramètres) |
| `src/theme.ts` | liste fermée des jetons, filtre des valeurs (`;{}<>`, `url(`, `\`), schéma clair / sombre / auto | `test/theme.test.ts` |
| `src/guided.ts` | édition pure de l'arbre guidé, arbre effectif (critères vides retirés) | `test/guided.test.ts` (SPARQL du cœur sur automaint) |
| `src/run.ts` | choix de l'exécuteur (registre d'endpoints du cœur, adaptateur de l'hôte), lecture seule avant tout appel, erreurs à code stable | `test/run.test.ts` |
| `src/individuals.ts` | chargement à la demande, cache par classe, relance unique | `test/individuals.test.ts` (fixtures L75) |
| `src/results.ts` | texte d'une cellule (IRI abrégée, libellé, langue), sans HTML | `test/results.test.ts` |
| `src/ui/*.tsx` | composants React (barre, combobox, guidé, résultats, prédéfinies, icônes SVG) | recette Playwright |
| `src/element.ts`, `src/index.ts` | élément `<qgi-view>` (Shadow DOM ouvert, feuilles construites), API publique | recette, `test/bundle.test.ts` (pas d'`eval`) |
| `demo/` | page autonome, adaptateurs de démonstration (vocabulaire automaint, exécuteur simulé à partir des fixtures) | recette |

Build : esbuild 0.21.5 (même version que le cœur et le front) produit `dist/qgi-view.js` (ESM, minifié, React et le cœur empaquetés, `process.env.NODE_ENV` = `production`) ; `tsc --noEmit` pour les types.

## Risques {#risques}

| Risque | Parade |
|---|---|
| Logique dupliquée avec OntoForge ou le cœur | tout calcul métier vient de `@qgi/core` ; `src/guided.ts` ne fait que déplacer des nœuds de l'arbre ; revue par recherche de mots (`osa`, `fold`, `STOP`, `REGEX`) dans `src/` |
| Poids (React 18 empaqueté + cœur + validateur de schémas) | mesuré et rapporté ; Preact possible plus tard sans changer le contrat |
| CSP stricte | feuilles construites (`adoptedStyleSheets`), aucun `style` en ligne posé par attribut, aucun `eval` (contrôle du bundle), page de démo servie avec une CSP stricte et vérifiée sans violation |
| Injection par configuration, vocabulaire, valeurs | rendu React en texte, aucun `innerHTML` ni `dangerouslySetInnerHTML`, IRI jamais en lien, jetons de thème filtrés ; cas hostiles en tests et en recette |
| Exécuteur simulé de la démo trop pauvre | il rejoue les comptes et la première colonne des fixtures ; signalé dans la page |
| Divergence avec l'écran d'OntoForge tant qu'il n'est pas migré | deux interfaces sur le même cœur pendant la transition ; question posée à Jerem (D-L83-01) |
| Nom `qgi` | D-L70-01 confirmé le 19/12 avec vérification de disponibilité avant ouverture ; vérification faite ce lot dans la mesure des outils (rapport) |
