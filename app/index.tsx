import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CLUB,
  COVER_EXCHANGE,
  ClubBrand,
  ClubButton,
  ClubKicker,
  ClubPill,
} from '@/components/ClubChrome';
import { BRAND_FONTS } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { WebLanding } from '@/components/WebLanding';

/**
 * The front door. Same paper, type scale and photo treatment as the club
 * itself, so the first screen is not a different product from the app behind
 * it. One decision here: continue to the account screen.
 */
export default function EntryScreen() {
  return Platform.OS === 'web' ? <WebLanding /> : <NativeWelcome />;
}

function NativeWelcome() {
  const { language, setLanguage } = useI18n();
  const es = language === 'es';
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  return (
    <View style={{ flex: 1, backgroundColor: CLUB.paper }}>
      {/* Expo StatusBar uses a string style enum, not a React Native style object. */}
      {/* eslint-disable-next-line react/style-prop-object */}
      <StatusBar style="dark" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          padding: 16,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 24,
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: 1140,
            alignSelf: 'center',
            flexDirection: wide ? 'row' : 'column',
            alignItems: wide ? 'center' : 'stretch',
            gap: wide ? 48 : 22,
          }}
        >
          <View style={{ flex: 1, gap: 16, maxWidth: wide ? 520 : undefined }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <ClubBrand size={24} />
              <ClubPill label={es ? 'EN' : 'ES'} onPress={() => setLanguage(es ? 'en' : 'es')} />
            </View>
            <ClubKicker>{es ? 'Club social de idiomas' : 'Language social club'}</ClubKicker>
            <Text
              allowFontScaling={false}
              style={{
                fontFamily: BRAND_FONTS.display,
                fontSize: wide ? 58 : 40,
                lineHeight: (wide ? 58 : 40) * 1.05,
                letterSpacing: wide ? -2 : -1.3,
                color: CLUB.ink,
              }}
            >
              {es ? 'Habla. Conecta.\nHaz comunidad.' : 'Speak. Connect.\nBuild community.'}
            </Text>
            <Text
              style={{
                fontFamily: BRAND_FONTS.body,
                fontSize: 16,
                lineHeight: 24,
                color: CLUB.muted,
              }}
            >
              {es
                ? 'Intercambios y encuentros en Punta Cana. Mesas reales, gente real.'
                : 'Language exchanges and meetups in Punta Cana. Real tables, real people.'}
            </Text>
            <View style={{ flexDirection: 'row', marginTop: 8 }}>
              <ClubButton
                label={es ? 'Cualquier idioma →' : 'Any language →'}
                onPress={() => router.replace('/(auth)')}
              />
            </View>
          </View>

          <Image
            source={COVER_EXCHANGE}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
            style={{
              width: wide ? 600 : '100%',
              height: wide ? 560 : 220,
              borderRadius: 17,
            }}
          />
        </View>
      </ScrollView>
    </View>
  );
}
