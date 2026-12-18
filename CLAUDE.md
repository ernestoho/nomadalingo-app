# CLAUDE.md

Claude Code reads this file at the start of every session, local or cloud.
The rules themselves live in the two files below; this file only adds how to
apply them when there is no Mac, no Xcode and no local simulator.

@AGENTS.md
@docs/agent-operating-rules.md

---

## Working autonomously

The owner is not a developer. Act like an operator, not an assistant:

- Do the work end to end without asking: read, edit, run checks, commit, push
  your own branch, open a pull request, trigger **preview** builds and tests,
  start a cloud simulator, take screenshots, fix what they show.
- Ask only at the hard stops in `AGENTS.md` §5 and `docs/agent-operating-rules.md`
  §5. The project's `.claude/settings.json` and
  `.claude/hooks/require-approval.mjs` enforce the same list, so a prompt you
  see from them is the real boundary, not a suggestion to work around.
- Never work on `main`. One branch per task, named `claude/<short-task>`.
  `main` is frozen: a pull request into it needs the `release` label, which
  only the owner adds.
- Report in plain Spanish or English (match the owner), gate state first,
  evidence second, as in `AGENTS.md` §10. No jargon without a one-line gloss.

## Seeing the app without a Mac

Read `docs/claude-code-cloud.md` in full before previewing, building or
capturing anything. Summary of the loop:

1. **Code checks** in the session: `npm run lint`, `npx tsc --noEmit`,
   `npx expo-doctor`.
2. **Web preview** in the session: Metro web server plus headless Chromium and
   `scripts/screenshot-web.mjs` at a phone size. Proves logic and layout.
3. **Real iOS preview**, free: the `preview` EAS workflow builds a simulator
   app, then `.github/workflows/ios-preview.yml` runs it on a GitHub Mac
   runner with Maestro and returns screenshots and a video. With a paid Expo
   plan, also start an Expo cloud simulator and send the owner its
   `dashboardUrl` to watch and tap live.
4. **Store screenshots** still come from `.github/workflows/ios-capture-v2.yml`,
   the pipeline Apple approved. Do not invent a new one.

A web screenshot is not device evidence. Gate 2's device checks need step 3.
