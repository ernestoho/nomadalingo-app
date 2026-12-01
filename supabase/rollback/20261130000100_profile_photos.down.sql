-- ---------------------------------------------------------------------------
-- ROLLBACK for 20261130000100_profile_photos.sql
--
-- Drops the storage policies, the bucket, the avatar-path guard and the
-- column. Photos already uploaded become unreachable when the bucket goes;
-- this is recorded here rather than softened, because a rollback that only
-- half-restores the shape is worse than one that says what it removes.
--
-- Order matters: the guard trigger reads the column, and the policies read the
-- bucket, so both go before what they depend on.
-- ---------------------------------------------------------------------------

drop trigger if exists profiles_avatar_path_owned on public.profiles;
drop function if exists public.profiles_avatar_path_owned();

drop policy if exists avatars_visible_read on storage.objects;
drop policy if exists avatars_owner_delete on storage.objects;
drop policy if exists avatars_owner_update on storage.objects;
drop policy if exists avatars_owner_insert on storage.objects;

-- The bucket cannot be dropped while it still holds objects, so the objects go
-- first. On a project where nobody has uploaded yet this deletes nothing.
delete from storage.objects where bucket_id = 'avatars';
delete from storage.buckets where id = 'avatars';

alter table public.profiles drop column if exists avatar_path;
