# Revue neo4j, lot L64d (nœuds de référence, D14) et lot L64 A (noms ASCII)

Relecteur : neo4j. Base : main (ad78734 attendu, HEAD 20c191d au moment de la lecture). Lecture seule du code ; sorties
obtenues en appelant `analyze` + `targets.neo4j.generate` sur le jeu de `tests/test_l64d_reference_lists.py` enrichi
(valeurs piégées, noms accentués et non latins, collisions). Sources : Cypher Manual 5 / current (noms, littéraux, contraintes, MERGE).

## Verdict : ACCEPTÉ AVEC RÉSERVES (aucun bloquant ; 2 points moyens à corriger avant la prochaine release)

## Points conformes (vérifiés)
- Label `Status` et clé `value` : valides sans accent grave ; `value` est un nom de propriété ordinaire. MERGE sur la clé, `IF NOT EXISTS`, nom `status_key_unique`, `IS UNIQUE` Community avec variante `NODE KEY` commentée Enterprise : conforme.
- `UNWIND [...] AS v MERGE (n:Status {value: v})` : idempotent (MERGE, contrainte d'unicité). Placé après l'instruction du type et avant les relations : ordre correct. Une valeur `null` ferait échouer MERGE (erreur documentée 22N31), ce qui est le comportement voulu.
- `\` et `'` correctement échappés (`it\'s`, `back\\slash`) ; Unicode (`naïve`) et accent grave dans une valeur sans effet (chaîne entre apostrophes).
- Relation `HAS_STATUS` : SCREAMING_SNAKE_CASE, conforme à la convention du manuel. Pas de collision avec la relation d'une propriété objet homonyme (celle-ci est renommée `HAS_HAS_STATUS`, voir 6).
- Collisions de noms de propriétés après translittération (`état` / `etat` sur le même porteur) : numérotées (`etat`, `etat4`), pas d'écrasement silencieux. Chiffre initial : préfixe `p` / `N` / `R_`.
- Neo4j accepte les lettres non anglaises sans accent grave (manuel, « Naming rules ») : l'ASCII n'est donc pas requis par Neo4j, il n'est que sans danger. `quote()` met en accents graves tout nom hors `[A-Za-z_][A-Za-z0-9_]*` et double les accents graves : correct.

## Constats (priorisés)

### 1. MOYEN : valeur de liste contenant un saut de ligne casse `validation.cypher` (injection hors commentaire)
- Constat : `validation.cypher` écrit la liste des valeurs dans la ligne de commentaire `// D08:… [enum] StatusValue.value ∈ {a<LF>b, x;, // c, …}`. Avec la valeur `a\nb` le texte après le saut de ligne n'est plus un commentaire : il devient du code (`b, x;, // c, …`) et le fichier ne s'exécute plus. Même mécanisme possible pour toute description de validation ou titre de constat reprenant une valeur d'ontologie. En outre `literal()` laisse passer les retours chariot, tabulations et sauts de ligne bruts dans la chaîne ; le manuel ne documente que les séquences `\n \t \r \b \f \uxxxx` (pas de chaîne multiligne décrite : syntaxe brute À VÉRIFIER).
- Correction : (a) `literal()` : remplacer `\n`, `\r`, `\t`, `\b`, `\f` (et U+2028/2029) par leurs séquences d'échappement ; (b) `_validation` et tout `head` / commentaire : remplacer tout saut de ligne par un espace (ou `\n` visible) avant d'écrire après `// ` ; (c) test : valeur `a\nb` et valeur `x;` en fin de ligne.
- À VÉRIFIER : comportement de cypher-shell sur un `;` en fin de ligne à l'intérieur d'une chaîne (le séparateur d'instructions de cypher-shell n'est pas décrit dans les pages lues) ; `_pfx` (préfixe `CYPHER 25`) traite une ligne finissant par `;` comme fin de requête même dans une chaîne, il faut donc que (a) élimine les sauts de ligne.

### 2. MOYEN : la cardinalité `0..1` de `HAS_<BASE>` n'est détectée par aucune requête
- Constat : `build_reference_nodes` pose `Cardinality(out="0..1")` mais n'ajoute aucune `Validation` (contrairement à O09, `objects.apply_o09`, qui ajoute `functional`). `schema.cypher` écrit « CARDINALITY (Item)-[:HAS_STATUS]->(Status) out=0..1 … → validation.cypher » alors que `validation.cypher` ne contient aucune requête correspondante. Un porteur à deux valeurs reçoit deux relations (MERGE de relation) sans alerte. Neo4j n'a pas de contrainte de cardinalité de relation, la détection est donc la seule garde.
- Correction : ajouter dans `build_reference_nodes` (cas `single`) un `add_validation(ctx, f, "functional", …, node_type=c, edge_type=edge, params={"max": 1, "direction": "out"})` par porteur ; le générateur Neo4j sait déjà produire `COUNT { (n)-[:HAS_STATUS]->() } > 1`. Vaut aussi pour Curiosity (À VÉRIFIER côté `curiosity`).

### 3. MOYEN-BAS : une valeur hors liste fermée supprime la relation sans erreur ; D04 « créé à l'ingestion » faux côté Neo4j
- Constat : l'instruction de relation fait `MATCH (b:Status {value: row.to.value})`. Une valeur de données absente de la liste fermée (ou d'un `StatusValue` jamais chargé pour une liste ouverte D04) ne crée aucune relation et ne lève aucune erreur ; `validation.cypher` ne contrôle que les nœuds de référence, pas les données. `docs/RULES.md` D04 promet « un nœud partagé, créé à l'ingestion » : vrai seulement si l'utilisateur fournit lui-même `$rows` pour le type de référence.
- Correction : pour une liste ouverte (`reference_values` vide), générer la relation avec `MERGE (b:Tag {value: row.to.value})` (idempotent grâce à la contrainte d'unicité), ou à défaut un commentaire d'en-tête explicite « charger d'abord les valeurs distinctes ». Pour une liste fermée, garder `MATCH` (voulu) et ajouter le commentaire « valeur hors liste = relation ignorée ».

### 4. BAS : clé toujours `String`, valeurs `owl:oneOf` non textuelles
- Constat : `reference_values` = `str(x.value)` et la clé est `STRING`. Un `oneOf` d'entiers donne des nœuds `'1'` ; les lignes de relation doivent alors porter `"1"` (chaîne), sinon `MATCH` ne trouve rien (égalité Cypher entre `1` et `'1'` fausse). Le type d'origine n'est que dans la note. Décision D-L64-04 « clé texte » assumée : à documenter dans l'en-tête de `ingest.cypher` du type de référence.

### 5. BAS : contrainte nommée par label seul, collision silencieuse
- Constat : noms `<label en snake>_key_unique`. Le manuel dit que `IF NOT EXISTS` ne crée rien et ne lève pas d'erreur si une contrainte du même nom existe sur un autre schéma, et que le nom est unique parmi index et contraintes. Deux labels dont le snake_case coïncide (cas rare : `StatusValue` et `Status_Value` si `ascii_names` faux ou noms importés) perdraient une contrainte sans erreur. Probabilité faible avec les noms générés ; ajouter un test de détection de doublon de nom de contrainte dans `generate`.

### 6. BAS : lot A (noms ASCII), Neo4j
- Constat : pour Neo4j la translittération est facultative (lettres Unicode valides sans accents graves). Les noms sans équivalent latin (CJK, arabe…) sont supprimés : `名前` et `名字` deviennent `value` / `value6` (repli numéroté), perdant tout sens et réutilisant `value`, le nom de clé des nœuds de référence. Pas d'erreur, mais illisible. Correction proposée : pour la cible Neo4j, option `ascii_names` désactivable sans repli sur `value` (garder les lettres Unicode, citées si besoin), ou repli sur le nom local translittéré de l'IRI + suffixe ; au minimum constat N03 / N02 listant ces noms.
- Constat : un projet à `ascii_names` faux supprime les caractères non ASCII (`Équipement` → `quipement`), ancien comportement conservé volontairement (D-L64-01) ; pour Neo4j aucun renommage persistant n'est en jeu (le schéma Neo4j se recrée), donc N03 pourrait recommander l'activation plus fermement qu'en Curiosity.
- Constat : une propriété objet homonyme (autre espace de noms) devient `HAS_HAS_STATUS` quand une relation de référence prend `HAS_STATUS` : collision traitée, mais le nom est surprenant ; vérifier que le constat de renommage la signale (non lu).

## Ce qui reste À VÉRIFIER
- Grammaire exacte des chaînes multilignes et séparation d'instructions de cypher-shell (non décrites dans les pages du manuel consultées) : corriger par échappement évite la question.
- Curiosity : validation de cardinalité sur la paire `HasStatus` / `StatusOf` (hors périmètre neo4j).
- `NODE KEY` sur `value` en Enterprise : la contrainte de type `IS :: STRING` commentée est cohérente (5.9+), non exécutée ici.
- Aucune instance Neo4j disponible : aucune requête exécutée, syntaxe relue seulement.

## Sources
- https://neo4j.com/docs/cypher-manual/current/syntax/naming/ (lettres non anglaises admises, accents graves, conventions)
- https://neo4j.com/docs/cypher-manual/5/values-and-types/boolean-numeric-string/ (séquences d'échappement)
- https://neo4j.com/docs/cypher-manual/current/constraints/managing-constraints/ (IF NOT EXISTS, nom unique, valeurs absentes)
- https://neo4j.com/docs/cypher-manual/current/clauses/merge/ (MERGE avec null, contraintes recommandées)
