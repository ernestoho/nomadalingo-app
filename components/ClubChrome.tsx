/**
 * The club chrome: the pieces the prototype repeats on every screen.
 *
 * Values are copied from the prototype rather than invented (frame 1140,
 * gutters 16, radius 11–22, lime only on the primary action), so a screen that
 * composes these looks like the reference without a per-screen style sheet.
 */
import { type ComponentType, type PropsWithChildren } from 'react';
import {
  ImageBackground,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useSegments } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Asterisk } from 'lucide-react-native';

import { BRAND_FONTS as F } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';

export const CLUB = {
  ink: '#173D35',
  green: '#225448',
  paper: '#F5F3EA',
  white: '#FFFEF8',
  line: '#DBDED0',
  lime: '#DCED91',
  muted: '#53655E',
  danger: '#81291E',
  dangerSoft: '#FAE7DE',
  successSoft: '#E9F1C8',
} as const;

export const COVER_EXCHANGE = require('@/assets/images/club/exchange.jpg') as ImageSourcePropType;
export const COVER_NETWORK = require('@/assets/images/club/network.jpg') as ImageSourcePropType;

/** The prototype switches to its desktop layout at 780. */
export function useWide() {
  const { width } = useWindowDimensions();
  return width >= 780;
}

type NavKey = 'home' | 'events' | 'bookings' | 'profile';

const NAV: { key: NavKey; segment: string; es: string; en: string }[] = [
  { key: 'home', segment: 'index', es: 'Inicio', en: 'Home' },
  { key: 'events', segment: 'events', es: 'Encuentros', en: 'Events' },
  { key: 'bookings', segment: 'my-events', es: 'Mis reservas', en: 'My bookings' },
  { key: 'profile', segment: 'profile', es: 'Perfil', en: 'Profile' },
];

function activeTab(segments: string[]) {
  if (segments[0] !== '(tabs)') return null;
  return segments[1] ?? 'index';
}

function go(segment: string) {
  void Haptics.selectionAsync();
  if (segment === 'index') router.navigate('/(tabs)');
  else router.navigate(`/(tabs)/${segment}` as never);
}

export function ClubBrand({ size = 21 }: { size?: number }) {
  return (
    <Pressable
      onPress={() => go('index')}
      accessibilityRole="button"
      accessibilityLabel="NómadaLingo, inicio"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}
    >
      <View
        style={{
          width: size * 1.9,
          height: size * 1.9,
          borderRadius: 11,
          backgroundColor: CLUB.lime,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Asterisk size={size * 1.05} strokeWidth={2.6} color={CLUB.ink} />
      </View>
      <View>
        <Text
          allowFontScaling={false}
          style={{
            fontFamily: F.heavy,
            fontSize: size,
            lineHeight: size * 1.08,
            letterSpacing: -0.6,
            color: CLUB.ink,
          }}
        >
          NómadaLingo
        </Text>
        <Text
          allowFontScaling={false}
          style={{
            fontFamily: F.heavy,
            fontSize: 9.5,
            letterSpacing: 0.9,
            marginTop: 2,
            color: CLUB.green,
          }}
        >
          PUNTA CANA, RD
        </Text>
      </View>
    </Pressable>
  );
}

export function ClubPill({
  label,
  selected = false,
  onPress,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          borderRadius: 30,
          borderWidth: 1,
          borderColor: selected ? CLUB.ink : CLUB.line,
          backgroundColor: selected ? CLUB.ink : CLUB.white,
          paddingVertical: 7,
          paddingHorizontal: 10,
          opacity: pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: F.bold,
          fontSize: 12,
          color: selected ? CLUB.white : CLUB.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ClubHeader() {
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const { language, setLanguage } = useI18n();
  const es = language === 'es';
  const current = activeTab(segments);

  return (
    <View
      style={{
        backgroundColor: CLUB.white,
        borderBottomWidth: 1,
        borderBottomColor: CLUB.line,
        paddingTop: Platform.OS === 'web' ? 0 : insets.top,
        padding: 12,
      }}
    >
      <View
        style={{
          width: '100%',
          maxWidth: 1140,
          alignSelf: 'center',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <ClubBrand />

        {wide ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {NAV.map((item) => (
              <ClubPill
                key={item.key}
                label={es ? item.es : item.en}
                selected={current === item.segment}
                onPress={() => go(item.segment)}
              />
            ))}
          </View>
        ) : null}

        <ClubPill
          label={es ? 'EN' : 'ES'}
          onPress={() => {
            void Haptics.selectionAsync();
            setLanguage(es ? 'en' : 'es');
          }}
          style={{ paddingHorizontal: 13 }}
        />
      </View>
    </View>
  );
}

/**
 * The mobile tab bar, as pills rather than icons: the prototype's dock is
 * four words in the same shape as the header pills, and that is what makes it
 * read as part of the page instead of as browser furniture.
 */
export function ClubDock() {
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const { language } = useI18n();
  const es = language === 'es';
  const current = activeTab(segments);

  return (
    <View
      style={{
        backgroundColor: CLUB.white,
        borderTopWidth: 1,
        borderTopColor: CLUB.line,
        paddingTop: 10,
        paddingHorizontal: 12,
        paddingBottom: Math.max(insets.bottom, 10),
        flexDirection: 'row',
        justifyContent: 'space-evenly',
        alignItems: 'center',
        gap: 6,
      }}
    >
      {NAV.map((item) => (
        <ClubPill
          key={item.key}
          label={es ? item.es : item.en}
          selected={current === item.segment}
          onPress={() => go(item.segment)}
        />
      ))}
    </View>
  );
}

export function ClubFrame({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return (
    <View style={[{ width: '100%', maxWidth: 1140, alignSelf: 'center' }, style]}>{children}</View>
  );
}

export function ClubPage({
  children,
  refreshing = false,
  onRefresh,
  bottomPad = 35,
}: PropsWithChildren<{
  refreshing?: boolean;
  onRefresh?: () => void;
  bottomPad?: number;
}>) {
  // The prototype pads the scroller and centres a 1140 frame *inside* that
  // padding, so the column is 1140 wide and not 1140 minus the gutters.
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: CLUB.paper }}
      contentContainerStyle={{ padding: 16, paddingBottom: bottomPad }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl tintColor={CLUB.ink} refreshing={refreshing} onRefresh={onRefresh} />
        ) : undefined
      }
    >
      <View style={{ width: '100%', maxWidth: 1140, alignSelf: 'center', gap: 15 }}>
        {children}
      </View>
    </ScrollView>
  );
}

export function ClubTitle({ children, size }: PropsWithChildren<{ size?: number }>) {
  const wide = useWide();
  return (
    <Text
      accessibilityRole="header"
      allowFontScaling={false}
      style={{
        fontFamily: F.heavy,
        fontSize: size ?? (wide ? 36 : 34),
        lineHeight: (size ?? (wide ? 36 : 34)) * 1.12,
        letterSpacing: -1.3,
        color: CLUB.ink,
      }}
    >
      {children}
    </Text>
  );
}

export function ClubSection({ children }: PropsWithChildren) {
  return (
    <Text
      accessibilityRole="header"
      allowFontScaling={false}
      style={{
        fontFamily: F.heavy,
        fontSize: 24,
        lineHeight: 28,
        letterSpacing: -0.5,
        color: CLUB.ink,
        marginTop: 4,
      }}
    >
      {children}
    </Text>
  );
}

export function ClubKicker({ children, tone = 'green' }: PropsWithChildren<{ tone?: 'green' | 'lime' }>) {
  return (
    <Text
      allowFontScaling={false}
      style={{
        fontFamily: F.heavy,
        fontSize: 11,
        letterSpacing: 0.8,
        color: tone === 'lime' ? CLUB.lime : CLUB.green,
      }}
    >
      {children}
    </Text>
  );
}

export function ClubBody({
  children,
  muted = false,
  light = false,
  size = 15,
  bold = false,
  lines,
  style,
}: PropsWithChildren<{
  muted?: boolean;
  light?: boolean;
  size?: number;
  bold?: boolean;
  lines?: number;
  style?: StyleProp<import('react-native').TextStyle>;
}>) {
  return (
    <Text
      numberOfLines={lines}
      style={[
        {
          fontFamily: bold ? F.bold : F.body,
          fontSize: size,
          lineHeight: size * 1.5,
          color: light ? CLUB.white : muted ? CLUB.muted : CLUB.ink,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function ClubPanel({
  children,
  style,
  tone = 'paper',
}: PropsWithChildren<{ style?: StyleProp<ViewStyle>; tone?: 'paper' | 'ink' }>) {
  return (
    <View
      style={[
        {
          borderWidth: 1,
          borderColor: tone === 'ink' ? CLUB.ink : CLUB.line,
          borderRadius: 16,
          backgroundColor: tone === 'ink' ? CLUB.ink : CLUB.white,
          padding: 15,
          gap: 9,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ClubHero({
  kicker,
  title,
  copy,
  actionLabel,
  onPress,
}: {
  kicker: string;
  title: string;
  copy: string;
  actionLabel: string;
  onPress: () => void;
}) {
  const wide = useWide();
  return (
    <ImageBackground
      source={COVER_EXCHANGE}
      resizeMode="cover"
      style={{
        width: '100%',
        height: wide ? 370 : 305,
        borderRadius: 22,
        overflow: 'hidden',
        backgroundColor: CLUB.ink,
      }}
      imageStyle={{ borderRadius: 22 }}
    >
      <View
        style={{
          minHeight: wide ? 370 : 305,
          justifyContent: 'center',
          gap: 10,
          padding: wide ? 45 : 23,
          backgroundColor: 'rgba(13,41,33,0.68)',
        }}
      >
        <Text
          style={{
            fontFamily: F.heavy,
            fontSize: 11,
            letterSpacing: 2,
            color: CLUB.lime,
          }}
        >
          {kicker}
        </Text>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: F.heavy,
            fontSize: wide ? 67 : 43,
            // The reference leaves the line box to the browser ("normal", ~1.18
            // of the size), which is what makes the two lines sit apart.
            lineHeight: (wide ? 67 : 43) * 1.18,
            letterSpacing: wide ? -2 : -2,
            color: CLUB.white,
          }}
        >
          {title}
        </Text>
        <ClubBody light size={16} style={{ lineHeight: 20 }}>
          {copy}
        </ClubBody>
        <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
          <ClubButton label={actionLabel} onPress={onPress} />
        </View>
      </View>
    </ImageBackground>
  );
}

export function ClubButton({
  label,
  onPress,
  quiet = false,
  danger = false,
  disabled = false,
  style,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  danger?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          backgroundColor: danger ? CLUB.danger : quiet ? CLUB.white : CLUB.lime,
          borderWidth: quiet ? 1 : 0,
          borderColor: CLUB.line,
          paddingVertical: 11,
          paddingHorizontal: 13,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: F.bold,
          fontSize: 13,
          color: danger ? CLUB.white : CLUB.ink,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

type TileIcon = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export function ClubTiles({
  items,
}: {
  items: { key: string; label: string; icon: TileIcon; onPress: () => void }[];
}) {
  const wide = useWide();
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: CLUB.line,
        backgroundColor: CLUB.white,
        borderRadius: 17,
        padding: 11,
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 12,
      }}
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <Pressable
            key={item.key}
            onPress={item.onPress}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            style={{
              width: wide ? '12%' : '23%',
              alignItems: 'center',
              gap: 4,
              paddingVertical: 3,
            }}
          >
            <View
              style={{
                width: 43,
                height: 43,
                borderRadius: 12,
                backgroundColor: CLUB.lime,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon size={22} strokeWidth={2.3} color={CLUB.ink} />
            </View>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: F.bold,
                fontSize: 11,
                textAlign: 'center',
                color: CLUB.ink,
              }}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ClubSearch({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
}) {
  return (
    <TextInput
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor={CLUB.muted}
      value={value}
      onChangeText={onChangeText}
      style={{
        borderWidth: 1,
        borderColor: CLUB.line,
        borderRadius: 10,
        padding: 12,
        backgroundColor: CLUB.white,
        color: CLUB.ink,
        fontFamily: F.body,
        fontSize: 15,
      }}
    />
  );
}

export function ClubInput({
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  autoCapitalize,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address';
  autoCapitalize?: 'none' | 'sentences' | 'words';
}) {
  return (
    <TextInput
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor={CLUB.muted}
      value={value}
      onChangeText={onChangeText}
      secureTextEntry={secureTextEntry}
      keyboardType={keyboardType}
      autoCapitalize={autoCapitalize}
      style={{
        borderWidth: 1,
        borderColor: CLUB.line,
        borderRadius: 10,
        padding: 12,
        backgroundColor: CLUB.white,
        color: CLUB.ink,
        fontFamily: F.body,
        fontSize: 15,
      }}
    />
  );
}

export function ClubEmpty({ children }: PropsWithChildren) {
  return <ClubBody muted>{children}</ClubBody>;
}

export function ClubRow({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return (
    <View
      style={[
        { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ClubImage({
  source,
  height,
  radius = 15,
  children,
}: PropsWithChildren<{
  source: ImageSourcePropType;
  height: number;
  radius?: number;
}>) {
  return (
    <ImageBackground
      source={source}
      resizeMode="cover"
      style={{ height, width: '100%', overflow: 'hidden', borderRadius: radius }}
      imageStyle={{ borderRadius: radius }}
    >
      {children}
    </ImageBackground>
  );
}

export function ClubNote({
  tone,
  children,
}: PropsWithChildren<{ tone: 'error' | 'success' }>) {
  return (
    <View
      style={{
        padding: 11,
        borderRadius: 8,
        backgroundColor: tone === 'error' ? CLUB.dangerSoft : CLUB.successSoft,
      }}
    >
      <Text
        accessibilityRole={tone === 'error' ? 'alert' : undefined}
        style={{ fontFamily: F.medium, fontSize: 13, color: tone === 'error' ? CLUB.danger : CLUB.ink }}
      >
        {children}
      </Text>
    </View>
  );
}
