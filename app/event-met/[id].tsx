import { useState } from 'react';
import { View } from 'react-native';
import { FieldError } from 'heroui-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Eye, EyeOff, MessageCircle, Users } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';

import { AppScreen } from '@/components/AppScreen';
import { Action, Copy, Heading, LanguageChips, ProfileAvatar, UI } from '@/components/Coastal';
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
        fallbackLabel={es ? 'Mis eventos' : 'My events'}
      />

      {loading || error || !event ? (
        <StateView
          loading={loading}
          error={Boolean(error)}
          icon={Users}
          message={error?.message || (es ? 'Encuentro no disponible.' : 'Meetup unavailable.')}
          actionLabel={error ? (es ? 'Reintentar' : 'Retry') : es ? 'Mis eventos' : 'My events'}
          onAction={() =>
            error ? void refresh() : router.replace('/(tabs)/my-events')
          }
        />
      ) : (
        <>
          <View style={{ gap: 6 }}>
            <Heading size={30}>{es ? 'A quién conociste' : 'Who you met'}</Heading>
            <Copy muted size={14}>
              {es ? event.title_es : event.title_en}
            </Copy>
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
              <View
                style={{
                  backgroundColor: optedIn ? UI.tealLight : UI.surface,
                  borderRadius: 22,
                  padding: 20,
                  gap: 12,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {optedIn ? (
                    <Eye size={20} color={UI.tealDarker} />
                  ) : (
                    <EyeOff size={20} color={UI.muted} />
                  )}
                  <Copy bold style={optedIn ? { color: UI.tealDarker } : undefined}>
                    {optedIn
                      ? es
                        ? 'Eres visible para quienes asistieron'
                        : "You're visible to attendees"
                      : es
                        ? 'No eres visible para nadie'
                        : "You're not visible to anyone"}
                  </Copy>
                </View>
                <Copy size={14} muted={!optedIn} style={optedIn ? { color: UI.tealDarker } : undefined}>
                  {es
                    ? 'Si te muestras, los demás asistentes pueden enviarte una solicitud de conversación. Tú decides si la aceptas.'
                    : 'If you show yourself, other attendees can send you a chat request. You decide whether to accept.'}
                </Copy>
                <Action
                  compact
                  secondary={optedIn}
                  disabled={setOptIn.isPending}
                  icon={optedIn ? EyeOff : Eye}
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

              {actionError ? <FieldError>{actionError}</FieldError> : null}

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
                  <View style={{ gap: 14 }}>
                    {(peopleQuery.data ?? []).map((person) => (
                      <View
                        key={person.user_id}
                        style={{
                          backgroundColor: UI.surface,
                          borderRadius: 24,
                          padding: 20,
                          gap: 14,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                          <ProfileAvatar name={person.display_name} id={person.user_id} size={54} />
                          <View style={{ flex: 1, gap: 3 }}>
                            <Copy bold size={16}>
                              {person.display_name}
                            </Copy>
                            <Copy muted size={13} lines={2}>
                              {person.bio || (es ? 'Sin bio todavía' : 'No bio yet')}
                            </Copy>
                          </View>
                        </View>
                        <LanguageChips accent values={person.learning_languages} language={language} />
                        <Action
                          compact
                          secondary={sentTo === person.user_id}
                          disabled={requestChat.isPending || sentTo === person.user_id}
                          icon={MessageCircle}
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
