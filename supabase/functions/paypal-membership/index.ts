import { z } from 'npm:zod@4';
import { checked,identity } from '../_shared/commerce.ts';
import { approvalUrl,assertPaymentsEnabled,environment,minor,origin,paypal,required } from '../_shared/paypal.ts';
import { membershipSchema,reconcileMembership } from '../_shared/membership.ts';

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
      z.object({action:z.enum(['status','cancel']),reference:z.string().uuid()}).strict(),
    ]).parse(await req.json());
    if(body.action==='create'){
      const plan=checked(await db.from('club_plans').select('*').eq('paypal_plan_id',required('PAYPAL_CLUB_PASS_PLAN_ID'))
        .eq('environment',environment()).not('approved_at','is',null).single());
      const remote=z.object({id:z.string(),status:z.string(),quantity_supported:z.boolean().optional(),taxes:z.record(z.string(),z.unknown()).optional(),
        billing_cycles:z.array(z.object({tenure_type:z.string(),total_cycles:z.number(),sequence:z.number(),
        frequency:z.object({interval_unit:z.string(),interval_count:z.number()}),
        pricing_scheme:z.object({fixed_price:z.object({value:z.string(),currency_code:z.string()})})})),
        payment_preferences:z.object({setup_fee:z.object({value:z.string()}).optional(),auto_bill_outstanding:z.boolean().optional()})
      }).parse(await paypal(`/v1/billing/plans/${encodeURIComponent(plan.paypal_plan_id)}`));
      const cycle=remote.billing_cycles[0];
      if(remote.id!==plan.paypal_plan_id||remote.status!=='ACTIVE'||remote.billing_cycles.length!==1||cycle.tenure_type!=='REGULAR'
        ||cycle.frequency.interval_unit!=='MONTH'||cycle.frequency.interval_count!==1
        ||cycle.total_cycles!==0||cycle.sequence!==1||remote.quantity_supported===true
        ||(remote.taxes&&Object.keys(remote.taxes).length>0)
        ||minor(cycle.pricing_scheme.fixed_price.value)!==3000||cycle.pricing_scheme.fixed_price.currency_code!=='USD'
        ||(remote.payment_preferences.setup_fee&&minor(remote.payment_preferences.setup_fee.value)!==0)
        ||remote.payment_preferences.auto_bill_outstanding!==false)throw new Error('plan_terms_not_approved');
      const m=membershipSchema.parse(checked(await member.rpc('begin_club_membership',{target_plan:plan.id})));
      if(m.paypal_subscription_id)return json({reference:m.id,approvalUrl:m.approval_url,status:m.status});
      if(Date.now()-Date.parse(m.created_at)>5*60*60*1000)throw new Error('subscription_creation_requires_reconciliation');
      const response=await paypal('/v1/billing/subscriptions','POST',{plan_id:plan.paypal_plan_id,custom_id:m.id,
        application_context:{brand_name:'NómadaLingo',shipping_preference:'NO_SHIPPING',user_action:'SUBSCRIBE_NOW',
          return_url:`${origin()}/club-pass?reference=${m.id}`,cancel_url:`${origin()}/club-pass?reference=${m.id}`}},`sub-${m.id}`);
      const provider=z.object({id:z.string(),status:z.string()}).parse(response);
      const url=approvalUrl(response);
      checked(await db.from('club_memberships').update({paypal_subscription_id:provider.id,approval_url:url,status:'APPROVAL_PENDING'})
        .eq('id',m.id).eq('status','CREATING'));
      return json({reference:m.id,approvalUrl:url,status:'APPROVAL_PENDING'});
    }
    const m=membershipSchema.parse(checked(await db.from('club_memberships').select('*').eq('id',body.reference).eq('environment',environment()).single()));
    if(m.user_id!==user.id)return json({error:'not_found'},404);
    if(body.action==='cancel'){
      if(!m.paypal_subscription_id)throw new Error('subscription_creation_requires_reconciliation');
      const current=await reconcileMembership(m.id);
      if(['CANCELLED','EXPIRED'].includes(current.status))return json({reference:m.id,status:current.status});
      checked(await db.from('club_memberships').update({cancellation_requested_at:new Date().toISOString()}).eq('id',m.id));
      try {
        await paypal(`/v1/billing/subscriptions/${encodeURIComponent(m.paypal_subscription_id)}/cancel`,'POST',{reason:'Member cancelled renewal'});
      } catch (error) {
        // PayPal has no way to cancel a subscription that was never approved and
        // answers 404. The request is recorded and reconciliation closes it
        // locally; anything else is surfaced, because a failed cancel on a
        // billing subscription means money is still at stake.
        if(!(error instanceof Error && error.message==='paypal_http_404' && current.status==='APPROVAL_PENDING'))throw error;
        return json({reference:m.id,status:(await reconcileMembership(m.id)).status});
      }
      // The provider accepted the cancellation (204). Record it now so a status
      // read cannot race the confirmation webhook back into an active state.
      checked(await db.from('club_memberships').update({status:'CANCELLED',updated_at:new Date().toISOString()}).eq('id',m.id));
      return json({reference:m.id,status:'CANCELLED'});
    }
    return json({reference:m.id,status:(await reconcileMembership(m.id)).status});
  }catch(error){return json({error:error instanceof Error?error.message:'membership_unavailable'},409);}
});
