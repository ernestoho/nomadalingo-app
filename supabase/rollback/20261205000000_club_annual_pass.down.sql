-- Rollback for 20261205000000_club_annual_pass.sql. Reverse order of the up
-- migration, restoring the per-period exchange and the subscription-only shape.
begin;

drop function if exists public.fund_club_pass(uuid, text, text);
drop function if exists public.begin_club_pass(text);

-- Restore the pre-annual exchange implementation exactly as sandbox isolation
-- left it (one included exchange per paid period).
create or replace function public.reserve_club_exchange(target_event_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
declare e public.events; p public.club_paid_periods; used uuid;
begin
  perform commerce_private.lock_identities();
  perform public.assert_can_rsvp();
  perform commerce_private.assert_scope(target_event_id,auth.uid());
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
  select id into used from public.club_session_uses where period_id=p.id and released_at is null and event_id=e.id;
  if used is not null then return used; end if;
  if exists(select 1 from public.club_session_uses where period_id=p.id and released_at is null) then raise exception 'allowance_used'; end if;
  if exists(select 1 from public.event_rsvps where event_id=e.id and user_id=auth.uid()) then raise exception 'already_reserved'; end if;
  if (select count(*) from public.event_rsvps where event_id=e.id)>=e.capacity then raise exception 'event_full'; end if;
  insert into public.club_session_uses(period_id,event_id,user_id) values(p.id,e.id,auth.uid()) returning id into used;
  insert into public.event_rsvps(event_id,user_id,club_session_use_id) values(e.id,auth.uid(),used);
  delete from public.event_waitlist where event_id=e.id and user_id=auth.uid();
  perform public.enqueue_notification('rsvp_confirmed',e.id,auth.uid());
  return used;
end $$;
revoke all on function public.reserve_club_exchange(uuid) from public,anon;
grant execute on function public.reserve_club_exchange(uuid) to authenticated;

drop index if exists public.club_one_exchange_per_month;
alter table public.club_session_uses drop column if exists allowance_month;
create unique index club_one_exchange_per_period on public.club_session_uses(period_id)
  where released_at is null;

drop index if exists public.club_memberships_capture;
drop index if exists public.club_memberships_order;
alter table public.club_memberships drop column if exists hold_expires_at;
alter table public.club_memberships drop column if exists paypal_capture_id;
alter table public.club_memberships drop column if exists paypal_order_id;

-- A converted pass plan cannot become a subscription again without its PayPal
-- plan ID. Refuse rather than invent one; a hosted rollback is a reviewed,
-- manual step anyway.
do $$
begin
  if exists(select 1 from public.club_plans where kind='annual_pass') then
    raise exception 'annual_pass_plan_requires_manual_conversion_before_rollback';
  end if;
end $$;
alter table public.club_plans drop constraint club_plans_annual_duration_check;
alter table public.club_plans drop constraint club_plans_provider_kind_check;
alter table public.club_plans drop constraint club_plans_amount_minor_check;
alter table public.club_plans drop column duration_months;
alter table public.club_plans drop column kind;
alter table public.club_plans add constraint club_plans_amount_minor_check check (amount_minor = 3000);
alter table public.club_plans alter column paypal_plan_id set not null;

commit;
