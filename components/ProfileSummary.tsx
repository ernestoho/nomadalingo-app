import { View } from 'react-native';
import { Separator } from 'heroui-native';
import { MapPin, ShieldCheck } from 'lucide-react-native';
import {
  Action,
  Copy,
  Heading,
  LanguageChips,
  NavigationRow,
  Panel,
  Pill,
  ProfileAvatar,
  UI,
} from '@/components/Coastal';
import type { Profile } from '@/lib/data/mvp';
import type { AppLanguage } from '@/lib/i18n';
import { levelLabel } from '@/lib/labels';

export function ProfileSummary({
  profile,
  language,
  activity,
  email,
  onEdit,
  onOpenSettings,
}: {
  profile: Profile;
  language: AppLanguage;
  activity?: { meetups: number; people: number };
  email?: string;
  onEdit?: () => void;
  onOpenSettings?: () => void;
}) {
  const es = language === 'es';
  return (
    <View style={{ gap: 30 }}>
      <View style={{ backgroundColor: UI.ink, borderRadius: 30, padding: 26, gap: 16 }}>
        <ProfileAvatar name={profile.display_name} id={profile.id} size={90} />
        <View style={{ gap: 6 }}>
          <Heading light size={34}>
            {profile.display_name}
          </Heading>
          {/* The area is how the community recognises you — "Bávaro" tells a
              host which table you can actually reach on a weeknight. */}
          {profile.home_area ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <MapPin size={14} strokeWidth={2} color={UI.onDarkMuted} />
              <Copy light muted size={13}>
                {profile.home_area}
              </Copy>
            </View>
          ) : null}
        </View>
        {profile.bio ? (
          <Copy light muted size={16}>
            {profile.bio}
          </Copy>
        ) : null}
        {/* Two numbers a member can trust: check-ins that happened, and people
            they have an open thread with. Anything else would be a guess. */}
        {activity ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Stat value={activity.meetups} label={es ? 'Encuentros' : 'Meetups'} />
            <Stat value={activity.people} label={es ? 'Personas' : 'People'} />
          </View>
        ) : null}
        {onEdit ? (
          <Action secondary label={es ? 'Editar perfil' : 'Edit profile'} onPress={onEdit} />
        ) : null}
      </View>

      <View style={{ gap: 12 }}>
        <Heading size={22}>{es ? 'Habla' : 'Speaks'}</Heading>
        <LanguageChips values={profile.spoken_languages} language={language} />
      </View>

      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Heading size={22}>{es ? 'Practica' : 'Practices'}</Heading>
          <Pill label={levelLabel(profile.learning_level, language)} />
        </View>
        <LanguageChips accent values={profile.learning_languages} language={language} />
      </View>

      {email || onOpenSettings ? (
        <View style={{ gap: 12 }}>
          <Heading size={22}>{es ? 'Tu cuenta' : 'Your account'}</Heading>
          <Panel>
            <View>
              {email ? (
                <View style={{ paddingVertical: 12, gap: 3 }}>
                  <Copy bold>{es ? 'Correo' : 'Email'}</Copy>
                  <Copy muted size={13} lines={1}>
                    {email}
                  </Copy>
                </View>
              ) : null}
              {email && onOpenSettings ? <Separator /> : null}
              {onOpenSettings ? (
                <NavigationRow
                  icon={ShieldCheck}
                  title={es ? 'Cuenta y privacidad' : 'Account and privacy'}
                  onPress={onOpenSettings}
                />
              ) : null}
            </View>
          </Panel>
        </View>
      ) : null}
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderRadius: 18,
        paddingVertical: 14,
        paddingHorizontal: 16,
        gap: 2,
      }}
    >
      {/* Not a Heading: two numbers should not enter the screen-reader outline
          as sections. */}
      <Copy bold light size={24}>
        {value}
      </Copy>
      <Copy light muted size={12}>
        {label}
      </Copy>
    </View>
  );
}
