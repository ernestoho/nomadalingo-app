-- ---------------------------------------------------------------------------
-- Staff dashboard support
--
-- The member app only ever needs published, public rows, so the 2.0 migrations
-- could stop there. The dashboard is the other half: it has to read drafts,
-- read reports as a moderator rather than as a legacy admin, and create the
-- next occurrence of a recurring series. None of that existed.
--
-- Additive only: new policies, new functions. No column is dropped or renamed
-- and no existing policy is removed, because the live 1.0 app reads through
-- them.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Reads staff need that members must not have
-- ---------------------------------------------------------------------------

-- A moderator is not an admin. Until now only `is_admin()` (the 1.0 flag) could
-- read reports, so the role the 2.0 model actually assigns to moderators could
-- resolve a report but never list one.
drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports
  for select to authenticated
  using (
    reporter_id = (select auth.uid())
    or (select public.can_moderate())
  );

-- Drafts are invisible to members, and to staff who did not create them. An
-- organizer has to be able to open an unpublished occurrence to review it
-- before publishing.
drop policy if exists events_staff_select on public.events;
create policy events_staff_select on public.events
  for select to authenticated
  using ((select public.is_staff()));

-- Venues are planning data: staff add the place before they can schedule it.
-- The public read policy already exists; this adds the write side for staff
-- rather than only the 1.0 admin flag.
drop policy if exists venues_staff_write on public.venues;
create policy venues_staff_write on public.venues
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

drop policy if exists event_series_staff_write on public.event_series;
create policy event_series_staff_write on public.event_series
  for all to authenticated
  using ((select public.is_staff()))
  with check ((select public.is_staff()));

-- ---------------------------------------------------------------------------
-- Creating the next occurrence of a series
-- ---------------------------------------------------------------------------

-- A series owns the recurring definition; each occurrence owns its own time,
-- capacity, attendance and cancellation. Creating one copies the definition and
-- nothing else — it starts as a draft so staff can review the venue and price
-- before a member can reserve.
create or replace function public.create_event_occurrence(
  target_series_id uuid,
  target_date date,
  new_capacity integer default null,
  new_venue_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  series public.event_series%rowtype;
  venue public.venues%rowtype;
  local_start timestamp;
  occurrence_start timestamptz;
  occurrence_end timestamptz;
  occurrence_id uuid;
  capacity integer;
begin
  if not public.is_staff() then
    raise exception 'not_staff' using errcode = '42501';
  end if;

  select * into series from public.event_series where id = target_series_id;
  if not found then
    raise exception 'series_not_found' using errcode = '22023';
  end if;

  -- An organizer may only schedule the series they already run. Owners may
  -- schedule any series.
  if not public.is_owner() and not exists (
    select 1 from public.events e where e.series_id = series.id
      and public.can_manage_event(e.id)
  ) then
    raise exception 'not_series_staff' using errcode = '42501';
  end if;

  select * into venue from public.venues
   where id = coalesce(new_venue_id, series.venue_id);
  if not found then
    raise exception 'venue_required' using errcode = '22023';
  end if;

  -- The series states its time in its own timezone; the date comes from the
  -- dashboard. Both are combined here so a device in another zone cannot shift
  -- the meetup by an hour.
  local_start := target_date::timestamp + series.start_time;
  occurrence_start := local_start at time zone coalesce(series.timezone, 'America/Santo_Domingo');
  occurrence_end := occurrence_start + make_interval(mins => coalesce(series.duration_minutes, 120));

  if exists (
    select 1 from public.events e
     where e.series_id = series.id and e.starts_at = occurrence_start
  ) then
    raise exception 'occurrence_exists' using errcode = '23505';
  end if;

  capacity := coalesce(new_capacity, series.default_capacity, 12);

  insert into public.events (
    title_es, title_en, description_es, description_en,
    starts_at, ends_at, location_name, area, capacity,
    published, visibility, format, level, languages,
    venue_id, series_id, created_by
  ) values (
    series.title_es, series.title_en, series.description_es, series.description_en,
    occurrence_start, occurrence_end, venue.name, venue.area, capacity,
    false, 'public', series.format, series.level, series.languages,
    venue.id, series.id, auth.uid()
  )
  returning id into occurrence_id;

  perform public.log_audit('event.occurrence_created', 'event', occurrence_id,
    jsonb_build_object('series_id', series.id, 'starts_at', occurrence_start));

  return occurrence_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pilot reporting
-- ---------------------------------------------------------------------------

-- The four launch metrics, per format and per session language, from the tables
-- that already record the truth. Defined once here so the dashboard cannot
-- invent its own arithmetic:
--
--   unique_members   distinct members with a check-in in the window
--   checked_in       check-in rows (a member attending twice counts twice)
--   converted        members who reserved and then checked in
--   repeat_members   members with two or more check-ins
--   introductions    accepted message requests between two members who both
--                    checked in to the same event in this segment
--
-- An event that lists two languages contributes to both rows, which is the
-- point: the team needs to know whether Spanish-English tables convert.
create or replace function public.pilot_metrics(
  target_from timestamptz default (now() - interval '90 days'),
  target_to timestamptz default now()
)
returns table (
  format public.event_format,
  language text,
  events integer,
  rsvps integer,
  checked_in integer,
  unique_members integer,
  converted integer,
  repeat_members integer,
  introductions integer
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff' using errcode = '42501';
  end if;

  return query
    with segments as (
      select e.id as event_id,
             e.format,
             coalesce(nullif(lang.code, ''), 'unspecified') as language
        from public.events e
        cross join lateral unnest(
          case when cardinality(e.languages) = 0 then array['']::text[] else e.languages end
        ) as lang(code)
       where e.cancelled_at is null
         and e.starts_at >= target_from
         and e.starts_at <= target_to
    ),
    per_member as (
      select s.format, s.language, a.user_id, count(*) as visits
        from segments s
        join public.event_attendance a on a.event_id = s.event_id
       group by s.format, s.language, a.user_id
    ),
    attendance as (
      select s.format, s.language,
             count(*)::integer as checked_in,
             count(distinct a.user_id)::integer as unique_members
        from segments s
        join public.event_attendance a on a.event_id = s.event_id
       group by s.format, s.language
    ),
    reservations as (
      select s.format, s.language, count(*)::integer as rsvps
        from segments s
        join public.event_rsvps r on r.event_id = s.event_id
       group by s.format, s.language
    ),
    converted as (
      select s.format, s.language, count(distinct r.user_id)::integer as converted
        from segments s
        join public.event_rsvps r on r.event_id = s.event_id
        join public.event_attendance a
          on a.event_id = s.event_id and a.user_id = r.user_id
       group by s.format, s.language
    ),
    repeats as (
      select pm.format, pm.language, count(*)::integer as repeat_members
        from per_member pm
       where pm.visits >= 2
       group by pm.format, pm.language
    ),
    introductions as (
      select s.format, s.language, count(distinct c.id)::integer as introductions
        from segments s
        join public.event_attendance a1 on a1.event_id = s.event_id
        join public.event_attendance a2
          on a2.event_id = s.event_id and a2.user_id <> a1.user_id
        join public.chat_requests c
          on c.sender_id = a1.user_id
         and c.recipient_id = a2.user_id
         and c.status = 'accepted'
         and c.created_at >= target_from
       group by s.format, s.language
    ),
    totals as (
      select s.format, s.language, count(*)::integer as events
        from segments s
       group by s.format, s.language
    )
    select t.format,
           t.language,
           t.events,
           coalesce(r.rsvps, 0),
           coalesce(att.checked_in, 0),
           coalesce(att.unique_members, 0),
           coalesce(cv.converted, 0),
           coalesce(rp.repeat_members, 0),
           coalesce(inr.introductions, 0)
      from totals t
      left join reservations r using (format, language)
      left join attendance att using (format, language)
      left join converted cv using (format, language)
      left join repeats rp using (format, language)
      left join introductions inr using (format, language)
     order by t.format, t.language;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

-- An RLS predicate runs as the caller, so a policy that calls can_moderate()
-- only works if authenticated may execute it. It reveals nothing beyond whether
-- the caller themselves is staff for the 1.0 admin flag.
grant execute on function public.can_moderate() to authenticated;

revoke execute on function public.create_event_occurrence(uuid, date, integer, uuid) from public, anon;
revoke execute on function public.pilot_metrics(timestamptz, timestamptz) from public, anon;

grant execute on function public.create_event_occurrence(uuid, date, integer, uuid) to authenticated;
grant execute on function public.pilot_metrics(timestamptz, timestamptz) to authenticated;
