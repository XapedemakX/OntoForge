# L78 : lecture de la spécification Neo4j Ontology Graph Specification (OGS)

Auteur : agent du lot L78. Consultation : 19 déc. 2026. Méthode : WebFetch sur la documentation officielle et sur le dépôt GitHub (résumés produits par l'outil de lecture, jamais le texte intégral ; les pages Model, Nodes, Relationships, Properties, Constraints and indexes, Extensions, Shorthand, Rules, Versioning, Interoperability, Getting started, Validation, Upgrading to 3.0 et Concepts ont été lues). Citations limitées à quelques mots.
Légende : **Confirmé** = lu sur la page officielle ; **Partiel** = résumé d'outil ou page muette ; **À VÉRIFIER** = non établi.

## 1. Sources

| Source | URL | Lecture | Confiance |
|---|---|---|---|
| Annonce (blog, 5 nov. 2026, J. Barrasa et O. Hane) | https://neo4j.com/blog/developer/the-neo4j-ontology-graph-specification-a-pragmatic-open-ai-first-approach/ | 19/12/2026 | Confirmé |
| Documentation (accueil) | https://neo4j.com/docs/ontology-graph-spec/ | 19/12/2026 | Confirmé |
| Model, Nodes, Relationships, Properties | https://neo4j.com/docs/ontology-graph-spec/format/reference/{model,nodes,relationships,properties}/ | 19/12/2026 | Confirmé |
| Constraints and indexes, Extensions | https://neo4j.com/docs/ontology-graph-spec/format/reference/{constraints-and-indexes,extensions}/ | 19/12/2026 | Confirmé |
| Shorthand, Rules, Versioning, Concepts, Getting started | https://neo4j.com/docs/ontology-graph-spec/format/{shorthand,rules,versioning,concepts,getting-started}/ | 19/12/2026 | Confirmé |
| Interoperability (table RDFS / SHACL) | https://neo4j.com/docs/ontology-graph-spec/format/interoperability/ | 19/12/2026 | Confirmé |
| Validation (bibliothèques), Upgrading to 3.0 | https://neo4j.com/docs/ontology-graph-spec/libraries/validation/ et .../upgrading-to-3/ | 19/12/2026 | Confirmé |
| Dépôt | https://github.com/neo4j/ontology-graph-spec (fichier `LICENSE` : Apache License 2.0 ; schéma à la racine : `ontology-graph-spec.schema.json`) | 19/12/2026 (copie de l'outil datée d'oct. 2026) | Confirmé pour la licence, Partiel pour le contenu |
| JSON Schema normatif | https://neo4j.com/docs/ontology-graph-spec/3.0.0/schema.json (alias `/current/`) | 19/12/2026 | Résumé seulement (voir §8) |

## 2. Version visée

- Versions publiées selon la page Versioning : **1.0.0, 1.1.0, 1.2.0, 2.0.0, 3.0.0** (aucune date donnée). La page Model et la page Getting started citent l'URL du schéma **3.0.0** ; la page d'accueil pointe « Upgrading to 3.0 ». L'article de blog (5 nov.) citait encore 1.0.0 et 1.1.0 : le format a donc changé de version majeure deux fois en six semaines.
- **OntoForge cible 3.0.0.** URI écrit dans le document : `https://neo4j.com/docs/ontology-graph-spec/3.0.0/schema.json`. La page Versioning demande que l'URL corresponde à une version publiée, sans espace parasite.
- 3.0.0 retire `FLOAT32`, `INTEGER8/16/32` et `LIST<ANY>` (hors `VECTOR<...>`), ajoute `LIST<UUID>`. Un document 3.0.0 peut être réécrit en 2.0.0 (`LIST<UUID>` devient `LIST<STRING>`). Les bibliothèques migrent les anciens documents à la lecture.
- Risque : une version 4 est plausible. Le numéro de version est donc une constante unique du code (`OGS_SPEC_VERSION`).

## 3. Structure d'un document

Un seul document YAML ou JSON (Confirmé), validé structurellement par le JSON Schema, tout champ non défini est interdit (Confirmé : « any field it doesn't define is not allowed »). Le schéma ne vérifie pas les références croisées : la page Rules les liste, les bibliothèques les contrôlent.

Champs du modèle (Confirmé) :

| Champ | Type | Obligatoire |
|---|---|---|
| `schema` | URI du schéma de la version suivie | oui |
| `version` | chaîne libre, version du document (non interprétée) | oui |
| `id` | identifiant du modèle, en général kebab-case du nom | oui |
| `name`, `description` | chaînes | non |
| `nodes` | table id → nœud | non |
| `relationships` | table id → relation | non |
| `extensions` | `data_source_tables`, `data_source_mappings`, `tools`, `custom` | non |

Les ids de nœud et de relation sont distincts des labels et types : un label peut être renommé sans casser les références. Aucune règle de syntaxe d'id n'est donnée (À VÉRIFIER, le schéma 3.0.0 pourrait en imposer une ; nos ids sont en `[a-z0-9-]`).

**Nœud** (aucun champ obligatoire) : `label` (raccourci de `labels.identifier`), `labels` {`identifier`, `implied` (liste), `optional` (liste), `extensions`}, `properties` (table nom en base → propriété), `constraints` (table id → contrainte), `extensions`, `description`, `aliases`, `reference`.
Concepts : le label identifiant désigne le nœud ; un label « implied » est porté par tous les nœuds du genre (la page cite « every actor is a person »), un label « optional » par certains seulement. La page ne dit pas si les outils appliquent `implied` / `optional` (Partiel).

**Relation** : `type`, `from`, `to` obligatoires ; `properties`, `constraints`, `extensions`, `description`, `aliases`, `reference` facultatifs. Une extrémité (`from` / `to`) : `node` (id), `label`, `count`, `min_count`, `max_count`. Règles : `count` exclusif de `min_count` / `max_count` ; pas de valeur négative ; `min_count` ≤ `max_count`. Sémantique : « per node at this end ». L'exemple de la page (`to: min_count: 1` sur `ACTED_IN`) correspond à « every movie has at least one actor » (page Concepts) : le décompte est donc celui des relations vues **depuis chaque nœud situé à cette extrémité**. La page Relationships ne l'explique pas ; notre lecture est **Partiel, À VÉRIFIER** (cf. `coherence-ogs.md`). Aucune relation non orientée ni symétrique n'existe dans le format.

**Propriété** (tous champs facultatifs) : `type`, `dimension`, `must_exist` / `unique` / `key` (raccourcis de contraintes), `extensions`, `name` (nom en base si différent de la clé, **supprimé en 2.0.0** : la clé de la table est le nom en base), `description`, `aliases`, `reference`, `pattern`, `one_of` (liste de chaînes ; `pattern` et `one_of` s'excluent, règle Rules).

## 4. Types de propriétés (3.0.0)

Confirmé (page Properties, relue contre Upgrading to 3.0) : `STRING` ; `INTEGER`, `FLOAT` ; `BOOLEAN` ; `DATE`, `LOCAL TIME`, `ZONED TIME`, `LOCAL DATETIME`, `ZONED DATETIME`, `DURATION` ; `POINT` ; `UUID` ; `ANY` ; `VECTOR<FLOAT|FLOAT32|INTEGER|INTEGER32|INTEGER16|INTEGER8>`. Tous (sauf `UUID` en liste dans la page Properties, qui date d'avant 3.0 ; 3.0 ajoute `LIST<UUID>`, et `VECTOR`) acceptent la forme `LIST<...>`. La page Properties (copie du 3 déc.) liste encore `FLOAT32`, `INTEGER8/16/32` : elle est antérieure à 3.0, la page Upgrading prime (Partiel). `ANY` revient à omettre `type`. Pas de décimal ni de MAP.

## 5. Contraintes et index

- Contraintes sous `constraints` d'un nœud ou d'une relation ; clé = id libre. Champs : `type` (obligatoire : `EXISTS`, `UNIQUE`, `KEY`, `PROPERTY_TYPE`), `properties` (obligatoire, liste de noms de propriétés du même élément), `name` (nom en base, facultatif, ≤ 800 caractères), `extensions`. `EXISTS` et `PROPERTY_TYPE` : exactement une propriété. Pas de doublons dans `properties`.
- Index sous `extensions.indexes` du nœud ou de la relation. Types : `FULLTEXT`, `POINT`, `RANGE`, `TEXT`, `VECTOR`, `LOOKUP`. Champs : `type`, `labels` (nœud, obligatoire), `properties` (obligatoire), `options`, `custom`, `name`. `options.type` doit égaler `type`.
- Un seul espace de noms pour tous les index et contraintes (comme Neo4j) ; un `name` explicite ne doit apparaître qu'une fois (validateurs « Consistent Schema »).
- Les raccourcis `must_exist` / `unique` / `key` s'ajoutent aux contraintes longues sans les remplacer (doublon signalé par les validateurs). Le raccourci ne permet pas de nommer la contrainte : OntoForge écrit la forme longue pour garder les noms du DDL.
- **Appliqué par la base** selon la page Interoperability : labels identifiant et type, `must_exist`, `unique`, `key`, les quatre types de contrainte. **Descriptif seulement** : extrémités et décomptes de relation, `one_of`, `pattern`, noms, descriptions, alias, références, extensions. Les bibliothèques valident le document, jamais les données. (Partiel : la page Concepts reste muette sur ce point.)
- Édition Neo4j : le format ne dit rien de Community / Enterprise. `EXISTS`, `KEY` et `PROPERTY_TYPE` sont des contraintes Enterprise sur Neo4j 5 (notre SKILL) : un consommateur Community échouera à les créer (À VÉRIFIER : comportement des outils Neo4j qui lisent le format).

## 6. Extensions et données personnalisées

- `custom` : objet libre, sans signification pour la spec, **sans `null`** (ni en valeur de table ni en élément de liste) ; présent sur modèle, nœud, affichage de nœud, relation, table, colonne, clés étrangères et les trois mappings ; **absent** des outils. Convention : regrouper sous une clé au nom de l'outil (OntoForge : `ontoforge`).
- Extensions de modèle : `data_source_tables`, `data_source_mappings`, `tools`, `custom`. De nœud : `indexes`, `display` (`x`, `y`, `colour` facultative), `tools`, `custom`. De relation : `indexes`, `tools`, `custom`.
- `tools` : actions Cypher nommées (`CANONICAL_READ_QUERY` / `CANONICAL_WRITE_QUERY`, paramètres tous obligatoires, id `^[a-zA-Z0-9_-]{1,64}$`), jamais exécutées par le format. Piste pour nos requêtes de validation (hors lot : À VÉRIFIER, la spec prévoit des requêtes « canoniques » exposées à des agents, pas des contrôles de qualité).
- Tables et mappings (import de données) : hors périmètre du lot.
- **Propriété `extensions` d'une propriété** : décrite comme « custom data » ; on ne sait pas si c'est un objet libre ou `{custom: ...}` (À VÉRIFIER). OntoForge n'écrit **rien** à ce niveau : les informations par propriété vont dans `custom` du nœud ou de la relation.

## 7. Règles de validation (page Rules, Confirmé) et limites de taille

- Intégrité : `from.node` / `to.node` désignent des ids de nœuds ; `properties` des contraintes et index désignent des propriétés de l'élément porteur (**conséquence** : un index plein texte multi-labels ne peut porter que les propriétés de son nœud hôte).
- Unicité : alias, `implied` et `optional`, `labels` et `properties` d'un index, `properties` d'une contrainte.
- Longueurs (points de code Unicode) : nom du modèle 256 ; description du modèle 65 536 ; description de nœud, relation, propriété 1 024 ; clé de propriété 256 ; nom de contrainte ou d'index 800. Une clé de propriété ne peut pas être vide.
- Cinq jeux de validateurs dans les bibliothèques : Core, Labelled, Consistent Schema, Mappable, Well Constrained (toute propriété et contrainte exigée sur chaque nœud, pratique recommandée) ; chaque anomalie a un `code` stable et un `path` RFC 6901.

## 8. Schéma JSON : licence et vendorisation

- Licence du dépôt : Apache License 2.0 (fichier `LICENSE` lu ; la ligne de copyright est le gabarit de l'annexe). Le blog l'annonce aussi. **Confirmé.**
- **Le texte du schéma n'a pas pu être récupéré verbatim** : l'outil de lecture ne renvoie que des résumés, et `curl` vers neo4j.com est bloqué par le proxy de la session. Vendoriser un schéma reconstitué de mémoire serait inventer un fichier officiel : **non fait**.
- Conséquence : `backend/ontoforge/targets/ogs_schema.json` est un schéma **écrit par nos soins** (draft 2020-12), qui reprend ce qui précède ; il est plus strict que le schéma officiel sur certains points (ids en `[a-z0-9-]`, longueurs, `pattern` / `one_of` exclusifs) et ne s'y substitue pas. Une validation avec le schéma officiel (`check-jsonschema` ou bibliothèque JVM / JS / Go / Rust) reste à faire à la main avant diffusion publique : **À VÉRIFIER**, voir `journal/L78/defauts.md`.
- Si le schéma officiel devenait accessible, le copier tel quel (en-tête Apache 2.0, mention d'origine et de date) sous `backend/ontoforge/targets/ogs/` et ajouter un test qui valide nos documents contre lui, en plus du nôtre.

## 9. Ce que la spécification ne porte pas (Confirmé, page Interoperability)

`rdfs:subPropertyOf`, conteneurs et réification RDF, `sh:not / and / or / xone`, cardinalités qualifiées, SHACL-SPARQL, règles SHACL-AF, inférence, distinction IRI / nœud anonyme, sévérité, étiquettes de langue sur valeurs, ciblage SHACL (`sh:targetClass`). **OWL n'est pas couvert** (format « ni RDF ni OWL » : équivalence, disjonction, union, restrictions, caractéristiques de propriété, individus). Autres absences vérifiées : pas de relation non orientée / symétrique, pas de type de relation inverse, pas de graduation des contraintes (aucune sévérité), pas de cardinalité de propriété autre que `must_exist` (`sh:minCount` > 1 et `sh:maxCount` > 1 sans borne de liste).

Table RDFS / SHACL → OGS : voir `journal/L78/coherence-ogs.md` (confrontation avec notre catalogue).

## 10. Niveau de confiance global

- Structure, types, contraintes, index, règles, versions : **bonne** (plusieurs pages concordantes, relues deux fois), mais lue par résumés d'outil.
- Sémantique des décomptes de relation, `extensions` d'une propriété, syntaxe des ids, comportement de `implied` : **À VÉRIFIER**.
- Schéma JSON officiel : **non lu** ; décisions de conception fondées sur la documentation, pas sur le schéma.
- Décision : la spec est lisible et assez stable pour un export (D-L78-01). Chaque point À VÉRIFIER est marqué dans le code, dans les avertissements de l'export et dans `defauts.md`.
