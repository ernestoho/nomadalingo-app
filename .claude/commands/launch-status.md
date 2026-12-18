---
description: Report launch phase and gate status for one or all apps
argument-hint: [app-slug]
allowed-tools: Bash(ls:*), Bash(node scripts/validate-launch-checklist.mjs:*)
---

Report the current launch status.

Launch checklists on disk:

!`ls -1 docs/launches/*.md 2>/dev/null || echo "no launch checklists yet"`

For the app named in $ARGUMENTS (or the most recently modified checklist if no
argument was given):

1. Read the checklist.
2. Run `node scripts/validate-launch-checklist.mjs <checklist path>` and include
   its verdict. If it reports `INVALID`, that is the headline of your report.
3. Report in this order:
   - current phase and its status
   - a one-line table of the 10 gates with status
   - every `FAIL` and `BLOCKED` gate, with the exact evidence recorded and the
     action required
   - any phase that is `PASS` without evidence (treat that as a defect and say
     so)
   - the next concrete action, and whether it needs human authorization
4. Do not modify the checklist unless asked to update it.

If the checklist does not exist, say so and offer to create it from
`templates/app-launch-checklist.md`.

Keep the report short. Lead with blockers, not with completed work.
