import { Image, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import {
  CLUB,
  COVER_EXCHANGE,
  COVER_NETWORK,
  ClubBody,
  ClubKicker,
} from '@/components/ClubChrome';
import { StatusPill, type SeatPillState } from '@/components/StatusPill';
import { BRAND_FONTS as F } from '@/lib/brand';
import type { EventListing } from '@/lib/data/meetups';
import type { AppLanguage } from '@/lib/i18n';
import { formatLabel, languagesLabel } from '@/lib/labels';
import { eventDateTime } from '@/lib/time';

/**
 * The prototype's card: photograph, a green kicker naming the format and the
 * place, the title, then the two lines a member actually checks — when, and in
 * which languages. No avatar, no date block, no seat counter; those belong to
 * the detail page and to "Mis reservas".
 */
export function ClubEventCard({
  event,
  language,
  compact = false,
  state,
  detail,
  onPress,
}: {
  event: EventListing;
  language: AppLanguage;
  compact?: boolean;
  state?: SeatPillState;
  detail?: string;
  onPress?: () => void;
}) {
  const es = language === 'es';
  const startsAt = new Date(event.starts_at);
  const venueName = event.venue?.name || event.location_name;
  const area = event.venue?.area || event.area;
  const cover = event.format === 'language_exchange' ? COVER_EXCHANGE : COVER_NETWORK;

  return (
    <Pressable
      onPress={
        onPress ?? (() => router.push({ pathname: '/event/[id]', params: { id: event.id } }))
      }
      accessibilityRole="button"
      accessibilityLabel={`${es ? event.title_es : event.title_en}, ${area}`}
      style={({ pressed }) => ({
        backgroundColor: CLUB.white,
        borderWidth: 1,
        borderColor: CLUB.line,
        borderRadius: 15,
        overflow: 'hidden',
        opacity: pressed ? 0.85 : 1,
      })}
    >
      {compact ? null : (
        <Image source={cover} style={{ width: '100%', height: 154 }} resizeMode="cover" />
      )}
      <View style={{ padding: 14, gap: 5 }}>
        <ClubKicker>
          {formatLabel(event.format, language)}
          {venueName ? ` · ${venueName}` : area ? ` · ${area}` : ''}
        </ClubKicker>
        <Text
          numberOfLines={2}
          style={{
            fontFamily: F.heavy,
            fontSize: 20,
            lineHeight: 25,
            letterSpacing: -0.4,
            color: CLUB.ink,
          }}
        >
          {es ? event.title_es : event.title_en}
        </Text>
        <ClubBody muted size={14}>
          {eventDateTime(startsAt, language)}
        </ClubBody>
        <ClubBody muted size={14}>
          {event.cancelled_at
            ? es
              ? 'Evento cancelado'
              : 'Event cancelled'
            : languagesLabel(event.languages, language)}
        </ClubBody>
        {state ? <StatusPill state={state} language={language} detail={detail} /> : null}
      </View>
    </Pressable>
  );
}
