verdict: KO

Relecteur : devfront. Lecture de `frontend/src/screens/workshop/*`, `App.tsx`, `Shell.tsx`, i18n fr/en, `workshop.css`, recette. Exécuté : `npm test` (36 passés), `npm run build` (OK), `tools/recette/l57_atelier.mjs` (tout OK, ports 8971/4971), `tools/recette/l40_partage.mjs` (vert, ports 8972/4972) ; captures réécrites par les recettes restaurées (`git checkout`), arbre propre. Essais hors dépôt (`/tmp/secu-l57`, navigateur, ports 8983/8984) : premier chargement de la projection coupé, flux refusé en 429, coupure réseau, démontage.

bloquants:
  - [Projection.tsx:20-27, 52 ; Workshop.tsx:46-52] Aucune reprise si le premier chargement échoue. Le flux ne démarre qu'une fois `last_event_id` connu (`started = after !== undefined`) et `load()` / `reload()` ne sont jamais relancés : l'écran reste sur « Serveur injoignable » jusqu'à F5 (essai : première requête `…/projection` coupée, 9 s plus tard toujours une seule requête). Même défaut sur le poste du BA et la vue participant (message d'erreur sans bouton ni nouvel essai). Sur un écran projeté sans surveillance, c'est le cas qui compte. → réessayer le chargement initial avec attente croissante (2, 5, 10 s) tant que l'écran est monté, et démarrer le flux dès le premier succès ; bouton « Réessayer » en secours.
  - [Projection.tsx:23, Workshop.tsx:46-50] Un rechargement qui échoue après le premier succès est silencieux : `err` est posé mais seul `err && !view` / `!data` l'affiche, l'écran garde des données périmées sans le dire. → afficher un bandeau « données peut-être périmées » (role=status) et relancer au prochain événement ou au bout de quelques secondes.

non-bloquants:
  - [Workshop.tsx:78-84] `act()` recharge l'atelier et la file (2 GET) après chaque écriture, contrairement au point 6 de L56 (« le poste du BA ne recharge rien pour ses propres écritures »). `scribeNeedsReload` est donc contourné pour le scribe. Acceptable au MVP ; sinon appliquer la réponse localement.
  - [live.ts:52 et `onerror`] Badge « direct » reste vert pendant une coupure réseau (essai hors ligne : `ws-live live` avant et pendant). → sur `onerror` avec `readyState === 0`, passer à `connecting`.
  - [Workshop.tsx:60-66] Battement du bail : la fenêtre de conflit globale peut encore s'ouvrir si une autre écriture passe entre `loadProject` et `claim` ; le point 4 (recharger en silence sur 409 `conflict` puis réessayer une fois) n'est gérée que pour `scribe_busy`.
  - [live.ts:25-33, 44-50] Un sondage en vol qui se termine après le démontage appelle encore `cb` (et donc `batch.push()`, déjà annulé) : minuteur orphelin et `setState` après démontage. → tester `dead` après l'`await` de `wapi.poll`.
  - [Workshop.tsx] Décalage d'horloge : la vue chargée ne fixe pas `offset` (la projection le fait, pas le poste du BA ni le participant) : minuteur faux jusqu'au premier `tick` (≤ 15 s) si l'horloge locale diffère.
  - [Workshop.tsx:35, Projection.tsx:15] `useNow(1000)` à la racine refait le rendu de tout l'écran (glossaire, listes, carte SVG) chaque seconde ; avec 2 000 termes c'est lourd. → un `useNow` dans `<Timer>` seulement. La disposition dagre est recalculée à chaque rechargement car `map` change d'identité : mémoriser sur une clé JSON des nœuds et liens. Un libellé d'un seul mot de 120 caractères donne un nœud de 1 350 px (`wrapLabel` ne coupe pas les mots).
  - [Projection.tsx ConceptMap] `isNew` est lu au rendu puis `seen` est mis à jour dans un effet : au rendu suivant (≤ 1 s, à cause de `useNow`) la classe `new` disparaît, ce qui peut couper l'animation de tracé d'un lien (0,9 s). La transition `stroke-dashoffset` de l'anneau n'est pas coupée par `prefers-reduced-motion`.
  - Accessibilité : (1) `<li role=option tabIndex=0>` pour chaque terme : tous dans l'ordre de tabulation, pas de flèches ; (2) `aria-live="polite"` sur `ws-now` (participant) et sur la liste des questions projetée englobe des compteurs qui changent à chaque vote : annonces bruyantes → limiter la région au texte du terme ; (3) `prompt()` pour la raison d'un rejet et `confirm()` pour la suppression : boîtes natives, non traduites par le style de l'application ; (4) contrastes vérifiés sur les jetons (`--muted` sur `--panel` / `--panel2`, clair et sombre : ≥ 5:1) : rien à signaler ; `prefers-reduced-motion` coupe bien les animations des arrivées et de la carte (recette).
  - i18n : parité fr/en complète (350 clés `ws.*`, mêmes paramètres, clés dynamiques toutes présentes). Pluriels absents : « 1 participants », « 1 termes », « 1 validés », « 1 votes +1 » ; `ws.w.mustN` fr « indisp. » abrégé. `tr()` substitue les paramètres l'un après l'autre : une valeur contenant `{autre}` est substituée à son tour (texte seul, sans danger).
  - Qualité : `Workshop.tsx` a un `if` vide (`scribe.changed`) ; `REACT_ICON` et `hhmm` exportés de `BaDesk.tsx` et importés ailleurs (→ `common.tsx`) ; `as never` dans `Setup` ; `Take(true)` proposé à tout éditeur alors que seul le propriétaire peut forcer (le serveur répond 409, le message passe) ; `scribe_busy` affiche « alice tient la saisie » même quand c'est son propre autre onglet. Les clés `index` sur les avatars.
  - Tests : 14 tests purs (minuteur, flux, batcher, erreurs, parité) : bons. Non couverts : le hook `useLive` (repli en sondage, `bye`, `reset`, essai de flux après 3 min), le chargement initial en échec, `scribe_lost`. La recette ne force ni le 429 ni la coupure (j'ai vérifié le repli en sondage à la main : mise à jour reçue en 1 s, badge `poll`). Ajouter ces deux cas à la recette.
  - `docs/dev/19` / CHANGELOG : non relus ici (rôle doc).

## Les 14 points de L56
| # | Point | État |
|---|---|---|
| 1 | Siège par onglet (`sessionStorage`, en-tête sur GET et écritures) | fait (`wapi.ts`) |
| 2 | `X-OntoForge-Load` | fait ; conflit 409 hors battement : fenêtre globale, voulu |
| 3 | Prendre la main, `scribe_busy` / `lost` / `required` | fait ; deux nuances ci-dessus |
| 4 | Battement après 10 min | fait, reprise sur 409 partielle |
| 5 | Flux : `addEventListener`, `tick`, `reset`, `bye`, CLOSED → sondage, essai à 3 min, `close()`, un flux par onglet | fait (vérifié : un flux, aucune requête après démontage) ; chargement initial en échec : bloquant |
| 6 | Regroupement 300-500 ms | fait ; le scribe recharge ses propres écritures (`act`) |
| 7 | Minuteur recalculé, `+mm:ss` | fait ; décalage initial non posé hors projection |
| 8 | Promotion et erreurs | fait |
| 9 | Participants : 429, `already_voted`, compteur | fait |
| 10 | Erreurs par `code`, table, corps | fait (test contre `messages.py`) |
| 11 | Client `wapi.ts` + test pur | fait |
| 12 | Projection lecture seule, sans IRI | fait |
| 13 | HTTP/1.1 : 6 connexions | à vérifier à la démo (inchangé) |
| 14 | Accès sans compte | hors lot |

skill: skills/recette-playwright-par-lot : « tester le chargement initial en échec (route coupée une fois) et le 429 sur le flux » ; skills/technical-documentation : « un écran qui attend un identifiant du serveur pour démarrer son flux doit réessayer le premier chargement ».
