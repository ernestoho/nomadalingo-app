begin;

create function public.club_current_period(member uuid)
returns uuid language sql stable security definer set search_path=public,pg_catalog as $$
  select p.id from public.club_paid_periods p join public.club_memberships m on m.id=p.membership_id
  where m.user_id=member and p.reversed_at is null and p.starts_at <= now() and p.ends_at > now()
  order by p.ends_at desc limit 1
$$;
revoke all on function public.club_current_period(uuid) from public,anon,authenticated;

create function public.assert_booking_window(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare opens timestamptz;
begin
  select public_booking_opens_at into opens from public.club_event_rules
    where event_id=target_event_id and approved_at is not null;
  if opens > now() and (now() < opens - interval '48 hours' or public.club_current_period(auth.uid()) is null) then
    raise exception 'booking_not_open' using errcode='42501';
  end if;
end $$;
revoke all on function public.assert_booking_window(uuid) from public,anon,authenticated;

-- Keep free-event behavior and its tests. Revoke the renamed entrypoints so an
-- old client cannot call around the new gate via PostgREST.
alter function public.claim_event_seat(uuid) rename to free_claim_event_seat;
alter function public.confirm_event_seat(uuid) rename to free_confirm_event_seat;
alter function public.promote_waitlist(uuid) rename to free_promote_waitlist;
alter function public.cancel_event_rsvp(uuid) rename to free_cancel_event_rsvp;
alter function public.check_in_attendee(uuid,uuid,public.attendance_method) rename to free_check_in_attendee;
alter function public.check_in_self(uuid) rename to free_check_in_self;
revoke all on function public.free_claim_event_seat(uuid), public.free_confirm_event_seat(uuid),
  public.free_promote_waitlist(uuid), public.free_cancel_event_rsvp(uuid),
  public.free_check_in_attendee(uuid,uuid,public.attendance_method),public.free_check_in_self(uuid)
  from public,anon,authenticated;

create function public.claim_event_seat(target_event_id uuid)
returns text language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform public.assert_can_rsvp();
  perform 1 from public.events where id=target_event_id for update;
  perform public.assert_booking_window(target_event_id);
  if exists(select 1 from public.payment_event_terms where event_id=target_event_id) then
    raise exception 'payment_required' using errcode='42501';
  end if;
  return public.free_claim_event_seat(target_event_id);
end $$;
create function public.confirm_event_seat(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  if exists(select 1 from public.payment_event_terms where event_id=target_event_id) then
    raise exception 'payment_required' using errcode='42501';
  end if;
  perform public.assert_booking_window(target_event_id);
  perform public.free_confirm_event_seat(target_event_id);
end $$;

create function public.promote_waitlist(target_event_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
declare e public.events; member uuid;
begin
  select * into e from public.events where id=target_event_id for update;
  if not exists(select 1 from public.payment_event_terms where event_id=target_event_id) then
    return public.free_promote_waitlist(target_event_id);
  end if;
  if e.id is null or e.cancelled_at is not null or e.starts_at <= now() then return null; end if;
  if (select count(*) from public.event_rsvps where event_id=e.id) >= e.capacity then return null; end if;
  select user_id into member from public.event_waitlist where event_id=e.id order by id limit 1;
  if member is null then return null; end if;
  delete from public.event_waitlist where event_id=e.id and user_id=member;
  insert into public.event_rsvps(event_id,user_id,hold_expires_at,payment_invitation)
    values(e.id,member,least(now()+interval '12 hours',e.starts_at),true);
  -- Paid offers never turn into free confirmed seats near the event start.
  return member;
end $$;

create function public.begin_event_checkout(target_event_id uuid)
returns public.payment_checkouts language plpgsql security definer set search_path=public,pg_catalog as $$
declare e public.events; terms public.payment_event_terms; c public.payment_checkouts; seat public.event_rsvps;
begin
  perform public.assert_can_rsvp();
  select * into e from public.events where id=target_event_id for update;
  if e.id is null or not e.published or e.cancelled_at is not null or e.starts_at <= now() then
    raise exception 'event_unavailable';
  end if;
  perform public.assert_booking_window(e.id);
  select * into terms from public.payment_event_terms where event_id=e.id and approved_at is not null;
  if terms.event_id is null then raise exception 'paid_checkout_unavailable'; end if;
  select * into c from public.payment_checkouts where event_id=e.id and user_id=auth.uid()
    and state not in ('cancelled','expired','refunded');
  if c.id is not null then return c; end if;
  select * into seat from public.event_rsvps where event_id=e.id and user_id=auth.uid();
  if seat.user_id is not null and not seat.payment_invitation then raise exception 'already_reserved'; end if;
  if seat.user_id is null and (select count(*) from public.event_rsvps where event_id=e.id) >= e.capacity then
    raise exception 'event_full';
  end if;
  insert into public.payment_checkouts(user_id,event_id,environment,amount_minor,currency,terms_es,terms_en,refund_cutoff_hours,hold_expires_at)
    values(auth.uid(),e.id,terms.environment,terms.amount_minor,terms.currency,terms.cancellation_es,terms.cancellation_en,
      terms.refund_cutoff_hours,least(now()+interval '15 minutes',e.starts_at)) returning * into c;
  insert into public.event_rsvps(event_id,user_id,hold_expires_at,payment_checkout_id,payment_invitation)
    values(e.id,auth.uid(),c.hold_expires_at,c.id,false)
    on conflict(event_id,user_id) do update set payment_checkout_id=c.id,payment_invitation=false,hold_expires_at=c.hold_expires_at;
  delete from public.event_waitlist where event_id=e.id and user_id=auth.uid();
  return c;
end $$;

create function public.join_paid_waitlist(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare e public.events;
begin
  perform public.assert_can_rsvp();
  select * into e from public.events where id=target_event_id for update;
  perform public.assert_booking_window(target_event_id);
  if e.id is null or not e.published or e.cancelled_at is not null or e.starts_at <= now() then raise exception 'event_unavailable'; end if;
  if exists(select 1 from public.event_rsvps where event_id=e.id and user_id=auth.uid()) then raise exception 'already_reserved'; end if;
  if (select count(*) from public.event_rsvps where event_id=e.id) < e.capacity then raise exception 'seat_available'; end if;
  insert into public.event_waitlist(event_id,user_id) values(e.id,auth.uid()) on conflict do nothing;
end $$;

-- The event lock is held only for DB transitions, never for the PayPal HTTP
-- request. Once capture starts, ordinary expiry cannot release the seat.
create function public.lock_checkout_capture(checkout uuid)
returns public.payment_checkouts language plpgsql security definer set search_path=public,pg_catalog as $$
declare c public.payment_checkouts; e public.events;
begin
  select * into c from public.payment_checkouts where id=checkout;
  select * into e from public.events where id=c.event_id for update;
  select * into c from public.payment_checkouts where id=checkout for update;
  if c.state in ('capturing','payment_pending','confirmed','refund_pending','refunded','review_required') then return c; end if;
  if c.state <> 'approval_pending' or c.hold_expires_at <= now() or e.cancelled_at is not null or e.starts_at <= now()
    or not exists(select 1 from public.event_rsvps where payment_checkout_id=c.id) then
    raise exception 'checkout_not_capturable';
  end if;
  update public.payment_checkouts set state='capturing',capture_started_at=now(),updated_at=now() where id=c.id returning * into c;
  return c;
end $$;

create function public.finish_checkout_capture(checkout uuid, capture_id text)
returns text language plpgsql security definer set search_path=public,pg_catalog as $$
declare c public.payment_checkouts; e public.events;
begin
  select * into c from public.payment_checkouts where id=checkout;
  select * into e from public.events where id=c.event_id for update;
  select * into c from public.payment_checkouts where id=checkout for update;
  if c.paypal_capture_id is not null and c.paypal_capture_id <> capture_id then raise exception 'capture_mismatch'; end if;
  if c.state in ('confirmed','refund_pending','refunded') then return c.state; end if;
  if c.user_id is null or e.cancelled_at is not null or e.starts_at <= now()
     or not exists(select 1 from public.event_rsvps where payment_checkout_id=c.id) then
    update public.payment_checkouts set paypal_capture_id=capture_id,state='refund_pending',updated_at=now() where id=c.id;
    insert into public.payment_refunds(checkout_id,reason,amount_minor)
      values(c.id,'unfulfillable_capture',c.amount_minor) on conflict do nothing;
    return 'refund_pending';
  end if;
  update public.payment_checkouts set paypal_capture_id=capture_id,state='confirmed',confirmed_at=now(),updated_at=now() where id=c.id;
  update public.event_rsvps set hold_expires_at=null where payment_checkout_id=c.id;
  perform public.enqueue_notification('rsvp_confirmed',c.event_id,c.user_id);
  return 'confirmed';
end $$;

create function public.release_checkout(checkout uuid, terminal_state text)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare c public.payment_checkouts;
begin
  if terminal_state not in ('cancelled','expired') then raise exception 'invalid_terminal_state'; end if;
  select * into c from public.payment_checkouts where id=checkout;
  perform 1 from public.events where id=c.event_id for update;
  select * into c from public.payment_checkouts where id=checkout for update;
  if c.state not in ('creating','approval_pending') then raise exception 'reconciliation_required'; end if;
  update public.payment_checkouts set state=terminal_state,updated_at=now() where id=c.id;
  delete from public.event_rsvps where payment_checkout_id=c.id;
  perform public.promote_waitlist(c.event_id);
end $$;

-- Waitlist sweeper must never delete an in-flight payment reservation.
create or replace function public.expire_waitlist_holds()
returns integer language plpgsql security definer set search_path=public,pg_catalog as $$
declare target record; stale record; total integer:=0;
begin
  delete from public.event_rsvps r using public.events e
    where e.id=r.event_id and r.hold_expires_at is not null and r.payment_checkout_id is null
      and (e.cancelled_at is not null or e.ends_at <= now());
  for target in select distinct event_id from public.event_rsvps
    where hold_expires_at <= now() and payment_checkout_id is null loop
    perform 1 from public.events where id=target.event_id for update;
    for stale in delete from public.event_rsvps where event_id=target.event_id
      and hold_expires_at <= now() and payment_checkout_id is null returning user_id loop
      total:=total+1;
      perform public.enqueue_notification('waitlist_expired',target.event_id,stale.user_id);
    end loop;
    loop exit when public.promote_waitlist(target.event_id) is null; end loop;
  end loop;
  return total;
end $$;

create function public.cancel_event_rsvp(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare seat public.event_rsvps; e public.events;
begin
  select * into e from public.events where id=target_event_id for update;
  select * into seat from public.event_rsvps where event_id=e.id and user_id=auth.uid();
  if seat.payment_checkout_id is not null then raise exception 'use_payment_cancellation'; end if;
  if seat.club_session_use_id is not null and e.starts_at >= now()+interval '24 hours' then
    update public.club_session_uses set released_at=now() where id=seat.club_session_use_id;
  end if;
  perform public.free_cancel_event_rsvp(target_event_id);
end $$;

create function public.check_in_attendee(target_event_id uuid,target_user_id uuid,target_method public.attendance_method default 'host')
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  perform 1 from public.events where id=target_event_id for update;
  if exists(select 1 from public.payment_event_terms where event_id=target_event_id) and not exists(
    select 1 from public.event_rsvps r left join public.payment_checkouts c on c.id=r.payment_checkout_id
    where r.event_id=target_event_id and r.user_id=target_user_id and r.hold_expires_at is null
      and not r.payment_invitation and (c.state='confirmed' or r.club_session_use_id is not null
        or r.payment_checkout_id is null)) then raise exception 'confirmed_ticket_required'; end if;
  perform public.free_check_in_attendee(target_event_id,target_user_id,target_method);
end $$;
create function public.check_in_self(target_event_id uuid)
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
begin
  if exists(select 1 from public.payment_event_terms where event_id=target_event_id) then
    raise exception 'staff_ticket_check_in_required';
  end if;
  perform public.free_check_in_self(target_event_id);
end $$;

revoke all on function public.lock_checkout_capture(uuid),public.finish_checkout_capture(uuid,text),public.release_checkout(uuid,text)
  from public,anon,authenticated;
grant execute on function public.lock_checkout_capture(uuid),public.finish_checkout_capture(uuid,text),public.release_checkout(uuid,text) to service_role;
revoke all on function public.begin_event_checkout(uuid),public.join_paid_waitlist(uuid),public.claim_event_seat(uuid),
  public.confirm_event_seat(uuid),public.cancel_event_rsvp(uuid),public.check_in_attendee(uuid,uuid,public.attendance_method),public.check_in_self(uuid)
  from public,anon;
grant execute on function public.begin_event_checkout(uuid),public.join_paid_waitlist(uuid),public.claim_event_seat(uuid),
  public.confirm_event_seat(uuid),public.cancel_event_rsvp(uuid),public.check_in_attendee(uuid,uuid,public.attendance_method),public.check_in_self(uuid) to authenticated;
revoke all on function public.promote_waitlist(uuid) from public,anon,authenticated;
commit;
