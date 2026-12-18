# AGENTS.md

This repository is both a **shipped app** (NómadaLingo, live on the App Store)
and the **reference implementation of our Expo App Factory**: the process,
standards, and templates we reuse for every new app.

Two things follow from that, and they are not negotiable.

---

## 1. The lifecycle rule

An app is **not done when the code works**.

```text
1  Project initialization
2  Development and implementation
3  UI/UX quality assurance
4  Branding and asset production
5  App Store screenshot creation
6  Metadata and store listing preparation
7  Technical validation and compliance
8  Production builds
9  App Store submission
10 Google Play submission
11 Review monitoring and issue resolution
12 Final approval and release verification
```

"Screens are finished" is the end of phase 2 of 12. Never describe an app as
complete, ready, or shipped unless phase 12 has been verified — with a store
page, a clean-device install, and an availability check.

---

## 2. Mandatory reading

Read the file **in full** before acting. Do not answer from memory: store rules
change monthly.

| When the task is… | Read |
| --- | --- |
| Creating a new app / "build me an app" | `docs/app-launch-playbook.md` |
| Stack, structure, conventions | `docs/expo-development-standards.md` |
| Icons, splash, screenshots, store art | `docs/asset-production-guide.md` |
| Anything App Store Connect | `docs/app-store-submission.md` |
| Anything Google Play | `docs/google-play-submission.md` |
| A QA pass or "is it ready?" | `docs/quality-assurance-checklist.md` |
| Previewing or driving the app (Maestro, Viewer, UI flows) | `docs/maestro-preview.md` |
| Working in a Claude Code cloud session (no Mac, cloud preview) | `docs/claude-code-cloud.md` |
| Preparing a release or submission | `docs/app-store-submission.md` + requirements refresh |
| A rejection or review question | `docs/app-launch-playbook.md` phase 11 |
| Why a decision was made | `docs/lessons-learned.md` |

`docs/agent-operating-rules.md` is loaded automatically into every session and
is the compact contract behind this file.

---

## 3. When the user asks for a new app

Do all of this **without being asked**:

1. Read `docs/app-launch-playbook.md`.
2. Collect the product brief (phase 1 inputs). Ask only what is missing — one
   concise round of questions.
3. Create `docs/launches/<app-slug>.md` from
   `templates/app-launch-checklist.md`.
4. Fill the brief, list all 12 phases, set all 10 gates to `NOT_STARTED`.
5. Scaffold following `docs/expo-development-standards.md`.
6. Work phase by phase. Update the checklist after every phase and every gate
   change.
7. Stop at the human-authorization boundaries in §5.

The user should never have to ask for a checklist, a screenshot plan, a
metadata plan, or a submission plan. Those *are* "build me an app".

---

## 4. Gates

Ten gates, defined in `docs/quality-assurance-checklist.md`:

1. Development readiness
2. UI/UX validation
3. Branding and asset completeness
4. Screenshot validation
5. Metadata completeness
6. Technical and compliance
7. Production build verification
8. Submission readiness
9. Review feedback resolution
10. Final approval and release verification

Statuses: `NOT_STARTED`, `IN_PROGRESS`, `PASS`, `FAIL`, `BLOCKED`, `N/A`.

- `PASS` requires the evidence named in the QA doc — command output, API
  response, or device observation.
- `FAIL` stops the phase. Fix, re-run, re-record.
- `BLOCKED` means a human must act. Say exactly what and where.
- `N/A` requires a written reason.

A failed gate is reported as a failure, first, in plain language.

Before reporting any gate status, run the validator:

```sh
node scripts/validate-launch-checklist.mjs docs/launches/<app-slug>.md
```

It rejects `PASS` without real evidence, `N/A` without a reason, `BLOCKED`
without a recorded blocker, and a missing phase or gate. Its exit code is the
gate state: `0` valid, `1` invalid.

---

## 5. Hard stops — never without explicit approval

- Trigger a production build or store submission.
- Change bundle ID, package name, app record, signing credentials.
- Change pricing, availability, or release settings.
- Read/rotate secrets or change production environment variables.
- Destructive database operations on production.
- DNS, hosting, or deployment configuration changes.
- Delete or transfer an app record.

State what will happen, what it costs, and what is irreversible. Then wait.

Safe without asking: reading code, `tsc`, lint, `expo-doctor`, tests, generating
assets locally, writing docs, editing source in a branch, reading store APIs.

---

## 6. Protect the live app

NómadaLingo 1.0 is **live**. In this repository:

- Do not modify production source, `app.json` identifiers, `eas.json`,
  `store.config.json`, Supabase production data, or deployment settings as part
  of tooling or documentation work.
- Do not rebuild, resubmit, or republish to "check" something. Read the API.
- Documentation and agent-config changes are safe. Production changes are not.
- If a task could affect the live app, stop and ask.

---

## 7. Requirements refresh — every release

Before preparing any submission, re-check and record the date:

- Apple App Review Guidelines — <https://developer.apple.com/app-store/review/guidelines/>
- Apple upcoming requirements — <https://developer.apple.com/news/upcoming-requirements/>
- Google Play policy updates — <https://support.google.com/googleplay/android-developer/answer/9974834>
- Google Play target API level — <https://support.google.com/googleplay/android-developer/answer/11926878>

A previous approval never implies the same rules. If a rule changed, update the
playbook in the same commit as the fix.

---

## 8. Progress tracking

- One file per app: `docs/launches/<app-slug>.md`.
- It is the source of truth — not the chat history.
- Contains: brief, phase table, gate table with evidence, submission IDs,
  blockers, live URL.
- Never copy project-specific facts into `docs/` master files or `templates/`.

---

## 9. Commands

| Command | Use |
| --- | --- |
| `/new-app <idea>` | Start the full factory workflow for a new app |
| `/launch-status` | Report phases, gates, blockers from the launch checklist |
| `/preview [screen]` | Show the branch on a cloud iOS simulator and the web, with screenshots (Claude Code) |

OpenCode reads these from `.opencode/`, Claude Code from `.claude/`. Keep the
two copies in step when one changes.

---

## 10. Reporting

Lead with the gate state and the evidence, then the fix:

```text
Gate 6 — compliance: BLOCKED
  EU storefronts report TRADER_STATUS_NOT_PROVIDED (27 countries).
  Fix: owner declares trader status in Business → Agreements.
  Everything else in Gate 6 passes.
```

No success claim without a verification step behind it.
