-- Never remove isolation around financial records. Settle/export and perform a
-- separately reviewed teardown first. The local rollback harness removes only
-- its disposable fixtures before reaching this file.
begin;
do $$ begin
  if exists(select 1 from public.payment_checkouts where environment='sandbox')
    or exists(select 1 from public.club_memberships where environment='sandbox')
    or exists(select 1 from public.payment_event_terms where environment='sandbox')
    or exists(select 1 from public.club_event_rules where environment='sandbox') then
    raise exception 'sandbox_history_prevents_isolation_rollback';
  end if;
end $$;
-- Restore the original bodies before moving private implementations back to
-- public. CREATE OR REPLACE keeps their existing ACLs and function identities.
do $$ declare entry record; begin
  for entry in select definition from commerce_private.row_lock_definitions order by function_oid loop
    execute entry.definition;
  end loop;
end $$;
do $$ declare t text; begin
  foreach t in array array['profiles','events','venue_claims','event_rsvps','event_waitlist',
    'event_attendance','event_optins','payment_checkouts','club_memberships','payment_refunds',
    'club_paid_periods','club_session_uses','club_perk_claims','payment_event_terms','club_event_rules'] loop
    execute format('drop trigger sandbox_identity_fence on public.%I',t);
  end loop;
end $$;
drop trigger sandbox_booking on public.event_rsvps;
drop trigger sandbox_booking on public.event_waitlist;
drop trigger sandbox_booking on public.event_attendance;
drop trigger sandbox_booking on public.event_optins;
drop trigger sandbox_commerce on public.payment_checkouts;
drop trigger sandbox_commerce on public.club_memberships;
drop trigger sandbox_commerce on public.payment_refunds;
drop trigger sandbox_commerce on public.club_paid_periods;
drop trigger sandbox_commerce on public.club_session_uses;
drop trigger sandbox_commerce on public.club_perk_claims;
drop trigger sandbox_configuration on public.payment_event_terms;
drop trigger sandbox_configuration on public.club_event_rules;
drop trigger sandbox_event on public.events;
drop trigger sandbox_venue_claim on public.venue_claims;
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
    execute 'drop function public.'||signature;
    execute 'alter function commerce_private.'||signature||' set schema public';
  end loop;
  foreach signature in array array[
    'claim_event_seat(uuid)','confirm_event_seat(uuid)','begin_event_checkout(uuid)',
    'join_paid_waitlist(uuid)','leave_event_waitlist(uuid)','cancel_event_rsvp(uuid)',
    'check_in_attendee(uuid,uuid,public.attendance_method)','check_in_self(uuid)','undo_check_in(uuid,uuid)',
    'reserve_club_exchange(uuid)','begin_club_membership(text)','claim_club_perk(uuid)',
    'redeem_club_perk(text)','request_ticket_refund(uuid,text)',
    'claim_venue_perk(uuid)','redeem_venue_perk(text)'
  ] loop
    execute 'grant execute on function public.'||signature||' to authenticated';
  end loop;
end $$;
alter table public.club_event_rules drop column environment;
-- All old implementations were moved back above. Only isolation objects remain.
drop schema commerce_private cascade;
commit;
