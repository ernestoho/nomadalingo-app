# App Store Submission

Operational procedure for App Store Connect: what to configure, how to verify
it, and the specific gaps where the CLI silently does the wrong thing.

**Verify by API, not by the UI.** Every failure in the NómadaLingo launch that
mattered was invisible in the web UI and obvious in the API response.

---

## 1. Prerequisites

- Apple Developer Program membership active, agreements signed (free apps still
  need the free-apps agreement).
- App Store Connect **API key** (`.p8`), Key ID, Issuer ID. Store the `.p8`
  outside the repo.
- Team ID for `eas` operations.
- The bundle ID registered (EAS does this on first build, or register it
  manually in Certificates, IDs & Profiles).

### API authentication

JWT is ES256 and **`exp` must be at most 20 minutes in the future** — longer
tokens are rejected with `401 NOT_AUTHORIZED`, which reads like a permissions
problem and wastes hours.

```js
const header = b64url({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' });
const payload = b64url({
  iss: ISSUER_ID,
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 600, // 10 min: safe
  aud: 'appstoreconnect-v1',
});
const signature = crypto
  .createSign('SHA256')
  .update(`${header}.${payload}`)
  .sign({ key: p8Contents, dsaEncoding: 'ieee-p1363' }) // NOT DER
  .toString('base64url');
```

`dsaEncoding: 'ieee-p1363'` is mandatory for ES256. Without it you get 401s.

---

## 2. App record

- One app record per platform+bundle ID, created once.
- Bundle ID, SKU, and primary language are effectively permanent.
- Primary language decides which localization is shown by default — pick the
  main market, not the developer's language by accident.

---

## 3. Metadata

Primary path: `store.config.json` + `eas metadata:push`.

```sh
EXPO_APPLE_TEAM_ID=<TEAM_ID> eas metadata:push
```

`eas.json` `submit.production.appleTeamId` was **rejected** by the CLI version
used in this launch; passing `EXPO_APPLE_TEAM_ID` in the environment worked.

### Where the CLI is not enough

Fix these through the API and then re-verify:

| Field | Symptom | Fix |
| --- | --- | --- |
| `subtitle` | Silently not applied | It lives on `appInfoLocalizations`, not `appStoreVersionLocalizations`. |
| Promotional text | Silently ignored | The attribute is `promotionalText`; `promoText` no longer exists. |
| Age rating | Partially applied | Set `ageRatingOverrideV2` and the 2026 descriptors (`socialMedia`, `messagingAndChat`, `userGeneratedContent`). `ageRatingOverride` and `ageRatingOverrideV2` conflict — set only one. |
| Price | Missing | `POST /v1/appPriceSchedules` with `included.appPrices` and an `appPricePoint` relationship. Free price point is `"0.0"`. |
| Content rights | Missing | Set `contentRightsDeclaration` on the app. |
| Availability | **Defaults to one territory** | See §5. |

### Character limits

| Field | Limit |
| --- | --- |
| Name | 30 |
| Subtitle | 30 |
| Promotional text | 170 |
| Description | 4000 |
| Keywords | 100 (comma-separated, no spaces) |
| What's New | 4000 |

Validate counts programmatically before pushing. A silent truncation is a
rejection risk.

---

## 4. Age rating

Answer the current questionnaire honestly. For any social app expect:

- `socialMedia: true`
- `messagingAndChat: true`
- `userGeneratedContent: true`
- `unrestrictedWebAccess: false` unless there is an open browser

The resulting rating for a social/UGC app with chat is typically 17+ (or 18+
where the override applies). Verify the computed rating after saving — the
declaration and the effective rating are different fields.

---

## 5. Availability — the trap that hides the app

A new app record can end up available in **one** territory. The UI shows the
version as live, the developer's own storefront works, and the app is invisible
everywhere else.

Always verify:

```text
GET /v2/appAvailabilities/<appId>/territoryAvailabilities?limit=200
```

Expect `available: true` on every intended territory **and**
`contentStatuses: ["AVAILABLE"]`.

To enable a territory:

```text
PATCH /v1/territoryAvailabilities/<id>
{ "data": { "type": "territoryAvailabilities", "id": "<id>",
            "attributes": { "available": true } } }
```

The resource id is base64 of `{"s":"<appId>","t":"<ISO3>"}`. `availableInNewTerritories`
cannot be updated after creation (`403 ... does not allow 'UPDATE'`); it only
affects storefronts Apple adds later.

### DSA trader status (EU)

If any EU territory reports:

```json
"contentStatuses": ["TRADER_STATUS_NOT_PROVIDED"]
```

the app is live everywhere **except the 27 EU countries** — US, UK, CH, NO, and
LATAM all return 200 while ES/FR/DE/IT return 404. This is not propagation.

Fix (Account Holder or Admin, UI only — no public API):

> App Store Connect → **Business** → **Agreements** tab → **Compliance** →
> **Digital Services Act** → *Complete Compliance Requirements*

Then optionally per app: **App Information → App Store Regulations and Permits
→ Digital Services Act → Edit**.

It is a legal self-assessment: "trader" publishes contact details on the
product page; "non-trader" does not, and EU consumers are told consumer
protection rights do not apply. **The account holder must decide.** After
completing it, EU storefronts appear within hours; no new build or review.

---

## 6. Screenshots and creative assets

- Upload screenshot sets with `POST /v1/appScreenshotSets`, then
  `POST /v1/appScreenshots`, PUT the `uploadOperations` chunks, and PATCH
  `uploaded: true` with the MD5 as `sourceFileChecksum`.
- Poll `assetDeliveryState` until `COMPLETE` for every image in every locale.
- Creative assets (header / search results) live in the Asset Library and are
  reviewed **separately** from a version. An asset must be `APPROVED` before it
  can be placed on an already-approved version.

Full specs and the placement flow: `docs/asset-production-guide.md`.

---

## 7. Review information

- **Sign-in required**: only if the app has a credential-based login. If auth
  is Sign in with Apple or email OTP, leave it **off** (`demoAccountRequired:
  false`) and explain the path in the notes. Empty username/password fields
  with the toggle on will block submission.
- **Notes**: how to reach every feature, what the app is for, why a permission
  is needed. Under ~1000 characters, factual, no marketing.
- **Contact**: a real name, email, and phone that someone answers during
  review.
- **Demo content**: if the reviewer will land in an empty app, seed content so
  the core loop is visible without a second account.

---

## 8. Build and submit

```sh
eas build --platform ios --profile production
eas submit --platform ios --profile production
```

Or attach an existing build in App Store Connect and submit a version.

Submission via API:

```text
POST /v1/reviewSubmissions            { app, platform: "IOS" }
POST /v1/reviewSubmissionItems        { reviewSubmission, appStoreVersion | appAssetLibraryImage }
PATCH /v1/reviewSubmissions/<id>      { submitted: true }
```

Verify after submitting:

```text
GET /v1/apps/<appId>/appStoreVersions?limit=1     → appStoreState
GET /v1/apps/<appId>/reviewSubmissions?limit=1    → state, submittedDate
GET /v1/appStoreVersions/<versionId>/build        → processingState
```

Expected: version `WAITING_FOR_REVIEW`, submission `WAITING_FOR_REVIEW`, build
`VALID`.

### Release options

- **Manual** — after approval the version sits in `PENDING_DEVELOPER_RELEASE`
  until someone presses Release. Safer for a first launch: you can inspect the
  public listing first.
- **Automatic** — goes live immediately on approval.

Record which one was chosen. A manual release that nobody presses looks exactly
like a failed approval to the owner.

---

## 9. Post-approval verification

```sh
# public listing, per storefront
curl -s -o /dev/null -w "%{http_code}\n" -L "https://apps.apple.com/us/app/id<APP_ID>"

# lookup API (lags the web page by minutes to hours)
curl -s "https://itunes.apple.com/lookup?id=<APP_ID>&country=us"
```

Check:

- `READY_FOR_SALE` on the version.
- 200 in every intended storefront, including at least one EU country if trader
  status was declared.
- `currentVersionReleaseDate` matches the release you intended.
- The listing shows the right subtitle, screenshots, and description.
- Availability is 100% of intended territories with `AVAILABLE` status.

Note: `itunes.apple.com/lookup` can return 0 results for hours after release
while `apps.apple.com` already serves the page. Trust the web page first.

---

## 10. Rejection handling

Read the guideline number before changing anything:

| Guideline | Typical cause | Fix |
| --- | --- | --- |
| 1.2 | UGC without report/block/moderation | Add reporting, blocking, content filter, EULA link |
| 2.1 | Crash, broken login, empty app | Reproduce on a clean device with a fresh account |
| 2.3.3 | Screenshots show features not in the build | Re-capture from the shipped build |
| 4.2 | Minimum functionality | Explain the core utility in the notes; add substance |
| 5.1.1 | Missing privacy policy / undeclared data | Fix the policy and the privacy answers together |
| 5.1.1(v) | No account deletion | Implement real deletion, not deactivation |
| 3.1.1 | Digital goods sold outside IAP | Move to IAP or remove the purchase |

Reply in the Resolution Center with the guideline, the change, and where to
look. Never argue about the guideline; fix the experience.
