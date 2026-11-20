import { Pressable, ScrollView, View } from 'react-native';
import { SlidersHorizontal } from 'lucide-react-native';

import { Copy, SCREEN_PADDING, UI } from '@/components/Coastal';
import type { EventFormat, EventLevel, ExploreFilters } from '@/lib/data/meetups';
import type { AppLanguage } from '@/lib/i18n';
import { AREAS, FORMATS, formatLabel, LEVELS, levelLabel } from '@/lib/labels';

export type DateWindow = 'week' | 'month' | 'all';

export type FilterState = {
  window: DateWindow;
  area?: string;
  format?: EventFormat;
  level?: EventLevel;
  language?: 'es' | 'en';
};

const DAY_MS = 86_400_000;

export function filtersFromState(state: FilterState, now = new Date()): ExploreFilters {
  const days = state.window === 'week' ? 7 : state.window === 'month' ? 30 : 180;
  // The lower bound is the current instant, not midnight. Starting at midnight
  // put a meetup that ended this morning back in front of a member as if they
  // could still attend it.
  return {
    from: now.toISOString(),
    to: new Date(now.getTime() + days * DAY_MS).toISOString(),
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
      {/*
        The row is a horizontal scroller, so it has to bleed past the screen
        gutter: clipped inside it, the last chip was cut mid-word with nothing
        to suggest it could be scrolled. Cancelling the gutter on both sides and
        re-applying it to the content keeps the first chip aligned with the rest
        of the screen while the row scrolls to the physical edge.
      */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -SCREEN_PADDING }}
        contentContainerStyle={{ gap: 8, paddingHorizontal: SCREEN_PADDING }}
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
