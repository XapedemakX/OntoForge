# Veille : format Neo4j « Ontology Graph Specification », ohi LinkML, Databricks Ontology Manager

Auteur : agent `veille`. Consultation : 19 déc. 2026. Statut : brouillon pour relecture de Jerem (aucun commit, aucun fichier de code modifié). Relecture croisée à prévoir : expert Neo4j, expert W3C, puis humaniseur.
Légende de confiance : **Confirmé** = lu sur une source primaire ou le dépôt ; **Partiel** = source secondaire ou page incomplète ; **À VÉRIFIER** = non établi.

## Résumé (10 lignes)

1. Le « nouveau format ontology de Neo4j » existe : la **Neo4j Ontology Graph Specification** (« OGS »), annoncée sur le blog Neo4j le 5 nov. 2026, licence Apache 2.0. Confirmé.
2. C'est un document YAML ou JSON (schéma JSON publié) qui décrit nœuds, relations, propriétés, contraintes et index d'un graphe Neo4j. Ce n'est « ni RDF ni OWL » : pas de triplets, pas d'IRI, pas d'inférence (doc officielle). C'est donc un format de schéma de property graph avec du sens métier, pas une ontologie au sens OWL.
3. Neo4j ne fournit pas de convertisseur OWL/SHACL dans la spec : seulement une table de correspondance RDFS/SHACL et des bibliothèques (JVM, JS/TS, Go, Rust). L'affirmation de l'auteur sur l'absence de convertisseurs est cohérente avec la doc.
4. « ohi » (ohi.dev, dépôt NeverBlink-OSS/ohi) est confirmé : Apache-2.0, 62 étoiles, 347 commits, ohi.dev annonce 1 236 ontologies. Les chiffres « plus de 1000 converties » sont plausibles mais le détail « format Neo4j OGS » reste **À VÉRIFIER** (le README lu ne cite pas Neo4j, seule la page ohi.dev le fait).
5. Databricks : « Unity Ontology / Genie Ontology » existe et la doc d'« Ontology Manager » aussi. Mais l'annonce GA du 11 nov. 2026 dit « Ontology Manager : coming soon in Beta ». L'affirmation « Ontology Manager en GA » n'est donc **pas confirmée** (statut non indiqué dans la doc).
6. Métriques de santé et file de recommandations : confirmées dans la doc (conversations, citations ; file « Review queue »). L'« estimation du nombre de conversations concernées » par recommandation n'est **pas** retrouvée.
7. Neo4j OGS : **pertinent, priorité moyenne**. Décision proposée : reprendre en export (cible Neo4j n°2), import en lecture seule ensuite. Effort M.
8. ohi LinkML : **surveiller**, ne pas dépendre. Pas de recouvrement direct (outil de conversion de formats, sans arbitrage humain), mais utile comme banc d'essai.
9. Databricks : **non concurrent** (couche de contexte pour agents, pas d'OWL). Idées à reprendre : métriques de santé d'ontologie (rejoint P-33 et V-10) et domaines. Le reste est à ignorer.
10. Aucune règle du catalogue ne doit changer maintenant ; une règle d'export vers OGS serait à ajouter dans un lot dédié, relu par l'expert Neo4j.

## 1. Neo4j Ontology Graph Specification

### Faits confirmés

| Fait | Source | Confiance |
|---|---|---|
| Format « pour définir, valider et migrer des ontologies pour Neo4j, exprimé en YAML ou JSON », définition normative par JSON Schema | [doc officielle](https://neo4j.com/docs/ontology-graph-spec/), consultée 19/12/2026 | Confirmé |
| Annonce : article de blog du 5 nov. 2026 (Jesús Barrasa, Oskar Hane) ; licence Apache 2.0 | [blog Neo4j](https://neo4j.com/blog/developer/the-neo4j-ontology-graph-specification-a-pragmatic-open-ai-first-approach/), 19/12/2026 (lu via outil de lecture, copie du jour) | Confirmé |
| Contenu : nœuds et relations (ids stables, labels, descriptions, alias), propriétés typées Neo4j (temporel, spatial, vecteur), cardinalité, contraintes (existence, unicité, clé, type), champ de référence vers des termes externes, extensions (index, affichage, mappings de sources) | même blog | Confirmé |
| Structure d'un document : clés `schema`, `version`, `id` obligatoires ; `nodes` (label, description, aliases, properties) ; `relationships` (type, from, to, properties) ; propriétés avec `type`, `must_exist`, `unique` | [Getting started](https://neo4j.com/docs/ontology-graph-spec/format/getting-started/), 19/12/2026 | Confirmé |
| Bibliothèques de lecture, écriture, validation, migration : JVM, JavaScript/TypeScript, Go (même code Kotlin), Rust (implémentation native) | [Libraries](https://neo4j.com/docs/ontology-graph-spec/libraries/), 19/12/2026 | Confirmé |
| Version courante : la 3.0 est référencée (page « Upgrading to 3.0 ») ; l'exemple de schéma cite 1.0.0 | doc officielle | Partiel : numéro exact **À VÉRIFIER** |
| Pas de sérialisation RDF « pour l'instant » ; correspondances documentées avec certains constructs RDFS et SHACL | blog | Confirmé |

### Correspondances et pertes (page Interoperability)

Source : [Interoperability](https://neo4j.com/docs/ontology-graph-spec/format/interoperability/), 19/12/2026. Confiance : confirmé (lecture par outil, formulations de la doc reprises en résumé).

- RDFS : `rdfs:Class` devient un nœud ; une propriété à portée classe devient une relation, à portée datatype une propriété ; `rdfs:label` devient `aliases`, `rdfs:comment` devient `description` ; `rdfs:subClassOf` est aplati en labels « implied ».
- SHACL : `sh:datatype`, `sh:pattern`, `sh:in`, `sh:minCount = 1`, `sh:class` ont un équivalent. `sh:maxCount > 1` devient une liste (sans borne de longueur).
- OWL : **non couvert**. La doc dit que le format n'est ni RDF ni OWL.
- Exclus ou « lossy » : `rdfs:subPropertyOf`, conteneurs, réification, `sh:not/and/or/xone`, SHACL-SPARQL, SHACL-AF, `sh:nodeKind` ; plages de valeurs, longueurs, langues, `sh:closed`, `sh:order` portés seulement en données personnalisées, non appliqués nativement.

### Ce que le format représente, et ce qu'il perd par rapport à OWL

C'est un schéma de property graph enrichi (sens métier, alias, références externes). Par rapport à OWL il ne porte pas : axiomes de classes (équivalence, disjonction, union, intersection, restrictions), caractéristiques de propriétés (transitive, symétrique, inverse, chaînes), hiérarchie de propriétés, individus, inférence. Déduction faite à partir de la doc ci-dessus : ce sont exactement les constructs que le catalogue OntoForge classe « à arbitrer » ou « perdu » (C05 à C09, O05 à O13). Confiance : Partiel (déduction, la doc ne dresse pas la liste OWL).

### Recouvrement avec OntoForge

OntoForge produit déjà pour Neo4j un DDL Cypher, des templates `MERGE`, un schéma JSON et un diagramme (`docs/ARCHITECTURE.md` §2). L'OGS est une représentation déclarative, portable et validable du même schéma. Notre apport reste l'arbitrage OWL vers property graph, que l'OGS ne fait pas.

### Devrait-on produire ou lire ce format ?

- **Produire (export)** : oui, à moyen terme. Les décisions arbitrées d'OntoForge se projettent presque directement (labels, relations avec from/to, propriétés, `must_exist`, `unique`, clés). Les éléments perdus ou validés applicativement iraient dans les extensions ou dans le rapport. Gain 3, effort M. Condition : lire la spec complète (constraints, extensions) et vérifier la stabilité (3.x, risque de changements de version majeure).
- **Lire (import)** : utile mais secondaire (retour d'un schéma existant vers un modèle OntoForge). Gain 2, effort M.
- **Cible Neo4j n°2** : l'OGS est un format de sortie complémentaire pour la cible Neo4j, pas une nouvelle cible. Il ne remplace ni le DDL ni l'ingestion.
- Risque : fragmentation (Neo4j, Ossie, LinkML) ; format récent (moins de deux mois), donc rythme de versions élevé.

## 2. ohi LinkML

| Fait | Source | Confiance |
|---|---|---|
| ohi = « open-source ontology package manager » et registre ; 1 236 ontologies, 7 452 versions (v0.2.7) ; sorties OWL, RDFS, LinkML, Ossie, Neo4j, SHACL « en une commande » | [ohi.dev](https://ohi.dev/), copie du 19/12/2026 | Confirmé (chiffres du site, non audités) |
| Dépôt : NeverBlink-OSS/ohi, Apache-2.0, 62 étoiles, 6 forks, 347 commits ; description « implémentation rapide, portable (JS/JVM/natif) de LinkML » ; paquets Maven Central, npm, PyPI ; Scala apparemment dominant | [GitHub](https://github.com/NeverBlink-OSS/ohi), copie du 3/11/2026 (ancienne) | Confirmé, mais copie datée de six semaines |
| README lu : générateurs JSON Schema, Ossie, OWL, SHACL ; Neo4j non cité ; divergences avec l'implémentation Python de LinkML signalées | même page | Confirmé |
| Lien exact entre « Neo4j » sur ohi.dev et l'OGS de Neo4j ; avertissements de perte | non trouvé | **À VÉRIFIER** |
| Auteur de la publication LinkedIn : Piotr Sowiński ; rattachement à NeverBlink-OSS | non vérifié | **À VÉRIFIER** |
| Apache Ossie : spécification YAML de couches sémantiques, ex-Open Semantic Interchange, incubateur Apache, annonce du 10 juil. 2026 | [ossie.apache.org](https://ossie.apache.org/updates/ossie-enters-apache-incubator/), 19/12/2026 | Confirmé |

Maturité : jeune (version 0.2.x), activité forte, licence permissive. Pas de dépendance à prendre sans lecture du code des convertisseurs OWL et SHACL vers OGS et sans mesurer leur taux de perte.

Évaluation : pas un concurrent (conversion de formats, sans arbitrage ni rapport « auto / à arbitrer / perdu »). Il illustre justement le risque que nous traitons : des conversions mécaniques qui perdent de l'information. Idée à reprendre : le principe d'avertissements de perte, que nous avons déjà de façon plus fine.

## 3. Databricks : Ontology Manager / Unity Ontology

| Fait | Source | Confiance |
|---|---|---|
| Unity Ontology = couche de contexte pour agents : connaissance modélisée (définitions certifiées) et apprise (« snippets » avec score d'autorité) ; citations des snippets utilisés | [doc](https://docs.databricks.com/gcp/en/genie/genie-ontology), 19/12/2026 | Confirmé ; statut GA ou Beta non indiqué |
| Annonce GA du 11 nov. 2026 (mise à jour le 17) : Genie Ontology, domaines et pages en GA ; **Ontology Manager « coming soon in Beta »** | [blog Databricks](https://databricks.com/blog/announcing-ga-genie-ontology) | Confirmé (contredit « GA » pour Ontology Manager) |
| Ontology Manager : exploration par domaine et sous-domaine, domaines et pages, métriques sur 30 jours (conversations avec tour terminé, ayant nécessité l'ontologie, ayant cité un snippet / actif / page ; par domaine : récupérations et citations), onglet « Review queue » de suggestions (domaines à créer, actifs à ajouter), Genie Code pour créer domaines et pages en langage naturel | [doc Ontology Manager](https://docs.databricks.com/gcp/en/unity-ontology/ontology-manager), 19/12/2026 | Confirmé |
| Estimation du nombre de conversations concernées par recommandation | non retrouvée dans la doc lue | **À VÉRIFIER** (peut venir d'une version plus récente de l'interface) |
| Import/export OWL, SHACL ou RDF | non mentionné dans la doc | Confirmé : absent de la doc lue |

Évaluation : produit d'entreprise lié à Unity Catalog et aux agents Genie. Pas de recouvrement fonctionnel (pas de conception OWL, pas de transposition). Le mot « ontologie » y désigne un glossaire gouverné et appris, pas un modèle formel. Le risque est un risque de langage et d'attentes (clients qui assimilent les deux), pas de concurrence.

Idées transposables à OntoForge, sans dépendre de Databricks :
- Métriques de santé d'un modèle (couverture, éléments jamais utilisés en requête, classes sans libellé). Rejoint P-33 et V-10 de `docs/IDEES.md`. Seule la logique « utilisé / cité dans la réponse » s'adapterait à l'assistant de requêtes (P-xx liés aux requêtes) ; sans télémétrie, non applicable.
- Domaines / sous-domaines pour grouper un modèle volumineux : proche de la notion de modules ou d'espaces de noms ; gain 2.
- Recommandations chiffrées par impact : intéressant pour la file d'arbitrage (« 13 constats D13 touchent N classes »). Déjà proche de P-01 et du bouton « appliquer à toute la règle ».

## 4. Tableau de décisions proposées

| Élément | Pertinence | Risque | Opportunité | Gain | Effort | Priorité | Décision proposée |
|---|---|---|---|---|---|---|---|
| Neo4j OGS : export | Haute | Format jeune, versions majeures rapprochées | Export Neo4j déclaratif, interopérable avec l'écosystème Neo4j | 3 | M | Moyenne | **Reprendre** (lot dédié après lecture complète de la spec ; relecture expert Neo4j) |
| Neo4j OGS : import | Moyenne | Faible | Partir d'un schéma Neo4j existant | 2 | M | Basse | **Surveiller** |
| Neo4j OGS : table RDFS/SHACL vers OGS | Moyenne | Faible | Comparer avec nos règles (aplatissement `subClassOf`, `sh:maxCount` vers liste) pour vérifier la cohérence | 2 | S | Moyenne | **Reprendre** (revue de cohérence, sans changer le code) |
| ohi LinkML | Basse | Dépendance à un projet 0.2.x, perte de contrôle | Banc d'essai de nos exports (comparer leurs sorties OWL vers OGS aux nôtres) | 1 | S | Basse | **Surveiller** ; ne pas intégrer |
| Apache Ossie | Basse | Autre périmètre (couche sémantique BI) | Aucun pour l'instant | 1 | L | Basse | **Ignorer** (réévaluer si un client l'exige) |
| Databricks : Ontology Manager / Unity Ontology | Basse en tant que produit | Confusion de vocabulaire | Idées de métriques de santé, domaines, recommandations chiffrées | 2 | S à M | Basse | **Surveiller** le produit ; **reprendre** l'idée de métriques de santé via P-33 / V-10 |

## 5. Points à vérifier avant toute action

1. Lire les pages « Model », « Nodes », « Relationships », « Constraints and indexes » et « Extensions » de la spec Neo4j, ainsi que le dépôt GitHub de la spec (licence confirmée par le blog ; version exacte, rythme de publication, issues). **À VÉRIFIER**.
2. Lire le code du convertisseur « Neo4j » d'ohi et exécuter un cas test sur une de nos ontologies d'exemple (`samples/`) pour comparer pertes signalées et rapport OntoForge. **À VÉRIFIER**.
3. Confirmer auprès de la publication LinkedIn (auteur, date, texte exact) : le contenu fourni n'a pas pu être retrouvé par la recherche web. **À VÉRIFIER**.
4. Statut réel d'Ontology Manager (Beta ou GA) dans l'interface Databricks et présence de l'estimation du nombre de conversations. **À VÉRIFIER**.

## Limites

- Les pages ont été lues par un outil de lecture (résumés), non en texte intégral ; certaines copies sont datées (README ohi du 3 nov. 2026). Les citations sont limitées à quelques mots.
- Les pages de documentation Neo4j et Databricks n'affichent pas de date de dernière mise à jour exploitable.
- Aucun fichier de code, aucun `docs/IDEES.md` n'a été modifié : les propositions ci-dessus sont à reporter dans `docs/IDEES.md` (mention « veille ») après relecture, par exemple V-20 (export OGS), V-21 (revue de cohérence RDFS/SHACL vers OGS), V-22 (métriques de santé, lien P-33).
