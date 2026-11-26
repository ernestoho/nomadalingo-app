import { useCallback, useState } from 'react';
import { Linking, Pressable, Share, View } from 'react-native';
import { FieldError } from 'heroui-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlarmClock,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  Hourglass,
  MapPin,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppScreen } from '@/components/AppScreen';
import { ConfirmAction } from '@/components/ConfirmAction';
import { Action, Copy, Heading, UI, layout } from '@/components/Coastal';
import { RouteHeader } from '@/components/RouteHeader';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { BRAND_LINKS } from '@/lib/brand';
import { useEvent, useEventSeatState, useMeetupActions } from '@/lib/data/meetups';
import { useI18n } from '@/lib/i18n';
import { formatLabel, languagesLabel, levelLabel, meetupErrorLabel } from '@/lib/labels';
import {
  calendarUrl,
  eventDateTime,
  eventDay,
  eventMonth,
  eventTime,
  formatCostDop,
  mapsUrl,
} from '@/lib/time';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

export default function EventDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const insets = useSafeAreaInsets();
  const eventQuery = useEvent(id);
  const seatQuery = useEventSeatState(id, user?.id);
  const { claimSeat, cancelRsvp, leaveWaitlist, confirmSeat } = useMeetupActions();
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(
    () => Promise.all([eventQuery.refetch(), seatQuery.refetch()]),
    [eventQuery, seatQuery],
  );
  useRefreshOnFocus(refresh);

  const event = eventQuery.data;
  const seat = seatQuery.data;
  const loading = eventQuery.isLoading || (Boolean(user) && seatQuery.isLoading);
  const error = eventQuery.error || seatQuery.error;
  const pending =
    claimSeat.isPending || cancelRsvp.isPending || leaveWaitlist.isPending || confirmSeat.isPending;

  const startsAt = event ? new Date(event.starts_at) : null;
  const isPast = startsAt ? startsAt.getTime() < Date.now() : false;
  const isCancelled = Boolean(event?.cancelled_at);
  const venue = event?.venue;
  const venueName = venue?.name || event?.location_name || '';
  const area = venue?.area || event?.area || '';
  const seatsLeft = event ? Math.max(event.capacity - event.rsvp_count, 0) : 0;
  const isFull = seatsLeft === 0;
  // Giving up a seat is one tap away and can send a member to the back of the
  // waitlist, so leaving asks first; claiming a seat does not.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const requestAct = () => {
    if (!user) {
      router.push('/(auth)');
      return;
    }
    // Answering a hold is not destructive — it is the point of the hold — so it
    // acts immediately. Giving up a seat or leaving the queue asks first.
    if (seat?.status === 'confirmed' || seat?.status === 'waitlisted') {
      setConfirmOpen(true);
      return;
    }
    void act();
  };

  const act = async () => {    setActionError('');
    setNotice('');
    if (!user) {
      router.push('/(auth)');
      return;
    }
    try {
      if (seat?.status === 'confirmed') {
        await cancelRsvp.mutateAsync(id);
        setNotice(es ? 'Reserva cancelada.' : 'RSVP cancelled.');
      } else if (seat?.status === 'waitlisted') {
        await leaveWaitlist.mutateAsync(id);
        setNotice(es ? 'Saliste de la lista de espera.' : 'You left the waitlist.');
      } else if (seat?.status === 'held') {
        await confirmSeat.mutateAsync(id);
        setNotice(
          es
            ? 'Lugar confirmado. Te esperamos.'
            : 'Seat confirmed. See you there.',
        );
      } else {
        const status = await claimSeat.mutateAsync(id);
        setNotice(
          status === 'waitlisted'
            ? es
              ? 'Estás en la lista de espera. Te avisamos si se libera un lugar.'
              : "You're on the waitlist. We'll tell you if a seat opens."
            : es
              ? 'Lugar reservado. Te esperamos.'
              : "Seat reserved. See you there.",
        );
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? meetupErrorLabel(caught.message, language)
          : es
            ? 'No se pudo actualizar tu reserva.'
            : 'Could not update your RSVP.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const share = async () => {
    if (!event) return;
    const slug = event.public_slug ?? event.id;
    await Share.share({
      message: es
        ? `${event.title_es} · ${eventDateTime(startsAt!, language)}\n${BRAND_LINKS.web}/e/${slug}`
        : `${event.title_en} · ${eventDateTime(startsAt!, language)}\n${BRAND_LINKS.web}/e/${slug}`,
      url: `${BRAND_LINKS.web}/e/${slug}`,
      title: es ? event.title_es : event.title_en,
    });
  };

  return (
    <View style={layout.screen}>
      <AppScreen topInset={false}>
        <RouteHeader
          title={es ? 'Encuentro' : 'Meetup'}
          fallback="/(tabs)"
          fallbackLabel={es ? 'Explorar' : 'Explore'}
        />

        {loading || error || !event ? (
          <StateView
            loading={loading}
            error={Boolean(error)}
            icon={CalendarDays}
            message={
              error?.message || (es ? 'Encuentro no encontrado.' : 'Meetup not found.')
            }
            actionLabel={
              error ? (es ? 'Reintentar' : 'Retry') : es ? 'Ver encuentros' : 'Browse meetups'
            }
            onAction={() => (error ? void refresh() : router.replace('/(tabs)'))}
          />
        ) : (
          <>
            {isCancelled ? (
              <View
                style={{
                  backgroundColor: '#FBE9E9',
                  borderRadius: 18,
                  padding: 16,
                  gap: 6,
                }}
              >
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

            <View style={{ backgroundColor: UI.ink, borderRadius: 30, padding: 26, gap: 22 }}>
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
                    {startsAt ? eventTime(startsAt, language) : ''}
                  </Copy>
                </View>
                <Pressable
                  onPress={() => void share()}
                  accessibilityRole="button"
                  accessibilityLabel={es ? 'Compartir encuentro' : 'Share meetup'}
                  hitSlop={12}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, padding: 4 })}
                >
                  <Share2 size={20} color={UI.onDarkMuted} />
                </Pressable>
              </View>

              <Heading light size={32}>
                {es ? event.title_es : event.title_en}
              </Heading>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Pill light label={formatLabel(event.format, language)} />
                <Pill light label={levelLabel(event.level, language)} />
                <Pill light label={formatCostDop(event.cost_dop, language)} />
              </View>

              {seat?.status === 'confirmed' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Check size={18} color={UI.tealLight} />
                  <Copy light bold>
                    {seat.checkedIn
                      ? es
                        ? 'Asististe a este encuentro'
                        : 'You attended this meetup'
                      : es
                        ? 'Tu lugar está reservado'
                        : 'Your spot is reserved'}
                  </Copy>
                </View>
              ) : seat?.status === 'waitlisted' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Hourglass size={18} color={UI.tealLight} />
                  <Copy light bold>
                    {es
                      ? `En lista de espera${seat.position ? ` · posición ${seat.position}` : ''}`
                      : `On the waitlist${seat.position ? ` · position ${seat.position}` : ''}`}
                  </Copy>
                </View>
              ) : seat?.status === 'held' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <AlarmClock size={18} color={UI.holdLight} />
                  <Copy light bold>
                    {seat.holdExpiresAt
                      ? es
                        ? `Te guardamos el lugar hasta el ${eventDateTime(new Date(seat.holdExpiresAt), language)}`
                        : `We are holding your seat until ${eventDateTime(new Date(seat.holdExpiresAt), language)}`
                      : es
                        ? 'Te guardamos el lugar'
                        : 'We are holding your seat'}
                  </Copy>
                </View>
              ) : null}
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
                note={levelLabel(event.level, language)}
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
                note={
                  event.cost_dop === null
                    ? undefined
                    : event.cost_note_es || event.cost_note_en
                      ? es
                        ? event.cost_note_es || event.cost_note_en
                        : event.cost_note_en || event.cost_note_es
                      : undefined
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
              <Heading size={24}>{es ? 'El plan' : 'The plan'}</Heading>
              <Copy size={16}>{es ? event.description_es : event.description_en}</Copy>
              <Copy muted size={14}>
                {es
                  ? 'Puedes venir solo: el equipo te presenta y te sienta en una mesa con gente de tu nivel.'
                  : 'Come on your own: the team introduces you and seats you with people at your level.'}
              </Copy>
            </View>

            {notice ? (
              <View style={{ backgroundColor: UI.tealLight, borderRadius: 16, padding: 14 }}>
                <Copy bold size={13} style={{ color: UI.tealDarker }}>
                  {notice}
                </Copy>
              </View>
            ) : null}
            {actionError ? <FieldError>{actionError}</FieldError> : null}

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
                    details: es ? event.description_es : event.description_en,
                  }),
                )
              }
            />

            {seat?.status === 'confirmed' && isPast ? (
              <Action
                secondary
                icon={Users}
                label={
                  es ? 'Ver a quién conociste' : 'See who you met'
                }
                onPress={() =>
                  router.push({ pathname: '/event-met/[id]', params: { id: event.id } })
                }
              />
            ) : null}

            {!user ? (
              <Copy muted size={13}>
                {es
                  ? 'Inicia sesión para reservar tu lugar. Puedes compartir este enlace con quien quieras.'
                  : 'Sign in to reserve your seat. Share this link with anyone.'}
              </Copy>
            ) : null}
          </>
        )}
      </AppScreen>

      <ConfirmAction
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        pending={pending}
        title={
          seat?.status === 'waitlisted'
            ? es
              ? '¿Salir de la lista de espera?'
              : 'Leave the waitlist?'
            : es
              ? '¿Cancelar tu reserva?'
              : 'Cancel your RSVP?'
        }
        message={
          seat?.status === 'waitlisted'
            ? es
              ? 'Pierdes tu posición en la fila y tendrás que volver a entrar por el final.'
              : 'You lose your place in the queue and would rejoin at the back.'
            : es
              ? 'Tu lugar vuelve al grupo. Si el encuentro se llena, tendrás que entrar a la lista de espera.'
              : 'Your seat goes back to the group. If the meetup fills up, you would join the waitlist.'
        }
        confirmLabel={
          seat?.status === 'waitlisted'
            ? es
              ? 'Sí, salir'
              : 'Yes, leave'
            : es
              ? 'Sí, cancelar'
              : 'Yes, cancel'
        }
        cancelLabel={
          seat?.status === 'waitlisted'
            ? es
              ? 'Mantener mi lugar'
              : 'Keep my place'
            : es
              ? 'Mantener mi reserva'
              : 'Keep my RSVP'
        }
        onConfirm={() => {
          setConfirmOpen(false);
          void act();
        }}
      />
      {event && !loading && !error ? (
        <View style={{ backgroundColor: UI.surface, borderTopWidth: 1, borderTopColor: UI.border }}>
          <View
            style={[layout.content, { paddingVertical: 14, paddingBottom: insets.bottom + 14 }]}
          >
            {isCancelled ? (
              <Action
                secondary
                icon={X}
                label={es ? 'Ver otros encuentros' : 'See other meetups'}
                onPress={() => router.replace('/(tabs)')}
              />
            ) : isPast ? (
              <Action
                secondary
                icon={Clock}
                label={es ? 'Este encuentro ya pasó' : 'This meetup already happened'}
                disabled
                onPress={() => undefined}
              />
            ) : (
              <Action
                secondary={seat?.status === 'confirmed' || seat?.status === 'waitlisted'}
                icon={
                  seat?.status === 'confirmed'
                    ? X
                    : seat?.status === 'waitlisted'
                      ? X
                      : seat?.status === 'held'
                        ? Check
                        : CalendarDays
                }
                disabled={pending}
                label={
                  pending
                    ? es
                      ? 'Actualizando…'
                      : 'Updating…'
                    : seat?.status === 'confirmed'
                      ? es
                        ? 'Cancelar reserva'
                        : 'Cancel RSVP'
                      : seat?.status === 'waitlisted'
                        ? es
                          ? 'Salir de la lista'
                          : 'Leave waitlist'
                        : seat?.status === 'held'
                          ? es
                            ? 'Confirmar mi lugar'
                            : 'Confirm my seat'
                          : !user
                          ? es
                            ? 'Inicia sesión para reservar'
                            : 'Sign in to RSVP'
                          : isFull
                            ? es
                              ? 'Unirme a la lista de espera'
                              : 'Join the waitlist'
                            : es
                              ? 'Reservar mi lugar'
                              : 'Reserve my seat'
                }
                onPress={() => requestAct()}
              />
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Pill({ label, light = false }: { label: string; light?: boolean }) {
  return (
    <View
      style={{
        borderRadius: 999,
        paddingHorizontal: 11,
        paddingVertical: 5,
        backgroundColor: light ? 'rgba(255,255,255,0.14)' : UI.tealLight,
      }}
    >
      <Copy size={12} bold light={light} style={light ? undefined : { color: UI.tealDarker }}>
        {label}
      </Copy>
    </View>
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
