# Revue sécurité : dépôt du site (lot L54b, commit e9dbd20f)

Relecteur : secu. Périmètre : tools/site/deposer-site.ps1, deposer-site.sh, test_deposer.sh, .htaccess généré par site/_src/build.mjs (--out), site/README.md « Mettre en ligne », .gitignore.

## Verdict : OK (aucun bloquant)

`bash tools/site/test_deposer.sh` : 24 contrôles OK, « all OK ». Le script PowerShell n'a pas pu être exécuté ici (pas de pwsh) : relu et vérifié statiquement.

## Points vérifiés, conformes
- Mot de passe : jamais en argument ni en variable d'environnement ; pas de fichier ; pas dans l'historique PowerShell (Read-Host -AsSecureString). En SFTP, c'est sftp qui le demande ; en FTPS, il ne transite que par l'entrée standard de curl (--config -). Le lot de commandes sftp ne contient que mkdir et put.
- SecureString : BSTR libéré par ZeroFreeBSTR, SecureString supprimée (Dispose), dans un finally.
- FTPS : ssl-reqd, aucune option de désactivation de la vérification du certificat. SFTP : aucune option StrictHostKeyChecking ni UserKnownHostsFile ; le comportement par défaut (confirmation de la clé d'hôte) s'applique. lftp : idem.
- FTP en clair refusé par défaut dans les deux scripts, avec avertissement si forcé.
- Dossier déposé : pas de _src (reconstruit à neuf), contrôle par liste d'extensions, aucun journal, aucune trace de secret ni de chemin interne (recherche faite sur site-dist). Seuls les fichiers attendus et .htaccess.
- .htaccess : Options -Indexes, nosniff, Referrer-Policy, frame-ancestors, X-Frame-Options, Permissions-Policy, X-Robots-Tag en brouillon, blocs IfModule. HSTS commenté à raison (s'appliquerait à tout l'hôte, mémorisé par les navigateurs). Aucune ouverture de listing.
- Archives locales : issues du seul dossier déposé (sans secret) ; site-dist/, tools/site/archives/ et tools/site/*.local.* ignorés par git.

## Remarques (faible ou info), à traiter dans un lot ultérieur si souhaité
1. Faible : -Server, -User, -RemotePath ne sont pas validés. Un guillemet ou un saut de ligne dans -RemotePath modifierait le lot sftp (qui accepte des commandes locales) ; une valeur de -User commençant par « - » serait lue comme option par sftp. Les valeurs viennent de Jerem seul, donc risque d'auto-erreur, pas d'attaque distante. Correction minimale : liste blanche par expression régulière sur les trois paramètres.
2. Faible : en PowerShell, une copie en chaîne du mot de passe (configuration curl) reste en mémoire managée jusqu'au ramasse-miettes ; on ne peut pas l'effacer. Fenêtre courte, processus local.
3. Faible : build.mjs --out supprime récursivement le dossier cible sans autre garde que « pas site/ ». SITE_URL est inséré tel quel dans le .htaccess et les pages. Entrées maîtrisées par Jerem.
4. Info : le contrôle du dossier est un contrôle d'extensions, pas une recherche de secrets dans le contenu.
5. Info : le README pourrait demander de comparer l'empreinte de la clé d'hôte affichée à la première connexion SFTP avec celle du panneau de l'hébergeur.
6. Info : sous Windows, curl (Schannel) peut échouer sur la vérification de révocation ; ne pas contourner la vérification du certificat, demander plutôt conseil.
