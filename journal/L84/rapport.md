# L84 : compléments de `<qgi-view>` et corrections des revues L83 (rapport, devfront, 20/12)

Branche `lot/L83-qgi-view` (worktree `/home/claude/wt/L83`), suite de L83. Rien de poussé, aucun merge dans `main`. Revues fusionnées depuis `revue/L83` (non modifiée). L'application OntoForge (front) ne change pas ; le backend change a minima pour le contrat 0.4.0 (voir 3).

## 1. Livré {#livre}

| Livrable | Commit | Chemin |
|---|---|---|
| Compléments L84 (agent précédent) : éditeur SPARQL CodeMirror 6, résultats gardés, « Aller à la recherche guidée » (`stepsToLogic` du cœur), sorties de l'hôte, valeurs proposées, bibliothèque, aperçu en graphe, builds complet / léger / découpé | e90c4b4 | `qgi/packages/ui/src/`, `qgi/packages/core/src/logicform.ts`, `sparqlhints.ts` |
| Travail non commité de l'agent précédent, relu puis gardé : démo `?bundle=lite|split`, résultats simulés des arbres convertis, frappe sur sélection sans style en ligne, correctif `setMount(() => m)` (une fonction passée seule à `useState` était appelée comme mise à jour) | 985201d | `demo/demo.js`, `scripts/build.mjs`, `src/editor/sparql.ts`, `src/ui/SparqlEditor.tsx` |
| Corrections de sécurité SEC-L83-01 à 06, contrat 0.4.0 | c02ad27 | cœur, composant, contrats, fixtures, backend a minima |
| Corrections de la revue mobile, recette L84 | 0c84fbb | `src/styles.ts`, `src/ui/*.tsx`, `tools/recette/l84_qgi_view.mjs` |
| Route des individus (L75) du proxy hôte, reprise de `main` (f861d3f, docs seules) | cherry-pick | `qgi/contracts/host-proxy*.md` |
| Docs fr / en | ce commit | `qgi/packages/ui/README*.md`, `qgi/packages/core/README*.md`, `qgi/contracts/adapters.md`, `host-proxy*.md`, `docs/qgi/ARCHITECTURE*.md` (Versions, menaces), `docs/qgi/CHANGELOG*.md`, `docs/guide/CHANGELOG*.md` |

## 2. Corrections des revues {#corrections}

| Constat | Statut | Où |
|---|---|---|
| SEC-L83-01 liste blanche portée par `config` | corrigé : politique de l'hôte (adaptateur `endpointPolicy`, jeu de l'exécuteur), `endpoint_policy` refusée dans la configuration, `$defs/endpoint_policy`, contrat 0.4.0 ; `EndpointRegistry.from(…, { policy })` ; doc : l'`AuthProvider` contrôle `ctx.origin` | `adapters.ts`, `config.ts`, `run.ts`, `endpoints.ts`, `config.schema.json`, `adapters.md` |
| SEC-L83-02 filtre de thème en liste noire | corrigé : grammaire en liste blanche par jeton (`color`, `length`, `font`) | `theme.ts` |
| SEC-L83-03 `SERVICE`, `FROM`, `\u` | corrigé : refus par `queryForm` (`SERVICE` : même code 403 / `read-only` et même message que `localstore/runner.py::guard`) ; contrôle `guard` dans `compare_ts_py.mjs` : 0 écart non attendu, 2 connus (`FROM` accepté par le triplestore local) | `protocol.ts`, `test/l84_secu.test.ts`, `qgi/tools/py_ref.py` |
| SEC-L83-04 en-têtes bruts | corrigé : `safeText`, 200 caractères, doublons suffixés, `defineProperty` | `run.ts::normalizeResult` |
| SEC-L83-05 marques invisibles | corrigé : LRM, RLM, ALM, ZWSP, U+2028, U+2029, BOM, U+2060 à U+2064, U+180E (ZWJ et ZWNJ gardés : écriture) | `results.ts` |
| SEC-L83-06 `decodeURIComponent` | corrigé : 404 | `scripts/serve-demo.mjs` |
| Doc : `qgi-query-change`, repli `<style>`, boucle `.config` | fait | README du composant, sections Sécurité et Pièges |
| Tests d'attaque de la revue | 6 `todo` passés actifs ; navigateur : tous les contrôles passent (politique déplacée dans l'adaptateur) | `secu_l83_attaques.test.ts`, `secu_l83_browser.test.mjs` |
| B1 recherche guidée rognée | corrigé (`minmax(0,1fr)`, `min-width:0`, retrait réduit, `contain: layout style`) ; contrôle 320 et 360 px | `styles.ts`, recette L84 |
| B2 tableau illisible | corrigé : cartes sous 640 px (50 puis « Afficher plus »), bascule « Tableau », colonnes de 8 rem, défilement horizontal confiné, pas de `max-height` | `Results.tsx`, `styles.ts` |
| I1 suggestions sous le clavier | corrigé : `min(320px, 40dvh)`, au-dessus du champ si `visualViewport` manque de place, champ remonté au focus au doigt | `Combo.tsx`, `SearchMode.tsx` |
| I2 focus perdu | corrigé pour classe racine, ajout (critère, condition, groupe), retrait, groupe, dégroupe, menu fermé, déplacements, colonnes, « Recommencer » | `GuidedMode.tsx` |
| I3 homonymes | corrigé : IRI abrégée sous les libellés en double, annonce par la région d'état | `SearchMode.tsx` |
| I4 bordures pâles | corrigé : `--qgi-border-strong` (4,60:1 clair, 5,15:1 sombre) | `theme.ts`, `styles.ts` |
| I5 zoom d'iOS | corrigé : éditeur à 16 px sous 640 px, SPARQL produit en `<pre tabindex=0>` ; éditeur en lecture seule sur téléphone : non fait (option) | `CodeOut.tsx`, `styles.ts` |
| I6 barre chargée | corrigé : « Réglages » repliés sous 640 px, aide clavier masquée au doigt, état des résultats sous la lecture | `SearchMode.tsx` |
| I7 régressions face à OntoForge | barre d'exécution collante (guidée), échec du presse-papiers affiché ; reste : CSV (à décider : événement ou option de l'hôte) | `GuidedMode.tsx`, `Results.tsx` |
| I8 rôle des mots | corrigé : texte masqué, légende repliable, détail au toucher | `SearchMode.tsx` |
| C1 onglets | fait (libellés courts sous 400 px) | `App.tsx` |
| C2 « Réessayer » | fait | `App.tsx` |
| C3 deux « Exécuter » | bouton nommé fait ; zone de résultats unique : non fait | `Predefined.tsx` |
| C4 annonces | fait (région permanente, compte des suggestions après 500 ms) | `SearchMode.tsx`, `Combo.tsx` |
| C5 un seul « Ajouter » | non fait (changement d'interaction à valider) | |
| C6 vide du formulaire | fait | `styles.ts` |
| C7 feuille montant du bas | non fait : `contain: layout` fait de l'élément le bloc conteneur des `position: fixed` | |

Les trois mesures de la recette de revue sont des contrôles de `tools/recette/l84_qgi_view.mjs` (rien ne dépasse à 320 / 360 px ; cartes ou tableau défilant sans défilement imbriqué ; focus jamais sur `<body>`).

## 2 bis. Seconde revue de sécurité (`journal/securite/revue-L84/`, non public) {#secu-2}

| Constat | Statut | Où |
|---|---|---|
| SEC-L84-01 mot nu suivi d'un point | corrigé : `scan` ne garde plus `.` dans un mot nu ; requêtes ajoutées au test du cœur et à `GUARD_VECTORS` de `compare_ts_py.mjs` (0 écart non attendu, 2 connus) ; les requêtes de la bibliothèque passent par le test des fixtures | `protocol.ts`, `l84_secu.test.ts`, `compare_ts_py.mjs` |
| SEC-L84-02 texte non filtré, marques invisibles | corrigé : `safeText` sur IRI et libellés du graphe, valeurs proposées, noms et descriptions de la bibliothèque, libellés et notes des sorties de l'hôte ; filtre étendu (ZWNJ et ZWJ gardés) | `results.ts`, `Results.tsx`, `ProposedValues.tsx`, `values.ts`, `library.ts`, `hostout.ts` |
| SEC-L84-03 `auth_ref` sur http | corrigé : le cœur refuse l'endpoint (`/auth_ref`) ; doc : l'`AuthProvider` contrôle aussi le schéma de `ctx.origin` | `endpoints.ts`, README |
| Doc : fragment du bundle découpé sans intégrité | fait (README fr / en) | `qgi/packages/ui/README*.md` |
| `?bundle=` de la démo | fait : `Object.hasOwn` | `demo/demo.js` |
| Tests d'attaque de la seconde revue | 3 `todo` actifs (un défaut du test corrigé : `undefined` comparé à `false`) ; navigateur : tous les contrôles passent, graphe compris | `secu_l84_attaques.test.ts`, `secu_l84_browser.test.mjs` |

Vérifications : `npm test` cœur 290/290, composant 106/106 ; `compare_ts_py.mjs` 0 écart non attendu ; `export_fixtures.py --check` à jour ; tests navigateur L83 et L84 ; recettes L83 42/42 et L84 37/37 ; `frontend` tests et build ; backend `l70 or l74 or l75 or docs` 1054 réussis, 5 xfail connus.

## 3. Contrat 0.4.0 et backend {#contrat}

D-L84-02 (confirmée sur le principe par Jerem le 20/12) : la politique d'endpoints vient de l'hôte par un adaptateur. Changements : `config.schema.json` (`endpoint_policy` déplacée dans `$defs`), `constants.json` et sa copie backend, `CONTRACT_VERSION` (cœur, `export_fixtures.py`, `vocabulary_export.py`, `test_l70_qgi.py`, `adapters.md`), exemples (`config.endpoints.json`, `config.ontoforge.json`), fixtures régénérées (seule la version change). Backend a minima : `GET …/query/qgi-config` rend `contract_version: "0.4.0"` sans `endpoint_policy` (tous ses endpoints sont `host`) ; `instance_config.py` valide la clé de la configuration d'instance contre `$defs/endpoint_policy` ; test ajouté dans `test_l74_predefined_routes.py`. Rien n'est élargi. Compatibilité : une configuration 0.3.0 sans `endpoint_policy` reste acceptée ; avec, elle est refusée avec le chemin.

## 4. Poids {#poids}

| Fichier | L83 | L84 (minifié / gzip) |
|---|---|---|
| `dist/qgi-view.js` (complet) | 369,3 / 116,8 Kio | 742,5 / 237,5 Kio |
| `dist/qgi-view-lite.js` (sans CodeMirror) | — | 415,8 / 130,2 Kio |
| `dist/split/qgi-view.js` + éditeur à la demande | — | 415,0 / 129,9 Kio + 325,1 / 106,1 Kio |

## 5. Vérifications {#verifications}

| Commande | Résultat |
|---|---|
| `cd qgi && npm ci && npm test` | cœur 289 / 289, composant 91 / 91, aucun `todo` |
| `node qgi/tools/compare_ts_py.mjs` | 0 écart non attendu, 2 connus (`FROM`) |
| `QGI_DEMO_PORT=5183 node tools/recette/l83_qgi_view.mjs` | 42 / 42 (trois passages) |
| `QGI_DEMO_PORT=5184 node tools/recette/l84_qgi_view.mjs` | 37 / 37 |
| `QGI_DEMO_PORT=5984 node qgi/packages/ui/test/secu_l83_browser.test.mjs` | tous les contrôles passent |
| `cd frontend && npm test && npm run build` | 183 / 183, build vert, aucun fichier du front modifié |
| `python3 qgi/tools/export_fixtures.py --check` | « Fixtures à jour. » |
| `cd backend && pytest tests/test_l70_qgi.py tests/test_docs_bilingual.py` + L74 / L75 (`test_l74_*`, `test_l75_*`) | verts |

## 6. Défaut trouvé et corrigé {#defauts}

La parade de l'agent précédent contre le `<span style>` de Chrome (frappe sur une sélection dans CodeMirror) ne couvrait pas une sélection posée par script avant que CodeMirror ne la lise : violation CSP intermittente de la recette L83 (6 à 9 fois sur 12 en sonde, déjà présente avant L84). Corrigé : repli sur la sélection du DOM (`root.getSelection`) ; 0 sur 12.

## 7. Limites et À VÉRIFIER {#limites}

- Pas de WebKit ni d'appareil réel ; clavier virtuel simulé ; `(pointer: coarse)` de l'émulation Chromium non vérifié pour l'aide clavier (À VÉRIFIER sur téléphone).
- Repli `<style>` sans feuilles construites : exige `'unsafe-inline'` (À VÉRIFIER sur les navigateurs visés par un hôte).
- Prise en charge de `src()` (CSS Values 5) : sans objet désormais (refusé par la grammaire).
- Reste de la revue mobile : C5, C7, CSV (I7), zone de résultats unique (C3), éditeur en lecture seule sur téléphone (I5, option).
- Une cellule ou un en-tête nettoyé montre `�` à la place d'une marque invisible (voulu : visible plutôt que muet).

## 8. Décisions {#decisions}

**D-L84-01 (À CONFIRMER) : quel bundle livrer par défaut ?**

| Choix | Pour | Contre |
|---|---|---|
| A. Découpé (recommandé) | 130 Kio gzip au chargement, éditeur (106 Kio) seulement au premier SPARQL libre, même fonctions | deux fichiers à servir (même dossier) |
| B. Complet | un seul fichier, tout disponible hors ligne | 237,5 Kio gzip à chaque chargement |
| C. Léger | 130 Kio gzip, un seul fichier | SPARQL libre en zone de texte (ni coloration ni autocomplétion) |

**D-L84-02 (confirmée sur le principe par Jerem le 20/12)** : politique d'endpoints fournie par l'hôte, contrat 0.4.0 (voir 3).
