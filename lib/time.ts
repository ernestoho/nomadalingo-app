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
