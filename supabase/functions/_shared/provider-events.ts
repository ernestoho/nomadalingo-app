import { z } from 'npm:zod@4';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { checked, processRefund, reconcileOrder } from './commerce.ts';
import { reconcileMembershipRecord } from './membership.ts';
import { environment } from './paypal.ts';

export const providerEvent = z.object({
  id: z.string(),
  event_type: z.string(),
  resource: z.record(z.string(), z.unknown()),
});
export type ProviderEvent = z.infer<typeof providerEvent>;

/**
 * Event types that can carry money movement or lifecycle changes for records
 * we own. Anything outside this list is retained for audit but never retried:
 * PayPal delivers many informational event types (and other products' events
 * on a shared account), and letting them pile up would starve the retry queue.
 */
const RELEVANT = /^(CHECKOUT\.ORDER\.|PAYMENT\.CAPTURE\.|PAYMENT\.ORDER\.|BILLING\.SUBSCRIPTION\.|PAYMENT\.SALE\.)/;

export function isRelevantProviderEvent(eventType: string) {
  return RELEVANT.test(eventType);
}

/**
 * Route one verified provider event to stored provider-ID mappings. custom_id
 * and payer email are not routing authorities. Missing mappings stay retryable
 * so the scheduled worker can resolve them once local records catch up; the
 * durable event row is the audit trail either way.
 */
const captureFromLink = /\/payments\/captures\/([^/?#]+)$/;

export async function applyProviderEvent(db: SupabaseClient, event: ProviderEvent): Promise<boolean> {
  const resource = event.resource;
  const candidates = [resource.id, resource.billing_agreement_id]
    .filter((id): id is string => typeof id === 'string');
  const related = z.object({
    related_ids: z.object({ order_id: z.string().optional(), capture_id: z.string().optional() }).optional(),
  }).safeParse(resource.supplementary_data);
  if (related.success) {
    const ids = related.data.related_ids;
    if (ids?.order_id) candidates.push(ids.order_id);
    if (ids?.capture_id) candidates.push(ids.capture_id);
  }
  // A refund resource identifies the refund, not the capture it reverses, so
  // `resource.id` never matches a checkout. Follow its `up` link to the capture
  // the money came from; without it an out-of-band refund could never reach the
  // ticket it paid for and the seat would stay sold.
  const links = z.array(z.object({ rel: z.string(), href: z.string() })).safeParse(resource.links);
  if (links.success) {
    for (const link of links.data) {
      const capture = link.rel === 'up' ? captureFromLink.exec(link.href)?.[1] : undefined;
      if (capture) candidates.push(capture);
    }
  }
  let matched = false;
  for (const providerId of [...new Set(candidates)]) {
    // Refunds we opened carry their provider refund ID; settle them through the
    // refund ledger so amount and currency are verified before the seat frees.
    const refunds = checked(await db.from('payment_refunds').select('id,payment_checkouts!inner(environment)')
      .eq('paypal_refund_id', providerId).eq('payment_checkouts.environment', environment()));
    for (const r of refunds) { await processRefund(r.id); matched = true; }
    const memberships = checked(await db.from('club_memberships').select('id')
      .eq('environment', environment()).eq('paypal_subscription_id', providerId));
    for (const m of memberships) { await reconcileMembershipRecord(m.id); matched = true; }
    // An annual pass is found by its order or capture ID; the resource of a
    // capture event identifies the capture, and the order arrives in
    // supplementary_data, both of which are stored on the membership.
    for (const field of ['paypal_order_id', 'paypal_capture_id'] as const) {
      const passes = checked(await db.from('club_memberships').select('id')
        .eq('environment', environment()).eq(field, providerId));
      for (const m of passes) { await reconcileMembershipRecord(m.id); matched = true; }
    }
    for (const field of ['paypal_order_id', 'paypal_capture_id'] as const) {
      const checkouts = checked(await db.from('payment_checkouts').select('id')
        .eq('environment', environment()).eq(field, providerId));
      for (const c of checkouts) {
        await reconcileOrder(c.id, event.event_type === 'CHECKOUT.ORDER.APPROVED');
        matched = true;
      }
    }
  }
  return matched;
}
