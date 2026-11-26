#!/usr/bin/env node
/**
 * End-to-end check of `scripts/send-notifications.mjs` without Supabase.
 *
 * The local harness replays the schema with raw psql — there is no PostgREST —
 * so the worker's own plumbing would otherwise go unproven until it first ran
 * against production. This script stands up a fake PostgREST that serves the
 * three dispatch RPCs with the exact row shape `preview_notifications` returns,
 * runs the worker CLI against it, and asserts what the CLI reported and what
 * it wrote back:
 *
 *   * `--once` without a transport refuses to run and explains why;
 *   * claiming loops until the server returns fewer rows than the batch;
 *   * a deliverable row is sent through the log transport and marked `sent`;
 *   * a row with no address is skipped, not retried, with its reason recorded;
 *   * `finish_notification` is called once per claimed row and never more;
 *   * preview mode claims nothing and writes nothing.
 *
 *   node scripts/check-dispatch-worker.mjs
 */

import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'send-notifications.mjs');

// Future times: the renderer refuses to send copy about a meetup that is over,
// and this fixture must not turn into that case when the calendar moves on.
const SOON = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
const SOON_END = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000).toISOString();

/** One row in the shape the real dispatch functions return. */
const ROW = {
  id: '11111111-1111-4111-8111-111111111101',
  kind: 'rsvp_confirmed',
  locale: 'es',
  attempts: 1,
  payload: {},
  user_id: '77777777-7777-7777-7777-777777777777',
  member_name: 'Ana Torres',
  member_email: 'ana@local',
  event_id: 'cccccccc-0000-0000-0000-000000000002',
  event_title_es: 'Intercambio',
  event_title_en: 'Exchange',
  starts_at: SOON,
  ends_at: SOON_END,
  event_area: 'Bávaro',
  location_name: null,
  venue_name: 'Marina Cap Cana',
  venue_area: 'Cap Cana',
  venue_address: 'Boulevard Fishing Lodge',
  entry_notes_es: null,
  entry_notes_en: null,
  public_slug: 'intercambio-26-nov',
  cost_dop: 0,
  cost_note_es: null,
  cost_note_en: null,
  cancelled_at: null,
  cancel_reason_es: null,
  cancel_reason_en: null,
  capacity: 16,
  rsvp_count: 9,
  waitlist_position: null,
  created_at: '2026-11-24T02:00:00+00:00',
};

/** Rows served by the fake — three, to force two claim rounds at batch 2. */
const QUEUE = [
  ROW,
  // No address anywhere: the worker must skip it, not attempt a send.
  { ...ROW, id: '11111111-1111-4111-8111-111111111102', member_email: null },
  { ...ROW, id: '11111111-1111-4111-8111-111111111103', locale: 'en' },
];

let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`  ✗ ${message}`);
};

function runCli(args, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script, ...args], {
      env: { ...process.env, ...env },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function withFakePostgREST(handler) {
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const reply = (status, payload) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(payload === undefined ? '' : JSON.stringify(payload));
      };
      handler(request.url ?? '', body, reply);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, close: () => new Promise((resolve) => server.close(resolve)) };
}

console.log('1. --once without any transport must refuse:');
{
  const { code, stderr } = await runCli(['--once'], {
    SUPABASE_URL: 'http://127.0.0.1:1',
    SUPABASE_SERVICE_ROLE_KEY: 'smoke',
    RESEND_API_KEY: '',
    MAIL_FROM: '',
  });
  // Exit 2: a configuration problem, not a delivery failure.
  if (code !== 2) fail(`expected exit 2 for a missing transport, got ${code}`);
  if (!stderr.includes('No transport configured') || !stderr.includes('--dev')) {
    fail(`refusal does not explain the way out:\n${stderr}`);
  } else {
    console.log('  ✓ refused with an explanation');
  }
}

console.log('\n2. --once --dev drains the queue end to end:');
{
  const calls = { claim: 0, finish: [], preview: 0, enqueue: 0, holds: 0 };
  const { url, close } = await withFakePostgREST((route, body, reply) => {
    if (route.endsWith('/rpc/expire_waitlist_holds')) {
      calls.holds += 1;
      reply(200, 0);
    } else if (route.endsWith('/rpc/enqueue_due_reminders')) {
      calls.enqueue += 1;
      reply(200, 1);
    } else if (route.endsWith('/rpc/claim_notifications')) {
      calls.claim += 1;
      // Batch 2: two rows, then the last one, then nothing — the loop's end
      // condition is "fewer rows than the batch", not "empty".
      reply(200, QUEUE.slice(Math.max(0, (calls.claim - 1) * 2)).slice(0, 2));
    } else if (route.endsWith('/rpc/finish_notification')) {
      calls.finish.push(JSON.parse(body));
      reply(204);
    } else if (route.endsWith('/rpc/preview_notifications')) {
      calls.preview += 1;
      reply(200, QUEUE);
    } else {
      reply(404, { message: `unexpected route ${route}` });
    }
  });

  try {
    const { code, stdout, stderr } = await runCli(['--once', '--batch=2', '--worker=smoke', '--dev'], {
      SUPABASE_URL: url,
      SUPABASE_SERVICE_ROLE_KEY: 'smoke',
    });
    if (code !== 0) fail(`expected exit 0, got ${code}\n${stdout}\n${stderr}`);
    if (calls.enqueue !== 1) fail(`expected exactly one reminder enqueue, got ${calls.enqueue}`);
    if (calls.holds !== 1) fail(`expected exactly one hold sweep, got ${calls.holds}`);
    if (calls.claim !== 2) fail(`expected 2 claim calls, got ${calls.claim}`);
    if (calls.finish.length !== 3) fail(`expected one finish call per row (3), got ${calls.finish.length}`);

    const byId = new Map(calls.finish.map((call) => [call.target_id, call]));
    const sent = byId.get('11111111-1111-4111-8111-111111111101');
    const skipped = byId.get('11111111-1111-4111-8111-111111111102');
    const sentEn = byId.get('11111111-1111-4111-8111-111111111103');
    if (!sent || sent.outcome !== 'sent') fail(`the first row was not marked sent: ${JSON.stringify(sent)}`);
    if (!skipped || skipped.outcome !== 'skipped' || skipped.detail !== 'no_email') {
      fail(`the addressless row was not skipped with its reason: ${JSON.stringify(skipped)}`);
    }
    if (!sentEn || sentEn.outcome !== 'sent') fail(`the english row was not marked sent: ${JSON.stringify(sentEn)}`);

    if (!stdout.includes('sent 2 · skipped 1 · failed 0')) {
      fail(`the summary does not match what the server recorded:\n${stdout}`);
    }
    if (!stdout.includes('Queued 1 reminder')) fail('the queued reminder was not reported');
    if (!stdout.includes('would send to ana@local')) fail('the log transport did not report the message');
    if (!stdout.includes('skipped: no_email')) fail('the skip was not reported');
    if (failures === 0) console.log('  ✓ claim loop, sent, skipped and finish calls all match');
  } finally {
    await close();
  }
}

console.log('\n3. preview claims nothing and writes nothing:');
{
  const calls = { claim: 0, finish: 0, preview: 0, enqueue: 0, holds: 0 };
  const { url, close } = await withFakePostgREST((route, _body, reply) => {
    if (route.endsWith('/rpc/expire_waitlist_holds')) {
      calls.holds += 1;
      reply(200, 0);
    } else if (route.endsWith('/rpc/enqueue_due_reminders')) {
      calls.enqueue += 1;
      reply(200, 0);
    } else if (route.endsWith('/rpc/preview_notifications')) {
      calls.preview += 1;
      reply(200, QUEUE);
    } else if (route.endsWith('/rpc/claim_notifications')) {
      calls.claim += 1;
      reply(200, []);
    } else if (route.endsWith('/rpc/finish_notification')) {
      calls.finish += 1;
      reply(204);
    } else {
      reply(404, {});
    }
  });
  try {
    const { code, stdout } = await runCli(['--batch=2'], { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: 'smoke' });
    if (code !== 0) fail(`expected exit 0, got ${code}`);
    if (calls.claim !== 0 || calls.finish !== 0 || calls.enqueue !== 0 || calls.holds !== 0) {
      fail('preview touched the queue');
    }
    if (calls.preview !== 1) fail(`expected exactly one preview call, got ${calls.preview}`);
    if (!stdout.includes('3 messages due') || !stdout.includes('nothing claimed, nothing sent')) {
      fail(`preview did not say what it is:\n${stdout}`);
    }
    // One of the three has no address, so the honest tally is two.
    if (!stdout.includes('2 of 3 would be delivered')) {
      fail(`the preview tally is wrong:\n${stdout}`);
    }
    if (failures === 0) console.log('  ✓ preview is read-only');
  } finally {
    await close();
  }
}

console.log(failures === 0 ? '\nworker check passed' : `\nworker check FAILED (${failures})`);
process.exitCode = failures === 0 ? 0 : 1;
