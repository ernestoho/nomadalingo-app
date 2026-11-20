import type { AppLanguage } from '@/lib/i18n';
import type { Enums } from '@/lib/database.types';
import type { EventFormat, EventLevel } from '@/lib/data/meetups';

/**
 * Areas are a manual list at launch: one community, four places people actually
 * meet. `events.area` stores the label, so the filter matches on the same text
 * staff pick when they publish.
 */
export const AREAS = [
  'Bávaro',
  'El Cortecito',
  'Punta Cana Village',
  'Cap Cana',
  'Uvero Alto',
] as const;

export const FORMATS: EventFormat[] = [
  'language_exchange',
  'cowork',
  'networking',
  'social',
  'outdoor',
  'workshop',
];

export const LEVELS: EventLevel[] = ['all_levels', 'beginner', 'intermediate', 'advanced'];

export function formatLabel(format: EventFormat, language: AppLanguage) {
  const es = language === 'es';
  switch (format) {
    case 'language_exchange':
      return es ? 'Intercambio' : 'Language exchange';
    case 'cowork':
      return es ? 'Coworking' : 'Cowork';
    case 'networking':
      return es ? 'Networking' : 'Networking';
    case 'social':
      return es ? 'Social' : 'Social';
    case 'outdoor':
      return es ? 'Al aire libre' : 'Outdoors';
    case 'workshop':
      return es ? 'Taller' : 'Workshop';
    default:
      return es ? 'Otro' : 'Other';
  }
}

export function levelLabel(level: EventLevel, language: AppLanguage) {
  const es = language === 'es';
  switch (level) {
    case 'beginner':
      return es ? 'Principiante' : 'Beginner';
    case 'intermediate':
      return es ? 'Intermedio' : 'Intermediate';
    case 'advanced':
      return es ? 'Avanzado' : 'Advanced';
    default:
      return es ? 'Todos los niveles' : 'All levels';
  }
}

/**
 * How at ease someone is practising a language, which is not the same question
 * as which level they are at. It is what lets a host seat a nervous first-timer
 * with someone patient instead of dropping them into a fast table.
 */
export const COMFORT_LEVELS: Enums<'practice_comfort'>[] = [
  'first_time',
  'some_experience',
  'confident',
];

export function comfortLabel(level: Enums<'practice_comfort'>, language: AppLanguage) {
  const es = language === 'es';
  switch (level) {
    case 'first_time':
      return es ? 'Apenas empiezo' : 'Just starting';
    case 'confident':
      return es ? 'Me siento cómodo' : 'Confident';
    default:
      return es ? 'Con algo de ayuda' : 'Some experience';
  }
}

export function languageLabel(code: string, language: AppLanguage) {  const es = language === 'es';
  if (code === 'es') return es ? 'Español' : 'Spanish';
  if (code === 'en') return es ? 'Inglés' : 'English';
  return code.toUpperCase();
}

export function languagesLabel(codes: string[], language: AppLanguage) {
  if (!codes.length) return language === 'es' ? 'Por confirmar' : 'To be confirmed';
  return codes.map((code) => languageLabel(code, language)).join(' · ');
}

/**
 * The database refuses with stable tokens (`account_suspended`, `event_full`…).
 * Members should never read those, so every known token gets real copy and
 * anything unrecognised falls back to a generic sentence.
 */
export function meetupErrorLabel(token: string, language: AppLanguage) {
  const es = language === 'es';
  switch (token) {
    case 'account_suspended':
      return es
        ? 'Tu cuenta está suspendida por ahora. Escríbenos si crees que es un error.'
        : 'Your account is suspended for now. Contact us if you think this is a mistake.';
    case 'event_cancelled':
      return es ? 'Este encuentro fue cancelado.' : 'This meetup was cancelled.';
    case 'event_finished':
      return es ? 'Este encuentro ya terminó.' : 'This meetup has already ended.';
    case 'event_full':
      return es
        ? 'El encuentro está completo. Únete a la lista de espera.'
        : 'The meetup is full. Join the waitlist.';
    case 'event_not_found':
      return es ? 'Este encuentro ya no está disponible.' : 'This meetup is no longer available.';
    case 'not_authenticated':
      return es ? 'Inicia sesión para continuar.' : 'Sign in to continue.';
    case 'not_an_attendee':
      return es
        ? 'Solo quien asistió puede hacer esto.'
        : 'Only someone who attended can do this.';
    case 'not_discoverable':
      return es
        ? 'Primero elige mostrarte a los asistentes.'
        : 'Choose to show yourself to attendees first.';
    case 'not_rsvpd':
      return es ? 'Necesitas una reserva para entrar.' : 'You need a reservation to check in.';
    default:
      return es
        ? 'No se pudo completar la acción. Inténtalo de nuevo.'
        : 'Could not complete this action. Please try again.';
  }
}
