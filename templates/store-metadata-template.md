# Store Metadata Template

Copy the relevant sections into `store.config.json` (for `eas metadata:push`)
and into the project's launch checklist for the human-readable record.

---

## Identity

| Field | Value | Notes |
| --- | --- | --- |
| App name (store) | | ≤ 30 chars, same across locales unless localization requires otherwise |
| Bundle ID | | permanent |
| SKU | | permanent, internal |
| Primary language | | decides the default storefront language |
| Primary category | | |
| Secondary category | | optional |

---

## Localization: `<locale>` (repeat per locale)

| Field | Limit | Value | Count |
| --- | --- | --- | --- |
| Title | 30 | | |
| Subtitle | 30 | | |
| Promotional text | 170 | | |
| Description | 4000 | | |
| Keywords | 100 | | |
| What's New | 4000 | | |
| Support URL | — | | |
| Marketing URL | — | | |
| Privacy policy URL | — | | |

Rules:

- Subtitle: one concrete benefit, not a category label. It is the second thing
  a user reads in search.
- Keywords: comma-separated, **no spaces after commas**, no competitor names, no
  words already in the title, singular forms.
- Promotional text is editable without review — use it for timely copy.
- Description: first two lines must work as the preview. Then a short feature
  block in caps, then a closing sentence.
- Do not machine-translate. Localize: a Spanish listing written in English
  structure reads as a translation.

---

## Description skeleton

```text
<One-line promise.>

<What the app is, in two sentences, for a specific person.>

<FEATURE NAME IN CAPS>
<What it does and why it matters. One or two sentences.>

<FEATURE NAME IN CAPS>
<...>

<TRUST / SAFETY SECTION>
<How the user stays in control: report, block, delete, privacy.>

<AVAILABLE IN X AND Y>
<Language support.>

<Closing sentence that names the outcome, not the features.>
```

---

## Review information

| Field | Value |
| --- | --- |
| Sign-in required | yes / **no** |
| Demo username | only if a password exists |
| Demo password | only if a password exists |
| Contact name | |
| Contact email | |
| Contact phone | |

**Review notes** (≤ ~1000 chars, factual):

```text
<What the app is and who it is for.>

<How to sign in: e.g. "Tap Continue with Apple, or enter any email address and
use the 8-digit code sent to it. There is no password.">

<What to look at first: the screen and the action that demonstrates the core
loop.>

<Any content that requires a second account, and how the reviewer can see it
without one (seeded demo data).>

<Anything that looks like a bug but is intentional.>
```

Do **not** write marketing copy here. Reviewers need facts.

---

## Age rating (Apple)

| Question | Answer |
| --- | --- |
| Social media | |
| Messaging and chat | |
| User-generated content | |
| Unrestricted web access | |
| Profanity or crude humour | |
| Mature or suggestive themes | |
| Violence | |
| Gambling / contests | |
| Alcohol, tobacco, drugs | |
| Medical / treatment information | |

Verify the computed rating after saving. `ageRatingOverride` and
`ageRatingOverrideV2` conflict — set one.

---

## Privacy inventory

One row per data type. This feeds both the App Store privacy answers and the
Google Play data safety form, and must match the privacy policy.

| Data type | Collected | Linked to identity | Used for tracking | Purpose | Stored where |
| --- | --- | --- | --- | --- | --- |
| Email | | | | account | |
| Name | | | | profile | |
| User ID | | | | account | |
| User content (bio, messages) | | | | product | |
| Location | | | | | |
| Contacts | | | | | |
| Diagnostics | | | | | |
| Purchases | | | | | |

If a row says "collected" but the policy does not mention it, the policy is
wrong. If the policy mentions something the app does not collect, remove it.

---

## Release settings

| Setting | Value |
| --- | --- |
| Release type | manual / automatic |
| Phased release | on / off |
| Availability | all territories / list |
| Price | free / tier |
| DSA trader status | declared / pending (EU) |
| Content rights | uses third-party content / does not |

---

## Pre-push validation

```sh
# URL reachability
for u in <support> <marketing> <privacy>; do
  printf '%s -> ' "$u"; curl -s -o /dev/null -w "%{http_code}\n" -L "$u"
done

# Character counts (example: description)
node -e 'console.log(process.argv[1].length)' "$(cat description-en.txt)"
```

- [ ] Every locale complete
- [ ] Every URL returns 200
- [ ] All counts within limits
- [ ] Subtitle verified in `appInfoLocalizations` after push
- [ ] `promotionalText` verified after push
- [ ] Description matches the shipped build
