-- The Club Pass becomes a one-time annual pass: a single Orders v2 capture
-- funds a 12-month paid period, and each calendar month inside that period
-- carries one included in-person exchange (12 per pass). Legacy PayPal
-- subscription rows stay readable; nothing is charged until an owner approves
-- a plan and opens the purchase switch.
begin;

-- ---------------------------------------------------------------------------
-- 1. Plans: a plan is either a legacy billing subscription or an annual pass
-- ---------------------------------------------------------------------------

alter table public.club_plans drop constraint club_plans_amount_minor_check;
alter table public.club_plans alter column paypal_plan_id drop not null;
alter table public.club_plans add column kind text not null default 'subscription'
  check (kind in ('subscription','annual_pass'));
alter table public.club_plans add column duration_months integer not null default 1
  check (duration_months between 1 and 12);
alter table public.club_plans add constraint club_plans_amount_minor_check check (amount_minor > 0);
-- A subscription is a provider billing plan; an annual pass is a one-time
-- order, so it must not carry a PayPal plan ID (and vice versa).
alter table public.club_plans add constraint club_plans_provider_kind_check
  check ((kind = 'subscription') = (paypal_plan_id is not null));
alter table public.club_plans add constraint club_plans_annual_duration_check
  check (kind <> 'annual_pass' or duration_months = 12);

-- ---------------------------------------------------------------------------
-- 2. Memberships: an annual pass holds its own order/capture IDs and a hold
-- ---------------------------------------------------------------------------

alter table public.club_memberships add column paypal_order_id text;
alter table public.club_memberships add column paypal_capture_id text;
alter table public.club_memberships add column hold_expires_at timestamptz;
create unique index club_memberships_order on public.club_memberships(environment, paypal_order_id)
  where paypal_order_id is not null;
create unique index club_memberships_capture on public.club_memberships(environment, paypal_capture_id)
  where paypal_capture_id is not null;

-- ---------------------------------------------------------------------------
-- 3. One included exchange per month of a paid period (12 per annual pass)
-- ---------------------------------------------------------------------------

alter table public.club_session_uses add column allowance_month date;
update public.club_session_uses set allowance_month = date_trunc('month', reserved_at)::date
  where allowance_month is null;
alter table public.club_session_uses alter column allowance_month set not null;
drop index public.club_one_exchange_per_period;
create unique index club_one_exchange_per_month on public.club_session_uses(period_id, allowance_month)
  where released_at is null;

-- ---------------------------------------------------------------------------
-- 4. Sandbox guard: provider/order columns are outcomes, not identity
-- ---------------------------------------------------------------------------

create or replace function commerce_private.guard_commerce_row()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
declare r jsonb; m public.club_memberships; p public.club_paid_periods; c public.payment_checkouts; env text;
begin
  perform commerce_private.lock_identities(array[auth.uid()] ||
    case when tg_op='INSERT' then array[]::uuid[] else array[
      (to_jsonb(old)->>'user_id')::uuid,(to_jsonb(old)->>'redeemed_by')::uuid,(to_jsonb(old)->>'requested_by')::uuid] end ||
    case when tg_op='DELETE' then array[]::uuid[] else array[
      (to_jsonb(new)->>'user_id')::uuid,(to_jsonb(new)->>'redeemed_by')::uuid,(to_jsonb(new)->>'requested_by')::uuid] end);
  -- FK nullification may run before OR after the membership's own SET NULL.
  -- It only removes identifiers; environment/period/event/provider IDs remain
  -- immutable and the permanent fixture registry is never changed.
  if tg_op='UPDATE' then
    if commerce_private.fk_anonymization(to_jsonb(old),to_jsonb(new),
      case when tg_table_name='payment_refunds' then array['requested_by']
        when tg_table_name='club_perk_claims' then array['user_id','redeemed_by']
        when tg_table_name in ('club_memberships','payment_checkouts','club_session_uses') then array['user_id']
        else array[]::text[] end) then return new; end if;
  end if;
  if tg_op='UPDATE' then
    -- Provider status/receipt updates and ON DELETE SET NULL remain legal.
    -- Financial identity, environment, event and price never change in place.
    if tg_table_name='payment_checkouts' and
      (to_jsonb(new)-array['state','paypal_order_id','paypal_capture_id','approval_url','hold_expires_at','capture_started_at','confirmed_at','refunded_minor','updated_at','user_id'])
      is distinct from (to_jsonb(old)-array['state','paypal_order_id','paypal_capture_id','approval_url','hold_expires_at','capture_started_at','confirmed_at','refunded_minor','updated_at','user_id']) then raise exception 'commerce_identity_immutable'; end if;
    if tg_table_name='club_memberships' and
      (to_jsonb(new)-array['status','paypal_subscription_id','paypal_order_id','paypal_capture_id','approval_url','hold_expires_at','cancellation_requested_at','updated_at','user_id'])
      is distinct from (to_jsonb(old)-array['status','paypal_subscription_id','paypal_order_id','paypal_capture_id','approval_url','hold_expires_at','cancellation_requested_at','updated_at','user_id']) then raise exception 'commerce_identity_immutable'; end if;
    if tg_table_name in ('payment_checkouts','club_memberships') then
      if new.user_id is distinct from old.user_id then raise exception 'commerce_identity_immutable'; end if;
    end if;
    if tg_table_name='club_perk_claims' then
      if new.user_id is distinct from old.user_id
        or (old.redeemed_by is not null and new.redeemed_by is distinct from old.redeemed_by) then raise exception 'commerce_identity_immutable'; end if;
    end if;
    if tg_table_name='payment_refunds' then
      if new.requested_by is distinct from old.requested_by then raise exception 'commerce_identity_immutable'; end if;
    end if;
    if tg_table_name='club_paid_periods' and (to_jsonb(new)-'reversed_at') is distinct from (to_jsonb(old)-'reversed_at') then raise exception 'commerce_identity_immutable'; end if;
    if tg_table_name='club_session_uses' and (to_jsonb(new)-'released_at') is distinct from (to_jsonb(old)-'released_at') then raise exception 'commerce_identity_immutable'; end if;
    if tg_table_name='payment_refunds' and
      (to_jsonb(new)-array['state','paypal_refund_id','updated_at','requested_by']) is distinct from
      (to_jsonb(old)-array['state','paypal_refund_id','updated_at','requested_by']) then raise exception 'commerce_identity_immutable'; end if;
  end if;
  for r in select value from jsonb_array_elements(case tg_op when 'INSERT' then jsonb_build_array(to_jsonb(new))
    when 'DELETE' then jsonb_build_array(to_jsonb(old)) else jsonb_build_array(to_jsonb(old),to_jsonb(new)) end) loop
    if tg_table_name='payment_checkouts' then
      env:=r->>'environment';
      if env<>commerce_private.event_environment((r->>'event_id')::uuid)
        or (r->>'user_id' is not null and (env='sandbox')<>commerce_private.is_member((r->>'user_id')::uuid)) then raise exception 'sandbox_scope_violation'; end if;
      if env='sandbox' and ((r->>'amount_minor')::int<>500 or r->>'currency'<>'USD' or (r->>'refund_cutoff_hours')::int<>24) then raise exception 'sandbox_price_required'; end if;
    elsif tg_table_name='club_memberships' then
      env:=r->>'environment';
      if not exists(select 1 from public.club_plans where id=r->>'plan_id' and environment=env and approved_at is not null)
        or (r->>'user_id' is not null and (env='sandbox')<>commerce_private.is_member((r->>'user_id')::uuid)) then raise exception 'sandbox_scope_violation'; end if;
    elsif tg_table_name='payment_refunds' then
      perform commerce_private.assert_checkout((r->>'checkout_id')::uuid);
    else
      select * into p from public.club_paid_periods where id=(r->>'period_id')::uuid;
      select * into m from public.club_memberships where id=coalesce((r->>'membership_id')::uuid,p.membership_id);
      perform commerce_private.lock_identities(array[m.user_id]);
      env:=m.environment;
      if env is null or (m.user_id is not null and (env='sandbox')<>commerce_private.is_member(m.user_id)) then raise exception 'sandbox_scope_violation'; end if;
      if tg_table_name='club_session_uses' then
        if not (r->>'user_id' is null and m.user_id is null and tg_op<>'INSERT') then
          perform commerce_private.assert_scope((r->>'event_id')::uuid,(r->>'user_id')::uuid);
        end if;
        if env<>commerce_private.event_environment((r->>'event_id')::uuid) or m.user_id is distinct from (r->>'user_id')::uuid then raise exception 'sandbox_scope_violation'; end if;
      elsif tg_table_name='club_perk_claims' then
        if env<>'live' or commerce_private.is_member((r->>'user_id')::uuid)
          or commerce_private.is_member((r->>'redeemed_by')::uuid) or commerce_private.is_member(auth.uid()) then raise exception 'sandbox_perks_forbidden'; end if;
        if m.user_id is distinct from (r->>'user_id')::uuid then raise exception 'perk_member_mismatch'; end if;
      end if;
    end if;
    if commerce_private.is_member(auth.uid()) and env='live' then raise exception 'sandbox_scope_violation'; end if;
  end loop;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Buy a pass: one open attempt per member, abandoned holds expire
-- ---------------------------------------------------------------------------

create function public.begin_club_pass(target_plan text)
returns public.club_memberships language plpgsql security definer set search_path=public,pg_catalog as $$
declare m public.club_memberships; plan public.club_plans;
begin
  perform commerce_private.lock_identities();
  perform public.assert_can_rsvp();
  perform 1 from public.profiles where id=auth.uid() for update;
  select * into plan from public.club_plans where id=target_plan and approved_at is not null;
  if plan.id is null then raise exception 'plan_not_available'; end if;
  if plan.kind <> 'annual_pass' then raise exception 'plan_not_annual_pass'; end if;
  if (plan.environment='sandbox') <> commerce_private.is_member(auth.uid()) then raise exception 'sandbox_scope_violation'; end if;
  select * into m from public.club_memberships
    where user_id=auth.uid() and status not in ('CANCELLED','EXPIRED') for update;
  if m.id is not null then
    if m.environment<>plan.environment or m.plan_id<>plan.id then raise exception 'membership_environment_mismatch'; end if;
    -- An attempt abandoned before approval holds no money and would block the
    -- one-open-membership index forever. Close it and start a fresh one; a
    -- capture on the old order is refused once the hold is gone.
    if m.status in ('CREATING','APPROVAL_PENDING')
      and (m.hold_expires_at is null or m.hold_expires_at <= now()) then
      update public.club_memberships set status='EXPIRED', updated_at=now() where id=m.id;
      m := null;
    else
      return m;
    end if;
  end if;
  if commerce_private.current_period(auth.uid(),plan.environment) is not null then
    raise exception 'paid_period_still_active';
  end if;
  insert into public.club_memberships(user_id,plan_id,environment,status,hold_expires_at)
    values(auth.uid(),plan.id,plan.environment,'CREATING',now()+interval '15 minutes')
    returning * into m;
  return m;
end $$;
revoke all on function public.begin_club_pass(text) from public,anon;
grant execute on function public.begin_club_pass(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Fund a pass from a verified capture. Service-only, idempotent, and never
--    run before the Edge function has verified order, amount and merchant.
-- ---------------------------------------------------------------------------

create function public.fund_club_pass(membership uuid, order_id text, capture_id text)
returns public.club_paid_periods language plpgsql security definer set search_path=public,pg_catalog as $$
declare m public.club_memberships; plan public.club_plans; p public.club_paid_periods;
begin
  perform commerce_private.lock_identities();
  select * into m from public.club_memberships where id=membership for update;
  if m.id is null then raise exception 'membership_not_found'; end if;
  select * into plan from public.club_plans where id=m.plan_id;
  if plan.kind <> 'annual_pass' then raise exception 'plan_not_annual_pass'; end if;
  if m.paypal_order_id is distinct from order_id then raise exception 'order_mismatch'; end if;
  if m.paypal_capture_id is not null and m.paypal_capture_id <> capture_id then raise exception 'capture_mismatch'; end if;
  -- A repeated delivery or a crash between capture and commit must settle on
  -- the same period, never a second one.
  select * into p from public.club_paid_periods where paypal_transaction_id=capture_id;
  if p.id is not null then
    if p.membership_id <> m.id then raise exception 'capture_already_used'; end if;
    update public.club_memberships set status='ACTIVE', paypal_capture_id=capture_id, updated_at=now()
      where id=m.id;
    return p;
  end if;
  if m.status in ('CREATING','CANCELLED','EXPIRED','SUSPENDED') then raise exception 'membership_not_fundable'; end if;
  -- Money for a pass whose cancellation was recorded is not silently turned
  -- into access: staff decide whether to refund it.
  if m.cancellation_requested_at is not null then raise exception 'cancellation_after_approval_requires_review'; end if;
  if exists(select 1 from public.club_paid_periods
    where membership_id=m.id and reversed_at is null and ends_at > now()) then
    raise exception 'paid_period_still_active';
  end if;
  insert into public.club_paid_periods(membership_id,paypal_transaction_id,starts_at,ends_at,amount_minor,currency)
    values(m.id,capture_id,now(),now()+make_interval(months=>plan.duration_months),plan.amount_minor,plan.currency)
    returning * into p;
  update public.club_memberships set status='ACTIVE', paypal_capture_id=capture_id, updated_at=now()
    where id=m.id;
  return p;
end $$;
revoke all on function public.fund_club_pass(uuid,text,text) from public,anon,authenticated;
grant execute on function public.fund_club_pass(uuid,text,text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Included exchange: one per month of the paid period
--
-- The event's calendar month is the allowance bucket. A second event in the
-- same month is refused; a cancelled exchange releases the bucket for reuse.
-- ---------------------------------------------------------------------------

create or replace function public.reserve_club_exchange(target_event_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
declare e public.events; p public.club_paid_periods; used uuid; month date;
begin
  perform commerce_private.lock_identities();
  perform commerce_private.assert_scope(target_event_id,auth.uid());
  perform public.assert_can_rsvp();
  select * into e from public.events where id=target_event_id for update;
  perform public.assert_booking_window(e.id);
  if e.id is null or not e.published or e.cancelled_at is not null or e.starts_at<=now()
    or e.format<>'language_exchange' or not exists(select 1 from public.club_event_rules
      where event_id=e.id and included and approved_at is not null
        and environment=commerce_private.event_environment(e.id)) then raise exception 'exchange_not_included'; end if;
  select * into p from public.club_paid_periods
    where id=commerce_private.current_period(auth.uid(),commerce_private.event_environment(e.id)) for update;
  if p.id is null then raise exception 'active_membership_required'; end if;
  if e.starts_at<p.starts_at or e.starts_at>=p.ends_at then raise exception 'outside_paid_period'; end if;
  -- Bucket by the month the exchange takes place in, clamped to the period so
  -- a period that starts mid-month still offers exactly 12 buckets.
  month := date_trunc('month',e.starts_at)::date;
  if month < date_trunc('month',p.starts_at)::date
    or month > date_trunc('month',p.ends_at - interval '1 second')::date then
    raise exception 'outside_paid_period';
  end if;
  select id into used from public.club_session_uses
    where period_id=p.id and released_at is null and event_id=e.id;
  if used is not null then return used; end if;
  if exists(select 1 from public.club_session_uses
    where period_id=p.id and released_at is null and allowance_month=month) then
    raise exception 'allowance_used';
  end if;
  if exists(select 1 from public.event_rsvps where event_id=e.id and user_id=auth.uid()) then raise exception 'already_reserved'; end if;
  if (select count(*) from public.event_rsvps where event_id=e.id)>=e.capacity then raise exception 'event_full'; end if;
  insert into public.club_session_uses(period_id,event_id,user_id,allowance_month)
    values(p.id,e.id,auth.uid(),month) returning id into used;
  insert into public.event_rsvps(event_id,user_id,club_session_use_id) values(e.id,auth.uid(),used);
  delete from public.event_waitlist where event_id=e.id and user_id=auth.uid();
  perform public.enqueue_notification('rsvp_confirmed',e.id,auth.uid());
  return used;
end $$;
revoke all on function public.reserve_club_exchange(uuid) from public,anon;
grant execute on function public.reserve_club_exchange(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Convert the sandbox test plan only. There is no live plan, and a plan is
--    inert until approved_at is set.
-- ---------------------------------------------------------------------------

update public.club_plans
   set kind='annual_pass', duration_months=12, amount_minor=30000, paypal_plan_id=null
 where id='club-pass-sandbox' and environment='sandbox';

commit;
