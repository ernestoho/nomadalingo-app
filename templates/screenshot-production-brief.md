# Screenshot Production Brief — `<App Name>`

Fill this in before capturing. It is the contract between positioning and
production, and it prevents the "we have eight screenshots but no story" problem.

---

## 1. Basics

| Field | Value |
| --- | --- |
| App | |
| Positioning (one line) | |
| Primary market | |
| Store locales | e.g. `en-US`, `es-ES` |
| Device class | iPhone 6.9" (`APP_IPHONE_67`) |
| Output size | 1320×2868 (portrait) |
| Count | 6–8 per locale |
| Brand background | hex from `lib/brand.ts` |
| Font | brand font + fallback |

---

## 2. Story order

Rule: benefit → core loop → trust → proof. Never start with a settings screen.

| # | Screen to capture | Headline (≤ 6 words) | Supporting caption (optional) | Why this shot |
| --- | --- | --- | --- | --- |
| 01 | | | | value proposition |
| 02 | | | | core loop step 1 |
| 03 | | | | core loop step 2 |
| 04 | | | | retention hook |
| 05 | | | | trust / safety |
| 06 | | | | profile / identity |
| 07 | | | | breadth |
| 08 | | | | welcome / brand |

Headline rules:

- Benefit, not feature name. "Your community is waiting" beats "Home".
- Second person, present tense.
- No exclamation marks, no emoji in the headline.
- Must be legible at 1/6 scale.

---

## 3. Content seeding

Screenshots of empty states are unusable. Before capturing, ensure:

- [ ] At least 6 realistic profiles with varied names, photos/avatars, and bios
- [ ] At least 3 events with real-looking titles, places, and dates
- [ ] At least 2 conversations with natural messages (not "test test")
- [ ] No real personal data, no real emails, no tokens
- [ ] No debug banners, dev menus, or "localhost" strings
- [ ] Content is in the locale of the screenshot set

If the app requires a login to see content, use a seeded demo account that the
store reviewer can also use, or make the content visible before login.

---

## 4. Capture

**Local:**

```sh
xcrun simctl boot "iPhone 17 Pro Max"
xcrun simctl install booted build/<App>.app
xcrun simctl launch booted <bundle-id>
maestro test .maestro/<flow>.yaml
xcrun simctl io booted screenshot raw-01.png
```

**CI (preferred, repeatable):** GitHub Actions `macos-latest` + EAS simulator
build + Maestro. See `.github/workflows/ios-screenshots.yml`.

Record for each shot:

| Shot | Flow file | Step / deep link | Notes |
| --- | --- | --- | --- |
| 01 | | | |

---

## 5. Composition

- Canvas: exact store size, brand background, no transparency.
- Device frame: consistent across the set; the screenshot inside must be the
  real UI at native resolution.
- Headline zone: top ~25%; keep clear of the notch area.
- Padding: ≥ 6% on all sides; the store crops edges on some surfaces.
- Render HTML/CSS with headless Chrome at the exact window size (see
  `docs/asset-production-guide.md` §4).

---

## 6. Deliverables

```text
store-assets/screenshots/<locale>/01-<slug>.png
store-assets/screenshots/<locale>/02-<slug>.png
...
```

Per locale, plus a `README.md` recording the source flow and the capture date.

---

## 7. QA before upload

- [ ] Exact dimensions on every file (`sips -g pixelWidth -g pixelHeight`)
- [ ] `hasAlpha: no`
- [ ] Count within 3–10
- [ ] One complete set per locale
- [ ] Headlines localized
- [ ] Every screenshot matches a shipped feature
- [ ] No personal data or debug UI
- [ ] Readable at thumbnail size
- [ ] Uploaded and every asset `COMPLETE` in App Store Connect

---

## 8. Sign-off

| Role | Name | Date |
| --- | --- | --- |
| Copy / positioning | | |
| Capture | | |
| Upload verified | | |
