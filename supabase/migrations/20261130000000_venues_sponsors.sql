-- ---------------------------------------------------------------------------
-- Venue categories, sponsor offers, and single-use perk claims
--
-- 2.0 already links an event to a venue (`events.venue_id`) and stores the
-- address and notes. What the sponsor release needs on top of that is:
--
--   * a category on the venue, so the directory can be browsed by coworking /
--     networking / social;
--   * the offer and its redemption terms, in both languages, because a perk a
--     member cannot understand is not a perk;
--   * a published flag, so a prospect the club is still negotiating with never
--     appears in the app or on a public page;
--   * one claim per member per venue, redeemable exactly once by staff.
--
-- Additive only. Nothing is dropped or renamed: the live 1.0 app reads this
-- project today, and the 2.0 member app already reads `venues` for the map pin
-- and the address line.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Venue shape
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'venue_kind') then
    create type public.venue_kind as enum ('cowork', 'network', 'social');
  end if;
end
$$;

alter table public.venues
  -- Every existing venue is a place the club already meets at, and all four are
  -- 'social' (a cafe, a marina, a beach entrance, a coworking room used for
  -- social meetups). Backfilling to 'social' rather than null keeps the column
  -- NOT NULL and the directory filter total.
  add column if not exists kind public.venue_kind not null default 'social',
  add column if not exists sponsored boolean not null default false,
  add column if not exists perk_es text not null default '',
  add column if not exists perk_en text not null default '',
  add column if not exists terms_es text not null default '',
  add column if not exists terms_en text not null default '',
  -- Existing venues are published: they are attached to published events, so
  -- hiding them would blank the venue line on meetups that are already live.
  add column if not exists published boolean not null default true,
  add column if not exists sponsor_approved_at timestamptz,
  add column if not exists sponsor_approved_by uuid
    references public.profiles (id) on delete set null;

-- New rows are drafts until staff publish them. This is the whole point of the
-- flag: a prospect we are still talking to must not appear the moment a staff
-- member types it in.
alter table public.venues alter column published set default false;

-- An offer without terms is a promise nobody can honour at the counter, and a
-- bilingual app cannot ship half an offer. Enforced here rather than in the
-- dashboard so a direct write cannot get around it.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'venues_sponsor_complete'
       and conrelid = 'public.venues'::regclass
  ) then
    alter table public.venues
      add constraint venues_sponsor_complete check (
        not sponsored
        or (
          length(btrim(perk_es)) > 0
          and length(btrim(perk_en)) > 0
          and length(btrim(terms_es)) > 0
          and length(btrim(terms_en)) > 0
        )
      );
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Visibility
--
-- `venues_public_read` was `using (true)` for anon and authenticated. That was
-- right when every venue was a place the club meets; it is wrong now that a row
-- can be an unapproved partnership. Published stays readable without a session
-- -- the public meetup page shows the venue -- and staff keep seeing drafts.
-- ---------------------------------------------------------------------------

drop policy if exists venues_public_read on public.venues;

drop policy if exists venues_published_read on public.venues;
create policy venues_published_read on public.venues
  for select to anon, authenticated
  using (published);

drop policy if exists venues_staff_read on public.venues;
create policy venues_staff_read on public.venues
  for select to authenticated
  using ((select public.is_staff()));

-- ---------------------------------------------------------------------------
-- Claims
--
-- A claim is the member's side of the offer: their own code, one per venue,
-- plus whether staff has already honoured it. The code is generated on the
-- server and never accepted from the client, which is what makes "redeem once"
-- mean anything.
-- ---------------------------------------------------------------------------

create table if not exists public.venue_claims (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  code text not null unique,
  claimed_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by uuid references public.profiles (id) on delete set null,
  constraint venue_claims_one_per_member unique (venue_id, user_id)
);

create index if not exists venue_claims_open_idx
  on public.venue_claims (venue_id)
  where redeemed_at is null;

create index if not exists venue_claims_member_idx
  on public.venue_claims (user_id);

alter table public.venue_claims enable row level security;

-- A member reads their own code; staff read every code (that is the counter
-- view). Nobody writes directly: claim and redeem are functions below, so a
-- client cannot invent a code or mark one redeemed.
drop policy if exists venue_claims_read on public.venue_claims;
create policy venue_claims_read on public.venue_claims
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

-- ---------------------------------------------------------------------------
-- Approval trail
--
-- Publishing a sponsored venue is the point at which the club becomes
-- answerable for the offer, so record who did it and when. Written by trigger
-- rather than by the caller: the dashboard should not be able to publish and
-- leave the audit columns empty.
-- ---------------------------------------------------------------------------

create or replace function public.stamp_venue_approval()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.sponsored
     and new.published
     and (tg_op = 'INSERT' or old.published is not true or old.sponsored is not true)
  then
    new.sponsor_approved_at := coalesce(new.sponsor_approved_at, now());
    new.sponsor_approved_by := coalesce(new.sponsor_approved_by, auth.uid());
  end if;
  return new;
end
$$;

drop trigger if exists venues_stamp_approval on public.venues;
create trigger venues_stamp_approval
  before insert or update on public.venues
  for each row execute function public.stamp_venue_approval();

-- ---------------------------------------------------------------------------
-- Claiming an offer
--
-- Idempotent on purpose: the detail screen calls this every time it renders a
-- claim button, and a second tap must return the same code rather than burn a
-- new one. The uniqueness constraint -- not a lock -- is what makes two
-- simultaneous first taps resolve to one code.
-- ---------------------------------------------------------------------------

create or replace function public.claim_venue_perk(target_venue uuid)
returns table (code text, redeemed_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  member uuid := auth.uid();
  venue public.venues%rowtype;
  claim public.venue_claims%rowtype;
  generated_code text;
begin
  if member is null then
    raise exception 'Sign in to claim an offer.' using errcode = '28000';
  end if;

  select * into venue
    from public.venues
   where id = target_venue and published and sponsored;

  if not found then
    raise exception 'This offer is not available.' using errcode = 'P0002';
  end if;

  select * into claim
    from public.venue_claims
   where venue_id = target_venue and user_id = member;

  if found then
    return query select claim.code, claim.redeemed_at;
    return;
  end if;

  -- 12 hex characters in three groups: short enough to read at a counter,
  -- long enough that guessing one is not a strategy.
  generated_code := upper(
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 4) || '-' ||
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 4) || '-' ||
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)
  );

  insert into public.venue_claims (venue_id, user_id, code)
  values (target_venue, member, generated_code)
  on conflict (venue_id, user_id) do nothing;

  -- Re-read rather than trusting the generated value: if a concurrent tap won
  -- the insert, its code is the one this member now owns.
  select * into claim
    from public.venue_claims
   where venue_id = target_venue and user_id = member;

  return query select claim.code, claim.redeemed_at;
end
$$;

revoke all on function public.claim_venue_perk(uuid) from public;
grant execute on function public.claim_venue_perk(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Redeeming an offer
--
-- One statement, one row lock. Two staff members typing the same code at the
-- same counter produce one redemption and one "already redeemed" -- not two
-- identical successes, which is what a read-then-write would give.
-- ---------------------------------------------------------------------------

create or replace function public.redeem_venue_perk(target_code text)
returns table (venue_name text, member_name text, redeemed_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  normalized text := upper(btrim(coalesce(target_code, '')));
  claim public.venue_claims%rowtype;
  venue public.venues%rowtype;
  member public.profiles%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;

  if normalized = '' then
    raise exception 'Enter the code shown by the member.' using errcode = '22023';
  end if;

  update public.venue_claims c
     set redeemed_at = now(),
         redeemed_by = auth.uid()
   where c.code = normalized
     and c.redeemed_at is null
     and exists (
       select 1 from public.venues v
        where v.id = c.venue_id and v.published and v.sponsored
     )
  returning * into claim;

  if claim.id is null then
    if exists (select 1 from public.venue_claims where code = normalized) then
      raise exception 'That code has already been redeemed, or the offer is no longer active.'
        using errcode = 'P0001';
    end if;
    raise exception 'No claim matches that code.' using errcode = 'P0002';
  end if;

  select * into venue from public.venues where id = claim.venue_id;
  select * into member from public.profiles where id = claim.user_id;

  return query select venue.name, member.display_name, claim.redeemed_at;
end
$$;

revoke all on function public.redeem_venue_perk(text) from public;
grant execute on function public.redeem_venue_perk(text) to authenticated;

-- ---------------------------------------------------------------------------
-- What the dashboard lists
--
-- Security invoker on purpose: the row filter and column visibility already
-- live in the policies above, and a definer view would bypass them.
-- ---------------------------------------------------------------------------

create or replace view public.venue_offer_claims
with (security_invoker = true) as
select
  c.id,
  c.venue_id,
  v.name as venue_name,
  c.user_id,
  p.display_name as member_name,
  c.code,
  c.claimed_at,
  c.redeemed_at,
  c.redeemed_by
from public.venue_claims c
join public.venues v on v.id = c.venue_id
join public.profiles p on p.id = c.user_id;

comment on table public.venue_claims is
  'One sponsor offer claim per member per venue. Codes are server-generated; redemption is staff-only and single-use (see redeem_venue_perk).';
