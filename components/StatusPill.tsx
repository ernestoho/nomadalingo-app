import { View } from 'react-native';
import { AlarmClock, Check, Clock3, Hourglass, X } from 'lucide-react-native';

import { Copy, UI } from '@/components/Coastal';
import type { AppLanguage } from '@/lib/i18n';

export type SeatPillState =
  | 'confirmed'
  | 'waitlisted'
  | 'held'
  | 'checked_in'
  | 'cancelled'
  | 'past';

const TONE: Record<
  SeatPillState,
  { bg: string; fg: string; Icon: typeof Check; es: string; en: string }
> = {
  confirmed: {
    bg: UI.tealLight,
    fg: UI.tealDarker,
    Icon: Check,
    es: 'Reservado',
    en: 'Going',
  },
  waitlisted: {
    bg: '#EDEFE2',
    fg: UI.tealDarker,
    Icon: Hourglass,
    es: 'En lista de espera',
    en: 'Waitlisted',
  },
  held: {
    bg: UI.holdLight,
    fg: UI.holdInk,
    Icon: AlarmClock,
    es: 'Confirma tu lugar',
    en: 'Confirm your spot',
  },
  checked_in: {
    bg: '#E9F1C8',
    fg: UI.tealDarker,
    Icon: Clock3,
    es: 'Asististe',
    en: 'Checked in',
  },
  cancelled: {
    bg: UI.dangerSoft,
    fg: UI.danger,
    Icon: X,
    es: 'Cancelado',
    en: 'Cancelled',
  },
  past: {
    bg: '#EDEFE2',
    fg: UI.muted,
    Icon: Clock3,
    es: 'Ya pasó',
    en: 'Past',
  },
};

export function StatusPill({
  state,
  language,
  detail,
}: {
  state: SeatPillState;
  language: AppLanguage;
  detail?: string;
}) {
  const tone = TONE[state];
  const Icon = tone.Icon;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        alignSelf: 'flex-start',
        backgroundColor: tone.bg,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
      }}
      accessibilityRole="text"
    >
      <Icon size={13} strokeWidth={2.4} color={tone.fg} />
      <Copy bold size={12} style={{ color: tone.fg }}>
        {language === 'es' ? tone.es : tone.en}
        {detail ? ` · ${detail}` : ''}
      </Copy>
    </View>
  );
}
