import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, FieldError, Input, Label, TextArea, TextField } from 'heroui-native';
import { Camera, Check, Save, Trash2 } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { AppScreen } from '@/components/AppScreen';
import { Action, Copy, Heading, ProfileAvatar, UI } from '@/components/Coastal';
import { RouteHeader } from '@/components/RouteHeader';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import { useMvpActions, useProfile } from '@/lib/data/mvp';
import { launchPicker, useAvatarUrl, useProfilePhotoActions } from '@/lib/data/profile-photo';
import type { Enums } from '@/lib/database.types';
import { useI18n } from '@/lib/i18n';
import { errorText } from '@/lib/content-policy';
import { COMFORT_LEVELS, comfortLabel } from '@/lib/labels';
import { BRAND_FONTS } from '@/lib/brand';

export default function EditProfileScreen() {
  const { user } = useAuth();
  const { language } = useI18n();
  const es = language === 'es';
  const { data: profile, isLoading, error: loadError, refetch } = useProfile(user?.id);
  const { saveProfile } = useMvpActions();
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [comfort, setComfort] = useState<Enums<'practice_comfort'>>('some_experience');
  const [error, setError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [saved, setSaved] = useState(false);
  const { data: avatarUrl } = useAvatarUrl(user?.id);
  const photoActions = useProfilePhotoActions(user?.id);
  const photoBusy = photoActions.upload.isPending || photoActions.remove.isPending;

  const pickPhoto = async () => {
    setPhotoError('');
    try {
      const result = await launchPicker();
      if (result.canceled) return;
      const uri = result.assets[0]?.uri;
      if (!uri) return;
      await photoActions.upload.mutateAsync(uri);
    } catch (cause) {
      setPhotoError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const removePhoto = async () => {
    setPhotoError('');
    try {
      await photoActions.remove.mutateAsync();
    } catch (cause) {
      setPhotoError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  useEffect(() => {
    if (profile) {
      setName(profile.display_name);
      setBio(profile.bio);
      setComfort(profile.comfort_level);
    }
  }, [profile]);
  const save = async () => {
    if (!profile || !name.trim() || saveProfile.isPending) return;
    setError('');
    setSaved(false);
    try {
      await saveProfile.mutateAsync({
        id: profile.id,
        display_name: name.trim(),
        bio: bio.trim(),
        spoken_languages: profile.spoken_languages,
        learning_languages: profile.learning_languages,
        learning_level: profile.learning_level,
        comfort_level: comfort,
        adult_confirmed_at: profile.adult_confirmed_at,
        onboarding_completed_at: profile.onboarding_completed_at,
      });
      setSaved(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (caught) {
      setError(
        errorText(
          caught,
          es,
          es ? 'No se pudo guardar tu perfil.' : 'Could not save your profile.',
        ),
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };
  return (
    <AppScreen keyboard topInset={false}>
      <RouteHeader
        title={es ? 'Editar perfil' : 'Edit profile'}
        fallback="/(tabs)/profile"
        fallbackLabel={es ? 'Tu perfil' : 'Your profile'}
      />
      {isLoading || loadError || !profile ? (
        <StateView
          loading={isLoading}
          error={Boolean(loadError)}
          message={
            loadError?.message ||
            (es ? 'No se pudo cargar tu perfil.' : 'Could not load your profile.')
          }
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void refetch()}
        />
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: 18, paddingVertical: 12 }}>
            <ProfileAvatar
              name={name || 'Nómada'}
              id={profile.id}
              size={96}
              photoUrl={avatarUrl}
            />
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Action
                secondary
                compact
                icon={Camera}
                label={
                  photoBusy
                    ? es
                      ? 'Guardando…'
                      : 'Saving…'
                    : avatarUrl
                      ? es
                        ? 'Cambiar foto'
                        : 'Change photo'
                      : es
                        ? 'Añadir foto'
                        : 'Add photo'
                }
                onPress={() => void pickPhoto()}
              />
              {avatarUrl ? (
                <Action
                  ghost
                  compact
                  icon={Trash2}
                  label={es ? 'Quitar' : 'Remove'}
                  onPress={() => void removePhoto()}
                />
              ) : null}
            </View>
            {photoError ? (
              <Copy size={13} style={{ color: UI.danger, textAlign: 'center' }}>
                {photoError}
              </Copy>
            ) : null}
            <Heading size={28}>{es ? 'Así te conocerán.' : 'Make an introduction.'}</Heading>
          </View>
          <TextField>
            <Label>{es ? 'Nombre' : 'Name'}</Label>
            <Input
              value={name}
              onChangeText={(value) => {
                setName(value);
                setSaved(false);
              }}
              maxLength={50}
              style={{ minHeight: 56, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
            />
          </TextField>
          <TextField>
            <Label>Bio</Label>
            <TextArea
              value={bio}
              onChangeText={(value) => {
                setBio(value);
                setSaved(false);
              }}
              maxLength={280}
              style={{ minHeight: 150, borderRadius: 18, fontFamily: BRAND_FONTS.body }}
            />
            <Copy muted size={12} style={{ textAlign: 'right' }}>
              {bio.length}/280
            </Copy>
          </TextField>
          <View style={{ gap: 10 }}>
            <Label>{es ? '¿Cómo te sientes al practicar?' : 'How do you feel practising?'}</Label>
            <View className="flex-row flex-wrap gap-2">
              {COMFORT_LEVELS.map((level) => (
                <Button
                  key={level}
                  size="sm"
                  variant={comfort === level ? 'primary' : 'secondary'}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setComfort(level);
                    setSaved(false);
                  }}
                >
                  <Button.Label>{comfortLabel(level, language)}</Button.Label>
                </Button>
              ))}
            </View>
            <Copy muted size={12}>
              {es
                ? 'Los anfitriones lo usan para sentarte con gente de tu ritmo.'
                : 'Hosts use this to seat you with people at your pace.'}
            </Copy>
          </View>
          {error ? <FieldError>{error}</FieldError> : null}
          <Action
            icon={Save}
            disabled={saveProfile.isPending || !name.trim()}
            label={
              saveProfile.isPending
                ? es
                  ? 'Guardando…'
                  : 'Saving…'
                : es
                  ? 'Guardar cambios'
                  : 'Save changes'
            }
            onPress={() => void save()}
          />
          {saved ? (
            <View
              accessibilityLiveRegion="polite"
              style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}
            >
              <Check size={20} color={UI.tealDarker} />
              <Copy bold>{es ? 'Perfil guardado.' : 'Profile saved.'}</Copy>
            </View>
          ) : null}
        </>
      )}
    </AppScreen>
  );
}
