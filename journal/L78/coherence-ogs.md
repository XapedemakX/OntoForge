# L78 : revue de cohérence, table RDFS / SHACL → OGS de Neo4j contre le catalogue OntoForge

Auteur : agent du lot L78 (rôle neo4j). Aucune règle n'est modifiée. Sources : page Interoperability de la spec (19/12/2026, voir `spec-ogs.md`), `docs/RULES.md` (catalogue, 72 règles), `backend/ontoforge/mapping/rules/catalog.py`, sorties réelles de `targets/ogs.py` sur `samples/automaint` et `samples/trap`.
Convention : « Neo4j » = ce que dit la table de l'OGS ; « OntoForge » = notre catalogue (reco Neo4j) et notre export. Verdict par ligne : **cohérent**, **écart** (comportement différent, sans contradiction), **contradiction** (les deux ne peuvent pas être vrais), **trou** (nous ne faisons rien).

## 1. Table RDFS

| Construct | OGS (Neo4j) | OntoForge | Verdict |
|---|---|---|---|
| `rdfs:Class` | nœud, labels | C01 `label` | cohérent |
| `rdf:Property` | relation si portée = classe, propriété sinon | O01 / D01 | cohérent |
| `rdfs:domain` / `range` | extrémités `from` / `to`, type | O01, D01 ; O03 (union), O21 / D12 (intersection) | **écart** : OGS n'a qu'un `from` et un `to` par relation. O03 « un type de relation, plusieurs paires » devient N relations OGS de même `type` (l'export le fait) ; les contraintes de relation du DDL sont dupliquées par paire, l'export ne les écrit qu'une fois par type |
| `rdfs:label` | `aliases` | libellé → description et, pour N02, nom de label ; aucun alias exporté | **trou** : aucun `aliases` n'est écrit alors que le format le prévoit et que `PGModel` ne l'a pas (le libellé n'est pas conservé) |
| `rdfs:comment` | `description` | A01 `schema_metadata` ; `description` du PGModel | cohérent ; **écart** de limite : 1 024 caractères en OGS, aucune limite chez nous (l'export tronque et avertit) |
| `rdfs:seeAlso` / `isDefinedBy` | un `reference`, le reste en données personnalisées | A01 | **écart** : nous écrivons dans `reference` l'IRI du terme lui-même (`source`), pas une ressource externe qui le décrit. La spec dit « URI of an external resource describing the node » : la lecture est permissive mais détournée (À VÉRIFIER) |
| `rdfs:subClassOf` | aplati en `implied`, sans inférence | C02 / C03 `multi_label`, C04 `secondary_label` | cohérent. Précision : nos propriétés héritées ne sont pas recopiées ; le DDL pose les contraintes sur le label ancêtre, l'export les place sur le nœud ancêtre. La spec ne dit pas si les outils appliquent `implied` (À VÉRIFIER) |
| `rdfs:subPropertyOf` | exclu, aucun champ | O07 / D11 `most_specific_type`, option matérialiser le parent | cohérent (perte des deux côtés). Notre matérialisation n'a pas d'équivalent OGS : écrite en données personnalisées |
| Conteneurs, réification | exclus | R01 `dereify_relationship` ; R02 `keep_node` | **écart favorable** : la dé-réification (relation porteuse de propriétés) a un champ natif en OGS ; R01 est donc sans perte en export. R02 garde un nœud : aucune perte |
| Cardinalité, énumération, motif | natifs : `count`, `one_of`, `pattern` | O09 / O10 / O16, D08, D13, validations | **écart de portée** (voir §3, points 1, 2 et 3) |

## 2. Table SHACL

| Construct | OGS (Neo4j) | OntoForge | Verdict |
|---|---|---|---|
| `sh:datatype` | `type` Neo4j, appliqué par `PROPERTY_TYPE` | D01, D05 `native_type` ; `IS :: <TYPE>` Enterprise | cohérent. Le décimal n'existe ni chez eux ni chez nous : FLOAT avec perte (D05 le signale, l'export ajoute `OGS-DECIMAL`) |
| `sh:in` | `one_of`, chaînes seulement ; exclusif de `pattern` | D08 `enum_property` + validation ; `Validation(kind=enum)` | **écart** : `one_of` est descriptif (rien ne l'impose), nous avons en plus une requête exécutable. Valeurs non textuelles (entiers, dates) : `one_of` ne porte que des chaînes, l'export écrit leur forme lexicale |
| `sh:pattern` | `pattern`, descriptif | D09 / D13 `validation` | cohérent ; **contradiction partielle** : SHACL autorise `sh:in` et `sh:pattern` ensemble, nous aussi (D08 + D13), OGS l'interdit (règle « pattern et one_of exclusifs »). L'export garde `one_of` et déplace le motif en données personnalisées avec `OGS-PATTERN-ENUM` |
| `sh:minCount = 1` (propriété) | `must_exist` (contrainte `EXISTS`) | `PGProperty.required` ; `IS NOT NULL` Enterprise, validation | cohérent. Minimum > 1 : aucun champ OGS, validation chez nous |
| `sh:minCount` / `maxCount` (relation) | `count`, `min_count`, `max_count`, descriptifs | `Cardinality` (4 valeurs) + `Validation` (bornes `min` / `max` quelconques) | **écart** : OGS porte des bornes entières quelconques, notre `Cardinality` seulement `0..1`, `1`, `0..*`, `1..*`. Les bornes exactes (≥ 2) ne vivent que dans les `Validation`, que l'export écrit en données personnalisées, pas dans `count` (**trou** d'export, proposition D-L78-03) |
| `sh:maxCount > 1` (propriété) | type liste, sans borne | D04 `scalar` / liste ; option nœuds de référence | cohérent (perte de la borne des deux côtés) |
| `sh:class` | `node` ou `label` de l'extrémité | O01 ; labels | cohérent |
| `sh:nodeKind` | perte (IRI / littéral confondus, pas de nœud anonyme) | K04 individus anonymes, D10 (`rdfs:Literal`) | **trou** : nous ne traitons pas `sh:nodeKind` explicitement ; les nœuds anonymes (K04) ont une clé générée que l'OGS ne distingue pas |
| `sh:name`, `sh:description` | `description` seulement | A01 | cohérent |
| `sh:message`, `sh:severity` | données personnalisées, pas de sévérité | `Validation.severity` (Violation / Warning / Info), exécuté dans `validation.cypher` | **écart favorable** : notre sévérité survit dans `custom.validations[].severity`, mais un consommateur OGS ne la verra pas |
| Plages (`minInclusive`…), longueurs | données personnalisées | D09 `validation` (facettes) | cohérent : validations en données personnalisées |
| `sh:languageIn`, `sh:uniqueLang` | données personnalisées, pas de langue sur les valeurs | D06 `per_language_property` (`label_fr`), langues observées | **écart de mécanisme** : chez nous la langue devient une propriété distincte (donc visible dans le schéma), chez Neo4j une note. Notre sortie est plus structurée ; `lang` est écrit par propriété en données personnalisées |
| `sh:equals`, `disjoint`, `lessThan` | données personnalisées | `ValidationKind` : `disjoint`, `other` | partiel : nos validations « other » sont en données personnalisées ; aucune règle dédiée à `equals` / `lessThan` |
| `sh:hasValue` | `one_of` + `must_exist` (approximation) | O12 / D13 `hasValue` : valeur par défaut ou propriété fixe, validation | **écart** : chez nous une valeur par défaut (`default`) et une validation ; l'export n'écrit pas `one_of` + `must_exist`, il écrit la validation et le défaut en données personnalisées |
| `sh:closed`, `ignoredProperties` | données personnalisées, politique | `ValidationKind: closed` | cohérent |
| `sh:order`, `sh:group` | données personnalisées / `display` | aucune | **trou** sans enjeu (présentation) |
| Chemins inverses | direction de la relation | O04 `single_direction`, O14 `reverse_traversal` | cohérent |
| Chemins alternatifs / séquence | données personnalisées | O08 `path_query` (requête) | cohérent (pas de champ natif) |
| `sh:not / and / or / xone`, cardinalité qualifiée | exclus | O16 `validation` (qualifiée), C09 | **écart** : nous gardons une validation exécutable pour la cardinalité qualifiée ; OGS ne porte rien. Perte seulement côté OGS |
| SHACL-SPARQL | exclu (texte brut au mieux) | G01 `report` | cohérent |
| SHACL-AF règles | exclu (inférence) | aucune ; matérialisations (O06, O08, C06) | cohérent : nous matérialisons, ce que la spec exclut. `materializations` écrites en données personnalisées |
| SHACL-AF fonctions | « tools » (requêtes Cypher nommées) | aucune | **trou** : nos requêtes de `validation.cypher` pourraient devenir des `tools` `CANONICAL_READ_QUERY` (piste, D-L78-04) |

## 3. Points d'attention

1. **Sémantique des décomptes de relation (contradiction possible).** La doc dit « per node at this end » et son exemple lit « every movie has at least one actor » pour `to: min_count: 1`. Nous avons donc écrit `from` = `Cardinality.out` (relations sortantes par nœud source) et `to` = `Cardinality.in_` (entrantes par nœud cible). Si l'outil de Neo4j lit l'inverse (multiplicité UML : nombre de cibles par source), tous nos décomptes seraient transposés. **À VÉRIFIER** avec un exemple officiel contenant `max_count` ; en attendant l'export avertit (`OGS-CARDINALITY`).
2. **Descriptif contre appliqué.** Chez Neo4j, seuls les labels, `must_exist` / `unique` / `key` et les quatre contraintes sont appliqués ; cardinalités, `one_of`, `pattern` sont descriptifs. Notre rapport « auto / à arbitrer / perdu » classe O09 / O10 en « à arbitrer » avec compensation `validation` : l'export ne doit jamais être présenté comme une garantie. Vérifié : l'écran et les avertissements le disent.
3. **Édition.** Le format ne distingue pas Community et Enterprise. Notre DDL range `NODE KEY`, `IS NOT NULL`, `IS :: TYPE` dans une section Enterprise commentée. L'OGS les écrit tous (`KEY`, `EXISTS`, `PROPERTY_TYPE`) : un consommateur Community peut échouer. Proposition D-L78-05 : option « Community » de l'export.
4. **Plein texte.** Notre index plein texte unique multi-labels ne respecte pas la règle OGS « les propriétés d'un index sont celles de son nœud » : l'export le scinde par label (noms suffixés). Seul écart de noms avec le DDL (avertissement `OGS-FULLTEXT-SPLIT`).
5. **Clé primaire.** Notre `uri` (K01, marqueur `urn:ontoforge:iri`) devient une propriété ordinaire ; OGS n'a aucune notion d'identité IRI (« pas de distinction IRI / nœud anonyme »). Aucune perte pour Neo4j ; pour un futur import OGS vers OWL (piste), la correspondance IRI est à reconstruire.
6. **Classe abstraite (C04).** Un `secondary_label` n'a aucun nœud « propre » ; en OGS son identifiant est son label, que les sous-types portent en `implied`. Si les outils Neo4j attendent des nœuds portant l'identifiant, un type abstrait est trompeur : marqué `custom.abstract: true`.
7. **Ce que l'OGS ne dit pas de OWL.** Toute la famille C05 à C13, O05 à O21 (hors cardinalités), I02 à I05 : aucun champ. Nos constats restent la seule trace ; l'export les liste (résumé + `findings`) en données personnalisées pour qu'un consommateur sache qu'une perte existe.

## 4. Règles à réviser et propositions (aucune appliquée)

| Id | Proposition | Nature | Statut |
|---|---|---|---|
| D-L78-02 | Écrire `aliases` (`rdfs:label` dans les langues du projet) : conserver le libellé dans `PGModel` (champ facultatif) ou le relire dans l'ontologie à l'export | amélioration d'export, pas de règle | À CONFIRMER par Jerem |
| D-L78-03 | Reporter dans `count` / `min_count` / `max_count` les bornes exactes des `Validation` de cardinalité (≥ 2) et élargir `Cardinality` ; réviser O09, O10, O16, D13 pour lire ces bornes | révision de règles O09 / O10 / O16 / D13 et de `PGModel` | À CONFIRMER par Jerem |
| D-L78-04 | Exposer les requêtes de `validation.cypher` comme `tools` (`CANONICAL_READ_QUERY`) du document | extension d'export | À CONFIRMER par Jerem (À VÉRIFIER : usage prévu des `tools` par Neo4j) |
| D-L78-05 | Option d'export « Community » : omettre `KEY`, `EXISTS`, `PROPERTY_TYPE` (ou les remplacer par `UNIQUE`) | option d'export | À CONFIRMER par Jerem |
| D-L78-06 | Constat d'information « export OGS » par règle (ex. D08 : `one_of` descriptif, chaînes seulement ; D08 + D13 : motif déplacé) afin que l'arbitrage montre la perte avant l'export | nouvelle règle d'information (catalogue) | À CONFIRMER par Jerem |
| D-L78-07 | Revoir l'usage de `reference` : n'y mettre que des ressources externes (skos:exactMatch, `rdfs:isDefinedBy`), pas l'IRI du terme | correction d'export, à décider avec D-L78-02 | À CONFIRMER par Jerem |

## 5. Conclusion
Les règles de base (C01, C02 à C04, D01, D04, D05, K01, K02, O01, O04, R01) sont cohérentes avec la table de Neo4j ; les écarts portent sur ce que nous gardons en plus (validations exécutables, sévérité, matérialisations) et sur trois trous d'export (aliases, bornes exactes, `tools`). Un seul point peut invalider une partie de l'export : la sémantique des extrémités de relation (§3.1), à lever avant toute diffusion externe.
