# L58 (avec L59 exports et .krk) : doc-ok (documentaliste)

Verdict : OK avec réserves listées plus bas. Branche `integration/L58-L59`, relue contre le code, `docs/CONTRACTS.md` §22 à §23.1, `journal/L58/revue-*.md` et `journal/decisions.md`. Tests : `tests/test_docs_bilingual.py`, `tests/test_help_map.py` verts ; `tests/test_dev_docs.py` : 4 échecs préexistants (chapitres 01 et 17, dossiers cités absents du dépôt suivi, déjà notés dans `journal/L58/defauts.md`), aucun nouveau.

## Documenté
- **Décisions** (`journal/decisions.md`) : D-L58-05 (priorisation en phase 1), D-L58-06 (fiche de règle générique : énoncé, `becomes` contre `must_*`, niveaux de classification, Data Gap, seuil de 3 fiches critiques), D-L58-07 (astuces : 180 s, 15 min, 30 mots, 5 règles après 5 min), D-L58-08 (IA : synthèse en 5 post-it au bac, définition acceptée au mur), D-L58-09 (décisions du compte rendu déduites des données, panneaux « Exemples » et « Priorités » retirés), D-L58-10 (liens nommés), D-L59K-01 (format `.krk`, validée), D-L59-01 (activation de l'IA par un éditeur avec trace, SEC-L59-02, provisoire).
- **`docs/dev/19-atelier-metier` fr/en** : sections Data Therapy (déroulé, mur, fiche de règle, désaccords, liens, Krakie animateur et IA), écrans de L58, exports Word et PDF, archive `.krk` ; décisions et pièges mis à jour (panneaux retirés, état en mémoire). `docs/dev/16-securite` fr/en : SEC-L59 et D-L59-01. README du manuel mis à jour.
- **Guide fr/en** : `utilisateur` (déjà complet pour l'écran ; ajout de l'IA remise à zéro à l'import, trace d'activation, niveaux exclus, plafond), `architecture` (nouvelle section), `api` (plan des routes de l'atelier et archive `.krk`, 503 des exports), `glossaire` (section Data Therapy), `limites` (archive `.krk` : jeux locaux, astuces non conservées, fichiers d'origine ; Krakie animateur et IA ; PDF sans idéogrammes et logo SVG rastérisé déjà présents ; « décision » du compte rendu tranchée), CHANGELOG : une seule section « L58 et L59 » à la place des trois sections issues des fusions.
- `lots/L58.md` (réalisé / reste), `lots/L59.md` (créé, contrat et clôture), `journal/L59/krk.md` et `rapport.md` (réalisé / reste, D-L59K-01 validée), `journal/L58/echanges.md`, `journal/doc/questions.md` (Q-DOC-15 à 17). CONTRACTS §22.1 : « non réalisé » corrigé (export livré, identifiants de phase suivis par les écrans).
- Aucun vocabulaire de domaine ni de client dans les ajouts (exemples génériques).

## Reste à faire (L60 et suivants)
- L60 : marqueur « ≠ » partout, entité fantôme corrigée (le signal actuel vise un groupe vide), référence officielle d'un terme, « toujours / parfois » sur un trait, mode guidé, astuces persistées (aujourd'hui en mémoire, hors `.krk`).
- À confirmer par Jerem : D-L59-01. D-L59K-01 et D-L58-05 à D-L58-10 sont validées (06/12, 23 h 27).
- À VÉRIFIER : import du .docx dans Google Docs ; rôles IA avec un fournisseur réel (seul `mock` exercé) ; flux SSE derrière Cloud Run (déjà noté en L56).
- Les captures du guide (`docs/guide/img/`) n'ont pas été régénérées dans cette passe : à rejouer si l'interface a bougé depuis les revues devfront et scout (liens, désaccords, dialogue).
- Filtre de classification de l'IA : ne couvre ni post-it, ni questions, ni points ouverts (écrit dans `limites`).
- Le signal d'alerte écarté avec « Fait » et les désaccords non tranchés : seuls les désaccords figurent au compte rendu (scout F8 en partie).
