import { useCallback } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import { ClubButton, ClubPage, ClubRow, ClubTitle } from '@/components/ClubChrome';
import { ProfileSummary } from '@/components/ProfileSummary';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { commerceEnabled, useClubPass } from '@/lib/data/commerce';
import { useMyActivity, useProfile } from '@/lib/data/mvp';
import { useI18n } from '@/lib/i18n';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

export default function ProfileScreen() {
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const { data: profile, isLoading, isRefetching, error, refetch } = useProfile(user?.id);
  const activityQuery = useMyActivity(user?.id);
  const pass = useClubPass();
  const { refetch: refetchActivity } = activityQuery;
  const refresh = useCallback(
    () => Promise.all([refetch(), refetchActivity()]),
    [refetch, refetchActivity],
  );
  useRefreshOnFocus(refresh);

  return (
    <ClubPage
      refreshing={isRefetching || activityQuery.isRefetching}
      onRefresh={() => void refresh()}
    >
      <ClubRow style={{ justifyContent: 'space-between' }}>
        <ClubTitle>{es ? 'Perfil' : 'Profile'}</ClubTitle>
        {/* Ajustes is also a launcher tile; keeping it here means the one screen
            where a member changes who they are also holds the way in. */}
        <ClubButton
          quiet
          label={es ? 'Ajustes' : 'Settings'}
          onPress={() => router.push('/settings')}
        />
      </ClubRow>

      {commerceEnabled ? (
        <ClubButton
          quiet
          label={
            pass.data?.period
              ? es
                ? `Club Pass · activo hasta ${new Date(pass.data.period.ends_at).toLocaleDateString(language)}`
                : `Club Pass · active through ${new Date(pass.data.period.ends_at).toLocaleDateString(language)}`
              : es
                ? 'Club Pass · membresía y beneficios'
                : 'Club Pass · membership and benefits'
          }
          onPress={() => router.push('/club-pass')}
        />
      ) : null}

      {profile && !error ? (
        <ProfileSummary
          profile={profile}
          language={language}
          activity={activityQuery.data}
          email={user?.email}
          onEdit={() => router.push('/settings/edit-profile')}
          onOpenSettings={() => router.push('/settings')}
        />
      ) : (
        <View>
          <StateView
            loading={isLoading}
            error={Boolean(error)}
            message={
              error?.message || (es ? 'No se pudo cargar tu perfil.' : 'Could not load your profile.')
            }
            actionLabel={es ? 'Reintentar' : 'Retry'}
            onAction={() => void refetch()}
          />
        </View>
      )}
    </ClubPage>
  );
}
