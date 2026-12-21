# FAQ des limites connues {#faq-des-limites-connues-iteration-2}

Chaque réponse cite sa source (rapport de lot, revue, décision ou code). Ce qui n'est pas résolu par le code est une question ouverte dans `journal/doc/questions.md` (identifiants `Q-DOC-nn`). État au lot L34 (11 novembre 2026). Tests du backend rejoués à cette date : 990 verts. Sections Recherche libre, Devinette, fournisseurs par code et version PC ajoutées au lot L96 (21 décembre 2026).

## Code généré : qu'est-ce qui est vérifié ? {#code-genere-qu-est-ce-qui-est-verifie}

**Le code C# Curiosity compile-t-il ?**
Non vérifié. Il n'y a aucun SDK .NET dans l'environnement de construction. La syntaxe C# est contrôlée par tree-sitter (D-038), pas par un compilateur. Les appels à `Curiosity.Library` non confirmés portent la mention `À VÉRIFIER` dans le code : retour de `AddOrUpdate`, `Link(a, b, X, X)` pour une arête symétrique, `SetAutoCommitCost`, type `Node`, tableaux `T[]`, indexation. Le script `tools/dotnet/check-curiosity.ps1` (projet temporaire net8.0 + `dotnet build`) permet de le vérifier chez vous. Il n'a pas été exécuté (pas de SDK, pas de Windows) et le nom exact du paquet NuGet reste à confirmer (`journal/L13/rapport.md`). Voir Q-DOC-01.

![Fichier Connector.cs généré : les appels non confirmés sont marqués À VÉRIFIER dans les commentaires](img/fr/limites-a-verifier.png "Les appels à Curiosity.Library non confirmés portent la mention « À VÉRIFIER ».")

**Le Cypher Neo4j a-t-il été exécuté ?**
Non, sur aucune base réelle (question Q-02 de `journal/questions-jerem.md`). Les formes sont celles de Neo4j 5. Points à vérifier : unicité de relation en Community (supposée 5.7+), `CALL (row) { … } IN TRANSACTIONS` (portée de variable 5.23+), noms de procédures et options n10s et APOC (`apoc.refactor.mergeNodes`) (`journal/L4/rapport-neo4j.md`). Voir Q-DOC-02.

**Pourquoi des contraintes Cypher sont-elles commentées ?**
`NODE KEY`, `IS NOT NULL` et les contraintes de type de propriété sont Enterprise-only. Elles sont séparées dans `schema.cypher` (section Enterprise, Neo4j 5.11+ ; Community 5.7+). En Community, l'unicité (`IS UNIQUE`) est proposée à la place. Seuils de version retenus dans `mapping/profiles/neo4j.py` : contraintes de type de propriété 5.9+ (listes 5.10+, unions 5.11+), `RELATIONSHIP KEY` 5.7+. Aucun n'a été testé sur une instance.

**Le schéma GraphQL est-il utilisable tel quel ?**
Pour Neo4j, il repose sur les directives de la Neo4j GraphQL Library (`@relationship(type:, direction:)`, `@node(labels:)` à partir de la v4, `direction: NONE` pour les relations symétriques). Le résultat est `À VÉRIFIER` selon votre version (5.x / 6.x). Pour Curiosity, aucun GraphQL natif n'est connu. Le schéma sert de contrat de lecture et les résolveurs s'appuieraient sur la Query API (`À VÉRIFIER`). Voir Q-DOC-03.

**Et les requêtes Curiosity produites par le traducteur ?**
Du pseudo-C# de la Query API (`StartAt`, `Where`, accesseurs `n.UID`…), entièrement marqué `À VÉRIFIER`, sans vérification en environnement réel (`journal/L4/rapport-requetes.md`).

**Le document OGS exporté est-il valide pour Neo4j ?**
Non vérifié contre le schéma officiel : son texte n'a pas pu être récupéré, le document est validé par un schéma écrit par OntoForge d'après la documentation (version 3.0.0 de la spécification). Les cardinalités de relation et `one_of` sont descriptives (ni Neo4j ni le format ne les imposent). Sémantique exacte des extrémités `from` / `to` et comportement des outils Neo4j sur `implied` : À VÉRIFIER (`journal/L78/defauts.md`).

## Transposition {#transposition}

**Pourquoi tant de constats « à arbitrer » ?**
Sur l'ontologie piège, le moteur produisait à l'origine environ 130 constats `review` (un I01 par individu, un K03 par type racine). Le bruit a été réduit depuis : D13 `max 1` seul, K03 avec clé IRI et C07 garanti par construction en Curiosity passent en `auto`. Les constats sont groupés par règle dans l'interface et une décision groupée `"<règle>:*"` s'applique à toute une règle (`journal/L3/rapport-moteur.md`, `docs/RULES.md` « Itération 2 »).

**Le décimal exact est-il supporté ?**
Oui en Curiosity, non en Neo4j (levé en L13, D-L13-01, `tests/test_decimal.py`). `PGType` contient `Decimal`. Curiosity conserve `xsd:decimal` en `decimal` C# sans constat D05 (28-29 chiffres significatifs : au-delà, théoriquement à perte, revue W3C L13 ; note non ajoutée dans les profils). Neo4j n'a pas de décimal exact et replie en `Float` avec constat D05 (option `string_lexical` pour rester exact, ou entiers en centimes). Reste un point : les requêtes C# lisent un Decimal avec `GetDouble` (aucune API `GetDecimal` confirmée, `À VÉRIFIER`), ce qui perd la précision. `docs/RULES.md` (D05) et le catalogue `catalog.py` décrivent encore « decimal → flottant » (Q-DOC-04).

**Un nom de relation inverse est-il toujours fidèle à l'ontologie ?**
Oui depuis la correction de L13 (levé). `mapping/reverse_names.py` dérive les noms de retour Curiosity (`CoveredBy`, `HasVehicle`, `HasPartTransitive`…) puis `uniquify_reverses(..., reserved=...)` exclut tout nom égal (sans tenir compte de la casse) au nom local d'une propriété OWL ou d'un nom d'arête explicite, et se replie sur `<Arête>Of<Source>` (ex. `PerformedAtOfRepairOrder`). Contrôlé par tests sur automaint et trap (`tests/test_reverse_names.py`). Limite : certains noms restent peu parlants, par exemple `HasParty` pour le retour de `WorksAt` après repli (revue Curiosity L15, non bloquant). Plus aucun suffixe `…Inverse`.

**Pourquoi `I01` et `C08` ont-ils changé ?**
Levé en L13 : I01 n'est plus émis pour un membre d'`owl:oneOf` (porté par C08) ; C08 `reference_nodes` crée lui-même les nœuds de référence. I01 reste émis pour les membres d'un `AllDifferent` seul.

**Comment l'héritage sous une classe abstraite est-il transposé ?**
D-L15-01 : sous une classe abstraite fusionnée (C04 `merge_into_leaves`), les propriétés et relations de l'ancêtre sont recopiées dans chaque feuille concrète ; Technician, Garage, Customer et Brand restent des types distincts avec `DisplayName`. Le repli avec discriminant (`PartyKind`, `VehicleKind`) ne s'applique que sous une racine concrète. `Party` reste un type concret sur automaint. Les projets analysés avant ce correctif gardent l'ancien modèle : relancez l'analyse. Le traducteur de requêtes conserve le filtre discriminant.

**Les classes définies, les axiomes généraux, les chaînes de propriétés sont-ils transposés ?**
Non, ils ne peuvent pas l'être : ce sont des règles d'inférence, sans équivalent dans un property graph (règles C06, C09, C11, C13, O08…). Chacun devient, selon votre arbitrage, un booléen calculé à l'ingestion, une requête de classification / de chemin, une matérialisation, ou une simple ligne du rapport (`doc_only`). Voir [`regles.md`](regles.md).

**L'outil peut-il rendre un constat `lost` sans perte ?**
Non. `lost` signifie qu'aucune option n'est sans perte pour les données. Seule la compensation (validation, matérialisation, requête) limite les dégâts, et le rapport de transposition l'indique.

**Que fait l'outil du monde ouvert ?**
Transposer un axiome en contrainte est un renforcement : OWL infère, le property graph contraint. Par exemple, `owl:hasKey` n'impose ni existence ni unicité, alors qu'une clé Curiosity doit être non vide et qu'un `NODE KEY` impose les deux. `some` n'oblige pas à connaître la valeur. Le rapport rappelle ce changement d'hypothèse une fois.

**Les options marquées « minimales » sont-elles complètes ?**
Avec réserves (rapport du moteur L3, état avant L13) : O05 `edge_pair` côté Neo4j n'ajoute pas l'arête retour ; O12 `materialize_at_ingest` ne produit qu'une matérialisation ; C08 `reference_nodes` crée désormais lui-même les nœuds de référence (L13) ; I01 n'est plus émis pour les membres d'un `owl:oneOf`.

**`owl:imports` est-il résolu ?**
Non, l'outil est hors ligne. Les termes importés sont référencés par IRI et signalés (M02, BP05). L'exemple *trap* est conforme DL « sous réserve de la fermeture d'import PROV-O ».

## Conformité OWL et SHACL {#conformite-owl-et-shacl}

**La conformité aux profils EL / QL / RL est-elle fiable ?**
Elle est fondée sur les listes de datatypes et de constructions des *OWL 2 Profiles* recopiées de mémoire, à relire (`journal/L2/rapport-conformite.md`). W06 (RL) est une heuristique (disjonction, complément, `Nothing`) sans propagation par les restrictions. Le classement de `DisjointUnion` hors EL/QL/RL a été confirmé par la revue W3C. Voir Q-DOC-05.

**Et le raisonneur HermiT ?**
Depuis L32, il a son propre bouton (écran Conformité) et sa route `POST /api/projects/{id}/reason` : cohérence, classes insatisfiables, sous-classes et équivalences inférées, individus reclassés. Il tourne dans un sous-processus Java (30 s, 1 Go) fourni par `owlready2` (HermiT 1.3.8).

Limites : pas de justification d'incohérence (la ligne de commande n'en donne pas, OntoForge ne propose que des candidats), monde ouvert, garanties seulement pour OWL 2 DL. Les `owl:imports` ne sont pas suivis (raisonnement sur le seul contenu du projet) et aucune équivalence n'est ajoutable depuis l'éditeur graphique.

Les images (`backend/Dockerfile`, et `deploy/cloudrun/Dockerfile` par défaut) incluent Java ; sans Java ou `owlready2`, la route répond 501. Les tests qui lancent Java sont ignorés si Java manque ; leur exécution dans l'image Docker n'a pas été vérifiée ici (Docker indisponible).

**La validation SHACL utilise-t-elle l'inférence ?**
Non par défaut (D-034) : sans inférence, les 8 violations de `trap-data.ttl` (y compris via un projet : seule la TBox de l'ontologie est fournie à pySHACL, pas ses individus, D-L14-01) et les 4 de `automaint-data.ttl` sont garanties ; avec RDFS, `sh:closed` voit les super-propriétés. Une option d'inférence existe côté service (`inference="rdfs"`), mais l'API HTTP ne l'expose pas (aucun paramètre `inference` dans `api/analysis.py`).

**Les shapes générées équivalent-elles à l'ontologie ?**
Non : un axiome OWL n'est pas une contrainte SHACL. L'écran liste « ce que la génération ne reproduit pas à l'identique » (notes de `generate_shapes`).

## Interface {#interface}

**Qu'est-ce qui est en lecture seule dans l'éditeur ?**
Domaine/portée en union, chaînes de propriétés, équivalences complexes, faits des individus et autres superclasses anonymes : conservés et transposés, mais non modifiables à l'écran (`journal/L5/rapport-front.md`). L'IRI d'une entité n'est pas renommable après création.

**L'aide du DSL est-elle à jour ?**
Elle est embarquée dans le front : l'API ne l'expose pas (pas de `GET` d'aide). Elle peut donc différer de `DSL_HELP` si le DSL évolue.

**Quelles limites a l'éditeur graphique ?**
(`journal/L9/rapport-front.md`, `rapport-backend.md`.) Déplacer un nœud crée une entrée d'annulation ; la saisie rapide n'est pas annulable ; une classe créée avec un périmètre actif n'y est pas ajoutée ; les propriétés de données et les équivalences ne sont pas dessinées comme arêtes ; une propriété objet à plusieurs domaines/portées donne une arête par couple (la supprimer supprime la propriété entière) ; annuler restaure les champs de l'entrée même si un `PUT` hors éditeur est intervenu entre-temps ; supprimer une entité ne nettoie pas les shapes (avertissement) ; pas de verrou inter-processus (un seul worker) ; catalogue de 80 icônes Font Awesome (noms à confirmer avec la version embarquée, À VÉRIFIER) ; sur mobile, consultation seulement.

![Éditeur graphique sur un écran de téléphone : consultation seule, menu replié](img/fr/limites-mobile.png "L'éditeur sur mobile : consultation, sans édition.")

**Les périmètres sont-ils sûrs ?**
Ils filtrent classes, propriétés (domaine et portée entièrement dans le périmètre), restrictions, clés, individus et shapes ; chaque coupe produit un constat P01 à P03, de sévérité `info`, jamais compté ni arbitré (`editing/perimeter.py`). `OntClass.abstract` n'existe pas : l'éditeur déduit « abstrait » d'une union disjointe ou de l'annotation `urn:ontoforge:abstract`.

**Le tableau de bord, Krakie et les écrans de l'itération 1 sont-ils aboutis ?**
Les écrans Analyse, Modèle, Exports, Conformité et SHACL ont été rebranchés dans le nouveau shell sans refonte en profondeur (sélecteur de cible dupliqué dans Analyse et Modèle, boutons texte sans icône : `journal/L11/rapport.md`). Le diagramme du modèle (L13 : polices lisibles, ajustement, molette, + / − / Ajuster) n'a pas été vérifié visuellement dans le rapport L13. Le front a des tests automatisés de logique (`frontend/tests/`), mais pas de test de rendu systématique des écrans.

**Peut-on changer la langue ?**
Interface fr/en (Paramètres). Les libellés d'ontologie s'affichent dans la langue des labels choisie ; le lexique FR → EN du langage naturel est minimal.

**Pourquoi la page est-elle lourde ?**
Le bundle dépasse 500 ko (CodeMirror + Cytoscape), sans impact fonctionnel.

**Que dit la carte métier, et que ne dit-elle pas ?**
Les volumes comptent les individus distincts d'un type et de ses sous-classes, dans le triplestore local s'il est chargé, sinon dans les individus de l'ontologie ; 0 signifie « aucun individu connu » (monde ouvert). Les rôles (principal, pivot, liste de valeurs…) sont déduits de la structure par heuristique : ils se corrigent à la main et ne sont pas des faits de l'ontologie. La mise en page par recuit simulé dépend du temps alloué : sur un schéma dense, relancez « Réorganiser ». Les propriétés sans domaine ou sans image ne sont pas dessinées (un bandeau les liste). Un domaine ou une image en union de classes donne une flèche par combinaison, à lire comme une possibilité. Sur la cible Curiosity, l'héritage est aplati : les zones par hiérarchie y sont moins fines.

## Recherche libre et Devinette {#limites-recherche-libre}

**Quelles négations la recherche libre ne comprend-elle pas ?**
Elles sont signalées dans les mots non reconnus, mais non appliquées : « vehicles without VIN », « véhicules sans immatriculation » (négation devant un attribut sans valeur), « Model made by renault not toyota » (seconde valeur niée), « isn't », « doesn't » (`journal/L96/defauts.md`).

**Quelles phrases sont mal lues ?**
- « mileage over 1000 » : « over » est rapproché par tolérance de frappe de la relation `covers`. Le résultat est trompeur et seule la note sur le nombre 1000 le laisse voir. Essayez « > 1000 » ou « plus de 1000 » et vérifiez le SPARQL affiché.
- « that » n'est pas un mot vide (« which » l'est) : il est signalé « non reconnu », sans effet sur le résultat.
- Une valeur inconnue de plusieurs mots contenant un mot vide (« Renault Trucks de France ») est coupée à ce mot. Mettez-la entre guillemets.

**Quelles sont les limites de la Devinette ?**
5 000 individus au plus par classe ; une valeur manquante compte comme « non » ; au-delà des plafonds de calcul de la source, elle demande une classe plus petite. La marge sur l'instance en ligne reste À VÉRIFIER (`journal/L95/rapport.md`).

## Assistant IA {#assistant-ia}

**Que se passe-t-il sans clé ?**
Fournisseur `mock` : il ne connaît que le domaine automobile pour le texte libre et relaie un squelette pour CSV/SQL. Aucune proposition n'est appliquée sans votre acceptation.

**Les fournisseurs Anthropic, OpenAI-compatible, Ollama fonctionnent-ils ?**
Testés uniquement avec des réponses HTTP simulées (`httpx`) ; le bouton « Tester » des Paramètres appelle, lui, l'URL réelle : le format réel (`response_format` OpenAI, `format: json` Ollama, modèle par défaut hors Anthropic) est `À VÉRIFIER` en conditions réelles (`journal/L6/rapport-assistant.md`).

**Quelles sont les limites d'entrée ?**
Texte trop long → `413` ; non configuré → `503` ; JSON invalide du LLM après une relance → `502`. Le dépôt de fichier (`/assistant/upload`) est limité à 2 Mo (413) et refuse un fichier vide (422).

**Un fournisseur réel a-t-il été éprouvé avec le chat, la proposition et la question en langage naturel ?**
Non : le mock ne renvoie qu'un squelette et le prompt `[TASK:nl]` n'a pas été éprouvé sur un vrai modèle (aucun réseau en test) ; à valider sur votre fournisseur (`journal/L10/rapport-front.md`, `journal/L15/rapport-backend.md`). Les shapes proposées s'appliquent par fusion, pas élément par élément ; le mini-graphe de proposition est une grille simple (étiquettes parfois superposées) ; l'historique de conversation n'est conservé que dans le navigateur (80 messages).

**Krakie global : qu'est-ce qui n'est pas éprouvé ?**
Le prompt `[TASK:agent]` n'a pas été essayé sur un vrai fournisseur (pas de réseau en test) : le JSON est validé strictement et une réponse non JSON s'affiche comme texte. « Annuler » n'est offert que pour la dernière modification. Le repli sans LLM ne comprend que les tournures listées dans le guide utilisateur. Le panneau recouvre la partie droite de l'en-tête quand il est ouvert (`journal/L16/cloture.md`). Sur l'écran Paramètres (L38), le prompt `[TASK:settings]` n'a pas non plus été essayé sur un vrai fournisseur ; les réponses intégrées couvrent les trois types de fournisseurs, mais le test de connexion d'un fournisseur reste celui de l'onglet, et Krakie ne voit pas le résultat d'un test qu'elle n'a pas lancé.

**Quelles sont les limites des écrans refaits en L17 ?**
Vue liste : faits d'individus, équivalences et expressions complexes en lecture seule. Shapes : contraintes motif, plage et liste non éditables en ligne. Requêtes : l'autocomplétion de libellés mélange le français et l'anglais (`journal/L17/cloture.md`).

**Que faut-il savoir sur les fournisseurs par code ?**
Ils sont éteints par défaut (`ONTOFORGE_CUSTOM_LLM=1`) et le code s'exécute dans le serveur sans bac à sable : l'approbation ne remplace pas la relecture. Un fil dépassant le délai est signalé comme annulé au code, mais rien ne le force à s'arrêter. Les limites (verrou, places) sont propres à un seul processus serveur (D-L94-07).

**La version PC a-t-elle été essayée sur Windows ?**
Pas encore : aucun exécutable n'est versionné dans `dist/windows/` (seulement `LISEZMOI.md`), l'exécutable n'est pas signé (avertissement SmartScreen) et, sous Windows, les plafonds de mémoire et de processeur des calculs isolés ne sont pas posés. Voir [OntoForge sur ton PC](pc.md).

## Exploitation {#exploitation}

**`docker compose up --build` a-t-il été vérifié ?**
Non dans l'environnement de construction (Docker Hub inaccessible, D-012) : le Dockerfile et le compose sont relus statiquement ; la recette réelle se fait chez vous. Le port publié est `ONTOFORGE_PORT` (8088 par défaut dans `docker-compose.yml` et `.env.example`) (Q-DOC-07, résolue).

**Y a-t-il une authentification ?**
Pas par défaut : en usage local l'API n'est pas authentifiée, mais le port n'est publié que sur `127.0.0.1` et le CORS est fermé (aucun site tiers ne peut l'appeler depuis votre navigateur ; `ONTOFORGE_CORS_ORIGINS` liste les exceptions). OntoForge est conçu pour un poste local ; pour l'ouvrir au réseau, activez l'authentification (voir le guide, « Sécurité de l'instance »). Une instance ouverte sans authentification est signalée dans les journaux au démarrage. Les clés de fournisseurs LLM et secrets d'endpoints sont chiffrés côté serveur (`ONTOFORGE_SECRET_KEY`), mais cela ne remplace pas une authentification.

**Qui voit quel projet ? Peut-on travailler à plusieurs ?**
Avec l'authentification activée, chaque projet a un propriétaire et ne se voit que par son propriétaire et les comptes avec lesquels il est partagé (lecteur ou éditeur). Les limites : les comptes viennent de `ONTOFORGE_AUTH_USERS` ou sont créés par un administrateur dans l'interface (pas d'inscription libre ; on partage avec un identifiant existant) ; il n'y a pas de fusion automatique : deux enregistrements concurrents donnent un conflit (409) et le second doit recharger, sans temps réel (bandeau et présence par sondage toutes les 20 secondes) ; la version est celle du projet entier, pas d'un champ ; la version est écrite dans `collab.json` du projet, et seule la présence vit en mémoire d'une seule instance (`max-instances=1`) ; si `collab.json` existe mais est illisible, le projet est verrouillé en lecture seule, pour l'administrateur seul, avec un message, et l'incident est journalisé (il n'est jamais réattribué en silence) ; en lecture seule, l'interface désactive les boutons d'action et les zones de texte, mais c'est le serveur qui refuse les écritures, et un contrôle non listé affiche seulement « lecture seule » après le refus ; un lecteur ne génère pas (L42) : la génération écrit l'historique du projet (`generations.json`, jamais `project.json`), donc elle est réservée aux éditeurs et au propriétaire ; le lecteur consulte l'historique et exporte l'ontologie et les shapes ; le partage répond de la même façon à un identifiant inconnu et au propriétaire du projet. Un administrateur voit tous les projets et a, sur chacun, les droits du propriétaire ; ses actions sur le projet d'un autre sont tracées « en tant qu'administrateur » (en lecture, rien n'est tracé).

**Comment sont gérés les comptes ? Quelles limites ?**
Les comptes de `ONTOFORGE_AUTH_USERS` (ou du fichier) sont « gérés par la configuration » : l'interface n'en change ni le rôle, ni l'état, et n'en supprime aucun ; leur mot de passe, lui, se change depuis l'interface (D-L43-01) : le nouveau hachage, écrit dans `accounts.json`, masque celui de la configuration, et ce masque reste prioritaire même si vous modifiez ensuite le hachage dans `.env` (un avertissement s'affiche dans le panneau Administration ; « Revenir au mot de passe de la configuration » le supprime). Si `accounts.json` est perdu, les mots de passe de la configuration redeviennent valables. Les comptes créés dans l'interface sont dans `accounts.json` du dossier de données (droits 600) ; en cas de fichier illisible, seuls les comptes de la configuration fonctionnent jusqu'à sa restauration. Comme la configuration déclare toujours au moins un administrateur, la règle « il reste un administrateur actif » est un filet de sécurité. Les sessions sont des cookies signés sans état : un compte désactivé, supprimé ou dont le mot de passe change perd ses sessions tout de suite (le serveur relit le compte à chaque requête), mais la déconnexion volontaire reste, elle, notée en mémoire de l'instance. Un mot de passe provisoire, généré ou saisi, doit être changé à la première connexion ; un mot de passe généré n'est affiché qu'une fois, il n'existe nulle part ensuite. Le journal d'administration tourne tous les 1 000 lignes (`admin-audit.1.jsonl`, `.2.jsonl`…, droits 600) et garde `ONTOFORGE_AUDIT_ARCHIVES` archives (10 par défaut) : seules les plus anciennes, au-delà, sont supprimées ; une action dont la trace ne peut pas être écrite est refusée (500 `audit_write_failed`). Les changements de mot de passe sont limités à 5 par minute et par compte. Le magasin repose sur des verrous de threads : exact avec une seule instance. La langue du compte s'applique à l'interface, à Krakie et aux textes générés à l'affichage ; les libellés d'ontologie suivent leur propre réglage. Il n'y a ni récupération de mot de passe par courriel, ni authentification à deux facteurs : un administrateur réinitialise le mot de passe.

**Pourquoi un fichier est-il refusé à l'import, ou une requête répond-elle 429 ?**
Par sécurité : un RDF/XML qui déclare un `DOCTYPE` ou des entités, un JSON-LD dont le contexte est une adresse distante, ou un fichier contenant plus de 10 000 triplets non reconnus (par exemple une très longue liste RDF hors axiomes OWL) sont refusés avec un message qui dit quoi corriger. Au-delà d'environ 1 500 triplets non reconnus, leurs nœuds anonymes sont conservés sans être renumérotés : le texte affiché dans l'éditeur de fichiers peut alors varier d'une lecture à l'autre. La validation SHACL s'exécute dans un processus à part, sans clé ni secret dans son environnement (délai de 30 s et 2 Go de mémoire par défaut, `ONTOFORGE_SHACL_TIMEOUT_S` et `ONTOFORGE_SHACL_MEMORY_MB`) ; au plus 2 validations à la fois (`ONTOFORGE_SHACL_SLOTS`), les suivantes reçoivent `503` avec `Retry-After` ; au-delà, elle est interrompue avec un message (une expression régulière `sh:pattern` trop coûteuse en est la cause habituelle). Au-delà du plafond de requêtes par minute, l'API répond `429` avec `Retry-After`.

**Où sont mes données ?**
Dans le volume Docker `ontoforge-data` (`/data/projects/<id>/`). Aucune donnée n'est envoyée à un service externe, sauf si vous configurez un fournisseur LLM (le contenu soumis à l'assistant part alors chez ce fournisseur).

## Paramètres, secrets et endpoints SPARQL {#parametres-secrets-et-endpoints-sparql}

**Où sont les clés d'API, et sont-elles protégées ?**
Chiffrées côté serveur (Fernet, clé dérivée de `ONTOFORGE_SETTINGS_KEY` ou `ONTOFORGE_SECRET_KEY`), jamais renvoyées au navigateur ; sans clé maître, une clé est générée dans un fichier à part (`ONTOFORGE_SECRET_FILE`, volume `ontoforge-keys` sous Docker, sinon `$ONTOFORGE_DATA/.secret`). Une clé ou un jeton n'est envoyé qu'à l'adresse pour laquelle il a été saisi : changer l'adresse efface le secret enregistré, à ressaisir. Une mauvaise clé maître rend les clés `key_unreadable` (à ressaisir) ; la rotation annule tout sans rien écrire si l'ancienne clé est fausse. Appels sortants (D-L41-01) : le contrôle des adresses (`netguard` : adresses privées, bouclage, métadonnées de cloud refusées, adresse vérifiée après résolution) est actif dès que l'authentification est activée (`ONTOFORGE_AUTH=password`) ou en mode public ; sans authentification (usage local mono-utilisateur) il est inactif et les endpoints locaux restent permis. Avec l'authentification, un endpoint ou un fournisseur situé sur un réseau interne (Fuseki, Ollama…) doit être nommé dans `ONTOFORGE_EGRESS_ALLOW_INTERNAL` (noms ou adresses séparés par des virgules, `*.exemple.org` accepté) ; les adresses de métadonnées restent refusées même listées. Un compte non administrateur ne voit ni l'adresse ni le port des endpoints et fournisseurs enregistrés, et les messages d'erreur ne les citent pas. `cryptography` s'installe via `pyproject.toml` ; l'image Docker n'a pas été reconstruite pour le vérifier.

**Que voit Krakie dans les Paramètres, et qu'est-ce qui peut lui échapper ?**
Elle reçoit la configuration non sensible, avec des adresses réduites à l'hôte et au port. Les clés, mots de passe et jetons enregistrés ne lui sont jamais transmis. Deux limites restent : un secret collé dans la conversation n'est masqué que sous ses formes usuelles, et l'écran Paramètres (`GET /api/settings`) réaffiche les adresses telles que saisies, y compris un identifiant collé dans une URL. Ne mettez pas de secret dans une adresse : utilisez le champ prévu.

**Peut-on exécuter les requêtes SPARQL maintenant ?**
Oui, sur l'endpoint actif (levé en itération 2, CONTRACTS §6), en lecture seule : les mises à jour sont refusées, le `LIMIT` est forcé (plafond 5000), le délai est celui de l'endpoint. Limites : « Inclure les sous-classes » est global (pas par étape) ; les propriétés de données sélectionnées sont des `OPTIONAL` (différence de sémantique avec une question de compétence où elles étaient obligatoires) ; domaine ou portée complexes approximés dans les suggestions ; l'aperçu graphe ne trace des arêtes que pour les requêtes guidées ; pas de comptage, agrégat ni tri en langage naturel ; l'année supposée des dates relatives est l'année courante ; le lexique FR → EN est minimal. Les traductions Curiosity relèvent de la Query API, absente de l'API C# vérifiée : `n.UID`, `Emit`, `AsEnumerable`, `WhereString` restent hypothétiques et les colonnes multiples ne sont lisibles qu'en C# (revue Curiosity L15).

**Y a-t-il des données pour essayer ?**
`samples/automaint/automaint-demo-data.ttl` (~4100 triplets : 40 véhicules, 6 garages, 15 techniciens, 30 clients inventés, 120 ordres de réparation, 160 relevés kilométriques) à charger dans votre endpoint ; `tools/demo/generate_demo_data.py` le régénère à l'identique (graine fixe). Il est conforme aux shapes sans inférence. Pas de propriété « ville » dans l'ontologie : « Toulouse » est un filtre sur le nom affiché du garage. Les hybrides sont typées `am:Vehicle` seulement. Ce fichier se liste comme « données » à côté de `automaint-data.ttl` (4 violations attendues) : choisissez le bon à la validation.

### Exports Word et PDF de l'atelier : que perd-on ? {#limites-exports-atelier}

- Google Docs : pas d'API ; le .docx s'importe à la main. Le rendu après import n'a pas été vérifié (À VÉRIFIER).
- Le PDF est écrit directement (reportlab, police Bitstream Vera embarquée) : un caractère absent de cette police (idéogrammes, emoji, certaines flèches) s'affiche « ? ». Le .docx garde le texte tel quel, la police de l'ordinateur qui l'ouvre fait le reste.
- Un logo SVG est rastérisé une fois au téléversement (800 pixels, fond transparent) : il n'est pas vectoriel dans le document. Pas de GIF ni de WebP. Un SVG qui n'a pas de taille (`viewBox` ou `width` et `height`) est refusé.
- Les numéros de page du .docx sont des champs Word : certains lecteurs les affichent après mise à jour seulement.
- Le compte rendu liste les points ouverts non résolus et les décisions déduites des données du projet (points résolus, arbitrages concept ou attribut, éléments promus) ; il n'y a pas de journal de décisions libre, par choix de Jerem (D-L58-09). Les désaccords signalés y figurent (section « Désaccords et issues ») ; les signaux d'alerte que le BA a écartés avec « Fait » n'y figurent pas.
- Un seul gabarit par projet ; pas de gabarit par organisation. Les couleurs se règlent par l'API seulement.

### Archive .krk : que garde-t-on, que perd-on ? {#limites-krk}

**Que contient une archive .krk, et que faut-il refaire après un import ?**
Tout ce qui sert au projet (liste dans « Exporter ou importer un projet complet (.krk) » du guide utilisateur). À refaire sur l'instance d'arrivée : le partage et ses membres, la main du scribe, l'activation de l'IA de l'atelier (l'import l'éteint et l'indique par un avertissement), et les réglages ou clés d'API de l'instance, qui ne voyagent jamais. Les liens vers des comptes (auteurs des post-it, des votes) restent écrits comme du texte et ne donnent aucun droit.

**Pourquoi l'import refuse-t-il mes jeux de données locaux ?**
Ils sont rechargés dans le triplestore local de l'instance d'arrivée, avec ses plafonds (nombre de triplets, taille, places de chargement). Sur l'instance en ligne, plus étroite qu'en local, une archive volumineuse peut dépasser ces plafonds : l'écran propose « Importer sans les jeux de données locaux », qui reprend tout le reste. Sur l'instance en ligne, le triplestore local est éphémère (les bases inactives sont purgées) : un export ne contient que les jeux encore chargés à ce moment-là.

**Les astuces de l'animateur sont-elles conservées ?**
Leur réglage l'est (option animateur, volume de Krakie), pas leur rythme : la dernière astuce proposée et les astuces écartées avec « Fait » ou « Plus tard » vivent en mémoire du serveur et repartent de zéro après un import comme après un redémarrage. Même chose pour le plafond quotidien d'appels à l'IA. Une seule instance du serveur est supposée.

**Le contenu des fichiers importés à l'origine (SQL, CSV…) est-il dans l'archive ?**
Non : OntoForge ne garde que le modèle qui en est tiré et le nom des fichiers.

**Une archive d'une version plus récente s'ouvre-t-elle ?**
Non : elle est refusée avec « mettez OntoForge à jour ». Une archive plus ancienne est migrée à l'import.

### Krakie animateur et IA : limites {#limites-krakie-ia}

- Les astuces et les rôles IA sont éteints par défaut ; l'atelier reste complet sans eux. Krakie propose et ne décide jamais : rien n'arrive au mur ni dans le modèle sans le scribe.
- L'IA de l'atelier n'a été essayée qu'avec le fournisseur de démonstration (`mock`) ; le rendu avec Anthropic, un service compatible OpenAI ou Ollama est À VÉRIFIER.
- Qui peut activer l'IA ? Le propriétaire du projet seulement (D-L60-04, qui remplace D-L59-01) : un autre éditeur voit l'interrupteur grisé avec « Demandez au propriétaire du projet » (403 `ai_owner_only` côté serveur). Le niveau de classification exclu se règle de la même façon. Chaque activation ou désactivation reste inscrite au journal d'activité avec le compte. Sans authentification activée, il n'y a pas de propriétaire à distinguer : l'interrupteur est ouvert à tous.
- Rien d'un niveau de classification exclu (confidentiel et restreint par défaut, réglable par projet) n'est envoyé à l'IA : ni la fiche de règle de ce niveau, ni ses termes liés, ni les termes d'une ligne de la matrice de ce niveau. Le filtre ne porte que sur ces éléments : l'objectif et le périmètre de la séance, les post-it, les questions et les points ouverts ne sont pas filtrés par niveau. N'y écrivez rien de classifié, et relisez ce que le panneau annonce avant de lancer.
- Plafond de 100 appels par jour et par projet (`ONTOFORGE_WORKSHOP_AI_PER_DAY`), 10 par minute, un à la fois.
- Pas encore : référence officielle d'un terme, « toujours / parfois » sur un trait, mode guidé pas à pas, astuces persistées. Le marqueur « ≠ » (L60) existe sur la vue projetée et la vue participant ; l'entité fantôme ne vise que les termes promus en classe, quand l'option cycle de vie est allumée (D-L60-07).

### Séance souple, pauses et demandes : limites {#limites-seance-demandes}

- Téléphone. On y lit le déroulé et on change de phase. L'éditeur du déroulé, les options de la séance et les instantanés s'ouvrent sur tablette ou ordinateur (D-L60-08).
- Deux pauses, deux effets. « Pause du minuteur » arrête l'horloge de la phase seule ; « Mettre la séance en pause » arrête l'écriture des participants et fige les minuteurs. Le scribe garde la main dans les deux cas.
- Une demande de pause n'arrête rien. Le scribe décide (D-L61-03) : le geste « Mettre la séance en pause » depuis la demande met la séance en pause et passe la demande à « Traitée ». Pendant la pause, la même demande devient une demande de reprise.
- Clôture. Une séance close est en lecture seule pour tous, scribe compris ; seul le scribe peut la rouvrir. L'instantané de clôture ne se supprime pas. Les demandes sont refusées après la clôture (409 `session_closed`) et permises pendant une pause (D-L61-04).
- Instantanés. 20 par séance, 100 par projet, 1 Mio chacun et 8 Mio en tout (`ONTOFORGE_WORKSHOP_SNAPSHOT_KB`, `ONTOFORGE_WORKSHOP_SNAPSHOTS_TOTAL_MB`) ; à la clôture, le plus ancien instantané manuel part si la limite est atteinte. Ils ne contiennent ni compte ni prénom.
- Cycle de vie. Éteint par défaut, il se règle séance par séance. Éteint, rien n'est perdu : les cycles et les réponses « passeport ou tampon » sont gardés, seulement masqués. L'entité fantôme ne vise que les termes promus en classe (D-L60-07).
- Demandes des participants. Une demande active par type et par compte, dix actives par séance, six créations par minute, un mot de 120 caractères sur une ligne. Ces bornes sont provisoires : `À CONFIRMER` par Jerem après une séance réelle (D-L61-02). Le texte d'une demande n'est jamais montré sur la vue projetée (D-L61-07). Le scribe voit le prénom seulement si le participant l'a donné et figure dans la liste de la séance. Aucun son n'annonce une demande.
- Pause suggérée. Le minuteur ne suggère une pause que si les phases actives prévoient plus de 45 minutes ; jamais pendant une pause de séance ni après la clôture.
