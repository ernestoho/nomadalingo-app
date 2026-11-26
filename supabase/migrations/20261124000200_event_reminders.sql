-- NómadaLingo 2.0 — the 24-hour reminder
--
-- `notification_kind` has carried `event_reminder` since the first meetups
-- migration, but nothing ever enqueued one: members were confirmed, promoted
-- and told about changes, and then heard nothing until they arrived. This adds
-- the enqueue, not a scheduler — the worker calls it at the start of a real
-- run, so reminders ride the same queue and the same copy as everything else.
--
-- Two properties matter:
--
--   * exactly one reminder per member per occurrence. The partial unique index
--     is the guarantee, so a worker that runs every ten minutes (or two that
--     overlap) cannot send the same reminder twice.
--   * the audience is the people holding a seat, not the waitlist. Someone on
--     the waitlist is not coming, and telling them "your meetup is coming up"
--     would be a lie about a seat they do not have. A *held* seat is excluded
--     too (see `20261124000300_waitlist_hold.sql`): it is not confirmed yet, and
--     a reminder would read as though it were.
--
-- The window is `starts_at <= now() + 24 h`, not `= 24 h`: a job that runs every
-- ten minutes would otherwise have a ten-minute window in which to fire and
-- would miss the event on any delay. Anything already started is excluded, and
-- copy that arrives after the meetup ends is skipped by the worker's
-- `event_past` guard rather than emailed late.

create unique index if not exists notification_outbox_reminder_once_idx
  on public.notification_outbox (event_id, user_id)
  where kind = 'event_reminder';

create or replace function public.enqueue_due_reminders()
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  written integer;
begin
  insert into public.notification_outbox (kind, event_id, user_id, locale, payload)
  select 'event_reminder', e.id, r.user_id, coalesce(p.locale, 'es'), '{}'::jsonb
    from public.events e
    join public.event_rsvps r on r.event_id = e.id
    join public.profiles p on p.id = r.user_id
   where e.published
     and e.cancelled_at is null
     and e.starts_at > now()
     and e.starts_at <= now() + interval '24 hours'
     and r.hold_expires_at is null
  on conflict (event_id, user_id) where kind = 'event_reminder' do nothing;

  get diagnostics written = row_count;
  return written;
end;
$$;

revoke execute on function public.enqueue_due_reminders() from public, anon, authenticated;
grant execute on function public.enqueue_due_reminders() to service_role;
