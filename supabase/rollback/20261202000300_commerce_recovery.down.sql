-- ---------------------------------------------------------------------------
-- ROLLBACK for 20261202000300_commerce_recovery.sql
--
-- Removes the owner administration surface, the organizer-cancellation refund
-- trigger, the payment-aware roster wrapper and the commerce settings row.
--
-- Order matters: the environment triggers read commerce_settings, the roster
-- wrapper is a rename of the original, and the recovery functions reference
-- tables that the earlier down-migrations drop.
-- ---------------------------------------------------------------------------

drop trigger if exists events_cancel_payments on public.events;
drop function if exists public.cancel_event_payments();

drop trigger if exists checkout_environment on public.payment_checkouts;
drop trigger if exists membership_environment on public.club_memberships;
drop function if exists public.guard_commerce_environment();

drop policy if exists partner_staff_read on public.club_partner_offers;
drop policy if exists refunds_owner_read on public.payment_refunds;

drop function if exists public.staff_commerce_status();
drop function if exists public.staff_commerce_save(text, uuid, jsonb);
drop function if exists public.finish_ticket_refund(uuid, uuid);

-- The payment-aware roster is a wrapper around the renamed original. Drop the
-- wrapper, then put the original back under its shipped name and grants.
drop function if exists public.event_roster(uuid);
alter function public.legacy_event_roster(uuid) rename to event_roster;
grant execute on function public.event_roster(uuid) to authenticated;

drop table if exists public.commerce_settings;
