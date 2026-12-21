# @qgi/ui : composant web `<qgi-view>` {#qgi-ui}

Composant de requêtage de QGI pour n'importe quelle page web : barre libre en langage naturel (autocomplétion, résultats en tableau, en direct ou à la demande), recherche guidée (ET / OU à chaque jointure, groupes, NON, conditions sur une classe liée, colonnes repliables), éditeur SPARQL (CodeMirror 6), individus chargés à la demande, requêtes prédéfinies, endpoints nommés et, depuis L84, bibliothèque de requêtes, sorties de l'hôte (Cypher, Curiosity), valeurs proposées et aperçu en graphe. Contrat 0.4.0 (L84) : la politique d'endpoints vient de l'hôte. Nom du paquet `@qgi/ui` et nom de l'élément gardés (D-L83-01) ; le nom « QGI » est confirmé (D-L70-01), sous réserve d'une vérification de disponibilité avant toute ouverture.

Tout le métier vient de `@qgi/core` (`qgi/packages/core`) : analyse de la phrase, arbre, SPARQL, autocomplétion, requêtes prédéfinies, registre des endpoints, exécuteur. Ce paquet n'ajoute que l'interface. OntoForge n'utilise pas encore ce composant : son écran Requêtes (`frontend/src/screens/queries/`) est inchangé (décision séparée, D-L83-01).

## Rôle et périmètre {#role}

| Fonction | Lot | Détail |
|---|---|---|
| Barre libre | L83, L84 | combobox ARIA, lecture de la phrase (rôle de chaque mot, en texte masqué et dans une légende), mots non reconnus, « essayez : », notes, SPARQL et arbre produits ; L84 : « Aller à la recherche guidée » (arbre réécrit par `stepsToLogic` du cœur), derniers résultats valides gardés pendant la frappe |
| Résultats | L83, L84 | tableau texte (troncature, total, durée), copie tabulée ; sous 640 px de conteneur, cartes (une par ligne) avec bascule « Tableau » ; L84 : aperçu en graphe (SVG borné, liste des liens en alternative) |
| Recherche guidée | L83 | classe racine, critères ET / OU, groupes (profondeur 3), NON, conditions liées (1 à 3 relations), « est l'un de », colonnes, tri, limite, sous-classes ; L84 : valeurs proposées (adaptateur `values`), focus conservé après chaque action |
| Individus (L75) | L83 | chargés par classe, relance unique de l'analyse, choix d'un individu ambigu (IRI abrégée sous les homonymes) |
| Requêtes prédéfinies, endpoints nommés | L83 | liste groupée, formulaire, exécution par `id` ; choix de la source |
| SPARQL libre | L84 | CodeMirror 6 (coloration, autocomplétion tirée du vocabulaire par `sparqlHints` du cœur) ; zone de texte dans le bundle léger ; lecture seule imposée |
| Bibliothèque | L84 | requêtes enregistrées par l'adaptateur `store` (`config.library`) |
| Sorties de l'hôte | L84 | Cypher, Curiosity… rendues par l'adaptateur `translator` (`config.host_outputs`), affichées en texte |
| Assistant, Devinette | non | hors périmètre |

## Fichiers {#fichiers}

| Fichier | Rôle |
|---|---|
| `qgi/packages/ui/src/element.ts` | élément `<qgi-view>` : Shadow DOM ouvert, feuille construite, attribut et propriété `config`, thème, API `open` |
| `qgi/packages/ui/src/index.ts` | point d'entrée : définit `qgi-view`, exporte `registerAdapters` et les types |
| `qgi/packages/ui/src/config.ts` | lecture et validation de la configuration (`validateConfig` du cœur), valeurs par défaut |
| `qgi/packages/ui/src/adapters.ts` | registre des adaptateurs de l'hôte, par nom |
| `qgi/packages/ui/src/events.ts` | événements `qgi-*` bornés au contrat, émission `bubbles` + `composed` |
| `qgi/packages/ui/src/run.ts` | exécution : lecture seule avant tout appel, registre d'endpoints ou adaptateur, erreurs à code stable |
| `qgi/packages/ui/src/individuals.ts` | chargement des individus à la demande, cache de l'élément |
| `qgi/packages/ui/src/guided.ts` | édition pure de l'arbre guidé (ajout, retrait, ET / OU, groupes, chemins, colonnes) |
| `qgi/packages/ui/src/results.ts` | texte des cellules (IRI abrégée, contrôles, marques invisibles et bidirectionnelles neutralisés), copie tabulée |
| `qgi/packages/ui/src/reading.ts` | L95 : lecture de la phrase, libellé de plusieurs mots surligné d'un seul tenant |
| `qgi/packages/ui/src/kept.ts`, `graph.ts`, `hostout.ts`, `library.ts`, `values.ts` | L84 : résultats gardés, aperçu en graphe, sorties de l'hôte, bibliothèque, valeurs proposées (relecture des données de l'hôte) |
| `qgi/packages/ui/src/editor/` | L84 : éditeur SPARQL CodeMirror (`sparql.ts`) ou zone de texte (`lite.ts`, bundle léger) |
| `qgi/packages/ui/src/theme.ts`, `qgi/packages/ui/src/styles.ts` | jetons `--qgi-*` et feuille de style du composant |
| `qgi/packages/ui/src/i18n.ts` | catalogues fr / en (`qgi.*`) |
| `qgi/packages/ui/src/ui/` | vues React : `App.tsx` (onglets, largeur du composant `narrow`), `SearchMode.tsx`, `GuidedMode.tsx`, `FreeMode.tsx`, `SparqlEditor.tsx`, `Predefined.tsx`, `Library.tsx`, `HostOutputs.tsx`, `ProposedValues.tsx`, `Results.tsx`, `CodeOut.tsx`, `Combo.tsx`, `icons.tsx` |
| `qgi/packages/ui/demo/` | page de démonstration autonome et ses adaptateurs |
| `qgi/packages/ui/scripts/` | build (esbuild), poids, serveur de la démonstration |
| `qgi/packages/ui/test/` | tests `node:test` |

## Flux {#flux}

```mermaid
sequenceDiagram
  participant H as Page hôte
  participant E as qgi-view
  participant C as @qgi/core
  participant A as Adaptateurs de l'hôte
  H->>E: registerAdapters('app', …) puis config
  E->>C: validateConfig(config)
  E->>A: vocabulary.load()
  A-->>E: vocabulaire JSON
  E-->>H: qgi-vocabulary-loaded, qgi-ready
  H->>E: frappe dans la barre
  E->>C: suggest, parse (individual_requests)
  E->>A: vocabulary.individuals(classe)
  E->>C: parse (relance unique)
  E-->>H: qgi-query-change
  E->>C: queryForm (lecture seule)
  E->>A: executor.run(SPARQL, limite, délai)
  A-->>E: colonnes, lignes
  E-->>H: qgi-run-start, qgi-results
```

## Intégration {#integration}

Build depuis `qgi/` : `npm ci`, puis `npm run build` (cœur puis composant). Le fichier livré est `dist/qgi-view.js` (module ES unique, React, CodeMirror et le cœur empaquetés) avec ses avis de licence dans `dist/qgi-view.js.LEGAL.txt`. Le build produit aussi `dist/qgi-view-lite.js` (sans CodeMirror) et `dist/split/` (CodeMirror chargé au premier SPARQL libre) : le fichier complet est la variante livrée par défaut (D-L84-01, confirmée par Jerem le 21/12). Chaque hôte sert le fichier lui-même (décision de Jerem, D-L83-01). Intégrité : le fragment de l'éditeur du bundle découpé est chargé par `import()` : un import dynamique n'admet pas de contrôle d'intégrité, donc un hôte qui protège `dist/split/qgi-view.js` par SRI ne protège pas le fragment (même origine, couvert par `script-src 'self'`) ; pour une garantie complète, servir le bundle complet ou léger.

```html
<script type="module">
  import { registerAdapters } from './qgi-view.js'
  registerAdapters('app', {
    vocabulary: { load: async () => (await fetch('/api/qgi/vocabulary')).json() },
    executor: { kind: 'sparql', run: (query, { limit, timeoutMs, signal }) => myProxy.run(query, { limit, timeoutMs, signal }) },
    // 0.4.0 : seulement si des endpoints sparql-http sont appelés directement par le navigateur
    // endpointPolicy: { allowed_hosts: ['sparql.example.org'] },
    // auth: (ref, ctx) => (ctx.origin === 'https://sparql.example.org' ? { Authorization: 'Bearer ' + shortLivedToken() } : null),
  })
  const view = document.createElement('qgi-view')
  view.config = { contract_version: '0.4.0', providers: { vocabulary: 'app', executor: 'app' }, languages: { ui: 'fr', labels: 'fr' } }
  document.querySelector('#requetes').append(view)
  view.addEventListener('qgi-results', (e) => console.log(e.detail.row_count))
</script>
```

| Entrée ou sortie | Forme |
|---|---|
| `config` (attribut JSON ou propriété, la propriété l'emporte) | `qgi/contracts/config.schema.json` ; invalide = aucune partie appliquée, erreur affichée avec les chemins |
| `registerAdapters(nom, { vocabulary, executor, store, translator, i18n, auth, endpointPolicy })` | `qgi/contracts/adapters.md` ; `config.providers` ne contient que des noms ; un réenregistrement recharge l'élément ; `auth` et `endpointPolicy` sont lus dans le jeu nommé par `providers.executor` |
| Événements | `qgi-ready`, `qgi-mode-change`, `qgi-query-change`, `qgi-run-start`, `qgi-results`, `qgi-error`, `qgi-vocabulary-loaded`, `qgi-individuals-loaded`, `qgi-individual-ambiguous`, `qgi-save` (L84, requête enregistrée) (`qgi/contracts/events.schema.json`) ; `qgi-open-request` est au contrat mais n'est pas émis |
| `element.open({ text } \| { tree } \| { sparql })` | ouvre une phrase, un arbre (recherche guidée, s'il est éditable) ou du SPARQL ; renvoie vrai si la vue l'a pris |
| `element.version` | version du paquet |

Endpoints : sans `config.endpoints`, l'adaptateur `executor` exécute tout. Avec `config.endpoints`, le composant passe par l'exécuteur du cœur (`SparqlHttpExecutor`) : un endpoint `kind: host` est confié à l'exécuteur enregistré sous le nom de son `provider`, un endpoint `sparql-http` est appelé directement (liste blanche de l'adaptateur `endpointPolicy` de l'hôte, CORS de l'endpoint, jeton de courte durée fourni par `auth`). Contrat 0.4.0 (SEC-L83-01) : une configuration qui porte encore `endpoint_policy` est refusée (`/endpoint_policy host-policy-only`) ; sans `endpointPolicy`, seuls les endpoints `host` sont acceptés. L'`AuthProvider` contrôle lui-même `ctx.origin` (le schéma comme l'hôte) contre sa propre liste avant de rendre un en-tête ; SEC-L84-03 : le cœur refuse déjà un endpoint `sparql-http` qui porte `auth_ref` sans être en `https:` (comme `auth_transport_ok` du backend). Les contrôles côté serveur (SSRF après résolution DNS, secrets, débit) restent ceux de l'hôte (`qgi/contracts/host-proxy.md`).

## Librairies {#librairies}

| Librairie | Version | Pourquoi |
|---|---|---|
| react, react-dom | 18.3.1 | même version que le front d'OntoForge ; empaquetées, aucune dépendance chargée par l'hôte |
| @qgi/core | 0.1.0 (espace de travail) | tout le métier |
| @codemirror/state, view, commands, language, autocomplete, legacy-modes ; @lezer/highlight | 6.7.6, 6.43.14, 6.11.1, 6.13.1, 6.20.4, 6.5.5 ; 1.2.5 | L84 : éditeur SPARQL (mode SPARQL de `legacy-modes`, sans grammaire Lezer dédiée) ; absents du bundle léger |
| esbuild | 0.21.5 (développement) | bundle unique minifié ; même version que le cœur et le front |
| typescript | 5.6.3 (développement) | types et déclarations |
| @types/react, @types/react-dom, @types/node | 18.3.12, 18.3.1, 22.20.8 (développement) | types |

Aucune bibliothèque d'icônes, de composants ou d'i18n : icônes SVG dessinées pour le composant, catalogue maison.

## État et données {#etat}

| Donnée | Où | Durée |
|---|---|---|
| Configuration résolue, vocabulaire, registres | mémoire de l'élément | jusqu'au changement de configuration ou d'adaptateurs |
| Individus chargés | `IndividualLoader` de l'élément | session de l'élément ; « Rafraîchir les individus » vide et redemande avec `refresh` |
| Phrase, brouillon guidé, SPARQL libre | état React | tant que l'élément est monté |
| Colonnes repliées ou dépliées | `localStorage`, clé `qgi.cols.open.v1` | navigateur (accès protégé : sans stockage, rien n'est gardé) |
| Largeur étroite (`narrow`, 640 px de conteneur au plus) | `ResizeObserver` de `App.tsx` | suit la largeur ; même seuil que les requêtes de conteneur |
| Affichage en cartes ou en tableau, cartes affichées | état React de `Results.tsx` | jusqu'au prochain résultat (bascule « Tableau » gardée) |

Aucun secret, aucun résultat et aucune phrase ne sont écrits dans le stockage du navigateur.

## Thème {#theme}

Variables publiques (liste fermée, `qgi/packages/ui/src/theme.ts::TOKENS`) : `--qgi-bg`, `--qgi-surface`, `--qgi-surface-2`, `--qgi-ink`, `--qgi-muted`, `--qgi-border`, `--qgi-border-strong` (L84 : limite des champs, 3:1 au moins), `--qgi-accent`, `--qgi-accent-ink`, `--qgi-accent-soft`, `--qgi-focus`, `--qgi-danger`, `--qgi-warn`, `--qgi-ok`, `--qgi-role-class`, `--qgi-role-relation`, `--qgi-role-attribute`, `--qgi-role-value`, `--qgi-role-unknown`, `--qgi-radius`, `--qgi-font`, `--qgi-font-mono`, `--qgi-target`.

| Moyen | Effet |
|---|---|
| `config.theme.scheme` | `light`, `dark` ou `auto` (suit `prefers-color-scheme`) ; posé sur l'élément en `data-scheme` |
| `config.theme.tokens` | posés sur l'élément si la valeur passe la grammaire du jeton (L84, SEC-L83-02, liste blanche) : couleur (`#rgb[a]`, `#rrggbb[aa]`, nom, `rgb()` `hsl()` `hwb()` `lab()` `lch()` `oklab()` `oklch()` à arguments numériques), longueur (`px`, `rem`, `em`, `%`), liste de polices ; tout le reste (`calc()`, `var()`, dégradé, image, `src()`…) est ignoré |
| feuille de la page hôte | `qgi-view { --qgi-accent: #0b5; }` l'emporte sur les valeurs par défaut (la page est de confiance : pas de filtre) |
| `--qgi-target` | taille minimale des cibles ; jamais moins de 44 px |

## Accessibilité {#accessibilite}

Onglets ARIA (flèches, Début, Fin ; libellés courts sous 400 px, nom complet en `aria-label`), combobox ARIA (flèches, Entrée, Tab, Échap ; nombre de suggestions annoncé après une pause), une région d'état permanente par vue (analyse en cours, choix d'un individu à faire), annonces des ajouts, retraits et bascules ET / OU, tableau avec légende et défilement au clavier, focus visible, cibles de 44 px au moins, mouvement réduit respecté, mise en page par requêtes de conteneur. Le rôle d'un mot reconnu est écrit en texte masqué après lui (lecteur d'écran), une légende repliable donne les couleurs, un mot touché affiche son rôle (le `title` ne se voit pas au doigt).

Téléphone (L84, revue mobile `journal/L83/revue-mobile.md`) : rien ne dépasse le composant à 320 px (boîtes guidées en `minmax(0,1fr)`, retrait réduit) ; résultats en cartes ; suggestions au-dessus du champ quand le clavier virtuel manque de place (`visualViewport`), champ remonté au focus au doigt ; réglages du direct repliés ; aide clavier masquée au doigt ; éditeur SPARQL à 16 px (pas de zoom d'iOS), SPARQL produit en `<pre>` focalisable ; barre d'exécution collante en mode guidé (`env(safe-area-inset-bottom)`) ; focus jamais perdu après une action guidée (premier champ du nouveau critère, critère précédent après un retrait, « Ajouter un critère » après le choix de la classe) ; « Réessayer » après un échec du vocabulaire ; échec du presse-papiers affiché.

## Sécurité {#securite}

| Règle | Où |
|---|---|
| Aucun HTML injecté : textes, libellés, valeurs et IRI rendus comme texte ; aucune IRI en lien | rendu React, `qgi/packages/ui/src/results.ts`, test `bundle.test.ts` |
| Aucune évaluation dynamique dans le bundle (`eval`, `new Function`) | `qgi/packages/ui/test/bundle.test.ts` |
| CSP stricte possible : `script-src 'self'`, `style-src 'self'` (feuille construite, aucun style en ligne posé par attribut, y compris quand on tape sur une sélection dans CodeMirror) | démonstration servie avec cette politique, recettes L83 et L84 sans violation |
| Lecture seule contrôlée avant tout appel, `SERVICE`, `FROM`, `FROM NAMED` et échappements `\u` hors chaîne refusés (SEC-L83-03) | `qgi/packages/ui/src/run.ts::Runner` (`queryForm` du cœur) |
| Politique d'endpoints fournie par l'hôte, jamais par la configuration (SEC-L83-01, contrat 0.4.0) | `adapters.ts` (`endpointPolicy`), `config.ts`, `run.ts` |
| Jetons de thème en liste blanche par grammaire (SEC-L83-02) | `qgi/packages/ui/src/theme.ts::safeTokenValue` |
| En-têtes de colonnes nettoyés et bornés à 200 caractères, marques invisibles et bidirectionnelles remplacées (SEC-L83-04, 05) | `run.ts::normalizeResult`, `results.ts::safeText` |
| Configuration sans secret, refusée en entier si invalide | `config.schema.json`, `qgi/packages/ui/src/config.ts::readConfig` |
| Événements sans ligne de résultat ni texte distant | `qgi/packages/ui/src/events.ts` |
| Données de l'hôte non fiables (individus, résultats, bibliothèque, sorties, valeurs) bornées et nettoyées | `individuals.ts`, `run.ts::normalizeResult`, `library.ts`, `hostout.ts`, `values.ts` |
| Copie tabulée sans formule de tableur (CWE-1236) | `qgi/packages/ui/src/results.ts::toTsv` |
| Serveur de démonstration : échappement `%` mal formé → 404 (SEC-L83-06) | `scripts/serve-demo.mjs` |

À savoir pour l'hôte :

- Le Shadow DOM isole les styles, pas la sécurité : le script de la page hôte peut lire le composant.
- `qgi-query-change` (comme tous les événements `qgi-*`, `composed`) expose à tout script de la page le texte saisi, l'arbre et le SPARQL produits (bornés). C'est voulu par le contrat ; une page qui charge des scripts tiers les leur montre.
- Sans feuilles construites (`adoptedStyleSheets`), le composant se replie sur un élément `<style>` dans son Shadow DOM : la CSP doit alors autoriser `style-src 'unsafe-inline'`. Tous les navigateurs actuels ont les feuilles construites ; À VÉRIFIER sur les navigateurs visés par l'hôte.
- Le mot clé `FROM` est refusé par le cœur même vers le triplestore d'OntoForge, qui l'accepte (sans accès réseau) : écart voulu.

## Taille {#taille}

Mesurée le 2026-12-20 par `npm run size` (esbuild 0.21.5, minifié, ESM, React 18 et le cœur compris) :

| Fichier | Minifié | gzip | brotli |
|---|---|---|---|
| L83 : `dist/qgi-view.js` | 369,3 Kio | 116,8 Kio | 101,0 Kio |
| L84 : `dist/qgi-view.js` (complet, CodeMirror compris) | 742,5 Kio | 237,5 Kio | 203,4 Kio |
| L84 : `dist/qgi-view-lite.js` (sans CodeMirror) | 415,8 Kio | 130,2 Kio | 112,7 Kio |
| L84 : `dist/split/qgi-view.js` + éditeur chargé au premier SPARQL libre | 415,0 + 325,1 Kio | 129,9 + 106,1 Kio | 112,1 + 91,8 Kio |
| 21/12 (après L96) : complet ; léger ; découpé + éditeur | 751,8 ; 425,1 ; 424,3 + 325,1 Kio | 241,0 ; 133,6 ; 133,3 + 106,1 Kio | 206,4 ; 115,3 ; 115,0 + 91,8 Kio |

CodeMirror pèse environ 325 Kio minifiés ; les compléments L84 hors éditeur environ 46 Kio. La variante livrée par défaut est le fichier complet (D-L84-01, confirmée par Jerem le 21/12). Répartition L83 : React et React DOM 137,7 Kio minifiés, le cœur et ses schémas 138,9 Kio.

## Démonstration {#demo}

`npm run build` puis `npm run demo` (dans `qgi/packages/ui`, port `QGI_DEMO_PORT`, 5183 par défaut) : http://127.0.0.1:5183/demo/. Vocabulaire automaint, individus des fixtures L75, requêtes prédéfinies d'exemple, deux endpoints `host` simulés. L'exécuteur simulé rejoue les comptes et la première colonne des fixtures (`qgi/fixtures/`) ; une requête hors de ces jeux rend un tableau vide. Paramètres d'adresse : `lang` (`fr`, `en`), `scheme` (`light`, `dark`, `auto`), `scenario` (`default`, `ambiguous`, `hostile`), `bundle` (`full` par défaut, `lite`, `split` : variantes de D-L84-01).

## Tests {#tests}

| Commande | Contenu |
|---|---|
| `npm test` (dans `qgi/`) | cœur (310 tests) puis composant (108 tests), aucun `todo` |
| `npm test` (dans `qgi/packages/ui`) | build, puis contrats (configuration, événements), i18n, thème, édition guidée (aller-retour des 17 arbres L69 au caractère près), individus L75, exécution, bundle, compléments L84, tests d'attaque de la revue de sécurité L83 (`secu_l83_attaques.test.ts`, actifs depuis L84) et L84 (`secu_l84_attaques.test.ts`), lecture surlignée (L95) |
| `QGI_DEMO_PORT=5984 node test/secu_l83_browser.test.mjs` (dans `qgi/packages/ui`) | attaques dans Chromium (XSS, CSP, jetons, événements, stockage, secret, gros résultat, adaptateur hostile) ; `test/secu_l84_browser.test.mjs` pour celles de L84 |
| `node tools/recette/l83_qgi_view.mjs` | recette Playwright L83 (fr / en, clair / sombre / auto, ordinateur / tablette / téléphone, clavier, isolation des styles, CSP, aucune requête externe, contenus hostiles) ; captures dans `journal/L83/screens/` |
| `node tools/recette/l84_qgi_view.mjs` | recette L84 : contrôles de la revue mobile (rien ne dépasse à 320 et 360 px, cartes et tableau défilant, focus jamais perdu…), variantes de bundle, configuration portant `endpoint_policy` refusée ; captures dans `journal/L84/screens/` |

## Décisions {#decisions}

- D-L70-01 : composant web standard, Shadow DOM, React empaqueté d'abord.
- D-L72-01 : tout le métier dans `@qgi/core`.
- D-L75-01 : individus guidés par la portée, ambiguïtés jamais devinées.
- D-L83-01 (réponses de Jerem le 20/12) : bundle servi par chaque hôte ; composant laissé sur sa branche ; licence pas encore choisie ; migration de l'écran Requêtes d'OntoForge plus tard (`journal/decisions.md`).
- D-L84-01 (confirmée le 21/12) : variante de bundle livrée par défaut = complet, `journal/L84/rapport.md`.
- D-L84-02 (confirmée sur le principe par Jerem le 20/12) : la politique d'endpoints vient de l'hôte par un adaptateur, contrat 0.4.0.

## Pièges et limites {#pieges}

- `config` en propriété l'emporte sur l'attribut ; remettre `config = null` revient à l'attribut.
- Chaque affectation de `.config` remonte le composant : une page qui réaffecte `.config` en réaction à un événement `qgi-*` (par exemple `qgi-ready`) boucle sans fin. Ne réaffecter que sur un changement réel.
- Contrat 0.4.0 : une configuration 0.3.0 qui déclare `endpoint_policy` est refusée en entier ; déplacer la liste dans `registerAdapters(nom, { endpointPolicy })`.
- Le direct exécute la requête de la barre avec les bornes du direct (`limits.live_rows`, `limits.live_timeout_s`) ; « Exécuter » utilise `limits.rows` et `limits.timeout_s`.
- Les icônes et les polices de la page ne traversent pas le Shadow DOM ; la police du composant est héritée (`--qgi-font` pour en changer).
- `contain: layout style` sur l'élément : il crée un bloc conteneur pour les éléments `position: fixed` de son Shadow DOM (d'où l'absence de feuille montant du bas sur téléphone, C7 de la revue mobile).
- Sous 640 px, les résultats s'affichent en cartes par 50 ; « Tableau » rend le tableau entier (défilement horizontal confiné).
- Le bouton d'ajout reste double (« + ET », « + OU ») dans chaque boîte guidée (C5 de la revue mobile, non fait) ; pas de téléchargement CSV (I7, à décider avec un événement ou une option de l'hôte).

## Comment ajouter… {#comment-ajouter}

**…une clé de message.** L'ajouter dans les deux catalogues de `qgi/packages/ui/src/i18n.ts` (mêmes paramètres `{nom}`), l'utiliser par `t('qgi.…')` ; `test/i18n.test.ts` vérifie la parité et la présence des clés utilisées.

**…une variable de thème.** L'ajouter à `TOKENS` (valeurs claire et sombre, `kind` : `color`, `length` ou `font`, qui fixe la grammaire acceptée depuis la configuration), l'utiliser dans `qgi/packages/ui/src/styles.ts` seulement pour une couleur, un rayon, une police ou une taille ; la documenter ci-dessus.

**…un appel à un adaptateur.** Décrire la méthode dans `qgi/contracts/adapters.md`, la rendre facultative, traiter l'absence et l'annulation (`AbortSignal`), borner et nettoyer la réponse comme `normalizeResult`.

**…un écran ou un mode.** Un mode s'ajoute d'abord au contrat (`modes` de `config.schema.json`, `mode` de `events.schema.json`), puis comme vue dans `qgi/packages/ui/src/ui/` branchée dans `App.tsx` ; le métier reste dans le cœur.

**…une vérification de recette.** L'ajouter dans `tools/recette/l84_qgi_view.mjs` (fonction `ok`, assertion), avec une capture si l'écran change ; `l83_qgi_view.mjs` reste la recette de base.
