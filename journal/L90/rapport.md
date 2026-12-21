# L90 : fournisseur LLM personnalisé par code — rapport

Agent : devback. Branche `lot/L90-llm-custom` (base `main` 8ae7be5, puis `main` 03263d6 fusionnée : L87, L88, L89). Contrat : `lots/L90.md`. Décisions : D-L90-01 à 05 (Jerem, confirmées ; 05 révisée : `.whl` seulement), D-L90-06 (confirmée par Jerem), D-L90-07 (confirmée pour le drapeau, révisée : limité à son projet, roues seulement), D-L90-08 (export du code par le propriétaire ou un administrateur, retenu par le lead, à confirmer). Manuel : `docs/dev/22-fournisseur-llm-code.md` (+ `.en.md`). Rien n'est poussé ni fusionné.

## 1. Livré {#livre}

- Serveur : `backend/ontoforge/llmcustom/` (`model`, `runtime`, `resolve`, `packages`, `templates`), routes `backend/ontoforge/api/llm_custom.py` (`/api/admin/llm-custom/*`), `get_provider` accepte `custom:<projet>:<id>`, `GET /api/assistant/status?project_id=`, Krakie IA de l'atelier, `ProviderConfig.kind` gagne `custom_code` (refusé dans les réglages de l'instance), archive `.krk` (`annex/llm-custom.json`), `flag_enabled(name, default)` + `GET /api/features/custom-llm`, limiteur (test = famille `assistant`, pip = `heavy`).
- Écran : Paramètres > LLM > « Fournisseurs par code (projet) » : choix du projet, tableau (état, portée, usage), formulaire (gabarits, variables déclarées avec présence sur le serveur, réglages non secrets, délai, case de portée, éditeur CodeMirror en Python avec diagnostics de compilation en direct), Tester, Approuver (empreinte affichée), Retirer l'approbation, Activer / Désactiver ; panneau Packages (liste, import de fichiers avec SHA-256, liste figée, dernière installation, vider). Sélecteurs de l'Assistant et du panneau de Krakie rechargés par projet. i18n fr / en à parité (66 clés).
- Reprise (2e passage, après les réponses de Jerem) : `llmcustom/resolve.py::project_scope` (fournisseur limité à son projet, posé par `api/assistant.py`, `api/queries.py::natural_language`, `api/business_map.py::suggest_zones`, `workshop/krakie_ai.py::run` ; `POST /api/assistant/document/estimate` accepte `project_id`, envoyé par `DocImport`) ; roues `.whl` seulement (`packages.py::UPLOAD_RE`, `_check_archive`, `--only-binary=:all:` sur les deux voies) ; empreintes du rapport de pip (`--report`, `_report_files`, `last.files`, affichées dans le panneau) ; export du code pour le rôle `owner` seulement (`projects/krk.py::export_archive`) ; `settings/store.py::slug_id` retire les accents (contournement de `api/llm_custom.py` supprimé).
- Gabarits : minimal sans réseau, compatible OpenAI (par `ctx.post_json`, donc `netguard`), Bedrock (`converse` / `converse_stream`), Lambda (`invoke`). Appels AWS `À VÉRIFIER` sur la version de boto3 installée.

## 2. Tests {#tests}

Après fusion de `main` (03263d6) et reprise :

| Contrôle | Résultat |
|---|---|
| `backend/tests/test_l90_llm_custom.py` (CA-01 à CA-13, dont `test_scope_own_project_only`, `test_krk_export_code_owner_or_admin_only`, `test_packages_wheels_only`, `test_report_files_parsing`, `test_slug_id_keeps_accented_letters`) | 25 passés |
| Suite backend, 3 tranches de premier plan (fichiers `tests/test_*.py` en 3 tiers, `--deselect tests/test_collab.py::test_l40_02 -k "not layout_automaint"`) | 1 143 passés ; 1 340 passés, 3 xfail ; 1 128 passés, 24 ignorés, 2 xfail. Aucun échec (`test_l68_search_or` corrigé par la fusion de L88) |
| `test_dev_docs.py` (22 chapitres fr/en) | passés |
| `cd frontend && npm test` | 197 passés |
| `npm run build` | OK |
| Recette `tools/recette/l90_custom_llm.mjs` (ports 8962, 8963, 4962, 4963) | 10 / 10 ; captures `journal/L90/screens/01` à `07`, résultats `journal/L90/recette.json` |

## 3. Points d'attention pour la relecture sécurité {#securite}

1. **Exécution dans le processus** (`backend/ontoforge/llmcustom/runtime.py::instantiate`, `exec` du code puis `create_provider`) : aucun bac à sable, droits complets du serveur (fichiers dont le dossier de données et la clé maître, réseau sans `netguard` hors `ctx.post_json`, `os.environ` complet). Vérifier que les trois seuls chemins d'exécution sont : appel d'un fournisseur approuvé et activé (`resolve.resolve`), test d'un brouillon envoyé par un administrateur, test du code enregistré approuvé. Enregistrer, approuver, activer, exporter, importer, lister n'exécutent rien (test `test_save_does_not_execute`).
2. **Administrateur seulement** : routes sous `/api/admin` (garde existant, 403 `admin_only`), plus le drapeau (404). En mode sans authentification, l'identité locale est administratrice (comportement existant de l'application). Vérifier qu'aucune autre route n'écrit `llm-custom.json` (PUT du projet, fichiers, versions, atelier : non) et que l'import `.krk` par un compte simple ne peut pas produire un fournisseur exécutable.
3. **Approbation par empreinte** (D-L90-06) : `approval.sha256` doit égaler `sha256(code)` à chaque résolution ; l'approbation exige l'empreinte relue (409 sinon) ; l'export retire `approval`, `enabled`, `created_by`, `updated_by` ; l'import les ignore (`model.import_bytes`). À vérifier : course entre `approve` et `update` (pas de verrou de fichier entre lecture et écriture, dernier écrit gagne ; l'empreinte reste le juge à l'exécution).
4. **Installation de packages** (administrateurs seulement) : pip dans un processus fils, environnement minimal + proxy / index pip ; liste validée par expression régulière (pas d'URL, d'option, de chemin, de marqueur), `--only-binary=:all:`. Fichiers téléversés : `.whl` seulement (nom, puis `_check_archive`, puis `install_uploads`), taille bornée, chemins de l'archive contrôlés, empreinte revérifiée avant installation, installation `--no-index --only-binary=:all:`. Empreintes : pip compare celle du lien de l'index quand il la donne ; le rapport `--report` (fichier temporaire dans le dossier des packages, supprimé après lecture) est gardé dans `packages.json` (`last.files`). À vérifier : qu'aucune voie n'installe une archive source (dépendance d'une roue téléversée sans roue disponible : refus attendu par `--only-binary`), le contenu du rapport lu (champs bornés). `site/` en fin de `sys.path` (pas de masquage d'un module de l'application, mais un module de même nom absent de l'application est importable par le code de n'importe quel fournisseur). Un administrateur peut installer un package qui s'exécute à l'import dans le processus.
5. **Secrets** : jamais de clé dans le modèle (`api_key` / `base_url` refusés par validation, champ ignoré à l'entrée), refus d'une clé littérale reconnaissable dans le code, noms `ONTOFORGE_*` non déclarables, valeurs des variables déclarées masquées dans les erreurs et le journal du code (`runtime.mask`), message sans détail pour un compte non administrateur, journal d'administration et d'activité sans code ni valeur. Limites : masquage heuristique ; le code peut lire et renvoyer n'importe quelle variable d'environnement (pas de bac à sable).
6. **Disponibilité** : délai par appel tenu par un fil démon (non tuable), 8 appels simultanés au plus (`ONTOFORGE_CUSTOM_LLM_CONCURRENCY`), réponse bornée, file du flux bornée. Un code bloquant occupe une place jusqu'au redémarrage.
7. **Limité à son projet** (corrige la fuite entre projets du premier passage) : `resolve` compare le projet de l'identifiant à `project_scope` (variable de contexte posée dans la route, remise à zéro en sortie de bloc). À vérifier : que toute route qui résout un `provider_id` pose la portée (sinon refus, comportement sûr), que la portée ne fuit pas d'une requête à l'autre (fils du serveur), que le message de refus n'apprend rien sur l'existence.
8. **Export du code** (D-L90-08) : `annex/llm-custom.json` seulement pour le rôle `owner` ; à vérifier : autres chemins qui copient le dossier du projet (versions, copie de projet, sauvegarde) `À CONFIRMER`.

## 4. Questions pour Jerem {#questions}

Réponses de Jerem (20/12) : approbation par empreinte gardée (D-L90-06) ; drapeau éteint par défaut ; limité à son projet ; `.whl` seulement. Restent :

1. **Export `.krk` du code** (D-L90-08, retenu par défaut par le lead) : A. propriétaire ou administrateur (actuel) ; B. tout rôle qui exporte ; C. jamais.
2. **Flux dans le chat** : plus tard, dans un lot front dédié (ouvert).
3. **Sélecteur de fournisseur pour Krakie IA de l'atelier** : plus tard (ouvert ; le serveur accepte déjà un fournisseur par code du projet).

## 5. Limites connues {#limites}

Voir `docs/dev/22-fournisseur-llm-code.md#pieges`. En plus : pas de recette téléphone ; pas de recette avec authentification à deux comptes (couverte par les tests backend `test_scope`, `test_non_admin_forbidden`) ; installation depuis PyPI non testée en réseau (testée hors réseau par un `.whl` construit dans le test).
