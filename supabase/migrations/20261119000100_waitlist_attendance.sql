-- NómadaLingo 2.0 — waitlist, attendance, opt-ins, notifications
--
-- The lifecycle after discovery: reserve a seat, wait for one, show up, and opt
-- in to being introduced to the people who were there.
--
-- Concurrency contract (the part the client cannot be trusted with):
--   * every seat decision locks the event row first, so two members racing for
--     the final seat are serialised and capacity can never be exceeded;
--   * cancelling an RSVP promotes exactly one waitlisted member, in the same
--     transaction, so a seat is never left idle or handed out twice.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'attendance_method') then
    create type public.attendance_method as enum ('host', 'self', 'walk_in');
  end if;
  if not exists (select 1 from pg_type where typname = 'notification_kind') then
    create type public.notification_kind as enum (
      'rsvp_confirmed', 'waitlist_joined', 'waitlist_promoted', 'waitlist_expired',
      'event_reminder', 'event_updated', 'event_cancelled', 'introduction'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'notification_state') then
    create type public.notification_state as enum ('pending', 'sent', 'failed', 'skipped');
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- First come, first served. `id` is a monotonic sequence so promotion order is
-- exact even when several people join inside the same microsecond.
create table if not exists public.event_waitlist (
  id bigint generated always as identity,
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_waitlist_order_idx on public.event_waitlist (event_id, id);
create index if not exists event_waitlist_user_idx on public.event_waitlist (user_id);

-- Who actually turned up. Deliberately independent of event_rsvps: a walk-in
-- has attendance without an RSVP, and pilot metrics count check-ins.
create table if not exists public.event_attendance (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  checked_in_by uuid references public.profiles (id) on delete set null,
  method public.attendance_method not null default 'host',
  primary key (event_id, user_id)
);

create index if not exists event_attendance_user_idx on public.event_attendance (user_id, checked_in_at desc);
create index if not exists event_attendance_event_idx on public.event_attendance (event_id, checked_in_at);

-- Post-event discoverability. Opting in is per event, revocable, and only
-- possible for someone who actually attended.
create table if not exists public.event_optins (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  discoverable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- Every outbound message is a row: the dashboard can show delivery state, and a
-- failed send is visible instead of silent. A worker drains `pending` rows.
create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  kind public.notification_kind not null,
  event_id uuid references public.events (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  locale text not null default 'es' check (locale in ('es', 'en')),
  payload jsonb not null default '{}'::jsonb,
  state public.notification_state not null default 'pending',
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists notification_outbox_pending_idx
  on public.notification_outbox (state, created_at)
  where state = 'pending';
create index if not exists notification_outbox_event_idx on public.notification_outbox (event_id, created_at desc);

-- Interface language, so reminders and promotions go out in the member's own
-- language. Independent of the event's session languages.
alter table public.profiles
  add column if not exists locale text not null default 'es' check (locale in ('es', 'en'));

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_notification(
  target_kind public.notification_kind,
  target_event_id uuid,
  target_user_id uuid,
  extra jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  member_locale text;
begin
  if target_user_id is null then
    return;
  end if;

  select coalesce(p.locale, 'es') into member_locale
    from public.profiles p
   where p.id = target_user_id;

  insert into public.notification_outbox (kind, event_id, user_id, locale, payload)
  values (target_kind, target_event_id, target_user_id, coalesce(member_locale, 'es'), extra);
end;
$$;

-- Promotes the next waitlisted member if a seat is free. Must be called inside a
-- transaction that already holds the event row lock (claim/cancel/capacity).
create or replace function public.promote_waitlist(target_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  event_row public.events;
  current_count integer;
  next_user uuid;
begin
  select * into event_row from public.events where id = target_event_id;
  if event_row.id is null then
    return null;
  end if;
  if event_row.cancelled_at is not null or event_row.ends_at < now() then
    return null;
  end if;

  loop
    select count(*) into current_count
      from public.event_rsvps r
     where r.event_id = target_event_id;

    exit when current_count >= event_row.capacity;

    select w.user_id into next_user
      from public.event_waitlist w
     where w.event_id = target_event_id
     order by w.id
     limit 1;

    exit when next_user is null;

    delete from public.event_waitlist w
     where w.event_id = target_event_id and w.user_id = next_user;

    insert into public.event_rsvps (event_id, user_id)
    values (target_event_id, next_user)
    on conflict do nothing;

    perform public.enqueue_notification('waitlist_promoted', target_event_id, next_user);

    return next_user;
  end loop;

  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Member RPCs
-- ---------------------------------------------------------------------------

-- Defined here so the seat decision always runs the same guard. The moderation
-- migration replaces this function to also refuse suspended accounts.
create or replace function public.assert_can_rsvp()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
end;
$$;

-- One call, one atomic answer: 'confirmed' or 'waitlisted'. The client never has
-- to decide which one applies, so it cannot race itself.
create or replace function public.claim_event_seat(target_event_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  event_row public.events;
  current_count integer;
begin
  perform public.assert_can_rsvp();

  select * into event_row from public.events where id = target_event_id for update;

  if event_row.id is null or not event_row.published then
    raise exception 'event_not_found' using errcode = '22023';
  end if;
  if event_row.cancelled_at is not null then
    raise exception 'event_cancelled' using errcode = '22023';
  end if;
  if event_row.ends_at < now() then
    raise exception 'event_finished' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.event_rsvps
     where event_id = target_event_id and user_id = auth.uid()
  ) then
    return 'confirmed';
  end if;

  select count(*) into current_count
    from public.event_rsvps r
   where r.event_id = target_event_id;

  if current_count < event_row.capacity then
    insert into public.event_rsvps (event_id, user_id)
    values (target_event_id, auth.uid())
    on conflict do nothing;

    delete from public.event_waitlist
     where event_id = target_event_id and user_id = auth.uid();

    perform public.enqueue_notification('rsvp_confirmed', target_event_id, auth.uid());
    return 'confirmed';
  end if;

  insert into public.event_waitlist (event_id, user_id)
  values (target_event_id, auth.uid())
  on conflict do nothing;

  perform public.enqueue_notification('waitlist_joined', target_event_id, auth.uid());
  return 'waitlisted';
end;
$$;

create or replace function public.leave_event_waitlist(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  delete from public.event_waitlist
   where event_id = target_event_id and user_id = auth.uid();
end;
$$;

-- Cancel and promote in one transaction. The event row lock is what stops two
-- concurrent cancellations from promoting two people into one seat.
create or replace function public.cancel_event_rsvp(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  perform 1 from public.events where id = target_event_id for update;

  delete from public.event_rsvps
   where event_id = target_event_id and user_id = auth.uid();

  if found then
    perform public.promote_waitlist(target_event_id);
  end if;
end;
$$;

-- 1.0 kept `join_event` raising `event_full`. Preserve that contract for the
-- shipped client, but refuse a cancelled event and take the same lock.
create or replace function public.join_event(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  status text;
begin
  status := public.claim_event_seat(target_event_id);

  if status <> 'confirmed' then
    raise exception 'event_full' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.waitlist_position(target_event_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  mine_id bigint;
begin
  select w.id into mine_id
    from public.event_waitlist w
   where w.event_id = target_event_id and w.user_id = auth.uid();

  if mine_id is null then
    return null;
  end if;

  return (
    select count(*)::integer
      from public.event_waitlist w
     where w.event_id = target_event_id and w.id <= mine_id
  );
end;
$$;

-- Opting in to introductions after attending.
create or replace function public.set_event_optin(target_event_id uuid, target_discoverable boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.event_attendance a
     where a.event_id = target_event_id and a.user_id = auth.uid()
  ) then
    raise exception 'not_an_attendee' using errcode = '42501';
  end if;

  insert into public.event_optins (event_id, user_id, discoverable)
  values (target_event_id, auth.uid(), target_discoverable)
  on conflict (event_id, user_id)
  do update set discoverable = excluded.discoverable, updated_at = now();
end;
$$;

-- Who you can be introduced to: only people who attended the same event, only
-- those who opted in, and never someone you blocked or who blocked you.
create or replace function public.event_met_attendees(target_event_id uuid)
returns table (
  user_id uuid,
  display_name text,
  spoken_languages text[],
  learning_languages text[],
  learning_level public.language_level,
  bio text
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1
      from public.event_attendance a
      join public.event_optins o
        on o.event_id = a.event_id and o.user_id = a.user_id
     where a.event_id = target_event_id
       and a.user_id = auth.uid()
       and o.discoverable
  ) then
    raise exception 'not_discoverable' using errcode = '42501';
  end if;

  return query
    select p.id, p.display_name, p.spoken_languages, p.learning_languages, p.learning_level, p.bio
      from public.event_attendance a
      join public.event_optins o
        on o.event_id = a.event_id and o.user_id = a.user_id
      join public.profiles p on p.id = a.user_id
     where a.event_id = target_event_id
       and a.user_id <> auth.uid()
       and o.discoverable
       and not public.profiles_are_blocked(a.user_id)
     order by p.display_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.event_waitlist enable row level security;
alter table public.event_attendance enable row level security;
alter table public.event_optins enable row level security;
alter table public.notification_outbox enable row level security;

-- Waitlist rows are visible to their owner. The roster policy (hosts, staff)
-- arrives with the staff-role migration.
drop policy if exists event_waitlist_select on public.event_waitlist;
create policy event_waitlist_select on public.event_waitlist
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists event_attendance_select on public.event_attendance;
create policy event_attendance_select on public.event_attendance
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists event_optins_select on public.event_optins;
create policy event_optins_select on public.event_optins
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Members see their own outbox rows only; staff tooling reads through RPCs.
drop policy if exists notification_outbox_select on public.notification_outbox;
create policy notification_outbox_select on public.notification_outbox
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Triggers and grants
-- ---------------------------------------------------------------------------

drop trigger if exists event_optins_touch_updated_at on public.event_optins;
create trigger event_optins_touch_updated_at
  before update on public.event_optins
  for each row execute function public.touch_updated_at();

revoke execute on function public.enqueue_notification(public.notification_kind, uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke execute on function public.promote_waitlist(uuid) from public, anon, authenticated;
revoke execute on function public.assert_can_rsvp() from public, anon, authenticated;

grant execute on function public.claim_event_seat(uuid) to authenticated;
grant execute on function public.leave_event_waitlist(uuid) to authenticated;
grant execute on function public.waitlist_position(uuid) to authenticated;
grant execute on function public.set_event_optin(uuid, boolean) to authenticated;
grant execute on function public.event_met_attendees(uuid) to authenticated;
