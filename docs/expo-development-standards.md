# Expo Development Standards

Technical baseline for every app we build. These are the conventions that
survived a real launch, not theoretical preferences.

Version note: these standards assume Expo SDK 57 / React Native 0.86 / Expo
Router 6+. On a new SDK, run `npx expo install --check` and re-read the Expo
docs before assuming an API is unchanged.

---

## 1. Project structure

```text
app/                    # Expo Router routes only
  (tabs)/               # tab shell
  (auth)/               # unauthenticated flow
  <entity>/[id].tsx     # detail routes
  _layout.tsx           # root providers, fonts, splash
  +not-found.tsx
components/             # presentational + composed UI
  ui/                   # primitives (button, input, card)
hooks/                  # reusable hooks
lib/                    # brand tokens, api client, helpers
  brand.ts              # colors, spacing, radii, type scale
supabase/
  migrations/           # timestamped, forward-only SQL
  functions/            # Edge Functions
scripts/                # asset generation, screenshot fetch
store-assets/           # screenshots + creative assets (committed)
templates/              # launch templates
docs/                   # playbook and standards
```

Rules:

- A route file wires data and layout. Business logic lives in `lib/` or a hook.
- No component imports a route. Routes compose components.
- One brand token file. A hex code in a screen file is a bug.
- `store-assets/` is committed — store artwork is source, not build output.

---

## 2. Configuration

- **`app.json` must be static.** Never a `app.config.ts` that reads secrets: the
  file is public in a public repo and the values ship in the binary anyway.
- Identifiers (`ios.bundleIdentifier`, `android.package`) are chosen once and
  never changed. They are the app's identity in both stores.
- `ios.config.usesNonExemptEncryption: false` when only standard HTTPS is used.
- `runtimeVersion.policy: "appVersion"` unless OTA updates must survive a
  native change.
- `experiments.typedRoutes: true` — navigation typos become type errors.
- `experiments.reactCompiler: true` — no manual memoisation by default.
- Plugins are declared in `app.json`, not applied by hand in native code.

---

## 3. Dependencies

- Install with `npx expo install <pkg>`, never bare `npm install`, so the SDK
  picks a compatible version.
- Prefer Expo packages over community equivalents when one exists
  (`expo-image`, `expo-video`, `expo-secure-store`, `expo-haptics`).
- `npx expo install --check` must be clean before a release build.
- Every dependency earns its place: if it is only used for one icon, use
  `lucide-react-native` instead of a whole icon library.

---

## 4. Environment and secrets

| Kind | Where | Rule |
| --- | --- | --- |
| Public config | `EXPO_PUBLIC_*` in `.env` | Ships in the bundle. Never a secret. |
| Server secret | Supabase Edge Function env / EAS secret | Never in the repo, never in `EXPO_PUBLIC_*`. |
| Store credentials | EAS credentials / local `~/.appstoreconnect` | Never committed. |

- Commit `.env.example`, never `.env`.
- A public anon/publishable key is acceptable **only** when RLS protects every
  row. Verify by attempting a cross-user read with a real token.
- Service-role keys never leave the server.

---

## 5. Backend (Supabase)

- Migrations are timestamped, forward-only, and committed. No dashboard-only
  schema changes.
- **RLS on every table.** A table without RLS is a data leak waiting for a
  public key.
- Safety rules are enforced in the database, not the client:
  - Content filters as `CHECK` constraints using a `has_blocked_terms()` SQL
    function, so a modified client cannot bypass them.
  - Chat request acceptance and conversation creation via triggers or
    security-definer functions.
  - Profile sanitisation inside `handle_new_user()` so a provider-supplied
    display name can never fail signup.
- Account deletion is an Edge Function that deletes the auth user and cascades.
- Run the security and performance advisors after every migration and fix
  anything that is not "no issues".

---

## 6. Authentication

**Preferred: native providers, no client secret.**

- Sign in with Apple: `expo-apple-authentication` → identity token →
  `supabase.auth.signInWithIdToken({ provider: 'apple', token })`.
  Supabase needs only the bundle ID as Client ID. No Services ID, no `.p8`.
- Google: `@react-native-google-signin/google-signin` → `signInWithIdToken`.

**Email OTP:**

- Set `mailer_otp_length` explicitly (8 digits reads better than 6 in a chat
  context, but pick one and keep it).
- Patch the email templates: the default templates contain only a magic link.
  A native app needs `{{ .Token }}` visible, or users are stuck.
- Configure custom SMTP before launch. The built-in sender is rate-limited and
  looks untrustworthy.

**Rules:**

- If there is no password, never invent demo credentials for App Review. Mark
  sign-in as not required and explain the path in the notes.
- Always test two flows: brand-new user and returning user.
- Never log tokens or email addresses.

---

## 7. Data fetching

- TanStack Query for all server state. No `useEffect` + `fetch` in screens.
- Query keys are structured arrays (`['profile', id]`), not strings.
- Every query has: loading skeleton, empty state with a next action, error
  state with retry.
- Mutations invalidate the exact keys they affect.
- Offline: show a cached view with a banner; do not blank the screen.

---

## 8. UI implementation

- Semantic colors via `useColorScheme`; brand tokens in `lib/brand.ts`.
- Safe areas on every screen; `react-native-safe-area-context`, not hardcoded
  padding.
- Keyboard handling on every input screen (`KeyboardAvoidingView` +
  `keyboardShouldPersistTaps`).
- Lists use `FlashList`/`FlatList` with stable keys — never `.map()` over a
  potentially long list.
- Animations: Reanimated, respect reduced-motion.
- Icon-only buttons need `accessibilityLabel`.

---

## 9. TypeScript and linting

- `strict` on. No `any` in new code; `unknown` + narrowing at boundaries.
- Zod at every external boundary (API responses, forms).
- Verification commands, in this order, before any build:
  ```sh
  npx tsc --noEmit
  npm run lint
  npx expo-doctor
  ```
- Fix warnings, do not suppress them. A suppression comment needs a reason.

---

## 10. Git and review

- Small commits with imperative subjects that explain *why*.
- Never commit `dist/`, `.expo/`, or `node_modules/`.
- A change that touches production config (identifiers, credentials, store
  metadata) is called out explicitly in the commit message.
- Documentation changes are committed separately from code changes.

---

## 11. Definition of "code complete"

Code complete means: every screen implemented, every state handled, types and
lint clean, and the app runs against the real backend. It does **not** mean the
app is ready to ship. Phases 3–12 of the playbook still apply.
