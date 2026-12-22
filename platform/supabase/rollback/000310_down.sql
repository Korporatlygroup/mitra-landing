-- ROLLBACK for 20260701000310_listing_media.sql. NOT a migration (never applied automatically).
-- Run 000360_down.sql first if that migration was applied. Delete the files in the private listing-media bucket separately
-- (select storage_path from public.business_listing_media where storage_path is not null).
begin;
drop trigger if exists publish_listing_media on public.business_listings;
drop function if exists public.get_listing_media_object(uuid), public.get_listing_media(text[]), public.list_org_listing_media(uuid),
  public.remove_listing_media(uuid, text), public.service_register_listing_media(uuid, uuid, text, text, bigint, text, text);
drop function if exists private.publish_listing_media(), private.touch_listing_for_media(uuid);
drop table if exists public.business_listing_media;
-- The bucket is left in place (an empty private bucket is harmless); remove it from Storage once its files are deleted.
commit;
