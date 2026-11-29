# 19. Business workshop: model, single scribe, promotion, live stream {#atelier-metier}

This chapter describes the backend of the guided business workshop (work package L56): how a session, a glossary, competency questions, open points and rules are kept in the project; how a single scribe writes while everyone reads; how a term becomes an OWL element without writing OWL outside the operation engine; how screens are kept up to date live; how participants propose and vote without touching the model. The L57 screens are described in the "Screens" section.

Sources read: `backend/ontoforge/workshop/model.py`, `backend/ontoforge/workshop/service.py`, `backend/ontoforge/workshop/events.py`, `backend/ontoforge/workshop/inbox.py`, `backend/ontoforge/workshop/messages.py`, `backend/ontoforge/api/workshop.py`, `backend/ontoforge/editing/ops.py`, `backend/ontoforge/collab/routes.py`, `backend/ontoforge/api/projects.py`, `backend/tests/test_l56_workshop.py`, `docs/CONTRACTS.md` §21.

## Role {#role}

A business analyst runs a workshop in eight phases (exploration `docs/explorations/atelier-metier.md`). During the session they handle terms, questions and sentences; OntoForge keeps the origin of every item and creates OWL only on explicit request ("promote"). The output is an ordinary OntoForge project: the architect then goes on with conformance, analysis and generation as usual.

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

`backend/ontoforge/workshop/service.py::claim` issues a random token (`secrets.token_urlsafe`); only its digest is written. Every workshop write goes through `backend/ontoforge/workshop/service.py::require_scribe`: same account **and** same token, otherwise 409. The per-tab token tells apart two people on the same account, and local mode, where everyone is "local". The lease is renewed by each write; idle for `ONTOFORGE_WORKSHOP_SCRIBE_IDLE_S` seconds (900), another editor can take it; while active, only the owner takes it back (`force: true`). This check comes on top of the sharing checks: a reader gets 403, and `If-Match` is still required on a shared project (428 otherwise).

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

**Behind Cloud Run.** Streamed responses are supported, and Cloud Run documents Server-Sent Events consumed by EventSource. The request timeout is 300 s by default (up to 3,600 s); the demo service sets it to 300 s (`deploy/cloudrun/README.md`), hence the 240 s stream followed by a reconnection. A reconnection does not necessarily reach the same instance: since the bus is in memory, a single instance is required (`--max-instances 1`, already required for presence and locks). An open stream counts as an active request: it takes a concurrency slot and keeps the instance up during the session. With 60 streams out of an instance's default 80 concurrent requests, `--concurrency` must be set to at least 120 (`À VÉRIFIER` on the demo; L56 changes neither the scripts nor `deploy/cloudrun/env.yaml`), or `ONTOFORGE_WORKSHOP_STREAMS_TOTAL` lowered. Against buffering by a proxy, the response carries `X-Accel-Buffering: no` and `Cache-Control: no-store`, and no compression applies to `/api` routes (`GZipMiddleware` only wraps static files). `À CONFIRMER` by a check on the online demo: events going through Google's front end without delay.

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
- per-phase panels in `BaDesk.tsx`: `FramingPanel` (goal, scope, out of scope), `ExamplesPanel` (example and counter-example per term), Rules tab opened in phase 6 with "about", `PriorityPanel` (sorted must-haves then votes, list of must-haves);
- recovery: `useResilientLoad` (`live.ts`) retries the first load after 2 s, 5 s then every 10 s, with "Retry" (`LoadState`), and flags a failed reload after a success ("data may be stale" band); the live badge turns to "Connecting…" during a network cut (`readyState === CONNECTING`); a poll finishing after unmount no longer calls anything;
- projected view ticker: `pushTicker` (groups votes, no duplicate, three lines, no cut line); controls in the header, hidden in full screen except on hover;
- D-L57-04: `Session.show_reactions`; `visible_votes` and `reactions_public` (`service.py`) drop reactions for a non-scribe while the option is off; on screen, the participant's and projection's reaction counters show only when `reactions` is present;
- `useNow` only inside `Timer` (the rest of the screen no longer re-renders every second); clock offset set at load.

On the `atelier` screen the shell hides: the target choice (neutral workshop, D-L55-01), the "changed the project" banner (live updates do the job), the guided tour offer and the global assistant's aquarium (the facilitator desk has its own Krakie panel).

## Decisions {#decisions}

- D-L55-01: single scribe, workshop neutral about the target, optional assistant.
- D-L56-01: workshop in `Project`, scribe lease per account and per tab, promotion through `apply_ops` with `add_enum_value`, Server-Sent Events with polling fallback, contribution queue behind sharing, account-less access pending.
- D-L57-01: anonymous votes on the projected screen (totals), first names visible to the BA; pending suggestions projected, marked "pending"; "business (technical)" labels.
- D-L57-02: Krakie will become a workshop participant, a virtual colleague (L58). L57 leaves room for it: generic proposal author (`isKrakie`, `authorName` in `logic.ts`, `Avatar` and `ParticipantsStrip` in `common.tsx`), optional `Participant.kind` and `Contribution.agent` fields on the front end, no behaviour coded.
- D-L57-04: reaction totals go to the scribe only, unless the BA turns on the session option `show_reactions` (off by default, "Reactions for all" switch); +1 votes stay public.

## Pitfalls and limits {#pieges}

- The event bus is in memory: a single instance; a restart gives `reset` to every screen.
- Changes made outside the workshop (editor, `/ops`) do not publish `coverage.changed`.
- The scribe lease is re-read from disk at each write: correct on one instance, not meant for several.
- Deleting a session keeps the items it produced (their origin keeps the id).
- Votes on a deleted term stay in the queue, with no effect.
- Texts (terms, definitions, first names, roles) are returned as is and may contain `<`, `"` or tags. L57: render as text only, never `dangerouslySetInnerHTML`, a recipe with an `<img onerror>` term. L59: escaping in the Word document and in any HTML rendering.
- Krakie in the workshop (L57) calls no model: deterministic suggestions on the facilitator desk, turned on by a switch kept in the browser (`of.ws.ai.<project>`), not yet a project setting (L58).

## How to add… {#comment-ajouter}

- **a field to an item**: the model in `backend/ontoforge/workshop/model.py` (with a default value, for backward compatibility), its length in `TEXT` and its check in the `_apply_…` function of `backend/ontoforge/workshop/service.py`, a test.
- **an event type**: add it to `TYPES` in `backend/ontoforge/workshop/events.py`, publish it in `backend/ontoforge/api/workshop.py` after the successful write, with business data only, and describe it in §21 of `docs/CONTRACTS.md`.
- **an error message**: an fr / en entry in `backend/ontoforge/workshop/messages.py::MESSAGES` (same parameters; the parity test checks it).
- **a kind of promotion**: a branch in `promote`, and if needed a validated operation in `backend/ontoforge/editing/ops.py` (never a direct write to the ontology).
- **a workshop API call on the front end**: a function in `frontend/src/screens/workshop/wapi.ts` built on `call()` (never a direct `fetch`), the response type, and for a new error code its entry in `ERROR_CODES` in `logic.ts` and the `ws.err.<code>` key in fr and en (the `workshop_logic.test.mjs` test compares with `messages.py`).
