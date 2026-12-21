# L93 : rapport (devback, 21/12)

Correctifs de la relecture de sécurité du fournisseur LLM par code (L90), sur la branche `lot/L90-llm-custom`. Ids seulement ici ; détail des constats non public. Contrat : `lots/L93.md`. Décisions : D-L93-01 à 07 (`journal/decisions.md`). Les 11 constats SEC-L90-01 à 11 sont traités ; aucun n'est laissé ouvert.

## Livré

| Constat | Correctif (fichier, fonction) |
|---|---|
| SEC-L90-01 | `backend/ontoforge/api/system.py` : `custom_llm_flag`, `custom_llm_blocked`, `custom_llm_enabled` (drapeau ET authentification, ou garde du mode PC, ou `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1`), `custom_llm_warning` (appelé par `hardening.startup_checks`), `GET /api/features/custom-llm` rend `blocked: "noauth"` ; `api/llm_custom.py::_on` et `llmcustom/resolve.py::resolve` : refus explicite ; écran : message `cllm-blocked`. Garde L91/L92 vérifiée : avec `ONTOFORGE_LOCAL_PC_PORT`, un hôte étranger reçoit 421 et la page légitime fonctionne (`test_noauth_with_pc_guard_works_from_legit_page_only`). |
| SEC-L90-02 | `llmcustom/runtime.py` : `Handle` (méthodes et limites lues une fois, dans le fil borné), `_text_of` et `_plain` (résultat converti dans le fil), `_wrap` appelé dans le fil (message générique si `__str__` échoue), `CodeProvider.complete` / `stream` : toute exception enveloppée et masquée. |
| SEC-L90-03 | `llmcustom/model.py::mutate` (liste relue sous verrou) utilisé par toutes les routes d'écriture ; approbation : diagnostics hors verrou, puis comparaison des empreintes sous verrou. |
| SEC-L90-04 | `runtime.Usage.record` / `snapshot`, `record_usage` (bornes, nombres finis, `allow_nan=False`). |
| SEC-L90-05 | `runtime.deceptive` (bidirectionnels, invisibles et contrôles, identifiants non ASCII, lignes > 500) en erreurs bloquantes ; `frontend/src/CodeEditor.tsx` : `highlightSpecialChars` (+ `SPECIAL_CHARS`) ; `CustomLlmSection.tsx` : approbation en deux temps (`cllm-approve-confirm`, case « J'ai relu », empreintes entières, lignes, variables, réglages, portée), bouton inactif si le code a une erreur (`customLlm.ts::canApprove`). |
| SEC-L90-06 | `model.CustomCodeConfig._env_ok` : `PIP_*`, `PYTHON*`, `*_PROXY`, `PROXY` refusés (front : `badEnv`) ; `Context.env` hors de `repr` ; `runtime.mask` : formes inversée, base64, hexadécimale. |
| SEC-L90-07 | `model.extra_key_is_secret` et `literal_secret` sur les valeurs de `extra`. |
| SEC-L90-08 | audit après l'écriture (`mutate(after=…)`, écriture annulée si l'audit échoue) ; `runtime.log_call` : `$ONTOFORGE_DATA/llm-custom/calls.jsonl` (qui, quand, projet, fournisseur, empreinte, issue, durée ; sans contenu). |
| SEC-L90-09 | `runtime.diagnostics` attrape `MemoryError` / `RecursionError` partout ; `api/llm_custom.py::_build` aussi (422). |
| SEC-L90-10 | `model.CustomCodeConfig.fingerprint`, `sign_approval`, `approval_sig` (HMAC-SHA256, clé HKDF de la clé maître, projet et fournisseur dans le message), `approved` vérifie empreintes et signature ; `approve` accepte `fingerprint` ; la vue rend `fingerprint`, `code_lines`, jamais `sig`. |
| SEC-L90-11 | `runtime._acquire` : 2 places par fournisseur ; `note_outcome` / `auto_disable` : extinction après 3 échecs de suite (délai, ou places tenues par des appels en retard), audit `llm_custom_auto_disable`. |

Tests : `backend/tests/test_l93_llm_custom_secu.py` (42, dont les 11 anciens xfail stricts en non-régression) ; `frontend/tests/l93_custom_llm.test.mjs` (4). Adaptés : `test_l90_llm_custom.py::test_scope` (réapprobation après la case « portée »), `frontend/tests/l90_custom_llm.test.mjs` (appel d'approbation avec `fingerprint`, bouton `!approvable`). Dossier non public : 11 xfail retirés (déplacés), 2 contrôles adaptés au nouveau comportement, note de suivi ajoutée ; 43 contrôles passent.

Docs : `docs/dev/22-fournisseur-llm-code.md` et `.en.md` (drapeau, bornes, nouvelle section « Sécurité de l'exécution (L93) » `{#securite-l93}`, structures, pièges, « comment ajouter »), `docs/guide/api.md` / `.en.md`, `docs/guide/CHANGELOG.md` / `.en.md`, `lots/L93.md`, D-L93-01 à 07 et D-L90-08 passée à CONFIRMÉE (`journal/decisions.md`, `lots/L90.md`).

## Vérifications

- Tests L90 + L93 + dossier non public : 110 passés.
- `-k "docs or nothing_sensitive or help"` : 341 passés.
- `frontend` : `npm test` 201/201 ; `npm run build` réussi.
- Recette `tools/recette/l90_custom_llm.mjs` (ports 8931-8933 / 4931-4933, `RECETTE_OUT=journal/L93`) : 15/15. Adaptée et documentée dans son en-tête : le backend principal pose `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1` (instance jetable, sans authentification) ; un troisième backend (drapeau allumé, sans dérogation) prouve le refus ; nouveaux contrôles : code trompeur non approuvable, confirmation d'approbation, réapprobation après la portée. Captures : `journal/L93/screens/`, résultats : `journal/L93/recette.json`. Aucune capture hors de `journal/L93` réécrite.
- Suite backend complète (`--deselect tests/test_collab.py::test_l40_02 -k "not layout_automaint"`), fichiers `tests/test_*.py` en 3 tiers : tiers 1 : 1163 passés (les 2 échecs `test_dev_docs` sur `lots/L93.md` encore absent sont levés depuis, sélection docs rejouée verte) ; tiers 2 : dépasse 590 s d'une trentaine de secondes, rejoué en deux moitiés : 389 passés, puis 1222 passés, 3 ignorés, 5 xfail attendus ; tiers 3 : 970 passés, 21 ignorés. Aucun échec.

## Changements visibles et limites

- Cocher ou décocher « Portée du fournisseur » demande une nouvelle approbation (la portée fait partie de la configuration approuvée, demandé par la consigne) ; renommer, non. Les approbations faites avant L93 sont à refaire (branche non fusionnée).
- `context_limit` / `output_limit` ne sont lus qu'au chargement (une propriété calculée à chaque appel n'est plus relue).
- Verrou, places et compteur de délais propres à un processus ; un code qui boucle sans dormir ralentit toujours le processus (verrou global de Python) ; un fil bloqué n'est libéré qu'au redémarrage (le fournisseur, lui, s'éteint).
- La garde Host / Origin n'est toujours montée qu'en mode PC : en Docker sans authentification la fonction est fermée, pas protégée par une garde (D-L93-01, alternative écartée).
- Routes de packages : audit gardé AVANT l'action (une installation non tracée n'est pas lancée).
- Masquage toujours heuristique (autres transformations d'une valeur non couvertes).

## Points pour la seconde relecture de sécurité

`api/system.py::custom_llm_blocked` (lecture de l'environnement à chaque appel, cohérence avec `main.create_app`), `llmcustom/runtime.py` (`run_bounded`, `_wrap`, `_text_of`, `_plain`, `Handle`, places et `_overdue`), `llmcustom/model.py` (`fingerprint`, `approval_sig`, `approved`, `mutate` et son rétablissement), `deceptive` (catégories retenues, `tokenize`), écran d'approbation.
