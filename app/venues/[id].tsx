import { Linking, View } from 'react-native';
import { Accessibility, Car, DoorOpen, MapPin } from 'lucide-react-native';
import { useLocalSearchParams, router } from 'expo-router';

import {
  CLUB,
  ClubBody,
  ClubButton,
  ClubKicker,
  ClubPage,
  ClubPanel,
  ClubSection,
  ClubTitle,
} from '@/components/ClubChrome';
import { ClubEventCard } from '@/components/ClubEventCard';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import {
  hasLiveOffer,
  useClaimVenuePerk,
  useVenue,
  useVenueClaim,
  useVenueEvents,
} from '@/lib/data/venues';
import { useI18n } from '@/lib/i18n';
import { authHref } from '@/lib/navigation';
import { eventDateTime, mapsUrl } from '@/lib/time';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

export default function VenueDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { language } = useI18n();
  const es = language === 'es';
  const { user } = useAuth();

  const venueQuery = useVenue(id);
  const eventsQuery = useVenueEvents(id);
  const claimQuery = useVenueClaim(id, user?.id);
  const claimMutation = useClaimVenuePerk(id, user?.id);
  useRefreshOnFocus(venueQuery.refetch);

  const venue = venueQuery.data;
  const claim = claimQuery.data;

  // The reference's quiet buttons hug their label; a full-width bar at the
  // top of the page reads as a second header.
  const back = (
    <View style={{ flexDirection: 'row' }}>
      <ClubButton
        quiet
        label={es ? '← Todos los lugares' : '← All venues'}
        onPress={() => router.push('/venues')}
      />
    </View>
  );

  if (venueQuery.isLoading || venueQuery.error || !venue) {
    return (
      <ClubPage>
        {back}
        <StateView
          loading={venueQuery.isLoading}
          error={Boolean(venueQuery.error) || (!venueQuery.isLoading && !venue)}
          icon={MapPin}
          message={
            venueQuery.error?.message ||
            (venueQuery.isLoading
              ? es
                ? 'Cargando el lugar…'
                : 'Loading the venue…'
              : es
                ? 'Este lugar ya no está disponible.'
                : 'This venue is no longer available.')
          }
          actionLabel={venueQuery.error ? (es ? 'Reintentar' : 'Retry') : undefined}
          onAction={() => void venueQuery.refetch()}
        />
      </ClubPage>
    );
  }

  const offer = hasLiveOffer(venue);
  const directions = () =>
    void Linking.openURL(
      mapsUrl({ lat: venue.lat, lng: venue.lng, name: venue.name, area: venue.area }),
    );

  return (
    <ClubPage>
      {back}

      <ClubTitle>{venue.name}</ClubTitle>
      <ClubBody muted>
        {venue.area}
        {venue.address ? ` · ${venue.address}` : ''}
      </ClubBody>

      <View style={{ flexDirection: 'row' }}>
        <ClubButton quiet label={es ? 'Cómo llegar ↗' : 'Directions ↗'} onPress={directions} />
      </View>

      {offer ? (
        <ClubPanel>
          <ClubKicker>{es ? 'LOCAL PATROCINADOR' : 'SPONSOR VENUE'}</ClubKicker>
          <ClubBody size={20} bold style={{ fontSize: 20, lineHeight: 26 }}>
            {es ? venue.perk_es : venue.perk_en}
          </ClubBody>
          <ClubBody>{es ? venue.terms_es : venue.terms_en}</ClubBody>

          {!user ? (
            <ClubButton
              label={
                es ? 'Crea tu perfil para obtener el beneficio' : 'Create a profile to claim'
              }
              onPress={() => router.push(authHref(`/venues/${id}`))}
            />
          ) : claim?.redeemed_at ? (
            <View style={{ gap: 4 }}>
              <ClubBody bold>{es ? 'Beneficio canjeado' : 'Perk redeemed'}</ClubBody>
              <ClubBody muted size={13}>
                {eventDateTime(new Date(claim.redeemed_at), language)}
              </ClubBody>
            </View>
          ) : claim ? (
            <View style={{ gap: 4 }}>
              <ClubBody muted size={13}>
                {es ? 'Tu código' : 'Your code'}
              </ClubBody>
              <ClubBody
                size={26}
                bold
                style={{ letterSpacing: 2, fontVariant: ['tabular-nums'] }}
              >
                {claim.code}
              </ClubBody>
              <ClubBody muted size={13}>
                {es
                  ? 'Muéstralo en recepción. Un canje por persona.'
                  : 'Show it at reception. One redemption per person.'}
              </ClubBody>
            </View>
          ) : (
            <>
              <ClubButton
                label={
                  claimMutation.isPending
                    ? es
                      ? 'Generando…'
                      : 'Generating…'
                    : es
                      ? 'Conseguir mi código'
                      : 'Get my code'
                }
                onPress={() => claimMutation.mutate()}
              />
              {claimMutation.error ? (
                <ClubBody size={12} style={{ color: CLUB.danger }}>
                  {claimMutation.error.message}
                </ClubBody>
              ) : null}
            </>
          )}
        </ClubPanel>
      ) : null}

      {venue.entry_notes_es || venue.parking_notes_es || venue.accessibility_notes_es ? (
        <ClubPanel>
          <Note
            icon={DoorOpen}
            title={es ? 'Para entrar' : 'Getting in'}
            body={es ? venue.entry_notes_es : venue.entry_notes_en}
          />
          <Note
            icon={Car}
            title={es ? 'Estacionamiento' : 'Parking'}
            body={es ? venue.parking_notes_es : venue.parking_notes_en}
          />
          <Note
            icon={Accessibility}
            title={es ? 'Accesibilidad' : 'Accessibility'}
            body={es ? venue.accessibility_notes_es : venue.accessibility_notes_en}
          />
        </ClubPanel>
      ) : null}

      <ClubSection>{es ? 'Encuentros en este local' : 'Meetups at this venue'}</ClubSection>

      {eventsQuery.isLoading ? (
        <StateView
          loading
          message={es ? 'Cargando los encuentros…' : 'Loading the meetups…'}
        />
      ) : eventsQuery.error ? (
        <StateView
          error
          message={eventsQuery.error.message}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void eventsQuery.refetch()}
        />
      ) : eventsQuery.data && eventsQuery.data.length > 0 ? (
        <View style={{ gap: 12 }}>
          {eventsQuery.data.map((event) => (
            <ClubEventCard key={event.id} event={event} language={language} compact />
          ))}
        </View>
      ) : (
        <ClubBody muted>
          {es ? 'No hay próximos encuentros.' : 'No upcoming meetups.'}
        </ClubBody>
      )}
    </ClubPage>
  );
}

function Note({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof MapPin;
  title: string;
  body: string | null;
}) {
  if (!body || !body.trim()) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Icon size={18} color={CLUB.ink} strokeWidth={2} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <ClubBody bold size={13}>
          {title}
        </ClubBody>
        <ClubBody muted size={13}>
          {body}
        </ClubBody>
      </View>
    </View>
  );
}
