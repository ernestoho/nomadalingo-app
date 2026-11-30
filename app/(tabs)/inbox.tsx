import { useCallback, useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';
import { FieldError, PressableFeedback } from 'heroui-native';
import { ChevronRight, MessageCircle, UserPlus } from 'lucide-react-native';
import { router } from 'expo-router';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Action,
  Copy,
  Heading,
  Pill,
  ProfileAvatar,
  ScreenHeading,
  UI,
  layout,
} from '@/components/Coastal';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import {
  useChatRequests,
  useConversations,
  useLastMessages,
  useMvpActions,
  usePeople,
  type ChatRequest,
  type Conversation,
  type LastMessage,
} from '@/lib/data/mvp';
import { useI18n } from '@/lib/i18n';
import { useConversationReadState } from '@/lib/read-state';
import { messageTimeLabel } from '@/lib/time';
import { useRefreshOnFocus } from '@/lib/useRefreshOnFocus';

type Row = { kind: 'request'; value: ChatRequest } | { kind: 'conversation'; value: Conversation };
export default function InboxScreen() {
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const insets = useSafeAreaInsets();
  const requestQuery = useChatRequests(user?.id);
  const conversationQuery = useConversations(user?.id);
  const peopleQuery = usePeople(user?.id);
  // The list is useless without the last line of each thread — a name and a
  // date is a contact list, not a conversation list. Preview comes from the
  // newest message; "new" comes from when this device last opened the thread
  // (see lib/read-state.ts — there is no read column to ask).
  const conversationIds = useMemo(
    () => (conversationQuery.data ?? []).map((conversation) => conversation.id),
    [conversationQuery.data],
  );
  const lastMessages = useLastMessages(conversationIds);
  const readAt = useConversationReadState();
  const { acceptRequest, declineRequest } = useMvpActions();
  const [actionError, setActionError] = useState('');
  const { refetch: refetchRequests } = requestQuery;
  const { refetch: refetchConversations } = conversationQuery;
  const { refetch: refetchPeople } = peopleQuery;
  const { refetch: refetchLastMessages } = lastMessages;
  const refresh = useCallback(
    () =>
      Promise.all([
        refetchRequests(),
        refetchConversations(),
        refetchPeople(),
        refetchLastMessages(),
      ]),
    [refetchRequests, refetchConversations, refetchPeople, refetchLastMessages],
  );
  useRefreshOnFocus(refresh);
  const incoming = (requestQuery.data || []).filter(
    (request) => request.recipient_id === user?.id && request.status === 'pending',
  );
  const error = requestQuery.error || conversationQuery.error;
  const loading = requestQuery.isLoading || conversationQuery.isLoading;
  const pending = acceptRequest.isPending || declineRequest.isPending;
  const act = async (id: string, accept: boolean) => {
    setActionError('');
    try {
      if (accept) await acceptRequest.mutateAsync(id);
      else await declineRequest.mutateAsync(id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : es
            ? 'No se pudo actualizar la solicitud.'
            : 'Could not update the request.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };
  const previewOf = (last?: LastMessage) => {
    if (!last) return es ? 'Empieza con un hola' : 'Start with a hello';
    if (last.deleted_at) return es ? 'Mensaje eliminado' : 'Message removed';
    const body = last.body.replace(/\s+/g, ' ').trim();
    return last.sender_id === user?.id ? `${es ? 'Tú' : 'You'}: ${body}` : body;
  };
  const isNew = (last?: LastMessage) => {
    if (!last || last.sender_id === user?.id) return false;
    const seen = readAt[last.conversation_id];
    return !seen || new Date(last.created_at).getTime() > new Date(seen).getTime();
  };
  const sections: { title: string; kind: 'request' | 'conversation'; data: Row[] }[] =
    loading || error
      ? []
      : [
          {
            title: es ? 'Solicitudes' : 'Requests',
            kind: 'request',
            data: incoming.map((value) => ({ kind: 'request', value })),
          },
          {
            title: es ? 'Conversaciones' : 'Conversations',
            kind: 'conversation',
            data: (conversationQuery.data || []).map((value) => ({ kind: 'conversation', value })),
          },
        ];
  return (
    <SectionList<Row>
      style={layout.screen}
      contentContainerStyle={[
        layout.content,
        // `layout.content` carries `gap: 24`, which a SectionList applies
        // between every child — header block, section header, each row, footer.
        // That stacking is what made this screen read as empty: ~54 points
        // between a card and the next heading. Spacing is set explicitly here.
        { gap: 0, paddingTop: insets.top + 22, paddingBottom: insets.bottom + 32 },
      ]}
      sections={sections}
      keyExtractor={(item) => item.value.id}
      stickySectionHeadersEnabled={false}
      refreshing={
        requestQuery.isRefetching || conversationQuery.isRefetching || peopleQuery.isRefetching
      }
      onRefresh={() => void refresh()}
      ListHeaderComponent={
        <View style={{ gap: 20, paddingBottom: 16 }}>
          <ScreenHeading title={es ? 'Buenas\nconversaciones.' : 'Good\nconversations.'} />
          {actionError ? <FieldError>{actionError}</FieldError> : null}
          {loading || error ? (
            <StateView
              loading={loading}
              error={Boolean(error)}
              message={
                error?.message || (es ? 'Cargando conversaciones…' : 'Loading conversations…')
              }
              actionLabel={es ? 'Reintentar' : 'Retry'}
              onAction={() => void refresh()}
            />
          ) : peopleQuery.error ? (
            <StateView
              error
              message={`${es ? 'No se pudieron cargar los perfiles.' : 'Could not load the profiles.'} ${peopleQuery.error.message}`}
              actionLabel={es ? 'Reintentar' : 'Retry'}
              onAction={() => void refetchPeople()}
            />
          ) : null}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingTop: 12,
            paddingBottom: 10,
          }}
        >
          <Heading size={22}>{section.title}</Heading>
          {section.kind === 'request' && section.data.length ? (
            <Pill label={String(section.data.length)} />
          ) : null}
        </View>
      )}
      renderSectionFooter={({ section }) =>
        section.data.length ? (
          <View style={{ height: 16 }} />
        ) : (
          <StateView
            icon={section.kind === 'request' ? UserPlus : MessageCircle}
            message={
              section.kind === 'request'
                ? es
                  ? 'Aquí recibirás las invitaciones para conversar.'
                  : 'Chat invitations will appear here.'
                : es
                  ? 'Encuentra a alguien y empieza una conversación.'
                  : 'Find someone and start a conversation.'
            }
            actionLabel={es ? 'Conocer personas' : 'Meet people'}
            onAction={() => router.push('/people')}
          />
        )
      }
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      renderItem={({ item }) => {
        const otherId =
          item.kind === 'request'
            ? item.value.sender_id
            : item.value.participant_low_id === user?.id
              ? item.value.participant_high_id
              : item.value.participant_low_id;
        const person = peopleQuery.data?.find((profile) => profile.id === otherId);
        const name = person?.display_name || (es ? 'Conversación' : 'Conversation');
        if (item.kind === 'request')
          return (
            <Animated.View
              entering={FadeIn.duration(160)}
              exiting={FadeOut.duration(100)}
              style={{ backgroundColor: UI.surface, padding: 16, borderRadius: 24, gap: 14 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <ProfileAvatar name={name} id={otherId} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Copy bold size={16}>
                    {name}
                  </Copy>
                  <Copy muted size={13}>
                    {es ? 'Quiere practicar contigo' : 'Wants to practice with you'}
                  </Copy>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Action
                    compact
                    disabled={pending}
                    label={
                      acceptRequest.isPending && acceptRequest.variables === item.value.id
                        ? es
                          ? 'Aceptando…'
                          : 'Accepting…'
                        : es
                          ? 'Aceptar'
                          : 'Accept'
                    }
                    onPress={() => void act(item.value.id, true)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Action
                    compact
                    secondary
                    disabled={pending}
                    label={
                      declineRequest.isPending && declineRequest.variables === item.value.id
                        ? es
                          ? 'Rechazando…'
                          : 'Declining…'
                        : es
                          ? 'Rechazar'
                          : 'Decline'
                    }
                    onPress={() => void act(item.value.id, false)}
                  />
                </View>
              </View>
            </Animated.View>
          );
        const conversation = item.value;
        const last = lastMessages.data?.[conversation.id];
        // If the preview query failed, saying "start with a hello" to a thread
        // that visibly has messages would be a lie — fall back to the date.
        const unread = !lastMessages.error && isNew(last);
        const preview = lastMessages.error
          ? ''
          : lastMessages.isLoading && !last
            ? '…'
            : previewOf(last);
        const time = last
          ? messageTimeLabel(last.created_at, language)
          : conversation.last_message_at
            ? messageTimeLabel(conversation.last_message_at, language)
            : '';
        return (
          <PressableFeedback
            onPress={() => router.push({ pathname: '/chat/[id]', params: { id: conversation.id } })}
            accessibilityRole="button"
            accessibilityLabel={
              unread ? `${name}, ${es ? 'mensaje nuevo' : 'new message'}` : name
            }
            accessibilityHint={preview}
            style={{ borderRadius: 24 }}
          >
            <View
              style={{
                flexDirection: 'row',
                gap: 12,
                alignItems: 'center',
                backgroundColor: UI.surface,
                padding: 16,
                borderRadius: 24,
              }}
            >
              <ProfileAvatar name={name} id={otherId} size={52} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {unread ? (
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: UI.tealDarker,
                      }}
                    />
                  ) : null}
                  <Copy bold size={16} lines={1} style={{ flex: 1 }}>
                    {name}
                  </Copy>
                  {time ? (
                    <Copy muted size={12}>
                      {time}
                    </Copy>
                  ) : null}
                </View>
                <Copy size={13} muted={!unread} lines={1}>
                  {preview}
                </Copy>
              </View>
              <ChevronRight size={18} color={UI.muted} strokeWidth={2} />
            </View>
          </PressableFeedback>
        );
      }}
    />
  );
}
