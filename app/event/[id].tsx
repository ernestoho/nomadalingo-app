import { useCallback, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, CalendarPlus, Check, Clock, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CLUB,
  COVER_EXCHANGE,
  COVER_NETWORK,
  ClubBody,
  ClubButton,
  ClubKicker,
  ClubNote,
  ClubPanel,
  ClubTitle,
  useWide,
} from '@/components/ClubChrome';
import { ConfirmAction } from '@/components/ConfirmAction';
import { EventCommerce } from '@/components/Commerce';
import { useEventCommerce } from '@/lib/data/commerce';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { BRAND_LINKS } from '@/lib/brand';
import { useEvent, useEventSeatState, useMeetupActions } from '@/lib/data/meetups';
import { useI18n } from '@/lib/i18n';
import { formatLabel, languagesLabel, levelLabel, meetupErrorLabel } from '@/lib/labels';
import { authHref } from '@/lib/navigation';
import {
  calendarUrl,
  eventDateTime,
  formatCostDop,
  mapsUrl,
} from '@/lib/time';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

export default function EventDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const eventQuery = useEvent(id);
  const commerce = useEventCommerce(id);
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
  const costNote = event
    ? es
      ? event.cost_note_es || event.cost_note_en
      : event.cost_note_en || event.cost_note_es
    : '';
  const [confirmOpen, setConfirmOpen] = useState(false);

  const requestAct = () => {
    if (!user) {
      router.push(authHref(`/event/${id}`));
      return;
    }
    if (seat?.status === 'confirmed' || seat?.status === 'waitlisted') {
      setConfirmOpen(true);
      return;
    }
    void act();
  };

  const act = async () => {
    setActionError('');
    setNotice('');
    if (!user) {
      router.push(authHref(`/event/${id}`));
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
        setNotice(es ? 'Lugar confirmado. Te esperamos.' : 'Seat confirmed. See you there.');
      } else {
        const status = await claimSeat.mutateAsync(id);
        setNotice(
          status === 'waitlisted'
            ? es
              ? 'Estás en la lista de espera. Te avisamos si se libera un lugar.'
              : "You're on the waitlist. We'll tell you if a seat opens."
            : es
              ? 'Lugar reservado. Te esperamos.'
              : 'Seat reserved. See you there.',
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

  const ctaLabel = pending
    ? es
      ? 'Actualizando…'
      : 'Updating…'
    : isCancelled
      ? es
        ? 'Ver otros encuentros'
        : 'See other meetups'
      : isPast
        ? es
          ? 'Este encuentro ya pasó'
          : 'This meetup already happened'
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
                    : 'Reserve my seat';

  const quietCta =
    isCancelled || isPast || seat?.status === 'confirmed' || seat?.status === 'waitlisted';

  return (
    <View style={{ flex: 1, backgroundColor: CLUB.paper }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: '100%', maxWidth: 1140, alignSelf: 'center', gap: 15 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <ClubButton
              quiet
              style={{ alignSelf: 'flex-start' }}
              label={es ? '← Encuentros' : '← Events'}
              onPress={() => router.replace('/events' as never)}
            />
            <ClubButton quiet label={es ? 'Compartir' : 'Share'} onPress={() => void share()} />
          </View>

          {loading || error || !event ? (
            <StateView
              loading={loading}
              error={Boolean(error)}
              icon={CalendarDays}
              message={error?.message || (es ? 'Encuentro no encontrado.' : 'Meetup not found.')}
              actionLabel={
                error ? (es ? 'Reintentar' : 'Retry') : es ? 'Ver encuentros' : 'Browse meetups'
              }
              onAction={() => (error ? void refresh() : router.replace('/events' as never))}
            />
          ) : (
            <View style={{ gap: 15 }}>
              <Image
                source={event.format === 'language_exchange' ? COVER_EXCHANGE : COVER_NETWORK}
                style={{ width: '100%', height: wide ? 310 : 200, borderRadius: 17 }}
                resizeMode="cover"
              />

              <ClubKicker>
                {formatLabel(event.format, language)}
                {area ? ` · ${area}` : ''}
              </ClubKicker>
              <ClubTitle>{es ? event.title_es : event.title_en}</ClubTitle>
              <ClubBody muted size={15}>
                {es ? 'Organiza NómadaLingo' : 'Hosted by NómadaLingo'}
              </ClubBody>

              {isCancelled ? (
                <ClubNote tone="error">
                  {es ? 'Este encuentro fue cancelado.' : 'This meetup was cancelled.'}
                  {event.cancel_reason_es || event.cancel_reason_en
                    ? ` ${es ? event.cancel_reason_es || event.cancel_reason_en : event.cancel_reason_en || event.cancel_reason_es}`
                    : ''}
                </ClubNote>
              ) : null}

              <View style={{ flexDirection: wide ? 'row' : 'column', gap: 12 }}>
                <ClubPanel style={{ flex: 1, gap: 10 }}>
                  <ClubBody size={20} bold style={{ fontSize: 20, lineHeight: 26 }}>
                    {es ? 'Sobre el encuentro' : 'About the meetup'}
                  </ClubBody>
                  <ClubBody size={15}>
                    {es ? event.description_es : event.description_en}
                  </ClubBody>
                  <ClubBody bold size={13}>
                    {event.rsvp_count}/{event.capacity}{' '}
                    {es ? 'plazas reservadas' : 'spots reserved'}
                  </ClubBody>
                  {seat?.status === 'confirmed' ? (
                    <ClubBody size={14}>
                      {seat.checkedIn
                        ? es
                          ? 'Asististe a este encuentro'
                          : 'You attended this meetup'
                        : es
                          ? 'Tu lugar está reservado'
                          : 'Your spot is reserved'}
                    </ClubBody>
                  ) : seat?.status === 'waitlisted' ? (
                    <ClubBody size={14}>
                      {es
                        ? `En lista de espera${seat.position ? ` · posición ${seat.position}` : ''}`
                        : `On the waitlist${seat.position ? ` · position ${seat.position}` : ''}`}
                    </ClubBody>
                  ) : seat?.status === 'held' ? (
                    <ClubBody size={14}>
                      {seat.holdExpiresAt
                        ? es
                          ? `Te guardamos el lugar hasta el ${eventDateTime(new Date(seat.holdExpiresAt), language)}`
                          : `We are holding your seat until ${eventDateTime(new Date(seat.holdExpiresAt), language)}`
                        : es
                          ? 'Te guardamos el lugar'
                          : 'We are holding your seat'}
                    </ClubBody>
                  ) : null}
                </ClubPanel>

                <ClubPanel style={{ width: wide ? 320 : '100%', gap: 10 }}>
                  <ClubBody size={20} bold style={{ fontSize: 20, lineHeight: 26 }}>
                    {es ? 'Cuándo y dónde' : 'When and where'}
                  </ClubBody>
                  <ClubBody size={15}>
                    {startsAt ? `${eventDateTime(startsAt, language)} · Punta Cana` : ''}
                  </ClubBody>
                  <ClubBody size={15}>{venueName}</ClubBody>
                  {venue ? (
                    <ClubButton
                      quiet
                      style={{ alignSelf: 'flex-start' }}
                      label={es ? 'Ver local y beneficios' : 'See venue and perks'}
                      onPress={() => router.push(`/venues/${venue.id}`)}
                    />
                  ) : null}
                  <ClubBody muted size={14}>
                    {languagesLabel(event.languages, language)} ·{' '}
                    {levelLabel(event.level, language)}
                  </ClubBody>
                  <ClubBody size={15}>
                    {formatCostDop(event.cost_dop, language)}
                    {costNote ? ` · ${costNote}` : ''}
                  </ClubBody>
                  <ClubButton
                    quiet
                    style={{ alignSelf: 'flex-start' }}
                    label={es ? 'Cómo llegar ↗' : 'Directions ↗'}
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
                </ClubPanel>
              </View>

              {venue && (venue.entry_notes_es || venue.parking_notes_es || venue.accessibility_notes_es) ? (
                <ClubPanel>
                  {[
                    [es ? 'Al llegar' : 'On arrival', es ? venue.entry_notes_es : venue.entry_notes_en],
                    [es ? 'Estacionamiento' : 'Parking', es ? venue.parking_notes_es : venue.parking_notes_en],
                    [es ? 'Accesibilidad' : 'Accessibility', es ? venue.accessibility_notes_es : venue.accessibility_notes_en],
                  ]
                    .filter(([, body]) => Boolean(body && body.trim()))
                    .map(([title, body]) => (
                      <View key={title} style={{ gap: 2 }}>
                        <ClubBody bold size={13}>
                          {title}
                        </ClubBody>
                        <ClubBody muted size={13}>
                          {body}
                        </ClubBody>
                      </View>
                    ))}
                </ClubPanel>
              ) : null}

              {notice ? <ClubNote tone="success">{notice}</ClubNote> : null}
              <EventCommerce eventId={id} full={isFull && !seat?.holdExpiresAt} closed={isPast || isCancelled} />
              {actionError ? <ClubNote tone="error">{actionError}</ClubNote> : null}

              <ClubButton
                quiet
                style={{ alignSelf: 'flex-start' }}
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
                <ClubButton
                  quiet
                  style={{ alignSelf: 'flex-start' }}
                  label={es ? 'Ver a quién conociste' : 'See who you met'}
                  onPress={() =>
                    router.push({ pathname: '/event-met/[id]', params: { id: event.id } })
                  }
                />
              ) : null}

              {!user ? (
                <ClubBody muted size={13}>
                  {es
                    ? 'Inicia sesión para reservar tu lugar. Puedes compartir este enlace con quien quieras.'
                    : 'Sign in to reserve your seat. Share this link with anyone.'}
                </ClubBody>
              ) : null}

              <View style={{ height: 8 }} />
            </View>
          )}
        </View>
      </ScrollView>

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

      {event && !loading && !error && !(commerce.isLoading || commerce.error || commerce.data?.terms) ? (
        <View
          style={{
            backgroundColor: CLUB.white,
            borderTopWidth: 1,
            borderTopColor: CLUB.line,
            paddingBottom: insets.bottom,
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 1140,
              alignSelf: 'center',
              paddingHorizontal: 16,
              paddingVertical: 10,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <View>
              <ClubBody bold size={13}>
                {event.rsvp_count}/{event.capacity} {es ? 'plazas' : 'spots'}
              </ClubBody>
            </View>
            <Pressable
              onPress={() => {
                if (isCancelled) {
                  router.replace('/events' as never);
                  return;
                }
                if (!isPast) requestAct();
              }}
              disabled={pending || isPast}
              accessibilityRole="button"
              accessibilityLabel={ctaLabel}
              style={({ pressed }) => ({
                backgroundColor: quietCta ? CLUB.white : CLUB.lime,
                borderWidth: quietCta ? 1 : 0,
                borderColor: CLUB.line,
                borderRadius: 11,
                paddingVertical: 11,
                paddingHorizontal: 16,
                opacity: pending || isPast ? 0.6 : pressed ? 0.8 : 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
              })}
            >
              {seat?.status === 'held' ? (
                <Check size={16} color={CLUB.ink} strokeWidth={2.4} />
              ) : seat?.status === 'confirmed' || seat?.status === 'waitlisted' ? (
                <X size={16} color={CLUB.ink} strokeWidth={2.4} />
              ) : isPast ? (
                <Clock size={16} color={CLUB.ink} strokeWidth={2.4} />
              ) : (
                <CalendarPlus size={16} color={CLUB.ink} strokeWidth={2.4} />
              )}
              <ClubBody bold size={13}>
                {ctaLabel}
              </ClubBody>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
