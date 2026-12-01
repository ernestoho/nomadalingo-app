-- LOCAL VERIFICATION ONLY — never applied to the hosted Supabase project.
--
-- Replays the sponsor-offer contract against a throwaway Postgres:
--   1. a new venue is a draft, and drafts are invisible to the public
--   2. a sponsored venue cannot exist without bilingual offer and terms
--   3. claiming is idempotent: the second tap returns the same code
--   4. a member cannot forge a claim row directly (RLS)
--   5. redeeming is staff-only, single-use, and says which case happened
--   6. an avatar path must live under the member's own folder
--   7. the two races -- claim and redeem -- are exercised in
--      scripts/db-local.sh, which runs them in two real sessions
--
-- Runs after verify-meetups.sql, whose fixtures it reuses:
--   1111 owner (staff), 5555 ana, 6666 bruno, 7777 carla.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- 3 (setup) — one published sponsor venue, and one draft prospect
-- ---------------------------------------------------------------------------

insert into public.venues (id, name, area, address, kind, sponsored, perk_es, perk_en, terms_es, terms_en, published)
values (
  'dddddddd-0000-0000-0000-000000000001',
  'Cowork Punta Cana', 'Bávaro', 'Av. Alemania 12', 'cowork',
  true,
  'Café de bienvenida con tu pase de día',
  'Welcome coffee with your day pass',
  'Muestra el código en recepción. Un canje por persona.',
  'Show the code at reception. One redemption per person.',
  true
)
on conflict (id) do nothing;

insert into public.venues (id, name, area, address, kind, published)
values (
  'dddddddd-0000-0000-0000-000000000002',
  'Prospect Venue', 'Cap Cana', 'Not announced yet', 'network', false
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 1 — a new venue is a draft unless it says otherwise
-- ---------------------------------------------------------------------------

insert into public.venues (id, name, area, address)
values ('dddddddd-0000-0000-0000-000000000003', 'Default Venue', 'Punta Cana', 'Nowhere 1')
on conflict (id) do nothing;

do $$
declare
  is_published boolean;
  venue_kind_value public.venue_kind;
begin
  select published, kind into is_published, venue_kind_value
    from public.venues where id = 'dddddddd-0000-0000-0000-000000000003';
  if is_published then
    raise exception 'FAIL: a new venue was published by default';
  end if;
  if venue_kind_value <> 'social' then
    raise exception 'FAIL: new venue kind should default to social, got %', venue_kind_value;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 1 — the public cannot see a draft
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;

do $$
declare
  visible integer;
begin
  select count(*) into visible from public.venues
   where id in ('dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000002');
  if visible <> 1 then
    raise exception 'FAIL: anon saw % venues, expected only the published one', visible;
  end if;
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- 2 — an offer without terms is refused
-- ---------------------------------------------------------------------------

do $$
begin
  begin
    insert into public.venues (id, name, area, address, kind, sponsored, perk_es, perk_en, published)
    values ('dddddddd-0000-0000-0000-000000000004', 'Half Offer', 'Bávaro', 'Nowhere 2',
            'cowork', true, 'Café gratis', 'Free coffee', true);
    raise exception 'FAIL: a sponsored venue was accepted without terms';
  exception
    when check_violation then null; -- expected
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- 3 — claiming is idempotent
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  first_code text;
  second_code text;
  claim_rows integer;
begin
  select code into first_code from public.claim_venue_perk('dddddddd-0000-0000-0000-000000000001');
  select code into second_code from public.claim_venue_perk('dddddddd-0000-0000-0000-000000000001');

  if first_code <> second_code then
    raise exception 'FAIL: a second claim produced a different code (% vs %)', first_code, second_code;
  end if;

  if first_code !~ '^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' then
    raise exception 'FAIL: unexpected code shape %', first_code;
  end if;

  select count(*) into claim_rows from public.venue_claims
   where venue_id = 'dddddddd-0000-0000-0000-000000000001';
  if claim_rows <> 1 then
    raise exception 'FAIL: % claim rows for one member', claim_rows;
  end if;
end
$$;

-- A member sees their own claim and nobody else's.
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);

do $$
declare
  visible integer;
begin
  select count(*) into visible from public.venue_claims;
  if visible <> 0 then
    raise exception 'FAIL: another member can read % claims that are not theirs', visible;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 4 — a claim row cannot be forged
-- ---------------------------------------------------------------------------

do $$
begin
  begin
    insert into public.venue_claims (venue_id, user_id, code)
    values ('dddddddd-0000-0000-0000-000000000001', '66666666-6666-6666-6666-666666666666', 'FFFF-FFFF-FFFF');
    raise exception 'FAIL: a member inserted a claim row directly';
  exception
    when insufficient_privilege then null; -- expected: no insert policy
  end;
end
$$;

-- ---------------------------------------------------------------------------
-- 3 (cont.) — a draft venue has no offer to claim
-- ---------------------------------------------------------------------------

do $$
begin
  begin
    perform public.claim_venue_perk('dddddddd-0000-0000-0000-000000000002');
    raise exception 'FAIL: a draft venue handed out a perk';
  exception
    when no_data_found then null; -- expected: not published, not sponsored
  end;
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- 5 — redeeming is staff-only and single-use
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  stolen text;
begin
  select code into stolen from public.venue_claims limit 1; -- empty under RLS
  begin
    perform public.redeem_venue_perk('0000-0000-0000');
    raise exception 'FAIL: a member redeemed a perk';
  exception
    when insufficient_privilege then null; -- expected
  end;
end
$$;

reset role;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  member_code text;
  venue text;
  who text;
  second_failed boolean := false;
begin
  select code into member_code from public.venue_claims
   where venue_id = 'dddddddd-0000-0000-0000-000000000001';

  select venue_name, member_name into venue, who
    from public.redeem_venue_perk(member_code);

  if venue is null or who is null then
    raise exception 'FAIL: redeem returned no venue/member';
  end if;

  if (select redeemed_at from public.venue_claims where code = member_code) is null then
    raise exception 'FAIL: redeem did not stamp redeemed_at';
  end if;

  begin
    perform public.redeem_venue_perk(member_code);
  exception
    when raise_exception then second_failed := true;
  end;

  if not second_failed then
    raise exception 'FAIL: the same code redeemed twice';
  end if;

  -- The member sees the outcome on their own row.
  if not exists (
    select 1 from public.venue_claims
     where code = member_code and redeemed_at is not null
  ) then
    raise exception 'FAIL: the member cannot see that their perk was redeemed';
  end if;
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- 6 — an avatar path must belong to the member
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', false);
set role authenticated;

do $$
begin
  update public.profiles
     set avatar_path = '55555555-5555-5555-5555-555555555555/revision.jpg'
   where id = '55555555-5555-5555-5555-555555555555';

  begin
    update public.profiles
       set avatar_path = '66666666-6666-6666-6666-666666666666/stolen.jpg'
     where id = '55555555-5555-5555-5555-555555555555';
    raise exception 'FAIL: a member pointed their avatar at another member''s folder';
  exception
    when invalid_parameter_value then null; -- expected: 22023
  end;
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- 7 — linking a venue, and deleting a meetup
--
-- Both are staff RPCs because the table policies are admin-only. The rules
-- worth asserting are the two refusals: a published meetup cannot point at an
-- unpublished venue, and a meetup with reservations cannot be deleted.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  refused boolean := false;
begin
  -- A published meetup must not be linked to a venue members cannot see.
  begin
    perform public.set_event_venue(
      'cccccccc-0000-0000-0000-000000000001',
      'dddddddd-0000-0000-0000-000000000002'
    );
  exception
    when invalid_parameter_value then refused := true;
  end;

  if not refused then
    raise exception 'FAIL: a published meetup was linked to an unpublished venue';
  end if;

  -- A published venue is fine, and the link is written.
  perform public.set_event_venue(
    'cccccccc-0000-0000-0000-000000000001',
    'dddddddd-0000-0000-0000-000000000001'
  );

  if (select venue_id from public.events where id = 'cccccccc-0000-0000-0000-000000000001')
     is distinct from 'dddddddd-0000-0000-0000-000000000001' then
    raise exception 'FAIL: set_event_venue did not write the venue';
  end if;
end
$$;

do $$
declare
  busy uuid;
  refused boolean := false;
begin
  select event_id into busy from public.event_rsvps limit 1;

  if busy is not null then
    begin
      perform public.delete_event(busy);
    exception
      when raise_exception then refused := true;
    end;

    if not refused then
      raise exception 'FAIL: a meetup with reservations was deleted';
    end if;
  end if;

  -- An empty draft is a mistake being cleaned up, and that is allowed.
  perform public.delete_event('cccccccc-0000-0000-0000-000000000005');

  if exists (select 1 from public.events where id = 'cccccccc-0000-0000-0000-000000000005') then
    raise exception 'FAIL: delete_event left the draft behind';
  end if;
end
$$;

reset role;

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated"}', false);
set role authenticated;

do $$
declare
  refused boolean := false;
begin
  begin
    perform public.delete_event('cccccccc-0000-0000-0000-000000000001');
  exception
    when insufficient_privilege then refused := true;
  end;

  if not refused then
    raise exception 'FAIL: a member deleted a meetup';
  end if;
end
$$;

reset role;

select 'verify-venues: all assertions passed' as result;
