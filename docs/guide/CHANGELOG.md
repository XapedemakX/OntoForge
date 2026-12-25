# Journal des versions {#journal-des-versions}

Format : par version, ce qui change pour l'utilisateur, puis le détail par lot. Sources : rapports `journal/L*/rapport*.md`, revues, `journal/decisions.md`. Les lots sont décrits dans `lots/`.

## L101 : correctifs de sécurité (déc. 2026) {#l101-securite}

- Contrôle de lecture seule des requêtes renforcé : une requête fédérée (`SERVICE`) est refusée quelle que soit son écriture.
- Lecture des PDF : bibliothèque pypdf mise à jour (7.2.0, CVE-2026-150312).

## L100 : détails d'un objet dans les requêtes (déc. 2026) {#l100-objet}

- **Cliquer sur un objet ouvre ses détails** : attributs, liens et objets qui pointent vers lui, à droite des résultats ; plein écran sur téléphone. Depuis le tableau, les cartes, le graphe, la phrase, la recherche guidée et la Devinette. Voir [Détails d'un objet](utilisateur.md#requetes-objet).
- On passe d'un objet à l'autre avec un bouton retour, et « Chercher à partir de cet objet » remplit la recherche guidée.
- **Corrigé** : Entrée tapée juste après la phrase n'exécutait pas la requête (l'analyse en attente l'annulait) ; la liste de suggestions restait ouverte sur les résultats.

## L98 : refonte du site vitrine (déc. 2026) {#l98-site}

- Le site n'a plus de lien vers le dépôt ni d'invitation à installer en local : le dépôt ne restera pas public.
- La documentation utile à un visiteur est hébergée sur le site (12 pages par langue, tirées de ce guide), avec des captures refaites.
- Détail : `journal/L98/rapport.md`.

## L97 : autocomplétion selon les classes, nettoyage (déc. 2026) {#l97-autocompletion}

- **L'autocomplétion tient compte des classes déjà écrites** : après « Part », « part » propose d'abord la relation « part of » ; après « Model », « ma » propose d'abord « made by ». Juste après une relation, ce qu'elle attend passe devant (« made by bra » : Brand). Ce qui ne s'applique pas à la phrase reste proposé, en bas de liste. Même règle dans la barre des requêtes, la saisie de l'assistant et `<qgi-view>`.
- **La même relation écrite deux fois** (« made by renault and made by renault or toyota ») garde ce qui est commun aux deux, au lieu de ne rien renvoyer.
- **Guide** : les captures de l'écran Requêtes montrent l'écran actuel.
- Nettoyage sans effet visible : code et styles inutilisés, imports, images Docker et Cloud Run allégées, anciennes captures du journal.

## L96 : négation et mots ambigus dans la recherche (déc. 2026) {#l96-negation}

- **La négation marche dans la barre** : « Model without made by renault » n'échoue plus, « not made by renault » et « pas fabriqués par renault » ne renvoient plus les modèles Renault mais tous les autres, y compris ceux dont la marque n'est pas renseignée. Mots compris : sans, pas, non, without, not ; aussi avec plusieurs valeurs (« not made by renault or toyota ») et sur un nombre (« not more than 1000 »).
- **Une négation qui n'est pas appliquée est toujours signalée** sous la barre (« Non pris en compte : not »), « pas » et « sans » compris.
- **Mot à la fois classe et valeur** : « made by engine » cherche la marque « Engine », puisque la relation attend une marque. « has engine » reste la classe.
- **« part of » écrit en entier** est la relation du graphe, surlignée d'un bloc, quand elle peut s'appliquer aux classes de la phrase.
- **Phrases à plusieurs relations** : « not made by renault made by toyota » et « not made by renault not made by toyota » donnent le bon résultat. « mileage over 1000 » est lu comme un nombre, plus comme une relation. Une valeur impossible à chercher n'est jamais niée : elle est signalée.
- **Documentation vérifiée** face au code (guide, API, architecture, dev, QGI, règles, skills) ; ce qui n'a pas été contrôlé est listé dans `journal/L96/revue-doc.md`.
- Décisions D-L96-01 à 04. Détail : `journal/L96/rapport.md`.

## L95 : corrections de la recherche et de la Devinette (déc. 2026) {#l95-corrections-recherche}

Trois retours de Jerem sur l'écran Requêtes (projet automaint).
- **Un seul groupe coché** : « Model made by renault or toyota » donne en recherche guidée UN critère « Brand is one of » avec Renault ET Toyota cochés, et non plus deux critères reliés par OR. Le OR ne relie que des conditions différentes (valeur connue OU texte d'une valeur inconnue).
- **Libellés de plusieurs mots surlignés en entier** : « made by », « fabriqué par », « has model », « assigned to » sont colorés d'un seul tenant dans la lecture de la phrase, qu'ils soient tapés ou choisis dans l'autocomplétion. La requête ne change pas.
- **Devinette** : l'erreur « La requête a été arrêtée sur le triplestore local (mémoire ou temps CPU plafonnés, code -6) » venait de la réservation d'adresses par les fils de la base à son ouverture, au hasard, pas des données. Le fils du triplestore réserve moins d'adresses et un échec de ce type est rejoué une fois ; la Devinette charge par paquets plus petits si la source plafonne et s'arrête avec un message clair (« choisissez une classe plus petite ou réessayez »). Plafonds de mémoire et de CPU inchangés.
- Décisions D-L95-01 à 03. Détail : `journal/L95/rapport.md`.

## L94 : correctifs de la seconde relecture de sécurité du fournisseur par code (déc. 2026) {#l94-correctifs-secu-llm-code}

- **SEC-L93-03** : en mode « sans authentification », l'exception du mode PC ne s'ouvre plus sur la seule variable `ONTOFORGE_LOCAL_PC_PORT` : il faut que la garde soit réellement montée par le lanceur et que l'instance n'écoute que 127.0.0.1 (jamais en conteneur).
- **SEC-L93-02** : une adresse écrite avec une lettre d'une autre écriture (« а » cyrillique au lieu de « a ») ou un caractère non ASCII ne peut plus être approuvée, dans le code comme dans les réglages ; les blancs invisibles (U+2800, U+3164…) sont signalés ; la confirmation d'approbation liste les adresses du code, hôte écrit en ASCII. Un domaine international s'écrit en punycode (`xn--…`).
- **SEC-L93-01** : le code ne peut plus retarder ni faire échouer brutalement le serveur au travers des objets qu'il reçoit (usage, annulation) ; ses erreurs restent masquées.
- **Faibles** : approbation sans empreinte de configuration refusée (422) ; identifiants avec saut de ligne final refusés ; signature des approbations renforcée (les approbations antérieures sont à refaire) ; noms de réglages secrets élargis (`key`, `auth`, `pass`, `cookie`, `jwt`…) ; 4 appels simultanés au plus par projet ; archives du journal des exécutions réglables.
- Décisions D-L94-01 à 07. Détail : `journal/L94/rapport.md`.

## L93 : correctifs de la relecture de sécurité du fournisseur par code (déc. 2026) {#l93-correctifs-secu-llm-code}

- **SEC-L90-01** : sur une instance **sans authentification**, les fournisseurs par code sont refusés même avec `ONTOFORGE_CUSTOM_LLM=1`, sauf en mode PC (garde de l'adresse et de l'origine) ou avec la dérogation `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1` ; l'écran l'explique et un avertissement est écrit au démarrage.
- **SEC-L90-05** : un code qui contient des caractères invisibles, bidirectionnels ou de contrôle, un identifiant non ASCII ou une ligne de plus de 500 caractères ne peut être ni approuvé ni exécuté ; l'éditeur rend ces caractères visibles ; l'approbation se fait en deux temps (empreintes entières, nombre de lignes, variables, réglages, portée, case « J'ai relu »).
- **SEC-L90-10** : l'approbation couvre aussi la configuration (variables lues, réglages, modèle, délai, portée) et elle est signée par l'instance : changer l'un d'eux, ou cocher la case « portée », demande une nouvelle approbation ; renommer, non.
- **SEC-L90-02, 09, 04** : les erreurs du code restent bornées par le délai et masquées ; un code trop imbriqué donne un diagnostic clair (plus d'erreur 500) ; l'usage déclaré est borné.
- **SEC-L90-06, 07** : variables de pip, de Python et des mandataires réseau non déclarables ; un secret refusé dans les réglages ; masquage élargi.
- **SEC-L90-03, 08, 11** : retrait d'approbation jamais annulé par une action simultanée ; journal d'administration écrit après l'enregistrement et journal des exécutions (qui, quand, quel fournisseur, sans contenu) ; 2 appels simultanés au plus par fournisseur, extinction automatique après 3 délais dépassés de suite.
- Décisions D-L93-01 à 07. Détail : `journal/L93/rapport.md`.

## L90 : fournisseur LLM personnalisé par code (déc. 2026) {#l90-llm-code}

- **Demande de Jerem (20/12)** : écrire en Python le code d'un fournisseur LLM (AWS Bedrock, fonction Lambda…) et ajouter les packages nécessaires. Inspiration : le fournisseur par code de Curiosity.
- **Nouveau** (Paramètres > LLM > « Fournisseurs par code (projet) », administrateurs) : éditeur Python, gabarits (minimal, compatible OpenAI, Bedrock, Lambda), « Tester le fournisseur » avec diagnostics de compilation, approbation de l'empreinte SHA-256, activation, case « Portée du fournisseur : le rendre utilisable par les autres membres du projet ». Packages de l'instance : installation depuis une liste ou import de roues `.whl` seulement (empreinte affichée ; empreintes de l'index vérifiées par pip et affichées).
- **Lié au projet** : le fournisseur suit le projet (partage, export `.krk` par le propriétaire ou un administrateur) et ne sert **que dans ce projet**, même pour un compte qui a accès à d'autres projets. Un code importé, partagé ou modifié reste **inactif** tant qu'un administrateur de l'instance ne l'a pas relu et approuvé (empreinte SHA-256).
- **Identifiant tiré du nom** : les accents sont retirés (« Écho » donne `echo`) pour les nouveaux fournisseurs et points d'accès ; les identifiants existants ne changent pas.
- **Désactivé par défaut** : `ONTOFORGE_CUSTOM_LLM=1` l'allume. Le code s'exécute dans le serveur, sans bac à sable : relecture sécurité indépendante faite, correctifs en L93. Décisions D-L90-01 à 08. Détail : `journal/L90/rapport.md`.

## L92 : correctifs de la seconde revue de sécurité L91 (déc. 2026) {#l92-correctifs-secu-pc}

- **SEC-L91-08** : en mode PC, toute requête vers l'API (`/api/…`, lectures comprises) envoyée depuis un autre site (`Sec-Fetch-Site` `cross-site` ou `same-site`) est refusée (403) ; un websocket `/api/` d'une autre origine est fermé. La page OntoForge s'ouvre toujours depuis un lien ; curl et les scripts (sans ces en-têtes) ne changent pas.
- **SEC-L91-09** : le lanceur PC ignore aussi `ONTOFORGE_CORS_ORIGINS`, `ONTOFORGE_ALLOW_PUBLIC_NOAUTH` et `ONTOFORGE_PROXY_HOPS` hérités.
- **SEC-L91-10** : le port de la garde n'accepte que des chiffres ASCII ; l'identifiant de projet de l'URL d'arrivée est vérifié en entier.
- SEC-L91-04 et 06, et les durcissements de publication R1 et R2, restent ouverts jusqu'à la première publication (D-L92-02, D-L92-03).
- Détail : `journal/L92/rapport.md`.

## L89 : correctifs de la revue de sécurité L86/L87 (déc. 2026) {#l89-correctifs-secu}

- **SEC-L87-01** : le motif d'accents de la recherche fusionne toute suite d'espaces et de signes tapés en un seul élément ; le résultat des recherches ordinaires ne change pas.
- **SEC-L87-02** : un antislash suivi de « u » dans une valeur est cherché tel quel, jamais relu comme un caractère codé.
- **SEC-L87-04** : un mot inconnu de plus de 200 caractères est borné dès l'analyse (même borne que « Reprendre en phrase guidée ») : tronqué avec la note « Non pris en compte… le résultat peut être plus large », refusé pour « égal à ». Plus d'erreur à la reprise en phrase guidée.
- **SEC-L87-03** reste ouvert, par décision de Jerem.
- **Propriété de nom à égalité de spécificité** : départage par l'ordre de l'IRI, identique dans toutes les langues.
- Détail : `journal/L89/rapport.md`.

## L88 : trois corrections de la recherche (déc. 2026) {#l88-corrections-requete}

- **« mann » ne trouvait rien en français** : la propriété de nom d'une classe était choisie par l'ordre alphabétique des libellés, donc selon la langue (« nom affiché » avant « nom de la marque »). Une marque était cherchée dans `displayName` (hérité de Partie) au lieu de `brandName` (propre à la marque). Le choix prend maintenant l'attribut au nom évocateur **le plus propre à la classe**, dans toutes les langues ; sans attribut plus propre (garage, client), rien ne change.
- **Liste à cocher du guidé** : une valeur cochée absente de la liste proposée s'affichait par la fin de son IRI (`brand_renault`) ; elle s'affiche avec le libellé de l'individu (« Renault »).
- **« égal à » (test `test_equals_is_anchored_and_folded`)** : pas de régression. Depuis L86 le filtre est `equals` + casse et accents ignorés (lisible dans le guidé) et non plus `regex` ; le SPARQL reste `REGEX(STR(?v), "^…$", "i")` ancré. Le test attendait l'ancien type : il vérifie maintenant le type, l'ancrage dans le SPARQL et les lignes (casse, accents, préfixe et suffixe refusés).
- Détail : `journal/L88/rapport.md`.

## L91 : OntoForge sur ton PC (déc. 2026) {#l91-pc}

- **Sécurité (revue L91, SEC-L91-01 à 03 corrigés)** : en mode PC l'API refuse tout `Host` autre que `127.0.0.1`, `localhost`, `[::1]` avec le port de l'instance (protection contre le « DNS rebinding »), toute écriture venant d'une autre origine (`Origin` différent, `Sec-Fetch-Site` inter-sites), et ferme `/docs` ; le navigateur est ouvert sur une adresse reconstruite depuis le port vérifié (plus lue dans `instance.json`) ; le signal d'arrêt ne suit plus de lien symbolique ; Java est cherché par chemin absolu ou dans un PATH sans entrées relatives. SEC-L91-04 à 06 (chaîne de build) restent ouverts jusqu'à la première publication.
- **Distribution** : pas de zip ; le dossier `OntoForge.exe` se range dans `dist/windows/` via Git LFS, seulement quand le workflow manuel est lancé avec `commit_to_repo` (décision D-L91-06). Le script de publication ne pousse jamais de pointeur LFS.

- **Nouveau** : une version locale, sans compte ni Internet, avec un exemple prêt à interroger. Windows : `OntoForge.exe` (double-clic, embarque tout : ni Python ni Docker). Linux et macOS : `deploy/pc/ontoforge-pc.sh`. Build à la demande, rien n'est publié. Mode d'emploi : guide « OntoForge sur ton PC ».
- Écoute **127.0.0.1 seulement**, port libre à partir de 8088, aucune télémétrie ; données dans un seul dossier (`~/OntoForge`, sauvegarde par copie) ; arrêt propre (fenêtre, `q`, Ctrl+C ou `--stop`), sans tuer aucun autre processus.
- Ouvre le projet **AutoMaint (exemple sur ce PC)** sur l'écran Requêtes, avec les données de démonstration chargées dans le triplestore local. Mêmes fonctions que la version en ligne (Devinette et Krakie unique incluses).
- Code : les processus fils isolés (SHACL, requêtes, inférence) savent maintenant tourner sous Windows et dans l'exécutable (`childproc.py`) ; Linux est inchangé. Sous Windows, les plafonds de mémoire et de processeur ne sont pas posés (le délai reste). Un Java minimal (Temurin 21, jlink) est **embarqué** pour le raisonneur HermiT, retrouvé avant tout Java du système.
- **Non testé ici** : Windows réel (le `.exe` se construit sur Windows : `deploy/pc/build_exe.py` ou le workflow « Build OntoForge.exe »). Exécutable non signé : avertissement SmartScreen attendu. Testé sur Linux : même emballage PyInstaller, recette `tools/recette/l91_pc.py`.
## L87 : valeurs mixtes (déc. 2026) {#l87-valeurs-mixtes}

- **Décision de Jerem (20/12, D-L86-01 A)** : quand une phrase mêle des valeurs **connues** du graphe (individus chargés, ex. « renault ») et des mots **inconnus**, les connues sont lues comme des individus exacts et seuls les inconnus restent une recherche texte (« contient », casse et accents ignorés). Avant, tout passait en texte.
- **Ce que ça change** : « … fabriqué par renault ou zorglub » = « Marque est l'un de Renault » OU « nom contient « zorglub » ». **« renault » ne trouve plus « Renault Trucks » dans ce cas mixte** (conséquence assumée) ; « renault » seul trouvait déjà seulement Renault.
- **Inchangé** : homonymes non tranchés (aucun choix automatique, texte pour tout), mot à la fois valeur et classe (la classe gagne), source trop lente (texte pour tout), seuil de chargement.
- La recherche guidée écrit : « Marque est l'un de Renault ou nom affiché contient « zorglub » ». Détail : `journal/L87/rapport.md`.
## L86 : plus de motif d'accents dans la recherche guidée (déc. 2026) {#l86-regex-guidee}

- **Constat de Jerem (20/12)** : après « Reprendre en phrase guidée » / « Aller à la recherche guidée », un mot de la recherche libre apparaissait en critère « correspond à l'expression » avec un motif d'accents illisible (`z[̀-ͯ]*[oôöóòõ]…`). Vérifié sur la version actuelle (avec les individus de L75) : les valeurs connues du graphe passaient bien par `VALUES` (aucune REGEX), mais trois cas montraient encore le motif.
- **Corrigé** : une seule valeur de texte (mot inconnu du graphe, valeur d'un attribut texte, texte entre guillemets, homonymes non tranchés) devient un critère « contient » (ou « égal à » avec `=`) avec le texte tapé et la case « casse et accents ignorés ». Le SPARQL ne change pas d'un octet. Une propriété non textuelle garde l'ancien filtre.
- **Corrigé** : la phrase guidée écrit le libellé de l'individu reconnu (« Marque est l'un de Citroën ») et non la fin de son IRI (`brand_citroen`).
- **Corrigé** : le bouton « Aller à la recherche guidée » n'ouvre plus l'analyse d'une phrase plus courte (frappe récente, choix qui vient de changer) : il relance l'analyse de la phrase actuelle et l'attend.
- **Reste en REGEX, volontairement** : un mot qui n'est pas un individu connu (la REGEX insensible à la casse et aux accents est alors la seule recherche possible), et une liste mêlant valeurs connues et inconnues (D-L75-01 : tout le filtre en texte plutôt que de perdre un mot). Constaté, non corrigé : un mot qui est à la fois valeur et nom de classe (« … made by engine ») est lu comme classe ; entre guillemets, il est lu comme valeur.
- Cœur QGI : même changement dans `parse.ts` (fixtures régénérées, 0 écart TypeScript / Python). Décision D-L86-01 (À CONFIRMER). Détail : `journal/L86/rapport.md`.
## L85 : Devinette et Krakie unique actives par défaut (déc. 2026) {#l85-drapeaux-actifs}

- **Devinette** (L77) et **une seule Krakie à la fois** (L81) sont validées par Jerem et actives pour tous depuis le 20/12 : plus besoin de drapeau pour les voir.
- L'administrateur peut toujours les couper : `ONTOFORGE_AKINATOR=0` ou `ONTOFORGE_KRAKIE_UNIQUE=0` (`false`, `no`, `off` aussi) ; variable absente ou vide = active. Coupées, le comportement est celui d'avant (pas d'onglet Devinette, Krakie à tous ses emplacements).
- Au démarrage, l'application attend les deux réglages avant de s'afficher (au plus 800 ms) : ni Krakie qui apparaît puis se replie, ni onglet qui surgit après coup.
- Décisions D-L77-01 et D-L81-01 complétées (« activé par défaut, décision de Jerem le 20/12 »).

## L84 : contrat QGI 0.4.0 (déc. 2026) {#l84-qgi-0-4-0}

- Rien ne change dans les écrans d'OntoForge. La route `GET /api/projects/{pid}/query/qgi-config` rend `contract_version: "0.4.0"` et ne contient plus `endpoint_policy` : la liste blanche des endpoints reste dans la configuration d'instance (côté serveur) et, côté navigateur, vient de l'hôte (revue de sécurité L83, SEC-L83-01). Détail : `docs/qgi/CHANGELOG.md`.

## L81 : une seule Krakie à la fois, prototype (déc. 2026) {#l81-krakie-unique}

- **Krakie unique** (expérimental, éteint par défaut, activé par `ONTOFORGE_KRAKIE_UNIQUE=1`) : Krakie n'apparaît qu'à un seul endroit de l'écran à la fois, selon une priorité (visite et jeux, dialogue, retour d'état, invitation, état vide, bouton d'accès, illustrations).
- **Choix de Jerem (20/12)** : Krakie reste sur les post-it et messages de l'atelier (exception, non comptée) ; le logo n'affiche plus Krakie (mot-symbole, monogramme « OF » replié, même place) ; la dernière étape de la visite s'intitule « Krakie t'attend ici ».
- Les autres endroits gardent texte, boutons et place, avec une icône sobre de même sens ; le bouton d'accès devient un bouton rond (même action, même libellé, 56 px). Pas de saut de mise en page, mouvement réduit respecté, aucune annonce ajoutée pour les lecteurs d'écran.
- Drapeau éteint : comportement inchangé. Décision D-L81-01, confirmée par Jerem le 20/12 (le titre de la visite est une hypothèse).

## L77 : Devinette, prototype (déc. 2026) {#l77-devinette}

- **Onglet « Devinette »** (expérimental, absent par défaut, activé par `ONTOFORGE_AKINATOR=1`) : on pense à un élément d'une classe sans le nommer, l'outil pose des questions fermées (oui / non / je ne sais pas) et réduit les candidats à chaque réponse. Choix de la question par gain d'information, sans modèle de langage.
- **Krakie** est l'interlocutrice : grande au centre, elle pose la question dans une bulle et change de pose selon l'état (accueil, réflexion, loupe, trophée, inquiète) ; textes courts et chaleureux fr / en.
- Retour, fil des réponses modifiables, décompte des candidats, SPARQL équivalent, reprise en recherche guidée quand les réponses s'y expriment.
- **Sécurité** : mêmes contrôles que l'exécution des requêtes (projet, rôle, source, lecture seule, bornes, débit) ; réponses comparées en Python, jamais recopiées dans du SPARQL ; table gardée 5 minutes par compte. Aucun changement des autres onglets ni du contrat QGI.
- Décision D-L77-01 (à confirmer par Jerem).
## L78 : export au format Neo4j Ontology Graph Specification (déc. 2026) {#l78-export-ogs}

- **Export OGS** (mis en avant dans le README, le guide, le glossaire et l'architecture) : sortie complémentaire de la cible Neo4j (YAML ou JSON, spécification 3.0.0), avec les noms du DDL, un bloc d'avertissements (pertes et approximations) et les données non natives en données personnalisées. Panneau « Export OGS » dans l'écran Exports, route `GET /generate/neo4j/ogs` en lecture seule. Les sorties existantes ne changent pas.
- **Revue de cohérence** : `journal/L78/coherence-ogs.md` confronte la table RDFS / SHACL de Neo4j à notre catalogue (propositions seulement, aucune règle modifiée).
- Limites : schéma JSON officiel non vendorisé (validation par un schéma maison), import OGS hors périmètre. Décision D-L78-01 (à confirmer par Jerem).

## L76 : confort des requêtes et du menu (déc. 2026) {#l76-ux-requetes-menu}

- **Phrase guidée** : sous les critères d'un bloc, des boutons « ET » et « OU » apparaissent au survol du bloc et au focus clavier (toujours visibles sur tactile et petit écran) ; ils ajoutent un critère indépendant relié par ET ou par OU. Même arbre, mêmes bornes (3 niveaux, 40 critères, 3 relations) : seul l'accès est plus direct, la jointure ET / OU existante reste modifiable.
- **Colonnes, tri et limite** : séparateur de 4 px à la couleur de Krakie, zone repliable (titre, nombre de colonnes et indicateur seuls quand elle est repliée). L'état est mémorisé dans le navigateur ; déplié tant qu'aucune colonne n'est choisie.
- **Menu de gauche** : titre de catégorie dans le turquoise du mot « Forge » du logo ; pastilles 1 à 4 plus grandes (22 px) en violet clair, chiffre gras sombre.
- Décision D-L76-01 (à confirmer par Jerem).

## L75 : individus chargés à la demande (déc. 2026) {#l75-individus}

- **Recherche libre** : dans « modèles fabriqués par renault ou toyota », les marques sont reconnues comme des individus connus (chargés une fois pour la classe attendue par la relation, gardés pour la session) ; le SPARQL affiché utilise `VALUES` au lieu d'une expression régulière. Mot inconnu : la recherche par texte reste le repli.
- **Écran Requêtes** : les mots reconnus comme individus sont marqués, les individus de la classe attendue sont proposés après « fabriqué par », un bouton « Rafraîchir les individus » recharge depuis la source, et deux individus de même libellé donnent un choix à faire (jamais une devinette).
- **Sécurité** : le chargement passe par les mêmes contrôles que l'exécution des requêtes (projet, rôle, endpoint nommé, lecture seule, bornes, débit) ; libellés et IRI venant de la source traités comme non fiables ; au-delà de 20 000 individus par classe, recherche par préfixe à la demande.
- Contrat QGI 0.3.0 (vocabulaire, analyse, arbre, événements). Décision D-L75-01 (à confirmer).

## L72 : cœur TypeScript du composant QGI (déc. 2026) {#l72-qgi-coeur-ts}

Aucun changement visible dans OntoForge : les écrans n'utilisent pas encore le nouveau paquet.

- **Cœur TypeScript** (`qgi/packages/core`) : analyse de la phrase libre, arbre de requête, SPARQL, autocomplétion et requêtes prédéfinies, utilisables dans un navigateur, sous Node ou dans Electron ; résultats identiques à ceux d'OntoForge, au caractère près, sur tout le jeu de tests communs.
- Décision D-L72-01 (à confirmer) : nom du paquet, alignement de l'autocomplétion de l'écran sur le serveur.
## L74 : requêtes prédéfinies et endpoints nommés (déc. 2026) {#l74-requetes-predefinies}

- **Requêtes prédéfinies** : un fichier de configuration de l'instance (YAML ou JSON) peut proposer des requêtes prêtes à l'emploi, rangées par groupes, avec des paramètres typés (texte, nombre, date, liste, valeur du projet). Elles apparaissent en haut de l'écran Requêtes ; sans fichier, rien ne change.
- **Endpoints nommés** : le même fichier déclare les sources interrogeables, choisies par leur nom (aucune adresse ni secret dans la page). Les secrets restent côté serveur (Secret Manager sur Cloud Run).
- **Sécurité** : lecture seule revalidée, lignes, délai et taille des réponses plafonnés par le serveur, adresses internes refusées après résolution DNS, redirections refusées.
- **Administration › Requêtes** : état du fichier, entrées ignorées avec leur ligne, rechargement sans redémarrage.
- Décision D-L74-01 (à confirmer).

## L71 : référence du composant QGI pilotée par le vocabulaire (déc. 2026) {#l71-qgi-reference}

Aucun changement visible dans OntoForge : la recherche libre et la génération SPARQL donnent exactement les mêmes résultats.

- **Recherche et SPARQL sans lecture directe de l'ontologie** : l'analyse d'une phrase et la génération SPARQL ne lisent plus qu'un vocabulaire JSON exporté du projet, première étape du portage vers le composant QGI.
- **Périmètre du composant** (décision de Jerem) : QGI produit l'arbre de requête et le SPARQL ; les traductions Cypher et Curiosity restent une fonction d'OntoForge.
- **Contrats ajoutés** : requêtes prédéfinies dans un fichier de configuration (paramètres typés, liés sans concaténation de texte) et endpoints configurables (liste blanche, aucun secret dans la page) ; leur écran viendra à un lot suivant.
- Corrections : une requête avec un décalage négatif est refusée au lieu de produire un SPARQL invalide.
- Décision D-L71-01 (à confirmer).

## L70 : cadrage du composant de requêtage QGI (déc. 2026) {#l70-qgi-cadrage}

Aucun changement visible dans OntoForge : lot de préparation.

- **Projet de composant indépendant** : la vue « Requêtes » (barre libre, phrase guidée, SPARQL libre, traductions, bibliothèque) pourra être réutilisée dans d'autres applications sous le nom de travail QGI, OntoForge restant son premier client. Architecture et inventaire de ce qu'il faut découpler : `docs/qgi/`.
- **Contrats** (arbre de requête, vocabulaire, configuration, événements, adaptateurs) et **jeu de tests communs** tiré du comportement actuel sur l'exemple automaint : `qgi/`.
- Décision D-L70-01 (à confirmer) : nom, licence, périmètre de la première version.

## L69 : critères combinés dans la phrase guidée (déc. 2026) {#l69-phrase-guidee-logique}

Guide : « Requêtes : requêtage interactif », étape 3.

- **ET / OU à chaque jointure** entre deux critères d'une même classe (bouton bascule, ET par défaut) ; ET prioritaire sur OU, parenthèses explicites dans la phrase lue et dans la requête générée.
- **Groupes** entre parenthèses, imbriqués jusqu'à 3 niveaux ; ajout, retrait, déplacement et bascule au clavier, annoncés aux lecteurs d'écran.
- **Condition liée** : « dont le modèle est fabriqué par… », avec un chemin visible et prolongeable (3 relations au plus) et ses propres critères ET / OU.
- **Pas (NON)** sur un critère, un groupe ou une condition liée : traduction exacte (`NOT EXISTS`, `!( … )`).
- **Recherche sans casse ni accents** pour les nouveaux critères texte, comme dans la barre de recherche.
- **Depuis la barre** : « Reprendre en phrase guidée » reconstruit le OU (« made by Renault or Toyota »).
- **Requêtes enregistrées** : les critères combinés y sont rangés ; les anciennes requêtes se rouvrent à l'identique ; le `.krk` reste valide.
- Décision D-L69-01 (à confirmer). Contrat : `docs/CONTRACTS.md` §27.

## L68 : « l'une des valeurs » dans la recherche (déc. 2026) {#l68-recherche-ou}

- **Plusieurs valeurs** après une relation ou un attribut texte : « or », « ou », virgule, « / » ; « and » / « et » lus comme « l'une ou l'autre », avec une note. « Model made by Renault or Toyota » renvoie les modèles des deux marques ; Toyota, absente des données de démo, est colorée comme valeur et non plus signalée comme mot non reconnu.
- **Une seule condition de filtre** : alternance dans une seule expression régulière (sans casse ni accents), ou liste `IN` pour des individus connus.
- **Contrôle** : un test vérifie que toute phrase des recettes donne un SPARQL accepté par rdflib et par le triplestore local.
- Décision D-L68-01 (à confirmer). Contrat : `docs/CONTRACTS.md` §26.

## L67 : correctifs de la recherche directe (déc. 2026) {#l67-recherche-correctifs}

Retour d'essai sur l'exemple automaint. Guide : « Requêtes : requêtage interactif », étape 2.

- **Un seul point d'entrée** : l'écran s'ouvre sur l'onglet « Recherche » ; phrase guidée et SPARQL libre sont des onglets à part. Le champ de choix de classe de la phrase guidée ressemblait à la barre (même style) : corrigé, et une phrase qui y est tapée renvoie vers la recherche.
- **Résultats en direct qui s'affichent vraiment** : sans endpoint choisi, la source est le triplestore local ; s'il est vide, message et bouton « Charger les données de démo ». Total réel au-delà de 200 lignes.
- **Tolérance** : mots vides de conversation (« je cherche les », « i'm looking for »), pluriels, fautes légères, propositions dès une lettre ; « which model is made by renault ? » et « quels modèles sont fabriqués par renault ? » comprises (relation, valeur cherchée sans casse ni accents).
- **Résultats progressifs** : la meilleure requête partielle est exécutée ; une fin de phrase non comprise garde les derniers résultats, avec une mention. « Essayez : » quand rien ne correspond.
- **SPARQL libre** : autocomplétion des noms préfixés, `PREFIX` et mots-clés.
- Décision D-L67-01 (à confirmer). Contrat : `docs/CONTRACTS.md` §26.

## L66 : restrictions et listes des nœuds de référence, corrections des revues du lot L64 (déc. 2026) {#l66-restrictions-reference}

Guide : « Règles », D06, D08, D13, D14, N02, N03.

- **Plus de perte silencieuse sur les nœuds de référence** : les restrictions `some`, `min`, `max`, `exactly` (D13) et les `sh:minCount` / `sh:maxCount` d'une propriété passée en nœuds de référence se reportent sur la relation `Has<Base>` / `HAS_<BASE>` (cardinalité, contrôle après `Link` dans le connecteur Curiosity, requête de comptage dans `validation.cypher`). Ce qui ne se reporte pas (valeur imposée, qualification par un autre datatype, bornes, sous-classe aplatie) est signalé « non reporté, à arbitrer ».
- **Propriété fonctionnelle en nœuds de référence** : « au plus une relation » est maintenant contrôlé sur les deux cibles.
- **`sh:in` seul** alimente la liste fermée des nœuds de référence (union des formes, triée, dédoublonnée ; langue et datatype ignorés et signalés).
- **Neo4j** : valeurs à saut de ligne échappées (un fichier ne casse plus) ; liste ouverte créée à l'ingestion (`MERGE`) ; en-têtes sur la clé texte et les valeurs hors liste.
- **Curiosity** : README généré avec la facette liée à activer (Manage → Search → Facets → Related Facets) et le contrat de données des listes ouvertes ; classes `Key`, `Property`, `Timestamp` suffixées `Node`.
- **D14** plus strict (valeurs typées non texte, longueur, 3 individus par valeur) ; **D06** : `sh:uniqueLang` ne rend plus scalaire une propriété dont une étiquette est rangée sous une plage plus large ; **N02** : un nom non latin n'est plus « opaque » ; **N03** liste types, propriétés et arêtes avec l'avertissement de migration.
- Références OWL 2 corrigées (BP24 §8.5.1, BP18 §11.1, profils §8.1.2 et §7.2). Décision D-L66-01 (à confirmer). Contrat : `docs/CONTRACTS.md` §25.

## L65 : recherche directe dans l'écran Requêtes (déc. 2026) {#l65-recherche-directe}

Guide : « Requêtes : requêtage interactif », étape 2.

- **Barre de recherche en langage naturel**, sans assistant : suggestions de l'ontologie pendant la frappe (classes, attributs, relations, valeurs connues, toutes langues, accents ignorés), au clavier ; mots reconnus colorés, mots inconnus signalés ; nombres et opérateurs simples transformés en filtres (« livres de plus de 300 pages », « pages entre 100 et 200 ») ; requête SPARQL affichée à côté, à reprendre en phrase guidée ou dans l'éditeur.
- **Résultats en direct** (case à côté de la barre, décochée par défaut) avec un curseur pour régler le délai après la frappe (100 à 1 500 ms, 300 par défaut). Côté serveur : lecture seule, 200 lignes, 3 s au plus, débit limité.
- **L'assistant seulement sur demande** : bouton « Demander à l'assistant ».
- **Suggestions de vocabulaire dans la saisie de Krakie** (classes, attributs, relations, termes du glossaire), désactivées par défaut ; rien n'est envoyé avant Envoyer.
- Décision D-L65-01 (à confirmer). Contrat : `docs/CONTRACTS.md` §26.

## L64d : listes de référence (déc. 2026) {#l64d-listes-reference}

Idées SRC-03 et SRC-16 (veille « sources », relecture Curiosity/Neo4j). Guide : « Les 66 règles de transposition, expliquées » (D04, D08, D14).

- **Nœuds de référence pour les propriétés de données.** Sur un constat D08 (énumération `owl:oneOf`) ou D04 (propriété non fonctionnelle), l'option « Nœuds de référence » fonctionne désormais : la propriété devient une relation vers un type de référence dont la clé est la valeur (`hasStatus` donne le type `Status` et la relation `HasStatus` / `StatusOf` pour Curiosity, `:Status` et `HAS_STATUS` pour Neo4j). Une liste fermée est chargée par le connecteur Curiosity et par `ingest.cypher`. Ce n'est jamais le choix par défaut : la propriété énumérée reste recommandée.
- **Listes de référence cachées (D14, information).** Une propriété texte portée par au moins 5 individus avec peu de valeurs répétées (10 au plus) est signalée comme liste de référence possible. Rien n'est appliqué : à décider en atelier (déclarer la liste, ou choisir des nœuds de référence).
- Décision D-L64-04 (à confirmer). Contrat : `docs/CONTRACTS.md` §25.

## L64e : contrôles de conception (déc. 2026) {#l64e-controles-conception}

Douze contrôles s'ajoutent aux bonnes pratiques (BP17 à BP28), affichés sur l'écran Conformité comme les autres, jamais bloquants (avertissement ou information) : propriété inverse d'elle-même (P25, correction proposée : la déclarer symétrique), inverse d'une propriété symétrique ou transitive (P26), inverses dont domaine et portée ne se recoupent pas (P05, intersection et non incohérence), équivalence de propriétés douteuse (P27, heuristique), plusieurs domaines ou portées (P19), propriétés sans inverse (P13, information groupée), union en domaine ou portée, restriction `min 0` (tautologie), restriction `only` qui répète la portée, taxinomie à un seul enfant (conseil de méthode), plusieurs `skos:prefLabel` par langue (S14) et `skos:related` entre concepts liés par `broaderTransitive` (S27), ces deux derniers étant des écarts à la SKOS Reference. Guide : « Contrôles de conception ». Sévérités à confirmer : D-L64-03. Contrat : `docs/CONTRACTS.md` §19.
## L64 : noms de types lisibles, langues pilotées par SHACL (déc. 2026) {#l64-noms-langues}

Idées SRC-02 et SRC-01 (veille « sources », relues par les experts W3C/SHACL et Curiosity/Neo4j). Guide : « Les 66 règles de transposition, expliquées » (D06, N02, N03).

- **Accents translittérés dans les noms générés.** « Équipement de levage » donne `EquipementDeLevage` (et non plus `QuipementDeLevage`), « Pompe à chaleur » `PompeAChaleur` ; œ → oe, æ → ae, ß → ss, ø → o. Même règle pour Curiosity (classes et propriétés C#, constantes d'arêtes), Neo4j (labels, relations, propriétés) et les identifiants du code C#.
- **Nom tiré du libellé (N02).** Une classe ou une propriété dont l'IRI est un identifiant codé (`XYZ_0000123`, `Q42`, UUID…) prend le nom de son `skos:prefLabel` ou `rdfs:label` dans la langue de référence des noms (`en` par défaut, réglable par projet). Constat à arbitrer ; l'IRI reste la clé. Deux libellés identiques : le second reçoit l'identifiant en suffixe, de façon stable.
- **Projets existants : rien ne change sans votre accord.** Les noms de types Curiosity sont persistants dans un espace de travail : un projet créé avant L64 garde ses noms. Le constat d'information N03 liste ceux qui changeraient, et son bouton « Activer les noms ASCII » active l'option. Les nouveaux projets l'ont d'office.
- **Langues des valeurs multilingues (D06) lues dans les shapes.** `sh:languageIn ("fr")` sur `title` donne une seule propriété `TitleFr` ; `("en" "en-GB")` une seule `TitleEn` (les valeurs `en-GB` y sont rangées) ; `sh:uniqueLang` rend les propriétés par langue scalaires. Sans déclaration, comportement inchangé (langues observées, sinon fr et en) avec une note qui l'explique. Une propriété sans langue n'a jamais de colonne par langue.
- Catalogue (`docs/ARCHITECTURE.md` §4) resynchronisé : D08, D11, D12, O21, N02, N03. Décision D-L64-01 (à confirmer).
## L64c : portée d'une règle (déc. 2026) {#l64c-portee-regle}

Idée SRC-06 de la veille (rapport `docs/veille/sources-semantic-approach/rapport.md`, formulation corrigée par la relecture Curiosity/Neo4j). Guide : « Portée d'une règle ».

- **Fiche de règle** : rubrique « Portée de la règle » avec deux choix, nature (structurelle ou métier) et données nécessaires (le lot en mémoire suffit, ou il faut le graphe déjà chargé, autres sources comprises). Valeur suggérée d'après les clauses et les sources, avec ses raisons et l'exécution conseillée ; choix final par une personne ; enregistrement instantané comme les autres champs.
- **Sorties** : export RuleCard JSON, fiche et compte rendu Word et PDF (colonne « Portée »), instantanés, archive `.krk` (valeurs contrôlées à l'import).
- **Hors périmètre** : le connecteur généré ne change pas (première version). La portée ne compte pas dans la complétude (D-L64-02, à confirmer par Jerem).

## L63e : projection stricte, « Prendre la main », écritures instantanées (déc. 2026) {#l63e-ecrans}

Décisions de Jerem du 13/12, côté écrans. Le serveur correspondant est le lot L63 (contrat `journal/L63/contrat.md`).

- **Projection stricte par séance** (active par défaut). Tiroir de la séance, onglet Options : un interrupteur « Ne montrer que ce qui a été créé dans cette séance », l'avertissement « N éléments sans séance d'origine sont masqués » et l'action « Rattacher à cette séance » (avec confirmation). L'écran projeté affiche discrètement son état. Lecture seule pour qui n'a pas la main.
- **« Prendre la main »** : réservé à l'éditeur au poste de l'animateur ; le tiroir ne le propose plus aux postes en vue participant (DF-L60-13). Quand quelqu'un d'autre tient la main, une confirmation dit qui la perd et ce que cela change ; le refus est expliqué ; « main reprise » est annoncé (message et lecteur d'écran) sur le poste qui reprend, sur celui qui perd la main et sur les autres postes.
- **Écritures instantanées** (moins de 100 ms avec 1,5 s de latence serveur, retour arrière propre avec message traduit si refus) : groupe → terme, trait → relation candidate, ajout de terme, désaccords (signaler, trancher, supprimer), fiches de règle (création, champs, classification, liens aux termes, suppression), matrice des sources, participants et leurs rôles.
- **Récapitulatif de clôture** : les points ouverts sont comptés sur la séance, plus sur tout le projet (DF-L60-12) ; la synthèse de fin de séance suit la projection stricte.
- Recettes `l62_reactivite` (tableau avant/après), `l57_atelier`, `mobile_l58` ; mesures dans `journal/L63/reactivite.md`.

## L62e : Krakie sur le mur du participant, « Demander… » à sa place (déc. 2026) {#l62e-krakie-participant}

Deux retours de Jerem du 08/12. Guide : « Data Therapy : désaccords, participants, liens, Krakie », « Demandes des participants », « L'atelier métier sur téléphone et tablette ».

- **« Demander… » ne recouvre plus le menu de l'application.** Sur ordinateur et tablette, le bouton se tient en bas à droite de la zone de l'atelier, et son panneau juste au-dessus ; il ne passe plus sur le menu de gauche, qu'il soit replié ou ouvert. Sur téléphone, rien ne change (en bas à gauche, au-dessus de la barre d'onglets), sauf qu'il s'efface quand le clavier est ouvert.
- **Krakie visible du participant.** La spécification L58 fait de Krakie un participant visible du mur, mais seul le poste du scribe le montrait. Le serveur donnait déjà tout au participant : le volume de la séance, son statut (pause, clôture) et les bulles du mode actif (événement `krakie.said` du direct) ; l'écran participant n'en faisait rien. Le mur du participant affiche désormais Krakie en tête : avatar, « Krakie participe à la séance », état (silencieux, discret, actif, en pause, séance close) et, en mode actif seulement, ses remarques en bulles, sans prénom, effacées au bout d'une minute ou à la pause. Aucune commande du scribe (volume, « ton avis ? », bac) côté participant ; badge « sans IA », IA éteinte par défaut. Aucun changement du serveur.
- **Recettes** : `l57_atelier` (rectangle du bouton et du panneau comparé à celui de la barre latérale, repliée et ouverte), `l58_atelier` (Krakie au mur du participant selon le volume, en pause, à la clôture), `mobile_l58` (téléphone et tablette, clair et sombre, clavier ouvert) ; captures `journal/L62/screens/e-*`.
## L62 : réactivité de l'atelier (déc. 2026) {#l62-reactivite}

Retour de Jerem : 1 à 2 s entre un clic et son effet dans l'atelier. Le déplacement d'un post-it, les interrupteurs, la phase, le minuteur, l'ajout d'un post-it, les gommettes, les traits et les listes se voient aussitôt (moins de 100 ms mesurés avec 1,5 s de latence) ; un refus du serveur remet tout en place avec un message traduit et sans perdre la saisie. Recette `l62_reactivite`.
## L62 : vue projetée alignée (déc. 2026) {#l62-projection}

Correction : la vue projetée ne reprend plus les éléments des séances précédentes (questions, termes, règles, points ouverts, propositions, carte) et se relit en entier au retour de l'onglet ou du réseau, avec un témoin « actualisé il y a N s » ; lectures du serveur dédoublonnées (moins de latence). Contrat : `docs/CONTRACTS.md` §22 (L62).

## L61 : demandes des participants (déc. 2026) {#l61-demandes}

Demande de Jerem : un petit panneau pour demander une pause, une clarification ou la parole, sans interrompre à voix haute. Décisions D-L61-01 à D-L61-07 ; contrats : `docs/CONTRACTS.md` §22.4, `journal/L61/contrat.md`. Guide : « Demandes des participants : pause, clarification, main levée », « L'atelier métier sur téléphone et tablette ».

- **Participant** (téléphone d'abord) : bouton « Demander… » en bas à gauche ; trois choix (« Une pause », « Une clarification », « Lever la main »), un sujet (sujet en cours, terme, groupe ou post-it du mur, règle, « Sujet libre »), un mot de 120 caractères sur une ligne. L'avancement s'affiche (Envoyée, Prise en compte, Traitée, « Vous avez la parole », Écartée) et la demande s'annule. Pendant une pause de la séance, « La reprise » remplace « Une pause » ; séance close : « Demandes fermées ».
- **Scribe** : pastille « Demandes » dans la barre de séance, volet filtrable par type (pause, parole en cours, clarifications, puis mains levées dans l'ordre d'arrivée) ; « Prendre en compte », « Traitée », « Écarter », « Donner la parole », et « Mettre la séance en pause » (ou « Reprendre la séance ») en un geste depuis une demande de pause. Une demande de pause n'arrête rien toute seule.
- **Vue projetée** : bandeau sobre sous le mur (« 2 mains levées · 1 demande de pause », sujet de la parole en cours), sans prénom, sans compte et sans texte libre (D-L61-07). Au bout de 3 minutes d'attente d'une clarification, le bandeau le dit et Krakie propose une dixième astuce au scribe.
- **Serveur** : fichier annexe `workshop-requests.json` (un lecteur peut demander sans toucher au modèle), file des mains levées par rang d'arrivée, 8 codes d'erreur traduits, événements `request.created` et `request.updated` sans texte ni prénom ; demandes reprises dans les instantanés, l'archive `.krk` (auteurs d'autrui pseudonymisés pour un lecteur) et le compte rendu (section 11). Correctif au passage : le cache des exports Word et PDF ne voyait pas un nouvel instantané.
- **Bornes provisoires** (D-L61-02, `À CONFIRMER` par Jerem après une séance réelle) : une demande active par type et par compte, dix actives par séance, six créations par minute, 300 gardées par séance.
- **Recettes** : `l57_atelier`, `l58_atelier`, `mobile_l58` étendues (téléphone 390 × 844, tablette 820 × 1180, clair et sombre, séance close) ; captures `journal/L61/screens/`.

**Sécurité (revue L60-L61, SEC-L60-01 à 09 corrigés, 10 accepté)** : pause et clôture tenues aussi sans séance indiquée, exclusions IA du propriétaire protégées, lecture des instantanés en cache et limitée, `.krk` d'un éditeur sans la main pseudonymisé, identité de participant liée au compte, bornes de séance rejouées à l'import, événement des marqueurs ≠ allégé, désaccords d'une séance close en lecture seule ; tests d'attaque `test_l60_secu_attack.py`.

## L60 : séance souple, cycle de vie optionnel, IA du propriétaire (déc. 2026) {#l60-seance-souple}

Décisions de Jerem du 07/12 (D-L60-01 à D-L60-08, D-L58-05 réalisée). Contrats : `docs/CONTRACTS.md` §22.3, `journal/L60/contrat.md`. Guide : « Séance : déroulé, pause, clôture, instantanés, cycle de vie », « L'atelier métier sur téléphone et tablette ».

- **Déroulé souple** : bouton « Séance » (onglets Déroulé, Options, Instantanés). Trois modèles (« Atelier complet », « Cartographie des concepts », « Express »), phases activées ou non, réordonnées (poignée au doigt, à la souris ou aux flèches), durées, libellés, jusqu'à trois phases personnalisées avec consigne ; « Phase n sur N », minuteurs, vue projetée et vue participant suivent ; navigation libre. Une séance d'avant L60 se charge avec ses six phases et ses minuteurs. Sur téléphone : lecture du déroulé et changement de phase seulement.
- **Pause, clôture, instantanés** : « Mettre la séance en pause » (message facultatif) est distinct de « Pause du minuteur » ; en pause, les participants ne peuvent plus écrire (409 `session_paused`) et le scribe garde la main. La clôture met la séance en lecture seule pour tous (409 `session_closed`) avec un instantané de clôture ; le scribe peut rouvrir. Instantanés manuels (20 par séance, 100 par projet), consultables sans prénom, repris dans l'archive `.krk` (`workshop-snapshots.json`) et le compte rendu (section 10).
- **Cycle de vie optionnel**, éteint par défaut, par séance : états ordonnés et transitions nommées sur un terme promu, frise d'événements, signal « entité fantôme » (terme promu en classe sans cycle de vie). Éteint : rien n'est affiché, y compris les questions « passeport ou tampon » et l'astuce « passeport » (D-L60-06) ; rien n'est perdu, tout revient à l'allumage.
- **IA réservée au propriétaire** : `ai_enabled` et `ai_excluded_levels` ne se règlent que par le propriétaire du projet (403 `ai_owner_only`) ; autre éditeur : interrupteur grisé, « Demandez au propriétaire du projet » ; la trace au journal d'activité reste (remplace D-L59-01).
- **Marqueur ≠** sur la vue projetée et la vue participant pour chaque désaccord ouvert (identifiants et libellés, jamais de prénom) ; événement `markers.changed`.
- 18 codes d'erreur traduits ; tests `test_l60_workshop.py` ; recettes `l57_atelier`, `l58_atelier`, `mobile_l58` étendues ; captures `journal/L60/screens/`.

## L58 et L59 : atelier Data Therapy, exports Word et PDF, archive .krk (déc. 2026) {#l58-l59-data-therapy}

Atelier Data Therapy (D-L58-03 à D-L58-10), de l'API aux documents. Contrats : CONTRACTS §22, §22.1, §22.2, §23, §23.1 ; maquettes `docs/explorations/atelier-metier/maquettes-l58/` ; revues `journal/L58/revue-*.md`. Guide : « Data Therapy : désaccords, participants, liens, Krakie », « L'atelier métier sur téléphone et tablette », « Exporter une fiche de règle ou le compte rendu », « Exporter ou importer un projet complet (.krk) ». API : « Atelier Data Therapy », « Archive de projet », « Exports de l'atelier ».

**Déroulé et mur (serveur et écrans)**
- Déroulé en six phases : cadrage, quatre phases du framework (découverte et glossaire, brouillon du modèle, sources, règles métier), restitution. Les séances L56 et L57 sont migrées ; l'ancienne phase « priorités » est rattachée à la phase 1 (décision du 06/12).
- Tableau blanc à post-it : cinq natures (chose, événement, règle, question, irritant), groupes, gommettes (3 par personne et par phase par défaut), frise d'événements. Les post-it des participants vont directement au mur, ceux de Krakie au bac « en attente » du scribe. Groupe, post-it ou trait peuvent devenir termes, questions, points ouverts, règles ou relations candidates, avec leur provenance.
- Liens nommés entre cartes : tirés depuis la poignée d'un post-it ou d'un groupe, nommés au milieu du trait (Entrée, Échap), renommés, inversés ou supprimés ; tout participant peut en tracer. Au clavier et au doigt : « Relier à… ».
- Fiche de règle (Rule Capture Sheet) : énoncé, logique SI / ET SI / ALORS (inférence `becomes` ou contrôle `must_*`), sources, justification, impact, sévérité, classification (quatre niveaux par défaut, réglables), complétude et Data Gap calculés ; export JSON (RuleCard) et brouillon SHACL / SPARQL à relire, jamais appliqué.
- Matrice des sources (système, identifiant pivot, responsable, classification) et test « passeport ou tampon » par terme.
- Désaccords : Krakie en repère sans IA ; le BA signale ceux entendus en salle (enregistrés sur le serveur : ils survivent à l'onglet et au changement de scribe). Trois issues (deux choses, un seul sens, point ouvert avec responsable et échéance), « Demander au groupe » sur l'écran projeté.
- Participants : rôle dans l'atelier (expert métier, responsable des données, néophyte, pont sémantique, animateur), comparaison avec la composition conseillée, conseil au-delà de six personnes, jamais bloquant.
- Panneaux « Exemples » et « Priorités » du poste du BA retirés (D-L58-09).
- Téléphone : post-it au pouce, gommettes, glossaire, mur en liste ; tablette : poste du BA en une colonne, cibles de 44 px.

**Krakie animateur et IA (éteints par défaut)**
- Astuces de l'animateur : neuf astuces du framework proposées au scribe avec leur raison, une au plus toutes les 3 minutes, la même pas avant 15 minutes ; seuils validés le 06/12 (énoncé de plus de 30 mots, moins de 5 règles après 5 minutes de phase 4, participant sans post-it).
- Krakie avec IA : définitions, « et si ? », post-it manquants, brouillon de synthèse (5 post-it au plus), signés « Krakie (IA) » au bac ; l'écran dit ce qui a été envoyé. Données limitées aux textes métier ; rien d'un niveau de classification exclu (confidentiel et restreint par défaut) ; 100 appels par jour et par projet. L'activation reste au BA et chaque changement est tracé au journal d'activité (SEC-L59-02, retenue en attendant la confirmation de Jerem). Seul le fournisseur de démonstration a été exercé (À VÉRIFIER avec les fournisseurs réels).

**Exports Word et PDF (L59)**
- Fiche de règle en Word et PDF, une ou toutes : identité, résumé, énoncé, logique, sources, justification et criticité, remarques ; sévérité et classification en cases à cocher ; mention BROUILLON si incomplète.
- Compte rendu Data Therapy : cadrage, glossaire, modèle esquissé, matrice des sources et Data Gaps, règles, points ouverts, désaccords et issues, décisions déduites des données du projet, couverture des questions de compétence. Bouton « Exporter » actif dans la restitution.
- Gabarit OntoForge par projet : logo (PNG, JPEG, SVG ; 512 Ko ; contrôlé et ré-encodé en PNG, un SVG est rastérisé), couleurs, pied de page, langue fr ou en. Google Docs : le .docx s'importe à la main (aucune API Google).
- Rendu sous sémaphore (503 + `Retry-After` si des rendus sont en cours) et cache par révision.
- Limites : le PDF n'a pas d'idéogrammes (police Vera) ; un logo SVG n'est pas vectoriel dans le document.

**Archive de projet .krk (L59)**
- Écran Projets : « Exporter (.krk) » et « Importer un projet (.krk) » (avec ou sans l'atelier) ; l'import crée toujours un nouveau projet, propriété de qui importe ; réimport sans les jeux de données locaux si l'instance ne peut pas les recevoir.
- Contenu : le projet entier (ontologie, shapes, décisions, cartes métier, versions, générations, journal annuler / rétablir, texte de l'éditeur, données d'exemple, jeux du triplestore local, atelier complet avec tableau, propositions, votes, gabarit d'export). Exclus : partage, journal d'activité, main du scribe, comptes, réglages et secrets, rythme des astuces. L'IA de l'atelier repart éteinte (avertissement).
- Archive contrôlée avant tout : taille, nombre de fichiers, taux de compression, noms, liens, empreintes SHA-256, version de format, modèles, bornes de saisie ; plafonds `ONTOFORGE_KRK_*`. Format : décision D-L59K-01 (validée par Jerem le 06/12).

**Sécurité (revue L58-L59, constats SEC-L59-01 à 10, tous corrigés)** : quota par compte du mur (100 post-it, 50 liens), flux sans prénom, logo SVG borné, exports sous sémaphore, `.krk` aux bornes rejouées, plafond et filtre de classification de l'IA ; tests d'attaque `test_l59_secu_*.py`.

**Dépendances** : python-docx 1.2.0, reportlab 5.0.1, pillow 13.0.0, svglib 2.5.0, pypdfium2 5.14.0, defusedxml 0.7.1 (et leurs dépendances dans `constraints.txt`) ; pas de LibreOffice dans l'image. Aucune autre.

**Tests** : `backend/tests/test_l58_*.py`, `test_l59_*.py` ; `frontend/tests/workshop_logic.test.mjs`, `krk_ui.test.mjs` ; recettes `tools/recette/l58_atelier.mjs` et `mobile_l58.mjs`.

**Pas encore (prévu L60)** : marqueur « ≠ » partout, entité fantôme repérée correctement, référence officielle d'un terme, « toujours / parfois » sur un trait, mode guidé, astuces persistées.

## L57 : atelier métier, écrans (29 nov. 2026) {#l57-atelier-metier-ecrans-29-nov-2026}

Deuxième lot de l'atelier métier : les écrans, construits sur l'API de L56 et sur les maquettes validées par Jerem (`docs/explorations/atelier-metier/maquettes/`). Choix de Jerem : D-L57-01 à D-L57-04. Guide : « Conduire un atelier métier ». Aucune dépendance ajoutée.

- Nouvel écran Atelier métier (étape Concevoir). Poste du BA : fil des huit phases, minuteur tenu par le serveur, prise de la saisie (un seul scribe), glossaire entendu, défini, validé, fiche du terme, promotion avec des libellés métier suivis du terme technique (« Chose suivie (classe) »), couverture des questions (couverte, en partie, pas encore) avec le terme à promouvoir ou à relier, points ouverts, règles, propositions des participants à accepter ou rejeter, avec le prénom de leur auteur et, sur la fiche d'un terme, les prénoms des votants.
- Vue projetée, à ouvrir sur le second écran : vocabulaire métier seulement, carte des choses et des liens qui se construit, terme ou question à l'écran, questions et couverture, votes anonymes (totaux), propositions en attente marquées « en attente », bandeau des derniers événements, plein écran. Les animations sont courtes et coupées si le système demande de réduire les mouvements.
- Vue participant sur PC portable, avec un compte lecteur : la séance en direct, réactions et votes +1 (retirables), proposer un terme ou une question, suivre ses propositions et la raison d'un refus.
- Restitution : synthèse de fin de séance et aperçu du compte rendu au format OntoForge ; l'export Word, PDF et Google Docs viendra en L59 (bouton désactivé).
- Direct : mises à jour en moins d'une seconde en local (flux d'événements), relevé toutes les 2 secondes si le flux est coupé.
- Correction après relecture :
  - consignes par phase (objectif, question à poser au groupe, sortie attendue) sur le poste du BA et, en version courte, sur l'écran projeté ;
  - panneaux par phase : cadrage modifiable en séance, exemple et contre-exemple par terme, règle rattachée à un terme ou à une question, priorités triées avec la liste des indispensables ;
  - « Indispensable » en entier ;
  - reprise automatique quand le serveur ne répond pas, données périmées signalées ;
  - « Rendre la main » séparé de l'état « Vous tenez la saisie » ;
  - prénoms des votants réservés au scribe ;
  - « Krakie » réservé comme prénom et comme identifiant.
- Réactions (D-L57-04) : leurs totaux sont visibles du BA ; « Réactions pour tous » les montre aussi aux participants et sur l'écran projeté, pour la séance (éteint par défaut).
- Krakie sur le poste du BA, si on l'active : doublons probables, définitions circulaires, termes sans définition, sans modèle de langue ; elle propose, le BA décide.
- Pendant l'atelier, la barre n'affiche plus le choix Curiosity ou Neo4j (atelier neutre), ni la proposition de visite guidée.
- API, champs ajoutés : prénoms des votants pour le scribe, propositions en attente et carte sur la projection, votes et propositions du compte dans la file (CONTRACTS §21).
- Tests : `backend/tests/test_l57_workshop_screens.py`, `frontend/tests/workshop_logic.test.mjs` ; recette à deux navigateurs `tools/recette/l57_atelier.mjs` (un terme proposé par un participant arrive chez le BA et sur l'écran projeté en moins de 2 s, est accepté puis promu, et la couverture change).

## L54 : site vitrine, ligne éditoriale, calendrier et voix (29 nov. 2026) {#l54-site-vitrine-ligne-editoriale-29-nov-2026}

Rien ne change dans l'application ni dans son guide : le lot ajoute un site statique, des textes de communication et trois agents. Rien n'est mis en ligne ni publié. Décisions de Jerem : `journal/decisions.md` (D-L54-01 à D-L54-03). Contrat : `lots/L54.md`. Échanges entre agents : `journal/L54/echanges-site.md`.

- Site vitrine dans `site/` : 16 pages HTML générées (accueil, fonctionnalités, comment ça marche, documentation, à propos, limites connues, un article de blog), en anglais à la racine et en français sous `site/fr/`. Il s'ouvre sans serveur, clair ou sombre, sans traceur ni cookie. La bulle de Krakie propose cinq questions aux réponses écrites à l'avance, sans saisie libre ni modèle.
- Régénération : `node site/_src/build.mjs`. Les textes sont dans `site/_src/content.mjs` (mêmes clés en anglais et en français) ; l'adresse du dépôt n'est écrite qu'à un endroit, `site/_src/config.mjs`. Sans adresse publique (`SITE_URL`), le site est en mode brouillon : liens relatifs, `noindex`, pas de plan de site.
- Recette : `node journal/L54/site/capture.mjs it4` ouvre chaque page en `file://`, à 1440 et 400 px, en clair et en sombre, et échoue sur une erreur JavaScript, une requête hors fichier local ou un débordement horizontal. Les captures sont dans `journal/L54/site/`.
- Textes : `docs/editorial/` contient la voix (`voix.md`), le manifeste, les textes du site avec la table des preuves, les codes du web, un premier article de fond avec ses plans, la ligne éditoriale et un calendrier de 39 lignes sur 9 semaines (du 7 déc. 2026 au 8 fév. 2027, `calendrier.md` et `calendrier.csv`). Statut de toutes les lignes : à rédiger.
- Choix de Jerem : accueil réduit à la manière de curiosity.ai, sans rien copier ; anglais d'abord pour la communication (l'application et son guide restent bilingues) ; LinkedIn et Instagram comme canaux principaux ; aucune licence pour l'instant, donc « code source consultable sur GitHub » et jamais « open source ».
- Agents et skills : `web` (webmaster), `cm` (community manager) et `edito` (éditorialiste), fiches dans `.claude/agents/` ; skills `skills/site-vitrine-sobre` et `skills/ligne-editoriale-calendrier`. Protocole : `docs/TEAM.md`.
- Aucune dépendance ajoutée à l'application.

## L56 : atelier métier, modèle et API (28 nov. 2026) {#l56-atelier-metier-28-nov-2026}

Premier lot de l'atelier métier guidé (exploration `docs/explorations/atelier-metier.md`, choix D-L55-01, décision D-L56-01, contrat `docs/CONTRACTS.md` §21). Côté serveur seulement : les écrans arrivent en L57. Aucune dépendance ajoutée, aucune montée de version.

- Un projet peut contenir un atelier : séances (titre, objectif, périmètre, date, phase parmi huit, minuteur par phase, participants par prénom et rôle), glossaire (terme, définition, synonymes, exemple, statut entendu, défini, validé, origine), questions de compétence (réponse d'exemple, priorité indispensable, utile, plus tard), points ouverts (propriétaire, statut) et règles en texte libre. Un projet créé avant L56 se recharge à l'identique.
- Un seul scribe à la fois : il prend la main ; toute autre saisie reçoit un refus clair (409) qui dit qui tient la main. Une main inactive depuis 15 minutes se reprend ; le propriétaire peut la reprendre à tout moment. Tout le monde lit.
- Promotion d'un terme en classe, attribut, relation ou valeur d'énumération, ou lien vers un élément existant, toujours sur action explicite : par les opérations validées de l'éditeur (contrôles OWL 2, annuler / rétablir), avec `dcterms:source` (séance, phase, terme), la définition et un statut de revue. Nouvelle opération `add_enum_value`.
- Couverture des questions par le modèle courant (règle de l'amorçage L25), termes du glossaire à promouvoir pour couvrir une question, termes promus qui ne servent aucune question.
- Vue projetée sans IRI ni vocabulaire OWL.
- Atelier vivant (consigne du 28/11) : flux d'événements en direct (Server-Sent Events) avec reprise après coupure et repli en rafraîchissement court. Le minuteur est tenu par le serveur et diffusé. Les participants envoient des propositions de terme ou de question, des votes +1 et des réactions ; cette file n'écrit jamais dans le modèle, le scribe accepte ou rejette. Les participants ont un compte lecteur ; l'accès par lien d'invitation sans compte attend la relecture sécurité.
- Entrées contrôlées : longueurs, caractères de contrôle et d'inversion de sens d'écriture refusés, champs inconnus refusés, débit des contributions limité ; messages d'erreur en français et en anglais.
- Relectures it1 : les termes, définitions et synonymes promus gardent leur langue (français) ; les synonymes deviennent des `skos:altLabel` ; fermer la liste d'une propriété existante avertit, et un individu contraire fait refuser l'ajout ; « mois », « dans », « plus »… ne couvrent plus une question ; chaque question indique une couverture complète, partielle ou nulle ; plafond de 4 flux en direct par compte, plafond de la file appliqué aux votes et réactions.
- Relectures it2 : le terme reste en `skos:altLabel` quand un libellé français différent est fourni ; un libellé donné pour un lien est signalé comme ignoré ; quand un terme porte déjà le libellé d'un élément du modèle, la couverture propose de le relier au lieu de le promouvoir, sans baisser le niveau de couverture.
- Cloud Run : chaque flux en direct occupe une requête simultanée ; prévoir `--concurrency` à 120 au moins (À VÉRIFIER sur la démo, scripts et `env.yaml` inchangés).
- Développeurs : manuel `docs/dev` chapitre 19 (fr, en), tests `backend/tests/test_l56_workshop.py` (dont le parcours de bout en bout sur automaint : 20 termes, 8 questions, 10 promotions, couverture, 3 points ouverts, ontologie OWL 2 DL et `dcterms:source` sur 100 % des éléments promus).

## L53 : correction des défauts DF-B12 à DF-B18, plafonds Cloud Run et CI (24 nov. 2026) {#l53-corrections-24-nov-2026}

Défauts DF-B12, DF-B13, DF-B14, DF-B15, DF-B17 et DF-B18 de `journal/L51/defauts.md`, plus l'anomalie de la CI relevée en L52 ; DF-B16 reste ouvert. Détail problème / correction / résultat dans `journal/L53/corrections-b12.md` (requêtes) et `journal/L53/corrections-b13.md` (plafonds, CI), synthèse pour Jerem dans `journal/L53/corrections.md`. Aucune dépendance ajoutée, aucune montée de version.

- Requêtes : `FILTER EXISTS`, `FILTER NOT EXISTS` et `MINUS` dont le sous-motif se réduit à un typage donnent un Cypher valide qui garde la classe. Sur Neo4j : `WHERE NOT v:ElectricVehicle`. Sur Curiosity : un test du discriminant, dans le Cypher comme dans le pseudo-code C#. Avant : `EXISTS { MATCH  }`, refusé par Neo4j, sans note de perte.
- Le pseudo-code C# ne filtre plus à l'envers : « véhicules qui ne sont pas électriques » donnait les véhicules électriques.
- Les requêtes guidées « n'a pas de … » (filtre nié sur une propriété) donnent un Cypher valide : `NOT EXISTS { MATCH (v) WHERE v.vin IS NOT NULL AND … }`.
- Pertes : un typage impossible dans le PG (par exemple « véhicule électrique qui est aussi thermique ») reste signalé comme une perte, comme au niveau principal. Une classe ou une propriété absente sous « n'a pas de … » ne renvoie plus rien : elle n'élargit plus le résultat.
- Pseudo-code C# : un sous-motif `EXISTS` / `NOT EXISTS` non traduit marque désormais la sortie « Traduction partielle ».
- `MINUS` sans variable commune avec le reste de la requête n'exclut plus rien, comme le prévoit SPARQL (DF-B14 ; avant : aucun résultat).
- Un `FILTER` sur une variable d'un `OPTIONAL` est placé après l'`OPTIONAL MATCH` (`WITH * WHERE …`) : le Cypher était invalide (DF-B15).
- Garde-fou : un Cypher qui contiendrait un `MATCH` vide n'est jamais affiché ; la requête est marquée non traduite, avec une note. Le texte des chaînes n'est pas pris en compte.
- Variables d'`OPTIONAL` : `MINUS` et `[NOT] EXISTS` sur une variable qui peut rester non liée suivent SPARQL (ligne gardée par `MINUS`, sous-motif évalué sur tout le graphe par `EXISTS`), ou sont signalés comme perte quand la forme exacte n'existe pas. En C#, un filtre sur un nœud optionnel marque la sortie partielle.
- Un `OPTIONAL` ou un `BIND` écrit dans un sous-motif reste dans le sous-motif (DF-B18 ; avant : un `OPTIONAL MATCH` en trop dans la requête principale, ou un Cypher invalide).
- DF-B16 (fausse perte sur une relation vers un sous-type, sur Neo4j) est consigné, pour un lot à venir.
- Aucune autre traduction ne change : les fixtures, les questions de compétence (automaint, trap) et les requêtes des tests ont été comparées avant et après (seule exception : le C# d'une requête guidée « sans … » est maintenant marqué partiel).
- Développeurs : manuel `docs/dev` chapitre 09 (fr, en), tests `backend/tests/test_l53_b12.py`.
- Triplestore local : le nombre de processus fils simultanés est borné (variable `ONTOFORGE_LOCAL_STORE_SLOTS`, 2 par défaut), requêtes et inférence ensemble, tous projets confondus. Quand les places sont prises, l'API répond 503 avec `Retry-After: 5`, comme pour SHACL ; un chargement avec inférence refusé n'est pas enregistré. Avant, quatre chargements avec inférence sur quatre projets lançaient quatre fils à la fois ; maintenant, un ou deux selon le réglage.
- Cloud Run : les plafonds de `deploy/cloudrun/env.yaml` sont mesurés, et leur somme au pire tient dans les 2 Gio : 1933 Mo (serveur 175, SHACL 1 × 320 Mo (avant : 2048), OWL RL 1 × 256, HermiT 1 place (avant : 2) au tas de 192 Mo (avant : 768), fils du triplestore local 1 × 640, un chargement de fichier dans le serveur 124, disque en mémoire 64, un corps de requête 12 avec `ONTOFORGE_MAX_BODY_MB` à 12 au lieu de 32). Le chargement d'un fichier a maintenant ses places (une sur Cloud Run, 503 avec `Retry-After` si elle est prise). Il est plafonné à 50 000 triplets et 5 Mo par projet sur Cloud Run (avant : 1 000 000 triplets et 25 Mo, soit environ 1 Go pour le serveur). Un test relit le fichier et refuse toute somme supérieure à 2048 Mo.
- Mise à jour de la démo : `deploy-demo.ps1` et le déclencheur Cloud Build appliquent maintenant `env.yaml`, 2 Gi, une instance et les secrets (avant : seulement l'image, donc les nouveaux plafonds n'auraient pas été appliqués). Le README indique la commande de contrôle. Le déploiement de L53 doit appliquer `env.yaml`.
- Triplestore local sur Cloud Run, décision de Jerem : plafond d'espace disque total (64 Mo, refus 413 au-delà, marge pour les compactions) ET purge des bases inactives (30 min). La purge supprime les fichiers de données chargés (l'ontologie et les individus reviennent seuls) ; le panneau du triplestore affiche un message clair jusqu'au rechargement. Le disque de l'instance est en mémoire : ces bases comptent dans les 2 Gio.
- Interface : après un échec d'une action du panneau du triplestore (503 « occupé », 413), la case d'inférence et la sémantique reprennent l'état réel du serveur.
- CI : les jobs `audit-dependances` (extra dev) et `recettes` installent le backend avec `-c backend/constraints.txt`, comme le job `backend` ; avant, ils résolvaient des versions libres.
- Requêtes simultanées : l'analyse SPARQL passe par un verrou unique (`queries/sparql_lock.py`, DF-B17). Avant, deux requêtes en même temps pouvaient renvoyer au hasard « SPARQL invalide » (422) sur une requête valide, et le contrôle de `SERVICE` / `FROM` du triplestore local pouvait être sauté en silence. Coût mesuré : environ 5 ms par analyse, sans écart sensible. Le test de garde couvre tout le serveur, pas seulement les appels directs ; le cas pySHACL est documenté.
- Développeurs : manuel `docs/dev` (chapitres 05, 06, 09, 10, 16, 17) et `deploy/cloudrun/README.md` mis à jour avec les mesures et le calcul ; tests `backend/tests/test_l53_b12.py`, `test_l53_b13.py` et `test_l53_b17.py`.
- Guide utilisateur : la section du triplestore local indique les limites de la démo en ligne (5 Mo, 50 000 triplets, 64 Mo au total, purge après 30 minutes d'inactivité, 503 si occupé).

## L52, partie front : un seul client réseau, anglais complet, garde-fous (24 nov. 2026) {#l52-front-client-reseau-garde-fous-24-nov-2026}

Défauts DF-F01, DF-F02 et DF-F04 à DF-F08 de `journal/L51/defauts.md` ; détail problème / correction / résultat dans `journal/L52/corrections-front.md`. DF-F03 et DF-F09 sont dans la partie backend, plus bas. `journal/L52/corrections.md` résume les vingt défauts. Rien ne change dans les écrans, sauf là où le texte ci-dessous le dit.

- Interface anglaise : quand le serveur est injoignable, les écrans de l'assistant, de l'éditeur graphique, des requêtes et du panneau Krakie affichaient « Serveur injoignable » en français. Ils affichent maintenant le message traduit, comme le reste de l'application (DF-F01). Ce message ne cite plus le port 8000 : « Serveur injoignable. Réessayez dans un instant. »
- Les huit clients qui parlent au serveur partagent désormais le même code pour envoyer la requête et lire l'erreur (`frontend/src/lib/http.ts`). Une erreur de validation renvoyée sous forme de liste est lue partout, et non plus dans quelques écrans (DF-F02). Le serveur renvoie aujourd'hui une chaîne : rien ne change à l'écran, c'est une protection pour la suite.
- Retrait de deux évènements internes que personne n'écoutait et d'un accesseur inutilisé (DF-F04, DF-F05) ; retrait d'une page de guide citée mais absente de la liste d'ordre (DF-F06).
- CI : Playwright est épinglé à la version 1.63.0, celle utilisée en local (DF-F07). La CI lance aussi `npm test` (DF-F08).
- Nouveaux tests : parité des clés et des espaces réservés entre `fr.json` et `en.json`, lecture de `detail`, garde-fous sur les clients API.
- Développeurs : manuel `docs/dev` (chapitres 01, 02, 15, 17, 18) mis à jour ; `npm test` passe de 4 à 19 tests.

## L52 : correction des défauts relevés par L51, partie backend (24 nov. 2026) {#l52-corrections-backend-24-nov-2026}

Défauts DF-B01 à DF-B11, DF-F03 et DF-F09 de `journal/L51/defauts.md` ; détail problème / correction / résultat dans `journal/L52/corrections-backend.md`. Aucune dépendance ajoutée, aucune montée de version. Les parties backend et front forment un seul lot ; la synthèse des vingt défauts est dans `journal/L52/corrections.md`.

- Requêtes : sur Neo4j, une classe portée par plusieurs types de nœuds qui partagent un label garde ce label. `?v a am:Vehicle` donne `MATCH (v:Vehicle)` sur automaint, au lieu de `MATCH (v)` (tous les nœuds).
- Export de l'ontologie en N3 et TriG : fonctionne (avant : erreur 500 sur un appel direct).
- Conformité : le raisonnement OWL RL tourne dans un processus séparé, arrêté au délai (30 s) et plafonné en mémoire ; avant, un calcul abandonné continuait en arrière-plan.
- Triplestore local : l'inférence suit les mêmes limites que les requêtes (mémoire, CPU, aucune clé transmise) ; un fichier RDF/XML qui déclare des entités XML est refusé (422), comme à l'import d'ontologie.
- Messages en anglais : les refus « requête trop volumineuse », « jeton CSRF », « origine refusée » et « route non classée » suivent désormais la langue du compte ou de l'interface.
- HermiT : une valeur non numérique de `ONTOFORGE_HERMIT_TIMEOUT`, `ONTOFORGE_HERMIT_MAX_TIMEOUT`, `ONTOFORGE_HERMIT_MAX_MB` ou `ONTOFORGE_HERMIT_SLOTS` prend la valeur par défaut, avec un avertissement au journal (avant : erreur 500 ou module impossible à charger).
- Triplestore local (suite de la relecture sécurité) : un RDF/XML dont l'en-tête est mal formé ou dont l'encodage est inconnu est refusé (422) ; un littéral ou une IRI de plus de 16 Mio donne un 413 lisible au lieu d'une erreur 500.
- Nouvelles variables facultatives : `ONTOFORGE_OWLRL_MEMORY_MB` (2048) et `ONTOFORGE_OWLRL_SLOTS` (2). Sur Cloud Run (`deploy/cloudrun/env.yaml`) : une place OWL RL, fils OWL RL et triplestore local plafonnés à 1024 Mo.
- Développeurs : README (installation avec `constraints.txt`), docstrings et manuel `docs/dev` (chapitres 01 à 05, 09, 10, 16 à 18) mis à jour ; tests de non-régression dans `backend/tests/test_l52_corrections.py`.
- Restent ouverts, avec une correction prévue dans un lot à venir : DF-B12 (un sous-motif `FILTER EXISTS`, `FILTER NOT EXISTS` ou `MINUS` réduit à un typage donne du Cypher invalide ou perd une restriction, sans note de perte) et DF-B13 (les plafonds mémoire bornent chaque processus fils, pas leur somme ; le triplestore local n'a pas de nombre de places).

## L50 : finitions du téléphone et déploiement automatique préparé (17 nov. 2026) {#l50-finitions-telephone-deploiement-automatique-17-nov-2026}

Suite des notes de clôture de L45.

- Q-L49-1 tranchée par Jerem : l'ajout d'une classe, d'une relation, d'un attribut ou d'un datatype propose désormais une version **mineure** (SemVer) ; le retrait reste majeur (D-L49-03).
- Krakie : le fournisseur de démonstration s'affiche « Mock (démonstration) » une seule fois, sans le « · mock » répété.
- Paramètres sur téléphone : les listes de fournisseurs de langage et d'endpoints SPARQL deviennent des cartes, avec un libellé devant chaque valeur (Nom, Type, Modèle…). Les cellules vides sont masquées. Avant, les valeurs s'empilaient sans titre.
- Champs à 16 px dans Shapes et dans la recherche du guide : plus de zoom automatique à la saisie sur iPhone.
- Guide : les légendes des captures « téléphone » ne citent plus de repères numérotés absents des images.
- Déploiement automatique (préparé, rien n'est lancé) : `deploy/cloudrun/cloudbuild-trigger.yaml` et la section 8 du README Cloud Run donnent les commandes PowerShell pour connecter GitHub, créer le déclencheur sur `main` et un compte de service aux droits minimaux. À exécuter par vous.

## L47 : dossier de justification et arbitrage par racine (16 nov. 2026) {#l47-justification-arbitrage-16-nov-2026}

Idées P-01, P-02, P-05 du carnet, « lance le tout » de Jerem (D-L46-01, D-L47-01 à D-L47-03).

- Moins de décisions à prendre : les constats sans vrai choix passent en automatique, avec leur motif. Sont concernés les facettes `D09` (deux cibles), la cardinalité `O09`, la restriction de données `D13` et l'existence `O10` (Neo4j ; sur Curiosity, seuls « au plus n » et fonctionnelle passent : le connecteur échoue sur violation, donc `exactement n`, `au moins n` et `some` sont des renforcements, et de vrais choix). Sur automaint, les constats à arbitrer passent de 48 à 19 (Neo4j) et de 42 à 41 (Curiosity). En comptant une décision par groupe (racine ou règle), il en reste 8 pour Neo4j et 9 pour Curiosity. Une personne arbitre toujours les constats perdus.
- Arbitrer par branche : les constats d'héritage sont regroupés par racine de hiérarchie. « Appliquer la recommandation à toute la branche » les décide d'un coup ; « Imposer » applique une option à une règle de la branche.
- Pourquoi : chaque décision accepte une raison en une ligne, effacée quand l'option change. Le compte et la date sont enregistrés (pas de raison sur téléphone). Les anciens projets se chargent sans changement (décisions sans raison).
- Dossier de justification : bouton dans Exports, HTML autonome (sans script, tout échappé) ou Markdown. Il contient le modèle retenu, perdu et compensé, les décisions (qui, quand, pourquoi) et les recommandations non suivies. Un lecteur peut le télécharger.
- Interface : `PUT /decisions/{cible}` accepte `{decisions, reason, via}` en plus de l'ancien format ; nouvelles routes `POST /decisions/{cible}/branch` et `GET /justification/{cible}`. Voir CONTRACTS §20.

## L49 : bonnes pratiques d'ontologie — fiche, dépréciation, versions, en-tête (17 nov. 2026) {#l49-bonnes-pratiques-17-nov-2026}

- Fiche complète : chaque classe et propriété a un score de complétude (libellés fr et en, définition, auteur, source, statut de revue, justification des caractéristiques), visible dans l'inspecteur du graphe, la vue liste et l'écran Conformité. Neuf nouveaux constats de bonnes pratiques, BP08 à BP16, aucun bloquant.
- Déprécier au lieu de supprimer : le bouton « Déprécier » (remplaçant facultatif) barre l'entité dans le graphe et les listes. Elle n'est plus générée par défaut et le rapport de transposition la liste. Le constat A03 devient à arbitrer (« Garder avec drapeau » la génère marquée).
- Versions de l'ontologie : l'écran Conformité compare l'ontologie à la dernière version enregistrée, propose un numéro SemVer (majeure, mineure, correctif) et rédige la note de version. L'enregistrement pose `owl:versionInfo`, `owl:versionIRI` et `owl:priorVersion`.
- En-tête éditable : titre, objectif, version, dates, auteurs, contributeurs, vocabulaires réutilisés, mots-clés, sources et licence, repris à l'export Turtle.
- Détail : D-L49-01, D-L49-02, `docs/CONTRACTS.md` §19, `journal/L49/rapport.md`. Aucune dépendance ajoutée.

## L48 : import déterministe de schémas SQL, CSV et JSON Schema (17 nov. 2026) {#l48-import-schema-17-nov-2026}

- Import sans IA : un DDL PostgreSQL, MySQL ou SQL Server, des CSV ou un JSON Schema deviennent une ontologie OWL 2 DL et ses formes SHACL, depuis l'écran Projets (zone de dépôt) ou le tableau de bord d'un projet.
- Aperçu obligatoire : classes, propriétés, décisions à arbitrer (associations, sous-classes, références CSV), avis et éléments ignorés s'affichent avant l'application ; chaque classe peut être exclue. L'import est annulable et refusé si l'aperçu est périmé.
- Réservé aux comptes qui peuvent écrire ; limites de taille, de profondeur et de durée ; aucune référence externe n'est téléchargée.

## L46 : mise à jour des composants serveur (17 nov. 2026) {#l46-composants-serveur-17-nov-2026}

- Mise à jour des composants du serveur web (FastAPI, Starlette, analyse des envois de fichiers) vers des versions corrigées, et contrôle automatique des dépendances à chaque intégration continue. Aucun changement de comportement pour l'utilisateur.

## L45 : téléphone, choix du modèle de Krakie, panneaux repliables (16 nov. 2026) {#l45-telephone-modele-panneaux-16-nov-2026}

Retour de Jerem du 16/11 sur la version mobile.

- **Choix du modèle de langage dans Krakie.** Un sélecteur au-dessus de la zone de saisie liste les fournisseurs configurés dans Paramètres (Claude, Gemini, Mock…), avec le même mécanisme que le panneau d'ordinateur. Un seul fournisseur : son nom est affiché sans liste. Aucune clé ni adresse n'est exposée ; un lecteur du projet a le même choix que sur ordinateur.
- **Panneaux repliables.** Sous 700 px, les blocs de l'accueil, des versions et des requêtes sauvegardées sont repliés par défaut (sauf le panneau principal), avec le titre et une courte description (« Périmètres — définir les périmètres de votre ontologie ») ; ouverts, seul le titre reste. État mémorisé par écran, clavier et lecteur d'écran pris en charge.
- **Raccourcis retirés.** La carte « Raccourcis » de l'accueil et l'indication « Ctrl+K » du bouton Krakie disparaissent sous 700 px ; la barre d'onglets suffit. Rien ne change sur ordinateur et sur tablette.
- Les suggestions de Krakie ont des cibles de 44 px.

## L44 : l'application sur téléphone (16 nov. 2026) {#l44-application-telephone-16-nov-2026}

Maquette et réponses de Jerem du 16/11 (D-L44-01).

- **Cinq onglets en bas.** Accueil, Ontologie, Requêtes, Arbitrer (avec le nombre de points à décider) et Plus (la carte métier en tête). Plus de tiroir latéral : un en-tête court (retour, projet, partage). La mise en page téléphone s'applique à 700 px de large ou moins ; l'iPad en portrait garde la mise en page large avec des cibles plus grandes.
- **Fiches du bas.** Toucher une classe ou une propriété ouvre une feuille qu'on tire pour l'agrandir ou la fermer (clavier et lecteur d'écran compris).
- **Graphe et carte au doigt.** Pincer, glisser, toucher pour la fiche, appui long pour les actions, « Tout voir », recherche qui centre le nœud ; les nœuds ne bougent plus par accident.
- **Corriger depuis le téléphone.** Ajouter une sous-classe ou une propriété, renommer ou décrire, depuis la fiche. L'édition lourde reste sur ordinateur (marquée « Sur ordinateur », avec « M'envoyer le lien »). Un lecteur du projet ne modifie rien ; verrou optimiste et journal d'activité inchangés.
- **Arbitrer, interroger, demander à Krakie.** Une carte par point à arbitrer (un toucher pour valider la recommandation), résultats de requêtes en cartes, bouton Krakie fixe et panneau plein écran. La visite guidée n'est pas proposée sur téléphone.
- **Confort.** Cibles de 44 px, champs à 16 px, clair et sombre, français et anglais, aucun défilement horizontal, animations réduites sur demande.
- Détail : D-L44-01, `lots/L44.md`, `journal/L44/rapport.md`. Pas de montée de version (D-L21-02).

## L43b : correctif du transfert de propriété (15 nov. 2026) {#l43b-transfert-15-nov-2026}

- La confirmation de transfert affiche le nom du compte choisi au lieu de « {login} ».

## L43 : changement de mot de passe pour tous les comptes (15 nov. 2026) {#l43-mot-de-passe-tous-comptes-15-nov-2026}

Demande de Jerem du 15/11 (D-L43-01, remplace le point 2 de D-L42-02).

- **Changer son mot de passe, pour tous.** Menu du compte › « Changer mon mot de passe » : ancien mot de passe, nouveau (10 caractères au moins), confirmation, afficher/masquer, message de succès. Les autres sessions du compte sont fermées, la session courante reste ouverte. Aide de Krakie et guide (« Changer mon mot de passe »).
- **Comptes de la configuration.** Le nouveau mot de passe est enregistré (argon2, `accounts.json`, 600) et masque celui de `ONTOFORGE_AUTH_USERS`, qui ne fonctionne plus. Un administrateur peut réinitialiser ce mot de passe (provisoire) ou « revenir au mot de passe de la configuration ». Le panneau Administration affiche « Mot de passe redéfini dans l'interface ». Le masque reste prioritaire si vous modifiez ensuite le hachage dans `.env` : un avertissement l'indique.
- **Corrections de la relecture L42.** L42-01 : le hachage ne bloque plus l'annuaire, limite de 5 changements par minute et par compte. L42-03 : le journal d'administration est archivé (`admin-audit.1.jsonl`…, réglable) et une action dont la trace échoue est refusée. L42-05 : le mot de passe saisi à la création est masqué (avec bouton afficher).
- Détail : `docs/CONTRACTS.md` §17, D-L43-01. Pas de montée de version (D-L21-02).

## L42 : comptes, langue par compte, administrateur sur tous les projets (15 nov. 2026) {#l42-comptes-langue-administration-15-nov-2026}

Réponses de Jerem à la question Q-L40-1 (D-L42-01).

- **Langue par compte.** Chaque compte choisit sa langue (français ou anglais) dans le menu du compte ; elle est enregistrée côté serveur et s'applique à l'interface, aux réponses de Krakie et aux textes générés à l'affichage, pour ce compte seulement. Le réglage global devient la langue par défaut des nouveaux comptes. Sans authentification : comportement inchangé.
- **Pas de génération par le lecteur.** Générer (écran Exports, tableau de bord, archive zip) écrit l'historique du projet : c'est maintenant une écriture, réservée aux éditeurs et au propriétaire (verrou, version `If-Match` sur un projet partagé, jeton CSRF, ligne dans le journal d'activité). Le lecteur voit un bouton grisé « lecture seule », consulte l'historique et exporte l'ontologie et les shapes.
- **Administration des comptes.** Nouveau panneau « Administration › Comptes » réservé aux administrateurs : liste (rôle, source, actif, dernière connexion), création (mot de passe provisoire généré et affiché une fois, ou saisi), réinitialisation, désactivation, suppression avec transfert des projets, promotion, journal d'administration. Le mot de passe provisoire se change à la première connexion ; tout compte créé dans l'interface peut changer le sien. Les comptes de `ONTOFORGE_AUTH_USERS` restent gérés par la configuration. Il reste toujours un administrateur actif ; un compte désactivé ou supprimé perd ses sessions tout de suite.
- **L'administrateur voit tous les projets.** Colonne propriétaire, filtre « Mes projets / Partagés avec moi / Tous », droits du propriétaire sur chaque projet ; ses actions sur le projet d'un autre sont tracées « en tant qu'administrateur ». Les autres comptes : inchangé.
- Détail : `docs/CONTRACTS.md` §17, D-L42-01. Pas de montée de version (D-L21-02).

## L41 : corrections de la relecture de sécurité (15 nov. 2026) {#l41-corrections-relecture-securite-15-nov-2026}

- **Appels sortants contrôlés dès qu'il y a des comptes.** Avec `ONTOFORGE_AUTH=password`, le serveur refuse d'appeler une adresse interne (réseau privé, boucle locale, métadonnées de cloud), comme en mode public. Sans authentification (usage local), rien ne change. Pour un endpoint ou un fournisseur interne (Fuseki, Ollama), nommez-le dans `ONTOFORGE_EGRESS_ALLOW_INTERNAL`. Choix par défaut D-L41-01, que vous pouvez changer.
- **Adresses cachées aux comptes non administrateurs.** L'assistant des Paramètres et les messages d'erreur de requête ne donnent plus l'hôte ni le port d'un endpoint ou d'un fournisseur enregistré ; ils n'affichent plus le début de la réponse d'un hôte refusé.
- **Une lecture n'écrit plus dans le projet.** L'historique des générations est dans un fichier annexe ; la carte métier initiale n'est plus enregistrée par une simple lecture. Un éditeur ne perd plus ses modifications pendant qu'une génération tourne.
- **Partage neutre.** « Compte inconnu » et « déjà propriétaire » donnent la même réponse.
- **Fichier de partage illisible.** Le projet est verrouillé en lecture seule (administrateur seul), avec un message et une ligne au journal, au lieu d'être réattribué en silence.
- **Validation SHACL.** Au plus 2 validations simultanées (`ONTOFORGE_SHACL_SLOTS`), sinon `503` avec `Retry-After` ; le processus fils pose lui-même ses plafonds et ne reçoit aucune clé.
- **Divers.** Plafond « lourd » élargi (conformité, graphe, opérations, exports, fichiers) ; fichier de clé maître resserré à 600 ; identifiants retirés aussi quand le port ou le schéma change à une redirection ; nginx garde le port dans l'en-tête `Host` (l'écriture depuis le navigateur sur le port 8088 fonctionne avec l'authentification).

## L39-secu : corrections de sécurité (15 nov. 2026) {#l39-secu-15-nov-2026}

- **Instance locale fermée par défaut.** `docker compose` ne publie plus l'interface que sur `127.0.0.1` (adresse réglable avec `ONTOFORGE_BIND`, port avec `ONTOFORGE_PORT`) ; le CORS est fermé (liste explicite dans `ONTOFORGE_CORS_ORIGINS`) ; nginx envoie une CSP et les en-têtes de sécurité usuels. Une instance ouverte au réseau sans authentification est signalée dans les journaux au démarrage. Le guide explique comment l'ouvrir volontairement.
- **Imports durcis.** Un RDF/XML qui déclare un `DOCTYPE` ou des entités est refusé ; un JSON-LD dont le contexte est une adresse distante est refusé ; les très longues listes RDF sont plafonnées (au-delà de 1 500 triplets non reconnus, pas de renumérotation des nœuds anonymes ; au-delà de 10 000, refus) ; la validation SHACL s'exécute dans un processus à part, avec délai et mémoire bornés et un message clair.
- **Clés liées à leur adresse.** Changer l'adresse d'un fournisseur LLM ou d'un endpoint SPARQL efface la clé ou le jeton enregistré (à ressaisir) ; les tests de connexion n'envoient jamais un secret enregistré vers une autre adresse.
- **Débit limité.** L'API limite les requêtes par adresse et par session, plus strictement pour l'assistant et les routes coûteuses ; réponse `429` avec `Retry-After`.
- **Conteneurs sans privilèges, clé maître à part, constructions reproductibles.** Backend et front tournent sans root ; la clé maître vit dans un volume séparé (`ontoforge-keys`) ; `npm ci` strict et dépendances Python aux versions exactes de `backend/constraints.txt` (aucune version changée).
- **Assistant et explications.** Les contenus importés (documents, libellés, pièces jointes) sont balisés comme données non fiables dans les invites ; l'explication de l'assistant n'affiche plus que des liens `http(s)` et `mailto`, sans image. Brouillon Cloud Run : liste de sorties exigée, confiance aux en-têtes `Forwarded` limitée, conteneur sans root. Code mort du raisonneur supprimé.

## L40 : projets nominatifs et partage collaboratif (15 nov. 2026) {#l40-partage-collaboratif-15-nov-2026}

- Avec l'authentification, chaque projet a un propriétaire. Vous ne voyez que vos projets et ceux qu'on a partagés avec vous ; un projet inaccessible répond « introuvable ».
- Bouton « Partager » dans l'en-tête : on saisit l'identifiant d'un autre compte et un rôle (éditeur ou lecteur). Le propriétaire change un rôle, retire un accès ou transfère la propriété ; un éditeur ne partage ni ne supprime. Un lecteur consulte et exporte, rien de plus (« lecture seule »).
- Travail à plusieurs sans temps réel : pastilles des comptes présents, bandeau « bob a modifié le projet », conflit expliqué (jamais d'écrasement silencieux) avec « Recharger et réappliquer », journal d'activité sur le tableau de bord.
- Les réglages globaux (fournisseurs LLM, clés, endpoints) sont réservés aux administrateurs (premier compte, ou `ONTOFORGE_AUTH_ADMINS`).
- Sans authentification, rien ne change. Au premier démarrage avec authentification, les projets existants vont au premier administrateur.
- Détail : `docs/CONTRACTS.md` §16, D-L40-01.

## L38 : Krakie dans les Paramètres (15 nov. 2026) {#l38-krakie-parametres-15-nov-2026}

- Krakie est maintenant sur l'écran Paramètres, sans projet ouvert : même aquarium, même panneau, un contexte propre (l'onglet affiché) et des suggestions par onglet. Elle explique, diagnostique et recommande ; elle ne modifie aucun réglage, c'est vous qui enregistrez.
- Sans LLM (cas du premier lancement : fournisseur de démonstration), elle répond quand même, onglet par onglet : pas à pas pour brancher Anthropic, un serveur compatible OpenAI ou Ollama, ajouter un endpoint SPARQL, choisir les versions, régler les langues et les valeurs par défaut, avec un diagnostic de l'état actuel. Avec un vrai fournisseur, c'est le modèle qui répond ; s'il échoue, la réponse intégrée prend le relais.
- Trois cartes d'actions : « Aller à cette section » (ouvre l'onglet, défile, met le bloc en évidence), « Tester la connexion » (le test existant du fournisseur ou de l'endpoint) et « Ouvrir l'aide » (la section du guide de l'onglet).
- Confidentialité : Krakie ne reçoit jamais de clé d'API, de mot de passe ni de jeton (seulement « une clé est enregistrée : oui ou non »), ne peut pas en renvoyer, et masque ceux que l'on collerait dans la conversation. Les adresses sont réduites à l'hôte et au port (ni identifiants, ni chemin, ni paramètres) ; l'IRI de base garde son chemin, segments opaques masqués.
- Le bouton « ? » est aussi sur l'écran Paramètres et ouvre le guide à la section de l'onglet affiché ; le guide s'ouvre sans projet (`#/aide/…`). Le guide décrit maintenant chaque onglet dans sa propre section.

## L37c : Krakie se pose sur la barre d'état de l'écran Fichiers (15 nov. 2026) {#l37c-fichiers-15-nov-2026}

- Sur l'écran Fichiers, le récif se pose au-dessus de la barre d'état au lieu de la recouvrir ; la liste des problèmes garde une marge à droite pour ne pas passer sous Krakie.
- Toute barre collée en bas d'un écran peut le signaler (`data-ag-floor`) : le récif se pose dessus.

## L37b : le récif de Krakie sort du bord de l'écran (15 nov. 2026) {#l37b-recif-krakie-15-nov-2026}

- Le halo d'eau de L37 disparaît : plus de tache colorée par-dessus les cartes. Le récif pousse depuis le bord bas de la fenêtre, en bas à droite, aux couleurs de l'application (teal du thème, corail et étoile adoucis), en clair comme en sombre. Krakie nage juste au-dessus, dans un espace plus grand, avec de rares micro-bulles. Seuls Krakie et le récif réagissent au clic ; le reste de la zone laisse passer la souris. Le focus clavier est un anneau discret autour de Krakie, et la pastille de propositions reste. La mini-carte de l'éditeur est remontée d'autant.

## L37 : Krakie dans son petit aquarium (15 nov. 2026) {#l37-krakie-aquarium-15-nov-2026}

- Le bouton flottant de Krakie n'est plus un disque : c'est un petit aquarium sans cadre (eau légère aux bords fondus, récif en pixel art, quelques microbulles) dans lequel Krakie nage lentement, avec des arrêts. Au survol elle s'arrête et se tourne vers le curseur ; elle réfléchit, est contente ou inquiète comme avant. Clic, Ctrl+K et libellé inchangés ; version réduite sur mobile ; `prefers-reduced-motion` fige Krakie et les bulles. La mini-carte de l'éditeur est remontée pour lui laisser la place.

## L36c : corrections de la carte métier (15 nov. 2026) {#l36c-corrections-carte-metier-15-nov-2026}

- Une zone vide n'est plus perdue : elle est conservée par le serveur, avec sa place sur la carte, et survit à un rechargement.
- Libellés plus justes : « relation déclarée dans les deux sens » (inverse ou symétrique, la symétrique étant dessinée à part) et « un seul sens retenu pour ce scénario » ; un `owl:disjointUnionOf` ne rend plus une classe « abstraite » ; le lien de hiérarchie porte « est un » traduit ; un bandeau signale les propriétés non dessinées (domaine ou image manquant) et les relations portées par une union de classes.
- Volumes : un individu d'une sous-classe compte pour la classe mère, sans double compte.
- Rôles par défaut génériques (principal, composant, pivot, liste de valeurs, contexte, référentiel, document, paramétrage) avec de nouvelles teintes ; les anciens rôles enregistrés sont relus avec leur équivalent. L'inspecteur indique si le rôle est déduit ou choisi.
- Mobile : la carte s'ouvre sur un zoom lisible (45 % au moins), « Tout voir » donne la vue d'ensemble.
- API : routes `/business-map` ajoutées à la documentation (API, architecture, limites, glossaire).

## L36b : carte métier (15 nov. 2026) {#l36b-carte-metier-15-nov-2026}

- Nouvel écran « Carte métier » (étape Concevoir, raccourci depuis le Modèle cible) : le schéma de l'ontologie ou du modèle cible en zones métier teintées, types colorés par rôle avec leur volume, relations courbes fléchées, cadres, légende et notes de scénario. Zoom, survol, épinglage par glisser, zones et scénarios modifiables, propositions de zones (cinq stratégies) et de cadres, réorganisation, annulation, export SVG et PNG ×2 ou ×4. Visite guidée à 21 étapes ; Krakie connaît l'écran.

## L35 : bandeau latéral repliable en icônes (11 nov. 2026) {#l35-bandeau-lateral-repliable-en-icones-11-nov-2026}

- Le menu de gauche se replie en une bande d'environ 56 px (icônes seules, logo réduit à la tête de Krakie, étapes en pastilles 1 à 4, infobulles au survol et au clavier, nombre de constats à arbitrer en pastille sur l'icône). Bouton en bas du bandeau ou Ctrl+B ; choix mémorisé dans le navigateur.
- Repli automatique sur les écrans de plein canevas (éditeur graphique, vue liste, fichiers, documentation), sauf si le bandeau a été gardé ouvert. Paramètres, onglet Affichage : Automatique, Ouvert ou Replié. Le canevas de l'éditeur est recadré à la fin de la transition ; `prefers-reduced-motion` supprime l'animation. Mobile inchangé.

## L30 : Krakie vivante dans le jeu caché (8 nov. 2026) {#l30-krakie-vivante-dans-le-jeu-cache-8-nov-2026}

- Correctif : Krakie ne se déforme plus en se déplaçant (plus de cisaillement du sprite : corps intact, seuls les tentacules traînent d'un pixel).
- Dans « Krakie's Triple Catch », Krakie nage (6 images, tentacules en onde, léger rebond) et s'incline dans le sens du déplacement.
- Expressions brèves : clin d'œil à chaque élément attrapé, grand sourire et étincelles pour un triplet complet, surprise pour un bonus, grimace avec léger tremblement pour un constat perdu ou une IRI cassée, inquiète en continu à une seule vie. Halo de verre pendant le bouclier SHACL, effet violet pendant l'inférence. Fin de partie : trophée si record ou 400 points, inquiète sinon.
- Un mot n'est plus à la fois cible et distracteur d'une autre catégorie ; le graphe de fond reste sous le bandeau de score. Avec `prefers-reduced-motion` : expressions fixes, ni tremblement, ni rebond, ni inclinaison.
- Correctif : dans le jeu caché, Krakie n'apparaît plus comme un carré teal quand une image de pose ne se charge pas (manifeste en cache périmé, fichier absent) : toutes les poses sont préchargées avant de jouer, sinon une silhouette pixel art la remplace ; la zone de jeu reste centrée de 390 à 2560 px ; « doneBy » s'affiche « DONE BY ».

## L29 : Krakie forgeronne (8 nov. 2026) {#l29-krakie-forgeronne-8-nov-2026}

- Krakie forge (deux marteaux sur une enclume) pendant les exports, l'analyse, la génération de shapes et le brouillon depuis un document, à la place de Krakie au volant, puis brandit un trophée en forme de graphe pendant environ 2 s à la fin d'un traitement réussi. Images fixes avec `prefers-reduced-motion`.
- Nouvelles poses `forge` (8 images) et `trophee` (4 images) ; la pose « bolide » reste dans les sources de `design/krakie/` mais n'est plus affichée.

## L31 : versions des normes et des cibles (8 nov. 2026) {#l31-versions-des-normes-et-des-cibles-8-nov-2026}

- Référence `standards.json` embarquée (W3C, Neo4j, Cypher, Curiosity.Library, bibliothèques internes) ; `GET /api/standards`.
- Versions par projet avec défaut global dans les Paramètres ; contrôle local `versions/check` ; écran Versions.
- Neo4j : préfixe `CYPHER 25` / `CYPHER 5` requête par requête, contraintes selon la version ; Curiosity : version de Curiosity.Library dans les en-têtes et le README ; le rapport de transposition liste les versions ; fonctions SHACL 1.2 désactivées.
- Krakie : « quelles versions ? », « mets à jour les versions », bulle d'écart une fois par session.
- SHACL : la seule version publiée est la 1.0 (Recommandation du 20 juillet 2017) ; « SHACL 1.1 » n'existe pas officiellement et n'est lu que comme synonyme de 1.0. Neo4j 4.4 : seul `schema.cypher` a une variante (syntaxe ASSERT, À VÉRIFIER).
- Correctif Krakie : « help » seul reçoit désormais une réponse en anglais.

## 0.1.0 : Itération 1 (livraison prévue le mardi 3 novembre 2026, ~19 h, Paris, D-022) {#iteration-1-livraison-prevue-le-mardi-3-novembre-2026-19-h-paris-d-022}

> Statut au premier passage de L12 : la recette chez Jerem (`docker compose up --build`, lot L7) n'a pas encore eu lieu et aucun lot n'a de fichier `cloture.md`. Cette version reflète l'état du dépôt le 3 novembre 2026 au soir.

### Nouveautés {#nouveautes}

- Concevoir : projets (vides, depuis les exemples `automaint` et `trap`, ou par dépôt de fichier) ; éditeur d'ontologie façon Protégé ; Saisie rapide (DSL, une ligne = un axiome) ; import Turtle, RDF/XML, JSON-LD, N-Triples, N3, TriG ; export Turtle, RDF/XML, JSON-LD, N-Triples, N3.
- Vérifier : conformité OWL 2 DL / EL / QL / RL avec références de spécification (W01 à W07) et bonnes pratiques (BP01 à BP07).
- SHACL : import, génération depuis l'ontologie, validation d'un fichier de données (sans inférence par défaut).
- Transposer : moteur de 66 règles (+ S01, S02, G02) avec constats *auto / à arbitrer / perdus*, options par cible, recommandation par cible, décisions mémorisées et rejouées, décisions groupées par règle, « Accepter toutes les recommandations ».
- Générer : Curiosity (`Schema.cs`, `Edges.cs`, `RegisterSchema.cs`, `Connector.cs`), Neo4j (`schema.cypher`, `ingest.cypher`, `validation.cypher`, `model.mmd`), `schema.graphql`, rapport de transposition, zip.
- Requêtes : traduction SPARQL → Cypher / Curiosity / GraphQL avec notes de perte ; questions de compétence.
- Assistant IA : brouillon d'ontologie depuis texte, CSV ou SQL, acceptation élément par élément ; shapes proposées ; explication d'un constat ; fournisseurs `anthropic`, `openai_compat`, `ollama`, `mock`.
- Docker : `docker compose up --build` (backend FastAPI + frontend nginx), projets persistés dans le volume `ontoforge-data`.

### Par lot {#par-lot}

| Lot | Contenu | Revues (verdicts) |
|---|---|---|
| L0 | Cadrage : catalogue étendu à 66 règles (36 + 30 ajoutées), sévérités K02 et C05 corrigées en `review`, oracle `samples/trap/expected-findings.yaml`, vocabulaire d'options normatif (D-031) | w3c : KO puis corrections |
| L1 | Socle : `core/*` (contrats pydantic), API REST (27 routes d'itération 1), stockage projets, imports/exports RDF, DSL, Dockerfile / compose | w3c it1 : OK |
| L2 | Conformité (profils DL/EL/QL/RL, W01 à W07, BP01 à BP07, raisonneur optionnel), SHACL (import/export/génération/validation/traduction vers contraintes PG) ; `validate` sans inférence par défaut (D-034, D-L2-01) | w3c it1 : KO → it2 : OK |
| L3 | Moteur de mapping : 66 règles implémentées dès l'itération 1 (aucun `X00`), oracle 6/6 `must_not`, 66 constats attendus, rapport de transposition, groupement par règle, décisions groupées | w3c it1 : KO → it2 : OK |
| L4 | Générateurs Curiosity, Neo4j, GraphQL ; traducteur SPARQL ; questions de compétence ; cartes de types xsd par cible | curiosity/neo4j croisées it1 : KO → it2 : OK ; w3c it1 : KO, it2 : KO |
| L5 | Interface React : 7 écrans + panneau assistant, thème clair/sombre, captures `journal/L5/screens/` | — |
| L6 | Assistant IA : service, analyseurs CSV/SQL, conversion JSON → `OntoModel`, 4 fournisseurs | — |
| L7 | Plan de recette (`journal/L7/plan-recette.md`) | recette chez Jerem à venir |
| L13 (reliquats, itération 2 anticipée) | `Decimal` (Curiosity sans perte), noms de reverse (`mapping/reverse_names.py`), I01/C08 (nœuds de référence), diagramme lisible, script `tools/dotnet/check-curiosity.ps1` | w3c it1 : KO (collisions de noms de reverse) |

### L16 et L17 (4 novembre 2026) {#l16-et-l17-4-novembre-2026}

- L16 : Krakie globale (bouton flottant, Ctrl+K, contexte de l'écran, cartes Appliquer / Annuler, intentions sans LLM).
- L17 : Vue liste refaite, écran Shapes refait (édition en ligne, diff de génération, validation), Requêtes : endpoint temporaire, valeurs possibles sans endpoint, nouveau logo. API : `dry_run` sur `/shacl/generate`, `GET /query/options`, `POST /query/endpoint-test`. Voir `journal/L16/cloture.md` et `journal/L17/cloture.md`.

### Corrections notables issues des revues {#corrections-notables-issues-des-revues}

- Catalogue : `owl:hasKey` n'est jamais `auto` (K02, SS §9.5) ; `owl:equivalentClass` nommée = `review` (C05) ; deux `rdfs:domain` / `rdfs:range` = intersection (D12/O21), jamais union ; relation à ≥ 3 rôles = R02, jamais R01.
- Moteur : cardinalités `some` / `min n` jamais lues comme « exactement 1 » ; héritage aplati sans fausse obligation ; propriétés non simples sans cardinalité ; chaînes de propriétés conservées dans l'ordre ; domaine/portée complexes → G01 explicite.
- Générateurs : hexBinary / base64Binary et `rdf:langString` classés hors carte OWL 2 (perte) ; clé de repli = propriété IRI, jamais de motif de correspondance vide ; Neo4j : contraintes Enterprise séparées.
- Traducteur : classe ou propriété absente du modèle = motif vide + perte (jamais un motif non typé) ; types multiples sur un même discriminant = perte.
- Conformité : W07 ignore les vocabulaires réutilisés (dcterms, skos…) ; `DisjointUnion` classé hors EL/QL/RL (confirmé).

### Décisions structurantes {#decisions-structurantes}

D-002 (FastAPI + React), D-003 (Docker uniquement), D-004 (SHACL dès la v0.1), D-005 (Curiosity prioritaire), D-006 (assistant soumis à revue humaine), D-028 (contrats `core/*` normatifs), D-031 (66 règles), D-034 (validation sans inférence), D-035 (format des identifiants de constat), D-038 (pas de fichiers golden), D-L13-01 (`Decimal`). Liste complète : `journal/decisions.md`.

### Limites connues à la livraison {#limites-connues-a-la-livraison}

C# Curiosity non compilé, Cypher non exécuté, API externes `À VÉRIFIER`, aucune authentification. Détail dans [`limites.md`](limites.md).

## 0.2.0 : Itération 2 (livraison prévue le vendredi 6 novembre 2026) {#iteration-2-livraison-prevue-le-vendredi-6-novembre-2026}

> Statut au 4 novembre 2026 : lots L8, L9, L10, L11, L13, L14 (données de démo, historique des générations) et L15 livrés côté code ; la recette (L14) et la validation de Jerem restent à faire. Tests backend : 528 verts d'après la revue L15 (non rejoués par le documentaliste). `npm run build` vert d'après les rapports.

### Nouveautés {#nouveautes-2}

- Parcours et tableau de bord : l'interface suit Concevoir → Vérifier → Transposer → Générer ; un tableau de bord par projet (prochaine action de Krakie, étapes, constats par cible, générations, périmètres) ; design system « Abysse » (clair / sombre), IBM Plex ; interface fr / en.
- Éditeur graphique interactif : canvas + inspecteur rabattable + arbre + saisie rapide ; gestes (double-clic = classe, glisser = sous-classe / propriété / disjonction, F2, Suppr) ; annuler / rétablir (200 niveaux) ; validation OWL 2 de chaque geste (tout ou rien) ; icônes par classe ; zoom sémantique.
- Périmètres : sous-ensembles de l'ontologie à transposer (plusieurs par projet), `?perimeter=` sur analyse et génération, constats P00 à P03.
- Paramètres : fournisseurs LLM multiples (type, URL, modèle, clé chiffrée côté serveur, test de connexion, défaut), langues, défauts (IRI de base, préfixes, cible, nommage), endpoints SPARQL multiples (un actif).
- Assistant plein écran : conversation par projet, choix du fournisseur, dépôt de fichiers (CSV, SQL, texte, Markdown, 2 Mo) avec aperçu, actions rapides, proposition acceptée ou rejetée élément par élément, affichée aussi dans l'éditeur.
- Requêtage interactif : phrase guidée pilotée par l'ontologie et les shapes, autocomplétion de valeurs depuis l'endpoint, filtres, colonnes, exécution lecture seule, résultats en tableau et graphe, SPARQL / Cypher / Curiosity / GraphQL côte à côte, requêtes sauvegardées, question en langage naturel (`POST /query/nl`, repli déterministe).
- Krakie, mascotte pixel art animée (8 poses).
- Historique des générations côté serveur (`GET /generations`) ; données de démo `samples/automaint/automaint-demo-data.ttl` et `tools/demo/generate_demo_data.py`.
- Documentation : ce guide mis à jour (utilisateur, architecture, API, limites, glossaire).

### Par lot {#par-lot-2}

| Lot | Contenu | Revues |
|---|---|---|
| L8 | `settings/` (Fernet + HKDF, `ONTOFORGE_SECRET_KEY`, rotation), `api/settings.py`, multi-fournisseurs, `/assistant/chat` et `/upload`, écran Paramètres (CONTRACTS §4, D-L8-01) | — |
| L9 | `editing/` (opérations, historique, périmètres, graphe, icônes), `api/editing.py`, éditeur graphique (CONTRACTS §5, D-L9-01, D-L9-02) | — |
| L10 | Assistant plein écran, store `lib/proposal.ts` | — |
| L11 | Shell, kit, i18n, tokens « Abysse », Krakie, tableau de bord | — |
| L13 | Reliquats it. 1 : Decimal, noms de reverse (+ correctif de collision après revue W3C), I01 / C08, diagramme du modèle, `tools/dotnet/check-curiosity.ps1` | w3c it1 KO → corrigé (475 tests verts) |
| L14 | Historique des générations (§7), données de démo (524 tests verts) | — |
| L15 | Requêtage guidé, endpoints multiples, `/query/nl` (CONTRACTS §6) ; correctif du moteur (D-L15-01) | curiosity : approuvé sous réserve (1 bloquant corrigé) |

### Corrections notables {#corrections-notables}

- Reverse : un nom de retour dérivé ne peut plus reprendre une propriété OWL existante (repli `<Arête>Of<Source>`).
- Héritage sous classe abstraite (D-L15-01) : propriétés recopiées dans chaque feuille concrète ; avant, `DisplayName` disparaissait du schéma C# de Technician / Garage / Customer / Brand. Relancez l'analyse des projets existants.
- Decimal : Curiosity sans perte ; Neo4j `Float` avec perte signalée.
- I01 / C08 : plus de constat I01 pour les membres d'`owl:oneOf`.
- Requêtes : filtre discriminant conservé par le traducteur ; garde-fous de lecture seule.

### Décisions structurantes {#decisions-structurantes-2}

D-L2-01, D-L4-02, D-L8-01 (paramètres chiffrés), D-L9-01 (éditeur : `/ops` tout ou rien), D-L9-02 (`NodeType.icon`, sévérité `info` : acceptés, non encore implémentés), D-L13-01 (`Decimal`), D-L15-01 (recopie dans les feuilles). Plan : `docs/PLAN-IT2.md` (arbitrages des 3 et 4 novembre : Krakie, un endpoint actif, requêtage façon Sparnatural avec notre constructeur, langage naturel).

### Limites connues {#limites-connues}

C# Curiosity et Query API non vérifiés, Cypher non exécuté, API externes `À VÉRIFIER`, aucune authentification, pas de filtrage SSRF, fournisseurs LLM réels non éprouvés, pas de test automatisé du front. Détail : [`limites.md`](limites.md).

## 0.3.0 (en cours) {#en-cours}

Lots L19 à L26, un par ligne. Les détails sont dans `journal/L<n>/rapport.md`.

- L19 : triplestore local embarqué par projet (pyoxigraph 0.5.13), requêtes, inférence RDFS / OWL RL, validation SHACL. Graphe par défaut = union dédupliquée (D-L19-01). Revues w3c et requêtage OK à l'itération 2, documentation vérifiée.
- L20 : easter egg avec Krakie, un petit jeu caché dans l'application (un indice se trouve dans Paramètres) ; revue scout it1 OK.
- L21 : veille normes et bibliothèques (`docs/veille/`), Dependabot en signalement seulement (D-L21-01 à D-L21-03 : pas de veille planifiée, pas de montée de version, validation Neo4j et Curiosity manuelle). Revues w3c, neo4j et curiosity OK.
- L22 : éditeur de fichiers intégré (écran « Fichiers », CodeMirror 6, validation, aperçu des différences, API `/files`) ; revues w3c et scout OK à l'itération 2.
- L23 : humanisation de la documentation et des skills, étape 1 (skill `humanizer`).
- L24 : publication, intégration continue (pytest, build front, recettes en manuel) et Dependabot encadré.
- L25 : amorcer une ontologie depuis un document (.txt, .md, .pdf) avec extrait source, badge « À confirmer » et contrôles W3C ; revues w3c et scout it1.
- L32 : raisonner avec HermiT. Bouton « Raisonner avec HermiT » dans Conformité (cohérence, classes insatisfiables cliquables et mises en rouge dans l'éditeur, inférences ajoutables au modèle par `/ops`, individus reclassés ; pendant le calcul, Krakie forgeronne et « HermiT raisonne… (jusqu'à 30 s) », puis trophée si cohérente ou Krakie inquiète sinon), `POST /api/projects/{id}/reason`, intention Krakie « raisonne / vérifie la cohérence / run the reasoner », image Cloud Run avec Java par défaut (`WITH_REASONER=1`). Revues : voir `journal/L32/rapport.md`.
- L26 : lire le graphe de l'ontologie. Légende flottante qui ne montre que les encodages présents, mode « Notation VOWL » (VOWL 2 : classes en cercles, classes externes, équivalentes, anonymes, types de données, caractéristiques des propriétés), menu « Afficher » avec curseur de densité et compteur, export SVG et PNG du graphe tel qu'affiché, étape « legend » de la visite guidée (19 étapes). `GET /graph` reste rétrocompatible et gagne (`external`, `equivalent`, `include=external,anonymous,thing`). Revues w3c, scout, doc, humaniseur : voir `journal/L26/rapport.md`.
- L28 : documentation intégrée (entrée Documentation du bandeau, sommaire, recherche, liens entre fichiers, hors ligne), bouton « ? » par écran, action Krakie `help`, étape de visite (20 étapes). Voir « Documentation intégrée et aide » dans `utilisateur.md`.
- L33 : documentation en anglais. Les pages utilisateur, limites, contribuer, API et journal des versions existent en `.en.md` et s'affichent quand l'interface est en anglais ; le bandeau « French only » ne reste que sur les fichiers non traduits (architecture, règles, glossaire). Chaque titre de ces fichiers porte un identifiant explicite `{#id}`, identique en français et en anglais, pour que le bouton « ? » et Krakie ouvrent la bonne section dans les deux langues. Le test `test_help_map.py` vérifie les ancres dans les deux versions.
- L34 : captures d'écran dans la documentation. Une soixantaine d'images par langue (fr et en, mêmes données automaint) illustrent le guide, les limites et la contribution ; cliquer sur une image l'ouvre dans une visionneuse (Échap pour fermer). Elles sont générées par `node tools/docs/captures.mjs` et chargées à la demande, hors du code de l'application.
- L34d : exports bilingues et cycle de sous-classes. Les fichiers générés (commentaires et en-têtes de `Connector.cs`, `Schema.cs`, `Edges.cs`, `RegisterSchema.cs`, `schema.cypher`, `ingest.cypher`, `validation.cypher`, `schema.graphql`, README et rapport de transposition) suivent la langue de l'interface, ou le paramètre `?lang=fr|en` de l'export ; le code et les libellés de l'ontologie ne sont jamais traduits. Le document de démo de l'import et les questions du repli sans LLM suivent aussi la langue de l'interface (nouveau PDF `automaint-requirements.pdf`, généré par `make_cahier_des_charges.py --lang en`). Correctif : la saisie rapide et `/ops` refusent une sous-classe qui fermerait un cycle (message en fr et en, avec le chemin et la ligne en erreur), et `/analyze` ne répond plus 500 sur un cycle déjà présent : il le signale par un constat d'information BP03.
