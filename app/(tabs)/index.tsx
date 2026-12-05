import { View } from 'react-native';
import { router } from 'expo-router';
import {
  Asterisk,
  Check,
  Crosshair,
  Diamond,
  Disc,
  Grid3x3,
  Settings,
  Target,
  Type,
} from 'lucide-react-native';

import { useAuth } from '@/lib/auth';
import { useProfile } from '@/lib/data/mvp';
import { useExploreEvents } from '@/lib/data/meetups';
import { useI18n } from '@/lib/i18n';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';
import {
  ClubEmpty,
  ClubHero,
  ClubPage,
  ClubSection,
  ClubTiles,
} from '@/components/ClubChrome';
import { ClubEventCard } from '@/components/ClubEventCard';

const DAY_MS = 86_400_000;

export default function HomeScreen() {
  const { language } = useI18n();
  const { user } = useAuth();
  const profile = useProfile(user?.id);
  const es = language === 'es';

  const now = new Date();
  const query = useExploreEvents({
    from: now.toISOString(),
    to: new Date(now.getTime() + 180 * DAY_MS).toISOString(),
  });
  useRefreshOnFocus(query.refetch);

  const next = query.data?.[0];
  const name = profile.data?.display_name?.trim();

  return (
    <ClubPage refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <ClubHero
        kicker={es ? 'CLUB SOCIAL DE IDIOMAS' : 'LANGUAGE SOCIAL CLUB'}
        title={es ? 'Habla. Conecta.\nHaz comunidad.' : 'Practice. Connect.\nFind your people.'}
        copy={
          name
            ? es
              ? `Qué bueno verte, ${name}.`
              : `Good to see you, ${name}.`
            : es
              ? 'Intercambios y encuentros en Punta Cana.'
              : 'Language exchanges and meetups in Punta Cana.'
        }
        actionLabel={es ? 'Explorar encuentros' : 'Explore meetups'}
        onPress={() => router.navigate('/events' as never)}
      />

      {/* The nine shortcuts are the site's map: eight across the frame and the
          ninth on the row below, which is why the reference's card is taller
          than one row. Both people tiles are real — Descubrir is the practice
          directory, Comunidad is the same members read as profiles. */}
      <ClubTiles
        items={[
          { key: 'venues', label: es ? 'Lugares' : 'Venues', icon: Crosshair, onPress: () => router.push('/venues') },
          { key: 'events', label: es ? 'Encuentros' : 'Events', icon: Diamond, onPress: () => router.navigate('/events' as never) },
          { key: 'discover', label: es ? 'Descubrir' : 'Discover', icon: Target, onPress: () => router.push('/people') },
          { key: 'community', label: es ? 'Comunidad' : 'Community', icon: Asterisk, onPress: () => router.push('/people?view=community' as never) },
          { key: 'bookings', label: es ? 'Mis reservas' : 'My bookings', icon: Check, onPress: () => router.navigate('/my-events' as never) },
          { key: 'calendar', label: es ? 'Calendario' : 'Calendar', icon: Grid3x3, onPress: () => router.navigate('/events?view=calendar' as never) },
          { key: 'exchange', label: es ? 'Intercambio' : 'Language exchange', icon: Type, onPress: () => router.navigate('/events?format=language_exchange' as never) },
          { key: 'notices', label: es ? 'Avisos' : 'Notices', icon: Disc, onPress: () => router.navigate('/inbox' as never) },
          { key: 'settings', label: es ? 'Ajustes' : 'Settings', icon: Settings, onPress: () => router.push('/settings') },
        ]}
      />

      <ClubSection>{es ? 'Próximo encuentro' : 'Next meetup'}</ClubSection>
      {next ? (
        <ClubEventCard event={next} language={language} compact />
      ) : query.isLoading ? (
        <View style={{ gap: 8 }}>
          <ClubEmpty>{es ? 'Cargando los encuentros…' : 'Loading the meetups…'}</ClubEmpty>
        </View>
      ) : (
        <ClubEmpty>
          {es
            ? 'Todavía no hay encuentros publicados. Vuelve pronto.'
            : 'No meetups published yet. Check back soon.'}
        </ClubEmpty>
      )}

      {/* The calendar lives in the tiles above; the page ends on the next
          meetup, as the prototype does. */}
      <View style={{ height: 8 }} />
    </ClubPage>
  );
}
