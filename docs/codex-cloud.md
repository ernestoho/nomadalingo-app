# Continuing this work in Codex Cloud

This file is the handoff. `AGENTS.md` at the repo root is the contract Codex
reads on every task; this page is the environment and the pick-up point.

Read in this order: `AGENTS.md` → `docs/agent-operating-rules.md` →
`docs/launches/nomadalingo-v2.md` (the source of truth for phases, gates and
blockers) → the topic doc for whatever the task is.

---

## 1. Branch

Work lives on `feat/paypal-tickets-club-pass`, which is 13 commits ahead of
`main` and 0 behind. `main` is the shipped 1.0 line.

- Point the Codex environment at `feat/paypal-tickets-club-pass`.
- Merging to `main` is a production change: it needs the owner's explicit
  approval, per `AGENTS.md` §5.

There is one unrelated remote branch,
`draftbit-working-b7af8dfe-0965-4716-b15e-cc105fa5e69a`. Draftbit's
integration created it automatically and it switches the package manager from
npm to yarn 4 (`package.json`, `package-lock.json` deleted, `yarn.lock` added).
Do not merge it into this branch, and do not run `yarn` in this working tree.
If a task involves it, that is a decision for the owner, not a cleanup.

---

## 2. Environment setup script

Paste this into the Codex environment's setup script field. It is written for
the Cloud container (Ubuntu, `sudo` available) and is idempotent.

```sh
set -euo pipefail

# Node 24 — matches the version this branch was developed and type-checked on.
# The repo declares engines.node >= 20.19.4.
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

# Dependencies. The lockfile is npm; do not mix in yarn (see §1).
npm ci --no-audit --no-fund

# Postgres, for the local database suite in §3. db-local.sh only needs psql,
# initdb and pg_ctl on PATH; on Ubuntu those live under a versioned directory.
if ! command -v psql >/dev/null; then
  sudo apt-get update
  sudo apt-get install -y postgresql
fi
PG_BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"
if [ -n "$PG_BIN" ]; then
  sudo ln -sf "$PG_BIN"/* /usr/local/bin/
fi

node -v && npm -v && (psql --version || true)
```

The local database server started by `db-local.sh` writes to `.local-pg/`,
which is gitignored. Nothing in that script touches the hosted project.

---

## 3. Verification commands

Run these before claiming anything works. They are all offline.

| Command | Proves |
| --- | --- |
| `npx tsc --noEmit` | the TypeScript in `app`, `components`, `lib` type-checks |
| `bash scripts/db-local.sh` | every migration replays on a throwaway Postgres and the meetup, venue, commerce, isolation and deletion suites pass |
| `bash scripts/db-local.sh --rollback` | the last migration's rollback restores the pre-migration shape |
| `node scripts/check-membership.cjs` | 17 Club Pass / membership cases |
| `node scripts/check-provider-events.cjs` | 7 webhook routing and ordering cases |
| `npm run lint:css` | the CSS lint (warns only on a stale gitignored `dist/`) |
| `npm run notify:check` | notification copy |
| `node scripts/validate-launch-checklist.mjs docs/launches/nomadalingo-v2.md` | the launch record is still a valid 12-phase / 10-gate checklist |

`npm run lint` (oxlint) currently dies with a heap exhaustion in this tree. That
is a known, recorded failure — do not present it as passing, and do not
"fix" it by lowering rules.

No Deno, no Supabase CLI and no Xcode are available in the Cloud container, so
`supabase functions deploy`, `supabase db push` and `expo run:ios` cannot run
there. Those are owner actions from a machine that has them.

---

## 4. Environment variables

Set these in the Codex environment when a task needs the live backend. Values
are never committed — not in this repo, not in a doc, not in a test fixture.

Public client values (inlined into the bundle, protected by RLS, not secret):

```text
EXPO_PUBLIC_SUPABASE_URL
EXPO_PUBLIC_SUPABASE_ANON_KEY
EXPO_PUBLIC_COMMERCE_ENABLED
EXPO_PUBLIC_COMMERCE_WEB_ORIGIN
```

Server-side, only for tasks that run or deploy Edge Functions:

```text
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
OFFICIAL_WEB_ORIGIN
PAYMENTS_ENABLED
PAYPAL_ENV
PAYPAL_LIVE_APPROVED
PAYPAL_CLIENT_ID
PAYPAL_CLIENT_SECRET
PAYPAL_MERCHANT_ID
PAYPAL_WEBHOOK_ID
PAYPAL_RECONCILE_SECRET
```

GitHub Actions additionally uses `RESEND_API_KEY` and `MAIL_FROM` for
`notify.yml`.

`PAYMENTS_ENABLED` is the gate `assertPaymentsEnabled` reads in the Edge
Functions. It is separate from the database `purchases_enabled` switch: both
must be on for a checkout to start, and turning either off is the safe default.

---

## 5. Pick-up point

`docs/launches/nomadalingo-v2.md` → “Annual pass rework — 2026-12-05” is the
current boundary. The migration is applied to the hosted project and the three
Edge Functions are redeployed and byte-verified; the product is **unproven**
because no annual pass has been captured in sandbox.

Open items, in the order they block each other:

1. **A buyer session.** Buyer D's stored token expired without a refresh token,
   sign-in is Apple/Google or OTP only, and the supplied password returns
   `invalid_credentials`. Needs an owner password reset in Authentication →
   Users, or a pasted session/access token.
2. **Then the sandbox purchase:** create → PayPal guest card → return →
   capture, verifying `ACTIVE`, a 12-month `club_paid_periods` row and a
   persisted `paypal_capture_id`.
3. **A seeded `club_event_rules` row** (one, for event `c450b6b8-…`,
   `included = true`, `approved_at = now()`, `environment = 'sandbox'`) so the
   monthly exchange allowance and release-on-cancel can be exercised.
4. **A website redeploy**, only if approved: the Pages bundle at
   `https://commerce-preview.nomadalingo.pages.dev` is still the previous
   client, so its `/club-pass` cannot start an annual-pass order. Deploying
   ships this working tree.

Everything else in the blocker table is unchanged and independent: EU
`TRADER_STATUS_NOT_PROVIDED`, the annual-pass cancel/refund policy, two
`review_required` checkouts holding seats with no staff resolution RPC, the
two-domain architecture, zero Pages deployments on the apex, notification
delivery missing its secrets, unapplied Supabase advisor remediation, and test
residue in the sandbox.

---

## 6. Hard stops that also apply to Codex

From `AGENTS.md` §5 — never without explicit, current approval from the owner:

- production builds and store submissions;
- bundle id, package name, app record or signing changes;
- pricing, availability or product-model changes;
- reading or rotating secrets, or changing production environment variables;
- destructive operations on production data;
- DNS, hosting or deployment configuration changes;
- deleting or transferring an app record.

Safe without asking: reading code, `tsc`, lint, `expo-doctor`, the local
database suite, generating assets locally, writing docs, editing source on this
branch, and reading store or provider APIs.
