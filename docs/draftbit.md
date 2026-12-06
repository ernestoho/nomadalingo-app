# Draftbit in this repository

Draftbit is a design/preview tool, not part of the build. Its GitHub integration
does three things that collide with this repo, so the integration is kept on a
throwaway branch and never on `main`.

## What went wrong

Draftbit imported the repo on `main` and pushed a branch named
`draftbit-working-b7af8dfe-0965-4716-b15e-cc105fa5e69a`. Its four commits
contain **no application code at all** — only the package-manager switch that
Draftbit performs on import:

```text
package.json       "packageManager": "npm@10.9.0"  →  "yarn@4.19.0"
package-lock.json  deleted
yarn.lock          added (12,957 lines)
.yarnrc.yml        added
.gitignore         + .yarn/install-state.gz
```

That is the conflict. Every install in this repo — CI, `npm ci`, EAS, the
Codex environment — expects the npm lockfile. Merging that branch would either
break installs or silently swap the dependency graph for a lockfile nobody
reviewed.

It also diverged from the work that matters: the branch sits on `main`, not on
`feat/paypal-tickets-club-pass`, so previewing it previews 1.0.

## The rule

| Thing | Where it points |
| --- | --- |
| `main` | 1.0, live on the App Store. Frozen until the 2.0 line ships. |
| `feat/paypal-tickets-club-pass` | the work. Everything merges here. |
| `preview/draftbit` | a disposable mirror of the work, for Draftbit only. |

Draftbit connects to **`preview/draftbit`**. Never to `main`, never to the
feature branch.

Why a mirror instead of pointing Draftbit at the feature branch: Draftbit pushes
back. Pointed at `feat/paypal-tickets-club-pass`, its next sync commits the yarn
switch (and any draft screen it holds) straight into the branch we ship. Pointed
at `preview/draftbit`, the same commits land somewhere disposable.

## Refreshing the preview

When the screens move and the preview is stale:

```sh
git fetch origin
# --no-track matters: without it the mirror silently starts tracking the
# feature branch, and a later `git push` from it would push there.
git branch -f --no-track preview/draftbit origin/feat/paypal-tickets-club-pass
git push --force-with-lease origin preview/draftbit
git branch --set-upstream-to=origin/preview/draftbit preview/draftbit
```

Then pull/refresh in Draftbit. Anything Draftbit already committed to the old
`preview/draftbit` is discarded by the force-push, which is the point: the
feature branch is the source of truth, the preview branch is a rendering of it.

## Connecting Draftbit (dashboard, not CLI)

1. In the Draftbit project, open **Settings → GitHub**.
2. Change the connected branch to `preview/draftbit` and save.
3. Re-sync / pull so Draftbit reads that branch instead of `main`.
4. If Draftbit created a `draftbit-working-…` branch, delete it in GitHub after
   the re-sync succeeds — it is not needed once the branch is set explicitly.

Draftbit keeps its draft screens in its own cloud. Deleting a GitHub branch does
not touch them.

## Guards that are in place

- **`.github/workflows/repo-guard.yml`** fails any push or PR whose tree
  contains `yarn.lock`/`pnpm-lock.yaml`, is missing `package-lock.json`, or
  declares a non-npm `packageManager`. Pushes to `preview/**` are exempt, because
  that branch exists precisely to absorb Draftbit's conversion.
- **The same workflow** fails any pull request into `main` that does not carry
  the `release` label, so a merge into `main` is a decision rather than a reflex.
- **`opencode.jsonc`** no longer declares a `draftbit` MCP server. The entry
  pointed at `https://draftbit.com`, which is not an MCP endpoint; it failed to
  connect on every session and was removed on 2026-12-06.

## If the branch comes back

A new `draftbit-working-…` branch is not an emergency — it means the integration
was reconnected to a branch it should not own. Do not merge it, do not rebase
the work onto it. Check it contains no app code:

```sh
git fetch origin
git diff --stat origin/main...origin/<draftbit-branch> -- . ':!yarn.lock' ':!package-lock.json'
```

If that prints only manifest files, delete the branch and fix the connected
branch in Draftbit's settings.
