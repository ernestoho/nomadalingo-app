# Google Play Submission

> **Status: standard procedure, not yet validated end-to-end in this repo.**
> The NómadaLingo launch shipped on iOS only. Everything below is the correct
> shape of the process, but each step must be confirmed against Play Console
> while doing it for the first time, and the policy numbers change. Do not mark
> a Play gate `PASS` from this document alone — mark it `PASS` from what you saw
> in Play Console.

---

## 1. Prerequisites

- Google Play Developer account, identity verified, and the account not in a
  "new personal account" restriction.
- Package name final (`android.package` in `app.json`). It is permanent — a
  change means a new app.
- Play App Signing enabled (default for new apps). EAS manages the upload key;
  back it up.
- A Google Cloud service account with Play Console API access, for
  `eas submit`.

---

## 2. Build

```sh
eas build --platform android --profile production
```

- The production profile must output an **AAB** (`app-bundle`), not an APK.
- `autoIncrement` handles `versionCode`; the marketing version comes from
  `app.json`.
- Confirm `targetSdkVersion` meets Google's current requirement for the year
  (it rises annually — check the target API level page before building).
- Verify the artifact: package name, versionName, versionCode, and that the
  upload key matches the one registered in Play Console.

---

## 3. Create the app and complete App content

Order matters: **App content** must be complete before a production release can
be submitted.

1. Create the app: default language, app name, free/paid, declarations.
2. **Privacy policy** — a public, reachable URL. Required for essentially every
   app now.
3. **Ads** — declare whether the app contains ads.
4. **Content rating** (IARC questionnaire) — answer honestly; UGC and chat
   change the outcome.
5. **Target audience and content** — age groups; if it targets children, the
   Families policy applies and changes everything.
6. **Data safety** — every data type collected, whether encrypted in transit,
   whether users can request deletion, and whether it is shared. This must match
   the in-app privacy policy and the iOS App Privacy answers.
7. Special declarations where applicable: news app, health, financial features,
   government app.
8. **Account deletion**: Play requires a deletion path and, for apps with
   accounts, a web deletion request URL in addition to the in-app flow.

---

## 4. Store listing

| Asset | Spec |
| --- | --- |
| App name | ≤ 30 characters |
| Short description | ≤ 80 characters |
| Full description | ≤ 4000 characters |
| App icon | 512×512, 32-bit PNG with alpha |
| Feature graphic | 1024×500, PNG/JPEG, no alpha |
| Phone screenshots | 2–8, 16:9 or 9:16, 320–3840 px |
| Tablet screenshots | 2–8, same rules |
| Promo video | Optional, YouTube URL |

Reuse the localized screenshots from the iOS capture pipeline, re-framed to
9:16. Do not upload iOS screenshots with visible iOS-only chrome (notches, home
indicator) to Play.

---

## 5. Testing tracks

1. **Internal testing** — up to 100 testers, available in minutes. This is the
   first real test of signing and of the AAB. Install from the opt-in link and
   run the smoke test.
2. **Closed testing** — a larger group. New personal developer accounts must run
   a closed test with a minimum number of testers for a minimum number of days
   before production access is granted. **Confirm the current numbers in Play
   Console** — Google has changed them more than once.
3. **Open testing** — optional public beta.
4. **Production** — staged rollout (e.g. 10% → 50% → 100%). Staged rollout is the
   Android equivalent of a safety net; use it for the first release of anything
   with a backend.

Record each track's state and the exact opt-in URL in the checklist.

---

## 6. Submit

```sh
eas submit --platform android --profile production
```

or upload the AAB manually in Play Console.

Then:

- Complete the release notes per language.
- Confirm the release is not blocked by an incomplete App content section.
- Submit for review. First review of a new app typically takes days, not hours.

---

## 7. Verification

- The internal testing opt-in link installs the app on a clean device.
- The app launches and completes the core loop against production.
- The store listing preview shows the right icon, feature graphic, and at least
  two screenshots.
- Data safety answers match what the app actually sends.
- After rollout: the production listing returns a valid Play URL and the
  installed version matches the release.

---

## 8. Common blocks

| Symptom | Cause | Fix |
| --- | --- | --- |
| Production release disabled | App content incomplete | Finish privacy policy, data safety, content rating |
| "Target API level too low" | SDK requirement moved | Bump `targetSdkVersion`, rebuild |
| Rejected: data safety mismatch | Declared less than the app collects | Update both the form and the policy |
| Cannot create production release | New personal account | Complete the closed test requirement |
| Upload rejected: version code exists | `versionCode` not incremented | Let `autoIncrement` do it; never reuse |
| Install fails from internal link | Signing key mismatch | Re-check Play App Signing vs upload key |
