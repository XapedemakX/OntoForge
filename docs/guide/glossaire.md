# Glossaire {#glossaire}

Vocabulaire d'OntoForge, du monde OWL/SHACL et du monde property graph. Les références « SS » sont à la *OWL 2 Structural Specification*.

## Ontologie et W3C {#ontologie-et-w3c}

| Terme | Définition |
|---|---|
| **OWL 2** | Langage W3C d'ontologies (logique de description). OntoForge lit et écrit OWL 2 / RDFS. |
| **RDF / Turtle** | Modèle de données en triplets (sujet, prédicat, objet) et sa syntaxe lisible. Format d'échange principal d'OntoForge ; RDF/XML, JSON-LD, N-Triples, N3, TriG sont aussi lus. |
| **IRI** | Identifiant global d'une ressource (classe, propriété, individu). Toujours absolu dans les modèles d'OntoForge ; abrégé en **CURIE** (`am:Vehicle`) à l'affichage. |
| **Classe** | Ensemble d'individus (`owl:Class`). Devient un type de nœud (Curiosity) ou un label (Neo4j). |
| **Propriété objet** | Relation entre deux individus (`owl:ObjectProperty`). Devient une arête / relation. |
| **Propriété de données** | Relation entre un individu et un littéral (`owl:DatatypeProperty`). Devient une propriété de nœud. |
| **Individu** | Instance nommée (`owl:NamedIndividual`) ou anonyme (nœud blanc). |
| **Nœud blanc (bnode)** | Individu sans IRI. Pas de clé dérivable : règle K04. |
| **Restriction** | Classe anonyme définie par une propriété et un quantificateur : `some` (∃), `only` (∀), `min`/`max`/`exactly` (cardinalités), `value`, `self`. |
| **Domaine / portée** | `rdfs:domain` / `rdfs:range` : **infèrent** le type du sujet / de l'objet (rdfs2/rdfs3) ; ils ne contraignent pas. Plusieurs domaines = **intersection**. |
| **Union (`owl:unionOf`)** | « A ou B ». Seule une union explicite autorise la duplication d'une propriété (D03/O03). |
| **Propriété fonctionnelle** | Au plus une valeur par sujet (`owl:FunctionalProperty`). |
| **Propriété simple** | Propriété ni transitive, ni définie par chaîne, ni super-propriété / inverse d'une telle propriété (SS §11.2) : seules les propriétés simples admettent des cardinalités en OWL 2 DL. |
| **`owl:hasKey`** | Clé d'une classe. N'impose **ni existence ni unicité** : il infère `sameAs` entre individus nommés de mêmes valeurs (SS §9.5). |
| **Punning** | Même IRI utilisée comme classe et comme individu (SS §5.9), légale en OWL 2 DL (règle C12). |
| **GCI** | *General Class Inclusion* : axiome `subClassOf` dont le sujet est anonyme (règle C13). |
| **OWA (monde ouvert)** | Ce qui n'est pas affirmé n'est pas faux, simplement inconnu. Hypothèse d'OWL. |
| **CWA (monde clos)** | Ce qui n'est pas dans la base est faux. Hypothèse des property graphs. |
| **UNA** | *Unique Name Assumption* : deux noms différents désignent deux choses différentes. Absente d'OWL, supposée par un property graph. |
| **Profils OWL 2 (DL, EL, QL, RL)** | Sous-ensembles d'OWL 2 à propriétés de calcul différentes. OntoForge indique la conformité à chacun, avec les raisons des écarts. |
| **Raisonneur (HermiT)** | Programme qui calcule les inférences d'une ontologie. Optionnel dans OntoForge (sous-processus, jamais bloquant). |
| **Règles W01–W07 / BP01–BP28** | Codes de conformité OWL 2 DL (W) et de bonnes pratiques (BP) de l'écran Conformité. Distincts des règles de transposition. |

## SHACL {#shacl}

| Terme | Définition |
|---|---|
| **SHACL** | Langage W3C de *contraintes* sur des graphes RDF : plus proche d'un schéma de données qu'OWL. |
| **NodeShape / PropertyShape** | Shape portant sur des nœuds cibles / sur les valeurs d'un chemin de propriété. |
| **Contrainte** | `sh:minCount`, `sh:maxCount`, `sh:datatype`, `sh:class`, `sh:in`, `sh:pattern`, `sh:closed`… |
| **Rapport de validation** | `conforms` + liste de résultats (`focus`, `path`, `severity`, `constraint`, `message`, `value`, `shape`). |
| **Inférence (validation)** | Désactivée par défaut dans OntoForge (D-034) : en RDFS, `sh:closed` verrait les super-propriétés. |

## Property graph et cibles {#property-graph-et-cibles}

| Terme | Définition |
|---|---|
| **Property graph (LPG)** | Graphe de nœuds et de relations orientées, portant des propriétés ; schéma = contrat d'ingestion (monde clos). |
| **Curiosity** | Plateforme de graphe de connaissances (cible prioritaire). Schéma en classes C# `[Node]`, `[Key]`, `[Property]`, arêtes en **paires aller/retour**, un seul type par nœud. |
| **OGS (Neo4j Ontology Graph Specification)** | Format ouvert YAML / JSON de Neo4j décrivant nœuds, relations, propriétés, contraintes et index d'un graphe (version 3.0.0, licence Apache 2.0). OntoForge l'**exporte** pour la cible Neo4j ; pas d'import. Voir [Export OGS](utilisateur.md#export-ogs). |
| **Neo4j** | Base de graphe (cible secondaire). Multi-labels, propriétés de relation, contraintes Cypher. |
| **Type de nœud** | `NodeType` du `PGModel` : nom, labels, clé, propriétés. |
| **Type d'arête / relation** | `EdgeType` : `from`, `to`, `reverse`, cardinalité. En Curiosity, sans propriétés. |
| **Clé** | Propriété(s) identifiant un nœud : `[Key]` (Curiosity), `UNIQUE` / `NODE KEY` (Neo4j). |
| **`uri` / `Uri`** | Propriété portant l'IRI d'origine d'un nœud (marquée `urn:ontoforge:iri`), clé par défaut. |
| **Discriminant** | Propriété `<racine>Kind` qui porte le sous-type quand la hiérarchie est aplatie (Curiosity). |
| **Multi-label** | Plusieurs labels par nœud (héritage naturel en Neo4j). |
| **Paire d'arêtes** | Curiosity : chaque relation est déclarée avec son retour (`Link(a, b, aller, retour)`). |
| **Réification** | Représenter une relation par un nœud intermédiaire (R01 binaire, R02 n-aire). **Dé-réifier** : remplacer ce nœud par une relation portant des propriétés (Neo4j seulement). |
| **Matérialisation** | Calculer et stocker un fait que le raisonneur infèrerait (fermeture transitive, chaîne, classification, `sameAs`). |
| **Validation (applicative)** | Contrôle exécuté à l'ingestion (connecteur) ou requête de détection, là où la base ne peut pas contraindre. |
| **NODE KEY** | Contrainte Neo4j Enterprise : existence + unicité d'un ensemble de propriétés. |
| **Enterprise / Community** | Éditions de Neo4j : certaines contraintes (`NODE KEY`, `IS NOT NULL`, types) sont Enterprise-only. |
| **GraphQL (schéma)** | `schema.graphql` généré pour les deux cibles ; pour Neo4j, directives de la Neo4j GraphQL Library (`À VÉRIFIER`). |

## Arbitrage OntoForge {#arbitrage-ontoforge}

| Terme | Définition |
|---|---|
| **Constat (`Finding`)** | Résultat d'une règle sur un élément de l'ontologie : identifiant, sévérité, options, recommandation. |
| **Sévérité `auto`** | Transposition triviale, appliquée directement. |
| **Sévérité `review`** | Perte possible : à arbitrer par l'humain. |
| **Sévérité `lost`** | Aucun équivalent natif : perte certaine tant qu'une compensation n'est pas choisie. |
| **Option** | Une façon de transposer un constat (`multi_label`, `validation`…). Les identifiants forment le vocabulaire normatif de `samples/trap/expected-findings.yaml`. |
| **Recommandation** | Option appliquée tant que l'humain n'a pas arbitré, propre à la cible. |
| **Décision** | `{constat: option}` mémorisée dans le projet par cible et rejouée à chaque analyse ; groupée : `"<règle>:*"`. |
| **Compensation** | Ce que le moteur génère pour limiter la perte : validation, matérialisation, requête, documentation. |
| **Ontologie piège (`trap`)** | `samples/trap/trap.ttl` : exerce les 66 règles et les pièges sémantiques (`must_not`). |
| **Oracle** | `samples/trap/expected-findings.yaml` : constats minimaux attendus, rejoués par les tests. |
| **`À VÉRIFIER`** | Marque d'une API externe (Curiosity.Library, Neo4j, pySHACL…) dont le comportement n'est pas confirmé par exécution. |
| **`X00`** | Ancien constat générique pour les règles non implémentées ; plus émis (les 66 règles sont implémentées). |

## Itération 2 {#iteration-2}

| Terme | Définition |
|---|---|
| **Périmètre** | Sous-ensemble nommé de l'ontologie (classes, propriétés, avec ou sans descendants) à transposer ; plusieurs par projet ; sélectionné par `?perimeter=<id>`. Il n'est jamais appliqué implicitement : `active_perimeter` est un état d'interface. Constats d'information P00–P03. |
| **Opération (`op`)** | Geste d'édition atomique (`add_class`, `rename_entity`…) envoyé à `POST /ops` ; un lot est appliqué en entier ou pas du tout. |
| **Propriété simple** | Propriété non transitive, non cible d'une chaîne et sans super-propriété non simple : seule autorisée pour cardinalités, fonctionnelle, asymétrique… (OWL 2 Structural Spec §11.2). |
| **Requête guidée (`GuidedQuery`)** | Requête construite comme une phrase (« Je cherche un Véhicule qui a pour ordre de réparation… ») : racine, étapes, filtres, colonnes ; traduite en SPARQL, Cypher, Curiosity et GraphQL. |
| **Question en langage naturel** | Texte libre converti en requête guidée modifiable (route `/query/nl`, sans champ dédié à l'écran Requêtes, où la recherche libre le remplace) : correspondance déterministe avec les labels + LLM facultatif ; tout élément inconnu est retiré (`unmatched`). |
| **Endpoint SPARQL actif** | Endpoint, parmi ceux déclarés dans les Paramètres, sur lequel s'exécutent les requêtes ; un seul à la fois. |
| **Recherche libre** | Onglet « Recherche » de l'écran Requêtes : phrase tapée librement, lue sans modèle de langage, mots colorés par rôle, SPARQL affiché ; ce qui n'est pas compris est signalé. |
| **Recherche guidée** | Onglet où la requête se construit comme une phrase (critères ET / OU / Pas) ; la recherche libre peut y être reprise. |
| **Individu reconnu** | Mot de la recherche libre rapproché d'un élément du graphe (par exemple une marque) et cherché comme tel, pas comme texte. |
| **Négation (recherche libre)** | « sans », « pas », « non », « without », « not » : exclut tout lien vers la valeur citée ; non appliquée, elle est signalée. |
| **Devinette** | Onglet où Krakie pose des questions oui / non / je ne sais pas pour trouver l'élément auquel on pense (« Guess it »). |
| **Fournisseur par code** | Fournisseur LLM écrit en Python par un administrateur, lié à un projet, exécuté dans le serveur après approbation de son empreinte ; éteint par défaut (`ONTOFORGE_CUSTOM_LLM`). |
| **Version PC** | OntoForge sur un ordinateur, sans compte ni Internet, à l'écoute de `127.0.0.1` seulement ([guide](pc.md)). |
| **Proposition** | Ensemble de classes, propriétés ou modifications suggéré par l'assistant, affiché en surbrillance (ajout vert, modification orange) et accepté ou rejeté élément par élément ; rien n'est appliqué avant acceptation. |
| **Discriminant** | Propriété (`VehicleKind`, `PartyKind`) qui conserve le type d'origine quand des sous-classes sont repliées sous une racine concrète. |
| **Recopie dans les feuilles** | Sous une classe abstraite fusionnée (C04 `merge_into_leaves`), propriétés et relations de l'ancêtre dupliquées dans chaque sous-type concret (D-L15-01). |
| **Fournisseur LLM** | Configuration `{type, URL, modèle, clé}` (`anthropic`, `openai_compat`, `ollama`, `mock`) ; la clé est chiffrée côté serveur. Voir aussi « Fournisseur par code ». |
| **Clé maître** | `ONTOFORGE_SECRET_KEY` : dérive la clé de chiffrement (Fernet) des secrets ; à défaut, fichier `.secret`. |
| **Krakie** | Mascotte d'OntoForge : petite pieuvre en pixel art couleur lagon, 9 poses (accueil, réfléchit, lit, loupe, graphe, contente, inquiète, forge, trophée). Elle forge (deux marteaux sur une enclume) pendant une génération ou une transposition, puis brandit un trophée en forme de graphe quand c'est fini. |
| **Tableau de bord** | Écran d'accueil d'un projet : état des quatre étapes et prochaine action. |
| **Carte métier** | Écran qui dessine le schéma en zones teintées, pour le lire et le présenter (ontologie ou modèle cible). |
| **Zone** | Bloc teinté de la carte métier qui regroupe des types ; proposée par une stratégie (périmètres, hiérarchie, espaces de noms, communautés, Krakie) et modifiable. |
| **Cadre** | Pointillé bleu de la carte métier qui regroupe des types partageant une même relation vers une même cible : une seule flèche part du cadre. |
| **Rôle** | Étiquette d'un type sur la carte métier (principal, composant, pivot, liste de valeurs, contexte, référentiel, document, paramétrage), déduite de la structure puis corrigeable. |
| **Scénario** | Mise en avant de certaines relations de la carte métier (style, notes) sans toucher au modèle. |
| **Saisie rapide** | Panneau de l'éditeur : une ligne de DSL = un axiome. |
| **Propriétaire / éditeur / lecteur** | Rôles d'un compte sur un projet (L40) : le propriétaire partage, transfère et supprime ; l'éditeur modifie ; le lecteur consulte et exporte (« lecture seule »). |
| **Administrateur** | Compte (L42) qui gère les comptes (créer, réinitialiser, désactiver, supprimer, promouvoir), modifie les réglages globaux et voit tous les projets avec les droits du propriétaire. Ses actions sur le projet d'un autre sont tracées « en tant qu'administrateur ». |
| **Compte géré par la configuration** | Compte déclaré dans `ONTOFORGE_AUTH_USERS` ou son fichier : l'interface n'en change ni le rôle ni l'état ; son mot de passe peut être redéfini dans l'interface (masque), puis ramené à celui de la configuration. |
| **Mot de passe provisoire** | Mot de passe donné à la création ou à la réinitialisation d'un compte ; généré, il n'est affiché qu'une fois, et le compte doit le changer à sa première connexion. |
| **Langue par compte** | Langue de l'interface (fr ou en) choisie par chaque compte et enregistrée côté serveur ; elle vaut aussi pour Krakie et les textes générés à l'affichage. Le réglage global est la langue par défaut des nouveaux comptes. |
| **Version du projet (`rev`, ETag)** | Numéro qui augmente à chaque enregistrement ; chaque écriture l'envoie (`If-Match`) pour qu'un conflit (409) ne soit jamais écrasé en silence. |
| **Présence** | Initiales des comptes actuellement sur le projet, signalées toutes les 20 secondes environ, oubliées après 60 secondes. |

## Atelier Data Therapy {#atelier-data-therapy}

| Terme | Définition |
|---|---|
| **Data Therapy** | Nom de l'atelier métier guidé (framework de Jerem) : cadrage, quatre phases (découverte et glossaire, brouillon du modèle, sources, règles métier), restitution. |
| **BA, scribe** | Le business analyst anime ; le scribe est l'éditeur qui tient la saisie (un seul à la fois). |
| **Mur, post-it, groupe, lien** | Tableau blanc de la séance : un post-it a une nature (chose, événement, règle, question, irritant) ; un groupe réunit des post-it ; un lien nommé relie deux cartes quelconques. |
| **Gommette** | Vote limité (3 par personne et par phase par défaut) posé sur un post-it ou un groupe. |
| **Bac « en attente »** | Où arrivent les post-it de Krakie, en attendant l'accord du scribe. |
| **Passeport ou tampon** | Test de granularité d'un terme : concept (a un cycle de vie) ou attribut. Ses questions n'apparaissent que si l'option cycle de vie de la séance est allumée. |
| **Déroulé** | Liste ordonnée des phases d'une séance (L60) : phases activées ou non, durées, libellés, jusqu'à trois phases personnalisées avec consigne ; trois modèles de départ. |
| **Cycle de vie (option)** | Option de séance, éteinte par défaut : un terme promu porte des états ordonnés et des transitions nommées ; ouvre la frise d'événements et le signal « entité fantôme ». |
| **Entité fantôme** | Terme promu en classe qui n'a pas de cycle de vie, quand l'option est allumée. |
| **Pause de la séance / pause du minuteur** | La première arrête l'écriture des participants et fige les minuteurs ; la seconde arrête seulement l'horloge de la phase. |
| **Clôture, réouverture** | Une séance close est en lecture seule pour tous et garde un instantané de clôture ; le scribe peut la rouvrir. |
| **Instantané** | Photo immuable d'une séance (mur, glossaire, règles, désaccords), sans compte ni prénom ; manuel ou de clôture. |
| **Marqueur ≠** | Signe porté par un terme ou une carte du mur en désaccord ouvert, sur la vue projetée et la vue participant ; disparaît à la résolution. |
| **Demande de participant** | Pause, clarification ou main levée envoyée par un participant ; le scribe la prend en compte, la traite, l'écarte ou donne la parole. |
| **Main levée** | Demande de la parole sur un sujet ; les mains levées forment une file par ordre d'arrivée. |
| **Fiche de règle (Rule Capture Sheet)** | Règle métier structurée : énoncé, logique SI / ET SI / ALORS, sources, justification, impact, sévérité, classification. |
| **Data Gap** | Règle dont la source de la condition manque, ou dont la ligne de la matrice liée n'a ni système ni identifiant pivot. |
| **Matrice des sources** | Pour chaque concept : système source, identifiant pivot, responsable, classification. |
| **Désaccord** | Même mot avec deux définitions, ou deux mots pour une chose ; trois issues : deux choses, un seul sens, point ouvert. |
| **Astuce de l'animateur** | Conseil d'animation proposé par Krakie au scribe, avec sa raison (option éteinte par défaut). |
| **Krakie (IA)** | Rôles à la demande (définitions, « et si ? », post-it, brouillon de synthèse), éteints par défaut ; propositions signées « Krakie (IA) » au bac. |
| **`.krk`** | Archive d'un projet complet (zip contrôlé) pour le déplacer d'une instance à une autre. |

## Équipe d'agents {#equipe-d-agents}

| Terme | Définition |
|---|---|
| **Lot (`Lx`)** | Unité de travail contractualisée dans `lots/Lx.md`. |
| **Pilote / relecteur** | L'agent qui produit un lot / ceux qui le relisent en croisé. |
| **Revue (`verdict: OK\|KO`)** | Fichier `journal/Lx/review-<relecteur>-it<N>.md`. |
| **Salle des agents** | Artifact de suivi en direct (collection `events`). |
| **Skill** | Méthode réutilisable maintenue par un agent dans `skills/<nom>/SKILL.md`. |
