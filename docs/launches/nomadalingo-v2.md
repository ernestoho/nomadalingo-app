# Launch Checklist — `NómadaLingo 2.0 (meetups)`

> Source of truth for the 2.0 release. Update after every phase and every gate
> change. Read `docs/app-launch-playbook.md` before acting on any phase.

| Field | Value |
| --- | --- |
| App name | NómadaLingo |
| Slug / repo | `nomadalingoapp` / `nomadalingo-main` |
| Bundle ID (iOS) | `com.ernestoho.nomadalingo` |
| Package name (Android) | `com.ernestoho.nomadalingo` |
| Platforms | iOS / Android / Web (+ staff dashboard on web) |
| Store locales | en-US, es-ES |
| Business model | free; reservations free in-app at launch (no ticketing) |
| Owner | ernestoho |
| Started | 2026-11-18 |
| Target release | 2.0.0 |
| Current phase | 1 |

---

## Incident record — live auth outage, 2026-11-18

| Field | Value |
| --- | --- |
| Reported | 2026-11-18 — "the auth is giving an error" |
| Symptom | Sign-in, RSVP, messaging all fail on the live iOS build and the live web app |
| Diagnosis | Supabase project `ccbxqpsxfgqqrwpkofba` (nomadalingo, us-east-1) is `INACTIVE`. `ccbxqpsxfgqqrwpkofba.supabase.co` returns NXDOMAIN; `/auth/v1/health` and `/rest/v1/` both `http=000`. Live web root still `200`. |
| Cause | Free-plan inactivity pause. Not a code regression: nothing from the repo is deployed beyond commit `722ce01`, and the 1.0 build is unchanged. |
| Blast radius | Every authenticated flow for every live user. Public welcome screen still renders. |
| Restore attempt | `restore_project` → `ForbiddenException`: "ernestoho (2 project limit) … delete, pause or upgrade one or more of these projects." |
| Resolution | 2026-11-18, owner restored the project from the Supabase dashboard. No free-plan slot change was made by the agent. |
| Verification after restore | `get_project` → `ACTIVE_HEALTHY`. DNS resolves (`104.18.38.10`, `172.64.149.246`). `GET /auth/v1/health` → `200` (`GoTrue v2.198.0`). `GET /auth/v1/settings` → `email: true`, `apple: true`. `POST /auth/v1/otp` with a malformed address → `400 validation_failed` (endpoint serving, not 5xx). `GET /rest/v1/events` with the anon key → `200`. |
| Data survived | `profiles` 8 · `events` 3 (3 published) · `event_rsvps` 1 · `conversations` 2 · `messages` 7 · `chat_requests` 2 · `blocks` 0 · `reports` 0. `auth.users` 8, last sign-in `2026-10-28`. Nothing lost. |
| Recurrence risk | Free-plan inactivity pause caused this. It will happen again without either a Pro plan or scheduled activity. Recorded as a standing risk, not a one-off. |
| Status | RESOLVED — auth, RSVP and messaging are serving again |

---

## Product brief

**One-line pitch:** NómadaLingo is the Punta Cana community calendar — find the
language exchange, cowork session or sunset networking event worth your
evening, reserve a seat, show up, and stay in touch with the people you met.

**Target audience:** English- and Spanish-speaking remote workers, new arrivals
and long-stay residents in Punta Cana (Bávaro, Cap Cana, Punta Cana Village,
Uvero Alto), plus the staff and volunteer hosts who run the community's events.

**Core loop** (first 60 seconds): open to *This week in Punta Cana* → preview a
public event page without signing in → sign in to reserve a seat (or join the
waitlist) → get a confirmation with venue notes and directions → check in with
the host on arrival → after the event, opt in and send a message request to
someone you met.

**Screen inventory (member app, 4 tabs):**

| Screen | Purpose | Data source |
| --- | --- | --- |
| Explore (tab) | "This week in Punta Cana"; filter by date, area, format, language, level | `events` + series + venue |
| Event detail / public page | Bilingual listing, venue + map pin, cost in DOP, what to expect alone; shareable slug, viewable pre-auth | `events`, `venues`, `event_series` |
| RSVP sheet | Reserve, join waitlist, cancel; shows position and state | `join_event`, `leave_waitlist`, `cancel_event_rsvp` |
| My Events (tab) | Upcoming / waitlisted / past; calendar + directions; venue notes | `event_rsvps`, `event_attendance` |
| Messages (tab) | Message requests + conversations; recipient opens the conversation | `chat_requests`, `conversations`, `messages` |
| Event attendees (post-event) | Opt-in discoverability, "people you met", send request | `event_attendance`, `event_optins` |
| Profile (tab) | Languages spoken / practising, level, comfort level, area, notification prefs | `profiles`, `profile_languages` |
| Onboarding | Language pair, level, comfort level, home area | `profiles` |
| Settings | Language switch (ES/EN), privacy, support, terms, delete account | existing 1.0 screens |

**Screen inventory (staff dashboard, web):** Overview (default: upcoming events,
seats filled, waitlists, unresolved reports) · Events & venues (draft / preview /
publish / duplicate / reschedule / cancel, series + single-date edit) ·
Attendees (roster, check-in, walk-ins) · Communications (audience update,
ES/EN preview, delivery status, automated confirmations/reminders/promotions) ·
Members & moderation (search, status, reports, warnings/suspensions) ·
Roles & reporting.

**Auth model:** email one-time code + Sign in with Apple (existing 1.0 flow).
Public event pages readable without a session; everything else authenticated.
Staff dashboard requires a staff role, not just `is_admin`.

**Backend:** Supabase (Postgres + RLS + Edge Functions), project
`ccbxqpsxfgqqrwpkofba`. Schema evolves by migration from the 1.0 baseline; no
destructive rewrite.

**Monetization:** none at launch. Reservations are free; venue minimums are
informational copy only, labelled in DOP.

**Safety / UGC surface:** report (profiles, messages, events), block, server-side
content filter (`has_blocked_terms`), message-request consent, moderator queue
with evidence, warnings and suspensions, EULA + privacy policy.

**Languages:** interface ES (Dominican Spanish) and EN, independent of event
session languages. All times rendered in `America/Santo_Domingo`; money in DOP.

**Brand direction:** keep the 1.0 warm cream palette (`#FDF8F1`) and existing
type scale; extend tokens for event cards, status pills (confirmed / waitlisted /
checked-in) and the dashboard.

---

## Launch scope and the open policy decision

In scope: one Punta Cana community, staff-approved hosts, Spanish and English,
free in-app reservations, one calendar, public shareable event pages, waitlists,
host check-in, post-event introductions, and the staff dashboard.

**Open decision (owner):** do public events and private club events coexist at
launch? If invite-only or premium club gatherings ship in 2.0, the event model
must carry visibility (`public` / `unlisted` / `invite_only`) and eligibility
(approved-member flag) from the first migration — retrofitting visibility later
means reworking every RLS policy and every listing query.

Recommended: launch public-only, but model `visibility` now with a single
`public` value, so the later private tier is a policy change rather than a
schema rewrite.

---

## Phase 1 inventory — reuse / extend / new

Verified against the 1.0 migrations on `main` (live DB cannot be queried while
paused; row counts and applied-migration state are re-verified at restore).

| Launch feature | Status | Basis |
| --- | --- | --- |
| Bilingual event copy, venue, area, capacity, publish flag | **reuse** | `events` (`title_es/en`, `description_es/en`, `location_name`, `area`, `capacity`, `published`) |
| RSVP with server-enforced capacity | **reuse** | `join_event()` — `select … for update`, `event_full`, `event_not_found`, `event_finished` |
| Cancel RSVP | **reuse** | `cancel_event_rsvp()` + `sync_rsvp_count` |
| Attendee visibility with languages | **reuse** | `event_attendees()`, `profiles`, `can_view_profile` |
| Message requests, recipient-controlled | **reuse** | `chat_requests` + `create/accept/decline/cancel_chat_request` |
| Block / report / content filter / admin | **reuse** | `blocks`, `reports`, `has_blocked_terms`, `is_admin` |
| Email OTP + Apple sign-in, onboarding, delete account | **reuse** | 1.0 auth + settings screens |
| Event discovery filters (date, area, format, language, level) | **extend** | `events` needs `format`, `level`, `language_pair`; list screen needs filter state + URL params |
| Structured venue + map pin + venue notes | **extend** | split `location_name` into a `venues` table (name, area, address, lat/lng, parking/accessibility/gated notes) |
| Cost / venue minimum in DOP | **extend** | `events.cost_dop`, `cost_note_es/en` |
| Shareable public event page (pre-auth) | **extend** | `app/event/[id].tsx` + `public_slug`; RLS policy for anon read of published rows |
| My Events (upcoming / waitlisted / past) | **extend** | `app/(tabs)/events.tsx` split into Explore + My Events |
| Host check-in | **extend** | `check_in_event()` exists for self check-in; needs staff check-in of others + `attendance` states |
| Waitlist + first-come promotion | **new** | `event_waitlist`, `join_waitlist`, `leave_waitlist`, promotion on cancel/capacity increase |
| Recurring series, single-date edits | **new** | `event_series`, `series_occurrence`; occurrence owns capacity/attendance/cancel |
| Automated confirmations, reminders, waitlist promotions | **new** | Edge Function + `notification_outbox`; delivery status |
| Post-event opt-in discoverability | **new** | `event_optins` + attendee-scoped visibility |
| Staff roles beyond `is_admin` | **new** | `staff_roles` (owner / organizer / host / moderator) + `has_staff_role()` |
| Audit log of privileged actions | **new** | `audit_log` written by privileged RPCs |
| Staff dashboard (all areas) | **new** | Expo Router web routes under `/admin`, desktop + mobile check-in |
| Pilot reporting (check-ins, conversion, repeat, introductions) | **new** | SQL views over attendance + opt-ins |
| Gamification (XP, streaks, leagues, duels, lessons) | **out of scope** | Archived on branch `archive/gamified-v2` (`c9bd21b`); never applied to production |

**Data preservation:** no table is dropped or renamed in place. 1.0 rows keep
their identity; new columns are additive with defaults, new tables are additive,
and `events.location_name` is backfilled into `venues` before any read path
switches. Accounts, RSVPs, conversations and reports survive untouched.

---

## Schema deltas (2.0)

| Object | Change | Why |
| --- | --- | --- |
| `venues` | new table: name, area, address, lat, lng, parking/accessibility/gated notes (ES/EN) | map pin, practical arrival notes |
| `events` | add `venue_id`, `series_id`, `format`, `level`, `languages` (array), `cost_dop`, `cost_note_es/en`, `public_slug`, `visibility` (`public` at launch), `cancelled_at`, `cancel_reason_es/en` | listing fields, share links, series |
| `event_series` | new: title ES/EN, format, default capacity, cadence, host | recurring programme |
| `event_waitlist` | new: `(event_id, user_id, created_at)`, unique per user | first-come-first-served queue |
| `join_waitlist` / `leave_waitlist` | new RPCs; promotion inside `cancel_event_rsvp` and capacity increase | queue integrity under concurrency |
| `event_attendance` | new: `(event_id, user_id)`, `checked_in_at`, `checked_in_by`, `method` (`host` / `self` / `walk_in`) | check-in + pilot metrics |
| `event_optins` | new: `(event_id, user_id, discoverable)` | post-event introductions |
| `staff_roles` | new: `(user_id, role, granted_by)` | owner / organizer / host / moderator |
| `audit_log` | new: actor, action, target, before/after, at | privileged-action trail |
| `notification_outbox` | new: `kind`, `event_id`, `user_id`, `locale`, `payload` jsonb, `state`, `attempts`, `last_error`, `sent_at` | confirmations, reminders, promotions, delivery status |
| `notification_outbox.broadcast_id` | added 2026-11-24, nullable + partial index | one fan-out is one line in the dashboard, not one line per member |
| `announce_to_event()` / `staff_outbox()` | added 2026-11-24 | staff-written announcement to one occurrence; role-scoped read of the queue without widening `notification_outbox` RLS |
| `notification_outbox.locked_until` / `locked_by` | added 2026-11-24, partial due index | 5-minute lease so a crashed worker delays a message instead of losing or double-sending it |
| `notification_max_attempts()`, `notification_dispatch` type, `preview/claim/finish_notification()` | added 2026-11-24, `service_role` only | the queue contract: claim with `SKIP LOCKED`, record outcome, retry with backoff, park at the ceiling |
| `enqueue_due_reminders()`, partial unique index on `(event_id, user_id) where kind = 'event_reminder'` | added 2026-11-24, `service_role` only | the 24-hour reminder, written once per seated member, idempotent under a ten-minute job |
| `event_rsvps.hold_expires_at` | added 2026-11-24, nullable | a seat a promotion gave you that you have not confirmed; non-null counts toward capacity and earns no reminder |
| `waitlist_hold_window()`, `waitlist_hold_deadline()`, `confirm_event_seat()`, `expire_waitlist_holds()` | added 2026-11-24; `confirm` for members, the rest `service_role` only | the hold contract: twelve hours, clamped to stop two hours before the start, answered by the member, released by the sweep |
| `notification_dispatch.hold_expires_at` | added 2026-11-24 | the promotion email states the deadline it came with |
| `profiles` | add `comfort_level`, `home_area`, `suspended_until`, `suspension_reason`; spoken/practised languages stay in the existing `spoken_languages` / `learning_languages` | table placement, matching, suspension |
| `reports` | add `event_id`, `evidence` jsonb (existing `status` / `admin_notes` / `reviewed_by` carry the outcome) | moderation with evidence |

Constraints that must be enforced in the database, not the client: capacity
(`join_event` under row lock), one RSVP *or* one waitlist entry per member per
event, promotion is FIFO and idempotent, check-in only for that event's roster,
and every privileged write requires the matching staff role.

---

## Permission model (RLS)

| Surface | Rule |
| --- | --- |
| Public event page | anon + authenticated may read `published` events with `visibility = 'public'`; no attendee identities |
| Event roster | assigned host, organizer of that series, owner, moderator (moderation scope only) |
| RSVP / waitlist writes | authenticated member, own rows only, through RPCs (never direct table writes) |
| Attendance writes | host/organizer/owner for that event; self check-in allowed with the event's code |
| Post-event opt-in | member only; visibility limited to attendees of that event who also opted in |
| Message requests | recipient decides; blocking ends the channel both directions |
| Staff actions | role-scoped, each write logged to `audit_log` |
| Staff read of the notification queue | `staff_outbox()` only: `is_staff()` gate, then `can_manage_event()` on every row — a moderator sees none, because reports are their surface. `notification_outbox` keeps its per-recipient policy |
| Announcement audience | fixed by `announce_to_event()` to that occurrence's reservations ∪ waitlist, in each recipient's own locale; the caller cannot choose recipients |
| Member search / suspensions | moderator, owner only |

---

## Notification strategy

Automated, bilingual, localized per member's interface language, times in
`America/Santo_Domingo`:

1. RSVP confirmation (with venue notes, directions, calendar link) — built.
2. Reminder within 24 h of the meetup (`enqueue_due_reminders`, added
   2026-11-24) — built. The 2 h same-day variant is not built.
3. Waitlist promotion with a **12-hour hold** (`20261124000300_waitlist_hold.sql`)
   — built. The seat is the member's, counts against capacity, and needs an
   answer: after twelve hours (never later than two hours before the start) a
   sweep frees it, says so, and hands it to the next person. A promotion inside
   two hours of the start carries no hold, because there is no second round to
   promote into.
4. Venue change / reschedule / cancellation to the affected audience only — built.
5. Post-event opt-in prompt and introduction notifications — **not built**;
   `introduction` has no enqueuer and no copy.
6. Staff announcement to one occurrence (`announce_to_event`, added 2026-11-24).

Every send is written to `notification_outbox` so the dashboard can show delivery
state, and so a failed send is visible rather than silent.

Two properties hold for every one of these, and they are enforced in SQL:

- **The recipient's language, not the sender's.** A fan-out writes one row per
  recipient with that member's own `profiles.locale`. A bilingual member can
  never open a message written for the other language.
- **The audience is not chosen by the caller.** An announcement goes to that
  event's reservations *and* its waitlist — the same list `event_updated` and
  `event_cancelled` use. Nothing else can be targeted, and an empty audience
  writes nothing and returns `0` rather than failing.

Multi-recipient messages share a `broadcast_id`, so the dashboard shows one line
per message instead of one line per member, while each row still carries the
individual's name.

**The worker exists and the queue is deployed; nothing is scheduled yet.** Rows
are written `pending`, and the communications screen shows that real state
instead of implying delivery — the one pending row is a confirmation for a
meetup that ended on 21 Nov.

What was built on 2026-11-24 (commit below), and proven locally:

- `claim_notifications()` takes a batch with `FOR UPDATE SKIP LOCKED`, bumps the
  attempt counter and sets a 5-minute lease; `finish_notification()` records
  `sent`, returns `failed` to the queue with 5·attempts backoff, parks it
  `failed` at the ceiling (`notification_max_attempts()` = 5), and marks
  permanently undeliverable rows `skipped` with the reason kept;
  `preview_notifications()` shows exactly what would go out without taking a
  lease. All three are `service_role`-only.
- `scripts/send-notifications.mjs` claims, renders and records; it never chooses
  a recipient and never retries on its own. Preview is the default mode.
- `lib/notifications.ts` holds the bilingual copy for the eight kinds the
  product now enqueues; `introduction`, the one declared kind nothing enqueues,
  is skipped as `unknown_kind` rather than invented. A promotion email states
  the deadline it came with, and `waitlist_expired` says the seat went to the
  next person and that rejoining is still open — it does not read as a
  reprimand.
- `enqueue_due_reminders()` writes the 24-hour reminder for every seated member
  of an event starting within a day, in that member's locale, and is idempotent
  by a partial unique index on `(event_id, user_id) where kind =
  'event_reminder'` — a job running every ten minutes cannot send it twice. The
  audience is seats only: someone on the waitlist is not coming, so telling them
  the meetup is coming up would misstate their place.
- The hold window is closed by the sweep the worker runs, not by a clock nobody
  watches: `expire_waitlist_holds()` frees what ran out, emails the member, and
  refills the seat from the queue — under the same event-row lock the member
  paths use, so it cannot deadlock with someone cancelling at the same instant.
  A run releases, then drains, so a promotion created by one sweep is in the
  same batch.
- `.github/workflows/notify.yml` runs `notify:send` every ten minutes, with a
  guard that skips and names the missing secret instead of failing every ten
  minutes before the keys exist. The worker has no runtime dependencies, so the
  job installs nothing.
- Copy that can no longer be true is skipped, not sent: no address (`no_email`),
  meetup deleted (`no_event`), cancelled after queueing (`event_cancelled`), or
  already over (`event_past`). The last one was added after the first production
  probe showed the only queued row was a confirmation for a meetup that ended on
  21 Nov — it now skips instead of emailing "your seat is booked" three days
  late.

Proof, all local: the harness asserts grant refusals, that a preview takes no
lease, that a second worker gets zero rows, backoff, skip, and park-at-max, and
that reminders go to seated members only, once, in each recipient's locale, with
a cancelled/unpublished/distant event producing none and a held seat earning no
reminder; it also walks the hold end to end — promotion five days out creates a
twelve-hour hold and announces it as not definitive, the held seat counts
against capacity, another member cannot confirm it, confirming clears it and a
second confirm is refused, an expired hold loses the seat without requeueing
and hands it to the next person with a fresh hold, a promotion an hour before
the start carries no hold and is announced as definitive, and a second sweep
has nothing left to do; two real parallel worker sessions race one row and
exactly one wins; 20 real rows from `preview_notifications()` render through
`renderNotification` (18 deliverable, 1 correctly skipped for a missing address
and 1 skipped as `seat_settled` because the member had already answered the
hold); a fake-PostgREST smoke test runs the
CLI end to end, including the reminder enqueue in `--once` and its absence in
preview; and a copy check covers every produced kind in both languages plus the
guard cases.

Applied to `ccbxqpsxfgqqrwpkofba` on 2026-11-24 (approved, one transaction) and
probed read-only: the two nullable columns, the partial due index, the composite
type and all five functions exist, the three dispatch functions are granted to
`service_role` only, and `preview_notifications(5)` returned the one pending row
without taking a lease or counting an attempt (state `pending`, `attempts` 0,
`locked_until` null before and after).

Still outstanding before members receive anything — see Blockers: the reminder
migration needs approval to apply, three repository secrets need to exist, and
the scheduled workflow has to be pushed and enabled.

---

## Dashboard IA

| Area | Launch capability |
| --- | --- |
| Overview | default: upcoming events, seats filled vs capacity, waitlist depth, unresolved reports |
| Events & venues | draft, preview, publish, duplicate, reschedule, cancel; bilingual copy, languages, levels, capacity, host, venue notes; create series, edit a single occurrence |
| Attendees | confirmed + waitlisted, check-in, walk-ins, per-event attendance; roster limited to assigned hosts and authorized staff |
| Communications | audience update with ES/EN preview, delivery status, automated confirmations/reminders/promotions |
| Members & moderation | search, account status, reports with evidence, warnings, suspensions |
| Roles & reporting | owner manages roles/settings; organizer scoped to assigned events; host gets check-in; moderator gets reports; privileged actions logged; RSVPs, check-ins, repeat attendance by series |

Desktop-first layout, mobile-first check-in: the check-in roster is a single
column of large targets usable one-handed at a venue door.

**Built — `051159f`, `54a6356` (2026-11-24).** All six areas exist under
`app/staff/`, on the same Expo Router app, typed Supabase client and auth as the
member side — no second backend, no second login.

| Area | What it does now | Deliberate limit |
| --- | --- | --- |
| Overview | upcoming occurrences, seats filled vs capacity as a bar, waitlist depth, unresolved reports, the pilot metrics | metrics come from `pilot_metrics()`; the screen does no arithmetic of its own |
| Events & venues | draft, publish, reschedule, cancel, capacity, create an occurrence under its series | creating a date is an inline form under the series, not a modal |
| Attendees | confirmed + waitlist per event, check-in, walk-ins | roster only for a host of that event or an authorized staff member; a **held** seat shows as confirmed there. Holds end at least two hours before the start, so this cannot affect check-in — but if the worker stops, a host planning seating would over-count |
| Communications | announce to one occurrence (ES + EN), sent list with kind and delivery state | recipient choice is impossible by construction |
| Members & moderation | search, suspend, reports with evidence, resolve | moderator's surface is reports, not the roster |
| Roles & reporting | per-member roles, per-segment pilot report | rows are per segment and never summed — a bilingual member would be counted twice |

Nothing in `lib/data/staff.ts` filters by role: `is_staff()`,
`can_manage_event()`, `can_moderate()` and RLS decide, and the screens render
what came back. A client-side filter is a filter the client can remove.

`eventWallClock` / `wallClockToIso` convert between the wall clock a host says
("Saturday 09:30 in El Cortecito") and an instant, both directions through
`America/Santo_Domingo`, so a staff laptop set to another zone cannot move a
meetup.

Layout audited at 1280 and 390 on all six routes: `documentElement.scrollWidth`
equals the viewport everywhere; the only horizontal scroll is the intentional
pill nav, and the only clipped text is `numberOfLines` ellipsis.

---

## Required test cases (must pass before Gate 7)

1. **Final-seat race** — two members RSVP for the last seat concurrently: exactly
   one is confirmed, the other lands on the waitlist, `rsvp_count` never exceeds
   capacity.
2. **Waitlist promotion** — a confirmed member cancels: the first waitlisted
   member is promoted atomically, the promoted member is notified, and a
   concurrent second cancellation cannot double-promote. The promoted seat is
   *held*: it occupies capacity, only the holder can confirm it, a hold that
   runs out is released by the sweep with its own notice, the member is not
   re-queued, and a promotion inside two hours of the start is given outright
   instead of held.
3. **Single-date edit in a series** — rescheduling one occurrence changes only
   that occurrence's time/venue; sibling dates, capacity and attendance are
   untouched.
4. **Block after a message request** — after a request exists, blocking closes
   the channel both directions, hides the profile, and prevents new requests.

**Status: all four pass against a replay of the real schema; cases 1, 2 and 3
also pass in the hosted project, driven through the real UI.**

```text
$ bash scripts/db-local.sh
==> 20261023000000_init.sql … 20261119000400_staff_comms.sql
==> verify
verify-meetups: all assertions passed
==> race: two members, one seat
==> race passed (ana=waitlisted, bruno=confirmed)
==> race: two workers, one notification
==> dispatch race passed (worker-1=1, worker-2=0)
==> all local checks passed
```

Case 1 runs in two real parallel `psql` sessions, so it exercises the event row
lock rather than a simulated race. The harness also asserts roster permissions
(host yes, member no, moderator no), suspension enforcement including that a
suspended member cannot lift their own suspension, direct RLS reads of the
roster tables, guest reading of published public events, event reports, and the
staff communications contract: a member is refused (`not_staff`), an unassigned
host is refused (`not_event_staff`), a moderator sees zero outbox rows, a
three-recipient broadcast becomes three rows with one `broadcast_id` and locales
`en,es,es`, and an empty announcement or unknown event is refused.

### Hosted-project evidence (2026-11-19)

Temporary fixtures on `Cowork and coffee` (`a553a39f-6695-4b47-893b-509b70955f8c`),
capacity lowered to 1 for the test and restored to 12 afterwards:

| Step | Observation |
| --- | --- |
| Member A claims the last seat | `confirmed`; `rsvp_count` 1 = capacity 1 |
| Member B presses "Unirme a la lista de espera" | waitlisted; `waitlist_position` = 1 |
| A cancels through `cancel_event_rsvp` | B promoted: `confirmed: QA Member`, `event_waitlist` rows 0, one `notification_outbox` row `kind = waitlist_promoted` |

Case 3 (single-date edit in a series) now also passes in the hosted project,
through the dashboard — see below. Case 4 (block after a message request) still
passes only against the local replay: blocking exists in the member app, but the
production proof for the request-then-block sequence has not been re-run since
the dashboard landed.

### Dashboard evidence (2026-11-24)

Case 3, through the dashboard's own UI, on a draft occurrence of a series:

| Step | Observation |
| --- | --- |
| Create a new date under `Intercambio español–inglés` | draft occurrence created; series unchanged |
| Reschedule that one occurrence | only its `starts_at`/`ends_at` moved; sibling dates, capacity and attendance untouched |
| Check the trail | exactly one `event.rescheduled` audit row |
| Re-create the same date for the series | refused (`occurrence_exists`) — the series cannot hold two meetups on one date |

Communications, through the UI, against a member who held a real seat:

| Step | Observation |
| --- | --- |
| Temporary owner claims a seat on `Intercambio` 26 Nov | `confirmed`; `rsvp_count` 0 → 1; one `rsvp_confirmed` outbox row |
| Fill ES + EN subject and message, press "Enviar anuncio" | "En cola para 1 persona. Aparece abajo." |
| Read the sent list | new row: "Nos vemos en la terraza · Anuncio · Por enviar · 1 persona" |

Permission probe on the same functions in production (each expected error as its
own call, since the RPC call aborts on refusal): member → `42501 not_staff` on
`staff_outbox()`, then `42501 not_event_staff` on `announce_to_event()`;
`announcement_empty` and `event_not_found` refused; owner reading the queue sees
the row; an event with no reservations returns `sent = 0` and writes nothing.
Counts were identical before and after the probe.

Both QA accounts used for the signed-in walkthroughs were deleted afterwards,
along with every row they produced — profile, staff role, RSVP, two outbox rows
and the `event.announced` audit row. Verified after deletion: 8 auth users, 8
profiles, 2 staff roles, 6 events (all published), 3 series, 4 venues, 1 RSVP, 0
audit rows, 1 outbox row (the 2026-11-19 `rsvp_confirmed`), 0 reports,
`rsvp_count` drift 0, 0 orphan profiles. `rsvp_count` needed no manual fix: the
`sync_rsvp_count` trigger owns it on delete.

---

## Pilot success metrics

Primary: unique weekly check-ins. Paired: first-RSVP-to-check-in conversion,
30-day repeat attendance, accepted post-event introductions. All four broken
down by event format and by session language. Instrumented from
`event_attendance` + `event_optins` + `chat_requests`, surfaced as dashboard
reporting, so the team can decide which sessions to repeat.

---

## Build sequence

| Phase | Deliverable | Ready when |
| --- | --- | --- |
| 1. Verify what exists | restore DB, verify data, walk the signed-in app, inventory code and backend | every launch feature marked reuse / extend / new, with a data-preservation plan (this document) |
| 2. Staff-led pilot | bilingual discovery, share links, RSVP + waitlists, reminders, host check-in, post-event requests, core admin controls | a member goes link → check-in → follow-up; staff run an event, handle a venue change, resolve a report |
| 3. Expand on results | series follows, more language tables, host-assisted matching, QR check-in, ticketing, partner organizers — only as demand warrants | the team can name which formats earn repeat attendance and which manual tasks cap capacity |

These three product phases run inside the 12 lifecycle phases below: product
phase 1 maps to lifecycle phase 1, product phase 2 spans phases 2–3, product
phase 3 is post-2.0 and opens a new milestone.

---

## Phase progress

| # | Phase | Status | Evidence / notes | Date |
| --- | --- | --- | --- | --- |
| 1 | Project initialization | PASS | Reuse/extend/new matrix above; gamified work archived on `archive/gamified-v2` (`c9bd21b`); `main` clean at `722ce01`. Backend restored and verified (see incident record): `ACTIVE_HEALTHY`, auth `200`, data intact. | 2026-11-18 |
| 2 | Development & implementation | IN_PROGRESS | Schema + local contract harness committed at `fef3a79`; member app at `7331f4a`; content, confirmations and the comfort-level field at `45e5338`, `83419e4`, `66c9ee8`; dashboard at `051159f`; staff communications at `54a6356`; notification delivery worker (`lib/notifications.ts`, `scripts/send-notifications.mjs`, dispatch migration) at the commit named below. **All seven 2.0 migrations are now applied** to `ccbxqpsxfgqqrwpkofba`: the dispatch one on 2026-11-24, and on 2026-11-28 with approval `20261124000300_waitlist_hold.sql` (adds `event_rsvps.hold_expires_at`, `event_rsvps_hold_idx`, `claim_event_seat`, `confirm_event_seat`, `promote_waitlist`, `waitlist_hold_window`, `waitlist_hold_deadline`, `expire_waitlist_holds` — PostgREST probe went `400 column does not exist` → `200`) and `20261124000200_event_reminders.sql` (`success: true`). Remaining before this phase closes: the three delivery secrets, a running worker (`notify.yml` still not pushed), and check-in capture proven against a live event. **Sponsor-release scope (2026-11-30):** venue categories, sponsor offers with bilingual terms, single-use perk codes and profile photos exist as two migrations (`20261130000000_venues_sponsors.sql`, `20261130000100_profile_photos.sql`) plus local contract tests, on branch `feat/venues-sponsors-photos`. Verified against the local harness only — **not applied to production** (approval required). Member and dashboard screens are in progress. **Both migrations applied to production 2026-11-30 with approval**, after the rollback was written and exercised (`bash scripts/db-local.sh --rollback` restores the 1.0 shape, including `venues_public_read` at `using (true)`). Post-apply snapshot unchanged: 17 profiles, 11 events, 38 RSVPs, 2 waitlist, 4 conversations, 16 messages, 4 venues; `avatars` private with a 512 KB cap; `venue_claims` empty. Member surfaces built and verified on the web preview at `430×932`: venue directory (`app/venues/index.tsx`), venue detail with directions and the meetups at that venue (`app/venues/[id].tsx`), a venue entry card on Explore, and photo add / replace / remove in edit-profile. Remaining on this phase: the dashboard's venue, sponsor and redeem surfaces; a sponsored venue to exercise the offer UI (needs the owner's real partner and terms); and the owner's confirmation of each venue's category. **2026-12-01:** the five venues are seeded in production (Corales Coworking, Bávaro Cowork, Terraza Cap Cana, PYHEX \| Work, Spotcast Café) with bilingual offers and terms; Bávaro Cowork and Terraza Cap Cana are live partners, the other three hidden. The offer UI renders and was captured. `/staff/venues` adds publish/partner toggles, a create/edit form, delete, and the redeem box with the member code list; the meetup screen adds venue linking and delete. Claim → redeem → second redeem refused was exercised end to end against production as a real member and the owner, then the test claim was deleted. **Still open on this phase:** OTA publishing from the dashboard (expo-updates is not installed in 1.0, so no shipped binary can take an update — this needs a new build plus an authorised backend call). **Categories finalised 2026-12-01** on the owner's word: Coworking El Cortecito → cowork, Marina Cap Cana → network ("social club networking"), Café Terraza and Playa Bávaro stay social. The dashboard was then verified in a signed-in browser as the owner at desktop and phone widths: metrics, the redeem box, the directory with publish/partner toggles, the create/edit form, and the meetup's venue-link panel (hidden venues greyed out with the reason) and delete panel (blocked while reservations exist). Captures in `preview/07`–`09`. **Design parity with the club prototype (2026-12-01):** every member surface was rebuilt against the reference at `https://nomadalingo-social-club.invented-parenthesis.workers.dev/` (source `nomadalingo-source/nomadalingo/App.js`, `s=StyleSheet.create` at 353–371 is the token/geometry spec). Reference captures: 23 PNGs + `manifest.json` in `preview/reference/` (desktop 1280×900 @2× = 2560×1800; mobile 430×932 @2× = 860×1864). Shared chrome in `components/ClubChrome.tsx` (1140 frame inside a 16 gutter, header padding 12, radius 11–17, lime only for the primary action, Bricolage display + Plus Jakarta body). Restyled and captured: Inicio, Encuentros, Calendario, Intercambio, Mis reservas, Perfil, Descubrir, Avisos/Mensajes, Ajustes, Editar perfil, Lugares, venue detail, event detail, chat, person detail, plus the signed-out entry and account screens. Measured at 1280×900 against the reference: frame x=70 w=1140; hero title 67 px / letter-spacing −2 / y=158; event photo x=70 y=136 w=1140 h=310 (reference y=133); `Sobre el encuentro` 20 px weight 850 at x=86 y=592 — identical. Mobile 430×932 checked for Inicio, Lugares, venue detail, Encuentros, Mis reservas, Perfil, Calendario, chat and Ajustes. Deliberate gaps, each with a reason: (1) the Comunidad tile is omitted because there is no community feature in the backend — the visible consequence is `Próximo encuentro` sitting about 59 px higher on Inicio than in the 9-tile reference; (2) the search field on Encuentros is kept: it is the reference's own `s.input` pattern and is present in `m-04-encuentros`; (3) Avisos routes to the real Mensajes inbox because the app has no notifications table (the reference's Avisos screen is an empty placeholder); (4) the reference's person strip under Intercambio is omitted — no backend query backs it. Next step, on the owner's instruction: they test the changes on the web preview before any build is started. **Paid scope added 2026-12-02:** four additive payment/Club Pass migrations, four Edge Functions, the commerce client and `/staff/commerce` are built and pass the local contract harness, six races and the exercised rollback. The four migrations are now applied to production (verified object-by-object; commerce still disabled, no plan seeded, no function deployed); the provider integration is not tested; see “Scope added by paid tickets and Club Pass”. | 2026-12-01 |
| 3 | UI/UX QA | IN_PROGRESS | Member web walkthrough at 430×932 and 360×780, ES and EN, against production data; dashboard walkthrough at 1280×1000 and 390×844 on all six routes (see Gate 2). **Device evidence added 2026-11-28:** three capture runs on an EAS simulator build (iPhone 17 Pro Max, iOS 26.2, 6.9", 1320×2868) driving the real app against production data — safe areas now proven on a notched device, and the runs found three real defects, fixed at `c67e26a`: My Events ordered by booking date (3 Dec above 28 Nov), language chips rendering raw ISO codes (`es`/`en`) on profile/people/post-event, and the public share page drawing its brand bar under the status bar. Runs: `46103383021` (17m, 2 flow failures), `46180065802` (17m, 1 flaky tab tap), `46182938109` (17m, 1 anchored-matcher failure — screenshot correct). Still unproven on device: keyboard on every form, 200% text, accessibility-inspector labels, console-error capture. **Prototype-parity pass (2026-12-01):** signed-out entry → `/(auth)` → verify → signed-in club walked at 1280×900 and 430×932 with `scripts/screenshot-web.mjs` and a CDP click-tour, all against production data on `ccbxqpsxfgqqrwpkofba`. `npx tsc --noEmit` exit 0 after every edit. Screens visually compared side by side with `preview/reference/`: Inicio, Encuentros, Calendario, Intercambio, Mis reservas, Perfil, Descubrir, Mensajes, Ajustes, Editar perfil, Lugares, venue detail, event detail, chat, person detail and the two auth surfaces. Fixes found by this pass: lime-on-lime language chips (now hand-drawn ink-on-paper), two coral avatar tints (now club tints), a stretched full-width quiet button on venue detail and event panels, a second native header stacked under the club header on desktop (now an in-content quiet pill), raw `es` code in the chat header (now `Español`), chat column at 760 px (now the 1140 frame with 560 px bubbles), `?view=calendar` rendering the Encuentros title (now Calendario) and compact cards at 1/3 width (now full width), and the old beach/script entry and auth screens (now paper + ink + lime). Not covered by this pass: the staff dashboard (no staff account was signed in), `event-met/[id]`, and the deletion flow. | 2026-12-01 |
| 4 | Branding & assets | PASS | 2.0 ships the 1.0-approved brand unchanged — no new icon, splash or adaptive-asset work, and none needed: the icon/splash/mark files are byte-identical since `777a1ba` (icon flattened for the App Store no-alpha rule) and `788ad2c`. Verified 2026-11-28: `assets/images/native-brand/icon.png` 1024×1024 `hasAlpha: no`; adaptive foreground/monochrome and splash 1024×1024 (alpha expected on those); `app.json` splash `backgroundColor #FDF8F1`, adaptive bg `#FDF8F1`. Known tint note, inherited and unchanged: the splash background is sand `#FDF8F1` while the app screen background is `#F5F8F8` — the shift exists in the approved 1.0 build and was deliberately not touched for 2.0. | 2026-11-28 |
| 5 | Screenshots | IN_PROGRESS | The v2 set is captured by `.github/workflows/ios-capture-v2.yml` (same pipeline shape that earned 1.0 approval: EAS simulator build → GitHub `macos-latest` → Maestro CLI drives → `simctl` screenshots → MP4 recording). 8 screens, Spanish (the app default, matching the approved 1.0 set): explorar, mis-eventos, espera, mensajes, perfil, evento, publico, bienvenida. Runs 1–3 produced a complete, visually-verified set; run 4 (`46187969685`) is the first with the hard-failure gate and the alpha-strip step, and its output is the set intended for the store. Screenshots are RGBA from simctl — the alpha channel is fully opaque (PIL extrema 255/255) and 1.0 was approved with it, but Gate 4 wants `hasAlpha: no`, so the pipeline now drops it losslessly (PNG→BMP→PNG via sips, verified pixel-identical). | 2026-11-28 |
| 6 | Metadata & listing | IN_PROGRESS | `store.config.json` rewritten for v2 (en-US + es-ES) and validated against Apple's limits on 2026-11-28: title 11/30; subtitle 25/30 en, 22/30 es; promo text 79/170 en, 83/170 es; descriptions 1459/4000 en, 1544/4000 es; keywords 65/100 en, 79/100 es; review notes 1535/4000. All three listing URLs return 200 (`nomadalingoapp.expo.app`, `/privacy.html`, `/support.html`). Nothing is pushed to App Store Connect yet — that happens with the 2.0 submission and needs explicit approval. | 2026-11-28 |
| 7 | Technical & compliance | NOT_STARTED | | |
| 8 | Production builds | NOT_STARTED | | |
| 9 | App Store submission | NOT_STARTED | | |
| 10 | Google Play submission | NOT_STARTED | | |
| 11 | Review resolution | NOT_STARTED | | |
| 12 | Approval & release verification | NOT_STARTED | | |

Statuses: `NOT_STARTED`, `IN_PROGRESS`, `PASS`, `FAIL`, `BLOCKED`, `N/A`.

---

## Quality gates

| # | Gate | Status | Evidence | Date |
| --- | --- | --- | --- | --- |
| 1 | Development readiness | PASS | `npx tsc --noEmit` exit 0. `npm run lint` exit 0 (three pre-existing warnings: `lib/auth-actions.ts:49`, `components/AuthRouteGuard.tsx:20`, `components/InstallPrompt.tsx:63`). `npx expo export --platform web` exits 0 with no new warnings. `npx expo-doctor` 21/21. `npx expo install --check` → "Dependencies are up to date". Secrets scan: the only `service_role` hits are role names in `supabase/local/bootstrap.sql`; no key material committed. Four migrations are applied to `ccbxqpsxfgqqrwpkofba` (2+4+3 new tables, 9 event columns, 14 staff RPCs, plus `announce_to_event`/`staff_outbox` and the `event_announcement` enum value, 0 missing slug, `rsvp_count` drift 0) and the app boots and runs both the member loop and the dashboard against that project. The fifth (`20261124000100_notification_dispatch.sql`) is applied and probed read-only (2 nullable columns, 1 partial index, 1 composite type, 5 functions, `service_role`-only grants, no lease taken by the probe). Worker-side checks pass provider-free: `npm run notify:check`, `npm run notify:smoke`, and a render of 12 real rows dumped from `preview_notifications()` in the local replay. **2026-11-26:** an iOS simulator build of this tree succeeded on EAS (`1f825d48`, commit `543e04b`, `0 error(s) and 5 warning(s)`), which is the first time this code compiles for iOS — every earlier simulator artifact was 1.0 code. The EAS worker's own `expo-doctor` then reported **20/21**: six packages sit one patch behind the versions SDK 57 now expects (`expo` 57.0.31 vs `~57.0.34`, `expo-constants` 57.0.22 vs `~57.0.25`, `expo-dev-client` 57.0.20 vs `~57.0.22`, `expo-linking` 57.0.13 vs `~57.0.14`, `expo-router` 57.0.29 vs `~57.0.32`, `expo-splash-screen` 57.0.10 vs `~57.0.12`). The 21/21 recorded above is from 2026-11-24, before those patch releases — the check is date-sensitive, and it is now failing. No functional drift observed. **2026-11-28:** drift cleared at `1f93752` with `npx expo install --fix` — `expo` ~57.0.34, `expo-dev-client` ~57.0.22, `expo-linking` ~57.0.14, `expo-router` ~57.0.32, `expo-splash-screen` ~57.0.12 — after which `npx tsc --noEmit` exits 0 and `npx expo-doctor` reports **21/21 checks passed** again. `npm run lint` exits 0 with the same three pre-existing warnings. `npx expo export --platform web` exits 0 (entry 5.7 MB, dist 12 MB). Three more EAS iOS simulator builds of this tree compiled clean: `349cb3e6` (commit `cb8bb41`), `cfdd484a` (commit `c67e26a`) — both used as capture inputs. | 2026-11-28 |
| 2 | UI/UX validation | IN_PROGRESS | Web walkthrough against production data, pinned 430×932 (2× DSF) and 360×780, ES and EN: launch, `/(auth)`, onboarding, public share page, Explore, event detail, My Events, edit-profile, waitlist, cancel and confirm dialogs. `scripts/audit-web-layout.mjs` reports `overflow: 0` and no element past the viewport edge on Explore and the public page. Loading/empty/error states inspected in code and forced via filters. No placeholder copy (`grep` clean). Core loop driven through real UI clicks: RSVP (`rsvp_count` 0→1), cancel (1→0), waitlist claim (position 1), leave waitlist, rejoin, promotion on another member's cancellation. Dashboard walked at 1280×1000 and 390×844, ES and EN, on all six routes: page `scrollWidth` equals the viewport on every one; the only horizontal scroll is the intentional pill nav, the only clipped text is `numberOfLines` ellipsis. Occurrence creation, single-date reschedule, publish and announce driven through the dashboard's own controls against production. **Not yet done:** back navigation, safe areas on a notched device, keyboard coverage on every form, 200% text, icon-only labels via accessibility inspector, dark mode (the app currently pins `userInterfaceStyle: "light"`), and console-error capture on device — all require a simulator or device build. Maestro Viewer (wired 2026-11-26, `docs/maestro-preview.md`) can drive this web build in Chromium and would automate the web half of the walkthrough, but its viewport is a fixed desktop preset (~1200×644) and it has no camera, keyboard or notch, so it adds flow evidence without moving any of the device items above. **2026-11-28, device:** three capture runs on an EAS simulator build (iPhone 17 Pro Max, iOS 26.2, 1320×2868) exercised sign-in → Explore → event detail → My Events (upcoming + waitlist) → Messages → Profile → public share page → welcome, against production data, on a notched 6.9" screen. **Safe areas: proven on device** — which is how the public-page/status-bar collision was found and fixed (`c67e26a`). Back navigation exercised on the detail screens via deep link in/out. Remaining on device: keyboard on every form, 200% text, icon-only labels via accessibility inspector, console-error capture. Dark mode is N/A while the app pins `userInterfaceStyle: "light"` (unchanged from approved 1.0). | 2026-11-28 |
| 3 | Branding & asset completeness | PASS | Same approved 1.0 brand, unchanged for 2.0. `sips` on 2026-11-28: `assets/images/native-brand/icon.png` 1024×1024, `hasAlpha: no` (flattened at `777a1ba` for the App Store rule); adaptive foreground + monochrome and splash 1024×1024. `app.json`: splash `backgroundColor #FDF8F1`, adaptive `backgroundColor #FDF8F1`. Native assets generated by script and untouched since `788ad2c`. `store-assets/README.md` updated for the v2 pipeline the same day. Inherited tint note: splash sand `#FDF8F1` vs screen background `#F5F8F8` — present in approved 1.0, not altered. | 2026-11-28 |
| 4 | Screenshot validation | IN_PROGRESS | Pipeline proven across four runs (see Phase 5). Dimensions and alpha are now enforced in the workflow itself: every file 1320×2868 (6.9" slot), then a strip step reprints `pixelWidth 1320 / pixelHeight 2868 / hasAlpha: no` for each. 8 files per set (within 3–10). Spanish-only, matching the approved 1.0 approach; an English set remains optional and undone. Screens show only shipped v2 features; headlines are app copy, not overlaid text. Not yet done: `assetDeliveryState: COMPLETE` in App Store Connect, which happens with the 2.0 submission. | 2026-11-28 |
| 5 | Metadata completeness | IN_PROGRESS | `store.config.json` carries title/subtitle/description/keywords/promotionalText/review notes for en-US and es-ES, all within Apple's limits (counts in Phase 6). Support, marketing and privacy URLs return 200 (checked 2026-11-28). Keywords have no spaces after commas and no competitor names (read 2026-11-28). Descriptions match the shipped v2 feature set: 7-day explore window, RSVP + waitlist holds, introductions, public share pages, bilingual interface. Remaining: push to App Store Connect (`eas metadata:push`) with the 2.0 submission — a hard stop needing approval. | 2026-11-28 |
| 6 | Technical & compliance | NOT_STARTED | | |
| 7 | Production build verification | NOT_STARTED | | |
| 8 | Submission readiness | NOT_STARTED | | |
| 9 | Review feedback resolution | NOT_STARTED | | |
| 10 | Final release verification | NOT_STARTED | | |

Evidence must be a real artifact — a command output, an API response, or a
device observation. Placeholders are rejected. Before reporting any gate as
`PASS`, run:

```sh
node scripts/validate-launch-checklist.mjs docs/launches/nomadalingo-v2.md
```

---

## Prototype follow-up evidence — 2026-12-02

This supplements Phase 2 and Gate 2; both remain `IN_PROGRESS`. It supersedes
the earlier uncovered-surface notes for staff, `event-met/[id]` and account
deletion. It is not user acceptance or native-device verification.

- Staff shell and screens were restyled with club tokens and captured on web at
  desktop and phone widths (`/tmp/app/d-30..d-39`, `m-30..m-39`). Staff event
  detail was captured at 1440×1000 in `d-60-staff-event.png` and
  `d-61-staff-event-bottom.png`. Remaining visual differences visible there:
  full-width destructive buttons and a full-lime checked-in row. Exact parity
  is not claimed.
- Post-event people and account-deletion screens were captured at desktop and
  430×932 (`d/m-43-event-met.png`, `d-46-delete-account.png`,
  `m-58-delete-account.png`). Deletion confirmation was inspected; an account
  was not deleted in this pass.
- Inicio now has Comunidad as its ninth tile; Comunidad and Descubrir use real
  profile queries with different presentation. Intercambio has a real person
  strip. Desktop people lists use three columns. Language-name aliases are
  localized and overlapping spoken/learning values deduplicated. Encuentros
  retains its functional search; Avisos opens the real inbox.
- `lib/useLiveUpdates.ts` invalidates selected active query roots every 15
  seconds while visible. This is polling, not instant push. The prior database
  probe found no tables in `supabase_realtime`. Staff undo/check-in on event
  `566956e5-4524-41ea-ac1c-e53c94207279` made the member post-event page deny
  attendance access and then restore its list without reload
  (`/tmp/app/live-e2e-1..6`). Headless testing required test-page-only visibility
  and lifecycle overrides; natural browser foregrounding remains for user UAT.
- Latest verification attempt: `npx tsc --noEmit` and `npm run lint` each timed
  out after 240 seconds. Direct local-binary retries each timed out after 120
  seconds. Earlier successful runs do not establish a current passing result.
- Production read-only check confirms cleanup is pending: three opt-ins for
  demo2/demo3/demo5 on the above event, two added attendance rows for demo3/demo5,
  and demo2's temporary owner role. There are currently 3 opt-ins, 4 attendance
  rows and 3 owner roles. Cleanup requires explicit approval. Preserve both
  original owners and demo2's two original attendance rows. The test also
  changed demo2's Nov 26 attendance metadata: restore `checked_in_at` to
  `2026-11-26 22:41:00+00` and `checked_in_by` to
  `3320beff-8f2a-472b-bf00-b261e588f0b1` (currently Dec 2 and demo2 itself).
  Metric restoration and the member-only staff guard capture remain pending
  cleanup. Audit history should be retained.
- Captures above are temporary local evidence, not committed store assets.
  User web-preview acceptance is still required before any build.

## Requirements refresh

| Source | Date checked | Change found |
| --- | --- | --- |
| Apple Review Guidelines | not yet — required before Phase 7 | 1.0 was approved under the current text; re-read at release |
| Apple upcoming requirements | not yet — required before Phase 7 | check for new SDK/Xcode minimums before the 2.0 build |
| Google Play policy updates | not yet — required before Phase 7 | 2.0 would be the first Android release; full policy pass needed |
| Google Play target API level | not yet — required before Phase 7 | confirm the level required for a new app in 2026 |

---

## Release workflow, reconstructed from the 1.0 launch

Read `docs/app-store-submission.md` for the API details; this section records the
sequence that actually produced 1.0 (`docs/launches/nomadalingo.md`), and what of
it still applies. The app record, bundle identifier, team and EAS project are
carried forward unchanged — this is an update to a live app, not a new one.

| Step | What was done for 1.0 | Still applies? |
| --- | --- | --- |
| Identity | Existing record `6828139449`, bundle id `com.ernestoho.nomadalingo`, EAS project `6f82340f-78e3-4f89-9273-2feb038a1053`, owner `ernexto` | Yes — untouched. Never recreate or re-register. |
| Signing | EAS-managed iOS credentials (no local certificate work) | Yes. Nothing to do unless EAS reports a credential problem. |
| Production build | `eas build --platform ios --profile production` → build 7 (`8ab3c413…`), `VALID`, Sign in with Apple entitlement present | Yes. `appVersionSource: remote` + `autoIncrement: true`, so the build number is bumped by EAS and the marketing version is set remotely. |
| Screenshot capture | GitHub `macos-latest` + Maestro + `simctl`, from an EAS **simulator** build | Yes for verification; not required to produce a TestFlight build. |
| Metadata | `EXPO_APPLE_TEAM_ID=<TEAM_ID> eas metadata:push` from `store.config.json`, then the fields in §3 of the submission guide that the CLI silently drops, fixed through the API and re-verified | Yes. One locale needed a hand fix even after a clean push. |
| Upload | `eas submit --platform ios --profile production` (build 7 → ASC `a5ec9582…`) | Yes. This is the only step that puts a build in front of Apple. |
| Reviewer access | No demo account. Sign in with Apple, or email OTP to any address the reviewer controls; `demoRequired: false` and the path explained in the notes | Yes. OTP is 8 digits, no password. |
| Release | `release.automaticRelease: false` — manual, after approval | Yes. Recommend keeping manual: the listing can be inspected before it goes live. |
| Post-release check | `apps.apple.com/us/app/id6828139449` 200 per storefront, `itunes.apple.com/lookup`, version `READY_FOR_SALE` | Yes. |

### Which command does what

| Intent | Command | Touches production? |
| --- | --- | --- |
| Run the app on a simulator | `npx expo run:ios` (needs local Xcode) or an EAS `simulator` build | No |
| Run the staff dashboard locally | `npx expo start --web` → `/staff` | No |
| Replay migrations + races | `bash scripts/db-local.sh` | No — throwaway local Postgres |
| Apply migrations | `psql`/MCP `apply_migration` against `ccbxqpsxfgqqrwpkofba` | **Yes — approval required** |
| Device build for testers | `eas build --platform ios --profile preview` | No store exposure |
| Production build | `eas build --platform ios --profile production` | No store exposure; consumes a build number |
| Upload to App Store Connect | `eas submit --platform ios --profile production` | **Yes — approval required** |
| Push listing metadata | `eas metadata:push` | **Yes — approval required** |
| Submit for review / release | ASC API or UI | **Yes — approval required** |

### What 1.0 got wrong, and what this release must not repeat

- **DSA trader status was checked after release.** The app shipped live but
  invisible in 27 EU countries (`TRADER_STATUS_NOT_PROVIDED`). It is a
  distribution requirement, not a review one, so it belongs in Gate 6 — and it
  is still open. It is a legal self-assessment only the account holder can make.
- **`eas metadata:push` reported success while leaving fields unapplied**
  (subtitle lives on `appInfoLocalizations`; promotional text is
  `promotionalText`). Verify through the API afterwards, every time.
- **Availability defaults to a single territory** for a new record. This record
  exists, so it is already configured — but re-verify after 2.0 goes live.

---

## Scope added by the sponsor release

Layered onto the meetups brief above; it does not replace it. The reference
behaviour is the Cloudflare preview the owner supplied (extracted at
`../nomadalingo-source/nomadalingo`), and the features are re-expressed on this
app's schema and design system rather than ported as code.

| Area | Requirement | Backend |
| --- | --- | --- |
| Venue directory | Browse venues by category (coworking / networking / social), open a venue with address, directions and the meetups happening there | `venues.kind`, `venues.published`, `events.venue_id` |
| Legacy venues | Meetups with free-text venues keep working; a linked venue wins over the free-text fields | existing `events.location_name` fallback |
| Sponsors | Bilingual offer + redemption terms per venue, shown only when published | `venues.sponsored`, `perk_es/en`, `terms_es/en` |
| Perk codes | A member claims one code per venue; staff redeems it once | `venue_claims`, `claim_venue_perk`, `redeem_venue_perk` |
| Prospect gating | A venue stays invisible until the owner approves the partnership and terms | `venues.published` defaults to false |
| Profile photo | Add, replace and remove; visible only to members who may see the profile | `profiles.avatar_path`, private `avatars` bucket, storage RLS |
| Dashboard | Link venues to events, manage sponsors and perks, redeem codes, rosters, check-in, announcements, with permissions enforced on the backend | existing staff RPCs + `is_staff()` |

### Staging

There is no second cloud project: the Supabase org is on the free plan with two
projects, one of which is production (see the incident record). Staging is
therefore `bash scripts/db-local.sh` — every migration replayed against a
throwaway Postgres, followed by contract assertions and four real concurrency
races. Applying to production is a separate, approval-gated step.

---

## Scope added by paid tickets and Club Pass — 2026-12-02

Built on branch `feat/paypal-tickets-club-pass` (from
`feat/venues-sponsors-photos`). Everything below is **working-tree state and
never exercised against PayPal**. The four database migrations are applied to
production (2026-12-02, evidence below); nothing else is — no Edge Function is
deployed, no secret is set, no plan is seeded, and commerce is off by default at
all three layers, so an accidental deploy cannot take money.

This is the honest boundary: the database contract, the server authority and the
failure paths are proven locally and now exist in production. The screens
compile and type-check but have not been visually accepted. The provider
integration is not proven at all, because no sandbox credentials or reachable
HTTPS callback exist yet.

### What it does

**Tickets for physical events.** A member signs in, opens a priced event and
presses *Comprar entrada*. The server creates a 15-minute hold (capped at the
event start), creates a PayPal Orders v2 order with `intent: CAPTURE`, and
returns an opaque checkout reference plus the approval URL. The app opens the
approval URL in the system browser. PayPal returns to
`/payments/return?reference=…` or `/payments/cancel?reference=…`; neither page
confirms anything. The app reconciles the order server-side on return and on
resume, and the scheduled worker recovers anything the browser never reported.

Only a verified capture confirms a seat:

- the order id, `custom_id`, amount, currency and `payee.merchant_id` must all
  match the local checkout;
- exactly one capture is accepted; more than one raises
  `multiple_captures_require_review` and is never applied automatically;
- `COMPLETED` confirms the seat and clears the hold;
- `PENDING` parks the checkout as `payment_pending`;
- a capture that cannot be fulfilled (event cancelled, seat gone, member
  deleted) is recorded as `refund_pending` and refunded, never silently kept.

A failed, cancelled or expired hold releases the seat and promotes the
waitlist. A paid waitlist offer is a **payment invitation**, not a free seat:
it holds for 12 hours (or until the event starts) and can only be completed by
paying. Free events keep their existing paths unchanged; the payment migration
renames the old functions and revokes them so an old client cannot call around
the gate.

**Club Pass (website-only).** US$30/month, one open membership at a time; each
verified payment funds its own monthly period. The app shows verified
membership and its physical benefits; it does not sell, upgrade or cancel on
iOS/Android. On web, `/club-pass` creates a PayPal subscription, opens approval,
and reconciles on return. Cancelling stops renewal and leaves the paid period
intact until it ends.

Entitlements come from money, not status:

- only a `COMPLETED` subscription transaction creates a `club_paid_periods`
  row; `ACTIVE` alone funds nothing;
- the monthly anchor is calendar-based (31 Jan → 28 Feb → 31 Mar), never
  “30 days”;
- refunded or reversed transactions mark the period reversed;
- one included in-person exchange per paid period, for an approved
  `language_exchange` event inside that period;
- selected events open 48 hours early to members with a current paid period;
- cancelling an included exchange at least 24 hours before the start releases
  the monthly allowance; inside 24 hours it does not.

**Partner offers.** Publication is refused by a database check unless the row
carries the approving contact, the written approval reference, the exact
bilingual benefit and requirements, the location, a valid date range and an
approving owner. An offer that already has claims is immutable: changes require
a new version, so an old claim cannot silently change terms. Members claim one
code per offer per paid period; staff redeem it once, and only while the period
and offer are still valid.

**Account deletion.** A Club Pass renewal bills independently of the profile.
Deletion now cancels every open subscription first and **fails closed** with
`subscription_cancel_failed` or `subscription_environment_mismatch` rather than
delete an account that could still be charged. The screen maps both codes in ES
and EN.

### Server authority and state

`payment_checkouts.state` is the only source of truth:

```text
creating → approval_pending → capturing → confirmed
                    │              ├→ payment_pending → confirmed
                    │              └→ refund_pending → refunded
                    ├→ cancelled / expired
                    └→ review_required (human decision)
```

The event row is locked for database transitions only, never across a PayPal
HTTP call. `lock_checkout_capture` refuses a hold that expired, an event that
was cancelled or started, and a checkout with no seat. Once capture has
started, ordinary expiry cannot release the seat; the worker must recover the
capture. Capture and refund request IDs are stable (`ord-`, `cap-`, `sub-`,
`ref-` + local id), so a timeout is retried against the same operation rather
than creating a second charge. After five hours the code stops writing and
requires reconciliation instead of blindly recapturing.

### Migrations

Four additive migrations, in this order:

| Migration | Adds |
| --- | --- |
| `20261202000000_payment_ledger.sql` | `payment_event_terms`, `payment_checkouts`, `payment_refunds`, `club_plans`, `club_memberships`, `club_paid_periods`, `club_event_rules`, `club_session_uses`, `club_partner_offers`, `club_perk_claims`, `paypal_webhook_events`; three `event_rsvps` columns; RLS and read policies |
| `20261202000100_payment_seats.sql` | `begin_event_checkout`, `join_paid_waitlist`, `lock_checkout_capture`, `finish_checkout_capture`, `release_checkout`, `assert_booking_window`; payment-aware wrappers for claim, confirm, promote, cancel and check-in; payment-safe waitlist sweep |
| `20261202000200_club_benefits.sql` | `reserve_club_exchange`, `claim_club_perk`, `redeem_club_perk`, `club_available_offers`, `begin_club_membership`, `request_ticket_refund` |
| `20261202000300_commerce_recovery.sql` | `commerce_settings`, environment guard, `finish_ticket_refund`, organizer-cancellation refund trigger, payment-aware `event_roster`, `staff_commerce_save`, `staff_commerce_status` |

No existing event, RSVP, venue or perk is converted. `commerce_settings` starts
at `sandbox` / `purchases_enabled = false`; every checkout and membership insert
is refused unless the environment matches and purchases are enabled. A Club
Pass plan is **not** seeded by the migration: an owner must insert the
`club_plans` row with `approved_at` after verifying the remote plan terms.

#### Applied to production — 2026-12-02

All four are applied to `ccbxqpsxfgqqrwpkofba`, one at a time, with a
verification query after each:

| Migration | Verified after apply |
| --- | --- |
| `payment_ledger` | 11 tables exist; 3 `event_rsvps` columns (`payment_checkout_id`, `payment_invitation`, `club_session_use_id`); 7 read policies; RLS enabled and client grants revoked on every payment table |
| `payment_seats` | 19 payment-aware functions; `authenticated` may call `begin_event_checkout`, `join_paid_waitlist`, `claim_event_seat`, `confirm_event_seat`, `cancel_event_rsvp` and the check-in wrappers; `lock_checkout_capture`, `finish_checkout_capture`, `release_checkout`, `assert_booking_window` and `club_current_period` are service-role only; every `free_*` function revoked from `anon` and `authenticated` |
| `club_benefits` | 6 functions present (`reserve_club_exchange`, `claim_club_perk`, `redeem_club_perk`, `club_available_offers`, `begin_club_membership`, `request_ticket_refund`); `authenticated` execute, `anon` refused; 6 club tables and 5 club policies |
| `commerce_recovery` | `commerce_settings` = `sandbox` / `purchases_enabled = false`; 3 triggers (`checkout_environment`, `membership_environment`, `events_cancel_payments`); `event_roster` re-pointed with `legacy_event_roster` revoked; `staff_commerce_save` and `staff_commerce_status` executable by `authenticated`, `finish_ticket_refund` service-role only |

Pre-apply snapshot, unchanged after apply: 17 profiles, 12 events, 37 RSVPs,
2 waitlist, 9 venues, 1 venue claim, 3 staff roles, 6 attendance rows, 5 outbox
rows. No payment row, term, plan or offer was created by the migrations.

`club_plans` is still empty (0 rows, 0 approved): seeding needs a real PayPal
plan id, so no placeholder was inserted.

### Rollback

Four matching down-migrations exist and are exercised, not just described:

```text
supabase/rollback/20261202000300_commerce_recovery.down.sql
supabase/rollback/20261202000200_club_benefits.down.sql
supabase/rollback/20261202000100_payment_seats.down.sql
supabase/rollback/20261202000000_payment_ledger.down.sql
```

They run in reverse order and restore the shipped seat, waitlist, cancellation,
check-in, roster and sweeper definitions, including grants. The ledger down
drops the payment tables and the three `event_rsvps` columns.

`bash scripts/db-local.sh --rollback` re-applies every migration, runs every
contract and race, applies all six down-migrations, and asserts the
pre-payment shape in `supabase/local/verify-rollback.sql` — no payment table,
column, function, trigger, policy or settings row survives, and
`expire_waitlist_holds` no longer knows about `payment_checkout_id`.

**Data warning:** the down-migrations delete payment rows. That is safe before
real sales. After any real sale, export `payment_checkouts`, `payment_refunds`,
`club_memberships` and `club_paid_periods` first; those rows are the only local
record that money moved.

### Configuration

Client build (public):

| Variable | Rule |
| --- | --- |
| `EXPO_PUBLIC_COMMERCE_ENABLED` | Only the literal `true` renders ticket, payment-history and Club Pass UI. Anything else hides it. |

Edge Function secrets:

| Variable | Rule |
| --- | --- |
| `PAYMENTS_ENABLED` | Only `true` lets any function call PayPal. |
| `PAYPAL_ENV` | `sandbox` unless set. `live` additionally requires `PAYPAL_LIVE_APPROVED=true`. |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | App credentials for the selected environment. |
| `PAYPAL_MERCHANT_ID` | Must equal the order's `payee.merchant_id`; a mismatch refuses the payment. |
| `PAYPAL_WEBHOOK_ID` | Used for `verify-webhook-signature`. |
| `PAYPAL_CLUB_PASS_PLAN_ID` | Must match the approved `club_plans` row for the current environment. |
| `PAYPAL_RECONCILE_SECRET` | Bearer token for `paypal-reconcile`; also a GitHub Actions secret. |
| `OFFICIAL_WEB_ORIGIN` | HTTPS origin only, no path/query. Builds the return/cancel URLs **and** is the CORS allow-origin, so it must be the exact origin users load the web app from. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Standard Edge Function runtime values. |

Database:

- `commerce_settings` — one row; `environment` and `purchases_enabled`. Keep
  purchases disabled until the sandbox smoke test passes.
- `club_plans` — insert the sandbox and live plan ids separately, with
  `approved_at` set only after the remote terms are verified.
- `payment_event_terms` — price, USD, bilingual cancellation terms and refund
  cutoff per event, owner-only through `/staff/commerce`.
- `club_event_rules` — included exchange and early-booking window per event.
- `club_partner_offers` — the full approval record, published only when
  complete.

Function JWT settings are recorded in `supabase/config.toml`:
`paypal-checkout` and `paypal-membership` verify the Supabase JWT;
`paypal-webhook` and `paypal-reconcile` do not, because they authenticate by
PayPal signature and the dedicated bearer secret respectively.

### PayPal setup

#### Domain preview decision — 2026-12-03

#### Website-only purchase revision — owner decisions, 2026-12-03

**Sandbox fixtures registered (2026-12-04); awaiting purchase enable.** The
reconcile secret was written by the owner (`reconcile_secret: accepted`,
`deferred_configuration: []` in the resource-ids file). Registered through the
guarded registry: fixture event `c450b6b8-b0c6-498f-ae9a-b08bbf63c458`
("SANDBOX TEST - NO ADMISSION · Test exchange", `unlisted`, capacity 2, starts
in ~30 days) and fixture members `75e57824-…` ("Sandbox Buyer A") and
`a755d018-…` ("Sandbox Buyer B") — accounts `sandbox-buyer-a/b@nomadalingo.invalid`
(OTP-only; OTPs minted by the temporary `screenshot-login-temp` helper during
the matrix, then it goes back to its 410 stub). Approved sandbox ticket terms
exist only for the fixture event: US$5.00, USD, 24-hour refund cutoff
(`guard_configuration` enforced them). Post-registration counts: 13 events
(12 real + 1 fixture), 19 profiles (17 + 2 test), 37 RSVPs unchanged, zero
checkouts/memberships, plans = 1, commerce settings still
`sandbox`/`purchases_enabled=false`. A first single-statement CTE attempt was
rolled back cleanly (`fixture_profile_required`) because data-modifying CTE
order is not guaranteed; the sequential retry is what is recorded here.
`--enable-sandbox` (write `PAYMENTS_ENABLED=true`, refused unless the worker
secret exists; live still blocked by `PAYPAL_LIVE_APPROVED`) is implemented and
offline-tested but NOT yet run. Next: owner runs `--enable-sandbox`, then the
sandbox matrix on the preview origin; GitHub workflow + `gh secret set`
follows (gh CLI authenticated as ernestoho).

**PayPal sandbox configured end-to-end (2026-12-03/04).** With the owner logged
into the Developer Dashboard in an automation-attached browser window, the
sandbox REST app's Client ID/Secret were captured from the page into a 0600
temporary file (never printed), the pair verified against the sandbox token
endpoint (the earlier 401 was a credentials mismatch — this pair handshakes
cleanly), and the Business payer ID `Q687UR8DKMF66` read from the app's own
"Account ID". A `pages()` local-variable shadowing bug (masked until the
handshake worked) was fixed with tests. Created sandbox resources: product
`PROD-6WR16388CR609873N`, plan `P-1K097114XM1739615NMJABIQ` (US$30/month,
ACTIVE, single REGULAR cycle, no setup fee, auto-bill-outstanding false),
webhook `02Y66434GG731382Y` → `https://ccbxqpsxfgqqrwpkofba.supabase.co/functions/v1/paypal-webhook`.
The owner then ran `--configure-supabase` privately: nine sandbox secrets
written with `PAYMENTS_ENABLED=false` (`supabase_configuration: accepted` in
the output file); the credentials file was auto-deleted. Seeded
`club_plans` (`club-pass-sandbox`, sandbox, that plan id, 3000 USD,
approved_at set) via MCP — the row the membership function re-validates.
Nothing else in the database changed; purchases remain disabled at both gates.
Remaining before the sandbox matrix: `PAYPAL_RECONCILE_SECRET`
(`--set-reconcile-secret` mode added and offline-tested; pending owner run),
GitHub workflow/secret, labeled US$5 fixture event + test accounts, then
`PAYMENTS_ENABLED=true` for sandbox only. Note: the dashboard dump displayed
the account's legacy sandbox-only NVP/SOAP credentials in the session log;
they are unused by the REST flow and sandbox-scoped.

**Payment functions deployed (2026-12-03, still disabled).** Owner approved
deploying the four payment functions plus the payment-aware `delete-account`
while purchases remain disabled, and approved extending the private Terminal
setup to also write sandbox secrets. Deployed via Management API to
`ccbxqpsxfgqqrwpkofba` with JWT settings from `config.toml`
(checkout/membership/delete-account verify JWTs; webhook/reconcile do not —
they authenticate by PayPal signature and worker secret). Pre-deploy changes:
checkout/membership fail closed with a sanitized 503 when
`OFFICIAL_WEB_ORIGIN` is absent; membership plan re-validation now also rejects
quantity support, non-empty taxes, wrong cycle count/sequence, and non-false
`auto_bill_outstanding`; reconcile returns 401 (never 503) when its secret is
unset, so configuration state is not leaked; webhook distinguishes
missing-signature 401 from invalid-payload 503. No provider credentials were
read, requested, or stored in the repository.

Post-deploy unauthenticated probes (2026-12-03): checkout/membership/
delete-account → HTTP 401 platform guard; reconcile → HTTP 401 empty body;
webhook with invalid payload → HTTP 503. `PAYMENTS_ENABLED` is not set, so a
signed-in member would receive `payments_not_enabled`; DB
`purchases_enabled=false` remains the second gate. `PAYPAL_RECONCILE_SECRET`
is intentionally not configured; the reconcile worker cannot run until the
private setup provides it and the GitHub workflow/secret exist.

**Remaining owner actions before any sandbox purchase:** run in a private
Terminal
`python3 scripts/setup-paypal-sandbox.py --create --configure-supabase
 --output /private/var/folders/y1/2v84132d28zgr0n3tgg5hr0c0000gn/T/opencode/paypal-sandbox-resource-ids.json`
(enter the rotated sandbox Client ID/Secret, 13-char Merchant ID and a Supabase
management PAT at its hidden prompts). It reuses-or-creates the product,
US$30/month plan and webhook, then writes the nine sandbox secrets with
`PAYMENTS_ENABLED=false`. After that: seed the `club_plans` row from the saved
plan id (owner-approved), configure the reconcile secret + workflow, register
the one labeled test event/test accounts, then flip `PAYMENTS_ENABLED=true` for
sandbox only and run the matrix.

**First private run stopped at the credential handshake (2026-12-03):** PayPal
returned HTTP 401 on the sandbox token endpoint. By construction this is the
script's first call, so no product/plan/webhook was created and no Supabase
secret changed. Likely cause is a credentials mismatch: a Live app's pair, a
Secret from a different app, or a truncated/whitespace-corrupted paste. The
script now (a) strips stray whitespace/zero-width paste artifacts with a
notice, (b) replaces the generic 401 with explicit guidance and confirmation
that nothing was created, and (c) gained `--probe` to test credentials only.
Offline tests updated and passing (11/11); no provider verification yet.

**Latest guard deployment:** after explicit owner approval **“Apply guards only”**,
applied reviewed `sandbox_isolation` to project `ccbxqpsxfgqqrwpkofba`, remote
migration version `20261203215047`. No fixtures, plans, prices, secrets or
purchase flags were created/changed. Post-apply catalog read confirms all 29
row-lock definitions saved/fenced and zero unfenced explicit row-lock
entrypoints. All three private tables have RLS; anon/authenticated have no
SELECT; `row_lock_definitions` also refuses service-role SELECT.

Before/after live row counts agree: 17 profiles, 12 events, 37 RSVPs, 2
waitlist rows, 6 attendance rows, 1 venue claim. Checkouts, memberships, ticket
terms, event rules, plans and both fixture registries remain empty. Commerce
is still `sandbox` / `purchases_enabled=false`. This verifies migration shape
and unchanged counts, not device/provider behavior.

Post-apply advisors are **not clean**. Security reports 5 mutable-search-path,
20 anonymous SECURITY DEFINER execute, 60 authenticated SECURITY DEFINER
execute, and 1 password-protection warnings; 6 RLS/no-policy notices include
the intentionally private deny-by-default tables. Performance reports 1 auth
RLS-initplan and 12 multiple-policy warnings, plus 25 unindexed-FK and 10
unused-index notices. Existing grants/settings were not broadened or altered
as part of this guards-only authorization. Review required before a broader
compliance claim; do not blindly revoke member RPCs needed by RLS/the app.
Advisor references: [search paths](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable),
[anonymous definer calls](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable),
[indexes](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys).

- Both physical Club Pass membership and event tickets must be purchased and
  managed on the website, never initiated/captured inside the native app.
  The app opens a fixed first-party website destination in the system browser,
  carries no credentials in that URL, and refreshes verified status on resume.
- Owner explicitly selected **preview only**: no production `main` promotion,
  apex/`www` cutover, or app-subdomain DNS change until further approval.
- Owner subsequently selected the **current Supabase project**, not a new
  sandbox project. This supersedes the interim isolated-project preference.
  Same-project testing requires fixture isolation before any activation:
  sandbox entitlements must not affect real event seats, attendance or perks.
- Owner approved one explicitly test-only US$5 event with a 24-hour refund
  cutoff and no actual admission. No existing event price may be changed.
- PayPal MCP discovery reconfirmed exactly 10 invoice/payment-link/dispute/
  transaction tools, with no product, plan, webhook or merchant-ID operation.
  Owner approved the private sandbox REST setup instead. Its optional output
  file contains only resource IDs, never credentials/access tokens. Terminal
  launch was attempted but timed out; successful provider setup is unverified.
- Website checkout is restricted to the exact apex origin, or the explicitly
  configured `https://commerce-preview.nomadalingo.pages.dev` preview origin
  using public `EXPO_PUBLIC_COMMERCE_WEB_ORIGIN`. The server's
  `OFFICIAL_WEB_ORIGIN` must match before enabling sandbox. Browser sessions
  are separate; the member signs in with the same email/OTP on the website.
- Client changes block payment mutations and direct PayPal navigation outside
  the checkout website. Status/history reads no longer depend on the purchase
  launch flag. Event/auth/onboarding redirects preserve the ticket return path.
  Provider-free checks `scripts/check-website-commerce.cjs` and
  `scripts/check-auth-return.cjs` pass. These are not end-to-end payment tests.
- Landing preview deployed to `https://3f5df445.nomadalingo.pages.dev`, alias
  `https://commerce-preview.nomadalingo.pages.dev`, with checkout disabled.
  Inspected Spanish mobile welcome and English desktop capture; selecting
  Explore events opens sign-in with `?next=%2Fevents` preserved. No OTP was
  sent. Captures: `landing-v2-mobile.png`, `landing-v2-desktop-en.png`,
  `landing-v2-events-auth.png` in the approved temporary directory. Native
  changes are source-only: no native build, OTA publication or store submission.
- Same-project isolation migration `20261203000000_sandbox_isolation.sql`
  and guarded rollback implemented **locally only**, seeding/enabling nothing.
  `DB_NAME=nomadalingo_isolation_local5 bash scripts/db-local.sh --rollback`
  reported all meetups/venues/commerce/isolation assertions, all six races,
  and pre-migration-shape rollback passing. Independent review then found two
  HIGH failures: retained Club Pass history can block account deletion, and
  concurrent fixture registration can race with a real venue-perk write.
  Sequential test success is insufficient. Fixes plus deletion and actual
  two-connection race coverage were subsequently implemented locally.
  `DB_NAME=nomadalingo_isolation_review3 bash scripts/db-local.sh --rollback`
  reports retained-history deletion passing in both FK orders, seven new
  concurrency tests and all six original races passing, and pre-migration
  rollback restored. Independent re-review resolved the original two HIGH
  findings but found another HIGH lock-order cycle: `set_event_capacity` and
  `staff_commerce_save` can lock an event before acquiring the shared identity
  fence, conflicting with account deletion. Entry-point audit/fix and new
  capacity/pricing-vs-deletion races were implemented locally. Replay/rollback
  `DB_NAME=nomadalingo_isolation_lockorder2 bash scripts/db-local.sh --rollback`
  passed: catalog audit confirms 29 explicit row-lock functions fence first;
  capacity and pricing RPC races against deletion pass in both orders with
  an in-RPC parent-lock pause, all previous tests pass, and rollback restores
  the pre-migration shape. Focused independent re-review resolved the final
  HIGH finding and identified no new critical/HIGH issue in the reviewed
  changes; it was static-only and did not independently rerun the tests.
  No provider or end-to-end safety conclusion follows from this result. Privileged
  manually row-locking SQL outside the RPC contract remains unsupported;
  remote activation is
  still prohibited. Explicit multi-statement transactions may receive
  `40001 identity_fence_retry` and must be retried as a whole.
  no remote application, fixture seed, or payment activation has occurred.
- TypeScript passed, lint reported warnings but no errors, Expo Doctor passed
  21/21 on the checked tree. No packages installed. These checks do not prove
  capture/webhook/refund behavior. PayPal resource output file has not yet
  appeared; private setup completion remains an owner action.

#### Earlier preview evidence

Latest connection/deployment follow-up (supersedes connection blockers below):
Cloudflare MCP zone, DNS and project reads now succeed. The `nomadalingo`
Pages project has production branch `main`, apex/`www` bindings, and no
deployments. The zone is active on Free Website; app CNAME still targets
`fc29cee6-d531-493f-82ae-87048a1b1f0b.web.bilt.me` (DNS-only), while apex
and `www` target `nomadalingo.pages.dev` (proxied). Mail records are untouched.
No production deployment or DNS cutover has occurred.

Wrangler 4.160.0 is already cached locally. Its separate OAuth login completed
successfully; no API token was requested in chat or copied from MCP storage.
The Pages MCP deployment endpoint accepts a hash manifest, not the exported
asset directory, so use authenticated Wrangler for the actual asset upload.
`scripts/deploy-web.sh` now defaults to existing project `nomadalingo`, branch
`commerce-preview`, and refuses `main`/`master`/`production`; it accepts
Wrangler OAuth without requiring a separate API token. Shell syntax and
production-branch refusal were tested. Preview upload, HTTPS and visual
verification remain pending. This is not a landing-site or payment launch.

Fresh preview export verified: 58 files, largest 6,226,245 bytes, `_redirects`
present; compiled with `EXPO_PUBLIC_COMMERCE_ENABLED=false`. TypeScript emitted
no errors; lint emitted warnings but no errors; Expo Doctor passed 21/21
checks. No dependencies were installed. The export is in the approved local
temporary directory, not committed. Wrangler preview upload has been started
on `commerce-preview`. First upload returned deployment
`https://e92e29ba.nomadalingo.pages.dev` and alias
`https://commerce-preview.nomadalingo.pages.dev`. Browser screenshot caught
fallback typography: Wrangler uploaded only 17 files, excluding Expo font
assets inside `assets/node_modules`; SPA fallback masked missing font URLs
with HTTP 200 HTML. This first preview is not visually accepted.

Added generated-output-only `scripts/prepare-pages-export.py`, relocating
`assets/node_modules` to `assets/vendor` and rewriting JS/CSS/HTML/JSON asset
references before upload. Fixture test verifies preserved binary content,
URL rewrite and idempotence. Corrected preview upload started; verification
completed at `https://f71ed4da.nomadalingo.pages.dev`, alias
`https://commerce-preview.nomadalingo.pages.dev` (57 asset files uploaded/reused,
plus redirects). Screenshots inspected: Spanish welcome at 430×932, English
welcome at 1440×1000 after the language toggle, and direct `/club-pass` load at
430×932. Correct brand fonts now render; Club Pass explicitly says membership
is not available yet and exposes no purchase button. Captures are in the
approved temporary directory (`nomadalingo-preview-mobile-fixed.png`,
`nomadalingo-preview-desktop-en.png`, `nomadalingo-preview-club-pass.png`).
This proves public-page rendering only, not authenticated flows or sandbox
payments. Production and custom-domain DNS remain unchanged. Landing/app
origin split, sign-in continuity and PayPal sandbox matrix are still pending.

Connection follow-up: PayPal sandbox MCP now exposes 10 invoice/payment-link
tools, but no catalog, subscription-plan, webhook or merchant-identity tool.
A read-only `list_payment_links` call fails output-schema validation (invalid
Unicode regex), before a usable provider response. No invoice/payment link was
created. Direct execution of the cached `mcp-remote` bridge avoids the observed
`npx` startup stall; this remains user-global agent configuration, not app code.
Cloudflare reports connected in the CLI, but the read-only `zones_list` call
requires additional user authorization; no DNS values were read or changed.

Fallback automation: `python3 scripts/setup-paypal-sandbox.py --create` privately
prompts for the rotated sandbox REST app credentials, reuses matching resources,
and creates missing sandbox product/US$30 monthly plan/webhook. Without `--create`
it only inspects. It never saves credentials/tokens, enables purchases, seeds the
database, or charges a buyer. Merchant ID is still an owner input from the same
sandbox Business account. Syntax and provider-free validation tests pass
(valid plan, six invalid-plan refusals, duplicate refusal, pagination); the
bootstrap itself has not been run against PayPal. A successful run prints only
resource IDs and configuration facts for the next seed/deployment step.

- Owner requested `https://nomadalingo.com` for landing pages and website-only
  subscriptions, and `https://app.nomadalingo.com` for the web app. This
  supersedes the Expo-origin sandbox preference once the domains are verified;
  no deployed origin or CORS setting has changed yet.
- Read-only HTTPS probes: apex returns HTTP 522; `app` returns HTTP 403 and
  its public CNAME targets a `web.bilt.me` hostname; the existing
  `https://nomadalingoapp.expo.app` returns HTTP 200.
- Owner approved replacing apex/app web routing within existing plan limits,
  after exact targets and costs are verified, preserving email and unrelated
  DNS. Paid upgrades and live payments are not approved. Record the old DNS
  values before cutover so it can be reversed.
- Cloudflare management access is BLOCKED: tool discovery returns no Cloudflare
  tools, and no Wrangler or cloudflared executable was found on PATH. Owner
  chose to reconnect Cloudflare MCP; connection is not yet visible to the agent.
- Owner reports the sandbox Client Secret exposed in chat has been rotated and
  its replacement stored directly in Supabase as `PAYPAL_CLIENT_SECRET`. This
  is an owner attestation, not an API verification. Neither credential is copied
  into the repository. Merchant ID, webhook ID and plan ID remain missing.
- Before enabling sandbox checkout across the two domains, verify the hosting
  split, exact-origin CORS allowlist, auth redirect allowlist, sign-in continuity,
  callback pages, and server-authoritative membership reconciliation. Do not
  assume browser authentication storage is shared between subdomains.

1. **Sandbox app.** In the PayPal Developer Dashboard, create a Sandbox
   Business app. Copy its Client ID, Secret and Merchant ID.
2. **Product and plan.** Create a product “NómadaLingo Club Pass” and one plan:
   US$30.00, monthly, one `REGULAR` billing cycle, no setup fee, no
   auto-bill-outstanding. Copy the plan id (`P-…`). The function re-reads the
   plan on every subscription and refuses anything that is not exactly one
   monthly US$30 cycle.
3. **Webhook.** Add
   `https://<project-ref>.supabase.co/functions/v1/paypal-webhook`, subscribe
   to the `CHECKOUT.ORDER.*`, `PAYMENT.CAPTURE.*`, `PAYMENT.SALE.*` and
   `BILLING.SUBSCRIPTION.*` events, and copy the webhook id.
4. **Secrets.** Add every Edge secret in the table above. Set
   `OFFICIAL_WEB_ORIGIN` to the origin that actually serves the web build —
   the same origin users load, because it is also the CORS allow-origin. The
   owner chose `https://nomadalingoapp.expo.app` on 2026-12-02 (the brand
   domain `https://nomadalingo.com` was returning Cloudflare 522). Changing it
   later means changing the PayPal app's return URLs, the CORS allow-origin and
   the Edge secret together. Generate `PAYPAL_RECONCILE_SECRET` with
   `openssl rand -hex 32`.
5. **Seed the plan and enable sandbox only.** Insert the `club_plans` row for
   `sandbox` with `approved_at`, set `commerce_settings.environment =
   'sandbox'`, and leave `purchases_enabled = false` until the functions are
   deployed.
6. **Deploy.** `paypal-checkout`, `paypal-membership`, `paypal-webhook` and
   `paypal-reconcile`, with the JWT settings from `config.toml`. Push
   `.github/workflows/paypal-reconcile.yml` and add
   `PAYPAL_RECONCILE_SECRET`; until then nothing drains retries or recovers
   lost captures.
7. **Sandbox smoke test.** Buy a ticket and a membership with a sandbox buyer,
   then exercise cancellation, expiry, an interrupted return, a duplicate
   webhook, a refund and a renewal. Only then set `purchases_enabled = true`.
8. **Live.** Create the live app, plan and webhook, set the live ids, then set
   `PAYPAL_ENV=live` and `PAYPAL_LIVE_APPROVED=true` as a separate, explicit
   approval. Never point a sandbox deployment at live credentials or vice
   versa.

### Test evidence (2026-12-02)

Local replay, including the commerce contract and all six races:

```text
$ DB_NAME=nomadalingo_payments_local bash scripts/db-local.sh
==> verify meetups
==> verify venues, sponsors and photos
==> verify commerce (tickets, refunds, Club Pass)
 verify-commerce: all assertions passed
==> race: two members, one seat
==> race passed (ana=waitlisted, bruno=confirmed)
==> race: two workers, one notification
==> dispatch race passed
==> race: two claims, one member
==> claim race passed (one code: …)
==> race: two staff, one code
==> redeem race passed (1 + 0 successes)
==> race: two members, one paid seat
==> paid seat race passed (one checkout, one held seat)
==> race: release versus capture
==> release/capture race passed
==> all local checks passed
```

Rollback, same command with `--rollback`:

```text
==> rollback: applying down migrations (reverse order)
  20261202000300_commerce_recovery.down.sql
  20261202000200_club_benefits.down.sql
  20261202000100_payment_seats.down.sql
  20261202000000_payment_ledger.down.sql
  20261130000100_profile_photos.down.sql
  20261130000000_venues_sponsors.down.sql
==> rollback: verifying the pre-migration shape
 verify-rollback: pre-migration shape restored
==> all local checks passed
```

`verify-commerce.sql` covers: free paths refused on paid events; owner-only
pricing and price locking after a checkout; idempotent checkout creation;
capacity and RLS; approval → capture → confirmation; check-in refused without a
confirmed ticket; customer refund inside the cutoff with waitlist promotion;
cutoff refusal and owner override; organizer cancellation; expired holds not
releasing an in-flight capture; roster statuses that cannot be read as admitted;
unfunded membership; `outside_paid_period`; early booking; allowance release and
re-reservation; and offer publication/claim/redeem constraints.

Static checks on the same tree:

```text
$ npx tsc --noEmit                         → exit 0
$ ./node_modules/.bin/oxlint --type-aware --type-check
                                           → exit 0, 35 warnings, 0 errors
$ node --check on every supabase/functions/**/*.ts
                                           → exit 0
```

The 35 lint warnings are type-assertion warnings; none is an error and none is
in the new commerce data or screen files. One is the intentional `as Href` in
`nextHref`, for routes whose generated types have not been refreshed yet. The functions are syntax-checked only — Deno
is not installed in this environment, so they have not been type-checked or
executed here.

### Sandbox test matrix

The local harness exercises database behaviour; it does not run the Edge
Functions or call PayPal. This is the split that still has to close:

| Scenario | Local evidence | Sandbox |
| --- | --- | --- |
| Two members, one paid seat | `paid seat race passed` | not run — needs two concurrent buyers on a capacity-2 event |
| Cancellation before / inside the refund cutoff | `verify-commerce` assertions | **PASS (before cutoff)** — run 3 refund; the inside-cutoff refusal is unproven live |
| Hold expiry versus an in-flight capture | `release/capture race passed` | **PASS (both halves)** — expiry: runs 1 and 5; seat retained past its hold while a capture is outstanding: run 2 |
| Interrupted return (browser closed after approval) | reconcile code path only | **PASS** — run 5: PayPal captures at approval, so the abandoned return is recovered as *confirmed* from provider state |
| Capture `COMPLETED`, `PENDING`, duplicate capture | validation code only | **PASS** — `COMPLETED` runs 3 and 5; `PENDING` run 2 (Payment Review); duplicate capture prevented by the checked write (no second capture attempted) |
| Card payment without a PayPal account | not modelled locally | **PASS (ticket, US buyer)** — run 6: guest card form, "Pay now as guest", capture and ticket; **buyer-country dependent** (a DO buyer is forced to open an account) |
| Duplicate webhook delivery | unique `(environment,event_id)` and idempotent finish; no execution | **PASS** — run 5: resend returned `202`, no second row, no reprocessing |
| Refund success and failure | local state transitions | **PASS (success)** — run 3 full refund; refund-*failure* (declined/refused) unproven live |
| Renewal, cancellation, month-end anchor | SQL periods only; `billingPeriod` never executed | **PASS (cancellation)** — run 5; a real second renewal needs a full billing month, so the anchor is proven by `scripts/check-membership.cjs` and the live period arithmetic only |
| Perk claim and single redemption | `claim/redeem` races passed | **refusals only** — run 5: the sandbox fence forbids perks, and no offers are approved; allow-cases stay local |
| ES/EN copy on iOS | `tsc` and lint only | **PASS on web** — run 5 verified all four surfaces in both languages; iOS unverified (no Xcode/simulator on this host) |

#### Sandbox run 1 — 2026-12-04 (preview origin)

Order creation and the expiry half of the hold lifecycle are now proven against
the real provider. Both the client and the server gates were open:
`EXPO_PUBLIC_COMMERCE_ENABLED=true`, `PAYMENTS_ENABLED=true`, and
`commerce_settings.purchases_enabled=true` on the `sandbox` row.

| Evidence | Result |
| --- | --- |
| Preview build reaching checkout | `https://commerce-preview.nomadalingo.pages.dev` rebuilt with `EXPO_PUBLIC_COMMERCE_ENABLED` **and** `EXPO_PUBLIC_COMMERCE_WEB_ORIGIN`; before that the client short-circuits and never calls the function |
| Signed-in buyer, fixture event page | `Pagar con PayPal` rendered only after `isCommerceWebsite` matched the exact preview origin |
| `POST /functions/v1/paypal-checkout` | `200`; request body was `{"action":"create","eventId":…}` — **no amount, currency or merchant in the client payload** |
| `payment_checkouts` row | `5c224dd1-26c0-47f8-93fb-8791aa72ee47`, `500` minor units `USD`, `paypal_order_id 20P87197CG6416021`, state `approval_pending`, hold `03:19:51Z → 03:34:51Z` |
| Approval URL | `https://www.sandbox.paypal.com/pay?token=20P87197CG6416021…` — sandbox host, reached by same-tab navigation |
| Expiry reconcile | `POST /functions/v1/paypal-reconcile` → `200 {"reconciled":1,"failed":0}` after the hold lapsed |
| Expiry result | checkout `approval_pending` → `expired`; event `rsvp_count 0`, `0` RSVPs, capacity `2` unchanged — no seat leaked |
| Buyer onboarding | `profiles` row completed (`Sandbox Buyer A`, `onboarded=true`, `adult_confirmed_at` set) so the fixture account behaves like a real member |

#### Sandbox run 2 — 2026-12-04 (approval, capture, webhooks)

A real sandbox buyer account was created from the developer dashboard (Personal,
US, `USD 5,000` balance, Verified) and its password rotated, which cleared the
login wall. Two purchases were then approved through the live sandbox UI.

| Evidence | Result |
| --- | --- |
| Approval path | `sandbox.paypal.com` → sign-in → review shows **`$5.00`** → Complete Purchase → redirect to `/payments/return?reference=…&token=…&PayerID=…` |
| Return page never confirms | the return URL renders `Pago pendiente` before any capture call; state is `payment_pending`, `confirmed_at` null |
| Capture call | `POST /functions/v1/paypal-checkout {"action":"capture","reference":…}` → `200`, body `{"state":"payment_pending"}` |
| Webhook delivery | 4 events persisted in `paypal_webhook_events`, every row `state=processed`, `attempts=0`: `CHECKOUT.ORDER.APPROVED` (`58803056WX4570038`), `PAYMENT.CAPTURE.PENDING` (`6JV06687DG452870U`), `CHECKOUT.ORDER.APPROVED` (`5AG01133TU342620W`), `PAYMENT.CAPTURE.PENDING` (`4CH42624W6889405F`) |
| Signature verification | every delivery was accepted and processed — an invalid payload still returns `503` and a missing signature `401` |
| Dedupe key | `(environment, event_id)` uniqueness held; no duplicate rows for the repeated order |
| Seat protection while a capture is outstanding | checkout `61b0c05f…` passed its hold (`03:58:39Z`) and reconcile at `03:59:17Z` deliberately left it `payment_pending` and kept the seat: `lock_checkout_capture` refuses to release once capture starts, so a paid seat is never resold |
| Second seat, card funding | Buyer B, second seat, Visa selected instead of the bank — still `PAYMENT.CAPTURE.PENDING` |

**PayPal returns `PENDING` for every capture in this sandbox**, with both the bank
and the Visa card as funding source, and for both orders. This is a sandbox
merchant/buyer trust condition, not an application fault: the order, the
approval, the capture call, the webhook verification and the state machine all
behaved as designed. A `COMPLETED` capture — and therefore the confirm, failure
and refund paths — needs the pending payment resolved on the merchant side, or a
buyer account that the sandbox does not hold for review.

Blocker reached inside the run: **no usable sandbox personal (buyer) account.**
PayPal rejected the sign-in at `sandbox.paypal.com` and returned the tab to the
email step, so order `20P87197CG6416021` was never approved. Nothing about the
application is implicated — the order, the hold and the expiry path all behaved
correctly. The matrix resumes when a sandbox buyer account can log in. In
particular, two sandbox `auth.users` rows were created by hand and needed
`instance_id`, `is_sso_user`/`is_anonymous` and empty-string token columns before
GoTrue would accept them; that is fixture hygiene, not product code.

#### Sandbox run 3 — 2026-12-04 (capture `COMPLETED`, refund, provider-event fix)

The merchant account's **`Payment Review`** switch was on, which is why every
capture in run 2 came back `PENDING`. With it off, a third fixture buyer
(`sandbox-buyer-c@nomadalingo.invalid`, registered in
`commerce_private.fixture_members`) bought the fixture ticket and the full money
path ran.

| Evidence | Result |
| --- | --- |
| Fixture fence on a non-fixture account | `demo4@nomadalingo.invalid` (real QA history) was refused with `409 sandbox_scope_violation`; the registry trigger also refuses an account with existing history (`fixture_has_history`). Sandbox purchases are unreachable for a real member. |
| Order creation | `POST paypal-checkout {"action":"create"}` → `200`, order `9PH23823TK968482S`, amount `USD 5.00` server-owned |
| Approval | `sandbox.paypal.com/pay?token=…` → review shows `$5.00` → **Pay** → `/payments/return?reference=…&token=…&PayerID=…` |
| Return page never confirms | the return URL rendered before any capture call; capture happens only on the explicit `Comprobar reserva`/capture path |
| Capture reaches `COMPLETED` | checkout `a989f26d-f1ff-4bf0-b114-68619176ee86` → `state=confirmed`, `paypal_capture_id=2NN09800K88607458`, `confirmed_at` 1.7 s after `capture_started_at` |
| Webhook `PAYMENT.CAPTURE.COMPLETED` | delivered, signature verified, `state=processed`, resource `2NN09800K88607458` |
| Seat becomes a ticket | `event_rsvps` row with `payment_checkout_id` set and `hold_expires_at=null`; `rsvp_count` 2→3 |
| Ticketing UI | `/my-events` shows `Confirmado · USD 5.00`, `Cancelar y solicitar reembolso`, and `Reservado` |
| Refund | `Cancelar y solicitar reembolso` → `Solicitar reembolso` → `200 {"state":"refunded"}`; `payment_refunds` row `completed`, `paypal_refund_id=0T244694GE043920A`; `refunded_minor=500`; seat released (`rsvp_count` 3→2); UI `Reembolsado · USD 5.00` |
| Refund webhook | `PAYMENT.CAPTURE.REFUNDED` delivered and now `state=processed` after the fix below |

**Defect found and fixed by this run.** A refund resource names the *refund*, not
the capture it reverses, so `applyProviderEvent` matched nothing: the
`PAYMENT.CAPTURE.REFUNDED` event sat in `retry` and — worse — an out-of-band
refund (issued in PayPal, or a chargeback) would never reach the checkout, so the
ticket would stay valid and the seat stay sold. Refund events now resolve the
capture through the resource `up` link, settle our own refunds through the refund
ledger (amount and currency re-verified), and flag `REVERSED`/`DECLINED`/`FAILED`
captures as `review_required` instead of passing silently. Covered by
`scripts/check-provider-events.cjs` (6 routing cases; fails without the fix),
redeployed as `paypal-webhook` v7 and `paypal-reconcile` v7 with
`paypal-checkout` v6 picking up the shared capture-status handling. The stuck
event then drained: worker returned `{"reconciled":3,"failed":0}`, `HTTP 200`.

#### Sandbox run 4 — 2026-12-04 (Club Pass creation, second defect)

| Evidence | Result |
| --- | --- |
| Plan terms re-read from PayPal | `GET /v1/billing/plans/P-1K097114XM1739615NMJABIQ` → `ACTIVE`, one `REGULAR` cycle, `MONTH`×1, `total_cycles 0`, `quantity_supported` absent, no taxes |
| First attempt | `POST paypal-membership {"action":"create"}` → `409 {"error":"invalid_money"}` |
| Root cause | PayPal serialises the price as **`"30.0"`** and the setup fee as **`"0.0"`**; `minor()` only accepted `\d+\.\d{2}`, so the plan could never pass re-validation and Club Pass was unsubscribable |
| Fix | `minor()` and the response `money` schema now read a plain decimal with 1–2 places and still refuse `5.001`, `5,00`, `-5.00`, `abc`; writing still emits fixed-width `30.00`. Covered by `scripts/check-money.cjs` (fails on the old parser) |
| Retry after deploy | `POST paypal-membership {"action":"create"}` → `200`, membership `b6333412-bc84-4de8-8f6c-f1c975257773`, subscription `I-D1PJ4372HAS5`, status `APPROVAL_PENDING`, approval URL issued |
| No paid period before payment | `club_paid_periods` count `0`; `/club-pass` shows `Sin período de membresía pagado vigente` |
| Approval step | **blocked in the sandbox UI**: the review page renders `You have $NaN.00 USD waiting!` and never paints the commit button (`xo-spinner` collapsed, no `Subscribe` action), so the subscription cannot be approved with this buyer account |

The `$NaN.00` banner is corrupt wallet data on the newly created sandbox buyer,
not an application fault: the subscription exists at PayPal with the correct
plan, amount and `custom_id`, and our side is waiting in `APPROVAL_PENDING`
exactly as designed. Approving it needs either that buyer's sandbox wallet
repaired or a different sandbox personal account.

#### Sandbox run 5 — 2026-12-04 (membership funded, third defect, cancellation)

The buyer approved the subscription anyway through the `Continue`/`OK` path, so
the Club Pass money path is now proven. Two provider behaviours were discovered
by running it, and both are fixed.

| Evidence | Result |
| --- | --- |
| Subscription funded | `I-D1PJ4372HAS5` → `ACTIVE`; `PAYMENT.SALE.COMPLETED` transaction `4AA406232L396472M`, `USD 30.00` |
| Paid period | `club_paid_periods` `2026-12-04 16:52:49Z → 2027-01-04 16:52:49Z`, `3000` minor units, `reversed_at` null |
| Membership UI | `/club-pass` → `Club Pass activo` · `Acceso pagado hasta: 4/1/2027` with `Actualizar estado de PayPal` / `Cancelar renovación` |
| **Defect: pending subscriptions broke the worker** | the worker returned `{"reconciled":2,"failed":2}`; both failures were `reconcileMembership` calls made while the subscription was `APPROVAL_PENDING` |
| Root cause, proved live | `GET /v1/billing/subscriptions/{id}/transactions` on an `APPROVAL_PENDING` subscription answers **`404 RESOURCE_NOT_FOUND` / `INVALID_RESOURCE_ID`** (debug id `f469268e8ef7a`). `paypal()` raises that as `paypal_http_404`, so every `BILLING.SUBSCRIPTION.CREATED` webhook returned `503` and every worker pass reported a failure for as long as a buyer sat on the approval page |
| Fix | pending subscriptions are no longer queried for transactions (nothing can have been charged before approval, and the setup fee is validated as zero at create); the transient 404 is tolerated **only** while the provider says `APPROVED`, because webhooks are unordered. A 404 on a started subscription still throws |
| Regression proof | `scripts/check-membership.cjs`, 7 cases; dropping either guard fails the suite (mutation-checked) |
| After deploy | `paypal-webhook` v9, `paypal-reconcile` v9, `paypal-membership` v7; the stuck `BILLING.SUBSCRIPTION.CREATED` drained to `processed`; worker `{"reconciled":3,"failed":0}`, `HTTP 200` |
| Duplicate delivery | a resent `PAYMENT.CAPTURE.REFUNDED` (`WH-5FD5100951258223W-…`, `202`) produced no second row and no reprocessing; the original stayed `processed` |
| Live entitlement refusals (buyer C) | `reserve_club_exchange` → `400 exchange_not_included`; `claim_club_perk` → `400 sandbox_perks_forbidden`; `redeem_club_perk` → `403 not_staff`; `club_available_offers` → `[]`. No `club_event_rules` or partner offers are approved, so these paths can only be exercised as refusals here; the allow cases are covered by `supabase/local/verify-commerce.sql` |
| **Cancellation** | `Cancelar renovación` → confirm sheet → `POST paypal-membership {"action":"cancel"}` → `200 {"status":"CANCELLED"}` |
| Provider state | `GET /v1/billing/subscriptions/I-D1PJ4372HAS5` → `CANCELLED`, `status_update_time 17:52:32Z`, `next_billing_time` gone |
| Webhook | `BILLING.SUBSCRIPTION.CANCELLED` (`WH-3T492861UM3164733-…`) delivered, verified, `processed` |
| Paid period survives cancellation | period still `reversed_at` null, ends `2027-01-04`; `commerce_private.current_period(buyer,'sandbox')` still returns `3e1541ba-…` |
| UI after cancellation | still `Club Pass activo` · `Acceso pagado hasta: 4/1/2027`; both management buttons removed; no duplicate subscribe button while a period is live |
| **Interrupted return** | approval completed at `sandbox.paypal.com`, then the `/payments/return?reference=…` navigation was aborted with CDP `Fetch.failRequest`, so the app never saw the redirect |
| Provider behaviour found | PayPal **captured on `Complete Purchase`**: order `0LG5260991534834B` → `COMPLETED`, capture `03H431918J2854620`, `USD 5.00`, `final_capture: true` — no capture call of ours was involved |
| Recovery without the return | `CHECKOUT.ORDER.APPROVED` and `PAYMENT.CAPTURE.COMPLETED` were delivered and `processed`; checkout `d9bc614c-b3d1-4802-a0e8-cb740ff0e07a` → `confirmed`, `paypal_capture_id=03H431918J2854620`, seat converted (`hold_expires_at` null, `rsvp_count` 2→3) |
| App sees the ticket | `/my-events` → `Confirmado · USD 5.00` although the return page never loaded: confirmation came from provider state, not the redirect |

**What the interrupted-return run changes.** Because this integration's PayPal
checkout captures at approval, an approved order can never expire — the money is
already taken. The correct recovery is therefore *confirm*, which is what
happened, from two independent sources (order webhook and capture webhook). The
expiry branch only applies to a checkout that was created and **never approved**,
which run 1 proved (`5c224dd1…` → `expired`, no seat leaked) and run 5 re-proved
with the current code (checkout `1dc530c6-ff74-44cf-b3d9-b159eb370372`, buyer D,
never approved).

| Expiry re-check | Result |
| --- | --- |
| Unapproved checkout | `1dc530c6-…` (buyer D, `5fb90059-…`, registered fixture member), hold `18:00Z → 18:15Z`, seat held (`rsvp_count` 4 of 6) |
| After the hold lapsed | worker → `{"reconciled":5,"failed":0}`, `HTTP 200`; checkout `expired` (`paypal_capture_id` and `confirmed_at` null); its `event_rsvps` row deleted; `rsvp_count` back to 3 |
| Order at PayPal | `2T274855M9694034L` still `PAYER_ACTION_REQUIRED` with no payments — never approved, no money |

**Copy check (web).** With the language switched to English, all four commerce
surfaces rendered their EN copy: `/club-pass` (`Club Pass active` · `Paid access
through: 1/4/2027`), the fixture event ticket card (`Confirmed · USD 5.00`,
`Cancel and request refund`), `/my-events` (`Tickets and payments`,
`Refunded · USD 5.00`) and `/payments/return` (`Your payment status`,
`Check booking`, `Open NómadaLingo`). The Spanish originals were re-read after
every state change above. **iOS is unverified**: this host has no Xcode and no
simulator, so the native-only hand-off strings (`Ver Club Pass en la web` /
`View Club Pass on website`) have never rendered.

### Not proven, and blockers

- **The money paths are now proven in the sandbox; two holes and one decision
  remain.** Runs 1–6 exercised approval, capture (`COMPLETED` and `PENDING`), the
  capture webhook, a full refund and its webhook, an **out-of-band merchant
  refund**, a funded subscription, cancellation (active and pending), hold
  expiry, an interrupted return, duplicate deliveries, and **a card payment by a
  buyer with no PayPal account**, each against the real API. Still unproven
  live: (1) a refund *inside* the cutoff and a provider-refused refund, (2)
  the perk/exchange *allow* cases (the sandbox fence forbids them by design and
  no offer is approved), and (3) a second renewal cycle (needs a full billing
  month). The decision is the Club Pass: PayPal Subscriptions has no
  card-without-account path, so the product model has to change or accept an
  account requirement.

#### Sandbox run 5 addendum — 2026-12-05 (merchant resolution, third fix, sandbox closed)

The run-2 `PENDING` captures were resolved from the merchant side with the
owner's logged-in session, which also closed the last money-state question.

| Evidence | Result |
| --- | --- |
| Held payments at PayPal | both run-2 captures showed **`Retenido`** (on hold) in the merchant transaction list since 2026-12-03; the new merchant UI offers *Reembolsar*, not accept/deny |
| Merchant refund (out-of-band) | `Reembolsar` on each held payment, full `$5.00` → refunds `8UK22611SE525110T` and `1V018630DM103843X` **`COMPLETED`**, PayPal fee credited (`$0.57` each); captures `6JV06687DG452870U` and `4CH42624W6889405F` now **`REFUNDED`** (verified over the REST API) |
| No money left the merchants | sandbox business balance shows the refunds as reversals; buyers A and B are made whole; nothing remains held at PayPal |
| **Out-of-band refund webhooks routed live** | `PAYMENT.CAPTURE.REFUNDED` for both refunds arrived with **no local refund-ledger row**; the `up`-link resolution found the captures and both checkouts moved to `review_required` — the designed staff-decision state, and the first live proof of that routing |
| **Defect found and fixed by this run** | the refund webhooks initially sat in `retry`: for a `PENDING` capture the provider capture ID had never been persisted, so the webhook's only handle back to the checkout matched nothing (the polling worker had recovered the checkouts instead). `reconcileOrder` now records `paypal_capture_id` for **every** capture status (never clobbering a known ID) |
| Regression proof | new `scripts/check-reconcile.cjs`, 5 cases: capture-ID persistence in the `PENDING` and refund/reversal branches, never-overwrite, `finish_checkout_capture` ownership for `COMPLETED`, and custom_id/amount/merchant identity refusals with no writes on mismatch. Mutation-verified both ways |
| Deployed | `paypal-checkout` v8, `paypal-webhook` v10, `paypal-reconcile` v10, `paypal-membership` v8; after a provider-truth backfill of the two capture IDs the stuck events drained to `processed` (worker `{"reconciled":4,"failed":0}`) |
| Residue by design | the two run-2 checkouts sit in `review_required` with their seats still held — "a seat that may have been paid is never auto-released: staff decide" — and the staff release tool for that state does not exist yet; they are tombstone-event rows |
| **Merchant password rotated** | the sandbox business password was an 8-character credential (visible via the developer dashboard's *Show*); rotated to a 16-character mixed-class value and **verified by logout + login**; the new value exists only in a `0600` temp file |
| **Sandbox switch closed** | `commerce_settings.purchases_enabled` → `false` for the `sandbox` row after the matrix (rollback: same statement with `true`). `PAYMENTS_ENABLED` stays `true` (sandbox-gated); the live path remains locked behind `PAYPAL_ENV=live` + `PAYPAL_LIVE_APPROVED` |
| Environment note | the agent's temp workspace was wiped by a server restart mid-run; the sandbox REST credential copy and the reconcile-secret copy were lost with it (authoritative values remain in Supabase Edge secrets). Manual worker invocations need the secret re-staged until the workflow is pushed |

#### Sandbox run 6 — 2026-12-05 (guest card, buyer-country split, subscription wall, cancellation fix)

The question this run had to answer: can a buyer pay **without a PayPal
account**? The answer is yes for a one-time ticket and no for the Club Pass
subscription, and the second half needs an owner decision.

| Evidence | Result |
| --- | --- |
| Merchant capability | the sandbox account setting *Pago como usuario no registrado* (`WAX`) is **`true`** — guest checkout was already enabled, not the missing piece |
| The missing piece | the order never asked for the card-first landing page; `paypal-checkout` **v9** now sends `landing_page:'GUEST_CHECKOUT'` inside `experience_context` (undeployed code was the gap, not the account) |
| Guest card form renders | checkout `c230eadc-46cd-4439-9376-7fb17dcb73cd`, order `26937728WD348791A` in a cookie-free browser → `$5.00` · *¿Tiene una cuenta de PayPal?* · **Pague con tarjeta de crédito** |
| **Buyer country decides the CTA** | billing country **DO**: the card form adds date of birth, ID type and national ID, and the only submit is **“Abrir cuenta y pagar ahora”** (`click_select_create_account_and_continue`) — account creation is forced. Switching the same form to **US** shows **“Pay now as guest”** (`click_select_continue_as_guest`) and no KYC fields |
| Guest card payment | US billing, sandbox card `4032039843660160` / `01/2028` / `731` → redirect `…/payments/return?reference=c230eadc-…&token=26937728WD348791A&PayerID=RKWA4VYUP3XRQ`; the page itself says approval does not confirm the ticket |
| Server capture | `POST action:"capture"` → `200 {"state":"confirmed"}`; capture `1JJ86993T0750870R`, amount `500` USD, `paypal_capture_id` stored on the checkout |
| Ticket issued | `event_rsvps` row for buyer D with `hold_expires_at` **null**; event `rsvp_count` **3 → 4**; checkouts `CHECKOUT.ORDER.APPROVED` and `PAYMENT.CAPTURE.COMPLETED` both `processed`, 0 attempts |
| The return page does not confirm | the guest browser had no site session, so the page offered *Iniciar sesión* while the server captured; the worker also captures non-expired `approval_pending` rows, so a closed tab is recovered (code path, not exercised live this run) |
| **Club Pass cannot be card-without-account** | subscription `8d72c373-…`, approval `BA-8XY396324A663913K` → `hermes?…&useraction=commit`, a *Log in to your PayPal account* wall with captcha and **no card or guest option**; the merchant settings page states guest checkout applies to buy-now, donations and cart buttons **“pero no para los botones de suscripciones”** |
| **Fourth defect found and fixed** | `cancel` on an `APPROVAL_PENDING` subscription returned `409 paypal_http_404`: PayPal has no cancel for a subscription that was never approved and keeps reporting `APPROVAL_PENDING`, so the one-open-subscription row could never close. `reconcileMembership` now applies a recorded cancellation request to a pending subscription locally (nothing can have been charged — the setup fee is validated as zero), and the cancel action tolerates exactly that 404. A stale approval reused after the request is recorded and raised as `cancellation_after_approval_requires_review` instead of silently resuming a renewal |
| Fix proven live | deployed `paypal-membership` **v10**, `paypal-webhook` **v11**, `paypal-reconcile` **v11**; a `status` call for `8d72c373-…` then returned **`CANCELLED`**, the row closed with `cancellation_requested_at` kept, and no open membership rows remain |
| Regression proof | `scripts/check-membership.cjs` is now **9 cases**, adding the pending-cancel close and the late-approval guard; all six offline suites pass and `tsc --noEmit` is clean |
| Sandbox switch | opened only for this window and **re-closed**: `commerce_settings.purchases_enabled` → `false` for `sandbox` (rollback: the same statement with `true`) |

**What this changes for the product.** Ticket buyers whose PayPal country offers
guest checkout can pay by card with no account; buyers in markets that force an
account (the DO test above) cannot. The Club Pass is worse: PayPal Subscriptions
has no guest/card path at all, so a member must hold a PayPal account to start
one. Closing that gap means a one-time annual pass through Orders v2 (where the
guest card path above already works), an account-required subscription (today's
behaviour), ACDC/vault billing on the merchant, or another provider — a pricing
and product-model decision that is an owner call, not an implementation detail.
- **The callback origin is decided.** `https://commerce-preview.nomadalingo.pages.dev`
  is the verified `OFFICIAL_WEB_ORIGIN`: it is the Edge secret, the origin
  `isCommerceWebsite` requires, and the origin the client build must carry as
  `EXPO_PUBLIC_COMMERCE_WEB_ORIGIN`. Until the apex cutover is approved, this
  preview origin is the only one that can transact.
- **The integration is deployed; the money is not.** All five Edge Functions are
  live, nine sandbox secrets are set, `club_plans` holds the sandbox plan and
  the `sandbox` settings row is open for the test window. Live payments stay
  unreachable because `PAYPAL_LIVE_APPROVED` is unset, and no live price,
  policy or partner offer has been entered.
- **`delete-account` now cancels subscriptions.** The payments-aware version (v3)
  is deployed and fails closed on `subscription_cancel_failed` or an environment
  mismatch, so an account cannot be deleted while a PayPal subscription is open.
- **The worker is not scheduled yet.** `PAYPAL_RECONCILE_SECRET` exists, so the
  function can be invoked by hand (that is how the expiry case was run), but
  `paypal-reconcile.yml` is still unpushed. A closed browser after approval can
  leave a capture unrecovered until it is.
- **Notification delivery is still the existing blocker.** A confirmed ticket
  enqueues `rsvp_confirmed`, and that outbox still has no running worker,
  Resend key or `MAIL_FROM`. A buyer would hold a valid ticket without the
  confirmation email.
- **Commercial inputs are missing.** No ticket prices, no included-session
  dates, no final refund/cancellation policy, and no approved partner offer.
  The staff screen can enter them, but publishing is an owner decision.
- **The screens are not all visually accepted.** The landing, the mobile ES and
  desktop EN layouts, `/club-pass` (purchase, active and cancelled states) and
  the signed-in fixture event page were inspected in the preview, and
  `/payments/return` rendered in run 5 with a confirmed reference. Owner
  acceptance is still pending for `/staff/commerce` and `/payments/[result]`.
- **Store positioning must be re-checked.** The design is physical event
  admission and in-person club benefits, sold on the website, with no digital
  content and no in-app purchase link. That is the basis for the physical
  goods/services treatment, but the current App Review and Google Play texts
  have not been read for this release; the requirements refresh in this
  document is still outstanding.

### Policy drafts still open

These are drafts, not approved terms, and they are shown to members only from
the per-event `payment_event_terms` row:

- refunds up to 24 hours before the start; no refund inside 24 hours unless the
  organizer cancels;
- a 15-minute checkout hold; the seat is not confirmed until capture;
- Club Pass renews monthly, no trial, no grace period, no rollover of the
  included exchange;
- the included exchange must fall inside the paid period;
- organizer cancellations refund every confirmed ticket and release every
  included exchange.

---

## Annual pass rework — 2026-12-05

The owner chose option (a) from the blocker below: the Club Pass is a **one-time
annual pass**, not a monthly subscription. US$300 charged once, a 12-month paid
period, and one included in-person exchange for each calendar month of that
period (12 per pass). No automatic renewal and no stored billing agreement, so
there is nothing for a member to cancel at PayPal.

### Built, applied and verified

- `20261205000000_club_annual_pass.sql` adds plan `kind`
  (`subscription` | `annual_pass`) and `duration_months`, membership
  `paypal_order_id` / `paypal_capture_id` / `hold_expires_at`, the per-month
  exchange index `club_one_exchange_per_month`, `begin_club_pass`,
  `fund_club_pass`, and a month-aware `reserve_club_exchange`. The rollback
  restores the per-period exchange shape.
- Applied to `ccbxqpsxfgqqrwpkofba` on 2026-12-05 with owner approval.
  Verified after apply: `club-pass-sandbox` is `annual_pass` /
  `duration_months = 12` / `amount_minor = 30000` / `USD` /
  `paypal_plan_id = null` and still approved; the new columns, indexes and both
  functions exist; `club_session_uses` had 0 rows to backfill.
- Edge Functions redeployed the same day: `paypal-membership` v11,
  `paypal-reconcile` v12, `paypal-webhook` v12. Every changed file was checked
  against the committed source by FNV-1a over UTF-8 bytes — membership
  `11800/887b43cf`, provider-events `4309/3bb22917`, membership index
  `6755/f49d124b`, reconcile index `5668/2f1793c2`, webhook index unchanged at
  `2741/50a7578e`. Probes: `paypal-membership` answers
  `409 authentication_required` without a token, `paypal-reconcile` answers
  `401` without `PAYPAL_RECONCILE_SECRET`.
- The plan is chosen server-side as the single approved `annual_pass` row for
  the environment; two would raise `plan_ambiguous` rather than guess a price.
- Local proof, all green: `scripts/db-local.sh` (full and `--rollback`), 17
  membership cases, 7 provider-event cases, and the money, reconcile, website
  and auth-return suites, plus `tsc --noEmit`.

### Not proven — the honest boundary

- **No annual pass has been purchased in sandbox.** `purchases_enabled` is
  still `false`. Buyer D's stored session expired without a refresh token, and
  the project offers only Apple/Google or OTP sign-in; the helper that minted
  fixture sessions is the `410` stub. A password was supplied, but Supabase
  answers `invalid_credentials` while `auth.users.encrypted_password` is set and
  the address is confirmed — so the value does not match. The account becomes
  reachable again after an owner password reset in Authentication → Users, or
  from a pasted session token.
- **The deployed website is still the previous client.** The Pages bundle at
  `https://commerce-preview.nomadalingo.pages.dev` contains no
  `paypal_order_id` / `annual_pass` code, so its `/club-pass` cannot drive an
  annual-pass order. Wiring that path needs a web redeploy, which would ship
  this working tree; it has not been done.
- **No exchange allowance can be exercised live.** `club_event_rules` is empty,
  and the only sandbox event (`c450b6b8-…`, `language_exchange`, 2027-01-03)
  has no approved rule, so `reserve_club_exchange` refuses every attempt.
- **A reported capture is not in this project.** On 2026-12-06 a sandbox
  capture `3SC31951FG9922236` and refund `69R79426YD1746326` were reported as
  having activated and then expired a pass automatically. Neither id exists in
  `paypal_webhook_events`, `payment_checkouts` or `club_memberships`, and the
  newest webhook here is 2026-12-05 19:28:17Z (`BILLING.SUBSCRIPTION.CREATED`,
  which predates the `paypal-membership` v11 deploy at 20:58:12Z). Until those
  ids are found in this project, the annual pass stays unproven and this record
  must not cite them.

---

## Card payments for Dominican buyers — 2026-12-06

The requirement: a buyer in the Dominican Republic must be able to pay by debit
or credit card **without creating a PayPal account**.

PayPal cannot meet it. This is a documented country limitation, not a
configuration mistake:

- PayPal Expanded Checkout — hosted card fields, the product that accepts a
  card with no PayPal account — is available in **37 merchant countries**.
  The published list is AU, AT, BE, BG, CA, CN, CY, CZ, DK, EE, FI, FR, DE, GR,
  HK, HU, IE, IT, JP, LV, LI, LT, LU, MT, MX, NL, NO, PL, PT, RO, SG, SK, SI,
  ES, SE, GB, US. **The Dominican Republic (DO) is not on it.** Source:
  `developer.paypal.com/expanded/eligibility`, read 2026-12-06.
- What this repo ships does not attempt card fields. It creates Orders v2
  orders with `payment_source.paypal` and relies on PayPal's guest card
  checkout, which is granted per buyer country and eligibility. In this
  project's own sandbox a DO buyer was forced to create an account — the same
  behaviour already recorded in the 2026-12-05 blocker row.

The options, none of which is an implementation detail:

| Option | What it commits us to | State |
| --- | --- | --- |
| (a) A Dominican acquirer's hosted checkout (Azul, Cardnet, Tilopay) beside PayPal | A merchant account in DO; a second provider adapter (hosted page, signed webhook, refunds, 3DS); a `provider` column on `payment_checkouts` instead of PayPal-only columns. Only path that satisfies the requirement as written. | Not started — needs the owner's commercial decision |
| (b) A merchant entity in a supported country | Business, tax and merchant-of-record change; the app is unchanged. | Owner decision, outside engineering scope |
| (c) PayPal only, and say so | No code change; the UI must state that DO buyers need a PayPal account. Requirement not met. | Available today |

No code was written for (a) or (b): both change who takes the money, which is
an owner call under `AGENTS.md` §5. The database shape is already per-checkout
(`payment_checkouts` holds order, capture and refund ids per row), so a second
provider is a column and a branch, not a rewrite.

### Owner's choice — 2026-12-06

The owner wants the card option **inside the standard PayPal checkout**, not
Expanded Checkout. That is already what the code asks for, and this is worth
recording because it rules the request side out:

- Orders v2 `payment_source.paypal.experience_context.landing_page` accepts
  `LOGIN`, `GUEST_CHECKOUT`, `NO_PREFERENCE` and a deprecated `BILLING`.
- The schema describes `GUEST_CHECKOUT` as “redirected to a page to enter
  credit or debit card and other relevant billing information required to
  complete the purchase”, and `BILLING` as “DEPRECATED — please use
  GUEST_CHECKOUT. All implementations of BILLING will be routed to
  GUEST_CHECKOUT”.
- Both `paypal-checkout` and `paypal-membership` send `GUEST_CHECKOUT` with
  `user_action: PAY_NOW`.

So no parameter change can turn the card form on: PayPal decides whether to
serve it, from the merchant account (country, and whether guest payments are
allowed on it) and from the buyer's country. With a DO merchant account or a DO
buyer, the login page is the documented behaviour, not a bug in this repo.

What would settle it, in order: confirm the sandbox business account's country
and its guest-payment setting, then open one approval URL as a fresh buyer with
a DO billing address and record whether the page shows card fields at all.
Until that observation exists, “PayPal can do this for DO” is an assumption, and
the production rollout stays on hold as the owner already decided.

### Closed — 2026-12-06

All three reads are done and the question is answered **no** for this merchant.
Evidence in `docs/payment-evidence.md` §2.2–2.4:

- **Sandbox merchant**: country DO, account id `Q687UR8DKMF66`, no guest-payment
  switch anywhere in the sandbox merchant UI or the developer dashboard.
- **Clean-profile observation**: opening the `GUEST_CHECKOUT` approval URL with
  no PayPal session shows “Pay with PayPal”, email, password, **Log In** and
  **Create an Account**. No card form, no card mention.
- **Live merchant**: a Dominican individual business account on Banco de
  Reservas de la República Dominicana — so the 37-country card limitation applies
  to production, not just to the sandbox.
- **The code is not the problem**: `experience_context.landing_page` accepts
  `GUEST_CHECKOUT` and both functions already send it.

Therefore the card-without-account requirement cannot be met by a change in this
repository. It stays an owner decision between options (a), (b) and (c) above.
Option (c) also constrains the copy: until another provider exists, the purchase
surfaces must not promise card payment to a buyer without a PayPal account.

The same session found one new go-live blocker and closed an old one:

- **New, then fixed — the live REST app `nomadalingo` had no webhook.**
  Created 2026-12-03, credentials present, zero webhooks: live captures would
  have arrived only via the reconcile worker, with no signature-verified event
  row and no notice of an out-of-band refund or reversal. **Created 2026-12-06**
  in the same session: id `5TU43368P0024061G` at
  `https://ccbxqpsxfgqqrwpkofba.supabase.co/functions/v1/paypal-webhook` with the
  same 24 event types as sandbox; post-save verification in
  `docs/payment-evidence.md` §2.3. Remaining: store that id as the live
  project's `PAYPAL_WEBHOOK_ID` — an owner action on live secrets, not
  automatable from here.
- **Closed — webhook coverage.** The sandbox app listens to 24 event types
  covering every prefix the handler routes; the eight that have fired were all
  processed. No gap (evidence §2.3).
- **Corrected — the two `review_required` checkouts.** They are not a stuck
  `Payment Review` state: a `PENDING` capture later completed and was refunded at
  PayPal, and the reconcile pass moved the checkout to the staff-decision state
  by design. The gap is the missing staff surface to resolve that state (§2.4).

### Staging verified — 2026-12-06

The owner reported the suite green on `kaomvtrzmdzpbqjevaqq`; the read-only
queries in `docs/payment-evidence.md` were then run against that project. What
is proven now, with ids:

- **The annual pass is a one-time capture, not a subscription.** Capture
  `3SC31951FG9922236` on order `0UE91297LX698822S`, membership
  `2d1eb6d0-b3b3-4d4b-aaf4-2306d347c0f7` → `EXPIRED`, `paypal_subscription_id`
  null. That is the Orders v2 shape the owner chose.
- **Funding:** period created 2026-12-06 17:14:48, 30000 USD minor, 12 months,
  ending 2027-12-06 17:14:48, then `reversed_at` 17:17:50.357.
- **The webhook chain ran.** `PAYMENT.CAPTURE.COMPLETED` received 17:15:06.821,
  processed 17:15:12.376. `PAYMENT.CAPTURE.REFUNDED` (`69R79426YD1746326`)
  received 17:17:47.841, processed 17:17:50.947 — the membership went `EXPIRED`
  about three seconds later. 16 webhook rows, **0 retries**.
- **The refund was issued at PayPal, not in the app**, so there is no
  `payment_refunds` row for `69R79426YD1746326`; the app's job was to notice it
  and reverse the period, which it did. The two `payment_refunds` rows that do
  exist are ticket refunds (state `completed`, 1000 minor in total), and the four
  checkouts break down as 1 confirmed, 2 refunded, 1 cancelled.
- **A live pass also exists:** membership `a242ba91-7fca-417e-8bc0-f0df948ce127`
  `ACTIVE`, capture `58A793381D2785638`, funded period ending 2027-12-06
  17:57:30. `commerce_settings` is `sandbox` with `purchases_enabled = true`, and
  `club_plans` holds the single approved `club-pass-sandbox` row.
- **The staging schema is the live schema.** Fingerprinted object by object
  against both `ccbxqpsxfgqqrwpkofba` and a local replay of the repository: same
  33 tables, 306 columns, 44 policies, 117 triggers, 197 constraints, 90 indexes,
  14 enum types and 142 function bodies. Evidence and method in
  `docs/environments.md` §3.4.

What this does **not** settle: the sandbox test used PayPal's own payer
experience, so it says nothing about Dominican card eligibility (below), and it
was driven with sandbox fixtures rather than a real buyer.

---

## Visual previews — 2026-12-06

Owner-authorised preview-only uploads from `79e63b3`, using the existing main
Supabase project and unchanged login. **Sandbox purchases are enabled on the
website only**; nothing can sell inside the app or native build.

| Surface | URL |
| --- | --- |
| Landing + website checkout | `https://commerce-preview.nomadalingo.pages.dev` (deployment `854f5b31`) |
| Member app (Expo web) | `https://nomadalingoapp--3vqztpzzb4.expo.app` |
| Staff dashboard | `https://commerce-preview.nomadalingo.pages.dev/staff` |

`commerce_settings` is `sandbox` / `purchases_enabled = true` (opened
2026-12-06, rollback in `docs/environments.md` §4.4); `PAYPAL_ENV` remains
`sandbox` and the live secrets are still unset, so no real money can move. Both
hosts serve a bundle that matches `dist-preview` byte-for-byte, with
`commerceEnabled` compiled to `true` and the main backend embedded. The
functions' CORS/return origin is the preview alias, confirmed by preflight.

Draftbit is removed: `preview/draftbit` and both `draftbit-working-*` branches
were deleted locally and on `origin`; the GitHub App uninstall is the owner's
remaining step (`docs/draftbit.md`). `main` stays `e250db2`.

Signed-out renders verified (website shows the sandbox notice and the pass
price; app shows the website handoff and no purchase button). Routes `/`,
`/events`, `/club-pass`, `/staff`, `/event/c450b6b8-…` return 200. TypeScript
and Expo Doctor pass; lint and the Uniwind dark-theme warnings are unchanged.
An actual sandbox capture is **not** yet tested — it needs an owner login and a
sandbox buyer. Full evidence: `docs/preview-2026-12-06.md`.

## Identifiers and records

| Item | Value |
| --- | --- |
| Apple app ID | `6828139449` |
| EAS project ID | `6f82340f-78e3-4f89-9273-2feb038a1053` |
| EAS build ID (production) | `645b6795-0e5e-4f62-a804-fea3bc03b770` (1.0, build 7) |
| Build number / version | 7 / 1.0.0 (1.0, `READY_FOR_SALE`); 2.0 not built |
| App Store submission ID | `5ec00ea5-0f9d-4349-a0d3-709244994419` (1.0) |
| Play release / track | none — no Android release exists |
| Live URL | `https://nomadalingoapp.expo.app` |
| Release timestamp | 1.0 live; 2.0 not released |
| PayPal sandbox app | `NomadaLingo Staging` → `kaomvtrzmdzpbqjevaqq`; webhook `2WK42264R7150071H`, 24 event types |
| PayPal live app | `nomadalingo` (created 2026-12-03) → `ccbxqpsxfgqqrwpkofba`; webhook `5TU43368P0024061G` (created 2026-12-06), same 24 event types |

---

## Blockers

| Date | Blocker | Owner action required | Status |
| --- | --- | --- | --- |
| 2026-12-02 | Paid tickets and Club Pass are built and locally proven but **no PayPal request has ever executed**: no sandbox client id/secret, merchant id, webhook id or plan id. `OFFICIAL_WEB_ORIGIN` is decided: `https://nomadalingoapp.expo.app` (the brand domain returned Cloudflare 522). The four migrations are applied; the plan seed and every Edge secret are not. | Create the PayPal sandbox app, product/plan and webhook (dashboard-only: no API creates a REST app); add the Edge secrets; seed `club_plans`; run the sandbox smoke test in the new payment section. No live payment until that passes and `PAYPAL_LIVE_APPROVED=true` is set deliberately. | OPEN |
| 2026-12-02 | The four payment migrations are **applied and verified** on `ccbxqpsxfgqqrwpkofba` (`payment_ledger`, `payment_seats`, `club_benefits`, `commerce_recovery`), one at a time with a verification query after each. `commerce_settings` is `sandbox` / `purchases_enabled = false`; `club_plans` is empty. Rollback files exist and pass the local harness. | Seed the sandbox plan with a real PayPal plan id and `approved_at`, deploy the functions, then set `purchases_enabled = true` only after the sandbox test passes. Export payment rows before any rollback after real sales. | RESOLVED |
| 2026-12-02 | Payment recovery is unscheduled: `.github/workflows/paypal-reconcile.yml` is written but not pushed, and `PAYPAL_RECONCILE_SECRET` does not exist. A closed browser after approval can leave a capture unrecovered. | Push the workflow, add the secret, and confirm one manual run returns 200/207 before enabling purchases. **2026-12-05:** the secret now exists and manual invocations work (`{"reconciled":…,"failed":0}`); only pushing the workflow remains. | OPEN |
| 2026-12-05 | **The Club Pass cannot be bought without a PayPal account.** Proven live twice over: a subscription's approval page is a login wall with no card or guest option, and the merchant settings page states guest checkout does not apply to subscription buttons. Ticket buyers are only partly covered too — guest card is offered per buyer country (US yes, DO forced to create an account). | Owner decides the product model before Gate 5 metadata is written: (a) one-time annual pass via Orders v2, where the guest card path already works, (b) keep the account-required subscription, (c) ACDC/vault billing, or (d) another provider. Changing pricing or the subscription model is an owner call, not an implementation change. **2026-12-05:** the owner chose the one-time annual pass via Orders v2, where the guest card path already works; built, applied and deployed — see “Annual pass rework”. | RESOLVED |
| 2026-12-05 | The annual pass is deployed but **unproven against PayPal**: no capture has executed, because a buyer session cannot be obtained. Buyer D's stored token expired without a refresh token, sign-in is Apple/Google or OTP only, the session helper is the `410` stub, and the supplied password returns `invalid_credentials` although the account has a password set and a confirmed address. Separately, the live Pages bundle is the previous client (no `annual_pass` code), so the website's own button cannot start the order, and `club_event_rules` is empty so no exchange allowance can be reserved. | Reset buyer D's password in the dashboard (or paste a session token), then run create → PayPal guest card → return → capture and verify `ACTIVE` plus a 12-month period; seed one approved sandbox rule to prove `allowance_used` and release-on-cancel. A web redeploy is a separate decision because it ships the working tree. | OPEN |
| 2026-12-06 | **Dominican buyers cannot pay by card through PayPal without an account.** Expanded Checkout (hosted card fields) covers 37 merchant countries and DO is not one; the shipped integration therefore depends on PayPal guest checkout, which in sandbox forced a DO buyer to create an account. | Owner picks a path: (a) add a DO acquirer's hosted checkout (Azul, Cardnet, Tilopay) as the card provider, (b) take payments through a merchant entity in a supported country, or (c) ship PayPal-only and state the account requirement in the UI. (a) and (b) change who takes the money, so neither is started. **2026-12-06:** owner chose the card option inside the standard PayPal checkout. The code already requests it (`landing_page: GUEST_CHECKOUT`, the non-deprecated value that means “card entry page”); whatever remains is PayPal's eligibility decision. **Measured the same day (§2 of `docs/payment-evidence.md`):** the REST app `NomadaLingo Staging` is bound to sandbox business account `sb-47wide…@business.example.com`, whose country is **DO** (`Q687UR8DKMF66`, verified); that account has **no guest-payments setting at all** — its settings are Payment Review and Negative Testing — so there is no switch left to flip; and a PayPal-session-free profile opened on our checkout shows only “Pay with PayPal”, Email, Password, Log In, **Create an Account**, with no card mention. The one $5 payment that looked like a card guest is `payment_source.paypal` with an `account_id`, i.e. an account, not a card. (a), (b) or (c) is now a pure product decision. | OPEN |
| 2026-12-06 | Live and staging have **identical schemas** (measured object by object) but **different migration histories**: live holds 22 CLI versions and no `notification_dispatch` row although every object it creates is present; staging holds 23; the repository holds 23 hand-written versions that were never applied anywhere. `db push` therefore sees every file as unapplied against both projects and would try to re-apply all 23. | Approved and repaired 2026-12-06: staging `a7f9e327…` → `ece183e9…`, live 22 `02fbfb4e…` → 23 `ece183e9…`, both now the repository's 23 versions. Bookkeeping only — the other 12 fingerprint classes were byte-identical before and after on both projects, measured with the same SQL. Evidence: `docs/environments.md` §3.5. | RESOLVED |
| 2026-12-06 | The sandbox payer cannot answer the Dominican card question, and two inputs that would are still unrecorded: the sandbox business account's **country** and its **guest-payment setting**. Guest card entry is granted per buyer country and per merchant configuration, and a browser with a signed-in PayPal session reports "card unavailable" identically to a genuinely ineligible buyer. | **Resolved 2026-12-06 from the developer dashboard, which the owner signed in to.** Country: **DO** — read twice, in the accounts table and on the account page (`Q687UR8DKMF66`, verified, USD balance). Guest-payment setting: **does not exist** on this account; its only settings are Payment Review and Negative Testing, so the classic "payPal account optional" toggle is not exposed in either dashboard. The PayPal MCP cannot do this — its ten tools are invoices, payment links, disputes and transaction search — which is now written into `docs/payment-evidence.md` §2. The remaining card observation needs a fresh order and is tracked in the row above. | RESOLVED |
| 2026-12-06 | The live annual-pass price was unset: live had no plan row, and `club_plans` is what fixes the price the store metadata and paywall must state. | Owner set it at **USD 300 per year (30000 minor)**. Inserted as `club-pass-live` (`kind='annual_pass'`, `duration_months=12`, `paypal_plan_id` null, `approved_at` 2026-12-06 20:30:16Z). Measured: `club_plans` carries no trigger and no policy, so the row lands ahead of the purchase switch without weakening it; a live membership or checkout still raises `commerce_disabled_or_wrong_environment` while `commerce_settings` is `sandbox` / `purchases_enabled=false`. | RESOLVED |
| 2026-12-06 | Production still carries the sandbox commerce history from the single-project phase: `commerce_settings` is the one sandbox singleton, `club_plans` holds `club-pass-sandbox`, and there are 8 sandbox checkouts (2 `review_required`), 2 cancelled sandbox memberships, 1 paid period, 1 completed refund, 19 sandbox webhooks, 4 fixture members, 1 fixture event — plus a **sandbox $5 `payment_event_terms` row on the real event** `c450b6b8-b0c6-498f-ae9a-b08bbf63c458`. | Residue **kept as history, delete nothing** (decided 2026-12-06): the audit trail is worth more than a clean table and `guard_commerce_row` keeps the scopes apart. The live plan price is recorded (`club-pass-live`, 30000 minor, 12 months, `approved_at` set) and is inert — `commerce_settings` stays `sandbox` (the purchase switch was later opened for the preview; see the preview row below), so `guard_commerce_environment` refuses any live membership or checkout. Still to do at go-live: flip the singleton, add live `payment_event_terms` for the real event (the $5 sandbox row is not a live price) and live `club_event_rules`. Sequence in `docs/environments.md` §4.4. | OPEN |
| 2026-12-06 | The live REST app `nomadalingo` existed since 2026-12-03 with **zero webhooks**: a live capture would have reached the app only through the reconcile worker — no signature-verified `paypal_webhook_events` row, and no notice of an out-of-band refund or reversal. | **Created 2026-12-06** in the developer dashboard: webhook `5TU43368P0024061G` → `https://ccbxqpsxfgqqrwpkofba.supabase.co/functions/v1/paypal-webhook`, the same 24 event types as the sandbox app; read back from the table and confirmed, and the app's feature toggles verified unchanged by the save. Empty-body POST to the URL returns 503 (function deployed, payload unverified), matching staging. | RESOLVED |
| 2026-12-06 | The live project's PayPal secrets are not set, so the live webhook cannot verify signatures and a live order cannot be created: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` (live app `nomadalingo`), `PAYPAL_WEBHOOK_ID` (`5TU43368P0024061G`), `PAYPAL_ENV=live`, and `PAYPAL_MERCHANT_ID` — which is not shown in either dashboard and must be read from `GET /v1/identity/oauth2/userinfo` once the credentials exist. | Owner action on live secrets (§5 hard stop; names only here). After they are set, verify in order: the function answers a sandbox-shaped request, `purchases_enabled` still 0, then the runbook's first live capture with `PAYMENTS_ENABLED` and `PAYPAL_LIVE_APPROVED` set deliberately. | OPEN |
| 2026-12-06 | Preview round two needed sandbox checkout usable on the landing page while the app remains non-selling, and Draftbit removed entirely. | Owner approved **sandbox only**. `commerce_settings` → `sandbox` / `purchases_enabled = true` (rollback: the same update with `false`, then rebuild with the flag off). Both previews rebuilt with `EXPO_PUBLIC_COMMERCE_ENABLED=true` and `EXPO_PUBLIC_COMMERCE_WEB_ORIGIN=https://commerce-preview.nomadalingo.pages.dev` using `expo export --clear` (a cached Metro transform silently kept the old value). The server already matches: `OFFICIAL_WEB_ORIGIN` equals the preview alias (CORS preflight) and `PAYMENTS_ENABLED` is true (anon probe passes `assertPaymentsEnabled` and stops at `authentication_required`). The switch is project-wide, but the public site has no deployment and native refuses every purchase, so nothing sells outside the preview. Draftbit: `preview/draftbit` + both `draftbit-working-*` deleted locally and on `origin`; the GitHub App uninstall is the owner's step (`docs/draftbit.md`). Evidence: `docs/preview-2026-12-06.md`. | RESOLVED |

| 2026-12-02 | Commercial inputs for the paid scope are missing: no ticket prices, no included-session dates, no approved refund/cancellation policy, no approved partner offer. | Owner supplies prices, included session dates and final policy; approves each partner's written offer before publication. Staff can enter them at `/staff/commerce`. | OPEN |
| 2026-12-02 | Prototype QA fixtures and demo2's temporary owner access remain in production; the test also changed one original attendance timestamp/checker. | Approve narrowly scoped removal of 3 opt-ins, 2 added attendance rows and the demo2 owner role, plus restoration of the original attendance metadata documented above. Then verify counts, metrics and the staff guard. | OPEN |
| 2026-11-18 | Supabase project `ccbxqpsxfgqqrwpkofba` was `INACTIVE`; restore refused by the free-plan limit ("ernestoho (2 project limit)"). Auth, RSVP and messaging were down for all live users. | Resolved by the owner from the dashboard. Verified: `ACTIVE_HEALTHY`, auth `200`, 8 profiles / 3 events / 1 RSVP intact. Standing risk: free-plan inactivity pause recurs without a Pro plan or scheduled activity. | RESOLVED |
| 2026-11-18 | 2.0 event model needs a decision on public vs invite-only club events before the first migration. | Owner decided: public-only at launch, with `visibility` (`public` / `unlisted` / `invite_only`) modelled now so the club tier is a policy change, not a schema rewrite. | RESOLVED |
| 2026-11-18 | EU storefronts report `TRADER_STATUS_NOT_PROVIDED` (inherited from 1.0). | Declare trader status in App Store Connect → Business → Agreements. | OPEN |
| 2026-11-19 | The three 2.0 migrations were verified locally but not on the hosted project, so Explore, the event page and the public page had no tables to read. | Approved and applied one at a time to `ccbxqpsxfgqqrwpkofba` with verification after each. Additive only; no drops, no renames, no data deleted. Follow-up probe (inside `begin … rollback`, DB byte-identical after) covered the final-seat race, waitlist promotion, notification enqueue, member refusal of `event_roster` (`42501`) and owner access. | RESOLVED |
| 2026-11-19 | Bootstrap gap: the project had **0** admin rows, so the `staff_roles` backfill created no owner and `grant_staff_role` had no one who could call it. | Seeded `jenventurag@gmail.com` (`3320beff-8f2a-472b-bf00-b261e588f0b1`) and `junior.ho@gmail.com` (`6ebfbe9a-cc80-48ed-accd-f0d1fa9a4fba`) as `owner`; `is_owner()` probe returns true for both. | RESOLVED |
| 2026-11-18 | Four 1.0 creative assets are `WAITING_FOR_REVIEW` in submission `5ec00ea5-0f9d-4349-a0d3-709244994419`. | No action needed unless Apple rejects; re-check before the 2.0 submission. | WATCH |
| 2026-11-24 | **Nothing delivers the outbox yet.** The worker, the queue contract and the dispatch migration are live on `ccbxqpsxfgqqrwpkofba`, and `.github/workflows/notify.yml` is written but **not pushed**. Three repository secrets do not exist (`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `MAIL_FROM`), so the scheduled job would skip with a warning. The one pending row is a `rsvp_confirmed` for `Cowork y café` on 21 Nov, from a member who no longer holds a seat — the worker marks it `skipped` / `event_past`, so the first real run sends nothing. | Before the pilot: (1) create a Resend key and verify the sending domain; (2) add the three secrets to the repository; (3) push the branch so the schedule starts; (4) confirm one real send and one real skip in the run log. Steps 1–2 are hard stops. | OPEN |
| 2026-11-24 | The 24-hour reminder (`20261124000200_event_reminders.sql`) and the waitlist hold window (`20261124000300_waitlist_hold.sql`) are built and proven locally but **not applied**. Two notification promises remain unbuilt: the 2 h same-day reminder, and post-event introductions (`introduction` has no enqueuer and no copy). | **Applied 2026-11-28** with owner approval, hold first (reminders reads its column): `waitlist_hold` then `event_reminders`, both verified after apply. Holds can now be created, so the sweep (`expire_waitlist_holds`) must be called by the worker before real promotions exist — the sequencing rule still stands, tracked in the delivery blocker below. | RESOLVED |
| 2026-11-26 | Maestro Cloud is authenticated but the account is **not provisioned to run flows**. `run_on_cloud` returns: "Your Maestro Cloud account is not ready to run flows on cloud devices… your free trial has not started (or has expired)". The binary is no longer the obstacle: build `1f825d48-1a9c-4287-8b47-586d41c822ed` (commit `543e04b`, simulator profile, iOS) finished with 0 errors and is staged as a 29 MB `.zip`. | **Dropped 2026-11-28.** Maestro Cloud was the only piece requiring the paid trial, and the CLI on a free GitHub `macos-latest` runner does the same job: boot a 6.9" simulator, install the EAS simulator build, drive with `maestro test`, screenshot with `simctl`. Four runs completed that way (17 min each, zero Apple credentials, zero paid minutes — the repo is public, so macOS minutes are free). No trial was started. | RESOLVED |
| 2026-11-24 | Gate 2's device-only checks cannot run in this environment: `xcodebuild` is unavailable (Command Line Tools only), there is no Android SDK, and the repo has no `ios/` or `android/` directory. | **Unblocked 2026-11-28** by the EAS-simulator + GitHub-runner pipeline (`.github/workflows/ios-capture-v2.yml`): safe areas are now proven on a notched 6.9" device and the runs found three real UI defects (fixed at `c67e26a`). Keyboard-on-forms, 200% text, accessibility labels and console-error capture still need a dedicated pass on the same pipeline; tracked as open items in Gate 2, not as a blocker. | RESOLVED |
| 2026-11-28 | Temporary capture state is live in production: `screenshot-login-temp` deployed as v4 (mints OTPs, `verify_jwt: false`) and 8 throwaway accounts `demo2`–`demo9@nomadalingo.invalid` seeded with display names, RSVPs, a waitlist row and two conversations, plus 5 pilot events they attend. | After the capture cycle ends: delete the 8 accounts (cascades their RSVPs, waitlist row, requests, conversations and messages), re-deploy `screenshot-login-temp` as the 410 stub, and re-check Explore/People for stray rows. The 5 seeded events stay published as the real pilot calendar unless the owner says otherwise. | WATCH |
| 2026-12-04 | The OTP helper was re-enabled as v9 for the PayPal sandbox matrix and used to sign in fixture buyers; it also created two new accounts (`sandbox-buyer-c`, `sandbox-buyer-d`), both registered in `commerce_private.fixture_members`. Buyer D's checkout expired unused; buyer C holds a confirmed (then refunded) ticket, a funded and then cancelled Club Pass, and a paid period through 2027-01-04. | Matrix complete: the helper is again the 410 stub (v10, verified `410 Gone`), and the local sandbox payer/session files were deleted. Residue for the cleanup round: the two new fixture accounts, their `fixture_members` rows, and buyer C's paid period. Deleting accounts is destructive and needs explicit approval. | RESOLVED (helper) / WATCH (residue) |
| 2026-11-24 | Supabase advisors flag `function_search_path_mutable` on `has_blocked_terms`, and `authenticated_security_definer_function_executable` across the RPCs. | Gate 6: pin `search_path` on that function. The `security definer` grants are intentional for the staff RPCs, which each re-check the caller's role — review them one by one and record the reasoning rather than blanket-revoking. | WATCH |

---

## Post-launch

- [ ] Store page returns 200 in every intended storefront
- [ ] Availability = intended territories, `contentStatuses: AVAILABLE`
- [ ] Clean-device install from the store works
- [ ] Core loop works from the store build (link → RSVP → check-in → follow-up)
- [ ] Waitlist promotion verified in production with a real cancellation
- [ ] Pilot dashboard shows unique weekly check-ins, conversion, repeat, introductions
- [ ] Handover sent: live link, next-release steps, known limitations
