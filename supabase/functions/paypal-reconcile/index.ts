import { admin, checked, checkoutById, processRefund, reconcileOrder } from '../_shared/commerce.ts';
import { environment } from '../_shared/paypal.ts';
import { reconcileMembershipRecord } from '../_shared/membership.ts';
import { applyProviderEvent, isRelevantProviderEvent, providerEvent } from '../_shared/provider-events.ts';

// Invoke on a schedule with a dedicated secret, not a member JWT. A bounded
// batch ordered oldest-first ensures repeatedly failing rows cannot starve the
// entire queue; updated_at records every attempt, including failures.
const RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  // An unset or wrong secret both return 401, never revealing whether the
  // worker is configured at all.
  const workerSecret = Deno.env.get('PAYPAL_RECONCILE_SECRET');
  if (!workerSecret || req.headers.get('Authorization') !== `Bearer ${workerSecret}`) {
    return new Response(null, { status: 401 });
  }
  const db = admin();
  const attemptedAt = new Date().toISOString();
  let reconciled = 0;
  let failed = 0;
  try {
    // review_required is a human decision; it must never consume worker batches.
    const checkouts = checked(await db.from('payment_checkouts').select('id')
      .eq('environment', environment()).not('state', 'in', '(cancelled,expired,refunded,review_required)')
      .order('updated_at').limit(25));
    for (const row of checkouts) {
      try {
        const initial = await checkoutById(row.id);
        // A hold that expired while still awaiting approval is released without
        // capture: no money has moved. Anything further along — above all a
        // capture that already started — must be recovered, never abandoned.
        const releasable = ['creating', 'approval_pending'].includes(initial.state)
          && Date.parse(initial.hold_expires_at) < Date.now();
        const current = await reconcileOrder(initial.id, !releasable);
        // Re-check after reconciliation: a capture recorded between reads (or a
        // webhook arriving first) must prevent release of a paid reservation.
        if (['creating', 'approval_pending'].includes(current.state)
          && Date.parse(current.hold_expires_at) < Date.now()) {
          checked(await db.rpc('release_checkout', { checkout: current.id, terminal_state: 'expired' }));
        }
        reconciled++;
      } catch {
        failed++;
      }
      checked(await db.from('payment_checkouts').update({ updated_at: attemptedAt }).eq('id', row.id));
    }
    // Drain durable webhook receipts that could not be routed when they
    // arrived: events stored before their local record existed, and rows left
    // in 'received' by a handler that failed mid-flight. Bounded, oldest first,
    // with a cutoff that escalates to staff review instead of retrying forever.
    const cutoff = Date.now() - RETRY_WINDOW_MS;
    const events = checked(await db.from('paypal_webhook_events')
      .select('event_id,event_type,payload,received_at,attempts')
      .eq('environment', environment()).in('state', ['received', 'retry'])
      .order('received_at').limit(25));
    for (const row of events) {
      const escalate = Date.parse(row.received_at) < cutoff;
      try {
        const event = providerEvent.parse(row.payload);
        const matched = await applyProviderEvent(db, event);
        const state = matched || !isRelevantProviderEvent(event.event_type)
          ? 'processed'
          : escalate ? 'review_required' : 'retry';
        checked(await db.from('paypal_webhook_events').update({
          state, processed_at: matched ? new Date().toISOString() : null, attempts: row.attempts + 1,
        }).eq('environment', environment()).eq('event_id', row.event_id));
        if (matched) reconciled++;
      } catch {
        failed++;
        checked(await db.from('paypal_webhook_events').update({
          state: escalate ? 'review_required' : 'retry', attempts: row.attempts + 1,
        }).eq('environment', environment()).eq('event_id', row.event_id));
      }
    }
    // Memberships split by provider model: legacy billing subscriptions and
    // one-time annual pass orders. Both are recovered by the same dispatcher,
    // so a capture whose webhook was lost is never left unfunded.
    const subscriptions = checked(await db.from('club_memberships').select('id')
      .eq('environment', environment()).not('paypal_subscription_id', 'is', null)
      .order('updated_at').limit(25));
    const passes = checked(await db.from('club_memberships').select('id')
      .eq('environment', environment()).not('paypal_order_id', 'is', null)
      .order('updated_at').limit(25));
    for (const m of new Map([...subscriptions, ...passes].map((row) => [row.id, row])).values()) {
      try { await reconcileMembershipRecord(m.id); reconciled++; } catch { failed++; }
      checked(await db.from('club_memberships').update({ updated_at: attemptedAt }).eq('id', m.id));
    }
    const refunds = checked(await db.from('payment_refunds').select('id,payment_checkouts!inner(environment)')
      .eq('payment_checkouts.environment', environment()).in('state', ['requested', 'pending'])
      .order('updated_at').limit(25));
    for (const r of refunds) {
      try { await processRefund(r.id); reconciled++; } catch { failed++; }
      checked(await db.from('payment_refunds').update({ updated_at: attemptedAt }).eq('id', r.id));
    }
    return Response.json({ reconciled, failed }, { status: failed ? 207 : 200 });
  } catch {
    return Response.json({ error: 'reconciliation_unavailable' }, { status: 503 });
  }
});
