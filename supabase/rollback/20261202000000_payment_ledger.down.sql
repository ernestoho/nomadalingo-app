-- ---------------------------------------------------------------------------
-- ROLLBACK for 20261202000000_payment_ledger.sql
--
-- Drops the payment, Club Pass and webhook tables, and the three columns added
-- to event_rsvps. Runs last (reverse order).
--
-- Rows are deleted with the tables. On a project where nobody has purchased,
-- this removes nothing. On a project with purchases, export payment_checkouts,
-- payment_refunds, club_memberships and club_paid_periods first: they are the
-- only record that money moved.
-- ---------------------------------------------------------------------------

alter table public.event_rsvps drop column if exists club_session_use_id;
alter table public.event_rsvps drop column if exists payment_checkout_id;
alter table public.event_rsvps drop column if exists payment_invitation;

drop table if exists public.paypal_webhook_events;
drop table if exists public.club_perk_claims;
drop table if exists public.club_partner_offers;
drop table if exists public.club_session_uses;
drop table if exists public.club_event_rules;
drop table if exists public.club_paid_periods;
drop table if exists public.club_memberships;
drop table if exists public.club_plans;
drop table if exists public.payment_refunds;
drop table if exists public.payment_checkouts;
drop table if exists public.payment_event_terms;
