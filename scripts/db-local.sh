#!/usr/bin/env bash
# Replay every migration against a throwaway local Postgres and verify the
# meetups behaviour (waitlist promotion, capacity races, series edits, blocking).
# LOCAL ONLY: never points at the hosted project, never writes to it.
#
#   bash scripts/db-local.sh            # reset + migrate + verify
#   bash scripts/db-local.sh --keep     # migrate + verify, keep the database
#   bash scripts/db-local.sh --rollback # migrate, verify, roll back, and prove
#                                       # the pre-migration shape is restored
#
# Requires the postgresql@17 binaries: `brew install postgresql@17`.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_NAME="${DB_NAME:-nomadalingo_local}"
PORT="${PGPORT:-54329}"

for candidate in /usr/local/opt/postgresql@17/bin /opt/homebrew/opt/postgresql@17/bin; do
  if [ -d "$candidate" ]; then
    export PATH="$candidate:$PATH"
    break
  fi
done

if ! command -v psql >/dev/null 2>&1; then
  echo "psql not found. Install it with: brew install postgresql@17" >&2
  exit 1
fi

DATA_DIR="${ROOT}/.local-pg"
SOCKET_DIR="${DATA_DIR}/sock"

start_server() {
  if pg_isready -h 127.0.0.1 -p "$PORT" >/dev/null 2>&1; then
    return
  fi
  if [ ! -d "$DATA_DIR/base" ]; then
    echo "==> initdb ${DATA_DIR}"
    rm -rf "$DATA_DIR"
    initdb --pgdata="$DATA_DIR" --encoding=UTF8 --locale=C --username=postgres >/dev/null
  fi
  mkdir -p "$SOCKET_DIR"
  echo "==> starting postgres on port ${PORT}"
  pg_ctl --pgdata="$DATA_DIR" --log="$DATA_DIR/server.log" \
    --options="-p ${PORT} -k ${SOCKET_DIR} -c listen_addresses=127.0.0.1" start >/dev/null
  for _ in $(seq 1 40); do
    pg_isready -h 127.0.0.1 -p "$PORT" >/dev/null 2>&1 && return
    sleep 0.25
  done
  echo "postgres did not start; see ${DATA_DIR}/server.log" >&2
  exit 1
}

start_server

export PGHOST=127.0.0.1
export PGPORT="$PORT"
export PGUSER=postgres

if [ "${1:-}" != "--keep" ]; then
  echo "==> dropping and recreating ${DB_NAME}"
  psql -d postgres -v ON_ERROR_STOP=1 -q -c "drop database if exists ${DB_NAME};"
fi
psql -d postgres -v ON_ERROR_STOP=1 -q -c "create database ${DB_NAME};" 2>/dev/null || true

echo "==> platform shim"
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/bootstrap.sql"

for migration in "${ROOT}"/supabase/migrations/*.sql; do
  echo "==> $(basename "$migration")"
  psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "$migration"
done

echo "==> verify meetups"
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/verify-meetups.sql"

echo "==> verify venues, sponsors and photos"
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/verify-venues.sql"

echo "==> verify commerce (tickets, refunds, Club Pass)"
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/verify-commerce.sql"

echo "==> verify same-project sandbox isolation"
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/verify-sandbox-isolation.sql"

echo "==> verify isolation lock ordering"
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/verify-isolation-lock-order.sql"

echo "==> verify commerce profile deletion"
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/verify-commerce-deletion.sql"

DB_NAME="$DB_NAME" python3 "${ROOT}/scripts/test-isolation-races.py"

# ---------------------------------------------------------------------------
# Case 1 — two members competing for the final seat, in two real sessions.
# The event has capacity 1 and no RSVPs. Exactly one claim may succeed; the
# other must land on the waitlist. Anything else means the row lock is missing.
# ---------------------------------------------------------------------------

EVENT='cccccccc-0000-0000-0000-000000000002'
ANA='77777777-7777-7777-7777-777777777777'
BRUNO='88888888-8888-8888-8888-888888888888'
RACE_DIR="$(mktemp -d)"

claim() {
  psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -A -t \
    -c "select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"role\":\"authenticated\"}', false);" \
    -c "select public.claim_event_seat('${EVENT}');" | tail -1
}

echo "==> race: two members, one seat"
claim "$ANA" > "${RACE_DIR}/ana.out" 2>&1 &
ANA_PID=$!
claim "$BRUNO" > "${RACE_DIR}/bruno.out" 2>&1 &
BRUNO_PID=$!
wait "$ANA_PID" || true
wait "$BRUNO_PID" || true

ANA_OUT="$(cat "${RACE_DIR}/ana.out")"
BRUNO_OUT="$(cat "${RACE_DIR}/bruno.out")"

if ! { [ "$ANA_OUT" = 'confirmed' ] && [ "$BRUNO_OUT" = 'waitlisted' ]; } \
   && ! { [ "$ANA_OUT" = 'waitlisted' ] && [ "$BRUNO_OUT" = 'confirmed' ]; }; then
  echo "RACE FAILED: ana=${ANA_OUT} bruno=${BRUNO_OUT}" >&2
  exit 1
fi

psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -c "
do \$\$
declare
  seats integer;
  queued integer;
begin
  select count(*) into seats from public.event_rsvps where event_id = '${EVENT}';
  select count(*) into queued from public.event_waitlist where event_id = '${EVENT}';
  if seats <> 1 then
    raise exception 'FAIL: % seats sold for a capacity-1 event', seats;
  end if;
  if queued <> 1 then
    raise exception 'FAIL: % people on the waitlist, expected 1', queued;
  end if;
  if (select rsvp_count from public.events where id = '${EVENT}') <> 1 then
    raise exception 'FAIL: rsvp_count does not match the single seat';
  end if;
end
\$\$;"

echo "==> race passed (ana=${ANA_OUT}, bruno=${BRUNO_OUT})"
rm -rf "${RACE_DIR}"

# ---------------------------------------------------------------------------
# Case 5 — two workers, one notification. A queue that hands the same row to
# both senders double-mails a member; SKIP LOCKED is what prevents it.
# ---------------------------------------------------------------------------

echo "==> race: two workers, one notification"
DISPATCH_DIR="$(mktemp -d)"

# Park whatever the assertions left behind, so exactly one row is due.
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q \
  -c "update public.notification_outbox set state = 'skipped', last_error = 'harness' where state in ('pending', 'sent');" \
  -c "insert into public.notification_outbox (kind, locale) values ('rsvp_confirmed', 'es');"

claim_one() {
  psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -A -t \
    -c "select count(*) from public.claim_notifications(1, '$1');" | tail -1
}

claim_one worker-1 > "${DISPATCH_DIR}/w1.out" 2>&1 &
W1_PID=$!
claim_one worker-2 > "${DISPATCH_DIR}/w2.out" 2>&1 &
W2_PID=$!
wait "$W1_PID" || true
wait "$W2_PID" || true

W1_OUT="$(tail -1 "${DISPATCH_DIR}/w1.out")"
W2_OUT="$(tail -1 "${DISPATCH_DIR}/w2.out")"

if [ "$(( W1_OUT + W2_OUT ))" -ne 1 ]; then
  echo "DISPATCH RACE FAILED: worker-1 claimed ${W1_OUT}, worker-2 claimed ${W2_OUT}" >&2
  exit 1
fi

if [ "$(psql -d "$DB_NAME" -A -t -c "select count(*) from public.notification_outbox where state = 'pending' and attempts > 0;")" -ne 1 ]; then
  echo "DISPATCH RACE FAILED: the notification was not claimed exactly once" >&2
  exit 1
fi

echo "==> dispatch race passed (worker-1=${W1_OUT}, worker-2=${W2_OUT})"
rm -rf "${DISPATCH_DIR}"

# ---------------------------------------------------------------------------
# Case 6 — one member taps "get my code" twice at once.
#
# Both sessions pass the "do I have a claim?" read before either writes, so the
# uniqueness constraint is the only thing standing between one offer and two
# codes. Expected: one row, and both callers see the same code.
# ---------------------------------------------------------------------------

CARLA='77777777-7777-7777-7777-777777777777'
SPONSOR_VENUE='dddddddd-0000-0000-0000-000000000001'
CLAIM_DIR="$(mktemp -d)"

claim_perk() {
  # Only a line that looks like a code counts; an error leaves psql's own
  # output behind and must not be mistaken for a second, matching code.
  psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -A -t \
    -c "select set_config('request.jwt.claims', '{\"sub\":\"${CARLA}\",\"role\":\"authenticated\"}', false);" \
    -c "select code from public.claim_venue_perk('${SPONSOR_VENUE}');" 2>/dev/null \
    | grep -E '^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' | tail -1
}

echo "==> race: two claims, one member"
claim_perk > "${CLAIM_DIR}/a.out" 2>&1 &
CLAIM_A_PID=$!
claim_perk > "${CLAIM_DIR}/b.out" 2>&1 &
CLAIM_B_PID=$!
wait "$CLAIM_A_PID" || true
wait "$CLAIM_B_PID" || true

CLAIM_A="$(tail -1 "${CLAIM_DIR}/a.out")"
CLAIM_B="$(tail -1 "${CLAIM_DIR}/b.out")"

if [ -z "$CLAIM_A" ] || [ "$CLAIM_A" != "$CLAIM_B" ]; then
  echo "CLAIM RACE FAILED: a='${CLAIM_A}' b='${CLAIM_B}'" >&2
  exit 1
fi

CLAIM_ROWS="$(psql -d "$DB_NAME" -A -t -c "
  select count(*) from public.venue_claims
   where venue_id = '${SPONSOR_VENUE}' and user_id = '${CARLA}';")"

if [ "$CLAIM_ROWS" -ne 1 ]; then
  echo "CLAIM RACE FAILED: ${CLAIM_ROWS} claims for one member" >&2
  exit 1
fi

echo "==> claim race passed (one code: ${CLAIM_A})"

# ---------------------------------------------------------------------------
# Case 7 — two staff members redeem the same code at the same counter.
#
# A read-then-write would report success twice and hand out the perk twice.
# Expected: exactly one success; the other must fail.
# ---------------------------------------------------------------------------

OWNER='11111111-1111-1111-1111-111111111111'
REDEEM_DIR="$(mktemp -d)"

redeem_code() {
  # Success is the exit status, not the text: a failed redeem prints an error
  # and an empty result, and treating that as a value is how the first version
  # of this test reported 32 "successes".
  if psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -A -t \
    -c "select set_config('request.jwt.claims', '{\"sub\":\"${OWNER}\",\"role\":\"authenticated\"}', false);" \
    -c "select 1 from public.redeem_venue_perk('${CLAIM_A}');" >/dev/null 2>&1; then
    echo 1
  else
    echo 0
  fi
}

echo "==> race: two staff, one code"
redeem_code > "${REDEEM_DIR}/a.out" 2>&1 &
REDEEM_A_PID=$!
redeem_code > "${REDEEM_DIR}/b.out" 2>&1 &
REDEEM_B_PID=$!
wait "$REDEEM_A_PID" || true
wait "$REDEEM_B_PID" || true

REDEEM_A="$(tail -1 "${REDEEM_DIR}/a.out" | tr -dc '0-9')"
REDEEM_B="$(tail -1 "${REDEEM_DIR}/b.out" | tr -dc '0-9')"

if [ "$(( ${REDEEM_A:-0} + ${REDEEM_B:-0} ))" -ne 1 ]; then
  echo "REDEEM RACE FAILED: success counts ${REDEEM_A:-0} + ${REDEEM_B:-0}, expected 1" >&2
  exit 1
fi

if [ "$(psql -d "$DB_NAME" -A -t -c "
      select count(*) from public.venue_claims
       where code = '${CLAIM_A}' and redeemed_at is not null;")" -ne 1 ]; then
  echo "REDEEM RACE FAILED: the claim was not stamped exactly once" >&2
  exit 1
fi

echo "==> redeem race passed (${REDEEM_A} + ${REDEEM_B} successes)"
rm -rf "${CLAIM_DIR}" "${REDEEM_DIR}"

# ---------------------------------------------------------------------------
# Case 8 — two members, one paid seat.
#
# Both sessions pass the capacity read before either writes. The event row
# lock in begin_event_checkout is what has to serialize them. Expected: exactly
# one checkout, one refusal, and one held seat.
# ---------------------------------------------------------------------------

PAID_RACE_EVENT='cccccccc-0000-0000-0000-000000000009'
psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/commerce-race-fixtures.sql"
ANA='95555555-5555-5555-5555-555555555555'
BRUNO='96666666-6666-6666-6666-666666666666'
PAID_DIR="$(mktemp -d)"

begin_paid_checkout() {
  if psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -A -t \
    -c "select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"role\":\"authenticated\"}', false);" \
    -c "select id from public.begin_event_checkout('${PAID_RACE_EVENT}');" >"$2" 2>&1; then
    echo 1
  else
    echo 0
  fi
}

echo "==> race: two members, one paid seat"
begin_paid_checkout "$ANA" "${PAID_DIR}/ana.out" > "${PAID_DIR}/ana.status" &
PAID_A_PID=$!
begin_paid_checkout "$BRUNO" "${PAID_DIR}/bruno.out" > "${PAID_DIR}/bruno.status" &
PAID_B_PID=$!
wait "$PAID_A_PID" || true
wait "$PAID_B_PID" || true

PAID_SUCCESSES=$(( $(cat "${PAID_DIR}/ana.status") + $(cat "${PAID_DIR}/bruno.status") ))
if [ "$PAID_SUCCESSES" -ne 1 ]; then
  echo "PAID RACE FAILED: ${PAID_SUCCESSES} checkouts for one paid seat" >&2
  exit 1
fi

if ! grep -q "event_full" "${PAID_DIR}/ana.out" "${PAID_DIR}/bruno.out"; then
  echo "PAID RACE FAILED: the losing attempt was not refused with event_full" >&2
  exit 1
fi

PAID_CHECKOUTS="$(psql -d "$DB_NAME" -A -t -c "
  select count(*) from public.payment_checkouts
   where event_id = '${PAID_RACE_EVENT}';")"
PAID_SEATS="$(psql -d "$DB_NAME" -A -t -c "
  select count(*) from public.event_rsvps
   where event_id = '${PAID_RACE_EVENT}';")"

if [ "$PAID_CHECKOUTS" -ne 1 ] || [ "$PAID_SEATS" -ne 1 ]; then
  echo "PAID RACE FAILED: ${PAID_CHECKOUTS} checkouts / ${PAID_SEATS} seats" >&2
  exit 1
fi

echo "==> paid seat race passed (one checkout, one held seat)"
rm -rf "${PAID_DIR}"

# ---------------------------------------------------------------------------
# Case 9 — release and capture race for the same checkout.
#
# Both transitions lock the event row, so they serialize. Expected: exactly one
# wins; a released checkout has no seat, a capturing checkout still does. What
# must never happen is both succeeding — money captured against a released seat.
# ---------------------------------------------------------------------------

CAPTURE_RACE_EVENT='cccccccc-0000-0000-0000-00000000000c'
CARLA='97777777-7777-7777-7777-777777777777'
CAPTURE_DIR="$(mktemp -d)"

CAPTURE_CHECKOUT="$(psql -d "$DB_NAME" -q -A -t \
  -c "select set_config('request.jwt.claims', '{\"sub\":\"${CARLA}\",\"role\":\"authenticated\"}', false);" \
  -c "select id from public.begin_event_checkout('${CAPTURE_RACE_EVENT}');" | tail -1)"

psql -d "$DB_NAME" -q -c "
  update public.payment_checkouts
     set state = 'approval_pending', paypal_order_id = 'ORDER-RACE-1'
   where id = '${CAPTURE_CHECKOUT}';"

release_or_capture() {
  if psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -A -t \
    -c "$1" >"$2" 2>&1; then
    echo 1
  else
    echo 0
  fi
}

echo "==> race: release versus capture"
release_or_capture "select public.release_checkout('${CAPTURE_CHECKOUT}','cancelled');" \
  "${CAPTURE_DIR}/release.out" > "${CAPTURE_DIR}/release.status" &
REL_PID=$!
release_or_capture "select public.lock_checkout_capture('${CAPTURE_CHECKOUT}');" \
  "${CAPTURE_DIR}/capture.out" > "${CAPTURE_DIR}/capture.status" &
CAP_PID=$!
wait "$REL_PID" || true
wait "$CAP_PID" || true

CAPTURE_SUCCESSES=$(( $(cat "${CAPTURE_DIR}/release.status") + $(cat "${CAPTURE_DIR}/capture.status") ))
if [ "$CAPTURE_SUCCESSES" -ne 1 ]; then
  echo "CAPTURE RACE FAILED: ${CAPTURE_SUCCESSES} transitions won, expected 1" >&2
  exit 1
fi

CAPTURE_STATE="$(psql -d "$DB_NAME" -A -t -c "
  select state from public.payment_checkouts where id = '${CAPTURE_CHECKOUT}';")"
CAPTURE_SEATS="$(psql -d "$DB_NAME" -A -t -c "
  select count(*) from public.event_rsvps where payment_checkout_id = '${CAPTURE_CHECKOUT}';")"

case "$CAPTURE_STATE" in
  capturing) EXPECTED_SEATS=1 ;;
  cancelled) EXPECTED_SEATS=0 ;;
  *)
    echo "CAPTURE RACE FAILED: unexpected state '${CAPTURE_STATE}'" >&2
    exit 1
    ;;
esac

if [ "$CAPTURE_SEATS" -ne "$EXPECTED_SEATS" ]; then
  echo "CAPTURE RACE FAILED: state ${CAPTURE_STATE} with ${CAPTURE_SEATS} seats" >&2
  exit 1
fi

echo "==> release/capture race passed (${CAPTURE_STATE}, ${CAPTURE_SEATS} seat)"
rm -rf "${CAPTURE_DIR}"

# ---------------------------------------------------------------------------
# Optional: prove the way back.
#
# The migrations are additive, and that claim is only worth something if the
# rollback is exercised rather than described. Reverse order, then assert the
# 1.0 shape is back -- including the read policy that shipped with it.
# ---------------------------------------------------------------------------

if [ "${1:-}" = "--rollback" ]; then
  psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/cleanup-commerce-race-fixtures.sql"
  echo "==> rollback: applying down migrations (reverse order)"
  for down in $(ls -r "${ROOT}"/supabase/rollback/*.down.sql); do
    echo "  $(basename "$down")"
    psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "$down"
  done

  echo "==> rollback: verifying the pre-migration shape"
  psql -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "${ROOT}/supabase/local/verify-rollback.sql"
fi

echo "==> all local checks passed"
