# @qgi/ui : composant web `<qgi-view>` {#qgi-ui}

L'écran Requêtes d'OntoForge dans un composant web : barre de recherche, recherche guidée, SPARQL libre, Devinette, résultats en tableau, en cartes ou en graphe. **Il n'y a pas deux écrans** : le composant embarque le code de `frontend/src/screens/queries/` (décision D-L99-04). Une correction faite dans OntoForge arrive dans le paquet à la construction suivante.

Tout le métier (phrase, arbre, SPARQL, autocomplétion, Devinette) vient de `@qgi/core`. Ce paquet ajoute le Shadow DOM, l'initialisation, les adaptateurs et un routeur qui répond à l'écran à la place du serveur d'OntoForge.

## Rôle et périmètre {#role}

| Partie | D'où elle vient |
|---|---|
| Onglets, barre de recherche, phrase guidée, Devinette, résultats, éditeur | OntoForge, `frontend/src/screens/queries/` ; entrée `embed.tsx` |
| Couleurs, formes, mise en page | OntoForge, `design/tokens.css` et feuilles de l'écran, réécrites à la construction |
| Textes de l'écran | OntoForge, `i18n/fr.json` et `en.json`, réduits aux clés employées |
| Réponses aux appels de l'écran | ici, `src/host/backend.ts` |
| Initialisation, erreurs, configuration, événements | ici |
| Traductions Cypher, Curiosity, GraphQL | l'adaptateur `translator` de l'hôte ; absentes sans lui |

## Fichiers {#fichiers}

| Fichier | Rôle |
|---|---|
| `src/mount.ts` | `mountQgi` : une adresse suffit |
| `src/element.ts`, `src/index.ts` | élément `<qgi-view>`, exports publics |
| `src/ui/App.tsx`, `src/ui/Init.tsx` | initialisation, erreurs, puis écran d'OntoForge |
| `src/host/backend.ts` | les routes `/api/projects/<pid>/query/…` servies dans la page |
| `src/host/http.ts`, `api.ts`, `size.ts`, `krakie.ts`, `PlainEditor.tsx` | remplaçants de cinq modules d'OntoForge (réseau, types d'API, largeur, images, éditeur du bundle léger) |
| `src/host/host.css` | styles propres au composant |
| `scripts/studio.mjs` | greffon esbuild : branche les remplaçants, réécrit les feuilles, réduit icônes et textes |
| `src/run.ts` | exécution en lecture seule, erreurs à code stable |
| `src/individuals.ts`, `library.ts`, `values.ts`, `hostout.ts`, `results.ts` | données de l'hôte relues, bornées, nettoyées |
| `src/config.ts`, `adapters.ts`, `events.ts`, `theme.ts`, `i18n.ts` | configuration, adaptateurs, événements, variables de thème, textes de l'initialisation |

## Flux {#flux}

```mermaid
sequenceDiagram
  participant E as Écran d'OntoForge
  participant B as Backend (dans la page)
  participant C as @qgi/core
  participant S as Source SPARQL
  E->>B: POST query/search/live
  B->>C: parse(phrase, vocabulaire)
  B->>S: SPARQL en lecture seule (Runner)
  S-->>B: lignes
  B-->>E: même forme que le serveur d'OntoForge
```

Chaque instance a une clé (`pid`) neuve à chaque vocabulaire : rien ne passe d'une source à l'autre.

## Intégration {#integration}

Usage courant : `mountQgi`, décrit dans le README du paquet `qgi`. Un hôte qui a ses propres services enregistre des adaptateurs :

```js
import { registerAdapters } from 'qgi'
registerAdapters('app', {
  vocabulary: { load: async () => (await fetch('/api/vocabulary')).json() },
  executor: { kind: 'sparql', run: (query, { limit, timeoutMs, signal }) => proxy.run(query, { limit, timeoutMs, signal }) },
})
const view = document.createElement('qgi-view')
view.config = { contract_version: '0.4.0', providers: { vocabulary: 'app', executor: 'app' }, languages: { ui: 'fr', labels: 'fr' } }
document.querySelector('#requetes').append(view)
```

| Entrée ou sortie | Forme |
|---|---|
| `config` | `qgi/contracts/config.schema.json` ; invalide : aucune partie appliquée |
| `registerAdapters(nom, …)` | `qgi/contracts/adapters.md` |
| Événements `qgi-*` | `qgi/contracts/events.schema.json` |
| `element.open({ text } \| { tree } \| { sparql } \| { mode })` | ouvre dans le bon onglet ; `text` est exécuté |

Adaptateur `i18n` : ses clés sont aussi celles de l'écran (`q.run`, `qs.ph`…).

## Librairies {#librairies}

React 18.3.1, CodeMirror 6, cytoscape 3.30.2 : mêmes versions que le frontend d'OntoForge, vérifiées par un test. Font Awesome Free 7.3.1 (police réduite, SIL OFL 1.1) et `subset-font` 2.10.0 à la construction seulement.

## État et données {#etat}

Vocabulaire, individus chargés et tables de la Devinette restent en mémoire, par instance. Le navigateur ne garde que l'état replié des panneaux. Ni question, ni résultat, ni adresse n'y sont écrits.

## Thème {#theme}

`src/theme.ts::TOKENS` associe chaque variable publique à une variable de `tokens.css`. Les valeurs par défaut sont lues dans OntoForge à la construction. Depuis la configuration, une valeur n'est acceptée que si elle suit la grammaire du jeton (SEC-L83-02).

## Accessibilité {#accessibilite}

Celle de l'écran d'OntoForge : onglets et combobox ARIA, clavier, cibles de 44 px au doigt, mouvement réduit. La version téléphone suit la largeur du composant (700 px), pas celle de la fenêtre.

## Sécurité {#securite}

| Règle | Où |
|---|---|
| Aucun HTML injecté, dans le composant comme dans l'écran embarqué | `test/secu_l83_attaques.test.ts` suit les fichiers réellement livrés |
| Aucune évaluation dynamique, aucun appel direct au serveur d'OntoForge dans le bundle | `test/bundle.test.ts`, `scripts/studio.mjs` |
| Lecture seule avant tout appel ; `SERVICE`, `FROM` refusés | `src/run.ts` |
| Le texte d'erreur d'une source n'est jamais affiché ni émis | `src/host/backend.ts` |
| Politique d'endpoints fournie par l'hôte, jamais par la configuration (SEC-L83-01) | `adapters.ts`, `run.ts` |
| Export CSV sans formule de tableur (CWE-1236) | `Results.tsx` d'OntoForge |
| CSP : `script-src 'self'`, `style-src 'self'`, `img-src data:` | `test/studio_browser.test.mjs` |

Le Shadow DOM isole les styles, pas la sécurité : un script de la page peut lire le composant et ses événements.

## Taille {#taille}

| Fichier | Minifié | gzip |
|---|---|---|
| `qgi-view.js` | 1 489 Kio | 455 Kio |
| `qgi-view-lite.js` (éditeur en zone de texte) | 1 078 Kio | 319 Kio |

cytoscape (aperçu en graphe) pèse 370 Kio minifiés, la mascotte 140, React 134.

## Démonstration {#demo}

`npm run demo` : http://127.0.0.1:5183/demo/, données simulées. Paramètres : `lang`, `scheme`, `scenario` (`default`, `ambiguous`, `hostile`), `bundle` (`full`, `lite`, `split`). Le portail d'exemple, avec un vrai moteur, est dans `qgi/packages/qgi/demo/`.

## Tests {#tests}

| Commande | Contenu |
|---|---|
| `npm test` | types, build, puis contrats, attaques, bundle et `host.test.ts` : 75 phrases et tous les arbres des fixtures donnent le SPARQL du serveur |
| `QGI_DEMO_PORT=5984 node test/studio_browser.test.mjs` | Chromium : CSP stricte, contenus hostiles, téléphone, bundle léger, isolement de deux configurations |

## Décisions {#decisions}

D-L70-01 (composant web), D-L72-01 (métier dans le cœur), D-L84-01 (bundle complet par défaut), D-L84-02 (politique d'endpoints de l'hôte), D-L99-03 (seuils de taille), D-L99-04 (un seul écran, celui d'OntoForge).

## Pièges et limites {#pieges}

- Réaffecter `config` remonte le composant : ne pas le faire en réaction à un événement `qgi-*`.
- SPARQL libre est masqué sous 700 px, comme dans OntoForge.
- `src/studio.d.ts` décrit à la main les propriétés de `embed.tsx` ; un test compare les noms.
- Un nouvel appel de l'écran à son serveur doit être ajouté à `backend.ts`, sinon il répond 404.

## Comment ajouter… {#comment-ajouter}

**…une fonction à l'écran.** La faire dans OntoForge. Si elle appelle une route nouvelle, ajouter la route à `Backend.route` et un test dans `host.test.ts`.

**…une variable de thème.** L'ajouter à `TOKENS` avec la variable de `tokens.css` qu'elle remplace.

**…un texte.** Dans `frontend/src/i18n/` pour l'écran, dans `src/i18n.ts` pour l'initialisation.
