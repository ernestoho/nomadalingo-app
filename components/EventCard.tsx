import { View } from 'react-native';
import { PressableFeedback } from 'heroui-native';
import { ArrowUpRight, MapPin, Users } from 'lucide-react-native';
import { router } from 'expo-router';

import { Copy, Heading, UI } from '@/components/Coastal';
import { StatusPill, type SeatPillState } from '@/components/StatusPill';
import type { EventListing } from '@/lib/data/meetups';
import type { AppLanguage } from '@/lib/i18n';
import { formatLabel, languagesLabel, levelLabel } from '@/lib/labels';
import { eventDay, eventMonth, eventTime, formatCostDop } from '@/lib/time';

export function EventCard({
  event,
  language,
  state,
  detail,
}: {
  event: EventListing;
  language: AppLanguage;
  state?: SeatPillState;
  detail?: string;
}) {
  const es = language === 'es';
  const startsAt = new Date(event.starts_at);
  const venueName = event.venue?.name || event.location_name;
  const area = event.venue?.area || event.area;
  const seatsLeft = Math.max(event.capacity - event.rsvp_count, 0);
  const isFull = seatsLeft === 0;

  return (
    <PressableFeedback
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${es ? event.title_es : event.title_en}, ${area}`}
      style={{ borderRadius: 26 }}
    >
      <View style={{ padding: 22, borderRadius: 26, backgroundColor: UI.surface, gap: 18 }}>
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          <View
            style={{
              backgroundColor: UI.tealLight,
              borderRadius: 17,
              padding: 12,
              alignItems: 'center',
              minWidth: 66,
            }}
          >
            <Heading size={28}>{eventDay(startsAt, language)}</Heading>
            <Copy bold size={12}>
              {eventMonth(startsAt, language)}
            </Copy>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Copy bold size={13} style={{ color: UI.tealDarker }}>
              {area || (es ? 'Punta Cana' : 'Punta Cana')}
            </Copy>
            <Copy muted size={13}>
              {eventTime(startsAt, language)} · {formatLabel(event.format, language)}
            </Copy>
          </View>
          <ArrowUpRight size={22} color={UI.tealDarker} />
        </View>

        <Heading size={25}>{es ? event.title_es : event.title_en}</Heading>

        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <MapPin size={17} color={UI.muted} />
          <Copy muted size={14} style={{ flex: 1 }} lines={1}>
            {venueName}
          </Copy>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Meta label={levelLabel(event.level, language)} />
          <Meta label={languagesLabel(event.languages, language)} />
          <Meta label={formatCostDop(event.cost_dop, language)} />
        </View>

        {state ? <StatusPill state={state} language={language} detail={detail} /> : null}

        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: UI.border,
            paddingTop: 14,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Users size={17} color={isFull ? UI.muted : UI.tealDarker} />
          <Copy size={13} bold muted={isFull}>
            {isFull
              ? es
                ? 'Completo · lista de espera abierta'
                : 'Full · waitlist open'
              : es
                ? `${seatsLeft} ${seatsLeft === 1 ? 'lugar libre' : 'lugares libres'}`
                : `${seatsLeft} ${seatsLeft === 1 ? 'spot left' : 'spots left'}`}
          </Copy>
        </View>
      </View>
    </PressableFeedback>
  );
}

function Meta({ label }: { label: string }) {
  return (
    <View
      style={{
        backgroundColor: '#F1F5F5',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
      }}
    >
      <Copy size={12} bold style={{ color: UI.inkSecondary }}>
        {label}
      </Copy>
    </View>
  );
}
