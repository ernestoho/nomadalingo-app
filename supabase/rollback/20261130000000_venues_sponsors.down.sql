-- ---------------------------------------------------------------------------
-- ROLLBACK for 20261130000000_venues_sponsors.sql
--
-- Run this only if the sponsor release has to be withdrawn. It restores the
-- exact pre-migration shape: the venues read policy that 1.0 shipped with, and
-- no venue_claims, no venue_kind, no sponsor columns.
--
-- It is destructive by definition: any offer, claim or code written after the
-- migration is deleted with the table. That is why it is exercised in
-- `bash scripts/db-local.sh --rollback` before it is ever pointed at
-- production, and why the migration itself is additive.
--
-- Order matters: policies and triggers reference the objects, so they go first.
-- ---------------------------------------------------------------------------

-- The dashboard's read surface.
drop view if exists public.venue_offer_claims;

-- Redemption and claiming.
drop function if exists public.redeem_venue_perk(text);
drop function if exists public.claim_venue_perk(uuid);

-- The claims themselves. Codes issued after the migration are lost.
drop table if exists public.venue_claims;

-- Approval audit trigger.
drop trigger if exists venues_stamp_approval on public.venues;
drop function if exists public.stamp_venue_approval();

-- Restore 1.0's read policy: every venue readable by anon and authenticated.
-- This is what shipped, and it is what the rollback has to put back, even
-- though it is what the migration deliberately tightened.
drop policy if exists venues_published_read on public.venues;
drop policy if exists venues_staff_read on public.venues;

drop policy if exists venues_public_read on public.venues;
create policy venues_public_read on public.venues
  for select to anon, authenticated
  using (true);

-- Sponsor columns and the terms constraint.
alter table public.venues drop constraint if exists venues_sponsor_complete;

alter table public.venues
  drop column if exists sponsor_approved_by,
  drop column if exists sponsor_approved_at,
  drop column if exists published,
  drop column if exists terms_en,
  drop column if exists terms_es,
  drop column if exists perk_en,
  drop column if exists perk_es,
  drop column if exists sponsored,
  drop column if exists kind;

drop type if exists public.venue_kind;
