# Guide utilisateur d'OntoForge {#guide-utilisateur-ontoforge-iteration-2}

OntoForge permet de concevoir une ontologie OWL 2 / SHACL, de vérifier sa conformité W3C, puis de la transposer en modèle property graph prêt à l'emploi pour Curiosity (cible prioritaire) ou Neo4j. Ce qui passe tout seul est transposé automatiquement. Ce qui se perd ou risque de se perdre est mis en avant, recommandé, puis arbitré par vous.

**Format ouvert Neo4j : export OGS.** Pour la cible Neo4j, OntoForge exporte aussi le schéma au format [Neo4j Ontology Graph Specification](https://neo4j.com/docs/ontology-graph-spec/) 3.0.0 (YAML ou JSON, licence Apache 2.0, consultée le 19/12/2026) : voir [Export OGS](#export-ogs). Export seulement, aucune affiliation à Neo4j.

L'interface suit le parcours Concevoir → Vérifier → Transposer → Générer. Elle comporte un tableau de bord par projet, un éditeur graphique et une vue liste, un éditeur de fichiers, la conformité OWL avec le raisonneur HermiT, un assistant plein écran capable d'amorcer une ontologie depuis un document, un requêtage guidé, un écran Paramètres et un écran Versions des normes et des cibles. La documentation est intégrée en français et en anglais, avec un bouton « ? » par écran et une visite guidée. Votre guide est Krakie, une petite pieuvre en pixel art.

> Les captures de ce guide sont générées par `tools/docs/captures.mjs` sur l'exemple AutoMaint (assistant `mock`, thème clair, 1440×900) ; une seule commande les régénère (voir `contribuer.md`). Cliquez sur une image dans l'application pour l'agrandir. Les chiffres affichés (constats, types de nœuds) évoluent avec le moteur ; le texte fait foi.

## 1. Démarrer {#demarrer}

**Sur un PC Windows, sans rien installer** : double-clic sur `OntoForge.exe`, l'exemple AutoMaint s'ouvre prêt à interroger. Voir le guide [OntoForge sur ton PC](pc.md). Pour Docker, la suite de cette section.

```bash
cd OntoForge
cp .env.example .env        # facultatif : ONTOFORGE_SECRET_KEY, clés de l'assistant
docker compose up --build
```

Ouvrir http://localhost:8088 (port modifiable avec `ONTOFORGE_PORT` dans `.env`). Par défaut, ce port n'est accessible que depuis votre machine (`127.0.0.1`) : voir « Sécurité de l'instance » plus bas. Les projets et les paramètres sont conservés dans le volume Docker `ontoforge-data` (un dossier par projet : `project.json`, `onto.ttl`, `shapes.ttl`, `decisions.json`, plus `ops-history.json` et `queries.json` selon l'usage ; à la racine : `settings.json`).

Clé maître : les clés d'API des fournisseurs LLM et les secrets des endpoints SPARQL sont chiffrés sur le serveur. Renseignez `ONTOFORGE_SECRET_KEY` dans `.env` ; sinon une clé est générée au premier usage, dans un fichier à part (droits 600) : sous Docker, le volume `ontoforge-keys` (`/keys/master.key`), distinct du volume des données ; hors Docker, `$ONTOFORGE_DATA/.secret`, ou le chemin donné par `ONTOFORGE_SECRET_FILE` (avertissement dans les journaux). Ne sauvegardez pas la clé avec `settings.json`. Perdre la clé maître oblige à ressaisir les clés d'API. Une clé enregistrée est liée à l'adresse pour laquelle vous l'avez saisie : si vous changez l'adresse d'un fournisseur ou d'un endpoint, la clé ou le jeton enregistré est effacé et doit être ressaisi.

### Sécurité de l'instance {#securite-instance}

- **Écoute locale.** `docker compose` publie l'interface sur `127.0.0.1` seulement : une autre machine du réseau ne peut pas l'atteindre. Les conteneurs tournent sans privilèges ; le fichier `.env` (vos clés) doit être en lecture réservée (`chmod 600 .env`, OntoForge vous prévient au démarrage s'il est lisible par tous).
- **Autres sites web.** Aucun site tiers ne peut appeler l'API depuis votre navigateur (CORS fermé). Pour autoriser un site précis, par exemple le serveur de développement du front, listez son origine dans `ONTOFORGE_CORS_ORIGINS` (séparées par des virgules, jamais `*`).
- **En-têtes.** L'interface est servie avec une politique de sécurité de contenu (CSP) et les en-têtes usuels (anti-cadrage, `nosniff`, politique de référent).
- **Débit.** L'API limite le nombre de requêtes par minute, par adresse et par session ; les routes coûteuses (assistant, import, analyse, raisonneur) ont des plafonds plus bas. Au-delà, la réponse est `429` avec un en-tête `Retry-After` ; l'interface affiche le délai d'attente. Les plafonds se règlent par `ONTOFORGE_RATE_GLOBAL_PER_MIN`, `ONTOFORGE_RATE_ASSISTANT_PER_MIN` et `ONTOFORGE_RATE_HEAVY_PER_MIN`.
- **Fichiers importés.** Un fichier RDF/XML qui déclare un `DOCTYPE` ou des entités est refusé (réexportez-le sans entités ou en Turtle) ; un fichier JSON-LD dont le contexte est une adresse distante est refusé (intégrez le contexte au fichier) ; la validation SHACL a un délai et une mémoire bornés, avec un message clair si elle est interrompue.
- **Ouvrir l'instance au réseau, volontairement.** Activez d'abord l'authentification dans `.env` : `ONTOFORGE_AUTH=password`, `ONTOFORGE_AUTH_USERS` (comptes `utilisateur:hachage`, hachage produit par `python -m ontoforge.auth hash`) et `ONTOFORGE_SECRET_KEY` (32 caractères au moins, `python -m ontoforge.auth secret`). Servez l'interface en HTTPS (frontal de confiance) ; sans HTTPS, le cookie de session sécurisé ne fonctionne pas. Puis définissez `ONTOFORGE_BIND=0.0.0.0` (ou l'adresse voulue) et redémarrez. Si l'instance est ouverte sans authentification, OntoForge l'écrit dans les journaux au démarrage : toute personne qui atteint le port peut alors lire et modifier vos projets et utiliser les clés enregistrées.

Sans Docker (développement) : voir [`README.md`](../../README.md), section « Développement sans Docker ».

## 2. Le parcours en un coup d'œil {#le-parcours-en-un-coup-d-oeil}

Le menu de gauche (par projet) suit quatre étapes, puis un groupe « Outils ». Paramètres est en bas, hors projet.

| Étape | Écran | Ce que vous faites |
|---|---|---|
| — | **Tableau de bord** | Voir où en est le projet ; suivre la prochaine action proposée par Krakie. |
| 1 Concevoir | **Data Therapy**, **Ontologie** (éditeur graphique), **Vue liste**, **Carte métier**, **Shapes**, **Fichiers** | Recueillir le besoin ; construire l'ontologie au canvas, à l'inspecteur, en saisie rapide ou en texte. |
| 2 Vérifier | **Conformité**, **SHACL** | Profils OWL 2, bonnes pratiques ; shapes et validation de données. |
| 3 Transposer | **Analyse & arbitrage**, **Modèle cible** | Choisir la cible, arbitrer, voir le property graph. |
| 4 Générer | **Exports**, **Versions**, **Requêtes** | Télécharger le code et le rapport ; fixer les versions visées ; interroger un endpoint SPARQL. |
| Outils | **Assistant**, **Documentation** | Conversation et proposition à accepter ; guide intégré. |

L'en-tête porte, sur chaque écran de projet : le choix de la cible (Curiosity / Neo4j), le périmètre actif, l'endpoint SPARQL actif (« Aucun endpoint SPARQL » sinon) et la bascule de thème (système / clair / sombre). La pastille du menu « Analyse & arbitrage » indique le nombre de constats restant à arbitrer. Entre 701 et 900 px de large, le menu devient un tiroir ; sur téléphone, il est remplacé par des onglets (voir « Sur téléphone et tablette »). Sous 768 px, l'éditeur graphique est en consultation, sans édition.

## 3. Projets {#projets}

Écran d'accueil (`#/`) : liste des projets avec leur résumé (classes, propriétés, shapes, dernière modification, fichiers d'origine). Un projet se renomme (icône crayon) et se supprime avec confirmation.

![Écran Projets : formulaire de création, zone de dépôt de fichier et cartes des projets existants](img/fr/projets-liste.png "Les projets, avec leur résumé : classes, relations, propriétés, shapes.")

- Nouveau projet : un nom, et au choix un projet vide ou un exemple.
  - automaint : maintenance automobile (24 classes, shapes SHACL, données de test), pour apprendre.
  - trap : l'ontologie « piège » qui exerce les 66 règles de transposition, pour tester.
- Importer : déposer un fichier. Ontologies : Turtle, RDF/XML (export Protégé), JSON-LD, N-Triples, N3, TriG ; shapes SHACL reconnues à leur contenu. Un fichier CSV, SQL, texte ou Markdown déposé est proposé à l'assistant (brouillon d'ontologie).

![Formulaire Nouveau projet : champ Nom et liste Point de départ](img/fr/projets-nouveau.png "Nouveau projet : 1 le nom, 2 le point de départ (projet vide ou exemple).")

### Importer un schéma SQL, CSV ou JSON Schema {#import-schema}

Sans modèle de langage : l'analyse est déterministe (le même fichier donne toujours le même résultat) et ne s'exécute jamais sur une base. Formats : DDL PostgreSQL, MySQL / MariaDB et SQL Server (`CREATE TABLE`, `ALTER TABLE`, types énumérés, commentaires), CSV (un fichier par classe, séparateur détecté), JSON Schema (`$defs`, `$ref` locaux, `allOf`, `oneOf`, `anyOf`).

- Où : déposer le fichier sur l'écran Projets (bouton « Voir l'aperçu de l'import (sans IA) »), ou, dans un projet, le bloc « Importer depuis une base ou un schéma » du tableau de bord. Dans un projet, seuls les comptes qui peuvent y écrire peuvent importer.
- Aperçu obligatoire : rien n'est écrit avant « Appliquer ». L'aperçu liste les classes, propriétés et relations produites, les décisions à prendre (table d'association : relation ou classe ; clé étrangère qui est aussi clé primaire : relation ou sous-classe ; colonne `xxx_id` d'un CSV), les avis et les éléments ignorés (déclencheurs, index, `CHECK` complexes, mots-clés JSON Schema sans équivalent OWL). Chaque classe peut être exclue.
- Règles : table → classe ; clé primaire et `UNIQUE` non nul → `owl:hasKey` ; clé étrangère → propriété objet fonctionnelle (cardinalité minimale 1 si les colonnes sont `NOT NULL`) ; `CHECK` simples (liste de valeurs, bornes, longueur) → énumération et facettes SHACL. Les types sans équivalent OWL 2 (date, heure, durée, année) sont dégradés avec un avis, et les dates devront être complétées en date-heure à l'ingestion. Plusieurs `CHECK` sur une colonne se cumulent (intersection des valeurs). Les formes SHACL sont générées en même temps.
- Ontologie existante : les IRI déjà présentes ne sont jamais modifiées. Si le projet a changé depuis l'aperçu, l'application est refusée (409) : relancez l'aperçu. « Annuler » défait l'import.
- Limites : 2 Mo par fichier (10 Mo au total), 50 fichiers, 400 tables, 1 024 colonnes par table, 8 secondes de calcul. Les références externes d'un JSON Schema ne sont jamais téléchargées.

### Exporter ou importer un projet complet (.krk) {#archive-krk}

Pour déplacer un projet d'une instance à une autre (votre poste et l'instance en ligne, par exemple), le sauvegarder ou le transmettre :

- **Exporter** : sur la carte du projet, « Exporter (.krk) » télécharge une archive `<projet>.krk`. Elle contient tout ce qui sert : ontologie, shapes, cible et versions de cible, arbitrages et notes de décision, périmètres, carte métier, disposition du graphe, requêtes sauvegardées, versions publiées et versions annulées, historique des générations, journal annuler / rétablir, texte saisi dans l'éditeur de fichiers (commentaires compris), données d'exemple, jeux de données chargés dans le triplestore local, et l'atelier Data Therapy complet (séances, participants, minuteurs, glossaire, questions, points ouverts, fiches de règle, matrice des sources, tableau blanc avec post-it, groupes, traits et gommettes, propositions et votes, réglages, niveaux de classification, réglage des astuces de l'animateur, gabarit des exports Word et PDF avec son logo).
- **Importer** : sur l'écran Projets, « Importer un projet (.krk) » crée un **nouveau** projet, qui vous appartient. Aucun projet existant n'est remplacé ; si l'identifiant est déjà pris, un nouveau est donné. Décochez « avec l'atelier Data Therapy » pour ne reprendre que le modèle. L'IA de l'atelier repart éteinte dans le projet importé (un avertissement le dit) : le BA la rallume s'il le souhaite. Le rythme des astuces (la dernière proposée, celles écartées) n'est pas conservé.
- **Pas dans l'archive** : le partage et ses membres (à refaire sur la nouvelle instance), le journal d'activité, la main du scribe, les comptes, les réglages de l'instance et ses clés d'API, les fichiers générés (recalculés). Le contenu des fichiers importés à l'origine n'est pas gardé par OntoForge : seul le modèle qui en est tiré l'est.
- **Lecteur** : un lecteur exporte ce qu'il voit. Le bac de Krakie, les post-it rejetés et la file des propositions restent réservés au scribe, et les gommettes des autres sont anonymes.
- **Refus** : une archive modifiée après l'export, endommagée, trop grosse, produite par une version plus récente d'OntoForge ou contenant un fichier inattendu est refusée avec un message qui dit pourquoi. Si l'instance ne peut pas recevoir les jeux de données locaux (plafond de triplets plus bas, sur l'instance en ligne par exemple), « Importer sans les jeux de données locaux » reprend tout le reste.
- Limites (réglables par l'administrateur, voir le contrat §23) : 32 Mo d'archive en local, 10 Mo sur l'instance en ligne.

### Partager un projet {#partager-un-projet}

Quand l'authentification est activée (`ONTOFORGE_AUTH=password`), les projets sont nominatifs.

- **Propriétaire.** Chaque projet appartient au compte qui le crée. La liste n'affiche que vos projets et ceux qu'on a partagés avec vous, avec le propriétaire et un badge « Partagé » (ou « Lecture seule »). Un projet auquel vous n'avez pas accès répond « introuvable », comme s'il n'existait pas. Exception : un administrateur voit tous les projets (voir « Administration des comptes »).
- **Partager.** Dans l'en-tête du projet, le bouton « Partager » ouvre le panneau des accès : la liste des comptes, un champ « Identifiant du compte » et un rôle. L'identifiant est celui de l'autre compte (le même qu'à la connexion). Si aucun compte ne porte cet identifiant, le panneau répond « Aucun compte avec cet identifiant » ; le nombre de recherches est limité à 10 par minute.
- **Rôles.** Le *lecteur* consulte et exporte l'ontologie et les shapes, et consulte l'historique des générations, rien de plus : les boutons d'action sont désactivés, l'en-tête porte la mention « Lecture seule » et le serveur refuse toute écriture. Il ne génère pas : générer écrit l'historique du projet, donc le bouton de génération est grisé et l'écran Exports l'explique. L'*éditeur* modifie le projet, mais ne le partage ni ne le supprime. Le *propriétaire* fait tout : il change un rôle, retire un accès, transfère la propriété (l'ancien propriétaire reste éditeur) et supprime le projet. Un compte peut aussi quitter un projet qu'on a partagé avec lui.

![Panneau « Partager ce projet » : propriétaire, un lecteur, champ identifiant et rôle](img/fr/partage-panneau.png "Le panneau de partage : 1 la liste des accès, 2 le champ identifiant et le rôle, 3 les règles par rôle.")

![Vue liste d'un projet ouvert en lecture seule : mention « Lecture seule » dans l'en-tête, boutons d'action grisés](img/fr/partage-lecture-seule.png "Un lecteur : 1 la mention « Lecture seule », 2 les boutons d'action désactivés.")

Travailler à plusieurs, sans temps réel :

- **Présence.** Les initiales des comptes présents sur le projet s'affichent dans l'en-tête. Chaque onglet signale sa présence toutes les 20 secondes environ ; un compte disparaît au bout de 60 secondes sans signal.
- **Modification par un autre compte.** Quand quelqu'un enregistre, un bandeau « bob a modifié le projet : rechargez pour voir ses changements » apparaît. Le bouton « Recharger » charge la dernière version.
- **Conflit.** Chaque écriture porte la version du projet que vous avez chargée. Si quelqu'un a enregistré entre-temps, rien n'est écrasé : un dialogue vous l'explique. « Recharger et réappliquer » recharge le projet et rejoue votre dernier changement quand il est sans risque (opérations sur l'ontologie, arbitrages, périmètres, requêtes enregistrées, versions) ; sinon il recharge seulement, et vous refaites le changement sur la nouvelle version.
- **Activité.** Le tableau de bord affiche le journal du projet : qui l'a créé, partagé, modifié, et quand.

Les réglages globaux (fournisseurs LLM, clés, endpoints SPARQL) ne sont modifiables que par un administrateur : le premier compte déclaré, ou les comptes listés dans `ONTOFORGE_AUTH_ADMINS`. Les autres comptes utilisent les fournisseurs sans les voir. En usage local, sans authentification, rien ne change : un utilisateur implicite possède tous les projets, et le panneau de partage indique que le partage demande l'authentification. Au premier démarrage avec authentification, les projets existants sont attribués au premier administrateur.

### Langue de l'interface {#langue-de-l-interface}

Avec l'authentification, chaque compte choisit sa langue, français ou anglais, dans le menu du compte (le nom du compte, en haut à droite). Le choix est enregistré côté serveur, dans les préférences du compte : on le retrouve d'un navigateur à l'autre. Il s'applique à l'interface, aux réponses de Krakie et aux textes générés à l'affichage (constats, messages d'erreur, notes), pour ce compte seulement : les autres gardent la leur. Les fichiers générés suivent aussi la langue du compte, sauf si on précise la langue de génération.

- **Langue par défaut.** Dans Paramètres, onglet Langues (administrateurs), le réglage « Langue par défaut des nouveaux comptes » donne sa langue à un compte à sa création. Les libellés d'ontologie ont leur propre réglage.
- **Comptes de la configuration.** Ils choisissent leur langue comme les autres.
- **Sans authentification.** Rien ne change : la langue vient des Paramètres et vaut pour tout le monde.

![Menu du compte : langue de l'interface, changement de mot de passe, lien vers l'administration](img/fr/compte-langue.png "Le menu du compte : 1 la langue de l'interface, 2 le mot de passe, 3 l'accès à l'administration (administrateurs).")

### Changer mon mot de passe {#changer-mon-mot-de-passe}

Tout compte connecté, y compris un compte déclaré dans `ONTOFORGE_AUTH_USERS`, change son mot de passe depuis le menu du compte (nom du compte, en haut à droite) : « Changer mon mot de passe ». On saisit l'ancien mot de passe, le nouveau (10 caractères au moins) et sa confirmation ; la case « Afficher le mot de passe » montre la saisie. Un message confirme le changement.

- **Sessions.** Les autres sessions du compte (autre navigateur, autre appareil) sont fermées tout de suite ; celle où vous êtes reste ouverte.
- **Compte de la configuration.** Le nouveau mot de passe est enregistré dans le magasin `accounts.json` (droits 600, hachage argon2) et **masque** celui de la configuration : l'ancien mot de passe de `ONTOFORGE_AUTH_USERS` ne fonctionne plus pour ce compte. Le masque reste prioritaire même si vous modifiez ensuite le hachage dans votre `.env` : le panneau Administration l'avertit alors (« Configuration modifiée »). Pour que la valeur de la configuration redevienne valable, un administrateur utilise « Revenir au mot de passe de la configuration ». Si `accounts.json` est perdu ou illisible, les mots de passe de la configuration fonctionnent de nouveau.
- **Limites.** 5 tentatives par minute et par compte, en plus du limiteur de connexion.

![Menu du compte avec le formulaire « Changer mon mot de passe »](img/fr/changer-mot-de-passe.png "Le menu du compte : 1 l'ancien mot de passe, 2 le nouveau et sa confirmation, 3 « Afficher le mot de passe ».")

### Administration des comptes {#administration-des-comptes}

Avec l'authentification, un compte administrateur ouvre « Administration » (menu de gauche, ou menu du compte) : le panneau « Administration › Comptes » n'existe que pour les administrateurs (les autres reçoivent « réservé aux administrateurs »).

![Panneau Administration › Comptes : mot de passe provisoire affiché une fois, formulaire de création, liste des comptes](img/fr/admin-comptes.png "Administration › Comptes : 1 le mot de passe provisoire (affiché une seule fois), 2 la création d'un compte, 3 la liste, 4 les actions.")

- **Liste.** Identifiant, rôle (administrateur ou utilisateur), source, actif, dernière connexion, nombre de projets. Un compte déclaré dans `ONTOFORGE_AUTH_USERS` ou `ONTOFORGE_AUTH_USERS_FILE` est « géré par la configuration » : son existence, son rôle et son état se règlent là ; ici on peut seulement réinitialiser son mot de passe ou le ramener à celui de la configuration (voir « Changer mon mot de passe »). Les comptes créés dans l'interface sont enregistrés dans le dossier de données (`accounts.json`, droits 600) et s'ajoutent à ceux de la configuration.
- **Créer.** Un identifiant (2 à 64 caractères : minuscules, chiffres, point, tiret, soulignement), une case « Administrateur », et un mot de passe : saisi, ou généré. Un mot de passe généré s'affiche une seule fois ; notez-le et transmettez-le par un canal sûr.
- **Première connexion.** Le mot de passe donné est provisoire : à sa première connexion, le compte voit l'écran « Choisissez votre mot de passe » et rien d'autre tant qu'il ne l'a pas changé (10 caractères au moins).
- **Réinitialiser.** Génère un nouveau mot de passe provisoire (affiché une fois) ; les sessions ouvertes du compte sont coupées. Pour un compte de la configuration, ce mot de passe masque celui de la configuration ; l'étiquette « Mot de passe redéfini dans l'interface » le signale.
- **Revenir au mot de passe de la configuration.** Compte de la configuration seulement : supprime le masque, sessions coupées.

![Panneau Administration : compte de la configuration au mot de passe redéfini, avertissement « Configuration modifiée »](img/fr/admin-mot-de-passe-config.png "Administration › Comptes : 1 l'avertissement, 2 l'étiquette « Mot de passe redéfini dans l'interface », 3 Réinitialiser et Revenir au mot de passe de la configuration.")

- **Désactiver, réactiver.** Un compte désactivé ne peut plus se connecter et perd ses sessions immédiatement ; ses projets restent.
- **Supprimer.** Les sessions sont coupées tout de suite et l'accès du compte aux projets des autres est retiré. Ses projets ne sont jamais supprimés : on choisit le compte qui les reçoit.
- **Promouvoir, rétrograder.** Donne ou retire le rôle d'administrateur, avec effet immédiat. Il doit toujours rester au moins un administrateur actif : sinon l'action est refusée.
- **Journal d'administration.** Qui a créé, réinitialisé, désactivé, supprimé, promu quel compte, et quand ; jamais un mot de passe ni un hachage. Il tourne : à 1 000 lignes il est archivé dans `admin-audit.1.jsonl`, `.2.jsonl`… (`ONTOFORGE_AUDIT_ARCHIVES`, 10 par défaut). Une action dont la trace ne peut pas être écrite est refusée.
- **Changer son mot de passe.** Tout compte, de la configuration ou de l'interface, le fait depuis son menu (voir « Changer mon mot de passe »).

**Un administrateur voit tous les projets.** La liste affiche le propriétaire de chacun et un filtre « Mes projets / Partagés avec moi / Tous ». L'administrateur a, sur chaque projet, les droits du propriétaire : lire, modifier, partager, transférer, supprimer. Chaque action faite sur le projet d'un autre est tracée dans le journal d'activité du projet avec la mention « en tant qu'administrateur » (une suppression, dont le journal disparaît avec le projet, est tracée dans le journal d'administration). Pour les autres comptes, rien ne change : un projet qui ne les concerne pas est « introuvable ».

![Liste des projets vue par un administrateur : filtre Mes projets / Partagés avec moi / Tous, badge Administrateur](img/fr/admin-liste-projets.png "La liste vue par un administrateur : 1 le filtre, 2 le badge « Administrateur » sur un projet d'un autre compte, 3 le propriétaire.")

### Configuration des requêtes de l'instance {#configuration-requetes-instance}

L'onglet « Administration › Requêtes » (L74) montre le fichier de configuration lu (`ONTOFORGE_QUERY_CONFIG`, sinon `query-config.yaml` du dossier des données), les requêtes prédéfinies retenues, les endpoints nommés (identifiant, libellé, type, hôte, nom de l'identifiant serveur et s'il est trouvé, jamais sa valeur), les bornes du serveur et les avertissements. Une entrée invalide (requête, endpoint, règle d'accès) est ignorée : l'avertissement donne le fichier, la ligne, le chemin dans le fichier et le motif. « Recharger » relit le fichier sans redémarrer ; l'action est écrite au journal d'administration. Sans authentification (usage local), le même avertissement et le bouton « Recharger la configuration » apparaissent dans le panneau « Requêtes prédéfinies ». Format du fichier et déploiement : `deploy/cloudrun/README.md` (section 9) et `docs/qgi/ARCHITECTURE.md`.

Règles d'accès (revue de sécurité) : `predefined_access.<requête>.projects` ne compare qu'à l'**identifiant** du projet (un nom se choisit librement à la création). Requêtes libres (SPARQL ou phrase guidée envoyées vers un endpoint nommé) : refusées par défaut sur un endpoint qui porte un identifiant serveur (`auth_ref`) ; `endpoint_access: {<id d'endpoint>: {free_sparql: true, projects: [...], roles: [...]}}` les ouvre et les restreint. Un `auth_ref` exige une URL `https://` ; les en-têtes de cadrage (`Host`, `Content-Length`, `Transfer-Encoding`…) sont refusés. Plafond d'appels simultanés par endpoint : `ONTOFORGE_QUERY_ENDPOINT_CONCURRENCY` (4).

## 4. Tableau de bord {#tableau-de-bord}

![Tableau de bord d'un projet : carte de Krakie, quatre étapes, constats restants par cible](img/fr/tableau-de-bord.png "Le tableau de bord : 1 la prochaine action recommandée, 2 les quatre étapes, 3 les constats restants par cible.")

- Carte de Krakie : la prochaine action recommandée, selon l'état du projet (ontologie vide, écarts OWL 2 DL, aucune shape, constats perdus, constats à arbitrer, génération absente ou obsolète, ou « tout est bon »). Le bouton mène à l'écran concerné.
- Quatre étapes avec leur état (ex. « 24 classes, 50 propriétés », « OWL 2 DL : conforme · 11 shapes », « 48 à arbitrer ou perdus (Neo4j) »).
- Constats restants par cible : barres auto / à arbitrer / perdus pour Curiosity et Neo4j.
- Dernières générations : lues sur le serveur (`GET /generations`) ; une génération est « obsolète » si le projet a changé depuis.
- Périmètres et raccourcis.

Exemple de réaction de Krakie : quand il reste des constats perdus, elle prend la pose inquiète ; quand tout est arbitré, la pose contente.

### Bandeau latéral {#bandeau-lateral}

Le menu de gauche peut se replier en une bande d'environ 56 px, avec les icônes seules : c'est utile pour donner de la place au graphe. En mode replié, le logo devient la tête de Krakie, les quatre étapes deviennent des pastilles numérotées de 1 à 4 qui séparent les groupes d'icônes, et un trait sépare le groupe Outils. Chaque icône a une infobulle (au survol et au clavier, Échap la ferme) ; le nombre de constats à arbitrer reste visible en petite pastille sur l'icône d'Analyse & arbitrage.

![Bandeau replié sur l'écran Analyse & arbitrage : icônes seules, pastilles d'étapes et nombre de constats sur l'icône d'analyse](img/fr/bandeau-replie.png "Le bandeau replié : 1 une pastille d'étape, 2 la pastille de constats à arbitrer, 3 le bouton Déplier.")

- Replier ou déplier : le bouton en bas du bandeau, ou Ctrl+B (Cmd+B sur Mac ; sans effet quand le curseur est dans un champ de saisie).
- Le choix est mémorisé dans ce navigateur. Paramètres, onglet Affichage, propose trois réglages : Automatique (défaut : replié sur les écrans de plein canevas, c'est-à-dire l'éditeur graphique, la vue liste, les fichiers et la documentation, ouvert ailleurs), Ouvert (jamais replié automatiquement) et Replié (toujours replié).
- Le bouton bascule l'état courant et le mémorise : déplier à la main sur l'éditeur revient à choisir « Ouvert ».
- De 701 à 900 px, le menu reste un tiroir ; sur téléphone, il n'y en a pas (onglets).

## 5. Ontologie : l'éditeur graphique {#ontologie-l-editeur-graphique}

![Éditeur graphique de l'exemple AutoMaint : arbre des classes, graphe, barre d'outils et saisie rapide](img/fr/editeur-graphe.png "L'éditeur : 1 l'arbre des classes, 2 le graphe, 3 la barre d'outils (filtres, modes, périmètre), 4 la saisie rapide.")

L'écran Ontologie est un canvas : arbre repliable à gauche (classes, propriétés objet, filtre), graphe au centre, inspecteur à droite (rabattable ; fermé tant que rien n'est sélectionné), saisie rapide en bas. L'écran Vue liste (menu « Concevoir ») est l'autre façon d'éditer : voir ci-dessous.

Le graphe. Chaque classe est un nœud (icône par classe, label dans la langue des labels choisie dans Paramètres, badges *abstrait* / *déprécié*). Arêtes : sous-classe (trait plein, flèche creuse), propriété objet nommée (une seule flèche par paire d'inverses, notée « ⇄ »), disjonction (pointillé rouge, pastille ⟂), équivalence (tirets-points). Filtres Hiérarchie / Relations / Tout ; Réorganiser relance la disposition automatique (les positions déplacées sont mémorisées) ; zoom, mini-carte, recherche, sélection multiple (Ctrl/Cmd-clic, Maj-glisser). Sous un zoom de 0,6 les nœuds deviennent compacts et les libellés d'arêtes disparaissent (sauf sélection).

Gestes.

| Geste | Effet |
|---|---|
| Double-clic sur le fond | Nouvelle classe (saisie en place ; nom local PascalCase, le texte saisi devient le label) |
| Glisser la poignée d'un nœud vers un autre | Menu : sous-classe, nouvelle propriété objet, classes disjointes |
| Double-clic ou F2 sur un nœud | Renommer (label) |
| Suppr | Supprimer (confirmation dans la page) |
| Ctrl+Z / Ctrl+Y (ou Maj+Ctrl+Z) | Annuler / rétablir (200 niveaux) |

![Création d'une classe par double-clic sur le fond : un champ de saisie en place demande le nom](img/fr/editeur-creation.png "Double-clic sur le fond : 1 le nom de la nouvelle classe se saisit en place.")

![Menu qui s'ouvre quand on glisse la poignée d'un nœud vers un autre : sous-classe, nouvelle propriété objet, classes disjointes](img/fr/editeur-geste-menu.png "Glisser la poignée d'un nœud vers un autre : 1 le menu propose les trois gestes.")

Chaque geste est validé côté serveur selon OWL 2 : cycle de sous-classe, disjonction entre une classe et sa super-classe, caractéristiques incompatibles, cardinalité sur une propriété non simple, datatype inconnu… sont refusés avec un message (toast + bandeau, nœuds fautifs surlignés en rouge 6 s) et rien n'est modifié (tout ou rien).

![Geste refusé : un bandeau rouge indique que l'ontologie n'a pas été modifiée et pourquoi (cycle de sous-classes)](img/fr/editeur-erreur-validation.png "Un geste invalide est refusé : 1 le bandeau dit que l'ontologie n'a pas été modifiée, avec la raison.")

Inspecteur. Pour une classe : IRI (renommable partout : ontologie, vue, périmètres, shapes, décisions), labels fr/en, commentaire, parents et enfants, icône (catalogue d'environ 80 icônes), propriétés de données (type et cardinalité ajoutables en ligne), relations, restrictions, clés, disjonctions. Pour une propriété objet : domaine, portée, inverse, caractéristiques.

![Inspecteur d'une classe sélectionnée : libellés, parents, propriétés de données, relations, restrictions](img/fr/editeur-inspecteur.png "L'inspecteur (1) d'une classe : libellés, parents, propriétés de données, relations, restrictions.")

Saisie rapide. Panneau bas, une ligne = un axiome (voir ci-dessous), Ctrl+Entrée pour appliquer ; les lignes refusées restent avec leur erreur. Le raccourci « Ajouter une propriété à X » préremplit la ligne. Attention : la saisie rapide n'est **pas annulable** par Ctrl+Z.

```text
@prefix am: <https://w3id.org/ontoforge/automaint#>
Vehicle "Véhicule"@fr "Vehicle"@en
ElectricVehicle < Vehicle
Vehicle.vin : string [1] key "VIN"
RepairOrder -concerns-> Vehicle [1] inverse hasRepairOrder
FuelType : {Diesel, Petrol, Electric}
```

![Panneau de saisie rapide ouvert avec trois lignes d'axiomes prêtes à être appliquées](img/fr/editeur-saisie-rapide.png "La saisie rapide : 1 une ligne par axiome, appliquée d'un coup avec Ctrl+Entrée.")

Une même propriété citée avec plusieurs classes en domaine est lue comme une union (en RDF pur, plusieurs `rdfs:domain` voudraient dire *intersection*). `[1]`, `[0..1]`, `[1..*]` produisent des restrictions de cardinalité (axiomes OWA, pas des contraintes).

Périmètres. Un périmètre est un sous-ensemble de l'ontologie à transposer (plusieurs par projet). Sélectionnez des classes dans le graphe puis Créer un périmètre : le graphe se réduit et le sélecteur de l'en-tête l'active. L'analyse, le modèle et les exports portent alors sur le périmètre ; la transposition ajoute des constats d'information P00 (bilan), P01 (relation exclue), P02 (héritage coupé), P03 (axiome coupé). Les décisions sont partagées entre périmètres. Une classe créée alors qu'un périmètre est actif n'y est pas ajoutée automatiquement.

![Formulaire de création d'un périmètre à partir de quatre classes sélectionnées dans le graphe](img/fr/editeur-perimetre.png "Créer un périmètre depuis la sélection : 1 le formulaire.")

Proposition de l'assistant dans l'éditeur. Quand l'assistant a fait une proposition, l'éditeur la montre sur le graphe : nœuds ajoutés en vert (fantômes pointillés), modifiés en orange, avec ✓ / ✕ sur chaque élément, un panneau « Proposition de l'assistant » et Tout accepter / Tout rejeter.

![Proposition de l'assistant affichée sur le graphe : nœuds ajoutés en vert, modifiés en orange, avec les boutons accepter et rejeter](img/fr/editeur-proposition.png "Proposition de l'assistant dans l'éditeur : 1 le panneau, avec ✓ et ✕ sur chaque élément.")

Éléments en lecture seule dans l'inspecteur : domaine/portée en union, chaînes de propriétés, équivalences complexes, faits des individus, autres superclasses anonymes. Ils sont conservés et transposés, mais pas modifiables (voir `limites.md`). En affichage classique, les propriétés de données ne sont pas dessinées ; la notation VOWL les montre (voir la section suivante).

### Lire le graphe : légende et notation VOWL {#lire-le-graphe-legende-et-notation-vowl}

Trois outils aident à lire un graphe chargé : une légende, un second mode de dessin et des filtres.

La légende. Le bouton « Légende », en haut à droite du graphe, ouvre un panneau flottant. Il ne décrit que les éléments présents dans la vue en cours, chacun avec un mini-dessin qui reprend les couleurs et les traits du graphe, et une phrase. Au premier usage, le panneau est ouvert (replié sous 900 px de large) et la vue se cadre pour qu'il ne cache aucun nœud. Le chevron le replie, la croix le ferme. Ce choix est ensuite mémorisé dans le navigateur. La sélection et l'erreur sont toujours expliquées, car elles n'apparaissent que sur un geste. Le panneau suit le mode d'affichage.

![Éditeur avec la légende du graphe ouverte : encodages des classes, liens et états](img/fr/editeur-legende.png "La légende : 1 le panneau flottant, 2 le bouton qui l'ouvre.")

| Encodage (affichage classique) | Ce que cela veut dire |
|---|---|
| Rectangle arrondi, pictogramme, nom et nom court | Une classe. Le pictogramme se choisit dans l'inspecteur |
| Bordure pointillée, nom en italique, pastille « abstrait » | Classe abstraite |
| Nom barré et grisé, pastille orange | Classe dépréciée |
| Trait teal, pointe creuse | Sous-classe de |
| Trait bleu, pointe pleine, nom au milieu | Propriété objet ; « a ⇄ b » : deux propriétés inverses fusionnées |
| Boucle sur une classe | Propriété dont le domaine et l'image sont la même classe |
| Pointillé rouge sans flèche, repère ⟂ | Classes disjointes |
| Tiret-point teal, repère ≡ | Classes équivalentes |
| Vert pointillé avec « + », pastilles ✓ et ✕ | Proposition de Krakie, pas encore appliquée |
| Halo orange et crayon | Élément existant que Krakie propose de modifier |
| Halo rouge quelques secondes | Opération refusée sur cet élément |
| Anneau teal | Sélection |
| Pastille « +n » | n classes voisines repliées par le curseur de densité |

Le mode « Notation VOWL ». Le sélecteur Classique / VOWL de la barre dessine le même graphe avec la notation VOWL 2 (*Visual Notation for OWL Ontologies*), reprise de sa spécification : seule la notation est reprise, aucun code de WebVOWL. Le choix est mémorisé. Les couleurs de la spécification (#acf, #36c, #ccc, #fc3, #9c6) sont adaptées aux thèmes clair et sombre.

![Le même graphe dessiné en notation VOWL : classes en cercles, relations en libellés sur les arêtes](img/fr/editeur-vowl.png "Le graphe en notation VOWL : 1 le sélecteur Classique / VOWL.")

![Notation VOWL avec les types de données (rectangles jaunes) et les propriétés de données affichés](img/fr/editeur-vowl-proprietes.png "VOWL avec les propriétés de données : rectangles jaunes pour les types.")

| Encodage (notation VOWL) | Ce que cela veut dire |
|---|---|
| Cercle bleu clair | Classe (le diamètre suit la longueur du nom) |
| Cercle bleu foncé, « [externe] » | Classe hors de l'espace de noms de l'ontologie (l'IRI de l'ontologie suivie de `#` ou `/` ; si aucune classe déclarée n'y figure, l'espace de noms majoritaire des classes déclarées) |
| Cercle gris, « [déprécié] » | Classe dépréciée (le gris l'emporte sur le bleu foncé) |
| Double cercle, autres noms entre crochets | Classes équivalentes, fusionnées en un nœud |
| Petit cercle blanc pointillé « Thing » | owl:Thing, dupliqué pour chaque propriété objet dont le domaine ou l'image est absent (ou vaut owl:Thing). Une propriété sans domaine ni image, ou une propriété de données sans domaine, n'est pas dessinée |
| Cercle pointillé ∪, ∩ ou ¬ | Classe anonyme : union, intersection, complément, reliée à ses membres par des traits en tirets |
| Rectangle jaune | Type de données (string, integer…), un par propriété ; `Literal` en pointillé. Sans choix mémorisé, affichés d'emblée seulement jusqu'à 16 classes (case « Propriétés de données » du menu « Afficher ») |
| Libellé vert clair sur une arête | Propriété de données |
| Libellé bleu clair au milieu de l'arête, pointe noire | Propriété objet ; ses caractéristiques (fonctionnelle, inverse fonctionnelle, transitive, symétrique, asymétrique, réflexive, irréflexive) sont entre crochets sous le nom |
| Deux pointes, « a ⇄ b » | Propriétés inverses fusionnées, quand leurs extrémités se correspondent (sinon deux arêtes) ; une inverse sans domaine ni image propres est portée par l'arête de l'autre |
| Trait pointillé, pointe blanche, « Sous-classe de » | Sous-classe de |
| Trait en tirets, deux disques séparés, « [disjointe] » | Classes disjointes |
| Italique et anneau pointillé intérieur | Classe abstraite (ajout d'OntoForge : VOWL n'a pas d'équivalent) |

En vue d'ensemble (zoom sous 60 %), le nom des classes garde au moins 11 px à l'écran et peut déborder du cercle. Sous 30 %, il est masqué et le survol d'un cercle le donne. Les libellés des propriétés apparaissent à partir de 55 % de zoom.

Les états d'édition (proposé, modifié, erreur, sélection) restent identiques dans les deux modes. Écart assumé avec WebVOWL : la sélection reste en teal, le rouge est réservé aux erreurs. Sélection, inspecteur, création par glisser depuis la poignée, renommage et menus fonctionnent en VOWL comme en classique, sur les classes déclarées dans l'ontologie. Sont en lecture seule : les types de données et leurs propriétés (modifiez-les dans l'inspecteur de la classe), les classes externes, les classes anonymes et les nœuds Thing.

Le menu « Afficher » masque ou montre les propriétés de données (VOWL seulement), les sous-classes, les relations, les disjonctions et équivalences, les classes dépréciées et les propositions de Krakie. En VOWL, sans les équivalences, les classes équivalentes ne sont plus fusionnées. Les boutons Hiérarchie / Relations / Tout règlent d'un clic les cases sous-classes, relations et disjonctions. Le curseur « Densité » replie les classes qui ont au plus N liens de sous-classe ou de relation (le « degree of collapsing » de WebVOWL). Un badge « +n » signale les voisines repliées. Les nœuds sélectionnés ou proposés ne sont jamais repliés. Le compteur donne « N nœuds / M arêtes affichés sur X / Y », X et Y étant les totaux sans filtre. Les choix sont mémorisés.

![Menu Afficher : cases pour les propriétés de données, sous-classes, relations, disjonctions, classes dépréciées, propositions ; curseur de densité](img/fr/editeur-filtres.png "Le menu Afficher (1) s'ouvre depuis le bouton (2) : cases à cocher et curseur de densité.")

Exporter. Le bouton « Exporter » télécharge le graphe tel qu'il est affiché, en SVG ou en PNG. Le SVG est autonome : styles en ligne, polices de secours, couleurs du thème courant, légende en option au bas de l'image. Le PNG est tiré du SVG, en double résolution.

![Menu d'export du graphe : SVG ou PNG, avec ou sans légende](img/fr/editeur-export.png "L'export du graphe affiché, en SVG ou en PNG.")

### Vue liste {#vue-liste}

La Vue liste (L17) remplace l'ancien écran arbre + formulaire. Colonne de gauche : recherche, quatre onglets avec compteurs (classes, propriétés objet, propriétés de données, individus), arbre des classes (icône, nombre de propriétés et de sous-classes, classes à plusieurs parents) ; création rapide d'une entrée. À droite, la fiche de l'élément choisi :

![Vue liste : fiche de la classe Ordre de réparation avec en-tête, tableau des propriétés et restrictions en langage naturel](img/fr/liste-classe.png "La fiche d'une classe : 1 l'en-tête, 2 le tableau des propriétés, 3 les restrictions en clair.")

- Classe : en-tête (icône, IRI compacte copiable et renommable, badges), libellés fr/en côte à côte, hiérarchie, tableau des propriétés (type ou cible, cardinalité lisible, obligatoire, clé, origine propre ou héritée, ajout en ligne d'une donnée ou d'une relation), restrictions en langage naturel (avec ajout), disjonctions et équivalences, clés, utilisation (domaine, portée, restrictions, shapes).
- Propriété objet : domaine, portée, inverse, sept caractéristiques en interrupteurs expliqués. Propriété de données et individu (types, faits) ont leur fiche.
- Les écritures passent par les mêmes opérations validées que l'éditeur graphique. Les individus (création, types) et « une seule valeur » d'une propriété de données passent par une mise à jour directe de l'ontologie.
- Le bouton Krakie de l'en-tête ouvre l'assistant avec la classe ou la propriété en contexte. La saisie rapide est repliable (fermée par défaut).
- Sous 900 px : liste ou fiche, avec un bouton retour.

Lecture seule : les faits des individus, les équivalences et expressions complexes.

![Vue liste : fiche d'une propriété objet avec domaine, portée, inverse et caractéristiques](img/fr/liste-propriete.png "La fiche d'une propriété objet : domaine, portée, inverse, caractéristiques.")

### Carte métier {#carte-metier}

La Carte métier (L36b) dessine le schéma en zones métier teintées, pour le lire d'un coup d'œil et le présenter à des non-spécialistes. Elle est dans l'étape Concevoir. Le sélecteur en haut choisit le dessin de l'ontologie ou celui du modèle cible ; l'écran Modèle cible a un raccourci « Carte métier ».

![Carte métier : zones teintées, types en cercles colorés par rôle, légende à droite](img/fr/carte-metier.png "La carte métier : 1 le dessin, 2 les panneaux Inspecteur, Zones et Scénarios, 3 l'export.")

- Lecture : chaque zone est un bloc teinté à bordure pointillée, avec son titre et son sous-titre. Chaque type est un cercle coloré selon son rôle, avec son nom et, dessous, son volume abrégé (1,5k, 6,92M). Les relations sont des courbes fléchées, leur nom posé le long de la courbe. Un type estompé est hors du périmètre étudié. L'en-tête donne le titre, la date et le nombre de types et de relations. La légende, à droite, ne liste que les rôles et les styles présents.
- Volumes : le volume compte les individus distincts du type et de ses sous-classes (un individu d'une sous-classe est aussi une instance de la classe mère). Ils viennent du triplestore local s'il est chargé, sinon des individus de l'ontologie. 0 veut dire « aucun individu connu », pas « vide ».
- Rôles : les rôles par défaut sont génériques et déduits de la structure du schéma (principal, composant, pivot, liste de valeurs, contexte, référentiel, document, paramétrage). Ce sont des suggestions, pas des faits de l'ontologie : l'inspecteur indique si le rôle est déduit ou choisi à la main.
- Cadres et hiérarchie : un cadre pointillé bleu regroupe des types qui partagent la même relation. Une seule flèche part du cadre ; son libellé est le nom de la relation suivi de la note du cadre (« Partagent : relation → type, … »). Les liens de hiérarchie portent le mot « est un ».
- Ce qui n'est pas dessiné ou qui est incertain : une propriété sans domaine ou sans image ne peut pas être dessinée, et un bandeau en donne le nombre et la liste. Une relation dont le domaine ou l'image est une union de classes donne une flèche par combinaison. Chacune est une possibilité (l'une des classes de l'union), pas un fait.
- Zoom et déplacement : molette ou boutons + et −, glisser le fond pour déplacer, « Tout voir » pour afficher toute la carte. Sur mobile, la carte s'ouvre sur un zoom lisible (au moins 45 %), cadré sur la zone la plus peuplée ; on la parcourt en la faisant glisser, et « Tout voir » donne la vue d'ensemble. Au survol d'un type, ses relations restent en surbrillance et le reste s'estompe. Un clic ouvre l'inspecteur : classe, zone, rôle, volume, relations. Le rôle se choisit dans la liste ou se saisit librement ; « Estompé » retire le type du premier plan.
- Épingler : glisser un type l'épingle à sa place et enregistre sa position (point orange sur le cercle). Déposer un type dans une autre zone l'y range. « Réorganiser » recalcule la disposition en gardant les types épinglés. « Annuler » (ou Ctrl+Z) revient sur la dernière modification de la carte.
- Zones : l'onglet liste les zones. On renomme, on change la couleur et le sous-titre, on ajoute ou supprime une zone, et on glisse une classe d'une zone à l'autre. « Proposer des zones » découpe selon une stratégie au choix : périmètres du projet, hiérarchie des classes, espaces de noms, communautés (types les plus reliés) ou Krakie. Un aperçu s'affiche d'abord ; « Appliquer » remplace alors les zones et libère les positions des types non épinglés ; Annuler la retire. « Proposer des cadres » repère les types qui partagent une même relation. Une zone vide est conservée telle quelle, avec sa place sur la carte.
- Scénarios : un scénario met en avant certaines relations sans toucher au modèle. On le crée, on choisit son style pour chaque relation (clic sur la relation, ou liste de l'onglet), et on rédige des notes en Markdown simple (titres `#`, listes `-`, gras `**`) qui s'affichent sous la légende. Styles : principale (orange épais), condition (bleu épais), lue, contexte, contexte désactivé, regroupée, désactivée, relation déclarée dans les deux sens (propriété inverse), mention, un seul sens retenu pour ce scénario. Le style « un seul sens » se choisit à la main : la carte ne le pose jamais d'elle-même. Une relation symétrique est dessinée à part (teinte lagon). Une inverse non déclarée n'est pas une inverse absente : en monde ouvert, l'ontologie ne dit rien. Les types cochés « mis en évidence » reçoivent un anneau orange.

![Carte métier avec un scénario actif : relation en orange épais, anneaux sur ses deux types, notes sous la légende](img/fr/carte-metier-scenario.png "Un scénario actif : la relation principale en orange épais, les notes sous la légende.")

- Export : le bouton Exporter produit un SVG autonome ou un PNG haute définition (×2 ou ×4), avec la légende et les notes du scénario actif (case à décocher), en thème clair, sombre ou actuel. Un PNG ×4 d'une grande carte peut dépasser ce que le navigateur accepte : il le dit, utilisez alors le SVG ou le ×2.
- Krakie reçoit la carte en contexte : « Propose des zones métier », « Mets en évidence… ».
- Sur mobile, la carte est en lecture seule : zoom, déplacement et inspecteur seulement.

### Conduire un atelier métier {#conduire-un-atelier-metier}

L'écran de l'atelier métier, entrée « Data Therapy » du menu (étape Concevoir), sert à mener avec des experts métier un atelier de recueil du besoin et de première modélisation. Le business analyst (BA) anime et tient la saisie. Les participants suivent depuis leur PC portable, et un grand écran montre la séance à la salle. Pendant la séance, personne ne voit d'OWL : on manipule des termes, des questions et des phrases, et OntoForge crée les éléments du modèle seulement quand le BA clique.

![Poste du BA : glossaire à gauche, terme en discussion et promotion au centre, propositions des participants à droite](img/fr/atelier-poste-ba.png "Le poste du BA : 1 le glossaire, 2 le terme en discussion et ce qu'il devient dans le modèle, 3 les questions et leur couverture, 4 les propositions des participants.")

- Préparer : la première ouverture demande un titre, une date, un objectif en une phrase et les participants, un par ligne, avec leur prénom et leur rôle seulement. Le glossaire, les questions et les points ouverts appartiennent au projet : une nouvelle séance les reprend. Créez les comptes lecteurs des experts avant le jour J (voir « Partager un projet »).
- Un seul scribe : « Prendre la saisie » donne la main à cet onglet, et la barre affiche « Vous tenez la saisie ». Les autres éditeurs suivent en lecture. Une main inactive depuis 15 minutes se reprend, et le propriétaire du projet peut la reprendre à tout moment. « Rendre la main » la libère, après confirmation.
- Consignes : sous le fil des phases, un bandeau donne pour chaque phase l'objectif et sa durée prévue, la question à poser au groupe et ce qu'on doit avoir en sortant (« Masquer la consigne » le replie). La vue projetée en montre la version courte sous le nom de la phase.
- Une vue par phase : en Cadrage, l'objectif, le périmètre, le hors périmètre et les participants se corrigent en séance ; en Découverte et en Brouillon du modèle, le mur s'ouvre ; en Sources, la matrice des sources ; en Règles métier, les fiches de règle. Les boutons à droite du fil des phases changent de vue à tout moment (tableau, frise, glossaire, désaccords, sources, fiches de règle).
- Phases et minuteur : le fil des six phases (cadrage, découverte et glossaire, brouillon du modèle, sources, règles métier, restitution) change la phase de la séance ; partout l'écran dit « Phase n sur 6 » avec le nom de la phase. Le minuteur est tenu par le serveur : tous les écrans affichent le même temps, et un dépassement s'affiche en « +mm:ss ». « Lancer le minuteur », « Pause du minuteur » et la flèche de remise à zéro sont dans la barre. Le déroulé (phases actives, ordre, durées) se règle par séance : voir « Séance : déroulé, pause, clôture, instantanés, cycle de vie ».
- Glossaire : tapez un mot entendu puis Entrée. Chaque terme a un statut (entendu, défini, validé par le groupe), une définition, des synonymes, un exemple et un « pas à confondre avec ». Un désaccord devient un point ouvert en un clic. « Mettre à l'écran » affiche le terme en grand sur la vue projetée.
- Promouvoir : sous la fiche, la question « Que représente « Ordre de travail » ? » propose Chose suivie (classe), Caractéristique (attribut), Lien (relation), Valeur de liste (énumération), ou Déjà dans le modèle (relier à l'existant). La phrase de contrôle se lit en clair (« un Ordre de travail concerne un Véhicule »). Rien ne change dans le modèle avant « Promouvoir ». La promotion passe par les mêmes contrôles que l'éditeur et garde l'origine du terme (séance, phase). Elle s'annule depuis l'éditeur.
- Questions auxquelles le modèle doit répondre (les « questions de compétence » de l'architecte) : chaque question a une priorité (indispensable, utile, plus tard) et une couverture lue dans le modèle courant : couverte, en partie, pas encore. Quand un terme du glossaire cité par la question n'est pas encore promu, un bouton « à promouvoir » (ou « relier », s'il existe déjà dans le modèle) ouvre ce terme.
- Propositions des participants : elles arrivent à droite avec le prénom de leur auteur. « Accepter » les ajoute au glossaire ou aux questions, « Rejeter » demande une raison facultative que le participant verra. Sur la fiche d'un terme, les +1 et les réactions affichent les prénoms des votants, avec leur compte : seul l'onglet qui tient la saisie les voit. Les participants et l'écran projeté voient le total des +1. Les totaux de réactions (d'accord, pas d'accord, pas clair, important) leur restent cachés, sauf si le BA active « Réactions pour tous », à droite des phases, pour la séance.
- Krakie : l'interrupteur Krakie, à droite des phases, affiche sur ce poste seulement des propositions sans modèle de langue (doublons probables, définitions circulaires, termes définis sans définition). Elle propose, le BA décide : rien n'est retenu sans lui.

![Vue projetée : la carte des choses et des liens, le terme en discussion, les questions et leur couverture](img/fr/atelier-vue-projetee.png "La vue projetée : 1 la carte qui se construit, 2 le terme en discussion, 3 les questions, 4 les propositions en attente.")

- Vue projetée : « Ouvrir la vue projetée » l'ouvre dans une nouvelle fenêtre, à placer sur le second écran (« Plein écran » en bas à droite). On n'y trouve que du vocabulaire métier : la phase et le minuteur, la carte des choses et des liens retenus (trait plein : validé, pointillé : à valider, cadre ambre : en discussion), le terme ou la question à l'écran avec le total des votes (jamais de noms), les questions et leur couverture, et les propositions pas encore retenues, marquées « en attente ». Elle ne montre que le contenu de la séance projetée (rien des séances précédentes). Elle se relit en entier à chaque changement, au retour de l'onglet ou du réseau, et au moins toutes les 30 secondes ; « actualisé il y a N s » à côté de la pastille « en direct » indique l'âge de la dernière lecture. Les arrivées et les votes sont signalés par une courte animation, coupée si le système demande de réduire les animations.

![Vue participant : le terme en discussion, les réactions, le glossaire et les questions avec +1, le formulaire « Proposer »](img/fr/atelier-participant.png "La vue participant : 1 réagir au terme à l'écran, 2 voter +1, 3 proposer un terme ou une question, 4 suivre ses propositions.")

- Participants : chaque expert ouvre le projet avec un compte lecteur (voir « Partager un projet ») et arrive directement sur la vue participant. Il réagit au terme à l'écran (+1, d'accord, pas d'accord, pas clair, important), vote pour les termes et les questions qui comptent, propose un terme ou une question avec son prénom, et suit ses propositions : en attente du scribe, retenue, ou non retenue avec la raison. Il peut retirer un vote ou une proposition en attente. Tant que le BA n'a pas activé « Réactions pour tous », il réagit sans voir de total. Ses contributions ne modifient jamais le modèle : le scribe décide. Un éditeur peut afficher cette vue avec « Vue participant ».
- Restitution : la phase 6 affiche la synthèse (glossaire par statut, questions indispensables couvertes, points ouverts et responsables, première ontologie) et l'aperçu de la première page du compte rendu au format OntoForge. L'export Word, PDF et Google Docs est décrit plus bas (« Exporter une fiche de règle ou le compte rendu »).
- Direct : la pastille « En direct » indique des mises à jour instantanées ; pendant une coupure réseau elle passe à « Connexion… ». Si un mandataire ou une limite de connexions refuse le flux, l'écran passe à un relevé toutes les 2 secondes (« Direct (relevé toutes les 2 s) ») et retente le flux toutes les 3 minutes. Si le serveur ne répond pas à l'ouverture, l'écran réessaie seul (après 2 s, 5 s, puis toutes les 10 s) et propose « Réessayer ». Si un rechargement échoue ensuite, un bandeau prévient que les données sont peut-être périmées.
- Réactivité : vos gestes s'affichent tout de suite, sans attendre le serveur (déplacer un post-it, basculer une option, changer de phase, lancer le minuteur, ajouter un post-it ou une gommette). Un élément en cours d'enregistrement est discrètement pointillé ; si le serveur refuse (par exemple parce que vous n'avez plus la main), l'écran revient à l'état précédent, un message l'explique et le texte que vous aviez saisi vous est rendu.
- L'atelier reste neutre vis-à-vis de la cible : le choix Curiosity ou Neo4j disparaît de la barre pendant l'atelier, l'architecte le fait à la reprise.
- Pour l'architecte : chaque élément promu porte son origine dans `dcterms:source` (atelier, séance, phase, terme), sa définition dans `skos:definition` et un statut de revue ; les synonymes deviennent des `skos:altLabel`.

### Data Therapy : désaccords, participants, liens, Krakie {#data-therapy-ecrans}

Depuis L58, l'atelier suit le déroulé Data Therapy : cadrage, découverte et glossaire, brouillon du modèle, sources, règles métier, restitution. Les boutons à droite du fil des phases changent de vue : tableau, frise, glossaire, désaccords, sources, fiches de règle.

- **Participants et rôles.** En phase Cadrage, le panneau Participants donne à chaque personne un prénom, un rôle dans l'entreprise et un rôle dans l'atelier : expert métier, responsable des données, néophyte, pont sémantique, animateur. Des pastilles comparent la salle à la composition conseillée (deux experts, un responsable des données, un néophyte, un animateur). Au-delà de six personnes, un conseil s'affiche ; rien n'est bloqué.
- **Désaccords.** La vue Désaccords liste ce que Krakie repère sans IA : deux fiches du même nom, ou un synonyme d'un terme qui est le nom d'un autre. « Signaler » ajoute un désaccord entendu dans la salle : même mot avec une autre définition, ou deux mots pour la même chose. Les deux définitions sont côte à côte, avec leur auteur, les post-it d'origine et les fiches de règle qui citent ces termes. Le groupe choisit une des trois issues (touches 1, 2, 3) :
  - deux choses : chaque terme garde sa fiche et devient « à ne pas confondre avec » l'autre ; pour un même mot, un second terme porte l'autre sens ;
  - un seul sens : les deux mots deviennent synonymes, ou la définition choisie remplace l'autre ; les post-it, règles et points ouverts suivent le terme gardé ;
  - ne pas trancher : un point ouvert est créé avec un responsable et une échéance, et garde la provenance des termes.

  « Demander au groupe » met les deux mots et leurs définitions côte à côte sur l'écran projeté. Un désaccord signalé est gardé dans la séance : tout le monde le voit, il survit à la fermeture de l'onglet et au changement de scribe, et il part dans le .krk et le compte rendu. Si une définition manque, l'écran le dit et permet de l'écrire sur place. L'échéance d'un point ouvert s'affiche au format de la langue ; le responsable est laissé vide au départ.
- **Signaux d'alerte.** « Krakie, ton avis ? » repère, sans IA, les signaux d'alerte du framework : flèche sans verbe, objet fourre-tout, entité fantôme (seulement quand l'option « cycle de vie » de la séance est active), jargon technique, syndrome du tableur, le « comment » au lieu du « quoi », pivot manquant (une règle ou une source sans identifiant pivot) et tout est critique (au moins 3 fiches notées, toutes critiques).
- **Krakie sur le mur du participant.** Depuis L62, le participant voit Krakie en tête du mur : son avatar, la légende « Krakie participe à la séance » et son état. Silencieux, Krakie écoute et ne parle que si le scribe lui demande son avis. Discret, ses idées passent par le scribe, qui décide de ce qui arrive au mur. Actif, ses remarques s'affichent aussi en bulles, sous la légende, sans aucun prénom, et s'effacent au bout d'une minute. Quand la séance est en pause ou close, l'état le dit et les bulles disparaissent. Le participant ne voit ni le réglage du volume, ni « Krakie, ton avis ? », ni le bac « en attente » : ils restent au poste du scribe. Le badge « sans IA » rappelle que Krakie compte et compare sans modèle de langue (l'IA est éteinte par défaut).

![Mur du participant : Krakie en tête du mur, état « Actif », une remarque en bulle, et le bouton « Demander… » en bas à droite](img/fr/atelier-krakie-participant.png "Krakie sur le mur du participant : 1 la légende et l'état, 2 une bulle en mode actif, 3 « Demander… » dans la zone de l'atelier.")

- **Cadre du participant.** La vue participant rappelle la phase (« Phase n sur N », selon le déroulé de la séance), sa durée prévue et la question posée au groupe.
- **Mots du modèle.** Au survol, les statuts (entendu, défini, validé), « relation candidate » et « Promouvoir » s'expliquent en une phrase. Dans « Dans la salle », le chiffre à côté d'un prénom est son nombre de post-it au mur, visible du BA seulement.
- **Matrice des sources.** À côté de « Concepts couverts », l'écran compte les termes du glossaire pas encore triés (passeport ou tampon) : tant qu'il en reste, la phase n'est pas finie.

![Désaccords : deux définitions côte à côte, trois issues, point ouvert avec responsable et échéance](img/fr/atelier-desaccords.png "La vue Désaccords : 1 la liste, 2 les deux définitions, 3 les trois issues, 4 les points ouverts.")

- **Liens entre cartes.** Chaque post-it et chaque groupe a une poignée (une petite flèche au bord). À la souris, tirez-la jusqu'à la carte d'arrivée. Au doigt ou au clavier, touchez la poignée (ou appui long, ou Entrée, ou « Relier à… » dans le menu du post-it), puis touchez ou choisissez la carte d'arrivée ; Échap annule. Un champ s'ouvre au milieu du trait : tapez un verbe, puis Entrée. Échap laisse le lien « à nommer ». Un clic sur l'étiquette permet de renommer, d'inverser le sens ou de supprimer (Suppr au clavier). La flèche montre le sens, les traits suivent les cartes déplacées, et le survol met un trait en évidence. Les participants peuvent aussi relier deux cartes ; ils ne modifient que leurs liens.

![Lien nommé « dépend de » entre deux post-it, sur le mur du BA](img/fr/atelier-lien-nomme.png "Un lien entre deux post-it, nommé au milieu du trait.")

- **Astuces de l'animateur.** Si l'option animateur est allumée dans les réglages de Krakie (éteinte par défaut) et que Krakie n'est pas en silencieux, une astuce peut s'afficher sous la consigne, au poste du scribe seulement : la question naïve, le test de la phrase, le passeport ou le tampon (seulement si l'option « cycle de vie » de la séance est allumée), une pause… Chaque astuce dit pourquoi elle arrive maintenant. Il en vient une au plus toutes les trois minutes. « Fait » l'écarte jusqu'à la phase suivante, « Plus tard » la masque.
- **Krakie avec IA.** L'IA est éteinte par défaut ; l'atelier reste complet sans elle. Une fois activée pour le projet dans les réglages de Krakie, le panneau de Krakie propose quatre rôles, à la demande : définitions, questions « et si ? », post-it manquants, brouillon de synthèse. Rien ne part avant le clic. Les propositions arrivent dans le bac « en attente », signées « Krakie (IA) » et marquées « avec IA ». Le panneau dit ce qui a été envoyé (nombre de termes, de post-it…) et à quel fournisseur : des textes métier seulement, jamais un prénom ni un compte. Seul le propriétaire du projet active ou coupe l'IA (décision du 07/12) ; pour un autre éditeur, l'interrupteur reste visible mais grisé, avec « Demandez au propriétaire du projet ». Chaque activation ou désactivation est inscrite au journal d'activité avec le compte. Les fiches de règle d'un niveau de classification exclu (confidentiel et restreint par défaut, réglable dans les réglages de Krakie), leurs termes et ceux de la matrice des sources du même niveau ne partent jamais ; le panneau compte ce qui a été retenu. L'IA est limitée à 100 appels par jour et par projet.
### Séance : déroulé, pause, clôture, instantanés, cycle de vie {#seance-deroule-pause}

Depuis L60, chaque séance a son déroulé et son état. Le bouton « Séance » de la barre ouvre les réglages de la séance (onglets Déroulé, Options, Instantanés) ; le crayon au bout du fil des phases ouvre directement le déroulé.

- **Déroulé souple.** Partez d'un modèle (« Atelier complet » : les six phases, environ trois heures ; « Cartographie des concepts » : cadrage, découverte, modélisation, restitution ; « Express » : la même chose en une heure), puis ajustez : activer ou désactiver une phase, changer sa durée, la renommer, la déplacer (glisser la poignée, ou flèches haut et bas sur la poignée au clavier), ajouter jusqu'à trois phases personnalisées avec leur consigne. « Enregistrer le déroulé » applique le tout. Les six phases du framework restent dans la liste : on les désactive, on ne les supprime pas. La phase en cours ne se désactive pas (changez de phase d'abord). Le fil des phases, « Phase n sur N », les minuteurs, la vue projetée et la vue participant suivent le déroulé ; on passe d'une phase à l'autre librement, aucune n'est bloquante. Dans une phase personnalisée, sa consigne remplace le guide de la phase.
- **Pause de la séance et pause du minuteur.** « Pause du minuteur » arrête seulement l'horloge de la phase : tout le monde continue d'écrire. « Mettre la séance en pause » arrête l'écriture des participants (post-it, gommettes, liens, propositions, votes) avec un message facultatif ; un bandeau « Séance en pause » s'affiche chez eux, les champs sont grisés avec l'explication, et la vue projetée affiche « Séance en pause ». Le scribe garde la main. « Reprendre la séance » rouvre tout.
- **Clôturer la séance.** Une confirmation résume la séance (phase atteinte, termes nés dans la séance, questions, fiches, points ouverts, désaccords encore ouverts). Une fois close, la séance est en lecture seule pour tout le monde, scribe compris, et un instantané de clôture est enregistré. Le compte rendu reste disponible. « Rouvrir la séance » la remet en cours.
- **Instantanés.** « Instantané » enregistre une photo de la séance (mur, glossaire, fiches de règle, désaccords), avec un libellé facultatif. L'onglet Instantanés les liste ; « Consulter » les ouvre en lecture seule, sans prénom. 20 par séance au plus ; l'instantané de clôture ne se supprime pas.
- **Cycle de vie des concepts (option de la séance, éteinte par défaut).** Tous les concepts n'ont pas de cycle de vie : l'option s'allume dans l'onglet Options quand l'atelier doit décrire les états d'un concept et les transitions entre eux. Allumée, elle ajoute un volet « Cycle de vie » sur la fiche d'un terme promu (états dans l'ordre, transitions nommées par un verbe), la frise d'événements, et le signal « entité fantôme » sur un terme promu en classe qui n'a pas de cycle de vie. Éteinte, rien de tout cela n'apparaît, pas plus que les questions « passeport ou tampon » (fiche du terme, astuces de Krakie, consigne de la découverte) : la fiche du terme garde seulement la décision « Concept ou attribut ? ». Les cycles et les réponses déjà saisis sont gardés, seulement masqués, et reviennent si l'option est rallumée.
- **Marqueur ≠.** Sur la vue projetée et la vue participant, un terme ou une carte du mur en désaccord ouvert porte un « ≠ », avec sa légende, sans prénom ni motif. Il disparaît quand le désaccord est tranché.

![Réglages de la séance : modèles, phases à activer, réordonner, durées, phase personnalisée et sa consigne](img/fr/atelier-deroule.png "Le déroulé de la séance : 1 les modèles, 2 la poignée pour déplacer, 3 durée et interrupteur, 4 une phase personnalisée et sa consigne.")

![Vue participant pendant une pause de la séance : bandeau et champs grisés avec l'explication](img/fr/atelier-pause-participant.png "La séance en pause vue d'un participant.")

![Fiche d'un terme promu avec son cycle de vie : états dans l'ordre et transitions nommées](img/fr/atelier-cycle-de-vie.png "Le volet Cycle de vie, visible quand l'option de la séance est active.")

### Demandes des participants : pause, clarification, main levée {#demandes-participants}

Depuis L61, un participant peut, sans interrompre à voix haute, demander une pause, une clarification ou la parole. Trois mots à ne pas confondre : **demander la parole** (lever la main) ; **pause de la séance** (geste du scribe : tout le monde arrête d'écrire) ; **pause du minuteur** (l'horloge de la phase seule).

- **Côté participant.** Le bouton « Demander… », discret, en bas à droite de la zone de l'atelier (jamais sur le menu de gauche de l'application, replié ou ouvert ; en bas à gauche sur téléphone, au-dessus de la barre d'onglets), ouvre un petit panneau à trois gros choix : « Une pause », « Une clarification », « Lever la main ». On choisit le sujet (le sujet affiché par le scribe est proposé d'abord, puis les termes, les groupes et les post-it du mur, les règles, ou « Sujet libre ») et on peut ajouter un mot de 120 caractères au plus (compteur sous le champ). Une clarification demande un sujet ou un mot. La demande montre son avancement : Envoyée, Prise en compte, Traitée (ou « Vous avez la parole », ou « Écartée ») ; « Annuler » la retire. Une demande par type à la fois.
- **Séance en pause ou close.** Pendant une pause de la séance, on peut encore demander : le choix « Une pause » devient « La reprise ». Quand la séance est close, le bouton affiche « Demandes fermées » et le panneau explique pourquoi.
- **Côté scribe.** Une pastille « Demandes » avec le nombre en attente s'ajoute à la barre de séance ; un message discret (sans son) annonce une nouvelle demande. Le volet « Demandes » liste les demandes, les plus urgentes d'abord (pause, parole en cours, clarifications, puis mains levées dans l'ordre d'arrivée), avec un filtre par type. Actions : « Prendre en compte », « Traitée », « Écarter », « Donner la parole » (une seule personne à la fois) et, sur une demande de pause, « Mettre la séance en pause » en un geste (« Reprendre la séance » sur une demande de reprise). Une demande de pause n'arrête rien d'elle-même : seul le scribe décide. Le scribe voit le prénom quand le participant l'a déjà donné et qu'il figure dans la liste des participants de la séance.
- **Vue projetée.** Un bandeau sobre dans le pied de page, sous le mur, donne seulement les nombres (« 2 mains levées · 1 demande de pause ») et le sujet de la parole en cours ; jamais de prénom, de compte ni de texte libre : le mot d'un participant n'est lu que par le scribe (D-L61-07). Quand une clarification attend depuis plus de 3 minutes, le bandeau l'ajoute (« une clarification attend depuis 3 min ») et Krakie propose une astuce au scribe si son rôle d'animateur est actif.

![Vue participant : le panneau « Demander… », trois choix, le sujet et un mot pour le scribe](img/fr/atelier-demandes-participant.png "Le panneau « Demander… » d'un participant : les trois choix, le sujet, le mot facultatif et son compteur.")

![Poste du scribe : le volet « Demandes », la demande de pause en tête et « Mettre la séance en pause »](img/fr/atelier-demandes-volet.png "Le volet « Demandes » du scribe, filtré par type, avec les actions de chaque demande.")

![Vue projetée : bandeau « 1 main levée » dans le pied de page, sous le mur](img/fr/atelier-demandes-projection.png "La vue projetée : seulement des nombres, aucun prénom.")

### Portée d'une règle {#portee-regle}

La fiche de règle a une rubrique « Portée de la règle » : elle dit où la règle pourra s'exécuter une fois le modèle transposé. Deux choix, chacun par boutons radio (flèches du clavier) :

- **Nature** : structurelle (forme des données : présence obligatoire, liste de valeurs, valeur fixe sur une seule entité) ou métier (valeur calculée par « devient », comparaison de valeurs, plusieurs entités).
- **Données nécessaires** : « le lot en mémoire suffit » (le connecteur peut la contrôler pendant le chargement : propriétés à l'ajout, liens et cardinalités après les liens) ou « il faut le graphe déjà chargé » (d'autres sources comprises : requête après chargement).

OntoForge propose une valeur d'après les lignes SI / ET SI / ALORS et les deux sources de la fiche, avec ses raisons, et l'exécution conseillée (dans le connecteur, ou par requête après chargement ; l'API de requête Curiosity reste à vérifier). La suggestion est encadrée en pointillé ; « Reprendre la suggestion » remplit les axes encore vides, « Effacer la portée » remet tout à choisir. Le choix final est le vôtre, puis « Enregistrer ». La portée ne compte pas encore dans la complétude de la fiche (décision D-L64-02 à confirmer) et ne change pas le connecteur généré : c'est un guide. Elle figure dans l'export RuleCard JSON, la fiche et le compte rendu Word et PDF (colonne « Portée » ; une valeur non choisie y apparaît « suggéré, à confirmer »), les instantanés et l'archive `.krk`.

### Exporter une fiche de règle ou le compte rendu {#exporter-fiche-et-compte-rendu}

Depuis la restitution (phase 6), choisissez le format (Word, PDF, Google Docs), le document (compte rendu de la séance, ou toutes les fiches de règle) puis « Exporter ». Une fiche seule s'exporte aussi par l'API (voir `api.md`, « Exports de l'atelier »).

- **Fiche de règle** : même structure que la Rule Capture Sheet du framework (identité, résumé, énoncé, logique SI / ET SI / ALORS, sources, justification et criticité, remarques). La sévérité et la classification sont des cases à cocher. Une fiche incomplète porte la mention BROUILLON (bandeau avec les champs manquants, filigrane sur le PDF). Une règle sans source connue est signalée « Data Gap ».
- **Compte rendu** : cadrage, glossaire, modèle esquissé (relations sujet, verbe, objet), matrice des sources et Data Gaps, règles, points ouverts, décisions (points résolus, arbitrages concept ou attribut, éléments portés au modèle), couverture des questions de compétence. L'écran exporte tout le projet ; l'API prend `scope=session` par défaut (seulement ce qui vient de la séance) et `scope=project` pour tout.
- **Gabarit OntoForge** : par défaut, mot-symbole OntoForge, couleurs sobres, pied de page « Généré par OntoForge », langue de l'interface. Le bouton « Votre logo » téléverse un logo (PNG, JPEG ou SVG, 512 Ko au plus) propre au projet ; le pied de page, les couleurs (API) et la langue (fr ou en) se règlent aussi. Le logo est contrôlé par son contenu et ré-encodé en PNG sur le serveur : un SVG avec script, image distante ou entité externe est refusé ou nettoyé.
- **Google Docs** : OntoForge ne se connecte pas à Google. Exportez en Word puis, dans Google Docs, Fichier > Ouvrir > Importer. Les numéros de page et les cases à cocher (des symboles) sont prévus pour suivre ; l'import dans Google Docs n'a pas été essayé ici (À VÉRIFIER).
- Tout ce que vous saisissez est écrit comme du texte : `<b>`, `=SOMME(...)` ou `{ MERGEFIELD }` apparaissent tels quels dans le document, sans effet.

## 6. Conformité OWL {#conformite-owl}

Écran Conformité OWL (bouton « Revérifier ») :

- Profils : OWL 2 DL, EL, QL, RL (et RDFS) : chacun est conforme ou non, avec les raisons des écarts.
- Constats : `error`, `warning`, `info`, avec code, message, sujet et référence de spécification (Structural Specification, Mapping to RDF). Codes W01–W07 (règles OWL 2 DL) et BP01–BP28 (bonnes pratiques : labels manquants, cycles de hiérarchie, nommage…). Un filtre texte permet de retrouver un code ou un sujet.

Exemple : l'exemple *trap* est conforme OWL 2 DL « sous réserve de la fermeture d'import PROV-O » (l'import n'est pas résolu hors ligne, voir BP05).

![Écran Conformité OWL : profils DL, EL, QL, RL, RDFS et liste des constats](img/fr/conformite-profils.png "Les profils OWL 2 et les constats ; 1 la carte HermiT.")

### Bonnes pratiques : fiche, dépréciation, versions {#bonnes-pratiques-fiche-versions}

Depuis L49, l'écran Conformité ajoute trois cartes et neuf constats de bonnes pratiques (BP08 à BP16). Ce sont des avertissements ou des informations : ils ne bloquent ni le profil OWL 2 DL ni la génération.

- Complétude des fiches : chaque classe et chaque propriété reçoit un score (0 à 100 %). Il compte les libellés fr et en (`rdfs:label` ou `skos:prefLabel`), la définition (`skos:definition` ou `rdfs:comment`), l'auteur (`dcterms:creator`), la source (`dcterms:source`), le statut de revue (`vs:term_status` : `unstable`, `testing`, `stable`, `archaic`) et, pour une propriété fonctionnelle, transitive ou autre, une justification (`skos:editorialNote`). Le score de l'ontologie est la moyenne des fiches ; la carte liste les moins complètes.
- Fiche dans l'éditeur : dans l'inspecteur du graphe et dans la vue liste, la section « Fiche » affiche le score et ce qui manque. Elle permet de saisir définition, auteurs, source, statut et justification (plusieurs valeurs séparées par « ; »).
- Déprécier au lieu de supprimer : le bouton « Déprécier » pose `owl:deprecated true`, le statut `archaic` et, si vous choisissez un remplaçant, `dcterms:isReplacedBy`. L'entité reste dans l'ontologie (les données existantes gardent leur IRI), barrée dans le graphe et les listes. À l'analyse, le constat A03 est à arbitrer : par défaut l'entité n'est pas générée. Exclure une classe emporte les relations et attributs non dépréciés qui la visent, que leurs extrémités soient déclarées (domaine, portée) ou déduites (restrictions, shapes, inverse : constat O02). A03 les liste (« Exclure entraîne la perte de… ») et leur constat de base passe en `lost`. Si l'exclusion ne retire qu'une partie des extrémités (portée en union, plusieurs domaines), la perte est partielle : A03 la note « En partie », le reste est généré et le constat ne change pas de niveau. « Garder avec drapeau » génère l'entité marquée `[DÉPRÉCIÉ]` : commentaire `<summary>` de `Schema.cs` et commentaire de l'arête dans `Edges.cs` (Curiosity) ; commentaires `// [DÉPRÉCIÉ]` de `schema.cypher` et `ingest.cypher`, mention dans `README-neo4j.md` et stéréotype `<<deprecated>>` de `model.mmd` (Neo4j). Le rapport de transposition a une section « Entités dépréciées » (remplaçant, traitement, pertes). Les shapes SHACL d'une classe ou d'une propriété dépréciée sont désactivées (`sh:deactivated true`), même si elle est gardée avec drapeau, car la génération des shapes ne dépend pas de la cible. Pour la valider quand même, retirez `sh:deactivated` dans l'écran Fichiers. « Ne plus déprécier » annule.
- En-tête de l'ontologie : titre et objectif (fr, en), version (`owl:versionInfo`), IRI de version (`owl:versionIRI`), dates de création et de modification, auteurs, contributeurs, vocabulaires réutilisés (`dcterms:references`), mots-clés (`dcterms:subject`), sources et licence (`dcterms:license`). Tout est repris à l'export Turtle.
- Versions de l'ontologie : la carte compare l'état courant à la dernière version enregistrée et propose un numéro SemVer. Majeure si une classe, une relation, un attribut ou un datatype est retiré, ou si un axiome qui les définit change (hiérarchie, domaine, portée, caractéristiques, restrictions, clés…) ; mineure pour un ajout (classe, relation, attribut, datatype, individu), les libellés, définitions, commentaires et dépréciations ; correctif pour les autres annotations et l'en-tête. « Enregistrer la version » pose `owl:versionInfo`, `owl:versionIRI` (IRI de l'ontologie suivie de `/1.2.0`), `owl:priorVersion` et `dcterms:modified`, puis garde la note de version générée dans l'historique. Annuler l'enregistrement (Ctrl+Z dans l'éditeur, ou Annuler) retire les annotations et la version de l'historique, qui peut être réenregistrée ; Rétablir la remet. Sans changement depuis la dernière version, l'écran ne propose pas de niveau et l'enregistrement reste désactivé tant que vous ne saisissez pas de numéro. Un numéro saisi plus faible que le niveau des changements est accepté, mais signalé dans la note. Les 30 dernières versions sont gardées.

Constats : BP08 définition manquante · BP09 auteur, source ou statut manquant (une seule ligne si aucune entité n'en a) · BP10 statut inconnu, ou entité dépréciée de statut stable ou testing · BP11 caractéristique sans justification · BP12 dépréciée sans remplaçant, remplaçant introuvable ou lui-même déprécié · BP13 entité dépréciée encore utilisée en domaine, portée ou restriction · BP14 `owl:versionInfo` absent ou hors SemVer · BP15 `owl:versionIRI` égale à l'IRI de l'ontologie, ou numéro de version dans l'espace de noms des termes · BP16 en-tête incomplet.


#### Contrôles de conception : BP17 à BP28 {#controles-de-conception}

Depuis L64e, douze contrôles de conception complètent BP01 à BP16. Ils s'affichent dans l'écran Conformité comme les autres bonnes pratiques, sans nouvel écran : avertissement ou information, jamais une erreur bloquante (D-L49-01), et sans effet sur le profil OWL 2 DL ni sur la génération. Chaque message explique le défaut et, quand la correction est sans risque, la propose ; le catalogue OOPS! (`oops.linkeddata.es/catalogue.jsp`) décrit les pièges P05, P13, P19, P25, P26 et P27. P06 (cycle de classes) et P11 (domaine ou portée manquants) restent couverts par BP03 et BP02. Pour BP26, un seul enfant n'est jamais une exigence de SKOS ni d'OWL ; BP27 et BP28 sont de vrais écarts à la SKOS Reference (S14, S27), signalés comme tels mais non bloquants. Les sévérités sont proposées à Jerem (D-L64-03).

| Code | OOPS!/source | Intitulé | Sévérité | Correction sûre | Pourquoi |
|---|---|---|---|---|---|
| BP17 | P25 | Propriété déclarée inverse d'elle-même | avertissement | oui : déclarer symétrique | Une propriété égale à sa propre inverse est symétrique (SS §9.2.11 ; contenu non relu). |
| BP18 | P26 | Inverse d'une propriété symétrique ou transitive | avertissement (symétrique), information (transitive) | non | L'inverse d'une symétrique lui est équivalente ; celle d'une transitive est transitive donc non simple (SS §11.1, §11.2 ; contenu non relu). |
| BP19 | P05 | Inverses dont domaine et portée ne se recoupent pas | avertissement | non | Intersection, pas incohérence, sauf classes disjointes (alors aucune valeur possible). |
| BP20 | P27 | Équivalence de propriétés douteuse | information (heuristique) | non | Domaines ou portées disjoints, ou symétrique contre asymétrique. |
| BP21 | P19 | Plusieurs domaines ou portées | avertissement | non | Plusieurs axiomes de domaine se cumulent en intersection (SS §9.2.5). |
| BP22 | P13 | Propriétés objet sans inverse déclarée | information (une ligne groupée) | non | Pas une erreur : OWL 2 exprime l'inverse sans la nommer. |
| BP23 | SRC-04 | Union de classes en domaine ou en portée | information | non | Souvent une super-classe commune manquante. |
| BP24 | SRC-04 | Restriction « min 0 » | avertissement | oui : supprimer | Tautologie, conséquence de la sémantique (SS §8.3.1 objet, §8.5.1 données). |
| BP25 | SRC-04 | Restriction « only » qui répète la portée | information | oui : supprimer | Seule la portée se répète ; un domaine n'est jamais répété par une restriction de classe. |
| BP26 | SRC-05 | Taxinomie : un seul enfant | information | non | Conseil de méthode, pas une exigence de SKOS ni d'OWL. |
| BP27 | SRC-05 | SKOS : plusieurs prefLabel pour une langue | avertissement (écart à la norme) | non | Condition d'intégrité S14 (§5.4). |
| BP28 | SRC-05 | SKOS : related entre concepts liés par broaderTransitive | avertissement (écart à la norme) | non | Condition d'intégrité S27 (§8.4). |

### Raisonner avec HermiT {#raisonner-avec-hermit}

Le bouton « Raisonner avec HermiT » (écran Conformité, étape Vérifier) lance le raisonneur OWL 2 DL HermiT 1.3.8 sur l'ontologie du projet. La carte de résultats affiche :

- un badge Cohérente ou Incohérente. Si l'ontologie est incohérente, HermiT ne donne pas de justification. OntoForge propose seulement des pistes à vérifier (individu rangé dans deux classes disjointes, y compris par le domaine ou la portée d'une propriété, `sameAs` contre `differentFrom`). Une incohérence due à une cardinalité, une propriété fonctionnelle ou une clé `owl:hasKey` n'a pas de piste : la carte le dit. Pour une justification minimale, utilisez « Explain inconsistent ontology » de Protégé ;
- les classes insatisfiables, c'est-à-dire équivalentes à `owl:Nothing` : elles ne peuvent avoir aucune instance. Un clic sur l'une d'elles ouvre l'éditeur, où toutes les classes insatisfiables sont en rouge (même rendu qu'une opération refusée) jusqu'à la fermeture du bandeau ;
- les inférences utiles : sous-classes absentes de l'ontologie et déduites d'une définition (`equivalentClass`), et classes équivalentes. « Ajouter au modèle » écrit la relation `subClassOf` par une opération annulable (annuler le dernier ajout, ou Annuler dans l'éditeur) ; une équivalence se déclare dans l'éditeur de fichiers, l'éditeur graphique n'a pas d'opération pour elle. Une sous-classe qui ne fait que découler d'une équivalence inférée (C ⊑ B déclaré, A ≡ B inféré) n'est pas reproposée sous la forme C ⊑ A. Une classe inférée équivalente à `owl:Thing` fait l'objet d'un avertissement ;
- les individus reclassés : types nouveaux déduits pour un individu.

![Carte HermiT : ontologie cohérente, classe insatisfiable, inférences utiles et individu reclassé](img/fr/hermit-resultats.png "Résultats de HermiT : 1 cohérence, 2 classe insatisfiable, 3 inférences ajoutables au modèle, 4 individu reclassé.")

![Éditeur graphique où la classe insatisfiable Chimère est entourée en rouge, avec un bandeau d'alerte](img/fr/hermit-classe-rouge.png "La classe insatisfiable (2) en rouge dans l'éditeur, avec le bandeau (1).")

La carte indique la durée et la version de HermiT. Le calcul tourne dans un sous-processus Java limité à 30 s et 1 Go de mémoire (variables `ONTOFORGE_HERMIT_TIMEOUT`, `ONTOFORGE_HERMIT_MAX_MB`). Au-delà, il est interrompu et aucun résultat n'est retenu.

![Krakie en forgeronne pendant le calcul de HermiT : « HermiT raisonne… (jusqu'à 30 s) »](img/fr/krakie-forgeronne.png "Pendant le calcul, Krakie forge.")

Si l'ontologie sort d'OWL 2 DL (voir les profils), un avertissement s'affiche et HermiT est quand même lancé. Le résultat est alors indicatif, car HermiT peut ignorer des axiomes qu'il ne comprend pas. Hors OWL 2 DL, il peut aussi refuser l'ontologie (par exemple une propriété transitive dans une cardinalité) : la carte affiche alors son message d'erreur.

Les `owl:imports` ne sont pas suivis : HermiT raisonne sur le seul contenu du projet et un avertissement les liste. Sans Java ou sans `owlready2`, l'écran affiche la marche à suivre (réponse 501).

**Ce que HermiT garantit.** Pour une ontologie OWL 2 DL, la cohérence, l'insatisfiabilité et les subsomptions déduites sont correctes et complètes selon la sémantique directe d'OWL 2, pour le contenu du projet (sans les ontologies importées).

**Ce qu'il ne garantit pas.**

- Il raisonne en monde ouvert : une information absente n'est pas une erreur. Une classe `Voiture` avec une restriction `someValuesFrom` sur `aPourMoteur` n'est pas « violée » par une voiture sans moteur connu ; on ne sait simplement pas encore.
- Il n'y a pas d'hypothèse de noms uniques : deux noms d'individus ne désignent pas forcément deux individus différents, et une cardinalité maximale ne déclenche une incohérence que si les individus sont déclarés différents.
- Il ne valide pas des données comme le fait SHACL. Pour contrôler que des données respectent un modèle (champs obligatoires, valeurs, formats), utilisez l'écran SHACL.
- Il ne dit rien de ce que la transposition vers un property graph perd : voir l'écran Analyse.

Krakie propose le même raisonnement : « raisonne », « vérifie la cohérence », « run the reasoner », « check consistency ». Elle lance HermiT et résume le résultat, avec un bouton pour ouvrir la carte détaillée.

## 7. Éditeur de fichiers {#editeur-de-fichiers}

Écran Fichiers (étape *Concevoir*) : un éditeur façon IDE pour modifier directement les fichiers du projet.

![Éditeur de fichiers : arborescence, fichier onto.ttl en Turtle coloré, panneau Problèmes](img/fr/fichiers-editeur.png "L'éditeur de fichiers : 1 l'arborescence, 2 le texte Turtle, 3 le panneau Problèmes.")

- Arborescence à gauche : `onto.ttl` (ontologie en Turtle), `shapes.ttl` (SHACL), `decisions.json` (arbitrages), puis, en lecture seule (cadenas), les fichiers générés de la cible courante (Schema.cs, `*.cypher`, `schema.graphql`, rapport…). Un fichier généré affiche un bandeau « modifiez l'ontologie ou les décisions » : on change la source, puis on régénère.
  ![Fichier généré en lecture seule : bandeau « modifiez l'ontologie ou les décisions, puis régénérez »](img/fr/fichiers-genere.png "Un fichier généré est en lecture seule : 1 le bandeau, 2 le cadenas dans l'arborescence.")
- Onglets au centre ; un point orange signale un fichier modifié mais pas encore appliqué. En bas, le panneau Problèmes (repliable) ; un clic sur un problème amène le curseur à la ligne. La barre d'état donne la ligne, la colonne, le format et l'état de validation.
- Éditeur (CodeMirror 6) : coloration Turtle, JSON, C#, Cypher, GraphQL ; numéros de ligne, repli de code, accolades et parenthèses mises en correspondance, Ctrl+F rechercher, Ctrl+H remplacer, Ctrl+D occurrence suivante, Alt+clic pour plusieurs curseurs. Le thème suit le thème clair ou sombre de l'application.
- Validation en direct (environ une demi-seconde après la dernière frappe) : les erreurs de syntaxe sont soulignées en rouge avec leur ligne et leur colonne ; les avertissements de conformité OWL 2 et de bonnes pratiques sont rattachés à la ligne du sujet ; pour les shapes, une méta-validation SHACL (shacl-shacl) s'ajoute. Seule une syntaxe invalide empêche d'appliquer.
  ![Erreur de syntaxe Turtle soulignée en rouge dans l'éditeur et listée dans le panneau Problèmes](img/fr/fichiers-diagnostic.png "Une erreur de syntaxe : 1 soulignée dans le texte, 2 listée avec sa ligne et sa colonne.")
- Autocomplétion (Ctrl+Espace ou en tapant) : préfixes déclarés, classes et propriétés du projet (par nom local ou par libellé), mots-clés Turtle, termes OWL, RDFS, XSD et SHACL (`sh:path`, `sh:datatype`…).
- Appliquer (bouton ou Ctrl+S) : un aperçu côte à côte s'ouvre avec le résumé « +N triplets / −M triplets » calculé par le serveur. On confirme, et le projet est remplacé. Les écrans graphe, vue liste et shapes reflètent aussitôt le changement. Si l'import réécrit une partie de votre texte (par exemple une disjonction n-aire éclatée en paires), l'aperçu indique « N triplet(s) de votre texte réécrits de façon équivalente » avec le détail avant / après. Une application qui change le modèle est annulable : bouton « Revenir à la version précédente », ou annulation depuis l'éditeur graphique (même historique). Un changement de commentaires ou de mise en forme seul est enregistré sans toucher au modèle et n'est pas annulable.
  ![Aperçu avant application : résumé « +3 triplets / −0 triplets » et vue côte à côte des modifications](img/fr/fichiers-diff.png "Avant d'appliquer : 1 le résumé en triplets, 2 la comparaison côte à côte.")
- Si le projet a changé ailleurs pendant l'édition (autre écran, annulation…), l'application est refusée avec un avertissement : garder son édition, recharger la version du projet ou écraser.
- Commentaires et mise en forme : si votre texte donne exactement le même graphe RDF que le projet, il est conservé tel quel, commentaires `#` compris, et l'aperçu annonce « vos N lignes de commentaire sont conservées ». Si l'import réécrit une partie du texte, le fichier est réécrit sous forme normalisée et l'aperçu avertit « N ligne(s) de commentaire seront supprimées ». Le texte conservé reste affiché tant que le projet n'est modifié que depuis cet écran : une modification faite ailleurs (graphe, Krakie, annulation) le remplace par la forme normalisée, avec une note qui chiffre les commentaires supprimés ; si l'annulation ramène le même graphe, votre texte revient. Sans préfixe pour l'espace de noms de l'ontologie, un préfixe est ajouté d'après son IRI. Les littéraux numériques peuvent être réécrits sous forme canonique (`"01"^^xsd:integer` devient `1`).
- Krakie : le bouton « Demander à Krakie » propose « Explique ce bloc » (sélection ou ligne courante) et « Corrige cette erreur » (erreur la plus proche du curseur).
- Mobile : l'écran est en lecture seule (consultation).

## 8. SHACL {#shacl}

L'écran SHACL (L17) a deux onglets : les shapes et la validation. L'entrée « Shapes » (Concevoir) ouvre le premier, l'entrée « SHACL » (Vérifier) le second.

Liste des shapes. Recherche, groupes par classe cible (avec son icône), nombre de contraintes, état de validation (pas validée / OK / n violations).

Détail d'une shape. Titre lisible, IRI compacte, « S'applique à chaque … », shape fermée ou ouverte, sévérité. Une grille aligne, pour chaque propriété : libellé et CURIE, cardinalité en clair, type ou classe, autres contraintes en puces (motif, plage, longueur, liste, nodeKind…), sévérité, message.

![Écran Shapes : liste des shapes par classe cible et détail de la shape Ordre de réparation](img/fr/shapes-liste.png "Les shapes : 1 la liste par classe cible, 2 le bouton de génération depuis l'ontologie.")

Édition en ligne. Vous modifiez la cardinalité (préréglages ou valeurs libres), le type ou la classe, la sévérité, le message, le caractère fermé, et vous ajoutez ou supprimez une propriété (celles de la classe d'abord). Une barre « Modifications non enregistrées » enregistre le tout. Les messages sont édités dans la langue de l'interface. Les contraintes motif, plage et liste sont lisibles mais pas encore éditables en ligne.

Générer depuis l'ontologie. Un diff montre d'abord les ajouts (nouvelles shapes, contraintes ajoutées aux shapes existantes) ; les shapes sans contrainte (types, collections) sont écartées et comptées. Appliquer les intègre au brouillon, puis Enregistrer. L'aperçu utilise `dry_run` : rien n'est enregistré avant (voir `api.md`). La génération indique « ce qu'elle ne reproduit pas à l'identique » (un axiome OWL n'est pas une contrainte SHACL).

![Diff de la génération de shapes : nouvelles shapes et contraintes proposées, avant application](img/fr/shapes-generation.png "La génération de shapes montre d'abord un diff : rien n'est enregistré avant Appliquer.")

Valider un fichier de données RDF. Onglet dédié : déposez ou choisissez un fichier. Le contrôle se fait contre les shapes du projet, sans inférence par défaut (décision D-034). Les violations sont groupées par shape puis par nœud, avec le type de contrainte en clair ; Ouvrir la shape la sélectionne et surligne la contrainte. Avec `automaint-data.ttl`, 4 violations en 3 shapes sont attendues.

![Validation SHACL d'un fichier de données : 4 violations groupées par shape et par nœud](img/fr/shacl-validation.png "Validation d'un fichier de données : les violations sont groupées par shape puis par nœud.")

Krakie. Bouton dans l'en-tête de la shape, suggestions (« Ajoute une contrainte… », « Explique cette shape »), « Pourquoi cette violation ? » sur chaque ligne de violation.

Les shapes enrichissent ensuite la transposition (propriété obligatoire, scalaire, énumération, motif, validations) ; un conflit OWL/SHACL devient un constat S01.

## 9. Analyse & arbitrage {#analyse-arbitrage}

![Écran Analyse & arbitrage pour la cible Curiosity : compteurs, barre de progression, groupes de constats par règle et par racine de hiérarchie](img/fr/analyse-synthese.png "L'analyse : 1 le bouton Accepter toutes les recommandations, 2 la synthèse, 3 un groupe de constats par racine de hiérarchie.")

1. Choisir la cible (Curiosity ou Neo4j) en haut ; Réanalyser relance le moteur.
2. Synthèse : « transposés automatiquement », « à arbitrer », « perdus ou à risque », « arbitrés », « restants », avec une barre verte / orange / rouge.
3. Constats regroupés par règle (identifiant `C07`, titre, nombre de constats, progression `0/3 arbitrés`, option recommandée), et par racine de hiérarchie pour l'héritage (voir « Arbitrer par branche »). Les groupes Perdus puis À arbitrer sont en tête ; les constats `auto` sont repliés. Filtre texte et case « Restants seulement ».
   ![Un constat perdu ouvert : sa justification, deux options avec leur impact et la recommandation pour Curiosity](img/fr/analyse-constat.png "Un constat ouvert : 1 la justification, 2 les options et leur impact, 3 la recommandation.")
4. Décider :
   - « Appliquer la recommandation à toute la règle » : une seule décision groupée (`"<règle>:*"`) ;
   - déplier la règle pour arbitrer constat par constat : chaque constat montre le sujet, la justification et les options avec leur impact ;
   - « Accepter toutes les recommandations » en haut, puis affiner.
5. Tant que vous n'avez pas décidé, la recommandation est appliquée : le modèle et les exports sont toujours complets, mais les points `review` et `lost` restent signalés dans le rapport.

![Une racine de hiérarchie : les règles d'héritage et leur option recommandée, un champ pour la raison et le bouton qui décide toute la branche](img/fr/analyse-branche.png "Une branche : 1 l'option recommandée de chaque règle, 2 la raison en une ligne, 3 le bouton qui décide toute la branche.")

![Analyse après avoir appliqué la recommandation à une règle entière : les compteurs d'arbitrés ont avancé](img/fr/analyse-regle-appliquee.png "Après « Appliquer la recommandation à toute la règle » : 1 les compteurs avancent.")

Les décisions sont enregistrées dans le projet par cible et rejouées à chaque ré-analyse : modifier l'ontologie ne fait pas perdre les choix déjà faits (les identifiants de constat sont stables : `<règle>:<IRI du sujet>`). Une décision vers une option inexistante pour la cible est ignorée et signalée (G02).

La cible Neo4j propose souvent d'autres recommandations (par exemple multi-labels pour l'héritage, `UNIQUE` / `NODE KEY` pour les clés) :

![Analyse pour la cible Neo4j : d'autres recommandations, par exemple multi-labels pour l'héritage](img/fr/analyse-neo4j.png "La même analyse pour la cible Neo4j.")

Chaque règle est expliquée, avec exemple OWL et transposition par cible, dans [`regles.md`](regles.md). Le bouton Expliquer d'un constat demande à l'assistant de rédiger une explication (repli déterministe sans LLM).

### Constats sans choix à faire {#constats-sans-choix}

Quand il n'y a rien à choisir, l'outil ne vous le demande pas : le constat passe en « automatique » et n'est plus compté dans « à arbitrer ». C'est le cas quand l'option recommandée ne bloque rien et que l'autre option consiste seulement à abandonner la contrainte :

- facettes d'un datatype (`D09`), pour les deux cibles : une valeur absente n'est pas une violation (le connecteur Curiosity ne contrôle pas un scalaire numérique absent, qui vaut 0) ;
- cardinalité d'une relation (`O09`) : pour Neo4j, toujours (requête Cypher de détection, non bloquante) ; pour Curiosity, seulement le « au plus n » et la propriété fonctionnelle, qui ne demandent aucune donnée de plus ;
- restriction sur une propriété de données (`D13`) et existence d'une relation (`O10`), pour Neo4j seulement : la contrainte devient une requête Cypher de détection qui ne bloque pas le chargement (le `IS NOT NULL` Enterprise reste à décommenter si vous le voulez).

Pour Curiosity, `D13`, `O10` et les `O09` de type « exactement n » restent à arbitrer : le connecteur généré s'arrête avec le code 2 quand une validation échoue, et en OWL `some`, `min 1` ou `exactly 1` n'obligent pas à connaître la valeur. Exiger la donnée est un renforcement (rigueur du chargement contre tolérance aux jeux incomplets), donc un vrai choix. De même, « validation » reste un renforcement du monde ouvert, jamais une équivalence : le motif le rappelle. Le connecteur Curiosity lit désormais ces bornes (`exactement n` = au moins n et au plus n ; `au plus n` ; `au moins n`) : elles produisent un contrôle réel, et non plus un « non vérifié ».

Le motif s'affiche sous le constat (« Sans choix à faire : … ») et dans le dossier de justification. Sur l'exemple automaint, les constats à arbitrer passent de 48 à 19 pour Neo4j et de 42 à 41 pour Curiosity (les dix `O09` d'automaint sont des « exactement 1 », donc des renforcements pour Curiosity) ; en comptant une décision par groupe (une par racine de hiérarchie, une par règle), il en reste 8 pour Neo4j et 9 pour Curiosity.

Les constats perdus (`lost`) ne sont jamais reclassés : une perte est toujours arbitrée par une personne. Les règles à une seule option qui signalent un risque (par exemple `D10`, typage d'origine perdu) et les clés `K02` restent à revoir.

### Arbitrer par branche et dire pourquoi {#arbitrer-par-branche}

- Par racine de hiérarchie : les constats d'héritage (`C02`, `C03`, `C04`, `C10`) sont regroupés par racine (Party, Engine, Vehicle sur automaint). « Appliquer la recommandation à toute la branche » décide d'un coup les constats non décidés de la branche ; la ligne indique l'option appliquée à chaque règle. Déplié, « Imposer à toute la branche » applique à une règle l'option choisie, y compris sur les constats déjà décidés, même par un autre compte. Le geste est explicite et remplace l'auteur et la raison d'origine. Une décision par racine évite d'aplatir une branche et d'en garder une autre.
- Pourquoi : chaque décision accepte une raison en une ligne (280 caractères au plus), saisie avant ou après le choix (Entrée ou « Enregistrer la raison »). Elle est liée à l'option qu'elle justifie : quand vous changez l'option d'un constat déjà décidé, le champ est vidé. Le compte et la date sont enregistrés avec la décision. Sur téléphone, les décisions n'ont pas de raison (le dossier affiche « — »). Une décision d'un ancien projet reste valable : elle apparaît sans raison, sans auteur ni date.
- Droits : décider est réservé aux éditeurs et au propriétaire ; un lecteur voit les décisions, leurs raisons et le dossier de justification.

### Dossier de justification {#dossier-de-justification}

Dans Exports, « Dossier de justification » télécharge, pour la cible choisie, un document HTML autonome ou un fichier Markdown : le modèle retenu, ce qui est perdu, ce qui est compensé (validations, matérialisations), les décisions humaines (qui, quand, pourquoi), les recommandations non suivies, ce qui reste à arbitrer et les constats reclassés sans choix à faire. Un lecteur du projet peut le télécharger. Le HTML ne contient aucun script ni aucune ressource distante, et tout texte venu de l'ontologie ou saisi est échappé. Les textes fixes suivent la langue de l'interface ; les libellés de l'ontologie restent tels qu'ils sont.

## 10. Modèle cible {#modele-cible}

![Modèle cible Curiosity : diagramme du property graph et onglets Types de nœuds, Relations, Validations, Matérialisations](img/fr/modele-curiosity.png "Le modèle cible Curiosity : diagramme et tableaux.")

Diagramme du property graph obtenu : trait plein = relation du schéma, pointillé = relation dérivée (matérialisée), bordure tiretée = type abstrait ; survol d'un nœud pour voir les noms de relations. Sous le diagramme, quatre onglets : Types de nœuds, Relations, Validations, Matérialisations. Cliquer un nœud ou une arête affiche ses détails dans le panneau de droite : labels, clé, discriminant, propriétés (requis, indexé), source OWL, cardinalité, inverse, symétrie.

![Modèle cible avec le type RepairOrder sélectionné : détails dans le panneau de droite](img/fr/modele-detail.png "Un type de nœud sélectionné (1) : ses propriétés et sa source OWL s'affichent à droite.")

![Modèle cible Neo4j : les nœuds portent plusieurs labels](img/fr/modele-neo4j.png "Le modèle cible Neo4j : plusieurs labels par nœud.")

En Neo4j, les nœuds portent plusieurs labels (l'héritage est conservé) ; en Curiosity, un seul.

## 11. Exports {#exports}

![Écran Exports pour Curiosity : liste des fichiers générés et contenu de Schema.cs](img/fr/exports-curiosity.png "Les exports Curiosity : 1 la liste des fichiers, 2 Copier et Télécharger.")

Liste des fichiers générés à gauche, contenu à droite (Copier, Télécharger) ; Télécharger le zip pour tout récupérer ; Régénérer après un changement.

| Cible | Fichiers |
|---|---|
| **Curiosity** | `Schema.cs` (types `[Node]`/`[Key]`/`[Property]`), `Edges.cs` (paires d'arêtes aller/retour), `RegisterSchema.cs`, `Connector.cs` (ingestion idempotente), `README-curiosity.md` |
| **Neo4j** | `schema.cypher` (contraintes et index), `ingest.cypher` (`MERGE`), `validation.cypher` (requêtes de détection), `model.mmd` (diagramme Mermaid), `README-neo4j.md` ; en plus, l'[export OGS](#export-ogs) (`<nom>.ogs.yaml` ou `.json`) |
| **Les deux** | `schema.graphql`, `README-graphql.md`, **`rapport-transposition.md`** |

![Écran Exports pour Neo4j : contraintes et index dans schema.cypher](img/fr/exports-neo4j.png "Les exports Neo4j : `schema.cypher`.")

À lire avant d'utiliser le code généré :

- Le **C# Curiosity n'a pas été compilé** (pas de SDK .NET dans l'environnement de construction) : les appels marqués `À VÉRIFIER` sont à confirmer sur votre version de `Curiosity.Library`.
- Le **Cypher n'a pas été exécuté** sur une base réelle. Les contraintes Enterprise-only (`NODE KEY`, `IS NOT NULL`, types de propriété) sont séparées et commentées ; en Community, l'unicité (`IS UNIQUE`) est proposée.
- Le rapport de transposition liste, par constat, ce qui a été perdu, pourquoi, et la compensation retenue (validation applicative, requête, matérialisation).

### Export OGS (Neo4j Ontology Graph Specification) {#export-ogs}

Avec la cible Neo4j, un panneau « Export Neo4j Ontology Graph Specification (OGS) » apparaît sous le dossier de justification. Il produit, en complément du DDL Cypher, le schéma du graphe dans le format ouvert de Neo4j (version 3.0.0 de la spécification) : nœuds et labels (les labels des ancêtres en `implied`), relations avec cardinalités, propriétés typées, contraintes (clé, unicité, existence, type) et index, avec **les mêmes noms que `schema.cypher`**.

1. Choisir YAML (par défaut) ou JSON, puis « Générer l'aperçu OGS ».
2. Lire les **avertissements** : « Perdu » (sans champ dans le format : sous-propriétés, disjonctions, transitivité…), « Approximé » (cardinalités descriptives, héritage sans copie des propriétés, plein texte scindé par label) et « À savoir ». Les constats concernés restent dans le rapport de transposition ; le même bloc est écrit dans le document (`extensions.custom.ontoforge.warnings`).
3. Copier ou télécharger le document (`<nom>.ogs.yaml` ou `.ogs.json`).

Ce que le format ne porte pas (OWL, SHACL avancé, relations symétriques) est décrit en données personnalisées ou laissé au rapport. L'export est en lecture seule : il n'écrit ni le projet ni l'historique des générations, un lecteur peut l'utiliser. Des exemples générés sont dans `docs/exemples/ogs/`. Le schéma JSON officiel n'est pas inclus : le document est validé par un schéma écrit par OntoForge, à confirmer avec un validateur officiel (À VÉRIFIER).

Court exemple (extrait) :

```yaml
schema: https://neo4j.com/docs/ontology-graph-spec/3.0.0/schema.json
id: auto-maint
nodes:
  brand:
    labels: {identifier: Brand, implied: [Organization, Party]}
    constraints:
      brand-key: {type: KEY, properties: [brandName], name: brand_node_key}
relationships:
  claim-garage:
    type: CLAIM_GARAGE
    from: {node: warranty-claim, min_count: 0, max_count: 1}
    to: {node: garage}
```

Spécification : [Neo4j Ontology Graph Specification](https://neo4j.com/docs/ontology-graph-spec/), version 3.0.0, licence Apache 2.0 (fichier `LICENSE` du dépôt de la spécification), consultée le 19/12/2026. OntoForge n'est pas affilié à Neo4j. Import OGS : non disponible.

## 12. Requêtes : requêtage interactif {#requetes-requetage-interactif}

L'écran Requêtes construit une requête par une phrase guidée pilotée par l'ontologie et les shapes, l'exécute sur un endpoint SPARQL et traduit la requête pour la cible.

![Écran Requêtes : phrase en langage naturel, lecture en couleurs et code SPARQL généré](img/fr/requetes-question.png "1 la phrase tapée ; 2 sa lecture, mot par mot ; 3 le passage à la recherche guidée.")

Quatre onglets : **Recherche** (la barre en langage libre, ouverte par défaut), **Recherche guidée** (la phrase à construire), **SPARQL libre** (pas sur mobile) et **Devinette** (voir plus bas).

1. Choisir l'endpoint : liste en haut à droite (les endpoints se déclarent dans Paramètres) ; un seul est actif à la fois. L'option + Endpoint temporaire… ouvre un formulaire en ligne : URL, authentification (aucune, basic, bearer), secret, graphe par défaut. Tester vérifie la connexion, Utiliser l'active. Il n'est gardé qu'en mémoire du navigateur (ni stockage local, ni serveur) et disparaît au rechargement ; la case « Enregistrer dans les paramètres » en fait un endpoint permanent. Les mêmes garde-fous s'appliquent (lecture seule, délai, secret jamais renvoyé).
   ![Formulaire de l'endpoint temporaire : URL, authentification, secret, graphe par défaut](img/fr/requetes-endpoint-temporaire.png "Endpoint temporaire : 1 l'URL ; il n'est gardé qu'en mémoire du navigateur.")
2. Chercher en langage naturel (barre « Recherche dans les données », L65) : par exemple « livres de plus de 300 pages ». Pendant la frappe, des suggestions tirées de l'ontologie s'affichent (classes, attributs, relations, valeurs connues, dans toutes les langues des libellés, accents ignorés) : flèches pour choisir, Entrée ou Tab pour insérer, Échap pour fermer. La phrase est relue sans assistant : les mots reconnus sont colorés (classe de départ, chemin, filtre, colonne), les nombres et opérateurs simples deviennent des filtres (`>`, `<`, `>=`, `<=`, `=`, « plus de », « moins de », « au moins », « au plus », « entre 10 et 20 », dans les deux ordres : « pages > 300 » ou « plus de 300 pages »), le texte entre guillemets est cherché dans le nom ; les mots non reconnus sont soulignés et listés. La requête SPARQL générée s'affiche à droite ; « Reprendre en phrase guidée » (ou « Aller à la recherche guidée » à côté du champ) la passe au constructeur, « Ouvrir dans l'éditeur » au SPARQL libre. Entrée ou Exécuter lance la requête. La case « Résultats en direct » (décochée par défaut) l'exécute à chaque pause de frappe ; le curseur à côté règle cette pause (100 à 1 500 ms, 300 par défaut, au clavier par les flèches). Les deux réglages restent dans le navigateur. En direct, le serveur n'exécute que la requête qu'il a lui-même construite, en lecture seule, 200 lignes et 3 secondes au plus. La barre n'envoie rien à un fournisseur d'IA. L67 : l'onglet « Recherche » est le point d'entrée de l'écran (une phrase tapée dans le choix de classe de la phrase guidée propose « Chercher cette phrase »). Les fautes légères, les pluriels et les tournures « je cherche les… », « i'm looking for… », « quels… », « which… » sont tolérés ; « quels modèles sont fabriqués par renault ? » cherche la valeur dans le nom de la cible, sans casse ni accents. Les résultats se resserrent au fil de la frappe (« quels modèles », puis « … fabriqués par », puis « … par renault ») ; si la fin de la phrase n'est pas comprise, les derniers résultats restent affichés, avec une mention. Sans endpoint choisi, la source est le triplestore local ; s'il est vide, la barre le dit et propose les données de démo. Quand rien ne correspond, « Essayez : » propose des classes proches. L'éditeur SPARQL libre complète les noms préfixés (`am:Veh…`), les `PREFIX` et les mots-clés (Ctrl+Espace). L68 : plusieurs valeurs après une relation se lisent comme « l'une des valeurs » : « modèles fabriqués par Renault ou Toyota », « … par Renault, Toyota ou Fiat », « … Renault / Peugeot » ; « et » entre deux valeurs est lu de même, avec une note. Les résultats ne diminuent jamais quand on ajoute une valeur. L86 : « Reprendre en phrase guidée » (et « Aller à la recherche guidée ») écrit la valeur, jamais un motif d'accents : un individu reconnu apparaît par son libellé (« Marque est l'un de Citroën »), un mot qui n'est pas un individu connu apparaît en critère « contient » avec le texte tapé (« nom affiché contient « zorglub » ») ; la requête SPARQL reste la même (la recherche garde une REGEX insensible à la casse et aux accents pour ce mot). Le bouton attend l'analyse de la phrase telle qu'elle est tapée à cet instant. L87 : quand une liste mêle des valeurs connues et inconnues (« … fabriqués par Renault ou Zorglub »), les connues sont lues comme des individus exacts et seules les inconnues sont cherchées en texte : « Marque est l'un de Renault ou nom de marque contient « zorglub » » (« renault » ne trouve alors pas « Renault Trucks »).
3. Ou construire la phrase à la main : « Je cherche » une classe ; Ajouter une relation sortante ou entrante proposée (jamais une relation absurde pour la classe) ; chaque étape peut être facultative ou niée (« pas ») ; filtres selon le type (contient, égal, regex, langue, plage numérique, plage de dates, liste) ; plusieurs branches possibles depuis une même variable.
   Critères combinés (L69) : dès qu'une classe a deux critères, la jointure entre eux est un bouton ET qu'un clic (ou Entrée, Espace) bascule en OU. ET est prioritaire : « A et B ou C » se lit « (A et B) ou C », et la phrase lue en haut du constructeur met les parenthèses. Groupe ( ) ajoute des parenthèses explicites (« (Renault ou Toyota) et année ≥ 2022 ») ; l'icône de regroupement met un critère entre parenthèses avec le suivant, et Retirer les parenthèses les enlève. Condition liée pose une condition sur une classe reliée sans l'ajouter aux colonnes : « dont fabriqué par Marque (nom de marque contient « Renault ») » ; Prolonger allonge le chemin (3 relations au plus, par exemple modèle puis marque depuis un véhicule). Pas, sur un critère, un groupe ou une condition liée, exclut ce qui correspond (« aucun lien fabriqué par Marque… »). Les flèches montent ou descendent un critère. Les textes sont cherchés sans casse ni accents, comme dans la barre de recherche. Bornes : 3 niveaux d'imbrication, 40 critères. Depuis la barre, « Reprendre en phrase guidée » reconstruit le OU : « made by Renault or Toyota » donne deux critères reliés par OU. Une requête enregistrée garde ses critères combinés ; les anciennes requêtes se rouvrent telles quelles. Depuis L76, des boutons « ET » et « OU » (au survol du bloc, au focus clavier, toujours visibles sur tactile) ajoutent un critère indépendant au plus haut niveau.
   ![Phrase guidée avec critères combinés : année ≥ 2022 ET aucun lien fabriqué par Marque dont le nom contient « peugeot »](img/fr/requetes-criteres-combines.png "Critères combinés : la jointure ET, une condition liée niée et la phrase lue en haut.")
4. Colonnes, tri et limite (zone repliable, état mémorisé ; replié, seuls le titre et le nombre de colonnes restent affichés) : choisir et réordonner (flèches) les colonnes (identifiant, libellé, propriétés de données), le tri, la limite (100 par défaut), et « Inclure les sous-classes » (global, utile si l'endpoint ne raisonne pas).
5. Exécuter : tableau (tri par colonne, export CSV) ou graphe, durée, indication « tronqué ». Lecture seule : toute requête de modification est refusée.
   ![Résultats d'une requête sous forme de tableau triable : 10 lignes, durée, export CSV](img/fr/requetes-resultats-tableau.png "Les résultats en tableau, avec export CSV.")
6. Code de la requête (colonne de droite) : onglets SPARQL / Cypher / Curiosity / GraphQL, case « Côté à côte », notes `Perte` / `À vérifier` / `Info` et Copier.
   ![Panneau Code de la requête : onglets SPARQL, Cypher, Curiosity, GraphQL et notes de traduction](img/fr/requetes-code.png "Le code de la requête dans chaque cible, avec ses notes À vérifier.")
7. Bibliothèque : requêtes sauvegardées (exécuter, ouvrir, renommer, supprimer) et questions de compétence rejouables en un clic.

Triplestore local (test). Sans endpoint externe, l'option Triplestore local (test) du sélecteur interroge un petit magasin RDF embarqué dans le projet (toujours disponible, sans réseau, en lecture seule). Il contient l'ontologie, les individus du projet et les fichiers que vous chargez. Le panneau affiche le nombre de triplets par origine et propose : Charger les données de démo (exemples livrés), Charger un fichier… (Turtle, N-Triples, JSON-LD, RDF/XML ; 25 Mo au plus), la case Inférence (RDFS, OWL RL ou les deux : les sous-classes sont alors retrouvées par leur super-classe ; RDFS applique domaine, portée, sous-propriétés et sous-classes, OWL RL les règles du profil OWL 2 RL, volontairement incomplet pour le reste de OWL 2, et seuls les faits sur les individus sont ajoutés), Valider (SHACL) le contenu et Vider. Le contenu est conservé entre deux sessions (volume de données). Sur la démo en ligne, les limites sont plus basses : 5 Mo par fichier, 50 000 triplets par projet, 64 Mo pour l'ensemble des projets (refus 413 au-delà), et la base d'un projet inactif depuis 30 minutes est supprimée (les fichiers que vous aviez chargés sont perdus, l'ontologie et les individus reviennent seuls) ; si le serveur est occupé, il répond 503 : réessayez dans quelques secondes. Seuls SELECT, ASK, CONSTRUCT et DESCRIBE sont acceptés. Le graphe par défaut est l'union sans doublon de tous les graphes (un triplet présent dans deux fichiers compte une fois), `FROM` choisit les graphes à interroger et `GRAPH ?g` les distingue. Sur un endpoint externe, le graphe par défaut n'est pas toujours cette union : une requête libre peut y donner un autre résultat. Une requête est interrompue après 20 s. Après un chargement ou un vidage, le magasin recalcule l'union des graphes (environ 4 s pour 186 000 triplets) : une requête lancée à ce moment attend la fin, et ne rend jamais de résultat périmé. Un chargement qui échoue est annulé en entier. Limites : l'inférence reste réservée aux petits jeux (30 000 triplets sources), `owl:hasKey` n'est pas matérialisé (cherchez les doublons de clé par GROUP BY / HAVING), `SERVICE` est refusé. C'est un outil de test, pas un remplaçant d'un vrai triplestore.

![Panneau du triplestore local de test : nombre de triplets par origine, données de démo, inférence, validation SHACL](img/fr/requetes-triplestore-local.png "Le triplestore local de test : 1 le panneau, avec le nombre de triplets par origine.")

Valeurs possibles (sans endpoint). L'ontologie suffit à proposer des valeurs (`GET /query/options`) : individus d'une classe énumérée (`owl:oneOf`) ou typée, sous-classes comprises ; individus de la portée d'une propriété objet ; `sh:in` des shapes, `DataOneOf` ou énumération du modèle cible pour une propriété de données. Dans la phrase guidée :
- une étape vers une classe énumérée ou peuplée (40 valeurs au plus) ajoute un filtre « est l'un de » à cocher (avec automaint : Diesel, Essence, Hydrogène, Électricité) ; sinon un bouton « est l'un de… » ;
- les filtres texte proposent une autocomplétion (ontologie d'abord, puis endpoint s'il y en a un) ;
- les propriétés « parmi » ont aussi une liste à cocher ;
- la classe racine affiche « N connu(s) ».
Avec un endpoint, la liste est complétée par ses valeurs. Limite : l'autocomplétion de libellés mélange les langues (fr et en).

![Phrase guidée avec le filtre « est l'un de » : cases à cocher Diesel, Essence, Hydrogène, Électricité](img/fr/requetes-valeurs-possibles.png "Valeurs possibles tirées de l'ontologie : 1 les cases à cocher.")

Le mode SPARQL libre accepte une requête `SELECT`/`ASK`/`CONSTRUCT`/`DESCRIBE`, la traduit et l'exécute. Sur mobile, seuls la bibliothèque, l'exécution des requêtes sauvegardées et les résultats sont proposés.

![Résultats d'une requête sous forme de graphe : un carburant relié à des moteurs et à des véhicules](img/fr/requetes-resultats-graphe.png "Les mêmes résultats en graphe.")

Suggestions de vocabulaire dans l'assistant (L65). La case « Suggestions de vocabulaire » sous la saisie de Krakie (décochée par défaut) propose pendant la frappe les classes, attributs, relations et termes du glossaire du projet, avec le même clavier que la barre de recherche. Rien n'est envoyé à l'assistant avant Envoyer.

À savoir : les traductions Curiosity relèvent de la Query API, non vérifiée : tout est `À VÉRIFIER` ; la Query API ne renvoie que les nœuds de fin de traversée, donc les colonnes multiples se lisent en C# après coup. Aucun comptage, agrégat ou tri en langage naturel. « Toulouse » est cherché dans le nom affiché (l'ontologie AutoMaint n'a pas de propriété ville).

### Recherche libre : ce que la barre comprend {#requetes-recherche-libre}

Sous le champ, chaque mot est coloré selon son rôle (survolez-le pour le lire). Ce qui n'est pas compris est listé après « Mots non reconnus : » et ajoute la note « Non pris en compte : … Le résultat peut être plus large que la question. ».

- **Négation (L96).** « sans », « pas », « non » en français, « without », « not » en anglais. « modèles non fabriqués par Renault », « Model not made by Renault », « Model without made by Renault or Toyota » donnent l'inverse : les modèles sans aucun lien vers ces marques, y compris ceux qui n'ont pas de marque. « made by not Renault » se lit pareil. Deux négations s'annulent.
- **Négation non appliquée.** Elle est toujours signalée dans les mots non reconnus : le résultat n'est alors pas l'inverse demandé (exemples dans les [limites](limites.md#limites-recherche-libre)).
- **Mot à la fois classe et valeur (L96).** Après une relation, c'est ce que la relation attend qui décide : « made by engine » cherche la marque nommée « Engine » si elle existe, sinon le mot reste la classe.
- **Libellé de relation de plusieurs mots.** « made by », « part of » écrits en entier sont la relation, surlignée d'un bloc, quand elle peut s'appliquer à la classe déjà citée (L95, L96) ; « Part part of vehicle » garde la classe Part.
- **Valeurs connues et inconnues (L87).** Les valeurs connues sont lues comme des individus, les inconnues cherchées en texte, l'ensemble relié par OU.
- **Un seul groupe coché (L95).** « made by Renault or Toyota », repris en recherche guidée, donne un seul critère « est l'un de » avec les deux cases cochées.
- **Homonymes.** Si un mot désigne plusieurs individus, la barre ne devine pas : elle demande « « … » désigne N individus : lequel ? ». « Rafraîchir les individus » recharge les individus gardés pour la session, après une modification des données.

### Détails d'un objet {#requetes-objet}

Cliquer sur un objet ouvre ses détails à droite des résultats : son libellé et sa classe, ses attributs, ses liens, et les objets qui pointent vers lui.

![Détails d'un véhicule à droite du tableau de résultats : attributs, liens, ordres de réparation](img/fr/requetes-objet.png "Les détails d'un objet, à côté des résultats.")

- **Où cliquer** : une valeur soulignée du tableau (ou d'une carte sur téléphone), un nœud du graphe, un individu reconnu dans la phrase, l'icône d'information à côté d'une valeur à cocher de la recherche guidée, un candidat de la Devinette.
- **Naviguer** : chaque objet lié s'ouvre à son tour ; la flèche en haut revient au précédent. Échap ou la croix ferme.
- **Chercher à partir de cet objet** ouvre la recherche guidée avec cet objet déjà choisi.
- « Voir plus » charge la suite d'une relation, 30 objets à la fois.
- « Hors de l'ontologie » regroupe ce que la base contient sur l'objet sans que l'ontologie du projet le décrive.
- Un lien enregistré dans les deux sens (« concerne » et « a pour ordre de réparation ») n'est montré qu'une fois.

Les détails viennent de la source choisie en haut à droite, en lecture seule. Ils peuvent être refusés sur un endpoint de l'instance où l'administrateur n'autorise que les requêtes prédéfinies.

### Requêtes prédéfinies {#requetes-predefinies}

Quand l'administrateur de l'instance a fourni un fichier de configuration (L74), un panneau « Requêtes prédéfinies » s'affiche en haut de l'écran Requêtes ; sans fichier, rien ne change.

1. Choisir une requête dans le menu (rangé par groupes). Sa description s'affiche, puis ses paramètres : texte, nombre, date, choix dans une liste ou valeur connue du projet (liste déroulante). Les valeurs par défaut sont préremplies ; un astérisque marque un paramètre obligatoire.
2. Exécuter (bouton ou Entrée dans un champ). Une valeur invalide (vide, hors bornes, date mal écrite) est signalée sous le champ et rien n'est envoyé. Certaines requêtes s'exécutent dès qu'on les choisit.
3. Les résultats s'affichent comme ailleurs (tableau, graphe, export CSV) ; le serveur plafonne le nombre de lignes et la durée.
4. Source : quand la configuration propose plusieurs endpoints nommés, un sélecteur « Source » permet d'en choisir un par son nom (jamais d'adresse affichée). Une requête liée à sa source verrouille le sélecteur.

Les valeurs saisies ne sont jamais recopiées telles quelles dans la requête : le serveur les vérifie et les insère comme des valeurs typées. Une requête dont les classes n'existent pas dans le projet n'est pas proposée. Chaque exécution apparaît dans l'activité du projet (« a exécuté une requête prédéfinie »).

### Devinette {#requetes-devinette}

Fonction active par défaut (L77, validée par Jerem et activée pour tous le 20/12, L85). L'administrateur peut la couper avec `ONTOFORGE_AKINATOR=0` (ou `false`, `no`, `off`) sur le serveur ; l'onglet disparaît alors. Un onglet « Devinette » s'ajoute à côté de « Recherche », « Recherche guidée » et « SPARQL libre ».

Krakie, la mascotte, est l'interlocutrice : grande au centre de l'écran, elle pose chaque question dans une bulle (la bulle est le texte, annoncée par les lecteurs d'écran) et change de pose : accueil, réflexion pendant le calcul, loupe quand une question attend, trophée quand elle a trouvé, inquiète quand rien ne correspond. Sans animation si le système demande de réduire les mouvements.

1. Choisir la classe de l'élément auquel on pense (par exemple « Modèle de véhicule »), puis « Commencer ». La source est celle de l'écran (triplestore local par défaut ; les données de démo se chargent depuis le panneau du triplestore).
2. Répondre « Oui », « Non » ou « Je ne sais pas » (touches O, N et ?). Le serveur choisit chaque question pour départager le mieux les candidats restants : sous-classe, valeur d'une relation (« Est-il fabriqué par « Renault » ? »), seuil sur un nombre ou une date, valeur d'un attribut, présence d'une valeur. « Je ne sais pas » écarte la question sans filtrer.
3. Le décompte « N candidats restants sur T » suit chaque réponse. « Retour » annule la dernière réponse ; le fil des réponses permet de changer n'importe laquelle.
4. À trois candidats ou moins, ils s'affichent avec leurs propriétés. Si plus aucune question ne départage, ou si plus aucun candidat ne reste (une réponse était peut-être fausse), l'écran le dit et propose de revenir avant la réponse en cause.
5. « Voir le SPARQL équivalent » affiche la requête des réponses données ; « Voir / reprendre en recherche guidée » ouvre la phrase guidée avec les critères accumulés (les réponses « a-t-il une valeur » ou « n'est pas de ce sous-type » ne s'y expriment pas et sont signalées).

Si le chargement dépasse les plafonds de la source (mémoire ou temps de calcul), la Devinette lit les individus par paquets plus petits, puis s'arrête avec « Chargement trop lourd pour la source… choisissez une classe plus petite ou réessayez. » (L95).

Limites : classe de 5 000 individus au plus ; une valeur manquante compte comme « non » ; les libellés de relation se lisent mieux quand ils sont des participes (« fabriqué par »). Aucun modèle de langage : le calcul est déterministe.

## 13. Assistant plein écran {#assistant-plein-ecran}

![Écran Assistant : suggestions de départ, boutons d'actions rapides et zone de saisie](img/fr/assistant-ecran.png "L'Assistant : 1 une suggestion de départ, 2 la saisie, 3 l'amorçage depuis un document.")

L'Assistant (menu « Outils ») est une conversation par projet (historique conservé dans le navigateur, 80 messages), avec Krakie en avatar (elle réfléchit pendant l'appel, se réjouit d'une proposition, s'inquiète d'une erreur).

- Fournisseur : choisi dans la conversation (liste issue de Paramètres ; le défaut est celui des Paramètres). Si seul `mock` est configuré, une note renvoie vers Paramètres.
- Dépôt de fichiers : glisser-déposer ou bouton ; formats CSV, SQL, texte, Markdown (2 Mo maximum), avec aperçu (colonnes, tables, 20 premières lignes) et retrait possible.
- Actions rapides : brouillon d'ontologie depuis le fichier ; shapes (carte « Appliquer » : fusion avec les shapes existantes) ; expliquer un constat ; alignements SKOS / schema.org.
- Proposition : affichée à droite en mini-graphe (vert = ajout, orange = modification, pointillé = existant) et en liste ; ✓ / ✕ élément par élément, Tout accepter / Tout rejeter, Voir dans l'éditeur. L'acceptation passe par les mêmes opérations validées que l'éditeur (tout ou rien) et accepte d'abord les classes dont dépend un élément. Rien ne change dans l'ontologie avant votre acceptation (décision D-006). Sur mobile : onglets Conversation / Proposition.
  ![Assistant après un message : réponse de Krakie et panneau Proposition avec mini-graphe, éléments à accepter ou rejeter](img/fr/assistant-proposition.png "Une proposition : 1 le panneau avec mini-graphe, liste d'éléments et ✓ / ✕.")

![Fichier CSV déposé dans l'Assistant : colonnes détectées et aperçu des premières lignes](img/fr/assistant-fichier.png "Un fichier CSV joint : 1 aperçu des colonnes et des premières lignes.")

Sans fournisseur réel, le mode `mock` ne renvoie qu'un squelette (domaine automobile pour le texte ; analyseur déterministe pour CSV et SQL).

### Amorcer depuis un document {#amorcer-depuis-un-document}

À partir d'un cahier des charges, d'une note ou d'un article, l'assistant propose un brouillon d'ontologie dont chaque élément cite son extrait source. Rien n'est appliqué tant que vous n'avez pas accepté.

1. Dans l'Assistant, cliquez sur Amorcer depuis un document (dans le panneau Krakie : l'icône de fichier à côté de « Envoyer »), ou glissez un PDF dans la conversation. Pour essayer sans fichier, le lien Essayer avec le cahier des charges de démo charge d'un clic le PDF d'exemple. Formats : PDF à texte natif, `.txt`, `.md`. Un PDF scanné est refusé (pas de reconnaissance de caractères) ; par défaut 10 Mo et 60 pages au plus, réglables par variables d'environnement (voir `docs/CONTRACTS.md` §9).
2. L'outil lit le document sur place et affiche le nombre de pages, de caractères et d'appels prévus. Avec un fournisseur hébergé (Anthropic, compatible OpenAI), un avertissement de confidentialité apparaît et il faut cocher la confirmation avant l'envoi. Avec `mock` ou Ollama, rien ne part vers un service hébergé.
   ![Import d'un document : cahier des charges de démo lu, nombre de pages et de caractères, bouton Lancer l'analyse](img/fr/assistant-document-import.png "Amorcer depuis un document : 1 le fichier lu et l'estimation, 2 Lancer l'analyse.")
3. Lancer l'analyse. Le résultat commence par 5 à 10 questions de compétence tirées du document. Chacune porte un badge Couvert ou Non couvert : une question non couverte ne trouve aucun terme dans le brouillon, donc il manque probablement une classe ou une propriété.
4. La proposition est groupée en Classes, Relations et Propriétés de données, avec un compteur par groupe. Tous les éléments portent le sablier À confirmer. Cliquez sur un nom pour déplier son extrait source (phrase et page d'origine). Acceptez ✓ ou rejetez ✕ élément par élément, utilisez Tout accepter dans l'en-tête d'un groupe, ou celui du bas pour tout prendre. À partir de 8 éléments, un champ de filtre cherche dans les noms, détails et extraits. Le lint W3C est résumé au-dessus de la liste : les libellés absents dans l'autre langue (cas normal d'un document écrit dans une seule langue) forment une ligne d'information repliable, sans alerte ; un vrai avertissement s'affiche en orange. L'aperçu du graphe est replié sous « Aperçu du graphe ».
5. Voir dans l'éditeur : les éléments acceptés y sont, annulables comme n'importe quelle modification.

Les longs documents sont découpés en morceaux, puis les propositions sont fusionnées : un même terme (accents, singulier ou pluriel) n'apparaît qu'une fois, et ce qui existe déjà dans l'ontologie n'est pas reproposé. Les éléments dont l'extrait est introuvable dans le document sont écartés avec un avertissement.

Sans LLM (fournisseur `mock`, non configuré ou en panne), un repli déterministe repère les termes en majuscule fréquents et les tournures « un X est un Y » ou « un X a un Y », en français et en anglais. Le brouillon est alors étiqueté Approximatif : il suffit pour une démonstration, relisez chaque extrait. Un PDF de démonstration (cahier des charges de maintenance automobile, 2 pages) est fourni dans `samples/automaint/`, avec son script de génération ; le lien de démo de la zone d'import le charge directement.

![Résultat de l'analyse d'un document : questions de compétence couvertes et élément proposé avec son extrait source](img/fr/assistant-document-extrait.png "Résultat : 1 les questions de compétence, 2 l'extrait source d'un élément proposé.")

### Krakie, l'assistant global {#krakie-l-assistant-global}

Krakie est présente sur tous les écrans du projet (L16), en plus de l'écran plein écran ci-dessus, et sur l'écran Paramètres (voir Krakie dans les Paramètres).

- Ouvrir : bouton flottant en bas à droite, ou Ctrl+K (Cmd+K sur Mac). Le panneau latéral se redimensionne à la souris ou aux flèches gauche/droite sur la poignée ; sous 900 px il passe en plein écran ; il reste ouvert quand vous changez d'écran. Échap dans la zone de saisie le ferme.
- Contexte : une ligne « Contexte : [écran] [sélection] » indique ce que Krakie voit. Elle reçoit l'écran, l'élément sélectionné (classe avec ses propriétés et restrictions, shape, propriété) et, dans Requêtes, la requête en cours. Vous pouvez retirer la sélection ou tout le contexte, puis le rétablir. Des puces de suggestions propres à l'écran remplissent la saisie. Les boutons Krakie des fiches (Vue liste, Shapes) ouvrent le panneau avec leur élément en contexte.
  ![Panneau de Krakie ouvert sur l'écran Shapes : ligne de contexte avec la shape sélectionnée et puces de suggestions](img/fr/krakie-contexte.png "Krakie sait ce que vous regardez : 1 la ligne de contexte, 2 les suggestions de l'écran.")
- Cartes d'actions : Krakie ne modifie jamais rien seule. Sa réponse contient des cartes avec un aperçu en français. Appliquer exécute les opérations (même chemin validé que l'éditeur) ; Annuler défait la modification, mais seulement tant que c'est la dernière. Selon la carte : Voir dans l'éditeur, Ouvrir dans Requêtes (la requête guidée est chargée dans le constructeur), shapes à appliquer. Une opération invalide ou une référence inconnue est retirée avec un avertissement : rien n'est inventé.
  ![Krakie propose d'ajouter une classe : carte d'action avec aperçu des modifications et bouton Appliquer](img/fr/krakie-carte-action.png "Une carte d'action (1) : un aperçu, et rien n'est modifié avant Appliquer.")
- Conversation : partagée avec l'écran Assistant (même historique par projet). Vous choisissez le fournisseur dans le panneau.
- Intentions comprises sans LLM (fournisseur `mock` ou non configuré), en français :
  - « ajoute la classe X [sous Y] [avec une propriété p [en unité] [de type T]] » ;
  - « ajoute la propriété p à X » (« cette classe » = la sélection) ;
  - « rends p obligatoire » ;
  - « supprime X » ;
  - « contrainte min / max / motif v sur p dans la shape S » (sur une propriété numérique ou date, min et max deviennent des bornes de valeur) ;
  - « cherche / trouve / liste / combien … » : requête guidée proposée dans Requêtes ;
  - « raisonne », « vérifie la cohérence », « run the reasoner » : lance HermiT et résume le résultat ;
  - « ouvre les shapes / requêtes / l'éditeur / le tableau de bord / exports / analyse / conformité / paramètres » ;
  - « aide », « doc », « comment ça marche ici » : carte Aide qui ouvre la section du guide de l'écran courant (voir Documentation intégrée et aide).
  Toute autre phrase retombe sur l'ancien chat (proposition automobile du mock).
- Avec un fournisseur réel, le modèle propose des actions (opérations, proposition, shapes, requête guidée, navigation) validées de la même manière. Ce chemin n'a pas été éprouvé sur un vrai modèle (voir `limites.md`).

### Une seule Krakie à la fois {#krakie-unique}

Fonction active par défaut (L81, validée par Jerem et activée pour tous le 20/12, L85). L'administrateur peut la couper avec `ONTOFORGE_KRAKIE_UNIQUE=0` (ou `false`, `no`, `off`) sur le serveur ; Krakie s'affiche alors à tous ses emplacements, comme avant L81. Active, Krakie n'apparaît qu'à un seul endroit de l'écran à la fois, pour qu'on sache toujours où regarder :

- Ordre de priorité : la visite guidée et les jeux, puis le dialogue avec Krakie (panneau de l'assistant, écran Assistant, Devinette, panneau de l'atelier), puis un retour d'état (« Krakie forge… », trophée), puis l'invitation du tableau de bord, puis un état vide, puis le bouton d'accès en bas à droite, enfin les petites illustrations (barre de recherche, messages de l'écran Assistant, notifications, liste « Dans la salle » de l'atelier).
- Les autres endroits gardent leur texte, leurs boutons et leur place : l'image de Krakie y est remplacée par une icône sobre de même sens (loupe, marteau, trophée…). Le bouton d'accès devient un bouton rond avec une bulle de conversation ; il ouvre toujours l'assistant (Ctrl+K aussi).
- Quand la présence qui avait la priorité disparaît (fin de la visite, panneau fermé), Krakie revient à l'endroit précédent, sans que la page bouge.
- **Exception, les post-it et messages de l'atelier** : Krakie y reste affichée (signature d'un post-it, auteur d'une remarque « Krakie, ton avis ? », d'un commentaire ou d'un désaccord repéré). Ces petites images ne comptent pas : elles disent qui a écrit, elles ne réclament pas l'attention.
- **Logo** : le logo n'affiche plus Krakie. Dans la barre latérale il reste le mot-symbole « OntoForge » ; menu replié et en-tête de tablette, la tête de Krakie laisse la place au monogramme « OF », à la même place et à la même taille. Fonction coupée, le logo garde la tête de Krakie, comme avant.
- À l'étape de la visite qui présente le bouton de Krakie, c'est le bouton qui porte Krakie et la bulle montre une flèche ; son titre devient « Krakie t'attend ici » (au lieu de « Krakie est partout »).

## 14. Paramètres {#parametres}

Route globale `#/parametres` (engrenage en bas du menu), six onglets : Fournisseurs LLM, Langues, Valeurs par défaut, Versions, Affichage, Endpoints SPARQL. Chaque onglet s'enregistre explicitement (« Enregistré »). Krakie est disponible ici aussi, sans projet ouvert (voir Krakie dans les Paramètres).

Les variables d'environnement (`ONTOFORGE_LLM_PROVIDER`, `ANTHROPIC_API_KEY`…) ne servent qu'à initialiser `settings.json` au premier démarrage.

![Paramètres, onglet Fournisseurs LLM : fournisseur de démonstration et fournisseur avec clé factice masquée](img/fr/parametres-llm.png "Les fournisseurs LLM (1) : la clé n'est jamais réaffichée, seuls ses quatre derniers caractères.")

### Fournisseurs LLM {#parametres-fournisseurs-llm}

Un tableau de fournisseurs (nom, type, modèle, URL, clé affichée « •••• abcd »). Types : `anthropic`, `openai_compat` (OpenAI, Azure OpenAI, vLLM, LM Studio…), `ollama` (local, sans clé), `mock` (toujours présent, non supprimable, aucun appel réseau). Un fournisseur par défaut, un bouton Tester la connexion (latence, modèle, message ; délai de 30 s). La clé est chiffrée sur le serveur et jamais renvoyée au navigateur : on ne peut que la remplacer ou la supprimer. Pour tester un nouveau fournisseur, enregistrez-le d'abord.

### Fournisseurs par code (projet) {#parametres-fournisseurs-par-code}

Un administrateur peut écrire un fournisseur en Python (L90), par exemple pour AWS Bedrock ou Lambda. La fonction est **éteinte par défaut** : le serveur doit avoir `ONTOFORGE_CUSTOM_LLM=1`. Sans authentification (`ONTOFORGE_AUTH=password`), elle reste refusée, sauf en version PC ou avec la dérogation `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1` (accès filtré en amont). La section « Fournisseurs par code (projet) » s'ajoute sous le tableau des fournisseurs, dans le même onglet.

**Le code s'exécute dans le serveur, avec ses droits, sans bac à sable.** Relisez-le avant de l'approuver.

1. Choisir le projet, puis « Ajouter un fournisseur par code ». Le fournisseur suit ce projet. Des gabarits sont proposés (minimal sans réseau, compatible OpenAI, AWS Bedrock, AWS Lambda). Le code définit `create_provider(ctx)`.
2. Déclarer les variables d'environnement lues (noms seulement ; les valeurs se posent sur le serveur), les réglages non secrets, le délai par appel. Une clé écrite dans le code est refusée.
3. « Enregistrer », puis « Tester le fournisseur » (exécute le code affiché).
4. « Approuver ce code » : la confirmation montre les empreintes, les variables, les réglages, les adresses et la portée ; cochez « J'ai relu ce code et cette configuration ». Toute modification du code ou de la configuration demande une nouvelle approbation.
5. « Activer ». Par défaut, seuls les administrateurs voient et utilisent le fournisseur ; la case « Portée du fournisseur » l'ouvre aux membres du projet, qui ne voient jamais le code.

Après trois délais dépassés de suite (appels bloqués compris), le fournisseur est désactivé automatiquement. La même section permet d'installer des packages Python pour l'instance (liste PyPI ou roue `.whl`). Le code part dans l'export `.krk` seulement pour le propriétaire du projet ou un administrateur ; importé ailleurs, il reste inactif jusqu'à une nouvelle approbation.

### Langues {#parametres-langues}

Interface (fr/en, appliquée immédiatement), langue des labels (affichage du graphe et des listes), langue de l'assistant.

![Paramètres, onglet Langues : interface, libellés, assistant](img/fr/parametres-langues.png "Les trois langues : interface, libellés, assistant.")

### Valeurs par défaut {#parametres-valeurs-par-defaut}

IRI de base (utilisée par l'assistant pour ses brouillons), préfixes (table éditable), cible par défaut, conventions de nommage.

![Paramètres, onglet Valeurs par défaut : IRI de base, cible, nommage, préfixes](img/fr/parametres-defauts.png "Les valeurs par défaut.")

### Endpoints SPARQL {#parametres-endpoints-sparql}

Plusieurs endpoints (nom, URL, authentification aucune / basic / bearer, secret masqué et chiffré, graphe par défaut, délai 1-300 s), Tester (`ASK {}`), un actif à la fois, suppression confirmée.

![Paramètres, onglet Endpoints SPARQL : un endpoint actif avec son URL, son délai et les boutons Tester, Modifier, Supprimer](img/fr/parametres-endpoints.png "Les endpoints SPARQL.")

### Affichage {#parametres-affichage}

Le bandeau latéral : automatique (replié sur les écrans de plein canevas), ouvert ou replié. Ce réglage est mémorisé dans ce navigateur, pas sur le serveur. L'onglet Versions est décrit à la section suivante.

### Krakie dans les Paramètres {#krakie-dans-les-parametres}

Krakie est aussi présente sur l'écran Paramètres, sans projet ouvert (L38) : même aquarium en bas à droite, même panneau (Ctrl+K). Elle aide à configurer, surtout au premier lancement, quand aucun LLM n'est encore branché.

- Contexte : la ligne « Contexte » indique l'onglet affiché (par exemple « Paramètres · Fournisseurs LLM »). Krakie connaît la configuration non sensible : fournisseur par défaut, type, modèle et URL des fournisseurs, langues, valeurs par défaut, versions, endpoints SPARQL (hôte et port seulement, type d'authentification). Elle ne reçoit jamais les clés, mots de passe ou jetons enregistrés, et n'en renvoie jamais. Les adresses lui arrivent réduites à l'hôte et au port, sans chemin ni paramètres. Si vous collez un secret dans la conversation, il est masqué avant tout traitement quand il a une forme connue ; une clé sous une forme inhabituelle peut passer. Saisissez les secrets uniquement dans leur champ.
- Sans LLM : avec le fournisseur de démonstration (`mock`) ou un fournisseur non configuré, Krakie répond avec des explications intégrées, par onglet : pas à pas pour brancher Anthropic, un serveur compatible OpenAI ou Ollama, pour ajouter un endpoint SPARQL, choisir les versions ou régler les langues, avec un diagnostic de l'état actuel (par exemple « le fournisseur par défaut est la démonstration »). Avec un fournisseur réel, c'est le modèle qui répond sur la même configuration ; s'il ne répond pas, la réponse intégrée prend le relais.
- Cartes d'actions : « Aller à cette section » (ouvre l'onglet, fait défiler et met le bloc en évidence), « Tester la connexion » (le même test que le bouton de l'onglet, sans rien enregistrer) et « Ouvrir l'aide » (la section du guide de l'onglet). Krakie ne modifie aucun réglage : c'est vous qui cliquez sur « Enregistrer ».
- Aide : le bouton « ? » de la barre du haut ouvre le guide à la section de l'onglet affiché, même sans projet ; l'adresse du guide est alors `#/aide/<page>/<ancre>`.

![Krakie sur l'écran Paramètres : question sur le LLM, réponse pas à pas et cartes Aller à cette section, Tester la connexion et Ouvrir l'aide](img/fr/krakie-parametres.png "Krakie dans les Paramètres : 1 le contexte (l'onglet affiché), 2 les cartes d'actions.")

## 15. Versions des normes et des cibles {#versions-des-normes-et-des-cibles}

L'écran Versions (étape Générer) règle les versions que visent les générateurs : Neo4j, Cypher, Curiosity.Library, SHACL, SPARQL et RDF. Chaque version porte un statut tiré de la référence embarquée (`standards.json`) : recommandée, supportée, obsolète ou fin de support. Rien n'est lu sur Internet.

![Écran Versions : choix des versions de Neo4j, Cypher, Curiosity.Library, SHACL, SPARQL et RDF avec leur statut](img/fr/versions-ecran.png "L'écran Versions.")

- Défaut global : Paramètres, onglet Versions. Un projet qui n'a rien fixé le suit, y compris les projets créés avant ce réglage. Les valeurs d'usine sont Neo4j 5.26 (LTS), Cypher 5, Curiosity.Library 26.11.7740, SHACL 1.0, SPARQL 1.1, RDF 1.1.
- Par projet : sélecteurs de l'écran Versions ; « Défaut global » ramène une famille au défaut.
- Effet sur les fichiers : pour Neo4j, chaque requête de `schema.cypher`, `ingest.cypher` et `validation.cypher` porte le préfixe `CYPHER 25` (ou `CYPHER 5` sur une base calendaire), car ce préfixe ne vaut que pour la requête qui le suit. Les contraintes de type ou de relation absentes d'une version ancienne ne sont pas générées, et le fichier le dit. Pour Curiosity, la version de Curiosity.Library figure dans l'en-tête de chaque fichier C# et dans la commande `dotnet add package`. L'en-tête des fichiers et le rapport de transposition rappellent les versions utilisées.
- SHACL 1.0 : la Recommandation W3C de 2017 est la seule version publiée. « SHACL 1.1 » n'existe pas officiellement ; si une valeur « 1.1 » arrive (ancien réglage, API), elle est lue comme « 1.0 ».
- SHACL 1.2 : ses fonctions (`sh:values`, `sh:targetWhere`…) sont listées, marquées « 1.2 » et désactivées ; aucune n'est écrite dans les exports.
- **Ce qui n'est pas vérifiable** (compatibilité de Curiosity.Library avec votre serveur, syntaxe 4.4, date de la 2026.10.1) est marqué **À VÉRIFIER**.

Krakie répond à « quelles versions ? » (« which versions? ») et propose une action « Ouvrir les versions ». « Mets à jour les versions » propose d'appliquer les versions recommandées, ce que vous confirmez par « Appliquer » (annulable).

À l'ouverture d'un projet dont une version est obsolète ou en fin de support, Krakie l'annonce une fois par session dans une bulle discrète ; « Plus tard » est mémorisé pour ce projet jusqu'à la prochaine mise à jour de la référence.

## 16. Documentation intégrée et aide {#documentation-integree-et-aide}

Le guide est embarqué dans l'application (L28) : il se lit hors ligne et correspond toujours à la version installée, car il est compilé avec le front à partir de `docs/guide/*.md`.

- Ouvrir : entrée Documentation de la section Outils du bandeau latéral, ou bouton « ? » de l'en-tête de chaque écran de projet et de l'écran Paramètres. Le bouton ouvre directement la section qui décrit l'écran courant (ou l'onglet affiché des Paramètres).
- Lire : sommaire à gauche (replié derrière le bouton « Sommaire » sur mobile), liste des pages du guide au-dessus (utilisateur, limites, contribuer, API, architecture, règles, glossaire, journal des versions). Les titres, tableaux, blocs de code colorés et liens sont rendus ; les liens vers un autre fichier `.md` du guide ouvrent la page correspondante dans l'écran.
  ![Écran Documentation : liste des pages du guide, champ de recherche et sommaire à gauche, texte à droite](img/fr/documentation.png "La documentation intégrée : 1 les pages du guide, 2 la recherche, 3 le sommaire.")
- Chercher : le champ de recherche surligne les occurrences dans la page affichée et donne leur nombre ; Entrée et Maj+Entrée passent à la suivante ou à la précédente, Échap efface.
- Adresse stable : `#/projet/<id>/documentation/<page>/<ancre>` (ou `#/aide/<page>/<ancre>` hors projet, depuis les Paramètres). L'ancre est écrite explicitement en fin de titre dans les fichiers traduits (`## 8. Analyse & arbitrage {#analyse-arbitrage}`), donc elle ne change pas quand on renumérote ou reformule un titre. Sans `{#id}`, l'ancre est le titre sans accents ni numéro de section.
- Langue : si une version anglaise d'un fichier existe (`<nom>.en.md`), elle s'affiche quand l'interface est en anglais. Sinon la version française s'affiche avec le bandeau « Documentation available in French only ». Les pages utilisateur, limites, contribuer, API et journal des versions existent en anglais. Les fichiers français et anglais d'une page portent les mêmes ancres `{#id}` : le bouton « ? » et Krakie ouvrent la bonne section dans les deux langues.
- Krakie : les demandes « aide », « comment ça marche ici », « doc » (en anglais « help », « how does this work ») renvoient une carte Aide avec le titre de la section de l'écran courant, un résumé de deux ou trois lignes et le bouton « Ouvrir l'aide ».
  ![Carte d'aide de Krakie : titre de la section du guide pour l'écran courant et bouton Ouvrir l'aide](img/fr/krakie-aide.png "La carte d'aide : 1 le bouton qui ouvre la bonne section du guide.")
- Pour les mainteneurs : la correspondance écran vers section vit dans `backend/ontoforge/assistant/help_map.json` ; `backend/tests/test_help_map.py` vérifie que chaque ancre existe dans le guide français et dans sa version `.en.md`. Un nouveau fichier dans `docs/guide/` apparaît tout seul dans l'écran à la prochaine compilation.

## 17. Visite guidée {#visite-guidee}

Krakie peut vous faire le tour de l'outil en 21 étapes (environ 5 minutes) : l'écran s'assombrit, l'élément expliqué est entouré d'un halo teal et une bulle dit à quoi il sert. La visite suit le parcours Concevoir → Vérifier → Transposer → Générer sur le projet de démo automaint.

![Visite guidée : écran assombri, bulle de Krakie qui explique l'éditeur graphique](img/fr/visite-guidee.png "Une étape de la visite guidée : la bulle de Krakie explique l'élément entouré.")

- Lancer : bouton route (« Visite guidée ») dans la barre du haut, carte « Découvrir OntoForge » du tableau de bord, ou proposition affichée à la première ouverture d'un projet. Sans projet ouvert, la visite propose de créer le projet de démo « Démo automaint ».
- Naviguer : boutons Précédent / Suivant, ou touches ← et →. Échap ou « Passer la visite » ferme la visite ; elle ne se reproposera plus (mémorisé dans le navigateur, clé `ontoforge.tour.done`).
- Mobile (moins de 900 px) : la bulle occupe le bas de l'écran, sur toute la largeur.
- Lien direct : ajouter `?tour=1` à l'adresse, par exemple `#/projet/<id>/tableau?tour=1`.
- Enregistrement vidéo : `window.ontoforgeTour.start()` (ou `start({ demo: true })` pour créer la démo sans demander), `goto(i)`, `next()`, `prev()`, `stop()` et `state()`.

## Sur téléphone et tablette {#sur-telephone-et-tablette}

OntoForge se consulte et se corrige du bout des doigts. Sur un téléphone (écran de 700 px de large ou moins, ou paysage de moins de 500 px de haut) l'application change de forme : un en-tête court (retour, nom du projet, partage), cinq onglets en bas et des fiches qui montent du bas de l'écran. Sur une tablette (iPad en portrait compris) la mise en page large est conservée, avec des cibles plus grandes pour le doigt. Rien ne change sur ordinateur.

![Téléphone : tableau de bord avec la carte des constats perdus, parcours en quatre lignes et barre d'onglets](img/fr/mobile-accueil.png "Le tableau de bord sur téléphone : en-tête court en haut, la carte des constats perdus puis le parcours au milieu, les cinq onglets en bas.")

### Les cinq onglets {#telephone-onglets}

- **Accueil** : ce qu'il faut faire maintenant, le parcours en quatre lignes (Concevoir, Vérifier, Transposer, Générer) et l'activité récente. Le reste du tableau de bord est rangé dans des panneaux repliables (voir plus bas). Il n'y a pas de raccourcis : la barre d'onglets suffit.
- **Ontologie** : le graphe, ou la liste (bouton « Liste » / « Graphe » en haut de l'écran). Le dernier choix est mémorisé.
- **Requêtes** : une phrase en langage naturel, la phrase guidée, et les résultats en cartes plutôt qu'en tableaux.
- **Arbitrer** : une carte par point à décider ; le badge indique combien il en reste.
- **Plus** : la carte métier en tête, puis les autres écrans (conformité, SHACL, modèle cible, exports, versions, assistant), la documentation et le compte. Il n'y a plus de tiroir latéral.

![Téléphone : onglet Plus avec la carte métier, les écrans et la mention « Sur ordinateur »](img/fr/mobile-plus.png "L'onglet Plus : la carte métier en tête, les écrans réservés à l'ordinateur signalés, « M'envoyer le lien » en bas de la liste.")

### L'atelier métier sur téléphone et tablette {#telephone-atelier}

- Sur téléphone, tout le monde participe, éditeur compris : écrire un post-it au pouce (le formulaire est en tête), toucher un post-it pour y coller une gommette, consulter le glossaire et les questions, proposer. Le mur s'affiche en liste (un groupe par carte) ; « Mur » montre le tableau à deux dimensions.
- Le poste du BA (ranger le mur, frise, désaccords, fiches de règle, matrice des sources) s'ouvre sur tablette ou ordinateur, et un bandeau le dit à l'éditeur qui ouvre l'atelier sur son téléphone.
- Sur tablette, le poste du BA tient en une colonne qui défile. Les post-it se glissent au doigt, « Sélection multiple » remplace Ctrl + clic, et les liens se tirent depuis la poignée ou se créent par appui long.
- Déroulé sur téléphone : le bouton « Déroulé » de la barre montre les phases, leur durée et la phase en cours ; le scribe y change de phase (« Passer à cette phase »). L'éditeur du déroulé (activer, réordonner, durées, phases personnalisées) est trop dense pour un petit écran : l'écran le dit et renvoie à la tablette ou à l'ordinateur, où il s'ouvre en entier et se manipule au doigt.
- Krakie : sur téléphone, Krakie se tient en tête du mur, sous le formulaire de post-it, avec son état ; en mode actif, ses remarques s'y affichent en bulles.
- Séance en pause ou close : un bandeau le dit en haut de l'écran du téléphone, et le formulaire de post-it est grisé avec l'explication. Le marqueur ≠ apparaît aussi au glossaire du téléphone.
- Demandes (pause, clarification, main levée) : sur téléphone, le bouton « Demander… » se tient au-dessus de la barre d'onglets (il s'efface quand le clavier est ouvert) et ouvre une feuille qui monte du bas, aux grands boutons ; sur tablette, il se tient en bas à droite de l'atelier, avec son panneau juste au-dessus ; sur tablette, la pastille « Demandes » du poste du scribe ouvre le volet. Voir « Demandes des participants ».

![Téléphone : le déroulé de la séance, la phase en cours et « Passer à cette phase »](img/fr/atelier-mobile-deroule.png "Le déroulé sur téléphone : lecture et changement de phase.")

![Téléphone : la feuille « Demander… », trois grands choix, le sujet et un mot pour le scribe](img/fr/atelier-mobile-demander.png "Demander au téléphone : une feuille qui monte du bas.")

![Téléphone : le mur en liste, un groupe par carte, post-it à toucher pour une gommette](img/fr/atelier-mobile-mur.png "L'atelier sur téléphone : le mur en liste.")

### Fiches, graphe et carte {#telephone-fiches-graphe}

- **Fiche du bas.** Toucher une classe ou une propriété ouvre une feuille qui monte du bas : tirer la poignée pour l'agrandir ou la fermer, ou toucher la croix. Elle se manipule aussi au clavier et se lit au lecteur d'écran.
- **Graphe.** Pincer pour zoomer, glisser pour déplacer la vue, toucher un nœud pour ouvrir sa fiche, appui long pour les actions (voir la fiche, centrer, et pour qui peut modifier le projet, ajouter une sous-classe ou une propriété). Les nœuds ne se déplacent pas par accident ; « Tout voir » ajuste la vue, la recherche centre le nœud trouvé et la légende se replie.
- **Carte métier.** Même gestes : pincer, glisser, toucher pour la fiche. Elle est en lecture seule sur téléphone.

![Téléphone : graphe de l'ontologie, étiquettes entières, bouton Tout voir](img/fr/mobile-graphe.png "Le graphe au doigt : les étiquettes ne sont pas coupées, le bouton « Tout voir » ajuste la vue.")

### Modifier depuis le téléphone {#telephone-modifier}

Une petite correction se fait sur place, depuis la fiche d'une classe ou d'une propriété : **ajouter une sous-classe**, **ajouter une propriété** (attribut ou relation), **renommer** ou **décrire** (libellé et commentaire). Ces changements suivent les mêmes règles qu'ailleurs : verrou optimiste (conflit signalé si quelqu'un a modifié le projet entre-temps), journal d'activité. Un lecteur du projet ne voit aucun bouton de modification.

![Téléphone : fiche d'une classe avec les boutons Sous-classe, Propriété et Renommer ou décrire](img/fr/mobile-fiche.png "La fiche d'une classe : trois boutons pour ajouter une sous-classe, ajouter une propriété, renommer ou décrire.")

L'édition lourde reste « Sur ordinateur » : tracer dans le graphe, éditeur de fichiers Turtle, grille des shapes SHACL, carte métier en édition. Ces écrans sont marqués dans « Plus », avec le bouton « M'envoyer le lien » qui partage l'adresse (feuille de partage du téléphone, ou copie dans le presse-papiers).

### Arbitrer au pouce {#telephone-arbitrer}

Chaque point à décider est une carte : la recommandation est présélectionnée, « Valider ce choix » prend une décision en un toucher, « Pourquoi cette recommandation ? » explique, « Passer » garde le point pour plus tard. Si plusieurs points suivent la même règle, « Appliquer la recommandation aux N de la règle » les décide d'un coup, avec cinq secondes pour annuler. Les pastilles « À arbitrer », « Perdus » et « Faits » filtrent la liste.

![Téléphone : carte d'arbitrage avec option recommandée et bouton Valider ce choix](img/fr/mobile-arbitrage.png "Une carte d'arbitrage : l'option recommandée est présélectionnée, « Valider ce choix » décide en un toucher.")

### Krakie sur téléphone {#telephone-krakie}

Un bouton rond de 56 px reste posé au-dessus de la barre d'onglets (l'aquarium reste réservé à l'ordinateur). Il ouvre un panneau plein écran, sans rien de coupé ; le clavier du téléphone ne cache pas la zone de saisie. **Le modèle de langage se choisit juste au-dessus de la zone de saisie** : la liste reprend les fournisseurs configurés dans Paramètres (par exemple Claude, Gemini ou Mock), comme sur ordinateur, et le choix est mémorisé dans ce navigateur. Avec un seul fournisseur, son nom s'affiche sans liste. Aucune clé ni adresse n'apparaît, pour personne, même pour un lecteur du projet. La visite guidée n'est pas proposée sur téléphone : elle vise le bandeau latéral, qui n'existe pas sur cette taille d'écran.

![Téléphone : panneau Krakie avec le choix du modèle au-dessus de la zone de saisie](img/fr/mobile-krakie.png "Krakie sur téléphone : le modèle utilisé, à changer d'un toucher, se trouve juste au-dessus de la zone de saisie.")

### Panneaux repliables {#telephone-panneaux}

Sur téléphone, les blocs de réglage et d'information (accueil, versions, requêtes sauvegardées) sont des panneaux qu'on déplie d'un toucher. **Replié**, un panneau affiche son titre suivi d'une courte description en gris (« Périmètres — définir les périmètres de votre ontologie ») ; **ouvert**, il n'affiche plus que son titre et son contenu. Tout est replié par défaut, sauf le panneau principal de l'écran (par exemple « Versions visées par ce projet »). L'état de chaque panneau est mémorisé par écran, sur ce navigateur ; le clavier fonctionne (Entrée ou Espace).

![Téléphone : accueil avec un panneau ouvert et les autres repliés](img/fr/mobile-panneaux.png "Les panneaux : un panneau ouvert (titre seul), les autres repliés avec leur description.")

### Confort de lecture {#telephone-confort}

Cibles de 44 px au moins, champs de saisie à 16 px (le navigateur ne zoome pas à la saisie), clair et sombre, français et anglais, aucun défilement horizontal, animations réduites si le téléphone le demande (`prefers-reduced-motion`). Les recettes `tools/recette/mobile_l44.mjs` (iPhone 15, Pixel 7, iPad mini) et `mobile_audit.mjs` le vérifient.

## 18. Easter egg {#easter-egg}

OntoForge cache un petit jeu avec Krakie. Il n'a aucun lien avec le travail sur les ontologies et ne touche à aucune donnée de vos projets. Un indice discret est caché dans la page Paramètres : à vous de le trouver. Le jeu se joue au clavier ou au doigt, se met en pause tout seul quand l'onglet est masqué, respecte la préférence « réduire les animations » et se quitte avec Échap.

## 19. Un exemple de bout en bout (10 minutes) {#un-exemple-de-bout-en-bout-10-minutes}

1. Projets → « Nouveau projet » depuis automaint ; le tableau de bord s'ouvre.
2. Ontologie : repérer le graphe, double-cliquer sur le fond pour créer une classe, Ctrl+Z pour annuler ; créer un périmètre depuis deux classes.
3. Conformité : conforme DL ; quelques avertissements de bonnes pratiques. SHACL : valider `samples/automaint/automaint-data.ttl` : 4 violations.
4. Analyse : cible Curiosity → « Accepter toutes les recommandations ». Modèle cible puis Exports : zip et `rapport-transposition.md`.
5. Paramètres → Endpoints : déclarer votre endpoint SPARQL ; y charger au préalable `samples/automaint/automaint-demo-data.ttl` (40 véhicules, 120 ordres de réparation).
6. Requêtes : « véhicules réparés par Camille » → ajuster la phrase → Exécuter → graphe.
7. Assistant : déposer un CSV, lancer le brouillon, accepter deux éléments, Voir dans l'éditeur.

## 20. Aller plus loin {#aller-plus-loin}

- Comprendre une règle : [`regles.md`](regles.md) ; vocabulaire : [`glossaire.md`](glossaire.md).
- Ce que l'outil ne fait pas (encore) : [`limites.md`](limites.md).
- API REST pour automatiser : [`api.md`](api.md) ; modules : [`architecture.md`](architecture.md).
