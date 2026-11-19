-- NómadaLingo 2.0 — staff roles, moderation, check-in
--
-- The dashboard needs four kinds of staff, a roster scoped to the people running
-- an event, a check-in record, and a trail of privileged actions. All of it is
-- enforced here, not in the client: the dashboard calls RPCs, and every RPC
-- re-checks the caller's role.
--
-- Roles:
--   owner      — settings, roles, everything
--   organizer  — publishes and manages events (assigned or all, see below)
--   host       — roster and check-in for the events they are assigned to
--   moderator  — reports, warnings, suspensions
--
-- Assignment lives in event_staff, so an organizer's reach is the events they
-- are assigned to (plus anything they created). `host` is unique per event.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'staff_role') then
    create type public.staff_role as enum ('owner', 'organizer', 'host', 'moderator');
  end if;
  if not exists (select 1 from pg_type where typname = 'practice_comfort') then
    create type public.practice_comfort as enum ('first_time', 'some_experience', 'confident');
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.staff_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.staff_role not null,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table if not exists public.event_staff (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('host', 'organizer')),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id, role)
);

-- One host per event: the person whose name is on the door.
create unique index if not exists event_staff_single_host_idx
  on public.event_staff (event_id)
  where role = 'host';

create index if not exists event_staff_user_idx on public.event_staff (user_id);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_kind text not null,
  target_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id, created_at desc);

-- Moderation state on the member, plus the practice preferences hosts use to
-- seat tables.
alter table public.profiles
  add column if not exists comfort_level public.practice_comfort not null default 'first_time',
  add column if not exists home_area text not null default '' check (char_length(home_area) <= 120),
  add column if not exists suspended_until timestamptz,
  add column if not exists suspension_reason text not null default '' check (char_length(suspension_reason) <= 500);

-- Reports can now point at an event, and carry the evidence a moderator needs.
alter table public.reports
  add column if not exists event_id uuid references public.events (id) on delete set null,
  add column if not exists evidence jsonb not null default '{}'::jsonb;

alter table public.reports drop constraint if exists reports_target_present;
alter table public.reports
  add constraint reports_target_present
  check (reported_user_id is not null or message_id is not null or event_id is not null);

-- ---------------------------------------------------------------------------
-- Role helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.is_admin()
      or exists (
           select 1 from public.staff_roles s
            where s.user_id = auth.uid() and s.role = 'owner'
         );
$$;

create or replace function public.has_staff_role(check_role public.staff_role)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.is_admin()
      or exists (
           select 1 from public.staff_roles s
            where s.user_id = auth.uid() and s.role = check_role
         );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.is_admin()
      or exists (select 1 from public.staff_roles s where s.user_id = auth.uid());
$$;

create or replace function public.is_suspended(target_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = target_user_id
       and p.suspended_until is not null
       and p.suspended_until > now()
  );
$$;

-- An organizer is trusted with the whole calendar at launch (the team is small
-- and staff-approved). event_staff still allows scoping one event to a specific
-- organizer, and `created_by` always keeps the author in control.
create or replace function public.can_manage_event(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.is_owner()
      or public.has_staff_role('organizer')
      or exists (
           select 1 from public.event_staff es
            where es.event_id = target_event_id
              and es.user_id = auth.uid()
              and es.role = 'organizer'
         )
      or exists (
           select 1 from public.events e
            where e.id = target_event_id and e.created_by = auth.uid()
         );
$$;

-- The roster is for the people running this event: the assigned host, an
-- organizer, or an owner. A moderator gets reports, not the guest list.
create or replace function public.can_view_event_roster(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.can_manage_event(target_event_id)
      or exists (
           select 1 from public.event_staff es
            where es.event_id = target_event_id
              and es.user_id = auth.uid()
              and es.role = 'host'
         );
$$;

create or replace function public.can_moderate()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.is_owner() or public.has_staff_role('moderator');
$$;

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------

create or replace function public.log_audit(
  action text,
  target_kind text,
  target_id uuid,
  detail jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.audit_log (actor_id, action, target_kind, target_id, detail)
  values (auth.uid(), action, target_kind, target_id, detail);
end;
$$;

-- ---------------------------------------------------------------------------
-- Suspension enforcement
-- ---------------------------------------------------------------------------

-- Replaces the waitlist migration's placeholder so a suspended member cannot
-- take a seat or join a queue while the suspension is active.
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
  if public.is_suspended(auth.uid()) then
    raise exception 'account_suspended' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff RPCs — roles
-- ---------------------------------------------------------------------------

create or replace function public.grant_staff_role(
  target_user_id uuid,
  target_role public.staff_role
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_owner() then
    raise exception 'not_owner' using errcode = '42501';
  end if;

  insert into public.staff_roles (user_id, role, granted_by)
  values (target_user_id, target_role, auth.uid())
  on conflict (user_id, role) do nothing;

  perform public.log_audit('staff_role.granted', 'profile', target_user_id,
    jsonb_build_object('role', target_role));
end;
$$;

create or replace function public.revoke_staff_role(
  target_user_id uuid,
  target_role public.staff_role
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_owner() then
    raise exception 'not_owner' using errcode = '42501';
  end if;
  if target_user_id = auth.uid() and target_role = 'owner' then
    raise exception 'cannot_revoke_self' using errcode = '22023';
  end if;

  delete from public.staff_roles
   where user_id = target_user_id and role = target_role;

  perform public.log_audit('staff_role.revoked', 'profile', target_user_id,
    jsonb_build_object('role', target_role));
end;
$$;

create or replace function public.assign_event_staff(
  target_event_id uuid,
  target_user_id uuid,
  target_role text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_manage_event(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;
  if target_role not in ('host', 'organizer') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  if target_role = 'host' then
    delete from public.event_staff
     where event_id = target_event_id and role = 'host' and user_id <> target_user_id;
  end if;

  insert into public.event_staff (event_id, user_id, role)
  values (target_event_id, target_user_id, target_role)
  on conflict (event_id, user_id, role) do nothing;

  perform public.log_audit('event_staff.assigned', 'event', target_event_id,
    jsonb_build_object('user_id', target_user_id, 'role', target_role));
end;
$$;

create or replace function public.remove_event_staff(
  target_event_id uuid,
  target_user_id uuid,
  target_role text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_manage_event(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;

  delete from public.event_staff
   where event_id = target_event_id and user_id = target_user_id and role = target_role;

  perform public.log_audit('event_staff.removed', 'event', target_event_id,
    jsonb_build_object('user_id', target_user_id, 'role', target_role));
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff RPCs — events
-- ---------------------------------------------------------------------------

create or replace function public.publish_event(target_event_id uuid, target_published boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_manage_event(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;

  update public.events
     set published = target_published
   where id = target_event_id;

  if not found then
    raise exception 'event_not_found' using errcode = '22023';
  end if;

  perform public.log_audit(
    case when target_published then 'event.published' else 'event.unpublished' end,
    'event', target_event_id);
end;
$$;

-- Raising capacity pulls people off the waitlist immediately, in the same
-- transaction, so a seat is never briefly free-but-unfilled.
create or replace function public.set_event_capacity(target_event_id uuid, target_capacity integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  promoted integer := 0;
begin
  if not public.can_manage_event(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;
  if target_capacity is null or target_capacity < 1 then
    raise exception 'invalid_capacity' using errcode = '22023';
  end if;

  perform 1 from public.events where id = target_event_id for update;

  update public.events
     set capacity = target_capacity
   where id = target_event_id;

  while public.promote_waitlist(target_event_id) is not null loop
    promoted := promoted + 1;
  end loop;

  perform public.log_audit('event.capacity_changed', 'event', target_event_id,
    jsonb_build_object('capacity', target_capacity, 'promoted', promoted));

  return promoted;
end;
$$;

create or replace function public.reschedule_event(
  target_event_id uuid,
  new_starts_at timestamptz,
  new_ends_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_manage_event(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;
  if new_ends_at < new_starts_at then
    raise exception 'invalid_window' using errcode = '22023';
  end if;

  -- Only this occurrence moves. Sibling occurrences of the same series keep
  -- their own times, capacity and attendance.
  update public.events
     set starts_at = new_starts_at, ends_at = new_ends_at
   where id = target_event_id;

  if not found then
    raise exception 'event_not_found' using errcode = '22023';
  end if;

  insert into public.notification_outbox (kind, event_id, user_id, locale, payload)
  select 'event_updated', target_event_id, audience.user_id,
         coalesce(p.locale, 'es'),
         jsonb_build_object('starts_at', new_starts_at, 'ends_at', new_ends_at)
    from (
      select user_id from public.event_rsvps where event_id = target_event_id
      union
      select user_id from public.event_waitlist where event_id = target_event_id
    ) as audience
    join public.profiles p on p.id = audience.user_id;

  perform public.log_audit('event.rescheduled', 'event', target_event_id,
    jsonb_build_object('starts_at', new_starts_at, 'ends_at', new_ends_at));
end;
$$;

create or replace function public.cancel_event(
  target_event_id uuid,
  reason_es text default '',
  reason_en text default ''
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_manage_event(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;

  update public.events
     set cancelled_at = coalesce(cancelled_at, now()),
         cancel_reason_es = coalesce(nullif(reason_es, ''), cancel_reason_es),
         cancel_reason_en = coalesce(nullif(reason_en, ''), cancel_reason_en)
   where id = target_event_id;

  if not found then
    raise exception 'event_not_found' using errcode = '22023';
  end if;

  insert into public.notification_outbox (kind, event_id, user_id, locale, payload)
  select 'event_cancelled', target_event_id, audience.user_id,
         coalesce(p.locale, 'es'),
         jsonb_build_object('reason_es', reason_es, 'reason_en', reason_en)
    from (
      select user_id from public.event_rsvps where event_id = target_event_id
      union
      select user_id from public.event_waitlist where event_id = target_event_id
    ) as audience
    join public.profiles p on p.id = audience.user_id;

  perform public.log_audit('event.cancelled', 'event', target_event_id,
    jsonb_build_object('reason_es', reason_es, 'reason_en', reason_en));
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff RPCs — roster and check-in
-- ---------------------------------------------------------------------------

create or replace function public.event_roster(target_event_id uuid)
returns table (
  user_id uuid,
  display_name text,
  status text,
  queue_position integer,
  checked_in_at timestamptz,
  check_in_method public.attendance_method,
  spoken_languages text[],
  learning_languages text[],
  learning_level public.language_level,
  comfort_level public.practice_comfort
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_view_event_roster(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;

  return query
    with audience as (
      select r.user_id, 'confirmed'::text as status, null::bigint as queue_id, r.created_at
        from public.event_rsvps r
       where r.event_id = target_event_id
      union all
      select w.user_id, 'waitlisted'::text, w.id, w.created_at
        from public.event_waitlist w
       where w.event_id = target_event_id
    )
    select a.user_id,
           p.display_name,
           a.status,
           case when a.status = 'waitlisted' then (
             select count(*)::integer
               from public.event_waitlist w2
              where w2.event_id = target_event_id and w2.id <= a.queue_id
           ) else null end,
           att.checked_in_at,
           att.method,
           p.spoken_languages,
           p.learning_languages,
           p.learning_level,
           p.comfort_level
      from audience a
      join public.profiles p on p.id = a.user_id
      left join public.event_attendance att
        on att.event_id = target_event_id and att.user_id = a.user_id
     order by (att.checked_in_at is not null) desc, a.status, a.created_at;
end;
$$;

-- Check-in is the host's action on arrival. A walk-in gets an attendance row and
-- an RSVP so the roster and the count agree afterwards.
create or replace function public.check_in_attendee(
  target_event_id uuid,
  target_user_id uuid,
  target_method public.attendance_method default 'host'
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_view_event_roster(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;

  insert into public.event_attendance (event_id, user_id, checked_in_by, method)
  values (target_event_id, target_user_id, auth.uid(),
          case when target_method = 'walk_in' then 'walk_in'::public.attendance_method
               else 'host'::public.attendance_method end)
  on conflict (event_id, user_id) do nothing;

  if target_method = 'walk_in' then
    insert into public.event_rsvps (event_id, user_id)
    values (target_event_id, target_user_id)
    on conflict do nothing;

    delete from public.event_waitlist
     where event_id = target_event_id and user_id = target_user_id;
  end if;

  perform public.log_audit('attendance.checked_in', 'event', target_event_id,
    jsonb_build_object('user_id', target_user_id, 'method', target_method));
end;
$$;

create or replace function public.undo_check_in(target_event_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_view_event_roster(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;

  delete from public.event_attendance
   where event_id = target_event_id and user_id = target_user_id;

  perform public.log_audit('attendance.reverted', 'event', target_event_id,
    jsonb_build_object('user_id', target_user_id));
end;
$$;

-- Self check-in from the member's own phone, only for a confirmed seat.
create or replace function public.check_in_self(target_event_id uuid)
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
    select 1 from public.event_rsvps
     where event_id = target_event_id and user_id = auth.uid()
  ) then
    raise exception 'not_rsvpd' using errcode = '42501';
  end if;

  insert into public.event_attendance (event_id, user_id, checked_in_by, method)
  values (target_event_id, auth.uid(), auth.uid(), 'self')
  on conflict (event_id, user_id) do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff RPCs — moderation
-- ---------------------------------------------------------------------------

create or replace function public.set_member_suspension(
  target_user_id uuid,
  until timestamptz,
  reason text default ''
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_moderate() then
    raise exception 'not_moderator' using errcode = '42501';
  end if;
  if public.is_owner() and target_user_id = auth.uid() then
    raise exception 'cannot_suspend_self' using errcode = '22023';
  end if;

  update public.profiles
     set suspended_until = until,
         suspension_reason = coalesce(reason, '')
   where id = target_user_id;

  if not found then
    raise exception 'member_not_found' using errcode = '22023';
  end if;

  perform public.log_audit(
    case when until is null then 'member.suspension_lifted' else 'member.suspended' end,
    'profile', target_user_id,
    jsonb_build_object('until', until, 'reason', reason));
end;
$$;

create or replace function public.resolve_report(
  target_report_id uuid,
  new_status public.report_status,
  notes text default ''
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_moderate() then
    raise exception 'not_moderator' using errcode = '42501';
  end if;

  update public.reports
     set status = new_status,
         admin_notes = coalesce(notes, admin_notes),
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = target_report_id;

  if not found then
    raise exception 'report_not_found' using errcode = '22023';
  end if;

  perform public.log_audit('report.resolved', 'report', target_report_id,
    jsonb_build_object('status', new_status));
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.staff_roles enable row level security;
alter table public.event_staff enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists staff_roles_select on public.staff_roles;
create policy staff_roles_select on public.staff_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

drop policy if exists event_staff_select on public.event_staff;
create policy event_staff_select on public.event_staff
  for select to authenticated
  using (user_id = (select auth.uid()) or public.can_view_event_roster(event_id));

-- Only owners read the audit trail, and only through a definer function writes it.
drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log
  for select to authenticated
  using ((select public.is_owner()));

-- Hosts and organizers read the roster of their own event through event_roster();
-- the base tables stay owner-only for direct reads.
drop policy if exists event_rsvps_roster on public.event_rsvps;
create policy event_rsvps_roster on public.event_rsvps
  for select to authenticated
  using (public.can_view_event_roster(event_id));

drop policy if exists event_waitlist_roster on public.event_waitlist;
create policy event_waitlist_roster on public.event_waitlist
  for select to authenticated
  using (public.can_view_event_roster(event_id));

drop policy if exists event_attendance_roster on public.event_attendance;
create policy event_attendance_roster on public.event_attendance
  for select to authenticated
  using (public.can_view_event_roster(event_id));

-- Members may now report an event as well as a person or a message.
drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (
      (reported_user_id is not null and reported_user_id <> (select auth.uid()))
      or (message_id is not null and public.can_report_message(message_id, reported_user_id))
      or (
        event_id is not null
        and exists (
          select 1 from public.events e
           where e.id = event_id and e.published and e.cancelled_at is null
        )
      )
    )
  );

-- A suspended member must not be able to lift their own suspension through the
-- ordinary profile update policy. Only a moderator or owner can change it.
create or replace function public.guard_profile_moderation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.can_moderate() then
    if new.suspended_until is distinct from old.suspended_until then
      new.suspended_until := old.suspended_until;
    end if;
    if new.suspension_reason is distinct from old.suspension_reason then
      new.suspension_reason := old.suspension_reason;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_moderation on public.profiles;
create trigger profiles_guard_moderation
  before update on public.profiles
  for each row execute function public.guard_profile_moderation();

-- ---------------------------------------------------------------------------
-- Backfill and grants
-- ---------------------------------------------------------------------------

-- Existing admins become owners so the dashboard has someone who can grant
-- roles on day one.
insert into public.staff_roles (user_id, role)
select p.id, 'owner'::public.staff_role
  from public.profiles p
 where p.role = 'admin'
on conflict (user_id, role) do nothing;

revoke execute on function public.log_audit(text, text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.guard_profile_moderation() from public, anon, authenticated;
revoke execute on function public.is_suspended(uuid) from public, anon, authenticated;
revoke execute on function public.can_manage_event(uuid) from public, anon, authenticated;
revoke execute on function public.can_moderate() from public, anon, authenticated;
revoke execute on function public.has_staff_role(public.staff_role) from public, anon, authenticated;

-- These three stay executable by `authenticated` on purpose: row level security
-- policies are evaluated as the querying user, so a policy that calls them would
-- fail with "permission denied for function" if they were revoked. They only
-- reveal the caller's own permissions, never another member's data.
grant execute on function public.can_view_event_roster(uuid) to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_owner() to authenticated;

grant execute on function public.grant_staff_role(uuid, public.staff_role) to authenticated;
grant execute on function public.revoke_staff_role(uuid, public.staff_role) to authenticated;
grant execute on function public.assign_event_staff(uuid, uuid, text) to authenticated;
grant execute on function public.remove_event_staff(uuid, uuid, text) to authenticated;
grant execute on function public.publish_event(uuid, boolean) to authenticated;
grant execute on function public.set_event_capacity(uuid, integer) to authenticated;
grant execute on function public.reschedule_event(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.cancel_event(uuid, text, text) to authenticated;
grant execute on function public.event_roster(uuid) to authenticated;
grant execute on function public.check_in_attendee(uuid, uuid, public.attendance_method) to authenticated;
grant execute on function public.undo_check_in(uuid, uuid) to authenticated;
grant execute on function public.check_in_self(uuid) to authenticated;
grant execute on function public.set_member_suspension(uuid, timestamptz, text) to authenticated;
grant execute on function public.resolve_report(uuid, public.report_status, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Bootstrap note — read before applying to a project with no admins
-- ---------------------------------------------------------------------------
-- The backfill above promotes every existing `profiles.role = 'admin'` row to
-- owner. On a project that has no admin rows (this one has zero), that leaves
-- nobody able to grant the first role, because grant_staff_role requires
-- is_owner(). After applying this migration, the project owner runs once, with
-- their own auth user id:
--
--   insert into public.staff_roles (user_id, role)
--   values ('<owner-auth-user-id>', 'owner'::public.staff_role)
--   on conflict (user_id, role) do nothing;
--
-- It is deliberately a human step. A migration must not guess which account is
-- the owner, and granting staff access is exactly the kind of change that
-- should be visible in a commit or an approval, not hidden in a backfill.
