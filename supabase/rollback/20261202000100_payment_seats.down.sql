-- ---------------------------------------------------------------------------
-- ROLLBACK for 20261202000100_payment_seats.sql
--
-- Restores the shipped seat, waitlist, cancellation and check-in entrypoints,
-- removes the payment wrappers, and puts the waitlist sweeper back to its
-- pre-payment definition (no payment_checkout_id filter).
--
-- The wrappers are dropped before the renamed originals are restored, so the
-- original name is free and no old client can call a paid path afterwards.
-- ---------------------------------------------------------------------------

drop function if exists public.claim_event_seat(uuid);
drop function if exists public.confirm_event_seat(uuid);
drop function if exists public.promote_waitlist(uuid);
drop function if exists public.begin_event_checkout(uuid);
drop function if exists public.join_paid_waitlist(uuid);
drop function if exists public.lock_checkout_capture(uuid);
drop function if exists public.finish_checkout_capture(uuid, text);
drop function if exists public.release_checkout(uuid, text);
drop function if exists public.cancel_event_rsvp(uuid);
drop function if exists public.check_in_attendee(uuid, uuid, public.attendance_method);
drop function if exists public.check_in_self(uuid);
drop function if exists public.assert_booking_window(uuid);
drop function if exists public.club_current_period(uuid);

alter function public.free_claim_event_seat(uuid) rename to claim_event_seat;
alter function public.free_confirm_event_seat(uuid) rename to confirm_event_seat;
alter function public.free_promote_waitlist(uuid) rename to promote_waitlist;
alter function public.free_cancel_event_rsvp(uuid) rename to cancel_event_rsvp;
alter function public.free_check_in_attendee(uuid, uuid, public.attendance_method) rename to check_in_attendee;
alter function public.free_check_in_self(uuid) rename to check_in_self;

-- Renaming preserves ACLs, and the payment migration had revoked these on the
-- renamed copies. Restore the grants that shipped with each original.
grant execute on function public.claim_event_seat(uuid) to authenticated;
grant execute on function public.confirm_event_seat(uuid) to authenticated;
grant execute on function public.cancel_event_rsvp(uuid) to authenticated;
grant execute on function public.check_in_attendee(uuid, uuid, public.attendance_method) to authenticated;
grant execute on function public.check_in_self(uuid) to authenticated;

create or replace function public.expire_waitlist_holds()
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  target record;
  stale record;
  expired_total integer := 0;
begin
  delete from public.event_rsvps r
   using public.events e
   where e.id = r.event_id
     and r.hold_expires_at is not null
     and (e.cancelled_at is not null or e.ends_at <= now());

  for target in
    select distinct r.event_id
      from public.event_rsvps r
      join public.events e on e.id = r.event_id
     where r.hold_expires_at is not null
       and r.hold_expires_at <= now()
  loop
    perform 1 from public.events e where e.id = target.event_id for update;

    for stale in
      delete from public.event_rsvps r
       where r.event_id = target.event_id
         and r.hold_expires_at is not null
         and r.hold_expires_at <= now()
      returning r.user_id
    loop
      expired_total := expired_total + 1;
      perform public.enqueue_notification('waitlist_expired', target.event_id, stale.user_id);
    end loop;

    loop
      exit when public.promote_waitlist(target.event_id) is null;
    end loop;
  end loop;

  return expired_total;
end;
$$;
