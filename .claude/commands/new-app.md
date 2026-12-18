---
description: Start the Expo App Factory workflow for a new app
argument-hint: <app idea>
---

Use the app-factory subagent's operating contract (.claude/agents/app-factory.md) for this whole run.

Start a new app using the Expo App Factory process.

App idea: $ARGUMENTS

Do this now, without waiting to be asked for each step:

1. Read `docs/app-launch-playbook.md` in full.
2. Extract what is already known from the idea above. Then ask **one** concise
   round of questions covering only what is genuinely missing:
   - one-line pitch and target audience
   - core loop (what the user does in the first 60 seconds)
   - platforms (iOS, Android, web)
   - business model (free, paid, subscription, ads)
   - store locales / languages
   - account model (auth providers, whether accounts exist at all)
   - backend preference (Supabase, other, none)
   - brand direction (colors, fonts, tone) if it is not obvious from the idea
3. Create `docs/launches/<app-slug>.md` from
   `templates/app-launch-checklist.md` and fill in:
   - the product brief
   - the screen inventory
   - all 12 phases set to `NOT_STARTED`
   - all 10 gates set to `NOT_STARTED`
   - the requirements-refresh table with today's date and "not yet checked"
4. Report the plan: phases, the gates that will block release, and the two or
   three decisions that most affect the timeline (auth model, UGC surface,
   monetization).
5. Begin phase 1 only after the brief is confirmed. Scaffold according to
   `docs/expo-development-standards.md`.

Rules for this run:

- Do not skip phases 3–12 because the code compiles.
- Do not mark a gate `PASS` without the evidence named in
  `docs/quality-assurance-checklist.md`.
- Stop and ask before any production build, store submission, pricing change,
  credential change, or production database mutation.
- If this repository already contains a live app, do not modify its production
  files; create the new app in a separate directory or repository.
