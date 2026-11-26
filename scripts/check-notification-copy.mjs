#!/usr/bin/env node
/**
 * Checks the outbox copy without a provider, a network or a database.
 *
 * Every notification kind the product actually enqueues must render in both
 * languages with a subject, a body, and the details a member needs to turn up:
 * the time in Punta Cana time, the place, and a link. The kinds that nothing
 * enqueues yet must be skipped visibly rather than invented, and a member with
 * no address or a cancelled meetup must never be sent anything.
 *
 *   node scripts/check-notification-copy.mjs
 */

import { renderNotification } from '../lib/notifications.ts';

// Relative dates: a fixture pinned to a calendar day would silently turn into
// "the meetup is already over" once that day passed, and the check would start
// failing for a reason that has nothing to do with the copy.
const SOON = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
const SOON_END = new Date(SOON.getTime() + 2 * 60 * 60 * 1000);
const PAST = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

const base = {
  id: '00000000-0000-4000-8000-000000000000',
  kind: 'rsvp_confirmed',
  locale: 'es',
  attempts: 1,
  payload: {},
  user_id: '11111111-1111-4111-8111-111111111111',
  member_name: 'Ana Torres',
  member_email: 'ana@example.com',
  event_id: 'cccccccc-0000-0000-0000-000000000001',
  event_title_es: 'Intercambio español–inglés',
  event_title_en: 'Spanish–English exchange',
  starts_at: SOON.toISOString(),
  ends_at: SOON_END.toISOString(),
  event_area: 'Bávaro',
  location_name: 'Café de la playa',
  venue_name: 'Marina Cap Cana',
  venue_area: 'Cap Cana',
  venue_address: 'Boulevard Fishing Lodge, Cap Cana',
  entry_notes_es: 'Entrada por la puerta del muelle; hay parqueo gratis.',
  entry_notes_en: 'Enter through the marina gate; free parking.',
  public_slug: 'intercambio-es-en-26-nov',
  cost_dop: 0,
  cost_note_es: '',
  cost_note_en: '',
  cancelled_at: null,
  cancel_reason_es: null,
  cancel_reason_en: null,
  capacity: 16,
  rsvp_count: 9,
  waitlist_position: null,
  created_at: '2026-11-24T02:00:00+00:00',
  // A promotion carries the deadline it came with; null means the seat was
  // given outright (the meetup was too close for a hold) or already confirmed.
  hold_expires_at: null,
};

const HOLD = new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString();

const PRODUCED = [
  'rsvp_confirmed',
  'waitlist_joined',
  'waitlist_promoted',
  'waitlist_expired',
  'event_reminder',
  'event_updated',
  'event_cancelled',
  'event_announcement',
];

// The enum knows this one; nothing enqueues it yet. It must not be invented.
const NOT_PRODUCED = ['introduction'];

const payloads = {
  event_updated: { starts_at: '2026-11-27T23:00:00+00:00', ends_at: '2026-11-28T01:00:00+00:00' },
  event_cancelled: { reason_es: 'El venue cerró por mantenimiento.', reason_en: 'The venue closed for maintenance.' },
  event_announcement: {
    title_es: 'Nos vemos en la terraza',
    title_en: 'We meet on the terrace',
    body_es: 'Esta vez nos sentamos en la terraza, al fondo. Misma hora.',
    body_en: 'This time we sit on the back terrace. Same time.',
  },
};

let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`  ✗ ${message}`);
};

function check(kind, locale) {
  const row = {
    ...base,
    kind,
    locale,
    payload: payloads[kind] ?? {},
    waitlist_position: kind === 'waitlist_joined' ? 3 : null,
    hold_expires_at: kind === 'waitlist_promoted' ? HOLD : null,
  };
  const outcome = renderNotification(row);
  if (!outcome.deliver) {
    fail(`${kind} [${locale}] was skipped: ${outcome.reason} — ${outcome.detail}`);
    return;
  }
  const { subject, text, to } = outcome.message;
  const problems = [];
  if (!subject.trim()) problems.push('empty subject');
  if (subject.length > 120) problems.push(`subject is ${subject.length} chars`);
  if (!text.trim()) problems.push('empty body');
  if (!to.includes('@')) problems.push('no recipient');
  if (/\bundefined\b|\bnull\b|\[object/i.test(text)) problems.push('unresolved placeholder in body');
  if (/\bundefined\b/.test(subject)) problems.push('unresolved placeholder in subject');
  if (!text.includes('Punta Cana time') && !text.includes('hora de Punta Cana')) {
    problems.push('does not state the time zone');
  }
  if (!text.includes(base.public_slug)) problems.push('no link to the meetup');
  if (kind === 'event_announcement' && !text.includes(payloads.event_announcement[`body_${locale}`])) {
    problems.push('announcement body missing');
  }
  if (kind === 'waitlist_joined' && !/[Ee]stás en el puesto 3|number 3/.test(text)) {
    problems.push('waitlist position missing');
  }
  if (kind === 'event_cancelled' && !text.includes(payloads.event_cancelled[`reason_${locale}`])) {
    problems.push('cancellation reason missing');
  }
  if (kind === 'waitlist_promoted' && !/hasta el|until/.test(text)) {
    problems.push('promotion does not state when the hold ends');
  }
  // An expired hold must say what happened and leave the door open; it must not
  // read as a reprimand.
  if (kind === 'waitlist_expired' && !/lista de espera|waitlist again/.test(text)) {
    problems.push('expired hold does not say they can rejoin');
  }
  if (problems.length) fail(`${kind} [${locale}]: ${problems.join('; ')}`);
  else console.log(`  ✓ ${kind} [${locale}]  “${subject}”`);
}

console.log('Produced kinds, both languages:');
for (const kind of PRODUCED) {
  for (const locale of ['es', 'en']) check(kind, locale);
}

console.log('\nKinds nothing enqueues yet — must be skipped, not invented:');
for (const kind of NOT_PRODUCED) {
  const outcome = renderNotification({ ...base, kind, payload: {} });
  if (outcome.deliver) fail(`${kind} rendered a message instead of being skipped`);
  else if (outcome.reason !== 'unknown_kind') fail(`${kind} was skipped as ${outcome.reason}`);
  else console.log(`  ✓ ${kind} skipped (${outcome.detail})`);
}

console.log('\nGuards:');
const guardCases = [
  { label: 'no address', row: { ...base, member_email: null }, expected: 'no_email' },
  { label: 'cancelled meetup, confirmation', row: { ...base, cancelled_at: '2026-11-24T00:00:00Z' }, expected: 'event_cancelled' },
  { label: 'meetup deleted', row: { ...base, event_id: null }, expected: 'no_event' },
  { label: 'announcement with no words', row: { ...base, kind: 'event_announcement', payload: {} }, expected: 'missing_copy' },
  { label: 'promotion already confirmed', row: { ...base, kind: 'waitlist_promoted', payload: {}, hold_expires_at: null }, expected: 'seat_settled' },
  { label: 'hold expired before it was sent', row: { ...base, kind: 'waitlist_promoted', payload: {}, hold_expires_at: new Date(Date.now() - 60000).toISOString() }, expected: 'seat_settled' },
  { label: 'meetup already over', row: { ...base, ends_at: new Date(PAST.getTime() + 3600000).toISOString(), starts_at: PAST.toISOString() }, expected: 'event_past' },
];
for (const { label, row, expected } of guardCases) {
  const outcome = renderNotification(row);
  if (outcome.deliver) fail(`${label} was delivered instead of skipped`);
  else if (outcome.reason !== expected) fail(`${label} skipped as ${outcome.reason}, expected ${expected}`);
  else console.log(`  ✓ ${label} → skipped (${outcome.reason})`);
}

// A promotion that carried no hold (the meetup was too close to hold one) is a
// real, final seat and must still be delivered as confirmed.
const definitive = renderNotification({
  ...base,
  kind: 'waitlist_promoted',
  payload: { definitive: true },
  hold_expires_at: null,
});
if (!definitive.deliver) fail('a definitive promotion was skipped');
else if (!/quedó confirmada|is confirmed/.test(definitive.message.text)) {
  fail('a definitive promotion did not say the seat is confirmed');
} else console.log('  ✓ a definitive promotion is delivered as confirmed');

// A cancelled meetup still has to be able to say it was cancelled.
const cancelled = renderNotification({
  ...base,
  kind: 'event_cancelled',
  payload: payloads.event_cancelled,
  cancelled_at: '2026-11-24T00:00:00Z',
});
if (!cancelled.deliver) fail('the cancellation notice itself was skipped');
else console.log('  ✓ the cancellation notice is still delivered');

console.log(failures === 0 ? '\ncopy check passed' : `\ncopy check FAILED (${failures})`);
process.exitCode = failures === 0 ? 0 : 1;
