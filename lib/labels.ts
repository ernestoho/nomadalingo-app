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

export function languageLabel(code: string, language: AppLanguage) {
  const es = language === 'es';
  if (code === 'es') return es ? 'Español' : 'Spanish';
  if (code === 'en') return es ? 'Inglés' : 'English';
  return code.toUpperCase();
}

export function languagesLabel(codes: string[], language: AppLanguage) {
  if (!codes.length) return language === 'es' ? 'Por confirmar' : 'To be confirmed';
  return codes.map((code) => languageLabel(code, language)).join(' · ');
}

export const STAFF_ROLES: Enums<'staff_role'>[] = ['owner', 'organizer', 'host', 'moderator'];

export function staffRoleLabel(role: Enums<'staff_role'>, language: AppLanguage) {
  const es = language === 'es';
  switch (role) {
    case 'owner':
      return es ? 'Dueño' : 'Owner';
    case 'organizer':
      return es ? 'Organizador' : 'Organizer';
    case 'host':
      return es ? 'Anfitrión' : 'Host';
    default:
      return es ? 'Moderador' : 'Moderator';
  }
}

export function reportReasonLabel(reason: Enums<'report_reason'>, language: AppLanguage) {
  const es = language === 'es';
  switch (reason) {
    case 'harassment':
      return es ? 'Acoso' : 'Harassment';
    case 'spam':
      return es ? 'Spam' : 'Spam';
    case 'hate':
      return es ? 'Discurso de odio' : 'Hate speech';
    case 'sexual_content':
      return es ? 'Contenido sexual' : 'Sexual content';
    case 'impersonation':
      return es ? 'Suplantación' : 'Impersonation';
    default:
      return es ? 'Otro' : 'Other';
  }
}

const WEEKDAYS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function weekdayLabel(weekday: number, language: AppLanguage) {
  const list = language === 'es' ? WEEKDAYS_ES : WEEKDAYS_EN;
  return list[weekday % 7] ?? '';
}

export function reportStatusLabel(status: Enums<'report_status'>, language: AppLanguage) {  const es = language === 'es';
  switch (status) {
    case 'open':
      return es ? 'Abierto' : 'Open';
    case 'reviewing':
      return es ? 'En revisión' : 'Reviewing';
    case 'resolved':
      return es ? 'Resuelto' : 'Resolved';
    default:
      return es ? 'Descartado' : 'Dismissed';
  }
}

/**
 * What left the outbox, in words a host recognises. `event_announcement` is the
 * one kind staff write by hand; the rest are the system's own messages, and the
 * communications screen shows them so a host can see what members received.
 */
export function notificationKindLabel(kind: Enums<'notification_kind'>, language: AppLanguage) {
  const es = language === 'es';
  switch (kind) {
    case 'rsvp_confirmed':
      return es ? 'Reserva confirmada' : 'Reservation confirmed';
    case 'waitlist_joined':
      return es ? 'En lista de espera' : 'Joined the waitlist';
    case 'waitlist_promoted':
      return es ? 'Lugar liberado' : 'Seat opened';
    case 'waitlist_expired':
      return es ? 'Espera vencida' : 'Waitlist expired';
    case 'event_reminder':
      return es ? 'Recordatorio' : 'Reminder';
    case 'event_updated':
      return es ? 'Cambio de hora' : 'Time changed';
    case 'event_cancelled':
      return es ? 'Cancelación' : 'Cancellation';
    case 'introduction':
      return es ? 'Presentación' : 'Introduction';
    default:
      return es ? 'Anuncio' : 'Announcement';
  }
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
    case 'no_seat_held':
      return es
        ? 'Ese lugar ya no está esperando tu respuesta. Revisa Mis encuentros.'
        : 'That seat is no longer waiting on your answer. Check My events.';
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
    // Staff-side refusals. A staff screen showing "not_event_staff" would be
    // telling the wrong person; say what the boundary is instead.
    case 'not_staff':
    case 'not_event_staff':
    case 'not_series_staff':
      return es
        ? 'No tienes permiso para este encuentro. Pídeselo a un dueño.'
        : 'You do not have permission for this meetup. Ask an owner.';
    case 'not_owner':
      return es
        ? 'Solo un dueño puede cambiar los roles.'
        : 'Only an owner can change roles.';
    case 'not_moderator':
      return es
        ? 'Solo un moderador puede hacer esto.'
        : 'Only a moderator can do this.';
    case 'cannot_revoke_self':
      return es
        ? 'No puedes quitarte el rol de dueño.'
        : 'You cannot remove your own owner role.';
    case 'cannot_suspend_self':
      return es ? 'No puedes suspenderte a ti mismo.' : 'You cannot suspend yourself.';
    case 'invalid_capacity':
      return es
        ? 'La capacidad debe ser al menos 1.'
        : 'Capacity has to be at least 1.';
    case 'invalid_role':
      return es ? 'Ese rol no existe.' : 'That role does not exist.';
    case 'invalid_window':
      return es
        ? 'La fecha de fin tiene que ser después de la de inicio.'
        : 'The end time has to be after the start time.';
    case 'member_not_found':
      return es ? 'No encontramos a esa persona.' : 'We could not find that member.';
    case 'report_not_found':
      return es ? 'Ese reporte ya no existe.' : 'That report no longer exists.';
    case 'series_not_found':
      return es ? 'Esa serie ya no existe.' : 'That series no longer exists.';
    case 'venue_required':
      return es
        ? 'Elige un lugar antes de crear la fecha.'
        : 'Choose a venue before creating the date.';
    case 'occurrence_exists':
      return es
        ? 'Esa serie ya tiene un encuentro en esa fecha.'
        : 'That series already has a meetup on that date.';
    case 'announcement_empty':
      return es
        ? 'Escribe un título y un mensaje antes de enviar.'
        : 'Write a subject and a message before sending.';
    case 'announcement_too_long':
      return es
        ? 'El título admite 120 caracteres y el mensaje 1000.'
        : 'The subject allows 120 characters and the message 1000.';
    default:
      return es
        ? 'No se pudo completar la acción. Inténtalo de nuevo.'
        : 'Could not complete this action. Please try again.';
  }
}
