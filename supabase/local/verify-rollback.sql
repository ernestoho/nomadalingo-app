-- LOCAL VERIFICATION ONLY — never applied to the hosted Supabase project.
--
-- Proves the down-migrations actually restore the pre-release shape, rather
-- than dropping some of it and leaving the rest. A rollback that half-works is
-- worse than no rollback plan, because it is trusted.
--
-- Runs after every migration, every assertion, every race, and then the two
-- `.down.sql` files in `supabase/rollback/`.

\set ON_ERROR_STOP on

do $$
declare
  leftovers text;
begin
  -- Columns that must be gone from venues.
  select string_agg(column_name, ', ') into leftovers
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'venues'
     and column_name in ('kind', 'sponsored', 'published', 'perk_es', 'perk_en',
                         'terms_es', 'terms_en', 'sponsor_approved_at',
                         'sponsor_approved_by');
  if leftovers is not null then
    raise exception 'FAIL: venues still has % after rollback', leftovers;
  end if;

  -- Columns that must be gone from profiles.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and column_name = 'avatar_path'
  ) then
    raise exception 'FAIL: profiles.avatar_path survived the rollback';
  end if;

  -- Objects that must be gone.
  if to_regclass('public.venue_claims') is not null then
    raise exception 'FAIL: venue_claims survived the rollback';
  end if;
  if to_regclass('public.venue_offer_claims') is not null then
    raise exception 'FAIL: venue_offer_claims view survived the rollback';
  end if;
  if exists (select 1 from pg_type where typname = 'venue_kind') then
    raise exception 'FAIL: venue_kind type survived the rollback';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('claim_venue_perk', 'redeem_venue_perk',
                                                  'stamp_venue_approval', 'profiles_avatar_path_owned')
  ) then
    raise exception 'FAIL: a sponsor/photo function survived the rollback';
  end if;
  if exists (select 1 from storage.buckets where id = 'avatars') then
    raise exception 'FAIL: the avatars bucket survived the rollback';
  end if;
  if exists (
    select 1 from pg_policies
     where schemaname = 'storage' and policyname like 'avatars_%'
  ) then
    raise exception 'FAIL: an avatars storage policy survived the rollback';
  end if;

  -- The payment and Club Pass release must leave no shape behind.
  if exists(select 1 from pg_namespace where nspname='commerce_private') then
    raise exception 'FAIL: sandbox isolation schema survived rollback';
  end if;
  if exists (
    select 1 from unnest(array['payment_event_terms', 'payment_checkouts', 'payment_refunds',
                               'club_plans', 'club_memberships', 'club_paid_periods',
                               'club_event_rules', 'club_session_uses', 'club_partner_offers',
                               'club_perk_claims', 'paypal_webhook_events', 'commerce_settings']) t
     where to_regclass('public.' || t) is not null
  ) then
    raise exception 'FAIL: a payment/Club Pass table survived the rollback';
  end if;

  select string_agg(column_name, ', ') into leftovers
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'event_rsvps'
     and column_name in ('payment_checkout_id', 'payment_invitation', 'club_session_use_id');
  if leftovers is not null then
    raise exception 'FAIL: event_rsvps still has % after rollback', leftovers;
  end if;

  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in (
       'begin_event_checkout', 'join_paid_waitlist', 'lock_checkout_capture',
       'finish_checkout_capture', 'release_checkout', 'assert_booking_window',
       'club_current_period', 'reserve_club_exchange', 'claim_club_perk',
       'redeem_club_perk', 'club_available_offers', 'begin_club_membership',
       'request_ticket_refund', 'finish_ticket_refund', 'cancel_event_payments',
       'guard_commerce_environment', 'staff_commerce_save', 'staff_commerce_status',
       'free_claim_event_seat', 'free_confirm_event_seat', 'free_promote_waitlist',
       'free_cancel_event_rsvp', 'free_check_in_attendee', 'free_check_in_self',
       'legacy_event_roster')
  ) then
    raise exception 'FAIL: a payment/Club Pass function survived the rollback';
  end if;

  -- The shipped roster and sweeper must be back under their own names, and the
  -- sweeper must no longer know about payment holds.
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'event_roster'
  ) then
    raise exception 'FAIL: event_roster was not restored';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'expire_waitlist_holds'
       and p.prosrc like '%payment_checkout_id%'
  ) then
    raise exception 'FAIL: expire_waitlist_holds still filters on payment_checkout_id';
  end if;

  -- And the 1.0 read policy must be back, exactly as it shipped.
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'venues'
       and policyname = 'venues_public_read'
       and coalesce(qual, '') = 'true'
  ) then
    raise exception 'FAIL: venues_public_read was not restored to its 1.0 definition';
  end if;
  if exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'venues'
       and policyname in ('venues_published_read', 'venues_staff_read')
  ) then
    raise exception 'FAIL: a sponsor-release read policy survived the rollback';
  end if;
end
$$;

-- The 1.0 contract still holds: an anonymous visitor reads every venue.
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;

do $$
declare
  visible integer;
begin
  select count(*) into visible from public.venues;
  if visible = 0 then
    raise exception 'FAIL: anon reads no venues after rollback';
  end if;
end
$$;

reset role;

select 'verify-rollback: pre-migration shape restored' as result;
