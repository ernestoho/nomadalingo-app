# Lessons Learned — NómadaLingo 1.0

A factual reconstruction of the one launch this playbook is derived from. Read
it as evidence for the procedures, and as a list of traps to avoid.

**Scope honesty:** iOS only. No Google Play release was performed. No rejection
was received — the app passed first review, but only after several pre-emptive
compliance fixes. The creative-asset placement flow was started but its review
had not completed at the time of writing.

---

## Timeline

| Date | Event |
| --- | --- |
| Oct 2026 | Expo SDK 57 app built: Expo Router, Supabase backend, Apple + email OTP auth |
| Oct 28 | App record created in App Store Connect; bundle ID `com.ernestoho.nomadalingo` |
| Oct 29 | Guideline 1.2 hardening: server-side content filter, report/block, account deletion |
| Oct 30 | Demo community seeded; review notes rewritten; build 7 submitted |
| Oct 30 16:43 UTC | Submission `WAITING_FOR_REVIEW` |
| Nov 5 21:53 UTC | Version `READY_FOR_SALE` — approved and live |
| Nov 5 | Availability bug found and fixed (1 → 175 territories); creative assets submitted separately |

---

## What worked, and why

### 1. Expo Launch for credentials

`eas credentials` failed in a headless flow. Expo Launch handled the Apple
account interaction in-browser and produced the app record, SKU, and a valid
submission. **Lesson:** when credential setup is the blocker, use the
interactive path rather than fighting the CLI.

### 2. Sign in with Apple without a client secret

Native `expo-apple-authentication` → `supabase.auth.signInWithIdToken` needs
only the **bundle ID** as the Apple Client ID. No Services ID, no `.p8`, no
secret rotation. This removed an entire class of configuration failure.

### 3. Email OTP with patched templates

Supabase's default templates contain only a magic link, which is useless inside
a native app. Patching them to show `{{ .Token }}` and setting
`mailer_otp_length = 8` made the flow work. Custom SMTP (Resend) was configured
before submission so reviewers would actually receive mail.

### 4. Enforcing the content filter in Postgres

Guideline 1.2 requires UGC moderation. A client-side filter is bypassable and
therefore not a real control. The working implementation was:

- `public.has_blocked_terms(text)` SQL function
- `CHECK` constraints on `profiles.display_name`, `profiles.bio`,
  `messages.body`
- Sanitisation inside `handle_new_user()` so a provider-supplied display name
  could never fail signup

**Lesson:** put the rule where the data is. Also test for false positives — the
filter initially flagged "disputa" and had to be tuned.

### 5. Seeding a demo community instead of a demo password

The app has no password auth, so inventing demo credentials would have been a
lie that blocks review. Instead, six demo profiles, two accepted conversations,
seven messages, and three events were seeded, plus a trigger that auto-accepts
chat requests sent to demo accounts. The reviewer could see the core loop
without a second human.

### 6. Cloud-Mac screenshot capture

A GitHub Actions macOS runner installed an EAS **simulator** build (no Apple
credentials), drove it with Maestro, and captured the screenshots. Repeatable,
and it produced the exact 1320×2868 assets Apple expects.

### 7. Verifying everything through the API

The App Store Connect UI showed success in cases where the API showed a problem
— most importantly availability. API checks caught:

- 1 of 175 territories enabled
- `TRADER_STATUS_NOT_PROVIDED` on all EU territories
- metadata fields the CLI had silently skipped

---

## What broke, and the fix

| Problem | Symptom | Root cause | Fix |
| --- | --- | --- | --- |
| Dead OTP emails | Link went nowhere in the app | Default template = magic link only | Patch templates to `{{ .Token }}` |
| Signup failed on odd provider names | 500 during first sign-in | Display name violated a CHECK constraint | Sanitise in `handle_new_user()` |
| Content filter false positive | "disputa" rejected | Substring matching | Word-boundary matching |
| Metadata push incomplete | Subtitle missing | Subtitle is on `appInfoLocalizations`, not the version localization | Direct API patch |
| Promotional text missing | Field empty | Wrong key (`promoText` vs `promotionalText`) | Correct attribute name |
| Age rating partial | Descriptors missing | 2026 questionnaire fields | Set `ageRatingOverrideV2` + social/chat/UGC |
| Price missing | App not free | No price schedule | `appPriceSchedules` with a free price point |
| Creative assets could not be placed | `409 ... must be APPROVED` | Parent version already approved | Submit assets as their own review submission |
| **App live in one country** | Storefront 404 outside DO | Availability defaulted to 1 territory | PATCH all `territoryAvailabilities` |
| **App invisible in the EU** | ES/FR/DE 404, US 200 | DSA trader status undeclared | Owner must declare in Business → Agreements |
| Reviewer sign-in fields | ASC asked for username/password | Toggle semantics misunderstood | `demoAccountRequired: false`; explain the auth path |

---

## Things that cost time and should be automated

1. **Availability verification** — one API call, would have caught a
   one-country launch before release.
2. **Storefront smoke test** — a loop over `apps.apple.com/<cc>/app/id<id>`
   takes seconds and reveals EU blocking immediately.
3. **Metadata diffing** — compare `store.config.json` against what ASC actually
   stored, field by field, per locale.
4. **Character counting** — limits are enforced silently.
5. **Screenshot spec assertions** — dimensions and alpha, before upload.

All five are now part of Gate 5 / Gate 10 in
`docs/quality-assurance-checklist.md`.

---

## What was never exercised

Be explicit about this when reusing the playbook:

- **Google Play**: no build, listing, or submission. The Play document is a
  standard procedure, not a proven one.
- **Rejection handling**: no rejection occurred, so the guideline table is
  derived from policy, not from experience.
- **Creative asset placement**: assets were submitted for review; placement
  requires `APPROVED` and had not completed.
- **Android screenshots**: captured only for iOS.
- **Paid features / IAP**: the app is free; no purchase flow was tested.

---

## Transferable principles

1. **Verify through the API, not the dashboard.** The dashboard reports intent;
   the API reports state.
2. **Put safety rules on the server.** A client-side moderation filter is
   decoration.
3. **Never invent demo credentials.** If there is no password, say so and make
   the real path obvious.
4. **Seed content before review.** An empty app reads as unfinished.
5. **Availability is not "worldwide" by default.** Count the territories.
6. **A store can approve an app that nobody can find.** Approval ≠ distribution.
7. **Metadata changes never need a rebuild.** Do not burn a build on a typo.
8. **Re-check store rules every release.** The 2026 age-rating questionnaire and
   the DSA trader declaration did not exist in their current form a few years
   earlier.
