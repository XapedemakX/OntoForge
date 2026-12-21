---
name: graph-query-translation
description: Traduire des requêtes SPARQL vers Cypher, GraphQL et la Query API Curiosity à partir d'un PGModel OntoForge ; savoir ce qui est intraduisible, comment le compenser, et écrire des requêtes de validation / questions de compétence. À utiliser pour valider qu'un modèle property graph répond encore aux questions de l'ontologie.
---
# Traduction de requêtes SPARQL ↔ Cypher ↔ GraphQL ↔ Curiosity

Code : `backend/ontoforge/queries/translate.py` (`translate(sparql, pg, onto=None) -> TranslationResult`), `competency.py`, `targets/graphql.py`. Principe : les IRI SPARQL sont résolus via les champs `source` du PGModel (NodeType, PGProperty, EdgeType) ; l'ontologie (`onto`) ajoute inverseOf, sous-classes, transitivité. Jamais d'exception : ce qui est perdu devient une note `[perte]` et `lossy=True`.

## Correspondances
| SPARQL | Cypher | GraphQL (schéma généré) | Curiosity (C#, À VÉRIFIER) |
|---|---|---|---|
| `?x a :C` | `(x:C)` ; si C fusionné par discriminant : `(x:Parent) WHERE x.kind='C'` | `type C` / interface + `__resolveType` | `StartAt(N.C.Type)` |
| `?x :dp ?v` | `x.dp` | champ scalaire | `GetString/GetInt(N.C.Dp)` |
| `?x :op ?y` | `(x)-[:OP]->(y)` | champ relation (les deux sens via `reverse`) | `.Out(N.T.Type, E.Op)` (le sens retour = edge `reverse`) |
| `^:op` | `(x)<-[:OP]-(y)` | champ du `reverse` | edge `reverse` |
| `:op+` / `:op*` | `-[:OP*1..]->` / `*0..` (+ `DISTINCT`) | non (matérialiser) | `OutMany(n, …)` profondeur bornée |
| `:a/:b`, `:a\|:b` | chaîne de relations ; `[:A\|B]` | champs imbriqués | traversées successives |
| `OPTIONAL` | `OPTIONAL MATCH` | champ imbriqué nullable | boucle sur les voisins en C# |
| `FILTER(regex)` | `=~` (motif encadré `.*`) | — | `Regex.IsMatch` |
| `COUNT/GROUP BY` | `count()` avec regroupement implicite | — | regroupement en C# |
| `ORDER BY/LIMIT/OFFSET` | idem | `first`/`offset` | LINQ `OrderBy/Take/Skip` |
| `ASK` | `RETURN count(*)>0` | — | `.Any()` |

## Intraduisible et compensations
- Raisonnement (RDFS/OWL) : `rdfs:subClassOf*`, `subPropertyOf`, `inverseOf`, transitivité ne sont pas inférés en PG. Compenser : labels multiples ou discriminant (Neo4j / Curiosity), edges `derived` matérialisés, `reverse` pour l'inverse, `*1..` pour la fermeture.
- Prédicat variable `?p`, métamodèle (`?s a ?c`) : relations et propriétés sont du schéma ; énumérer les types connus ou passer par `CALL db.labels()`.
- Graphes nommés (`GRAPH`) : propriété `graph`/`source` sur les nœuds ; sinon perte signalée.
- Hypothèse du monde ouvert, `NOT EXISTS` : lu en monde clos en PG.
- Propriété ontologique non transposée (ex. inverse non retenue) : note `[perte]`, triplet ignoré -> décision humaine à arbitrer.
- Curiosity : pas de tuples ni de jointure externe ; la Query API renvoie les nœuds de fin de traversée.
- Écarts sans perte : `DISTINCT` ajouté sur chemins variables ; sémantique `=~` complète.

## Patrons de requêtes de validation
1. Comptage par type : `MATCH (n:T) RETURN count(n)` vs `SELECT (COUNT(?x)...) { ?x a :T }` : doivent être égaux après chargement.
2. Une question de compétence par patron : liste, relation, comptage, OPTIONAL, transitive, filtre, sous-classe aplatie, chemin à 2 sauts (`competency_questions`).
3. Orphelins : `MATCH (n:T) WHERE NOT (n)-[:R]->() RETURN n` pour une cardinalité min 1.
4. Violation de fonctionnalité : `MATCH (n)-[r:R]->() WITH n,count(r) c WHERE c>1`.
5. Si une question de compétence sort `lossy`, la perte correspondante doit figurer dans le rapport d'arbitrage.

## Points À VÉRIFIER
API Curiosity (`Q().StartAt`, `OutMany`, accesseurs `Get*`, `Emit`) : documentation https://docs.curiosity.ai/workspace-build/apis-and-customization/custom-endpoints/graph-query-language ; schéma GraphQL pour Curiosity = API custom (pas de génération native) ; Neo4j GraphQL Library (`@relationship`) à brancher côté README.

## Règles de sûreté (revue W3C it1)
- Une classe ou propriété inconnue ne doit jamais élargir le résultat : motif qui ne renvoie rien (`WHERE false`) + note `[perte]`, jamais un `MATCH (x)` non typé.
- Plusieurs types sur un discriminant mono-valué (ElectricVehicle ET CombustionVehicle) = perte (OWL ne les rend pas disjoints) ; « parent puis sous-type » garde le type le plus précis.
- `owl:inverseOf` n'est exploité que si l'ontologie est fournie à `translate` (traversée inverse sans perte) ; sinon `[perte]`.

## Requêtage guidé (L15)
- Une requête guidée = racine + étapes (propriété objet, sens, classe cible, optionnel / nié) + filtres + sélection : `queries/builder.py` produit le SPARQL, puis `translate.translate` donne Cypher / Curiosity / GraphQL (ne jamais dupliquer la traduction).
- Suggestions : domaine / portée effectifs = déclarés, sinon hérités des super-propriétés puis de l'inverse ; une classe hérite des propriétés de ses ancêtres ; les cibles incluent les sous-classes ; une shape `sh:class` / `sh:minCount` restreint / marque obligatoire. Propriété sans domaine déclaré : proposée en sortant seulement (`untyped`).
- Mapping des constructions : étape niée -> `FILTER NOT EXISTS` (-> `WHERE NOT (a)-[:R]->(b)`), optionnelle -> `OPTIONAL` (-> `OPTIONAL MATCH`), sens inverse -> triplet renversé (flèche inversée), `subclasses` -> `rdf:type/rdfs:subClassOf*` (-> labels multiples ou discriminant).
- Exécution : lecture seule vérifiée par le parseur (UPDATE refusé avant tout appel réseau), LIMIT forcé à `limit`+1 pour détecter la troncature, valeurs d'autocomplétion = `CONTAINS(LCASE(STR(?v)), q)` sur la propriété ou les libellés (`rdfs:label`, `skos:prefLabel`, propriétés « nom »).
- Les questions de compétence se convertissent en requêtes guidées quand le motif est un BGP / OPTIONAL / chemin en séquence ; agrégats, chemins `+` / `*`, filtres sont expliqués (`reason`) et restent en SPARQL libre.

## Recherche directe : génération SPARQL normative (L68, revue `journal/L68/revue-sparql.md`)
- « L'une des valeurs » : individus connus -> `FILTER(?x IN (am:a, am:b))` (ou `VALUES`) ; texte libre -> UN seul `REGEX(STR(?v), "(p1|p2)", "i")`. Jamais `UNION` de blocs ne contenant qu'un `FILTER` : la variable n'y est pas liée, 0 ligne (§18.2.2.7) ; une branche d'UNION doit répéter le motif de base.
- Affichage d'un filtre de texte (L86) : UNE valeur tapée = filtre `text_contains` (ou `equals` avec `=`) + `fold` + texte tapé, jamais `regex` avec le motif `accent_regex` (illisible en phrase guidée) ; `guided._folded` en tire le MÊME `REGEX(STR(?v), "<motif>", "i")` octet pour octet. Seulement si la propriété est textuelle (`guided._textish`) ; sinon l'ancien `regex`. Plusieurs valeurs : REGEX en alternance dans la requête linéaire, arbre OU lisible dans `guided_tree`. Le cœur TypeScript (`textValueFilter` dans `parse.ts`) fait de même ; régénérer les fixtures et lancer `compare_ts_py.mjs`.
- Valeurs mixtes (L87, D-L86-01 A, révise D-L75-01) : connues (individus chargés) + inconnues dans une même liste = UN groupe OU de la variable (`Cond` group `or` : un critère `in_values` sur les IRI connues, un `text_contains` + `fold` par mot inconnu), jamais un filtre au contrat modifié ; SPARQL `FILTER(?v IN (…) || EXISTS { ?v <nom> ?x . FILTER(REGEX(…)) })`. Les connues sont EXACTES (« renault » ne trouve plus « Renault Trucks » dans ce cas). Repli texte pour tout inchangé : homonyme non tranché, mot pas encore cherché (seuil), trop de mots inconnus (> 18) ou valeur > 200 caractères. Variable niée : pas de groupe (le filtre y est déjà refusé). `logic_tree` / `logicTree` reprennent le groupe existant.
- Attribut « nom » d'une classe (L88) : `paths._name_prop` / `nameProp` prennent, parmi les attributs au nom évocateur, celui dont le domaine déclaré est le plus PROCHE de la classe (`brandName` de Brand avant `displayName` hérité de Party) ; jamais l'ordre des libellés, qui dépend de la langue (« nom affiché » < « nom de la marque »). Égalité : ordre de `for_class`. Un test de recherche vaut dans les DEUX langues. « égal à » d'une valeur de texte = `equals` + `fold` (L86) : tester le type, l'ancrage `^…$` du SPARQL et les lignes, pas `regex`.
- Un mot, un nombre ou un caractère non compris n'élargit jamais le résultat en silence : note + `widened` côté serveur ; l'écran garde les derniers résultats valides et affiche la note.
- Le texte utilisateur n'entre que par `_Terms.string` (littéral) ou `accent_regex` (motif) : seuls lettres et chiffres passent, tout le reste devient `.` ; aucun métacaractère de l'utilisateur. Drapeau `i` seul.
- Repli accents sans normalisation SPARQL : classes `[eéèêë]`, marques combinantes `[̀-ͯ]*` (valeurs stockées en NFD), ligatures `(œ|oe)`, `(æ|ae)`, `(ß|ss)`. `\p{M}` n'est pas portable (refusé par rdflib). Lettres non latines gardées telles quelles.
- Correctifs L89 (SEC-L87-01, 02, 04) : une suite de séparateurs du motif `accent_regex` est UN seul élément (`\s+` si espaces seuls, « . » répétés si signes seuls, sinon une classe de non-lettres `{n,}` qui ne recouvre jamais la lettre suivante : ne pas revenir à `\s+.\s+` ni à un `.{n,}` seul). Une valeur de texte inconnue de plus de `MAX_LOGIC_VALUE` (200) est bornée À L'ANALYSE (`_clip_value` / `clipValue`) : « contient » tronqué + note `result_widened`, « égal à » refusé ; ne jamais laisser l'analyse accepter ce que `validate_structure` refuse. Égalité de spécificité du nom : plus petit IRI, jamais l'ordre des libellés.
- Piège rdflib : `\uXXXX` est relu même échappé (L89 : `_Terms.string` / `Terms.string` écrivent « u » / « U » derrière un antislash, et les chiffres hexadécimaux suivants, en `\u00XX`, car rdflib avale jusqu'à 8 chiffres derrière un `\uXXXX`) ; la phrase libre neutralise en plus l'antislash devant `u`/`U` (note `backslash_u_replaced`) ; Oxigraph accepte. Une erreur de syntaxe n'est jamais un 403 « lecture seule ».
- Divergences rdflib / Oxigraph : comparaison de `xsd:dateTime` avec et sans fuseau (Oxigraph plus permissif), `i` sur des lettres Unicode (İ), regex invalide (rdflib lève, Oxigraph vaut faux). Tester toute requête générée dans les deux (test de propriété `backend/tests/test_l68_search_or.py`).
- Dates : borne haute demi-ouverte (`< lendemain 00:00:00`), pas `23:59:59` ; « after Y » = `>= (Y+1)-01-01`, « before Y » = `< Y-01-01`, « en/in Y » = année.
- Noms préfixés : PN_LOCAL strict `[A-Za-z_][A-Za-z0-9_\-]*`, sinon `<IRI>` (`am:a²` est refusé par les deux parseurs).

## Critères combinés ET / OU / NON (L69, `builder.Cond`, CONTRACTS §27)
- Un critère sur un attribut = `EXISTS { ?s :p ?x . FILTER(c(?x)) }` : exact pour une propriété multivaluée ou absente, et jamais d'erreur SPARQL ; avec un sujet toujours lié, la logique reste à deux valeurs et `!( … )` est la négation exacte. NON d'un critère ou d'une condition liée = `NOT EXISTS`.
- Priorité ET > OU rendue explicite : chaque suite de « et » entre parenthèses, puis `||` ; le groupe entier entre parenthèses. Jamais d'`UNION` pour un OU de conditions sur la même ligne.
- Condition sur une classe liée = `EXISTS { chemin typé . FILTER(…) }` (pas une étape : pas de colonne, pas de multiplication de lignes).
- Rétrocompatibilité : un groupe tout ET de critères simples redevient la liste de filtres linéaire (SPARQL identique) ; tester l'égalité texte des deux SPARQL.
- `translate` rend `EXISTS` en `EXISTS { MATCH … WHERE … }` côté Cypher ; Curiosity ne traduit pas `EXISTS` (note `[curiosity]`). Test d'équivalence structurelle : même nombre de `||`/`OR`, de négations (hors `IS NOT NULL`) et de sous-motifs.
- Comptes attendus calculés à la main sur automaint (données de démo) dans `backend/tests/test_l69_guided_logic.py::CASES` : y ajouter tout nouveau cas.

## Jeu de tests communs et contrats (L70, QGI)
- Tout comportement de la recherche libre ou de la phrase guidée est figé dans `qgi/fixtures/` (phrase → arbre → SPARQL → comptes sur automaint, Cypher et Curiosity par cible ; `partial` si la Query API est incomplète). Après un changement voulu : `python3 qgi/tools/export_fixtures.py`, relire le diff, commiter avec le code ; `backend/tests/test_l70_qgi.py` échoue sinon.
- Les cas viennent des tests (`test_l68_search_or.py::EXPECTED`/`OTHERS`, `test_l69_guided_logic.py::CASES`) : y ajouter le cas, pas dans les fixtures.
- Un champ ajouté à `GuidedQuery`, `Cond`, `QFilter`… doit l'être aussi dans `qgi/contracts/query-tree.schema.json` (test de dérive champ par champ) ; une borne changée (`MAX_LOGIC_*`) aussi dans `x-qgi-bounds`.
- Positions des jetons = points de code Python ; un portage JavaScript compte en UTF-16 : convertir avant comparaison.
