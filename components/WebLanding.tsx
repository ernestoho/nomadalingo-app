import { useState } from 'react';
import { router } from 'expo-router';
import { Image, Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CLUB,
  COVER_EXCHANGE,
  ClubBody,
  ClubBrand,
  ClubButton,
  ClubFrame,
  ClubKicker,
  ClubNote,
  ClubPanel,
  ClubPill,
  ClubRow,
  ClubSection,
  useWide,
} from '@/components/ClubChrome';
import { BRAND_FONTS, WEB_LANDING as W } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';

/** Public, static introduction. Prices and availability for tickets live on the event routes. */
export function WebLanding() {
  const { language, setLanguage } = useI18n();
  const es = language === 'es';
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const [legalError, setLegalError] = useState(false);

  async function openLegal(path: '/privacy.html' | '/terms.html') {
    setLegalError(false);
    try {
      await Linking.openURL(path);
    } catch {
      setLegalError(true);
    }
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: W.flex, backgroundColor: CLUB.paper }}
      contentContainerStyle={{
        padding: W.spacing.md,
        paddingTop: insets.top + W.spacing.md,
        paddingBottom: insets.bottom + W.spacing.lg,
      }}
    >
      <ClubFrame style={{ gap: wide ? W.spacing.xl : W.spacing.lg }}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: W.spacing.md,
          }}
        >
          <ClubBrand />
          <ClubRow>
            <ClubPill
              label={es ? 'Iniciar sesión' : 'Sign in'}
              onPress={() => router.push('/(auth)')}
            />
            <ClubPill
              label={es ? 'English' : 'Español'}
              onPress={() => setLanguage(es ? 'en' : 'es')}
            />
          </ClubRow>
        </View>

        <View
          style={{
            padding: W.spacing.md,
            gap: W.spacing.xs,
            backgroundColor: CLUB.lime,
            borderRadius: W.radius.notice,
          }}
        >
          <ClubBody bold>
            {es ? 'SANDBOX · ENTORNO DE PRUEBAS' : 'SANDBOX · TESTING ENVIRONMENT'}
          </ClubBody>
          <ClubBody size={W.type.small}>
            {es
              ? 'Vista previa sandbox. Checkout en preparación; sin dinero real.'
              : 'Sandbox preview. Checkout setup in progress; no real money.'}
          </ClubBody>
        </View>

        <View
          style={{
            flexDirection: wide ? 'row' : 'column',
            alignItems: wide ? 'center' : 'stretch',
            gap: wide ? W.spacing.xl : W.spacing.lg,
          }}
        >
          <View style={{ flex: W.flex, gap: W.spacing.md }}>
            <ClubKicker>
              {es ? 'CLUB SOCIAL DE IDIOMAS · PUNTA CANA' : 'LANGUAGE SOCIAL CLUB · PUNTA CANA'}
            </ClubKicker>
            <ClubBody
              style={{
                fontFamily: BRAND_FONTS.display,
                fontSize: wide ? W.type.headline.wide : W.type.headline.compact,
                lineHeight: wide ? W.type.headline.wideLine : W.type.headline.compactLine,
                letterSpacing: W.type.headline.tracking,
                color: CLUB.ink,
              }}
            >
              {es
                ? 'Más allá de la pantalla.\nAlrededor de una mesa.'
                : 'Beyond the screen.\nAround a table.'}
            </ClubBody>
            <ClubBody muted size={W.type.body}>
              {es
                ? 'Idiomas, encuentros y comunidad en Punta Cana. Descubre el Club Pass para actividades presenciales o explora las entradas de cada encuentro.'
                : 'Languages, meetups and community in Punta Cana. Discover Club Pass for in-person activities or explore tickets for individual events.'}
            </ClubBody>
            <ClubRow style={{ marginTop: W.spacing.sm }}>
              <ClubButton
                label={es ? 'Ver Club Pass →' : 'Explore Club Pass →'}
                onPress={() => router.push('/club-pass')}
              />
              <ClubButton
                quiet
                label={es ? 'Explorar encuentros' : 'Explore events'}
                onPress={() => router.push('/(tabs)/events')}
              />
            </ClubRow>
          </View>
          <View style={{ flex: wide ? W.flex : undefined, gap: W.spacing.sm }}>
            <Image
              source={COVER_EXCHANGE}
              resizeMode="cover"
              accessibilityLabel={
                es ? 'Personas conversando alrededor de una mesa' : 'People talking around a table'
              }
              style={{
                width: '100%',
                height: wide ? W.photo.wide : W.photo.compact,
                borderRadius: W.radius.photo,
                backgroundColor: CLUB.line,
              }}
            />
            <ClubBody muted size={W.type.caption}>
              {es
                ? 'Conversaciones reales. Conexiones en persona.'
                : 'Real conversations. In-person connections.'}
            </ClubBody>
          </View>
        </View>

        <View style={{ flexDirection: wide ? 'row' : 'column', gap: W.spacing.md }}>
          <ClubPanel tone="ink" style={{ flex: W.flex, padding: W.spacing.lg, gap: W.spacing.md }}>
            <ClubKicker tone="lime">CLUB PASS</ClubKicker>
            <ClubRow style={{ alignItems: 'baseline', gap: W.spacing.sm }}>
              <ClubBody
                light
                size={W.type.price.size}
                style={{ fontFamily: BRAND_FONTS.display, lineHeight: W.type.price.lineHeight }}
              >
                US$30
              </ClubBody>
              <ClubBody light size={W.type.body}>
                {es ? '/ mes' : '/ month'}
              </ClubBody>
            </ClubRow>
            <ClubBody light>
              {es
                ? 'Membresía para actividades presenciales del club. No es una suscripción a funciones digitales de la app.'
                : 'A membership for in-person club activities. Not a subscription to digital app features.'}
            </ClubBody>
            <ClubBody light size={W.type.small}>
              {es
                ? 'Consulta las condiciones y los beneficios presenciales en la página del Club Pass.'
                : 'See the Club Pass page for terms and in-person benefits.'}
            </ClubBody>
            <ClubButton
              style={{ alignSelf: 'flex-start', marginTop: 'auto' }}
              label={es ? 'Conocer el pase →' : 'View pass details →'}
              onPress={() => router.push('/club-pass')}
            />
          </ClubPanel>
          <ClubPanel style={{ flex: W.flex, padding: W.spacing.lg, gap: W.spacing.md }}>
            <ClubKicker>{es ? 'ENTRADAS POR ENCUENTRO' : 'INDIVIDUAL EVENT TICKETS'}</ClubKicker>
            <ClubSection>
              {es ? 'Encuentra tu próxima conversación.' : 'Find your next conversation.'}
            </ClubSection>
            <ClubBody muted>
              {es
                ? 'Explora los encuentros publicados y consulta sus detalles, disponibilidad y condiciones antes de reservar.'
                : 'Explore published events and check their details, availability and terms before booking.'}
            </ClubBody>
            <ClubBody muted size={W.type.small}>
              {es
                ? 'Los precios y las opciones de entrada se muestran en cada encuentro cuando están disponibles.'
                : 'Ticket prices and options appear on each event when available.'}
            </ClubBody>
            <ClubButton
              quiet
              style={{ alignSelf: 'flex-start', marginTop: 'auto' }}
              label={es ? 'Ver encuentros →' : 'Browse events →'}
              onPress={() => router.push('/(tabs)/events')}
            />
          </ClubPanel>
        </View>

        <View
          style={{
            borderTopWidth: W.hairline,
            borderTopColor: CLUB.line,
            paddingTop: W.spacing.lg,
            gap: W.spacing.md,
          }}
        >
          <ClubSection>
            {es ? 'Tu comunidad. Tu misma cuenta.' : 'Your community. Your existing account.'}
          </ClubSection>
          <ClubBody muted>
            {es
              ? 'Accede con tu correo y el código de un solo uso. Si ya tienes una cuenta de NómadaLingo, usa el mismo correo.'
              : 'Sign in with your email and a one-time code. Already have a NómadaLingo account? Use the same email.'}
          </ClubBody>
          <ClubButton
            quiet
            style={{ alignSelf: 'flex-start' }}
            label={es ? 'Continuar con mi correo →' : 'Continue with my email →'}
            onPress={() => router.push('/(auth)')}
          />
          <ClubRow style={{ justifyContent: 'space-between', paddingTop: W.spacing.sm }}>
            <ClubBody muted size={W.type.caption}>
              NómadaLingo · Punta Cana, RD
            </ClubBody>
            <ClubRow>
              <ClubPill
                label={es ? 'Privacidad' : 'Privacy'}
                onPress={() => void openLegal('/privacy.html')}
              />
              <ClubPill
                label={es ? 'Términos' : 'Terms'}
                onPress={() => void openLegal('/terms.html')}
              />
            </ClubRow>
          </ClubRow>
          {legalError ? (
            <ClubNote tone="error">
              {es
                ? 'No se pudo abrir la página legal. Vuelve a pulsar el enlace para reintentar.'
                : 'Could not open the legal page. Select the link again to retry.'}
            </ClubNote>
          ) : null}
        </View>
      </ClubFrame>
    </ScrollView>
  );
}
