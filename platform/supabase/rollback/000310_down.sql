-- ROLLBACK for 20260701000310_listing_media.sql. NOT a migration (never applied automatically).
-- NON-DESTRUCTIVE: every row of public.business_listing_media (draft and approved logo, cover and gallery records, with their file
-- paths, sizes and hashes) is first copied to private.rollback_archive_000310_listing_media. Storage objects are never touched:
-- the files stay in the private listing-media bucket, and the archive keeps the paths that point at them.
-- Order: run 000360_down.sql first if that migration was applied (it archives the gallery rows and the avatars).
-- Re-apply later: apply 20260701000310 (and 20260701000360), then run the restore statements at the bottom of this file.
-- The archive is not reachable through the API (private schema). Running this twice fails on purpose rather than overwrite it.
begin;
create table private.rollback_archive_000310_listing_media as select * from public.business_listing_media;
alter table private.rollback_archive_000310_listing_media enable row level security;
drop trigger if exists publish_listing_media on public.business_listings;
drop function if exists public.get_listing_media_object(uuid), public.get_listing_media(text[]), public.list_org_listing_media(uuid),
  public.remove_listing_media(uuid, text), public.service_register_listing_media(uuid, uuid, text, text, bigint, text, text);
drop function if exists private.publish_listing_media(), private.touch_listing_for_media(uuid);
drop table if exists public.business_listing_media;
-- The bucket and its files are left in place on purpose (an empty or unused private bucket is harmless).
commit;

-- RESTORE (after re-applying 20260701000310; run 000360's restore after re-applying 20260701000360):
--   insert into public.business_listing_media (id, org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by, created_at)
--     select id, org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by, created_at
--     from private.rollback_archive_000310_listing_media where kind in ('logo', 'banner');
-- (Gallery rows are restored from private.rollback_archive_000360_gallery by the 000360 restore, which needs the widened kind rule.)
