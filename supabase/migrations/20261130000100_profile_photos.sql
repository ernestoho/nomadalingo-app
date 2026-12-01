-- ---------------------------------------------------------------------------
-- Profile photos
--
-- Photos are the first user-generated binary this project stores, so the
-- decisions matter more than the code:
--
--   * private bucket, not public. A public bucket makes every photo readable by
--     anyone who learns the URL, and the app already has a visibility model
--     (`can_view_profile`) that says who may see whom. Storage access follows
--     the same rule rather than a weaker one.
--   * the path is owned by the member: `{user_id}/{revision}.jpg`. The revision
--     changes on every upload, so a replaced photo cannot be served from a
--     cache under the old URL.
--   * the app re-encodes to JPEG and caps the size before upload; the bucket
--     enforces the cap again, because the client is not trusted.
--
-- Additive only.
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists avatar_path text;

-- An avatar must live under the member's own folder. Without this, a write to
-- `profiles.avatar_path` could point at another member's object (the storage
-- policy would refuse to serve it, but the row would still be wrong).
create or replace function public.profiles_avatar_path_owned()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.avatar_path is not null
     and new.avatar_path <> ''
     and split_part(new.avatar_path, '/', 1) <> new.id::text
  then
    raise exception 'An avatar must be stored under the member''s own folder.'
      using errcode = '22023';
  end if;
  return new;
end
$$;

drop trigger if exists profiles_avatar_path_owned on public.profiles;
create trigger profiles_avatar_path_owned
  before insert or update of avatar_path on public.profiles
  for each row execute function public.profiles_avatar_path_owned();

-- ---------------------------------------------------------------------------
-- Bucket
--
-- `allowed_mime_types` is a second line of defence behind the client's
-- re-encode: a 5 MB HEIC straight off a camera roll is refused here rather
-- than becoming someone's profile picture at 40x the intended bytes.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  524288,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Storage policies
--
-- Owner-only writes; reads follow the same rule as the profile row itself.
-- ---------------------------------------------------------------------------

drop policy if exists avatars_owner_insert on storage.objects;
create policy avatars_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatars_owner_update on storage.objects;
create policy avatars_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatars_owner_delete on storage.objects;
create policy avatars_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- The folder name is a uuid for every object this app writes, but the guard
-- keeps a malformed path from turning into a cast error inside a policy, which
-- would surface as a 500 rather than a 404 on every listing.
drop policy if exists avatars_visible_read on storage.objects;
create policy avatars_visible_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.can_view_profile(((storage.foldername(name))[1])::uuid)
  );

comment on column public.profiles.avatar_path is
  'Object path in the private avatars bucket: {user_id}/{revision}.jpg. Clients read it through a short-lived signed URL; see lib/data/profile-photo.ts.';
