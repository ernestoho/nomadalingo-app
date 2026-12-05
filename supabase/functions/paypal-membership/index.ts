import { z } from 'npm:zod@4';
import { checked,identity } from '../_shared/commerce.ts';
import { amount,approvalUrl,assertPaymentsEnabled,environment,origin,paypal,required } from '../_shared/paypal.ts';
import { membershipSchema,passSchema,reconcileMembership,reconcilePass } from '../_shared/membership.ts';

// The Club Pass is a one-time annual pass paid through an Orders v2 capture.
// Legacy subscription rows created before the model change stay manageable
// through the same endpoint, so no member is stranded by the switch.
Deno.serve(async(req)=>{
  let webOrigin: string;
  try { webOrigin = origin(); } catch {
    return Response.json({error:'checkout_not_configured'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':webOrigin,
    'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'};
  const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
  if(req.method==='OPTIONS')return new Response(null,{headers});
  if(req.method!=='POST')return json({error:'method_not_allowed'},405);
  try {
    assertPaymentsEnabled();
    const {db,member,user}=await identity(req);
    const body=z.discriminatedUnion('action',[
      z.object({action:z.literal('create')}).strict(),
      z.object({action:z.enum(['status','capture','cancel']),reference:z.string().uuid()}).strict(),
    ]).parse(await req.json());
    if(body.action==='create'){
      // Exactly one approved annual pass may exist per environment. Two would
      // make the price ambiguous, so refuse rather than guess.
      const plans=z.array(z.object({id:z.string(),kind:z.string(),amount_minor:z.number().int().positive(),
        currency:z.literal('USD'),duration_months:z.number().int().positive()})).parse(
        checked(await db.from('club_plans').select('*').eq('environment',environment())
          .eq('kind','annual_pass').not('approved_at','is',null)));
      if(plans.length!==1)throw new Error(plans.length?'plan_ambiguous':'plan_not_available');
      const plan=plans[0];
      const m=passSchema.parse(checked(await member.rpc('begin_club_pass',{target_plan:plan.id})));
      if(m.paypal_order_id)return json({reference:m.id,approvalUrl:m.approval_url,status:m.status});
      if(!m.hold_expires_at||Date.parse(m.hold_expires_at)<=Date.now())throw new Error('checkout_expired');
      const order=await paypal('/v2/checkout/orders','POST',{
        intent:'CAPTURE', purchase_units:[{custom_id:m.id,
          amount:{currency_code:plan.currency,value:amount(plan.amount_minor)},
          payee:{merchant_id:required('PAYPAL_MERCHANT_ID')}}],
        // GUEST_CHECKOUT puts the card form first so a buyer without a PayPal
        // account can pay by debit or credit card. PayPal still offers its own
        // login on that page, so account holders are not blocked. Capture
        // verifies the order, amount and merchant — never a payer identity —
        // so a guest payer is a first-class payer here too.
        payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',
          landing_page:'GUEST_CHECKOUT',
          return_url:`${origin()}/club-pass?reference=${m.id}`,cancel_url:`${origin()}/club-pass?reference=${m.id}`}}},
      },`club-${m.id}`);
      const provider=z.object({id:z.string()}).parse(order);
      const url=approvalUrl(order);
      checked(await db.from('club_memberships').update({paypal_order_id:provider.id,approval_url:url,
        status:'APPROVAL_PENDING',updated_at:new Date().toISOString()})
        .eq('id',m.id).eq('status','CREATING'));
      return json({reference:m.id,approvalUrl:url,status:'APPROVAL_PENDING'});
    }
    const stored=passSchema.parse(checked(await db.from('club_memberships').select('*').eq('id',body.reference)
      .eq('environment',environment()).single()));
    if(stored.user_id!==user.id)return json({error:'not_found'},404);
    const plan=z.object({kind:z.string()}).parse(checked(await db.from('club_plans').select('kind')
      .eq('id',stored.plan_id).single()));
    const isPass=plan.kind==='annual_pass';
    if(body.action==='cancel'){
      if(!isPass){
        const m=membershipSchema.parse(stored);
        if(!m.paypal_subscription_id)throw new Error('subscription_creation_requires_reconciliation');
        const current=await reconcileMembership(m.id);
        if(['CANCELLED','EXPIRED'].includes(current.status))return json({reference:m.id,status:current.status});
        checked(await db.from('club_memberships').update({cancellation_requested_at:new Date().toISOString()}).eq('id',m.id));
        try {
          await paypal(`/v1/billing/subscriptions/${encodeURIComponent(m.paypal_subscription_id)}/cancel`,'POST',{reason:'Member cancelled renewal'});
        } catch (error) {
          // PayPal has no way to cancel a subscription that was never approved
          // and answers 404. The request is recorded and reconciliation closes
          // it locally; anything else is surfaced, because a failed cancel on a
          // billing subscription means money is still at stake.
          if(!(error instanceof Error && error.message==='paypal_http_404' && current.status==='APPROVAL_PENDING'))throw error;
          return json({reference:m.id,status:(await reconcileMembership(m.id)).status});
        }
        checked(await db.from('club_memberships').update({status:'CANCELLED',updated_at:new Date().toISOString()}).eq('id',m.id));
        return json({reference:m.id,status:'CANCELLED'});
      }
      // An annual pass has no renewal to cancel. Before money moves the attempt
      // can simply be dropped; after a capture the refund decision is the
      // owner's, so the member is sent to support instead of a silent close.
      if(stored.paypal_capture_id||['ACTIVE','SUSPENDED'].includes(stored.status)){
        throw new Error('pass_cancellation_requires_support');
      }
      checked(await db.from('club_memberships').update({status:'CANCELLED',updated_at:new Date().toISOString()}).eq('id',stored.id));
      return json({reference:stored.id,status:'CANCELLED'});
    }
    if(body.action==='capture'){
      // Only the website return page captures. Approval alone never confirms.
      return json({reference:stored.id,status:(await reconcilePass(stored.id,true)).status});
    }
    return json({reference:stored.id,status:isPass
      ? (await reconcilePass(stored.id,false)).status
      : (await reconcileMembership(stored.id)).status});
  }catch(error){return json({error:error instanceof Error?error.message:'membership_unavailable'},409);}
});
