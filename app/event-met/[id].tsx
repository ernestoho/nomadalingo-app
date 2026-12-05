import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Eye, EyeOff, Users } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';

import { AppScreen } from '@/components/AppScreen';
import {
  CLUB,
  ClubBody,
  ClubButton,
  ClubKicker,
  ClubNote,
  ClubPanel,
  ClubTitle,
} from '@/components/ClubChrome';
import { LanguageChips, ProfileAvatar } from '@/components/Coastal';
import { RouteHeader } from '@/components/RouteHeader';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { useEvent, useEventSeatState, useMeetupActions, useMetAttendees } from '@/lib/data/meetups';
import { useMvpActions } from '@/lib/data/mvp';
import { useI18n } from '@/lib/i18n';
import { meetupErrorLabel } from '@/lib/labels';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

/**
 * After the meetup. Visibility is opt-in per event and only possible for someone
 * who actually checked in; the database enforces both. Contact stays in the
 * existing message-request flow, so the recipient still chooses to open.
 */
export default function EventMetScreen() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const eventQuery = useEvent(id);
  const seatQuery = useEventSeatState(id, user?.id);
  const { setOptIn } = useMeetupActions();
  const { requestChat } = useMvpActions();
  const [actionError, setActionError] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  const event = eventQuery.data;
  const seat = seatQuery.data;
  const optedIn = seat?.optIn === true;
  const attended = seat?.checkedIn === true;
  const peopleQuery = useMetAttendees(id, attended && optedIn);

  const refresh = () => Promise.all([eventQuery.refetch(), seatQuery.refetch()]);
  useRefreshOnFocus(refresh);

  const toggle = async (discoverable: boolean) => {
    setActionError('');
    try {
      await setOptIn.mutateAsync({ eventId: id, discoverable });
      void Haptics.selectionAsync();
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? meetupErrorLabel(caught.message, language)
          : es
            ? 'No se pudo cambiar tu visibilidad.'
            : 'Could not change your visibility.',
      );
    }
  };

  const sayHello = async (userId: string) => {
    setActionError('');
    try {
      await requestChat.mutateAsync(userId);
      setSentTo(userId);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? meetupErrorLabel(caught.message, language)
          : es
            ? 'No se pudo enviar la solicitud.'
            : 'Could not send the request.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const loading = eventQuery.isLoading || (Boolean(user) && seatQuery.isLoading);
  const error = eventQuery.error || seatQuery.error;

  return (
    <AppScreen topInset={false}>
      <RouteHeader
        title={es ? 'A quién conociste' : 'Who you met'}
        fallback="/(tabs)/my-events"
        fallbackLabel={es ? 'Mis reservas' : 'My bookings'}
      />

      {loading || error || !event ? (
        <StateView
          loading={loading}
          error={Boolean(error)}
          icon={Users}
          message={error?.message || (es ? 'Encuentro no disponible.' : 'Meetup unavailable.')}
          actionLabel={error ? (es ? 'Reintentar' : 'Retry') : es ? 'Mis reservas' : 'My bookings'}
          onAction={() => (error ? void refresh() : router.replace('/(tabs)/my-events'))}
        />
      ) : (
        <>
          <View style={{ gap: 6 }}>
            <ClubTitle>{es ? 'A quién conociste' : 'Who you met'}</ClubTitle>
            <ClubBody muted>{es ? event.title_es : event.title_en}</ClubBody>
          </View>

          {!attended ? (
            <StateView
              icon={Users}
              message={
                es
                  ? 'Solo quien asistió puede ver a los demás asistentes.'
                  : 'Only attendees can see the other attendees.'
              }
            />
          ) : (
            <>
              {/* Lime marks the state, not the panel: a full lime block would be
                  the loudest thing on a screen whose one real action is a
                  button. The tile carries the colour instead. */}
              <ClubPanel style={{ gap: 11 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: optedIn ? CLUB.lime : CLUB.paper,
                      borderWidth: optedIn ? 0 : 1,
                      borderColor: CLUB.line,
                    }}
                  >
                    {optedIn ? (
                      <Eye size={19} strokeWidth={2.2} color={CLUB.ink} />
                    ) : (
                      <EyeOff size={19} strokeWidth={2.2} color={CLUB.muted} />
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <ClubKicker>{optedIn ? 'VISIBLE' : es ? 'OCULTO' : 'HIDDEN'}</ClubKicker>
                    <ClubBody bold size={16}>
                      {optedIn
                        ? es
                          ? 'Eres visible para quienes asistieron'
                          : "You're visible to attendees"
                        : es
                          ? 'No eres visible para nadie'
                          : "You're not visible to anyone"}
                    </ClubBody>
                  </View>
                </View>
                <ClubBody muted={!optedIn} size={14}>
                  {es
                    ? 'Si te muestras, los demás asistentes pueden enviarte una solicitud de conversación. Tú decides si la aceptas.'
                    : 'If you show yourself, other attendees can send you a chat request. You decide whether to accept.'}
                </ClubBody>
                <View style={{ alignSelf: 'flex-start' }}>
                  <ClubButton
                    quiet={optedIn}
                    disabled={setOptIn.isPending}
                    label={
                      setOptIn.isPending
                        ? es
                          ? 'Guardando…'
                          : 'Saving…'
                        : optedIn
                          ? es
                            ? 'Dejar de ser visible'
                            : 'Stop being visible'
                          : es
                            ? 'Mostrarme a los asistentes'
                            : 'Show me to attendees'
                    }
                    onPress={() => void toggle(!optedIn)}
                  />
                </View>
              </ClubPanel>

              {actionError ? <ClubNote tone="error">{actionError}</ClubNote> : null}

              {optedIn ? (
                peopleQuery.isLoading || peopleQuery.error ? (
                  <StateView
                    loading={peopleQuery.isLoading}
                    error={Boolean(peopleQuery.error)}
                    icon={Users}
                    message={
                      peopleQuery.error?.message ||
                      (es ? 'Buscando asistentes…' : 'Looking for attendees…')
                    }
                    actionLabel={es ? 'Reintentar' : 'Retry'}
                    onAction={() => void peopleQuery.refetch()}
                  />
                ) : (peopleQuery.data ?? []).length === 0 ? (
                  <StateView
                    icon={Users}
                    message={
                      es
                        ? 'Nadie más se ha mostrado todavía. Vuelve a revisar más tarde.'
                        : 'Nobody else has shown themselves yet. Check back later.'
                    }
                    actionLabel={es ? 'Actualizar' : 'Refresh'}
                    onAction={() => void peopleQuery.refetch()}
                  />
                ) : (
                  <View style={{ gap: 12 }}>
                    {(peopleQuery.data ?? []).map((person) => (
                      <ClubPanel key={person.user_id}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
                          <ProfileAvatar name={person.display_name} id={person.user_id} size={50} />
                          <View style={{ flex: 1, gap: 2 }}>
                            <ClubBody bold size={16} lines={1}>
                              {person.display_name}
                            </ClubBody>
                            <ClubBody muted size={13} lines={2}>
                              {person.bio || (es ? 'Sin bio todavía' : 'No bio yet')}
                            </ClubBody>
                          </View>
                        </View>
                        <View style={{ gap: 6 }}>
                          <ClubKicker>{es ? 'PRACTICA' : 'PRACTISING'}</ClubKicker>
                          <LanguageChips
                            accent
                            values={person.learning_languages}
                            language={language}
                          />
                        </View>
                        <View style={{ alignSelf: 'flex-start' }}>
                          <ClubButton
                            quiet
                            disabled={requestChat.isPending || sentTo === person.user_id}
                            label={
                              sentTo === person.user_id
                                ? es
                                  ? 'Solicitud enviada'
                                  : 'Request sent'
                                : requestChat.isPending && requestChat.variables === person.user_id
                                  ? es
                                    ? 'Enviando…'
                                    : 'Sending…'
                                  : es
                                    ? 'Enviar solicitud'
                                    : 'Say hello'
                            }
                            onPress={() => void sayHello(person.user_id)}
                          />
                        </View>
                      </ClubPanel>
                    ))}
                  </View>
                )
              ) : null}
            </>
          )}
        </>
      )}
    </AppScreen>
  );
}
