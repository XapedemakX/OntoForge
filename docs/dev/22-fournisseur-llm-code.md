# 22. Fournisseur LLM par code {#fournisseur-llm-code}

État vérifié le 21 décembre 2026 (lots L90, L93 et L94, décisions D-L90-01 à D-L90-08, D-L93-01 à D-L93-07, D-L94-01 à D-L94-07). Code : `backend/ontoforge/llmcustom/`. Tests : `backend/tests/test_l90_llm_custom.py`, `backend/tests/test_l93_llm_custom_secu.py`, `backend/tests/test_l94_secu_l93.py`, `frontend/tests/l90_custom_llm.test.mjs`, `frontend/tests/l93_custom_llm.test.mjs`, `frontend/tests/l94_custom_llm.test.mjs` ; recette : `tools/recette/l90_custom_llm.mjs`.

## Rôle {#role}

Un administrateur écrit en Python le code d'un fournisseur LLM (exemple : AWS Bedrock ou une fonction Lambda avec `boto3`) quand les genres à clé d'API du chapitre [11](11-assistant-krakie.md#fournisseurs) ne suffisent pas. Le fournisseur est **lié à un projet** : il suit le projet (partage, export `.krk`). Le code s'exécute **dans le processus du serveur, sans bac à sable** (D-L90-01). Quatre gardes encadrent cette exécution : drapeau d'instance éteint par défaut, **refus sur une instance sans authentification** (sauf garde du mode PC ou dérogation explicite, D-L93-01), routes réservées aux administrateurs, et **approbation liée à l'empreinte SHA-256 du code et de sa configuration, signée par l'instance** (D-L90-06, D-L93-03) : une seule ligne changée, une variable ou un réglage modifié, ou un code arrivé par import, reste inactif tant qu'un administrateur de l'instance ne l'a pas relu et approuvé.

## Fichiers et responsabilités {#fichiers}

| Fichier | Responsabilité |
|---|---|
| `backend/ontoforge/llmcustom/model.py` | `CustomCodeConfig` (sous-classe de `ProviderConfig`, genre `custom_code`), stockage `<projet>/llm-custom.json` (`load`, `save`, `mutate` : lecture-modification-écriture sous verrou, audit après écriture), empreintes (`sha256`, `CustomCodeConfig.fingerprint`), approbation signée (`CustomCodeConfig.sign_approval`, `approval_sig`), clés littérales refusées (`literal_secret`, `extra_key_is_secret`), vues (`CustomCodeConfig.admin_view`, `CustomCodeConfig.member_view`), export et import `.krk` (`export_bytes`, `import_bytes`) |
| `backend/ontoforge/llmcustom/runtime.py` | diagnostics sans exécution (`diagnostics`, code trompeur : `deceptive`), exécution du code et appel de la fabrique (`instantiate`, cache par empreinte, `Handle`), adaptateur vers l'interface `Provider` (`CodeProvider` : `complete`, `stream`, `limits`), bornes (`run_bounded`, places par fournisseur), masquage (`mask`), usage déclaré (`record_usage`), journal des exécutions (`log_call`), extinction automatique (`note_outcome`, `auto_disable`) |
| `backend/ontoforge/llmcustom/textguard.py` | (L94) contrôles de caractères trompeurs partagés par les diagnostics et la configuration : `char_issue` (bidi, invisibles, blancs Lo / So), `string_issue` (lettres non latines, adresses non ASCII), `code_string_issues`, `addresses` et `ascii_host` (adresses affichées à l'approbation) |
| `backend/ontoforge/llmcustom/resolve.py` | `project_scope` (projet de la requête, posé par la route), `resolve` (identifiant `custom:<projet>:<id>` vers un fournisseur, contrôles de projet, d'accès et de portée), `listing` (sélecteurs), `usable_ids` (Krakie IA de l'atelier) |
| `backend/ontoforge/llmcustom/packages.py` | packages de l'instance, roues `.whl` seulement : liste (`install_list`), téléversement (`save_upload`, `install_uploads`), empreintes du rapport de pip (`_report_files`), liste figée (`installed`), `activate` (fin de `sys.path`) |
| `backend/ontoforge/llmcustom/templates.py` | gabarits `TEMPLATES` : minimal sans réseau, compatible OpenAI, Bedrock, Lambda |
| `backend/ontoforge/api/llm_custom.py` | routes `/api/admin/llm-custom/*` (création, modification, test, approbation, activation, suppression, packages) et journalisation (`_audit`) |
| `backend/ontoforge/assistant/providers/__init__.py` | `get_provider` délègue tout identifiant `custom:` à `resolve` |
| `backend/ontoforge/api/system.py` | `flag_enabled` (paramètre `default`), `custom_llm_flag`, `custom_llm_blocked` (instance sans authentification), `custom_llm_enabled`, `custom_llm_warning` (avertissement de démarrage, appelé par `backend/ontoforge/hardening.py::startup_checks`), `GET /api/features/custom-llm` |
| `backend/ontoforge/localguard.py`, `backend/ontoforge/hardening.py` | (L94) état de la garde du mode PC posé par `create_app` (`localguard.py::mark_mounted`, `localguard.py::pc_guard_active`) ; écoute en boucle locale (`hardening.py::listens_on_loopback`) |
| `backend/ontoforge/projects/krk.py` | entrée `annex/llm-custom.json` de l'archive |
| `frontend/src/screens/settings/CustomLlmSection.tsx` | section « Fournisseurs par code (projet) » de l'onglet LLM des Paramètres ; éditeur CodeMirror (mode Python, `frontend/src/CodeEditor.tsx::langFor`, caractères spéciaux visibles : `frontend/src/CodeEditor.tsx::SPECIAL_CHARS`) ; confirmation d'approbation ; message de refus sans authentification |
| `frontend/src/screens/settings/customLlm.ts`, `frontend/src/screens/settings/customLlmApi.ts` | logique pure de l'écran (`statusOf`, `parseEnv`, `featureFrom`, `blockedFrom`, `canApprove`) et client des routes |

## Flux {#flux}

```mermaid
sequenceDiagram
    participant Ad as Administrateur (Paramètres)
    participant API as /api/admin/llm-custom
    participant F as <projet>/llm-custom.json
    participant U as Membre (Assistant)
    participant G as get_provider
    participant R as runtime (même processus)
    Ad->>API: POST projects/{p} (nom, code, variables, portée)
    API->>F: enregistré, NON approuvé, éteint (aucune exécution)
    Ad->>API: POST …/test (code de l'éditeur)
    API->>R: diagnostics, puis exec + create_provider + complete + stream
    Ad->>API: POST …/approve {sha256, fingerprint relus}
    API->>F: approval = {sha256, config, by, at, sig}
    Ad->>API: POST …/enable {true}
    U->>G: provider_id = custom:{p}:{id}
    G->>G: drapeau, authentification, accès, portée, signature et empreintes, activé
    G->>R: CodeProvider.complete (fil borné, délai, annulation)
    R-->>U: texte (masqué en cas d'erreur)
```

## Contrat du code {#contrat}

Le code définit, au premier niveau, `create_provider(ctx)` qui rend un objet :

- `complete(req)` rend du texte, ou `{"text": ..., "tool_calls": [...], "usage": {...}}` ; `stream(req)` est un générateur de morceaux de texte. Un seul des deux suffit : l'adaptateur `CodeProvider` dérive l'autre ;
- `context_limit`, `output_limit` (facultatifs) : `max_tokens` est ramené à `output_limit`. Depuis L93, ces attributs et les méthodes sont lus **une fois, au chargement, dans le fil borné** (`Handle`) ;
- `ctx` (`backend/ontoforge/llmcustom/runtime.py::Context`) : `env` (variables **déclarées** et présentes seulement), `model`, `extra` (réglages non secrets), `log(msg)` (journal masqué), `post_json(url, headers, payload)` (appel HTTP par `netguard`), `provider_id`, `project_id` ;
- `req` (`backend/ontoforge/llmcustom/runtime.py::Request`) : `system`, `messages`, `max_tokens`, `json_schema`, `tools` (None : l'assistant d'OntoForge demande le JSON par consigne, il ne passe pas d'outils natifs), `cancel` (`CancelToken` : `cancelled`, `wait(s)`, `raise_if_cancelled()`), `usage.record(input_tokens, output_tokens, cost, currency)`.
- L94 (SEC-L93-01) : `req.cancel` et `req.usage` sont à `__slots__` (méthodes non remplaçables sur l'instance) ; l'adaptateur ne les rappelle jamais hors du fil borné : il garde son propre `threading.Event` d'annulation et prend le cliché de l'usage dans le fil (`snap_tuple`). Réaffecter `req.usage`, vider `ctx.secrets` ou remplacer `ctx.log` n'a d'effet que sur le code lui-même : le masquage et le journal viennent du `Handle`.

Différence avec Curiosity : pas de « dernière expression » qui rend la fabrique, une fonction nommée (plus lisible en Python et vérifiable sans exécution par `ast`).

## Librairies {#librairies}

Aucune dépendance ajoutée à `backend/constraints.txt`. Bibliothèque standard : `ast`, `compile`/`exec`, `threading`, `queue`, `hashlib`, `zipfile`, `contextvars`, `subprocess` (pip ; option `--report`, présente depuis pip 22.2, testée avec pip 26.2.1 dans l'environnement de développement). `pip` est celui de l'image (`python:3.12-slim`, version non épinglée, `À CONFIRMER`). `boto3` n'est **pas** une dépendance d'OntoForge : un administrateur l'installe par la liste de packages. Les appels Bedrock (`converse`, `converse_stream`) et Lambda (`invoke`) des gabarits sont `À VÉRIFIER` sur la version de boto3 installée.

## Structures clés {#structures}

- `CustomCodeConfig` : `id`, `name`, `model`, `extra`, `code` (64 Kio au plus, `ONTOFORGE_CUSTOM_LLM_CODE_MAX`), `env` (noms, 20 au plus, préfixes `ONTOFORGE_`, `PIP_`, `PYTHON` et suffixe `_PROXY` refusés), `shared` (case « portée »), `enabled`, `approval` (`sha256` du code, `config` empreinte de la configuration, `by`, `at`, `sig` signature HMAC, jamais rendue par l'API), `timeout_s` (1 à 600 s), auteurs et dates. Jamais de `api_key` ni de `base_url` (validation).
- Identifiant d'utilisation : `custom:<projet>:<id>` (`backend/ontoforge/llmcustom/model.py::parse_id`).
- `$ONTOFORGE_DATA/llm-custom/usage.json` : cumul de l'usage déclaré par fournisseur (fichier de l'instance, non exporté, valeurs bornées).
- `$ONTOFORGE_DATA/llm-custom/calls.jsonl` (L93) : une ligne par exécution déclenchée par un utilisateur (`at`, `actor`, `project`, `provider`, `sha256`, `outcome`, `ms`), jamais de contenu ; rotation à 2 Mo (`ONTOFORGE_CUSTOM_LLM_CALLS_MAX_BYTES`) vers `calls.1.jsonl` … `calls.N.jsonl` (L94 : `ONTOFORGE_CUSTOM_LLM_CALLS_ARCHIVES`, 1 par défaut, 0 à 20).
- `CustomCodeConfig.admin_view` (L94) : `addresses`, liste `{url, host, ascii_host, non_ascii, line | setting}` des adresses des textes du code et des réglages, affichée dans la confirmation d'approbation.
- `$ONTOFORGE_DATA/llm-packages/` (ou `ONTOFORGE_CUSTOM_LLM_PACKAGES`) : `site/` (cible de pip), `uploads/` (roues téléversées), `packages.json` (liste, empreintes, dernière installation avec `files` : nom, version, fichier, `sha256`, `hash_from_index`).

## Règles d'accès {#acces}

| Action | Qui |
|---|---|
| créer, modifier, tester, approuver, activer, supprimer, packages | administrateur (préfixe `/api/admin`, garde `backend/ontoforge/collab/middleware.py`), drapeau allumé, instance authentifiée (ou garde du mode PC, ou dérogation) |
| voir dans un sélecteur et utiliser | administrateur ayant accès au projet (tous les fournisseurs, `configured` dit s'il est utilisable) ; membre du projet si la case « portée » est cochée et si le fournisseur est approuvé et activé ; jamais un compte sans accès au projet |
| voir le code | administrateur seulement (les vues de membre n'ont ni code ni variables) |
| exporter le code (`.krk`, `annex/llm-custom.json`) | propriétaire du projet ou administrateur (rôle `owner` de `access.role_for`) ; un éditeur ou un lecteur reçoit l'archive sans le fournisseur (D-L90-08) |

**Lié à son projet** (D-L90-07 6, révisé par Jerem) : un fournisseur par code ne sert que dans son propre projet. Chaque route qui porte un projet ouvre `project_scope(pid)` autour de la résolution (`api/assistant.py` : `shapes`, `explain`, `chat`, `document/estimate` avec `project_id`, `document/draft` ; `api/queries.py::natural_language` ; `api/business_map.py::suggest_zones` ; `workshop/krakie_ai.py::run`). `resolve` refuse `custom:<p>:<id>` si `<p>` diffère du projet de la requête ou s'il n'y a pas de projet (`/api/assistant/draft`, aide de l'écran Paramètres), administrateur compris, avant tout contrôle d'accès : le message « ne sert que dans son propre projet » n'apprend rien sur l'existence du fournisseur.

Un refus de portée ou d'accès répond « fournisseur inconnu » (même message qu'un identifiant inexistant). Les Krakie IA de l'atelier acceptent un `provider_id` de fournisseur par code du même projet (`backend/ontoforge/workshop/krakie_ai.py::run`).

## Drapeau {#drapeau}

`ONTOFORGE_CUSTOM_LLM` est éteint par défaut (`flag_enabled(name, default=False)` : allumé seulement par `1`, `true`, `yes`, `on`, casse indifférente ; toute autre valeur l'éteint). C'est l'inverse des drapeaux de L85 (`default=True` : absent = allumé). Éteint : routes d'administration en 404, `custom:*` refusé par `get_provider`, rien dans les sélecteurs, section absente de l'écran. Les fichiers `llm-custom.json` restent dans les projets et à l'export.

Sur la démo Cloud Run, le drapeau est allumé (`deploy/cloudrun/env.yaml`, décision de Jerem du 21 décembre 2026) ; l'authentification par mot de passe y est posée par `deploy/cloudrun/Dockerfile` et les packages vont dans `$ONTOFORGE_DATA/llm-packages` (bucket monté). La mémoire prise par pip n'entre pas dans le calcul des plafonds et n'est pas mesurée (`À VÉRIFIER` au premier essai).

**Sans authentification** (L93, SEC-L90-01, D-L93-01) : toute requête y est l'administrateur local, donc le drapeau seul ne suffit pas. `custom_llm_enabled` exige en plus l'un de : `ONTOFORGE_AUTH=password` ; la garde Host / Origin du mode PC **réellement montée dans le processus** avec une écoute en boucle locale (L94, SEC-L93-03, D-L94-01 : `backend/ontoforge/main.py::create_app` pose l'état par `backend/ontoforge/localguard.py::mark_mounted` ; `custom_llm_blocked` lit `backend/ontoforge/localguard.py::pc_guard_active`, jamais la seule variable `ONTOFORGE_LOCAL_PC_PORT` ; `ONTOFORGE_BIND_HOST` ou `--host` hors boucle locale, ou conteneur `/.dockerenv` : fermé) ; `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1` (dérogation, accès filtré en amont). Sinon : routes en 404 avec un message explicite, `get_provider` refuse, `GET /api/features/custom-llm` rend `{"enabled": false, "blocked": "noauth"}` et l'écran affiche le refus ; un avertissement est écrit au démarrage (`custom_llm_warning`), y compris quand la dérogation ouvre la fonction sans garde. L'import `.krk` reste possible (il n'exécute rien et éteint le fournisseur).

## Bornes {#bornes}

| Borne | Valeur | Variable |
|---|---|---|
| taille du code | 64 Kio (1 Kio à 512 Kio) | `ONTOFORGE_CUSTOM_LLM_CODE_MAX` |
| délai par appel (chargement compris) | `timeout_s` du fournisseur (120 s par défaut), 120 s au plus au test | — |
| taille de la réponse | 200 000 caractères | `ONTOFORGE_CUSTOM_LLM_RESPONSE_MAX` |
| appels simultanés | 8 | `ONTOFORGE_CUSTOM_LLM_CONCURRENCY` |
| appels simultanés d'un même fournisseur (L93) | 2 | `ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROVIDER` |
| appels simultanés des fournisseurs d'un même projet (L94) | 4 | `ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROJECT` |
| archives du journal des exécutions (L94) | 1 (0 à 20), rotation à 2 Mo | `ONTOFORGE_CUSTOM_LLM_CALLS_ARCHIVES`, `ONTOFORGE_CUSTOM_LLM_CALLS_MAX_BYTES` |
| délais dépassés de suite avant extinction automatique (L93) | 3 | — |
| usage déclaré par appel (L93) | 10^9 jetons, 10^6 de coût, nombres finis | — |
| longueur d'une ligne de code (L93) | 500 caractères | — |
| fournisseurs par projet | 10 | — |
| fichier téléversé | 50 Mo | `ONTOFORGE_CUSTOM_LLM_UPLOAD_MAX` |
| installation pip | 300 s | `ONTOFORGE_CUSTOM_LLM_PIP_TIMEOUT` |

Le délai est tenu par `run_bounded` : au-delà, le jeton d'annulation est levé et l'appelant reçoit une erreur ; le fil du code n'est pas tué (Python ne le permet pas) et garde sa place d'appel simultané jusqu'à sa fin.

## Sécurité de l'exécution (L93) {#securite-l93}

Correctifs de la relecture de sécurité de L90 (lot L93, `lots/L93.md`) :

| Constat | Correctif | Où |
|---|---|---|
| SEC-L90-01 | fonction refusée sans authentification (voir [Drapeau](#drapeau)) | `backend/ontoforge/api/system.py::custom_llm_blocked`, `backend/ontoforge/api/llm_custom.py::_on`, `backend/ontoforge/llmcustom/resolve.py::resolve` |
| SEC-L90-02 | tout accès à l'objet du code (méthodes, limites, conversion du résultat en texte, `str()` d'une exception) dans le fil borné ; le fil de la requête ne reçoit que des valeurs simples ; toute exception enveloppée et masquée | `backend/ontoforge/llmcustom/runtime.py::Handle`, `backend/ontoforge/llmcustom/runtime.py::_text_of`, `backend/ontoforge/llmcustom/runtime.py::_wrap` |
| SEC-L90-03 | lecture-modification-écriture sous verrou, liste relue dans le verrou ; l'approbation compare l'empreinte relue avant de poser | `backend/ontoforge/llmcustom/model.py::mutate` |
| SEC-L90-04 | usage borné, jamais `Infinity` ni `NaN` dans `usage.json` | `backend/ontoforge/llmcustom/runtime.py::Usage`, `record_usage` |
| SEC-L90-05 | diagnostic bloquant (approbation et exécution impossibles) : caractères bidirectionnels, invisibles ou de contrôle, identifiants non ASCII, lignes de plus de 500 caractères ; caractères spéciaux visibles dans l'éditeur ; approbation en deux temps (empreintes entières, lignes, variables, réglages, portée, case « J'ai relu ») | `backend/ontoforge/llmcustom/runtime.py::deceptive`, `frontend/src/CodeEditor.tsx::SPECIAL_CHARS`, `frontend/src/screens/settings/customLlm.ts::canApprove` |
| SEC-L90-06 | `PIP_*`, `PYTHON*`, `*_PROXY` non déclarables ; `env` hors de `repr(ctx)` ; masquage des formes inversée, base64 et hexadécimale | `backend/ontoforge/llmcustom/model.py::CustomCodeConfig`, `backend/ontoforge/llmcustom/runtime.py::mask` |
| SEC-L90-07 | réglage `extra` au nom de secret (`api_key`, `client-secret`, `token`…) ou à valeur de clé reconnaissable refusé | `backend/ontoforge/llmcustom/model.py::extra_key_is_secret` |
| SEC-L90-08 | audit APRÈS l'écriture (écriture annulée si l'audit échoue) ; journal des exécutions | `backend/ontoforge/llmcustom/model.py::mutate`, `backend/ontoforge/llmcustom/runtime.py::log_call` |
| SEC-L90-09 | `MemoryError` et `RecursionError` attrapées : diagnostic « code illisible », 422 à l'approbation, jamais 500 | `backend/ontoforge/llmcustom/runtime.py::diagnostics` |
| SEC-L90-10 | empreinte du JSON canonique (code, `env`, `extra`, `model`, `timeout_s`, `shared`) et signature HMAC-SHA256 (clé dérivée par HKDF de la clé maître, liée au projet et au fournisseur) ; renommer ne réclame pas de nouvelle approbation | `backend/ontoforge/llmcustom/model.py::approval_sig` |
| SEC-L90-11 | 2 places par fournisseur ; extinction automatique après 3 délais dépassés de suite (ou places tenues par des appels en retard), journal d'administration `llm_custom_auto_disable` | `backend/ontoforge/llmcustom/runtime.py::note_outcome`, `backend/ontoforge/llmcustom/runtime.py::auto_disable` |

L'empreinte de configuration change l'usage : cocher ou décocher la case « portée », changer une variable, un réglage, le modèle ou le délai repasse le fournisseur « à réapprouver ». Une approbation antérieure à L93 (sans `config` ni `sig`) n'est plus valable : à refaire (aucune instance concernée à cette date). Une approbation recopiée d'une autre instance, d'un autre projet ou modifiée à la main est invalide ; changer la clé maître invalide toutes les approbations (échec fermé).

## Sécurité de l'exécution (L94) {#securite-l94}

Correctifs de la seconde relecture de sécurité (lot L94, `lots/L94.md`) :

| Constat | Correctif | Où |
|---|---|---|
| SEC-L93-01 | les objets que le code REÇOIT ne sont plus appelés par le fil de la requête : cliché de l'usage pris dans le fil borné et rendu en tuple de types exacts ; annulation par un événement interne ; `Usage` et `CancelToken` à `__slots__` ; textes copiés par `str.__str__` (une sous-classe de `str` ne traverse pas) ; nom de type d'un morceau de flux converti dans le fil ; un `CustomCodeError` levé par le code est reconstruit et masqué ; `_finish` dans le `try`, `_outcome` ne lève jamais ; valeurs à masquer gardées hors de `ctx` | `backend/ontoforge/llmcustom/runtime.py::snap_tuple`, `backend/ontoforge/llmcustom/runtime.py::snap_dict`, `backend/ontoforge/llmcustom/runtime.py::_text`, `backend/ontoforge/llmcustom/runtime.py::_rebuild`, `backend/ontoforge/llmcustom/runtime.py::run_bounded` |
| SEC-L93-02 | erreurs bloquantes : lettre non latine dans le source d'un texte, caractère non ASCII dans une adresse (texte avec `://` ou nom d'hôte, échappements résolus), blancs U+2800, U+3164, U+FFA0, U+115F, U+1160, U+17B4, U+17B5 ; mêmes contrôles sur `name` (bidi et invisibles), `model` et les valeurs de `extra` (tout) ; adresses du code listées à l'approbation, hôte en ASCII (un sosie apparaît en `xn--`) | `backend/ontoforge/llmcustom/textguard.py::string_issue`, `backend/ontoforge/llmcustom/textguard.py::code_string_issues`, `backend/ontoforge/llmcustom/textguard.py::addresses` |
| SEC-L93-03 | exception du mode PC fondée sur un état du processus et une écoute en boucle locale (voir [Drapeau](#drapeau)) | `backend/ontoforge/localguard.py::pc_guard_active`, `backend/ontoforge/hardening.py::listens_on_loopback` |
| SEC-L93-04 | `fingerprint` obligatoire à l'approbation (422 sans lui) | `backend/ontoforge/api/llm_custom.py::approve_provider` |
| SEC-L93-05 | `\Z` au lieu de `$` dans `_ID` (réglages), `ID_RE` (projets), `LOGIN_RE` (comptes), `ENV_RE` ; message signé `v2` à champs préfixés par leur longueur | `backend/ontoforge/llmcustom/model.py::approval_sig` |
| SEC-L93-06 | noms de réglages secrets élargis : morceaux `pass`, `cookie`, `jwt`, `sas`, `connstr` ; noms entiers `key`, `auth`, `conn`, `connection`, `dsn` ; fin `connectionstring` | `backend/ontoforge/llmcustom/model.py::extra_key_is_secret` |
| SEC-L93-07 | 4 places par projet ; archives du journal des exécutions réglables | `backend/ontoforge/llmcustom/runtime.py::concurrency_per_project`, `backend/ontoforge/llmcustom/runtime.py::calls_archives` |

Restent ouverts (D-L94-07) : contrôle d'entropie des valeurs de `extra`, fin d'un fournisseur déjà résolu après révocation (fenêtre = durée de la requête), extinction d'un fournisseur partagé par un membre qui provoque 3 délais de suite. Les approbations signées avant L94 (message `v1`) ne sont plus valables : à refaire (échec fermé).

## Décisions {#decisions}

D-L90-01 (exécution dans le processus), D-L90-02 (Python, `complete` / `stream`), D-L90-03 (administrateur seul), D-L90-04 (lié au projet, case « portée »), D-L90-05 (packages : liste ou téléversement, roues `.whl` seulement), D-L90-06 (approbation par empreinte, confirmée), D-L90-07 (choix de réalisation : drapeau éteint par défaut, identifiant `custom:`, test du brouillon, limité à son projet), D-L90-08 (export du code par le propriétaire ou un administrateur, confirmé par Jerem). L93 : D-L93-01 (refus sans authentification, garde du mode PC ou dérogation), D-L93-02 (accès à l'objet du code dans le fil borné), D-L93-03 (empreinte de configuration et signature), D-L93-04 (code trompeur bloquant, approbation en deux temps), D-L93-05 (variables non déclarables, réglages secrets refusés), D-L93-06 (audit après écriture, journal des exécutions), D-L93-07 (places par fournisseur, extinction automatique). L94 : D-L94-01 (état de garde du mode PC), D-L94-02 (objets reçus par le code hors du fil de la requête), D-L94-03 (lettres non latines et adresses non ASCII), D-L94-04 (empreinte obligatoire), D-L94-05 (identifiants `\Z`, signature `v2`), D-L94-06 (noms secrets, places par projet, archives), D-L94-07 (ce qui reste ouvert). Voir `journal/decisions.md`.

## Pièges et limites {#pieges}

- **Pas de bac à sable** : le code a les droits du serveur (fichiers, réseau, variables d'environnement, mémoire). La liste `env` ne protège pas : elle documente, alimente `ctx.env` et le masquage. `ctx.post_json` passe par `netguard` ; `boto3` ou `httpx` appelés directement, non.
- **Fil non tuable** : un code qui boucle sans regarder `req.cancel` occupe une place d'appel simultané jusqu'au redémarrage ; depuis L93 il ne bloque que ses 2 places et le fournisseur s'éteint après 3 échecs de suite (le réactiver demande un administrateur ; redémarrer libère les places). Un code qui boucle sans dormir ralentit encore tout le processus (verrou global de Python).
- **Plusieurs processus** : le verrou de `mutate`, les places et le compteur de délais sont propres à un processus ; OntoForge tourne avec un seul processus uvicorn (`À CONFIRMER` si l'on en lance plusieurs).
- **Masquage heuristique** : les valeurs des variables déclarées (6 caractères au moins), leurs formes inversée, base64 et hexadécimale (L93), et les formes connues de clés sont remplacées par `***` ; une clé lue hors de la liste déclarée, ou transformée autrement, et recopiée dans un message ne l'est pas.
- **Code trompeur** : un texte qui doit contenir un caractère invisible ou bidirectionnel l'écrit avec un échappement (`"\u200b"`) ; les lettres accentuées restent permises dans les textes et commentaires, pas dans les identifiants. Depuis L94, une lettre non latine (cyrillique, grec, CJK…) dans un texte s'écrit aussi en échappement (`"\u0430"`), et une adresse est en ASCII : un domaine international s'écrit en punycode (`xn--…`), même dans un réglage `extra`.
- **Configuration enregistrée devenue invalide** : les contrôles de L94 s'appliquent aussi à la relecture de `llm-custom.json` ; un nom, un modèle ou un réglage enregistré avant L94 avec un caractère désormais refusé rend la liste illisible jusqu'à correction du fichier (échec fermé ; fonction éteinte par défaut, aucune instance connue concernée).
- **État de garde par processus** : `pc_guard_active` lit l'état posé par le DERNIER `create_app` du processus ; les tests qui construisent plusieurs applications remettent l'état à zéro (`mark_mounted(None, False)`, fixture `noauth` de `backend/tests/test_l93_llm_custom_secu.py`).
- **Clé littérale** : `literal_secret` refuse les formes reconnaissables (identifiant AWS, `sk-…`, clé privée PEM, `api_key = "…"`) ; ce n'est pas une preuve d'absence.
- **Packages** : ajoutés en fin de `sys.path` (une bibliothèque de l'application l'emporte toujours) ; un package déjà importé n'est remplacé qu'au redémarrage ; roues seulement (une archive source `.tar.gz` est refusée au téléversement, `--only-binary=:all:` sur les deux voies), mais une roue s'exécute à l'import dans le processus du serveur. pip vérifie l'empreinte de chaque fichier quand l'index la donne dans le lien (PyPI le fait) ; quand il ne la donne pas, rien n'est comparé (`hash_from_index` faux, empreinte vide dans `last.files`). Vérification sur PyPI réel `À CONFIRMER` (testée hors réseau). pip s'exécute dans un processus fils avec un environnement minimal (proxy et index pip seulement).
- **Pas de flux dans l'écran de chat** : le chemin `stream` est exécuté par le test et disponible dans `CodeProvider.stream` ; l'assistant appelle `complete`.
- **Usage** : rien n'est compté sans `req.usage.record(...)` dans le code.
- **Nouvelle route qui appelle un LLM** : sans `project_scope`, un fournisseur par code y est toujours refusé (comportement sûr par défaut).
- **Identifiant tiré du nom** : `settings/store.py::slug_id` retire les accents (« Écho » donne `echo`) ; un nom sans lettre latine donne `fournisseur`. Les identifiants existants ne changent pas.

## Comment ajouter… {#comment-ajouter}

**…un gabarit.** Ajouter une entrée à `TEMPLATES` (`code`, `env`, `extra`, `model`), sans aucune clé, puis la clé i18n `cllm.template.<nom>` en fr et en.

**…un champ au fournisseur.** L'ajouter à `CustomCodeConfig` avec sa validation, à `_EDITABLE` de `backend/ontoforge/api/llm_custom.py` s'il est modifiable, décider s'il part à l'export (`_EXPORT_DROP`) et **s'il entre dans l'empreinte approuvée** (`CustomCodeConfig.fingerprint` : oui s'il change ce qui s'exécute ou qui peut l'utiliser), puis l'exposer dans `CustomCodeConfig.admin_view` et le formulaire.

**…un contrôle de caractères.** L'ajouter dans `backend/ontoforge/llmcustom/textguard.py` (`char_issue` pour un caractère partout, `string_issue` pour un texte de configuration, `code_string_issues` pour les textes du code) : diagnostics et validation de `CustomCodeConfig` le reprennent ; ajouter le caractère à `frontend/src/CodeEditor.tsx::SPECIAL_CHARS` s'il doit être visible dans l'éditeur.

**…une route qui modifie les fournisseurs.** Écrire dans `with m.mutate(pid, after=lambda: _audit(...)) as provs:` (liste relue sous verrou, audit après écriture) ; ne jamais lancer de diagnostic ni d'appel réseau dans le bloc.

**…un endroit qui choisit un fournisseur.** Passer `project_id` à `GET /api/assistant/status` pour recevoir les fournisseurs par code du projet, et transmettre l'identifiant choisi tel quel, en résolvant dans `with project_scope(pid):` : `get_provider` fait les contrôles. Une liste blanche locale (comme `configured_providers` de l'atelier) doit ajouter `usable_ids(pid)`.
