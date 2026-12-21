# L91 : OntoForge sur ton PC (rapport)

Livré : lanceur local (`pclauncher.py`, `localseed.py`), exécutable Windows par PyInstaller (dossier, Java minimal embarqué), script Linux/macOS, workflow Windows manuel, doc fr/en, recette Linux `tools/recette/l91_pc.py` (23/23 avec `--reason`, sources et exécutable gelé).

Correctifs de la revue de sécurité (SEC-L91-01 à 03) : voir `lots/L91.md`. Ouverts : SEC-L91-04 à 06 (chaîne de build) jusqu'à la première publication ; plafonds Windows (D-L91-01).

Distribution : dossier `dist/windows/` via Git LFS (D-L91-06), aucun binaire committé. À faire par Jerem : lancer le workflow sur GitHub, tester `OntoForge.exe` sur Windows (démarrage, fermeture de fenêtre, SmartScreen, antivirus), vérifier les quotas LFS.
