# 20. Workshop: flexible agenda, lifecycle, pause and closing, snapshots, participant requests {#atelier-seance}

Sequel to chapter 19 for lots L60 and L61 (December 2026). The chapter explains how a session gets an editable agenda, a status (live, paused, closed), an optional lifecycle on promoted terms, immutable snapshots and a panel of participant requests; and why each piece lives where it does. The matching screens are in chapter 21. The full interface contracts are in `docs/CONTRACTS.md` §22.3 (L60) and §22.4 (L61); this chapter does not copy them.

Sources read: `backend/ontoforge/workshop/model.py`, `backend/ontoforge/workshop/service.py`, `backend/ontoforge/workshop/snapshots.py`, `backend/ontoforge/workshop/requests.py`, `backend/ontoforge/workshop/tips.py`, `backend/ontoforge/workshop/disagreements.py`, `backend/ontoforge/api/workshop.py`, `backend/ontoforge/projects/krk.py`, `backend/tests/test_l60_workshop.py`, `backend/tests/test_l61_requests.py`, `journal/L60/contrat.md`, `journal/L61/contrat.md`.

## Role {#role}

L60 answers three needs from Jerem: not every concept has a lifecycle (so an option per session), not every workshop follows the six phases (so an agenda per session), and a workshop must be able to stop, close and be reread (so a status and snapshots). L61 adds the participants' voice: ask for a break, a clarification or the floor without cutting anyone off. None of this writes to the ontology: the state lives in the session (`project.json`) or in two annex files.

## Files and responsibilities {#fichiers}

| File | Responsibility |
|---|---|
| `backend/ontoforge/workshop/model.py` | `AgendaPhase`, `AGENDA_TEMPLATES`, `default_agenda`, `Lifecycle`; fields added to `Session` (`agenda`, `lifecycle_enabled`, `status`, `pause_message`, `closed_at`…) and to `GlossaryTerm` (`lifecycle`); migration of a session without an agenda |
| `backend/ontoforge/workshop/service.py` | `check_writable` (status guard), `phase_label`, agenda validation and writing, `timer_view`, `set_lifecycle`, `clear_lifecycle`, `lifecycle_problems`, `agenda_problems`, `ai_rights`, `projection` (keys `agenda`, `requests`, `disagreement_markers`) |
| `backend/ontoforge/workshop/snapshots.py` | status transitions (`pause`, `resume`, `close`, `reopen`), snapshots (`build`, `take`, `delete`), annex file `workshop-snapshots.json`, limits, `problems` for import |
| `backend/ontoforge/workshop/requests.py` | `ParticipantRequest`, `RequestStore`, creation and actions (`create`, `act`), queue of raised hands (`queue_of`), views (`request_view`, `projection`, `listing`), annex file `workshop-requests.json`, `reader_bytes` for a reader's export |
| `backend/ontoforge/workshop/disagreements.py` | `markers`: ≠ markers of open disagreements |
| `backend/ontoforge/workshop/tips.py` | `clarification_waiting` tip, catalogue without the "passport" tip when the lifecycle is off (`tip_ids`) |
| `backend/ontoforge/workshop/exports_content.py` | report: agenda following the session's agenda, section 10 (snapshots), section 11 (requests) |
| `backend/ontoforge/api/workshop.py` | routes for sessions (`pause`, `resume`, `close`, `reopen`), snapshots, lifecycles, requests; `put_settings` (AI rights) |
| `backend/ontoforge/projects/krk.py` | `workshop/snapshots.json` and `workshop/requests.json` in the archive, bounds replayed on import |

## Session status and write guard {#statut}

`Session.status` is `live`, `paused` or `closed`. The four transitions (`pause`, `resume`, `close`, `reopen`) are in `backend/ontoforge/workshop/snapshots.py` (table `TRANSITIONS`, check `_check`); a forbidden transition answers 409 `session_bad_transition`. They require the editor role and the scribe's pen.

The guard is a single function, `backend/ontoforge/workshop/service.py::check_writable`: closed session, 409 `session_closed` for everyone; paused session, 409 `session_paused` for everyone but the scribe. It is called before every write that carries a `session_id` (sticky notes, links, dots, suggestions, votes, reactions, disagreements, items created with an origin, session deletion). When you add a write to the workshop, call it: forgetting it lets a participant write during a pause. Without `session_id`, the contribution inbox goes through `inbox._check_session_state` (origin session of the target, otherwise refused while a session is paused or when all are closed, SEC-L60-01); updating and deleting a disagreement check the disagreement's session (`disagreements._check_session`, SEC-L60-09).

A pause stops the phase clock (`paused_running` remembers whether it was running, to restart it on resume); the timer's suggested break does not apply while paused or after closing (`timer_view`). Do not confuse it with "timer pause", which only stops the phase clock and blocks no write.

Closing (`snapshots.close`) stops the clock, sets the status to `closed` and builds the `closing` snapshot (see below); all or nothing: if the snapshot cannot be stored (too big, limits), the session's state is restored and nothing is written. Reopening sets `live` again without deleting the snapshot.

## Flexible agenda {#deroule}

Before L60 the six phases were a constant. Now `Session.agenda` is an ordered list of `AgendaPhase`: the six built-in phases (`builtin` set, id = phase name) and up to three custom phases (`x-<8 hex>`, label and instruction). Three starting templates are in `AGENDA_TEMPLATES` (`full`, `concept_mapping`, `express`).

- **Migration.** The `Session` validator gives a session without an `agenda` the six active phases, with the durations of its timers (`default_agenda`). An L59 project loads without loss: timers, time spent and current phase stay.
- **Validation.** `service._agenda` rejects a missing or duplicate built-in phase, more than three custom ones, an empty label, an agenda with no active phase, and turning off the current phase (409 `agenda_current_phase`). `Session.phase` accepts any active entry of the agenda (409 `phase_disabled` otherwise).
- **Free navigation.** No phase blocks another; "phase n of N" is computed over the active phases (`timer_view`).
- **What follows the agenda.** Timers, tips (in a custom phase, only the tips whose `phases` contains `custom` come out), projected view (`phase.label`, `phase.instruction`, `agenda`), report, snapshots. An item born in a removed phase stays readable ("Removed phase").

## Optional lifecycle {#cycle-de-vie}

`Session.lifecycle_enabled` is false by default. A promoted term may then carry `GlossaryTerm.lifecycle` (ordered states, at most 12, named transitions, at most 30) through `PUT /glossary/{id}/lifecycle` (`set_lifecycle`), removed by `DELETE` (`clear_lifecycle`). The design principle is "off, nothing is exposed, nothing is lost": the entered lifecycle stays in `project.json`, but is neither sent (`lifecycle` is absent from `GET …/workshop` and from the projected view if no session has the option), nor counted, nor flagged.

What the option controls, on the server:
- Krakie's "ghost entity" sign: a term promoted to a class (or linked to a class) with no lifecycle (D-L60-07); attributes, relations and list values are not targeted;
- the event timeline (`GET /board/timeline` answers `enabled: false`, empty lists);
- the "passport or stamp" questions (D-L60-06): `framework.granularity_questions` empty, answers `granularity.lifecycle` and `independent_links` hidden in the terms, `passport` tip removed from the catalogue (`tips.tip_ids`);
- a "Lifecycle" column in the report.

## Snapshots {#instantanes}

A snapshot is a serialised photo of the session (`Snapshot.content`: session, wall notes, groups, links, dots, glossary, rules, disagreements, timer, requests). `snapshots.build` removes every account and first name (`_public_note`). They live in `workshop-snapshots.json`, never in `project.json`, and are deleted with the session (`purge_session`).

Limits (`LIMITS` and `max_bytes`): 20 per session, 100 per project, 1 MiB each (`ONTOFORGE_WORKSHOP_SNAPSHOT_KB`), 8 MiB in all (`ONTOFORGE_WORKSHOP_SNAPSHOTS_TOTAL_MB`), 10 creations per minute per account. Reading (SEC-L60-05): the list comes from `snapshots._index`, metadata cached by the file's date and size (read and validated once per revision, at most 64 projects in memory); the detail (`get`) validates only the snapshot asked for; list and detail: 60 reads per minute, per account and per project (429 `snapshot_read_rate`). On closing, if the per-session limit is reached, the oldest manual snapshot is removed and listed in `dropped`; the closing snapshot can never be deleted (409 `snapshot_protected`).

The snapshot routes are classed `contribute` at the API guard (no project write lock, no `If-Match`): reading is open to any member, and creating or deleting require the editor role and the scribe's pen themselves.

## AI rights {#ia-proprietaire}

`PUT …/settings` (`backend/ontoforge/api/workshop.py::put_settings`) reserves `ai_enabled` and `ai_excluded_levels` for the project owner (`service.ai_rights`), without requiring the scribe's pen; another editor gets 403 `ai_owner_only`. `classification_levels` stays set by the scribe. With authentication off, `ai_rights` answers true (there is no owner to tell apart). Each change of `ai_enabled` is written to the activity log. `GET …/workshop` returns `settings_rights {ai}` so the screen greys out the switch without trying.

## ≠ marker {#marqueur}

`disagreements.markers` returns, for each open disagreement, one marker per concerned term and wall card (identifiers and labels, never a first name, a reason or an account). It is computed on read (projected view, `GET /board`, `GET …/workshop`) and announced by the `markers.changed {count, ids, truncated}` event (`disagreements.markers_event`: at most 50 `kind:id` identifiers, no label, SEC-L60-07; the screen reads the view again) at each creation, update, resolution or deletion of a disagreement (`_markers_changed` in the API).

## Participant requests {#demandes}

**Storage.** `workshop-requests.json`, like the whiteboard: a reader must be able to ask without touching the model or taking the project's write lock, so nothing goes in `project.json`. The routes are at the `contribute` level; the scribe's actions (`acknowledge`, `done`, `dismiss`, `give-floor`) require the editor role and the pen, and `pause-session` is a write (`If-Match`).

**Author.** Always set by the server (the account). `participant_id` is optional and points to `Session.participants`: it is what lets the scribe, and only the scribe, read the first name (`name` of `GET /requests`). It is bound in the session to the first account that uses it; claimed by another account, it is ignored (`requests._may_claim`, SEC-L60-04).

**Queue.** An active raised hand gets an arrival rank `seq` set by the server (`created_at` only has the second); `queue_of` sorts active raised hands by `seq` and `rank` is computed on read. Giving the floor sets the previous raised hand that held it to `done`.

**Break.** A break request stops nothing (D-L61-03): `POST /requests/{id}/pause-session` pauses the session and sets the request to `done`. Made during a pause, the request carries `resume: true` and the same gesture resumes the session. Requests are allowed during a pause; closed session, 409 `session_closed` (D-L61-04).

**What goes out, and what does not.** The projected view (`requests.projection`) only carries the counters, the queue (rank, status, floor, topic as a label), the current floor and the waiting tip: no account, no `participant_id`, no first name, no free text (D-L61-07). The text is in `queue_item` for the scribe only; `projection` removes it explicitly. The `request.created` and `request.updated` events have no text and no first name. The test `test_no_first_name_or_account_on_projection_events_or_for_others` (`backend/tests/test_l61_requests.py`) scans the projected view and the events for an account or a first name: keep it green when you add a field.

**Waiting tip.** After `CLARIFICATION_WAIT_S` (180 s) without an answer to a clarification, `tips.py` proposes `clarification_waiting` (highest priority, all phases) and the projected view exposes `requests.tip`, computed without going through Krakie's setting.

**Bounds** (`requests.LIMITS`, D-L61-02, `À CONFIRMER` by Jerem): one active per type, per account and per session; ten active per session; six creations per minute per account; 60 scribe actions per minute; one-line text of 120 characters; 300 requests kept per session (`_prune` removes the oldest finished ones first).

## .krk archive, exports, report {#krk-exports}

- `.krk`: two more files in the allow-list (`workshop/snapshots.json`, `workshop/requests.json`), validated by their models, bounds replayed (`snapshots.problems`, `requests.problems`). A reader receives the snapshots, their own requests in clear and other people's under a pseudonym (`requests.reader_bytes`); so does an editor who does not hold the pen (`api/krk.py`, `export_archive(requests_full=…)`, SEC-L60-03); an empty requests file is left out, an unreadable one gives 409 `krk_requests_unreadable`. `service.agenda_problems` also replays the current phase, the timers (64 at most), the participants and `ai_excluded_levels` (SEC-L60-06). A test fails if a new annex file is not inventoried: `backend/tests/test_l59_krk.py`.
- Report: the agenda follows the session's agenda, plus the sections "10. Snapshots" and "11. Participant requests" (never a first name or an account).
- Word and PDF export cache: its signature now follows both annex files (`backend/ontoforge/api/workshop_exports.py`); before L61 a new snapshot did not renew it.

## Decisions {#decisions}

D-L60-01 to D-L60-08 and D-L58-05 (optional lifecycle, flexible agenda, pause and closing, owner-only AI, ≠ marker, "passport or stamp" questions hidden, ghost entity, labels of the two pauses); D-L61-01 to D-L61-07 (requests in an annex file, bounds, a break request stops nothing, requests allowed during a pause, waiting tip, snapshots and archive without names, text never on the projection). The text is in `journal/decisions.md`.

## Pitfalls and limits {#pieges}

- Forgetting `check_writable` on a new write: the pause test only catches it if a route is covered.
- The `session.paused` event carries the timer; a screen that does not reread the session keeps a wrong countdown.
- Tips depend on the phase: a custom phase only receives three (`brain_break`, `naive_question`, `clarification_waiting`).
- The request bounds are provisional (D-L61-02); do not hard-code them in a screen, read `limits` from `GET /requests`.
- The tips' pace and the request limiter are in memory: a single instance (same constraint as the live stream, chapter 19).
- Never put a request's text in an event: the stream is read by the projected view.

## How to add… {#comment-ajouter}

- **A session write**: call `check_writable` with the session's status and the scribe role; add a test in `backend/tests/test_l60_workshop.py` (pause and closing).
- **An agenda template**: an entry in `AGENDA_TEMPLATES`, its label in `backend/ontoforge/workshop/messages.py` (`AGENDA_TEMPLATE_LABELS`), the i18n key on the screen side, a test.
- **A request type**: `KINDS` in `requests.py`, the model, the messages, the projected view (without text), the event, the snapshot, the archive and the report; then chapter 21.
- **A workshop annex file**: add it to the inventory of `backend/ontoforge/projects/krk.py`, to the session purge and to the export cache signature.
