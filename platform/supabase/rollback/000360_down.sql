-- ROLLBACK for 20260701000360_listing_gallery_and_user_avatar.sql. NOT a migration (never applied automatically).
-- NON-DESTRUCTIVE: gallery photo records and personal profile picture references are first copied to
-- private.rollback_archive_000360_gallery and private.rollback_archive_000360_avatars. Storage objects are never touched: the files stay in
-- the private listing-media bucket and the archives keep the paths that point at them. Running this twice fails on purpose.
-- Run this BEFORE 000310_down.sql. Re-apply later: apply 20260701000310 and 20260701000360, then run the restore statements at the bottom.
begin;
-- 1. Gallery photos: archive the rows, then remove them (the narrower kind rule cannot hold them).
create table private.rollback_archive_000360_gallery as select * from public.business_listing_media where kind like 'gallery_%';
alter table private.rollback_archive_000360_gallery enable row level security;
delete from public.business_listing_media where kind like 'gallery_%';
alter table public.business_listing_media drop constraint business_listing_media_kind_check;
alter table public.business_listing_media add constraint business_listing_media_kind_check check (kind in ('logo', 'banner'));
-- Restore the narrower kind rule in the two functions (the bodies from 20260701000310).
create or replace function public.service_register_listing_media(p_org uuid, p_user uuid, p_kind text, p_mime text, p_size bigint, p_sha256 text, p_storage_path text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old text; v_id uuid;
begin
  if not exists (select 1 from public.memberships m join public.organisations o on o.id = m.org_id and o.status = 'active'
    join public.role_permissions rp on rp.role = m.role and rp.permission = 'business:edit'
    where m.org_id = p_org and m.user_id = p_user and m.status = 'active') then perform private.raise_error('forbidden'); end if;
  if p_kind is null or p_kind not in ('logo', 'banner') then perform private.raise_error('invalid', 'invalid_data'); end if;
  if p_storage_path is null or p_storage_path !~ ('^listings/' || p_org::text || '/[A-Za-z0-9._-]{8,120}$') then perform private.raise_error('invalid', 'invalid_path'); end if;
  perform private.touch_listing_for_media(p_org);
  delete from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'draft' returning storage_path into v_old;
  insert into public.business_listing_media (org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by)
  values (p_org, p_kind, 'draft', p_storage_path, p_mime, p_size, p_sha256, p_user) returning id into v_id;
  perform private.write_audit('listing.media_uploaded', p_org, 'business_listing', p_org::text, jsonb_build_object('kind', p_kind));
  return jsonb_build_object('id', v_id, 'replaced_path', v_old);
end; $$;
create or replace function public.remove_listing_media(p_org uuid, p_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_old text; v_had_draft boolean;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'business:edit') then perform private.raise_error('forbidden'); end if;
  if p_kind is null or p_kind not in ('logo', 'banner') then perform private.raise_error('invalid', 'invalid_data'); end if;
  perform private.require_consent();
  perform private.touch_listing_for_media(p_org);
  delete from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'draft' returning storage_path into v_old;
  v_had_draft := found;
  if not v_had_draft and exists (select 1 from public.business_listing_media where org_id = p_org and kind = p_kind and state = 'live') then
    insert into public.business_listing_media (org_id, kind, state, created_by) values (p_org, p_kind, 'draft', v_user);
  end if;
  perform private.write_audit('listing.media_removed', p_org, 'business_listing', p_org::text, jsonb_build_object('kind', p_kind));
  return jsonb_build_object('replaced_path', v_old);
end; $$;
-- 2. Personal profile pictures: archive the references (who has which file), then drop the columns. The files stay in storage.
create table private.rollback_archive_000360_avatars as select id as user_id, avatar_path, avatar_mime from public.profiles where avatar_path is not null;
alter table private.rollback_archive_000360_avatars enable row level security;
drop function if exists public.visible_avatars(uuid[]), public.get_visible_avatar(uuid), private.can_see_avatar(uuid);
drop function if exists public.service_register_user_avatar(uuid, text, text), public.remove_my_avatar(), public.get_my_avatar();
alter table public.profiles drop constraint if exists profiles_avatar_pair;
alter table public.profiles drop column if exists avatar_path, drop column if exists avatar_mime;
commit;

-- RESTORE (after re-applying 20260701000310 and 20260701000360):
--   insert into public.business_listing_media (id, org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by, created_at)
--     select id, org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by, created_at
--     from private.rollback_archive_000360_gallery;
--   update public.profiles p set avatar_path = a.avatar_path, avatar_mime = a.avatar_mime
--     from private.rollback_archive_000360_avatars a where a.user_id = p.id;
