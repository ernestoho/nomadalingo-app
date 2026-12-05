begin;
create table public.commerce_settings (
  singleton boolean primary key default true check(singleton),
  environment text not null default 'sandbox' check(environment in ('sandbox','live')),
  purchases_enabled boolean not null default false
);
insert into public.commerce_settings default values;
alter table public.commerce_settings enable row level security;
revoke all on public.commerce_settings from anon,authenticated;
grant all on public.commerce_settings to service_role;

create function public.guard_commerce_environment()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  if not exists(select 1 from public.commerce_settings where environment=new.environment and purchases_enabled) then
    raise exception 'commerce_disabled_or_wrong_environment';
  end if;
  return new;
end $$;
create trigger checkout_environment before insert on public.payment_checkouts for each row execute function public.guard_commerce_environment();
create trigger membership_environment before insert on public.club_memberships for each row execute function public.guard_commerce_environment();

create or replace function public.club_current_period(member uuid)
returns uuid language sql stable security definer set search_path=public,pg_catalog as $$
  select p.id from public.club_paid_periods p join public.club_memberships m on m.id=p.membership_id
  join public.commerce_settings s on s.environment=m.environment
  where m.user_id=member and p.reversed_at is null and p.starts_at<=now() and p.ends_at>now()
  order by p.ends_at desc limit 1
$$;

create function public.finish_ticket_refund(checkout uuid,refund uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare c public.payment_checkouts; total integer;
begin
  select * into c from public.payment_checkouts where id=checkout;
  perform 1 from public.events where id=c.event_id for update;
  select * into c from public.payment_checkouts where id=checkout for update;
  if not exists(select 1 from public.payment_refunds where id=refund and checkout_id=c.id and state='completed') then raise exception 'refund_not_completed'; end if;
  select coalesce(sum(amount_minor),0) into total from public.payment_refunds where checkout_id=c.id and state='completed';
  if total>c.amount_minor then raise exception 'refund_exceeds_capture'; end if;
  update public.payment_checkouts set refunded_minor=total,state=case when total=amount_minor then 'refunded' else 'review_required' end,updated_at=now() where id=c.id;
  delete from public.event_rsvps where payment_checkout_id=c.id;
  perform public.promote_waitlist(c.event_id);
end $$;
revoke all on function public.finish_ticket_refund(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finish_ticket_refund(uuid,uuid) to service_role;

-- Existing cancellation RPC still notifies the audience. Add financial recovery
-- in the same transaction, not in the browser after a successful UI response.
create function public.cancel_event_payments()
returns trigger language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  if old.cancelled_at is null and new.cancelled_at is not null then
    insert into public.payment_refunds(checkout_id,reason,amount_minor)
      select id,'organizer_cancelled',amount_minor-refunded_minor from public.payment_checkouts
      where event_id=new.id and state='confirmed' on conflict do nothing;
    update public.payment_checkouts set state='refund_pending',updated_at=now() where event_id=new.id and state='confirmed';
    update public.club_session_uses set released_at=now() where event_id=new.id and released_at is null;
    -- Pending captures retain their record: eventual success must be refunded.
  end if;
  return new;
end $$;
create trigger events_cancel_payments after update of cancelled_at on public.events for each row execute function public.cancel_event_payments();

-- Row presence is not payment confirmation. Existing roster consumers get a
-- status they cannot mistake for an admitted paid attendee.
alter function public.event_roster(uuid) rename to legacy_event_roster;
revoke all on function public.legacy_event_roster(uuid) from public,anon,authenticated;
create function public.event_roster(target_event_id uuid)
returns table(user_id uuid,display_name text,status text,queue_position integer,checked_in_at timestamptz,
  check_in_method public.attendance_method,spoken_languages text[],learning_languages text[],
  learning_level public.language_level,comfort_level public.practice_comfort)
language sql stable security definer set search_path=public,pg_catalog as $$
  select old.user_id,old.display_name,
    case when c.id is not null then c.state when r.payment_invitation then 'payment_required'
      else old.status end,old.queue_position,old.checked_in_at,old.check_in_method,
    old.spoken_languages,old.learning_languages,old.learning_level,old.comfort_level
  from public.legacy_event_roster(target_event_id) old
  left join public.event_rsvps r on r.event_id=target_event_id and r.user_id=old.user_id
  left join public.payment_checkouts c on c.id=r.payment_checkout_id
$$;
revoke all on function public.event_roster(uuid) from public,anon;
grant execute on function public.event_roster(uuid) to authenticated;

-- Owner administration only; hosts can see/check in but cannot set prices or
-- approve their own partner promises. Every change is audited.
create function public.staff_commerce_save(kind text,record_id uuid,details jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
declare result uuid;
begin
  if not public.is_owner() then raise exception 'not_owner' using errcode='42501'; end if;
  if kind='event' then
    perform 1 from public.events where id=record_id for update;
    if exists(select 1 from public.payment_checkouts where event_id=record_id) then raise exception 'price_locked_after_checkout'; end if;
    insert into public.payment_event_terms(event_id,amount_minor,currency,cancellation_es,cancellation_en,refund_cutoff_hours,approved_at,approved_by,environment)
      values(record_id,(details->>'amount_minor')::integer,'USD',details->>'cancellation_es',details->>'cancellation_en',
        (details->>'refund_cutoff_hours')::integer,case when (details->>'approved')::boolean then now() end,auth.uid(),
        (select environment from public.commerce_settings))
      on conflict(event_id) do update set amount_minor=excluded.amount_minor,cancellation_es=excluded.cancellation_es,
        cancellation_en=excluded.cancellation_en,refund_cutoff_hours=excluded.refund_cutoff_hours,approved_at=excluded.approved_at,approved_by=auth.uid();
    result:=record_id;
  elsif kind='event_rules' then
    insert into public.club_event_rules(event_id,included,public_booking_opens_at,approved_at,approved_by)
      values(record_id,(details->>'included')::boolean,(details->>'public_booking_opens_at')::timestamptz,
        case when (details->>'approved')::boolean then now() end,auth.uid())
      on conflict(event_id) do update set included=excluded.included,public_booking_opens_at=excluded.public_booking_opens_at,
        approved_at=excluded.approved_at,approved_by=auth.uid();
    result:=record_id;
  elsif kind='offer' then
    -- Published offer versions are immutable; create a new version for changes.
    if exists(select 1 from public.club_perk_claims where offer_id=record_id) then raise exception 'offer_has_claims_create_new_version'; end if;
    insert into public.club_partner_offers(id,venue_id,approving_contact,written_approval,benefit_es,benefit_en,
      requirements_es,requirements_en,location,valid_from,valid_until,published,approved_by)
    values(coalesce(record_id,gen_random_uuid()),(details->>'venue_id')::uuid,details->>'approving_contact',details->>'written_approval',
      details->>'benefit_es',details->>'benefit_en',details->>'requirements_es',details->>'requirements_en',details->>'location',
      (details->>'valid_from')::timestamptz,(details->>'valid_until')::timestamptz,(details->>'published')::boolean,auth.uid())
    on conflict(id) do update set approving_contact=excluded.approving_contact,written_approval=excluded.written_approval,
      benefit_es=excluded.benefit_es,benefit_en=excluded.benefit_en,requirements_es=excluded.requirements_es,
      requirements_en=excluded.requirements_en,location=excluded.location,valid_from=excluded.valid_from,valid_until=excluded.valid_until,
      published=excluded.published,approved_by=auth.uid() returning id into result;
  else raise exception 'unknown_commerce_record'; end if;
  perform public.log_audit('commerce.'||kind,'event',result,jsonb_build_object('record_id',result));
  return result;
end $$;
revoke all on function public.staff_commerce_save(text,uuid,jsonb) from public,anon;
grant execute on function public.staff_commerce_save(text,uuid,jsonb) to authenticated;
grant select on public.club_partner_offers,public.payment_refunds to authenticated;
create policy partner_staff_read on public.club_partner_offers for select to authenticated using ((select public.is_staff()));
create policy refunds_owner_read on public.payment_refunds for select to authenticated using ((select public.is_owner()));

-- Staff must know which environment they are pricing in and whether purchases
-- are actually open before they touch money. The settings row itself stays
-- service-role only; this returns the three facts a screen needs and nothing
-- that could be used to write.
create function public.staff_commerce_status()
returns jsonb language plpgsql stable security definer set search_path=public,pg_catalog as $$
declare s public.commerce_settings;
begin
  if not public.is_staff() then raise exception 'not_staff' using errcode='42501'; end if;
  select * into s from public.commerce_settings;
  return jsonb_build_object(
    'environment', s.environment,
    'purchases_enabled', s.purchases_enabled,
    'plan_approved', exists(
      select 1 from public.club_plans
       where environment=s.environment and approved_at is not null));
end $$;
revoke all on function public.staff_commerce_status() from public,anon;
grant execute on function public.staff_commerce_status() to authenticated;
commit;
