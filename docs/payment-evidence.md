# Payment evidence — what counts as proof

A payment claim is proven when three things exist together: the provider id in
the database, the webhook row that delivered it, and the state change it caused.
Reaching a return URL proves nothing — it is a browser navigating, not money
moving.

## Where the claims stand

| Claim | Project | State |
| --- | --- | --- |
| Ticket capture and refund | `ccbxqpsxfgqqrwpkofba` | **Proven.** Capture `2NN09800K88607458`, refund `0T244694GE043920A`, webhook `PAYMENT.CAPTURE.REFUNDED` processed, checkout `a989f26d-…` reached `refunded`. |
| Annual pass purchase | `ccbxqpsxfgqqrwpkofba` | **Unproven.** No capture, no membership with an order id, newest webhook predates the v11 deploy. |
| Annual pass + automatic refund | `kaomvtrzmdzpbqjevaqq` (staging) | **Unverified.** Reported capture `3SC31951FG9922236` and refund `69R79426YD1746326`; that project is outside the agent's Supabase connection, which is scoped to a different organisation and answers `You do not have permission`. |

Nothing in this file is a success claim. It is the procedure that turns one into
one.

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

## 3. Never in this file

No client id, no secret, no payer email, no password. Values live in the Edge
Functions secrets or a `0600` file outside the repo. Reading them is an owner
action; a test that needs them is run by the owner or against the deployed
function, never by copying a secret into a tool call.
