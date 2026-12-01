-- ---------------------------------------------------------------------------
-- Staff venue administration
--
-- Two operations the dashboard needs and the table policies do not allow:
--
--   * linking an event to a venue record (members must never see a published
--     meetup pointing at a partnership that is not published yet);
--   * deleting an event outright.
--
-- Events are admin-write by policy. Staff act through RPCs, so both of these
-- are functions with the permission check inside rather than policies that
-- would hand every staff member raw DELETE on the table.
--
-- Additive only.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Linking a meetup to a venue
--
-- The rule that matters: a published meetup cannot be linked to an unpublished
-- venue. `venues_published_read` would hide the venue from members, so the
-- meetup would render with no location at all — worse than the free-text name
-- it had before. Refusing here means the dashboard has to publish the venue
-- first, which is the intended order.
-- ---------------------------------------------------------------------------

create or replace function public.set_event_venue(target_event_id uuid, target_venue_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  ev public.events%rowtype;
  vn public.venues%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;

  select * into ev from public.events where id = target_event_id;
  if not found then
    raise exception 'No such meetup.' using errcode = 'P0002';
  end if;

  if target_venue_id is not null then
    select * into vn from public.venues where id = target_venue_id;
    if not found then
      raise exception 'No such venue.' using errcode = 'P0002';
    end if;

    if ev.published and not vn.published then
      raise exception 'Publish the venue before linking it to a published meetup.'
        using errcode = '22023';
    end if;
  end if;

  update public.events
     set venue_id = target_venue_id,
         updated_at = now()
   where id = target_event_id;
end
$$;

revoke all on function public.set_event_venue(uuid, uuid) from public;
grant execute on function public.set_event_venue(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Deleting a meetup
--
-- Allowed only when nobody has a reservation. A meetup with reservations is a
-- promise: deleting it would remove the row and leave the member with no
-- notification, no waitlist position and nothing to explain it. Those get
-- cancelled (`cancel_event`), which tells everyone. An empty draft is just a
-- mistake being cleaned up.
--
-- Reservations, waitlist entries, attendance, staffing, opt-ins and queued
-- notifications all cascade from the row (verified: every FK to `events` is
-- `on delete cascade` except `reports`, which is `set null`), so this is one
-- statement after the check.
-- ---------------------------------------------------------------------------

create or replace function public.delete_event(target_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  reservations integer;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.events where id = target_event_id) then
    raise exception 'No such meetup.' using errcode = 'P0002';
  end if;

  select count(*) into reservations
    from public.event_rsvps
   where event_id = target_event_id;

  if reservations > 0 then
    raise exception 'This meetup has % reservation(s). Cancel it instead, so members are told.'
      , reservations
      using errcode = 'P0001';
  end if;

  delete from public.events where id = target_event_id;
end
$$;

revoke all on function public.delete_event(uuid) from public;
grant execute on function public.delete_event(uuid) to authenticated;

comment on function public.delete_event(uuid) is
  'Staff-only. Refuses when the meetup has reservations; cancel_event is the path that notifies members.';
