# 19. Business workshop (Data Therapy): model, single scribe, promotion, live stream, wall, exports, .krk {#atelier-metier}

This chapter describes the backend of the guided business workshop (work package L56): how a session, a glossary, competency questions, open points and rules are kept in the project; how a single scribe writes while everyone reads; how a term becomes an OWL element without writing OWL outside the operation engine; how screens are kept up to date live; how participants propose and vote without touching the model. The L57 screens are described in the "Screens" section. The flexible agenda, the optional lifecycle, pause, closing, snapshots and participant requests (L60 and L61) are in [chapter 20](20-atelier-seance-demandes.en.md), their screens in [chapter 21](21-atelier-ecrans-seance-demandes.en.md).

Sources read (L56, then L58 and L59): `backend/ontoforge/workshop/model.py`, `backend/ontoforge/workshop/service.py`, `backend/ontoforge/workshop/events.py`, `backend/ontoforge/workshop/inbox.py`, `backend/ontoforge/workshop/messages.py`, `backend/ontoforge/api/workshop.py`, `backend/ontoforge/editing/ops.py`, `backend/ontoforge/collab/routes.py`, `backend/ontoforge/api/projects.py`, `backend/tests/test_l56_workshop.py`, `docs/CONTRACTS.md` §21.

## Role {#role}

A business analyst runs a Data Therapy workshop in six phases (framing, the four framework phases, wrap-up; exploration `docs/explorations/atelier-metier.md`, decisions D-L58-03 and D-L58-04). The sections "Data Therapy", "L58 screens", "Word and PDF exports" and "Project archive .krk" describe L58 and L59; the rest of the chapter describes L56 and L57. During the session they handle terms, questions and sentences; OntoForge keeps the origin of every item and creates OWL only on explicit request ("promote"). The output is an ordinary OntoForge project: the architect then goes on with conformance, analysis and generation as usual.

## Files and responsibilities {#fichiers}

| File | Responsibility |
|---|---|
| `backend/ontoforge/workshop/model.py` | pydantic models: `WorkshopState`, `Session`, `GlossaryTerm`, `CompetencyQuestion`, `OpenPoint`, `BusinessRule`, `Origin`, `Promotion`; `PHASES` list and planned durations `PHASE_MINUTES` |
| `backend/ontoforge/workshop/service.py` | input checks (`clean`), item creation and update, scribe lease (`claim`, `require_scribe`, `release`), timer (`timer_view`), promotion (`promote`), coverage (`coverage`), views (`workshop_view`, `projection`) |
| `backend/ontoforge/workshop/events.py` | in-memory event bus, Server-Sent Events stream (`stream`) and short polling (`poll`), connection limits |
| `backend/ontoforge/workshop/inbox.py` | participant contribution queue (`contribute`, `withdraw`, `decide`, `tallies`) in an annex file |
| `backend/ontoforge/workshop/messages.py` | fr / en error messages by stable code (`MESSAGES`), phase labels |
| `backend/ontoforge/api/workshop.py` | routes `/api/projects/{pid}/workshop/…`, event publication after each successful write |
| `backend/ontoforge/editing/ops.py` | `add_enum_value` operation (`_op_add_enum_value`), the only operation added by L56 |
| `backend/ontoforge/collab/routes.py` | route classification: read, write, and the new `contribute` level (`C`) |
| `backend/ontoforge/core/project.py` | optional `Project.workshop` field |

## Storage {#stockage}

| Data | Where | Why |
|---|---|---|
| sessions, glossary, questions, open points, rules | `project.json`, `workshop` field | it is project content: versioned by `rev`, in the activity log, saved with the rest |
| scribe lease | `workshop-seat.json` (annex) | a project `PUT` cannot grab the pen; the token is never stored in clear (SHA-256 digest) |
| participant contributions | `workshop-inbox.json` (annex) | a reader writes there without ever changing `project.json` |
| events | process memory | live stream; lost on restart (clients receive `reset` and reload) |

Backward compatibility: `Project.workshop` is `None` for a project from before L56. Reading such a project (project, workshop, coverage) rewrites nothing on disk; `backend/ontoforge/api/projects.py::put_project` puts the existing workshop back into the received body, so a client that does not know this field cannot erase it.

## Flow of a write {#flux}

```mermaid
sequenceDiagram
  participant F as Scribe's laptop
  participant G as CollabMiddleware (L40)
  participant A as api/workshop.py
  participant S as workshop/service.py
  participant B as workshop/events.py
  participant V as Projected view, laptops
  F->>G: POST …/workshop/glossary (If-Match, X-Workshop-Seat)
  G->>G: role (write), If-Match, project lock
  G->>A: request
  A->>S: require_scribe(pid, seat)
  alt not holding the pen
    S-->>F: 409 scribe_required / scribe_busy / scribe_lost
  else
    A->>S: create_term(...) (text checks)
    A->>A: store.save(p)
    A->>B: publish(term.added), publish(coverage.changed)
    A-->>F: 201 term
    B-->>V: event: term.added (SSE, under half a second)
  end
```

## Single scribe {#scribe}

`backend/ontoforge/workshop/service.py::claim` issues a random token (`secrets.token_urlsafe`); only its digest is written. Every workshop write goes through `backend/ontoforge/workshop/service.py::require_scribe`: same account **and** same token, otherwise 409. The per-tab token tells apart two people on the same account, and local mode, where everyone is "local". The lease is renewed by writes, at most once per `service.renew_seconds()` step (1/30 of the idle delay, 30 s by default, L62); idle for `ONTOFORGE_WORKSHOP_SCRIBE_IDLE_S` seconds (900), another editor can take it; while active, only the owner takes it back (`force: true`). This check comes on top of the sharing checks: a reader gets 403, and `If-Match` is still required on a shared project (428 otherwise).

## Promoting a term {#promotion}

Languages (RDF 1.1 Concepts §3.3): the term, its definition and its synonyms keep the workshop language (`WORKSHOP_LANG`, `fr`); `lang` only tags a `label` given explicitly, set in addition to the term (`lang: en` without `label`: 422 `promotion_needs`). Synonyms become `skos:altLabel` @fr, without duplicates or values equal to the label; for a `link`, the term itself is added if it differs from the existing labels. The term stays as a `skos:altLabel` when a different French `label` is given. The definition of an enumeration value goes to a `skos:scopeNote` of the property holding the list. A `label` given for a `link` is ignored (the existing element keeps its labels): the response says so with the `link_label_ignored` warning.

`backend/ontoforge/workshop/service.py::promote` turns the request into operations and hands them to `apply_ops`: creation (`add_class`, `add_datatype_property`, `add_object_property`, `add_enum_value`, or nothing for `link`), then `set_annotations` for `dcterms:source`, `skos:definition` and `vs:term_status`. All or nothing: a name already taken, an unknown class or a value outside the lexical form of the range refuses the whole promotion (422 `promotion_refused`, engine messages). The entry goes to the undo / redo log; undo does not touch the workshop, and `promotion_state` becomes `undone`.

`dcterms:source` is a readable literal followed by a stable reference in brackets (`[ontoforge:workshop/<session>/term/<term>]`). An enumeration value is a `DataOneOf` literal: it cannot carry an annotation, so the source goes on the property holding the list, with the mention "valeur « … »".

`backend/ontoforge/editing/ops.py::_op_add_enum_value` follows the L48 import form: `range_expr` = `DataRange(base, one_of)`, `xsd:*` base only (`rdf:langString` and custom datatypes refused), plain literal for `xsd:string`, duplicate refused. Closing the open range of a property that existed before the batch of operations gives a warning (the meaning changes: any other value becomes outside the model); an individual already holding a value outside the list makes the operation fail (the DL profile, being syntactic, would not see the inconsistency).

## Question coverage {#couverture}

`backend/ontoforge/workshop/service.py::coverage` calls `backend/ontoforge/assistant/docdraft.py::coverage` (L25) on the persistent questions and the current model: a question is covered if one of its significant words matches a name or a label. Stop words are compared after the same normalisation as the words (`STOP_Q` also holds their `nkey` forms: "mois" no longer covers anything). Three additions: `level` (`full`: a class or relation word, generic words such as "nom", "type", "date" excluded, and no cited glossary term still to promote; `partial`: only attribute, list-value or generic words, or a term still to promote; `none`), `glossary_hints` (unpromoted terms cited by the question: "promote it to cover the question"; `suggest` offers "link" when the term already carries the label of a model element, without lowering `level`) and `unused_terms` (promoted terms no question cites, list values excluded). The rule stays lexical: a question can be reported as covered because of a common word.

## Live stream {#flux-direct}

`backend/ontoforge/workshop/events.py::publish` numbers events per project; the `<epoch>-<n>` id changes epoch at each start. `backend/ontoforge/workshop/events.py::since` returns the events after an id, or `reset` if the id comes from another start, from the future, or from before the last 500 events. `backend/ontoforge/workshop/events.py::stream` sends `retry: 2000`, the missed events, then wakes up every 0.25 s; a `tick` heartbeat (15 s) carries the server time and re-checks access; the stream ends with `bye` after 240 s. The browser (EventSource) reconnects by itself with `Last-Event-ID`.

First connection: EventSource cannot set a header, so the client passes `?after=<last_event_id>` (read from `GET …/workshop` or from the projection). On reconnection, `Last-Event-ID` wins over `after`. EventSource only sends the session cookie (same origin); any status other than 200 closes it for good: the client then falls back to short polling. Slots: 4 streams per account (`ONTOFORGE_WORKSHOP_STREAMS_PER_ACCOUNT`), 30 per project, 60 in total; a call without access context is refused (403), and deleting a project empties its event buffer.

A request without `Accept: text/event-stream` (or with `poll=1`) receives the same information as JSON: this is the short-polling fallback (2 s advised), also used when the stream limit is reached (429 `too_many_streams` with `poll_ms`).

**Behind Cloud Run.** Streamed responses are supported, and Cloud Run documents Server-Sent Events consumed by EventSource. The request timeout is 300 s by default (up to 3,600 s); the demo service sets it to 300 s (`deploy/cloudrun/README.md`), hence the 240 s stream followed by a reconnection. A reconnection does not necessarily reach the same instance: since the bus is in memory, a single instance is required (`--max-instances 1`, already required for presence and locks). An open stream counts as an active request: it takes a concurrency slot and keeps the instance up during the session. With 60 streams out of an instance's default 80 concurrent requests, `--concurrency` must be set to at least 120 (set since L58 by `deploy-demo.ps1`, `deploy-demo.sh` and the trigger; effect `À VÉRIFIER` on the demo), or `ONTOFORGE_WORKSHOP_STREAMS_TOTAL` lowered. Against buffering by a proxy, the response carries `X-Accel-Buffering: no` and `Cache-Control: no-store`, and no compression applies to `/api` routes (`GZipMiddleware` only wraps static files). `À CONFIRMER` by a check on the online demo: events going through Google's front end without delay.

## Participant contributions {#contributions}

`backend/ontoforge/workshop/inbox.py::contribute` accepts proposed terms or questions, +1 votes and reactions (`agree`, `disagree`, `unclear`, `important`) from every project member, readers included, through the `contribute` level of `backend/ontoforge/collab/routes.py`: the guard treats it like a read (no lock, no `If-Match`, no version), and the route only writes `workshop-inbox.json`. `backend/ontoforge/workshop/inbox.py::decide` (scribe only) creates the accepted term or question through the usual service, with the contributor's first name as origin. Limits: 30 contributions per minute and per account (`auth.limiter.allow`), 300 pending proposals per project, 50 per author, 3,000 entries of all kinds (votes and reactions included; the oldest handled proposals go first); votes and reactions of a deleted term or question are purged. Withdrawing a contribution does not renew the scribe lease (read-only check, `holds_pen`).

Access without an account (invitation link for a desktop browser, optional QR code, time-limited and revocable session token, first name only) is designed in `docs/CONTRACTS.md` §21 but not coded. `secu` approved the design under ten conditions (no exemption in the existing guards, a closed-list route layer, secret in the fragment then in a header, two secrets, absolute lifetime, admission by the scribe…): it is a future work package (D-L56-01).

## Libraries {#librairies}

| Library | Version | Use here |
|---|---|---|
| FastAPI | 0.133.0 | routes, `Header`, free `Body` (checks done by the service for stable messages and codes) |
| Starlette | 1.3.1 | `StreamingResponse` for the SSE stream |
| pydantic | 2.10.3 | workshop models in `Project` |

No dependency added (D-L21-02).

## Screens (L57) {#ecrans}

Code: `frontend/src/screens/workshop/`. Screen `atelier` in the registry (`frontend/src/shell/registry.tsx`, Design step); the projected view is a page outside the shell, served by `frontend/src/App.tsx` at `#/projection/<project>/<session>`. Tests: `frontend/tests/workshop_logic.test.mjs`; two-browser recipe: `tools/recette/l57_atelier.mjs`.

| File | Responsibility |
|---|---|
| `frontend/src/screens/workshop/logic.ts` | pure logic, loaded by `node --test`: timer (`clockOffset`, `remainingNow`, `fmtClock`), stream decisions (`onStreamError`, `byeAction`, `streamUrl`, `scribeNeedsReload`, `batcher`), seat (`shouldRenewSeat`), code → i18n key table (`ERROR_CODES`, `errorKey`, `errorParams`), Krakie suggestions (`glossaryHints`), ticker (`tickerLine`), label wrapping (`wrapLabel`) |
| `frontend/src/screens/workshop/wapi.ts` | API client on `request()` from `lib/http.ts`, §21 types, `WorkshopError` translated by code, per-tab seat in `sessionStorage` (`of.ws.seat.<project>`) sent as `X-Workshop-Seat` |
| `frontend/src/screens/workshop/live.ts` | `useLive`: one stream per screen, EventSource then polling, clock offset; `useNow` |
| `frontend/src/screens/workshop/Workshop.tsx` | entry screen: role (editor → facilitator desk, reader → participant), session, bar, phases, seat and its renewal, `act()` (write, errors, reload) |
| `frontend/src/screens/workshop/BaDesk.tsx` | facilitator desk: glossary, card, promotion, questions, open points, rules, proposals, Krakie |
| `frontend/src/screens/workshop/Participant.tsx` | participant view: reactions, toggling +1, suggest, follow one's suggestions |
| `frontend/src/screens/workshop/Wrapup.tsx` | wrap-up: summary and report preview (export in L59) |
| `frontend/src/screens/workshop/Projection.tsx` | projected view: map (dagre), term on screen, questions, pending suggestions, ticker |
| `frontend/src/screens/workshop/common.tsx`, `workshop.css` | small components (status, coverage, timer, `useFresh`), styles of the four views |

Live updates follow the 14 points of `journal/L56/review-devfront-it1.md`:
- first connection with `?after=<last_event_id>`, then the browser's `Last-Event-ID`; one listener per type (the `event:` field is the type);
- `onerror` with `readyState === CLOSED` (any non-200 status: 401, 404, 429) → polling `?poll=1` through `request()` every `poll_ms`, new stream attempt every 3 min; 403 or 404 while polling → "access withdrawn";
- `reset` → reload everything; `bye` with `access_lost` → close and say so; `max_duration` → native reconnection;
- reloads are batched (400 ms, `batcher`); the scribe reloads only what comes from others (contributions, votes, pen taken, `reset`), since only the scribe writes the content; participant and projected view reload everything;
- the timer is recomputed at each render from `remaining_s`, `server_time` and the clock offset, never accumulated;
- the seat is renewed only after 10 minutes without a write, after a silent project reload (`X-OntoForge-Load`), so the conflict dialog does not open;
- the workshop loads with `X-OntoForge-Load` (known version, otherwise 428 on a shared project); after a promotion the screen reloads the shell's project (`setP`), so a later project `PUT` does not bring the old ontology back; leaving the screen fires `RELOAD`, which reloads the project.

API additions made in L57 for the screens (D-L57-01, CONTRACTS §21): `votes[…].names` (voters' first names, only for the tab holding the pen, SEC-L57-01) in `GET …/workshop` and `GET …/inbox`; `counter_example` on terms, `about` on rules; totals only in the projection and in `votes.changed`; `pending` (text of pending suggestions, no author), `map` (things and links born from the workshop, opaque ids, no IRI) and `focus.votes` / `focus.reactions` in the projection; `mine_votes` and `my_proposals` in `GET …/inbox`.

Fix iteration 1 (scout, devfront, secu reviews):
- per-phase guidance (`ws.guide.<phase>.goal|ask|out|short`, static fr/en content): collapsible band under the phase strip (`PhaseGuide`, `Workshop.tsx`), short version under the phase name on the projected view;
- per-phase panels in `BaDesk.tsx`: `FramingPanel` (goal, scope, out of scope). `ExamplesPanel` and `PriorityPanel` were removed in L58 (D-L58-09); the phases are no longer the L57 ones;
- recovery: `useResilientLoad` (`live.ts`) retries the first load after 2 s, 5 s then every 10 s, with "Retry" (`LoadState`), and flags a failed reload after a success ("data may be stale" band); the live badge turns to "Connecting…" during a network cut (`readyState === CONNECTING`); a poll finishing after unmount no longer calls anything;
- projected view ticker: `pushTicker` (groups votes, no duplicate, three lines, no cut line); controls in the header, hidden in full screen except on hover;
- D-L57-04: `Session.show_reactions`; `visible_votes` and `reactions_public` (`service.py`) drop reactions for a non-scribe while the option is off; on screen, the participant's and projection's reaction counters show only when `reactions` is present;
- `useNow` only inside `Timer` (the rest of the screen no longer re-renders every second); clock offset set at load.

On the `atelier` screen the shell hides: the target choice (neutral workshop, D-L55-01), the "changed the project" banner (live updates do the job), the guided tour offer and the global assistant's aquarium (the facilitator desk has its own Krakie panel).

## Data Therapy: phases, whiteboard, hand-over to the model (L58) {#data-therapy}

L58 renames the workshop "Data Therapy" (D-L58-03) and adds a sticky-note wall, a six-phase flow, the rule sheet, the source matrix, disagreements, and Krakie as participant, facilitator and AI helper. Contract: `docs/CONTRACTS.md` §22, §22.1 and §22.2; contracts written for the screens: `journal/L58/rulecard-contrat.md`, `liens-contrat.md`, `desaccords-contrat.md`, `animateur-ia-contrat.md`. Tests: `backend/tests/test_l58_phases.py`, `test_l58_board.py`, `test_l58_handover.py`, `test_l58_links.py`, `test_l58_rulecard.py`, `test_l58_disagreements.py`, `test_l58_krakie.py`, `test_l58_tips.py`, `test_l58_krakie_ai.py`. Backward compatible: fields added only, except phase identifiers (migration below). No domain or customer vocabulary in the code, labels or examples.

| File | Responsibility |
|---|---|
| `backend/ontoforge/workshop/board.py` | whiteboard: `Note`, `Group`, `Link`, `Dot`, `Board`, caps and rates, `input_problems` and `link_problems` (replayed on `.krk` import), side file `workshop-board.json` |
| `backend/ontoforge/workshop/handover.py` | hand-over to the model, always a scribe action: `group_to_term`, `link_to_relation`, `promote_candidate`, `note_to_item`; sticky-note provenance |
| `backend/ontoforge/workshop/rulecard.py` | rule sheet: `completeness`, `data_gap`, `card` / `cards` export, SHACL / SPARQL draft `draft` |
| `backend/ontoforge/workshop/disagreements.py` | reported disagreements: `create`, `update`, `delete`, `drop_term`, `redirect_term` |
| `backend/ontoforge/workshop/krakie.py` | Krakie's deterministic roles (duplicates, coverage, disagreements, time, warning signs) |
| `backend/ontoforge/workshop/tips.py` | facilitator tips: catalogue, triggers, pacing (`propose`, `dismiss`) |
| `backend/ontoforge/workshop/krakie_ai.py` | AI roles (`run`), data sent (`payload`), exclusion by classification (`withheld`) |

**Phases and migration.** `PHASES` (`backend/ontoforge/workshop/model.py`): framing, 1 Discovery & Glossary, 2 Draft modeling, 3 Source-to-Concept mapping, 4 Business Rules Capture, wrap-up. The `Session` and `Origin` validators migrate old L56 / L57 phases when read (`glossary` and `use_cases` → `discovery`, `entities` → `draft_modeling`, `examples` and `rules` → `rules_capture`); `prioritization` goes to `discovery` (D-L58-05). Merged timers add up time spent. Old identifiers are still accepted as input.

**The wall.** The board is a side file (never `project.json`); the items born from it (terms, questions, open points, rules) live in the workshop and keep their provenance (`sources [{kind, id, text, author, accepted_by}]`). Human sticky notes go straight to the wall; Krakie's go to the scribe's `pending` tray (D-L58-01). The author is always set by the server. Hand-over reuses the workshop service, and only promotion writes the ontology, through `apply_ops`. Any member, reader included, can post sticky notes, dots and links (`contribute` level) and edit their own; grouping, accepting the tray, handing over to the model and touching other people's cards require the editor who holds the pen. Quotas: 100 sticky notes and 50 links per account and session (the scribe and Krakie are exempt, SEC-L59-01).

**Rule sheet.** `BusinessRule` carries the sheet (`BR-…` id, domain, BA, expert, summary, statement, IF / AND IF / THEN logic, sources, rationale, impact, severity, classification, remarks, linked terms). Jerem's choices (D-L58-06): the statement is the old `text` field; `becomes` (inference) is distinct from `must_*` checks; four default classification levels, configurable; "Data Gap" when the condition source is missing or the linked matrix row has no system or pivot; "everything is critical" from 3 rated sheets, all critical. Completeness and Data Gap are computed (`rulecard.py`), never stored. The SHACL / SPARQL draft is review-me text only: no route writes it into the project.

**Disagreements.** Two sources: those Krakie spots without AI, and those the BA reports. A reported disagreement is stored on the server (`WorkshopState.disagreements`, in `project.json`, hence in the `.krk`); it survives the tab and a change of scribe. Three outcomes (keep both terms, merge, open an open point whose owner is left empty because the server guesses none). Deleting or merging a term cleans up the disagreements that cite it. "Ask the group" goes through `Session.focus` (`{kind: disagreement, id}` or two terms) and the projected view shows both words and their definitions.

**Named links (D-L58-10).** `Link` joins any two cards (`source_kind` and `target_kind`: sticky note or group), with a name of at most 80 characters and a direction. A link saved before L58 loads as group ↔ group. Deleting a card removes its links (`link.deleted` with `cascade`). `Board._sound_links` drops inconsistent links on load. An unnamed link blocks hand-over to a relation (`link_needs_label`) and triggers the "arrow without a verb" sign. Krakie draws no links.

**Krakie as participant, facilitator, AI.** Reserved identity (`krakie` account and "Krakie" first name refused). `Session.krakie {volume, facilitator}`: silent, discreet (default) or active; Krakie proposes, the scribe decides, nothing is written to the model. Without AI the roles are deterministic and `krakie.py` imports no provider (a test fails otherwise).
- Facilitator tips (`tips.py`, D-L58-07): nine framework tips, triggers and thresholds set by Jerem (180 s between tips, 15 min before repeating one, "too long" statement at 30 words, 5 rules after 5 min of phase 4). Nothing without the facilitator option or in silent volume. Pacing is in memory (one instance, like the event bus): it restarts from zero and is not in the `.krk`. The routes are classed `contribute` at the guard, so as not to lock the project during the model call, and each requires the editor role and the scribe's pen.
- AI roles (`krakie_ai.py`, D-L58-08): `definitions`, `what_if`, `notes`, `summary_draft`. Off by default (`settings.ai_enabled`); nothing is resolved or sent until activated. The BA decides on activation, and each change is traced in the activity log with the account (`ai_enabled`, `ai_disabled`, D-L59-01 provisional). Data sent: capped business texts, never an account, first name or IRI; nothing from an excluded classification level (`ai_excluded_levels`, confidential and restricted by default); 100 calls per day per project (`ONTOFORGE_WORKSHOP_AI_PER_DAY`), 10 per minute, one at a time. Injection defence: content fenced by `assistant.untrusted.fence`, `guard` instruction, reply reduced to checked `text`, `nature` and `term_id`. Output: Krakie sticky notes in the tray, signed "proposed by Krakie (AI)", never on the wall or in the model. The summary draft lands in the tray as at most 5 sticky notes; an accepted definition goes to the wall, copying it into the term stays a scribe action. Only the `mock` provider was exercised: behaviour with real providers TO VERIFY (`À VÉRIFIER`).

**Events added.** `note.*`, `group.*`, `link.*`, `dots.changed`, `krakie.said`, `krakie.tip`, `krakie.tip_dismissed`, `krakie.ai_proposed`, `rule.*`, `data_source.*`, `disagreement.*`, `settings.changed`; Krakie's tray is never broadcast, and `contribution.added` no longer carries the first name (SEC-L59-06).

## L58 screens {#ecrans-l58}

Code: `frontend/src/screens/workshop/`. `Board.tsx` (BA and participant wall, link handles, list view on phones), `Timeline.tsx` (event timeline), `Disagreements.tsx`, `Participants.tsx`, `Sources.tsx` (matrix), `RuleCards.tsx` (rule-sheet editor faithful to the Rule Capture Sheet), `Krakie.tsx` (panel, tip banner `TipBanner`, bubbles `KrakieStage`), `ExportBar.tsx` (exports). Tests: `frontend/tests/workshop_logic.test.mjs`; recipes `tools/recette/l58_atelier.mjs` and `tools/recette/mobile_l58.mjs`.
- The "Examples" and "Priorities" panels of the BA desk are removed (D-L58-09): priority stays a setting of each question, the example and counter-example stay on the term sheet.
- The BA desk calls `…/krakie/tips` every 60 s (`TIP_POLL_MS`) and on phase change; one tip per reply. The AI button is hidden or explained when `settings.ai_enabled` is false; the "proposed by Krakie (AI)" signature is shown as received.
- Inputs and confirmations use the on-screen dialog, no longer `prompt()` or `confirm()`. Reported disagreements are no longer in `sessionStorage`.
- Messages for the `board_author_limit`, `ai_daily` codes and others: `ERROR_CODES` in `logic.ts`, `ws.err.<code>` in fr and en.

Since L81, these screens draw Krakie with the `frontend/src/krakie/Krakie.tsx::Krakie` component and a presence role (chapter [15](15-front.en.md#fichiers)) instead of images. Since L90, the AI roles also accept a code-based provider of the project (`provider_id` `custom:<project>:<id>`, chapter [22](22-fournisseur-llm-code.en.md)).

## Word and PDF exports (L59) {#exports}

Code (new files, the workshop service is untouched): `backend/ontoforge/workshop/exports_content.py` (neutral document model: `Doc`, `rule_sheet`, `session_report`; fr / en texts), `exports_docx.py` (python-docx), `exports_pdf.py` (reportlab, embedded Vera font), `exports_template.py` (template and logo: `workshop-export-template.json` and `workshop-export-logo.png`), `backend/ontoforge/api/workshop_exports.py` (routes `GET …/workshop/exports/rules[/{id}]`, `/sessions/{sid}/report`, `GET|PUT /template`, `GET|POST|DELETE /template/logo`). Tests: `backend/tests/test_l59_exports.py`, `test_l59_export_render_limits.py`, `test_l59_secu_exports.py`. Rendering captures: `journal/L59/`.
- One description of the document (`Doc`), two renderers: content does not depend on the format. All user text stays plain text end to end (no field, link or macro interpreted).
- The "decisions" of the report are derived from project data (D-L58-09): resolved points, concept-or-attribute rulings, items carried to the model.
- The PDF is written by reportlab (no LibreOffice in the image, to save memory on Cloud Run) with a font that has no ideographs; the logo is always re-encoded as PNG, an SVG being cleaned first (allowed-element list, nesting capped at 64 levels) then rasterised once (svglib and pypdfium2).
- Rendering under an instance semaphore (`ONTOFORGE_EXPORT_RENDERS`, 2; beyond that, 503 with `Retry-After`) and an in-memory cache per project, document, format, language and revision; 12 exports per minute per account.

## Project archive `.krk` (L59) {#krk}

Code: `backend/ontoforge/projects/krk.py` (format, inventory, safe reading `read_archive`, validation `validate`, writing `import_archive`), `backend/ontoforge/api/krk.py` (routes `GET /api/projects/{pid}/export.krk`, `POST /api/projects/import-krk`), `localstore/store.py` (`export_data`, `restore_data`), `frontend/src/screens/projects/KrkActions.tsx`. Tests: `backend/tests/test_l59_krk.py`, `test_l59_secu_krk.py`, `frontend/tests/krk_ui.test.mjs`. Decision D-L59K-01 (approved by Jerem on 06/12): contract §23.
- Zip with an exact path whitelist, an integer format version, a manifest with SHA-256 and size of each file. Import is hostile by default: block reads, caps (`ONTOFORGE_KRK_*`), compression ratio, paths, symlinks, duplicates; no archive path ever writes to disk.
- Each file is validated by the pydantic models then rewritten from the validated objects. Input bounds of the wall, the queue and the workshop are replayed (`board.input_problems`, `inbox.input_problems`).
- Import always creates a new project owned by the importer, all or nothing; the workshop AI restarts off (`krk_ai_reset`).
- A completeness test fails when a `Project` field or a file in a project folder is not inventoried (`PROJECT_FIELDS`, `PROJECT_DIR_FILES`): a new side file must be added to the archive or its exclusion justified.
- Excluded: sharing, activity log, scribe's pen, accounts, settings and secrets, recomputed files, tip pacing (memory).
- Local triplestore datasets travel as N-Triples and are reloaded under the destination instance's caps; on Cloud Run, which purges inactive databases, the export only holds the datasets still loaded.

## Responsiveness: optimistic updates (L62) {#reactivite}

**Finding** (Jerem, production): 1 to 2 s between a click and its effect, while the other screens answer at once. The other screens do one write that returns the result (`setP(r.project)`). The workshop chained: write, then `act()` awaiting `reload()` (two reads: `GET …/workshop` and `GET …/inbox`), then the `rev` change re-fetching the board (`GET …/board`), then, 400 ms later, the live event re-fetching everything. That is three round trips in series after the write; with 1.5 s of server latency the effect showed after more than 4 s.

**Principle**: the screen shows *server read + gestures being saved*. A gesture adds a pure patch to a list; the response confirms it; a refusal removes it (rollback without any re-read).

```mermaid
sequenceDiagram
  participant U as Gesture (drop, click)
  participant O as Overlay (patches)
  participant Q as Outbox (per-object queue)
  participant S as Server
  U->>O: add(key, patch): the screen changes (< 100 ms)
  U->>Q: push(key, write, last-word-wins)
  Q->>S: PUT (only one if several gestures are waiting)
  alt success
    S-->>Q: 200
    Q->>O: settle (the patch stays until a read started after it)
    S-->>U: live event: the board alone is re-read (boardRev)
  else refusal or network lost
    S-->>Q: 4xx / 0
    Q->>O: drop (rollback), toast + role=alert, re-read
  end
```

Files (`frontend/src/screens/workshop/`):

- `optimistic.ts`: `Overlay` (patches; a successful patch survives until a read that started after it has landed: a read started earlier cannot make the object “jump back”; 15 s safety net) and `Outbox` (one queue per object; `last: true` merges waiting writes, the replaced promise is rejected with `Superseded`).
- `boardPatches.ts`, `viewPatches.ts`: pure, **absolute** patches (“set x, y”, never “shift by”), hence idempotent.
- `boardWrites.ts`: `useBoardWrites` (patch + queue + reconciliation), provisional ids (`bindId`, `stableId`, `rid`), `alertSink` (`role="alert"` announcement).
- `live.ts`: `useWorkshopFetch` returns the read's start time (`at`), `useOverlay`, `BusyCtx` (keys being saved → `aria-busy`).
- `Workshop.tsx`: `act(fn, ok, { patch, key, last })`; without `patch` the write waits for one re-read of the workshop (one round trip, workshop and inbox in parallel); with `patch` the effect is already on screen and the re-read runs in the background, merged with the live event; `boardRev`: `note.*`, `group.*`, `link.*`, `dots.changed` events re-read the board alone (unless they carry `term_id` or `result`: the glossary changes too, `boardOnlyEvent` in `logic.ts`).

Echo: if the server sends `X-Workshop-Event-Id` (contract `journal/L62/perf-contrat.md`), `wapi.ts` keeps it and `Workshop.tsx` ignores board events of lower or equal rank (`isEchoOf`): the gesture is already on screen; the confirmation re-read (1.2 s, `CONFIRM_MS`) catches anything someone else wrote meanwhile. Without the header, behaviour is unchanged.

Design rules:

1. A patch is a pure, absolute, idempotent function of the read data: applying it once too often changes nothing.
2. An object created by a gesture carries a provisional id (`…-tmp-…`); its buttons stay disabled or ordered behind its creation (same queue key); on the response, `reconcile` puts the final object and `stableId` keeps the React key (no remount, the name being typed on a link survives).
3. Absolute value, not toggle: a switch sends `show_reactions: on`, never “invert”.
4. `AuthGate`'s global fetch already serialises a project's writes: cross-object order is guaranteed; `Outbox` adds per-object order and merging.
5. Refusal: patch removed, translated `toast` (stable code), `role="alert"` announcement (`data-testid="ws-alert"`), re-read; what was typed in a note, question or open point goes back into the field.
6. Reduced motion: “saving” is only a dashed outline (no animation); a note's arrival (`wb-stick`) is capped at 0.22 s and off under `prefers-reduced-motion: reduce`.

Known limits: `If-Match` conflict (409 `conflict`) on a session write: the screen rolls back and the global collab dialog (`Banners.tsx`) offers to re-read; no silent replay (workshop writes are not in `REPLAYABLE`, `À CONFIRMER` with devback). Heavier glossary writes (promotion, disagreements, rule sheets) keep the non-optimistic path (one write, one re-read): they are not yet instant.

How to add an optimistic gesture: (1) write the pure patch in `boardPatches.ts` or `viewPatches.ts` (+ test in `tests/workshop_optimistic.test.mjs`); (2) board: `write('note:'+id, patch, () => wapi…, last)`; session or lists: `act(() => wapi…, ok, { patch, key })`; (3) for a created object: `reconcile` and `bindId`; (4) add `aria-busy` through `useBusy()` or the `saving` prop; (5) extend `tools/recette/l62_reactivite.mjs`.

## Heavy writes and taking the pen (L63) {#l63-ecritures}

- **Same mechanism as L62, extended.** `act(fn, ok, { patch, key, last, reconcile })` (`Workshop.tsx`) applies a patch on the view (`viewPatches.ts`), sends through the object's queue (`key`), and on success replaces the provisional patch with the server response (`reconcile`, final id bound with `bindId`). Screens that fetch their own data (source matrix) use `useOverlay` + `useBoardWrites` (now generic). A created object keeps its provisional id for rendering (`stableId`): no remount, typing is kept.
- **Disagreements**: `applyDisagreement` (merge, keep both, open point, report decided) then `reconcileDisagreement` with the response.
- **Participants**: the full list is resent; a newcomer goes out with an empty id, its final id is bound from the response.
- **Strict projection**: `session.strict_scope` (default true), `view.orphans`, `POST …/sessions/{sid}/attach-orphans` (`wapi.attachOrphans`), `vp.attachOrphans`. Event `items.attached`.
- **Taking the pen** (`take` in `Workshop.tsx`): confirmation when someone else holds an active pen, project reloaded before the forced take (`If-Match`), one retry on conflict; `scribe.taken_over` announced through `role="status"` and, for the previous scribe, `role="alert"`. Codes `force_too_soon`, `precondition_required`, `conflict`; refusals without a code (403, 409, 422, 429): generic message `ws.err.status.<n>`.
- **Pitfall**: a new participant whose add is refused while a later write is already queued is sent again by that write (known edge case).

## Scope of a rule (L64c) {#portee-regle}

Role: say where a rule of the sheet can run once transposed (SRC-06). Files: `workshop/model.py` (`RuleScope`, `extra="forbid"`), `workshop/rulecard.py` (`suggest_scope` reads the clauses and the sources, `scope_view` adds translated reasons and the place of execution, `scope_status` feeds `completeness.scope`), `workshop/service.py` (`_scope`, partial update per axis), `workshop/exports_content.py` (`_scope_blocks`, `scope_text`), screen `screens/workshop/RuleCards.tsx` (`ScopeSection`) and `logic.ts` (`scopeIn`, `scopeShown`).

```mermaid
flowchart LR
  F[Sheet: clauses and sources] --> S[suggest_scope]
  H[Human choice: scope.nature, scope.context] --> V[scope_view]
  S --> V
  V --> E[Screen: suggestion, reasons, advised execution]
  V --> J[RuleCard JSON]
  H --> W[Word / PDF, snapshots, .krk]
```

The suggestion is never stored: it follows the sheet. The screen sends `scope` in the sheet diff; the optimistic patch (`vp.setRuleFields`) applies it at once and the suggestion comes back from the `rules/validate` check (500 ms). Pitfalls: the scope is not in `REQUIRED` (D-L64-02, otherwise complete sheets would become drafts again); the Word / PDF sheet must fit on one page (test `test_rule_sheet_docx_and_pdf_open_with_the_sheet_structure`), hence a single two-row table, the reasons staying in the JSON; on a phone (≤ 700 px) the BA desk does not exist, the acceptance run checks reading at 744 px. To add a reason: a code in `suggest_scope`, its fr/en text in `messages.SCOPE_REASONS`, a case in `tests/test_l64_rule_scope.py`.

## Decisions {#decisions}

- D-L55-01: single scribe, workshop neutral about the target, optional assistant.
- D-L56-01: workshop in `Project`, scribe lease per account and per tab, promotion through `apply_ops` with `add_enum_value`, Server-Sent Events with polling fallback, contribution queue behind sharing, account-less access pending.
- D-L57-01: anonymous votes on the projected screen (totals), first names visible to the BA; pending suggestions projected, marked "pending"; "business (technical)" labels.
- D-L57-02: Krakie will become a workshop participant, a virtual colleague (L58). L57 leaves room for it: generic proposal author (`isKrakie`, `authorName` in `logic.ts`, `Avatar` and `ParticipantsStrip` in `common.tsx`), optional `Participant.kind` and `Contribution.agent` fields on the front end, no behaviour coded.
- D-L57-04: reaction totals go to the scribe only, unless the BA turns on the session option `show_reactions` (off by default, "Reactions for all" switch); +1 votes stay public.
- D-L58-01, D-L58-03, D-L58-04: sticky-note wall (humans on the wall, Krakie in the tray), Data Therapy name, six-phase flow, rule sheet.
- D-L58-05 to D-L58-10: prioritisation in phase 1; generic rule sheet; facilitator tips (thresholds); AI to the tray; report derived from data and panels removed; named links.
- D-L59K-01 (approved): `.krk` format; D-L59-01 (provisional): AI activation by an editor, traced.
- D-L64-02 (to be confirmed): scope of a rule on the sheet, two axes, computed suggestion, outside completeness, connector unchanged.

## Pitfalls and limits {#pieges}

- The event bus is in memory: a single instance; a restart gives `reset` to every screen.
- Changes made outside the workshop (editor, `/ops`) do not publish `coverage.changed`.
- The scribe lease is re-read from disk at each write: correct on one instance, not meant for several.
- Deleting a session keeps the items it produced (their origin keeps the id).
- Votes on a deleted term stay in the queue, with no effect.
- Texts (terms, definitions, first names, roles) are returned as is and may contain `<`, `"` or tags. L57: render as text only, never `dangerouslySetInnerHTML`, a recipe with an `<img onerror>` term. L59: escaping in the Word document and in any HTML rendering.
- Krakie without AI calls no model; with AI (L58) the setting is per project (`settings.ai_enabled`, server side) and calls are bounded (100 per day per project).
- Facilitator-tip pacing and the daily AI cap are in memory: correct on one instance, reset on restart, absent from the `.krk` (`journal/L58/defauts.md`).
- Exports: the PDF has no ideographs or emoji (Vera font) and an SVG logo is rasterised; limits are listed in `docs/guide/limites.md`.
- One attack-test file per review batch (`test_l59_secu_*.py`) guards the SEC-L59 fixes; do not remove them when reworking the workshop.

## How to add… {#comment-ajouter}

- **a field to an item**: the model in `backend/ontoforge/workshop/model.py` (with a default value, for backward compatibility), its length in `TEXT` and its check in the `_apply_…` function of `backend/ontoforge/workshop/service.py`, a test.
- **an event type**: add it to `TYPES` in `backend/ontoforge/workshop/events.py`, publish it in `backend/ontoforge/api/workshop.py` after the successful write, with business data only, and describe it in §21 of `docs/CONTRACTS.md`.
- **an error message**: an fr / en entry in `backend/ontoforge/workshop/messages.py::MESSAGES` (same parameters; the parity test checks it).
- **a kind of promotion**: a branch in `promote`, and if needed a validated operation in `backend/ontoforge/editing/ops.py` (never a direct write to the ontology).
- **a workshop API call on the front end**: a function in `frontend/src/screens/workshop/wapi.ts` built on `call()` (never a direct `fetch`), the response type, and for a new error code its entry in `ERROR_CODES` in `logic.ts` and the `ws.err.<code>` key in fr and en (the `workshop_logic.test.mjs` test compares with `messages.py`).
