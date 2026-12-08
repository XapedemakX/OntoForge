# Rapport d'analyse : corpus NotebookLM « Semantic approach »

Auteur : agent `sources`. Date : 7 déc. 2026. Branche `lot/sources-notebooklm`.
Corpus : 51 sources exportées d'un carnet NotebookLM (cours d'ontologie en français, Protégé, normes W3C, articles PG contre RDF, Data Therapy, gouvernance). Notes détaillées : [evaluation.md](evaluation.md). Lectures conseillées : [a-lire-en-premier.md](a-lire-en-premier.md).

Conventions : `Sxx` renvoie au tableau d'évaluation. **Fait** = vérifié dans la source ou dans le code d'OntoForge ; **avis** = opinion de l'auteur de la source ; **interprétation** = conclusion de l'analyste. Trois documents de contexte client (S04, S42, S27) sont cités par identifiant seulement, sans nom d'entreprise, de projet ni de personne.

## Synthèse : les dix constats qui comptent

Classés par valeur pour OntoForge (gain attendu rapporté à l'effort).

1. **Les langues déclarées en SHACL sont ignorées par la transposition.** *Fait (code).* `sh:languageIn` et `sh:uniqueLang` sont lus par `shacl/import_shapes.py` et recopiés par `shacl_to_pg.py`, mais la règle D06 prend ses langues dans les littéraux observés, puis `fr`, `en` par défaut (`mapping/rules/data.py`, `_langs`). La norme (S45) et la formation SHACL (S44, exemple `skos:prefLabel` + `sh:uniqueLang true`) en font pourtant le moyen ordinaire de dire « une valeur par langue, dans ces langues-là ». *Interprétation* : D06 devrait prendre `sh:languageIn` comme liste des propriétés `label_<lang>` et `sh:uniqueLang` comme preuve qu'elles sont scalaires. Gain fort, effort S. *(Corrigé, voir relecture W3C/SHACL : `sh:languageIn` est une liste de plages de langue BCP47 comparées par `langMatches`, pas de codes exacts ; `sh:uniqueLang` ne vaut que sur une forme de propriété.)*

2. **Une ontologie à IRI opaques donne des noms de types illisibles.** *Fait (code)* : N01 et la construction dérivent les noms du nom local de l'IRI (`mapping/rules/naming.py`). *Fait (sources)* : le guide S32 donne des identifiants codés (« A132456Z ») et le cours S06 rappelle que « l'URI d'un concept est une référence, ce n'est pas un terme ». Les ontologies de référence (BFO, OBO) font de même. *Interprétation* : il manque une règle « N02 : nom local opaque → nom tiré de `skos:prefLabel` ou `rdfs:label` (langue de référence), IRI gardée en clé ». Gain fort pour tout client qui arrive avec une ontologie publiée. *Correction (relecture Curiosity/Neo4j)* : effort S à M, car les fonctions de nommage des deux profils suppriment les caractères accentués au lieu de les translittérer (« Équipement de levage » donne `QuipementDeLevage`, « Pompe à chaleur » donne `PompeChaleur`) : une translittération est un préalable.

3. **Les propriétés « type, catégorie, niveau, statut » sont des listes de référence cachées.** *Avis argumenté* (S42) : une propriété de données nommée `hasStatus`, `hasLevel`, `hasImpactCategory`… à valeurs texte signale une liste finie qu'il faut modéliser en liste SKOS, avec règles de conversion des valeurs. *Interprétation* : heuristique de détection (nom + portée `xsd:string` + valeurs observées peu nombreuses) qui propose C08 / D08 (`reference_nodes` ou `enum_property`) et alimente la phase 3 de Data Therapy (correspondance source vers concept). *Correction (relecture Curiosity/Neo4j)* : l'option `reference_nodes` de D08 (et de D04) est au catalogue mais n'est pas implémentée pour les propriétés de données (aucun nœud ni arête créé ; la valeur reste une propriété et la validation `enum` est conservée, vérifié par exécution). Gain fort, mais effort M et non S ; et « valeurs observées » suppose des individus, or l'ontologie est passée sans eux (D-L14-01) : seules les valeurs `sh:in` ou `owl:oneOf` sont fiables.

4. **L'union dans un domaine ou une portée est un symptôme, pas seulement un cas à transposer.** *Avis argumenté* (S42) : un `or` en domaine signale soit une super-classe manquante, soit une propriété trop générique à scinder, soit un domaine à laisser ouvert, la contrainte locale passant par une restriction `only`. Le même document conseille de supprimer les restrictions `min 0` et les restrictions locales qui répètent le domaine ou la portée. *Fait* : OntoForge transpose ces unions (D03, O03) sans rien conseiller sur la conception. *Interprétation* : trois avertissements de conception (union de classes éloignées, `min 0`, restriction redondante), avec la proposition de correction. Gain moyen à fort, effort S.

5. **Le catalogue OOPS! offre des contrôles prêts à coder.** *Fait* (S07, S08, qui citent le catalogue de pièges OOPS!) : P25 (propriété déclarée inverse d'elle-même au lieu de symétrique), P26 (inverse déclaré sur une propriété symétrique), P05 (inverses incohérents : domaine de l'une différent de la portée de l'autre : **avertissement, pas erreur**, voir relecture), P27 (équivalence abusive : détectable seulement par heuristique), P13 (inverse absent). OntoForge couvre déjà P06 (BP03), P11 (BP02) et P19 (D12 / O21). S04 ajoute des règles de taxinomie vérifiables : au moins deux sous-concepts par concept non feuille, un seul terme préféré par langue, des synonymes ; S13 ajoute les conflits SKOS (deux concepts à la fois `broader` et `related`). Gain moyen, effort S. À relire par l'expert W3C : P13 doit rester une information (le Neo4j recommandé stocke un seul sens).

6. **Une règle se classe sur deux axes, et ce classement dit où elle s'exécute.** *Avis de formateur* (S44) : structurelle ou métier, sur une source seule ou dans le contexte du graphe complet. *Interprétation* : ce classement manque à la fiche de règle Data Therapy (`BusinessRule` n'a pas de champ de portée, *fait*) et aux `validations` du PGModel. Une règle « source seule » va dans le connecteur Curiosity, à l'ingestion ; une règle « en contexte » devient une requête après chargement (Cypher pour Neo4j). *Correction (relecture Curiosity/Neo4j)* : pour Curiosity le connecteur généré exécute déjà les deux familles (contrôles de propriétés à l'`AddOrUpdate`, contrôles de liens, cardinalités et degrés après les `Link`, voir `_validation_graph_checks`). La vraie frontière est « le lot en mémoire suffit » (connecteur) contre « il faut le graphe déjà chargé, autres sources comprises » (requête après chargement, API de requête Curiosity : À VÉRIFIER). Le brouillon SHACL / SPARQL de la fiche peut en dépendre (SHACL Core pour le structurel, SPARQL pour le métier en contexte). Gain fort pour l'atelier, effort S à M.

7. **Les règles SWRL tombent dans G01 sans compensation.** *Fait (code)* : aucune mention de SWRL dans le moteur ni dans le catalogue. *Fait (sources)* : S15 et la synthèse S24 présentent SWRL comme le moyen courant d'écrire des règles dans Protégé. *Interprétation* : une règle dédiée « règle SWRL → matérialisation à l'ingestion ou requête, brouillon `CONSTRUCT` à relire » (corrigé : SWRL est une soumission de membre W3C de 2004, hors OWL 2 ; le brouillon ne couvre qu'une partie, voir relecture), sur le modèle du `becomes` des fiches de règle (D-L58-06). Gain moyen, effort M.

8. **SHACL 1.2 touche directement la transposition, mais reste un brouillon.** *Fait* (S43, brouillon W3C du 1er sept. 2025) : `sh:reifierShape` valide les métadonnées d'un triplet (l'équivalent des propriétés d'arête), les contraintes de liste (`sh:memberShape`, longueur, unicité) correspondent aux `LIST<T>` de Neo4j, `sh:closed sh:ByTypes` ferme une forme en tenant compte de l'héritage, et une option permet de lire les `rdfs:subClassOf` dans le graphe des shapes (corrigé : option d'implémentation, pas règle par défaut ; numéros de section propres à chaque version du brouillon, voir relecture). Le corpus contient une version plus ancienne que celle suivie par la veille (02/11/2026, `normes.md`) ; la dernière lue lors de la relecture est du 4 déc. 2026. *Interprétation* : ne rien coder (P-29, V-20), mais préparer dès maintenant la table de correspondance pour le jour où la norme sera stable.

9. **Garder la vision du métier à part de celle de l'architecte.** *Avis argumenté* (S42) : une ontologie « telle quelle » qui capture le modèle exprimé par le métier sans rien y ajouter, et une ontologie d'extension qui l'importe (`owl:imports`) et ajoute super-classes, sous-propriétés et domaines. On peut ainsi toujours montrer au métier « sa » vision. S02 dit la même chose en théorie : une ontologie est la vision d'un groupe dans un contexte. *Interprétation* : pour Data Therapy, la promotion depuis l'atelier pourrait écrire dans un module « métier » et l'éditeur dans un module « extension ». Gain moyen, effort M à L (touche aux imports, M02, et au diff de versions).

10. **Gouvernance graduée et propriétaires nommés.** *Fait* (S13) : un éditeur de taxinomies du marché règle chaque contrôle qualité sur ignorer, signaler ou bloquer. *Avis* (S17) : chaque vocabulaire a un propriétaire nommé, une personne et une équipe (si la personne part, l'équipe reste). *Fait (code)* : le glossaire de l'atelier n'a pas de propriétaire ; la matrice des sources en a un (`DataSource.owner`). *Interprétation* : propriétaire de terme (personne + équipe) dans le glossaire, effort S ; politique de qualité par projet (ignorer, signaler, bloquer la publication d'une version), effort M, en tension avec D-L49-01 (voir plus bas).

## Recommandations : reprendre, adapter, ignorer

| # | Recommandation | Verdict | Gain | Effort | Sources | Expert à consulter |
|---|---|---|---|---|---|---|
| R1 | D06 piloté par `sh:languageIn` et `sh:uniqueLang` | Reprendre | 4 | S | S44, S45 | shacl, curiosity |
| R2 | N02 : nom tiré du libellé quand le nom local est opaque | Reprendre | 4 | S | S06, S32 | w3c, curiosity, neo4j |
| R3 | Détection des propriétés type / catégorie / statut → liste de référence | Reprendre | 4 | S-M | S42 | w3c, curiosity |
| R4 | Avertissements de conception : union de classes éloignées en domaine, `min 0`, restriction redondante avec le domaine | Reprendre | 3 | S | S42, S07 | w3c |
| R5 | Contrôles OOPS! P25, P26, P05, P27 (P13 en information) et règles de taxinomie | Reprendre | 3 | S | S04, S07, S13 | w3c |
| R6 | Portée des règles (structurelle ou métier, source seule ou en contexte) sur la fiche de règle et les validations | Adapter | 4 | S-M | S44 | shacl, query, curiosity |
| R7 | Règle SWRL dédiée | Adapter | 3 | M | S15, S24 | w3c, query |
| R8 | Table de correspondance SHACL 1.2 → PG, non codée | Adapter (documentation) | 3 | S | S43 | shacl, neo4j |
| R9 | Citer la règle OWL 2 RL de chaque matérialisation (prp-trp pour O06, prp-spo1 pour O07 / D11, prp-spo2 pour O08, prp-inv1/2 pour O04, cax-sco pour C02…) | Reprendre | 2 | S | S40 | w3c |
| R10 | Modules « métier » et « extension » pour la promotion Data Therapy | Adapter | 3 | M-L | S42, S02 | w3c, scout |
| R11 | Propriétaire de terme (personne + équipe) dans le glossaire | Reprendre | 2 | S | S17 | scout |
| R12 | Politique de qualité par projet (ignorer, signaler, bloquer la publication) | À décider par Jerem | 3 | M | S13 | w3c, chef |
| R13 | Test de réversibilité : le PGModel généré permet-il de retrouver l'OntoModel, et où perd-on ? | Adapter | 3 | M | S18 | neo4j, curiosity |
| R14 | Proposer des shapes à partir des données d'exemple (triplestore local) | Adapter | 3 | M | S23, S19 | shacl |
| R15 | Import de profils en tableur (DCTAP, ou tableur avec syntaxe Manchester) pour les analystes métier | Adapter | 3 | M | S23, S42 | shacl, scout |
| R16 | Question « classe ou valeur de liste ? » dans la phase 1 de Data Therapy, à côté de « passeport ou tampon » | Adapter | 2 | S | S50, S48 | scout |
| R17 | Explications d'insatisfiabilité : liste des causes typiques (P-28) | Adapter | 2 | S | S10 | w3c |
| I1 | Pages commerciales, billets d'opinion, tutoriel RAG, résumé arXiv | Ignorer | – | – | S01, S14, S22, S28, S29, S33 | – |
| I2 | Synthèses NotebookLM comme preuves | Ignorer comme source ; garder S24 comme brouillon de glossaire | – | – | S24, S26, S34 | – |

Les propositions R1 à R17 sont reportées dans `docs/IDEES.md` (section « Sources 7/12 », identifiants SRC-01 à SRC-17). Aucune n'est codée ici : une idée retenue devient un lot, relu par l'expert indiqué.

## Ce qui renforce ou contredit une décision déjà prise

| Décision | Source | Effet | Commentaire |
|---|---|---|---|
| D-L49-03 (ajout de classe, relation, attribut = version mineure) | S32 §2.9.2, S11 | **Contredit** | Les deux sources classent tout ajout ou retrait de concept en majeure. Mais S32 cite SemVer dans la même section (mineure = ajout compatible) : le guide se contredit lui-même. Rien à changer ; le guide d'OntoForge peut dire pourquoi il suit SemVer. |
| D-L49-01, dernier point (BP08 à BP16 jamais des erreurs) | S13 | **Tension** | S13 montre l'intérêt de pouvoir bloquer certains contrôles. Ce n'est pas une contradiction de norme, c'est un choix de produit : à proposer à Jerem (R12), sans le présumer. |
| BP07 et N01 (noms lisibles dérivés de l'IRI) | S06, S32 | **Tension** | Les sources recommandent des IRI opaques. OntoForge n'interdit rien mais produirait des noms illisibles et des avertissements BP07 (ex. `BFO_0000001`). R2 lève la tension sans changer BP07 pour les IRI lisibles. |
| D-034 et D-L14-01 (SHACL sans inférence ; ontologie passée sans ses individus) | S43 §1.5, §5.3 ; S44 | **Renforce** | SHACL 1.2 n'exige aucune inférence RDFS et propose de lire les sous-classes dans le graphe des shapes. |
| C04 `merge_into_leaves`, D-L15-01 | S42 | **Renforce** | « Ne déclarer des shapes que pour les classes réellement instanciées. » |
| O04, recommandation Neo4j `single_direction` | S42 contre S06 / S07 | **Renforce** (S42) ; divergence entre sources | S42 : inverses permis dans l'ontologie, un seul sens instancié dans le graphe. Le cours (S06, P13) veut une inverse pour chaque relation. OntoForge suit S42 ; Curiosity garde ses paires d'arêtes, qui sont une convention (la doc dit : « Direction is a naming convention », ajouter une arête réciproque si l'on parcourt dans les deux sens), pas un mécanisme natif. |
| P-29, V-20 (ne pas coder SHACL 1.2 ni RDF 1.2 avant stabilité) | S43, S18 | **Renforce** | S43 est un brouillon plus ancien que celui suivi ; S18 décrit RDF-star « en discussion » (2024). |
| D-L58-03 (atelier nommé DATA THERAPY) | S17 | **Point d'attention** | Le terme est employé publiquement depuis au moins une vidéo de 2022 (entretien d'une ontologue en entreprise sur une chaîne YouTube spécialisée), où il est attribué à l'animatrice de la chaîne. Rien n'indique un dépôt de marque (**À VÉRIFIER** avant toute communication publique, D-L54). Citer cette origine dans la documentation de l'atelier serait honnête et utile. |
| D-L58-06 (brouillon `sh:SPARQLRule` pour les règles `becomes`) | S44, S23 | **Point d'attention** | Les règles SHACL avancées sont une note de groupe de travail, pas une recommandation ; leur prise en charge varie selon les moteurs (S44 cite un triplestore commercial qui ne prend pas `sh:sparql`). Le brouillon reste un texte à relire, ce qui est déjà le cas. |

Affirmations dépassées relevées dans le corpus (pas de décision touchée) : S20 dit qu'il n'existe pas de langage de requête standard pour les PG (GQL, ISO/IEC 39075, publié en 2024) ; S21 dit qu'une relation RDF ne peut pas porter de valeur (RDF-star, puis RDF 1.2 avec les triplets cités).

## Angles morts du corpus

Le corpus est solide sur la conception d'ontologies et SHACL, faible sur la cible. Il manque :

- **Curiosity**, la cible prioritaire : aucune source.
- **Neo4j** : aucune documentation (contraintes, Cypher 25, « graph types »), ni n10s, cité seulement à travers la thèse S18.
- **PG-Schema et GQL** : absents, alors qu'ils sont la contrepartie normative de l'export envisagé (P-20, V-08).
- Les deux normes OWL dont OntoForge dépend le plus, **OWL 2 Structural Specification** et **Mapping to RDF Graphs**, ainsi que la **SKOS Reference** et **RDF 1.2**. Le corpus a les sémantiques formelles, peu utiles au produit.
- Les sources primaires des méthodes citées : Methontology, NeOn, catalogue OOPS! (connu ici par un cours), patrons de conception d'ontologies.
- La correspondance de sources : R2RML, RML (seulement mentionnés dans S18).
- L'IA pour concevoir des ontologies : rien d'exploitable (S22 hors sujet, S31 superficiel).

## Ce qui n'a pas pu être lu

- **S12** (page YouTube vide) et **S01** (résumé seulement) : contenu absent de l'export.
- **S27** : image seule ; regardée, non exploitée (contexte client).
- **S19, S29, S33** : menus et pages d'accueil, sans contenu technique.
- **S18** : chapitres 3 à 7 et 19 figures non lus (définitions formelles et preuves).
- **Normes** : S39 et S41 au sommaire seulement ; S45, S46, S47 par sommaire et sections ciblées (détail dans evaluation.md).
- **Projet claude.ai « DataModelisation »** (`DataTherapy/data-therapy-framework-v1.1.md`, `rule-capture-sheet-v1.0.md`, `OntoForge/RULES.md`, `README.md`) : pas d'outil d'accès aux documents du projet dans cette session. Les copies du dépôt ont servi à la place (`docs/RULES.md`, `README.md`, `docs/CONTRACTS.md` §22). La comparaison fine entre le framework Data Therapy de Jerem et la vidéo S17 reste à faire.
- **Coffre Obsidian** (`wiki/hot.md`) : non consulté depuis cette session.

## Relecture W3C/SHACL

Relecteur : agent `w3c` (couvre aussi `shacl`). Date : 8 déc. 2026. Branche `revue/sources-w3c`. Sources vérifiées : SHACL 1.2 Core (brouillon de travail du 4 déc. 2026, [TR](https://www.w3.org/TR/shacl12-core/)), SHACL 1.0 (Recommandation du 20 juil. 2017, [TR](https://www.w3.org/TR/shacl/)), SKOS Reference (Recommandation du 18 août 2009, [TR](https://www.w3.org/TR/skos-reference/)), RDF 1.2 Concepts (brouillon de candidate recommandation du 16 nov. 2026, [TR](https://www.w3.org/TR/rdf12-concepts/)), catalogue OOPS! ([catalogue](https://oops.linkeddata.es/catalogue.jsp)). Les sections d'OWL 2 Profiles (règles RL) et de la sémantique RDFS sont citées de mémoire : **À VÉRIFIER** par lecture directe avant tout lot.

**Confirmé**
- SHACL 1.2 Core contient bien `sh:reifierShape` et `sh:reificationRequired` (§6.10.8.5 : les réificateurs du triplet focus/chemin/valeur doivent satisfaire la forme), les contraintes de liste `sh:memberShape`, `sh:minListLength`, `sh:maxListLength`, `sh:uniqueMembers` (§6.10.5) et `sh:closed` à valeur `sh:ByTypes` (§6.10.9.1, propriétés collectées par `rdfs:subClassOf` dans le graphe des shapes). Statut : brouillon de travail, donc « ne rien coder » (P-29) tient.
- Catalogue OOPS! : P05, P06, P11, P13, P19, P25, P26 et P27 correspondent aux intitulés du rapport. Gravité OOPS! : P05, P06, P19, P27 critiques ; P11, P25, P26 importantes ; P13 mineure (donc « information » pour P13 est cohérent).
- Règles OWL 2 RL citées en R9 (prp-trp, prp-spo1, prp-spo2, prp-inv1/2, cax-sco) : noms exacts, à recouper dans OWL 2 Profiles §4.3 (**À VÉRIFIER**).
- GQL = ISO/IEC 39075:2024 ; RDF 1.2 : triplets cités (« triple terms ») et réificateurs (`rdf:reifies`) levant l'affirmation de S21. RDF 1.2 Concepts est candidate à la recommandation (instantané d'avril 2026 selon `normes.md`, brouillon courant du 16 nov. 2026).
- Code : `import_shapes.py` lit `sh:languageIn` et `sh:uniqueLang`, `shacl_to_pg.py` les recopie, `_langs` (`data.py`) ne regarde que les littéraux observés, avec `fr, en` par défaut à la construction. Aucune mention de SWRL dans `backend/ontoforge` ; un test confirme qu'une règle `swrl:Imp` finit en `G01` (« 14 triplets non mappés ») sans que SWRL soit nommé. Les options citées pour SRC-03 existent (C08 : `reference_nodes`, `enum_property` ; D08 idem). Les ID cités (D06, D11, D12, O04 à O08, O21, N01, BP02, BP03, BP07) existent ; D08, D11, D12, O21 sont dans `mapping/rules/catalog.py`, pas dans le tableau de `docs/ARCHITECTURE.md` (§4), plus ancien : à resynchroniser avant tout lot SRC.
- SKOS : « un seul `skos:prefLabel` par langue » est la condition d'intégrité S14 (§5.4), et « `skos:related` disjoint de `skos:broaderTransitive` » la S27 (§8.4). Ce ne sont donc pas de simples bonnes pratiques de taxinomie : ce sont des écarts à la spécification (bloquants selon TEAM.md pour un import SKOS, avertissement pour du texte libre).

**Corrigé**
- **SRC-01 / constat 1.** `sh:languageIn` est une liste de littéraux `xsd:string` interprétés comme **plages de langue BCP47 de base**, comparées avec `langMatches` de SPARQL (SHACL 1.2 §6.10.4.5 ; SHACL 1.0 §4.4). `"en"` accepte donc `en-GB` et `"*"` est permis : D06 doit normaliser (une propriété `label_en` pour `en` et `en-GB`, ou un choix à arbitrer) et ne pas supposer des codes exacts. `sh:uniqueLang true` est permis seulement sur une forme de propriété (§6.10.4.6, absent des formes de nœud) et dit « au plus une valeur par étiquette de langue », ce qui justifie le scalaire par langue. Texte de SRC-01 ajusté dans IDEES.md.
- **Constat 8 / SRC-08.** « §5.3 permet de lire les `rdfs:subClassOf` dans le graphe des shapes » était trop fort : SHACL 1.0 (§1.1, §3.2) lit les sous-classes **dans le graphe de données** ; SHACL 1.2 ajoute une **option d'implémentation** pour les lire aussi dans le graphe des shapes, et `sh:ByTypes` suit `rdfs:subClassOf` dans le graphe des shapes (§6.10.9.1). Les numéros de section du corpus (§5.3, §6.5, §6.8.4, §6.9.1) viennent d'une version plus ancienne : la version du 4 déc. 2026 les numérote autrement ; citer par nom de constituant.
- **Constat 8, listes.** Une liste SHACL est une `rdf:List` ordonnée de nœuds ou de littéraux ; `LIST<T>` Neo4j est une propriété homogène de valeurs simples (pas de nœuds, pas de listes imbriquées). La correspondance n'est directe que pour des listes de littéraux d'un même type ; sinon elle est à arbitrer. Ajouté à SRC-08.
- **SRC-07 (SWRL).** SWRL est une **soumission de membre W3C** (21 mai 2004), pas une recommandation, et ne fait pas partie d'OWL 2. Un brouillon `CONSTRUCT` ne couvre que les règles à corps conjonctif sans primitive ni égalité en tête ; la sémantique diffère (SWRL est évalué en monde ouvert avec des variables liées aux individus nommés si on se limite aux règles DL-safe, `CONSTRUCT` sur le graphe de données présent). À dire dans la proposition. Le message G01 actuel ne nomme pas SWRL : une détection par `swrl:Imp` suffirait à étiqueter le constat avant même la règle dédiée.
- **SRC-05, P05.** Dans OWL 2, deux inverses dont le domaine de l'une diffère de la portée de l'autre n'est **pas incohérent** : la sémantique de `owl:inverseOf` impose la portée de l'une égale au domaine de l'autre, d'où une **intersection**, pas une erreur, sauf déclaration de disjonction. À sortir comme avertissement, pas comme erreur (« critique » est le niveau OOPS!, pas un écart à la norme). P25 : `P inverseOf P` entraîne `SymmetricObjectProperty(P)` (OWL 2 Structural Specification, §9.2 ; mapping RDF §3), la correction proposée (déclarer symétrique) est donc sûre. P27 : `owl:equivalentProperty` abusif n'est détectable que si domaines ou portées sont disjoints ou si une propriété est asymétrique et l'autre symétrique ; sinon heuristique, à marquer comme telle.

**Contesté (à trancher par l'expert concerné)**
- **SRC-04, « restriction qui répète le domaine ».** Une restriction `C ⊑ ∀P.R` répète la **portée** de `P` si `rdfs:range R` est déclaré (redondance vraie). Pour le **domaine**, une restriction de classe sur `P` ne le « répète » pas : le cas à détecter est `rdfs:domain D` avec `D` équivalente ou sous-classe déjà couverte par `C`. À reformuler avant lot. `min 0` : confirmé comme tautologie (`ObjectMinCardinality(0 P C)` équivaut à `owl:Thing`, Structural Specification §8.3).
- **SRC-03.** Les valeurs observées ne ferment pas la liste (monde ouvert) : proposer `owl:oneOf`/liste SKOS est un choix de conception, à présenter comme proposition, jamais comme déduction. Le nom de propriété (`hasStatus`…) est un signal, pas une preuve.
- **Constat 5 / SRC-05, règles de taxinomie.** « Au moins deux sous-concepts » n'est pas une exigence SKOS ni OWL (conseil de méthode) : sévérité info. Les deux autres (S14, S27) sont de vraies conditions d'intégrité (voir Confirmé).
- **D-L58-06.** « Les règles SHACL avancées sont une note, pas une recommandation » : exact pour *SHACL Advanced Features* (note de 2017), mais l'état a changé : SHACL 1.2 prépare *SPARQL-Related Features* et *Inference Rules* en brouillons de travail (d'après `normes.md`, **À VÉRIFIER** sur la page du groupe). Les deux formulations restent à relire côté `shacl`.
- **Cohérence code.** SRC-02 devra choisir un code libre (`N02` n'existe pas) ; SRC-05 devra prendre `BP17` et suivants (BP16 est le dernier). SRC-09 touche le rapport de transposition, pas les règles : les noms de règles RL sont des références documentaires, sans effet sur la complétude (OWL 2 RL est un profil d'implémentation par règles ; la matérialisation vers un property graph n'en est pas une implémentation).

---

## Relecture Curiosity/Neo4j

Auteur : expert Curiosity (couvre aussi expert-neo4j). Date : 8 déc. 2026. Branche `revue/sources-curiosity-neo4j`. Code relu : `mapping/rules/{data,naming,shacl,individuals}.py`, `mapping/profiles/{curiosity,neo4j}.py`, `targets/{curiosity,neo4j}.py`. Un essai par exécution a confirmé les points marqués « exécuté ». Documentation officielle : pages docs.curiosity.ai *graph-model* et *search-model* (copies partielles ; schémas C# et API de requête non couverts, donc marqués À VÉRIFIER).

**Verdict : réserves.** Dix constats sont exacts, quatre affirmations ont été corrigées ci-dessus (SRC-02 effort, SRC-03 effort et mécanisme, SRC-06 frontière d'exécution, paires d'arêtes « natives »).

### Ce que la doc confirme ou limite

- Confirmé : « Curiosity stores properties only on nodes » (une relation porteuse d'attributs reste un nœud) ; clés stables obligatoires ; un schéma par type de nœud et par type d'arête.
- Facettes : la recherche distingue des facettes de **propriété** (ex. `Status=Open`) et des facettes **liées** (via une arête, ex. `Customer=Acme`). L'indexation est explicite (types et champs choisis dans l'espace de travail). Conséquence : une énumération en `string` donne déjà une facette ; un nœud de référence n'est nécessaire que pour une facette liée, des libellés multilingues, une hiérarchie ou des attributs sur la valeur. Le moteur le dit déjà (facettes à configurer dans Manage → Search) ; langues de l'index et déclaration C# d'une facette : À VÉRIFIER.
- Neo4j 5 : pas de type énumération natif (le générateur envoie les énumérations vers `validation.cypher`, correct) ; un index range sert déjà les regroupements par valeur ; un nœud de référence coûte un saut de plus.

### Tri des SRC pour les deux cibles

| SRC | Change la transposition ? | Curiosity | Neo4j 5 | Faisabilité code | Gain cibles | Effort réel | Risque |
|---|---|---|---|---|---|---|---|
| 01 langues `sh:languageIn` / `sh:uniqueLang` | Oui | Propriétés `LabelFr`, `LabelEn`… au lieu du repli `fr`, `en` (exécuté : `TitleFr`, `TitleEn` inventés sans aucune langue déclarée) | Idem `label_fr` ; index texte et plein texte ciblent mieux | Données déjà lues (`language_in`, `unique_lang` dans `shacl_to_pg`) ; changer `_langs` dans `data.py` | Fort | S | Faible. Si `languageIn` est vide, garder le repli et le signaler |
| 02 N02 nom depuis le libellé | Oui | Nom de classe C# ; clé = IRI inchangée | Label ; l'Unicode est permis avec accents graves | Aucune règle N02 au catalogue ; `_pascal` supprime les accents ; `cs_ident` remplace le non-ASCII par `_` | Fort | S à M | **Moyen** : le nom de type Curiosity est persistant dans l'espace de travail (renommer = migration : À VÉRIFIER). Il faut figer le nom choisi dans une décision, le dériver d'une seule langue de référence, et traiter les collisions |
| 03 listes de référence | Oui | Choix facette propriété ou liée | Choix enum (validation) ou nœuds | **`reference_nodes` non implémenté pour D08 et D04** (exécuté) ; D08 ne lit que `owl:oneOf`, la règle SHACL lit `sh:in` | Fort | M (créer type, arêtes, chargement des valeurs) | Moyen : heuristique sur le nom (`hasStatus`) donne des faux positifs ; garder `enum_property` par défaut et ne proposer les nœuds que sur critères (attributs, libellés par langue, hiérarchie SKOS, partage entre types) |
| 04 avertissements de conception | Peu (conseil) | Une union en domaine duplique la propriété ou l'arête sur plusieurs types | Idem, multi-labels possibles | Détections D03 et O03 déjà là ; ajouter un message | Moyen | S | Faible. `min 0` et restriction redondante : rien à transposer |
| 05 contrôles OOPS! et taxinomie | Indirect | Une inverse mal déclarée (P25, P26, P05) fausse le nom de l'arête retour | Neutre (un seul sens stocké) | Lint, pas mapping | Faible | S | Faible. P13 reste information (confirmé) |
| 06 portée des règles | Oui | Répartit connecteur et requête après chargement (voir correction) | Cypher de validation après chargement, ou contrainte native si structurelle | `PGValidation.kind` existe ; ajouter `scope` sans changer les générateurs au début | Fort | S puis M | Faible |
| 07 SWRL | Oui | Pas de moteur de règles : matérialisation en C# à écrire à la main | Brouillon Cypher `MERGE`/`CREATE` réaliste | Nouvelle règle, brouillon seulement | Moyen | M ; L si C# généré | **Risque** de générer du C# de matérialisation à partir de SWRL : rester sur un brouillon relu, jamais exécuté automatiquement |
| 08 table SHACL 1.2 → PG | Non (documentation) | `reifierShape` : aucune propriété d'arête possible, donc nœud | `reifierShape` ou propriété de relation ; `LIST<T>` typé (5.10+) | Aucun code | Faible | S | Faible, à garder non codé (P-29) |
| 09 règles OWL 2 RL citées | Non | Traçabilité | Traçabilité | Texte de rapport | Faible | S | Faible. Vérifier chaque correspondance règle ↔ O/D avant de la citer |
| 10 modules métier / extension | Non pour les cibles | Un seul espace de noms de types C# : l'aplatissement est inévitable, collisions N01 | Idem | Touche imports, M02, diff | Faible | M à L | **Inutile à ce stade** pour ces deux cibles |
| 11 propriétaire de terme | Non | – | – | – | Nul | S | – |
| 12 politique de qualité | Non (n'agit que sur la publication) | – | – | – | Nul | M | À décider par Jerem ; hors périmètre cibles |
| 13 réversibilité | Partiel | Perte structurelle (arêtes sans propriétés, un seul type par nœud) déjà classée perdue ou à arbitrer | Multi-labels et inverses : un sens stocké | Le mécanisme `consume` et G01 fait déjà la moitié (triplets non consommés) | Moyen | M ; version S possible (couverture : tout construct est auto, arbitré ou perdu) | Faible |
| 14 shapes depuis les données | Non (amont) | – | – | – | Faible | M | – |
| 15 import DCTAP | Non (amont) | – | – | – | Faible | M | – |
| 16 question classe ou liste (atelier) | Oui, via 03 | Alimente le choix facette | Alimente le choix enum | Texte d'atelier | Moyen | S | Faible, utile seulement après 03 |
| 17 insatisfiabilité | Non | – | – | – | Nul | S | – |

### Classement gain/effort (cibles Curiosity et Neo4j seulement)

1. **SRC-01** (fort, S).
2. **SRC-06** (fort, S en premier jet).
3. **SRC-02** (fort, S à M, avec translittération en préalable).
4. **SRC-03** (fort, M, après implémentation de `reference_nodes` data).
5. SRC-04, SRC-13 en version couverture (moyen, S).
6. SRC-07 en brouillon Cypher seulement ; SRC-05, SRC-08, SRC-09, SRC-16 (faible, S, utiles mais sans effet sur les générateurs).
7. Sans effet sur les deux cibles : SRC-10, 11, 12, 14, 15, 17 (à traiter selon leurs propres experts).

### Ordre de lots proposé

- **Lot A, nommage** : translittération ASCII des noms (profils Curiosity, Neo4j et `cs_ident`), puis N02 (SRC-02) avec décision figée et langue de référence. À relire par les deux experts.
- **Lot B, langues** : SRC-01. Aucun changement de schéma pour les ontologies sans `languageIn`. Test : `title` avec `sh:languageIn ("fr")` donne un seul `TitleFr`.
- **Lot C, portée des règles** : SRC-06 (champ `scope`, texte des fichiers générés, README ; connecteur inchangé au départ).
- **Lot D, listes de référence** : implémenter `reference_nodes` pour D08 et D04 (type de nœud, arêtes aller/retour, chargement des valeurs dans `Connector.cs`, nœuds de référence `UNWIND` côté Neo4j), puis SRC-03 (détection) et SRC-16.
- **Lot E, conseils** : SRC-04, SRC-05 (P25, P26, P05), SRC-13 en couverture.
- Reportés : SRC-07 (brouillon Cypher), SRC-08 et 09 (documentation avec P-29), SRC-10 à 12, 14, 15, 17.

### À vérifier avant de coder (Curiosity)

- Caractères Unicode admis dans le nom d'un type de nœud ou d'une propriété ([Node] C#) : À VÉRIFIER. En attendant, ASCII translittéré.
- Renommage d'un type après création du schéma : À VÉRIFIER (la page *graph-model* est muette).
- API de requête depuis un connecteur ou après chargement (règles « en contexte ») : À VÉRIFIER.
- Déclaration d'une facette ou d'un champ indexé dans les attributs C# : À VÉRIFIER (la doc décrit la configuration dans l'espace de travail).
