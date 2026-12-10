#!/usr/bin/env node
/**
 * Drains `notification_outbox`.
 *
 *   node scripts/send-notifications.mjs                 # preview only (default)
 *   node scripts/send-notifications.mjs --once          # claim, send, record
 *   node scripts/send-notifications.mjs --once --batch=50
 *   node scripts/send-notifications.mjs --once --redirect=me@example.com
 *
 * Preview is the default on purpose: the first thing anyone runs against a new
 * project should not be a mailer. Preview calls `preview_notifications()`, which
 * takes no lease and writes nothing, so it is safe to run in production at any
 * time.
 *
 * A real run first does two writes that only it can do:
 *
 *   expire_waitlist_holds()   frees seats whose waitlist hold ran out, tells the
 *                             member, and promotes the next person. This is why
 *                             the worker exists as a clock, not just a mailer.
 *   enqueue_due_reminders()   writes the 24-hour reminders for meetups that have
 *                             come within a day.
 *
 * Both happen in `--once` only: preview shows the queue as it stands and must
 * stay safe to run against production at any time. `--no-reminders` and
 * `--no-holds` skip a step individually, for the window between deploying this
 * script and applying its migration.
 *
 * All the state machine lives in SQL (`claim_notifications`,
 * `finish_notification`): this script claims a batch, renders it with the same
 * copy the product uses, hands each message to a transport, and reports what the
 * database said. It never decides who gets a message, and it never retries by
 * itself — a failed send goes back to the queue with backoff, and the row is
 * parked after the ceiling.
 *
 * Environment:
 *   SUPABASE_URL / EXPO_PUBLIC_SUPABASE_URL   project URL
 *   SUPABASE_SERVICE_ROLE_KEY                 required; the dispatch RPCs are
 *                                             granted to service_role only
 *   RESEND_API_KEY                            email transport
 *   MAIL_FROM                                 e.g. "NómadaLingo <hola@nomadalingo.com>"
 *
 * Exit codes: 0 nothing to do or everything handled, 1 a message failed (it has
 * gone back to the queue with backoff), 2 the worker cannot run at all —
 * missing credentials or no transport. A scheduler should retry 1, and page a
 * human for 2.
 */

import { renderNotification } from '../lib/notifications.ts';

const args = new Map();
for (const raw of process.argv.slice(2)) {
  const [flag, value] = raw.split('=');
  args.set(flag, value ?? 'true');
}

const preview = !args.has('--once');
const batch = Number(args.get('--batch') ?? 25);
const worker = args.get('--worker') ?? `worker-${process.pid}`;
const redirect = args.get('--redirect') ?? null;

const url = (process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(
  /\/+$/,
  '',
);
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

if (url !== 'https://kaomvtrzmdzpbqjevaqq.supabase.co' || !preview) {
  console.error('Development branch permits staging notification preview only; delivery is disabled.');
  process.exit(2);
}
if (!url || !serviceKey) {
  console.error(
    'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.\n' +
      'The dispatch functions are granted to service_role only, so the anon key cannot be used.',
  );
  process.exit(2);
}
if (!Number.isFinite(batch) || batch < 1 || batch > 200) {
  console.error('--batch must be between 1 and 200.');
  process.exit(2);
}

async function rpc(fn, body) {
  const response = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${fn} failed (${response.status}): ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

/**
 * `log` exists so the pipeline can be exercised end to end without a provider.
 * It refuses to run unless --dev is passed, and it says plainly that it sent
 * nothing: a script that quietly marks mail as delivered is worse than one that
 * cannot send at all.
 */
function createTransport() {
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const from = process.env.MAIL_FROM;
    if (!from) throw new Error('RESEND_API_KEY is set but MAIL_FROM is not.');
    return {
      name: 'resend',
      async send(message) {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
          }),
        });
        if (!response.ok) {
          throw new Error(`resend ${response.status}: ${(await response.text()).slice(0, 300)}`);
        }
      },
    };
  }

  if (!args.has('--dev')) {
    throw new Error(
      'No transport configured. Set RESEND_API_KEY (and MAIL_FROM), or pass --dev to print instead of sending.',
    );
  }
  return {
    name: 'log',
    async send(message) {
      console.log(`    [log transport] would send to ${message.to}: ${message.subject}`);
    },
  };
}

function printMessage(row, message) {
  console.log(`  → ${row.kind} [${row.locale}] ${message.to}`);
  console.log(`    ${message.subject}`);
  for (const line of message.text.split('\n')) console.log(`    │ ${line}`.trimEnd());
}

/**
 * Writes the reminders that are now due. Missing function means the migration
 * has not been applied yet — say which file, rather than failing with a bare 404.
 */
async function enqueueDueReminders() {
  try {
    const written = await rpc('enqueue_due_reminders', {});
    return typeof written === 'number' ? written : 0;
  } catch (error) {
    const message = String(error?.message ?? error);
    if (message.includes('404')) {
      throw new Error(
        'enqueue_due_reminders is missing from this project. Apply ' +
          'supabase/migrations/20261124000200_event_reminders.sql, or pass --no-reminders.',
        { cause: error },
      );
    }
    throw error;
  }
}

/**
 * Frees the seats whose hold has run out. This mutates the roster, so it is the
 * one call here that can look like "the worker took my seat away" — which is
 * exactly what it is, and why the member is emailed separately.
 */
async function expireWaitlistHolds() {
  try {
    const freed = await rpc('expire_waitlist_holds', {});
    return typeof freed === 'number' ? freed : 0;
  } catch (error) {
    const message = String(error?.message ?? error);
    if (message.includes('404')) {
      throw new Error(
        'expire_waitlist_holds is missing from this project. Apply ' +
          'supabase/migrations/20261124000300_waitlist_hold.sql, or pass --no-holds.',
        { cause: error },
      );
    }
    throw error;
  }
}

async function runPreview() {
  const rows = await rpc('preview_notifications', { batch_size: batch });
  if (!rows.length) {
    console.log('Nothing is due. The queue is empty.');
    return 0;
  }
  console.log(`${rows.length} message${rows.length === 1 ? '' : 's'} due (preview — nothing claimed, nothing sent)\n`);
  let deliverable = 0;
  for (const row of rows) {
    const outcome = renderNotification(row);
    if (outcome.deliver) {
      deliverable += 1;
      printMessage(row, outcome.message);
    } else {
      console.log(`  → ${row.kind} [${row.locale}] would be skipped: ${outcome.reason} — ${outcome.detail}`);
    }
    console.log('');
  }
  console.log(`${deliverable} of ${rows.length} would be delivered.`);
  return 0;
}

async function runOnce(transport) {
  console.log(`Draining with the ${transport.name} transport as ${worker}\n`);

  // Holds first: expiring one frees a seat and promotes the next person, and
  // that promotion should be in the same batch this run drains.
  if (!args.has('--no-holds')) {
    const freed = await expireWaitlistHolds();
    if (freed > 0) {
      console.log(
        `Released ${freed} expired hold${freed === 1 ? '' : 's'} and refilled from the waitlist.\n`,
      );
    }
  }

  if (!args.has('--no-reminders')) {
    const queued = await enqueueDueReminders();
    console.log(
      queued > 0
        ? `Queued ${queued} reminder${queued === 1 ? '' : 's'} for meetups within 24 hours.\n`
        : 'No reminders are due yet.\n',
    );
  }

  const totals = { sent: 0, skipped: 0, failed: 0 };

  for (;;) {
    const rows = await rpc('claim_notifications', { batch_size: batch, worker });
    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      const outcome = renderNotification(row);
      if (!outcome.deliver) {
        // No address, cancelled meetup, no copy: not a failure, a dead end.
        await rpc('finish_notification', {
          target_id: row.id,
          outcome: 'skipped',
          detail: outcome.reason,
        });
        totals.skipped += 1;
        console.log(`  – ${row.kind} skipped: ${outcome.reason}`);
        continue;
      }

      const message = redirect ? { ...outcome.message, to: redirect } : outcome.message;
      try {
        await transport.send(message);
        await rpc('finish_notification', { target_id: row.id, outcome: 'sent' });
        totals.sent += 1;
        console.log(`  ✓ ${row.kind} [${row.locale}] → ${message.to}`);
      } catch (error) {
        const detail = String(error?.message ?? error).slice(0, 300);
        await rpc('finish_notification', {
          target_id: row.id,
          outcome: 'failed',
          detail,
        });
        totals.failed += 1;
        console.error(`  ✗ ${row.kind} [${row.locale}] failed: ${detail}`);
      }
    }

    if (rows.length < batch) break;
  }

  console.log(
    `\nsent ${totals.sent} · skipped ${totals.skipped} · failed ${totals.failed}` +
      (redirect ? ` (all redirected to ${redirect})` : ''),
  );

  if (totals.sent === 0 && totals.skipped === 0 && totals.failed === 0) {
    console.log('Nothing was due.');
  }
  return totals.failed > 0 ? 1 : 0;
}

// Configuration failures exit 2, so a scheduler can tell "this worker cannot
// run" from "a message failed" (which exits 1 and is worth looking at). Both
// are fatal here — the loop below never retries on its own.
let transport = null;
if (!preview) {
  try {
    transport = createTransport();
  } catch (error) {
    console.error(String(error?.message ?? error));
    process.exit(2);
  }
}

try {
  process.exitCode = preview ? await runPreview() : await runOnce(transport);
} catch (error) {
  console.error(String(error?.message ?? error));
  process.exitCode = 1;
}
