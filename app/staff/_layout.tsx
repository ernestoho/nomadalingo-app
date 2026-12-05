import { Redirect, Slot, usePathname, useRouter, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CalendarDays,
  Compass,
  Flag,
  MapPin,
  Megaphone,
  ShieldCheck,
  Users,
  Wallet,
  type LucideIcon,
  ArrowLeft,
} from 'lucide-react-native';

import { CLUB, ClubBody, ClubBrand, ClubButton, ClubPanel, ClubPill } from '@/components/ClubChrome';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { BRAND_FONTS as F } from '@/lib/brand';
import { useProfile } from '@/lib/data/mvp';
import { useStaffAccess } from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';
import { meetupErrorLabel } from '@/lib/labels';

/** The dashboard's own routes. Literal types, so `router.push` needs no cast. */
type StaffRoute =
  | '/staff'
  | '/staff/events'
  | '/staff/venues'
  | '/staff/attendees'
  | '/staff/commerce'
  | '/staff/communications'
  | '/staff/moderation'
  | '/staff/roles';

type NavItem = { href: StaffRoute; labelEs: string; labelEn: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { href: '/staff', labelEs: 'Resumen', labelEn: 'Overview', icon: Compass },
  { href: '/staff/events', labelEs: 'Eventos', labelEn: 'Events', icon: CalendarDays },
  { href: '/staff/venues', labelEs: 'Lugares y socios', labelEn: 'Venues & partners', icon: MapPin },
  { href: '/staff/attendees', labelEs: 'Asistentes', labelEn: 'Attendees', icon: Users },
  { href: '/staff/commerce', labelEs: 'Pagos y Club Pass', labelEn: 'Payments & Club Pass', icon: Wallet },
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
      <View style={{ flex: 1, backgroundColor: CLUB.paper }}>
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
      <View style={{ flex: 1, backgroundColor: CLUB.paper }}>
        <StateView loading message={es ? 'Comprobando tu acceso…' : 'Checking your access…'} />
      </View>
    );
  }

  if (access.error) {
    return (
      <Gate>
        <StateView
          error
          message={meetupErrorLabel(access.error.message, language)}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void access.refetch()}
        />
      </Gate>
    );
  }

  if (!access.data?.isStaff) {
    return (
      <Gate>
        <ClubPanel>
          <View style={{ alignItems: 'center', gap: 14, paddingVertical: 10 }}>
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 14,
                backgroundColor: CLUB.lime,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ShieldCheck size={24} strokeWidth={2.2} color={CLUB.ink} />
            </View>
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: F.heavy,
                fontSize: 28,
                lineHeight: 32,
                letterSpacing: -0.8,
                textAlign: 'center',
                color: CLUB.ink,
              }}
            >
              {es ? 'Esta área es del equipo' : 'This area is for the team'}
            </Text>
            <ClubBody muted style={{ textAlign: 'center', maxWidth: 420 }}>
              {es
                ? 'Tu cuenta no tiene un rol del equipo. Si deberías tener acceso, pídeselo a un dueño.'
                : 'Your account does not have a team role. If you should have access, ask an owner.'}
            </ClubBody>
            <View style={{ alignSelf: 'flex-start' }}>
              <ClubButton
                label={es ? 'Volver a la app' : 'Back to the app'}
                onPress={() => router.replace('/(tabs)')}
              />
            </View>
          </View>
        </ClubPanel>
      </Gate>
    );
  }

  const active = (href: string) => (href === '/staff' ? pathname === '/staff' : pathname.startsWith(href));

  return (
    <View style={{ flex: 1, backgroundColor: CLUB.paper }}>
      {/* oxlint-disable-next-line react/style-prop-object -- Expo StatusBar uses a string enum, not a view style object. */}
      <StatusBar style="dark" />
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide ? (
          <View
            style={{
              width: 258,
              borderRightWidth: 1,
              borderRightColor: CLUB.line,
              backgroundColor: CLUB.white,
              paddingTop: insets.top + 20,
              paddingBottom: insets.bottom + 18,
              paddingHorizontal: 14,
              gap: 22,
            }}
          >
            <View style={{ paddingHorizontal: 6 }}>
              <ClubBrand size={19} />
            </View>

            <View style={{ gap: 3 }}>
              {NAV.map((item) => (
                <SidebarItem
                  key={item.href}
                  item={item}
                  label={es ? item.labelEs : item.labelEn}
                  active={active(item.href)}
                  onPress={() => router.push(item.href as Href)}
                />
              ))}
            </View>

            <View
              style={{
                marginTop: 'auto',
                gap: 10,
                borderTopWidth: 1,
                borderTopColor: CLUB.line,
                paddingTop: 14,
                paddingHorizontal: 6,
              }}
            >
              <Text style={{ fontFamily: F.heavy, fontSize: 10.5, letterSpacing: 0.9, color: CLUB.green }}>
                {es ? 'SESIÓN' : 'SIGNED IN'}
              </Text>
              <ClubBody size={13} lines={2}>
                {profile.data?.display_name ?? user.email}
              </ClubBody>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.replace('/(tabs)')}
                style={{ paddingVertical: 4 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <ArrowLeft size={14} strokeWidth={2.4} color={CLUB.ink} />
                  <Text style={{ fontFamily: F.bold, fontSize: 13, color: CLUB.ink }}>
                    {es ? 'Volver a la app' : 'Back to the app'}
                  </Text>
                </View>
              </Pressable>
            </View>
          </View>
        ) : (
          <View
            style={{
              backgroundColor: CLUB.white,
              borderBottomWidth: 1,
              borderBottomColor: CLUB.line,
              paddingTop: insets.top + 10,
              paddingBottom: 10,
              gap: 10,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 16,
              }}
            >
              <View style={{ flex: 1 }}>
                <ClubBrand size={17} />
              </View>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.replace('/(tabs)')}
                style={{
                  borderWidth: 1,
                  borderColor: CLUB.line,
                  borderRadius: 30,
                  paddingVertical: 7,
                  paddingHorizontal: 12,
                  backgroundColor: CLUB.white,
                }}
              >
                <Text style={{ fontFamily: F.bold, fontSize: 12, color: CLUB.ink }}>
                  {es ? 'Volver' : 'Back'}
                </Text>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
            >
              {NAV.map((item) => (
                <ClubPill
                  key={item.href}
                  label={es ? item.labelEs : item.labelEn}
                  selected={active(item.href)}
                  onPress={() => router.push(item.href as Href)}
                />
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

/** The guard states are still the product, so they sit in the same cream frame. */
function Gate({ children }: { children: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: CLUB.paper, padding: 16, justifyContent: 'center' }}>
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>{children}</View>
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
        gap: 11,
        paddingVertical: 10,
        paddingHorizontal: 11,
        borderRadius: 11,
        backgroundColor: active ? CLUB.ink : hovered ? CLUB.paper : 'transparent',
      }}
    >
      <Icon
        size={17}
        strokeWidth={2.1}
        color={active ? CLUB.lime : hovered ? CLUB.ink : CLUB.muted}
      />
      <Text
        style={{
          fontFamily: active ? F.bold : F.body,
          fontSize: 13.5,
          color: active ? CLUB.white : CLUB.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
