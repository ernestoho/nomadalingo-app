# App Launch Playbook

The master procedure for taking an Expo app from "new project" to "live in the
App Store and Google Play". This is the reusable methodology extracted from the
NómadaLingo launch (see `docs/lessons-learned.md`), generalised so it applies to
any app, category, or brand.

**Read this file in full before starting a new app or before any store
submission work.** `AGENTS.md` makes that mandatory.

---

## How to use this playbook

1. Copy `templates/app-launch-checklist.md` to `docs/launches/<app-slug>.md`.
2. Work phase by phase, top to bottom. Do not start a phase until the previous
   phase's Definition of Done is met.
3. Update the checklist after every phase. It is the single source of truth for
   progress — not the chat history.
4. Gates are binary: `PASS`, `FAIL`, `BLOCKED` (waiting on a human), or
   `N/A` (with a written reason). Never mark `PASS` on assumption.
5. **Re-verify store requirements at the start of every release.** Apple and
   Google change rules monthly. See "Requirements refresh" in Phase 7.

### Three-layer architecture

| Layer | File | Loaded |
| --- | --- | --- |
| Core instructions | `AGENTS.md`, `docs/agent-operating-rules.md` | Always, every session |
| Master playbook | this file + the topic docs in `docs/` | On demand, mandated by `AGENTS.md` |
| Project checklist | `docs/launches/<app-slug>.md` | Per app, created at Phase 1 |

Never duplicate project-specific facts into the master playbook. Branding,
bundle IDs, credentials, and copy belong in the project's checklist.

---

## Phase 1 — Project initialization

**Objective.** A buildable Expo app skeleton with the agreed identifiers,
routing, TypeScript, and environment strategy, plus a written record of what is
being built.

**Inputs.**
- App name, one-line pitch, target audience, languages.
- Business model (free / paid / subscription / ads) — decides IAP, privacy, and
  account-deletion requirements.
- Target platforms (iOS, Android, web).
- Apple Developer team and Google Play account (or a decision to defer).
- Brand direction: colors, fonts, logo, tone.

**Actions.**
1. Capture the intake answers in `docs/launches/<app-slug>.md` under "Product
   brief". If the user has not answered, ask once, concisely — do not invent a
   business model or a target audience.
2. Scaffold:
   ```sh
   npx create-expo-app@latest <app-slug> --template default
   cd <app-slug>
   npx expo install expo-router expo-dev-client
   ```
3. Set identifiers in `app.json` (static config, never a JS config that reads
   secrets):
   - `expo.name`, `expo.slug`, `expo.scheme`
   - `expo.ios.bundleIdentifier`, `expo.android.package` — reverse-DNS, stable
     forever. Changing these later means a new app record.
   - `expo.ios.config.usesNonExemptEncryption: false` when the app only uses
     standard HTTPS (avoids an export-compliance prompt on every build).
   - `expo.runtimeVersion.policy: "appVersion"` unless OTA compatibility
     requires otherwise.
4. Enable typed routes and the React Compiler:
   ```json
   "experiments": { "typedRoutes": true, "reactCompiler": true }
   ```
5. Create `.env.example` with every variable the app needs, and `.env` locally.
   Only `EXPO_PUBLIC_*` may reach the bundle — anything else is a secret and
   belongs on the server.
6. Add the verification scripts so gates are one command:
   ```json
   "lint": "oxlint --type-aware --type-check",
   "format:check": "oxfmt --check ."
   ```
7. Initialise git and make the first commit. Decide repository visibility now:
   a **public** repo is fine only if `app.json` is static and no secret is
   committed.
8. Write a `README.md` with features, stack, and setup — it doubles as the
   reviewer-facing description of the project.

**Tools.** `create-expo-app`, `expo install`, `expo config`, git.

**Outputs.** Buildable skeleton, `app.json` with final identifiers,
`.env.example`, README, launch checklist created.

**Validation.**
- `npx expo config --type public` resolves and contains the intended identifiers.
- `npx expo-doctor` passes (or every warning is explained in the checklist).
- `npx tsc --noEmit` passes.
- No secret in `git ls-files | xargs grep -l "sk-\|service_role"` output.

**Definition of Done.** App boots on a device or simulator, identifiers are
final, the checklist exists with the product brief filled in, and the first
commit is pushed.

---

## Phase 2 — Development and implementation

**Objective.** Every screen in the product brief exists, works against a real
backend, and handles loading, empty, error, and offline states.

**Inputs.** Product brief, screen inventory, data model, auth model.

**Actions.**
1. **Design the data model first.** Tables, relations, and who may read/write
   each row. For Supabase: enable RLS on every table, then write policies.
2. **Auth decision, made once:**
   - Prefer native providers. Sign in with Apple via
     `expo-apple-authentication` + `supabase.auth.signInWithIdToken` needs only
     the bundle ID as Apple Client ID — no Services ID, no `.p8` client secret.
   - Email OTP: set `mailer_otp_length` explicitly and patch the email
     templates to show `{{ .Token }}`. A template that only contains a magic
     link is a dead end in a native app.
   - There is no password flow unless the brief says so. If there is no
     password, never put demo credentials in App Review Information.
3. **Server-side enforcement for anything a modified client could bypass.**
   Content filters, rate limits, and permission checks belong in the database
   (CHECK constraints, triggers, RLS) or an Edge Function — not in the client.
4. **Build the navigation shell** with Expo Router: `app/(tabs)/`, `app/(auth)/`,
   dynamic routes for detail screens, `app/+not-found.tsx`.
5. **Data layer:** TanStack Query for server state, Zustand for local UI state.
   Every query gets an explicit loading, empty, and error state.
6. **Account lifecycle:** profile editing, sign out, and **delete account**.
   Account deletion is mandatory for any app with accounts (Apple 5.1.1(v)) and
   must actually delete, not deactivate.
7. **UGC requirements** if users can post, message, or appear in a directory:
   report, block, moderation, and a terms/EULA link (Apple 1.2).
8. Keep `app/`, `components/`, `lib/`, `hooks/` separated. No business logic in
   screen files beyond wiring.
9. Commit in small, reviewable units with messages that say *why*.

**Tools.** Expo Router, TanStack Query, Zustand, Supabase CLI (migrations,
Edge Functions), `expo install`.

**Outputs.** Working app against the real backend, migrations committed,
Edge Functions deployed, seed/demo data script.

**Validation.**
- Every screen reachable; no dead links; back navigation works.
- Auth works for new and returning users on a real device.
- Deleting an account removes the row and the session.
- RLS verified by attempting a cross-user read with a real token (must fail).
- `npx tsc --noEmit` and lint pass.

**Definition of Done.** The app is feature-complete against the brief, with
real data, real auth, and no client-only enforcement of a safety rule.

---

## Phase 3 — UI/UX quality assurance

**Objective.** The app feels native and intentional on both platforms, in both
color schemes, at large text sizes, and with no placeholder content.

**Inputs.** Screen inventory, brand direction, target devices.

**Actions.**
1. **Design system first, screens second.** One file for colors, spacing, radii,
   and type (`lib/brand.ts` or equivalent). No hardcoded hex in screens.
2. Respect the platform: semantic colors, `useColorScheme`, safe areas,
   `KeyboardAvoidingView`, native modals/sheets rather than custom overlays.
3. **States are part of the design.** For every list: loading skeleton, empty
   state with an action, error state with retry, and offline behaviour.
4. **Copy pass.** No "Lorem ipsum", no "TODO", no internal jargon, no
   untranslated string. Every user-visible string goes through the i18n layer.
5. **Accessibility pass:** labels on icon-only buttons, 44pt touch targets,
   contrast, dynamic type, reduced motion.
6. **Visual QA on device**, not only the simulator screenshot: scroll every
   list to the end, rotate nothing (portrait-only apps should lock), background
   and resume the app, kill and relaunch.
7. Fix layout shift, clipped text at large sizes, and double-tap navigation
   bugs before moving on.

**Tools.** Device/simulator, accessibility inspector, screenshot diffing.

**Outputs.** Screens that survive real content and real users.

**Validation.**
- No placeholder text anywhere (`grep` for TODO/lorem/placeholder).
- Every list has all four states implemented.
- Light and dark mode both readable; no hardcoded colors.
- Text at 200% does not clip or overlap.
- No console errors or warnings during a full walkthrough.

**Definition of Done.** A human can use every flow without asking what a screen
means, and nothing looks unfinished.

---

## Phase 4 — Branding and asset production

**Objective.** A complete, correct set of native assets and store artwork, at
exact platform dimensions, generated reproducibly.

**Inputs.** Logo/mark, palette, fonts, product screenshots.

**Actions.**
1. **Generate native assets from code, not by hand.** Keep a script
   (`scripts/generate-native-brand-assets.ts`) that emits:
   - `icon.png` 1024×1024, no alpha, no rounded corners (the OS masks it)
   - `adaptive-foreground.png` / `adaptive-monochrome.png` for Android, with a
     safe zone (content within the inner ~66%)
   - `splash.png` with the background color declared in `app.json`
   Run it whenever the brand changes; never edit PNGs manually.
2. **Store artwork** (icon, feature graphic for Google Play) at platform spec.
3. **Verify dimensions programmatically** before upload:
   ```sh
   sips -g pixelWidth -g pixelHeight <file>   # macOS
   ```
   Assert exact numbers and `hasAlpha: no`.
4. Keep every produced asset in `store-assets/` with a README recording the
   spec, the source script, and the upload date.

See `docs/asset-production-guide.md` for the full spec table and the
HTML→PNG rendering pipeline.

**Tools.** Node + `zlib` PNG writer or a headless browser; `sips`;
`expo-splash-screen` config plugin.

**Outputs.** `assets/images/native-brand/*`, `store-assets/`, generation script.

**Validation.**
- Icon 1024×1024, RGB (no alpha), looks correct when masked to a squircle.
- Adaptive icon foreground survives the circular crop.
- Splash background matches `app.json` and does not flash white on launch.
- Every store asset matches its spec exactly.

**Definition of Done.** Assets are reproducible from the repo, spec-exact, and
committed.

---

## Phase 5 — App Store screenshot creation

**Objective.** A screenshot set that sells the app and passes Apple's asset
validation on the first upload.

**Inputs.** Running app with realistic content, brand palette, positioning copy.

**Actions.**
1. **Choose the required display size.** For iPhone-only apps that is the 6.9"
   class (`APP_IPHONE_67`, 1320×2868 or 1290×2796). Add iPad only if
   `supportsTablet` is true.
2. **Seed realistic content.** Empty screens make bad screenshots. Create demo
   profiles, conversations, and events — and make sure the demo data does not
   require a login the reviewer cannot perform.
3. **Capture on a real simulator**, not by mocking screens:
   - Locally: `xcrun simctl` + Maestro, or
   - In CI: a macOS runner that installs an EAS **simulator** build (no Apple
     credentials needed) and drives it with Maestro. This is the approach that
     worked for NómadaLingo and is reproducible.
4. **Compose the marketing frames** with headline + device frame + brand
   background. Render HTML/CSS with headless Chrome at the exact target size.
5. **Localize the headlines** per store locale. A translated store listing with
   English screenshots looks broken.
6. **Order matters:** value proposition first, core loop second, trust/safety
   third, social proof last.

See `templates/screenshot-production-brief.md` for the per-app brief and
`docs/asset-production-guide.md` for dimensions.

**Tools.** Maestro, `xcrun simctl`, GitHub Actions macOS runner, headless
Chrome, `sips`.

**Outputs.** `<locale>/01-*.png` … in `store-assets/screenshots/`, plus the
capture workflow in `.github/workflows/`.

**Validation.**
- Exact pixel dimensions, PNG, no alpha.
- Text legible at thumbnail size; no clipped glyphs.
- No personal data, no placeholder names, no debug banners.
- Consistent with the live app (a screenshot that shows a removed feature is a
  rejection risk under 2.3.3).
- One set per supported store locale.

**Definition of Done.** Screenshots are uploaded and Apple reports every asset
`COMPLETE` for every locale.

---

## Phase 6 — Metadata and store listing preparation

**Objective.** Every required field for every locale, written, validated, and
under the character limits — in a file the CLI can push.

**Inputs.** Positioning, keywords research, support/privacy URLs, screenshots,
category, age-rating answers.

**Actions.**
1. Put metadata in `store.config.json` (Expo's EAS metadata format) so it is
   versioned with the code.
2. Write per locale: title (30), subtitle (30), promotional text (170),
   description (4000), keywords (100, comma-separated, no spaces after commas),
   support URL, marketing URL, privacy policy URL.
3. **Subtitle lives on the app-info localization, not the version
   localization.** The EAS CLI historically missed it; verify in App Store
   Connect after pushing.
4. **The field is `promotionalText`, not `promoText`.** A wrong key fails
   silently.
5. Keywords: no competitor names, no repeated words from the title, singular
   forms, localise rather than translate.
6. Review notes: explain the login path, why no demo password exists if there
   is none, and how to reach any content behind a flow. Keep under ~1000
   characters and factual.
7. Host support and privacy pages at stable public URLs **before** submission.
   A 404 privacy policy is an automatic rejection.

See `templates/store-metadata-template.md`.

**Tools.** `store.config.json`, `eas metadata:push`, App Store Connect API for
gaps the CLI does not cover.

**Outputs.** Pushed metadata, verified per locale.

**Validation.**
- Character counts within limits, checked programmatically.
- Every locale has title, subtitle, description, keywords, URLs.
- Privacy policy and support URLs return HTTP 200 (not 522, not a redirect
  loop) from a clean network.
- Description matches the shipped app exactly.

**Definition of Done.** App Store Connect shows complete metadata for every
locale, with no validation warnings.

---

## Phase 7 — Technical validation and compliance

**Objective.** Prove the build is technically sound and the app is legally
declarable, before spending a review cycle.

**Inputs.** Release build, privacy answers, data inventory.

**Actions.**
1. **Requirements refresh (mandatory, every release).** Before filling any
   compliance form, check the current rules:
   - Apple App Review Guidelines: <https://developer.apple.com/app-store/review/guidelines/>
   - Apple upcoming requirements: <https://developer.apple.com/news/upcoming-requirements/>
   - Google Play policy updates: <https://support.google.com/googleplay/android-developer/answer/9974834>
   - Google Play target API level: <https://support.google.com/googleplay/android-developer/answer/11926878>
   Record the date checked and any change found in the checklist. Never assume
   last quarter's rules still apply.
2. **Data inventory → privacy answers.** List every data type collected, whether
   it is linked to identity, and whether it is used for tracking. Answer only
   what the app actually does — over-declaring is as risky as under-declaring.
3. **Account deletion** implemented and reachable (5.1.1(v)).
4. **UGC controls** implemented (1.2): report, block, moderation, EULA.
5. **Payments:** if the app sells digital content, it must use IAP; if it sells
   physical goods/services, it must not.
6. **Permissions:** every iOS usage description string explains the benefit in
   user terms; Android permissions are declared only when used.
7. **Encryption:** `usesNonExemptEncryption` set correctly.
8. **Age rating:** answer the current questionnaire honestly, including
   social media, chat, and user-generated content descriptors.
9. **Availability:** confirm the territories you intend. Default availability
   is a trap — verify the count (see `docs/app-store-submission.md`).
10. **DSA trader status (EU).** Without a declaration, the app is live
    everywhere **except** the EU. Check `contentStatuses` per territory; a
    `TRADER_STATUS_NOT_PROVIDED` value means the app is invisible in 27
    countries.

**Tools.** `expo-doctor`, `tsc`, `eas build:inspect`, App Store Connect API,
Supabase advisors.

**Outputs.** A compliance record in the checklist with the date each answer was
verified.

**Validation.**
- `npx expo-doctor` clean.
- `npx tsc --noEmit` clean.
- Privacy answers match the data inventory exactly.
- No EU territory reports `TRADER_STATUS_NOT_PROVIDED`.
- Every declared URL returns 200.

**Definition of Done.** Every compliance answer is written down, dated, and
matches the shipped binary.

---

## Phase 8 — Production builds

**Objective.** A signed, store-uploadable build with the correct version, build
number, and entitlements.

**Inputs.** Working tree at the release commit, EAS project, credentials.

**Actions.**
1. `eas.json` with `cli.appVersionSource: "remote"` and a `production` profile.
2. Bump the marketing version deliberately; let `autoIncrement` handle the build
   number.
3. Build:
   ```sh
   eas build --platform ios --profile production
   eas build --platform android --profile production
   ```
4. **Verify the binary, not the config:** the bundle ID, the marketing version,
   the build number, and the entitlements (especially Sign in with Apple) must
   appear in the built artifact. Check the provisioning profile if an
   entitlement is in doubt.
5. Do not rebuild to fix metadata. Metadata changes never need a new binary.

**Tools.** EAS Build, `eas credentials`, `eas build:list`, `eas build:view`.

**Outputs.** Build IDs, uploaded to App Store Connect / Play Console.

**Validation.**
- Build state `VALID` / `FINISHED`, not expired.
- Version and build number match the intended release.
- Required entitlements present in the artifact.
- `usesNonExemptEncryption` correct.

**Definition of Done.** A VALID build exists in both stores' processing
pipelines, and its identifiers are recorded in the checklist.

---

## Phase 9 — App Store submission

**Objective.** A submission that a reviewer can complete without asking a
question.

**Inputs.** Valid build, complete metadata, screenshots, privacy answers,
review notes, contact details.

**Actions.**
1. Attach the build to the version.
2. Confirm the review contact (name, email, phone) is reachable.
3. Set sign-in information honestly: if there is no password flow, mark
   "sign-in required" **off** and explain the auth path in the notes.
4. Choose the release option: manual (you press Release) or automatic. Manual is
   safer for a first launch — you can inspect the listing before it is public.
5. Submit, then **verify by API**, not by the UI: version state, submission
   state, and the attached build.
6. Record the submission ID and timestamp in the checklist.

See `docs/app-store-submission.md` for the API verification recipes and the
known CLI gaps.

**Tools.** `eas submit`, App Store Connect API, `eas metadata:push`.

**Outputs.** Submission in `WAITING_FOR_REVIEW`.

**Validation.**
- Version `WAITING_FOR_REVIEW` with the intended build attached.
- Every localization complete; every screenshot `COMPLETE`.
- Availability matches the intended territories.
- Review notes explain anything non-obvious.

**Definition of Done.** Submission accepted, ID recorded, and no unresolved
validation warnings in App Store Connect.

---

## Phase 10 — Google Play submission

**Objective.** The same app live on Google Play, with policy-compliant listings
and the correct testing track.

**Inputs.** Signed AAB, Play Console account, store listing, content rating
answers, data safety form.

**Actions.**
1. Create the app in Play Console; confirm the package name matches
   `app.json`.
2. Complete **App content**: privacy policy, ads declaration, content rating
   questionnaire, target audience, data safety, news/health/financial
   declarations where applicable.
3. Upload the AAB to **Internal testing** first. Install it from the Play link
   and run the smoke test — internal testing is the cheapest place to find a
   signing or 64-bit problem.
4. Promote to Closed → Open → Production. New personal developer accounts must
   run a closed test with a minimum number of testers for a minimum period
   before production access; confirm the current numbers in Play Console
   because Google changes them.
5. Store listing: title (30), short description (80), full description (4000),
   screenshots (min 2, 16:9 or 9:16, 320–3840 px), feature graphic 1024×500,
   icon 512×512.

See `docs/google-play-submission.md`. **That document is a standard procedure
that has not yet been exercised end-to-end on a live app in this repo** — treat
its checklists as the starting point and verify each step against Play Console
as you go.

**Tools.** `eas build --platform android`, `eas submit --platform android`,
Play Console.

**Outputs.** Internal build installed and verified; production release pending
or live.

**Validation.**
- AAB installs from the internal testing link.
- Data safety answers match the privacy policy.
- Content rating questionnaire complete.
- Listing assets meet current specs.

**Definition of Done.** Production release approved and rolled out, or a dated
record of exactly which Play Console requirement is blocking.

---

## Phase 11 — Review monitoring and issue resolution

**Objective.** Turn review feedback into a fixed, resubmitted build without
guessing.

**Inputs.** Review message, submission ID, reproduction steps.

**Actions.**
1. **Read the guideline number first.** It tells you which requirement failed
   (1.2 UGC, 2.1 completeness, 2.3.3 screenshots, 4.2 minimum functionality,
   5.1.1 privacy, 5.1.1(v) deletion, 3.1.1 payments).
2. **Reproduce on a clean device with a fresh account.** Most "app crashed"
   rejections are an unreachable login or an empty state the reviewer hit.
3. **Fix the cause, not the symptom.** If the reviewer could not find a feature,
   the problem is discoverability, not the reviewer.
4. Reply in the Resolution Center with what changed and where to look — factual,
   no argument.
5. Rebuild only if the binary changed. If only metadata changed, resubmit
   without a new build.
6. Record the rejection, the fix, and the resubmission in the checklist.

**Tools.** App Store Connect / Play Console messages, device logs, Maestro flows
for reproduction.

**Outputs.** A documented fix and a resubmission.

**Validation.**
- The exact reproduction path from the reviewer's message now works.
- No regression in the flows touched.
- The reply names the guideline and the change.

**Definition of Done.** The app is approved, or a new submission is in review
with the fix documented.

---

## Phase 12 — Final approval and release verification

**Objective.** Prove the app is actually live and correct — not just approved.

**Inputs.** Approved version, release setting.

**Actions.**
1. Release if the version is on manual release.
2. **Verify state by API:** `READY_FOR_SALE` (iOS) / `completed` rollout
   (Android).
3. **Verify the public listing** in more than one storefront:
   ```sh
   curl -s -o /dev/null -w "%{http_code}\n" -L "https://apps.apple.com/us/app/id<APP_ID>"
   ```
   Check several countries, including one EU country if you declared trader
   status.
4. **Verify availability count**, not just the state:
   ```text
   GET /v2/appAvailabilities/<appId>/territoryAvailabilities
   ```
   Every territory you intend must be `available: true` **and** its
   `contentStatuses` must contain `AVAILABLE`. `TRADER_STATUS_NOT_PROVIDED`
   silently excludes the entire EU.
5. Install from the store on a clean device and complete the core loop.
6. Record the live URL, release timestamp, and version in the checklist.
7. Hand over: live link, what to do for the next release, and the known
   limitations.

**Tools.** App Store Connect API, `itunes.apple.com/lookup`, Play Console,
clean device.

**Outputs.** A verified live app and a completed checklist.

**Validation.**
- Public page returns 200 in every intended storefront.
- Store listing shows the right screenshots, subtitle, and description.
- Install → core loop → delete account all work on a clean device.
- Availability is 100% of intended territories.

**Definition of Done.** A stranger can find and install the app, and the
checklist's "Live" section is filled in.

---

## Cross-phase rules

- **A phase is not done because the code is done.** Code complete is the end of
  Phase 2, not the end of the project.
- **Never report success from a UI screenshot.** Verify state through an API or
  a fresh device install.
- **Never submit without the requirements refresh.** Store rules change.
- **Anything that costs money, publishes, or touches credentials needs explicit
  human approval.** See `docs/agent-operating-rules.md`.
- **Record what actually happened**, including dead ends. A checklist with
  "blocked: waiting on DSA trader status" is more valuable than a fake PASS.
