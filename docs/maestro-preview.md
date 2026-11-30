# Previewing and driving the app with Maestro

Maestro MCP lets an agent run UI flows against a live app and read the result
back as a screenshot and a view hierarchy. **Maestro Viewer** puts the device in
a browser tab, so the same session that writes code can watch it render and
click it.

This is the loop for phases 2 and 3: build, look, drive, fix. It is not a
replacement for the store screenshots in `docs/asset-production-guide.md`, and
it does not replace evidence on real devices.

---

## 1. What is installed

| Piece | Where | Version |
| --- | --- | --- |
| Maestro CLI | `~/.maestro/bin/maestro` | 2.12.1+ |
| Maestro MCP | inside the CLI (`maestro mcp`) | ships with the CLI |
| JDK | `~/.local/jdk/jdk-17.0.21.1+2/Contents/Home` | 17 |
| OpenCode entry | `~/.config/opencode/opencode.jsonc` → `mcp.servers.maestro` | global, not per project |

It is configured **globally** on purpose: the factory previews every app this
way, and the entry contains absolute paths that must not be committed to an app
repository.

### Reinstalling on a new machine

```sh
# 1. CLI (installs to ~/.maestro/bin)
curl -Ls "https://get.maestro.mobile.dev" | bash

# 2. MCP, global, with explicit paths — OpenCode spawns without a login shell,
#    so PATH and JAVA_HOME must be given, not inherited.
opencode mcp add maestro --global \
  --env JAVA_HOME="$JAVA_HOME" \
  --env "PATH=$HOME/.maestro/bin:$PATH" \
  -- "$HOME/.maestro/bin/maestro" mcp

# 3. Verify
opencode mcp list          # → ✓ maestro  connected
```

OpenCode reloads MCP servers when the config changes; a newly added server shows
`pending` for a few seconds before it connects. `/reload` forces it.

---

## 2. The Viewer

```text
http://127.0.0.1:9999/
```

The port is chosen by the MCP server at start-up. `open_maestro_viewer` returns
the live URL — ask for it rather than assuming, and open it yourself in whichever
browser or embedded pane you prefer. The tool deliberately does not launch a
window.

The Viewer shows the device, streams the exact Maestro commands as they run, and
accepts clicks and keystrokes, so a human and the agent can drive the same
session.

---

## 3. What this machine can actually preview

`list_devices` returns **one** device:

```json
{ "device_id": "chromium", "name": "Chromium Web Browser", "platform": "web" }
```

There is no iOS simulator and no Android emulator, because there is no Xcode
(`xcode-select -p` → CommandLineTools) and no Android SDK. That is the same
reason Gate 2's device-only checks are recorded `BLOCKED`.

So the honest scope of a web preview:

| It can prove | It cannot prove |
| --- | --- |
| the app boots and the shell renders | safe areas on a notched phone |
| data loads from the real backend | keyboard avoidance |
| navigation, filters, form submission | native controls, haptics, gestures |
| copy, layout, empty/error states | tab-bar behaviour, share sheet, deep links |
| a full member or staff flow end to end | anything about the built binary |

The viewport is a **preset desktop window** (~1200×644) and Maestro's web support
does not let it be changed. A phone-shaped layout is not available, so the
two-column desktop breakpoint is what renders. Treat the preview as "is the
product logic right", not "does it feel right on a phone".

Tried and rejected, so nobody repeats it: `maestro test --screen-size 430x932`
is documented as "(Web only) Set the size of the headless browser" and is
**accepted without error, but ignored** — the flow passed and `takeScreenshot`
still produced a 1200×588 PNG (checked with `sips`, 2026-11-26). Do not build a
phone-shaped preview on this flag.

For the native path, see §7.

---

## 4. Running the app for the preview

The web build needs a server. The dev server is the right default, because
changes hot-reload into the Viewer without re-running the flow:

```sh
export PATH="$HOME/.nvm/versions/node/v24.18.0/bin:$PATH"
npx expo start --web --port 8081
```

For a check against exactly what ships, export and serve statically instead:

```sh
npx expo export --platform web
python3 scripts/serve-web.py dist 8099
```

Two gotchas, both real:

- **Use `127.0.0.1`, not `localhost`.** Metro binds IPv6 first while it boots;
  `localhost` can resolve to `::1` and connect before the dev server is ready,
  which looks like a dead app.
- **`launchApp` does not navigate on web.** A web flow declares `url:` and
  starts with `openLink`. A flow that only calls `launchApp` leaves Chromium on
  a blank page and fails its first assertion.

---

## 5. Flows

Two directories, two headers, no overlap:

| Directory | Header | First command | Runs on |
| --- | --- | --- | --- |
| `.maestro/*.yaml` | `appId: com.ernestoho.nomadalingo` | `launchApp` | iOS / Android device |
| `.maestro/web/*.yaml` | `url: ${APP_URL}` | `openLink` | Chromium |

The native flows were written for the 1.0 capture workflow (sign in by deep
link, screenshot each tab) and still assert 1.0 copy. They are not part of the
2.0 preview loop yet; `.maestro/web/explore.yaml` is.

Run from the agent:

```js
run({ device_id: "chromium", files: [".maestro/web/explore.yaml"],
      env: { APP_URL: "http://127.0.0.1:8081" } })
```

Run from the shell:

```sh
maestro test --env APP_URL=http://127.0.0.1:8081 .maestro/web/explore.yaml
```

Before authoring a flow against an unfamiliar screen, call `inspect_screen` —
it returns the view hierarchy with bounds, so a selector is chosen from what is
actually rendered. `cheat_sheet` covers the command syntax.

---

## 6. Safety: this is production data

The web build loads `.env`, so it talks to the **live** Supabase project with the
anon key. That means:

- Reading Explore, an event page or a public page is safe and is normal practice
  in this repo.
- Signing in, RSVPing, joining a waitlist, cancelling, checking in and sending an
  announcement all write real rows for real members. Sign-in also sends a real
  one-time code.
- Never point a flow at a store submission, a build or a deploy. Previewing is
  read-mostly; anything that writes gets the same approval as doing it by hand.

Local fixtures are the exception: `bash scripts/db-local.sh` brings up a
throwaway Postgres on `127.0.0.1:54329` if a flow needs to write freely.

---

## 7. Getting a real device preview

Any one of these unblocks the native checks:

| Option | Cost | Gets you |
| --- | --- | --- |
| Install Xcode from the App Store | ~15–40 GB, long download | iOS Simulator in the Viewer; the real target |
| Android SDK + emulator | ~5 GB | Android emulator in the Viewer |
| Maestro Cloud (`maestro login`) | account, may be paid | real devices, no local toolchain |

Until one of them exists, Gate 2's device-only checks stay `BLOCKED` and are
reported as such rather than quietly satisfied by a desktop browser.

---

## 8. When something is wrong

| Symptom | Cause |
| --- | --- |
| Blank white screen, empty hierarchy | the flow used `launchApp`; use `openLink` after `url:` |
| `000` / connection refused from curl | Metro still booting, or IPv6-only during boot; wait, then use `127.0.0.1` |
| `✗ maestro failed` in `opencode mcp list` | `JAVA_HOME` or the CLI path is wrong — both are absolute in the config |
| Viewer blank after a config change | the MCP restarted, so the browser is fresh; re-run the flow to navigate |
| Assertion fails on text that is on screen | the element is flattened into an accessibility label; `inspect_screen` and target the parent, or tap a point |

---

## 9. What the v2 capture runs proved (2026-11-28)

Four runs of `.github/workflows/ios-capture-v2.yml` (iPhone 17 Pro Max, iOS
26.2, free `macos-latest` runner, ~17–23 min each) settled the questions §7
left open:

**No local Xcode and no Maestro Cloud are needed.** The EAS simulator build
installs on the runner's own simulator, Maestro drives it, `simctl` takes the
pixels. Free runner minutes (the repo is public), no Apple credentials, no
signing. Maestro Cloud was dropped: it is the only part of this pipeline that
wanted a paid trial, and it adds nothing the runner does not already do.

**Maestro's text matcher is anchored, not a substring search.** `Próximos`
does not match `Próximos · 1`; `Próximos.*` does. Text in the middle of a
merged label needs the leading wildcard too: `.*posición.*`. This cost two
runs to learn and one more to discover it was the wrong fix entirely, see the
next point.

**A flattened element hides everything inside it.** `EventCard` is a single
accessibility element labelled `"<title>, <area>"`. The run-4 hierarchy dump
shows the state badge (`En lista de espera · posición 1`), the venue line and
the chips render on screen but are **absent from the accessibility tree** — so
no text matcher can assert on them, with or without wildcards. The failing
assertion looked at a screenshot-perfect screen. The fix is to assert on a
node the tree actually exposes that implies the same fact: the waitlist row
offers `Salir de la lista` (a confirmed row offers `Cancelar`, a held one
`Confirmar lugar`), and only in that segment. When an assertion fails on text
you can see, dump the hierarchy from the run's failure diagnostics before
changing the matcher again.

**Tab taps can report COMPLETED without navigating.** Observed on two
different tabs across two runs. Every tab flow now re-taps once when the
destination is not visible (`runFlow: when: notVisible:`), then asserts.

**A failed flow must fail the run.** Run 1 went green with two screenshots of
the wrong screen because `play()` only emitted a `::warning`. Failures now
collect in a file and a final `if: always()` step exits 1 naming them — after
the artifacts upload, so a red run still carries its evidence.
