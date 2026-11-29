# L57 : doc-ok (documentaliste)

Verdict : OK, après corrections. Commit 13ef770 relu contre le code, les revues it1 et it2 et `journal/decisions.md`. Tests : `tests/test_dev_docs.py`, `test_docs_bilingual.py`, `test_help_map.py`, `test_l57_workshop_screens.py` : 261 passés.

## Vérifié
- Guide fr/en « Conduire un atelier métier » : parité des puces et des 3 captures par langue ; libellés d'interface comparés à `fr.json` / `en.json` (phases, couverture, priorités, états de direct, « Réactions pour tous », « Rendre la main », « Vue participant »). Captures `atelier-poste-ba`, `atelier-vue-projetee` relues : à jour (consigne, « Réactions pour tous », « en attente », « Indispensable »). Aucun terme OWL dans la partie BA ; `dcterms:source` et `skos:*` seulement dans « Pour l'architecte ».
- Décisions reflétées : votes anonymes projetés, prénoms au scribe seul (SEC-L57-01), propositions en attente projetées sans auteur, réactions au choix du BA (D-L57-04, `reactions_public`, `projection`), libellés « métier (technique) », consignes par phase, export désactivé jusqu'à L59.
- CONTRACTS §21 (ajouts L57) conforme au code (`workshop_view`, `visible_votes`, `projection`, `_vote_event`). Délais du direct (900 s de main inactive, 2 s de relevé, 3 min, 2/5/10 s) confirmés.

## Corrigé
- Guide fr/en : libellé de la promotion exact (« Que représente « Ordre de travail » ? », « Valeur de liste (énumération) », « relier à l'existant ») ; participant : retrait d'un vote ou d'une proposition en attente, réactions sans total tant que « Réactions pour tous » est éteint, « en attente du scribe ».
- CHANGELOG fr/en : les prénoms des votants ne vont pas avec les propositions ; précisé : auteur de la proposition, votants sur la fiche du terme.
- `docs/dev/19` fr/en : D-L57-04 ajouté à « Décisions ».
- Aide contextuelle (`help_map.json`, écran `workshop`) : « questions de compétence » remplacé par « questions auxquelles le modèle doit répondre » (jargon dans un texte lu par le BA).
- `docs/explorations/atelier-metier.md` : section « Réalisé en L57 » ajoutée ; statut d'en-tête et « Reste à faire » de L56 mis à jour ; reste : L58 (Krakie collègue, tableau blanc), L59 (export), L60, L61, accès sans compte.

## À confirmer (Jerem / chef)
- D-L57-02 et D-L57-04 ne sont pas dans `journal/decisions.md` (seul D-L57-01 y est) ; D-L57-03 n'existe nulle part dans le dépôt. Les chapitres et le code les citent : à consigner.
- L'événement `contribution.added` porte le prénom de l'auteur (`name`) ; CONTRACTS §21 dit « identifiants et vocabulaire métier ». Sans effet sur la projection (le bandeau n'affiche pas d'auteur) ; à nuancer au §21 si `secu` le juge utile.
- Texte hostile des captures : plus de chaîne d'attaque (corrigé en it1).
