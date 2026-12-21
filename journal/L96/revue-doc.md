# Vérification de la documentation (21/12, demande de Jerem)

Sept passages d'agents, chacun sur ses fichiers, comparés au code : dev backend, dev front, documentaliste (guide en deux passages, API et architecture), requêtage (QGI), W3C (règles), sur Sonnet ; documentaliste sur Haiku pour les skills. Quatre agents au plus en parallèle, aucun changement de code.

## Corrections marquantes

- API : environ 40 routes non documentées, ajoutées.
- `docs/ARCHITECTURE.md` décrivait un prototype JavaScript disparu ; PLAN, PLAN-IT2 et BACKLOG marqués comme documents d'origine.
- Requêtes : lots L86 à L96 décrits (dev et guide) ; bouton « Demander à l'assistant » disparu retiré du guide.
- Règles : trois extraits Turtle ne se lisaient pas (préfixes manquants) ; sévérités, options et comptes réalignés (catalogue 72, registre 70).
- QGI : CodeMirror est embarqué dans `<qgi-view>` (la doc disait l'inverse) ; décisions et tailles à jour.
- Mode PC (`pclauncher`, `LocalGuard`) et exécutable Windows décrits, présentés comme non essayés.

## Non vérifié

- `docs/CONTRACTS.md` §1 à §25 (sauf routes) ; exemples et réponses de `docs/guide/api.md`.
- Guide utilisateur : libellés contrôlés dans les 19 sections, comportements détaillés non contrôlés pour 4, 5, 7, 9 à 11, 13, 16, 18, 19 ; anciennes entrées des limites et du glossaire.
- `docs/dev` 03, 04, 06, 08, 11 et 14 : contrôle automatique ou ponctuel ; règles : textes « Ce qui se perd » et compensations.
- Rien n'a été rejoué dans un navigateur ; URL externes non contrôlées.
- Captures `requetes-*` du guide : `requetes-question.png` est périmée (signalé en légende), les autres probablement.

## Défauts relevés dans le code et les outils (non corrigés)

| Constat | Suite |
|---|---|
| `.dockerignore` et `.gcloudignore` n'excluent pas `dist/windows/` : l'exécutable alourdirait les constructions une fois présent | à corriger avant de versionner l'exécutable |
| `qgi-open-request` est au contrat (`qgi/packages/ui/src/events.ts:11`) mais n'est jamais émis | à trancher : émettre ou retirer |
| `qgi/packages/core/test/execution.test.ts` échoue au lieu d'être sauté si `httpx` manque | mineur |
| `frontend/src/screens/queries/NlBox.tsx` n'est importé nulle part | code mort à retirer |
| `catalog.py` : textes de détection de C02 et D06 incomplets | mineur |
| `backend/tests/test_l53_b13.py` ne couvre pas `deploy-demo.sh` ; Dependabot ne surveille pas `qgi/` | mineur |
| `docs/RULES.md` et `regles.md` tenus à la main, sans test de cohérence avec le catalogue | proposition : test de cohérence |
| `skills/site-vitrine-sobre` cite `previews.py` et `journal/L79/site/app-raw`, absents | à clarifier |

## Intégration continue rouge sur `main` (corrigé le 21/12)

La tâche « Backend (pytest) » échouait sur `main` (7 échecs, 11 erreurs, dont 083c0ee et 91607aa), pour deux raisons propres aux tests :
- `test_l58_krakie_ai.py` et `test_l59_secu_wall.py` bloquaient `httpx.Client.send`, dont se sert le client de test de starlette quand `httpx2` n'est pas installé. Seul l'hôte `testserver`, en mémoire, est maintenant permis ; tout autre appel lève toujours une erreur.
- `test_collab.py::test_l40_02_no_read_route_modifies_the_project_folder` comptait comme échec la réponse 501 du raisonneur quand l'extra facultatif `reasoner` manque. Ce cas précis est admis ; le contrôle du dossier du projet est inchangé.

Reste instable, déjà écarté au lot L95 : `test_business_map.py::test_layout_automaint` (échec une fois sous forte charge, vert seul et dans GitHub).
