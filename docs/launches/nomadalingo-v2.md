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
| 2 | Development & implementation | IN_PROGRESS | Schema + local contract harness committed at `fef3a79`; member app at `7331f4a`; content, confirmations and the comfort-level field at `45e5338`, `83419e4`, `66c9ee8`; dashboard at `051159f`; staff communications at `54a6356`; notification delivery worker (`lib/notifications.ts`, `scripts/send-notifications.mjs`, dispatch migration) at the commit named below. **All seven 2.0 migrations are now applied** to `ccbxqpsxfgqqrwpkofba`: the dispatch one on 2026-11-24, and on 2026-11-28 with approval `20261124000300_waitlist_hold.sql` (adds `event_rsvps.hold_expires_at`, `event_rsvps_hold_idx`, `claim_event_seat`, `confirm_event_seat`, `promote_waitlist`, `waitlist_hold_window`, `waitlist_hold_deadline`, `expire_waitlist_holds` — PostgREST probe went `400 column does not exist` → `200`) and `20261124000200_event_reminders.sql` (`success: true`). Remaining before this phase closes: the three delivery secrets, a running worker (`notify.yml` still not pushed), and check-in capture proven against a live event. **Sponsor-release scope (2026-11-30):** venue categories, sponsor offers with bilingual terms, single-use perk codes and profile photos exist as two migrations (`20261130000000_venues_sponsors.sql`, `20261130000100_profile_photos.sql`) plus local contract tests, on branch `feat/venues-sponsors-photos`. Verified against the local harness only — **not applied to production** (approval required). Member and dashboard screens are in progress. **Both migrations applied to production 2026-11-30 with approval**, after the rollback was written and exercised (`bash scripts/db-local.sh --rollback` restores the 1.0 shape, including `venues_public_read` at `using (true)`). Post-apply snapshot unchanged: 17 profiles, 11 events, 38 RSVPs, 2 waitlist, 4 conversations, 16 messages, 4 venues; `avatars` private with a 512 KB cap; `venue_claims` empty. Member surfaces built and verified on the web preview at `430×932`: venue directory (`app/venues/index.tsx`), venue detail with directions and the meetups at that venue (`app/venues/[id].tsx`), a venue entry card on Explore, and photo add / replace / remove in edit-profile. Remaining on this phase: the dashboard's venue, sponsor and redeem surfaces; a sponsored venue to exercise the offer UI (needs the owner's real partner and terms); and the owner's confirmation of each venue's category. **2026-12-01:** the five venues are seeded in production (Corales Coworking, Bávaro Cowork, Terraza Cap Cana, PYHEX \| Work, Spotcast Café) with bilingual offers and terms; Bávaro Cowork and Terraza Cap Cana are live partners, the other three hidden. The offer UI renders and was captured. `/staff/venues` adds publish/partner toggles, a create/edit form, delete, and the redeem box with the member code list; the meetup screen adds venue linking and delete. Claim → redeem → second redeem refused was exercised end to end against production as a real member and the owner, then the test claim was deleted. **Still open on this phase:** OTA publishing from the dashboard (expo-updates is not installed in 1.0, so no shipped binary can take an update — this needs a new build plus an authorised backend call). **Categories finalised 2026-12-01** on the owner's word: Coworking El Cortecito → cowork, Marina Cap Cana → network ("social club networking"), Café Terraza and Playa Bávaro stay social. The dashboard was then verified in a signed-in browser as the owner at desktop and phone widths: metrics, the redeem box, the directory with publish/partner toggles, the create/edit form, and the meetup's venue-link panel (hidden venues greyed out with the reason) and delete panel (blocked while reservations exist). Captures in `preview/07`–`09`. Next step, on the owner's instruction: they test the changes on the web preview before any build is started. | 2026-12-01 |
| 3 | UI/UX QA | IN_PROGRESS | Member web walkthrough at 430×932 and 360×780, ES and EN, against production data; dashboard walkthrough at 1280×1000 and 390×844 on all six routes (see Gate 2). **Device evidence added 2026-11-28:** three capture runs on an EAS simulator build (iPhone 17 Pro Max, iOS 26.2, 6.9", 1320×2868) driving the real app against production data — safe areas now proven on a notched device, and the runs found three real defects, fixed at `c67e26a`: My Events ordered by booking date (3 Dec above 28 Nov), language chips rendering raw ISO codes (`es`/`en`) on profile/people/post-event, and the public share page drawing its brand bar under the status bar. Runs: `46103383021` (17m, 2 flow failures), `46180065802` (17m, 1 flaky tab tap), `46182938109` (17m, 1 anchored-matcher failure — screenshot correct). Still unproven on device: keyboard on every form, 200% text, accessibility-inspector labels, console-error capture. | 2026-11-28 |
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

---

## Blockers

| Date | Blocker | Owner action required | Status |
| --- | --- | --- | --- |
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
