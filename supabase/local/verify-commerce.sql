-- LOCAL VERIFICATION ONLY — never applied to the hosted Supabase project.
--
-- Replays the commerce contract against the throwaway Postgres after all
-- migrations:
--   1. paid events refuse the free paths and gate check-in on confirmation
--   2. checkout holds: idempotency, capacity, expiry, release vs capture races
--   3. capture/confirm, refunds with cutoffs, organizer-cancellation recovery
--   4. Club Pass: paid periods, included-session allowance, early booking,
--      partner-offer claim/redeem with published-offer constraints
--   5. RLS: members see their own money rows, anon sees only approved terms
--
-- Any failed assertion raises, so `psql -v ON_ERROR_STOP=1` exits non-zero.

-- ---------------------------------------------------------------------------
-- Fixtures (owner 1111 / host 3333 / ana 5555 / bruno 6666 / carla 7777)
-- ---------------------------------------------------------------------------

-- Isolate this older harness's reusable identities in a transaction. Their
-- ordinary meetup/sponsor history is restored before the independent races.
begin;
delete from public.event_optins where user_id in ('55555555-5555-5555-5555-555555555555','66666666-6666-6666-6666-666666666666','77777777-7777-7777-7777-777777777777');
delete from public.event_attendance where user_id in ('55555555-5555-5555-5555-555555555555','66666666-6666-6666-6666-666666666666','77777777-7777-7777-7777-777777777777');
delete from public.event_rsvps where user_id in ('55555555-5555-5555-5555-555555555555','66666666-6666-6666-6666-666666666666','77777777-7777-7777-7777-777777777777');
delete from public.event_waitlist where user_id in ('55555555-5555-5555-5555-555555555555','66666666-6666-6666-6666-666666666666','77777777-7777-7777-7777-777777777777');
delete from public.venue_claims where user_id in ('55555555-5555-5555-5555-555555555555','66666666-6666-6666-6666-666666666666','77777777-7777-7777-7777-777777777777');
insert into commerce_private.fixture_members(user_id) values
  ('55555555-5555-5555-5555-555555555555'),('66666666-6666-6666-6666-666666666666'),('77777777-7777-7777-7777-777777777777');
update public.commerce_settings set environment = 'sandbox', purchases_enabled = true;

-- verify-meetups deliberately ends with Bruno suspended (its suspension
-- assertions have already run). Commerce needs an active second member, so the
-- suspension is lifted through the audited moderator path — local only.
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', false);
select public.set_member_suspension(
  '66666666-6666-6666-6666-666666666666', null, 'commerce verification fixture');

insert into public.club_plans (id, environment, paypal_plan_id, approved_at)
values ('club-pass', 'sandbox', 'P-LOCALTEST', now());

-- Paid exchange, capacity 2, refund cutoff 24h.
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, created_by)
values ('cccccccc-0000-0000-0000-000000000007', 'Intercambio de pago', 'Paid exchange',
        now() + interval '3 days', now() + interval '3 days 2 hours',
        'Cafe Punta Cana', 'Bávaro', 2, true,
        'aaaaaaaa-0000-0000-0000-000000000001', 'language_exchange', array['es','en'],
        '22222222-2222-2222-2222-222222222222');

-- Paid event inside the refund cutoff: starts soon, cutoff 24h.
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, created_by)
values ('cccccccc-0000-0000-0000-000000000008', 'Pago inminente', 'Paid soon',
        now() + interval '2 hours', now() + interval '4 hours',
        'Cafe Punta Cana', 'Bávaro', 2, true,
        'aaaaaaaa-0000-0000-0000-000000000001', 'social', array['es','en'],
        '22222222-2222-2222-2222-222222222222');

-- Capacity-1 paid event for the bash checkout race.
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, created_by)
values ('cccccccc-0000-0000-0000-000000000009', 'Última silla de pago', 'Paid last seat',
        now() + interval '6 days', now() + interval '6 days 2 hours',
        'Cafe Punta Cana', 'Bávaro', 1, true,
        'aaaaaaaa-0000-0000-0000-000000000001', 'social', array['es','en'],
        '22222222-2222-2222-2222-222222222222');

-- Roomier paid event for the bash release-vs-capture race.
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, created_by)
values ('cccccccc-0000-0000-0000-00000000000c', 'Pago con margen', 'Paid with room',
        now() + interval '8 days', now() + interval '8 days 2 hours',
        'Cafe Punta Cana', 'Bávaro', 5, true,
        'aaaaaaaa-0000-0000-0000-000000000001', 'social', array['es','en'],
        '22222222-2222-2222-2222-222222222222');

-- Host assignment so staff roster/check-in paths are exercised on the paid event.
insert into public.event_staff (event_id, user_id, role)
values ('cccccccc-0000-0000-0000-000000000007', '33333333-3333-3333-3333-333333333333', 'host');

-- Included Club Pass sessions: one inside a paid period, one far outside.
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, created_by)
values
  ('cccccccc-0000-0000-0000-00000000000a', 'Intercambio Club', 'Club exchange',
   now() + interval '2 days', now() + interval '2 days 2 hours',
   'Cafe Punta Cana', 'Bávaro', 5, true,
   'aaaaaaaa-0000-0000-0000-000000000001', 'language_exchange', array['es','en'],
   '22222222-2222-2222-2222-222222222222'),
  ('cccccccc-0000-0000-0000-00000000000b', 'Intercambio Club lejano', 'Distant club exchange',
   now() + interval '40 days', now() + interval '40 days 2 hours',
   'Cafe Punta Cana', 'Bávaro', 5, true,
   'aaaaaaaa-0000-0000-0000-000000000001', 'language_exchange', array['es','en'],
   '22222222-2222-2222-2222-222222222222'),
  -- Same calendar month as 00a: the second exchange in a month must be refused.
  ('cccccccc-0000-0000-0000-00000000000d', 'Intercambio Club mismo mes', 'Same-month club exchange',
   now() + interval '3 days', now() + interval '3 days 2 hours',
   'Cafe Punta Cana', 'Bávaro', 5, true,
   'aaaaaaaa-0000-0000-0000-000000000001', 'language_exchange', array['es','en'],
   '22222222-2222-2222-2222-222222222222');

-- ---------------------------------------------------------------------------
-- Staff administration: only owners price events; prices lock after checkouts
-- ---------------------------------------------------------------------------

update public.events set title_es='SANDBOX TEST - NO ADMISSION '||title_es,
  title_en='SANDBOX TEST - NO ADMISSION '||title_en
where id in ('cccccccc-0000-0000-0000-000000000007','cccccccc-0000-0000-0000-000000000008',
  'cccccccc-0000-0000-0000-000000000009','cccccccc-0000-0000-0000-00000000000a',
  'cccccccc-0000-0000-0000-00000000000b','cccccccc-0000-0000-0000-00000000000c',
  'cccccccc-0000-0000-0000-00000000000d');
insert into commerce_private.fixture_events(event_id)
select id from public.events where title_en like 'SANDBOX TEST - NO ADMISSION%';

select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
do $$
declare refused boolean := false;
begin
  begin
    perform public.staff_commerce_save('event', 'cccccccc-0000-0000-0000-000000000007',
      jsonb_build_object('amount_minor', 1000, 'cancellation_es', 'x', 'cancellation_en', 'x',
        'refund_cutoff_hours', 24, 'approved', true));
  exception when others then
    refused := sqlerrm = 'not_owner';
  end;
  if not refused then raise exception 'FAIL: a host must not price events'; end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
select public.staff_commerce_save('event', 'cccccccc-0000-0000-0000-000000000007',
  jsonb_build_object('amount_minor', 500, 'cancellation_es', 'Cancelación con reembolso hasta 24 horas antes.',
    'cancellation_en', 'Cancellation with refund until 24 hours before.',
    'refund_cutoff_hours', 24, 'approved', true));
select public.staff_commerce_save('event', 'cccccccc-0000-0000-0000-000000000008',
  jsonb_build_object('amount_minor', 500, 'cancellation_es', 'x', 'cancellation_en', 'x',
    'refund_cutoff_hours', 24, 'approved', true));
select public.staff_commerce_save('event', 'cccccccc-0000-0000-0000-000000000009',
  jsonb_build_object('amount_minor', 500, 'cancellation_es', 'x', 'cancellation_en', 'x',
    'refund_cutoff_hours', 24, 'approved', true));
select public.staff_commerce_save('event', 'cccccccc-0000-0000-0000-00000000000c',
  jsonb_build_object('amount_minor', 500, 'cancellation_es', 'x', 'cancellation_en', 'x',
    'refund_cutoff_hours', 24, 'approved', true));

-- ---------------------------------------------------------------------------
-- 1. Paid events refuse the free paths
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.claim_event_seat('cccccccc-0000-0000-0000-000000000007');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'payment_required' then
    raise exception 'FAIL: paid event must refuse a free claim (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- The environment guard fires on any insert path, including service-role code
-- that bypasses RLS. (Run as the table owner: members never reach this table.)
do $$
declare refused boolean := false;
begin
  begin
    insert into public.payment_checkouts (user_id, event_id, environment, amount_minor, currency,
      terms_es, terms_en, refund_cutoff_hours)
    values ('55555555-5555-5555-5555-555555555555', 'cccccccc-0000-0000-0000-000000000007',
      'live', 1000, 'USD', 'x', 'x', 24);
  exception when others then
    refused := sqlerrm = 'commerce_disabled_or_wrong_environment';
  end;
  if not refused then raise exception 'FAIL: live checkouts must be refused while disabled'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Checkout holds: idempotency, capacity, RLS
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
create temp table ana_checkout as
  select * from public.begin_event_checkout('cccccccc-0000-0000-0000-000000000007');
do $$
begin
  if (select state from ana_checkout) <> 'creating'
    or (select payment_invitation from public.event_rsvps where event_id = 'cccccccc-0000-0000-0000-000000000007'
        and user_id = '55555555-5555-5555-5555-555555555555') then
    raise exception 'FAIL: first checkout must hold a real, non-invitation seat';
  end if;
  if (select hold_expires_at from ana_checkout) > now() + interval '15 minutes' then
    raise exception 'FAIL: checkout hold must be 15 minutes or less';
  end if;
end $$;

do $$
begin
  if (select id from public.begin_event_checkout('cccccccc-0000-0000-0000-000000000007'))
    <> (select id from ana_checkout) then
    raise exception 'FAIL: a second checkout for the same member must reuse the open one';
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
create temp table bruno_checkout as
  select * from public.begin_event_checkout('cccccccc-0000-0000-0000-000000000007');

select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.begin_event_checkout('cccccccc-0000-0000-0000-000000000007');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'event_full' then
    raise exception 'FAIL: full paid event must refuse a checkout (got: %)', coalesce(msg, 'no error');
  end if;
end $$;
select public.join_paid_waitlist('cccccccc-0000-0000-0000-000000000007');

-- Money rows are private: a member sees their own, not another member's;
-- anon sees neither, but approved terms of published events are public.
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
begin
  if (select count(*) from public.payment_checkouts) <> 1 then
    raise exception 'FAIL: Ana must see exactly her own checkout';
  end if;
end $$;
reset role;
set role anon;
do $$
declare visible integer; denied boolean := false;
begin
  -- No grant at all is the strongest form of "anon cannot read checkouts";
  -- a grant plus an RLS filter that yields zero rows is the other acceptable
  -- shape. Both are refusals, and nothing else is.
  begin
    select count(*) into visible from public.payment_checkouts;
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied and visible <> 0 then
    raise exception 'FAIL: anon must not read payment checkouts';
  end if;
  if (select count(*) from public.payment_event_terms
      where event_id = 'cccccccc-0000-0000-0000-000000000007') <> 1 then
    raise exception 'FAIL: approved terms of a published event must be public';
  end if;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 3. Capture, confirmation, check-in gate, refunds, expiry
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.check_in_attendee('cccccccc-0000-0000-0000-000000000007', '55555555-5555-5555-5555-555555555555');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'sandbox_no_admission' then
    raise exception 'FAIL: unconfirmed paid seats must refuse check-in (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- Service-role transitions (the Edge functions call these with elevated rights).
-- The Edge function marks the checkout approval_pending once PayPal returns an
-- order id; the tests advance that state directly.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
update public.payment_checkouts set state = 'approval_pending', paypal_order_id = 'ORDER-LOCAL-1'
  where id = (select id from ana_checkout);
select public.lock_checkout_capture((select id from ana_checkout));
select public.finish_checkout_capture((select id from ana_checkout), 'CAP-LOCAL-1');

do $$
declare
  confirmed boolean;
  hold_cleared boolean;
  notified boolean;
begin
  select c.state = 'confirmed', r.hold_expires_at is null into confirmed, hold_cleared
    from public.payment_checkouts c
    join public.event_rsvps r on r.payment_checkout_id = c.id
    where c.id = (select id from ana_checkout);
  select exists (select 1 from public.notification_outbox
    where user_id = '55555555-5555-5555-5555-555555555555' and kind = 'rsvp_confirmed') into notified;
  if not confirmed then raise exception 'FAIL: capture must confirm the checkout'; end if;
  if not hold_cleared then raise exception 'FAIL: a confirmed ticket must have no hold deadline'; end if;
  if not notified then raise exception 'FAIL: confirmation must enqueue a notification'; end if;
end $$;

-- Even a confirmed sandbox ticket never grants physical admission.
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
do $$
declare msg text;
begin
  begin
    perform public.check_in_attendee('cccccccc-0000-0000-0000-000000000007', '55555555-5555-5555-5555-555555555555');
  exception when others then
    msg := sqlerrm;
  end;
  if msg is distinct from 'sandbox_no_admission' then raise exception 'FAIL: sandbox ticket admitted: %',msg; end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.cancel_event_rsvp('cccccccc-0000-0000-0000-000000000007');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'use_payment_cancellation' then
    raise exception 'FAIL: paid seats must cancel through refunds (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- Ana refunds within the cutoff: inventory releases immediately, the waitlist
-- is promoted into a payment invitation, and the checkout finishes refunded
-- once the provider refund completes.
do $$
declare refund_id uuid; state text;
begin
  select id into refund_id from public.request_ticket_refund(
    (select id from ana_checkout), 'member_cancellation');
  select c.state into state from public.payment_checkouts c where c.id = (select id from ana_checkout);
  if state <> 'refund_pending' then raise exception 'FAIL: refund request must park the checkout in refund_pending'; end if;
  if exists (select 1 from public.event_rsvps where payment_checkout_id = (select id from ana_checkout)) then
    raise exception 'FAIL: a requested refund must release the seat immediately';
  end if;
  if not exists (
    select 1 from public.event_rsvps r
    where r.event_id = 'cccccccc-0000-0000-0000-000000000007'
      and r.user_id = '77777777-7777-7777-7777-777777777777' and r.payment_invitation) then
    raise exception 'FAIL: promotion from the paid waitlist must be a payment invitation';
  end if;
  update public.payment_refunds set state = 'completed', paypal_refund_id = 'REF-LOCAL-1' where id = refund_id;
  perform public.finish_ticket_refund((select id from ana_checkout), refund_id);
  select c.state, c.refunded_minor into state from public.payment_checkouts c where c.id = (select id from ana_checkout);
  if state is distinct from 'refunded' then
    raise exception 'FAIL: fully refunded checkout must end refunded';
  end if;
end $$;

-- Bruno's confirmed seat on the imminent event: cutoff refuses the member,
-- the owner can still refund, and cancelling the meetup parks both.
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
create temp table bruno_soon as
  select * from public.begin_event_checkout('cccccccc-0000-0000-0000-000000000008');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
update public.payment_checkouts set state = 'approval_pending', paypal_order_id = 'ORDER-LOCAL-2'
  where id = (select id from bruno_soon);
select public.lock_checkout_capture((select id from bruno_soon));
select public.finish_checkout_capture((select id from bruno_soon), 'CAP-LOCAL-2');
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.request_ticket_refund((select id from bruno_soon), 'too late');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'refund_cutoff_passed' then
    raise exception 'FAIL: refund cutoff must refuse members (got: %)', coalesce(msg, 'no error');
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
do $$
declare count integer;
begin
  perform public.request_ticket_refund((select id from bruno_soon), 'owner_cancellation');
  select count(*) into count from public.payment_refunds
    where checkout_id = (select id from bruno_soon);
  if count <> 1 then raise exception 'FAIL: owner refund must create exactly one pending refund'; end if;
end $$;

-- Prices lock once money is involved.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
do $$
declare refused boolean := false;
begin
  begin
    perform public.staff_commerce_save('event', 'cccccccc-0000-0000-0000-000000000007',
      jsonb_build_object('amount_minor', 2000, 'cancellation_es', 'x', 'cancellation_en', 'x',
        'refund_cutoff_hours', 24, 'approved', true));
  exception when others then
    refused := sqlerrm = 'price_locked_after_checkout';
  end;
  if not refused then raise exception 'FAIL: prices must lock after a checkout exists'; end if;
end $$;

-- Expiry: the sweeper must never release an in-flight payment hold, while the
-- worker's release path ends expired holds and refuses live captures.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
create temp table ana_soon as
  select * from public.begin_event_checkout('cccccccc-0000-0000-0000-000000000008');
update public.payment_checkouts set hold_expires_at = now() - interval '1 minute'
  where id = (select id from ana_soon);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
do $$
declare seats integer;
begin
  perform public.expire_waitlist_holds();
  select count(*) into seats from public.event_rsvps
    where payment_checkout_id = (select id from ana_soon);
  if seats <> 1 then raise exception 'FAIL: the sweeper must not release payment holds'; end if;
end $$;
select public.release_checkout((select id from ana_soon), 'expired');
do $$
declare seats integer;
begin
  select count(*) into seats from public.event_rsvps
    where payment_checkout_id = (select id from ana_soon);
  if seats <> 0 then raise exception 'FAIL: an expired checkout must release its seat'; end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
create temp table ana_capture as
  select * from public.begin_event_checkout('cccccccc-0000-0000-0000-000000000008');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
update public.payment_checkouts set state = 'approval_pending', paypal_order_id = 'ORDER-LOCAL-3'
  where id = (select id from ana_capture);
select public.lock_checkout_capture((select id from ana_capture));
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.release_checkout((select id from ana_capture), 'cancelled');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'reconciliation_required' then
    raise exception 'FAIL: a checkout in capture must never be released (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- Roster statuses must not read as admitted paid attendees.
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
do $$
declare carla_status text;
begin
  select status into carla_status from public.event_roster('cccccccc-0000-0000-0000-000000000007')
    where user_id = '77777777-7777-7777-7777-777777777777';
  if carla_status is distinct from 'payment_required' then
    raise exception 'FAIL: a payment invitation must roster as payment_required (got: %)', carla_status;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Club Pass: periods, allowance, early booking, perks
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
create temp table ana_membership as
  select * from public.begin_club_membership('club-pass');
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
create temp table bruno_membership as
  select * from public.begin_club_membership('club-pass');
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
begin
  if (select id from public.begin_club_membership('club-pass')) <> (select id from ana_membership) then
    raise exception 'FAIL: membership creation must be idempotent while open';
  end if;
end $$;

-- Status alone never funds a period: Bruno has a membership but no paid period.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
insert into public.club_paid_periods (membership_id, paypal_transaction_id, starts_at, ends_at, amount_minor, currency)
values ((select id from ana_membership), 'TXN-LOCAL-1',
        now() - interval '1 day', now() + interval '29 days', 3000, 'USD');
update public.club_paid_periods set reversed_at = now()
  where membership_id = (select id from bruno_membership);

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
select public.staff_commerce_save('event_rules', 'cccccccc-0000-0000-0000-00000000000a',
  jsonb_build_object('included', true, 'public_booking_opens_at', now() + interval '24 hours', 'approved', true));
-- Public booking is already open here, so the membership refusal (not the
-- booking window) is what an unfunded member hits.
select public.staff_commerce_save('event_rules', 'cccccccc-0000-0000-0000-00000000000b',
  jsonb_build_object('included', true, 'public_booking_opens_at', now() - interval '1 hour', 'approved', true));
select public.staff_commerce_save('event_rules', 'cccccccc-0000-0000-0000-00000000000d',
  jsonb_build_object('included', true, 'public_booking_opens_at', now() - interval '1 hour', 'approved', true));

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
declare use_id uuid;
begin
  use_id := public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000a');
  if public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000a') is distinct from use_id then
    raise exception 'FAIL: reserving the same included session must be idempotent';
  end if;
  if not exists (select 1 from public.event_rsvps where event_id = 'cccccccc-0000-0000-0000-00000000000a'
      and user_id = '55555555-5555-5555-5555-555555555555' and club_session_use_id = use_id) then
    raise exception 'FAIL: the included reservation must create a linked seat';
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000b');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'active_membership_required' then
    raise exception 'FAIL: an unfunded membership must not reserve (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- Public booking is closed; members with a paid period may still book early.
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.claim_event_seat('cccccccc-0000-0000-0000-00000000000a');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'booking_not_open' then
    raise exception 'FAIL: early booking must stay closed to non-members (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000b');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'outside_paid_period' then
    raise exception 'FAIL: sessions outside the paid period must be refused (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- Cancelling well ahead releases the monthly allowance; it can be re-reserved.
select public.cancel_event_rsvp('cccccccc-0000-0000-0000-00000000000a');
do $$
declare restored boolean; re_reservable boolean;
begin
  -- The cancelled use must be released AND no open use may remain for the
  -- period; that is what "allowance restored" means.
  select not exists (select 1 from public.club_session_uses u
    join public.club_paid_periods p on p.id = u.period_id
    where u.user_id = '55555555-5555-5555-5555-555555555555' and u.released_at is null) into restored;
  if not restored then raise exception 'FAIL: cancelling ahead must restore the allowance'; end if;
  re_reservable := public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000a') is not null;
  if not re_reservable then raise exception 'FAIL: a restored allowance must be usable again'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4b. Annual pass: one capture, a 12-month period, one exchange per month
-- ---------------------------------------------------------------------------

insert into public.club_plans (id, environment, paypal_plan_id, kind, duration_months, amount_minor, approved_at)
values ('club-annual-local', 'sandbox', null, 'annual_pass', 12, 30000, now());

select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
create temp table carla_pass as select * from public.begin_club_pass('club-annual-local');
do $$
begin
  if (select status from carla_pass) <> 'CREATING'
    or (select hold_expires_at from carla_pass) is null
    or (select paypal_order_id from carla_pass) is not null then
    raise exception 'FAIL: a new pass attempt must be a bounded order window';
  end if;
  if (select id from public.begin_club_pass('club-annual-local')) <> (select id from carla_pass) then
    raise exception 'FAIL: retrying must reuse the open pass attempt';
  end if;
end $$;

do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.begin_club_pass('club-pass');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'plan_not_annual_pass' then
    raise exception 'FAIL: a subscription plan must not be sold as an annual pass (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- Service-role capture settlement. The Edge function verifies order, amount and
-- merchant before calling this; the database enforces identity and idempotency.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
update public.club_memberships set status='APPROVAL_PENDING', paypal_order_id='PASS-ORDER-LOCAL-1'
  where id = (select id from carla_pass);
do $$
declare order_error boolean := false; period public.club_paid_periods;
begin
  begin
    perform public.fund_club_pass((select id from carla_pass), 'WRONG-ORDER', 'PASS-CAP-LOCAL-1');
  exception when others then
    order_error := sqlerrm = 'order_mismatch';
  end;
  if not order_error then raise exception 'FAIL: funding must require the stored order'; end if;

  period := public.fund_club_pass((select id from carla_pass), 'PASS-ORDER-LOCAL-1', 'PASS-CAP-LOCAL-1');
  if period.amount_minor <> 30000 or period.currency <> 'USD'
    or period.ends_at <> period.starts_at + interval '12 months' then
    raise exception 'FAIL: an annual pass must fund exactly 12 months at US$300';
  end if;
  if (select status from public.club_memberships where id = (select id from carla_pass)) <> 'ACTIVE' then
    raise exception 'FAIL: a completed capture must activate the pass';
  end if;
  -- A repeated delivery settles on the same period, never a second one.
  if (public.fund_club_pass((select id from carla_pass), 'PASS-ORDER-LOCAL-1', 'PASS-CAP-LOCAL-1')).id <> period.id then
    raise exception 'FAIL: funding must be idempotent on the capture ID';
  end if;
  if (select count(*) from public.club_paid_periods where membership_id = (select id from carla_pass)) <> 1 then
    raise exception 'FAIL: one capture must fund exactly one period';
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text; pass_period uuid;
begin
  perform public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000a');
  begin
    perform public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000d');
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'allowance_used' then
    raise exception 'FAIL: a second exchange in the same month must be refused (got: %)', coalesce(msg, 'no error');
  end if;
  perform public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000b');
  select id into pass_period from public.club_paid_periods where membership_id = (select id from carla_pass);
  if (select count(distinct allowance_month) from public.club_session_uses
      where period_id = pass_period and released_at is null) <> 2 then
    raise exception 'FAIL: two months of a pass must carry two allowances';
  end if;
  perform public.cancel_event_rsvp('cccccccc-0000-0000-0000-00000000000a');
  if public.reserve_club_exchange('cccccccc-0000-0000-0000-00000000000d') is null then
    raise exception 'FAIL: cancelling ahead must free that month''s allowance';
  end if;
end $$;

-- Partner offers: publication demands the full written approval record, and
-- redemption is staff-only and single-use.
-- Sandbox membership cannot claim a real offer. Exercise the existing positive
-- perk contract using a LIVE local-only period, then undo it before RLS checks.
savepoint live_perk_contract;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
update public.commerce_settings set environment='live';
insert into public.club_plans(id,environment,paypal_plan_id,approved_at) values ('local-live','live','P-LIVE-LOCAL',now());
insert into public.club_memberships(id,user_id,plan_id,environment) values
  ('eeeeeeee-0000-0000-0000-000000000001','88888888-8888-8888-8888-888888888888','local-live','live');
insert into public.club_paid_periods(membership_id,paypal_transaction_id,starts_at,ends_at,amount_minor,currency)
values ('eeeeeeee-0000-0000-0000-000000000001','TXN-LIVE-LOCAL',now()-interval '1 day',now()+interval '29 days',3000,'USD');
update public.commerce_settings set environment='sandbox';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
do $$
declare refused boolean := false;
begin
  begin
    insert into public.club_partner_offers (venue_id, approving_contact, written_approval,
      benefit_es, benefit_en, requirements_es, requirements_en, location, valid_from, valid_until,
      published, approved_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Gerente', 'Correo del 1/12',
      'Café', 'Coffee', 'Con consumo', 'With a purchase', 'El Pub',
      now(), now() + interval '30 days', true, null);
  exception when check_violation then
    refused := true;
  end;
  if not refused then raise exception 'FAIL: an offer without an approver must not publish'; end if;
end $$;
insert into public.club_partner_offers (id, venue_id, approving_contact, written_approval,
  benefit_es, benefit_en, requirements_es, requirements_en, location, valid_from, valid_until,
  limit_per_period, published, approved_by)
values ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
  'Gerente El Pub', 'Correo de aprobación del 1/12/2026',
  'Bebida con consumo', 'A drink with a purchase', 'Con consumo mínimo', 'With a minimum purchase',
  'El Pub, Bávaro', now() - interval '1 hour', now() + interval '30 days', 1, true,
  '11111111-1111-1111-1111-111111111111');
insert into public.club_partner_offers (id, venue_id, approving_contact, written_approval,
  benefit_es, benefit_en, requirements_es, requirements_en, location, valid_from, valid_until,
  published, approved_by)
values ('dddddddd-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001',
  'Vencido', 'Aprobación antigua', 'Bebida', 'A drink', 'Con consumo', 'With a purchase',
  'El Pub', now() - interval '10 days', now() - interval '5 days', true,
  '11111111-1111-1111-1111-111111111111');

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
begin
  begin
    perform public.claim_club_perk('dddddddd-0000-0000-0000-000000000001');
    raise exception 'FAIL: sandbox member claimed real perk';
  exception when others then
    if sqlerrm<>'sandbox_perks_forbidden' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated"}', false);
do $$
declare first_code text;
begin
  select code into first_code from public.claim_club_perk('dddddddd-0000-0000-0000-000000000001');
  if (select code from public.claim_club_perk('dddddddd-0000-0000-0000-000000000001')) <> first_code then
    raise exception 'FAIL: a repeated perk claim must return the same code';
  end if;
  if exists (select 1 from public.club_available_offers()
    where id = 'dddddddd-0000-0000-0000-000000000002') then
    raise exception 'FAIL: expired offers must not be claimable';
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
do $$
declare perk_code text;
begin
  -- The host redeems the member's code; staff cannot claim perks themselves.
  select code into perk_code from public.club_perk_claims
    where offer_id = 'dddddddd-0000-0000-0000-000000000001'
      and user_id = '88888888-8888-8888-8888-888888888888';
  perform public.redeem_club_perk(perk_code);
  begin
    perform public.redeem_club_perk(perk_code);
    raise exception 'FAIL: a redeemed code must be single-use';
  exception when others then
    if sqlerrm <> 'code_unavailable' then raise exception 'FAIL: unexpected redeem refusal: %', sqlerrm; end if;
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated"}', false);
do $$
declare refused boolean := false; msg text;
begin
  begin
    perform public.redeem_club_perk((select code from public.club_perk_claims
      where user_id = '88888888-8888-8888-8888-888888888888' limit 1));
  exception when others then
    refused := true; msg := sqlerrm;
  end;
  if not refused or msg <> 'not_staff' then
    raise exception 'FAIL: members must not redeem codes (got: %)', coalesce(msg, 'no error');
  end if;
end $$;

-- Membership rows: members see their own; owners see all.
rollback to savepoint live_perk_contract;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
begin
  if (select count(*) from public.club_memberships) <> 1 then
    raise exception 'FAIL: Ana must see only her own membership';
  end if;
  if (select count(*) from public.club_paid_periods) <> 1 then
    raise exception 'FAIL: Ana must see only her own paid periods';
  end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
do $$
begin
  -- Ana's membership, the cancelled/other fixture membership, and Carla's
  -- annual pass created in section 4b all predate this savepoint.
  if (select count(*) from public.club_memberships) <> 3 then
    raise exception 'FAIL: the owner must see all memberships';
  end if;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 5. Organizer cancellation and durable webhook dedupe
-- ---------------------------------------------------------------------------

-- Bruno's confirmed seat on the soon event: the owner refund is already
-- pending, so the trigger must park the checkout without a second refund row.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"service_role"}', false);
update public.events set cancelled_at = now()
  where id = 'cccccccc-0000-0000-0000-000000000008';
do $$
declare refunds integer; state text;
begin
  select count(*) into refunds from public.payment_refunds
    where checkout_id = (select id from bruno_soon);
  select c.state into state from public.payment_checkouts c where c.id = (select id from bruno_soon);
  if refunds <> 1 then raise exception 'FAIL: cancellation must not duplicate a pending refund'; end if;
  if state <> 'refund_pending' then raise exception 'FAIL: cancellation must park the checkout for refund'; end if;
end $$;

do $$
declare refused boolean := false;
begin
  begin
    insert into public.paypal_webhook_events (environment, event_id, event_type, payload)
    values ('sandbox', 'WH-LOCAL-1', 'PAYMENT.CAPTURE.COMPLETED', '{}'::jsonb);
    insert into public.paypal_webhook_events (environment, event_id, event_type, payload)
    values ('sandbox', 'WH-LOCAL-1', 'PAYMENT.CAPTURE.COMPLETED', '{}'::jsonb);
  exception when unique_violation then
    refused := true;
  end;
  if not refused then raise exception 'FAIL: webhook receipts must dedupe on (environment,event_id)'; end if;
end $$;

select 'verify-commerce: all assertions passed' as result;
rollback;
