import type { PropsWithChildren, ReactNode } from 'react';
import { View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Avatar, Button, Card, PressableFeedback, Typography } from 'heroui-native';
import { ArrowRight, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { BRAND_COLORS as C, BRAND_FONTS as F } from '@/lib/brand';
import { languageLabel } from '@/lib/labels';
import type { AppLanguage } from '@/lib/i18n';

export const UI = {
  ...C,
  background: C.sand,
  border: C.line,
  muted: C.muted,
  hotLight: '#FBE9E3',
  dangerSoft: '#FAE7DE',
  goldLight: C.lime,
  // A seat that needs an answer. Warm, but not the passive gold of the
  // waitlist: this one is a deadline.
  holdLight: '#FBEBD2',
  holdInk: '#8A4B12',
  danger: '#81291E',
} as const;
/** The gutter every screen uses, so full-bleed rows can cancel it exactly. */
export const SCREEN_PADDING = 16;
export const layout = {
  content: {
    width: '100%',
    // The prototype centres a 1140 frame inside a 16 gutter, so the column is
    // 1140 wide. Padding inside a 1140 cap would have made every card 32px
    // narrower than the reference.
    maxWidth: 1172,
    alignSelf: 'center',
    padding: SCREEN_PADDING,
    gap: 15,
    paddingBottom: 35,
  },
  screen: { flex: 1, backgroundColor: UI.background },
} satisfies Record<string, ViewStyle>;
export function Heading({
  children,
  size = 36,
  light = false,
  style,
}: PropsWithChildren<{ size?: number; light?: boolean; style?: StyleProp<TextStyle> }>) {
  return (
    <Typography
      accessibilityRole="header"
      style={[
        {
          fontFamily: F.display,
          fontSize: size,
          lineHeight: size * 1.08,
          // The prototype sets headlines tight enough that the words read as
          // one shape rather than as letters in a row.
          letterSpacing: size >= 30 ? -1.3 : -0.5,
          color: light ? C.onDark : C.ink,
        },
        style,
      ]}
    >
      {children}
    </Typography>
  );
}
export function Copy({
  children,
  muted = false,
  light = false,
  bold = false,
  size = 15,
  style,
  lines,
}: PropsWithChildren<{
  muted?: boolean;
  light?: boolean;
  bold?: boolean;
  size?: number;
  style?: StyleProp<TextStyle>;
  lines?: number;
}>) {
  return (
    <Typography
      numberOfLines={lines}
      style={[
        {
          fontFamily: bold ? F.bold : F.body,
          fontSize: size,
          lineHeight: size * 1.55,
          color: light ? (muted ? C.onDarkMuted : C.onDark) : muted ? UI.muted : C.ink,
        },
        style,
      ]}
    >
      {children}
    </Typography>
  );
}
/**
 * A small label that sits on a card: the event facts (format, level, cost) and
 * the level next to "Practica". Event detail, the public page and the profile
 * had each grown their own copy with slightly different padding — the kind of
 * drift a shared component exists to prevent.
 */
export function Pill({ label, onDark = false }: { label: string; onDark?: boolean }) {
  return (
    <View
      style={{
        borderRadius: 999,
        paddingHorizontal: 11,
        paddingVertical: 5,
        backgroundColor: onDark ? 'rgba(255,254,248,0.16)' : C.lime,
      }}
    >
      <Copy size={12} bold light={onDark} style={onDark ? undefined : { color: C.ink }}>
        {label}
      </Copy>
    </View>
  );
}
export function ScreenHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 }}>
      <Heading style={{ flex: 1 }} size={36}>
        {title}
      </Heading>
      {action}
    </View>
  );
}
export function Panel({ children, navy = false }: PropsWithChildren<{ navy?: boolean }>) {
  return (
    <Card
      style={{
        padding: 18,
        gap: 12,
        borderRadius: 16,
        backgroundColor: navy ? C.ink : C.surface,
        borderWidth: navy ? 0 : 1,
        borderColor: C.line,
      }}
    >
      {children}
    </Card>
  );
}
export function Action({
  label,
  onPress,
  secondary = false,
  ghost = false,
  danger = false,
  disabled = false,
  icon: Icon,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  ghost?: boolean;
  danger?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  compact?: boolean;
}) {
  const filled = !secondary && !ghost;
  // Filled actions are lime with ink on top: the prototype's one loud colour.
  // Everything else is a cream chip with a hairline, so a page of quiet
  // actions still reads as paper rather than as a stack of buttons.
  const background = danger && !ghost ? UI.danger : filled ? C.lime : ghost ? 'transparent' : C.surface;
  const foreground = danger && !ghost ? C.onDark : filled ? C.ink : danger ? UI.danger : C.ink;
  return (
    <Button
      onPress={onPress}
      isDisabled={disabled}
      variant={danger && !ghost ? 'danger' : 'primary'}
      style={{
        minHeight: compact ? 38 : 44,
        borderRadius: 11,
        paddingHorizontal: 14,
        backgroundColor: background,
        borderWidth: filled || ghost ? 0 : 1,
        borderColor: C.line,
      }}
    >
      {Icon ? <Icon size={compact ? 16 : 18} strokeWidth={2} color={foreground} /> : null}
      <Button.Label
        style={{
          fontFamily: F.bold,
          fontSize: compact ? 13 : 14,
          flexShrink: 1,
          color: foreground,
        }}
      >
        {label}
      </Button.Label>
    </Button>
  );
}
// Three tints from the club palette. A pink avatar was the last coral left on
// the profile screens and it read as a different brand.
const avatarColors = [C.lime, '#EDEFE2', '#E4EAD8'] as const;
export function ProfileAvatar({
  name,
  id = '',
  size = 60,
  photoUrl,
}: {
  name: string;
  id?: string;
  size?: number;
  /** A signed URL from `useAvatarUrl`. Absent means initials, as before. */
  photoUrl?: string | null;
}) {
  const index =
    Array.from(id || name).reduce((sum, char) => sum + char.charCodeAt(0), 0) % avatarColors.length;
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'N';
  return (
    <Avatar
      alt={name || 'Nómada'}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: avatarColors[index],
      }}
    >
      {photoUrl ? <Avatar.Image source={{ uri: photoUrl }} /> : null}
      <Avatar.Fallback style={{ backgroundColor: avatarColors[index] }}>
        <Typography style={{ fontFamily: F.display, color: C.ink, fontSize: size * 0.34 }}>
          {initials}
        </Typography>
      </Avatar.Fallback>
    </Avatar>
  );
}
/**
 * `values` are ISO codes ('es', 'en') straight from the database, so the chip
 * has to translate them. Rendering the code itself put "es" and "en" on the
 * profile screen — accurate, and unreadable to anyone who does not think in
 * locale tags.
 */
export function LanguageChips({
  values,
  accent = false,
  language,
}: {
  values: string[];
  accent?: boolean;
  language: AppLanguage;
}) {
  // Drawn by hand rather than with Chip: the heroui accent pair is lime on
  // lime once the theme moves to the club palette, and a chip whose label is
  // the same colour as its fill is not a chip.
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {values.map((value) => (
        <View
          key={value}
          style={{
            backgroundColor: accent ? C.lime : C.sand,
            borderRadius: 30,
            paddingHorizontal: 11,
            paddingVertical: 5,
            maxWidth: '100%',
          }}
        >
          <Typography
            numberOfLines={1}
            style={{ fontFamily: F.medium, fontSize: 13, color: C.ink }}
          >
            {languageLabel(value, language)}
          </Typography>
        </View>
      ))}
    </View>
  );
}
export function NavigationRow({
  title,
  description,
  icon: Icon,
  onPress,
  danger = false,
  trailing,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  onPress: () => void;
  danger?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <PressableFeedback
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={{ borderRadius: 18 }}
    >
      <View
        style={{
          minHeight: 66,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingVertical: 14,
          paddingHorizontal: 6,
        }}
      >
        {Icon ? <Icon size={22} strokeWidth={2} color={danger ? UI.danger : C.tealDarker} /> : null}
        <View style={{ flex: 1, gap: 3 }}>
          <Copy bold style={danger ? { color: UI.danger } : undefined}>
            {title}
          </Copy>
          {description ? (
            <Copy muted size={13}>
              {description}
            </Copy>
          ) : null}
        </View>
        {trailing || <ChevronRight size={19} color={UI.muted} strokeWidth={2} />}
      </View>
    </PressableFeedback>
  );
}
export function SectionHeading({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  // Only the staff dashboard calls this, and the dashboard sits next to club
  // screens: the section heading has to be the same face as a page title, not
  // the display face the member screens use for their biggest line.
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
      <Typography
        accessibilityRole="header"
        allowFontScaling={false}
        style={{
          flex: 1,
          fontFamily: F.heavy,
          fontSize: 24,
          lineHeight: 28,
          letterSpacing: -0.6,
          color: C.ink,
        }}
      >
        {title}
      </Typography>
      {action && onPress ? (
        <PressableFeedback
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={action}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            borderWidth: 1,
            borderColor: C.line,
            borderRadius: 30,
            backgroundColor: C.surface,
            paddingVertical: 6,
            paddingHorizontal: 11,
          }}
        >
          <Typography style={{ fontFamily: F.bold, fontSize: 12, color: C.ink }}>
            {action}
          </Typography>
          <ArrowRight size={14} color={C.ink} />
        </PressableFeedback>
      ) : null}
    </View>
  );
}
