import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { router } from 'expo-router';

import {
  ClubBody,
  ClubKicker,
  ClubPage,
  ClubPanel,
  ClubPill,
  ClubTitle,
} from '@/components/ClubChrome';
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
  const [kind, setKind] = useState<VenueKind | undefined>(undefined);
  const query = useVenues(kind);
  useRefreshOnFocus(query.refetch);

  const filters: { value?: VenueKind; label: string }[] = [
    { value: undefined, label: es ? 'Todos' : 'All' },
    ...VENUE_KINDS.map((value) => ({ value, label: venueKindLabel(value, es) })),
  ];

  return (
    <ClubPage refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <ClubTitle>{es ? 'Lugares en Punta Cana' : 'Venues in Punta Cana'}</ClubTitle>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {filters.map((filter) => (
          <ClubPill
            key={filter.label}
            label={filter.label}
            selected={filter.value === kind}
            onPress={() => setKind(filter.value)}
          />
        ))}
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
        <View style={{ gap: 12 }}>
          {query.data.map((venue) => (
            <VenueRow key={venue.id} venue={venue} es={es} />
          ))}
        </View>
      ) : (
        <ClubBody muted>
          {kind
            ? es
              ? 'No hay locales en esta categoría.'
              : 'No venues in this category yet.'
            : es
              ? 'Todavía no hay lugares publicados. Vuelve pronto.'
              : 'No venues published yet. Check back soon.'}
        </ClubBody>
      )}
    </ClubPage>
  );
}

function VenueRow({ venue, es }: { venue: Venue; es: boolean }) {
  return (
    <Pressable
      onPress={() => router.push(`/venues/${venue.id}`)}
      accessibilityRole="button"
      accessibilityLabel={venue.name}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <ClubPanel>
        <ClubKicker>
          {venue.area} · {hasLiveOffer(venue) ? (es ? 'Patrocinador' : 'Sponsor') : venueKindLabel(venue.kind, es)}
        </ClubKicker>
        <ClubBody bold size={20} style={{ fontSize: 20, lineHeight: 26 }}>
          {venue.name} ↗
        </ClubBody>
        {hasLiveOffer(venue) ? (
          <ClubBody>{es ? venue.perk_es : venue.perk_en}</ClubBody>
        ) : null}
      </ClubPanel>
    </Pressable>
  );
}
