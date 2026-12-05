-- ---------------------------------------------------------------------------
-- ROLLBACK for 20261202000200_club_benefits.sql
--
-- Drops the Club Pass booking, perk and membership entrypoints. The tables and
-- columns they use are removed by 20261202000000_payment_ledger.down.sql.
-- ---------------------------------------------------------------------------

drop function if exists public.reserve_club_exchange(uuid);
drop function if exists public.claim_club_perk(uuid);
drop function if exists public.redeem_club_perk(text);
drop function if exists public.club_available_offers();
drop function if exists public.begin_club_membership(text);
drop function if exists public.request_ticket_refund(uuid, text);
