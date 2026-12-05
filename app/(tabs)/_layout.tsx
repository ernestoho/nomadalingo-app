import { Redirect, Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { CLUB } from '@/components/ClubChrome';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { useProfile } from '@/lib/data/mvp';

/**
 * Navigation is drawn by ClubHeader (desktop) and ClubDock (mobile), not by
 * the router's own bar: the prototype's nav is a row of text pills inside the
 * page, and a native tab bar with icons would be a different app.
 */
export default function TabLayout() {
  const { language } = useI18n();
  const es = language === 'es';
  const { user, session, isLoading } = useAuth();
  const { data: profile, isLoading: profileLoading, error: profileError } = useProfile(user?.id);

  if (!isLoading && !session) return <Redirect href="/(auth)" />;
  if (
    !isLoading &&
    !profileLoading &&
    !profileError &&
    session &&
    !profile?.onboarding_completed_at
  )
    return <Redirect href="/(auth)/onboarding" />;

  return (
    <>
      <StatusBar {...{ style: 'dark' }} />
      <Tabs
        tabBar={() => null}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: CLUB.paper },
        }}
      >
        <Tabs.Screen name="index" options={{ title: es ? 'Inicio' : 'Home' }} />
        <Tabs.Screen name="events" options={{ title: es ? 'Encuentros' : 'Events' }} />
        <Tabs.Screen name="my-events" options={{ title: es ? 'Mis reservas' : 'My bookings' }} />
        <Tabs.Screen
          name="inbox"
          options={{ title: es ? 'Mensajes' : 'Messages', href: null }}
        />
        <Tabs.Screen name="profile" options={{ title: es ? 'Perfil' : 'Profile' }} />
      </Tabs>
    </>
  );
}
