import type { Enums, Json } from '@/lib/database.types';

import { BRAND_LINKS } from './brand.ts';

import { eventDateTime, formatCostDop, mapsUrl } from './time.ts';

/**
 * The copy for everything the outbox can send.
 *
 * It lives here, not in the worker, for two reasons: it is product copy and
 * belongs next to the rest of the product's language, and it is the only part
 * of delivery that can be tested without a provider, a network or a database.
 *
 * Rules the copy keeps:
 *   * it is written in the *recipient's* interface language, never the sender's;
 *   * every time is Punta Cana time and says so, because a member reading it in
 *     Madrid must not arrive nine hours early;
 *   * a missing detail is left out, never rendered as "undefined" or a blank
 *     line — and if the message would be meaningless without it, the send is
 *     skipped rather than delivered half-written.
 *
 * Imported by `scripts/send-notifications.mjs`, which is why the time helpers
 * are imported with their extension: Node resolves `.ts` directly and strips
 * the types, while TypeScript checks it through `allowImportingTsExtensions`.
 */

export type DispatchRow = {
  id: string;
  kind: Enums<'notification_kind'>;
  locale: string;
  attempts: number;
  payload: Json;
  user_id: string | null;
  member_name: string | null;
  member_email: string | null;
  event_id: string | null;
  event_title_es: string | null;
  event_title_en: string | null;
  starts_at: string | null;
  ends_at: string | null;
  event_area: string | null;
  location_name: string | null;
  venue_name: string | null;
  venue_area: string | null;
  venue_address: string | null;
  entry_notes_es: string | null;
  entry_notes_en: string | null;
  public_slug: string | null;
  cost_dop: number | null;
  cost_note_es: string | null;
  cost_note_en: string | null;
  cancelled_at: string | null;
  cancel_reason_es: string | null;
  cancel_reason_en: string | null;
  capacity: number | null;
  rsvp_count: number | null;
  waitlist_position: number | null;
  created_at: string;
  /** Non-null while the seat is held after a promotion and not yet confirmed. */
  hold_expires_at: string | null;
};

export type RenderedMessage = {
  to: string;
  subject: string;
  text: string;
};

export type RenderOutcome =
  | { deliver: true; message: RenderedMessage }
  | { deliver: false; reason: SkipReason; detail: string };

/** Why a row is not sent. These are recorded in `last_error`, so they are stable tokens. */
export type SkipReason =
  | 'no_email'
  | 'no_event'
  | 'event_cancelled'
  | 'event_past'
  | 'seat_settled'
  | 'missing_copy'
  | 'unknown_kind';

const SHORT_LIMIT = 9_000;

function pick(payload: Json, key: string): string {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return '';
  const value = (payload as Record<string, Json | undefined>)[key];
  return typeof value === 'string' ? value.trim() : '';
}

function flag(payload: Json, key: string): boolean {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return false;
  return (payload as Record<string, Json | undefined>)[key] === true;
}

function isLanguage(value: string): value is 'es' | 'en' {
  return value === 'es' || value === 'en';
}

/**
 * A line that only appears when it has something to say. `null` drops it
 * entirely, so the message never contains "Dónde: " followed by nothing.
 */
function line(label: string, value: string | null | undefined) {
  const text = (value ?? '').trim();
  return text ? `${label}: ${text}` : null;
}

/**
 * Joins the parts of a message, keeping the empty strings that are paragraph
 * breaks and dropping the nulls that are details we do not have.
 */
function block(lines: Array<string | null>) {
  return lines.filter((entry): entry is string => entry !== null).join('\n');
}

export function renderNotification(row: DispatchRow): RenderOutcome {
  const lang: 'es' | 'en' = isLanguage(row.locale) ? row.locale : 'es';
  const es = lang === 'es';

  if (!row.member_email || !row.member_email.includes('@')) {
    // A member who signed up by phone has no address yet. Retrying forever
    // would fill the queue with attempts that can never succeed.
    return { deliver: false, reason: 'no_email', detail: 'no address on the account' };
  }
  // Read once: the property narrowing above does not survive into the closure
  // below, and this is the address every branch sends to.
  const email = row.member_email;
  if (!row.event_id || !row.starts_at) {
    return { deliver: false, reason: 'no_event', detail: 'the meetup is gone' };
  }
  if (row.cancelled_at && row.kind !== 'event_cancelled') {
    return {
      deliver: false,
      reason: 'event_cancelled',
      detail: 'the meetup was cancelled after this message was queued',
    };
  }

  // A message about a meetup that is already over has missed its moment. The
  // queue only holds pre-event copy, so the honest outcome is a visible skip —
  // "your seat is booked" three days after the event is worse than silence.
  // Judged on `ends_at` when we have it, so nobody is skipped mid-event.
  const eventEnd = row.ends_at ? new Date(row.ends_at).getTime() : new Date(row.starts_at).getTime();
  if (Number.isFinite(eventEnd) && eventEnd < Date.now()) {
    return {
      deliver: false,
      reason: 'event_past',
      detail: 'the meetup is already over',
    };
  }

  // A promotion email says "we are holding this seat for you". If the member has
  // already confirmed it, or the hold ran out while the row waited in a retry
  // queue, that sentence is no longer true — and the sweep sends its own
  // `waitlist_expired` note. `definitive` marks the promotion that carried no
  // hold because the meetup was too close for one.
  const holdUntil = row.hold_expires_at ? new Date(row.hold_expires_at).getTime() : null;
  if (row.kind === 'waitlist_promoted' && !flag(row.payload, 'definitive')) {
    if (holdUntil === null || !Number.isFinite(holdUntil) || holdUntil <= Date.now()) {
      return {
        deliver: false,
        reason: 'seat_settled',
        detail: 'the seat is no longer waiting on an answer',
      };
    }
  }

  const title = (es ? row.event_title_es : row.event_title_en) ?? '';
  const startsAt = new Date(row.starts_at);
  const when = `${eventDateTime(startsAt, lang)} · ${es ? 'hora de Punta Cana' : 'Punta Cana time'}`;
  const place = [row.venue_name ?? row.location_name, row.venue_area ?? row.event_area]
    .filter(Boolean)
    .join(', ');
  const address = row.venue_address ?? '';
  const notes = (es ? row.entry_notes_es : row.entry_notes_en) ?? '';
  const name = (row.member_name ?? '').trim();
  const greeting = es ? (name ? `Hola ${name},` : 'Hola,') : name ? `Hi ${name},` : 'Hi,';
  const link = row.public_slug ? `${BRAND_LINKS.web}/e/${row.public_slug}` : '';
  const directions = mapsUrl({
    name: row.venue_name ?? row.location_name,
    area: row.venue_area ?? row.event_area,
  });
  const costNote = (es ? row.cost_note_es : row.cost_note_en) ?? '';

  const footer = es
    ? '\n\n— NómadaLingo · Punta Cana\nRecibes este correo porque tienes una reserva o una espera en este encuentro.'
    : '\n\n— NómadaLingo · Punta Cana\nYou are getting this email because you have a reservation or a place on the waitlist for this meetup.';

  const details = block([
    line(es ? 'Cuándo' : 'When', when),
    line(es ? 'Dónde' : 'Where', place),
    line(es ? 'Dirección' : 'Address', address),
    line(es ? 'Costo' : 'Cost', `${formatCostDop(row.cost_dop, lang)}${costNote ? ` · ${costNote}` : ''}`),
    ...(notes ? ['', notes] : []),
    line(es ? 'Detalles' : 'Details', link),
    line(es ? 'Cómo llegar' : 'Directions', directions),
  ]);

  const finish = (subject: string, body: string): RenderOutcome => {
    if (!subject.trim() || !body.trim() || body.length > SHORT_LIMIT) {
      return { deliver: false, reason: 'missing_copy', detail: `unusable copy for ${row.kind}` };
    }
    return { deliver: true, message: { to: email, subject, text: body } };
  };

  switch (row.kind) {
    case 'rsvp_confirmed':
      return finish(
        es ? `Tu lugar está reservado: ${title}` : `Your seat is booked: ${title}`,
        block([
          greeting,
          '',
          es
            ? `Tu lugar para ${title} está confirmado.`
            : `Your seat for ${title} is confirmed.`,
          '',
          details,
          '',
          es
            ? 'Si al final no puedes venir, cancela desde Mis encuentros para que alguien de la lista de espera tome tu lugar.'
            : 'If you can no longer make it, cancel from My events so someone on the waitlist can take your seat.',
        ]) + footer,
      );

    case 'waitlist_joined': {
      const position = row.waitlist_position;
      const where = position
        ? es
          ? `Estás en el puesto ${position} de la lista.`
          : `You are number ${position} on the list.`
        : es
          ? 'Estás en la lista de espera.'
          : 'You are on the waitlist.';
      return finish(
        es ? `En lista de espera: ${title}` : `On the waitlist: ${title}`,
        block([
          greeting,
          '',
          es
            ? `El encuentro está completo, así que te guardamos un lugar en la lista de espera. ${where}`
            : `The meetup is full, so we saved you a place on the waitlist. ${where}`,
          es
            ? 'Los lugares se dan por orden de llegada: si alguien cancela, el primero de la lista recibe el suyo y te avisamos por correo.'
            : 'Seats go in the order people joined: if someone cancels, the first person on the list gets it and we email you.',
          '',
          block([line(es ? 'Cuándo' : 'When', when), line(es ? 'Dónde' : 'Where', place), line(es ? 'Detalles' : 'Details', link)]),
          '',
          es
            ? 'Puedes salir de la lista desde Mis encuentros cuando quieras.'
            : 'You can leave the waitlist from My events at any time.',
        ]) + footer,
      );
    }

    case 'waitlist_promoted': {
      // Two different promises. When there was time for an answer the seat is
      // held and says until when; when the meetup was too close it is simply
      // theirs, and saying "confirm" would invent a step that does not exist.
      const definitive = flag(row.payload, 'definitive');
      const confirmBy =
        holdUntil === null
          ? ''
          : eventDateTime(new Date(holdUntil), lang) +
            (es ? ' · hora de Punta Cana' : ' · Punta Cana time');

      return finish(
        es ? `Se liberó un lugar: ${title}` : `A seat opened up: ${title}`,
        block([
          greeting,
          '',
          definitive
            ? es
              ? 'Alguien canceló y el lugar es tuyo: tu reserva quedó confirmada.'
              : 'Someone cancelled and the seat is yours: your reservation is confirmed.'
            : es
              ? `Alguien canceló y te guardamos el lugar hasta el ${confirmBy}.`
              : `Someone cancelled and we are holding the seat for you until ${confirmBy}.`,
          ...(definitive
            ? []
            : [
                '',
                es
                  ? 'Confírmalo desde Mis encuentros. Si no lo confirmas, el lugar pasa a la siguiente persona de la lista.'
                  : 'Confirm it from My events. If you do not, the seat goes to the next person on the list.',
              ]),
          '',
          details,
          '',
          es
            ? 'Si no puedes venir, cancela desde Mis encuentros para que siga la lista.'
            : 'If you cannot come, cancel from My events so the next person on the list gets it.',
        ]) + footer,
      );
    }

    case 'waitlist_expired':
      // Never accusatory: the member did not do anything wrong, they just did
      // not answer in time. Say what happened, that the seat went to someone
      // else, and that rejoining is still open.
      return finish(
        es ? `Se venció tu lugar: ${title}` : `Your held seat expired: ${title}`,
        block([
          greeting,
          '',
          es
            ? `Guardamos un lugar para ti en ${title}, pero el plazo para confirmarlo terminó y pasó a la siguiente persona de la lista.`
            : `We held a seat for you at ${title}, but the window to confirm it closed and it went to the next person on the list.`,
          '',
          details,
          '',
          es
            ? 'Si todavía quieres ir, abre el encuentro y vuelve a entrar a la lista de espera.'
            : 'If you still want to come, open the meetup and join the waitlist again.',
        ]) + footer,
      );

    case 'event_reminder':
      // Deliberately not "mañana": the enqueue window is up to 24 h, so a
      // reminder can arrive the same morning. The exact date and time are in
      // `details` and are always Punta Cana time.
      return finish(
        es ? `Tu encuentro es pronto: ${title}` : `Your meetup is coming up: ${title}`,
        block([
          greeting,
          '',
          es
            ? `Te recordamos que tienes un lugar en ${title}.`
            : `A reminder that you have a seat at ${title}.`,
          '',
          details,
          '',
          es
            ? 'Si no puedes venir, cancela desde Mis encuentros para que alguien de la lista de espera tome tu lugar.'
            : 'If you cannot come, cancel from My events so someone on the waitlist can take your seat.',
        ]) + footer,
      );

    case 'event_updated': {
      const changedAt = pick(row.payload, 'starts_at');
      const newWhen = changedAt
        ? `${eventDateTime(new Date(changedAt), lang)} · ${es ? 'hora de Punta Cana' : 'Punta Cana time'}`
        : when;
      return finish(
        es ? `Cambió la hora: ${title}` : `The time changed: ${title}`,
        block([
          greeting,
          '',
          es
            ? `El encuentro ${title} cambió de hora. Esta es la nueva:`
            : `The meetup ${title} has a new time:`,
          '',
          block([
            line(es ? 'Nuevo horario' : 'New time', newWhen),
            line(es ? 'Dónde' : 'Where', place),
            ...(notes ? ['', notes] : []),
            line(es ? 'Detalles' : 'Details', link),
          ]),
          '',
          es
            ? 'Si el nuevo horario no te sirve, cancela desde Mis encuentros y tu lugar pasa a la lista de espera.'
            : 'If the new time does not work, cancel from My events and your seat goes to the waitlist.',
        ]) + footer,
      );
    }

    case 'event_cancelled': {
      const reason =
        pick(row.payload, es ? 'reason_es' : 'reason_en') ||
        (es ? row.cancel_reason_es ?? '' : row.cancel_reason_en ?? '');
      return finish(
        es ? `Se canceló: ${title}` : `Cancelled: ${title}`,
        block([
          greeting,
          '',
          es
            ? `El encuentro ${title} del ${when} fue cancelado.`
            : `The meetup ${title} on ${when} was cancelled.`,
          reason ? (es ? `\nMotivo: ${reason}` : `\nReason: ${reason}`) : null,
          '',
          block([line(es ? 'Detalles' : 'Details', link)]),
          '',
          es
            ? 'No tienes que hacer nada y no se te cobró nada. Te avisaremos cuando publiquemos la próxima fecha.'
            : 'You do not need to do anything and you were not charged. We will let you know when the next date is published.',
        ]) + footer,
      );
    }

    case 'event_announcement': {
      // An announcement carries its own subject and body, written by the host in
      // both languages. If this member's language is blank the host left it
      // empty on purpose, so fall back rather than send a message with no words.
      const subjectRaw =
        pick(row.payload, es ? 'title_es' : 'title_en') ||
        pick(row.payload, 'title_es') ||
        pick(row.payload, 'title_en');
      const bodyRaw =
        pick(row.payload, es ? 'body_es' : 'body_en') ||
        pick(row.payload, 'body_es') ||
        pick(row.payload, 'body_en');
      if (!bodyRaw) {
        return {
          deliver: false,
          reason: 'missing_copy',
          detail: 'announcement has no body in either language',
        };
      }
      return finish(
        subjectRaw ? `${subjectRaw} · ${title}` : title,
        block([
          greeting,
          '',
          bodyRaw,
          '',
          block([line(es ? 'Cuándo' : 'When', when), line(es ? 'Dónde' : 'Where', place), line(es ? 'Detalles' : 'Details', link)]),
        ]) + footer,
      );
    }

    default:
      // `introduction` has no copy yet because nothing enqueues it. If one
      // arrives, skip it visibly instead of inventing a message.
      return { deliver: false, reason: 'unknown_kind', detail: `no copy for ${row.kind}` };
  }
}
