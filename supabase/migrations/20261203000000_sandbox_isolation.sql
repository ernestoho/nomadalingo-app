-- Same-project sandbox isolation. INERT: no fixtures, prices, plans or switches
-- are seeded. Register new, history-free test identities/events separately.
-- Registry identities are permanent tombstones (no profile FK): deleting an
-- account must not turn its financial history into production history.
begin;
create schema commerce_private;
revoke all on schema commerce_private from public, anon, authenticated;
grant usage on schema commerce_private to service_role;

create table commerce_private.fixture_events (
  event_id uuid primary key references public.events(id) on delete restrict,
  environment text not null default 'sandbox' check (environment = 'sandbox')
);
create table commerce_private.fixture_members (
  user_id uuid primary key,
  environment text not null default 'sandbox' check (environment = 'sandbox')
);
alter table commerce_private.fixture_events enable row level security;
alter table commerce_private.fixture_members enable row level security;
revoke all on all tables in schema commerce_private from public, anon, authenticated;
grant select, insert on all tables in schema commerce_private to service_role;

-- Shared writers remain concurrent. Registration and profile deletion take the
-- exclusive fence BEFORE any row locks; in particular a deleting parent must
-- never wait on a claim row whose trigger is waiting on that same parent.
-- One namespace-wide fence is intentional: registration/deletion are rare and
-- cascading FK actions may touch several different claimant/redeemer identities.
create function commerce_private.identity_fence()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  if tg_table_name='fixture_members' or (tg_table_name='profiles' and tg_op='DELETE') then
    -- An explicit transaction may already have written history. Never let two
    -- such transactions deadlock upgrading their shared fences: abort/retry one
    -- before it acquires any parent/child row locks instead.
    if exists(select 1 from pg_locks where pid=pg_backend_pid() and locktype='advisory'
      and classid=7192026 and objid=3 and objsubid=2 and mode='ShareLock' and granted) then
      if not pg_try_advisory_xact_lock(7192026,3) then
        raise exception 'identity_fence_retry' using errcode='40001';
      end if;
    else
      perform pg_advisory_xact_lock(7192026,3);
    end if;
  else
    perform pg_advisory_xact_lock_shared(7192026,3);
  end if;
  return null;
end $$;
create function commerce_private.lock_identities(identities uuid[] default array[]::uuid[])
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform pg_advisory_xact_lock_shared(7192026,3);
  -- Sorted, conflicting SHARE locks, not FK KEY SHARE (which is compatible
  -- with registration's NO KEY UPDATE). Include both OLD/NEW identities.
  perform 1 from public.profiles where id=any(identities) order by id for share;
end $$;
do $$ declare t text; begin
  foreach t in array array['profiles','events','venue_claims','event_rsvps','event_waitlist',
    'event_attendance','event_optins','payment_checkouts','club_memberships','payment_refunds',
    'club_paid_periods','club_session_uses','club_perk_claims','payment_event_terms','club_event_rules'] loop
    execute format('create trigger sandbox_identity_fence before insert or update or delete on public.%I for each statement execute function commerce_private.identity_fence()',t);
  end loop;
end $$;
create trigger sandbox_identity_fence before insert or update or delete on commerce_private.fixture_members
  for each statement execute function commerce_private.identity_fence();
create trigger sandbox_identity_fence before insert or update or delete on commerce_private.fixture_events
  for each statement execute function commerce_private.identity_fence();

-- Only an actual nested FK action, after its parent has disappeared, can erase
-- an identity. A normal UPDATE ... SET user_id=NULL while the profile exists is
-- not anonymization. No other field may change in this exemption.
create function commerce_private.fk_anonymization(previous jsonb, replacement jsonb, identities text[])
returns boolean language plpgsql security definer set search_path=public,pg_catalog as $$
declare field text; changed boolean:=false;
begin
  if pg_trigger_depth()<2 or (previous-identities) is distinct from (replacement-identities) then return false; end if;
  foreach field in array identities loop
    if previous->field is distinct from replacement->field then
      if previous->>field is null or replacement->>field is not null
        or exists(select 1 from public.profiles where id=(previous->>field)::uuid) then return false; end if;
      changed:=true;
    end if;
  end loop;
  return changed;
end $$;

-- Refuse silently adopting pre-existing sandbox commerce. A reviewed data
-- migration is required if this is ever applied after testing has begun.
do $$ begin
  if exists(select 1 from public.payment_event_terms where environment='sandbox')
    or exists(select 1 from public.payment_checkouts where environment='sandbox')
    or exists(select 1 from public.club_memberships where environment='sandbox') then
    raise exception 'sandbox_history_requires_review';
  end if;
end $$;

create function commerce_private.is_member(member uuid)
returns boolean language sql stable security definer set search_path=public,pg_catalog as $$
  select exists(select 1 from commerce_private.fixture_members where user_id=member)
$$;
create function commerce_private.event_environment(event uuid)
returns text language sql stable security definer set search_path=public,pg_catalog as $$
  select case when exists(select 1 from commerce_private.fixture_events where event_id=event)
    then 'sandbox' else 'live' end
$$;
create function commerce_private.assert_scope(event uuid, member uuid, attendance boolean default false)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare fixture boolean;
begin
  perform commerce_private.lock_identities();
  -- Registration writes these parent rows too. Lock before classifying so a
  -- concurrent registration cannot race a real booking (including RR snapshots).
  -- Use the booking lock strength immediately, not SHARE followed by an UPDATE
  -- upgrade: two checkout callers upgrading SHARE would deadlock each other.
  perform 1 from public.events where id=event for update;
  perform commerce_private.lock_identities(array[member,auth.uid()]);
  fixture:=commerce_private.event_environment(event)='sandbox';
  if attendance and (fixture or commerce_private.is_member(member) or commerce_private.is_member(auth.uid())) then
    raise exception 'sandbox_no_admission' using errcode='42501';
  end if;
  if fixture <> commerce_private.is_member(member)
    or (commerce_private.is_member(auth.uid()) and not fixture) then
    raise exception 'sandbox_scope_violation' using errcode='42501';
  end if;
end $$;

create function commerce_private.register_fixture()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  if tg_op <> 'INSERT' then raise exception 'fixture_registry_immutable'; end if;
  -- Serialize registration with writes to the identity/event and its history.
  if tg_table_name='fixture_events' then
    update public.events set id=id where id=new.event_id;
    if not exists(select 1 from public.events where id=new.event_id
      and title_es like 'SANDBOX TEST - NO ADMISSION%'
      and title_en like 'SANDBOX TEST - NO ADMISSION%') then raise exception 'fixture_label_required'; end if;
    if exists(select 1 from public.event_rsvps where event_id=new.event_id)
      or exists(select 1 from public.event_waitlist where event_id=new.event_id)
      or exists(select 1 from public.event_attendance where event_id=new.event_id)
      or exists(select 1 from public.event_optins where event_id=new.event_id)
      or exists(select 1 from public.payment_event_terms where event_id=new.event_id)
      or exists(select 1 from public.payment_checkouts where event_id=new.event_id)
      or exists(select 1 from public.club_event_rules where event_id=new.event_id)
      or exists(select 1 from public.club_session_uses where event_id=new.event_id) then
      raise exception 'fixture_has_history';
    end if;
  else
    update public.profiles set display_name=display_name where id=new.user_id;
    if not found then raise exception 'fixture_profile_required'; end if;
    if exists(select 1 from public.event_rsvps where user_id=new.user_id)
      or exists(select 1 from public.event_waitlist where user_id=new.user_id)
      or exists(select 1 from public.event_attendance where user_id=new.user_id or checked_in_by=new.user_id)
      or exists(select 1 from public.event_optins where user_id=new.user_id)
      or exists(select 1 from public.club_memberships where user_id=new.user_id)
      or exists(select 1 from public.club_session_uses where user_id=new.user_id)
      or exists(select 1 from public.payment_checkouts where user_id=new.user_id)
      or exists(select 1 from public.venue_claims where user_id=new.user_id or redeemed_by=new.user_id)
      or exists(select 1 from public.club_perk_claims where user_id=new.user_id or redeemed_by=new.user_id) then
      raise exception 'fixture_has_history';
    end if;
  end if;
  return new;
end $$;
create trigger fixture_events_register before insert or update or delete on commerce_private.fixture_events
  for each row execute function commerce_private.register_fixture();
create trigger fixture_members_register before insert or update or delete on commerce_private.fixture_members
  for each row execute function commerce_private.register_fixture();

-- Preserve the exact old implementations for rollback. The private schema is
-- not exposed by PostgREST; callers cannot invoke the unguarded implementations.
do $$ declare signature text; begin
  foreach signature in array array[
    'claim_event_seat(uuid)','confirm_event_seat(uuid)','promote_waitlist(uuid)',
    'begin_event_checkout(uuid)','join_paid_waitlist(uuid)','leave_event_waitlist(uuid)',
    'cancel_event_rsvp(uuid)','check_in_attendee(uuid,uuid,public.attendance_method)',
    'check_in_self(uuid)','undo_check_in(uuid,uuid)',
    'lock_checkout_capture(uuid)','finish_checkout_capture(uuid,text)','release_checkout(uuid,text)',
    'request_ticket_refund(uuid,text)','finish_ticket_refund(uuid,uuid)',
    'club_current_period(uuid)','assert_booking_window(uuid)','reserve_club_exchange(uuid)',
    'begin_club_membership(text)','claim_club_perk(uuid)','redeem_club_perk(text)',
    'claim_venue_perk(uuid)','redeem_venue_perk(text)'
  ] loop
    execute 'alter function public.'||signature||' set schema commerce_private';
    execute 'revoke all on function commerce_private.'||signature||' from public,anon,authenticated';
  end loop;
end $$;

create function commerce_private.current_period(member uuid, env text)
returns uuid language sql stable security definer set search_path=public,pg_catalog as $$
  select p.id from public.club_paid_periods p join public.club_memberships m on m.id=p.membership_id
  where m.user_id=member and m.environment=env and p.reversed_at is null
    and p.starts_at<=now() and p.ends_at>now()
    and ((env='sandbox' and commerce_private.is_member(member))
      or (env='live' and not commerce_private.is_member(member)))
  order by p.ends_at desc limit 1
$$;
-- The legacy one-argument helper is deliberately LIVE ONLY, independent of the
-- purchase switch. Existing perk functions can never spend sandbox periods.
create function public.club_current_period(member uuid)
returns uuid language sql stable security definer set search_path=public,pg_catalog as $$
  select commerce_private.current_period(member,'live')
$$;
create function public.assert_booking_window(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare opens timestamptz;
begin
  perform commerce_private.assert_scope(target_event_id,auth.uid());
  select public_booking_opens_at into opens from public.club_event_rules
    where event_id=target_event_id and approved_at is not null
      and environment=commerce_private.event_environment(target_event_id);
  if opens>now() and (now()<opens-interval '48 hours'
    or commerce_private.current_period(auth.uid(),commerce_private.event_environment(target_event_id)) is null) then
    raise exception 'booking_not_open' using errcode='42501';
  end if;
end $$;

alter table public.club_event_rules add column environment text not null default 'live'
  check(environment in ('sandbox','live'));
alter table public.club_event_rules alter column environment drop default;

create function commerce_private.is_paid(event uuid)
returns boolean language sql stable security definer set search_path=public,pg_catalog as $$
  select exists(select 1 from public.payment_event_terms where event_id=event
    and approved_at is not null and environment=commerce_private.event_environment(event))
$$;
create function public.claim_event_seat(target_event_id uuid)
returns text language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.lock_identities();
  perform public.assert_can_rsvp();
  perform 1 from public.events where id=target_event_id for update;
  perform public.assert_booking_window(target_event_id);
  if commerce_private.is_paid(target_event_id) then raise exception 'payment_required' using errcode='42501'; end if;
  return public.free_claim_event_seat(target_event_id);
end $$;
create function public.confirm_event_seat(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform public.assert_booking_window(target_event_id);
  if commerce_private.is_paid(target_event_id) then raise exception 'payment_required' using errcode='42501'; end if;
  perform public.free_confirm_event_seat(target_event_id);
end $$;
create function public.promote_waitlist(target_event_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.lock_identities();
  if commerce_private.is_member(auth.uid()) and commerce_private.event_environment(target_event_id)<>'sandbox' then
    raise exception 'sandbox_scope_violation' using errcode='42501';
  end if;
  if commerce_private.is_paid(target_event_id) then return commerce_private.promote_waitlist(target_event_id); end if;
  return public.free_promote_waitlist(target_event_id);
end $$;
create function public.begin_event_checkout(target_event_id uuid)
returns public.payment_checkouts language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.assert_scope(target_event_id,auth.uid());
  if not commerce_private.is_paid(target_event_id) then raise exception 'paid_checkout_unavailable'; end if;
  return commerce_private.begin_event_checkout(target_event_id);
end $$;
create function public.join_paid_waitlist(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.assert_scope(target_event_id,auth.uid());
  if not commerce_private.is_paid(target_event_id) then raise exception 'paid_checkout_unavailable'; end if;
  perform commerce_private.join_paid_waitlist(target_event_id);
end $$;
create function public.leave_event_waitlist(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.assert_scope(target_event_id,auth.uid());
  perform commerce_private.leave_event_waitlist(target_event_id);
end $$;
create function public.cancel_event_rsvp(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.assert_scope(target_event_id,auth.uid());
  perform commerce_private.cancel_event_rsvp(target_event_id);
end $$;
create function public.check_in_attendee(target_event_id uuid,target_user_id uuid,target_method public.attendance_method default 'host')
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.assert_scope(target_event_id,target_user_id,true);
  perform 1 from public.events where id=target_event_id for update;
  if commerce_private.is_paid(target_event_id) and not exists(
    select 1 from public.event_rsvps r left join public.payment_checkouts c on c.id=r.payment_checkout_id
    where r.event_id=target_event_id and r.user_id=target_user_id and r.hold_expires_at is null
      and not r.payment_invitation and (c.state='confirmed' or r.club_session_use_id is not null or r.payment_checkout_id is null)) then
    raise exception 'confirmed_ticket_required';
  end if;
  perform public.free_check_in_attendee(target_event_id,target_user_id,target_method);
end $$;
create function public.check_in_self(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.assert_scope(target_event_id,auth.uid(),true);
  if commerce_private.is_paid(target_event_id) then raise exception 'staff_ticket_check_in_required'; end if;
  perform public.free_check_in_self(target_event_id);
end $$;
create function public.undo_check_in(target_event_id uuid,target_user_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.assert_scope(target_event_id,target_user_id,true);
  perform commerce_private.undo_check_in(target_event_id,target_user_id);
end $$;

create function public.reserve_club_exchange(target_event_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
declare e public.events; p public.club_paid_periods; used uuid;
begin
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
create function public.begin_club_membership(target_plan text)
returns public.club_memberships language plpgsql security definer set search_path=public,pg_catalog as $$
declare m public.club_memberships; plan public.club_plans;
begin
  perform commerce_private.lock_identities();
  perform public.assert_can_rsvp();
  perform 1 from public.profiles where id=auth.uid() for update;
  select * into plan from public.club_plans where id=target_plan and approved_at is not null;
  if plan.id is null then raise exception 'plan_not_available'; end if;
  if (plan.environment='sandbox')<>commerce_private.is_member(auth.uid()) then raise exception 'sandbox_scope_violation'; end if;
  select * into m from public.club_memberships where user_id=auth.uid() and status not in ('CANCELLED','EXPIRED');
  if m.id is not null then
    if m.environment<>plan.environment or m.plan_id<>plan.id then raise exception 'membership_environment_mismatch'; end if;
    return m;
  end if;
  if commerce_private.current_period(auth.uid(),plan.environment) is not null then raise exception 'paid_period_still_active'; end if;
  insert into public.club_memberships(user_id,plan_id,environment) values(auth.uid(),plan.id,plan.environment) returning * into m;
  return m;
end $$;

create function public.claim_club_perk(target_offer uuid)
returns public.club_perk_claims language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.lock_identities(array[auth.uid()]);
  if commerce_private.is_member(auth.uid()) then raise exception 'sandbox_perks_forbidden'; end if;
  return commerce_private.claim_club_perk(target_offer);
end $$;
create function public.redeem_club_perk(target_code text)
returns public.club_perk_claims language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.lock_identities(array[auth.uid()] || array(select c.user_id from public.club_perk_claims c where c.code=upper(trim(target_code))));
  if not public.is_staff() then raise exception 'not_staff' using errcode='42501'; end if;
  if commerce_private.is_member(auth.uid()) or exists(select 1 from public.club_perk_claims c
    join public.club_paid_periods p on p.id=c.period_id join public.club_memberships m on m.id=p.membership_id
    where c.code=upper(trim(target_code)) and (m.environment<>'live' or commerce_private.is_member(c.user_id))) then
    raise exception 'sandbox_perks_forbidden';
  end if;
  return commerce_private.redeem_club_perk(target_code);
end $$;

create function public.claim_venue_perk(target_venue uuid)
returns table(code text,redeemed_at timestamptz) language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.lock_identities(array[auth.uid()]);
  if commerce_private.is_member(auth.uid()) then raise exception 'sandbox_perks_forbidden'; end if;
  return query select * from commerce_private.claim_venue_perk(target_venue);
end $$;
create function public.redeem_venue_perk(target_code text)
returns table(venue_name text,member_name text,redeemed_at timestamptz) language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.lock_identities(array[auth.uid()] || array(select c.user_id from public.venue_claims c where c.code=upper(btrim(coalesce(target_code,'')))));
  if commerce_private.is_member(auth.uid()) or exists(select 1 from public.venue_claims c
    where c.code=upper(btrim(coalesce(target_code,''))) and commerce_private.is_member(c.user_id)) then raise exception 'sandbox_perks_forbidden'; end if;
  return query select * from commerce_private.redeem_venue_perk(target_code);
end $$;

-- All recovery uses the STORED environment. Changing/closing purchases must not
-- prevent settling/refunding an existing sandbox transaction or reuse it live.
create function commerce_private.assert_checkout(checkout uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare c public.payment_checkouts;
begin
  perform commerce_private.lock_identities();
  select * into c from public.payment_checkouts where id=checkout;
  if c.id is null then raise exception 'checkout_not_found'; end if;
  if c.environment<>commerce_private.event_environment(c.event_id)
    or (c.user_id is not null and (c.environment='sandbox')<>commerce_private.is_member(c.user_id))
    or (commerce_private.is_member(auth.uid()) and c.environment<>'sandbox') then raise exception 'sandbox_scope_violation'; end if;
end $$;
create function public.lock_checkout_capture(checkout uuid)
returns public.payment_checkouts language plpgsql security definer set search_path=public,pg_catalog as $$
begin perform commerce_private.assert_checkout(checkout); return commerce_private.lock_checkout_capture(checkout); end $$;
create function public.finish_checkout_capture(checkout uuid,capture_id text)
returns text language plpgsql security definer set search_path=public,pg_catalog as $$
begin perform commerce_private.assert_checkout(checkout); return commerce_private.finish_checkout_capture(checkout,capture_id); end $$;
create function public.release_checkout(checkout uuid,terminal_state text)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin perform commerce_private.assert_checkout(checkout); perform commerce_private.release_checkout(checkout,terminal_state); end $$;
create function public.request_ticket_refund(checkout uuid,reason text)
returns public.payment_refunds language plpgsql security definer set search_path=public,pg_catalog as $$
begin perform commerce_private.assert_checkout(checkout); return commerce_private.request_ticket_refund(checkout,reason); end $$;
create function public.finish_ticket_refund(checkout uuid,refund uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin perform commerce_private.assert_checkout(checkout); perform commerce_private.finish_ticket_refund(checkout,refund); end $$;

-- OLD and NEW are independently checked: changing a row's event/user/period is
-- not a route around isolation, even through service-role or definer functions.
create function commerce_private.guard_booking_row()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
declare r jsonb; c public.payment_checkouts; u public.club_session_uses; env text;
begin
  for r in select value from jsonb_array_elements(case tg_op
    when 'INSERT' then jsonb_build_array(to_jsonb(new))
    when 'DELETE' then jsonb_build_array(to_jsonb(old))
    else jsonb_build_array(to_jsonb(old),to_jsonb(new)) end) loop
    perform commerce_private.assert_scope((r->>'event_id')::uuid,(r->>'user_id')::uuid,tg_table_name in ('event_attendance','event_optins'));
    if commerce_private.is_member((r->>'checked_in_by')::uuid) then raise exception 'sandbox_no_admission'; end if;
    if r->>'payment_checkout_id' is not null then
      select * into c from public.payment_checkouts where id=(r->>'payment_checkout_id')::uuid;
      perform commerce_private.assert_checkout(c.id);
      if c.event_id is distinct from (r->>'event_id')::uuid or
        (c.user_id is distinct from (r->>'user_id')::uuid and not (tg_op='DELETE' and c.user_id is null)) then raise exception 'checkout_seat_mismatch'; end if;
    end if;
    if r->>'club_session_use_id' is not null then
      select * into u from public.club_session_uses where id=(r->>'club_session_use_id')::uuid;
      if u.event_id is distinct from (r->>'event_id')::uuid or
        (u.user_id is distinct from (r->>'user_id')::uuid and not (tg_op='DELETE' and u.user_id is null
          and not exists(select 1 from public.profiles where id=(r->>'user_id')::uuid))) then raise exception 'club_seat_mismatch'; end if;
    end if;
  end loop;
  if tg_op='UPDATE' then
    if new.event_id<>old.event_id or new.user_id<>old.user_id then raise exception 'booking_identity_immutable'; end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger sandbox_booking before insert or update or delete on public.event_rsvps
  for each row execute function commerce_private.guard_booking_row();
create trigger sandbox_booking before insert or update or delete on public.event_waitlist
  for each row execute function commerce_private.guard_booking_row();
create trigger sandbox_booking before insert or update or delete on public.event_attendance
  for each row execute function commerce_private.guard_booking_row();
create trigger sandbox_booking before insert or update or delete on public.event_optins
  for each row execute function commerce_private.guard_booking_row();

create function commerce_private.guard_commerce_row()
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
      (to_jsonb(new)-array['status','paypal_subscription_id','approval_url','cancellation_requested_at','updated_at','user_id'])
      is distinct from (to_jsonb(old)-array['status','paypal_subscription_id','approval_url','cancellation_requested_at','updated_at','user_id']) then raise exception 'commerce_identity_immutable'; end if;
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
do $$ declare t text; begin
  foreach t in array array['payment_checkouts','club_memberships','payment_refunds','club_paid_periods','club_session_uses','club_perk_claims'] loop
    execute format('create trigger sandbox_commerce before insert or update or delete on public.%I for each row execute function commerce_private.guard_commerce_row()',t);
  end loop;
end $$;

create function commerce_private.guard_configuration()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
declare r jsonb; env text;
begin
  if tg_table_name='club_event_rules' and tg_op='INSERT' then
    new.environment:=coalesce(new.environment,(select environment from public.commerce_settings));
  end if;
  if tg_op='UPDATE' and (new.event_id<>old.event_id or new.environment<>old.environment) then raise exception 'commerce_identity_immutable'; end if;
  for r in select value from jsonb_array_elements(case tg_op when 'INSERT' then jsonb_build_array(to_jsonb(new))
    when 'DELETE' then jsonb_build_array(to_jsonb(old)) else jsonb_build_array(to_jsonb(old),to_jsonb(new)) end) loop
    env:=commerce_private.event_environment((r->>'event_id')::uuid);
    if env<>r->>'environment' or (commerce_private.is_member(auth.uid()) and env='live') then raise exception 'sandbox_scope_violation'; end if;
    if tg_table_name='payment_event_terms' and env='sandbox' and
      ((r->>'amount_minor')::int<>500 or r->>'currency'<>'USD' or (r->>'refund_cutoff_hours')::int<>24 or r->>'approved_at' is null) then raise exception 'sandbox_price_required'; end if;
  end loop;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger sandbox_configuration before insert or update or delete on public.payment_event_terms
  for each row execute function commerce_private.guard_configuration();
create trigger sandbox_configuration before insert or update or delete on public.club_event_rules
  for each row execute function commerce_private.guard_configuration();

create function commerce_private.guard_event()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  if commerce_private.is_member(auth.uid()) and commerce_private.event_environment(old.id)<>'sandbox' then raise exception 'sandbox_scope_violation'; end if;
  if tg_op='UPDATE' and commerce_private.event_environment(old.id)='sandbox' and
    (new.id<>old.id or new.title_es not like 'SANDBOX TEST - NO ADMISSION%' or new.title_en not like 'SANDBOX TEST - NO ADMISSION%') then raise exception 'fixture_label_required'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger sandbox_event before update or delete on public.events
  for each row execute function commerce_private.guard_event();
create function commerce_private.guard_venue_claim()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform commerce_private.lock_identities(array[auth.uid()] ||
    case when tg_op='INSERT' then array[]::uuid[] else array[old.user_id,old.redeemed_by] end ||
    case when tg_op='DELETE' then array[]::uuid[] else array[new.user_id,new.redeemed_by] end);
  if tg_op='UPDATE' then
    if commerce_private.fk_anonymization(to_jsonb(old),to_jsonb(new),array['redeemed_by']) then return new; end if;
    if new.user_id is distinct from old.user_id
      or (old.redeemed_by is not null and new.redeemed_by is distinct from old.redeemed_by) then raise exception 'commerce_identity_immutable'; end if;
  end if;
  if commerce_private.is_member(auth.uid())
    or (tg_op<>'INSERT' and (commerce_private.is_member(old.user_id) or commerce_private.is_member(old.redeemed_by)))
    or (tg_op<>'DELETE' and (commerce_private.is_member(new.user_id) or commerce_private.is_member(new.redeemed_by))) then raise exception 'sandbox_perks_forbidden'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
create trigger sandbox_venue_claim before insert or update or delete on public.venue_claims
  for each row execute function commerce_private.guard_venue_claim();

-- Statement triggers are too late for an RPC which first SELECTs a parent FOR
-- UPDATE (capacity/pricing were two such paths). Fence EVERY existing PL/pgSQL
-- explicit row-lock entrypoint, including renamed/free implementations and the
-- notification/chat workers that can meet profile cascades. Do this after all
-- wrappers exist, preserving the exact definitions/ACLs for rollback. No old
-- migration is rewritten. New row-lock functions must follow the same contract;
-- the local catalog audit fails if a future function omits it.
create table commerce_private.row_lock_definitions (
  function_oid oid primary key,
  definition text not null
);
alter table commerce_private.row_lock_definitions enable row level security;
revoke all on commerce_private.row_lock_definitions from public,anon,authenticated,service_role;
do $$ declare entry record; fenced text; begin
  for entry in
    select p.oid,p.prosrc,pg_get_functiondef(p.oid) as definition
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    join pg_language l on l.oid=p.prolang
    where n.nspname in ('public','commerce_private') and l.lanname='plpgsql'
      and p.prosrc ~* '\mfor\s+(no\s+key\s+update|key\s+share|update|share)\M'
      and p.oid<>'commerce_private.lock_identities(uuid[])'::regprocedure
  loop
    insert into commerce_private.row_lock_definitions values(entry.oid,entry.definition);
    fenced:=regexp_replace(entry.prosrc,'\mbegin\M',
      E'begin\n  perform commerce_private.lock_identities(); -- fence before explicit row locks', 'i');
    if fenced=entry.prosrc then raise exception 'row_lock_entrypoint_has_no_begin: %',entry.oid::regprocedure; end if;
    execute replace(entry.definition,entry.prosrc,fenced);
  end loop;
end $$;

revoke all on all functions in schema commerce_private from public,anon,authenticated;
do $$ declare signature text; begin
  foreach signature in array array[
    'claim_event_seat(uuid)','confirm_event_seat(uuid)','begin_event_checkout(uuid)',
    'join_paid_waitlist(uuid)','leave_event_waitlist(uuid)','cancel_event_rsvp(uuid)',
    'check_in_attendee(uuid,uuid,public.attendance_method)','check_in_self(uuid)','undo_check_in(uuid,uuid)',
    'reserve_club_exchange(uuid)','begin_club_membership(text)','claim_club_perk(uuid)',
    'redeem_club_perk(text)','request_ticket_refund(uuid,text)',
    'claim_venue_perk(uuid)','redeem_venue_perk(text)'
  ] loop
    execute 'revoke all on function public.'||signature||' from public,anon,authenticated';
    execute 'grant execute on function public.'||signature||' to authenticated';
  end loop;
  foreach signature in array array['club_current_period(uuid)','assert_booking_window(uuid)','promote_waitlist(uuid)',
    'lock_checkout_capture(uuid)','finish_checkout_capture(uuid,text)','release_checkout(uuid,text)','finish_ticket_refund(uuid,uuid)'] loop
    execute 'revoke all on function public.'||signature||' from public,anon,authenticated';
    execute 'grant execute on function public.'||signature||' to service_role';
  end loop;
end $$;
commit;
