import { z } from 'npm:zod@4';
import { approvalUrl, amount, assertPaymentsEnabled, environment, origin, paypal, required } from '../_shared/paypal.ts';
import { checked, checkoutById, checkoutSchema, identity, processRefund, reconcileOrder } from '../_shared/commerce.ts';

const bodySchema = z.discriminatedUnion('action', [
  z.object({action:z.literal('create'),eventId:z.string().uuid()}).strict(),
  z.object({action:z.enum(['capture','cancel','status','refund']),reference:z.string().uuid()}).strict(),
]);
Deno.serve(async (req) => {
  let webOrigin: string;
  try { webOrigin = origin(); } catch {
    return Response.json({ error: 'checkout_not_configured' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  const headers = { 'Content-Type':'application/json','Access-Control-Allow-Origin':webOrigin,
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods':'POST, OPTIONS', 'Cache-Control':'no-store' };
  const json = (value:unknown,status=200) => new Response(JSON.stringify(value),{status,headers});
  if (req.method==='OPTIONS') return new Response(null,{headers});
  if (req.method!=='POST') return json({error:'method_not_allowed'},405);
  try {
    assertPaymentsEnabled();
    const {db,member,user} = await identity(req);
    const body = bodySchema.parse(await req.json());
    if (body.action==='create') {
      const c = checkoutSchema.parse(checked(await member.rpc('begin_event_checkout',{target_event_id:body.eventId})));
      if (c.environment!==environment()) throw new Error('environment_mismatch');
      if (c.paypal_order_id) return json({reference:c.id,approvalUrl:c.approval_url,state:c.state});
      if (Date.parse(c.hold_expires_at)<=Date.now()) throw new Error('checkout_expired');
      const order = await paypal('/v2/checkout/orders','POST',{
        intent:'CAPTURE', purchase_units:[{custom_id:c.id,amount:{currency_code:c.currency,value:amount(c.amount_minor)},
          payee:{merchant_id:required('PAYPAL_MERCHANT_ID')}}],
        // GUEST_CHECKOUT opens the card form first so a buyer without a PayPal
        // account can pay with a debit or credit card. PayPal still offers its
        // own login on that page, so account holders are not blocked. Guest card
        // payments are enabled on the merchant account ("Pago como usuario no
        // registrado"); capture/reconcile verify the order, amount and merchant,
        // never a payer identity, so a guest payer is a first-class payer.
        payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',
          landing_page:'GUEST_CHECKOUT',
          return_url:`${origin()}/payments/return?reference=${c.id}`,cancel_url:`${origin()}/payments/cancel?reference=${c.id}`}}},
      },`ord-${c.id}`);
      const provider = z.object({id:z.string()}).parse(order);
      const url=approvalUrl(order);
      checked(await db.from('payment_checkouts').update({paypal_order_id:provider.id,approval_url:url,state:'approval_pending'})
        .eq('id',c.id).eq('state','creating'));
      return json({reference:c.id,approvalUrl:url,state:'approval_pending'});
    }
    let c=await checkoutById(body.reference);
    const owner = body.action==='refund' && checked(await member.rpc('is_owner')) === true;
    if (c.user_id!==user.id && !owner) return json({error:'not_found'},404);
    if (body.action==='refund') {
      const refund=z.object({id:z.string()}).parse(checked(await member.rpc('request_ticket_refund',{checkout:c.id,reason:owner?'staff_refund':'customer_cancellation'})));
      await processRefund(refund.id);
    } else {
      c=await reconcileOrder(c.id,body.action==='capture');
      if (body.action==='cancel') {
        // DB refuses release if another worker has begun capture meanwhile.
        checked(await db.rpc('release_checkout',{checkout:c.id,terminal_state:'cancelled'}));
      }
    }
    c=await checkoutById(c.id);
    return json({reference:c.id,state:c.state});
  } catch (error) {
    const message=error instanceof Error?error.message:'payment_unavailable';
    return json({error:message},message==='authentication_required'?401:409);
  }
});
