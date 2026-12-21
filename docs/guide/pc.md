# OntoForge sur ton PC {#pc}

OntoForge tourne sur ton ordinateur, sans compte, sans clé, sans Internet une fois installé : un double-clic sur `OntoForge.exe` (Windows), le navigateur s'ouvre sur un exemple prêt à interroger. C'est la même application que la version en ligne : éditeur, conformité, SHACL, analyse et arbitrage, exports (dont OGS), requêtes (guidées, Devinette), Krakie unique, triplestore local.

## Prérequis {#pc-prerequis}

- **Windows 10 ou 11** (64 bits) : rien d'autre à installer. Ni Python, ni Docker, ni Java (un Java minimal est embarqué pour le raisonneur).
- Un navigateur récent (Edge, Chrome, Firefox). Environ 300 à 400 Mo de disque pour le dossier du programme (Java inclus ; 273 Mo mesurés sous Linux), plus tes données.
- Linux et macOS : pas d'exécutable fourni ; voir [Linux et macOS](#pc-linux-macos).
- Raisonneur OWL 2 DL (bouton « Raisonner avec HermiT ») : il utilise le Java **embarqué** dans le dossier du programme (`jre`), avant tout Java installé sur le PC ; le PATH de Windows n'est pas modifié.

## Où trouver l'exécutable {#pc-ou-trouver}

L'application Windows est un **dossier** (`OntoForge.exe` et ses fichiers, Java inclus), sans zip, rangé dans le dépôt, dossier `dist/windows/`, avec **Git LFS**. Installe Git LFS (`git lfs install`), clone ou mets à jour le dépôt : le dossier est complet. Sans LFS tu n'obtiens que de petits fichiers « pointeurs ». Taille : environ 300 à 400 Mo.

Tant que `dist/windows/` ne contient que `LISEZMOI.md`, aucun exécutable n'a été construit : il se construit sur Windows, à la demande (workflow manuel « Build OntoForge.exe (Windows) », case `commit_to_repo`, sur la branche `build/windows-exe`). Rien n'est committé sans cette action. Quotas de stockage et de bande passante Git LFS de GitHub : À VÉRIFIER avant une publication régulière.

## Lancer en 3 étapes {#pc-lancer}

1. Récupère le dossier de l'application (voir [Où trouver l'exécutable](#pc-ou-trouver)) et pose-le où tu veux (par exemple `C:\Outils\OntoForge`). Pas de zip à décompresser.
2. Double-clique `OntoForge.exe`. Une fenêtre noire s'ouvre : c'est le moteur, laisse-la ouverte. Au premier lancement, Windows peut demander d'autoriser le programme (voir [Avertissement SmartScreen](#pc-smartscreen)). Le pare-feu ne devrait rien demander : OntoForge n'écoute que ce poste (À VÉRIFIER sur un vrai Windows).
3. Le navigateur s'ouvre tout seul sur le projet **AutoMaint (exemple sur ce PC)**, écran Requêtes. Si ce n'est pas le cas, l'adresse est affichée dans la fenêtre (`http://127.0.0.1:` suivi du port).

Le port est choisi libre à partir de 8088. Pour en imposer un : `OntoForge.exe --port 9000`.

## L'exemple pas à pas {#pc-exemple}

Le projet AutoMaint (maintenance automobile : 24 classes, shapes SHACL) est créé au premier lancement, avec ses données de démonstration (40 véhicules, 120 ordres de réparation) déjà chargées dans le triplestore local du projet.

1. **Requêtes** : tape « véhicules réparés par Camille » ; la phrase guidée s'affiche ; choisis le triplestore local du projet comme source ; exécute. Compare les versions SPARQL, Cypher et Curiosity. L'onglet Devinette est actif.
2. **Conformité** puis **SHACL** : valide les données du triplestore (aucune violation attendue sur le jeu de démonstration).
3. **Analyse** : choisis Neo4j ou Curiosity, lis les constats « auto / à arbitrer / perdus ». **Exports** : DDL Cypher, export OGS, `Schema.cs`.
4. Crée ensuite ton propre projet (**Projets**, « Nouveau projet ») : il vit à côté de l'exemple.

## Où sont mes données {#pc-donnees}

Tout est dans un seul dossier, `OntoForge` dans ton dossier personnel (`C:\Users\<toi>\OntoForge`). Pour le changer : `OntoForge.exe --home D:\MesDonnees\OntoForge` (ou la variable `ONTOFORGE_HOME`).

| Sous-dossier | Contenu |
|---|---|
| `data` | projets, versions, réglages |
| `keys` | clé qui chiffre les secrets enregistrés (par exemple une clé d'API que tu ajoutes toi-même) |
| `triplestore` | triplestore local ; il se reconstruit tout seul, inutile de le sauvegarder |
| `run`, `logs` | état de l'instance en cours, journal |

**Sauvegarde** : ferme OntoForge, copie `data` et `keys` (ou tout le dossier) ailleurs. Pour restaurer, remets-les à leur place. Aucune télémétrie : rien n'est envoyé hors de ton poste ; l'assistant tourne en mode `mock` (sans clé, sans réseau) tant que tu n'ajoutes pas toi-même un fournisseur dans Paramètres.

## Arrêter {#pc-arret}

- Ferme la fenêtre noire, ou tape `q` puis Entrée dedans, ou Ctrl+C. L'arrêt est propre : les données sont écrites avant la sortie.
- Depuis une autre fenêtre : `OntoForge.exe --stop` (il dépose un signal d'arrêt, il ne tue aucun processus).
- `OntoForge.exe --status` dit si l'instance tourne. Un second double-clic pendant qu'elle tourne rouvre simplement le navigateur.

## Mettre à jour {#pc-maj}

Mets à jour le dépôt (`git pull`, Git LFS installé) puis remplace ton dossier d'application par le nouveau `dist/windows/` (ou pose-le à côté), après avoir fermé OntoForge. Tes données ne sont pas dans le dossier du programme : elles sont retrouvées telles quelles. Fais une copie de `data` avant une mise à jour importante.

## Dépannage Windows {#pc-depannage}

| Symptôme | Que faire |
|---|---|
| « Windows a protégé votre ordinateur » | voir [Avertissement SmartScreen](#pc-smartscreen) |
| La fenêtre se ferme aussitôt | lance `OntoForge.exe` depuis PowerShell (`cd` vers le dossier, puis `.\OntoForge.exe`) pour lire le message ; regarde aussi `logs\ontoforge.log` |
| « Le port N est déjà utilisé » | tu as demandé `--port N` : choisis-en un autre, ou retire l'option |
| Le navigateur ne s'ouvre pas | ouvre l'adresse affichée dans la fenêtre |
| L'antivirus met le programme en quarantaine | exécutable non signé, construit avec PyInstaller (faux positifs fréquents) : ajoute le dossier aux exclusions ; ne désactive pas l'antivirus |
| Premier démarrage lent (10 à 30 s) | normal : l'antivirus analyse les fichiers ; les lancements suivants sont plus rapides |
| Le triplestore paraît vide | ferme et relance : l'exemple recharge ses données au besoin |
| Le raisonneur HermiT est « indisponible » | le dossier `jre` à côté de `OntoForge.exe` a été supprimé ou l'antivirus l'a mis en quarantaine : restaure-le, ou récupère à nouveau le dossier |

## Avertissement SmartScreen {#pc-smartscreen}

L'exécutable n'est pas signé (la signature de code est payante). Au premier lancement, Windows SmartScreen peut afficher « Windows a protégé votre ordinateur ». Ce message est attendu pour tout programme non signé et peu répandu. Vérifie d'où vient le fichier (ton propre build, ou la version publiée par l'équipe), puis « Informations complémentaires » et « Exécuter quand même ». Si tu as téléchargé l'artefact du workflow (GitHub le sert en zip), tu peux aussi faire clic droit, Propriétés, « Débloquer » avant de le décompresser.

## Sécurité {#pc-securite}

- OntoForge écoute **127.0.0.1 seulement** : aucun autre appareil du réseau ne peut s'y connecter. L'API refuse aussi toute requête dont l'adresse n'est pas `127.0.0.1`, `localhost` ou `[::1]` avec le bon port, toute requête d'écriture venant d'un autre site et toute requête vers l'API (`/api/…`, lecture comprise) déclenchée par un autre site (protection contre un site web visité qui viserait ton instance locale ; un lien d'un autre site vers la page OntoForge, lui, s'ouvre normalement) ; les variables d'environnement héritées qui ouvriraient l'instance (mode public, authentification, CORS, proxys) sont ignorées ; `/docs` est fermé. Il n'y a pas de page de connexion, parce que seul ton poste y accède ; toute autre personne qui utilise ta session Windows peut ouvrir l'instance pendant qu'elle tourne.
- Les protections réseau de l'application restent actives pour les endpoints SPARQL et les fournisseurs LLM que tu déclares.
- Le Java embarqué n'est lancé que par le raisonneur HermiT, sur des ontologies que tu charges toi-même ; garde-le à jour en reconstruisant le paquet quand Temurin publie un correctif.
- Limite propre à Windows : les plafonds de mémoire et de temps processeur des calculs isolés (SHACL, requêtes du triplestore local) ne sont pas posés (le délai maximal reste appliqué). Sur Linux et macOS ils le sont.

## Construire l'exécutable {#pc-construire}

Pour l'équipe : l'exécutable se construit **sur Windows** (PyInstaller ne fait pas de compilation croisée). Soit le workflow GitHub « Build OntoForge.exe (Windows) » (lancement manuel), soit :

```powershell
py -3.12 -m venv .venv-pc ; .\.venv-pc\Scripts\activate
pip install -c backend\constraints.txt "backend[reasoner]" -r deploy\pc\requirements-build.txt
python deploy\pc\make_jre.py --out jre-pc
python deploy\pc\build_exe.py --jre jre-pc
```

Résultat : `dist-pc\OntoForge\OntoForge.exe` (dossier, démarrage rapide). `--onefile` produit un seul `OntoForge.exe` : plus pratique à transmettre, mais chaque lancement doit d'abord s'extraire (plus lent, plus de faux positifs antivirus). `make_jre.py` télécharge Eclipse Temurin 21 (licence GPLv2 avec exception Classpath, redistribution permise), **vérifie son empreinte SHA-256** donnée par l'API Adoptium (format de la réponse : À VÉRIFIER), puis crée un Java minimal avec `jlink` (environ 55 Mo) ; le texte de licence (`jre\legal`) reste avec le dossier distribué. Node.js 22 est requis pour construire le front. Le build est **à la demande** : rien n'est publié. Contrôle : `python tools\recette\l91_pc.py --exe dist-pc\OntoForge\OntoForge.exe --reason` (lance réellement HermiT avec le Java embarqué).

Signature de code (prévue plus tard, non faite) : acheter un certificat de signature de code, puis signer `OntoForge.exe` avec `signtool sign /fd SHA256 /tr <horodatage> /td SHA256 /f <certificat>` après le build, sans jamais déposer le certificat dans le dépôt (secret du workflow). L'avertissement SmartScreen disparaît ensuite progressivement avec la réputation du fichier.

## Linux et macOS {#pc-linux-macos}

Depuis les sources : `./deploy/pc/ontoforge-pc.sh` (Python 3.11 ou plus, et Node.js 22 au premier lancement ; Internet requis cette seule fois). Mêmes options, même dossier `~/OntoForge`, arrêt par `./deploy/pc/ontoforge-pc.sh stop`. Variables facultatives : `ONTOFORGE_PC_VENV` (environnement Python du script, défaut `~/OntoForge/venv`), `ONTOFORGE_PC_JRE` (dossier d'un Java à utiliser pour HermiT) et `ONTOFORGE_PORT`. Alternative : Docker, voir le README (`docker compose up --build`, http://localhost:8088).
