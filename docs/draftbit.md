# Draftbit — removed 2026-12-06

Draftbit was never part of the build. It was a cloud design/preview tool that
connected to this repository through a GitHub integration and, on import,
rewrote the package manager. On the owner's instruction it has been removed
completely and its GitHub integration disconnected.

## What was removed

| Thing | State |
| --- | --- |
| `preview/draftbit` (local and `origin`) | deleted |
| `draftbit-working-b7af8dfe-0965-4716-b15e-cc105fa5e69a` | deleted |
| `draftbit-working-c5602c5f-6e1d-42ca-ae68-64472b99b217` | deleted |
| Draftbit GitHub App install | owner action, see below |
| Draftbit MCP server | already absent from `opencode.jsonc` (removed 2026-12-06) |

`feat/paypal-tickets-club-pass`, `main`, and `feat/venues-sponsors-photos` are
untouched. The PayPal implementation stays on the feature branch.

With those branches gone, the only branches on `origin` are `main` and the
working feature branches.

## Disconnecting the integration

The GitHub App installation cannot be removed from a repository token. The app
is installed on the owner's GitHub account, so it is removed there:

1. <https://github.com/settings/installations> → **Draftbit** → **Configure**.
2. Either **Uninstall** (removes access everywhere) or remove
   `ernestoho/nomadalingo-app` from *Repository access* and save.
3. Optionally archive the project in the Draftbit dashboard so it stops
   attempting a sync; Draftbit keeps its cloud screens until the project is
   deleted there.

Measured 2026-12-06: the repository has **no webhooks and no deploy keys**, so
the GitHub App installation is the only inbound integration; deleting the
branches already stops any push from reaching a branch this repo tracks.

## Why it was removed

Draftbit's import commits contained no application code — only the
package-manager switch it performs:

```text
package.json       "packageManager": "npm@10.9.0"  →  "yarn@4.19.0"
package-lock.json  deleted
yarn.lock          added
.yarnrc.yml        added
.gitignore         + .yarn/install-state.gz
```

Every install here (CI, `npm ci`, EAS) expects the npm lockfile, so a merged
working branch would have broken installs or silently swapped the dependency
graph. The integration also pointed at `main` for 1.0, so its previews were of
the shipped app rather than the 2.0 work.

It provided no value that the deployed previews do not: the app is previewed at
its real URLs, from the real source, against the real backend.

## What stays

- **`.github/workflows/repo-guard.yml`** is unchanged and still runs. It now
  protects against *any* tool or contributor introducing `yarn.lock` /
  `pnpm-lock.yaml`, deleting `package-lock.json`, or declaring a non-npm
  `packageManager`. Its `preview/**` exemption is inert but harmless.
- **`main` remains frozen** behind the `release` label rule.

## If Draftbit comes back

A reconnected integration will create a `draftbit-working-…` branch. Do not
merge it. Check it carries no app code:

```sh
git fetch origin
git diff --stat origin/main...origin/<draftbit-branch> -- . ':!yarn.lock' ':!package-lock.json'
```

If that prints only manifest files, delete the branch and disconnect the
integration again at the link above.
