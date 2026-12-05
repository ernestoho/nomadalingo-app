import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import {
  ClubBody,
  ClubEmpty,
  ClubPage,
  ClubPanel,
  ClubPill,
  ClubSearch,
  ClubTitle,
  useWide,
} from '@/components/ClubChrome';
import { ClubEventCard } from '@/components/ClubEventCard';
import { ProfileAvatar } from '@/components/Coastal';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { useExploreEvents, type EventFormat } from '@/lib/data/meetups';
import { usePeople } from '@/lib/data/mvp';
import { useI18n } from '@/lib/i18n';
import { AREAS, FORMATS, formatLabel, languagesLabel } from '@/lib/labels';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

const DAY_MS = 86_400_000;

export default function EventsScreen() {
  const { language } = useI18n();
  const { user } = useAuth();
  const es = language === 'es';
  const wide = useWide();
  const params = useLocalSearchParams<{ format?: string; view?: string }>();
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState<EventFormat | undefined>(undefined);
  const [area, setArea] = useState<string | undefined>(undefined);
  const people = usePeople(user?.id);

  // The tiles on Inicio deep-link here ("Intercambio", "Calendario"), so the
  // route params seed the same state the pills control.
  useEffect(() => {
    setFormat(FORMATS.includes(params.format as EventFormat) ? (params.format as EventFormat) : undefined);
  }, [params.format]);

  const now = new Date();
  const query = useExploreEvents({
    from: now.toISOString(),
    to: new Date(now.getTime() + 180 * DAY_MS).toISOString(),
  });
  useRefreshOnFocus(query.refetch);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (query.data ?? []).filter((event) => {
      if (format && event.format !== format) return false;
      if (area && (event.venue?.area || event.area) !== area) return false;
      if (!term) return true;
      return [
        es ? event.title_es : event.title_en,
        event.venue?.name,
        event.venue?.area,
        event.area,
        event.languages.join(' '),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [query.data, format, area, search, es]);

  const formats = useMemo(
    () => FORMATS.filter((value) => (query.data ?? []).some((event) => event.format === value)),
    [query.data],
  );
  const areas = useMemo(
    () =>
      AREAS.filter((value) =>
        (query.data ?? []).some((event) => (event.venue?.area || event.area) === value),
      ),
    [query.data],
  );
  const compact = params.view === 'calendar';
  // The Inicio tiles deep-link here, so the heading matches the tile that was
  // pressed: Calendario is the chronological list, Intercambio is the filtered
  // one. Everything else is plain Encuentros.
  const title = compact
    ? es
      ? 'Calendario'
      : 'Calendar'
    : format
      ? formatLabel(format, language)
      : es
        ? 'Encuentros'
        : 'Events';

  return (
    <ClubPage refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <ClubTitle>{title}</ClubTitle>

      <ClubSearch
        value={search}
        onChangeText={setSearch}
        placeholder={es ? 'Buscar eventos, zonas o idiomas' : 'Search events, areas, or languages'}
      />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ClubPill
          label={es ? 'Todos' : 'All'}
          selected={!format && !area}
          onPress={() => {
            setFormat(undefined);
            setArea(undefined);
          }}
        />
        {formats.map((value) => (
          <ClubPill
            key={value}
            label={formatLabel(value, language)}
            selected={format === value}
            onPress={() => setFormat(format === value ? undefined : value)}
          />
        ))}
        {areas.map((value) => (
          <ClubPill
            key={value}
            label={value}
            selected={area === value}
            onPress={() => setArea(area === value ? undefined : value)}
          />
        ))}
      </View>

      {query.isLoading || query.error ? (
        <StateView
          loading={query.isLoading}
          error={Boolean(query.error)}
          message={query.error?.message || (es ? 'Cargando los encuentros…' : 'Loading the meetups…')}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void query.refetch()}
        />
      ) : rows.length === 0 ? (
        <ClubEmpty>
          {es ? 'No encontramos eventos.' : 'No events found.'}
        </ClubEmpty>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {rows.map((event) => (
            <View key={event.id} style={{ width: compact || !wide ? '100%' : '32%' }}>
              <ClubEventCard event={event} language={language} compact={compact} />
            </View>
          ))}
        </View>
      )}

      {/* The prototype puts the people practising below the exchange meetups,
          because that page is about meeting someone, not only booking a table.
          These are the members who completed a profile — the same rows as
          Descubrir, so nothing here is a fixture. */}
      {format === 'language_exchange' && !compact && (people.data ?? []).length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
          {(people.data ?? []).slice(0, 4).map((person) => (
            <Pressable
              key={person.id}
              onPress={() =>
                router.push({ pathname: '/person/[id]', params: { id: person.id } })
              }
              accessibilityRole="button"
              accessibilityLabel={
                es ? `Ver perfil de ${person.display_name}` : `View ${person.display_name}'s profile`
              }
              style={({ pressed }) => ({
                opacity: pressed ? 0.85 : 1,
                width: wide ? '32%' : '100%',
              })}
            >
              <ClubPanel style={{ flex: 1 }}>
                <ProfileAvatar name={person.display_name} id={person.id} size={74} />
                <ClubBody bold size={19} lines={1}>
                  {person.display_name}
                </ClubBody>
                <ClubBody muted size={15} lines={2}>
                  {languagesLabel(
                    [...person.spoken_languages, ...person.learning_languages],
                    language,
                  )}
                </ClubBody>
              </ClubPanel>
            </Pressable>
          ))}
        </View>
      ) : null}
    </ClubPage>
  );
}
