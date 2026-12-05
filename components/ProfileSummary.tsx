import { View } from 'react-native';
import { StyleSheet, Text } from 'react-native';
import { Separator } from 'heroui-native';
import { MapPin, ShieldCheck } from 'lucide-react-native';

import { CLUB, ClubBody, ClubButton, ClubKicker, ClubPanel } from '@/components/ClubChrome';
import { LanguageChips, NavigationRow, ProfileAvatar } from '@/components/Coastal';
import { BRAND_FONTS as F } from '@/lib/brand';
import type { Profile } from '@/lib/data/mvp';
import type { AppLanguage } from '@/lib/i18n';
import { levelLabel } from '@/lib/labels';

/**
 * The profile panel, drawn the way the reference draws a panel: one white card
 * holding the name, the two things a member chose to publish (what they speak
 * and what they are practising), and the one action that changes it.
 */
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
    <View style={{ gap: 15 }}>
      <ClubPanel style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ProfileAvatar name={profile.display_name} id={profile.id} size={74} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text allowFontScaling={false} style={styles.name}>
              {profile.display_name}
            </Text>
            {/* The area is how the community recognises you — "Bávaro" tells a
                host which table you can actually reach on a weeknight. */}
            {profile.home_area ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <MapPin size={13} strokeWidth={2} color={CLUB.muted} />
                <ClubBody muted size={13}>
                  {profile.home_area}
                </ClubBody>
              </View>
            ) : null}
          </View>
        </View>

        {profile.bio ? <ClubBody size={15}>{profile.bio}</ClubBody> : null}

        {/* Two numbers a member can trust: check-ins that happened, and people
            they have an open thread with. Anything else would be a guess. */}
        {activity ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Stat value={activity.meetups} label={es ? 'Encuentros' : 'Meetups'} />
            <Stat value={activity.people} label={es ? 'Personas' : 'People'} />
          </View>
        ) : null}

        {onEdit ? (
          <ClubButton
            label={es ? 'Editar perfil' : 'Edit profile'}
            onPress={onEdit}
            style={{ width: '100%' }}
          />
        ) : null}
      </ClubPanel>

      <ClubPanel>
        <ClubKicker>{es ? 'HABLA' : 'SPEAKS'}</ClubKicker>
        <LanguageChips values={profile.spoken_languages} language={language} />
      </ClubPanel>

      <ClubPanel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <ClubKicker>{es ? 'PRACTICA' : 'PRACTISING'}</ClubKicker>
          <View style={{ backgroundColor: CLUB.lime, borderRadius: 30, paddingHorizontal: 9, paddingVertical: 3 }}>
            <Text style={{ fontFamily: F.bold, fontSize: 11, color: CLUB.ink }}>
              {levelLabel(profile.learning_level, language)}
            </Text>
          </View>
        </View>
        <LanguageChips accent values={profile.learning_languages} language={language} />
      </ClubPanel>

      {email || onOpenSettings ? (
        <View style={{ gap: 9 }}>
          <Text allowFontScaling={false} style={styles.section}>
            {es ? 'Tu cuenta' : 'Your account'}
          </Text>
          <ClubPanel>
            {email ? (
              <View style={{ gap: 2 }}>
                <ClubBody bold size={13}>
                  {es ? 'Correo' : 'Email'}
                </ClubBody>
                <ClubBody muted size={13} lines={1}>
                  {email}
                </ClubBody>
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
          </ClubPanel>
        </View>
      ) : null}
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      {/* Not a Heading: two numbers should not enter the screen-reader outline
          as sections. */}
      <Text allowFontScaling={false} style={styles.statValue}>
        {value}
      </Text>
      <ClubBody muted size={12}>
        {label}
      </ClubBody>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    fontFamily: F.heavy,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: -0.9,
    color: CLUB.ink,
  },
  section: {
    fontFamily: F.heavy,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: -0.5,
    color: CLUB.ink,
  },
  stat: {
    flex: 1,
    backgroundColor: '#F1F4E3',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 2,
  },
  statValue: {
    fontFamily: F.heavy,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: -0.6,
    color: CLUB.ink,
  },
});
