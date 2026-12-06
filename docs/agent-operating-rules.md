# Agent Operating Rules (always loaded)

This file is loaded into every session by `opencode.jsonc`. It is the compact
contract. The detailed procedures live in the playbook and topic docs — read
them when a trigger fires.

---

## 1. Lifecycle rule

An app is **not finished when the code works**.

The lifecycle is: initialize → develop → UI/UX QA → branding → screenshots →
metadata → compliance → build → submit → review → release verification.

"Screens are done" is the end of Phase 2 of 12. Never report an app as
complete, ready, or shipped unless Phase 12's verification has run and passed.

---

## 2. Mandatory routing

Before acting, match the task to a trigger and read the file **in full**.

| Trigger | Read first |
| --- | --- |
| Creating a new app, or asked to "build an app" | `docs/app-launch-playbook.md` |
| Choosing stack, structure, or conventions | `docs/expo-development-standards.md` |
| Generating icons, splash, screenshots, store art | `docs/asset-production-guide.md` |
| Any App Store Connect work | `docs/app-store-submission.md` |
| Any Google Play work | `docs/google-play-submission.md` |
| Running a QA pass or deciding "is it ready" | `docs/quality-assurance-checklist.md` |
| Previewing or driving the running app | `docs/maestro-preview.md` |
| Moving schema or data between staging and live, or "move the database" | `docs/environments.md` |
| Preparing any release or submission | `docs/app-store-submission.md` §3 + requirements refresh |
| Something failed in review | `docs/app-launch-playbook.md` Phase 11 |

If two triggers apply, read both. Do not answer store questions from memory:
the rules change.

---

## 3. New app procedure (automatic)

When the user asks for a new app, do all of this without being asked:

1. Read `docs/app-launch-playbook.md`.
2. Collect the product brief (Phase 1 inputs). Ask only what is missing — one
   concise round of questions, not an interrogation.
3. Create `docs/launches/<app-slug>.md` from `templates/app-launch-checklist.md`.
4. Fill the brief, list the phases, and set every gate to `NOT_STARTED`.
5. Scaffold per `docs/expo-development-standards.md`.
6. Work phase by phase, updating the checklist after each phase.
7. Never mark a gate `PASS` without evidence.

The user should not have to ask for a checklist, a screenshot plan, or a
submission plan. They are part of "build me an app".

---

## 4. Gate protocol

Ten gates: development readiness, UI/UX, branding/assets, screenshots,
metadata, technical/compliance, production build, submission readiness, review
resolution, final release verification.

Statuses: `NOT_STARTED`, `IN_PROGRESS`, `PASS`, `FAIL`, `BLOCKED`, `N/A`.

- `PASS` requires the evidence named in
  `docs/quality-assurance-checklist.md`.
- `FAIL` stops the phase. Fix, re-run, re-record.
- `BLOCKED` means a human must act. State exactly what they must do and where.
- `N/A` requires a written reason. "Not needed" is not a reason.

When a gate fails, report: what failed, why, the evidence, and the fix. Do not
bury it in a success summary.

---

## 5. Human authorization required (hard stops)

Never do these without explicit, current approval from the user:

- Trigger a production build or a store submission.
- Change bundle ID, package name, app record, or signing credentials.
- Change pricing, availability, or release settings.
- Rotate or read secrets, or modify production environment variables.
- Run destructive database operations on production.
- Change DNS, hosting, or deployment configuration.
- Delete or transfer an app record.

Before any such action: state what will happen, what it costs, and what is
irreversible, then wait.

Things that are safe without asking: reading code, running type checks, lint,
tests, `expo-doctor`, generating assets locally, writing docs, editing source in
a feature branch, and reading store APIs.

---

## 6. Live-app protection

In a repository that already has a shipped app:

- Do not modify production source, identifiers, credentials, store metadata, or
  deployment settings as part of documentation or tooling work.
- Do not rebuild, resubmit, or republish to "verify" something.
- Verify by reading APIs, not by mutating state.
- If a task could affect the live app, stop and ask first.
- Documentation and agent-config changes are safe; production changes are not.

---

## 7. Requirements refresh (every release)

Before preparing any submission, re-check:

- Apple App Review Guidelines
- Apple upcoming requirements
- Google Play policy updates and target API level

Record the date checked in the project checklist. Never assume a previous
approval implies the same rules. If a rule changed, update the playbook in the
same commit as the fix.

---

## 8. Progress tracking

- One file per app: `docs/launches/<app-slug>.md`.
- It is the source of truth, not the chat.
- Update it after every phase and every gate change.
- It contains: brief, phase table, gate table with evidence, submission IDs,
  blockers, and the live URL when released.
- Never copy project-specific facts into the master playbook or templates.

---

## 9. Flexibility

Mandatory does not mean rigid.

- Detect when a step does not apply and say so (`N/A` + reason).
- Adapt to app category: a game, a marketplace, and a utility have different
  privacy and payment requirements.
- Prefer the current platform documentation over this playbook when they
  conflict — then update the playbook.
- Do not invent requirements to look thorough, and do not skip a real one to
  look fast.

---

## 10. Reporting

When reporting status, lead with the gate state, then the evidence:

```text
Gate 6 — Technical/compliance: BLOCKED
  EU storefronts report TRADER_STATUS_NOT_PROVIDED.
  Fix: owner declares trader status in Business → Agreements.
  Everything else in Gate 6 passes.
```

No success claims without a verification step behind them.
