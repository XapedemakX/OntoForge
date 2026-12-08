# 21. Workshop screens: session settings, agenda, lifecycle, participant requests {#atelier-ecrans-seance}

Front part of lots L60 and L61, to read after chapter 15 (front) and chapter 19 (screens of L57 and L58). The matching server is described in chapter 20. Code: `frontend/src/screens/workshop/`. Tests: `frontend/tests/workshop_logic.test.mjs` and `frontend/tests/workshop_requests.test.mjs`; acceptance scripts: `tools/recette/l57_atelier.mjs`, `tools/recette/l58_atelier.mjs`, `tools/recette/mobile_l58.mjs`.

## Role {#role}

Three sets of screens, all wired in `frontend/src/screens/workshop/Workshop.tsx`: the session's settings and state ("Session" button, pause and closing banners), the terms' lifecycle and the ≠ markers, and the participant requests ("Ask…" button on the participant side, badge and panel on the scribe side, strip on the projected view). No business rule is copied there: the screen displays what the server computes and translates its error codes.

## Files and responsibilities {#fichiers}

| File | Responsibility |
|---|---|
| `frontend/src/screens/workshop/Session.tsx` | `SessionButtons` (pause, resume, close, snapshot), `StatusBanner`, `frozenReason`, `SessionDrawer` (Agenda, Options, Snapshots tabs), `AgendaRead` (phone), `AgendaEditor` (tablet, computer), `Snapshots`, `SnapshotView` |
| `frontend/src/screens/workshop/Lifecycle.tsx` | `LifecyclePanel` (panel on a promoted term's card), `PhantomChip` ("ghost entity" sign) |
| `frontend/src/screens/workshop/Requests.tsx` | `AskButton` (participant), `RequestsBadge` and `RequestsDesk` (scribe), `useRequests`, `useDeskNotice`, `RequestsBand` (projected view) |
| `frontend/src/screens/workshop/requests.ts` | pure logic of the requests: types, `sortForDesk`, `summaryParts`, `topicOptions`, `stepOf` |
| `frontend/src/screens/workshop/requests.css` | styles of the panel, the scribe panel and the strip |
| `frontend/src/screens/workshop/logic.ts` | added pure logic: agenda (`defaultAgenda`, `activeOrder`, `phaseName`, `moveItem`, `agendaProblem`, `agendaBody`), lifecycle (`isPhantom`, `lifecycleProblem`, `lifecycleBody`), markers (`markerIds`), "passport or stamp" (`passportView`, `guideOutKey`), error codes (`ERROR_CODES`), events (`EVENT_TYPES`) |
| `frontend/src/screens/workshop/wapi.ts` | client: `wapi.setLifecycle`, `wapi.pause`, `wapi.close`, `wapi.snapshots`, `wapi.requests`…; types `Session`, `Projection`, `SnapshotMeta` |

## Session: banners, settings, snapshots {#seance}

`Workshop.tsx` loads the session, then places `SessionButtons` in the bar, `StatusBanner` under it and `SessionDrawer` when the drawer is open. The banner does not have the same text for the BA and for a participant. A participant during a pause sees the scribe's pause message if one was written.

`frozenReason` gives the reason a participant cannot write (pause or closing): the input fields of the wall, links and suggestions grey out with that sentence, instead of letting the send go through and then showing an error. The server remains the guard (409 `session_paused`, `session_closed`); the screen is only a courtesy.

Two pauses, two labels, two icons (D-L60-08): "Pause the session" and "Resume the session" for the session; "Pause timer" and "Start timer" for the phase clock. During a session pause, the timer buttons are hidden.

Closing goes through `CloseDialog` (confirmation with summary, optional snapshot label). The summary is not in the bar but in the dialog, so the bar stays readable on a tablet.

Snapshots (`Snapshots`, `SnapshotView`) are listed from `wapi.snapshots` and open read-only; the closing snapshot has no delete button.

## Agenda {#deroule}

On a phone (`phone` is true) `SessionDrawer` opens only the Agenda tab and shows `AgendaRead`: the list, the duration, the current phase and "Go to this phase" (scribe only). The editor (`AgendaEditor`) is too dense for a small screen: the screen says so (`ses.ag.phone`) and points to a tablet or a computer (D-L60-08).

The editor works on a local copy of the agenda and only sends it on "Save the agenda" (`PUT /sessions/{sid}` with `agenda`). Before sending, `agendaProblem` repeats the server's checks (missing built-in phase, more than three custom ones, no active phase, current phase turned off) to show a clear sentence without a round trip; `agendaBody` strips the display fields. New custom phases carry a temporary identifier (`tmp`) that the server replaces with `x-<8 hex>`.

Reordering: `moveItem` moves an element; dragging is handled by hand (`dragRef` in `AgendaEditor`) to work with a finger, a mouse and a stylus without a library: the `pointermove`, `pointerup` and `pointercancel` listeners are set on the window during the drag, so the gesture depends neither on pointer capture nor on rendering. The handle also answers the up and down arrows on a keyboard, and the screen announces the new position to screen readers.

The phase strip, "Phase n of N", the timers, the projected view and the participant view read `agenda` and `timer.order`: do not write a hard-coded list of phases any more. Use `activeOrder`, `phaseName` and `builtinOf`.

## Lifecycle and ≠ marker {#cycle-de-vie}

The option is set in the Options tab. When off, the screen hides everything (Timeline tab, Lifecycle panel, "ghost entity" sign in Krakie's list of signs, "passport or stamp" questions on a term's card): decisions are made from `session.lifecycle_enabled`, not from the presence of a field, because the server may keep an entered but hidden lifecycle. `passportView(g, lifecycle)` and `guideOutKey(phase, lifecycle)` carry this rule for the term card and for the expected output of the discovery phase.

`LifecyclePanel` edits the states (`lifecycleForEdit`, `lifecycleProblem`, `lifecycleBody`); it is only shown for a promoted, active term (`BaDesk.tsx`). `isPhantom` only makes sense when the option is on.

The ≠ marker comes from the server's `disagreement_markers`: `markerIds` draws two sets from it (terms, wall cards) that `Board.tsx`, `Participant.tsx` and `Projection.tsx` test to show the sign, with a legend. The screens listen to `markers.changed` (in `EVENT_TYPES`) and reread their view.

## Participant requests {#demandes}

**Participant.** `AskButton` is a floating button (bottom left; Krakie keeps the right, above the tab bar on a phone) that opens a panel: three choices (`REQUEST_KINDS`), a topic (`topicOptions`: current topic first, then terms, wall groups and sticky notes, rules, "Other topic") and a note of `REQUEST_TEXT_MAX` (120) characters. `stepOf` and `stepChanges` give the displayed progress (Sent, Acknowledged, Handled, "You have the floor", Set aside). During a session pause, the "A break" choice becomes "To resume" (request with `resume`); closed session, the button shows "Requests closed".

The screen derives `participant_id` from the first name the participant has already given on the wall or in their suggestions, if it matches a single participant of the session (ignoring case and accents); it adds no list of first names to pick from (less friction, `journal/L61/echanges.md`).

**Scribe.** `RequestsBadge` (number of active requests, `activeTotal`) opens `RequestsDesk`. `sortForDesk` orders: break or resume, current floor, clarifications, then raised hands by `rank` (never by `created_at`, which only has the second), finished ones last. `useDeskNotice` announces a new request without sound. "Pause the session" calls `POST /requests/{id}/pause-session`, classed as a write: the global `fetch` sets `If-Match`.

**Projected view.** `RequestsBand` only shows `summaryParts(counts)`, the current floor (its target's label) and, if `requests.tip` is present, "a clarification has been waiting for N min". No first name, no account, no text (D-L61-07). The `QueueItem` type in `requests.ts` still carries `text` because it also serves the scribe's list: the server does not send it on the projected view, and `RequestsBand` does not read it. Do not use it there.

## Texts and errors {#i18n}

The keys are in `frontend/src/i18n/fr.json` and `en.json` (prefixes `ses.` for the session, `rq.` for requests, `ws.err.<code>` for server codes); the i18n parity test fails if a key is missing in one language. Each server code added in L60 and L61 must be in `ERROR_CODES` (`logic.ts`) and in both files. Plurals use `_one` and `_other` keys (`rq.sum.<k>`).

## Pitfalls and limits {#pieges}

- Decide with `session.status`, not with a local state: a pause coming from another tab arrives through `session.paused` and the session must be reread, otherwise the countdown stays wrong.
- A reader participant can ask (`contribute` level): do not hide the "Ask…" button behind the write right.
- The request bounds come from `limits` (`GET /requests`); do not copy them into the screen (`REQUEST_TEXT_MAX` is the only local constant, for the counter).
- The agenda editor does not fit on a phone; do not try to squeeze it in, add a read control to `AgendaRead` if needed.
- The guide's screenshots (`docs/guide/img/`) are produced by the acceptance scripts: after a visible change, replay them and update `docs/guide/img/sizes.json`.

## How to add… {#comment-ajouter}

- **A tab in the session drawer**: add the key to `DrawerTab` and to `tabs` of `SessionDrawer` (hiding it on a phone if it is dense), the `ses.tab.<name>` key, a screenshot.
- **A request type**: add it to `RequestKind` and `REQUEST_KINDS` in `requests.ts`, the icon in `KIND_ICON`, the `rq.*` keys in fr and en, the weight in `sortForDesk`, a test in `frontend/tests/workshop_requests.test.mjs`.
- **An error code**: `ERROR_CODES` in `logic.ts`, then `ws.err.<code>` in fr and en.
