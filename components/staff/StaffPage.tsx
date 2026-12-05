import type { PropsWithChildren, ReactNode } from 'react';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from 'react-native';

import { CLUB } from '@/components/ClubChrome';
import { BRAND_FONTS as F } from '@/lib/brand';

/**
 * The dashboard is desktop-first: it fills the window instead of sitting in a
 * 760pt phone column, and the page body is the only thing that scrolls so the
 * navigation stays put while a long roster is worked through.
 *
 * It is drawn with the club's own tokens rather than the member screens' so a
 * staff member moving between the two never sees a different product.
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
  const gutter = wide ? 36 : 16;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: CLUB.paper }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        width: '100%',
        maxWidth: 1080 + gutter * 2,
        alignSelf: 'center',
        padding: gutter,
        paddingBottom: insets.bottom + 48,
        gap: 22,
      }}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            tintColor={CLUB.ink}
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
          <Text
            accessibilityRole="header"
            allowFontScaling={false}
            style={{
              fontFamily: F.heavy,
              fontSize: wide ? 40 : 32,
              lineHeight: (wide ? 40 : 32) * 1.14,
              letterSpacing: -1.3,
              color: CLUB.ink,
            }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={{
                fontFamily: F.body,
                fontSize: 14,
                lineHeight: 21,
                maxWidth: 620,
                color: CLUB.muted,
              }}
            >
              {subtitle}
            </Text>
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
  const accent = tone === 'attention' ? CLUB.danger : tone === 'good' ? CLUB.green : CLUB.ink;
  return (
    <View
      style={{
        flex: 1,
        minWidth: 150,
        gap: 5,
        padding: 16,
        borderRadius: 16,
        backgroundColor: CLUB.white,
        borderWidth: 1,
        borderColor: CLUB.line,
      }}
    >
      <Text
        style={{
          fontFamily: F.heavy,
          fontSize: 11,
          letterSpacing: 0.8,
          textTransform: 'uppercase',
          color: CLUB.green,
        }}
      >
        {label}
      </Text>
      <Text
        allowFontScaling={false}
        style={{
          fontFamily: F.heavy,
          fontSize: 32,
          lineHeight: 36,
          letterSpacing: -1,
          color: accent,
        }}
      >
        {value}
      </Text>
      {hint ? (
        <Text style={{ fontFamily: F.body, fontSize: 12.5, lineHeight: 18, color: CLUB.muted }}>
          {hint}
        </Text>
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
    neutral: { background: CLUB.paper, color: CLUB.muted, border: CLUB.line },
    live: { background: CLUB.lime, color: CLUB.ink, border: CLUB.lime },
    draft: { background: CLUB.white, color: CLUB.muted, border: CLUB.line },
    danger: { background: CLUB.dangerSoft, color: CLUB.danger, border: CLUB.dangerSoft },
  }[tone];

  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 30,
        backgroundColor: palette.background,
        borderWidth: 1,
        borderColor: palette.border,
      }}
    >
      <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: palette.color }}>{label}</Text>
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
        height: 6,
        borderRadius: 30,
        backgroundColor: CLUB.line,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${ratio * 100}%`,
          height: '100%',
          backgroundColor: full ? CLUB.danger : CLUB.green,
        }}
      />
    </View>
  );
}
