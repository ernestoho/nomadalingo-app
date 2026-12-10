import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@4';
import { amount, environment, minor, orderSchema, paypal, required } from './paypal.ts';

export const admin = () => { environment(); return createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
}); };
export async function identity(req: Request) {
  const authorization = req.headers.get('Authorization') ?? '';
  const jwt = authorization.replace(/^Bearer\s+/i, '');
  if (!jwt || jwt === authorization) throw new Error('authentication_required');
  const db = admin();
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data.user) throw new Error('authentication_required');
  const member = createClient(required('SUPABASE_URL'), required('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  return { db, member, user: data.user };
}
export function checked<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}
export const checkoutSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid().nullable(), event_id: z.string().uuid(),
  environment: z.enum(['sandbox','live']), amount_minor: z.number().int().positive(), currency: z.literal('USD'),
  state: z.string(), paypal_order_id: z.string().nullable(), paypal_capture_id: z.string().nullable(),
  approval_url: z.string().nullable(), hold_expires_at: z.string(), created_at: z.string(),
});
export async function checkoutById(id: string) {
  return checkoutSchema.parse(checked(await admin().from('payment_checkouts').select('*').eq('id', id).eq('environment', environment()).single()));
}
export async function reconcileOrder(id: string, capture = false) {
  const db = admin();
  let c = await checkoutById(id);
  if (!c.paypal_order_id) return c;
  let order = orderSchema.parse(await paypal(`/v2/checkout/orders/${encodeURIComponent(c.paypal_order_id)}`));
  const validate = () => {
    if (order.id !== c.paypal_order_id || order.purchase_units.length !== 1) throw new Error('order_mismatch');
    const unit = order.purchase_units[0];
    if (unit.custom_id !== c.id || unit.amount.currency_code !== c.currency || minor(unit.amount.value) !== c.amount_minor
      || unit.payee.merchant_id !== required('PAYPAL_MERCHANT_ID')) throw new Error('payment_verification_failed');
    return unit;
  };
  validate();
  if (capture && order.status === 'APPROVED') {
    c = checkoutSchema.parse(checked(await db.rpc('lock_checkout_capture', { checkout: c.id })));
    if (['capturing','payment_pending'].includes(c.state)) {
      // Stable for the lifetime of this operation; no new key after a timeout.
      // Beyond provider retention, only read/reconcile: never blindly recapture.
      if (Date.now() - Date.parse(c.created_at) > 5 * 60 * 60 * 1000) throw new Error('capture_reconciliation_required');
      order = orderSchema.parse(await paypal(`/v2/checkout/orders/${encodeURIComponent(c.paypal_order_id!)}/capture`, 'POST', {}, `cap-${c.id}`));
    }
  }
  const unit = validate();
  const captures = unit.payments?.captures ?? [];
  if (captures.length > 1) throw new Error('multiple_captures_require_review');
  for (const receipt of captures) {
    if (receipt.amount.currency_code !== c.currency || minor(receipt.amount.value) !== c.amount_minor) throw new Error('capture_amount_mismatch');
    if (receipt.status === 'COMPLETED') {
      checked(await db.rpc('finish_checkout_capture', { checkout: c.id, capture_id: receipt.id }));
    } else if (receipt.status === 'PENDING') {
      // Record the provider capture ID even while the money is unresolved: a
      // later out-of-band refund or reversal arrives as a webhook whose only
      // handle back to this checkout is that ID. Without it the webhook cannot
      // match and the checkout would only be recovered by the polling worker.
      checked(await db.from('payment_checkouts').update({
        paypal_capture_id: c.paypal_capture_id ?? receipt.id,
        state: 'payment_pending', updated_at: new Date().toISOString(),
      }).eq('id', c.id).in('state', ['capturing','approval_pending','payment_pending']));
    } else if (['REFUNDED','PARTIALLY_REFUNDED','REVERSED','DECLINED','FAILED'].includes(receipt.status)) {
      // Money either came back (refund or chargeback) or never landed. The amount
      // is verified through the provider resource, never guessed, and a seat that
      // may have been paid is never auto-released: staff decide.
      checked(await db.from('payment_checkouts').update({
        paypal_capture_id: c.paypal_capture_id ?? receipt.id,
        state: 'review_required', updated_at: new Date().toISOString(),
      }).eq('id', c.id).neq('state','refunded'));
    }
  }
  return await checkoutById(id);
}
export async function processRefund(refundId: string) {
  const db = admin();
  const r = z.object({ id: z.string(), checkout_id: z.string(), amount_minor: z.number().int(), state: z.string(),
    paypal_refund_id: z.string().nullable(), created_at: z.string() }).parse(
    checked(await db.from('payment_refunds').select('*').eq('id',refundId).single()));
  if (r.state === 'completed') return;
  const c = await checkoutById(r.checkout_id);
  if (!c.paypal_capture_id) throw new Error('capture_missing');
  if (!r.paypal_refund_id && Date.now()-Date.parse(r.created_at)>5*60*60*1000) throw new Error('refund_reconciliation_required');
  const result = z.object({ id:z.string(), status:z.string(), amount:z.object({value:z.string(),currency_code:z.string()}) }).parse(
    r.paypal_refund_id ? await paypal(`/v2/payments/refunds/${encodeURIComponent(r.paypal_refund_id)}`)
      : await paypal(`/v2/payments/captures/${encodeURIComponent(c.paypal_capture_id)}/refund`, 'POST',
        { amount: { value: amount(r.amount_minor), currency_code:c.currency } }, `ref-${r.id}`));
  if (minor(result.amount.value)!==r.amount_minor || result.amount.currency_code!==c.currency) throw new Error('refund_mismatch');
  checked(await db.from('payment_refunds').update({paypal_refund_id:result.id,state:result.status==='COMPLETED'?'completed':'pending',updated_at:new Date().toISOString()}).eq('id',r.id));
  if (result.status==='COMPLETED') {
    checked(await db.rpc('finish_ticket_refund',{checkout:c.id,refund:r.id}));
  }
}
