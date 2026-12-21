# OntoForge.exe (Windows) / OntoForge.exe (Windows, English below)

## Français

Ce dossier reçoit **le dossier de l'application Windows** : `OntoForge.exe`, `_internal\` (Python, front, exemples) et `_internal\jre\` (Java minimal pour le raisonneur HermiT). Pas de zip : on copie ou on clone ce dossier tel quel, puis on double-clique `OntoForge.exe`. Mode d'emploi : `docs/guide/pc.md`.

**Il n'y a pas encore d'exécutable ici**, et c'est volontaire : un `.exe` ne peut être construit que sur Windows et rien n'est committé sans action de Jerem.

Comment il est produit :
1. GitHub, onglet Actions, workflow **« Build OntoForge.exe (Windows) »**, bouton « Run workflow ».
2. Par défaut le workflow construit et vérifie (recette) sans rien committer. Cocher **`commit_to_repo`** pour committer le résultat dans `dist/windows/` sur la branche `build/windows-exe` (ouvrir ensuite une demande de fusion).
3. Les fichiers sont stockés avec **Git LFS** (`.gitattributes`). Il faut `git lfs install` avant de cloner pour récupérer les vrais fichiers ; sans LFS on ne reçoit que de petits fichiers « pointeurs ». Le dossier pèse environ 300 à 400 Mo : surveiller les quotas LFS de GitHub (stockage et bande passante, À VÉRIFIER) ; chaque mise à jour ajoute une nouvelle version.
4. Construction à la main : `python deploy/pc/make_jre.py --out jre-pc` puis `python deploy/pc/build_exe.py --jre jre-pc`, sur Windows.

L'exécutable n'est pas signé (signature de code prévue plus tard) : SmartScreen affichera un avertissement.

## English

This folder receives **the Windows application folder**: `OntoForge.exe`, `_internal\` (Python, front end, examples) and `_internal\jre\` (minimal Java for the HermiT reasoner). No zip: copy or clone this folder as is, then double-click `OntoForge.exe`. How-to: `docs/guide/pc.en.md`.

**There is no executable here yet**, on purpose: an `.exe` can only be built on Windows and nothing is committed without Jerem's action.

How it is produced:
1. GitHub, Actions tab, workflow **"Build OntoForge.exe (Windows)"**, "Run workflow".
2. By default the workflow builds and checks (recipe) without committing anything. Tick **`commit_to_repo`** to commit the result to `dist/windows/` on the `build/windows-exe` branch (then open a pull request).
3. Files are stored with **Git LFS** (`.gitattributes`). Run `git lfs install` before cloning to get the real files; without LFS you only get small "pointer" files. The folder weighs about 300 to 400 MB: watch GitHub's LFS quotas (storage and bandwidth, TO BE VERIFIED); every update adds a new version.
4. By hand: `python deploy/pc/make_jre.py --out jre-pc` then `python deploy/pc/build_exe.py --jre jre-pc`, on Windows.

The executable is not signed (code signing planned for later): SmartScreen will show a warning.
