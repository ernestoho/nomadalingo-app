import { Pressable, ScrollView, View } from 'react-native';
import { SlidersHorizontal } from 'lucide-react-native';

import { Copy, UI } from '@/components/Coastal';
import type { EventFormat, EventLevel, ExploreFilters } from '@/lib/data/meetups';
import type { AppLanguage } from '@/lib/i18n';
import { AREAS, FORMATS, formatLabel, LEVELS, levelLabel } from '@/lib/labels';
import { EVENT_TIME_ZONE } from '@/lib/time';

export type DateWindow = 'week' | 'month' | 'all';

export type FilterState = {
  window: DateWindow;
  area?: string;
  format?: EventFormat;
  level?: EventLevel;
  language?: 'es' | 'en';
};

// Punta Cana is UTC-4 all year (no daylight saving), so a fixed offset is exact.
const EVENT_UTC_OFFSET = '-04:00';
const DAY_MS = 86_400_000;

/** The calendar date in Punta Cana, not on the member's device. */
function puntaCanaDay(now: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EVENT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function filtersFromState(state: FilterState, now = new Date()): ExploreFilters {
  const days = state.window === 'week' ? 7 : state.window === 'month' ? 30 : 180;
  const from = new Date(`${puntaCanaDay(now)}T00:00:00${EVENT_UTC_OFFSET}`);
  const to = new Date(from.getTime() + days * DAY_MS);
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    area: state.area,
    format: state.format,
    level: state.level,
    language: state.language,
  };
}

export function EventFilters({
  value,
  onChange,
  language,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  language: AppLanguage;
}) {
  const es = language === 'es';
  const patch = (next: Partial<FilterState>) => onChange({ ...value, ...next });

  return (
    <View style={{ gap: 10 }}>
      <Row
        label={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <SlidersHorizontal size={14} color={UI.muted} />
            <Copy muted size={12} bold>
              {es ? 'Cuándo' : 'When'}
            </Copy>
          </View>
        }
      >
        <Chip
          label={es ? 'Esta semana' : 'This week'}
          selected={value.window === 'week'}
          onPress={() => patch({ window: 'week' })}
        />
        <Chip
          label={es ? '30 días' : '30 days'}
          selected={value.window === 'month'}
          onPress={() => patch({ window: 'month' })}
        />
        <Chip
          label={es ? 'Todo' : 'All'}
          selected={value.window === 'all'}
          onPress={() => patch({ window: 'all' })}
        />
      </Row>

      <Row label={<Copy muted size={12} bold>{es ? 'Zona' : 'Area'}</Copy>}>
        <Chip
          label={es ? 'Todas' : 'All'}
          selected={!value.area}
          onPress={() => patch({ area: undefined })}
        />
        {AREAS.map((area) => (
          <Chip
            key={area}
            label={area}
            selected={value.area === area}
            onPress={() => patch({ area: value.area === area ? undefined : area })}
          />
        ))}
      </Row>

      <Row label={<Copy muted size={12} bold>{es ? 'Formato' : 'Format'}</Copy>}>
        <Chip
          label={es ? 'Todos' : 'All'}
          selected={!value.format}
          onPress={() => patch({ format: undefined })}
        />
        {FORMATS.map((format) => (
          <Chip
            key={format}
            label={formatLabel(format, language)}
            selected={value.format === format}
            onPress={() => patch({ format: value.format === format ? undefined : format })}
          />
        ))}
      </Row>

      <Row label={<Copy muted size={12} bold>{es ? 'Practicas' : 'Practice'}</Copy>}>
        <Chip
          label={es ? 'Cualquiera' : 'Any'}
          selected={!value.language}
          onPress={() => patch({ language: undefined })}
        />
        <Chip
          label={es ? 'Español' : 'Spanish'}
          selected={value.language === 'es'}
          onPress={() => patch({ language: value.language === 'es' ? undefined : 'es' })}
        />
        <Chip
          label={es ? 'Inglés' : 'English'}
          selected={value.language === 'en'}
          onPress={() => patch({ language: value.language === 'en' ? undefined : 'en' })}
        />
      </Row>

      <Row label={<Copy muted size={12} bold>{es ? 'Nivel' : 'Level'}</Copy>}>
        <Chip
          label={es ? 'Todos' : 'All'}
          selected={!value.level}
          onPress={() => patch({ level: undefined })}
        />
        {LEVELS.map((level) => (
          <Chip
            key={level}
            label={levelLabel(level, language)}
            selected={value.level === level}
            onPress={() => patch({ level: value.level === level ? undefined : level })}
          />
        ))}
      </Row>
    </View>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      {label}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingRight: 8 }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: 34,
        justifyContent: 'center',
        paddingHorizontal: 14,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? UI.tealDarker : UI.border,
        backgroundColor: selected ? UI.tealDarker : UI.surface,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Copy bold size={12.5} style={{ color: selected ? UI.onDark : UI.inkSecondary }}>
        {label}
      </Copy>
    </Pressable>
  );
}
