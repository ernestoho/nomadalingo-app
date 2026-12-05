import { useState } from 'react';
import { View } from 'react-native';
import { FieldError, Separator } from 'heroui-native';
import { router } from 'expo-router';
import {
  FileText,
  Languages,
  LayoutDashboard,
  LifeBuoy,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { ClubButton, ClubPage, ClubSection, ClubTitle } from '@/components/ClubChrome';
import { Copy, NavigationRow, Panel } from '@/components/Coastal';
import { signOut } from '@/lib/auth-actions';
import { useStaffAccess } from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';

export default function SettingsScreen() {
  const { language, setLanguage } = useI18n();
  const es = language === 'es';
  const access = useStaffAccess();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState('');
  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setError('');
    try {
      const { error: authError } = await signOut();
      if (authError) throw new Error(authError.message);
      router.replace('/(auth)');
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : es
            ? 'No se pudo cerrar sesión.'
            : 'Could not sign out.',
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSigningOut(false);
    }
  };
  return (
    <ClubPage>
      <ClubTitle>{es ? 'Ajustes' : 'Settings'}</ClubTitle>
      <View style={{ gap: 9 }}>
        <ClubSection>{es ? 'Tu cuenta' : 'Your account'}</ClubSection>
        <Panel>
          <View>
            <NavigationRow
              icon={Pencil}
              title={es ? 'Editar perfil' : 'Edit profile'}
              onPress={() => router.push('/settings/edit-profile')}
            />
            <Separator />
            <NavigationRow
              icon={Languages}
              title={es ? 'Idioma' : 'Language'}
              trailing={<Copy bold>{es ? 'Español' : 'English'}</Copy>}
              onPress={() => {
                void Haptics.selectionAsync();
                setLanguage(es ? 'en' : 'es');
              }}
            />
            {access.data?.isStaff ? (
              <>
                <Separator />
                <NavigationRow
                  icon={LayoutDashboard}
                  title={es ? 'Panel del equipo' : 'Team dashboard'}
                  description={
                    es ? 'Encuentros, lugares y moderación.' : 'Meetups, venues, and moderation.'
                  }
                  onPress={() => router.push('/staff')}
                />
              </>
            ) : null}
          </View>
        </Panel>
      </View>
      <View style={{ gap: 9 }}>
        <ClubSection>{es ? 'Comunidad y ayuda' : 'Community and help'}</ClubSection>
        <Panel>
          <View>
            <NavigationRow
              icon={ShieldCheck}
              title={es ? 'Privacidad' : 'Privacy'}
              onPress={() => router.push('/settings/privacy')}
            />
            <Separator />
            <NavigationRow
              icon={FileText}
              title={es ? 'Términos de uso' : 'Terms of use'}
              onPress={() => router.push('/settings/terms')}
            />
            <Separator />
            <NavigationRow
              icon={LifeBuoy}
              title={es ? 'Soporte y seguridad' : 'Support and safety'}
              onPress={() => router.push('/settings/support')}
            />
          </View>
        </Panel>
      </View>
      {error ? <FieldError>{error}</FieldError> : null}
      <ClubButton
        quiet
        style={{ alignSelf: 'flex-start' }}
        disabled={isSigningOut}
        label={
          isSigningOut
            ? es
              ? 'Cerrando sesión…'
              : 'Signing out…'
            : es
              ? 'Cerrar sesión'
              : 'Sign out'
        }
        onPress={() => void handleSignOut()}
      />
      <NavigationRow
        danger
        icon={Trash2}
        title={es ? 'Eliminar cuenta' : 'Delete account'}
        onPress={() => router.push('/settings/delete-account')}
      />
      <Copy muted size={12} style={{ textAlign: 'center' }}>
        NómadaLingo
      </Copy>
    </ClubPage>
  );
}
