#!/usr/bin/env python3
"""LOCAL ONLY. Actual psql sessions with a verified blocking edge, not sleeps
pretending to prove concurrency. Called with the local harness's PG* settings.
"""
import os
import subprocess

DB = os.environ['DB_NAME']
assert os.environ.get('PGHOST') == '127.0.0.1', 'local host required'
ARGS = ['psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-d', DB]


def run(sql):
    result = subprocess.run(ARGS, input=sql, text=True, capture_output=True)
    assert result.returncode == 0, result.stderr
    return result.stdout.strip()


def session():
    process = subprocess.Popen(ARGS, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, text=True, bufsize=1)
    send(process, "set statement_timeout='15s'; select pg_backend_pid();")
    return process, int(process.stdout.readline().strip())


def send(process, sql):
    process.stdin.write(sql + '\n')
    process.stdin.flush()


def until(process, marker):
    while True:
        line = process.stdout.readline()
        if not line:
            raise AssertionError(process.stderr.read())
        if line.strip() == marker:
            return


def race(label, setup, first, second, expected_error, verify, advisory_only=False):
    run(setup)
    a, aid = session()
    b, bid = session()
    try:
        send(a, first + '\n\\echo HELD')
        until(a, 'HELD')
        send(b, second + '\n\\echo SECOND_DONE')
        # This is the contention assertion: verify that the other connection is
        # waiting on this transaction's advisory fence before releasing it.
        advisory = f"and exists(select 1 from pg_stat_activity where pid={bid} and wait_event='advisory')" if advisory_only else ''
        send(a, f"""do $$ begin
          for attempt in 1..500 loop
            if {aid}=any(pg_blocking_pids({bid})) {advisory} then return; end if;
            perform pg_sleep(0.01);
          end loop;
          raise exception 'FAIL: second connection never blocked';
        end $$;
        \\echo BLOCK_CONFIRMED""")
        until(a, 'BLOCK_CONFIRMED')
        send(a, 'commit;\n\\q')
        a.stdin.close()
        assert a.wait(timeout=20) == 0, a.stderr.read()
        if expected_error:
            assert b.wait(timeout=20) != 0, 'both conflicting operations committed'
            error = b.stderr.read()
            assert expected_error in error, error
            assert 'deadlock' not in error.lower(), error
        else:
            until(b, 'SECOND_DONE')
            send(b, '\\q')
            b.stdin.close()
            assert b.wait(timeout=20) == 0, b.stderr.read()
        assert run(verify) == 't', 'post-race invariant failed'
        print(f'==> isolation race passed ({label}; blocking verified)')
    finally:
        for process in (a, b):
            if process.poll() is None:
                process.kill()
                process.wait()


for n, operation in enumerate(('claim', 'redeem'), start=1):
    for registration_first in (True, False):
        suffix = n * 10 + int(registration_first)
        target = f'93333333-0000-0000-0000-{suffix:012d}'
        owner = f'93222222-0000-0000-0000-{suffix:012d}'
        code = f'ISOLATION-RACE-{suffix}'
        setup = f"insert into auth.users(id,email) values ('{target}','race-{suffix}@local'),('{owner}','owner-{suffix}@local');"
        if operation == 'redeem':
            setup += f"insert into public.venue_claims(user_id,venue_id,code) values ('{owner}','dddddddd-0000-0000-0000-000000000001','{code}');"
            write = f"update public.venue_claims set redeemed_by='{target}',redeemed_at=now() where code='{code}';"
        else:
            write = f"insert into public.venue_claims(user_id,venue_id,code) values ('{target}','dddddddd-0000-0000-0000-000000000001','{code}');"
        register = f"insert into commerce_private.fixture_members(user_id) values ('{target}');"
        if registration_first:
            first, second, error = 'begin;' + register, write, 'sandbox_perks_forbidden'
            verify = f"select exists(select 1 from commerce_private.fixture_members where user_id='{target}') and not exists(select 1 from public.venue_claims where user_id='{target}' or redeemed_by='{target}');"
        else:
            first, second, error = 'begin;' + write, register, 'fixture_has_history'
            verify = f"select not exists(select 1 from commerce_private.fixture_members where user_id='{target}') and exists(select 1 from public.venue_claims where user_id='{target}' or redeemed_by='{target}');"
        race(f'{operation}, registration {"first" if registration_first else "second"}', setup, first, second, error, verify)

# A real deletion waits before taking the parent row, not after locking it and
# deadlocking against the writer's claimant/redeemer SHARE locks.
race('redeem versus profile deletion', """
insert into auth.users(id,email) values
 ('93333333-0000-0000-0000-000000000099','delete-race@local'),
 ('93222222-0000-0000-0000-000000000099','delete-owner@local');
insert into public.venue_claims(user_id,venue_id,code) values
 ('93222222-0000-0000-0000-000000000099','dddddddd-0000-0000-0000-000000000001','DELETE-RACE');
""", "begin; update public.venue_claims set redeemed_by='93333333-0000-0000-0000-000000000099',redeemed_at=now() where code='DELETE-RACE';",
     "delete from auth.users where id='93333333-0000-0000-0000-000000000099';", None,
     "select not exists(select 1 from public.profiles where id='93333333-0000-0000-0000-000000000099') and exists(select 1 from public.venue_claims where code='DELETE-RACE' and redeemed_at is not null and redeemed_by is null);")

race('profile deletion before redeem', """
insert into auth.users(id,email) values
 ('93333333-0000-0000-0000-000000000098','delete-first@local'),
 ('93222222-0000-0000-0000-000000000098','delete-first-owner@local');
insert into public.venue_claims(user_id,venue_id,code) values
 ('93222222-0000-0000-0000-000000000098','dddddddd-0000-0000-0000-000000000001','DELETE-FIRST');
""", "begin; delete from auth.users where id='93333333-0000-0000-0000-000000000098';",
     "update public.venue_claims set redeemed_by='93333333-0000-0000-0000-000000000098',redeemed_at=now() where code='DELETE-FIRST';",
     'violates foreign key constraint',
     "select not exists(select 1 from public.profiles where id='93333333-0000-0000-0000-000000000098') and exists(select 1 from public.venue_claims where code='DELETE-FIRST' and redeemed_by is null and redeemed_at is null);")

# Two explicit transactions which already wrote history must not deadlock while
# upgrading shared fences. One gets the documented serialization retry instead.
run("""insert into auth.users(id,email) values
 ('93333333-0000-0000-0000-000000000097','upgrade-a@local'),
 ('93222222-0000-0000-0000-000000000097','upgrade-b@local');""")
a, _ = session()
b, _ = session()
try:
    send(a, "begin; update public.profiles set display_name=display_name where id='93333333-0000-0000-0000-000000000097';\n\\echo SHARED")
    until(a, 'SHARED')
    send(b, "begin; update public.profiles set display_name=display_name where id='93222222-0000-0000-0000-000000000097';\n\\echo SHARED")
    until(b, 'SHARED')
    send(a, "delete from auth.users where id='93333333-0000-0000-0000-000000000097';")
    assert a.wait(timeout=20) != 0
    error = a.stderr.read()
    assert 'identity_fence_retry' in error and 'deadlock' not in error.lower(), error
    send(b, "delete from auth.users where id='93222222-0000-0000-0000-000000000097'; commit;\n\\q")
    b.stdin.close()
    assert b.wait(timeout=20) == 0, b.stderr.read()
    assert run("select exists(select 1 from public.profiles where id='93333333-0000-0000-0000-000000000097') and not exists(select 1 from public.profiles where id='93222222-0000-0000-0000-000000000097');") == 't'
    print('==> isolation race passed (shared-fence upgrade retries without deadlock)')
finally:
    for process in (a, b):
        if process.poll() is None:
            process.kill()
            process.wait()

# Pause INSIDE the RPC, after its explicit parent lock but before its first
# fenced write. Pausing after the completed RPC would let the old bug pass.
# This local-only trigger sorts before the production statement-fence trigger.
run(r"""
create function public.local_pause_staff_write() returns trigger language plpgsql as $$
declare waiter integer;
begin
  if current_setting('test.isolation_hook',true) is distinct from tg_table_name then return null; end if;
  waiter:=current_setting('test.isolation_waiter')::integer;
  raise notice 'AT_PARENT_LOCK';
  if not exists(select 1 from pg_locks where pid=pg_backend_pid() and locktype='advisory'
    and classid=7192026 and objid=3 and objsubid=2 and mode='ShareLock' and granted) then
    raise exception 'FAIL: RPC locked event before shared fence';
  end if;
  for attempt in 1..1000 loop
    if pg_backend_pid()=any(pg_blocking_pids(waiter)) then
      if not exists(select 1 from pg_stat_activity where pid=waiter and wait_event='advisory') then
        raise exception 'FAIL: deletion reached parent rows before waiting for fence';
      end if;
      return null;
    end if;
    perform pg_sleep(0.01);
  end loop;
  raise exception 'FAIL: deletion did not wait for RPC fence';
end $$;
create trigger aaa_local_pause before update on public.events for each statement execute function public.local_pause_staff_write();
create trigger aaa_local_pause before insert on public.payment_event_terms for each statement execute function public.local_pause_staff_write();
""")

for operation in ('capacity', 'pricing'):
    for rpc_first in (True, False):
        suffix = (61 if operation == 'capacity' else 71) + int(rpc_first)
        target = f'93333333-0000-0000-0000-{suffix:012d}'
        event = f'cccccccc-0000-0000-0000-{suffix:012d}'
        setup = f"""
          insert into auth.users(id,email) values ('{target}','staff-lock-{suffix}@local');
          insert into public.events(id,title_es,title_en,starts_at,ends_at,capacity,published)
          values ('{event}','Local lock test {suffix}','Local lock test {suffix}',now()+interval '3 days',now()+interval '4 days',1,true);
          select set_config('request.jwt.claims','{{"sub":"{target}","role":"authenticated"}}',false);
          select public.claim_event_seat('{event}');
          update public.commerce_settings set environment='live';
        """
        owner = "select set_config('request.jwt.claims','{\"sub\":\"11111111-1111-1111-1111-111111111111\",\"role\":\"authenticated\"}',false);"
        if operation == 'capacity':
            rpc = f"select public.set_event_capacity('{event}',2);"
            hook = 'events'
            extra = f"and (select capacity=2 from public.events where id='{event}')"
        else:
            rpc = f"select public.staff_commerce_save('event','{event}','{{\"amount_minor\":500,\"cancellation_es\":\"test\",\"cancellation_en\":\"test\",\"refund_cutoff_hours\":24,\"approved\":true}}');"
            hook = 'payment_event_terms'
            extra = f"and exists(select 1 from public.payment_event_terms where event_id='{event}' and environment='live' and amount_minor=500 and refund_cutoff_hours=24)"
        deletion = f"delete from auth.users where id='{target}';"
        verify = f"select not exists(select 1 from public.profiles where id='{target}') and not exists(select 1 from public.event_rsvps where event_id='{event}') and (select rsvp_count=0 from public.events where id='{event}') {extra};"
        label = f'{operation} versus account deletion, {"RPC" if rpc_first else "deletion"} first'
        if not rpc_first:
            race(label, setup, 'begin;' + deletion, owner + rpc, None, verify, advisory_only=True)
            continue
        run(setup)
        a, aid = session()
        b, bid = session()
        try:
            send(a, f"begin; {owner} set local test.isolation_hook='{hook}'; set local test.isolation_waiter='{bid}'; {rpc}\n\\echo RPC_DONE")
            # psql prints NOTICE immediately while the RPC is still running.
            while True:
                notice = a.stderr.readline()
                assert notice, 'RPC never reached the parent-lock pause'
                if 'AT_PARENT_LOCK' in notice:
                    break
            send(b, deletion + '\n\\echo DELETE_DONE')
            until(a, 'RPC_DONE')
            send(a, 'commit;\n\\q')
            a.stdin.close()
            assert a.wait(timeout=20) == 0, a.stderr.read()
            until(b, 'DELETE_DONE')
            send(b, '\\q')
            b.stdin.close()
            assert b.wait(timeout=20) == 0, b.stderr.read()
            assert run(verify) == 't'
            print(f'==> isolation race passed ({label}; in-RPC parent-lock pause verified)')
        finally:
            for process in (a, b):
                if process.poll() is None:
                    process.kill()
                    process.wait()

run("drop trigger aaa_local_pause on public.events; drop trigger aaa_local_pause on public.payment_event_terms; drop function public.local_pause_staff_write();")
