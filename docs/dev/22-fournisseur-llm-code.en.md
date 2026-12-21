# 22. Code-based LLM provider {#fournisseur-llm-code}

Checked on 21 December 2026 (work packages L90, L93 and L94, decisions D-L90-01 to D-L90-08, D-L93-01 to D-L93-07, D-L94-01 to D-L94-07). Code: `backend/ontoforge/llmcustom/`. Tests: `backend/tests/test_l90_llm_custom.py`, `backend/tests/test_l93_llm_custom_secu.py`, `backend/tests/test_l94_secu_l93.py`, `frontend/tests/l90_custom_llm.test.mjs`, `frontend/tests/l93_custom_llm.test.mjs`, `frontend/tests/l94_custom_llm.test.mjs`; acceptance script: `tools/recette/l90_custom_llm.mjs`.

## Role {#role}

An administrator writes the code of an LLM provider in Python (for example AWS Bedrock or an AWS Lambda function with `boto3`) when the API-key kinds of chapter [11](11-assistant-krakie.en.md#fournisseurs) are not enough. The provider is **tied to a project**: it follows the project (sharing, `.krk` export). The code runs **inside the server process, with no sandbox** (D-L90-01). Four guards frame this execution: an instance flag that is off by default, **refusal on an instance without authentication** (unless the PC-mode guard or an explicit override is set, D-L93-01), routes reserved to administrators, and **an approval bound to the SHA-256 fingerprint of the code and of its configuration, signed by the instance** (D-L90-06, D-L93-03): a single changed line, a changed variable or setting, or code that arrived through an import, stays inactive until an administrator of the instance has read and approved it.

## Files and responsibilities {#fichiers}

| File | Responsibility |
|---|---|
| `backend/ontoforge/llmcustom/model.py` | `CustomCodeConfig` (subclass of `ProviderConfig`, kind `custom_code`), storage `<project>/llm-custom.json` (`load`, `save`, `mutate`: read-modify-write under a lock, audit after the write), fingerprints (`sha256`, `CustomCodeConfig.fingerprint`), signed approval (`CustomCodeConfig.sign_approval`, `approval_sig`), literal keys refused (`literal_secret`, `extra_key_is_secret`), views (`CustomCodeConfig.admin_view`, `CustomCodeConfig.member_view`), `.krk` export and import (`export_bytes`, `import_bytes`) |
| `backend/ontoforge/llmcustom/runtime.py` | diagnostics without execution (`diagnostics`, deceptive code: `deceptive`), running the code and calling the factory (`instantiate`, cache by fingerprint, `Handle`), adapter to the `Provider` interface (`CodeProvider`: `complete`, `stream`, `limits`), bounds (`run_bounded`, per-provider slots), masking (`mask`), declared usage (`record_usage`), execution log (`log_call`), automatic switch-off (`note_outcome`, `auto_disable`) |
| `backend/ontoforge/llmcustom/textguard.py` | (L94) deceptive-character checks shared by the diagnostics and the configuration: `char_issue` (bidi, invisible, Lo / So blanks), `string_issue` (non-Latin letters, non-ASCII addresses), `code_string_issues`, `addresses` and `ascii_host` (addresses shown at approval) |
| `backend/ontoforge/llmcustom/resolve.py` | `project_scope` (project of the request, set by the route), `resolve` (identifier `custom:<project>:<id>` to a provider, project, access and scope checks), `listing` (pickers), `usable_ids` (workshop Krakie AI) |
| `backend/ontoforge/llmcustom/packages.py` | instance packages, `.whl` wheels only: list (`install_list`), upload (`save_upload`, `install_uploads`), hashes from pip's report (`_report_files`), frozen list (`installed`), `activate` (end of `sys.path`) |
| `backend/ontoforge/llmcustom/templates.py` | `TEMPLATES`: minimal without network, OpenAI-compatible, Bedrock, Lambda |
| `backend/ontoforge/api/llm_custom.py` | routes `/api/admin/llm-custom/*` (create, update, test, approve, enable, delete, packages) and logging (`_audit`) |
| `backend/ontoforge/assistant/providers/__init__.py` | `get_provider` hands any `custom:` identifier to `resolve` |
| `backend/ontoforge/api/system.py` | `flag_enabled` (`default` parameter), `custom_llm_flag`, `custom_llm_blocked` (instance without authentication), `custom_llm_enabled`, `custom_llm_warning` (startup warning, called by `backend/ontoforge/hardening.py::startup_checks`), `GET /api/features/custom-llm` |
| `backend/ontoforge/localguard.py`, `backend/ontoforge/hardening.py` | (L94) PC-mode guard state set by `create_app` (`localguard.py::mark_mounted`, `localguard.py::pc_guard_active`); loopback listening (`hardening.py::listens_on_loopback`) |
| `backend/ontoforge/projects/krk.py` | archive entry `annex/llm-custom.json` |
| `frontend/src/screens/settings/CustomLlmSection.tsx` | "Code providers (project)" section of the LLM tab in Settings; CodeMirror editor (Python mode, `frontend/src/CodeEditor.tsx::langFor`, special characters made visible: `frontend/src/CodeEditor.tsx::SPECIAL_CHARS`); approval confirmation; refusal message without authentication |
| `frontend/src/screens/settings/customLlm.ts`, `frontend/src/screens/settings/customLlmApi.ts` | pure screen logic (`statusOf`, `parseEnv`, `featureFrom`, `blockedFrom`, `canApprove`) and route client |

## Flow {#flux}

```mermaid
sequenceDiagram
    participant Ad as Administrator (Settings)
    participant API as /api/admin/llm-custom
    participant F as <project>/llm-custom.json
    participant U as Member (Assistant)
    participant G as get_provider
    participant R as runtime (same process)
    Ad->>API: POST projects/{p} (name, code, variables, scope)
    API->>F: saved, NOT approved, off (no execution)
    Ad->>API: POST …/test (editor code)
    API->>R: diagnostics, then exec + create_provider + complete + stream
    Ad->>API: POST …/approve {sha256, fingerprint read}
    API->>F: approval = {sha256, config, by, at, sig}
    Ad->>API: POST …/enable {true}
    U->>G: provider_id = custom:{p}:{id}
    G->>G: flag, authentication, access, scope, signature and fingerprints, enabled
    G->>R: CodeProvider.complete (bounded thread, timeout, cancellation)
    R-->>U: text (masked on error)
```

## Code contract {#contrat}

At top level, the code defines `create_provider(ctx)`, which returns an object:

- `complete(req)` returns text, or `{"text": ..., "tool_calls": [...], "usage": {...}}`; `stream(req)` is a generator of text chunks. One of the two is enough: the `CodeProvider` adapter derives the other;
- `context_limit`, `output_limit` (optional): `max_tokens` is capped to `output_limit`. Since L93, these attributes and the methods are read **once, at load time, in the bounded thread** (`Handle`);
- `ctx` (`backend/ontoforge/llmcustom/runtime.py::Context`): `env` (**declared** and present variables only), `model`, `extra` (non-secret settings), `log(msg)` (masked log), `post_json(url, headers, payload)` (HTTP call through `netguard`), `provider_id`, `project_id`;
- `req` (`backend/ontoforge/llmcustom/runtime.py::Request`): `system`, `messages`, `max_tokens`, `json_schema`, `tools` (None: the OntoForge assistant asks for JSON in the prompt, it passes no native tools), `cancel` (`CancelToken`: `cancelled`, `wait(s)`, `raise_if_cancelled()`), `usage.record(input_tokens, output_tokens, cost, currency)`.
- L94 (SEC-L93-01): `req.cancel` and `req.usage` use `__slots__` (methods cannot be replaced on the instance); the adapter never calls them outside the bounded thread: it keeps its own cancellation `threading.Event` and takes the usage snapshot in the thread (`snap_tuple`). Reassigning `req.usage`, emptying `ctx.secrets` or replacing `ctx.log` only affects the code itself: masking and logging come from the `Handle`.

Difference with Curiosity: no "last expression" returning the factory, but a named function (more readable in Python and checkable without execution through `ast`).

## Libraries {#librairies}

No dependency added to `backend/constraints.txt`. Standard library: `ast`, `compile`/`exec`, `threading`, `queue`, `hashlib`, `zipfile`, `contextvars`, `subprocess` (pip; `--report` option, available since pip 22.2, tested with pip 26.2.1 in the development environment). `pip` is the one of the image (`python:3.12-slim`, version not pinned, `À CONFIRMER`). `boto3` is **not** an OntoForge dependency: an administrator installs it through the package list. The Bedrock (`converse`, `converse_stream`) and Lambda (`invoke`) calls of the templates are `À VÉRIFIER` against the installed boto3 version.

## Key structures {#structures}

- `CustomCodeConfig`: `id`, `name`, `model`, `extra`, `code` (64 KiB at most, `ONTOFORGE_CUSTOM_LLM_CODE_MAX`), `env` (names, 20 at most, `ONTOFORGE_`, `PIP_`, `PYTHON` prefixes and `_PROXY` suffix refused), `shared` ("scope" checkbox), `enabled`, `approval` (`sha256` of the code, `config` fingerprint of the configuration, `by`, `at`, `sig` HMAC signature, never returned by the API), `timeout_s` (1 to 600 s), authors and dates. Never an `api_key` nor a `base_url` (validation).
- Usage identifier: `custom:<project>:<id>` (`backend/ontoforge/llmcustom/model.py::parse_id`).
- `$ONTOFORGE_DATA/llm-custom/usage.json`: total declared usage per provider (instance file, not exported, bounded values).
- `$ONTOFORGE_DATA/llm-custom/calls.jsonl` (L93): one line per execution triggered by a user (`at`, `actor`, `project`, `provider`, `sha256`, `outcome`, `ms`), never any content; rotated at 2 MB (`ONTOFORGE_CUSTOM_LLM_CALLS_MAX_BYTES`) to `calls.1.jsonl` … `calls.N.jsonl` (L94: `ONTOFORGE_CUSTOM_LLM_CALLS_ARCHIVES`, 1 by default, 0 to 20).
- `CustomCodeConfig.admin_view` (L94): `addresses`, list `{url, host, ascii_host, non_ascii, line | setting}` of the addresses found in the code's strings and the settings, shown in the approval confirmation.
- `$ONTOFORGE_DATA/llm-packages/` (or `ONTOFORGE_CUSTOM_LLM_PACKAGES`): `site/` (pip target), `uploads/` (uploaded wheels), `packages.json` (list, fingerprints, last installation with `files`: name, version, file, `sha256`, `hash_from_index`).

## Access rules {#acces}

| Action | Who |
|---|---|
| create, update, test, approve, enable, delete, packages | administrator (`/api/admin` prefix, guard in `backend/ontoforge/collab/middleware.py`), flag on, authenticated instance (or PC-mode guard, or override) |
| see in a picker and use | administrator with access to the project (every provider, `configured` says whether it is usable); project member if the "scope" box is checked and the provider is approved and enabled; never an account without access to the project |
| see the code | administrators only (member views carry neither code nor variables) |
| export the code (`.krk`, `annex/llm-custom.json`) | project owner or administrator (`owner` role from `access.role_for`); an editor or a reader gets the archive without the provider (D-L90-08) |

**Tied to its project** (D-L90-07 6, revised by Jerem): a code provider only serves in its own project. Every route that carries a project opens `project_scope(pid)` around the resolution (`api/assistant.py`: `shapes`, `explain`, `chat`, `document/estimate` with `project_id`, `document/draft`; `api/queries.py::natural_language`; `api/business_map.py::suggest_zones`; `workshop/krakie_ai.py::run`). `resolve` refuses `custom:<p>:<id>` when `<p>` differs from the request's project or when there is no project (`/api/assistant/draft`, Settings screen help), administrators included, before any access check: the message "only serves in its own project" reveals nothing about whether the provider exists.

A refusal for scope or access answers "unknown provider" (same message as a missing identifier). The workshop Krakie AI accepts a `provider_id` of a code provider of the same project (`backend/ontoforge/workshop/krakie_ai.py::run`).

## Flag {#drapeau}

`ONTOFORGE_CUSTOM_LLM` is off by default (`flag_enabled(name, default=False)`: on only for `1`, `true`, `yes`, `on`, case-insensitive; any other value turns it off). This is the opposite of the L85 flags (`default=True`: missing = on). Off: admin routes answer 404, `custom:*` is refused by `get_provider`, nothing in the pickers, no section on screen. The `llm-custom.json` files stay in projects and in exports.

On the Cloud Run demo the flag is on (`deploy/cloudrun/env.yaml`, Jerem's decision of 21 December 2026); password authentication is set there by `deploy/cloudrun/Dockerfile` and packages go to `$ONTOFORGE_DATA/llm-packages` (mounted bucket). Memory used by pip is not part of the limits computation and has not been measured (`TO BE VERIFIED` at the first trial).

**Without authentication** (L93, SEC-L90-01, D-L93-01): every request there is the local administrator, so the flag alone is not enough. `custom_llm_enabled` also requires one of: `ONTOFORGE_AUTH=password`; the PC-mode Host / Origin guard **actually mounted in the process** with loopback listening (L94, SEC-L93-03, D-L94-01: `backend/ontoforge/main.py::create_app` sets the state through `backend/ontoforge/localguard.py::mark_mounted`; `custom_llm_blocked` reads `backend/ontoforge/localguard.py::pc_guard_active`, never the `ONTOFORGE_LOCAL_PC_PORT` variable alone; `ONTOFORGE_BIND_HOST` or `--host` outside loopback, or a `/.dockerenv` container: closed); `ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1` (override, access filtered upstream). Otherwise: routes answer 404 with an explicit message, `get_provider` refuses, `GET /api/features/custom-llm` returns `{"enabled": false, "blocked": "noauth"}` and the screen shows the refusal; a warning is written at startup (`custom_llm_warning`), also when the override opens the feature without a guard. `.krk` import stays possible (it runs nothing and switches the provider off).

## Bounds {#bornes}

| Bound | Value | Variable |
|---|---|---|
| code size | 64 KiB (1 KiB to 512 KiB) | `ONTOFORGE_CUSTOM_LLM_CODE_MAX` |
| timeout per call (loading included) | provider `timeout_s` (120 s by default), 120 s at most for the test | — |
| reply size | 200,000 characters | `ONTOFORGE_CUSTOM_LLM_RESPONSE_MAX` |
| concurrent calls | 8 | `ONTOFORGE_CUSTOM_LLM_CONCURRENCY` |
| concurrent calls of one provider (L93) | 2 | `ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROVIDER` |
| concurrent calls of the providers of one project (L94) | 4 | `ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROJECT` |
| execution log archives (L94) | 1 (0 to 20), rotated at 2 MB | `ONTOFORGE_CUSTOM_LLM_CALLS_ARCHIVES`, `ONTOFORGE_CUSTOM_LLM_CALLS_MAX_BYTES` |
| consecutive timeouts before automatic switch-off (L93) | 3 | — |
| declared usage per call (L93) | 10^9 tokens, 10^6 cost, finite numbers | — |
| length of a code line (L93) | 500 characters | — |
| providers per project | 10 | — |
| uploaded file | 50 MB | `ONTOFORGE_CUSTOM_LLM_UPLOAD_MAX` |
| pip installation | 300 s | `ONTOFORGE_CUSTOM_LLM_PIP_TIMEOUT` |

The timeout is enforced by `run_bounded`: past it, the cancellation token is set and the caller gets an error; the code thread is not killed (Python cannot do it) and keeps its concurrent-call slot until it ends.

## Execution security (L93) {#securite-l93}

Fixes from the L90 security review (work package L93, `lots/L93.md`):

| Finding | Fix | Where |
|---|---|---|
| SEC-L90-01 | feature refused without authentication (see [Flag](#drapeau)) | `backend/ontoforge/api/system.py::custom_llm_blocked`, `backend/ontoforge/api/llm_custom.py::_on`, `backend/ontoforge/llmcustom/resolve.py::resolve` |
| SEC-L90-02 | every access to the code's object (methods, limits, turning the result into text, `str()` of an exception) in the bounded thread; the request thread only gets plain values; every exception wrapped and masked | `backend/ontoforge/llmcustom/runtime.py::Handle`, `backend/ontoforge/llmcustom/runtime.py::_text_of`, `backend/ontoforge/llmcustom/runtime.py::_wrap` |
| SEC-L90-03 | read-modify-write under a lock, list re-read inside the lock; approval compares the reviewed fingerprint before setting it | `backend/ontoforge/llmcustom/model.py::mutate` |
| SEC-L90-04 | bounded usage, never `Infinity` nor `NaN` in `usage.json` | `backend/ontoforge/llmcustom/runtime.py::Usage`, `record_usage` |
| SEC-L90-05 | blocking diagnostic (approval and execution impossible): bidirectional, invisible or control characters, non-ASCII identifiers, lines over 500 characters; special characters made visible in the editor; two-step approval (full fingerprints, lines, variables, settings, scope, "I have reviewed" box) | `backend/ontoforge/llmcustom/runtime.py::deceptive`, `frontend/src/CodeEditor.tsx::SPECIAL_CHARS`, `frontend/src/screens/settings/customLlm.ts::canApprove` |
| SEC-L90-06 | `PIP_*`, `PYTHON*`, `*_PROXY` cannot be declared; `env` left out of `repr(ctx)`; reversed, base64 and hexadecimal forms masked | `backend/ontoforge/llmcustom/model.py::CustomCodeConfig`, `backend/ontoforge/llmcustom/runtime.py::mask` |
| SEC-L90-07 | `extra` setting with a secret-like name (`api_key`, `client-secret`, `token`…) or a recognisable key value refused | `backend/ontoforge/llmcustom/model.py::extra_key_is_secret` |
| SEC-L90-08 | audit AFTER the write (write undone if the audit fails); execution log | `backend/ontoforge/llmcustom/model.py::mutate`, `backend/ontoforge/llmcustom/runtime.py::log_call` |
| SEC-L90-09 | `MemoryError` and `RecursionError` caught: "unreadable code" diagnostic, 422 on approval, never 500 | `backend/ontoforge/llmcustom/runtime.py::diagnostics` |
| SEC-L90-10 | fingerprint of the canonical JSON (code, `env`, `extra`, `model`, `timeout_s`, `shared`) and HMAC-SHA256 signature (key derived by HKDF from the master key, bound to the project and the provider); renaming does not require a new approval | `backend/ontoforge/llmcustom/model.py::approval_sig` |
| SEC-L90-11 | 2 slots per provider; automatic switch-off after 3 consecutive timeouts (or slots held by overdue calls), admin log entry `llm_custom_auto_disable` | `backend/ontoforge/llmcustom/runtime.py::note_outcome`, `backend/ontoforge/llmcustom/runtime.py::auto_disable` |

The configuration fingerprint changes day-to-day use: ticking or unticking the "scope" box, changing a variable, a setting, the model or the timeout puts the provider back to "to approve again". An approval made before L93 (no `config` nor `sig`) is no longer valid: approve again (no instance affected at that date). An approval copied from another instance, another project or edited by hand is invalid; changing the master key invalidates every approval (fails closed).

## Execution security (L94) {#securite-l94}

Fixes from the second security review (work package L94, `lots/L94.md`):

| Finding | Fix | Where |
|---|---|---|
| SEC-L93-01 | the objects the code RECEIVES are no longer called by the request thread: usage snapshot taken in the bounded thread and returned as a tuple of exact types; cancellation through an internal event; `Usage` and `CancelToken` use `__slots__`; strings copied with `str.__str__` (a `str` subclass does not get through); type name of a stream chunk converted in the thread; a `CustomCodeError` raised by the code is rebuilt and masked; `_finish` inside the `try`, `_outcome` never raises; values to mask kept outside `ctx` | `backend/ontoforge/llmcustom/runtime.py::snap_tuple`, `backend/ontoforge/llmcustom/runtime.py::snap_dict`, `backend/ontoforge/llmcustom/runtime.py::_text`, `backend/ontoforge/llmcustom/runtime.py::_rebuild`, `backend/ontoforge/llmcustom/runtime.py::run_bounded` |
| SEC-L93-02 | blocking errors: non-Latin letter in a string's source, non-ASCII character in an address (string with `://` or a host name, escapes resolved), blanks U+2800, U+3164, U+FFA0, U+115F, U+1160, U+17B4, U+17B5; same checks on `name` (bidi and invisible), `model` and `extra` values (all); the code's addresses listed at approval, host as ASCII (a look-alike shows as `xn--`) | `backend/ontoforge/llmcustom/textguard.py::string_issue`, `backend/ontoforge/llmcustom/textguard.py::code_string_issues`, `backend/ontoforge/llmcustom/textguard.py::addresses` |
| SEC-L93-03 | PC-mode exception based on a process state and loopback listening (see [Flag](#drapeau)) | `backend/ontoforge/localguard.py::pc_guard_active`, `backend/ontoforge/hardening.py::listens_on_loopback` |
| SEC-L93-04 | `fingerprint` required at approval (422 without it) | `backend/ontoforge/api/llm_custom.py::approve_provider` |
| SEC-L93-05 | `\Z` instead of `$` in `_ID` (settings), `ID_RE` (projects), `LOGIN_RE` (accounts), `ENV_RE`; `v2` signed message with length-prefixed fields | `backend/ontoforge/llmcustom/model.py::approval_sig` |
| SEC-L93-06 | wider secret setting names: parts `pass`, `cookie`, `jwt`, `sas`, `connstr`; whole names `key`, `auth`, `conn`, `connection`, `dsn`; ending `connectionstring` | `backend/ontoforge/llmcustom/model.py::extra_key_is_secret` |
| SEC-L93-07 | 4 slots per project; configurable execution log archives | `backend/ontoforge/llmcustom/runtime.py::concurrency_per_project`, `backend/ontoforge/llmcustom/runtime.py::calls_archives` |

Still open (D-L94-07): entropy check of `extra` values, end of an already resolved provider after revocation (window = duration of the request), switch-off of a shared provider by a member who causes 3 timeouts in a row. Approvals signed before L94 (`v1` message) are no longer valid: approve again (fails closed).

## Decisions {#decisions}

D-L90-01 (in-process execution), D-L90-02 (Python, `complete` / `stream`), D-L90-03 (administrators only), D-L90-04 (tied to the project, "scope" checkbox), D-L90-05 (packages: list or upload, `.whl` wheels only), D-L90-06 (approval by fingerprint, confirmed), D-L90-07 (implementation choices: flag off by default, `custom:` identifier, draft test, tied to its project), D-L90-08 (code export by the owner or an administrator, confirmed by Jerem). L93: D-L93-01 (refusal without authentication, PC-mode guard or override), D-L93-02 (access to the code's object in the bounded thread), D-L93-03 (configuration fingerprint and signature), D-L93-04 (blocking deceptive code, two-step approval), D-L93-05 (variables that cannot be declared, secret settings refused), D-L93-06 (audit after the write, execution log), D-L93-07 (per-provider slots, automatic switch-off). L94: D-L94-01 (PC-mode guard state), D-L94-02 (objects received by the code kept out of the request thread), D-L94-03 (non-Latin letters and non-ASCII addresses), D-L94-04 (required fingerprint), D-L94-05 (`\Z` identifiers, `v2` signature), D-L94-06 (secret names, per-project slots, archives), D-L94-07 (what stays open). See `journal/decisions.md`.

## Pitfalls and limits {#pieges}

- **No sandbox**: the code has the server's rights (files, network, environment variables, memory). The `env` list does not protect: it documents, feeds `ctx.env` and the masking. `ctx.post_json` goes through `netguard`; `boto3` or `httpx` called directly do not.
- **Thread that cannot be killed**: code that loops without looking at `req.cancel` holds a concurrent-call slot until restart; since L93 it only blocks its own 2 slots and the provider is switched off after 3 failures in a row (an administrator turns it back on; a restart frees the slots). Code that loops without sleeping still slows the whole process down (Python's global lock).
- **Several processes**: the `mutate` lock, the slots and the timeout counter belong to one process; OntoForge runs a single uvicorn process (`À CONFIRMER` if several are started).
- **Heuristic masking**: values of declared variables (6 characters or more), their reversed, base64 and hexadecimal forms (L93), and known key shapes are replaced by `***`; a key read outside the declared list, or transformed another way, and copied into a message is not.
- **Deceptive code**: a string that must contain an invisible or bidirectional character writes it as an escape (`"\u200b"`); accented letters remain allowed in strings and comments, not in identifiers. Since L94, a non-Latin letter (Cyrillic, Greek, CJK…) in a string is also written as an escape (`"\u0430"`), and an address is ASCII: an international domain is written in punycode (`xn--…`), also in an `extra` setting.
- **Stored configuration that became invalid**: the L94 checks also apply when `llm-custom.json` is read back; a name, model or setting saved before L94 with a now-refused character makes the list unreadable until the file is fixed (fails closed; feature off by default, no known instance affected).
- **Per-process guard state**: `pc_guard_active` reads the state set by the LAST `create_app` of the process; tests that build several applications reset it (`mark_mounted(None, False)`, `noauth` fixture of `backend/tests/test_l93_llm_custom_secu.py`).
- **Literal key**: `literal_secret` refuses recognisable shapes (AWS key id, `sk-…`, PEM private key, `api_key = "…"`); it does not prove absence.
- **Packages**: appended at the end of `sys.path` (an application library always wins); a package already imported is only replaced at restart; wheels only (a `.tar.gz` source archive is refused at upload, `--only-binary=:all:` on both paths), but a wheel runs at import time inside the server process. pip checks each file's hash when the index gives it in the link (PyPI does); when it does not, nothing is compared (`hash_from_index` false, empty hash in `last.files`). Check against the real PyPI `À CONFIRMER` (tested offline). pip runs in a child process with a minimal environment (proxy and pip index only).
- **No streaming in the chat screen**: the `stream` path is run by the test and available in `CodeProvider.stream`; the assistant calls `complete`.
- **Usage**: nothing is counted without `req.usage.record(...)` in the code.
- **New route that calls an LLM**: without `project_scope`, a code provider is always refused there (safe default).
- **Identifier derived from the name**: `settings/store.py::slug_id` strips accents ("Écho" gives `echo`); a name without Latin letters gives `fournisseur`. Existing identifiers do not change.

## How to add… {#comment-ajouter}

**…a template.** Add an entry to `TEMPLATES` (`code`, `env`, `extra`, `model`), without any key, then the i18n key `cllm.template.<name>` in fr and en.

**…a provider field.** Add it to `CustomCodeConfig` with its validation, to `_EDITABLE` in `backend/ontoforge/api/llm_custom.py` if it is editable, decide whether it goes to the export (`_EXPORT_DROP`) and **whether it is part of the approved fingerprint** (`CustomCodeConfig.fingerprint`: yes if it changes what runs or who may use it), then expose it in `CustomCodeConfig.admin_view` and the form.

**…a character check.** Add it to `backend/ontoforge/llmcustom/textguard.py` (`char_issue` for a character anywhere, `string_issue` for a configuration string, `code_string_issues` for the code's strings): diagnostics and `CustomCodeConfig` validation pick it up; add the character to `frontend/src/CodeEditor.tsx::SPECIAL_CHARS` if it must be visible in the editor.

**…a route that changes providers.** Write inside `with m.mutate(pid, after=lambda: _audit(...)) as provs:` (list re-read under the lock, audit after the write); never run a diagnostic or a network call inside the block.

**…a place that picks a provider.** Pass `project_id` to `GET /api/assistant/status` to receive the project's code providers, and forward the chosen identifier as is, resolving inside `with project_scope(pid):`: `get_provider` does the checks. A local allow-list (like the workshop's `configured_providers`) must add `usable_ids(pid)`.
