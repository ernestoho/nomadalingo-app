import type { AppLanguage } from '@/lib/i18n';

/**
 * Every event time in the product is Punta Cana time, whatever the device is
 * set to. Never render an event with the device time zone: a member in Madrid
 * must still see the door opening at 19:00 in Bávaro.
 */
export const EVENT_TIME_ZONE = 'America/Santo_Domingo';

const locale = (language: AppLanguage) => (language === 'es' ? 'es-DO' : 'en-US');

function safeFormat(
  date: Date,
  language: AppLanguage,
  options: Intl.DateTimeFormatOptions,
): string {
  try {
    return new Intl.DateTimeFormat(locale(language), {
      timeZone: EVENT_TIME_ZONE,
      ...options,
    }).format(date);
  } catch {
    // Hermes without full ICU: fall back to a readable, unambiguous format.
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function eventDay(date: Date, language: AppLanguage) {
  return safeFormat(date, language, { day: 'numeric' });
}

export function eventMonth(date: Date, language: AppLanguage) {
  return safeFormat(date, language, { month: 'short' }).replace('.', '');
}

export function eventTime(date: Date, language: AppLanguage) {
  return safeFormat(date, language, { hour: 'numeric', minute: '2-digit' });
}

export function eventDateLong(date: Date, language: AppLanguage) {
  return safeFormat(date, language, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function eventDateTime(date: Date, language: AppLanguage) {
  return `${eventDateLong(date, language)} · ${eventTime(date, language)}`;
}

/** Costs are quoted in Dominican pesos at launch; free events carry no amount. */
/**
 * `0` is free and says so. `null` means the host has not published a price yet,
 * which is not the same thing — telling a member "Gratis" and then asking them
 * for a venue minimum at the door is the fastest way to lose their trust.
 */
export function formatCostDop(cost: number | null, language: AppLanguage) {
  if (cost === null || cost === undefined) {
    return language === 'es' ? 'Costo por confirmar' : 'Cost to be confirmed';
  }
  if (cost === 0) {
    return language === 'es' ? 'Gratis' : 'Free';
  }
  try {
    return new Intl.NumberFormat(locale(language), {
      style: 'currency',
      currency: 'DOP',
      maximumFractionDigits: 0,
    }).format(cost);
  } catch {
    return `RD$${cost}`;
  }
}

/**
 * Chat timestamps read on the member's own clock, not Punta Cana's. A message
 * is about "when did you write to me", and the chat bubbles already format with
 * the device locale — this keeps the inbox consistent with the thread.
 */
export function messageTimeLabel(iso: string, language: AppLanguage) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfThatDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysAgo = Math.round((startOfToday.getTime() - startOfThatDay.getTime()) / 86_400_000);
  if (daysAgo <= 0) return formatLocal(date, language, { hour: 'numeric', minute: '2-digit' });
  if (daysAgo === 1) return language === 'es' ? 'Ayer' : 'Yesterday';
  if (daysAgo < 7) return formatLocal(date, language, { weekday: 'short' });
  return formatLocal(date, language, { month: 'short', day: 'numeric' });
}

function formatLocal(date: Date, language: AppLanguage, options: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat(locale(language), options).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function mapsUrl(input: {
  lat?: number | null;
  lng?: number | null;
  name?: string | null;
  area?: string | null;
}) {
  if (typeof input.lat === 'number' && typeof input.lng === 'number') {
    return `https://www.google.com/maps/search/?api=1&query=${input.lat},${input.lng}`;
  }
  const query = [input.name, input.area, 'Punta Cana'].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * The wall clock a host thinks in, not the one their laptop is set to.
 *
 * Staff edit "Saturday 09:30 in El Cortecito". On a device in another zone the
 * naive `new Date(`${date}T${time}`)` would shift the meetup by the difference,
 * so both directions go through the event time zone.
 */
export function eventWallClock(iso: string) {
  const date = new Date(iso);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: EVENT_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const value = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? '';
    const hour = value('hour') === '24' ? '00' : value('hour');
    return {
      date: `${value('year')}-${value('month')}-${value('day')}`,
      time: `${hour}:${value('minute')}`,
    };
  } catch {
    const fallback = date.toISOString();
    return { date: fallback.slice(0, 10), time: fallback.slice(11, 16) };
  }
}

function zoneOffsetMinutes(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  const asUtc = Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    read('hour') % 24,
    read('minute'),
    read('second'),
  );
  return (asUtc - date.getTime()) / 60000;
}

/** `2026-11-28` + `09:30` in Punta Cana → an ISO instant. */
export function wallClockToIso(date: string, time: string, timeZone = EVENT_TIME_ZONE) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (!year || !month || !day || Number.isNaN(hour) || Number.isNaN(minute)) return null;

  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // Two passes so a zone with daylight saving still lands on the right side.
  let instant = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60000;
  instant = guess - zoneOffsetMinutes(new Date(instant), timeZone) * 60000;
  return new Date(instant).toISOString();
}

/** A calendar entry the member can save without installing anything. */
function icalStamp(value: string) {
  return `${new Date(value).toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
}

export function calendarUrl(input: {
  title: string;
  startsAt: string;
  endsAt: string;
  details?: string;
  location?: string;
}) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: input.title,
    dates: `${icalStamp(input.startsAt)}/${icalStamp(input.endsAt)}`,
    details: input.details ?? '',
    location: input.location ?? '',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
