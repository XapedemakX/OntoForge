# L59 : exports Word et PDF de l'atelier

Branche `lot/L59-exports` (depuis main, contenant L58). Code : `backend/ontoforge/workshop/exports_*.py`, `backend/ontoforge/api/workshop_exports.py`, `frontend/src/screens/workshop/ExportBar.tsx`. Tests : `backend/tests/test_l59_exports.py` (29).

Choix : PDF par reportlab (LibreOffice absent de l'image Docker, java seul ; Cloud Run à mémoire limitée) ; logo toujours ré-encodé en PNG (SVG : liste d'éléments autorisés, défusé, rastérisé avec svglib et pypdfium2) ; gabarit en fichiers annexes (pas dans `project.json`) ; routes classées dans `collab.routes.ROUTES` depuis le module d'API pour ne pas modifier le fichier partagé.

Captures (rendu vérifié à l'image : .docx converti par LibreOffice, .pdf direct) :
- `fiche-word-1.png`, `fiche-pdf-1.png` : fiche complète ;
- `brouillon-pdf-en-1.png` : fiche incomplète en anglais, mention DRAFT ;
- `compte-rendu-word-1.png`, `-2.png`, `compte-rendu-pdf-1.png`, `-2.png` : compte rendu avec logo et pied de page personnalisé.

~~À CONFIRMER : champ « décision » libre dans le compte rendu~~ : tranché le 06/12, les décisions sont déduites des données du projet (D-L58-09). Rendu après import dans Google Docs : À VÉRIFIER.

## Réalisé / reste (clôture, 07/12)

Réalisé : fiche de règle et compte rendu en Word et PDF, gabarit et logo par projet, bouton « Exporter » de la restitution, désaccords et issues dans le compte rendu (section 9), correctifs SEC-L59-07 et 08 (logo SVG borné, rendu sous sémaphore avec cache), guide fr/en, API, limites.
Reste : essai réel d'import dans Google Docs ; gabarit par organisation et couleurs réglables à l'écran (API seulement) ; PDF sans idéogrammes ; signaux d'alerte écartés avec « Fait » absents du compte rendu (scout F8).
