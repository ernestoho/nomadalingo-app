import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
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
import { ConfirmAction } from '@/components/ConfirmAction';
import { RouteHeader } from '@/components/RouteHeader';
import { goBackOrReplace } from '@/lib/navigation';
import { deleteAccount } from '@/lib/auth-actions';
import { useI18n } from '@/lib/i18n';

export default function DeleteAccountScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const remove = async () => {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await deleteAccount();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace('/(auth)');
    } catch (caught) {
      setOpen(false);
      setError(
        caught instanceof Error
          ? caught.message
          : es
            ? 'No se pudo eliminar la cuenta.'
            : 'Could not delete your account.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setPending(false);
    }
  };
  return (
    <AppScreen topInset={false}>
      <RouteHeader
        title={es ? 'Eliminar cuenta' : 'Delete account'}
        fallback="/settings"
        fallbackLabel={es ? 'Ajustes' : 'Settings'}
      />
      <ClubTitle>{es ? 'Eliminar\ntu cuenta' : 'Delete\nyour account'}</ClubTitle>

      <ClubPanel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 13,
              backgroundColor: CLUB.dangerSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Trash2 size={21} strokeWidth={2.1} color={CLUB.danger} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <ClubKicker>PERMANENTE</ClubKicker>
            <ClubBody bold size={16}>
              {es ? 'No se puede deshacer' : 'It cannot be undone'}
            </ClubBody>
          </View>
        </View>
        <ClubBody muted size={14}>
          {es
            ? 'Esta acción elimina permanentemente tu perfil, reservas, conversaciones y mensajes. Si tienes un Club Pass activo, primero cancelamos su renovación; si no podemos confirmarlo, la cuenta no se elimina.'
            : 'This permanently deletes your profile, RSVPs, conversations, and messages. If you have an active Club Pass, its renewal is cancelled first; if that cannot be confirmed, your account is not deleted.'}
        </ClubBody>
      </ClubPanel>

      {error ? <ClubNote tone="error">{error}</ClubNote> : null}

      <View style={{ gap: 9, alignItems: 'flex-start' }}>
        <ClubButton
          label={es ? 'Conservar mi cuenta' : 'Keep my account'}
          disabled={pending}
          onPress={() => goBackOrReplace('/settings')}
        />
        <ClubButton
          quiet
          danger
          label={
            pending
              ? es
                ? 'Eliminando…'
                : 'Deleting…'
              : es
                ? 'Eliminar permanentemente'
                : 'Delete permanently'
          }
          disabled={pending}
          onPress={() => setOpen(true)}
        />
      </View>

      <ConfirmAction
        open={open}
        onClose={() => setOpen(false)}
        title={es ? '¿Eliminar tu cuenta?' : 'Delete your account?'}
        message={
          es
            ? 'Esta acción es permanente y no se puede deshacer.'
            : 'This action is permanent and cannot be undone.'
        }
        confirmLabel={
          pending ? (es ? 'Eliminando…' : 'Deleting…') : es ? 'Eliminar cuenta' : 'Delete account'
        }
        cancelLabel={es ? 'Cancelar' : 'Cancel'}
        pending={pending}
        onConfirm={() => void remove()}
      />
    </AppScreen>
  );
}
