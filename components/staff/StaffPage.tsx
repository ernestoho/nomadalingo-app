import type { PropsWithChildren, ReactNode } from 'react';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Copy, Heading, SCREEN_PADDING, UI } from '@/components/Coastal';
import { BRAND_FONTS } from '@/lib/brand';

/**
 * The dashboard is desktop-first: it fills the window instead of sitting in a
 * 760pt phone column, and the page body is the only thing that scrolls so the
 * navigation stays put while a long roster is worked through.
 */
export function StaffPage({
  title,
  subtitle,
  action,
  children,
  refreshing = false,
  onRefresh,
}: PropsWithChildren<{
  title: string;
  subtitle?: string;
  action?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}>) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const gutter = wide ? 36 : SCREEN_PADDING;

  return (
    <ScrollView
      style={{ flex: 1 }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        width: '100%',
        maxWidth: 1080,
        alignSelf: 'center',
        padding: gutter,
        paddingBottom: insets.bottom + 48,
        gap: wide ? 26 : 20,
      }}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            tintColor={UI.tealDarker}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : undefined
      }
    >
      <View
        style={{
          flexDirection: wide ? 'row' : 'column',
          alignItems: wide ? 'flex-end' : 'stretch',
          gap: 14,
        }}
      >
        <View style={{ flex: 1, gap: 6 }}>
          <Heading size={wide ? 34 : 28}>{title}</Heading>
          {subtitle ? (
            <Copy muted size={14} style={{ maxWidth: 620 }}>
              {subtitle}
            </Copy>
          ) : null}
        </View>
        {action ? <View style={{ flexDirection: 'row', gap: 10 }}>{action}</View> : null}
      </View>
      {children}
    </ScrollView>
  );
}

/** A number that carries a decision, with the sentence that explains it. */
export function Metric({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'attention' | 'good';
}) {
  const accent =
    tone === 'attention' ? UI.coral : tone === 'good' ? UI.teal : UI.tealDarker;
  return (
    <View
      style={{
        flex: 1,
        minWidth: 150,
        gap: 6,
        padding: 18,
        borderRadius: 22,
        backgroundColor: UI.surface,
        borderWidth: 1,
        borderColor: UI.border,
      }}
    >
      <Copy size={12} muted bold style={{ letterSpacing: 0.4, textTransform: 'uppercase' }}>
        {label}
      </Copy>
      <Copy
        size={30}
        style={{ fontFamily: BRAND_FONTS.display, color: accent, lineHeight: 34 }}
      >
        {value}
      </Copy>
      {hint ? (
        <Copy size={12} muted>
          {hint}
        </Copy>
      ) : null}
    </View>
  );
}

export function StatusChip({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'live' | 'draft' | 'danger';
}) {
  const palette = {
    neutral: { background: UI.tealLight, color: UI.tealDarker },
    live: { background: UI.tealLight, color: UI.tealDarker },
    draft: { background: UI.goldLight, color: '#8A5A19' },
    danger: { background: UI.coralLight, color: UI.danger },
  }[tone];

  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
        backgroundColor: palette.background,
      }}
    >
      <Copy size={11.5} bold style={{ color: palette.color }}>
        {label}
      </Copy>
    </View>
  );
}

/** Seats taken out of capacity. The bar is the fastest read at a door. */
export function SeatBar({ filled, capacity }: { filled: number; capacity: number }) {
  const ratio = capacity > 0 ? Math.min(filled / capacity, 1) : 0;
  const full = capacity > 0 && filled >= capacity;
  return (
    <View
      accessibilityLabel={`${filled} / ${capacity}`}
      style={{
        height: 8,
        borderRadius: 999,
        backgroundColor: UI.border,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${ratio * 100}%`,
          height: '100%',
          borderRadius: 999,
          backgroundColor: full ? UI.coral : UI.teal,
        }}
      />
    </View>
  );
}
