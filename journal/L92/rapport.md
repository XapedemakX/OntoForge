# L92 : rapport (devback, 21/12)

Correctifs de la seconde revue de sécurité L91 (ids seulement ; détail non public).

## Livré
- **SEC-L91-08** : `backend/ontoforge/localguard.py` (`is_api_path`, `LocalGuard.__call__`) refuse `Sec-Fetch-Site` `cross-site`/`same-site` sur tout `/api/` (GET, HEAD, OPTIONS compris) et ferme un websocket `/api/` d'une autre origine ; une navigation inter-sites vers `/` ou une page de l'appli reste servie ; clients sans en-tête inchangés.
- **SEC-L91-09** : `backend/ontoforge/pclauncher.py`, tuple `INHERITED_DROPPED` (ajout de `ONTOFORGE_CORS_ORIGINS`, `ONTOFORGE_ALLOW_PUBLIC_NOAUTH`, `ONTOFORGE_PROXY_HOPS`).
- **SEC-L91-10** : `guard_port` par `fullmatch` `[0-9]{1,5}` ; `_PROJECT_ID` par `fullmatch`.
- Tests : `backend/tests/test_l92_secu.py` (45 : garde ASGI, vrai serveur uvicorn, variables héritées, port, identifiant). Xfail 08-10 retirés du dossier non public ; 04 et 06 toujours xfail.
- Docs : `docs/guide/pc.md` / `pc.en.md` (§ sécurité), CHANGELOG fr/en, `lots/L92.md`, D-L92-01 à 03 dans `journal/decisions.md` (R1, R2 ouverts).

## Vérifications
- Sélection `l91 or l92 or localguard or docs or nothing_sensitive or help` : 433 passés.
- Recette `tools/recette/l91_pc.py --reason --jre <JRE jlink>` : 23/23 (ports uniques). Lancée avec l'environnement Python qui contient owlready2 (HermiT) ; sans owlready2 ni `--jre`, le contrôle HermiT répond 501, comme sur main.
- `frontend` : `npm test` 189/189 (front reconstruit pour la recette).
- Suite backend complète en 3 tranches (`--deselect tests/test_collab.py::test_l40_02 -k "not layout_automaint"`) : 1147 + 1408 + 1114 passés, 24 ignorés, 5 xfail attendus.

## Limites
- Navigateurs sans `Sec-Fetch-Site` (anciens) : la protection 08 ne s'applique pas aux GET ; les écritures restent protégées par `Origin`.
- Relecture sécurité conseillée sur `localguard.py` (garde modifiée).
