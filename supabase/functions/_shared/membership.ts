import { z } from 'npm:zod@4';
import { admin, checked } from './commerce.ts';
import { environment, minor, orderSchema, paypal, required } from './paypal.ts';

export const membershipSchema=z.object({id:z.string().uuid(),user_id:z.string().nullable(),plan_id:z.string(),
  environment:z.enum(['sandbox','live']),paypal_subscription_id:z.string().nullable(),approval_url:z.string().nullable(),
  status:z.string(),created_at:z.string(),cancellation_requested_at:z.string().nullable().optional()});
/** A one-time annual pass carries its own order/capture IDs and a hold. */
export const passSchema=membershipSchema.extend({paypal_order_id:z.string().nullable(),
  paypal_capture_id:z.string().nullable(),hold_expires_at:z.string().nullable()});
const planSchema=z.object({kind:z.string(),amount_minor:z.number().int().positive(),
  currency:z.literal('USD'),duration_months:z.number().int().positive()});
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

async function readMembership(id:string) {
  return passSchema.parse(checked(await admin().from('club_memberships').select('*')
    .eq('id',id).eq('environment',environment()).single()));
}

/**
 * One-time annual pass (Orders v2). Approval is never proof of payment: only a
 * capture whose amount, currency and merchant match the approved plan funds a
 * period, and `fund_club_pass` is idempotent on the provider capture ID.
 */
export async function reconcilePass(id:string, capture=false) {
  const db=admin();
  const m=await readMembership(id);
  if (!m.paypal_order_id) return m;
  const plan=planSchema.parse(checked(await db.from('club_plans').select('*')
    .eq('id',m.plan_id).eq('environment',environment()).single()));
  if (plan.kind!=='annual_pass') throw new Error('membership_plan_mismatch');
  let order=orderSchema.parse(await paypal(`/v2/checkout/orders/${encodeURIComponent(m.paypal_order_id)}`));
  const validate=()=>{
    if (order.id!==m.paypal_order_id || order.purchase_units.length!==1) throw new Error('order_mismatch');
    const unit=order.purchase_units[0];
    if (unit.custom_id!==m.id || unit.amount.currency_code!==plan.currency || minor(unit.amount.value)!==plan.amount_minor
      || unit.payee.merchant_id!==required('PAYPAL_MERCHANT_ID')) throw new Error('payment_verification_failed');
    return unit;
  };
  validate();
  // A pass the member abandoned locally must never be captured because a stale
  // approval link was reused. Nothing can have been charged before approval, so
  // an APPROVED order here is a staff decision, not an entitlement.
  if (['CANCELLED','EXPIRED'].includes(m.status)) {
    if (order.status==='APPROVED') throw new Error('cancellation_after_approval_requires_review');
    return m;
  }
  if (capture && order.status==='APPROVED') {
    // The hold bounds how long the price is reserved. Past it, no capture is
    // attempted: PayPal voids an uncaptured order and charging after expiry is
    // money we would have to refund.
    if (m.hold_expires_at && Date.parse(m.hold_expires_at)<=Date.now()) {
      checked(await db.from('club_memberships').update({status:'EXPIRED',updated_at:new Date().toISOString()}).eq('id',m.id));
      return await readMembership(id);
    }
    if (Date.now()-Date.parse(m.created_at)>5*60*60*1000) throw new Error('capture_reconciliation_required');
    order=orderSchema.parse(await paypal(`/v2/checkout/orders/${encodeURIComponent(m.paypal_order_id)}/capture`,'POST',{},`club-${m.id}`));
  }
  const unit=validate();
  const captures=unit.payments?.captures ?? [];
  if (captures.length>1) throw new Error('multiple_captures_require_review');
  for (const receipt of captures) {
    if (receipt.amount.currency_code!==plan.currency || minor(receipt.amount.value)!==plan.amount_minor) {
      throw new Error('capture_amount_mismatch');
    }
    if (receipt.status==='COMPLETED') {
      checked(await db.rpc('fund_club_pass',{membership:m.id,order_id:m.paypal_order_id,capture_id:receipt.id}));
    } else if (receipt.status==='PENDING') {
      checked(await db.from('club_memberships').update({paypal_capture_id:m.paypal_capture_id ?? receipt.id,
        updated_at:new Date().toISOString()}).eq('id',m.id));
    } else if (['REFUNDED','PARTIALLY_REFUNDED','REVERSED','DECLINED','FAILED'].includes(receipt.status)) {
      // The money did not stay with us: access follows it. A funded period from
      // this capture is reversed (staff decide on any refund owed); a capture
      // that never completed simply closes the attempt.
      checked(await db.from('club_paid_periods').update({reversed_at:new Date().toISOString()})
        .eq('membership_id',m.id).eq('paypal_transaction_id',receipt.id));
      checked(await db.from('club_memberships').update({paypal_capture_id:m.paypal_capture_id ?? receipt.id,
        status:'EXPIRED',updated_at:new Date().toISOString()}).eq('id',m.id));
    }
  }
  return await readMembership(id);
}

/** Route a stored membership to the flow that owns it. */
export async function reconcileMembershipRecord(id:string) {
  const m=await readMembership(id);
  return m.paypal_order_id ? reconcilePass(id,true) : reconcileMembership(id);
}
