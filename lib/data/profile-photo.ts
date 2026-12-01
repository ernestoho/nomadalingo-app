import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/backend';
import { throwIfError } from '@/lib/data/mvp';

const BUCKET = 'avatars';
/** The bucket's own limit. Checked here too so a failure is a message, not a 413. */
const MAX_BYTES = 512 * 1024;
/** Signing is cheap but not free; refresh well before the hour is up. */
const SIGNED_URL_TTL_SECONDS = 3600;

/**
 * The path is `{user_id}/{revision}.jpg`, and the revision is the upload time.
 * That is what makes replacing a photo a new URL rather than the same URL with
 * new bytes behind it — a cached image cannot win against a changed path.
 */
export function avatarObjectPath(userId: string, revision = Date.now()) {
  return `${userId}/${revision}.jpg`;
}

async function compress(uri: string, width: number, quality: number) {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width });
  const image = await context.renderAsync();
  // Always JPEG: the bucket accepts three types, but a profile picture should
  // not be a 4 MB PNG or a WebP that some viewer cannot decode.
  return image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
}

export type PickedPhoto = { uri: string; size: number };

export function launchPicker() {
  return ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    exif: false,
  });
}

/**
 * Shrinks until it fits. Returning a file the bucket will refuse is worse than
 * a slightly softer photo, and a bare "413 Payload Too Large" teaches nobody
 * what happened.
 */
export async function preparePhoto(uri: string): Promise<PickedPhoto> {
  let width = 1024;
  let quality = 0.8;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = await compress(uri, width, quality);
    const response = await fetch(result.uri);
    const blob = await response.blob();
    if (blob.size <= MAX_BYTES) return { uri: result.uri, size: blob.size };
    width = Math.max(480, Math.round(width * 0.75));
    quality = Math.max(0.4, quality - 0.15);
  }

  throw new Error(
    'That photo is too large to upload even after shrinking. Try a different one.',
  );
}

export async function readPhotoBytes(uri: string) {
  const response = await fetch(uri);
  const blob = await response.blob();
  // RN's networking stack sends a Blob body reliably; an ArrayBuffer does not.
  return blob;
}

/**
 * Reads and signs the avatar for one member. `enabled` is what keeps this from
 * becoming a query per row in a list: the caller opts in where a photo is
 * actually shown large enough to matter.
 */
export function useAvatarUrl(userId?: string, enabled = true) {
  return useQuery({
    queryKey: ['avatar-url', userId],
    enabled: Boolean(userId) && enabled,
    staleTime: (SIGNED_URL_TTL_SECONDS - 300) * 1000,
    queryFn: async () => {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('avatar_path')
        .eq('id', userId!)
        .maybeSingle();
      throwIfError(profileError);
      if (!profile?.avatar_path) return null;

      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(profile.avatar_path, SIGNED_URL_TTL_SECONDS);
      throwIfError(error);
      return data?.signedUrl ?? null;
    },
  });
}

export function useProfilePhotoActions(userId?: string) {
  const queryClient = useQueryClient();

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['avatar-url', userId] });
    await queryClient.invalidateQueries({ queryKey: ['profile', userId] });
  };

  const upload = useMutation({
    mutationFn: async (uri: string) => {
      if (!userId) throw new Error('Sign in to add a photo.');

      const prepared = await preparePhoto(uri);
      const blob = await readPhotoBytes(prepared.uri);
      const path = avatarObjectPath(userId);

      const { data: current, error: readError } = await supabase
        .from('profiles')
        .select('avatar_path')
        .eq('id', userId)
        .maybeSingle();
      throwIfError(readError);

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
      throwIfError(uploadError);

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_path: path })
        .eq('id', userId);
      throwIfError(updateError);

      // Read the old path *before* the update, and delete it only after the row
      // points at the new one. A failed delete leaves an orphan; a delete
      // attempted first could leave a profile pointing at nothing.
      const previous = current?.avatar_path;
      if (previous && previous !== path) {
        await supabase.storage.from(BUCKET).remove([previous]);
      }

      return path;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in to remove a photo.');

      const { data: profile, error: readError } = await supabase
        .from('profiles')
        .select('avatar_path')
        .eq('id', userId)
        .maybeSingle();
      throwIfError(readError);

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_path: null })
        .eq('id', userId);
      throwIfError(updateError);

      // The row no longer points at it, so a failed delete is harmless — and
      // account deletion sweeps the whole folder anyway.
      if (profile?.avatar_path) {
        await supabase.storage.from(BUCKET).remove([profile.avatar_path]);
      }
      return null;
    },
    onSuccess: invalidate,
  });

  return { upload, remove };
}
