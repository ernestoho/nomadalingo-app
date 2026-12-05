-- LOCAL ONLY. No provider calls; prove negative boundaries even under table
-- owner/service-role writes, then roll everything back for the normal races.
begin;
create function pg_temp.refused(statement text, expected text)
returns void language plpgsql as $$
declare message text;
begin
  begin execute statement; exception when others then message:=sqlerrm; end;
  if message is distinct from expected then raise exception 'FAIL: expected %, got % for %',expected,coalesce(message,'SUCCESS'),statement; end if;
end $$;
select set_config('request.jwt.claims','{"role":"service_role"}',false);
insert into auth.users(id,email) values
 ('95555555-5555-5555-5555-555555555555','isolation-a@local'),
 ('96666666-6666-6666-6666-666666666666','isolation-b@local'),
 ('98888888-8888-8888-8888-888888888888','ordinary@local');
insert into public.events(id,title_es,title_en,starts_at,ends_at,capacity,published,format) values
 ('cccccccc-0000-0000-0000-000000000020','Real exchange','Real exchange',now()+interval '3 days',now()+interval '3 days 2 hours',1,true,'language_exchange'),
 ('cccccccc-0000-0000-0000-000000000021','SANDBOX TEST - NO ADMISSION','SANDBOX TEST - NO ADMISSION',now()+interval '3 days',now()+interval '3 days 2 hours',2,true,'language_exchange');
insert into commerce_private.fixture_members(user_id) values
 ('95555555-5555-5555-5555-555555555555'),('96666666-6666-6666-6666-666666666666');
insert into commerce_private.fixture_events(event_id) values ('cccccccc-0000-0000-0000-000000000021');
select pg_temp.refused($s$delete from commerce_private.fixture_events$s$,'fixture_registry_immutable');
select pg_temp.refused($s$update commerce_private.fixture_members set user_id='98888888-8888-8888-8888-888888888888'$s$,'fixture_registry_immutable');
select pg_temp.refused($s$insert into commerce_private.fixture_events(event_id) values ('cccccccc-0000-0000-0000-000000000020')$s$,'fixture_label_required');
update public.commerce_settings set environment='sandbox',purchases_enabled=true;

-- A sandbox selection must not close free bookings for ordinary users.
select set_config('request.jwt.claims','{"sub":"98888888-8888-8888-8888-888888888888","role":"authenticated"}',false);
select public.join_event('cccccccc-0000-0000-0000-000000000020');
select public.cancel_event_rsvp('cccccccc-0000-0000-0000-000000000020');
select public.claim_event_seat('cccccccc-0000-0000-0000-000000000020');
select set_config('request.jwt.claims','{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}',false);
select public.claim_event_seat('cccccccc-0000-0000-0000-000000000020');
select public.leave_event_waitlist('cccccccc-0000-0000-0000-000000000020');
select pg_temp.refused($s$select public.begin_club_membership('club-pass')$s$,'plan_not_available');

-- Real-event draft terms remain inert; sandbox terms/rules cannot be attached
-- to real events, even by a table owner, and the fixture price is exact.
select set_config('request.jwt.claims','{"role":"service_role"}',false);
insert into public.payment_event_terms(event_id,environment,amount_minor,currency,cancellation_es,cancellation_en)
values ('cccccccc-0000-0000-0000-000000000020','live',123,'USD','draft','draft');
select set_config('request.jwt.claims','{"sub":"98888888-8888-8888-8888-888888888888","role":"authenticated"}',false);
select public.claim_event_seat('cccccccc-0000-0000-0000-000000000020');
select public.check_in_self('cccccccc-0000-0000-0000-000000000020');
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
select public.undo_check_in('cccccccc-0000-0000-0000-000000000020','98888888-8888-8888-8888-888888888888');
select pg_temp.refused($s$select public.staff_commerce_save('event','cccccccc-0000-0000-0000-000000000020',
 '{"amount_minor":500,"cancellation_es":"test","cancellation_en":"test","refund_cutoff_hours":24,"approved":true}')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$insert into public.club_event_rules(event_id,included,approved_at) values
 ('cccccccc-0000-0000-0000-000000000020',true,now())$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.staff_commerce_save('event','cccccccc-0000-0000-0000-000000000021',
 '{"amount_minor":1000,"cancellation_es":"test","cancellation_en":"test","refund_cutoff_hours":24,"approved":true}')$s$,'sandbox_price_required');
select pg_temp.refused($s$select public.staff_commerce_save('event','cccccccc-0000-0000-0000-000000000021',
 '{"amount_minor":500,"cancellation_es":"test","cancellation_en":"test","refund_cutoff_hours":0,"approved":true}')$s$,'sandbox_price_required');
select pg_temp.refused($s$select public.staff_commerce_save('event','cccccccc-0000-0000-0000-000000000021',
 '{"amount_minor":500,"cancellation_es":"test","cancellation_en":"test","refund_cutoff_hours":24,"approved":false}')$s$,'sandbox_price_required');
select public.staff_commerce_save('event','cccccccc-0000-0000-0000-000000000021',
 '{"amount_minor":500,"cancellation_es":"Prueba sin admisión","cancellation_en":"Test no admission","refund_cutoff_hours":24,"approved":true}');

-- Snapshot the real inventory; none of the attempts below may change it.
create temp table real_before as select to_jsonb(e) as event,
 (select jsonb_agg(to_jsonb(r) order by user_id) from public.event_rsvps r where event_id=e.id) as seats,
 (select jsonb_agg(to_jsonb(w) order by user_id) from public.event_waitlist w where event_id=e.id) as queue,
 (select jsonb_agg(to_jsonb(a) order by user_id) from public.event_attendance a where event_id=e.id) as attendance
 from public.events e where id='cccccccc-0000-0000-0000-000000000020';
select set_config('request.jwt.claims','{"sub":"95555555-5555-5555-5555-555555555555","role":"authenticated"}',false);
select pg_temp.refused($s$select public.join_event('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.confirm_event_seat('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.cancel_event_rsvp('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.leave_event_waitlist('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.join_paid_waitlist('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.begin_event_checkout('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.reserve_club_exchange('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.check_in_self('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_no_admission');
-- A test identity with a staff role still cannot act on an ordinary target.
insert into public.staff_roles(user_id,role) values ('95555555-5555-5555-5555-555555555555','owner');
select pg_temp.refused($s$select public.check_in_attendee('cccccccc-0000-0000-0000-000000000020','98888888-8888-8888-8888-888888888888','walk_in')$s$,'sandbox_no_admission');
select pg_temp.refused($s$select public.undo_check_in('cccccccc-0000-0000-0000-000000000020','98888888-8888-8888-8888-888888888888')$s$,'sandbox_no_admission');
select pg_temp.refused($s$select public.cancel_event('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$delete from public.event_rsvps where event_id='cccccccc-0000-0000-0000-000000000020'$s$,'sandbox_scope_violation');

-- Backstops inspect both row images, not just the new user or event.
select set_config('request.jwt.claims','{"role":"service_role"}',false);
select pg_temp.refused($s$update public.event_rsvps set event_id='cccccccc-0000-0000-0000-000000000021'
 where event_id='cccccccc-0000-0000-0000-000000000020'$s$,'sandbox_scope_violation');
select pg_temp.refused($s$update public.event_rsvps set event_id='cccccccc-0000-0000-0000-000000000021',user_id='95555555-5555-5555-5555-555555555555'
 where event_id='cccccccc-0000-0000-0000-000000000020'$s$,'booking_identity_immutable');
select pg_temp.refused($s$insert into public.event_waitlist(event_id,user_id) values
 ('cccccccc-0000-0000-0000-000000000020','95555555-5555-5555-5555-555555555555')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$insert into public.event_attendance(event_id,user_id) values
 ('cccccccc-0000-0000-0000-000000000021','95555555-5555-5555-5555-555555555555')$s$,'sandbox_no_admission');
select pg_temp.refused($s$insert into public.event_attendance(event_id,user_id,checked_in_by) values
 ('cccccccc-0000-0000-0000-000000000020','98888888-8888-8888-8888-888888888888','95555555-5555-5555-5555-555555555555')$s$,'sandbox_no_admission');
select pg_temp.refused($s$select public.check_in_attendee('cccccccc-0000-0000-0000-000000000020','95555555-5555-5555-5555-555555555555')$s$,'sandbox_no_admission');
select pg_temp.refused($s$insert into commerce_private.fixture_members(user_id) values ('98888888-8888-8888-8888-888888888888')$s$,'fixture_has_history');

insert into public.club_plans(id,environment,paypal_plan_id,approved_at) values ('isolation-pass','sandbox','P-ISOLATION',now());
select pg_temp.refused($s$insert into public.club_memberships(user_id,plan_id,environment) values
 ('98888888-8888-8888-8888-888888888888','isolation-pass','sandbox')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$insert into public.payment_checkouts(user_id,event_id,environment,amount_minor,currency,terms_es,terms_en,refund_cutoff_hours) values
 ('98888888-8888-8888-8888-888888888888','cccccccc-0000-0000-0000-000000000021','sandbox',500,'USD','test','test',24)$s$,'sandbox_scope_violation');
select set_config('request.jwt.claims','{"sub":"98888888-8888-8888-8888-888888888888","role":"authenticated"}',false);
select pg_temp.refused($s$select public.begin_club_membership('isolation-pass')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.begin_event_checkout('cccccccc-0000-0000-0000-000000000021')$s$,'sandbox_scope_violation');
select set_config('request.jwt.claims','{"sub":"95555555-5555-5555-5555-555555555555","role":"authenticated"}',false);
create temp table sandbox_member as select * from public.begin_club_membership('isolation-pass');
create temp table sandbox_checkout as select * from public.begin_event_checkout('cccccccc-0000-0000-0000-000000000021');
select set_config('request.jwt.claims','{"role":"service_role"}',false);
insert into public.club_paid_periods(membership_id,paypal_transaction_id,starts_at,ends_at,amount_minor,currency)
select id,'ISOLATION-TXN',now()-interval '1 day',now()+interval '29 days',3000,'USD' from sandbox_member;
-- Recovery remains legal after the global setting changes; identities do not.
update public.commerce_settings set environment='live',purchases_enabled=false;
update public.payment_checkouts set state='approval_pending' where id=(select id from sandbox_checkout);
select public.lock_checkout_capture((select id from sandbox_checkout));
select public.finish_checkout_capture((select id from sandbox_checkout),'ISOLATION-CAP');
select public.finish_checkout_capture((select id from sandbox_checkout),'ISOLATION-CAP');
update public.club_memberships set status='ACTIVE' where id=(select id from sandbox_member);
select set_config('request.jwt.claims','{"sub":"95555555-5555-5555-5555-555555555555","role":"authenticated"}',false);
do $$ begin
  if (select id from public.begin_club_membership('isolation-pass'))<>(select id from sandbox_member) then raise exception 'FAIL: membership retry changed identity after switch'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"96666666-6666-6666-6666-666666666666","role":"authenticated"}',false);
select pg_temp.refused($s$select public.begin_club_membership('isolation-pass')$s$,'commerce_disabled_or_wrong_environment');
select pg_temp.refused($s$select public.begin_event_checkout('cccccccc-0000-0000-0000-000000000021')$s$,'commerce_disabled_or_wrong_environment');
select set_config('request.jwt.claims','{"role":"service_role"}',false);
select pg_temp.refused($s$update public.payment_checkouts set environment='live' where id=(select id from sandbox_checkout)$s$,'commerce_identity_immutable');
select pg_temp.refused($s$update public.club_memberships set environment='live' where id=(select id from sandbox_member)$s$,'commerce_identity_immutable');
select pg_temp.refused($s$update public.payment_checkouts set event_id='cccccccc-0000-0000-0000-000000000020' where id=(select id from sandbox_checkout)$s$,'commerce_identity_immutable');
select pg_temp.refused($s$update public.event_rsvps set event_id='cccccccc-0000-0000-0000-000000000020'
 where event_id='cccccccc-0000-0000-0000-000000000021'$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.check_in_attendee('cccccccc-0000-0000-0000-000000000021','95555555-5555-5555-5555-555555555555')$s$,'sandbox_no_admission');

-- A real event's benefits are LIVE-only regardless of the purchase selector.
insert into public.club_event_rules(event_id,environment,included,public_booking_opens_at,approved_at)
values ('cccccccc-0000-0000-0000-000000000020','live',true,now()+interval '1 day',now());
select set_config('request.jwt.claims','{"sub":"95555555-5555-5555-5555-555555555555","role":"authenticated"}',false);
select pg_temp.refused($s$select public.reserve_club_exchange('cccccccc-0000-0000-0000-000000000020')$s$,'sandbox_scope_violation');
select pg_temp.refused($s$select public.claim_club_perk('dddddddd-0000-0000-0000-000000000001')$s$,'sandbox_perks_forbidden');
select pg_temp.refused($s$select public.claim_venue_perk('dddddddd-0000-0000-0000-000000000001')$s$,'sandbox_perks_forbidden');
select pg_temp.refused($s$select public.redeem_club_perk('ANY-CODE')$s$,'sandbox_perks_forbidden');
select pg_temp.refused($s$select public.redeem_venue_perk((select code from public.venue_claims limit 1))$s$,'sandbox_perks_forbidden');
select set_config('request.jwt.claims','{"role":"service_role"}',false);
select pg_temp.refused($s$insert into public.club_session_uses(period_id,event_id,user_id)
 select p.id,'cccccccc-0000-0000-0000-000000000020','98888888-8888-8888-8888-888888888888'
 from public.club_paid_periods p where paypal_transaction_id='ISOLATION-TXN'$s$,'sandbox_scope_violation');
select pg_temp.refused($s$insert into public.club_perk_claims(period_id,offer_id,user_id)
 select p.id,'dddddddd-0000-0000-0000-000000000001','95555555-5555-5555-5555-555555555555'
 from public.club_paid_periods p where paypal_transaction_id='ISOLATION-TXN'$s$,'sandbox_perks_forbidden');
do $$ begin
  if public.club_current_period('95555555-5555-5555-5555-555555555555') is not null then raise exception 'FAIL: sandbox period leaked into live entitlement'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"95555555-5555-5555-5555-555555555555","role":"authenticated"}',false);
create temp table sandbox_refund as select * from public.request_ticket_refund((select id from sandbox_checkout),'isolation test');
select set_config('request.jwt.claims','{"role":"service_role"}',false);
update public.payment_refunds set state='completed' where id=(select id from sandbox_refund);
select public.finish_ticket_refund((select id from sandbox_checkout),(select id from sandbox_refund));
select public.finish_ticket_refund((select id from sandbox_checkout),(select id from sandbox_refund));

-- Registry and unguarded implementations remain inaccessible to real clients.
set local role authenticated;
select pg_temp.refused($s$select * from commerce_private.fixture_events$s$,'permission denied for schema commerce_private');
select pg_temp.refused($s$select commerce_private.claim_event_seat('cccccccc-0000-0000-0000-000000000020')$s$,'permission denied for schema commerce_private');
reset role;
do $$ declare after_row record; begin
  select to_jsonb(e) as event,
    (select jsonb_agg(to_jsonb(r) order by user_id) from public.event_rsvps r where event_id=e.id) as seats,
    (select jsonb_agg(to_jsonb(w) order by user_id) from public.event_waitlist w where event_id=e.id) as queue,
    (select jsonb_agg(to_jsonb(a) order by user_id) from public.event_attendance a where event_id=e.id) as attendance
    into after_row from public.events e where id='cccccccc-0000-0000-0000-000000000020';
  if to_jsonb(after_row) is distinct from (select to_jsonb(b) from real_before b) then raise exception 'FAIL: real inventory changed'; end if;
end $$;
select 'verify-sandbox-isolation: all assertions passed' as result;
rollback;
