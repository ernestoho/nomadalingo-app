import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { PressableFeedback } from 'heroui-native';
import { ChevronRight, MapPin, Ticket } from 'lucide-react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppScreen } from '@/components/AppScreen';
import { Copy, ScreenHeading, UI } from '@/components/Coastal';
import { RouteHeader } from '@/components/RouteHeader';
import { StateView } from '@/components/StateView';
import {
  VENUE_KINDS,
  hasLiveOffer,
  useVenues,
  venueKindLabel,
  type Venue,
  type VenueKind,
} from '@/lib/data/venues';
import { useI18n } from '@/lib/i18n';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

export default function VenueDirectoryScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<VenueKind | undefined>(undefined);
  const query = useVenues(kind);
  useRefreshOnFocus(query.refetch);

  const filters: { value?: VenueKind; label: string }[] = [
    { value: undefined, label: es ? 'Todos' : 'All' },
    ...VENUE_KINDS.map((value) => ({ value, label: venueKindLabel(value, es) })),
  ];

  return (
    <AppScreen>
      <View style={{ gap: 22 }}>
        <RouteHeader
          title={es ? 'Lugares' : 'Venues'}
          fallback="/(tabs)"
          fallbackLabel={es ? 'Explorar' : 'Explore'}
        />
        <ScreenHeading title={es ? 'Dónde nos\nvemos.' : 'Where we\nmeet.'} />
        <Copy muted>
          {es
            ? 'Los lugares donde la comunidad se encuentra, con lo que ofrecen a nuestros miembros.'
            : 'The places the community meets, and what they offer our members.'}
        </Copy>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          // The gutter is cancelled by the same amount, so the chips bleed to
          // the screen edge while the cards stay on the grid.
          style={{ marginHorizontal: -22 }}
          contentContainerStyle={{ paddingHorizontal: 22, gap: 8 }}
        >
          {filters.map((filter) => {
            const active = filter.value === kind;
            return (
              <Pressable
                key={filter.label}
                onPress={() => setKind(filter.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={filter.label}
                style={{
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingHorizontal: 16,
                  borderRadius: 999,
                  backgroundColor: active ? UI.tealDarker : UI.surface,
                  borderWidth: 1,
                  borderColor: active ? UI.tealDarker : UI.border,
                }}
              >
                <Copy bold size={13} style={{ color: active ? '#FFFFFF' : UI.ink }}>
                  {filter.label}
                </Copy>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {query.isLoading || query.error ? (
        <StateView
          loading={query.isLoading}
          error={Boolean(query.error)}
          icon={MapPin}
          message={query.error?.message || (es ? 'Cargando los lugares…' : 'Loading the venues…')}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void query.refetch()}
        />
      ) : query.data && query.data.length > 0 ? (
        <View style={{ gap: 14 }}>
          {query.data.map((venue) => (
            <VenueCard key={venue.id} venue={venue} es={es} />
          ))}
        </View>
      ) : (
        <StateView
          icon={MapPin}
          message={
            kind
              ? es
                ? 'Todavía no hay lugares en esta categoría.'
                : 'No venues in this category yet.'
              : es
                ? 'Todavía no hay lugares publicados. Vuelve pronto.'
                : 'No venues published yet. Check back soon.'
          }
          actionLabel={kind ? (es ? 'Ver todos' : 'See all') : es ? 'Actualizar' : 'Refresh'}
          onAction={kind ? () => setKind(undefined) : () => void query.refetch()}
        />
      )}

      <View style={{ height: insets.bottom + 24 }} />
    </AppScreen>
  );
}

function VenueCard({ venue, es }: { venue: Venue; es: boolean }) {
  return (
    <PressableFeedback
      onPress={() => router.push(`/venues/${venue.id}`)}
      accessibilityRole="button"
      accessibilityLabel={venue.name}
    >
      <View
        style={{
          backgroundColor: UI.surface,
          borderRadius: 24,
          padding: 18,
          gap: 12,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Copy bold size={17}>
              {venue.name}
            </Copy>
            <Copy muted size={13}>
              {venue.area}
            </Copy>
          </View>
          <ChevronRight size={20} color={UI.muted} strokeWidth={2} />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Badge label={venueKindLabel(venue.kind, es)} />
          {hasLiveOffer(venue) ? (
            <Badge
              label={es ? 'Oferta para miembros' : 'Member offer'}
              icon
              es={es}
            />
          ) : null}
        </View>
      </View>
    </PressableFeedback>
  );
}

function Badge({ label, icon = false }: { label: string; icon?: boolean; es?: boolean }) {
  const tinted = icon;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
        backgroundColor: tinted ? UI.goldLight : UI.background,
        borderWidth: 1,
        borderColor: tinted ? UI.gold : UI.border,
      }}
    >
      {tinted ? <Ticket size={13} color={UI.gold} strokeWidth={2.2} /> : null}
      <Copy bold size={11} style={{ color: tinted ? UI.gold : UI.muted }}>
        {label}
      </Copy>
    </View>
  );
}
