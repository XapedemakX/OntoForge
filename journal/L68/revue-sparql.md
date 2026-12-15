# L68 : revue du SPARQL de la recherche directe (query, lecture seule)

verdict: KO (sur `main` L67). Le SPARQL généré est syntaxiquement conforme dans tous les cas essayés ; le défaut est sémantique (contraintes perdues en silence, mauvaise cible, résultats élargis ou vides à tort). Le worktree `/home/claude/wt/L68` (commit a832d0e) règle la disjonction sur le motif Renault ou Toyota mais pas les points B2 à B6 ci-dessous.

Méthode : `PYTHONPATH=backend`, ontologie `samples/automaint/automaint.ttl` + shapes, données `automaint-demo-data.ttl` chargées dans pyoxigraph 0.5.13 (4 719 triplets) ; rdflib 7.1.1 `parseQuery` ; 74 phrases × (en, fr) passées dans `search.parse` (+ `count_query`, 70 requêtes). Résultat : 0 échec de parse dans rdflib et pyoxigraph, 0 échec d'exécution, sauf les 2 cas de la section B5 et les 2 `GuidedError` de B6. Scripts jetables hors dépôt : `/tmp/h/` (run.py, t3.py à t7.py, bench.py).

Références : SPARQL 1.1 Query (W3C, lu par WebFetch : table des matières et productions [139] IRIREF, [157] STRING_LITERAL2, [160] ECHAR, [169] PN_LOCAL, [166] VARNAME). Les textes de §17.4.3.14 (REGEX) et de F&O §5.6.1 (drapeaux) n'ont pas pu être relus dans l'extrait reçu : voir « À VÉRIFIER » en fin de rapport.

## Ce qui est conforme (aucune action)

- Prologue : seuls les préfixes réellement utilisés sont déclarés (`_Terms.header`), noms de préfixe validés (`PREFIX_NAME`), IRI validées contre IRIREF [139] (`valid_iri`) ; `<…>` n'est émis qu'après validation. Aucun cas d'injection par IRI trouvé.
- Littéraux : `_Terms.string` échappe `\`, `"`, LF, CR, TAB et les contrôles `< 0x20` en `\uXXXX` ; conforme à STRING_LITERAL2 [157] et ECHAR [160] (§19.8, §19.7). Les charges `a"b`, `} SELECT * WHERE {?s ?p ?o`, `<script>`, `R.nault`, `.*`, `Re\nault` ne sortent jamais du littéral : ne passent dans `accent_regex` que `[A-Za-z0-9]`, `\s+` et des classes fixes ; le reste devient `.` (et l'analyse ne fait de toute façon passer que `[^\W\d_]+`).
- `REGEX(STR(?v), motif, "i")` : `STR()` évite l'erreur de type sur littéral à langue ou typé (§17.4.3.14 + §17.4.1.4) ; le drapeau `i` est le seul émis ; le motif est échappé (pas de métacaractère utilisateur). Dialecte : classes de caractères, alternation `( | )`, `\s+` valides en XPath (F&O) et acceptés par `re` (rdflib) et `regex` (Oxigraph).
- OPTIONAL : tout ce qui dépend d'une variable optionnelle est dans son OPTIONAL (`_Group`), `FILTER NOT EXISTS` bien formé ; `LANGMATCHES(LANG(?l), "fr")` (§17.4.3.13) avec étiquette validée par `LANGTAG`.
- `count_query` : sous-requête sans accolades propres dans `WHERE { SELECT … ORDER BY … }` est légale (GroupGraphPattern ::= '{' SubSelect '}') ; total identique au nombre de lignes sans LIMIT sur les 70 requêtes.
- Pas de produit cartésien accidentel observé : toutes les variables sont reliées à la racine, les attributs de sélection seule sont en OPTIONAL.
- VALUES (§10.2), UNION, ORDER BY, DISTINCT, LIMIT : seuls DISTINCT, ORDER BY, LIMIT, OFFSET sont émis ; corrects.

## Défauts, par priorité

### B1 (bloquant, cas de Jerem) : disjonction perdue sans note
`Model made by Renault or Toyota` (main) : `_unknown_run` s'arrête au mot vide « or » ; « Toyota » est abandonné sans note et sans entrée dans `notes`. Requête valide, 2 lignes au lieu de 3 (modèles Clio, Mégane E-Tech, Yaris Hybride). Attendu : 3. Le SPARQL de main n'est donc pas « mal formé » : il est correct et faux. Si Jerem a vu une erreur, elle vient d'ailleurs (affichage ou autre chemin) ; je ne l'ai pas reproduite côté serveur.
Worktree a832d0e : un seul `REGEX(STR(?n), "(r[eéèêë]…lt|t[oôöóòõ]…)", "i")`, 3 lignes, parse OK dans les deux moteurs. Correct.

### B2 (bloquant) : une contrainte non comprise élargit le résultat
Le SPARQL est valide mais renvoie un sur-ensemble, souvent sans note :
| Phrase | Résultat main et worktree | Attendu |
|---|---|---|
| `brand Toyota`, `marques Renault ou Toyota` | 14 marques (valeur ignorée, aucune note) | 1 ; 2 |
| `modèles de Toyota` | 8 (valeur ignorée) | 1 |
| `vehicles registered before 2020` | 40 (note « nombre ignoré ») | 0 |
| `recalls applying to models made by Renault` | 3 (2 relations ignorées, notes) | 2 |
| `customers owning electric vehicles` | 30 (note) | 9 |
| `véhicules fabriqués par Renault ou Toyota` | 40 (note) | 15 |
| `model made by 😀`, `model made by 日本` | 8 sans note (worktree) ; `GuidedError` en main | note + aucun filtre inventé |
Règle déjà écrite pour le traducteur (docs/dev/09 « une perte ne doit jamais élargir le résultat ») ; elle n'est pas appliquée ici. Voir R9.

### B3 (bloquant) : mauvaise cible ou mauvais attribut, vide à tort
- `repair orders concerning vehicles made by Toyota` : le filtre « Toyota » est posé sur `?garage am:displayName` (chemin RepairOrder → Garage choisi par `_shortest`), 0 ligne au lieu de 15. « made by » n'est pas rattaché à VehicleModel (jamais atteint dans le chemin).
- `ordres de réparation sur véhicules fabriqués par Toyota ou Renault` : même défaut dans les deux versions (0 au lieu de 44).
- `vehicle vin "VF1" or "VF3"` : le second texte est posé sur `registrationNumber` (autre attribut), et les deux `FILTER` sont en ET : 0 ligne au lieu de 14. Le « or » entre textes entre guillemets n'est pas lu.
- `made by Renault` (sans classe) : la racine devient PartReference via l'homonyme `hasManufacturer` (« manufactured by ») : 0 ligne ; la relation `madeBy` (VehicleModel) est ignorée (`dom[0]` pris avant le choix de l'homonyme).

### B4 (bloquant) : opérateurs de date absents
`repair orders opened after 2025` produit `>= "2025-01-01T00:00:00" && <= "2025-12-31T23:59:59"` : le mot « after » est ignoré, l'année seule devient un intervalle de l'année (68 lignes de 2025 ; attendu 52 lignes de 2026 ou plus). `before`, `avant`, `après`, `depuis`, `since`, `en` ne sont pas dans `_OPS`. Borne haute fermée à 23:59:59 : perd 23:59:59,5 ; utiliser `< jour suivant 00:00:00`.

### B5 (important) : texte utilisateur avec `\u` ou `\U` non analysable par rdflib
`"a\\u0041b"` (valeur utilisateur `aAb`, échappée correctement en ECHAR) est refusée par rdflib (`ParseException : Expected SelectQuery, found 'FILTER'`) parce que son pré-traitement §19.2 (séquences de points de code) voit un `A` après le second antislash ; Oxigraph l'accepte et renvoie la valeur attendue. Un second encodage possible (`\\u…`) échoue aussi (rdflib accepte 8 chiffres après `\u`). Conséquence : `search_live` appelle `ep_mod.query_form` (rdflib) ; l'`EndpointError` devient `form = "UPDATE"` et la route renvoie 403 « Seules les requêtes de lecture… » (lu dans api/queries.py, non rejoué via HTTP), message faux. Exemple d'entrée : `vehicles "é"`. Correction recommandée : R5.

### B6 (important) : accents et casse incohérents entre les chemins
- Mot nu après une relation : `REGEX` + classes accentuées + `i` : « citroen », « CITROËN » trouvent « Citroën ».
- Texte entre guillemets / attribut : `CONTAINS(LCASE(STR(?v)), "citroen")` : 0 ligne pour `brand "citroen"`, 1 pour `brand "citroën"`.
- `equals` : `STR(?v) = "renault"` est sensible à la casse (0 ligne ; `named "Renault"` : 1).
- Limites mesurées (rdflib et Oxigraph, jeu de test `/tmp/h/t3.py`) : une valeur stockée en NFD (e + U+0301) n'est pas trouvée par `[eéèêë]` ; `œ`/`æ`/`ß` ne sont pas repliés par `[oô…]` (le test `^(œ|oe)uvre` les trouve) ; les lettres non latines (日本, Рено) sont supprimées par `to_ascii` : `GuidedError « motif manquant »` en main, filtre silencieusement omis dans le worktree (B2).
- Divergence entre moteurs sur `i` : `^istanbul` trouve « İstanbul » dans rdflib, pas dans Oxigraph ; un motif invalide (`(citro`) lève dans rdflib et vaut faux dans Oxigraph (sans objet tant que le motif est généré, à garder en test).

### B7 (moyen) : dates, fuseaux, types
Même `FILTER(?d >= "2025-01-01T00:00:00"^^xsd:dateTime && ?d < "2026-01-01T00:00:00"^^xsd:dateTime)` sur `"…Z"`, sans fuseau, `+02:00` et `xsd:date` : Oxigraph garde les trois dateTime, rdflib seulement celui sans fuseau ; `xsd:date` est exclu des deux (§17.3, types non comparables). Le jeu automaint n'a que des dateTime sans fuseau, d'où l'absence de symptôme. Pour une granularité année : `YEAR(?d) = 2025` (valable pour date et dateTime, fuseau ignoré par la fonction) est plus robuste.

### B8 (mineur) : nom préfixé invalide
`_Terms.iri` accepte `\w` : `am:a²` est émis et refusé par les deux parseurs (PN_LOCAL [169]). Utiliser `[A-Za-z_][A-Za-z0-9_\-]*` (ou un test strict de PN_LOCAL) et retomber sur `<IRI>` sinon.

### B9 (mineur) : coût
`FILTER(REGEX(STR(?n)…))` n'utilise aucun index : lecture de toutes les valeurs de la propriété. Mesures Oxigraph, 200 000 marques et modèles, une exécution, ordre de grandeur seulement : REGEX en alternance 261 ms ; `CONTAINS(LCASE(STR))||` 291 ms ; `STR(?n) IN (…)` 290 ms ; VALUES + CONTAINS 495 ms ; VALUES sur une clé normalisée stockée (`?b :key ?k`) 0 ms. Piège : `{FILTER(…)} UNION {FILTER(…)}` (branches sans motif) renvoie 0 ligne (variable non liée dans la branche, §5.2.2 portée des filtres, §18.2.2.7) ; chaque branche d'UNION doit répéter le motif de base.

## Alternatives pour « l'une des valeurs »
| Forme | Quand | Avantage | Coût / risque |
|---|---|---|---|
| `VALUES ?brand { am:a am:b }` avant le motif | valeurs = individus connus (IRI) | exact, rapide, aucune regex | doit être résolu avant (vocabulaire) ; une valeur inconnue disparaît (à signaler) |
| `FILTER(?x IN (am:a, am:b))` | idem, dans le groupe | équivalent à `=` ou `||` (§17.4.1.9) | pas de jointure précoce |
| un seul `REGEX(STR(?n), "(a|b)", "i")` (worktree) | valeurs libres, texte inconnu | une condition, accents/casse repliés | balayage ; sous-chaînes (« Ren » trouve « Renault ») : ancrer avec `^…$` si exact |
| `CONTAINS(LCASE(STR(?n)),"a") \|\| …` | texte libre sans accents | pas de regex | N conditions, accent-sensible |
| `UNION` de blocs complets | jamais pour des valeurs | — | N fois le motif ; piège FILTER seul |
Recommandation : VALUES ou IN pour les IRI connues ; sinon une seule regex en alternance, ancrée et repliée. Jamais UNION pour une disjonction de valeurs.

## Stratégie accents (SPARQL n'a pas de normalisation native)
1. Côté données : à l'import dans le triplestore local, normaliser en NFC et, si possible, ajouter une clé repliée (`skos:hiddenLabel` ou `ontoforge:key` en minuscules sans accents) ; la recherche compare alors `?key` par VALUES exact ou `STRSTARTS` (index).
2. Côté requête (sans toucher aux données, cas des endpoints distants) : garder la regex à classes accentuées, mais ajouter à chaque lettre une tolérance de marques combinantes `[̀-ͯ]*` (écrite `̀-ͯ` dans la chaîne SPARQL ; testée dans rdflib et Oxigraph ; ne pas utiliser `\p{M}` : rdflib le refuse), et les paires `oe`, `ae`, `ss` (`(œ|oe)`, `(æ|ae)`, `(ß|ss)`).
3. Appliquer la même fonction de repli à tous les chemins (mot nu, guillemets, `equals`) : c'est-à-dire ne jamais émettre `CONTAINS(LCASE(…))` ni `STR(?v) = "…"` pour un texte utilisateur.
4. Lettres non latines : conserver telles quelles (le repli ne s'applique qu'aux lettres latines), ne pas les supprimer.

## Règles de génération normatives (L68)
- R1 Toute valeur reconnue entre « or / ou / , / / / | » devient une seule condition (VALUES, IN ou une regex à alternance) ; « and / et » entre deux valeurs d'un même attribut monovalué est lu comme « ou » avec note (déjà fait dans a832d0e).
- R2 Un texte utilisateur n'entre jamais dans la requête que par `_Terms.string` (littéral) ou `accent_regex` (motif) ; aucune concaténation d'un fragment utilisateur hors de ces deux fonctions.
- R3 Tout motif REGEX : `REGEX(STR(?v), motif, "i")` uniquement ; pas d'autre drapeau ; motif non vide, jamais construit avec un métacaractère issu de l'utilisateur ; test de non-régression `re.compile(motif)` et `parseQuery` avant retour.
- R4 Un seul algorithme de repli (casse + accents + ligatures + marques combinantes) pour mot nu, guillemets, `equals` et `sh:in` ; documenter les limites ci-dessus.
- R5 Antislash : une valeur utilisateur contenant `\` suivi de `u` ou `U` est neutralisée avant le rendu (remplacer l'antislash par une espace, avec note) ; les autres antislash restent échappés en `\\`. Tester l'analyse dans rdflib et Oxigraph.
- R6 Une contrainte non comprise (mot inconnu, relation sans chemin, nombre sans attribut) ne doit pas élargir le résultat sans avertissement : note obligatoire dans `notes` et jeton `unmatched` ; l'écran doit l'afficher avant le tableau. Choix à trancher (question à Jerem si besoin) : ignorer avec avertissement fort, ou produire une requête vide.
- R7 Une valeur introuvable dans le vocabulaire après une relation ou un attribut est cherchée sur la propriété nom de la CIBLE de cette relation (jamais sur une autre classe du chemin) ; si la relation est ambiguë entre homonymes, choisir celle dont le domaine est une classe citée, avant de déduire la racine.
- R8 Plusieurs textes entre guillemets sur le même attribut sont une disjonction ; sur des attributs différents, jamais un ET implicite sans note.
- R9 Opérateurs de date : `after/apres/depuis/since` (>= début du jour ou de l'année suivante pour « après »), `before/avant` (< début), `in/en` (année) ; borne haute demi-ouverte (`< lendemain 00:00:00`) ; pour une année seule, `YEAR(?d) = Y`. Nombre isolé sans attribut : note, jamais de résultat plus large sans avertissement.
- R10 Portée : un `FILTER` n'est émis que dans le groupe qui lie ses variables ; une disjonction par UNION répète le motif de base ; un `FILTER` sur une variable d'OPTIONAL va dans l'OPTIONAL.
- R11 Noms préfixés : PN_LOCAL strict (`[A-Za-z_][A-Za-z0-9_\-]*`), sinon `<IRI>` ; toute IRI passe par `valid_iri`.
- R12 Langues et types : texte comparé via `STR()` ; nombres sans `STR()` ; dates typées selon la plage de la propriété ; ne jamais comparer un littéral à langue sans `STR()`.
- R13 Test de propriété (déjà présent dans a832d0e) : toute requête générée se parse dans rdflib ET dans Oxigraph, `count_query` aussi, et s'exécute sans erreur sur automaint.
- R14 Sous-classes : `?x a C` ne ramène pas les sous-classes sans inférence ; sur automaint les 40 véhicules sont typés Vehicle donc sans effet visible, mais pour un jeu typé seulement par sous-classe utiliser `rdf:type/rdfs:subClassOf*` (déjà prévu par `GuidedQuery.subclasses`, désactivé par défaut dans `search.parse`).

## Jeu de requêtes de test attendues (automaint + automaint-demo-data, lignes DISTINCT sur la variable racine)
| # | Phrase | Attendu |
|---|---|---|
| T1 | `Model made by Renault` | 2 |
| T2 | `Model made by Toyota` | 1 |
| T3 | `Model made by Renault or Toyota` (et fr « ou », `,`, `and`) | 3 |
| T4 | `models made by renault or toyota`, `models mdae by Renault or Toyota` | 3 |
| T5 | `Model made by Citroën or Peugeot or Dacia or Hyundai` | 5 |
| T6 | `model made by citroen`, `CITROËN` | 1 |
| T7 | `Model made by Renaut or Toyta` (fautes) | 3 si tolérance des valeurs, sinon 0 avec note « valeur inconnue » |
| T8 | `brand Toyota`, `marques Renault ou Toyota` | 1 ; 2 (colonne marque) |
| T9 | `vehicles made by Renault or Toyota` / `véhicules fabriqués par Toyota ou Renault` | 15 |
| T10 | `repair orders concerning vehicles made by Toyota` | 15 ; avec « Toyota ou Renault » : 44 |
| T11 | `recalls applying to models made by Renault` | 2 |
| T12 | `customers owning electric vehicles` | 9 |
| T13 | `vehicle vin "VF1" or "VF3"` | 14 |
| T14 | `brand "citroen"` et `brand "CITROËN"` | 1 chacune |
| T15 | `repair orders opened after 2025` | 52 ; `en 2025` : 68 ; `vehicles registered before 2020` : 0 |
| T16 | `vehicules mis en circulation en 2021`, `power between 80 and 120`, `puissance au moins 100` | 10 ; 15 ; 10 (valeurs relevées sur main, à re-valider) |
| T17 | `vehicles "é"`, `"a\\u0041b"` | parse OK dans rdflib et Oxigraph, 0 ligne, pas de 403 |
| T18 | `model made by } SELECT * WHERE {?s ?p ?o`, `a"b`, `R.nault`, `.*` | parse OK, aucun motif étranger, résultat vide ou avec note, jamais les 8 modèles sans note |
| T19 | `model made by 日本`, `😀` | note « valeur non reconnue », pas de filtre vide |
| T20 | `made by Renault` | racine VehicleModel (2) ou question de désambiguïsation, jamais PartReference à 0 ligne |
| T21 | `""` ou phrase vide | aucune requête, note |
Forme SPARQL attendue pour T3 (conforme, vérifiée) :
```
SELECT DISTINCT ?vehicleModel ?brand
WHERE {
  ?vehicleModel a am:VehicleModel .
  ?vehicleModel am:madeBy ?brand .
  ?brand a am:Brand .
  ?brand am:brandName ?n .
  FILTER(REGEX(STR(?n), "(r[eéèêë][nñ][aàâäáã][uùûüú]lt|t[oôöóòõ][yÿý][oôöóòõ]t[aàâäáã])", "i"))
}
```
Variante exacte si les marques sont des individus connus : `VALUES ?brand { am:brand_renault am:brand_toyota }` avant `?vehicleModel am:madeBy ?brand`.

## Échantillon exécuté (extraits ; résultat par phrase dans /tmp/h/out*.json)
Parse rdflib et pyoxigraph : 148 requêtes (74 phrases × en, fr) OK. Échecs : `model made by 日本` et `модель made by Рено` (main : `GuidedError` « motif manquant », rattrapée par `_parse` de l'API, pas de requête) ; `"a\\u0041b"` (rdflib seulement, B5). Exécution sur automaint : toutes sans erreur ; faux résultats listés en B1 à B6.

## Non-bloquants
- `GuidedQuery.limit` : `LIMIT 200` + `count_query` correct ; rien à changer.
- Double parenthèse `FILTER((…))` : inoffensive ; simplifier pour la lisibilité.
- `FILTER` NOT EXISTS pour « without » : correct.

skill: ajouter à `skills/graph-query-translation/SKILL.md` : (1) recette « disjonction de valeurs » (VALUES / IN / regex en alternance, jamais UNION de FILTER) ; (2) règle « une perte n'élargit pas le résultat » pour la génération guidée ; (3) piège rdflib `\u` dans les littéraux ; (4) divergences rdflib / Oxigraph (fuseaux dateTime, `i` Unicode, regex invalide) ; (5) stratégie de repli accents sans normalisation SPARQL ; (6) `\p{M}` non portable (rdflib).

## À VÉRIFIER
- Texte exact de SPARQL 1.1 §17.4.3.14 (REGEX) et des drapeaux F&O 3.1 §5.6.1 (`s m i x q`) : non relus dans l'extrait de WebFetch ; les comportements ci-dessus sont mesurés dans rdflib 7.1.1 et pyoxigraph 0.5.13, pas déduits du texte.
- Message 403 de `search_live` pour une requête rdflib-illisible : lu dans le code, non rejoué via HTTP.
- Événement Salle des agents (agent `query`, lot L68, type `review_ko`) : non publié (ArtifactData non disponible ici) ; ligne à republier par le lead.
