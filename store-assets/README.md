# Store assets

## Screenshots — v2 (current)

`screenshots-v2/` holds the 2.0 App Store screenshots for the 6.9" iPhone slot
(1320 × 2868), Spanish — the app's default interface language, matching the
approved 1.0 set. An English set is optional and has never been uploaded.

They are not hand-made. They come from a real build of the app running on an
iOS simulator in GitHub Actions, signed in to a temporary demo account, and are
captured by `.github/workflows/ios-capture-v2.yml`:

- `01-explorar.png` — Explore: "Esta semana en Punta Cana" with the 7-day list
- `02-mis-eventos.png` — My Events, upcoming segment
- `03-espera.png` — My Events, waitlist segment with the queue position
- `04-mensajes.png` — Messages: a pending request and open conversations
- `05-perfil.png` — profile, languages spoken and practised
- `06-evento.png` — event detail, deep-linked
- `07-publico.png` — the public share page, the "a link is enough" screen
- `08-bienvenida.png` — welcome screen, captured signed-out

### How the v2 pipeline differs from 1.0

Same shape — EAS simulator build → GitHub `macos-latest` runner → Maestro CLI
drives → `simctl` takes the pixels — with three additions:

- **The run fails if any flow fails.** Run 1 "succeeded" while two screenshots
  showed the wrong screen, because failed flows only emitted warnings. Every
  flow failure is now collected and a final step exits 1 naming them.
- **Tab taps retry.** A tap can report COMPLETED without navigating, observed on
  two different tabs across two runs. Each tab flow re-taps once when the
  destination is not visible, then asserts.
- **The alpha channel is stripped.** `simctl` writes RGBA; the channel is fully
  opaque and 1.0 was approved with it, but Gate 4 checks `hasAlpha: no`. The
  workflow round-trips PNG → BMP → PNG through `sips`, which is pixel-identical
  (verified with PIL `ImageChops.difference`) and reprints the dimensions.

Maestro Cloud was evaluated and dropped: it is the only piece of this pipeline
that needs a paid trial, and the CLI on a free macOS runner does the same job.

### Re-capturing the v2 set

1. Build the simulator binary (or reuse one younger than two weeks):

   ```sh
   npx eas build --platform ios --profile simulator --non-interactive
   ```

2. Deploy the login helper and seed demo content (see the 1.0 notes below —
   the same `screenshot-login-temp` function and `@nomadalingo.invalid`
   convention apply).
3. Run the workflow:

   ```sh
   gh workflow run ios-capture-v2.yml --repo ernestoho/nomadalingo-app \
     -f build_url="<EAS simulator build artifact .tar.gz URL>" \
     -f email="demo2@nomadalingo.invalid" \
     -f event_id="<uuid of an event the demo account can open>" \
     -f public_slug="<public_slug of a published event>"
   ```

4. Download the artifacts from the run page, copy `ios-screenshots-v2/` here,
   and verify before upload:

   ```sh
   sips -g pixelWidth -g pixelHeight -g hasAlpha screenshots-v2/*.png
   ```

   Expect 1320 × 2868 and `hasAlpha: no` on every file.
5. Delete the demo accounts and disable the helper again. Never leave either
   in place between capture cycles — the helper creates an account whenever it
   is probed.

The workflow also records `preview.mp4`, a screen recording of the whole pass,
which is the fastest way to review the app without a device.

## Screenshots — 1.0 (approved, kept for reference)

`screenshots/` holds the 1.0 App Store screenshots for the 6.9" iPhone slot
(1320 × 2868), which App Store Connect accepts for every iPhone size it
currently lists.

They are not hand-made. They come from a real build of the app running on an
iOS simulator in GitHub Actions, signed in to a temporary demo account, and are
captured by `.github/workflows/ios-screenshots.yml` (the 1.0 pipeline — kept
unmodified as the reference that earned Apple's approval):

- `01-inicio.png` — home, with the member's next event and conversations
- `02-personas.png` — people directory and its language search
- `03-eventos.png` — upcoming meetups with dates, venues and seats taken
- `04-inbox.png` — message requests and open conversations
- `05-perfil.png` — profile, languages spoken and languages practised
- `06-chat.png` — conversation with a matched member
- `07-evento.png` — event detail with venue and RSVP
- `08-bienvenida.png` — welcome screen

### Re-capturing them

Run the workflow from the Actions tab, or:

```sh
gh workflow run ios-screenshots.yml \
  --repo ernestoho/nomadalingo-app \
  -f build_url="<EAS simulator build artifact URL>" \
  -f email="demo1@nomadalingo.invalid" \
  -f chat_id="714da45e-0699-4be0-b00a-870c14246618"
```

Then download the finished set to the Desktop with:

```sh
./scripts/fetch-screenshots.sh
```

### How the demo account works

The workflow signs in as a throwaway account by deep-linking straight to the
code screen, so it never sends email. The code is minted by the
`screenshot-login-temp` Edge Function, which only accepts
`@nomadalingo.invalid` addresses.

**Status: the demo accounts have been deleted and the helper is disabled.** The
six profiles, the conversation with its messages, the pending message request
and the event RSVP were removed after the screenshots above were captured. The
three events were kept; their `created_by` is now `null` because the demo member
who created them is gone.

The deployed `screenshot-login-temp` now answers `410 Gone`, so it cannot mint
codes or create accounts. Its real source is kept in
`supabase/functions/screenshot-login-temp/index.ts`; you can delete the function
outright from the Supabase dashboard (Edge Functions → `screenshot-login-temp` →
Delete) for a final tidy-up.

Re-capturing therefore needs, in order:

1. Re-deploy the helper from `supabase/functions/screenshot-login-temp`:
   `npx supabase functions deploy screenshot-login-temp --no-verify-jwt`
2. Re-seed the demo profiles and conversation, or adjust `.maestro/chat.yaml`
   and `.maestro/event.yaml` to target whatever content exists.
3. Run the workflow, then download with `./scripts/fetch-screenshots.sh`.
4. Delete the demo accounts and disable the helper again.

> Note: the helper creates an account when the address does not exist yet, so
> probing it after cleanup re-creates a stray member (which shows up in the
> people directory with no name). Never leave it deployed between capture
> cycles.


