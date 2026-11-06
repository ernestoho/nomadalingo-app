# Launch Checklist — NómadaLingo

> Retrospective record of the 1.0 launch, written after release using
> `templates/app-launch-checklist.md`. It exists to prove the template is usable
> and to give the next app a real reference. Where a check was discovered late,
> that is recorded as a lesson, not backdated as a pass.

| Field | Value |
| --- | --- |
| App name | NómadaLingo |
| Slug / repo | `nomadalingo-app` / `@ernexto/nomadalingoapp` |
| Bundle ID (iOS) | `com.ernestoho.nomadalingo` |
| Package name (Android) | `com.ernestoho.nomadalingo` |
| Platforms | iOS (live), web (deployed), Android (not built) |
| Store locales | `en-US`, `es-ES` |
| Business model | free |
| Owner | Ernesto Ho |
| Started | October 2026 |
| Target release | 1.0 |
| Current phase | 12 — in progress (EU availability pending) |

---

## Product brief

**One-line pitch:** Meet people, practise languages, and find your community —
wherever you land.

**Target audience:** Digital nomads, travellers, and language learners in
Punta Cana and similar hubs.

**Core loop:** Browse local events → meet people → send a chat request → chat.

**Screen inventory:**

| Screen | Purpose | Data source |
| --- | --- | --- |
| Welcome / auth | Sign in with Apple or email code | Supabase auth |
| Onboarding | Name, bio, languages, level | `profiles` |
| Home | Feed of activity | `events`, `profiles` |
| Events / event detail | Browse and RSVP | `events`, `event_attendees` |
| People / person detail | Discover nomads | `profiles` |
| Inbox / chat | Requests and conversations | `conversations`, `messages` |
| Profile / settings | Edit, language, privacy, delete | `profiles` |

**Auth model:** Sign in with Apple (native, `signInWithIdToken`) + email OTP
(8 digits). No passwords.

**Backend:** Supabase — RLS on all tables, migrations, one Edge Function for
account deletion.

**Monetization:** none.

**Safety / UGC surface:** report profile and message, block user, server-side
content filter (CHECK constraints), chat requests require acceptance, account
deletion.

**Languages:** Spanish, English.

**Brand direction:** sand / teal / ink palette, Bricolage Grotesque + Inter.

---

## Phase progress

| # | Phase | Status | Evidence / notes | Date |
| --- | --- | --- | --- | --- |
| 1 | Project initialization | PASS | Expo SDK 57, typed routes, static `app.json`, identifiers final | 2026-10 |
| 2 | Development & implementation | PASS | All screens, auth (2 flows tested), RLS, delete-account function, seed script | 2026-10-29 |
| 3 | UI/UX QA | PASS | States implemented, both languages, safe areas, keyboard | 2026-10 |
| 4 | Branding & assets | PASS | `scripts/generate-native-brand-assets.ts` → 1024² icon, adaptive, splash | 2026-10 |
| 5 | Screenshots | PASS | 8 × 1320×2868 per locale, cloud-Mac + Maestro capture | 2026-10-30 |
| 6 | Metadata & listing | PASS | 2 locales, descriptions 1125/1154 chars, keywords 72, URLs 200 | 2026-10-30 |
| 7 | Technical & compliance | PASS | Requirements checked, privacy published, age rating 17+, content filter | 2026-10-30 |
| 8 | Production builds | PASS | Build 7, `VALID`, `usesNonExemptEncryption: false` | 2026-10-30 |
| 9 | App Store submission | PASS | Submission `d93b0694…`, `WAITING_FOR_REVIEW` | 2026-10-30 16:43 UTC |
| 10 | Google Play submission | N/A | iOS-only launch; no Play build or listing attempted | — |
| 11 | Review resolution | N/A | No rejection received; passed first review | — |
| 12 | Approval & release verification | IN_PROGRESS | `READY_FOR_SALE`, live in 148/175 territories; EU blocked by DSA | 2026-11-05 |

---

## Quality gates

| # | Gate | Status | Evidence | Date |
| --- | --- | --- | --- | --- |
| 1 | Development readiness | PASS | `tsc --noEmit` clean, lint clean, `expo-doctor` clean | 2026-10-30 |
| 2 | UI/UX validation | PASS | Full walkthrough, both languages, light mode | 2026-10 |
| 3 | Branding & asset completeness | PASS | icon 1024×1024 no alpha; splash background `#FDF8F1` | 2026-10 |
| 4 | Screenshot validation | PASS | 8 per locale, 1320×2868, all `COMPLETE` | 2026-10-30 |
| 5 | Metadata completeness | PASS | All fields both locales; URLs HTTP 200 | 2026-10-30 |
| 6 | Technical & compliance | PASS | Privacy published, age rating 17+, content filter + delete account. **Gap: DSA trader status was not checked until after release.** | 2026-10-30 |
| 7 | Production build verification | PASS | Build 7 `VALID`, Sign in with Apple entitlement present | 2026-10-30 |
| 8 | Submission readiness | PASS | Build attached, `demoAccountRequired: false`, notes 983 chars | 2026-10-30 |
| 9 | Review feedback resolution | N/A | No rejection | — |
| 10 | Final release verification | BLOCKED | Live: US, UK, CA, AU, JP, BR, MX, DO, CH, NO, IS. EU: `TRADER_STATUS_NOT_PROVIDED` | 2026-11-05 |

---

## Requirements refresh

| Source | Date checked | Change found |
| --- | --- | --- |
| Apple Review Guidelines | 2026-10-29 | 1.2 UGC, 5.1.1(v) deletion applied pre-emptively |
| Apple upcoming requirements | 2026-10-29 | 2026 age-rating descriptors applied |
| Google Play policy updates | not checked | N/A — no Play release |
| Google Play target API level | not checked | N/A — no Play release |

**Lesson:** the DSA trader declaration is a *distribution* requirement, not a
review requirement. It belongs in Gate 6, and checking it there would have
avoided a live app that is invisible in 27 countries.

---

## Identifiers and records

| Item | Value |
| --- | --- |
| Apple app ID | `6828139449` |
| EAS project ID | `6f82340f-78e3-4f89-9273-2feb038a1053` |
| EAS build ID (production) | `8ab3c413-dcaa-4727-a118-b33595ab1bca` (build 7) |
| ASC build ID | `a5ec9582-c90d-4d44-9522-085a20e7b311` |
| Build number / version | 7 / 1.0 |
| App Store submission ID | `d93b0694-3674-4672-8859-a7d3ebe0cc86` |
| Creative asset submission | `5ec00ea5-0f9d-4349-a0d3-709244994419` |
| Play release / track | none |
| Live URL | <https://apps.apple.com/us/app/id6828139449> |
| Release timestamp | 2026-11-05 21:53 UTC |

---

## Blockers

| Date | Blocker | Owner action required | Status |
| --- | --- | --- | --- |
| 2026-11-05 | EU storefronts return 404 (`TRADER_STATUS_NOT_PROVIDED`) | App Store Connect → Business → Agreements → Compliance → Digital Services Act → Complete Compliance Requirements (Account Holder or Admin) | OPEN |
| 2026-11-05 | Creative assets not placeable until approved | none — wait for asset review, then create 4 placements | WAITING |

---

## Post-launch

- [x] Store page returns 200 in the primary storefronts
- [ ] Availability = 100% of intended territories (`contentStatuses: AVAILABLE`)
- [x] Clean-device install from the store works
- [x] Core loop works from the store build
- [ ] Handover sent: live link, next-release steps, known limitations
