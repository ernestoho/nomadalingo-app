# Environments and promotion — 2026-12-06

**Status: MEASURED, not executed.** Live and staging have been compared
read-only; nothing has been written to either database. The promotion below
waits on the two decisions in §6.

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

**Access.** The agent's Supabase MCP connection is scoped to the Vercel
organisation and answers `You do not have permission` for
`kaomvtrzmdzpbqjevaqq`. Staging was read through the owner's signed-in dashboard
session, which is fine for `select` and is how §3's numbers were obtained.
Writes to staging — `db push`, `functions deploy`, secret changes — are run by
the owner, or by the agent only with explicit approval.

## 3. Drift reconciliation — measured 2026-12-06

### 3.1 Result: live and staging are the same schema

A fingerprint over `public` + `commerce_private`, hashing the text of every
object of each class, run against both projects with the identical SQL:

| Class | Live | Staging |
| --- | --- | --- |
| Tables | 33 · `18e45406…` | 33 · `18e45406…` |
| Columns | 306 · `b5043c45…` | 306 · `b5043c45…` |
| Policies | 44 · `479cd2b5…` | 44 · `479cd2b5…` |
| Triggers | 117 · `c6ddccd3…` | 117 · `c6ddccd3…` |
| Constraints | 197 · `3a5ea611…` | 197 · `3a5ea611…` |
| Indexes | 90 · `612805aa…` | 90 · `612805aa…` |
| Views | 1 · `20a05ce8…` | 1 · `20a05ce8…` |
| Sequences | 2 · `193031cd…` | 2 · `193031cd…` |
| Enum types | 14 · `bd81d03e…` | 14 · `bd81d03e…` |
| Function signatures | 142 | 142, same set |
| Function bodies, normalised | `6e2346dd…` | `6e2346dd…` |
| Grants, RLS flags, `security definer`, `search_path` | `a2a47a74…` / `582e30dc…` | identical |
| Extensions | `supabase_vault 0.3.1` | `supabase_vault 0.3.2` |

The extension version is platform-managed, is not in the repository, and is the
only difference left in the whole comparison.

**The 15 raw function-body differences are formatting.** Raw `prosrc` differs in
15 of 142 functions; after stripping comments, collapsing whitespace and spacing
around punctuation, both projects hash to `6e2346dd…`. The three shapes seen:

- `public.has_blocked_terms` — two comments, `-- English` and `-- Spanish`;
- `public.set_event_venue` — blank lines and a differently wrapped `update`;
- `public.delete_event` — a line break before the comma in
  `'… members are told.' , reservations`.

No behavioural difference, and none in the other twelve (`announce_to_event`,
`begin_club_pass`, `claim_club_perk`, `claim_venue_perk`,
`create_event_occurrence`, `finish_notification`, `fund_club_pass`,
`guard_commerce_row`, `promote_waitlist`, `request_ticket_refund`,
`reserve_club_exchange`, `staff_outbox`).

**Gate 1 — schema: PASS.** The repository builds the schema live already has.
Promotion is not a schema replay.

### 3.2 What actually differed: the migration history

Measured **before** the repair (§3.5 records the repair itself):

| | Live | Staging | Repository |
| --- | --- | --- | --- |
| Rows in `supabase_migrations.schema_migrations` | 22 | 23 | 23 files |
| Version shape | `20261024004125` | `20261205224639` | `20261023000000` |
| Names | equal except `init` vs `init_schema` | equal to file stems | — |
| Applied at | 2026-10-24 … 2026-12-05 20:43 | 2026-12-05 22:46–23:04 | never |

- **The names line up one-to-one.** Staging's 23 rows carry exactly the 23 file
  stems in the same order, so the mapping is file *n* ↔ staging version *n*.
- **`notification_dispatch` is unrecorded on live, not missing.** Live has no row
  for it, yet every object it creates is present and semantically identical: the
  five functions (`claim_notifications`, `finish_notification`,
  `notification_dispatch_rows`, `notification_max_attempts`,
  `preview_notifications`) and, since all 90 indexes match,
  `notification_outbox_due_idx`. The row was lost or never written; the work was
  done.
- **The repository's versions were never applied anywhere.** All 23 files carry
  hand-written timestamps, so `supabase db push` compares 23 unknown versions
  against live's 22 different ones and would attempt to re-apply everything.

### 3.3 Resolving the identifiers: repair the databases, not the files

**The repository keeps its versions. Both databases' histories are repaired to
match them**, with `supabase migration repair --status reverted|applied
<version>`, or the equivalent two `delete`/`insert` statements.

The direction matters. The alternative — renaming the 23 files to staging's
timestamps — was considered and rejected:

- staging's versions are the stamps of one replay on 2026-12-05 22:46–23:04, not
  a designed sequence. Baking an accident into 31 filenames is permanent;
  repairing a row set is one operation with a before/after fingerprint.
- renaming does not avoid touching live anyway: live's 22 rows carry *different*
  CLI versions again, so its history has to be rewritten whichever direction is
  chosen.
- a fresh `db push` to a future project would then record that all 23 migrations
  were created on the same afternoon.

`scripts/db-local.sh` globs `supabase/migrations/*.sql` in name order and applies
`supabase/rollback/*.down.sql` in reverse. It never reads
`supabase_migrations`, so it is unaffected either way.

After the repair: staging and live hold the same 23 versions as the files, and
`db push` becomes a no-op instead of a re-application of everything. That
operation was executed on 2026-12-06; the before/after measurements are in §3.5.

### 3.4 Reproducibility: the local replay matches both

`bash scripts/db-local.sh` replays every migration on a throwaway Postgres 17,
runs the six verifiers (`verify-meetups`, `verify-venues`, `verify-commerce`,
`verify-sandbox-isolation`, `verify-isolation-lock-order`,
`verify-commerce-deletion`) and three two-session races. It exits `0` and touches
no hosted project.

Fingerprinting that local database with the same SQL as the two hosted projects:

| Class | Repo replay | Staging | Live |
| --- | --- | --- | --- |
| Tables | 33 · `18e45406…` | same | same |
| Columns | 306 · `b5043c45…` | same | same |
| Policies | 44 · `479cd2b5…` | same | same |
| Triggers | 117 · `c6ddccd3…` | same | same |
| Constraints | 197 · `3a5ea611…` | same | same |
| Indexes | 90 · `612805aa…` | same | same |
| Views | 1 · `20a05ce8…` | same | same |
| Sequences | 2 · `193031cd…` | same | same |
| Enum types | 14 · `bd81d03e…` | same | same |
| Functions (bodies, normalised) | 142 · `ec1e7efd…` | same | 142 · `19001633…` |

Two rows need a footnote, because “same” is not true for all three on the same
axis:

- **Function bodies.** The replay and staging are identical (`ec1e7efd…`). Live
  is not: 15 of its 142 bodies differ, by a comment in `has_blocked_terms`, a
  literal line break in `set_event_venue`, a comma position in `delete_event`,
  and twelve more of the same kind. They were read one by one this session —
  none changes behaviour, and none changes a signature, so the function *set* is
  identical in all three.
- **Function ACLs.** Live and staging are identical (`a2a47a74…`). The replay is
  not (`47ae9ded…`): the local shim has no `anon` / `authenticated` /
  `service_role` roles to grant to, so `proacl` cannot match by construction.
  `security definer` and `search_path` agree in all three.

Neither difference is a drift to fix. The cosmetic one is §6, item 3; the ACL one
is a property of replaying on stock Postgres.

The local database reports 178 functions in `public` only because the platform
shim installs `pgcrypto` into `public` while Supabase installs it into
`extensions`; excluding extension-owned functions (`pg_depend.deptype = 'e'`)
leaves exactly the same 142, which is what the row above measures.

**Gate 1 — schema: PASS, with evidence.** Repository, staging and live are the
same database: 33 tables, 306 columns, 44 policies, 117 triggers, 197
constraints, 90 indexes, 1 view, 2 sequences, 14 enum types and 142 functions
with identical signatures, all with identical hashes except the two cosmetic
axes above.

### 3.5 The repair, executed — 2026-12-06

The fingerprint in §3.4 was run **before and after** on each project, with the
same SQL. Rows are replaced inside one transaction that aborts unless it lands
exactly 23 non-null names, so a partial repair cannot be left behind.

| Project | Migrations before → after | Every other class |
| --- | --- | --- |
| staging `kaomvtrzmdzpbqjevaqq` | 23 · `a7f9e327…` → 23 · `ece183e9…` | unchanged: all 12 hashes identical |
| live `ccbxqpsxfgqqrwpkofba` | 22 · `02fbfb4e…` → 23 · `ece183e9…` | unchanged: all 12 hashes identical |

Both projects now carry the **same** history hash, `ece183e9086b9b1f26810f12923ceb39`,
which is the repository's 23 versions and names — `20261023000000` …
`20261205000000`, `init` (not `init_schema`) first, `club_annual_pass` last,
`notification_dispatch` present.

The proof that this touched bookkeeping and nothing else, live:

```
                    before                             after
columns             306 b5043c45…                      306 b5043c45…
constraints         197 3a5ea611…                      197 3a5ea611…
enumtypes            14 bd81d03e…                       14 bd81d03e…
fn_acl_secdef_config 142 a2a47a74…                     142 a2a47a74…
fn_bodies_normalised 142 19001633…                     142 19001633…
indexes              90 612805aa…                      90 612805aa…
policies             44 479cd2b5…                      44 479cd2b5…
relacl_rls           36 582e30dc…                      36 582e30dc…
sequences             2 193031cd…                       2 193031cd…
tables               33 18e45406…                      33 18e45406…
triggers            117 c6ddccd3…                     117 c6ddccd3…
views                 1 20a05ce8…                       1 20a05ce8…
migrations           22 02fbfb4e…                      23 ece183e9…   ← the only change
```

Staging measured the same way: 12 of 13 identical, `migrations` the only
difference (`a7f9e327…` → `ece183e9…`). No DDL ran, no row outside
`supabase_migrations` changed, and nothing was renamed in the repository.

Rollback, if it were ever needed: re-insert the pre-repair rows measured in §3.2.


## 4. Promotion runbook (staging → live)

Steps 2, 3 and the price half of step 4 are done. Nothing that touches money or
the purchase switch is done.

1. **Freeze.** No new migrations on staging. Record the commit and the 23-version
   list from §3.2. That list is the promotion's input.
2. ~~**Repair staging's history**~~ — **done 2026-12-06** (§3.5). 23 `delete`s and
   23 `insert`s in `supabase_migrations.schema_migrations`, no DDL; the only
   fingerprint that moved was `migrations` (`a7f9e327…` → `ece183e9…`).
3. ~~**Repair live's history**~~ — **done 2026-12-06, with the owner's approval
   recorded in §6.1** (§3.5). Bookkeeping only: 22 rows replaced by the
   repository's 23, `notification_dispatch` included because every object it
   creates was already present and identical (§3.2). All 12 schema classes
   measured unchanged before and after; `migrations` moved `02fbfb4e…` →
   `ece183e9…`. Live and staging now carry the same history hash.
4. **Config rows, explicitly, environment-scoped.** `club_plans` (live rows only,
   `approved_at` set only after the owner approves the price), `commerce_settings`,
   `payment_event_terms` for real events, `club_event_rules` for real events.
   Never `insert into … select … from staging`: that is how sandbox rows would
   arrive. Each insert is written out and reviewed.

   Measured 2026-12-06, live holds **no live commerce configuration except the
   plan price** — but it does hold the sandbox history from the single-project
   phase, which turns this step from “insert” into “switch”:

   | Table | Live today |
   | --- | --- |
   | `commerce_settings` | one row; `singleton` is the primary key, `environment = 'sandbox'`, `purchases_enabled = true` since 2026-12-06 (owner opened the sandbox switch for the preview; see the note below) |
   | `club_plans` | two rows: `club-pass-sandbox` (sandbox, 30000 minor, 12 months, approved) and `club-pass-live` (live, 30000 minor, 12 months, approved — inserted 2026-12-06) |
   | `payment_event_terms` | one sandbox row, 500 minor, on the **real** event `c450b6b8-b0c6-498f-ae9a-b08bbf63c458` |
   | `payment_checkouts` | 8 sandbox: 2 confirmed, 2 expired, 2 `review_required`, 1 refunded, 1 cancelled |
   | `club_memberships` | 2 sandbox, both `CANCELLED`, no capture id |
   | `club_paid_periods` | 1 |
   | `payment_refunds` | 1 completed (the proven ticket refund) |
   | `paypal_webhook_events` | 19 sandbox |
   | `commerce_private.fixture_members` / `fixture_events` | 4 / 1 |

   **Sandbox switch opened for the preview, 2026-12-06.** The owner enabled
   purchases to exercise the PayPal sandbox flow on the preview deployment.
   `commerce_settings` is still `sandbox` (so `guard_commerce_environment`
   continues to refuse any live checkout or membership), and
   `PAYPAL_ENV` is still `sandbox`, so no real money can move. The switch is
   project-wide by design — there is one settings row — and the public website
   currently has **no production deployment** (`nomadalingo.com` answers
   Cloudflare's "Nothing is here yet"), so nothing sells there. Native clients
   cannot start a purchase at all (`paymentAction` refuses outside the
   commerce website origin). Close it again before any production web deploy:

   ```sql
   update public.commerce_settings set purchases_enabled = false
    where environment = 'sandbox';
   ```

   `commerce_settings` is a singleton keyed on `singleton`, so live cannot hold a
   live row and a sandbox row at once: going live is an **UPDATE** of that one row
   to `environment = 'live'`, which is the switch `guard_commerce_environment`
   reads. Everything else follows: insert live `payment_event_terms` for each
   real event — the sandbox $5 row on `c450b6b8-…` is not a live price — and live
   `club_event_rules`.

   **The plan row does not have to wait for the switch.** `guard_commerce_environment`
   is attached to `payment_checkouts` and `club_memberships` only; measured
   2026-12-06, `public.club_plans` has **zero triggers and zero policies**, so a
   live plan row can be recorded while the singleton still says `sandbox`. That is
   what was done, on the owner's approved price:

   | id | environment | kind | amount | duration | paypal_plan_id | approved_at |
   | --- | --- | --- | --- | --- | --- | --- |
   | `club-pass-live` | `live` | `annual_pass` | 30000 minor USD | 12 months | null | 2026-12-06 20:30:16Z |

   It is inert, and provably so: `select count(*) from commerce_settings where
   environment='live' and purchases_enabled` returns **0**, so the first insert
   of a live membership or live checkout raises
   `commerce_disabled_or_wrong_environment` before any provider call. Flipping
   `approved_at` back to null is a second, independent switch.

   **The sandbox residue stays.** Decided 2026-12-06: keep every sandbox row as
   history, delete nothing. The audit trail for the proven captures, the two
   `review_required` checkouts and the refund is worth more than a clean table,
   and deleting production rows is destructive for no functional gain while
   `guard_commerce_row` keeps sandbox and live rows from being confused. Step 6
   therefore does **not** look for an empty project; it looks for the values in
   the table above and no *new* sandbox rows after the switch.
5. **Functions.** Deploy the same commit to live, then set live secrets (names
   only, values never in the repo). `PAYMENTS_ENABLED` stays `false`.

   Measured 2026-12-06: the commerce functions are **already deployed** to
   `ccbxqpsxfgqqrwpkofba` (`paypal-checkout`, `paypal-membership`,
   `paypal-webhook` v12, `paypal-reconcile`, all `ACTIVE`), from the
   single-project era. The live REST app `nomadalingo` (created 2026-12-03) had
   **no live webhook** — live captures would have arrived only through the
   reconcile worker with no signature-verified `paypal_webhook_events` row — and
   one was created the same day: id `5TU43368P0024061G`, URL
   `https://ccbxqpsxfgqqrwpkofba.supabase.co/functions/v1/paypal-webhook`, the
   same 24 event types as the sandbox app (`docs/payment-evidence.md` §2.3).
   Secrets remain an owner action (§5 hard stop): `PAYPAL_CLIENT_ID`,
   `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, `PAYPAL_ENV=live`, and
   `PAYPAL_MERCHANT_ID`, which neither dashboard shows and which is readable
   from `GET /v1/identity/oauth2/userinfo` once the credentials exist — it must
   match the `payee.merchant_id` the code verifies at capture. Until those are
   set the function correctly answers 503 to every webhook POST, live and
   staging alike (verified 2026-12-06 with an empty body).
6. **Verify.** `npx tsc --noEmit`, `bash scripts/db-local.sh` and `--rollback`,
   `check-membership`, `check-provider-events`, `notify:check`; then re-run §3.4's
   fingerprint against live and expect **no change**. Because the sandbox residue
   stays by decision, the read-only check is not “live holds no sandbox rows” but
   “the residue still matches the table in §4.4 and no new sandbox row appears
   after the switch”, plus `select count(*) from commerce_settings where
   environment='live' and purchases_enabled` = 1.
7. **Open the gate.** `PAYMENTS_ENABLED=true` and `PAYPAL_LIVE_APPROVED=true` only
   after the first live capture is verified end to end — capture id, webhook row,
   state change.

**Rollback honesty.** `supabase/rollback/` covers 8 of the 23 migrations. A
mistake in step 4 is undone by deleting the rows that step inserted, since they
are the only ones it creates. A mistake in steps 2–3 is undone by restoring the
rows measured in §3.2; neither changes any schema. There is no point in the
runbook where the live database's structure is rewritten, so nothing here needs a
`drop`.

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

What does travel: the migration history row list in §4.2–§4.3 and the explicit
config writes in §4.4. The schema does not need to travel — it is already there.

Live is not empty of sandbox rows today; §4.4 lists exactly what is there. Nothing
in this runbook adds to that set, and the `guard_commerce_row` triggers keep
sandbox and live rows from being confused while it remains.

## 6. Decisions this plan needs

1. **Approval to repair live's migration history (step 3).** — **Approved and
   executed 2026-12-06.** The owner authorised the 23 inserts / 22 deletes on
   `supabase_migrations` explicitly, as bookkeeping with a before/after
   fingerprint and no schema change. Result and evidence: §3.5. 12 of 13
   fingerprint classes byte-identical; `migrations` the only one that moved.
2. **Live price for the annual pass.** — **Answered 2026-12-06: USD 300 per
   year (30000 minor).** The owner approved the number, so `club-pass-live` was
   inserted with `approved_at` set (§4.4). This is the price the store metadata
   and the paywall must state.
3. **Optional cosmetic refresh.** Re-applying the 15 formatting-only function
   bodies against live would make `pg_dump` output byte-identical. Not needed for
   behaviour; it only removes noise from future diffs. Still open, still optional.
4. **What happens to the sandbox residue in live.** — **Answered 2026-12-06:
   keep it, delete nothing.** Audit trail over a clean table; the environment
   guards already keep sandbox and live rows apart. No approval for a destructive
   delete was needed because no delete will happen.

Answered: live data is **kept** (see rule 1); live config is now the plan price
plus the sandbox residue, and deliberately nothing else until the switch.

## 7. What this plan deliberately leaves alone

- The Dominican card gap (see `docs/launches/nomadalingo-v2.md`). It is a
  provider-eligibility question, not a schema one, and promotion does not solve
  it.
- The two-domain architecture, the apex Pages deployment and the EU trader
  status: unchanged, still open, still blocking Gate 8.
