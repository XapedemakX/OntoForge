# L94 : rapport (devback, 21/12)

Correctifs de la seconde relecture de sécurité du fournisseur LLM par code, branche `lot/L94-correctifs-l93` (issue de `main` 2ffcea8). Ids seulement ici ; détail des constats non public. Contrat : `lots/L94.md`. Décisions : D-L94-01 à 07 (`journal/decisions.md`). Rien n'est poussé ni fusionné ; relecture de sécurité à suivre.

## Livré

| Constat | Correctif (fichier, fonction) |
|---|---|
| SEC-L93-03 (moyen) | `localguard.py` : `mark_mounted`, `mounted_port`, `pc_guard_active` (état du processus) ; `main.create_app` pose l'état à chaque construction ; `hardening.py` : `listen_host` (extrait de `exposure_warning`), `in_container`, `listens_on_loopback` (adresse de boucle locale EXACTE, chaque `--host`, hors `/.dockerenv`) ; `api/system.py::custom_llm_blocked` et `custom_llm_warning` lisent `pc_guard_active`, jamais la variable seule. |
| SEC-L93-01 (moyen) | `llmcustom/runtime.py` : `CancelToken` et `Usage` à `__slots__` ; `run_bounded` n'accepte que l'`threading.Event` interne ; `snap_tuple` (cliché dans le fil borné) et `snap_dict` (contrôles de type exact côté requête) ; `_text` (`str.__str__(str(x))[:n]`) dans `_plain`, `_text_of`, `_wrap` ; `_type_name` (nom de type dans le fil, flux compris) ; `_rebuild` (un `CustomCodeError` du code est reconstruit et masqué) ; `Handle.secrets` / `Handle.log` (masquage et journal hors de `ctx`) ; `CodeProvider.complete` / `stream` : `_finish` dans le `try`, `_outcome` ne lève jamais, `_unexpected` sans nom de type à métaclasse ; `last_usage` devient un dict (`api/llm_custom.py` adapté). |
| SEC-L93-02 (moyen) | nouveau `llmcustom/textguard.py` (`char_issue` avec blancs Lo / So, `string_issue`, `code_string_issues`, `addresses`, `ascii_host`) ; `runtime.deceptive` l'utilise ; `model.CustomCodeConfig` : `name` (bidi, invisibles), `model` et valeurs de `extra` (tout) ; `admin_view.addresses` ; front : `SPECIAL_CHARS` élargi, confirmation d'approbation avec les adresses (`customLlm.ts::addressText`, `cllm.confirm.addresses` fr/en). |
| SEC-L93-04 (faible, fait) | `api/llm_custom.py::approve_provider` : `fingerprint` obligatoire (422). |
| SEC-L93-05 (faible, fait) | `\Z` dans `_ID`, `ID_RE`, `LOGIN_RE`, `ENV_RE` ; `model.approval_sig` : message `v2`, champs préfixés par leur longueur (approbations `v1` à refaire). |
| SEC-L93-06 (faible, fait en partie) | `model.extra_key_is_secret` élargi (`key`, `auth`, `pass`, `cookie`, `jwt`, `sas`, chaînes de connexion). Ouvert : contrôle d'entropie des valeurs. |
| SEC-L93-07 (faible, fait en partie) | `runtime._acquire` : 4 places par projet ; `log_call` : archives réglables. Ouvert : fournisseur déjà résolu après révocation, extinction d'un fournisseur partagé par un membre. |

Tests : `backend/tests/test_l94_secu_l93.py` (58 : les 21 cas xfail corrigés, repris sans marqueur, et les contrôles ajoutés) ; `frontend/tests/l94_custom_llm.test.mjs` (2). Adaptés : `test_l90_llm_custom.py::_ready` et les approbations des tests L90 / L93 (envoient `fingerprint`), `test_l93_llm_custom_secu.py::test_noauth_startup_warning` (garde montée par `create_app`) et fixture `noauth` (remet l'état de garde à zéro). Dossier non public de la revue : les 15 fonctions (21 cas) corrigées en sont retirées ; 2 xfail stricts ajoutés pour ce qui reste ouvert (D-L94-07).

Recette : `tools/recette/l90_custom_llm.mjs` adaptée (5 contrôles de plus : adresses dans la confirmation, adresse sosie refusée et affichée en `xn--`, approbation sans empreinte refusée, variable du mode PC seule fermée, mode PC réel ouvert ; deux backends jetables de plus, `BACKEND4_PORT`, `BACKEND5_PORT`).

Docs : `docs/dev/22-fournisseur-llm-code.md` et `.en.md` (fichiers, contrat, structures, drapeau, bornes, nouvelle section `{#securite-l94}`, décisions, pièges, « comment ajouter… un contrôle de caractères ») ; `docs/guide/api.md` / `.en.md` ; `docs/guide/CHANGELOG.md` / `.en.md`.

## Vérifications

| Vérification | Résultat |
|---|---|
| `pytest tests/test_l90_llm_custom.py tests/test_l93_llm_custom_secu.py tests/test_l94_secu_l93.py` | 125 passés |
| dossier non public de la revue L93 | 33 passés, 2 xfail stricts (ouverts) ; avant retrait, les 21 xfail donnaient 21 XPASS |
| `pytest -k "docs or nothing_sensitive or help"` | 342 passés |
| `npm test` / `npm run build` | 203 passés / build OK |
| recette `l90_custom_llm.mjs` (ports 8960 à 8964, 4960 à 4962) | 20/20 OK, `journal/L94/recette.json`, captures `journal/L94/screens/` |
| suite backend complète (`--deselect tests/test_collab.py::test_l40_02 -k "not layout_automaint"`) | tranche 1 : 1165 passés ; tranche 2 (> 590 s, rejouée en deux moitiés) : 396 passés, puis 1215 passés, 3 ignorés, 5 xfail (préexistants) ; tranche 3 : 1028 passés, 21 ignorés |

## Points pour la relecture

- L'état de garde est par processus et suit le DERNIER `create_app` : correct pour le serveur (une application) et pour le lanceur PC (uvicorn appelé par programme sur 127.0.0.1, `sys.argv` sans `--host`).
- Contrôles de configuration appliqués aussi à la relecture de `llm-custom.json` : une configuration enregistrée avant L94 avec un caractère désormais refusé rend la liste illisible (échec fermé ; fonction éteinte par défaut).
- Les approbations signées avant L94 sont invalides (message `v2`).
- Remplacer une CLASSE de l'application depuis le code reste possible (pas de bac à sable, D-L90-01) ; ce remplacement ne s'exécute plus que dans le fil borné (testé).
- Front modifié (confirmation d'approbation, `SPECIAL_CHARS`) : à relire par devfront.
