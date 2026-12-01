import { Redirect, Slot, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CalendarDays,
  Compass,
  Flag,
  MapPin,
  Megaphone,
  ShieldCheck,
  Users,
  type LucideIcon,
  ArrowLeft,
} from 'lucide-react-native';

import { Action, Copy, Heading, SCREEN_PADDING, UI } from '@/components/Coastal';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { useProfile } from '@/lib/data/mvp';
import { useStaffAccess } from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';
import { meetupErrorLabel } from '@/lib/labels';
import { BRAND_FONTS } from '@/lib/brand';

/** The dashboard's own routes. Literal types, so `router.push` needs no cast. */
type StaffRoute =
  | '/staff'
  | '/staff/events'
  | '/staff/venues'
  | '/staff/attendees'
  | '/staff/communications'
  | '/staff/moderation'
  | '/staff/roles';

type NavItem = { href: StaffRoute; labelEs: string; labelEn: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { href: '/staff', labelEs: 'Resumen', labelEn: 'Overview', icon: Compass },
  { href: '/staff/events', labelEs: 'Eventos', labelEn: 'Events', icon: CalendarDays },
  { href: '/staff/venues', labelEs: 'Lugares y socios', labelEn: 'Venues & partners', icon: MapPin },
  { href: '/staff/attendees', labelEs: 'Asistentes', labelEn: 'Attendees', icon: Users },
  { href: '/staff/communications', labelEs: 'Comunicaciones', labelEn: 'Communications', icon: Megaphone },
  { href: '/staff/moderation', labelEs: 'Miembros y moderación', labelEn: 'Members & moderation', icon: Flag },
  { href: '/staff/roles', labelEs: 'Roles y reportes', labelEn: 'Roles & reporting', icon: ShieldCheck },
];

export default function StaffLayout() {
  const { user, isLoading: authLoading } = useAuth();
  const profile = useProfile(user?.id);
  const access = useStaffAccess();
  const { language } = useI18n();
  const es = language === 'es';
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  if (authLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: UI.background }}>
        <StateView loading message={es ? 'Comprobando tu acceso…' : 'Checking your access…'} />
      </View>
    );
  }

  // The guard runs again here even though AuthRouteGuard also protects the
  // route: this layout is the only place that knows what it means to be staff.
  if (!user) return <Redirect href="/(auth)" />;
  if (!profile.isLoading && !profile.error && !profile.data?.onboarding_completed_at) {
    return <Redirect href="/(auth)/onboarding" />;
  }
  if (profile.isLoading || access.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: UI.background }}>
        <StateView loading message={es ? 'Comprobando tu acceso…' : 'Checking your access…'} />
      </View>
    );
  }

  if (access.error) {
    return (
      <View style={{ flex: 1, backgroundColor: UI.background, padding: SCREEN_PADDING }}>
        <StateView
          error
          message={meetupErrorLabel(access.error.message, language)}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void access.refetch()}
        />
      </View>
    );
  }

  if (!access.data?.isStaff) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: UI.background,
          justifyContent: 'center',
          padding: SCREEN_PADDING,
        }}
      >
        <View style={{ alignItems: 'center', gap: 16 }}>
          <ShieldCheck size={40} strokeWidth={1.8} color={UI.tealDarker} />
          <Heading size={26} style={{ textAlign: 'center' }}>
            {es ? 'Esta área es del equipo' : 'This area is for the team'}
          </Heading>
          <Copy muted style={{ textAlign: 'center', maxWidth: 420 }}>
            {es
              ? 'Tu cuenta no tiene un rol del equipo. Si deberías tener acceso, pídeselo a un dueño.'
              : 'Your account does not have a team role. If you should have access, ask an owner.'}
          </Copy>
          <Action
            secondary
            label={es ? 'Volver a la app' : 'Back to the app'}
            icon={ArrowLeft}
            onPress={() => router.replace('/(tabs)')}
          />
        </View>
      </View>
    );
  }

  const active = (href: string) => (href === '/staff' ? pathname === '/staff' : pathname.startsWith(href));

  return (
    <View style={{ flex: 1, backgroundColor: UI.background }}>
      {/* oxlint-disable-next-line react/style-prop-object -- Expo StatusBar uses a string enum, not a view style object. */}
      <StatusBar style="dark" />
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide ? (
          <View
            style={{
              width: 264,
              borderRightWidth: 1,
              borderRightColor: UI.border,
              backgroundColor: UI.surface,
              paddingTop: insets.top + 26,
              paddingBottom: insets.bottom + 20,
              paddingHorizontal: 18,
              gap: 26,
            }}
          >
            <View style={{ gap: 4, paddingHorizontal: 6 }}>
              <Copy size={11.5} bold muted style={{ letterSpacing: 1.1, textTransform: 'uppercase' }}>
                {es ? 'Equipo' : 'Team'}
              </Copy>
              <Heading size={24}>NómadaLingo</Heading>
            </View>

            <View style={{ gap: 4 }}>
              {NAV.map((item) => (
                <SidebarItem
                  key={item.href}
                  item={item}
                  label={es ? item.labelEs : item.labelEn}
                  active={active(item.href)}
                  onPress={() => router.push(item.href)}
                />
              ))}
            </View>

            <View style={{ marginTop: 'auto', gap: 10 }}>
              <Copy size={12} muted>
                {es ? 'Sesión' : 'Signed in'} · {profile.data?.display_name ?? user.email}
              </Copy>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.replace('/(tabs)')}
                style={{ paddingVertical: 10 }}
              >
                <Copy size={13} bold style={{ color: UI.tealDarker }}>
                  {es ? 'Volver a la app de miembros' : 'Back to the member app'}
                </Copy>
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={{
              backgroundColor: UI.surface,
              borderBottomWidth: 1,
              borderBottomColor: UI.border,
              paddingTop: insets.top + 12,
              gap: 12,
              paddingBottom: 10,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: SCREEN_PADDING,
              }}
            >
              <Heading size={20} style={{ flex: 1 }}>
                NómadaLingo · {es ? 'Equipo' : 'Team'}
              </Heading>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.replace('/(tabs)')}
                style={{ paddingVertical: 6, paddingHorizontal: 4 }}
              >
                <Copy size={12.5} bold style={{ color: UI.tealDarker }}>
                  {es ? 'Volver' : 'Back'}
                </Copy>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: SCREEN_PADDING, gap: 8 }}
            >
              {NAV.map((item) => (
                <Pressable
                  key={item.href}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active(item.href) }}
                  onPress={() => router.push(item.href)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: 999,
                    backgroundColor: active(item.href) ? UI.tealDarker : UI.tealLight,
                  }}
                >
                  <Copy
                    size={13}
                    bold
                    style={{ color: active(item.href) ? UI.onDark : UI.tealDarker }}
                  >
                    {es ? item.labelEs : item.labelEn}
                  </Copy>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Slot />
        </View>
      </View>
    </View>
  );
}

function SidebarItem({
  item,
  label,
  active,
  onPress,
}: {
  item: NavItem;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const Icon = item.icon;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 11,
        paddingHorizontal: 12,
        borderRadius: 14,
        backgroundColor: active ? UI.tealLight : hovered ? UI.background : 'transparent',
      }}
    >
      <Icon size={18} strokeWidth={2} color={active ? UI.tealDarker : UI.muted} />
      <Copy size={14} bold={active} style={{ color: active ? UI.tealDarker : UI.ink, fontFamily: active ? BRAND_FONTS.bold : BRAND_FONTS.body }}>
        {label}
      </Copy>
    </Pressable>
  );
}
