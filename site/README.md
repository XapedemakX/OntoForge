# Site vitrine OntoForge

Site statique, sans dépendance : anglais à la racine, français sous `fr/`. Les pages HTML sont générées depuis `_src/` et commitées, si bien que `site/index.html` s'ouvre directement dans un navigateur (`file://`), en mode brouillon.

- Textes : `_src/content.mjs` (en et fr, mêmes clés), reflétés dans `docs/editorial/textes-site.en.md` et `textes-site.md`. Réglages : `_src/config.mjs`.
- Régénérer le brouillon commité : `node site/_src/build.mjs`.
- Vérifier : `node site/_src/verify.mjs` (ou `node site/_src/verify.mjs site-dist --base /ontoforge/`). Toutes les pages, en et fr : liens, ancres, mots interdits, titres, puis dans Chromium à 1440, 820, 400 et 340 px, en clair et en sombre : débordement, contrastes, images, erreurs, requêtes externes, clavier.

## Règles de contenu

- Aucun lien ni mention d'un dépôt de code, aucune promesse de code accessible, aucune invitation à installer l'outil. `verify.mjs` échoue si un de ces mots revient.
- Pas d'adresse de contact, de tarif, de client ni de chiffre sans source dans le dépôt.
- Les articles portent l'étiquette « Brouillon » et le blog n'est lié que dans le pied de page tant que `BLOG_DRAFT` vaut `true` dans `config.mjs`. Une fois les articles validés par Jerem, passer à `false` : l'étiquette disparaît et le blog revient dans le menu.

## Documentation publiée

Les pages `docs/*.html` et `fr/docs/*.html` sont tirées de `docs/guide/` (en lecture seule) par `_src/guide.mjs` :
- seules les sections listées dans `DOC_PAGES` sont publiées : guide utilisateur par thème, 66 règles, glossaire ;
- sont écartés : démarrage, sécurité, comptes, paramètres, architecture, API, contribution ;
- les renvois internes (lots, décisions, fichiers, variables du serveur) sont retirés, avec la parenthèse ou la phrase qui les porte. `node site/_src/build.mjs --show-cuts` les liste : à relire après chaque changement du guide ;
- la construction s'arrête s'il reste un renvoi interne, ou si une section listée a disparu du guide.

La page « Limites connues » est écrite à la main dans `content.mjs` : `docs/guide/limites.md` cite trop de comptes rendus internes. La mettre à jour quand une limite change.

## Captures

```bash
cd frontend && npm ci && npm run build && cd ..
PYTHON=<python avec les dépendances du backend> RAW_DIR=<dossier de travail> node site/_src/captures.mjs
RAW_DIR=<dossier de travail> python3 -I site/_src/images.py
node site/_src/og.mjs
```

`captures.mjs` lance un backend jetable (ports 8961 et 4961, réponses simulées, données temporaires) et photographie l'exemple AutoMaint en anglais et en français, en clair et en sombre, sur ordinateur et sur téléphone. Un seul écran : `node site/_src/captures.mjs requete`. Les fichiers bruts restent hors du dépôt, les WebP remplacent ceux de `assets/img/app/`.

## Mettre en ligne sur un hébergement mutualisé

Décision D-L54-04 : le site est servi à `https://www.ajlx.fr/ontoforge/`, sur l'hébergement mutualisé de Jerem. C'est Jerem qui dépose, depuis son PC Windows. Les agents ne manipulent aucun identifiant.

### La commande

Dans PowerShell, à la racine du dépôt :

```powershell
.\tools\site\deposer-site.ps1 -Server <serveur SFTP de l'hébergeur> -User <identifiant>
```

Si PowerShell refuse les scripts : `powershell -ExecutionPolicy Bypass -File .\tools\site\deposer-site.ps1 -Server ... -User ...`

Le script :
1. construit le dossier `site-dist/` (`SITE_URL=https://www.ajlx.fr/ontoforge node site/_src/build.mjs --out site-dist`). Ce dossier n'est pas versionné ; il ne contient pas `_src/` et inclut un `.htaccess` ;
2. vérifie qu'il ne contient que les types de fichiers attendus, puis affiche la liste et la taille ;
3. garde une archive datée dans `tools/site/archives/` (non versionnée) ;
4. demande confirmation (« oui »), puis dépose. En SFTP, c'est `sftp` qui vous demande le mot de passe ou la phrase de votre clé. En FTPS, c'est le script, sans écho. Rien n'est enregistré ;
5. vérifie en HTTPS que l'accueil, `/fr/`, `robots.txt` et une image répondent 200, et que le mode attendu est en place (brouillon `noindex` par défaut).

Options :

| Option | Rôle |
|---|---|
| `-DryRun` | Tout sauf le dépôt et la vérification en ligne |
| `-Protocol ftps` | FTP explicite sur TLS (curl de Windows, `--ssl-reqd`). Le défaut est `sftp` |
| `-Protocol ftp -AllowPlainFtp` | FTP en clair, refusé sans cette option : le mot de passe circulerait sans chiffrement |
| `-Port N` | Port, si l'hébergeur n'utilise pas 22 (SFTP) ou 21 (FTP/FTPS) |
| `-RemotePath /www/ontoforge` | Dossier distant (valeur par défaut, à confirmer) |
| `-Index` | Ouvre le site à l'indexation : retire `noindex`, `X-Robots-Tag` et `Disallow`. **Décision de Jerem seulement** |
| `-FromArchive tools\site\archives\site-AAAAMMJJ-HHmm.zip` | Retour arrière : redépose une version précédente telle quelle |

Pour Linux ou macOS : `tools/site/deposer-site.sh --server ... --user ...`, avec les mêmes options écrites `--dry-run`, `--protocol`, `--index`, `--from-archive`. Il utilise `sftp`, ou `lftp` s'il est installé. Les archives y sont au format `.tar.gz`.

Prérequis sur le PC : Node.js LTS pour construire le site (`winget install OpenJS.NodeJS.LTS`), le client OpenSSH de Windows pour SFTP (Paramètres > Applications > Fonctionnalités facultatives), et `curl.exe` pour FTPS (présent par défaut sur Windows 10 et 11).

### À VÉRIFIER au premier lancement
- **Protocole** proposé par l'hébergeur : SFTP (souvent sur les offres récentes) ou seulement FTPS. Il faut aussi son nom de serveur et son port.
- **Dossier distant** qui correspond à `https://www.ajlx.fr/ontoforge/` : il est souvent sous `/www/` ou `/public_html/`. `/www/ontoforge` est une supposition.
- **SFTP avec mot de passe** : le script passe `-oBatchMode=no` avant `-b`, pour que `sftp` demande le mot de passe malgré le mode fichier de commandes. Si l'invite n'apparaît pas, déposer une clé SSH chez l'hébergeur ou passer en `-Protocol ftps`.
- **Modules Apache** : le `.htaccess` n'utilise que des blocs `<IfModule>`, plus `Options -Indexes`, `ErrorDocument` et `AddType`. Si l'hébergeur interdit `Options` (erreur 500), retirer la ligne `Options -Indexes` du `.htaccess` déposé et prévenir l'équipe.
- **robots.txt** : sous un sous-dossier, les moteurs ne lisent que `https://www.ajlx.fr/robots.txt`, qui appartient au site principal. Le brouillon repose donc sur la balise `noindex` des pages et sur l'en-tête `X-Robots-Tag` du `.htaccess`. À l'ouverture, ajouter `Sitemap: https://www.ajlx.fr/ontoforge/sitemap.xml` au `robots.txt` racine, ou déclarer le sitemap dans la Search Console.

### Liste de contrôle après le dépôt
1. `https://www.ajlx.fr/ontoforge/` et `/ontoforge/fr/` s'affichent, avec les images, en clair et en sombre (bouton de thème).
2. Le sélecteur EN/FR mène à la page équivalente. La bulle de Krakie s'ouvre.
3. Une adresse inexistante, par exemple `/ontoforge/xyz`, affiche la page « Page not found ».
4. `/ontoforge/_src/` n'existe pas (404).
5. Dans les outils du navigateur (Réseau), aucune requête vers un autre site. La console ne montre aucune erreur, ni de CSP.
6. Les en-têtes de la page d'accueil contiennent `X-Content-Type-Options: nosniff`, `Content-Security-Policy: frame-ancestors 'none'` et, en brouillon, `X-Robots-Tag: noindex, nofollow`.
7. Le code source de l'accueil contient `<link rel="canonical" href="https://www.ajlx.fr/ontoforge/">`.

### Revenir en arrière
- Relancer le script avec `-FromArchive` et l'archive datée voulue (`tools\site\archives\`) : la version précédente est redéposée telle quelle, sans reconstruction.
- Les fichiers en trop ne sont pas supprimés à distance, car le script ne fait que des ajouts et des remplacements. Si une page a disparu entre deux versions, la supprimer à la main avec le client FTP/SFTP.
- Retirer le site : supprimer le dossier `ontoforge/` chez l'hébergeur. Le reste de `www.ajlx.fr` n'est pas touché.

### HSTS
L'en-tête `Strict-Transport-Security` est commenté dans le `.htaccess`. Il s'appliquerait à tout `www.ajlx.fr`, pas seulement à `/ontoforge/`, et les navigateurs le gardent en mémoire. Ne l'activer qu'une fois HTTPS en place partout sur le domaine, d'abord avec `max-age=300`.
