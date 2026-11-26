-- NómadaLingo 2.0 — the waitlist hold window
--
-- Promotion used to be final. `promote_waitlist()` moved the next person off the
-- waitlist and straight into a real RSVP, so a seat opened up, went to somebody
-- who never read the email, and stayed empty while the queue behind them waited
-- for nothing. This makes a promotion a *held* seat: twelve hours to confirm it
-- from the app, after which a sweep frees the seat and promotes the next person.
--
-- Three properties matter:
--
--   * A held seat is a real `event_rsvps` row, so it counts against capacity and
--     the same seat can never be handed out twice. What it lacks is the member's
--     confirmation, which `hold_expires_at` non-null records.
--   * A hold is only granted when there is time for it to matter. Inside two
--     hours of the start there is no second round to promote into, so the seat
--     is given outright: a hold that dies at the door is worse than no hold.
--   * Expiry is decided by the sweep, not by the timestamp, so
--     `confirm_event_seat()` succeeds a few minutes late while the seat is still
--     there. A worker that is not running degrades to the old behaviour (seats
--     never expire) instead of to an empty roster.
--
-- Sequencing: apply this together with a running worker
-- (`.github/workflows/notify.yml`). Holds created while nothing sweeps keep
-- their seats forever, exactly as today — but the dashboard counts them as
-- reservations, which would understate conversion until the sweeper runs.

-- ---------------------------------------------------------------------------
-- The hold
-- ---------------------------------------------------------------------------

alter table public.event_rsvps
  add column if not exists hold_expires_at timestamptz;

create index if not exists event_rsvps_hold_idx
  on public.event_rsvps (hold_expires_at)
  where hold_expires_at is not null;

comment on column public.event_rsvps.hold_expires_at is
  'Non-null while the seat is held after a waitlist promotion and the member has not confirmed.';

-- How long a promoted member has. One function, because the sweep, the promote
-- path and the notification copy all have to agree on the answer.
create or replace function public.waitlist_hold_window()
returns interval
language sql
immutable
as $$ select interval '12 hours' $$;

-- The moment the hold ends, or null when the seat is given outright.
create or replace function public.waitlist_hold_deadline(target_starts_at timestamptz)
returns timestamp with time zone
language plpgsql
stable
as $$
declare
  deadline timestamptz;
begin
  if target_starts_at is null then
    return null;
  end if;

  -- Never past the last useful moment: a seat that frees itself two hours before
  -- the meetup can still be taken by the next person on the list.
  deadline := least(now() + public.waitlist_hold_window(), target_starts_at - interval '2 hours');

  if deadline <= now() then
    -- Too close to the start for a second round. Give the seat outright rather
    -- than a hold nobody has time to answer.
    return null;
  end if;

  return deadline;
end;
$$;

-- ---------------------------------------------------------------------------
-- Promotion with a hold
-- ---------------------------------------------------------------------------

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
  deadline timestamptz;
  seated uuid;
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

    deadline := public.waitlist_hold_deadline(event_row.starts_at);

    insert into public.event_rsvps (event_id, user_id, hold_expires_at)
    values (target_event_id, next_user, deadline)
    on conflict do nothing
    returning user_id into seated;

    -- Only announce a seat we actually gave. If the row already existed the
    -- member was already seated, and a "a seat opened up" email would be wrong.
    if seated is not null then
      perform public.enqueue_notification(
        'waitlist_promoted',
        target_event_id,
        next_user,
        jsonb_build_object('definitive', deadline is null)
      );
    end if;

    return next_user;
  end loop;

  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Confirming, and letting go
-- ---------------------------------------------------------------------------

create or replace function public.confirm_event_seat(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.assert_can_rsvp();

  perform 1 from public.events e where e.id = target_event_id for update;

  update public.event_rsvps r
     set hold_expires_at = null
   where r.event_id = target_event_id
     and r.user_id = auth.uid()
     and r.hold_expires_at is not null;

  if not found then
    raise exception 'no_seat_held' using errcode = '22023';
  end if;
end;
$$;

-- Frees every hold that has run out and refills those seats from the queue.
-- Runs from the delivery worker, so a hold is never released by a clock nobody
-- is watching.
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
  -- Holds on a meetup that is over or cancelled can never be confirmed. Clear
  -- them without a word: a cancellation notice already went out, and "your hold
  -- expired" about a cancelled meetup is pure noise.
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
    -- Same order as claim and cancel — event row first, then seats — so this can
    -- never deadlock against a member cancelling at the same instant.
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

    -- Fill whatever that freed. Deliberately left off the waitlist rather than
    -- re-queued: a member who does not answer goes to the back only by choosing
    -- to, and auto-requeueing would promote and expire the last person on a list
    -- forever.
    loop
      exit when public.promote_waitlist(target.event_id) is null;
    end loop;
  end loop;

  return expired_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- Claiming a seat now also confirms a held one
-- ---------------------------------------------------------------------------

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
    -- A held seat is answered by the same intent as claiming one, so a second
    -- tap on "reserve" confirms it instead of leaving it to expire.
    update public.event_rsvps
       set hold_expires_at = null
     where event_id = target_event_id
       and user_id = auth.uid()
       and hold_expires_at is not null;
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

-- ---------------------------------------------------------------------------
-- The dispatch row carries the deadline, so the email can state it
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
      from pg_attribute a
      join pg_type t on t.oid = a.attrelid
     where t.typname = 'notification_dispatch'
       and a.attname = 'hold_expires_at'
       and a.attnum > 0
       and not a.attisdropped
  ) then
    alter type public.notification_dispatch add attribute hold_expires_at timestamptz;
  end if;
end
$$;

create or replace function public.notification_dispatch_rows(target_ids uuid[])
returns setof public.notification_dispatch
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select c.id,
         c.kind,
         c.locale,
         c.attempts,
         c.payload,
         c.user_id,
         p.display_name,
         u.email::text,
         c.event_id,
         e.title_es,
         e.title_en,
         e.starts_at,
         e.ends_at,
         e.area,
         e.location_name,
         v.name,
         v.area,
         v.address,
         v.entry_notes_es,
         v.entry_notes_en,
         e.public_slug,
         e.cost_dop,
         e.cost_note_es,
         e.cost_note_en,
         e.cancelled_at,
         e.cancel_reason_es,
         e.cancel_reason_en,
         e.capacity,
         e.rsvp_count,
         case
           when w.user_id is null then null
           else (
             select count(*)::integer
               from public.event_waitlist other
              where other.event_id = c.event_id
                and (other.created_at, other.user_id) < (w.created_at, w.user_id)
           ) + 1
         end,
         c.created_at,
         holder.hold_expires_at
    from public.notification_outbox c
    left join public.profiles p on p.id = c.user_id
    left join auth.users u on u.id = c.user_id
    left join public.events e on e.id = c.event_id
    left join public.venues v on v.id = e.venue_id
    left join public.event_waitlist w
      on w.event_id = c.event_id and w.user_id = c.user_id
    left join public.event_rsvps holder
      on holder.event_id = c.event_id and holder.user_id = c.user_id
   where c.id = any(target_ids)
   order by c.created_at;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function public.waitlist_hold_window() from public, anon, authenticated;
revoke execute on function public.waitlist_hold_deadline(timestamptz) from public, anon, authenticated;
revoke execute on function public.expire_waitlist_holds() from public, anon, authenticated;

grant execute on function public.confirm_event_seat(uuid) to authenticated;
grant execute on function public.expire_waitlist_holds() to service_role;
