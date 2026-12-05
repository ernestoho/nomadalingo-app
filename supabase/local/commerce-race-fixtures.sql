-- LOCAL ONLY: the commerce contract rolls back, leaving ordinary members and
-- their free-booking history untouched. Independent races get dedicated IDs.
select set_config('request.jwt.claims','{"role":"service_role"}',false);
insert into auth.users(id,email) values
 ('95555555-5555-5555-5555-555555555555','sandbox-ana@local'),
 ('96666666-6666-6666-6666-666666666666','sandbox-bruno@local'),
 ('97777777-7777-7777-7777-777777777777','sandbox-carla@local');
insert into commerce_private.fixture_members(user_id) values
 ('95555555-5555-5555-5555-555555555555'),
 ('96666666-6666-6666-6666-666666666666'),
 ('97777777-7777-7777-7777-777777777777');
insert into public.events(id,title_es,title_en,starts_at,ends_at,capacity,published) values
 ('cccccccc-0000-0000-0000-000000000009','SANDBOX TEST - NO ADMISSION race','SANDBOX TEST - NO ADMISSION race',now()+interval '6 days',now()+interval '6 days 2 hours',1,true),
 ('cccccccc-0000-0000-0000-00000000000c','SANDBOX TEST - NO ADMISSION capture','SANDBOX TEST - NO ADMISSION capture',now()+interval '8 days',now()+interval '8 days 2 hours',5,true);
insert into commerce_private.fixture_events(event_id) values
 ('cccccccc-0000-0000-0000-000000000009'),('cccccccc-0000-0000-0000-00000000000c');
insert into public.payment_event_terms(event_id,environment,amount_minor,currency,cancellation_es,cancellation_en,refund_cutoff_hours,approved_at)
select event_id,'sandbox',500,'USD','Prueba; sin admisión.','Test only; no admission.',24,now()
from commerce_private.fixture_events;
update public.commerce_settings set environment='sandbox',purchases_enabled=true;
