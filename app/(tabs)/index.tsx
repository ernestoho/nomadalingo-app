import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { PressableFeedback } from 'heroui-native';
import { CalendarDays, ChevronRight, MapPin } from 'lucide-react-native';
import { router } from 'expo-router';

import { AppScreen } from '@/components/AppScreen';
import { Copy, Heading, Panel, ScreenHeading, UI } from '@/components/Coastal';
import { EventCard } from '@/components/EventCard';
import { EventFilters, filtersFromState, type FilterState } from '@/components/EventFilters';
import { LanguageToggle } from '@/components/LanguageToggle';
import { StateView } from '@/components/StateView';
import { useExploreEvents } from '@/lib/data/meetups';
import { useI18n } from '@/lib/i18n';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

export default function ExploreScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const [filters, setFilters] = useState<FilterState>({ window: 'week' });
  const query = useExploreEvents(filtersFromState(filters));
  useRefreshOnFocus(query.refetch);

  const reset = useCallback(() => setFilters({ window: 'week' }), []);
  const hasFilters = Boolean(
    filters.area || filters.format || filters.level || filters.language,
  );

  return (
    <AppScreen
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      action={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Copy bold size={13} style={{ color: UI.tealDarker, flex: 1 }}>
            Punta Cana
          </Copy>
          <LanguageToggle />
        </View>
      }
    >
      <ScreenHeading title={es ? 'Esta semana\nen Punta Cana' : 'This week\nin Punta Cana'} />

      {/* The venues are the club's reason to exist offline, so they get a card
          above the filters rather than a row at the bottom of the profile. */}
      <PressableFeedback
        onPress={() => router.push('/venues')}
        accessibilityRole="button"
        accessibilityLabel={es ? 'Lugares del club' : 'Club venues'}
      >
        <Panel navy>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <MapPin size={26} color={UI.gold} strokeWidth={2} />
            <View style={{ flex: 1, gap: 3 }}>
              <Copy bold size={11} light style={{ color: UI.gold, letterSpacing: 0.8 }}>
                {es ? 'LUGARES' : 'VENUES'}
              </Copy>
              <Heading size={20} light>
                {es ? 'Dónde nos vemos' : 'Where we meet'}
              </Heading>
              <Copy light size={13} style={{ opacity: 0.78 }}>
                {es
                  ? 'Coworking, networking y planes sociales'
                  : 'Coworking, networking and social spots'}
              </Copy>
            </View>
            <ChevronRight size={20} color="#FFFFFF" strokeWidth={2} />
          </View>
        </Panel>
      </PressableFeedback>

      <EventFilters value={filters} onChange={setFilters} language={language} />

      {query.isLoading || query.error ? (
        <StateView
          loading={query.isLoading}
          error={Boolean(query.error)}
          icon={CalendarDays}
          message={
            query.error?.message ||
            (es ? 'Cargando los encuentros…' : 'Loading the meetups…')
          }
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void query.refetch()}
        />
      ) : query.data && query.data.length > 0 ? (
        <View style={{ gap: 16 }}>
          <Copy muted size={13}>
            {es
              ? `${query.data.length} ${query.data.length === 1 ? 'encuentro' : 'encuentros'}`
              : `${query.data.length} ${query.data.length === 1 ? 'meetup' : 'meetups'}`}
          </Copy>
          {query.data.map((event) => (
            <EventCard key={event.id} event={event} language={language} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          <StateView
            icon={CalendarDays}
            message={
              hasFilters
                ? es
                  ? 'No hay encuentros con estos filtros. Prueba con otra zona o formato.'
                  : 'No meetups match these filters. Try another area or format.'
                : es
                  ? 'Todavía no hay encuentros publicados. Vuelve pronto.'
                  : 'No meetups published yet. Check back soon.'
            }
            actionLabel={
              hasFilters ? (es ? 'Quitar filtros' : 'Clear filters') : es ? 'Actualizar' : 'Refresh'
            }
            onAction={hasFilters ? reset : () => void query.refetch()}
          />
        </View>
      )}
    </AppScreen>
  );
}
