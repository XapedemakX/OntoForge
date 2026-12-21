# L95 : rapport (devback, 21/12)

Corrections de trois retours de Jerem sur l'écran Requêtes (projet automaint, interface en anglais). Branche `lot/L95-corrections-recherche` (issue de `main` 9823fec). Contrat : `lots/L95.md`. Décisions : D-L95-01 à 03 (`journal/decisions.md`). Défauts relevés hors lot : `journal/L95/defauts.md`. Rien n'est poussé ni fusionné.

## 1. Deux groupes « Brand is one of » reliés par OR

**Cause.** La barre libre produit bien UN filtre `in_values` avec les deux IRI (`VALUES ?brand { am:brand_renault am:brand_toyota }`). C'est la conversion en arbre pour « Reprendre en phrase guidée » (`search.logic_tree`, et son port `logicTree` dans `qgi/packages/core/src/parse.ts`) qui, depuis L69, découpait tout `in_values` de plusieurs individus en un OU de critères à une valeur. L'éditeur guidé affiche chaque critère `in_values` comme une liste à cases : d'où deux listes, une case cochée chacune.

**Correctif (D-L95-01, « un seul groupe coché »).** Une liste d'individus connus reste un seul critère « est l'un de » avec toutes ses valeurs, placé dans le groupe de la variable (`as_values` faux dans l'arbre, comme le fait déjà `logicform.ts`). Les autres cas ne changent pas : valeurs connues + texte libre (L87) = OU entre la liste des connues et un « contient » par inconnue ; textes seuls (L68) = OU de « contient » ; liste niée = gardée telle quelle. Même ensemble de lignes que la barre (vérifié sur un petit graphe rdflib).

Avant / après (« Model made by renault or toyota », individus chargés) :
- avant : `logic.brand = OR[ in_values[renault], in_values[toyota] ]`, SPARQL guidé `FILTER(((?brand IN (am:brand_renault)) || (?brand IN (am:brand_toyota))))` ;
- après : `logic.brand = [ in_values[renault, toyota] ]`, SPARQL guidé `FILTER((?brand IN (am:brand_renault, am:brand_toyota)))`, capture `journal/L95/screens/apres-1-un-groupe.png`.

## 2. « made by » : seul « made » surligné

**Cause.** L'index de la recherche (`search._key`) retire les mots vides des libellés : « made by » a pour clé `("made",)`. `_match` ne couvre donc que le jeton « made » ; « by » (mot vide anglais de `qgi/contracts/constants.json`) garde le rôle `stop` et s'affiche sans couleur. Le cas de l'autocomplétion est le même : elle insère le libellé « made by » (`vocabComplete.applySuggestion`), qui est ensuite analysé comme une phrase tapée. Mêmes effets sur « fabriqués PAR », « HAS model », « assigned TO », « installed IN ».

**Correctif (D-L95-02).** Après l'analyse, `search._extend_labels` (port `extendLabels`) prolonge chaque suite de jetons d'une même entité par les mots vides voisins encore libres qui continuent un de ses termes (libellés de toutes langues, nom local découpé, libellés alternatifs, libellé affiché), comparés mot à mot par `stem` (« built by » continue `madeBy` : « built » et « made » ont la même racine). Affichage seulement : requête, arbre, notes et mots non reconnus sont identiques avec ou sans (`test_extension_is_display_only`). Les deux fronts (`SearchBar.tsx` d'OntoForge, `SearchMode.tsx` de `@qgi/ui`) fusionnent les jetons voisins de même rôle, même IRI et même usage, séparés par des espaces, en une seule marque (`readingSpans`). Classes et valeurs de plusieurs mots (« Vehicle model », « mann filter » pour Mann-Filter) étaient déjà reconnues en une entité ; elles s'affichent maintenant aussi d'un seul tenant. Capture : `journal/L95/screens/apres-2-made-by.png`. Au passage, la lecture d'OntoForge utilise les positions UTF-16 quand l'API les donne (avant : points de code appliqués à une chaîne JavaScript).

## 3. Devinette : « mémoire ou temps CPU plafonnés, code -6 »

**Cause réelle (établie par mesure, pas supposée).**
- Reproduction avec les plafonds de `deploy/cloudrun/env.yaml` (fils du triplestore à 640 Mo, une place) sur les seules données de démo (4 719 triplets) : « Guess it » sur la classe Vehicle échoue (502, code -6) dès la requête de COMPTAGE, VehicleModel passe. Ce n'est donc pas le volume.
- Le fils lancé à la main sur la même base : stderr `terminate called after throwing an instance of 'std::system_error' what(): Resource temporarily unavailable`. Un fil n'a pas pu être créé. `strace` montre environ 170 fils courts lancés à l'OUVERTURE de la base (piles de 8 Mo, threads C++ de RocksDB sans nom : ouverture des fichiers de chaque famille de colonnes), et un `mmap` refusé (ENOMEM) sous `RLIMIT_AS`.
- L'échec est aléatoire et ne dépend pas de la requête : `SELECT ?s WHERE { ?s a am:Vehicle } LIMIT 1` échoue 4 fois sur 12 à 640 Mo ; le comptage sur trois classes 2 fois sur 12 ; à 560 Mo, 6 fois sur 20.
- Ce qui consomme l'espace d'adressage : les arènes de malloc de la glibc, 64 Mo d'ADRESSES réservées par fil qui alloue (jusqu'à 8 par cœur). Pic mesuré à l'ouverture : 549 Mo d'adresses pour 30 Mo résidents. Le « plancher de 576 à 640 Mo » mesuré le 24/11 (env.yaml, chapitre 10) est cette réservation, pas de la mémoire occupée ; le README de déploiement notait déjà des « échecs de création de fils de RocksDB, au hasard ».
- Pourquoi la Devinette : elle lance plusieurs fils par chargement (comptage, pages de 300 individus, paquets de libellés), chacun avec ce risque ; une recherche n'en lance qu'un ou deux.
- Cache et chargement concurrent écartés : le cache de tables (`TableCache`) ne fait aucune requête quand il sert ; deux chargements simultanés passent par une seule place (`ONTOFORGE_LOCAL_STORE_SLOTS=1`), le second reçoit 503 « réessayez », jamais -6 ; un même compte n'a qu'un chargement à la fois par clé (`akinator_load.ensure`).

**Correctifs (D-L95-03), plafonds inchangés.**
1. `localstore/_worker.py::light_malloc` : le fils limite la glibc à deux arènes (`mallopt(M_ARENA_MAX, 2)` par `ctypes`, avant d'ouvrir la base ; sans effet hors glibc). Pic d'adresses 549 → 287 Mo ; 0 échec sur 20 à 480, 560 et 640 Mo (10 sur 10 à 300 et 400 Mo).
2. `localstore/runner.py` : un fils arrêté par ce seul motif (`thread_start_failed` : code -6 et « Resource temporarily unavailable ») est rejoué une fois ; un plafond (signal ou `MemoryError`) lève `endpoint.CappedError` (sous-classe d'`EndpointError`, même statut 502, même message pour les autres écrans).
3. `queries/akinator_load.py::build_table` (« alléger le chargement ») : sur `CappedError`, page réduite de moitié (300 → 25 individus au plus petit), paquet de libellés de cibles réduit de moitié (150 → 20) puis abandonné (nom local affiché) ; au plus petit paquet ou au comptage, arrêt propre `AkinatorError(TOO_HEAVY, 503, "too_heavy")` : « Chargement trop lourd pour la source (mémoire ou temps de calcul plafonnés) : choisissez une classe plus petite ou réessayez. » (anglais dans `api/akinator.py::_EN`). Les libellés des cibles respectent aussi le délai de 25 s.

Je n'ai pas réduit les colonnes (12 attributs, 8 relations) ni la page de départ : la mesure montre que ni la taille des pages ni le nombre de colonnes ne causent l'arrêt ; les réduire aurait appauvri les questions sans effet sur la cause.

**Reproduction par test.** `backend/tests/test_l95_akinator_load.py` charge un jeu automaint gonflé (3 100 véhicules, environ 45 000 triplets avec l'ontologie, sous le plafond de 50 000) sous les plafonds de Cloud Run et lance 25 comptages : sans le correctif (vérifié en neutralisant `light_malloc` et le rejeu), le test échoue sur `CappedError ... code -6` ; avec, il passe. Trois classes de la Devinette (Vehicle, MileageReading, Customer) se chargent, ou s'arrêtent avec `too_heavy`, jamais le code brut.

## Vérifications

| Vérification | Résultat |
|---|---|
| `cd frontend && npm test && npm run build` | 207 passés ; build OK |
| `cd qgi && npm ci && npm test` | cœur 306 passés ; ui 108 passés |
| `python3 qgi/tools/export_fixtures.py --check` | fixtures à jour (régénérées : `free-sentences.automaint.json`, `individuals.automaint.json` ; SPARQL inchangé, seuls arbres et rôles de jetons changent) |
| `node qgi/tools/compare_ts_py.mjs` | 600 phrases, 200 arbres, 200 contrôles : 0 écart non attendu, 2 connus (FROM, préexistants) |
| `pytest test_l68 test_l69 test_l70 test_l75 test_l86 test_l87 test_l89 test_l95_*` | verts (`test_l69::test_free_sentence_rebuilds_an_or_tree` adapté à D-L95-01) |
| `pytest -k "docs or nothing_sensitive or help"` | 342 passés |
| suite backend complète, 3 tranches (`--deselect tests/test_collab.py::test_l40_02 -k "not layout_automaint"`) | 1037 passés ; 1260 passés, 8 ignorés ; 1544 passés, 13 ignorés, 5 xfail (préexistants) |
| recette `tools/recette/l95_recherche.mjs` (ports 8895, 4895 ; plafonds de Cloud Run) | 13/13 : autocomplétion « made by » surlignée d'un seul tenant, un critère avec Renault et Toyota cochés et aucun OR, Guess it chargé sur Vehicle, Vehicle model, Repair order, Part, Mileage reading ; `journal/L95/recette.json`, captures `journal/L95/screens/` |

## Points ouverts

- **À VÉRIFIER après déploiement** : la marge réelle sur l'instance Cloud Run. Le nombre d'arènes par défaut dépend du nombre de cœurs ; avec deux arènes il n'en dépend plus, mais la mesure n'a été faite que sur la machine de recette (2 cœurs). Rejouer « Guess it » sur Vehicle plusieurs fois en ligne.
- D-L95-02 est À CONFIRMER par Jerem (choix de devback) : un mot vide qui continue le nom LOCAL d'une entité est aussi coloré (« part OF model » lu `ofModel`).
- Négation devant une relation suivie de valeurs (« Model without made by renault ») : refusée par la validation, préexistant (`journal/L95/defauts.md`) ; « not » n'est pas un mot de négation. À trancher par Jerem.
- Écart possible : la phrase guidée d'une liste de valeurs connues sans autre critère passe maintenant toujours par `guided_tree` (avant : seulement s'il y avait un OU). Le chemin linéaire reste utilisé pour une seule valeur.
- Rôle : la fiche de devback interdit de modifier le code applicatif dans son rôle de documentation ; ce lot de corrections le demandait explicitement. À relire par devfront (fronts modifiés) et par le documentaliste (chapitres 09 et 10).
