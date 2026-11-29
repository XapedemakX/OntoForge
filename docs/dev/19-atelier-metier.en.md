# 19. Business workshop: model, single scribe, promotion, live stream {#atelier-metier}

This chapter describes the backend of the guided business workshop (work package L56): how a session, a glossary, competency questions, open points and rules are kept in the project; how a single scribe writes while everyone reads; how a term becomes an OWL element without writing OWL outside the operation engine; how screens are kept up to date live; how participants propose and vote without touching the model. Screens come in L57.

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

## Decisions {#decisions}

- D-L55-01: single scribe, workshop neutral about the target, optional assistant.
- D-L56-01: workshop in `Project`, scribe lease per account and per tab, promotion through `apply_ops` with `add_enum_value`, Server-Sent Events with polling fallback, contribution queue behind sharing, account-less access pending.

## Pitfalls and limits {#pieges}

- The event bus is in memory: a single instance; a restart gives `reset` to every screen.
- Changes made outside the workshop (editor, `/ops`) do not publish `coverage.changed`.
- The scribe lease is re-read from disk at each write: correct on one instance, not meant for several.
- Deleting a session keeps the items it produced (their origin keeps the id).
- Votes on a deleted term stay in the queue, with no effect.
- Texts (terms, definitions, first names, roles) are returned as is and may contain `<`, `"` or tags. L57: render as text only, never `dangerouslySetInnerHTML`, a recipe with an `<img onerror>` term. L59: escaping in the Word document and in any HTML rendering.

## How to add… {#comment-ajouter}

- **a field to an item**: the model in `backend/ontoforge/workshop/model.py` (with a default value, for backward compatibility), its length in `TEXT` and its check in the `_apply_…` function of `backend/ontoforge/workshop/service.py`, a test.
- **an event type**: add it to `TYPES` in `backend/ontoforge/workshop/events.py`, publish it in `backend/ontoforge/api/workshop.py` after the successful write, with business data only, and describe it in §21 of `docs/CONTRACTS.md`.
- **an error message**: an fr / en entry in `backend/ontoforge/workshop/messages.py::MESSAGES` (same parameters; the parity test checks it).
- **a kind of promotion**: a branch in `promote`, and if needed a validated operation in `backend/ontoforge/editing/ops.py` (never a direct write to the ontology).
