import { Redirect, useLocalSearchParams, usePathname, useSegments } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { AppScreen } from '@/components/AppScreen';
import { StateView } from '@/components/StateView';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { useProfile } from '@/lib/data/mvp';
import { authHref, nextHref, safeNext } from '@/lib/navigation';

const PRIVATE_ROUTE_ROOTS = new Set([
  '(tabs)',
  'chat',
  'event',
  'event-met',
  'people',
  'person',
  'settings',
  'staff',
]);

export function AuthRouteGuard({ children }: PropsWithChildren) {
  const segments = useSegments() as string[];
  const pathname = usePathname();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const returnTo = safeNext(next);
  const { isLoading, user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const profile = useProfile(user?.id);
  const rootSegment = segments[0];
  const isPrivateRoute = PRIVATE_ROUTE_ROOTS.has(rootSegment);
  const isOnboarding = rootSegment === '(auth)' && segments[1] === 'onboarding';
  const isPublicAuthRoute = rootSegment === '(auth)' && !isOnboarding;
  const needsProfile = Boolean(user && (isPrivateRoute || isOnboarding || isPublicAuthRoute));

  // The launch screen stays visible until its button is pressed, but a member
  // who has already finished onboarding should land on their home tab instead
  // of being shown the welcome pitch on every cold start.
  if (!rootSegment) {
    if (isLoading) {
      return (
        <AppScreen>
          <StateView loading message={es ? 'Preparando NómadaLingo…' : 'Preparing NómadaLingo…'} />
        </AppScreen>
      );
    }
    if (user) {
      if (profile.isLoading) {
        return (
          <AppScreen>
            <StateView
              loading
              message={es ? 'Preparando NómadaLingo…' : 'Preparing NómadaLingo…'}
            />
          </AppScreen>
        );
      }
      if (profile.data?.onboarding_completed_at) return <Redirect href="/(tabs)" />;
    }
    return children;
  }

  if (isLoading || (needsProfile && (profile.isLoading || (profile.error && profile.isFetching)))) {
    return (
      <AppScreen>
        <StateView loading message={es ? 'Preparando NómadaLingo…' : 'Preparing NómadaLingo…'} />
      </AppScreen>
    );
  }

  if ((isPrivateRoute || isOnboarding) && !user) return <Redirect href={authHref(returnTo ?? pathname)} />;

  if (needsProfile && profile.error) {
    return (
      <AppScreen title={es ? 'No se pudo cargar tu perfil' : 'Could not load your profile'}>
        <StateView
          error
          message={profile.error.message}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void profile.refetch()}
        />
      </AppScreen>
    );
  }

  if (isPrivateRoute && !profile.data?.onboarding_completed_at) {
    return <Redirect href={{ pathname: '/(auth)/onboarding', params: { next: pathname } }} />;
  }

  if (isOnboarding && profile.data?.onboarding_completed_at) {
    return <Redirect href={nextHref(returnTo, '/(tabs)')} />;
  }

  if (isPublicAuthRoute && user) {
    return (
      <Redirect href={profile.data?.onboarding_completed_at ? nextHref(returnTo, '/(tabs)')
        : { pathname: '/(auth)/onboarding', params: returnTo ? { next: returnTo } : {} }} />
    );
  }

  return children;
}
