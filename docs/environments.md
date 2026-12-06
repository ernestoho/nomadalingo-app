# Environments and promotion — plan, 2026-12-06

**Status: PLAN.** Nothing in this document has been executed. No schema, Edge
Function, secret or project setting has changed. It exists so the move from
staging to `nomadalingo` is reviewable instead of improvised.

## 1. Topology

| Environment | Project | Role | Payments |
| --- | --- | --- | --- |
| Local | `nomadalingo` via `scripts/db-local.sh` | replays every migration on a throwaway Postgres | none |
| Staging | `kaomvtrzmdzpbqjevaqq` | feature development, all sandbox payments, all test data | sandbox |
| Live | `ccbxqpsxfgqqrwpkofba` | 1.0 in production | live, gated by `PAYMENTS_ENABLED` + `PAYPAL_LIVE_APPROVED` |

Two rules carry the whole plan:

1. **Code moves forward through migration files. Data never moves forward.**
2. **The live project holds no sandbox rows at all.** Test identities, checkout
   rows, webhook payloads and fixture registries stay in staging permanently.

Rule 2 is stricter than what the repo was built for.
`20261203000000_sandbox_isolation.sql` assumes one project holding both
environments, with `commerce_private.fixture_events` / `fixture_members`
marking what is fake and triggers refusing to attach sandbox rows to real
events. With a dedicated staging project that machinery does not disappear —
it stays as local-test proof and defence in depth — but the operating rule
becomes absolute: production never receives a sandbox row, so the isolation
triggers never have to fire there.

## 2. What “connect the branch to this Supabase” means

Three things, none of them a GitHub button:

**a. The app builds against staging.** Expo reads `.env` / `.env.local`, both
gitignored. Working against staging means a `.env.local` holding:

```text
EXPO_PUBLIC_SUPABASE_URL=https://kaomvtrzmdzpbqjevaqq.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable key, from get_publishable_keys>
EXPO_PUBLIC_COMMERCE_ENABLED=false
EXPO_PUBLIC_COMMERCE_WEB_ORIGIN=https://commerce-preview.nomadalingo.pages.dev
```

`EXPO_PUBLIC_*` values are public by construction (they ship inside the bundle
and are protected by RLS), but they stay out of git anyway: the repository
documents *which* variables exist, never their values.

**b. Edge Functions deploy to staging.**

```sh
npx supabase link --project-ref kaomvtrzmdzpbqjevaqq   # writes supabase/.temp/, gitignored
npx supabase functions deploy paypal-membership paypal-checkout paypal-webhook paypal-reconcile
```

**c. Migrations apply to staging first.** `npx supabase db push` against the
linked project. Staging is where a migration is allowed to be wrong.

**Note on Supabase's own GitHub integration / preview branches.** That is a
different feature: the platform creates a throwaway database branch per pull
request, on paid plans, from a *linked* project. It is not needed here — a
dedicated staging project already is the long-lived sandbox, and preview
branches would add cost and another set of secrets that rotate for every PR.
Do not enable it without a separate decision.

**Blocker:** the agent's Supabase connection is scoped to a different
organisation and answers `You do not have permission` for
`kaomvtrzmdzpbqjevaqq`. Either the owner runs the three commands above, or
access is granted. The rest of this plan needs only two read-only outputs, which
the owner can paste.

## 3. Drift reconciliation — before any promotion

A database is not portable until the repository can reproduce it. Staging has
been edited by hand at least once, so this is not a formality.

**Measured on 2026-12-06 — the two lists do not share identifiers.** The live
project's `supabase_migrations.schema_migrations` holds 22 rows with
CLI-generated versions (`20261024004125 init_schema`,
`20261205204316 club_annual_pass`). The repository holds 23 files with
hand-written versions (`20261023000000_init.sql`,
`20261205000000_club_annual_pass.sql`). Consequently:

- a naive “diff the lists” reconciliation reports 100% mismatch;
- `npx supabase db push` compares by version string, so against the live project
  it would attempt to apply all 23 files again;
- the counts differ by one, so at least one file's applied identity is not
  obvious from names alone and has to be established file by file.

1. **Applied versions in staging.**
   ```sql
   select version, name from supabase_migrations.schema_migrations order by version;
   ```
2. **Build the mapping.** For each repository file, name the applied version it
   corresponds to, proven by the objects it creates — not by the name. Any
   applied version with no file is drift made in the dashboard; any file with no
   applied version is either unapplied or a duplicate.
3. **Schema diff, not just versions.** From a machine that is linked to staging:
   ```sh
   npx supabase db diff --linked --schema public,commerce_private -f drift.sql
   ```
   Anything it reports is a change made in the dashboard that no commit
   describes.
4. **Prove the repo reproduces staging.** `bash scripts/db-local.sh`, then
   compare a schema-only dump of the local database against a schema-only dump
   of staging (`pg_dump --schema-only`), ignoring the roles and extensions
   Supabase manages.

**Gate: zero unexplained differences.** Until then the honest statement is “the
repository builds *a* schema, not staging's schema”.

**Resolving the identifier mismatch.** Once §3 proves schema equality, rename
the repository files to the applied versions — `20261205000000_club_annual_pass.sql`
becomes `20261205204316_club_annual_pass.sql`, and the rollback file follows.
That makes the CLI agree with the database permanently, and it is preferable to
inserting baseline rows into `schema_migrations`, which would leave the
repository lying about what runs where. Renaming must happen in one commit that
touches no SQL.

## 4. Promotion runbook (staging → live)

1. **Freeze.** No new migrations on staging; record the exact staging commit and
   the version list from §3.1. This is the promotion's input.
2. **Reconcile** until §3 passes.
3. **Apply the missing versions to live, in order.** They are additive;
   `supabase/rollback/` covers 8 of the 23. Say the rest out loud: the 15
   earliest have no rollback file, so a bad promotion there is forward-fixed,
   not reverted. That is exactly why steps 1–2 exist. Use `supabase db push`
   only after §3's rename has landed; before that the CLI sees every file as
   unapplied.
4. **Config rows, explicitly, environment-scoped.** `club_plans` (live rows only,
   `approved_at` set only after the owner approves the price), `commerce_settings`,
   `payment_event_terms` for real events, `club_event_rules` for real events.
   Never `insert into … select … from staging`: that is how sandbox rows would
   arrive. Each insert is written out and reviewed.
   Measured on 2026-12-06, the live project holds **no live configuration yet**:
   `club_plans` has one row (`club-pass-sandbox`, `environment = 'sandbox'`), and
   `commerce_settings` is the sandbox singleton with `purchases_enabled = false`.
   So this step creates rows rather than reconciling them — which makes it
   reviewable, and also means the live plan row is the one that sets the live
   price.
5. **Functions.** Deploy the same commit to live, then set live secrets (names
   only, values never in the repo). `PAYMENTS_ENABLED` stays `false`.
6. **Verify.** `npx tsc --noEmit`, `bash scripts/db-local.sh` (and
   `--rollback`), `check-membership`, `check-provider-events`, `notify:check`,
   plus read-only queries against live confirming no sandbox rows exist.
7. **Open the gate.** `PAYMENTS_ENABLED=true` and `PAYPAL_LIVE_APPROVED=true`
   only after the first live capture is verified end to end — capture id,
   webhook row, state change.

## 5. What never travels

`auth.users`, `auth.identities`, sessions; `profiles`; `club_memberships`,
`club_paid_periods`, `club_session_uses`, `club_perk_claims`;
`payment_checkouts`, `payment_refunds`, `paypal_webhook_events`; sandbox
`payment_event_terms`; `events`, `venues`, `event_rsvps`, `event_waitlist`,
`event_attendance`, `event_staff`, `event_series`, `venue_claims`,
`venue_offer_claims`; `messages`, `conversations`, `chat_requests`,
`notification_outbox`, `audit_log`, `reports`, `blocks`;
`commerce_private.fixture_events`, `commerce_private.fixture_members`; storage
objects.

What does travel: schema, functions, grants, policies, triggers, and the
explicit config insert list in §4.4.

## 6. Decisions this plan needs

1. **Access** — owner runs §2's three commands and pastes §3.1's output, or
   grants the agent access to the project.
2. **Live data** — the plan assumes *keep live data, add schema*: real members,
   events and history are untouched. A wipe-and-restore from staging is a
   destructive production operation and needs its own explicit approval, not
   this plan.
3. **Existing live config** — answered 2026-12-06: there is none. `club_plans`
   holds only `club-pass-sandbox` (`environment = 'sandbox'`) and
   `commerce_settings` is the sandbox singleton with `purchases_enabled = false`.
   Promotion creates live rows; it does not reconcile them.

## 7. What this plan deliberately leaves alone

- The Dominican card gap (see `docs/launches/nomadalingo-v2.md`). It is a
  provider-eligibility question, not a schema one, and promotion does not solve
  it.
- The two-domain architecture, the apex Pages deployment and the EU trader
  status: unchanged, still open, still blocking Gate 8.
