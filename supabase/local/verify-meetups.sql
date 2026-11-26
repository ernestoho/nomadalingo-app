-- LOCAL VERIFICATION ONLY — never applied to the hosted Supabase project.
--
-- Replays the meetups contract against a throwaway Postgres:
--   1. capacity: two members competing for the final seat (see race section in
--      scripts/db-local.sh, which runs two real sessions in parallel)
--   2. waitlist promotion after a cancellation
--   3. editing a single date in a recurring series
--   4. blocking after a message request
--   plus: roster permissions, suspension enforcement, anon public reading,
--   check-in and walk-ins.
--
-- Any failed assertion raises, so `psql -v ON_ERROR_STOP=1` exits non-zero.

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner@local'),
  ('22222222-2222-2222-2222-222222222222', 'organizer@local'),
  ('33333333-3333-3333-3333-333333333333', 'host@local'),
  ('44444444-4444-4444-4444-444444444444', 'moderator@local'),
  ('55555555-5555-5555-5555-555555555555', 'ana@local'),
  ('66666666-6666-6666-6666-666666666666', 'bruno@local'),
  ('77777777-7777-7777-7777-777777777777', 'carla@local'),
  ('88888888-8888-8888-8888-888888888888', 'diego@local');

update public.profiles
   set display_name = case id
     when '11111111-1111-1111-1111-111111111111' then 'Owner'
     when '22222222-2222-2222-2222-222222222222' then 'Organizer'
     when '33333333-3333-3333-3333-333333333333' then 'Host'
     when '44444444-4444-4444-4444-444444444444' then 'Moderator'
     when '55555555-5555-5555-5555-555555555555' then 'Ana'
     when '66666666-6666-6666-6666-666666666666' then 'Bruno'
     when '77777777-7777-7777-7777-777777777777' then 'Carla'
     else 'Diego' end,
       onboarding_completed_at = now()
 where id in (
   '11111111-1111-1111-1111-111111111111',
   '22222222-2222-2222-2222-222222222222',
   '33333333-3333-3333-3333-333333333333',
   '44444444-4444-4444-4444-444444444444',
   '55555555-5555-5555-5555-555555555555',
   '66666666-6666-6666-6666-666666666666',
   '77777777-7777-7777-7777-777777777777',
   '88888888-8888-8888-8888-888888888888'
 );

insert into public.staff_roles (user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'owner'),
  ('22222222-2222-2222-2222-222222222222', 'organizer'),
  ('33333333-3333-3333-3333-333333333333', 'host'),
  ('44444444-4444-4444-4444-444444444444', 'moderator');

insert into public.venues (id, name, area, address, lat, lng, entry_notes_en)
values (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'Cafe Punta Cana', 'Bávaro', 'Av. Alemania 12', 18.6865, -68.4092,
  'Gated entry — say NómadaLingo at the gate.'
);

insert into public.event_series (id, title_es, title_en, format, languages, default_capacity, weekday, start_time)
values (
  'bbbbbbbb-0000-0000-0000-000000000001',
  'Intercambio español–inglés', 'Spanish–English Exchange', 'language_exchange',
  array['es', 'en'], 2, 3, '19:00'
);

-- Capacity 2: promotion test.
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, cost_dop, created_by)
values (
  'cccccccc-0000-0000-0000-000000000001', 'Intercambio', 'Exchange',
  now() + interval '3 days', now() + interval '3 days 2 hours',
  'Cafe Punta Cana', 'Bávaro', 2, true,
  'aaaaaaaa-0000-0000-0000-000000000001', 'language_exchange', array['es','en'], 0,
  '22222222-2222-2222-2222-222222222222'
);

-- Capacity 1: the race target (driven from bash in two parallel sessions).
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, created_by)
values (
  'cccccccc-0000-0000-0000-000000000002', 'Última silla', 'Last seat',
  now() + interval '5 days', now() + interval '5 days 2 hours',
  'Cafe Punta Cana', 'Bávaro', 1, true,
  'aaaaaaaa-0000-0000-0000-000000000001', 'networking', array['en'],
  '22222222-2222-2222-2222-222222222222'
);

-- Two occurrences of the series, each with its own capacity/attendance.
insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, series_id, venue_id, format, languages, created_by)
values
  ('cccccccc-0000-0000-0000-000000000003', 'Intercambio #1', 'Exchange #1',
   now() + interval '7 days', now() + interval '7 days 2 hours', 'Cafe Punta Cana', 'Bávaro',
   2, true, 'bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
   'language_exchange', array['es','en'], '22222222-2222-2222-2222-222222222222'),
  ('cccccccc-0000-0000-0000-000000000004', 'Intercambio #2', 'Exchange #2',
   now() + interval '14 days', now() + interval '14 days 2 hours', 'Cafe Punta Cana', 'Bávaro',
   2, true, 'bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
   'language_exchange', array['es','en'], '22222222-2222-2222-2222-222222222222');

-- A draft that guests must never see.
insert into public.events (id, title_es, title_en, starts_at, ends_at, capacity, published, created_by)
values ('cccccccc-0000-0000-0000-000000000005', 'Borrador', 'Draft',
        now() + interval '9 days', now() + interval '9 days 1 hour', 5, false,
        '22222222-2222-2222-2222-222222222222');

-- Host assignment for the promotion event.
insert into public.event_staff (event_id, user_id, role)
values ('cccccccc-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'host');

-- Slug backfill and constraints
do $$
begin
  if exists (select 1 from public.events where public_slug is null) then
    raise exception 'FAIL: every event must have a public slug';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Case 2 — waitlist promotion after a cancellation
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select public.claim_event_seat('cccccccc-0000-0000-0000-000000000001');

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
select public.claim_event_seat('cccccccc-0000-0000-0000-000000000001');

select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
do $$
declare
  outcome text;
  position integer;
begin
  outcome := public.claim_event_seat('cccccccc-0000-0000-0000-000000000001');
  if outcome <> 'waitlisted' then
    raise exception 'FAIL: the third member should be waitlisted, got %', outcome;
  end if;

  position := public.waitlist_position('cccccccc-0000-0000-0000-000000000001');
  if position <> 1 then
    raise exception 'FAIL: first waitlisted member should be at position 1, got %', position;
  end if;
end
$$;

-- Ana cancels; Carla must be promoted inside the same transaction.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select public.cancel_event_rsvp('cccccccc-0000-0000-0000-000000000001');

do $$
begin
  if not exists (
    select 1 from public.event_rsvps
     where event_id = 'cccccccc-0000-0000-0000-000000000001'
       and user_id = '77777777-7777-7777-7777-777777777777'
  ) then
    raise exception 'FAIL: the waitlisted member was not promoted';
  end if;

  if exists (
    select 1 from public.event_waitlist
     where event_id = 'cccccccc-0000-0000-0000-000000000001'
  ) then
    raise exception 'FAIL: the waitlist should be empty after promotion';
  end if;

  if (select rsvp_count from public.events where id = 'cccccccc-0000-0000-0000-000000000001') <> 2 then
    raise exception 'FAIL: rsvp_count must match the two confirmed seats';
  end if;

  if not exists (
    select 1 from public.notification_outbox
     where event_id = 'cccccccc-0000-0000-0000-000000000001'
       and user_id = '77777777-7777-7777-7777-777777777777'
       and kind = 'waitlist_promoted'
  ) then
    raise exception 'FAIL: promotion must enqueue a notification';
  end if;
end
$$;

-- A promoted member cannot be promoted twice by a second cancellation.
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
select public.cancel_event_rsvp('cccccccc-0000-0000-0000-000000000001');

do $$
begin
  if (select count(*) from public.event_rsvps where event_id = 'cccccccc-0000-0000-0000-000000000001') <> 1 then
    raise exception 'FAIL: a cancellation with an empty waitlist must not invent a seat';
  end if;
  if (select rsvp_count from public.events where id = 'cccccccc-0000-0000-0000-000000000001') <> 1 then
    raise exception 'FAIL: rsvp_count drifted after the second cancellation';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Case 3 — editing a single date in a series
-- ---------------------------------------------------------------------------

-- Diego attends occurrence #1; occurrence #2 has its own attendance.
select set_config('request.jwt.claims', '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated"}', false);
select public.claim_event_seat('cccccccc-0000-0000-0000-000000000003');

insert into public.event_attendance (event_id, user_id, method)
values ('cccccccc-0000-0000-0000-000000000003', '88888888-8888-8888-8888-888888888888', 'host'),
       ('cccccccc-0000-0000-0000-000000000004', '55555555-5555-5555-5555-555555555555', 'host');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', false);
select public.reschedule_event(
  'cccccccc-0000-0000-0000-000000000003',
  now() + interval '8 days',
  now() + interval '8 days 2 hours'
);

do $$
declare
  moved record;
  sibling record;
begin
  select starts_at, ends_at, capacity, series_id into moved
    from public.events where id = 'cccccccc-0000-0000-0000-000000000003';
  select starts_at, ends_at, capacity into sibling
    from public.events where id = 'cccccccc-0000-0000-0000-000000000004';

  if moved.starts_at < now() + interval '7 days 12 hours' then
    raise exception 'FAIL: the edited occurrence did not move';
  end if;
  if moved.series_id is null then
    raise exception 'FAIL: the edited occurrence lost its series';
  end if;
  if sibling.starts_at < now() + interval '13 days' then
    raise exception 'FAIL: the sibling occurrence moved too';
  end if;
  if sibling.capacity <> 2 or moved.capacity <> 2 then
    raise exception 'FAIL: capacity changed on a date edit';
  end if;
  if not exists (
    select 1 from public.event_attendance
     where event_id = 'cccccccc-0000-0000-0000-000000000004'
       and user_id = '55555555-5555-5555-5555-555555555555'
  ) then
    raise exception 'FAIL: sibling attendance was touched';
  end if;
  if exists (
    select 1 from public.notification_outbox
     where event_id = 'cccccccc-0000-0000-0000-000000000004'
       and kind = 'event_updated'
  ) then
    raise exception 'FAIL: the sibling audience was notified';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Case 4 — blocking after a message request
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select public.create_chat_request('66666666-6666-6666-6666-666666666666');

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
select public.block_user('55555555-5555-5555-5555-555555555555');

do $$
declare
  pending integer;
begin
  select count(*) into pending
    from public.chat_requests
   where sender_id = '55555555-5555-5555-5555-555555555555'
     and recipient_id = '66666666-6666-6666-6666-666666666666'
     and status = 'pending';

  if pending <> 0 then
    raise exception 'FAIL: blocking must close the pending request';
  end if;
end
$$;

-- The blocked member cannot start a new request.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
begin
  begin
    perform public.create_chat_request('66666666-6666-6666-6666-666666666666');
    raise exception 'FAIL: a blocked member could create a new request';
  exception
    when sqlstate '42501' then null; -- expected: blocked
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Roster permissions
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
do $$
declare
  rows integer;
begin
  select count(*) into rows from public.event_roster('cccccccc-0000-0000-0000-000000000001');
  if rows < 1 then
    raise exception 'FAIL: the assigned host must see the roster';
  end if;
end
$$;

-- A plain member cannot read it.
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
do $$
begin
  begin
    perform public.event_roster('cccccccc-0000-0000-0000-000000000001');
    raise exception 'FAIL: a member read the event roster';
  exception
    when sqlstate '42501' then null; -- expected
  end;
end
$$;

-- A moderator gets reports, not the guest list.
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', false);
do $$
begin
  begin
    perform public.event_roster('cccccccc-0000-0000-0000-000000000001');
    raise exception 'FAIL: a moderator read the event roster';
  exception
    when sqlstate '42501' then null; -- expected
  end;
end
$$;

-- Row level security is evaluated as the calling user, so every predicate a
-- policy references must be executable by `authenticated`. Reading the roster
-- tables directly is exactly what a missing grant would break.
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  rsvps integer;
  mine integer;
  staff_rows integer;
begin
  select count(*) into rsvps
    from public.event_rsvps where event_id = 'cccccccc-0000-0000-0000-000000000001';
  if rsvps < 1 then
    raise exception 'FAIL: the host cannot read event_rsvps through RLS';
  end if;

  select count(*) into staff_rows from public.staff_roles;
  if staff_rows < 1 then
    raise exception 'FAIL: staff cannot read their own staff_roles rows';
  end if;

  select count(*) into mine
    from public.event_attendance where event_id = 'cccccccc-0000-0000-0000-000000000001';
  if mine < 0 then
    raise exception 'FAIL: unreachable';
  end if;
end
$$;
reset role;

-- A member reading the same table sees only their own row, not the roster.
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  visible integer;
begin
  select count(*) into visible
    from public.event_rsvps where event_id = 'cccccccc-0000-0000-0000-000000000001';
  if visible <> 1 then
    raise exception 'FAIL: a member saw % RSVPs on an event, expected only their own', visible;
  end if;
end
$$;
reset role;

-- Host check-in of a walk-in creates attendance and an RSVP.
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
select public.check_in_attendee(
  'cccccccc-0000-0000-0000-000000000001',
  '88888888-8888-8888-8888-888888888888',
  'walk_in'
);

do $$
begin
  if not exists (
    select 1 from public.event_attendance
     where event_id = 'cccccccc-0000-0000-0000-000000000001'
       and user_id = '88888888-8888-8888-8888-888888888888'
       and method = 'walk_in'
  ) then
    raise exception 'FAIL: a walk-in must be recorded as attendance';
  end if;
  if not exists (
    select 1 from public.event_rsvps
     where event_id = 'cccccccc-0000-0000-0000-000000000001'
       and user_id = '88888888-8888-8888-8888-888888888888'
  ) then
    raise exception 'FAIL: a walk-in must appear on the roster';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Suspension
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', false);
select public.set_member_suspension(
  '66666666-6666-6666-6666-666666666666',
  now() + interval '7 days',
  'Repeated no-shows after confirmed RSVPs'
);

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
do $$
begin
  begin
    perform public.claim_event_seat('cccccccc-0000-0000-0000-000000000002');
    raise exception 'FAIL: a suspended member took a seat';
  exception
    when sqlstate '42501' then null; -- expected: account_suspended
  end;
end
$$;

-- The suspended member cannot lift their own suspension through a profile update.
select set_config('role', 'authenticated', false);
update public.profiles
   set suspended_until = null
 where id = '66666666-6666-6666-6666-666666666666';
reset role;

do $$
begin
  if (select suspended_until from public.profiles
       where id = '66666666-6666-6666-6666-666666666666') is null then
    raise exception 'FAIL: a member lifted their own suspension';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Public reading (guest, no session)
-- ---------------------------------------------------------------------------

set role anon;
do $$
declare
  visible integer;
begin
  select count(*) into visible from public.events;
  if visible <> 4 then
    raise exception 'FAIL: guests should see the 4 published public events, saw %', visible;
  end if;

  if exists (select 1 from public.events where id = 'cccccccc-0000-0000-0000-000000000005') then
    raise exception 'FAIL: a draft event is visible to guests';
  end if;
end
$$;
reset role;

-- ---------------------------------------------------------------------------
-- Event reports are accepted and carry evidence
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
insert into public.reports (reporter_id, event_id, reason, details, evidence)
values (
  '77777777-7777-7777-7777-777777777777',
  'cccccccc-0000-0000-0000-000000000001',
  'other', 'The venue was closed when we arrived.', '{"source":"member"}'::jsonb
);
reset role;

do $$
begin
  if not exists (
    select 1 from public.reports
     where event_id = 'cccccccc-0000-0000-0000-000000000001'
       and reporter_id = '77777777-7777-7777-7777-777777777777'
  ) then
    raise exception 'FAIL: an event report was not recorded';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Staff dashboard: drafts, reports, occurrences, metrics
-- ---------------------------------------------------------------------------

-- An assigned host is staff, so they can open the draft to review it before
-- publishing. A member still cannot see it.
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  visible integer;
begin
  select count(*) into visible from public.events
   where id = 'cccccccc-0000-0000-0000-000000000005';
  if visible <> 1 then
    raise exception 'FAIL: staff could not read the draft event (%)', visible;
  end if;
end
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  visible integer;
begin
  select count(*) into visible from public.events
   where id = 'cccccccc-0000-0000-0000-000000000005';
  if visible <> 0 then
    raise exception 'FAIL: a member read a draft event';
  end if;
end
$$;
reset role;

-- A moderator lists reports; that is the whole point of the role.
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  visible integer;
begin
  select count(*) into visible from public.reports;
  if visible < 1 then
    raise exception 'FAIL: a moderator could not list reports';
  end if;
end
$$;
reset role;

-- A member sees only their own reports, not the queue.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  visible integer;
begin
  select count(*) into visible from public.reports;
  if visible <> 0 then
    raise exception 'FAIL: a member listed other people''s reports (%)', visible;
  end if;
end
$$;
reset role;

-- Creating the next occurrence copies the series and starts as a draft.
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  occurrence uuid;
  created public.events%rowtype;
begin
  occurrence := public.create_event_occurrence(
    'bbbbbbbb-0000-0000-0000-000000000001',
    '2026-12-10',
    null,
    'aaaaaaaa-0000-0000-0000-000000000001'
  );

  select * into created from public.events where id = occurrence;

  if created.published then
    raise exception 'FAIL: a new occurrence must start as a draft';
  end if;
  if created.series_id <> 'bbbbbbbb-0000-0000-0000-000000000001' then
    raise exception 'FAIL: the occurrence lost its series link';
  end if;
  if created.capacity <> 2 then
    raise exception 'FAIL: the occurrence should inherit default capacity, got %', created.capacity;
  end if;
  if extract(hour from created.starts_at at time zone 'America/Santo_Domingo') <> 19 then
    raise exception 'FAIL: the occurrence time was not built in the series timezone';
  end if;
  if created.ends_at - created.starts_at <> interval '2 hours' then
    raise exception 'FAIL: the occurrence duration is wrong';
  end if;
  if created.public_slug is null then
    raise exception 'FAIL: the occurrence has no public slug';
  end if;
end
$$;

-- The same date twice must not silently create a second event.
do $$
begin
  begin
    perform public.create_event_occurrence(
      'bbbbbbbb-0000-0000-0000-000000000001',
      '2026-12-10',
      null,
      'aaaaaaaa-0000-0000-0000-000000000001'
    );
    raise exception 'FAIL: a duplicate occurrence was created';
  exception
    when unique_violation then null; -- expected
  end;
end
$$;
reset role;

-- A member cannot schedule anything.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
begin
  begin
    perform public.create_event_occurrence(
      'bbbbbbbb-0000-0000-0000-000000000001',
      '2026-12-17',
      null,
      'aaaaaaaa-0000-0000-0000-000000000001'
    );
    raise exception 'FAIL: a member created an event occurrence';
  exception
    when insufficient_privilege then null; -- expected: not_staff
  end;
end
$$;
reset role;

-- Reporting is staff-only, and returns a row per format/language segment.
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', false);
do $$
declare
  segments integer;
begin
  select count(*) into segments
    from public.pilot_metrics(now() - interval '60 days', now() + interval '60 days');
  if segments < 1 then
    raise exception 'FAIL: pilot_metrics returned no segments';
  end if;
end
$$;

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
do $$
begin
  begin
    perform * from public.pilot_metrics();
    raise exception 'FAIL: a member read pilot metrics';
  exception
    when insufficient_privilege then null; -- expected: not_staff
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- Staff communications: announce_to_event + staff_outbox
--
-- The outbox is per-recipient and members can only read their own rows, so the
-- dashboard reads it through staff_outbox(). Announcing fans out one row per
-- recipient in their own interface language, stamped with a shared
-- broadcast_id.
-- ---------------------------------------------------------------------------

insert into public.events (id, title_es, title_en, starts_at, ends_at, location_name, area,
                           capacity, published, venue_id, format, languages, cost_dop, created_by)
values (
  'cccccccc-0000-0000-0000-000000000006', 'Anuncio', 'Announcement',
  now() + interval '4 days', now() + interval '4 days 2 hours',
  'Cafe Punta Cana', 'Bávaro', 10, true,
  'aaaaaaaa-0000-0000-0000-000000000001', 'networking', array['es','en'], 0,
  '22222222-2222-2222-2222-222222222222'
);

insert into public.event_rsvps (event_id, user_id) values
  ('cccccccc-0000-0000-0000-000000000006', '55555555-5555-5555-5555-555555555555'),
  ('cccccccc-0000-0000-0000-000000000006', '66666666-6666-6666-6666-666666666666');
insert into public.event_waitlist (event_id, user_id)
values ('cccccccc-0000-0000-0000-000000000006', '77777777-7777-7777-7777-777777777777');

-- Bruno's interface is English, so his copy of the announcement is English.
update public.profiles set locale = 'en' where id = '66666666-6666-6666-6666-666666666666';

-- A member can neither announce nor read the outbox.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
begin
  begin
    perform * from public.staff_outbox();
    raise exception 'FAIL: a member read the staff outbox';
  exception
    when insufficient_privilege then null; -- expected: not_staff
  end;
  begin
    perform public.announce_to_event(
      'cccccccc-0000-0000-0000-000000000006', 'x', 'x', 'y', 'y');
    raise exception 'FAIL: a member announced to an event';
  exception
    when insufficient_privilege then null; -- expected: not_event_staff
  end;
end
$$;
reset role;

-- A moderator is staff, but runs no event: the outbox shows them nothing.
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  visible integer;
begin
  select count(*) into visible from public.staff_outbox();
  if visible <> 0 then
    raise exception 'FAIL: a moderator read another event''s outbox (%)', visible;
  end if;
end
$$;
reset role;

-- A host who is not assigned to this event cannot announce to it.
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
begin
  begin
    perform public.announce_to_event(
      'cccccccc-0000-0000-0000-000000000006', 'x', 'x', 'y', 'y');
    raise exception 'FAIL: an unassigned host announced to an event';
  exception
    when insufficient_privilege then null; -- expected: not_event_staff
  end;
end
$$;
reset role;

-- The organizer announces. Three recipients: two reservations and one
-- waitlisted member, each in their own locale.
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
declare
  sent integer;
  batch record;
begin
  sent := public.announce_to_event(
    'cccccccc-0000-0000-0000-000000000006',
    'Cambio de mesa',
    'Table change',
    'Nos vemos en la terraza.',
    'See you at the terrace.'
  );

  if sent <> 3 then
    raise exception 'FAIL: the announcement reached % recipients, expected 3', sent;
  end if;

  -- One fan-out is one line in the dashboard's outbox view. (The raw table
  -- itself stays invisible: RLS shows a member only their own rows, and staff
  -- read through this RPC.)
  if (select count(*) from public.staff_outbox(
        'cccccccc-0000-0000-0000-000000000006')) <> 1 then
    raise exception 'FAIL: staff_outbox did not group the broadcast into one row';
  end if;

  select * into batch from public.staff_outbox(
    'cccccccc-0000-0000-0000-000000000006');
  if batch.recipients <> 3 or batch.pending <> 3 or batch.failed <> 0 then
    raise exception 'FAIL: grouped delivery state is wrong (%/%/%)',
      batch.recipients, batch.pending, batch.failed;
  end if;
  if batch.payload->>'title_en' <> 'Table change'
     or batch.payload->>'body_es' <> 'Nos vemos en la terraza.' then
    raise exception 'FAIL: the grouped payload lost the message text';
  end if;
  if batch.event_title_en <> 'Announcement' then
    raise exception 'FAIL: the grouped row lost the event title';
  end if;

  -- An empty announcement is refused, and announces nothing.
  begin
    perform public.announce_to_event(
      'cccccccc-0000-0000-0000-000000000006', '', '', '   ', '');
    raise exception 'FAIL: an empty announcement was accepted';
  exception
    when others then
      if sqlerrm not like 'announcement_empty%' then
        raise exception 'FAIL: empty announcement failed with %', sqlerrm;
      end if;
  end;

  -- An unknown event is refused.
  begin
    perform public.announce_to_event(
      'cccccccc-0000-0000-0000-000000000099', 'x', 'x', 'y', 'y');
    raise exception 'FAIL: announced to a nonexistent event';
  exception
    when others then
      if sqlerrm not like 'event_not_found%' then
        raise exception 'FAIL: unknown event failed with %', sqlerrm;
      end if;
  end;

  -- An event nobody has joined has no one to announce to; that is a zero, not
  -- an error, and it writes nothing.
  sent := public.announce_to_event(
    'cccccccc-0000-0000-0000-000000000005', 'Hola', 'Hello', 'Cuerpo', 'Body');
  if sent <> 0 then
    raise exception 'FAIL: announcing to an empty event reached % people', sent;
  end if;
end
$$;
reset role;

-- Raw-table checks run as the owner of the database, outside RLS — the same
-- way the delivery worker will see the queue.
do $$
declare
  batch_count integer;
  distinct_ids integer;
  sample_id uuid;
  locales text;
  empty integer;
  detail jsonb;
begin
  select count(*), count(distinct broadcast_id),
         (select broadcast_id from public.notification_outbox
           where event_id = 'cccccccc-0000-0000-0000-000000000006'
             and kind = 'event_announcement'
           limit 1)
    into batch_count, distinct_ids, sample_id
    from public.notification_outbox
   where event_id = 'cccccccc-0000-0000-0000-000000000006'
     and kind = 'event_announcement';
  if batch_count <> 3 or distinct_ids <> 1 or sample_id is null then
    raise exception 'FAIL: the fan-out did not share one broadcast_id (% rows, % ids)', batch_count, distinct_ids;
  end if;

  select string_agg(locale, ',' order by locale) into locales
    from public.notification_outbox
   where broadcast_id = sample_id;
  if locales <> 'en,es,es' then
    raise exception 'FAIL: locales were not per recipient, got %', locales;
  end if;

  select count(*) into empty
    from public.notification_outbox
   where event_id = 'cccccccc-0000-0000-0000-000000000005';
  if empty <> 0 then
    raise exception 'FAIL: an announcement with no audience wrote % rows', empty;
  end if;

  -- The audit trail recorded the fan-out with its recipient count.
  select jsonb_agg(a.detail) into detail
    from public.audit_log a
   where a.action = 'event.announced'
     and a.target_id = 'cccccccc-0000-0000-0000-000000000006';
  if detail is null then
    raise exception 'FAIL: the announcement left no audit row';
  end if;
  if (select count(*) from jsonb_array_elements(detail) e
       where e->>'recipients' = '3') <> 1 then
    raise exception 'FAIL: the audit row lost the recipient count';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Notification dispatch
--
-- The queue is drained by a worker with the service role. What must hold: a
-- member can never claim or finish anything; two workers never get the same
-- row; a failed send returns to the queue with backoff and is parked once the
-- attempts are spent; a permanently undeliverable row is kept as 'skipped'
-- rather than retried forever; and a preview never takes a lease.
-- ---------------------------------------------------------------------------

-- A member is refused at the grant, not at a role check inside the function.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
begin
  begin
    perform count(*) from public.claim_notifications(5, 'intruder');
    raise exception 'FAIL: a member was allowed to claim the outbox';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.finish_notification('00000000-0000-4000-8000-000000000000', 'sent');
    raise exception 'FAIL: a member was allowed to finish a notification';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

reset role;

do $$
declare
  queued integer;
  first_batch public.notification_dispatch[];
  second_batch public.notification_dispatch[];
  preview_count integer;
  target uuid;
  state_after public.notification_outbox%rowtype;
  leased integer;
begin
  select count(*) into queued
    from public.notification_outbox
   where state = 'pending';

  if queued < 5 then
    raise exception 'FAIL: only % rows are queued; the dispatch assertions need at least 5', queued;
  end if;

  -- A preview must not take a lease: the row it shows is still claimable.
  select count(*) into preview_count from public.preview_notifications(50);
  if preview_count <> queued then
    raise exception 'FAIL: preview showed % of % due rows', preview_count, queued;
  end if;
  if (select count(*) from public.notification_outbox
       where state = 'pending' and locked_until is not null) <> 0 then
    raise exception 'FAIL: preview_notifications took a lease';
  end if;

  -- One worker claims; a second worker must see none of those rows.
  select array_agg(b) into first_batch from public.claim_notifications(50, 'worker-a') b;
  if coalesce(array_length(first_batch, 1), 0) <> queued then
    raise exception 'FAIL: the first worker claimed % of %', coalesce(array_length(first_batch, 1), 0), queued;
  end if;

  select array_agg(b) into second_batch from public.claim_notifications(50, 'worker-b') b;
  if coalesce(array_length(second_batch, 1), 0) <> 0 then
    raise exception 'FAIL: a second worker claimed % leased rows', array_length(second_batch, 1);
  end if;

  -- Claiming counted the attempt and leased the row to the worker that took it.
  select * into state_after
    from public.notification_outbox
   where id = first_batch[1].id;
  if state_after.attempts <> 1 then
    raise exception 'FAIL: claim did not count an attempt (attempts=%)', state_after.attempts;
  end if;
  if state_after.locked_until is null or state_after.locked_by <> 'worker-a' then
    raise exception 'FAIL: claim did not lease the row to its worker';
  end if;

  -- A send that fails goes back to the queue, but not immediately.
  target := first_batch[1].id;
  perform public.finish_notification(target, 'failed', 'smtp 421');
  select * into state_after from public.notification_outbox where id = target;
  if state_after.state <> 'pending' then
    raise exception 'FAIL: a failed send left the queue (state=%)', state_after.state;
  end if;
  if state_after.last_error <> 'smtp 421' then
    raise exception 'FAIL: the failure reason was not recorded';
  end if;
  if state_after.locked_until <= now() then
    raise exception 'FAIL: a failed send was retried immediately instead of backing off';
  end if;

  -- A send that succeeds is done: no lease, a timestamp, no error.
  target := first_batch[2].id;
  perform public.finish_notification(target, 'sent');
  select * into state_after from public.notification_outbox where id = target;
  if state_after.state <> 'sent' or state_after.sent_at is null
     or state_after.locked_until is not null or state_after.last_error is not null then
    raise exception 'FAIL: a delivered row was not closed cleanly';
  end if;

  -- An undeliverable row is skipped, not retried and not silently dropped.
  target := first_batch[3].id;
  perform public.finish_notification(target, 'skipped', 'no_email');
  select * into state_after from public.notification_outbox where id = target;
  if state_after.state <> 'skipped' or state_after.last_error <> 'no_email' then
    raise exception 'FAIL: a skipped row was not recorded with its reason';
  end if;

  -- Attempts are spent: the next failure parks the row instead of cycling.
  target := first_batch[4].id;
  update public.notification_outbox
     set attempts = public.notification_max_attempts(),
         locked_until = null
   where id = target;
  perform public.finish_notification(target, 'failed', 'mailbox full');
  select * into state_after from public.notification_outbox where id = target;
  if state_after.state <> 'failed' then
    raise exception 'FAIL: an exhausted row stayed in the queue (state=%)', state_after.state;
  end if;

  -- A parked or delivered row is never claimable again.
  select count(*) into leased
    from public.claim_notifications(200, 'worker-c') b
   where b.id in (first_batch[2].id, first_batch[4].id);
  if leased <> 0 then
    raise exception 'FAIL: a finished row was handed to a worker again';
  end if;

  -- An expired lease is recoverable: a worker that died must not strand a row.
  target := first_batch[5].id;
  update public.notification_outbox
     set locked_until = now() - interval '1 minute', attempts = 1
   where id = target;
  select count(*) into leased
    from public.claim_notifications(200, 'worker-d') b
   where b.id = target;
  if leased <> 1 then
    raise exception 'FAIL: a row with an expired lease was not reclaimed';
  end if;

  -- An unknown outcome is refused rather than quietly treated as a retry.
  begin
    perform public.finish_notification(target, 'nonsense');
    raise exception 'FAIL: an unknown outcome was accepted';
  exception
    when sqlstate '22023' then null;
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- 24-hour reminders
--
-- `enqueue_due_reminders()` is what the worker calls before it drains. What
-- must hold: only seated members of an event starting within 24 hours are
-- reminded; a second run adds nothing; the waitlist is not reminded; and a
-- cancelled, unpublished or distant event produces no reminder at all.
-- ---------------------------------------------------------------------------

-- A member cannot enqueue reminders either — the grant is service_role only.
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
begin
  begin
    perform public.enqueue_due_reminders();
    raise exception 'FAIL: a member was allowed to enqueue reminders';
  exception
    when insufficient_privilege then null;
  end;
end
$$;
reset role;

do $$
declare
  near_event uuid := 'eeeeeeee-0000-4000-8000-000000000001';
  far_event uuid := 'eeeeeeee-0000-4000-8000-000000000002';
  cancelled_event uuid := 'eeeeeeee-0000-4000-8000-000000000003';
  draft_event uuid := 'eeeeeeee-0000-4000-8000-000000000004';
  first_run integer;
  second_run integer;
  reminder_rows integer;
  locales text;
begin
  insert into public.events (id, title_es, title_en, starts_at, ends_at, capacity, published, cancelled_at)
  values
    (near_event, 'Cerca', 'Near', now() + interval '12 hours', now() + interval '14 hours', 10, true, null),
    (far_event, 'Lejos', 'Far', now() + interval '48 hours', now() + interval '50 hours', 10, true, null),
    (cancelled_event, 'Cancelado', 'Cancelled', now() + interval '12 hours', now() + interval '14 hours', 10, true, now()),
    (draft_event, 'Borrador', 'Draft', now() + interval '12 hours', now() + interval '14 hours', 10, false, null)
  on conflict (id) do nothing;

  -- Carla writes Spanish, Bruno writes English: the reminder must follow each
  -- recipient's own locale, not the event's or the sender's.
  insert into public.event_rsvps (event_id, user_id) values
    (near_event, '77777777-7777-7777-7777-777777777777'),
    (near_event, '66666666-6666-6666-6666-666666666666'),
    (far_event, '77777777-7777-7777-7777-777777777777'),
    (cancelled_event, '77777777-7777-7777-7777-777777777777'),
    (draft_event, '77777777-7777-7777-7777-777777777777')
  on conflict do nothing;

  -- On the waitlist, not seated: must not be told the meetup is coming up.
  insert into public.event_waitlist (event_id, user_id) values
    (near_event, '11111111-1111-1111-1111-111111111111')
  on conflict do nothing;

  first_run := public.enqueue_due_reminders();
  if first_run <> 2 then
    raise exception 'FAIL: the first run enqueued % reminders, expected the 2 seated members of the near event', first_run;
  end if;

  -- A worker that runs every ten minutes must not send the same reminder twice.
  second_run := public.enqueue_due_reminders();
  if second_run <> 0 then
    raise exception 'FAIL: a second run enqueued % duplicate reminders', second_run;
  end if;

  select count(*), string_agg(locale, ',' order by locale)
    into reminder_rows, locales
    from public.notification_outbox
   where kind = 'event_reminder'
     and event_id = near_event;
  if reminder_rows <> 2 then
    raise exception 'FAIL: the near event has % reminders, expected 2', reminder_rows;
  end if;
  if locales <> 'en,es' then
    raise exception 'FAIL: reminders were not written in each recipient''s locale (got %)', locales;
  end if;

  if exists (
    select 1 from public.notification_outbox
     where kind = 'event_reminder'
       and event_id = near_event
       and user_id = '11111111-1111-1111-1111-111111111111'
  ) then
    raise exception 'FAIL: a waitlisted member was reminded';
  end if;

  if exists (
    select 1 from public.notification_outbox
     where kind = 'event_reminder'
       and event_id in (far_event, cancelled_event, draft_event)
  ) then
    raise exception 'FAIL: a reminder was queued for an event that is not due, cancelled, or unpublished';
  end if;

  if exists (
    select 1 from public.notification_outbox
     where kind = 'event_reminder' and state <> 'pending'
  ) then
    raise exception 'FAIL: reminders did not enter the queue as pending';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- The waitlist hold window
--
-- A promotion is not a confirmation. The seat is held, the member is asked, and
-- if no answer comes a sweep frees the seat and gives it to the next person.
-- What must hold: the hold is created and announced with its deadline, a held
-- seat still occupies capacity, only the holder can answer it, expiry does not
-- put them back in the queue, and a promotion too close to the start is given
-- outright instead of held.
-- ---------------------------------------------------------------------------

-- A member cannot run the sweep: it moves seats, so it is service_role only.
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
select set_config('role', 'authenticated', false);
do $$
begin
  begin
    perform public.expire_waitlist_holds();
    raise exception 'FAIL: a member was allowed to run the hold sweep';
  exception
    when insufficient_privilege then null;
  end;
end
$$;
reset role;

do $$
declare
  hold_event uuid := 'dddddddd-0000-4000-8000-000000000001';
  near_event uuid := 'dddddddd-0000-4000-8000-000000000002';
  rem_event uuid := 'dddddddd-0000-4000-8000-000000000003';
  ana uuid := '55555555-5555-5555-5555-555555555555';
  bruno uuid := '66666666-6666-6666-6666-666666666666';
  carla uuid := '77777777-7777-7777-7777-777777777777';
  diego uuid := '88888888-8888-8888-8888-888888888888';
  deadline timestamptz;
  definitive jsonb;
  swept integer;
begin
  insert into public.events (id, title_es, title_en, starts_at, ends_at, capacity, published, created_by)
  values
    (hold_event, 'Con espera', 'With a hold', now() + interval '5 days', now() + interval '5 days 2 hours', 1, true, '22222222-2222-2222-2222-222222222222'),
    (near_event, 'Cerca del inicio', 'About to start', now() + interval '1 hour', now() + interval '3 hours', 1, true, '22222222-2222-2222-2222-222222222222'),
    (rem_event, 'Recordatorio', 'Reminder', now() + interval '12 hours', now() + interval '14 hours', 3, true, '22222222-2222-2222-2222-222222222222')
  on conflict (id) do nothing;

  -- Ana holds the only seat on the hold event; Carla and Diego queue behind her.
  insert into public.event_rsvps (event_id, user_id) values (hold_event, ana);
  insert into public.event_waitlist (event_id, user_id) values (hold_event, carla), (hold_event, diego);
end
$$;

-- Ana gives up the seat: Carla is promoted with a hold, not a confirmation.
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
select public.cancel_event_rsvp('dddddddd-0000-4000-8000-000000000001');

do $$
declare
  carla uuid := '77777777-7777-7777-7777-777777777777';
  diego uuid := '88888888-8888-8888-8888-888888888888';
  hold_event uuid := 'dddddddd-0000-4000-8000-000000000001';
  deadline timestamptz;
  promo_payload jsonb;
begin
  select hold_expires_at into deadline
    from public.event_rsvps
   where event_id = hold_event and user_id = carla;

  if deadline is null then
    raise exception 'FAIL: a promotion 5 days out must come with a hold, not a confirmed seat';
  end if;

  if deadline < now() + interval '11 hours' or deadline > now() + interval '13 hours' then
    raise exception 'FAIL: the hold should be the 12 hour window (got %)', deadline;
  end if;

  select payload into promo_payload
    from public.notification_outbox
   where event_id = hold_event and user_id = carla and kind = 'waitlist_promoted';

  if promo_payload is null then
    raise exception 'FAIL: the promotion must be announced';
  end if;
  if promo_payload->>'definitive' <> 'false' then
    raise exception 'FAIL: a held promotion must say it is not definitive (payload %)', promo_payload;
  end if;

  -- The held seat occupies capacity, so the next in line waits.
  if exists (select 1 from public.event_rsvps where event_id = hold_event and user_id = diego) then
    raise exception 'FAIL: a held seat must count against capacity';
  end if;
  if (select rsvp_count from public.events where id = hold_event) <> 1 then
    raise exception 'FAIL: rsvp_count must count the held seat';
  end if;
end
$$;

-- Only the holder can answer a hold.
select set_config('request.jwt.claims', '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated"}', false);
do $$
begin
  begin
    perform public.confirm_event_seat('dddddddd-0000-4000-8000-000000000001');
    raise exception 'FAIL: a member confirmed a seat they were not holding';
  exception
    when sqlstate '22023' then null;
  end;
end
$$;

-- Carla answers it: the hold becomes an ordinary confirmed seat.
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated"}', false);
do $$
begin
  perform public.confirm_event_seat('dddddddd-0000-4000-8000-000000000001');

  if exists (
    select 1 from public.event_rsvps
     where event_id = 'dddddddd-0000-4000-8000-000000000001'
       and user_id = '77777777-7777-7777-7777-777777777777'
       and hold_expires_at is not null
  ) then
    raise exception 'FAIL: confirming must clear the hold';
  end if;

  begin
    perform public.confirm_event_seat('dddddddd-0000-4000-8000-000000000001');
    raise exception 'FAIL: confirming twice must be refused, not silently accepted';
  exception
    when sqlstate '22023' then null;
  end;
end
$$;

-- Now let a hold run out: the sweep frees the seat, tells the member, and hands
-- it to the next person — without putting the member back in the queue.
do $$
declare
  carla uuid := '77777777-7777-7777-7777-777777777777';
  diego uuid := '88888888-8888-8888-8888-888888888888';
  hold_event uuid := 'dddddddd-0000-4000-8000-000000000001';
  swept integer;
begin
  update public.event_rsvps
     set hold_expires_at = now() - interval '1 minute'
   where event_id = hold_event and user_id = carla;

  if public.expire_waitlist_holds() <> 1 then
    raise exception 'FAIL: the sweep must report exactly one expired hold';
  end if;

  if exists (select 1 from public.event_rsvps where event_id = hold_event and user_id = carla) then
    raise exception 'FAIL: an expired hold must lose the seat';
  end if;

  if exists (select 1 from public.event_waitlist where event_id = hold_event and user_id = carla) then
    raise exception 'FAIL: an expired hold must not silently requeue the member';
  end if;

  if not exists (
    select 1 from public.notification_outbox
     where event_id = hold_event and user_id = carla and kind = 'waitlist_expired'
  ) then
    raise exception 'FAIL: an expired hold must be announced';
  end if;

  -- The seat went to the next person in line, held the same way.
  if not exists (
    select 1 from public.event_rsvps
     where event_id = hold_event and user_id = diego and hold_expires_at is not null
  ) then
    raise exception 'FAIL: the freed seat must be offered to the next person with a hold';
  end if;

  if (select rsvp_count from public.events where id = hold_event) <> 1 then
    raise exception 'FAIL: rsvp_count drifted after the sweep';
  end if;

  -- A second sweep has nothing left to do.
  swept := public.expire_waitlist_holds();
  if swept <> 0 then
    raise exception 'FAIL: a second sweep expired % holds', swept;
  end if;
end
$$;

-- A promotion inside two hours of the start carries no hold: there is no time
-- for a second round, so the seat is given outright.
do $$
declare
  near_event uuid := 'dddddddd-0000-4000-8000-000000000002';
  ana uuid := '55555555-5555-5555-5555-555555555555';
  carla uuid := '77777777-7777-7777-7777-777777777777';
  bruno uuid := '66666666-6666-6666-6666-666666666666';
  promo_payload jsonb;
begin
  -- A free seat an hour before the start: the queue moves, but there is no time
  -- for a second round, so the seat is given outright.
  insert into public.event_waitlist (event_id, user_id) values (near_event, carla);

  perform public.promote_waitlist(near_event);

  if exists (
    select 1 from public.event_rsvps
     where event_id = near_event and user_id = carla and hold_expires_at is not null
  ) then
    raise exception 'FAIL: a promotion an hour before the meetup must not be held';
  end if;

  select payload into promo_payload
    from public.notification_outbox
   where event_id = near_event and user_id = carla and kind = 'waitlist_promoted';
  if promo_payload->>'definitive' is distinct from 'true' then
    raise exception 'FAIL: a near-event promotion must be announced as definitive (payload %)', promo_payload;
  end if;
end
$$;

-- A held seat is not a confirmation, so it does not earn a 24 hour reminder.
do $$
declare
  rem_event uuid := 'dddddddd-0000-4000-8000-000000000003';
  ana uuid := '55555555-5555-5555-5555-555555555555';
  bruno uuid := '66666666-6666-6666-6666-666666666666';
begin
  insert into public.event_rsvps (event_id, user_id, hold_expires_at)
  values (rem_event, ana, now() + interval '6 hours'),
         (rem_event, bruno, null);

  perform public.enqueue_due_reminders();

  if exists (
    select 1 from public.notification_outbox
     where event_id = rem_event and user_id = ana and kind = 'event_reminder'
  ) then
    raise exception 'FAIL: a held seat must not be reminded as though it were confirmed';
  end if;

  if not exists (
    select 1 from public.notification_outbox
     where event_id = rem_event and user_id = bruno and kind = 'event_reminder'
  ) then
    raise exception 'FAIL: a confirmed seat in the window must still be reminded';
  end if;
end
$$;

select 'verify-meetups: all assertions passed' as result;
