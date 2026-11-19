-- NómadaLingo 2.0 — meetups core
--
-- Additive migration on top of the shipped 1.0 schema. Nothing is dropped or
-- renamed: existing accounts, events, RSVPs and conversations keep their rows.
--
-- Adds what the meetups product needs to *list* an event:
--   venues (address, map pin, arrival notes)
--   listing fields on events (format, level, session languages, cost in DOP,
--     visibility, shareable public slug, cancellation)
--   event_series (recurring programme; each occurrence stays its own event row)
--
-- Permission columns (staff roles) and the roster come in a later migration;
-- this one deliberately only touches discovery.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'event_format') then
    create type public.event_format as enum (
      'language_exchange', 'cowork', 'networking', 'social', 'outdoor', 'workshop', 'other'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'event_level') then
    create type public.event_level as enum ('all_levels', 'beginner', 'intermediate', 'advanced');
  end if;
  if not exists (select 1 from pg_type where typname = 'event_visibility') then
    -- Only 'public' is used at launch. 'unlisted' (link-only) and 'invite_only'
    -- exist so the club tier can ship as a policy change, not a schema rewrite.
    create type public.event_visibility as enum ('public', 'unlisted', 'invite_only');
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Venues
-- ---------------------------------------------------------------------------

create table if not exists public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  area text not null default '' check (char_length(area) <= 120),
  address text not null default '' check (char_length(address) <= 240),
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  -- Practical arrival notes, shown on the event page and in My Events.
  entry_notes_es text not null default '' check (char_length(entry_notes_es) <= 600),
  entry_notes_en text not null default '' check (char_length(entry_notes_en) <= 600),
  parking_notes_es text not null default '' check (char_length(parking_notes_es) <= 600),
  parking_notes_en text not null default '' check (char_length(parking_notes_en) <= 600),
  accessibility_notes_es text not null default '' check (char_length(accessibility_notes_es) <= 600),
  accessibility_notes_en text not null default '' check (char_length(accessibility_notes_en) <= 600),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists venues_area_idx on public.venues (area, name);

-- ---------------------------------------------------------------------------
-- Series
-- ---------------------------------------------------------------------------

create table if not exists public.event_series (
  id uuid primary key default gen_random_uuid(),
  title_es text not null check (char_length(title_es) between 1 and 120),
  title_en text not null check (char_length(title_en) between 1 and 120),
  description_es text not null default '' check (char_length(description_es) <= 4000),
  description_en text not null default '' check (char_length(description_en) <= 4000),
  format public.event_format not null default 'language_exchange',
  level public.event_level not null default 'all_levels',
  languages text[] not null default '{}',
  default_capacity integer not null default 20 check (default_capacity > 0),
  cadence text not null default 'weekly' check (cadence in ('weekly', 'biweekly', 'monthly')),
  -- 0 = Sunday, matching JavaScript's Date#getDay().
  weekday smallint check (weekday is null or weekday between 0 and 6),
  start_time time,
  duration_minutes integer check (duration_minutes is null or duration_minutes between 15 and 720),
  timezone text not null default 'America/Santo_Domingo',
  venue_id uuid references public.venues (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint event_series_languages_known check (languages <@ array['es', 'en']::text[])
);

-- ---------------------------------------------------------------------------
-- Event listing fields
-- ---------------------------------------------------------------------------

alter table public.events
  add column if not exists venue_id uuid references public.venues (id) on delete set null,
  add column if not exists series_id uuid references public.event_series (id) on delete set null,
  add column if not exists format public.event_format not null default 'language_exchange',
  add column if not exists level public.event_level not null default 'all_levels',
  add column if not exists languages text[] not null default '{}',
  add column if not exists cost_dop integer check (cost_dop is null or cost_dop >= 0),
  add column if not exists cost_note_es text not null default '' check (char_length(cost_note_es) <= 300),
  add column if not exists cost_note_en text not null default '' check (char_length(cost_note_en) <= 300),
  add column if not exists public_slug text check (public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column if not exists visibility public.event_visibility not null default 'public',
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason_es text not null default '' check (char_length(cancel_reason_es) <= 500),
  add column if not exists cancel_reason_en text not null default '' check (char_length(cancel_reason_en) <= 500);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'events_languages_known'
  ) then
    alter table public.events
      add constraint events_languages_known check (languages <@ array['es', 'en']::text[]);
  end if;
end
$$;

create unique index if not exists events_public_slug_key
  on public.events (public_slug)
  where public_slug is not null;

-- The discovery query: "this week in Punta Cana", public and not cancelled.
create index if not exists events_public_listing_idx
  on public.events (starts_at)
  where published and visibility = 'public' and cancelled_at is null;

create index if not exists events_series_idx on public.events (series_id, starts_at);
create index if not exists events_venue_idx on public.events (venue_id);
create index if not exists events_format_idx on public.events (format, starts_at) where published;

-- ---------------------------------------------------------------------------
-- Slugs
-- ---------------------------------------------------------------------------

-- Stable, readable, shareable. Falls back to the row id suffix when the title
-- is entirely non-latin so the slug is never empty.
create or replace function public.slugify(input text)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(
      trim(both '-' from
        regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', '-', 'g')
      ),
      ''
    ),
    'event'
  );
$$;

create or replace function public.set_event_public_slug()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.public_slug is null then
    new.public_slug :=
      left(public.slugify(coalesce(nullif(new.title_en, ''), new.title_es)), 60)
      || '-' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;
  return new;
end;
$$;

drop trigger if exists events_set_public_slug on public.events;
create trigger events_set_public_slug
  before insert on public.events
  for each row execute function public.set_event_public_slug();

-- ---------------------------------------------------------------------------
-- Backfill from 1.0
-- ---------------------------------------------------------------------------

-- 1.0 kept the venue as free text on the event. Turn each distinct
-- (location_name, area) pair into a venue row so nothing disappears and staff
-- can enrich it with a pin and arrival notes.
insert into public.venues (name, area)
select distinct e.location_name, e.area
  from public.events e
 where char_length(e.location_name) > 0
   and not exists (
     select 1 from public.venues v
      where v.name = e.location_name and v.area = e.area
   );

update public.events e
   set venue_id = v.id
  from public.venues v
 where e.venue_id is null
   and v.name = e.location_name
   and v.area = e.area;

-- Existing events get a shareable slug before the column becomes required by
-- the app (it stays nullable in the database for safety).
update public.events
   set public_slug = left(public.slugify(coalesce(nullif(title_en, ''), title_es)), 60)
                    || '-' || substr(replace(id::text, '-', ''), 1, 6)
 where public_slug is null;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.venues enable row level security;
alter table public.event_series enable row level security;

-- Venue details are public information: a guest must be able to see where the
-- event is before signing in. Writes stay with staff (organizer policy arrives
-- with the staff-role migration).
drop policy if exists venues_public_read on public.venues;
create policy venues_public_read on public.venues
  for select to anon, authenticated
  using (true);

drop policy if exists venues_admin_write on public.venues;
create policy venues_admin_write on public.venues
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists event_series_read on public.event_series;
create policy event_series_read on public.event_series
  for select to authenticated
  using (true);

drop policy if exists event_series_admin_write on public.event_series;
create policy event_series_admin_write on public.event_series
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Public event pages: anon may read published, public, not-cancelled events.
-- Drafts, unlisted and invite-only rows stay invisible to guests.
drop policy if exists events_public_read on public.events;
create policy events_public_read on public.events
  for select to anon
  using (published and visibility = 'public' and cancelled_at is null);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

drop trigger if exists venues_touch_updated_at on public.venues;
create trigger venues_touch_updated_at
  before update on public.venues
  for each row execute function public.touch_updated_at();

drop trigger if exists event_series_touch_updated_at on public.event_series;
create trigger event_series_touch_updated_at
  before update on public.event_series
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function public.slugify(text) from public, anon, authenticated;
revoke execute on function public.set_event_public_slug() from public, anon, authenticated;
