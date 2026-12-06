# Payment evidence — what counts as proof

A payment claim is proven when three things exist together: the provider id in
the database, the webhook row that delivered it, and the state change it caused.
Reaching a return URL proves nothing — it is a browser navigating, not money
moving.

## Where the claims stand

| Claim | Project | State |
| --- | --- | --- |
| Ticket capture and refund | `ccbxqpsxfgqqrwpkofba` | **Proven.** Capture `2NN09800K88607458`, refund `0T244694GE043920A`, webhook `PAYMENT.CAPTURE.REFUNDED` processed, checkout `a989f26d-…` reached `refunded`. |
| Annual pass purchase | `ccbxqpsxfgqqrwpkofba` | **Unproven.** No capture, no membership with an order id, newest webhook predates the v11 deploy. The staging run below does not transfer: it is a different project. |
| Annual pass purchase | `kaomvtrzmdzpbqjevaqq` (staging) | **Proven.** Capture `3SC31951FG9922236`, order `0UE91297LX698822S`, membership `2d1eb6d0-…` reached `EXPIRED`, one 30000-minor 12-month period created and later reversed. |
| Annual pass + automatic reversal | `kaomvtrzmdzpbqjevaqq` (staging) | **Proven for the reversal, with a caveat.** `PAYMENT.CAPTURE.REFUNDED` `69R79426YD1746326` received 17:17:47.841, processed 17:17:50.947, membership `EXPIRED` ~3 s later. The refund was issued at PayPal, so no `payment_refunds` row exists — the app's refund path is proven only as “notices an external refund and reverses the period”. |

Nothing in this file is a success claim. It is the procedure that turns one into
one.

## 0. What running §1 actually returned on 2026-12-06

All three queries were run read-only against `kaomvtrzmdzpbqjevaqq`:

- membership `2d1eb6d0-b3b3-4d4b-aaf4-2306d347c0f7`, `EXPIRED`, capture
  `3SC31951FG9922236`, **`paypal_subscription_id` null** — the annual pass is a
  one-time Orders v2 capture, as chosen;
- period created 2026-12-06 17:14:48 → 2027-12-06 17:14:48, 30000 minor USD,
  `reversed_at` 17:17:50.357, so zero live periods remain for that membership;
- `PAYMENT.CAPTURE.COMPLETED` received 17:15:06.821 / processed 17:15:12.376;
  `PAYMENT.CAPTURE.REFUNDED` received 17:17:47.841 / processed 17:17:50.947;
- 16 webhook rows in total, **0 retries**;
- a second, still-`ACTIVE` pass exists (`a242ba91-…`, capture `58A793381D2785638`,
  period to 2027-12-06 17:57:30), so the pass can be held as well as reversed.

The caveat in the table is real: the two `payment_refunds` rows in staging are
ticket refunds (1000 minor total). The pass refund produced no row because it was
issued from the PayPal dashboard, not by `request_ticket_refund`/refund API. A
refund started **inside** the app still has no proof, and checking out the
`payment_refunds` → `club_paid_periods.reversed_at` path with an app-initiated
refund is the remaining gap.


## 1. Verifying the staging capture

Run this in the staging project's SQL editor. It is read-only.

```sql
-- The membership the capture belongs to, and what the capture is attached to.
select id, user_id, plan_id, environment, status,
       paypal_order_id, paypal_capture_id, paypal_subscription_id,
       created_at, updated_at
from public.club_memberships
where paypal_capture_id = '3SC31951FG9922236'
   or paypal_order_id is not null
order by created_at desc
limit 10;

-- The webhook that delivered the evidence, including the refund.
select event_type, state, environment, received_at, processed_at
from public.paypal_webhook_events
where payload::text like '%3SC31951FG9922236%'
   or payload::text like '%69R79426YD1746326%'
order by received_at desc;

-- The paid period, and whether it was reversed rather than deleted.
select id, membership_id, paypal_transaction_id, starts_at, ends_at,
       amount_minor, currency, reversed_at
from public.club_paid_periods
where membership_id in (
  select id from public.club_memberships
  where paypal_capture_id = '3SC31951FG9922236'
)
order by created_at desc;
```

What passes:

- membership `status = 'EXPIRED'` (or `CANCELLED`) with `paypal_capture_id` set;
- a `PAYMENT.CAPTURE.COMPLETED` row **and** a `PAYMENT.CAPTURE.REFUNDED` row,
  both `state = 'processed'`;
- every `club_paid_periods` row for that membership has `reversed_at` set — the
  period is marked reversed, never deleted, because a deletion would lose the
  audit trail;
- `paypal_subscription_id` is null. If it is set, the purchase ran through the
  legacy subscription path and proves nothing about the annual pass.

## 2. The Dominican guest-card question

The code already asks for the card-first page: `landing_page: 'GUEST_CHECKOUT'`
in `payment_source.paypal.experience_context`, which the Orders v2 schema
defines as “a page to enter credit or debit card and other relevant billing
information”. `BILLING` is deprecated and routed to it. There is no parameter
left to change, so the only open question is what PayPal actually serves.

**A logged-in PayPal session looks exactly like “guest checkout is
unavailable”.** If the browser that ran the earlier test still had a sandbox
personal account signed in — and the capture browser did have leftover PayPal
tabs — PayPal shows the account, not the card form. That is a test artefact, not
a country restriction.

So the experiment has to control for it:

0. Record the two merchant-side inputs first, because they decide what a clean
   profile will show: the sandbox business account's **country** (PayPal only
   serves guest card entry to merchants in supported countries) and its
   **guest payments** setting. Both are dashboard reads, both belong in this file
   before the experiment runs.

   **Both were measured on 2026-12-06, from the developer dashboard:**

   - the REST app **`NomadaLingo Staging`** is bound to the sandbox business
     account `sb-47wide…@business.example.com`, and that account's country is
     **DO** — read twice, once in the accounts table and once on the account
     page, which also reports account id `Q687UR8DKMF66`, status `Verified`,
     phone `809…` and a USD balance;
   - there is **no guest-payments setting to read**. That account's settings are
     `Payment Review` and `Negative Testing`, nothing else. The classic
     "PayPal account optional" toggle is not exposed in the sandbox merchant UI
     or in the developer dashboard, so this half of the question has no value:
     there is no switch to turn on.

   **The `paypal-sandbox` MCP cannot answer step 0, or start step 2.** Measured
   2026-12-06, it exposes ten tools and no more: create/list/send invoices
   (single and bulk), create/list payment links and one payment-link status
   lookup, list disputes, and transaction search. None reads account or merchant
   configuration, and none creates an Orders v2 order — so neither the merchant
   country nor the guest-payments flag is reachable from here, and the approval
   URL still has to come from the deployed function. Its `list_transactions` is
   still useful for §1: it returned the ten captures and refunds of 5–6 Dec in
   one call, with status and instrument — though it **omits**
   `1JJ86993T0750870R`, which the merchant dashboard does show, so treat it as a
   cross-check, not the record.
1. Use a fresh browser profile, or a private window with no PayPal cookies, and
   do not sign in at any point.
2. Start the order through the deployed function (`action: 'create'`) so it
   carries `landing_page: GUEST_CHECKOUT`, and keep the returned approval URL.
3. Open that URL and record what the page shows, before entering anything:
   - a **card form** (number, expiry, CVC, billing address) → guest checkout is
     available for this buyer;
   - **only a login form** with no card option → it is not.
4. If the card form appears, finish with a sandbox card and a **Dominican
   billing address**, then confirm `ACTIVE` and a 12-month
   `club_paid_periods` row.
5. Screenshot the page. The screenshot, the order id and the requested
   `landing_page` are the evidence; a verbal “it worked” is not.

| Observation | Conclusion |
| --- | --- |
| Card form on a clean profile, DO billing address, capture succeeds | Requirement met for DO buyers. Record it and move on; no provider change. |
| Login only on a clean profile, DO billing address | PayPal does not offer guest card to this merchant/buyer combination. Options are a Dominican acquirer or a merchant entity in a supported country — see the launch record. |
| Card form on a clean profile, but capture refused for a DO card | The card option exists but the issuing country is declined; the same two options apply. |

### 2.1 The $5 payment that looks like a card guest, and is not

Before trusting any observation, know that the record already contains a false
positive. Live checkout `c230eadc-46cd-4439-9376-7fb17dcb73cd` is `confirmed`
with capture `1JJ86993T0750870R`, 500 minor, webhooks
`CHECKOUT.ORDER.APPROVED` 19:26:35Z and `PAYMENT.CAPTURE.COMPLETED` 19:27:06Z on
2026-12-05, and the merchant dashboard labels the payer **“Sandbox Guest”** with
`guest.card@example.com`, which reads like a guest card payment.

It is not one. The `CHECKOUT.ORDER.APPROVED` payload we stored says:

```
payment_source.paypal.account_id      RKWA4VYUP3XRQ
payment_source.paypal.account_status  UNVERIFIED
payment_source.paypal.address.country_code  US
```

A card guest has no `account_id`. This payer is a PayPal **account** — a sandbox
personal account named “Sandbox Guest”, outside the four accounts the developer
dashboard lists — that paid with PayPal. So:

- it proves the ticket path end to end with a real capture, and nothing more;
- it does **not** prove that a buyer without a PayPal account can enter a card;
- any future “it worked” claim needs `payment_source.card` in the approved-order
  payload, or a capture whose payer has no `account_id`. The payer name and the
  email are not evidence.


### 2.2 The live merchant is Dominican too — measured 2026-12-06

The sandbox finding would mean little if production sat on a different account.
It does not. Read from the owner's **live** PayPal business settings, after
signing in to `developer.paypal.com` (read-only; no value was changed):

| Read | Value |
| --- | --- |
| Account type | individual business account, owner's name, live mode |
| Withdrawal rails | two savings accounts at **Banco de Reservas de la República Dominicana** |
| Cards on file | one prepaid card, **expired** |
| Balances | USD 0.00 (plus zero balances in CAD, EUR, JPY, MXN, RUB) |
| Live REST app | **`nomadalingo` exists**, created 2026-12-03 |
| Live webhooks on that app | none at first read; **created later the same day** — id `5TU43368P0024061G` (§2.3) |
| Website-payment settings | the legacy pages (`Mis pagos automáticos`, botones, IPN, cifrado) — **no card or guest-checkout toggle exists there** |

Two consequences, and they are not the same kind of finding:

1. **The card answer holds for production.** The live merchant is a Dominican
   entity, and `developer.paypal.com/expanded/eligibility` lists 37 card-capable
   merchant countries with DO absent. A DO merchant does not get hosted card
   fields, and the clean-profile observation in §2 produced no card option. That
   is a settled "no", not an untested maybe.
2. **The live app had no webhook.** Without one, a live capture arrives only
   through the reconcile worker — no `paypal_webhook_events` row, no signature
   verification, no out-of-band refund/reversal notice. This was a go-live
   prerequisite missing from the runbook. **Fixed 2026-12-06:** the live webhook
   now exists (§2.3); what remains is storing its id as `PAYPAL_WEBHOOK_ID`,
   which is an owner action on the live project's secrets (§5 hard stop).

The expired prepaid card is worth a separate look before the first live payout:
an account whose only card is expired can still receive payments, but PayPal may
demand a valid instrument during a limitation review, and the owner would be
unable to act at the moment it matters.

### 2.3 Webhook subscription — what each app listens to

Read from `Apps & Credentials` on 2026-12-06.

**Sandbox app `NomadaLingo Staging`** — one webhook, id `2WK42264R7150071H`,
pointing at `https://kaomvtrzmdzpbqjevaqq.supabase.co/functions/v1/paypal-webhook`,
subscribed to **24 event types**: eight `BILLING.SUBSCRIPTION.*` (activated,
cancelled, created, expired, payment failed, re-activated, suspended, updated),
five `CHECKOUT.ORDER.*` (approved, completed, declined, saved, voided), six
`PAYMENT.CAPTURE.*` (completed, declined, denied, pending, refunded, reversed)
and five `PAYMENT.SALE.*` (completed, denied, pending, refunded, reversed).

That is complete for what the code routes: `_shared/provider-events.ts`
matches `CHECKOUT.ORDER.`, `PAYMENT.CAPTURE.`, `PAYMENT.ORDER.`,
`BILLING.SUBSCRIPTION.` and `PAYMENT.SALE.`, and the subscription covers every
member of four of those five prefixes. `CUSTOMER.DISPUTE.*` is deliberately
**not** subscribed — disputes are handled as the reversal they produce
(`PAYMENT.CAPTURE.REVERSED`), which is subscribed, so nothing silent is left
behind.

Eight event types have actually been delivered in this project: the four
`BILLING.SUBSCRIPTION.*` above except re-activated/suspended/updated/expired,
`CHECKOUT.ORDER.APPROVED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.PENDING`,
`PAYMENT.CAPTURE.REFUNDED` and `PAYMENT.SALE.COMPLETED`. The rest are subscribed
and untriggered. **No coverage gap on the sandbox side.**

**Live app `nomadalingo`** — had none at the 2026-12-06 read; one was created
the same day in the same session: id `5TU43368P0024061G`, URL
`https://ccbxqpsxfgqqrwpkofba.supabase.co/functions/v1/paypal-webhook`, and the
**same 24 event types** as sandbox. Verified after saving: the row lists all 24
(all eight `BILLING.SUBSCRIPTION.*`, all five `CHECKOUT.ORDER.*`, all six
`PAYMENT.CAPTURE.*`, all five `PAYMENT.SALE.*`), and the app's feature toggles
were byte-identical before and after the save, so nothing else on the app
changed. A POST to the URL with an empty body returns **503**, the same response
as the staging endpoint — the function is deployed and rejects an unverified
payload, which is the correct posture while `PAYPAL_WEBHOOK_ID` is unset.

The webhook id is not a secret (it identifies the subscription; the sandbox id
`2WK42264R7150071H` is recorded the same way above), but the client secret is,
and it stays in Edge Function secrets only.

### 2.4 The two `review_required` checkouts, explained

An earlier note guessed these came from the sandbox's `Payment Review` toggle
sitting on. The record says something narrower, and it matters because one is a
test artefact and the other is a missing staff tool.

Both rows are in `ccbxqpsxfgqqrwpkofba`, both 500 minor, both on event
`c450b6b8-…`:

| Checkout | Order / capture | What the events say |
| --- | --- | --- |
| `61b0c05f-…` | `58803056WX4570038` / `6JV06687DG452870U` | `PAYMENT.CAPTURE.PENDING` 2026-12-04 03:45:07 → `PAYMENT.CAPTURE.REFUNDED` 2026-12-05 01:24:58 |
| `3598dd13-…` | `5AG01133TU342620W` / `4CH42624W6889405F` | `PAYMENT.CAPTURE.PENDING` 2026-12-04 04:02:27 → `PAYMENT.CAPTURE.REFUNDED` 2026-12-05 01:29:26 |

So the sequence is: the capture started `PENDING` (that is the sandbox's
`Payment Review` at work — it is why the money did not settle), it later
completed and was refunded at PayPal in the dashboard, and on the next reconcile
`reconcileOrder` saw a capture in `REFUNDED` and moved the checkout to
`review_required` — which is exactly the branch in `_shared/commerce.ts` that
says a seat that may have been paid is never auto-released. Both rows were
`updated_at` 2026-12-05 02:17, the reconcile run that saw the refunds.

Nothing is stuck: the state is terminal by design. What is missing is the other
half — **no staff surface exists to resolve a `review_required` checkout**, so
these two rows, and any future one, can only be closed by SQL. That is a real
production gap (a refunded ticket, or a reversed capture, needs a human to
decide whether the seat frees) and it is on the blocker list, not in this file's
scope to fix.

## 3. Never in this file

No client id, no secret, no payer email, no password. Values live in the Edge
Functions secrets or a `0600` file outside the repo. Reading them is an owner
action; a test that needs them is run by the owner or against the deployed
function, never by copying a secret into a tool call.
