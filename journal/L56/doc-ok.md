# L56 : passe du documentaliste

Verdict : OK. Vérifié contre le code (`backend/ontoforge/workshop/*`, `api/workshop.py`) le 29/11, commit de départ 056fee1.

## Contrôlé et exact
- `docs/CONTRACTS.md` §21 : routes, niveaux de droit, codes d'erreur (409 `scribe_*`, 429 `too_many_streams`, `contribution_*`, 403 `access_context_missing`), limites (50 séances, 2 000 termes, 500 questions, points ouverts et règles, 30 participants, 20 synonymes ; textes), flux (30 par projet, 60 au total, 4 par compte, 240 s, battement 15 s, réveil 0,25 s, tampon de 500 événements, sondage 2 000 ms), file (30 par minute, 300 en attente, 50 par auteur, 3 000 au total), bail du scribe (900 s), minuteur : tout concorde avec `events.py`, `inbox.py`, `service.py`, `messages.py`.
- Chapitre 19 fr / en : mêmes titres et mêmes ancres (contrôlé par `test_dev_docs.py` et à la main), chemins et symboles existants.
- Chapitre 17 fr / en et `deploy/cloudrun/README.md` : `--concurrency` 120 au moins, marqué `À VÉRIFIER` ; `--timeout 300` et `--max-instances 1` confirmés (README, scripts) ; `env.yaml` et scripts non modifiés par le lot.
- `docs/dev/README` fr / en : 19 chapitres au sommaire, ligne 19 présente.
- `journal/decisions.md` D-L56-01 : cohérent avec §21.
- CHANGELOG fr / en L56 : chiffres et identifiants concordants.

## Écarts corrigés
- §21, chapitre 19 fr / en, CHANGELOG fr / en : les finitions it2 n'y étaient pas. Ajouts : avertissement `link_label_ignored`, indice `suggest: {kind: "link", iri}` dans `glossary_hints` (n'abaisse pas `level`), terme gardé en `skos:altLabel`, mots génériques normalisés avec `nkey`, réponse de promotion `{term, iri, warnings, can_undo}`.
- CHANGELOG fr / en : ligne sur `--concurrency` ajoutée.
- D-L56-01 : mise à jour du 29/11 (conception validée par `secu` sous dix conditions, accès sans compte non codé).
- `docs/explorations/atelier-metier.md` : statut mis à jour et section « Réalisé en L56 » (fait, reste à faire : L57 à L61, SHACL des règles, accès sans compte, recette Cloud Run).

## Guide utilisateur
Non modifié : L56 n'a pas d'écran, aucune fonction visible. Les écrans et la section du guide viennent avec L57.

## Reste à confirmer (inchangé)
- `--concurrency` 120 sur la démo (À VÉRIFIER) ; passage du flux sans retard derrière le frontal de Cloud Run (À CONFIRMER).
- `docs/dev/README` annonce « état vérifié le 23 novembre 2026 (L51) » : date du manuel, pas touchée.
- Nombre de tests : 1810 (rapport) ; non reporté dans la doc.
