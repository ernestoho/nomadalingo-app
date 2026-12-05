import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FieldError, Input, Label, TextField } from 'heroui-native';
import { StatusBar } from 'expo-status-bar';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CLUB,
  COVER_NETWORK,
  ClubBrand,
  ClubButton,
  ClubPill,
} from '@/components/ClubChrome';
import { BRAND_FONTS } from '@/lib/brand';
import { requestEmailCode } from '@/lib/auth-actions';
import { nextHref, safeNext } from '@/lib/navigation';
import { signInWithApple } from '@/lib/social-auth';
import { useI18n } from '@/lib/i18n';

type EntryMode = 'signup' | 'signin' | null;
export default function SignInScreen() {
  const { language, setLanguage } = useI18n();
  const es = language === 'es';
  // Where the member was headed before signing in: a payment return page, a
  // venue perk, the Club Pass. Dropping it would lose a checkout reference.
  const { next } = useLocalSearchParams<{ next?: string }>();
  const returnTo = safeNext(next);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [mode, setMode] = useState<EntryMode>(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [socialProvider, setSocialProvider] = useState<'apple' | null>(null);
  const showError = (message: string) => {
    setError(message);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };
  const submit = async () => {
    if (isSubmitting) return;
    setError('');
    setIsSubmitting(true);
    try {
      const result = await requestEmailCode(email);
      if (result.error) {
        // Same translation verify.tsx uses. "Failed to fetch" is what the
        // browser says when the request never reached Supabase; a member
        // cannot act on that, but they can act on "no connection, retry".
        const message = result.error.message ?? '';
        const offline =
          /network request failed|failed to fetch|fetch failed|timed out|socket/i.test(message);
        const limited = /too many|rate limit|429/i.test(message);
        showError(
          offline
            ? es
              ? 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.'
              : 'No connection to the server. Check your internet and try again.'
            : limited
              ? es
                ? 'Se pidieron muchos códigos seguidos. Espera un minuto y pide otro.'
                : 'Too many codes were requested. Wait a minute and ask for another.'
              : message,
        );
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.push({
        pathname: '/(auth)/verify',
        params: returnTo ? { email: email.trim(), next: returnTo } : { email: email.trim() },
      });
    } catch (caught) {
      showError(
        caught instanceof Error
          ? caught.message
          : es
            ? 'No se pudo enviar el código.'
            : 'Could not send your code.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };
  const submitApple = async () => {
    setError('');
    setSocialProvider('apple');
    try {
      const completed = await signInWithApple();
      if (completed) router.replace(nextHref(returnTo, '/'));
    } catch (caught) {
      showError(
        caught instanceof Error
          ? caught.message
          : es
            ? 'No se pudo iniciar sesión.'
            : 'Could not sign in.',
      );
    } finally {
      setSocialProvider(null);
    }
  };
  const choose = (value: EntryMode) => {
    setMode(value);
    setError('');
    void Haptics.selectionAsync();
  };
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: CLUB.paper }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Expo StatusBar uses a string style enum, not a React Native style object. */}
      {/* eslint-disable-next-line react/style-prop-object */}
      <StatusBar style="dark" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        bounces={false}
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
          <View style={{ flex: 1, gap: 18, maxWidth: wide ? 520 : undefined }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <ClubBrand size={24} />
              <ClubPill
                label={es ? 'EN' : 'ES'}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setLanguage(es ? 'en' : 'es');
                }}
              />
            </View>

            <Text
              allowFontScaling={false}
              style={{
                fontFamily: BRAND_FONTS.display,
                fontSize: wide ? 54 : 38,
                lineHeight: (wide ? 54 : 38) * 1.06,
                letterSpacing: wide ? -1.8 : -1.2,
                color: CLUB.ink,
              }}
            >
              {es ? 'Entra o crea\ntu cuenta.' : 'Sign in or\ncreate an account.'}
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
                ? 'Intercambios y encuentros de idiomas en Punta Cana. Gente real, mesas reales.'
                : 'Language exchanges and meetups in Punta Cana. Real people, real tables.'}
            </Text>

            <View style={{ gap: 10, marginTop: 6 }}>
              {mode ? (
                <>
                  <TextField isInvalid={Boolean(error)}>
                    <Label>{es ? 'Correo electrónico' : 'Email address'}</Label>
                    <Input
                      autoCapitalize="none"
                      autoComplete="email"
                      keyboardType="email-address"
                      placeholder={es ? 'tu@correo.com' : 'you@email.com'}
                      value={email}
                      onChangeText={setEmail}
                      onSubmitEditing={() => void submit()}
                      style={{
                        minHeight: 48,
                        borderRadius: 11,
                        borderWidth: 1,
                        borderColor: CLUB.line,
                        backgroundColor: CLUB.white,
                        paddingHorizontal: 13,
                        fontFamily: BRAND_FONTS.body,
                        fontSize: 15,
                      }}
                    />
                    {error ? <FieldError>{error}</FieldError> : null}
                  </TextField>
                  <ClubButton
                    label={
                      isSubmitting
                        ? es
                          ? 'Enviando…'
                          : 'Sending…'
                        : es
                          ? 'Recibir código'
                          : 'Send code'
                    }
                    disabled={isSubmitting || !email.trim()}
                    onPress={() => void submit()}
                    style={{ alignSelf: 'stretch' }}
                  />
                  <ClubButton
                    quiet
                    label={es ? 'Volver' : 'Back'}
                    disabled={isSubmitting}
                    onPress={() => choose(null)}
                    style={{ alignSelf: 'stretch' }}
                  />
                </>
              ) : (
                <>
                  <ClubButton
                    label={es ? 'Crear cuenta' : 'Create account'}
                    onPress={() => choose('signup')}
                    style={{ alignSelf: 'stretch' }}
                  />
                  <ClubButton
                    quiet
                    label={es ? 'Ya tengo cuenta' : 'I have an account'}
                    disabled={Boolean(socialProvider)}
                    onPress={() => choose('signin')}
                    style={{ alignSelf: 'stretch' }}
                  />
                  {Platform.OS === 'ios' ? (
                    <View
                      pointerEvents={socialProvider ? 'none' : 'auto'}
                      style={{ opacity: socialProvider ? 0.6 : 1 }}
                    >
                      {/* Apple's guidelines require their own button: the Apple
                          logo plus the approved wording. A styled app button
                          without the logo is a common App Review rejection. */}
                      <AppleAuthentication.AppleAuthenticationButton
                        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                        buttonStyle={
                          AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE
                        }
                        cornerRadius={11}
                        style={{ width: '100%', height: 48 }}
                        onPress={() => void submitApple()}
                      />
                    </View>
                  ) : null}
                  {error ? <FieldError>{error}</FieldError> : null}
                </>
              )}
            </View>
          </View>

          <Image
            source={COVER_NETWORK}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
            style={{
              width: wide ? 520 : '100%',
              height: wide ? 560 : 220,
              borderRadius: 17,
            }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
