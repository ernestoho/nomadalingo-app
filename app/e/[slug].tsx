import { Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, CalendarPlus, Clock, MapPin, Sparkles, Users } from 'lucide-react-native';

import { AppScreen } from '@/components/AppScreen';
import { Action, Copy, Heading, Pill, UI } from '@/components/Coastal';
import { ClubBrand, ClubPill } from '@/components/ClubChrome';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { useEventBySlug } from '@/lib/data/meetups';
import { useI18n } from '@/lib/i18n';
import { formatLabel, languagesLabel, levelLabel } from '@/lib/labels';
import {
  calendarUrl,
  eventDateTime,
  eventDay,
  eventMonth,
  formatCostDop,
  mapsUrl,
} from '@/lib/time';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

/**
 * The shareable page. This route is deliberately outside the private roots, so a
 * guest who taps a link in WhatsApp reads the whole listing before signing in —
 * venue, pin, local time, languages, level, cost and what to expect alone.
 */
export default function PublicEventScreen() {
  const { slug = '' } = useLocalSearchParams<{ slug?: string }>();
  const { user } = useAuth();
  const { language, setLanguage } = useI18n();
  const es = language === 'es';
  const query = useEventBySlug(slug);
  useRefreshOnFocus(query.refetch);

  const event = query.data;
  const startsAt = event ? new Date(event.starts_at) : null;
  const venue = event?.venue;
  const venueName = venue?.name || event?.location_name || '';
  const area = venue?.area || event?.area || '';
  const seatsLeft = event ? Math.max(event.capacity - event.rsvp_count, 0) : 0;
  const isFull = seatsLeft === 0;
  const isPast = startsAt ? startsAt.getTime() < Date.now() : false;
  const isCancelled = Boolean(event?.cancelled_at);
  // Seeded 1.0 rows can carry an empty description; an empty "El plan" heading
  // reads like a broken page, so the whole block is conditional on real copy.
  const planText = (event ? (es ? event.description_es : event.description_en) : '').trim();
  const costNote = event
    ? es
      ? event.cost_note_es || event.cost_note_en
      : event.cost_note_en || event.cost_note_es
    : '';

  return (
    <AppScreen>
      {/*
        A guest arrives here from a WhatsApp link and has never seen the app, so
        there is no "back" to offer and no title to repeat. A brand bar plus the
        language switch is the whole chrome; the event itself is the first thing
        on screen, above the fold.

        The bar still honours the top safe area. This screen used to opt out of
        it to buy 60 points of space, which put "NómadaLingo · Punta Cana"
        directly under the status bar clock on a 6.9" device — the first thing a
        guest from a share link would see is two texts on top of each other.
      */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <ClubBrand size={21} />
        </View>
        <ClubPill label={es ? 'EN' : 'ES'} onPress={() => setLanguage(es ? 'en' : 'es')} />
      </View>

      {query.isLoading || query.error || !event ? (
        <StateView
          loading={query.isLoading}
          error={Boolean(query.error)}
          icon={CalendarDays}
          message={
            query.error?.message ||
            (es
              ? 'Este encuentro no está disponible o el enlace cambió.'
              : 'This meetup is unavailable or the link changed.')
          }
          actionLabel={query.error ? (es ? 'Reintentar' : 'Retry') : es ? 'Ver encuentros' : 'Browse meetups'}
          onAction={() => (query.error ? void query.refetch() : router.replace('/(tabs)'))}
        />
      ) : (
        <>
          {isCancelled ? (
            <View style={{ backgroundColor: '#FBE9E9', borderRadius: 18, padding: 16, gap: 6 }}>
              <Copy bold style={{ color: UI.danger }}>
                {es ? 'Este encuentro fue cancelado.' : 'This meetup was cancelled.'}
              </Copy>
              {event.cancel_reason_es || event.cancel_reason_en ? (
                <Copy size={13} style={{ color: UI.danger }}>
                  {es
                    ? event.cancel_reason_es || event.cancel_reason_en
                    : event.cancel_reason_en || event.cancel_reason_es}
                </Copy>
              ) : null}
            </View>
          ) : null}

          <View style={{ backgroundColor: UI.ink, borderRadius: 17, padding: 22, gap: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <View
                style={{
                  backgroundColor: UI.tealLight,
                  padding: 14,
                  minWidth: 74,
                  borderRadius: 18,
                  alignItems: 'center',
                }}
              >
                <Heading size={32}>{startsAt ? eventDay(startsAt, language) : ''}</Heading>
                <Copy bold size={13}>
                  {startsAt ? eventMonth(startsAt, language) : ''}
                </Copy>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Copy light bold>
                  {area}
                </Copy>
                <Copy light muted size={13}>
                  {startsAt ? eventDateTime(startsAt, language) : ''}
                </Copy>
              </View>
            </View>

            <Heading light size={32}>
              {es ? event.title_es : event.title_en}
            </Heading>

            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Pill onDark label={formatLabel(event.format, language)} />
                <Pill onDark label={levelLabel(event.level, language)} />
                <Pill onDark label={formatCostDop(event.cost_dop, language)} />
              </View>
              {/* The note belongs to the price. It used to render as the
                  Capacity section's note, which put "each pays their own"
                  under "spots left". */}
              {costNote ? (
                <Copy light muted size={13}>
                  {costNote}
                </Copy>
              ) : null}
            </View>

            <Copy light muted size={13}>
              {isPast
                ? es
                  ? 'Este encuentro ya pasó.'
                  : 'This meetup already happened.'
                : isFull
                  ? es
                    ? 'Completo · puedes unirte a la lista de espera al entrar.'
                    : 'Full · you can join the waitlist when you sign in.'
                  : es
                    ? `${seatsLeft} de ${event.capacity} lugares libres`
                    : `${seatsLeft} of ${event.capacity} spots left`}
            </Copy>
          </View>

          <View style={{ gap: 18 }}>
            <Detail
              icon={Clock}
              title={es ? 'Cuándo' : 'When'}
              body={startsAt ? eventDateTime(startsAt, language) : ''}
              note={es ? 'Hora de Punta Cana' : 'Punta Cana time'}
            />
            <Detail
              icon={MapPin}
              title={es ? 'Dónde' : 'Where'}
              body={`${venueName}${area ? ` · ${area}` : ''}`}
              note={venue?.address || undefined}
              action={
                <Action
                  secondary
                  compact
                  icon={MapPin}
                  label={es ? 'Cómo llegar' : 'Directions'}
                  onPress={() =>
                    void Linking.openURL(
                      mapsUrl({
                        lat: venue?.lat ?? null,
                        lng: venue?.lng ?? null,
                        name: venueName,
                        area,
                      }),
                    )
                  }
                />
              }
            />
            <Detail
              icon={Sparkles}
              title={es ? 'Idiomas' : 'Languages'}
              body={languagesLabel(event.languages, language)}
            />
            <Detail
              icon={Users}
              title={es ? 'Cupo' : 'Capacity'}
              body={
                isFull
                  ? es
                    ? 'Completo · lista de espera abierta'
                    : 'Full · waitlist open'
                  : es
                    ? `${seatsLeft} de ${event.capacity} lugares libres`
                    : `${seatsLeft} of ${event.capacity} spots left`
              }
            />
          </View>

          {venue && (venue.entry_notes_es || venue.entry_notes_en) ? (
            <View style={{ gap: 8 }}>
              <Heading size={20}>{es ? 'Al llegar' : 'On arrival'}</Heading>
              <Copy size={15}>
                {es
                  ? venue.entry_notes_es || venue.entry_notes_en
                  : venue.entry_notes_en || venue.entry_notes_es}
              </Copy>
            </View>
          ) : null}

          {venue && (venue.parking_notes_es || venue.accessibility_notes_es) ? (
            <View style={{ gap: 8 }}>
              <Heading size={20}>{es ? 'Práctico' : 'Practical'}</Heading>
              {venue.parking_notes_es || venue.parking_notes_en ? (
                <Copy size={14} muted>
                  {es
                    ? venue.parking_notes_es || venue.parking_notes_en
                    : venue.parking_notes_en || venue.parking_notes_es}
                </Copy>
              ) : null}
              {venue.accessibility_notes_es || venue.accessibility_notes_en ? (
                <Copy size={14} muted>
                  {es
                    ? venue.accessibility_notes_es || venue.accessibility_notes_en
                    : venue.accessibility_notes_en || venue.accessibility_notes_es}
                </Copy>
              ) : null}
            </View>
          ) : null}

          <View style={{ gap: 12 }}>
            {planText ? (
              <>
                <Heading size={24}>{es ? 'El plan' : 'The plan'}</Heading>
                <Copy size={16}>{planText}</Copy>
              </>
            ) : null}
            <Copy muted size={14}>
              {es
                ? 'Puedes venir solo: el equipo te presenta y te sienta en una mesa con gente de tu nivel.'
                : 'Come on your own: the team introduces you and seats you with people at your level.'}
            </Copy>
          </View>

          {isPast || isCancelled ? null : (
            <Action
              secondary
              icon={CalendarPlus}
              label={es ? 'Añadir a mi calendario' : 'Add to my calendar'}
              onPress={() =>
                void Linking.openURL(
                  calendarUrl({
                    title: es ? event.title_es : event.title_en,
                    startsAt: event.starts_at,
                    endsAt: event.ends_at,
                    location: `${venueName}${area ? `, ${area}` : ''}`,
                    details: planText,
                  }),
                )
              }
            />
          )}
          {isCancelled ? null : isPast ? (
            <Action
              secondary
              icon={CalendarDays}
              label={es ? 'Ver los próximos encuentros' : 'See upcoming meetups'}
              onPress={() => router.replace('/(tabs)')}
            />
          ) : !user ? (
            <View style={{ backgroundColor: UI.tealLight, borderRadius: 20, padding: 18, gap: 12 }}>
              <Copy bold style={{ color: UI.tealDarker }}>
                {es ? 'Reserva tu lugar' : 'Reserve your seat'}
              </Copy>
              <Copy size={14} style={{ color: UI.tealDarker }}>
                {es
                  ? 'Crea tu cuenta en un minuto para reservar, entrar a la lista de espera y recibir el recordatorio. Reservar aquí no cuesta nada.'
                  : 'Create your account in a minute to RSVP, join the waitlist and get the reminder. Reserving here costs nothing.'}
              </Copy>
              <Action
                icon={CalendarDays}
                label={es ? 'Entrar para reservar' : 'Sign in to RSVP'}
                onPress={() => router.push('/(auth)')}
              />
            </View>
          ) : (
            <Action
              icon={CalendarDays}
              label={es ? 'Abrir en la app' : 'Open in the app'}
              onPress={() =>
                router.push({ pathname: '/event/[id]', params: { id: event.id } })
              }
            />
          )}
        </>
      )}
    </AppScreen>
  );
}

function Detail({
  icon: Icon,
  title,
  body,
  note,
  action,
}: {
  icon: typeof Clock;
  title: string;
  body: string;
  note?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Icon size={22} color={UI.tealDarker} />
      <View style={{ flex: 1, gap: 4 }}>
        <Copy bold>{title}</Copy>
        <Copy size={14}>{body}</Copy>
        {note ? (
          <Copy muted size={13}>
            {note}
          </Copy>
        ) : null}
        {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
      </View>
    </View>
  );
}
