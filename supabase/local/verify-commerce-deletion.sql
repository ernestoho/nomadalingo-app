-- LOCAL ONLY. Real FK cascades, not hand-written NULL updates. Both active and
-- released financial uses survive profile deletion; sandbox perks never exist.
begin;
create function pg_temp.deletion_refused(statement text, expected text)
returns void language plpgsql as $$ declare message text; begin
  begin execute statement; exception when others then message:=sqlerrm; end;
  if message is distinct from expected then raise exception 'FAIL: expected %, got %: %',expected,coalesce(message,'SUCCESS'),statement; end if;
end $$;
select set_config('request.jwt.claims','{"role":"service_role"}',false);
insert into auth.users(id,email) values
 ('94444444-0000-0000-0000-000000000001','delete-live@local'),
 ('94444444-0000-0000-0000-000000000002','delete-sandbox@local'),
 ('94444444-0000-0000-0000-000000000003','delete-redeemer@local');
insert into commerce_private.fixture_members(user_id) values ('94444444-0000-0000-0000-000000000002');
insert into public.events(id,title_es,title_en,starts_at,ends_at,capacity,published) values
 ('cccccccc-0000-0000-0000-000000000041','Deletion live','Deletion live',now()+interval '3 days',now()+interval '4 days',5,true),
 ('cccccccc-0000-0000-0000-000000000042','SANDBOX TEST - NO ADMISSION delete','SANDBOX TEST - NO ADMISSION delete',now()+interval '3 days',now()+interval '4 days',5,true);
insert into commerce_private.fixture_events(event_id) values ('cccccccc-0000-0000-0000-000000000042');
insert into public.club_plans(id,environment,paypal_plan_id,approved_at) values
 ('delete-live','live','P-DELETE-LIVE',now()),('delete-sandbox','sandbox','P-DELETE-SANDBOX',now());
update public.commerce_settings set environment='live',purchases_enabled=true;
insert into public.club_memberships(id,user_id,environment,plan_id,status) values
 ('eeeeeeee-0000-0000-0000-000000000041','94444444-0000-0000-0000-000000000001','live','delete-live','CANCELLED');
insert into public.payment_checkouts(id,user_id,event_id,environment,amount_minor,currency,terms_es,terms_en,refund_cutoff_hours)
values ('eeeeeeee-0000-0000-0000-000000000043','94444444-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000041','live',500,'USD','x','x',24);
update public.commerce_settings set environment='sandbox';
insert into public.club_memberships(id,user_id,environment,plan_id,status) values
 ('eeeeeeee-0000-0000-0000-000000000042','94444444-0000-0000-0000-000000000002','sandbox','delete-sandbox','CANCELLED');
insert into public.payment_checkouts(id,user_id,event_id,environment,amount_minor,currency,terms_es,terms_en,refund_cutoff_hours)
values ('eeeeeeee-0000-0000-0000-000000000044','94444444-0000-0000-0000-000000000002','cccccccc-0000-0000-0000-000000000042','sandbox',500,'USD','x','x',24);
insert into public.payment_refunds(id,checkout_id,requested_by,reason,amount_minor) values
 ('eeeeeeee-0000-0000-0000-000000000045','eeeeeeee-0000-0000-0000-000000000043','94444444-0000-0000-0000-000000000001','deletion test',500),
 ('eeeeeeee-0000-0000-0000-000000000046','eeeeeeee-0000-0000-0000-000000000044','94444444-0000-0000-0000-000000000002','deletion test',500);
insert into public.club_paid_periods(id,membership_id,paypal_transaction_id,starts_at,ends_at,amount_minor,currency) values
 ('eeeeeeee-0000-0000-0000-000000000047','eeeeeeee-0000-0000-0000-000000000041','DELETE-LIVE',now()-interval '1 day',now()+interval '29 days',3000,'USD'),
 ('eeeeeeee-0000-0000-0000-000000000048','eeeeeeee-0000-0000-0000-000000000042','DELETE-SANDBOX',now()-interval '1 day',now()+interval '29 days',3000,'USD');
insert into public.club_session_uses(id,period_id,event_id,user_id,allowance_month,released_at) values
 ('eeeeeeee-0000-0000-0000-000000000049','eeeeeeee-0000-0000-0000-000000000047','cccccccc-0000-0000-0000-000000000041','94444444-0000-0000-0000-000000000001',date_trunc('month',now())::date,null),
 ('eeeeeeee-0000-0000-0000-00000000004a','eeeeeeee-0000-0000-0000-000000000047','cccccccc-0000-0000-0000-000000000041','94444444-0000-0000-0000-000000000001',(date_trunc('month',now())+interval '1 month')::date,now()),
 ('eeeeeeee-0000-0000-0000-00000000004b','eeeeeeee-0000-0000-0000-000000000048','cccccccc-0000-0000-0000-000000000042','94444444-0000-0000-0000-000000000002',date_trunc('month',now())::date,null),
 ('eeeeeeee-0000-0000-0000-00000000004c','eeeeeeee-0000-0000-0000-000000000048','cccccccc-0000-0000-0000-000000000042','94444444-0000-0000-0000-000000000002',(date_trunc('month',now())+interval '1 month')::date,now());
insert into public.event_rsvps(event_id,user_id,club_session_use_id) values
 ('cccccccc-0000-0000-0000-000000000041','94444444-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000049'),
 ('cccccccc-0000-0000-0000-000000000042','94444444-0000-0000-0000-000000000002','eeeeeeee-0000-0000-0000-00000000004b');
insert into public.club_partner_offers(id,venue_id) values
 ('dddddddd-0000-0000-0000-000000000040','aaaaaaaa-0000-0000-0000-000000000001'),
 ('dddddddd-0000-0000-0000-000000000041','aaaaaaaa-0000-0000-0000-000000000001'),
 ('dddddddd-0000-0000-0000-000000000042','aaaaaaaa-0000-0000-0000-000000000001');
insert into public.club_perk_claims(id,period_id,offer_id,user_id,redeemed_by,redeemed_at) values
 ('eeeeeeee-0000-0000-0000-00000000004d','eeeeeeee-0000-0000-0000-000000000047','dddddddd-0000-0000-0000-000000000040','94444444-0000-0000-0000-000000000001','94444444-0000-0000-0000-000000000001',now()),
 ('eeeeeeee-0000-0000-0000-00000000004e','eeeeeeee-0000-0000-0000-000000000047','dddddddd-0000-0000-0000-000000000041','94444444-0000-0000-0000-000000000001','94444444-0000-0000-0000-000000000003',now()),
 ('eeeeeeee-0000-0000-0000-00000000004f','eeeeeeee-0000-0000-0000-000000000047','dddddddd-0000-0000-0000-000000000042','94444444-0000-0000-0000-000000000001',null,null);
select pg_temp.deletion_refused($s$insert into public.club_perk_claims(period_id,offer_id,user_id) values
 ('eeeeeeee-0000-0000-0000-000000000048','dddddddd-0000-0000-0000-000000000040','94444444-0000-0000-0000-000000000002')$s$,'sandbox_perks_forbidden');
select pg_temp.deletion_refused($s$update public.club_memberships set user_id=null where id='eeeeeeee-0000-0000-0000-000000000041'$s$,'commerce_identity_immutable');
select pg_temp.deletion_refused($s$update public.club_session_uses set user_id=null where id='eeeeeeee-0000-0000-0000-000000000049'$s$,'commerce_identity_immutable');
select pg_temp.deletion_refused($s$update public.club_perk_claims set user_id=null where id='eeeeeeee-0000-0000-0000-00000000004d'$s$,'commerce_identity_immutable');
select pg_temp.deletion_refused($s$update public.club_perk_claims set redeemed_by=null where id='eeeeeeee-0000-0000-0000-00000000004d'$s$,'commerce_identity_immutable');
select pg_temp.deletion_refused($s$update public.payment_refunds set requested_by=null where id='eeeeeeee-0000-0000-0000-000000000045'$s$,'commerce_identity_immutable');
select pg_temp.deletion_refused($s$update public.club_perk_claims set redeemed_by='94444444-0000-0000-0000-000000000002' where id='eeeeeeee-0000-0000-0000-00000000004d'$s$,'commerce_identity_immutable');
select pg_temp.deletion_refused($s$update public.club_session_uses set user_id='94444444-0000-0000-0000-000000000002' where id='eeeeeeee-0000-0000-0000-000000000049'$s$,'commerce_identity_immutable');
create temp table deletion_before as
select 'club_session_uses' as kind,id,to_jsonb(u)-'user_id' as financial from public.club_session_uses u where id::text like 'eeeeeeee-0000-0000-0000-00000000004%'
union all select 'club_perk_claims',id,to_jsonb(c)-array['user_id','redeemed_by'] from public.club_perk_claims c where id::text like 'eeeeeeee-0000-0000-0000-00000000004%'
union all select 'club_memberships',id,to_jsonb(m)-'user_id' from public.club_memberships m where id::text like 'eeeeeeee-0000-0000-0000-00000000004%'
union all select 'payment_checkouts',id,to_jsonb(c)-'user_id' from public.payment_checkouts c where id::text like 'eeeeeeee-0000-0000-0000-00000000004%'
union all select 'payment_refunds',id,to_jsonb(r)-'requested_by' from public.payment_refunds r where id::text like 'eeeeeeee-0000-0000-0000-00000000004%'
union all select 'club_paid_periods',id,to_jsonb(p) from public.club_paid_periods p where id::text like 'eeeeeeee-0000-0000-0000-00000000004%';
-- Redeemer-only FK first, then a member who is also their own redeemer, then
-- the sandbox member. This exercises independent SET NULL action ordering.
create function pg_temp.delete_history() returns void language plpgsql as $$
declare r record; actual jsonb; begin
  delete from auth.users where id='94444444-0000-0000-0000-000000000003';
  delete from auth.users where id='94444444-0000-0000-0000-000000000001';
  delete from auth.users where id='94444444-0000-0000-0000-000000000002';
  for r in select * from deletion_before loop
    execute format('select to_jsonb(t)-array[''user_id'',''redeemed_by'',''requested_by''] from public.%I t where id=$1',r.kind) into actual using r.id;
    if actual is distinct from r.financial then raise exception 'FAIL: deleted/altered financial history %.%',r.kind,r.id; end if;
  end loop;
  if exists(select 1 from public.club_session_uses where id::text like 'eeeeeeee-0000-0000-0000-00000000004%' and user_id is not null)
    or exists(select 1 from public.club_perk_claims where id::text like 'eeeeeeee-0000-0000-0000-00000000004%' and (user_id is not null or redeemed_by is not null)) then raise exception 'FAIL: FK identities not anonymized'; end if;
  if not exists(select 1 from commerce_private.fixture_members where user_id='94444444-0000-0000-0000-000000000002') then raise exception 'FAIL: fixture tombstone lost'; end if;
  if exists(select 1 from public.event_rsvps where event_id in ('cccccccc-0000-0000-0000-000000000041','cccccccc-0000-0000-0000-000000000042')) then raise exception 'FAIL: deleted member still consumes capacity'; end if;
end $$;
savepoint fk_order;
select pg_temp.delete_history();
select 'verify-commerce-deletion: membership-first FK order passed' as result;
rollback to savepoint fk_order;
-- Recreate the membership FK so its parent-side action fires AFTER the uses
-- and perk-claim nullifiers. Still real FK actions, not forged NULL updates.
alter table public.club_memberships drop constraint club_memberships_user_id_fkey;
alter table public.club_memberships add constraint club_memberships_user_id_fkey
  foreign key(user_id) references public.profiles(id) on delete set null;
do $$ declare membership_trigger text; use_trigger text; begin
  select t.tgname into membership_trigger from pg_trigger t join pg_constraint c on c.oid=t.tgconstraint
    where t.tgrelid='public.profiles'::regclass and c.conrelid='public.club_memberships'::regclass and t.tgtype&8=8;
  select t.tgname into use_trigger from pg_trigger t join pg_constraint c on c.oid=t.tgconstraint
    where t.tgrelid='public.profiles'::regclass and c.conrelid='public.club_session_uses'::regclass and t.tgtype&8=8;
  if membership_trigger is null or use_trigger is null or membership_trigger<=use_trigger then raise exception 'FAIL: reverse FK order was not established'; end if;
end $$;
select pg_temp.delete_history();
select 'verify-commerce-deletion: claims/uses-first FK order passed' as result;
-- Retained, anonymized uses can still be released, repeatedly, after deletion.
update public.club_session_uses set released_at=coalesce(released_at,now()) where id in
 ('eeeeeeee-0000-0000-0000-000000000049','eeeeeeee-0000-0000-0000-00000000004b');
update public.club_session_uses set released_at=released_at where id in
 ('eeeeeeee-0000-0000-0000-000000000049','eeeeeeee-0000-0000-0000-00000000004b');
select pg_temp.deletion_refused($s$update public.club_session_uses set user_id='11111111-1111-1111-1111-111111111111' where id='eeeeeeee-0000-0000-0000-00000000004b'$s$,'commerce_identity_immutable');
select 'verify-commerce-deletion: live/sandbox retained history and FK anonymization passed' as result;
rollback;
