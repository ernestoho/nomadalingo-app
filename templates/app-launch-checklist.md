# Launch Checklist — `<App Name>`

> Copy this file to `docs/launches/<app-slug>.md` and fill it in.
> Update it after every phase. It is the source of truth for progress.

| Field | Value |
| --- | --- |
| App name | |
| Slug / repo | |
| Bundle ID (iOS) | |
| Package name (Android) | |
| Platforms | iOS / Android / Web |
| Store locales | |
| Business model | free / paid / subscription / ads |
| Owner | |
| Started | |
| Target release | |
| Current phase | 1 |

---

## Product brief

**One-line pitch:**

**Target audience:**

**Core loop** (what the user does in the first 60 seconds):

**Screen inventory:**

| Screen | Purpose | Data source |
| --- | --- | --- |
| | | |

**Auth model:**

**Backend:**

**Monetization:**

**Safety / UGC surface** (report, block, moderation, EULA):

**Languages:**

**Brand direction** (colors, fonts, tone):

---

## Phase progress

| # | Phase | Status | Evidence / notes | Date |
| --- | --- | --- | --- | --- |
| 1 | Project initialization | NOT_STARTED | | |
| 2 | Development & implementation | NOT_STARTED | | |
| 3 | UI/UX QA | NOT_STARTED | | |
| 4 | Branding & assets | NOT_STARTED | | |
| 5 | Screenshots | NOT_STARTED | | |
| 6 | Metadata & listing | NOT_STARTED | | |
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
| 1 | Development readiness | NOT_STARTED | | |
| 2 | UI/UX validation | NOT_STARTED | | |
| 3 | Branding & asset completeness | NOT_STARTED | | |
| 4 | Screenshot validation | NOT_STARTED | | |
| 5 | Metadata completeness | NOT_STARTED | | |
| 6 | Technical & compliance | NOT_STARTED | | |
| 7 | Production build verification | NOT_STARTED | | |
| 8 | Submission readiness | NOT_STARTED | | |
| 9 | Review feedback resolution | NOT_STARTED | | |
| 10 | Final release verification | NOT_STARTED | | |

Evidence must be a real artifact — a command output, an API response, or a
device observation. Placeholders are rejected. Before reporting any gate as
`PASS`, run:

```sh
node scripts/validate-launch-checklist.mjs docs/launches/<app-slug>.md
```

---

## Requirements refresh

| Source | Date checked | Change found |
| --- | --- | --- |
| Apple Review Guidelines | | |
| Apple upcoming requirements | | |
| Google Play policy updates | | |
| Google Play target API level | | |

---

## Identifiers and records

| Item | Value |
| --- | --- |
| Apple app ID | |
| EAS project ID | |
| EAS build ID (production) | |
| Build number / version | |
| App Store submission ID | |
| Play release / track | |
| Live URL | |
| Release timestamp | |

---

## Blockers

| Date | Blocker | Owner action required | Status |
| --- | --- | --- | --- |
| | | | |

---

## Post-launch

- [ ] Store page returns 200 in every intended storefront
- [ ] Availability = intended territories, `contentStatuses: AVAILABLE`
- [ ] Clean-device install from the store works
- [ ] Core loop works from the store build
- [ ] Handover sent: live link, next-release steps, known limitations
