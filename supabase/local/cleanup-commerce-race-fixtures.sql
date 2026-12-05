-- LOCAL ONLY: disposable race data, never a production cleanup recipe.
select set_config('request.jwt.claims','{"role":"service_role"}',false);
delete from public.event_rsvps where event_id in (select event_id from commerce_private.fixture_events);
delete from public.event_waitlist where event_id in (select event_id from commerce_private.fixture_events);
delete from public.payment_refunds where checkout_id in (select id from public.payment_checkouts where environment='sandbox');
delete from public.payment_checkouts where environment='sandbox';
delete from public.payment_event_terms where environment='sandbox';
update public.commerce_settings set purchases_enabled=false;
