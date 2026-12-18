# Running the App Factory in Claude Code cloud sessions

How an agent builds, previews and verifies this app from a browser tab, with no
Mac, no Xcode and no local simulator. It replaces nothing in the playbook: the
12 phases, the 10 gates and the hard stops are the same. It only changes
**where** each step runs.

Read with `docs/maestro-preview.md` (what each preview can and cannot prove)
and `docs/lessons-learned.md` (why the capture pipeline is built the way it is).

---

## 1. Where each step runs

| Step                                    | Runs on                       | Tool                                                     |
| --------------------------------------- | ----------------------------- | -------------------------------------------------------- |
| Edit code, lint, typecheck, expo-doctor | Claude Code cloud VM          | shell                                                    |
| Web preview at phone size               | Cloud VM                      | Metro + headless Chromium + `scripts/screenshot-web.mjs` |
| iOS simulator build                     | Expo build servers            | `.eas/workflows/preview.yml` via Expo connector          |
| Native smoke test, recording, shots     | GitHub `macos-latest` runner  | `.github/workflows/ios-preview.yml` (free)               |
| Live device the owner can watch and tap | Expo cloud simulator          | Expo connector, **paid Expo plan only** (§5)             |
| Web preview URL to share                | Expo Hosting, alias `preview` | same workflow, `deploy` job                              |
| App Store screenshots                   | GitHub `macos-latest` runner  | `.github/workflows/ios-capture-v2.yml` (unchanged)       |
| Production build, submit, release       | Expo                          | **hard stop**, owner approval                            |
| Store state checks                      | App Store Connect API         | read-only, see `docs/app-store-submission.md`            |

The capture pipeline stays on GitHub on purpose: it is the one Apple approved,
it is free on a public repo, and its quirks are documented in
`docs/maestro-preview.md` §9.

---

## 2. One-time owner setup

All in a browser. About 15 minutes.

1. **Plan.** Claude Code cloud sessions need a Pro, Max, Team or Enterprise
   seat with Claude Code.
2. **GitHub.** At <https://claude.ai/code>, connect GitHub and install the
   Claude GitHub App on `ernestoho/nomadalingo-app`.
3. **Cloud environment.** Create one named `nomadalingo`:
   - **Network access:** Limited, with _Allow package managers_ on, plus these
     allowed domains:
     `expo.dev`, `*.expo.dev`, `*.expo.app`, `exp.host`,
     `ccbxqpsxfgqqrwpkofba.supabase.co`,
     `developer.apple.com`, `support.google.com`, `get.maestro.mobile.dev`,
     `*.actions.githubusercontent.com`, `*.blob.core.windows.net`
     (the last two let the agent download the preview screenshots)
   - **Setup script:** `bash scripts/cloud-setup.sh`
   - **Environment variables:** only public values, the same two as `.env`:
     `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
     Never a service-role key, Apple key or Expo token here: every command in
     the session can read environment variables.
4. **Connectors** (claude.ai → Settings → Connectors): turn on **Expo**
   (builds, workflows, cloud simulators, TestFlight, store reviews) and
   **Supabase** if the task touches the backend. Connector traffic goes
   through Anthropic, so it needs no allowed domain and no token in the VM.
5. **Expo ↔ GitHub.** On expo.dev → project `nomadalingoapp` → GitHub, link
   this repository, so workflows can build any pushed branch.
6. **Mode.** Start sessions in **Auto** mode. The agent then works without
   prompts, and still stops at every hard stop (§6).

---

## 3. Web preview inside the session

Proves product logic, copy and layout at a phone size. It cannot prove safe
areas, keyboard avoidance or native controls (`docs/maestro-preview.md` §3).

```sh
# Metro web dev server, hot reload. Use 127.0.0.1, not localhost.
npx expo start --web --port 8081 &

# Headless Chromium with the DevTools port the screenshot script expects.
chromium --headless=new --no-sandbox --remote-debugging-port=9222 about:blank &

# iPhone 6.9" logical size. See the script header for --click, --scroll, etc.
node scripts/screenshot-web.mjs http://127.0.0.1:8081 /tmp/explore.png 430 932
```

Look at every image before reporting it. The web build talks to the **live**
Supabase project: reading is fine, signing in or RSVPing writes real rows
(`docs/maestro-preview.md` §6).

---

## 4. iOS preview without a Mac (free)

Two hops, both free on this account: Expo builds, a GitHub Mac runner tests.

1. Push the branch.
2. Expo connector → `workflow_run`: app `@ernexto/nomadalingoapp`, file
   `.eas/workflows/preview.yml`, git ref = the branch. It builds the
   `simulator` profile and deploys the web build to the `preview` alias.
3. Follow it with `workflow_info`; on failure read `workflow_logs` section by
   section, fix, push, re-run. Keep the `deploy_alias_url`.
4. Expo connector → `build_info` on the simulator build; take its application
   archive URL (the `.tar.gz`).
5. Start the device run on GitHub. Cloud sessions block GitHub's GraphQL
   API, so use REST through `gh api` (not `gh workflow run` / `gh run watch`):

   ```sh
   gh api -X POST repos/ernestoho/nomadalingo-app/actions/workflows/ios-preview.yml/dispatches \
     -f ref=<branch> -f 'inputs[build_url]=<archive url>'
   # optional: -f 'inputs[public_slug]=…' -f 'inputs[event_title]=…'

   # poll until status is completed
   gh api "repos/ernestoho/nomadalingo-app/actions/workflows/ios-preview.yml/runs?branch=<branch>&per_page=1" \
     --jq '.workflow_runs[0] | {id, status, conclusion, html_url}'
   ```

6. Fetch the evidence and look at every screenshot, and at the Maestro output
   on failure, before reporting. The owner can play `preview.mp4` from the
   run page (`html_url`).

   ```sh
   gh api repos/ernestoho/nomadalingo-app/actions/runs/<run-id>/artifacts --jq '.artifacts[] | {id, name}'
   gh api repos/ernestoho/nomadalingo-app/actions/artifacts/<artifact-id>/zip > /tmp/ios-preview.zip
   unzip -o /tmp/ios-preview.zip -d /tmp/ios-preview
   ```

Signed-out flows only, so it writes nothing to the live backend. Store
screenshots are a different job: `ios-capture-v2.yml`, hard stop, because it
needs the demo-account process in `store-assets/README.md`.

Maestro lessons from the capture runs apply here too: text matchers are
anchored, flattened elements hide their children, and tab taps can report
success without navigating (`docs/maestro-preview.md` §9).

Expo's own `maestro` workflow job would do step 5 on Expo's servers, but it
requires a paid Expo plan (`workflow_validate` refuses it on this account,
checked 2026-12-18).

---

## 5. A live device the owner can watch (paid Expo plan)

Expo cloud simulators need the Starter plan or higher. On the free plan
`simulator_start` fails; use §4. Upgrading is a money decision: the owner's.

1. Expo connector → `simulator_start` with `platform: IOS`, `buildId` from §4,
   `deviceIdentifier: "iPhone 17 Pro Max"` (if refused, the error lists the
   available devices; pick the newest Pro Max), `maxIdleTimeMinutes: 10`,
   `tags: [<branch>]`.
2. `simulator_get` with `waitSeconds` until `IN_PROGRESS`.
3. Drive it: `automation_find_view`, `automation_tap`, `automation_type`,
   `automation_scroll`; capture with `automation_take_screenshot`. Put a
   `note` on every tap and screenshot: the owner reads them on expo.dev.
4. Give the owner the session's `dashboardUrl`. They sign in to expo.dev and
   see the same device live.
5. Stop it when done (`simulator_stop`): sessions are billed while running.

Sign-in on the cloud simulator writes to production and sends a real code. Use
the signed-out surfaces, or the demo account process in
`store-assets/README.md`, which is a hard stop because it deploys
`screenshot-login-temp`.

---

## 6. What still needs the owner

Enforced by `.claude/settings.json` and `.claude/hooks/require-approval.mjs`,
so the agent is prompted even in Auto mode:

- production builds, store submission, `release` workflow, capture workflow
- EAS Update, production web deploy, env vars, secrets, credentials
- Supabase migrations, edge-function deploys, writing SQL, project changes
- edits to `app.json`, `eas.json`, `store.config.json`, migrations, GitHub workflows
- merging into `main`, or adding the `release` label
- public replies to store reviews, anything involving money

Everything else, including preview builds and cloud simulators, runs without
asking.

---

## 7. Known limits

- No iOS Simulator in the cloud VM itself: native checks happen on Expo's
  servers (§4, §5), web checks in the VM (§3).
- Cloud sessions stop after inactivity; a session waiting on an approval can
  expire. Approve promptly or resume from claude.ai/code.
- `eas` in the VM is not logged in, on purpose. Builds and workflows start
  through the connector. If a task truly needs the CLI signed in, that is a
  secret decision for the owner.
