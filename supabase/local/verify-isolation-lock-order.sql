-- LOCAL ONLY: fail closed on future explicit row-lock entrypoints which omit
-- the shared fence. This inspects live replayed definitions, not old SQL text.
do $$ declare unsafe text; begin
  select string_agg(p.oid::regprocedure::text,', ' order by p.oid::regprocedure::text) into unsafe
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  join pg_language l on l.oid=p.prolang
  where n.nspname in ('public','commerce_private') and l.lanname='plpgsql'
    and p.prosrc ~* '\mfor\s+(no\s+key\s+update|key\s+share|update|share)\M'
    and p.oid<>'commerce_private.lock_identities(uuid[])'::regprocedure
    and p.prosrc !~* '\mbegin\M\s+perform\s+commerce_private\.lock_identities\(\)';
  if unsafe is not null then raise exception 'FAIL: row-lock entrypoints missing first-statement fence: %',unsafe; end if;
  if not exists(select 1 from commerce_private.row_lock_definitions where function_oid='public.set_event_capacity(uuid,integer)'::regprocedure)
    or not exists(select 1 from commerce_private.row_lock_definitions where function_oid='public.staff_commerce_save(text,uuid,jsonb)'::regprocedure)
    or not exists(select 1 from commerce_private.row_lock_definitions where function_oid='public.expire_waitlist_holds()'::regprocedure)
    or not exists(select 1 from commerce_private.row_lock_definitions where function_oid='commerce_private.promote_waitlist(uuid)'::regprocedure) then
    raise exception 'FAIL: parent-lock audit omitted a staff/promotion/sweeper entrypoint';
  end if;
  if (select prosrc from pg_proc where oid='public.promote_waitlist(uuid)'::regprocedure)
    !~* '\mbegin\M\s+perform\s+commerce_private\.lock_identities\(\)' then
    raise exception 'FAIL: promotion delegation is not fenced';
  end if;
end $$;
select 'verify-isolation-lock-order: all explicit row-lock entrypoints fenced' as result;
