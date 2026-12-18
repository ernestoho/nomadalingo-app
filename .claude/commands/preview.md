---
description: Show the current branch on an iOS simulator in the cloud and on the web, with screenshots and video, no Mac needed
argument-hint: [screen or flow to check]
---

Preview this branch for the owner. Focus: $ARGUMENTS (if empty: the screens this
branch changed, else the signed-out smoke path).

Read `docs/claude-code-cloud.md` §3–§5 first, then:

1. **Checks.** `npm run lint`, `npx tsc --noEmit`, `npx expo-doctor`. Fix
   failures before going on; a preview of broken code wastes build credit.
2. **Web preview** (§3). Start Metro web, open headless Chromium, capture the
   focus screens at 430×932 with `scripts/screenshot-web.mjs`. Look at every
   image yourself before showing it. Fix layout bugs and re-capture.
3. **Push** the branch (never `main`).
4. **iOS device, free path** (§4). Expo connector `workflow_run` on
   `.eas/workflows/preview.yml` for this branch; on failure read
   `workflow_logs`, fix, push, re-run. Take the simulator build's archive URL
   from `build_info`, then dispatch `ios-preview.yml` with `gh api` REST calls
   (§4 step 5 — `gh workflow run` fails in cloud sessions), poll the run,
   download the `ios-preview` artifact, and look at every screenshot
   yourself.
5. **Live device, only if the Expo plan is paid** (§5). `simulator_start` with
   the `buildId`, drive it with `automation_*`, a `note` on every step, give
   the owner the `dashboardUrl`, stop it when done. On the free plan skip this
   step and say so in one line.
6. **Report** to the owner, in their language:
   - checks: pass/fail
   - iOS smoke on the GitHub Mac runner: pass/fail, with the run link (video inside)
   - the live simulator `dashboardUrl`, when §5 applies
   - the web preview URL
   - what you fixed, and anything still wrong, first
     Then stop the simulator if the owner is not about to use it.

This is preview evidence only. It does not move any launch gate to `PASS` on
its own; record it in `docs/launches/<app>.md` as evidence where it applies.
