-- NómadaLingo 2.0 — draining the outbox
--
-- `notification_outbox` already records every message the product decides to
-- send. What it lacked was a way to *send* one safely: nothing marked a row as
-- being worked on, so two workers would have picked up the same row, and a
-- worker that died mid-send would have left it claimable forever.
--
-- The queue contract:
--
--   claim_notifications()  takes a batch with FOR UPDATE SKIP LOCKED, bumps
--                          `attempts`, and sets a 5 minute lease. A row whose
--                          lease has expired is claimable again, so a crashed
--                          worker costs a delay, not a message.
--   finish_notification()  'sent' → done; 'failed' → back to the queue with
--                          growing backoff, parked as 'failed' once attempts
--                          are exhausted; 'skipped' → permanently undeliverable
--                          (no address, event cancelled) and kept as a record
--                          rather than retried forever.
--   preview_notifications() the same rows, read-only and unsent, so an operator
--                          can see exactly what would go out before switching a
--                          sender on.
--
-- All four are service_role only. A member must never be able to mark their own
-- notification as sent, and the dispatch view joins `auth.users` for the
-- address, so the grant is the security boundary.

alter table public.notification_outbox
  add column if not exists locked_until timestamptz,
  add column if not exists locked_by text;

create index if not exists notification_outbox_due_idx
  on public.notification_outbox (created_at)
  where state = 'pending';

-- One place for the retry ceiling: `claim` and `finish` must not disagree about
-- when a row is finished, or a row can be claimable and parked at the same time.
create or replace function public.notification_max_attempts()
returns integer
language sql
immutable
as $$ select 5 $$;

-- What a sender needs to write one message, resolved from the row so the worker
-- does not have to know the schema. `payload` carries the per-kind extras
-- (announcement copy, the new time, the cancellation reason).
do $$
begin
  if not exists (select 1 from pg_type where typname = 'notification_dispatch') then
    create type public.notification_dispatch as (
      id uuid,
      kind public.notification_kind,
      locale text,
      attempts integer,
      payload jsonb,
      user_id uuid,
      member_name text,
      member_email text,
      event_id uuid,
      event_title_es text,
      event_title_en text,
      starts_at timestamptz,
      ends_at timestamptz,
      event_area text,
      location_name text,
      venue_name text,
      venue_area text,
      venue_address text,
      entry_notes_es text,
      entry_notes_en text,
      public_slug text,
      cost_dop numeric,
      cost_note_es text,
      cost_note_en text,
      cancelled_at timestamptz,
      cancel_reason_es text,
      cancel_reason_en text,
      capacity integer,
      rsvp_count integer,
      waitlist_position integer,
      created_at timestamptz
    );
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
         c.created_at
    from public.notification_outbox c
    left join public.profiles p on p.id = c.user_id
    left join auth.users u on u.id = c.user_id
    left join public.events e on e.id = c.event_id
    left join public.venues v on v.id = e.venue_id
    left join public.event_waitlist w
      on w.event_id = c.event_id and w.user_id = c.user_id
   where c.id = any(target_ids)
   order by c.created_at;
$$;

/** What is due, without touching it. Safe to run in production any time. */
create or replace function public.preview_notifications(batch_size integer default 25)
returns setof public.notification_dispatch
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select *
    from public.notification_dispatch_rows(
      array(
        select o.id
          from public.notification_outbox o
         where o.state = 'pending'
           and o.attempts < public.notification_max_attempts()
           and (o.locked_until is null or o.locked_until < now())
         order by o.created_at
         limit greatest(1, least(coalesce(batch_size, 25), 200))
      )
    );
$$;

create or replace function public.claim_notifications(
  batch_size integer default 25,
  worker text default null
)
returns setof public.notification_dispatch
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  claimed uuid[];
begin
  with due as (
    select o.id
      from public.notification_outbox o
     where o.state = 'pending'
       and o.attempts < public.notification_max_attempts()
       and (o.locked_until is null or o.locked_until < now())
     order by o.created_at
     for update skip locked
     limit greatest(1, least(coalesce(batch_size, 25), 200))
  ),
  taken as (
    update public.notification_outbox o
       set attempts = o.attempts + 1,
           locked_until = now() + interval '5 minutes',
           locked_by = coalesce(nullif(worker, ''), 'worker')
      from due
     where o.id = due.id
    returning o.id
  )
  select array_agg(id) into claimed from taken;

  if claimed is null then
    return;
  end if;

  return query select * from public.notification_dispatch_rows(claimed);
end;
$$;

create or replace function public.finish_notification(
  target_id uuid,
  outcome text,
  detail text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  taken integer;
begin
  if outcome not in ('sent', 'failed', 'skipped') then
    raise exception 'invalid_outcome' using errcode = '22023';
  end if;

  select attempts into taken
    from public.notification_outbox
   where id = target_id
   for update;

  if not found then
    raise exception 'notification_not_found' using errcode = '22023';
  end if;

  if outcome = 'sent' then
    update public.notification_outbox
       set state = 'sent',
           sent_at = now(),
           locked_until = null,
           locked_by = null,
           last_error = null
     where id = target_id;

  elsif outcome = 'skipped' then
    -- Permanently undeliverable. Kept, with the reason, so the dashboard can
    -- explain a gap instead of silently retrying for a week.
    update public.notification_outbox
       set state = 'skipped',
           locked_until = null,
           locked_by = null,
           last_error = coalesce(nullif(detail, ''), 'skipped')
     where id = target_id;

  elsif taken >= public.notification_max_attempts() then
    update public.notification_outbox
       set state = 'failed',
           locked_until = null,
           locked_by = null,
           last_error = coalesce(nullif(detail, ''), 'delivery_failed')
     where id = target_id;

  else
    -- Retry later, not immediately: a provider outage should not become five
    -- attempts in five seconds.
    update public.notification_outbox
       set locked_until = now() + make_interval(mins => least(60, greatest(1, taken) * 5)),
           locked_by = null,
           last_error = coalesce(nullif(detail, ''), 'delivery_failed')
     where id = target_id;
  end if;
end;
$$;

revoke execute on function public.notification_dispatch_rows(uuid[]) from public, anon, authenticated;
revoke execute on function public.preview_notifications(integer) from public, anon, authenticated;
revoke execute on function public.claim_notifications(integer, text) from public, anon, authenticated;
revoke execute on function public.finish_notification(uuid, text, text) from public, anon, authenticated;

grant execute on function public.preview_notifications(integer) to service_role;
grant execute on function public.claim_notifications(integer, text) to service_role;
grant execute on function public.finish_notification(uuid, text, text) to service_role;
