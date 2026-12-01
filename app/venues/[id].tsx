import { Linking, View } from 'react-native';
import {
  Accessibility,
  CalendarDays,
  Car,
  DoorOpen,
  MapPin,
  Ticket,
} from 'lucide-react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppScreen } from '@/components/AppScreen';
import { Action, Copy, Heading, Panel, Pill, UI } from '@/components/Coastal';
import { EventCard } from '@/components/EventCard';
import { RouteHeader } from '@/components/RouteHeader';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import {
  hasLiveOffer,
  useClaimVenuePerk,
  useVenue,
  useVenueClaim,
  useVenueEvents,
  venueKindLabel,
} from '@/lib/data/venues';
import { useI18n } from '@/lib/i18n';
import { eventDateTime, mapsUrl } from '@/lib/time';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

export default function VenueDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { language } = useI18n();
  const es = language === 'es';
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const venueQuery = useVenue(id);
  const eventsQuery = useVenueEvents(id);
  const claimQuery = useVenueClaim(id, user?.id);
  const claimMutation = useClaimVenuePerk(id, user?.id);
  useRefreshOnFocus(venueQuery.refetch);

  const venue = venueQuery.data;
  const claim = claimQuery.data;

  if (venueQuery.isLoading || venueQuery.error || !venue) {
    return (
      <AppScreen>
        <RouteHeader
          title={es ? 'Lugar' : 'Venue'}
          fallback="/venues"
          fallbackLabel={es ? 'Lugares' : 'Venues'}
        />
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
      </AppScreen>
    );
  }

  const offer = hasLiveOffer(venue);

  const directions = (
    <Action
      secondary
      compact
      icon={MapPin}
      label={es ? 'Cómo llegar' : 'Directions'}
      onPress={() =>
        void Linking.openURL(
          mapsUrl({
            lat: venue.lat,
            lng: venue.lng,
            name: venue.name,
            area: venue.area,
          }),
        )
      }
    />
  );

  return (
    <AppScreen>
      <RouteHeader
        title={venue.name}
        fallback="/venues"
        fallbackLabel={es ? 'Lugares' : 'Venues'}
      />

      <View style={{ gap: 6 }}>
        <Heading size={30}>{venue.name}</Heading>
        <Copy muted>{venue.area}</Copy>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Pill label={venueKindLabel(venue.kind, es)} />
        {offer ? <Pill label={es ? 'Socio del club' : 'Club partner'} /> : null}
      </View>

      {venue.address ? (
        <Panel>
          <View style={{ gap: 10 }}>
            <Copy bold size={13} style={{ color: UI.tealDarker }}>
              {es ? 'Dónde' : 'Where'}
            </Copy>
            <Copy size={16}>{venue.address}</Copy>
            <Copy muted size={13}>
              {venue.area}
            </Copy>
          </View>
          {directions}
        </Panel>
      ) : (
        // Most of the club's venues are a landmark, not a postal address. The
        // name and area are already the header, so a panel repeating them is
        // three lines of the same thing before the button that matters.
        <Panel>
          <Copy muted size={13}>
            {es
              ? 'Punto de encuentro en el mapa. El nombre y la zona son lo que verás al llegar.'
              : 'Find the spot on the map. The name and area are what you look for on arrival.'}
          </Copy>
          {directions}
        </Panel>
      )}

      {offer ? (
        <Panel navy>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ticket size={18} color={UI.gold} strokeWidth={2.2} />
              <Copy bold size={12} light style={{ color: UI.gold, letterSpacing: 0.6 }}>
                {es ? 'OFERTA PARA MIEMBROS' : 'MEMBER OFFER'}
              </Copy>
            </View>
            <Heading size={24} light>
              {es ? venue.perk_es : venue.perk_en}
            </Heading>
            <Copy light size={13} style={{ opacity: 0.78 }}>
              {es ? venue.terms_es : venue.terms_en}
            </Copy>
          </View>

          {!user ? (
            <Action
              label={es ? 'Entra para conseguir tu código' : 'Sign in to get your code'}
              onPress={() => router.push('/(auth)')}
            />
          ) : claim?.redeemed_at ? (
            <View style={{ gap: 6 }}>
              <Copy bold size={14} light>
                {es ? 'Ya canjeado' : 'Already redeemed'}
              </Copy>
              <Copy light size={13} style={{ opacity: 0.78 }}>
                {eventDateTime(new Date(claim.redeemed_at), language)}
              </Copy>
            </View>
          ) : claim ? (
            <View style={{ gap: 10 }}>
              <Copy light size={12} style={{ opacity: 0.72 }}>
                {es ? 'Tu código' : 'Your code'}
              </Copy>
              <Copy
                light
                size={26}
                bold
                style={{
                  letterSpacing: 2,
                  // Prices, codes, seats: figures that are read one character
                  // at a time should not shift width as they change.
                  fontVariant: ['tabular-nums'],
                }}
              >
                {claim.code}
              </Copy>
              <Copy light size={12} style={{ opacity: 0.72 }}>
                {es
                  ? 'Muéstralo en recepción. Un canje por persona.'
                  : 'Show it at reception. One redemption per person.'}
              </Copy>
            </View>
          ) : (
            <>
              <Action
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
                <Copy light size={12} style={{ color: UI.coral }}>
                  {claimMutation.error.message}
                </Copy>
              ) : null}
            </>
          )}
        </Panel>
      ) : null}

      {venue.entry_notes_es || venue.parking_notes_es || venue.accessibility_notes_es ? (
        <Panel>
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
        </Panel>
      ) : null}

      <View style={{ gap: 14 }}>
        <Copy bold size={18}>
          {es ? 'Próximos encuentros aquí' : 'Upcoming meetups here'}
        </Copy>

        {eventsQuery.isLoading ? (
          <StateView
            loading
            icon={CalendarDays}
            message={es ? 'Cargando los encuentros…' : 'Loading the meetups…'}
          />
        ) : eventsQuery.error ? (
          <StateView
            error
            icon={CalendarDays}
            message={eventsQuery.error.message}
            actionLabel={es ? 'Reintentar' : 'Retry'}
            onAction={() => void eventsQuery.refetch()}
          />
        ) : eventsQuery.data && eventsQuery.data.length > 0 ? (
          eventsQuery.data.map((event) => (
            <EventCard key={event.id} event={event} language={language} />
          ))
        ) : (
          <Copy muted>
            {es
              ? 'Todavía no hay encuentros programados aquí. Mira el resto de la semana.'
              : 'Nothing scheduled here yet. Have a look at the rest of the week.'}
          </Copy>
        )}
      </View>

      <View style={{ height: insets.bottom + 24 }} />
    </AppScreen>
  );
}

function Note({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof MapPin;
  title: string;
  body: string;
}) {
  if (!body || !body.trim()) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Icon size={20} color={UI.tealDarker} strokeWidth={2} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Copy bold size={13}>
          {title}
        </Copy>
        <Copy muted size={13}>
          {body}
        </Copy>
      </View>
    </View>
  );
}
