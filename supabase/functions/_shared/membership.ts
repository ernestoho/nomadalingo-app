import { z } from 'npm:zod@4';
import { admin, checked } from './commerce.ts';
import { environment, minor, paypal } from './paypal.ts';

export const membershipSchema=z.object({id:z.string().uuid(),user_id:z.string().nullable(),plan_id:z.string(),
  environment:z.enum(['sandbox','live']),paypal_subscription_id:z.string().nullable(),approval_url:z.string().nullable(),
  status:z.string(),created_at:z.string(),cancellation_requested_at:z.string().nullable().optional()});
export const subscriptionSchema=z.object({id:z.string(),plan_id:z.string(),status:z.enum([
  'APPROVAL_PENDING','APPROVED','ACTIVE','SUSPENDED','CANCELLED','EXPIRED']),start_time:z.string().optional(),
  custom_id:z.string().optional(),billing_info:z.object({next_billing_time:z.string().optional()}).optional()});

/** Monthly billing anchors, including Jan 31 -> Feb 28 -> Mar 31. Never add 30 days. */
export function billingPeriod(anchor:string, paidAt:string) {
  const start=new Date(anchor); const payment=new Date(paidAt);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(payment.getTime()) || payment<start) throw new Error('billing_period_ambiguous');
  const at=(months:number)=>{
    const d=new Date(start); const target=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+months+1,0)).getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(start.getUTCMonth()+months); d.setUTCDate(Math.min(start.getUTCDate(),target)); return d;
  };
  let n=(payment.getUTCFullYear()-start.getUTCFullYear())*12+payment.getUTCMonth()-start.getUTCMonth();
  if (at(n)>payment) n--;
  return {starts_at:at(n).toISOString(),ends_at:at(n+1).toISOString()};
}

export async function reconcileMembership(id:string) {
  const db=admin();
  const m=membershipSchema.parse(checked(await db.from('club_memberships').select('*').eq('id',id).eq('environment',environment()).single()));
  if (!m.paypal_subscription_id) return m;
  const plan=z.object({paypal_plan_id:z.string(),amount_minor:z.number(),currency:z.string()}).parse(
    checked(await db.from('club_plans').select('*').eq('id',m.plan_id).eq('environment',environment()).single()));
  const s=subscriptionSchema.parse(await paypal(`/v1/billing/subscriptions/${encodeURIComponent(m.paypal_subscription_id)}`));
  if (s.id!==m.paypal_subscription_id || s.plan_id!==plan.paypal_plan_id || (s.custom_id && s.custom_id!==m.id)) throw new Error('subscription_mismatch');
  // A member who cancels before approving closes a subscription that never
  // billed. PayPal answers 404 to a cancel of an unapproved subscription — there
  // is nothing to cancel remotely — and keeps reporting APPROVAL_PENDING, which
  // would hold the one-open-subscription row forever. Nothing can have been
  // charged before approval (the plan's setup fee is validated as zero at
  // create), so the recorded request is authoritative. Apply it here, on the one
  // path every caller (member, webhook, worker) already goes through.
  if (m.cancellation_requested_at && s.status==='APPROVAL_PENDING') {
    checked(await db.from('club_memberships').update({status:'CANCELLED',updated_at:new Date().toISOString()}).eq('id',m.id));
    return {...m,status:'CANCELLED'};
  }
  // Always fetch current provider state; an old webhook cannot reactivate access.
  checked(await db.from('club_memberships').update({status:s.status,updated_at:new Date().toISOString()}).eq('id',m.id));
  // The member asked to cancel, yet the provider has since approved or activated
  // the subscription — a stale approval link was reused. Do not overwrite the
  // request with a live status: billing may have begun, so the refund/period
  // decision belongs to staff. Failing here keeps the worker and the webhook
  // queue retrying instead of silently resuming a renewal the member refused.
  if (m.cancellation_requested_at && (s.status==='APPROVED' || s.status==='ACTIVE')) throw new Error('cancellation_after_approval_requires_review');
  if (!s.start_time) return {...m,status:s.status};
  // PayPal only exposes a subscription's transactions once billing has begun;
  // before that the endpoint answers 404 RESOURCE_NOT_FOUND. Nothing can have
  // been charged while the payer has not approved — the plan's setup fee is
  // validated as zero at create — so a pending subscription has no periods to
  // reconcile yet. Throwing here made every BILLING.SUBSCRIPTION.CREATED webhook
  // and every worker pass fail for as long as a buyer sat on the approval page.
  if (s.status==='APPROVAL_PENDING') return {...m,status:s.status};
  // API requires windows of no more than 31 days. Process each window separately
  // and dedupe by provider transaction ID. Status alone never funds a period.
  let cursor=Date.parse(m.created_at); const now=Date.now();
  const transaction=z.object({id:z.string(),status:z.string(),time:z.string(),
    amount_with_breakdown:z.object({gross_amount:z.object({value:z.string(),currency_code:z.string()})})});
  for (;cursor<now;cursor+=31*86400000) {
    const query=new URLSearchParams({start_time:new Date(cursor).toISOString(),end_time:new Date(Math.min(now,cursor+31*86400000)).toISOString()});
    let data;
    try {
      data=z.object({transactions:z.array(transaction).default([])}).parse(
        await paypal(`/v1/billing/subscriptions/${encodeURIComponent(s.id)}/transactions?${query}`));
    } catch (error) {
      // Webhooks are not ordered: a sale can be delivered before the activation
      // that makes its transaction readable. Tolerate only that transient
      // "not started yet" answer, and only while the provider still says
      // APPROVED — a 404 on a started subscription is a real anomaly.
      if (s.status==='APPROVED' && error instanceof Error && error.message==='paypal_http_404') return {...m,status:s.status};
      throw error;
    }
    for (const tx of data.transactions) {
      if (['REFUNDED','REVERSED','PARTIALLY_REFUNDED'].includes(tx.status)) {
        checked(await db.from('club_paid_periods').update({reversed_at:new Date().toISOString()}).eq('membership_id',m.id).eq('paypal_transaction_id',tx.id));
        continue;
      }
      if (tx.status!=='COMPLETED') continue;
      const gross=tx.amount_with_breakdown.gross_amount;
      if (gross.currency_code!==plan.currency || minor(gross.value)!==plan.amount_minor) throw new Error('subscription_amount_requires_review');
      const period=billingPeriod(s.start_time,tx.time);
      // Recovery charges covering multiple missed cycles are not guessed into
      // entitlements. A second transaction in one cycle requires staff review.
      const existing=checked(await db.from('club_paid_periods').select('paypal_transaction_id')
        .eq('membership_id',m.id).eq('starts_at',period.starts_at).maybeSingle());
      if (existing && existing.paypal_transaction_id!==tx.id) throw new Error('multiple_cycle_payments_require_review');
      checked(await db.from('club_paid_periods').upsert({membership_id:m.id,paypal_transaction_id:tx.id,...period,
        amount_minor:plan.amount_minor,currency:plan.currency},{onConflict:'paypal_transaction_id',ignoreDuplicates:true}));
    }
  }
  return {...m,status:s.status};
}
