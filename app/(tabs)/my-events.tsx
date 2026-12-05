import { useMemo, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { CalendarDays, CalendarPlus, Check, MapPin, X, type LucideIcon } from 'lucide-react-native';

import { CLUB, ClubPage, ClubPill, ClubTitle, useWide } from '@/components/ClubChrome';
import { BRAND_FONTS as F } from '@/lib/brand';
import { ConfirmAction } from '@/components/ConfirmAction';
import { PaymentHistory } from '@/components/Commerce';
import { ClubEventCard } from '@/components/ClubEventCard';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { commerceEnabled, useMyPayments } from '@/lib/data/commerce';
import { useMeetupActions, useMyEvents, type MyEvent } from '@/lib/data/meetups';
import { useI18n } from '@/lib/i18n';
import { calendarUrl, eventDateTime, mapsUrl } from '@/lib/time';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

type Segment = 'upcoming' | 'waitlisted' | 'past';

export default function MyEventsScreen() {
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const wide = useWide();
  const [segment, setSegment] = useState<Segment>('upcoming');
  const query = useMyEvents(user?.id);
  const payments = useMyPayments();
  const { cancelRsvp, leaveWaitlist, confirmSeat } = useMeetupActions();
  useRefreshOnFocus(query.refetch);

  // A seat backed by an open checkout is not cancelled or confirmed through the
  // legacy RPCs — the server refuses both. Its lifecycle lives in the payment
  // card above; these rows only keep directions, calendar and status.
  const paymentLockedEvents = useMemo(
    () =>
      new Set(
        (payments.data ?? [])
          .filter((checkout) => !['cancelled', 'expired', 'refunded'].includes(checkout.state))
          .map((checkout) => checkout.event_id),
      ),
    [payments.data],
  );

  const groups = useMemo(() => {
    const now = Date.now();
    const rows = query.data ?? [];
    // The rows arrive newest-booking-first, which is the right order for nothing
    // on this screen: "Upcoming" read 3 Dec above 28 Nov. Sort by the thing the
    // member is planning around, and reverse the past segment so the meetup they
    // went to yesterday is the one they can still remember.
    const startsAt = (row: MyEvent) => new Date(row.event.starts_at).getTime();
    const soonestFirst = (a: MyEvent, b: MyEvent) => startsAt(a) - startsAt(b);
    return {
      // A held seat belongs here: the member has it, and the one thing they must
      // do is answer it before it goes.
      upcoming: rows
        .filter(
          (row) =>
            (row.status === 'confirmed' || row.status === 'held') &&
            new Date(row.event.starts_at).getTime() >= now,
        )
        .sort(soonestFirst),
      waitlisted: rows.filter((row) => row.status === 'waitlisted').sort(soonestFirst),
      past: rows
        .filter(
          (row) => row.status === 'confirmed' && new Date(row.event.starts_at).getTime() < now,
        )
        .sort((a, b) => startsAt(b) - startsAt(a)),
    };
  }, [query.data]);

  const rows = groups[segment];
  const busy = cancelRsvp.isPending || leaveWaitlist.isPending || confirmSeat.isPending;
  // Cancelling is destructive and one tap away: the seat goes back to the group
  // and rejoining can mean the waitlist queue. Ask first.
  const [pendingCancel, setPendingCancel] = useState<MyEvent | null>(null);
  const confirmCancel = () => {
    if (!pendingCancel) return;
    const { event, status } = pendingCancel;
    if (status === 'waitlisted') leaveWaitlist.mutate(event.id);
    else cancelRsvp.mutate(event.id);
    setPendingCancel(null);
  };
  const leavingWaitlist = pendingCancel?.status === 'waitlisted';

  return (
    <ClubPage refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <ClubTitle>{es ? 'Mis reservas' : 'My bookings'}</ClubTitle>
      <PaymentHistory />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <SegmentButton
          label={es ? 'Próximos' : 'Upcoming'}
          count={groups.upcoming.length}
          active={segment === 'upcoming'}
          onPress={() => setSegment('upcoming')}
        />
        <SegmentButton
          label={es ? 'En espera' : 'Waitlist'}
          count={groups.waitlisted.length}
          active={segment === 'waitlisted'}
          onPress={() => setSegment('waitlisted')}
        />
        <SegmentButton
          label={es ? 'Pasados' : 'Past'}
          count={groups.past.length}
          active={segment === 'past'}
          onPress={() => setSegment('past')}
        />
      </View>

      {query.isLoading || query.error ? (
        <StateView
          loading={query.isLoading}
          error={Boolean(query.error)}
          icon={CalendarDays}
          message={query.error?.message || (es ? 'Cargando tus eventos…' : 'Loading your events…')}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void query.refetch()}
        />
      ) : rows.length === 0 ? (
        <StateView
          icon={CalendarDays}
          message={
            segment === 'upcoming'
              ? es
                ? 'Aún no tienes encuentros reservados. Explora la semana.'
                : 'No meetups booked yet. Explore this week.'
              : segment === 'waitlisted'
                ? es
                  ? 'No estás en ninguna lista de espera.'
                  : 'You are not on any waitlist.'
                : es
                  ? 'Todavía no has asistido a un encuentro.'
                  : 'You have not attended a meetup yet.'
          }
        />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {rows.map((row) => (
            <View key={row.event.id} style={{ width: wide ? '32%' : '100%' }}>
              <MyEventRow
                row={row}
                language={language}
                busy={busy}
                paymentLocked={commerceEnabled && paymentLockedEvents.has(row.event.id)}
                onCancel={() => setPendingCancel(row)}
                onConfirm={() => confirmSeat.mutate(row.event.id)}
              />
            </View>
          ))}
        </View>
      )}

      <ConfirmAction
        open={Boolean(pendingCancel)}
        onClose={() => setPendingCancel(null)}
        pending={busy}
        title={
          leavingWaitlist
            ? es
              ? '¿Salir de la lista de espera?'
              : 'Leave the waitlist?'
            : es
              ? '¿Cancelar tu reserva?'
              : 'Cancel your RSVP?'
        }
        message={
          leavingWaitlist
            ? es
              ? 'Pierdes tu posición en la fila y tendrás que volver a entrar por el final.'
              : 'You lose your place in the queue and would rejoin at the back.'
            : es
              ? 'Tu lugar vuelve al grupo. Si el encuentro se llena, tendrás que entrar a la lista de espera.'
              : 'Your seat goes back to the group. If the meetup fills up, you would join the waitlist.'
        }
        confirmLabel={
          leavingWaitlist
            ? es
              ? 'Sí, salir'
              : 'Yes, leave'
            : es
              ? 'Sí, cancelar'
              : 'Yes, cancel'
        }
        cancelLabel={
          leavingWaitlist
            ? es
              ? 'Mantener mi lugar'
              : 'Keep my place'
            : es
              ? 'Mantener mi reserva'
              : 'Keep my RSVP'
        }
        onConfirm={confirmCancel}
      />
    </ClubPage>
  );
}

function MyEventRow({
  row,
  language,
  busy,
  paymentLocked,
  onCancel,
  onConfirm,
}: {
  row: MyEvent;
  language: 'es' | 'en';
  busy: boolean;
  paymentLocked: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const es = language === 'es';
  const event = row.event;
  const startsAt = new Date(event.starts_at);
  const isPast = startsAt.getTime() < Date.now();

  return (
    <View style={{ gap: 10 }}>
      <ClubEventCard
        event={event}
        language={language}
        state={
          isPast
            ? 'past'
            : row.status === 'waitlisted'
              ? 'waitlisted'
              : row.status === 'held'
                ? 'held'
                : 'confirmed'
        }
        detail={
          row.status === 'waitlisted' && row.position
            ? es
              ? `posición ${row.position}`
              : `position ${row.position}`
            : row.status === 'held' && row.holdExpiresAt
              ? es
                ? `hasta el ${eventDateTime(new Date(row.holdExpiresAt), language)}`
                : `until ${eventDateTime(new Date(row.holdExpiresAt), language)}`
              : undefined
        }
      />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {row.status === 'held' && !paymentLocked ? (
          <SmallAction
            icon={Check}
            label={es ? 'Confirmar lugar' : 'Confirm seat'}
            disabled={busy}
            onPress={onConfirm}
          />
        ) : null}
        <SmallAction
          icon={MapPin}
          label={es ? 'Cómo llegar' : 'Directions'}
          onPress={() =>
            void Linking.openURL(
              mapsUrl({
                lat: event.venue?.lat ?? null,
                lng: event.venue?.lng ?? null,
                name: event.venue?.name ?? event.location_name,
                area: event.venue?.area ?? event.area,
              }),
            )
          }
        />
        <SmallAction
          icon={CalendarPlus}
          label={es ? 'Al calendario' : 'Add to calendar'}
          onPress={() =>
            void Linking.openURL(
              calendarUrl({
                title: es ? event.title_es : event.title_en,
                startsAt: event.starts_at,
                endsAt: event.ends_at,
                location: event.venue?.name ?? event.location_name,
              }),
            )
          }
        />
        {!isPast && !paymentLocked ? (
          <SmallAction
            icon={X}
            label={
              row.status === 'waitlisted'
                ? es
                  ? 'Salir de la lista'
                  : 'Leave waitlist'
                : es
                  ? 'Cancelar'
                  : 'Cancel'
            }
            danger
            disabled={busy}
            onPress={onCancel}
          />
        ) : null}
      </View>
      {paymentLocked && !isPast ? (
        <Text
          style={{
            fontFamily: F.body,
            fontSize: 12,
            color: CLUB.muted,
          }}
        >
          {es
            ? 'Esta entrada se confirma y se cancela desde «Entradas y pagos».'
            : 'This ticket is confirmed and cancelled under “Tickets and payments”.'}
        </Text>
      ) : null}
    </View>
  );
}

function SmallAction({
  icon: Icon,
  label,
  onPress,
  danger = false,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 34,
        paddingHorizontal: 12,
        borderRadius: 30,
        borderWidth: 1,
        borderColor: CLUB.line,
        backgroundColor: CLUB.white,
        opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
      })}
    >
      <Icon size={15} strokeWidth={2.2} color={danger ? CLUB.danger : CLUB.ink} />
      <Text
        numberOfLines={1}
        style={{
          fontFamily: F.bold,
          fontSize: 12,
          color: danger ? CLUB.danger : CLUB.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function SegmentButton({
  label,
  count,
  active,
  onPress,
}: {
  label: string;
  count: number;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <ClubPill
      label={`${label}${count ? ` · ${count}` : ''}`}
      selected={active}
      onPress={onPress}
    />
  );
}
