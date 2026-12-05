import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Users } from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';

import {
  ClubBody,
  ClubPage,
  ClubPanel,
  ClubSearch,
  ClubTitle,
  useWide,
} from '@/components/ClubChrome';
import { ProfileAvatar } from '@/components/Coastal';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { usePeople } from '@/lib/data/mvp';
import { useI18n } from '@/lib/i18n';
import { languagesLabel } from '@/lib/labels';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

/**
 * Two faces of the same table, because the prototype draws them that way:
 * Descubrir is the practice directory (avatar, name, the two languages), and
 * Comunidad is the roster read as profiles (name and what they wrote about
 * themselves). Both are the members who completed onboarding — nothing here is
 * invented, and `view=community` only changes which fields are shown.
 */
export default function PeopleScreen() {
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const wide = useWide();
  const params = useLocalSearchParams<{ view?: string }>();
  const community = params.view === 'community';
  const { data = [], isLoading, isRefetching, error, refetch } = usePeople(user?.id);
  const [search, setSearch] = useState('');
  useRefreshOnFocus(refetch);

  const people = useMemo(
    () =>
      data.filter(
        (profile) =>
          profile.id !== user?.id &&
          `${profile.display_name} ${profile.spoken_languages.join(' ')} ${profile.learning_languages.join(' ')}`
            .toLocaleLowerCase()
            .includes(search.trim().toLocaleLowerCase()),
      ),
    [data, user?.id, search],
  );

  return (
    <ClubPage refreshing={isRefetching} onRefresh={() => void refetch()}>
      <ClubTitle>{community ? (es ? 'Comunidad' : 'Community') : es ? 'Descubrir' : 'Discover'}</ClubTitle>
      {community ? null : (
        <ClubSearch
          value={search}
          onChangeText={setSearch}
          placeholder={es ? 'Buscar por idioma o nombre' : 'Find by language or name'}
        />
      )}

      {error || (isLoading && !people.length) ? (
        <StateView
          icon={Users}
          loading={isLoading}
          error={Boolean(error)}
          message={error?.message || (es ? 'Cargando los perfiles…' : 'Loading the profiles…')}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void refetch()}
        />
      ) : people.length === 0 ? (
        <ClubBody muted>
          {search
            ? es
              ? 'No encontramos coincidencias.'
              : 'No matches found.'
            : es
              ? 'Aquí verás los perfiles que eligieron aparecer.'
              : 'Members who opt in will appear here.'}
        </ClubBody>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {people.map((person) => {
            const languages = languagesLabel(
              [...person.spoken_languages, ...person.learning_languages],
              language,
            );
            return (
              <Pressable
                key={person.id}
                onPress={() => router.push({ pathname: '/person/[id]', params: { id: person.id } })}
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
                  {community ? null : (
                    <ProfileAvatar name={person.display_name} id={person.id} size={74} />
                  )}
                  <ClubBody bold size={19} lines={1}>
                    {person.display_name}
                  </ClubBody>
                  {community ? (
                    <ClubBody muted size={15}>
                      {person.bio || (es ? 'Sin bio todavía.' : 'No bio yet.')}
                    </ClubBody>
                  ) : (
                    <ClubBody muted size={15} lines={2}>
                      {languages || (es ? 'Sin idiomas todavía.' : 'No languages yet.')}
                    </ClubBody>
                  )}
                </ClubPanel>
              </Pressable>
            );
          })}
        </View>
      )}
    </ClubPage>
  );
}
